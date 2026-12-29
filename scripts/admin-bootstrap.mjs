import { randomBytes } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { createInterface } from 'node:readline'
import { hash } from 'bcryptjs'
import { Pool } from 'pg'

const root = process.cwd()

async function loadEnvFile(filename) {
  try {
    const content = await readFile(path.join(root, filename), 'utf8')
    for (const line of content.split(/\r?\n/)) {
      const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/)
      if (match && process.env[match[1]] === undefined) {
        process.env[match[1]] = match[2].replace(/^(['"])(.*)\1$/, '$2')
      }
    }
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
}

async function prompt(question) {
  const interface_ = createInterface({ input: process.stdin, output: process.stdout })
  try {
    return (await new Promise((resolve) => interface_.question(question, resolve))).trim()
  } finally {
    interface_.close()
  }
}

async function promptHidden(question) {
  if (!process.stdin.isTTY || typeof process.stdin.setRawMode !== 'function') {
    throw new Error('Run npm run admin:setup in an interactive terminal to enter passwords securely.')
  }
  process.stdout.write(question)
  process.stdin.setRawMode(true)
  process.stdin.resume()
  return new Promise((resolve, reject) => {
    let value = ''
    const onData = (chunk) => {
      for (const character of chunk.toString('utf8')) {
        if (character === '\u0003') {
          process.stdin.setRawMode(false)
          process.stdin.off('data', onData)
          reject(new Error('Administrator setup cancelled.'))
          return
        }
        if (character === '\r' || character === '\n') {
          process.stdin.setRawMode(false)
          process.stdin.off('data', onData)
          process.stdout.write('\n')
          resolve(value)
          return
        }
        if (character === '\u0008' || character === '\u007f') {
          value = Array.from(value).slice(0, -1).join('')
          process.stdout.write('\b \b')
          continue
        }
        value += character
        process.stdout.write('*')
      }
    }
    process.stdin.on('data', onData)
  })
}

async function saveAdminCredentials(username, passwordHash) {
  const filename = path.join(root, '.env.local')
  let lines = []
  try {
    lines = (await readFile(filename, 'utf8')).split(/\r?\n/)
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
  const values = new Map([
    ['ADMIN_USERNAME', username],
    ['ADMIN_PASSWORD_HASH', passwordHash],
  ])
  const written = new Set()
  const updated = lines.flatMap((line) => {
    const key = line.split('=', 1)[0].trim()
    if (!values.has(key)) return [line]
    if (written.has(key)) return []
    written.add(key)
    return [`${key}=${values.get(key)}`]
  })
  for (const [key, value] of values) {
    if (!written.has(key)) updated.push(`${key}=${value}`)
  }
  await writeFile(filename, `${updated.join('\n').replace(/\n+$/, '')}\n`, { mode: 0o600 })
}

async function main() {
  await loadEnvFile('.env.local')
  await loadEnvFile('.env')
  const email = (await prompt('Admin profile email (not used to sign in): ')).toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Enter a valid email address.')
  const fullName = (await prompt('Admin full name [Nawathena Administrator]: ')) || 'Nawathena Administrator'
  if (fullName.length < 2 || fullName.length > 120) throw new Error('Full name must be between 2 and 120 characters.')
  const username = (await prompt('Admin username [admin]: ')) || 'admin'
  if (!/^[A-Za-z0-9_.-]{1,120}$/.test(username)) {
    throw new Error('Username must be 1-120 letters, digits, dots, underscores, or hyphens.')
  }
  const password = await promptHidden('Admin password (minimum 8 characters, mixed case and a digit): ')
  const confirmation = await promptHidden('Confirm admin password: ')
  if (password !== confirmation) throw new Error('Passwords do not match.')
  if (password.length < 8) throw new Error('Password must be at least 8 characters long.')
  if (Buffer.byteLength(password, 'utf8') > 72) throw new Error('Password must not exceed 72 bytes.')
  if (!/[A-Z]/.test(password)) throw new Error('Password must include at least one uppercase letter.')
  if (!/[a-z]/.test(password)) throw new Error('Password must include at least one lowercase letter.')
  if (!/[0-9]/.test(password)) throw new Error('Password must include at least one digit.')

  const configuredConnectionString = process.env.SUPABASE_DB_URL || process.env.DATABASE_URL
  const connectionString = configuredConnectionString
    ?.replace(/^postgresql\+psycopg:\/\//, 'postgresql://')
    .replace(/^postgres\+psycopg:\/\//, 'postgres://')
  if (!connectionString && process.env.NODE_ENV === 'production') {
    throw new Error('SUPABASE_DB_URL or DATABASE_URL must be configured in production.')
  }
  const pool = new Pool(connectionString
    ? { connectionString }
    : {
        host: process.env.POSTGRES_HOST ?? 'localhost',
        port: Number(process.env.POSTGRES_PORT ?? 5432),
        user: process.env.POSTGRES_USER ?? 'nawathena',
        password: process.env.POSTGRES_PASSWORD ?? 'nawathena_password',
        database: process.env.POSTGRES_DB ?? 'nawathena',
      })
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const duplicate = await client.query('SELECT id FROM users WHERE email = $1', [email])
    if (duplicate.rowCount) throw new Error('An account with that email already exists.')
    const passwordHash = await hash(password, 12)
    await client.query(
      `INSERT INTO users (full_name, email, hashed_password, role, is_active, is_verified)
       VALUES ($1, $2, $3, 'admin', TRUE, TRUE)`,
      [fullName, email, await hash(randomBytes(48).toString('base64url'), 12)],
    )
    await saveAdminCredentials(username, passwordHash)
    await client.query('COMMIT')
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
    await pool.end()
  }
  process.stdout.write(`Administrator account created for ${email}.\n`)
  process.stdout.write('Administrator credentials saved to .env.local. Restart Next.js to apply them.\n')
}

main().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.message : 'Administrator setup failed.'}\n`)
  process.exitCode = 1
})
