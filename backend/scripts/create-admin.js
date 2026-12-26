// Sèvi: ADMIN_PASSWORD='...' npm run create-admin -- "Non" imel@domèn.com
import { pool, query } from '../src/db.js';
import { hashPassword } from '../src/lib/crypto.js';

const [name, rawEmail] = process.argv.slice(2);
const email = rawEmail?.trim().toLowerCase();
const password = process.env.ADMIN_PASSWORD;
if (!name || !/^\S+@\S+\.\S+$/.test(email || '') || !password || password.length < 12) {
  console.error('Sèvi: ADMIN_PASSWORD=<12 karaktè oswa plis> npm run create-admin -- "Non" <imèl>');
  process.exit(1);
}
const now = new Date();
await query(
  `INSERT INTO users (name, email, password_hash, role, prize_ineligible, phone_verified_at, rules_accepted_at, created_at)
   VALUES (?,?,?,'admin',TRUE,?,?,?)`,
  [name, email, await hashPassword(password), now, now, now],
);
console.log(`Administratè kreye: ${email}`);
await pool.end();
