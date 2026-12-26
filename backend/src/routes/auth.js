import { Router } from 'express';
import { z } from 'zod';
import { config } from '../config.js';
import { query, tx } from '../db.js';
import { hashPassword, newToken, sha256, verifyPassword } from '../lib/crypto.js';
import { fail, parse } from '../lib/errors.js';
import { emailKey, identifierKey, ipKey, limiter, phoneKey } from '../lib/limit.js';
import { authenticate } from '../middleware/auth.js';
import { sendCode, useCode } from '../services/codes.js';

export const auth = Router();

// Limit pa IP la laj paske anpil telefòn pataje menm IP
auth.use(limiter({ limit: 300, keyGenerator: ipKey }));

// Move modpas: 10 pa (IP + kont), pou yon moun pa ka bloke kont yon lòt poukont li;
// 50 pa kont an tou, pou kont lan pwoteje kont anpil IP
const failed = { skipSuccessfulRequests: true };
const loginLimit = [
  limiter({ ...failed, limit: 10, keyGenerator: (req) => `${ipKey(req)}|${identifierKey(req.body?.identifier)}` }),
  limiter({ ...failed, limit: 50, keyGenerator: (req) => identifierKey(req.body?.identifier) }),
];

// Pou pa bonbade yon bwat imèl. Kle a se SÈLMAN chan wout la sèvi ak li
const mailByPhone = limiter({ limit: 5, keyGenerator: (req) => phoneKey(req.body?.phone) });
const mailByEmail = limiter({ limit: 5, keyGenerator: (req) => emailKey(req.body?.email) });

// Devine kòd: chak nouvo kòd bay 5 esè, donk nou limite echèk yo pou tout jounen an
const codeLimit = limiter({
  ...failed, windowMs: 24 * 3600_000, limit: 20, keyGenerator: (req) => phoneKey(req.body?.phone),
});

// Nimewo Ayiti: 8 chif, ak oswa san +509
const phone = z.string().transform((s) => s.replace(/[\s()-]/g, ''))
  .pipe(z.string().regex(/^(\+?509)?\d{8}$/)).transform((s) => `+509${s.slice(-8)}`);
export const password = z.string().min(8).max(128);
const email = z.string().trim().toLowerCase().max(190).pipe(z.email());
const code = z.string().regex(/^\d{6}$/);

async function openSession(user) {
  const token = newToken();
  const hours = user.role === 'player' ? 24 * 30 : 8;
  await query('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?,?,?)',
    [sha256(token), user.id, new Date(Date.now() + hours * 3600_000)]);
  return { token, user: publicUser(user) };
}

export const publicUser = (u) => ({
  id: u.id, name: u.name, phone: u.phone, email: u.email, role: u.role,
  publishConsent: Boolean(u.publish_consent),
});

const byPhone = async (p) => (await query('SELECT * FROM users WHERE phone=? AND deleted_at IS NULL', [p]))[0];

auth.post('/register', mailByPhone, mailByEmail, async (req, res) => {
  const body = parse(z.object({
    name: z.string().trim().min(2).max(80),
    phone, email, password,
    acceptRules: z.literal(true),
    isAdult: z.literal(true),
  }), req.body);

  let user = await byPhone(body.phone);
  if (user?.phone_verified_at) fail(409, 'PHONE_TAKEN', 'Nimewo sa a deja gen yon kont');
  const [sameEmail] = await query('SELECT id, phone_verified_at FROM users WHERE email=?', [body.email]);
  if (sameEmail && sameEmail.id !== user?.id) {
    if (sameEmail.phone_verified_at) fail(409, 'EMAIL_TAKEN', 'Imèl sa a deja gen yon kont');
    await query('UPDATE users SET email=NULL WHERE id=?', [sameEmail.id]);
  }
  const hash = await hashPassword(body.password);
  const now = new Date();
  // Yon kont ki pa t janm verifye ka ranplase
  if (user) {
    await query('UPDATE users SET name=?, email=?, password_hash=? WHERE id=? AND phone_verified_at IS NULL',
      [body.name, body.email, hash, user.id]);
    await query('DELETE FROM otp_codes WHERE user_id=?', [user.id]);
  } else {
    try {
      await query(
        'INSERT INTO users (name, phone, email, password_hash, rules_accepted_at, created_at) VALUES (?,?,?,?,?,?)',
        [body.name, body.phone, body.email, hash, now, now],
      );
    } catch (err) {
      if (err.code === 'ER_DUP_ENTRY') fail(409, 'ALREADY_REGISTERED', 'Nimewo oswa imèl sa a deja sèvi');
      throw err;
    }
  }
  user = await byPhone(body.phone);
  await sendCode(user, 'verify');
  res.status(201).json({ message: 'Nou voye yon kòd pa imèl' });
});

auth.post('/verify-phone', codeLimit, async (req, res) => {
  const body = parse(z.object({ phone, code }), req.body);
  const user = await byPhone(body.phone);
  if (!user || user.phone_verified_at) fail(400, 'BAD_CODE', 'Kòd la pa bon oswa li ekspire');
  await useCode(user.id, 'verify', body.code);
  await query('UPDATE users SET phone_verified_at=? WHERE id=?', [new Date(), user.id]);
  res.json(await openSession(user));
});

auth.post('/resend-code', mailByPhone, async (req, res) => {
  const body = parse(z.object({ phone }), req.body);
  const user = await byPhone(body.phone);
  if (user && !user.phone_verified_at) await sendCode(user, 'verify');
  res.json({ message: 'Si kont lan egziste, yon kòd voye' });
});

// Jwè: telefòn oswa imèl + modpas. Estaf: imèl + modpas (san 2 etap, desizyon mèt pwojè a).
auth.post('/login', loginLimit, async (req, res) => {
  const body = parse(z.object({
    identifier: z.string().max(190), password: z.string().max(128),
  }), req.body);
  const byEmail = body.identifier.includes('@');
  const id = parse(byEmail ? email : phone, body.identifier);
  const [user] = await query(
    `SELECT * FROM users WHERE ${byEmail ? 'email' : 'phone'}=? AND deleted_at IS NULL`, [id],
  );
  if (!user || !(await verifyPassword(body.password, user.password_hash))) {
    fail(401, 'BAD_CREDENTIALS', 'Idantifyan oswa modpas pa bon');
  }
  if (user.blocked) fail(403, 'BLOCKED', 'Kont sa a bloke');
  if (!user.phone_verified_at) {
    await sendCode(user, 'verify');
    fail(403, 'PHONE_NOT_VERIFIED', 'Verifye imèl ou anvan');
  }
  if (user.role !== 'player' && !byEmail) fail(403, 'STAFF_EMAIL_ONLY', 'Estaf yo konekte ak imèl yo');
  res.json(await openSession(user));
});

auth.post('/logout', authenticate, async (req, res) => {
  await query('DELETE FROM sessions WHERE token_hash=?', [req.tokenHash]);
  res.status(204).end();
});

auth.post('/forgot-password', mailByPhone, async (req, res) => {
  const body = parse(z.object({ phone }), req.body);
  const user = await byPhone(body.phone);
  if (user) await sendCode(user, 'reset').catch(() => {});
  res.json({ message: 'Si kont lan egziste, yon kòd voye' });
});

auth.post('/reset-password', codeLimit, async (req, res) => {
  const body = parse(z.object({ phone, code, password }), req.body);
  const user = await byPhone(body.phone);
  if (!user) fail(400, 'BAD_CODE', 'Kòd la pa bon oswa li ekspire');
  await useCode(user.id, 'reset', body.code);
  await query('UPDATE users SET password_hash=?, phone_verified_at=COALESCE(phone_verified_at, ?) WHERE id=?',
    [await hashPassword(body.password), new Date(), user.id]);
  await query('DELETE FROM sessions WHERE user_id=?', [user.id]);
  res.json({ message: 'Modpas la chanje' });
});
