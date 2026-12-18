import pg from 'pg';

const connectionString = process.env.DATABASE_URL;

export const db = new pg.Pool({
  connectionString,
  ssl: connectionString?.includes('localhost')
    ? false
    : { rejectUnauthorized: false },
});
