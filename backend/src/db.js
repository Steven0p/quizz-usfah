import mysql from 'mysql2/promise';
import { config } from './config.js';

export const pool = mysql.createPool({
  ...config.db,
  connectionLimit: 20,
  timezone: 'Z',
  charset: 'utf8mb4',
});
pool.pool.on('connection', (c) => c.query("SET time_zone = '+00:00'"));

export async function query(sql, params = [], conn = pool) {
  const [rows] = await conn.query(sql, params);
  return rows;
}

export async function tx(fn, retries = 3) {
  for (let i = 1; ; i++) {
    const conn = await pool.getConnection();
    try {
      await conn.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');
      await conn.beginTransaction();
      const result = await fn(conn);
      await conn.commit();
      return result;
    } catch (err) {
      await conn.rollback();
      if (err.code === 'ER_LOCK_DEADLOCK' && i < retries) continue;
      throw err;
    } finally {
      conn.release();
    }
  }
}
