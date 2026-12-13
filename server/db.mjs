import pg from 'pg';
import mongoose from 'mongoose';
import { readFile } from 'node:fs/promises';
import { config } from './config.mjs';
pg.types.setTypeParser(1082, (v) => v);
pg.types.setTypeParser(20, (v) => Number(v));
export function createPool(url = config.databaseUrl) {
  const pool = new pg.Pool({
    connectionString: url,
    max: 12,
    options: '-c timezone=Asia/Kolkata',
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 10000,
  });
  pool.on('error', (err) => console.error('PostgreSQL pool error:', err.message));
  return pool;
}
export async function migrate(pool) {
  await pool.query(await readFile(new URL('../database/schema.sql', import.meta.url), 'utf8'));
}
export async function connectMongo(uri = config.mongoUri) {
  return mongoose.createConnection(uri, { serverSelectionTimeoutMS: 5000 }).asPromise();
}
