import { Router } from 'express';
import { z } from 'zod';
import { config } from '../config.js';
import { query, tx } from '../db.js';
import { hashPassword, verifyPassword } from '../lib/crypto.js';
import { fail, parse } from '../lib/errors.js';
import { limiter } from '../lib/limit.js';
import { monthKey } from '../lib/time.js';
import { activeSubjects } from '../subjects.js';
import { authenticate, playerOnly } from '../middleware/auth.js';
import { leaderboard } from '../services/leaderboard.js';
import { createPayment, createRetryPayment, verifyPayment } from '../services/payments.js';
import { mock } from '../services/providers/mock.js';
import { answer, attemptReview, currentQuestion, startAttempt } from '../services/quiz.js';
import { password, publicUser } from './auth.js';

export const player = Router();
const me = Router();
player.use(['/me', '/payments', '/attempts', '/leaderboard', '/winners'], authenticate);
player.use(me);

me.get('/me', (req, res) => res.json(publicUser(req.user)));

me.patch('/me', async (req, res) => {
  const { publishConsent } = parse(z.object({ publishConsent: z.boolean() }), req.body);
  await query('UPDATE users SET publish_consent=? WHERE id=?', [publishConsent, req.user.id]);
  res.json({ publishConsent });
});

// Chanje modpas: egzije ansyen modpas la; dekonekte tout lòt sesyon (sa a rete valab)
const passwordChangeLimit = limiter({ skipSuccessfulRequests: true, limit: 10, keyGenerator: (req) => `me-password|${req.user.id}` });
me.patch('/me/password', passwordChangeLimit, async (req, res) => {
  const { currentPassword, newPassword } = parse(
    z.object({ currentPassword: z.string().max(128), newPassword: password }).strict(), req.body,
  );
  if (!(await verifyPassword(currentPassword, req.user.password_hash))) fail(401, 'BAD_CREDENTIALS', 'Ansyen modpas la pa bon');
  await query('UPDATE users SET password_hash=? WHERE id=?', [await hashPassword(newPassword), req.user.id]);
  await query('DELETE FROM sessions WHERE user_id=? AND token_hash != ?', [req.user.id, req.tokenHash]);
  res.json({ message: 'Modpas la chanje' });
});

// Efase kont: done pèsonèl yo efase, dosye peman yo rete (kontabilite)
me.delete('/me', async (req, res) => {
  const { password } = parse(z.object({ password: z.string().max(128) }), req.body);
  if (!(await verifyPassword(password, req.user.password_hash))) fail(401, 'BAD_CREDENTIALS', 'Modpas pa bon');
  await tx(async (conn) => {
    await query(
      `UPDATE users SET name='Kont efase', phone=NULL, email=NULL, password_hash='-',
       publish_consent=FALSE, deleted_at=? WHERE id=?`, [new Date(), req.user.id], conn,
    );
    await query('UPDATE payments SET payer=NULL WHERE user_id=?', [req.user.id], conn);
    await query('DELETE FROM sessions WHERE user_id=?', [req.user.id], conn);
    await query('DELETE FROM otp_codes WHERE user_id=?', [req.user.id], conn);
  });
  res.status(204).end();
});

// Pa plis pase 6 demann peman pa jwè chak 15 minit
const paymentLimit = limiter({ limit: 6, keyGenerator: (req) => String(req.user.id) });

me.post('/payments', playerOnly, paymentLimit, async (req, res) => {
  const body = parse(z.object({ method: z.string().max(20).optional(), phone: z.string().max(20).optional() }), req.body);
  res.status(201).json(await createPayment(req.user, body));
});

me.post('/payments/:orderId/verify', async (req, res) => {
  const [own] = await query('SELECT id FROM payments WHERE order_id=? AND user_id=?',
    [req.params.orderId, req.user.id]);
  if (!own) fail(404, 'NOT_FOUND', 'Peman an pa egziste');
  res.json({ status: await verifyPayment(req.params.orderId) });
});

// Devlopman sèlman: similye yon peman ak founisè mock la (config.js entèdi mock an pwodiksyon)
if (config.paymentProvider === 'mock') {
  me.post('/payments/:orderId/mock-pay', async (req, res) => {
    const [own] = await query(
      `SELECT amount_htg FROM payments WHERE order_id=? AND user_id=? AND provider='mock'`,
      [req.params.orderId, req.user.id]);
    if (!own) fail(404, 'NOT_FOUND', 'Peman an pa egziste');
    mock.pay(req.params.orderId, { amount: own.amount_htg });
    res.json({ status: await verifyPayment(req.params.orderId) });
  });
}

me.get('/payments', async (req, res) => {
  const payments = await query(
    `SELECT p.order_id AS orderId, p.amount_htg AS amount, p.status, p.created_at AS createdAt,
            a.id IS NOT NULL AS used
     FROM payments p LEFT JOIN attempts a ON a.payment_id=p.id
     WHERE p.user_id=? ORDER BY p.id DESC LIMIT 100`, [req.user.id],
  );
  res.json({ payments, availableTests: payments.filter((p) => p.status === 'confirmed' && !p.used).length });
});

me.post('/attempts', playerOnly, async (req, res) => {
  const { lang } = parse(z.object({ lang: z.enum(['ht', 'fr']).default('ht') }), req.body ?? {});
  res.json(await startAttempt(req.user.id, new Date(), lang));
});
me.get('/attempts/current', playerOnly, async (req, res) => res.json(await currentQuestion(req.user.id)));
me.post('/attempts/current/answer', playerOnly, async (req, res) => {
  const body = parse(z.object({
    position: z.number().int().positive(),
    choice: z.number().int().min(0).max(3).nullable(),
  }), req.body);
  res.json(await answer(req.user.id, body));
});

me.get('/attempts', async (req, res) => {
  const attempts = await query(
    `SELECT id, status, score, started_at AS startedAt, finished_at AS finishedAt,
            duration_ms AS durationMs, month_key AS month
     FROM attempts WHERE user_id=? AND status<>'in_progress' ORDER BY id DESC LIMIT 100`, [req.user.id],
  );
  const month = monthKey(new Date());
  const row = (await leaderboard(month)).find((r) => r.user_id === req.user.id);
  res.json({ attempts, month, rank: row?.rank_no ?? null });
});

const attemptId = (req) => parse(z.coerce.number().int().positive(), req.params.id);

me.get('/attempts/:id/review', async (req, res) => res.json(await attemptReview(req.user.id, attemptId(req))));

// Repase tès la pou mwatye pri a: sèlman si premye a te fini e li te koute pri plen an
me.post('/attempts/:id/retry-payment', playerOnly, paymentLimit, async (req, res) => {
  const body = parse(z.object({ method: z.string().max(20).optional(), phone: z.string().max(20).optional() }), req.body ?? {});
  res.status(201).json(await createRetryPayment(req.user, attemptId(req), body));
});

// ---- /config piblik (paj règleman); klasman ak gayan mande yon kont ----
player.get('/config', async (_req, res) => res.json({
  priceHtg: config.priceHtg, prizeHtg: config.prizeHtg,
  questions: config.mix.easy + config.mix.medium + config.mix.hard,
  secondsPerQuestion: config.secondsPerQuestion, points: config.points, subjects: await activeSubjects(),
  mockPayments: config.paymentProvider === 'mock',
  paymentMethods: config.paymentProvider === 'plopplop' ? config.plopplop.methods : [],
}));

player.get('/leaderboard', async (req, res) => {
  const { month } = parse(z.object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional() }), req.query);
  const key = month ?? monthKey(new Date());
  const rows = await leaderboard(key);
  res.json({
    month: key,
    ranking: rows.slice(0, 100).map((r) => ({
      rank: r.rank_no, name: r.name, score: r.score, durationMs: r.duration_ms,
    })),
  });
});

const initials = (name) => name.split(/\s+/).map((w) => `${w[0].toUpperCase()}.`).join(' ');
player.get('/winners', async (_req, res) => {
  const rows = await query(
    `SELECT w.month_key, w.prize_htg, w.status, u.name, u.publish_consent
     FROM winners w JOIN users u ON u.id=w.user_id
     WHERE w.status<>'disqualified' ORDER BY w.month_key DESC`,
  );
  res.json({
    winners: rows.map((w) => ({
      month: w.month_key, prizeHtg: w.prize_htg, paid: w.status === 'paid',
      name: w.publish_consent ? w.name : initials(w.name),
    })),
  });
});
