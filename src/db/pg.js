import pg from 'pg';

const rawConnectionString = (
  process.env.DATABASE_URL ||
  process.env.POSTGRES_URL ||
  ''
).trim();

function buildPoolConfig() {
  const sslFlag = (process.env.POSTGRES_SSL || process.env.PGSSL || '').toLowerCase();
  let ssl;

  if (sslFlag === 'false' || sslFlag === '0' || sslFlag === 'disable') {
    ssl = false;
  } else if (sslFlag === 'true' || sslFlag === '1' || sslFlag === 'require') {
    ssl = { rejectUnauthorized: false };
  } else if (rawConnectionString) {
    const isLocal = /localhost|127\.0\.0\.1/.test(rawConnectionString);
    const wantsSsl = /sslmode=(require|verify-ca|verify-full|prefer)/i.test(rawConnectionString);
    ssl = isLocal ? false : (wantsSsl ? { rejectUnauthorized: false } : false);
  } else {
    const host = process.env.PGHOST || process.env.POSTGRES_HOST || '127.0.0.1';
    const isLocal = host === 'localhost' || host === '127.0.0.1';
    ssl = isLocal ? false : false;
  }

  if (rawConnectionString) {
    return {
      connectionString: rawConnectionString,
      ssl,
      connectionTimeoutMillis: 10000,
    };
  }

  return {
    host: process.env.PGHOST || process.env.POSTGRES_HOST || '127.0.0.1',
    port: Number.parseInt(process.env.PGPORT || process.env.POSTGRES_PORT || '5432', 10),
    database: process.env.PGDATABASE || process.env.POSTGRES_DB || 'postgres',
    user: process.env.PGUSER || process.env.POSTGRES_USER || 'postgres',
    password: String(process.env.PGPASSWORD ?? process.env.POSTGRES_PASSWORD ?? ''),
    ssl,
    connectionTimeoutMillis: 10000,
  };
}

export const db = new pg.Pool(buildPoolConfig());
