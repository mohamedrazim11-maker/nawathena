import { createInterface } from 'node:readline'
import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { createClient } from '@supabase/supabase-js'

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

async function main() {
  await loadEnvFile('.env.local')
  await loadEnvFile('.env')

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !serviceRoleKey) {
    throw new Error(
      'NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be configured. The service key is server-only and must never be added to client code.',
    )
  }

  const admin = createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  const email = (await prompt('Admin profile email: ')).toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Enter a valid email address.')
  const fullName =
    (await prompt('Admin full name [Nawathena Administrator]: ')) ||
    'Nawathena Administrator'
  if (fullName.length < 2 || fullName.length > 120) {
    throw new Error('Full name must be between 2 and 120 characters.')
  }

  const password = await promptHidden('Admin password (minimum 8 characters, mixed case and a digit): ')
  const confirmation = await promptHidden('Confirm admin password: ')
  if (password !== confirmation) throw new Error('Passwords do not match.')
  if (password.length < 8) throw new Error('Password must be at least 8 characters long.')
  if (Buffer.byteLength(password, 'utf8') > 72) throw new Error('Password must not exceed 72 bytes.')
  if (!/[A-Z]/.test(password)) throw new Error('Password must include at least one uppercase letter.')
  if (!/[a-z]/.test(password)) throw new Error('Password must include at least one lowercase letter.')
  if (!/[0-9]/.test(password)) throw new Error('Password must include at least one digit.')

  const { data: list, error: listError } = await admin.auth.admin.listUsers({
    page: 1,
    perPage: 1000,
  })
  if (listError) throw new Error(`Unable to list users: ${listError.message}`)

  const existing = list.users.find((user) => user.email?.toLowerCase() === email)
  let userId
  if (existing) {
    userId = existing.id
    const { error } = await admin.auth.admin.updateUserById(userId, {
      password,
      email_confirm: true,
      user_metadata: {
        full_name: fullName,
        role: 'admin',
      },
      app_metadata: { role: 'admin' },
    })
    if (error) throw new Error(`Unable to update the administrator: ${error.message}`)
  } else {
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: {
        full_name: fullName,
        role: 'admin',
      },
      app_metadata: { role: 'admin' },
    })
    if (error) throw new Error(`Unable to create the administrator: ${error.message}`)
    userId = data.user.id
  }

  const { error: profileError } = await admin.from('profiles').upsert(
    {
      id: userId,
      auth_user_id: userId,
      full_name: fullName,
      email,
      phone: null,
      secondary_phone: null,
      whatsapp_phone: null,
      role: 'admin',
      is_active: true,
      is_verified: true,
    },
    { onConflict: 'auth_user_id,role' },
  )
  if (profileError) throw new Error(`Unable to update the administrator profile: ${profileError.message}`)

  const envPath = path.join(root, '.env.local')
  let lines = []
  try {
    lines = await readFile(envPath, 'utf8').then((content) => content.split(/\r?\n/))
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }

  const values = new Map([['ADMIN_EMAIL', email]])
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
  await writeFile(envPath, `${updated.join('\n').replace(/\n+$/, '')}\n`, { mode: 0o600 })

  process.stdout.write(`Administrator account ready for ${email}.\n`)
  process.stdout.write('Sign in at /adminNawathen/login with this email and password.\n')
}

main().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.message : 'Administrator setup failed.'}\n`)
  process.exitCode = 1
})