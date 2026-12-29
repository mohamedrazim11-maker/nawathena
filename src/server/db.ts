import { Pool } from 'pg'

const globalForPool = globalThis as typeof globalThis & { nawathenaPool?: Pool }

function connectionOptions() {
  const configuredConnectionString =
    process.env.SUPABASE_DB_URL || process.env.DATABASE_URL
  const connectionString = configuredConnectionString?.replace(
    /^postgresql\+psycopg:\/\//,
    'postgresql://',
  ).replace(/^postgres\+psycopg:\/\//, 'postgres://')

  if (connectionString) return { connectionString }
  const isProductionBuild = process.env.NEXT_PHASE === 'phase-production-build'
  if (process.env.NODE_ENV === 'production' && !isProductionBuild) {
    throw new Error('SUPABASE_DB_URL or DATABASE_URL must be configured in production.')
  }

  return {
    host: process.env.POSTGRES_HOST ?? 'localhost',
    port: Number(process.env.POSTGRES_PORT ?? 5432),
    user: process.env.POSTGRES_USER ?? 'nawathena',
    password: process.env.POSTGRES_PASSWORD ?? 'nawathena_password',
    database: process.env.POSTGRES_DB ?? 'nawathena',
  }
}

export const pool =
  globalForPool.nawathenaPool ??
  new Pool({
    ...connectionOptions(),
    max: Number(process.env.DB_POOL_SIZE ?? 5),
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
  })

if (process.env.NODE_ENV !== 'production') {
  globalForPool.nawathenaPool = pool
}
