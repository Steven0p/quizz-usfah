import express, { Router } from 'express';
import { parse as parseCsv } from 'csv-parse/sync';
import { z } from 'zod';
import { query, tx } from '../db.js';
import { audit } from '../lib/audit.js';
import { toCsv } from '../lib/csv.js';
import { fail, parse } from '../lib/errors.js';
import { monthKey } from '../lib/time.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { leaderboard } from '../services/leaderboard.js';
import { generateQuestions } from '../services/groq.js';
import { activeSubjects, findSubject } from '../subjects.js';
import { checkPayout, payWinner } from '../services/payouts.js';
import { sendCode, useCode } from '../services/codes.js';

export const admin = Router();
admin.use(authenticate);
const editors = requireRole('editor', 'admin');
const admins = requireRole('admin');

const id = (req) => parse(z.coerce.number().int().positive(), req.params.id);
const page = (req) => (parse(z.coerce.number().int().positive().default(1), req.query.page) - 1) * 100;
const monthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
const text = (max) => z.string().trim().min(1).max(max);

// ---- bank kesyon (F7) ----
const choices = z.array(text(200)).length(4)
  .refine((o) => new Set(o).size === 4, 'repons yo dwe diferan');
const question = z.object({
  body: text(500),
  options: choices,
  bodyFr: text(500), // vèsyon franse a, repons yo nan menm lòd
  optionsFr: choices,
  correctIndex: z.number().int().min(0).max(3),
  difficulty: z.enum(['easy', 'medium', 'hard']),
  category: text(60), // rezoud kont lis matyè aktif yo apre (resolveCategory)
  active: z.boolean().default(true),
});

/** Aksepte "enfomatik", elatriye; refize yon matyè ki pa egziste oswa ki dezaktive. */
async function resolveCategory(raw, subjects) {
  const name = findSubject(subjects ?? await activeSubjects(), raw);
  if (!name) fail(400, 'BAD_SUBJECT', 'Matyè sa a pa egziste oswa li dezaktive');
  return name;
}

async function insertQuestion(conn, q) {
  const now = new Date();
  const r = await query(
    `INSERT INTO questions (body, option_a, option_b, option_c, option_d, correct_index,
       difficulty, category, active, created_at, updated_at,
       body_fr, option_a_fr, option_b_fr, option_c_fr, option_d_fr)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [q.body, ...q.options, q.correctIndex, q.difficulty, q.category || null, q.active, now, now,
      q.bodyFr, ...q.optionsFr], conn,
  );
  return r.insertId;
}

admin.get('/questions', editors, async (req, res) => {
  res.json({ questions: await query('SELECT * FROM questions ORDER BY id DESC LIMIT 100 OFFSET ?', [page(req)]) });
});

admin.post('/questions', editors, async (req, res) => {
  const q = parse(question, req.body);
  q.category = await resolveCategory(q.category);
  const newId = await tx(async (conn) => {
    const n = await insertQuestion(conn, q);
    await audit(req.user.id, 'question.create', 'question', n, q, conn);
    return n;
  });
  res.status(201).json({ id: newId });
});

admin.patch('/questions/:id', editors, async (req, res) => {
  const qid = id(req);
  const patch = parse(question.partial().extend({ active: z.boolean().optional() }), req.body);
  if (patch.category !== undefined) patch.category = await resolveCategory(patch.category);
  await tx(async (conn) => {
    const [cur] = await query('SELECT * FROM questions WHERE id=? FOR UPDATE', [qid], conn);
    if (!cur) fail(404, 'NOT_FOUND', 'Kesyon an pa egziste');
    const next = {
      body: cur.body,
      options: [cur.option_a, cur.option_b, cur.option_c, cur.option_d],
      bodyFr: cur.body_fr,
      optionsFr: [cur.option_a_fr, cur.option_b_fr, cur.option_c_fr, cur.option_d_fr],
      correctIndex: cur.correct_index, difficulty: cur.difficulty,
      category: cur.category, active: Boolean(cur.active), ...patch,
    };
    await query(
      `UPDATE questions SET body=?, option_a=?, option_b=?, option_c=?, option_d=?, correct_index=?,
       difficulty=?, category=?, active=?, updated_at=?,
       body_fr=?, option_a_fr=?, option_b_fr=?, option_c_fr=?, option_d_fr=? WHERE id=?`,
      [next.body, ...next.options, next.correctIndex, next.difficulty, next.category || null,
        next.active, new Date(), next.bodyFr, ...next.optionsFr, qid], conn,
    );
    await audit(req.user.id, 'question.update', 'question', qid, { before: cur, patch }, conn);
  });
  res.json({ id: qid });
});

// Kesyon AI yo antre dezaktive: yon editè dwe verifye chak youn anvan li aktive l
admin.post('/questions/generate', editors, async (req, res) => {
  const body = parse(z.object({
    topic: text(60),
    difficulty: z.enum(['easy', 'medium', 'hard']),
    count: z.number().int().min(1).max(20),
  }), req.body);
  const topic = await resolveCategory(body.topic);
  const generated = await generateQuestions({ ...body, topic });
  const created = await tx(async (conn) => {
    let n = 0;
    for (const q of generated) {
      const [dup] = await query('SELECT id FROM questions WHERE body=?', [q.body], conn);
      if (dup) continue;
      await insertQuestion(conn, { ...q, category: topic, active: false });
      n++;
    }
    await audit(req.user.id, 'question.generate', 'question', 'groq', { ...body, created: n }, conn);
    return n;
  });
  res.status(201).json({ created });
});

const LETTERS = { A: 0, B: 1, C: 2, D: 3 };
const LEVELS = { fasil: 'easy', mwayen: 'medium', difisil: 'hard' };

admin.post('/questions/import', editors, express.text({ type: 'text/csv', limit: '2mb' }), async (req, res) => {
  let records;
  try {
    records = parseCsv(req.body, {
      columns: (h) => h.map((c) => c.trim().toLowerCase()), bom: true, skip_empty_lines: true, trim: true,
    });
  } catch {
    fail(400, 'BAD_CSV', 'Fichye CSV a pa bon (Content-Type: text/csv)');
  }
  const errors = [];
  const valid = [];
  records.forEach((r, i) => {
    const p = question.safeParse({
      body: r.question, options: [r.a, r.b, r.c, r.d],
      bodyFr: r.question_fr, optionsFr: [r.a_fr, r.b_fr, r.c_fr, r.d_fr],
      correctIndex: LETTERS[r.correct?.toUpperCase()],
      difficulty: LEVELS[r.difficulty?.toLowerCase()],
      category: r.category,
    });
    if (p.success) valid.push({ ...p.data, line: i + 2 });
    else errors.push({ line: i + 2, field: p.error.issues[0].path.join('.') });
  });
  const subjects = await activeSubjects();
  for (const q of valid) {
    const name = findSubject(subjects, q.category);
    if (name) q.category = name;
    else errors.push({ line: q.line, field: 'category' });
  }
  // Tout oswa anyen, pou pa gen enpòtasyon a mwatye
  if (errors.length) return res.status(400).json({ error: { code: 'BAD_ROWS', message: 'Gen liy ki pa bon' }, errors });
  await tx(async (conn) => {
    for (const q of valid) await insertQuestion(conn, q);
    await audit(req.user.id, 'question.import', 'question', 'csv', { count: valid.length }, conn);
  });
  res.status(201).json({ imported: valid.length });
});

// ---- matyè yo (F10) ----
admin.get('/subjects', editors, async (_req, res) => {
  res.json({
    subjects: await query('SELECT name, active, created_at AS createdAt FROM subjects ORDER BY name'),
  });
});

admin.post('/subjects', admins, async (req, res) => {
  const { name } = parse(z.object({ name: text(60) }), req.body);
  const now = new Date();
  try {
    await query('INSERT INTO subjects (name, active, created_at, updated_at) VALUES (?,TRUE,?,?)', [name, now, now]);
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') fail(409, 'ALREADY_EXISTS', 'Yon matyè ak non sa a deja egziste');
    throw err;
  }
  await audit(req.user.id, 'subject.create', 'subject', name, { name });
  res.status(201).json({ name });
});

admin.patch('/subjects/:name', admins, async (req, res) => {
  const current = decodeURIComponent(req.params.name);
  const patch = parse(z.object({ name: text(60).optional(), active: z.boolean().optional() }).strict(), req.body);
  const next = await tx(async (conn) => {
    const [cur] = await query('SELECT * FROM subjects WHERE name=? FOR UPDATE', [current], conn);
    if (!cur) fail(404, 'NOT_FOUND', 'Matyè sa a pa egziste');
    const nextName = patch.name ?? cur.name;
    if (nextName !== cur.name) {
      const [dup] = await query('SELECT 1 FROM subjects WHERE name=?', [nextName], conn);
      if (dup) fail(409, 'ALREADY_EXISTS', 'Yon matyè ak non sa a deja egziste');
      // Chanje non an tout kote li itilize, pou kesyon ki deja la yo pa pèdi matyè yo
      await query('UPDATE questions SET category=? WHERE category=?', [nextName, cur.name], conn);
      await query('UPDATE subjects SET name=? WHERE name=?', [nextName, cur.name], conn);
    }
    if (patch.active !== undefined) await query('UPDATE subjects SET active=? WHERE name=?', [patch.active, nextName], conn);
    await query('UPDATE subjects SET updated_at=? WHERE name=?', [new Date(), nextName], conn);
    await audit(req.user.id, 'subject.update', 'subject', nextName, { before: cur, patch }, conn);
    return nextName;
  });
  res.json({ name: next });
});

admin.delete('/subjects/:name', admins, async (req, res) => {
  const name = decodeURIComponent(req.params.name);
  await tx(async (conn) => {
    const [cur] = await query('SELECT * FROM subjects WHERE name=? FOR UPDATE', [name], conn);
    if (!cur) fail(404, 'NOT_FOUND', 'Matyè sa a pa egziste');
    const [{ n }] = await query('SELECT COUNT(*) AS n FROM questions WHERE category=?', [name], conn);
    if (n > 0) fail(409, 'IN_USE', 'Gen kesyon ki sèvi ak matyè sa a. Dezaktive l pito, oswa chanje kesyon yo anvan');
    await query('DELETE FROM subjects WHERE name=?', [name], conn);
    await audit(req.user.id, 'subject.delete', 'subject', name, null, conn);
  });
  res.status(204).end();
});

// ---- tablo administratè (F8) ----
admin.get('/users', admins, async (req, res) => {
  res.json({
    users: await query(
      `SELECT id, name, phone, email, role, blocked, flagged_reason AS flaggedReason, created_at AS createdAt
       FROM users WHERE deleted_at IS NULL ORDER BY id DESC LIMIT 100 OFFSET ?`, [page(req)],
    ),
  });
});

admin.patch('/users/:id', admins, async (req, res) => {
  const uid = id(req);
  const patch = parse(z.object({
    role: z.enum(['player', 'editor', 'admin']).optional(),
    blocked: z.boolean().optional(),
    flaggedReason: z.string().max(255).nullable().optional(),
  }).strict(), req.body);
  if (uid === req.user.id) fail(400, 'SELF_EDIT', 'Ou pa ka modifye pwòp kont ou');
  await tx(async (conn) => {
    const [u] = await query('SELECT * FROM users WHERE id=? FOR UPDATE', [uid], conn);
    if (!u) fail(404, 'NOT_FOUND', 'Kont lan pa egziste');
    if (patch.role !== undefined) {
      const staff = patch.role !== 'player';
      await query('UPDATE users SET role=?, prize_ineligible=prize_ineligible OR ? WHERE id=?', [patch.role, staff, uid], conn);
    }
    if (patch.blocked !== undefined) await query('UPDATE users SET blocked=? WHERE id=?', [patch.blocked, uid], conn);
    if (patch.flaggedReason !== undefined) {
      await query('UPDATE users SET flagged_reason=? WHERE id=?', [patch.flaggedReason, uid], conn);
    }
    if (patch.role !== undefined || patch.blocked) await query('DELETE FROM sessions WHERE user_id=?', [uid], conn);
    await audit(req.user.id, 'user.update', 'user', uid, patch, conn);
  });
  res.json({ id: uid });
});

const PAYMENTS_SQL = `SELECT p.id, p.order_id, p.provider, p.provider_txn_id, p.amount_htg, p.status,
  p.created_at, p.confirmed_at, u.id AS user_id, u.name, u.phone
  FROM payments p JOIN users u ON u.id=p.user_id ORDER BY p.id DESC`;

admin.get('/payments', admins, async (req, res) => {
  res.json({ payments: await query(`${PAYMENTS_SQL} LIMIT 100 OFFSET ?`, [page(req)]) });
});

// Rezime kòb ki antre: total mwa a ak total tout tan, sèlman peman konfime yo
admin.get('/payments/summary', admins, async (_req, res) => {
  const rows = await query(`SELECT amount_htg, confirmed_at FROM payments WHERE status='confirmed'`);
  const month = monthKey(new Date());
  const monthRows = rows.filter((r) => monthKey(r.confirmed_at) === month);
  const sum = (rs) => rs.reduce((s, r) => s + r.amount_htg, 0);
  res.json({
    month, monthTotal: sum(monthRows), monthCount: monthRows.length,
    allTimeTotal: sum(rows), allTimeCount: rows.length,
  });
});

// Ranbousman an fèt alamen kay founisè a; isit la nou anrejistre l
admin.post('/payments/:id/refund', admins, async (req, res) => {
  const pid = id(req);
  const { reason } = parse(z.object({ reason: text(255) }), req.body);
  await tx(async (conn) => {
    const [p] = await query('SELECT * FROM payments WHERE id=? FOR UPDATE', [pid], conn);
    if (!p || p.status !== 'confirmed') fail(409, 'NOT_REFUNDABLE', 'Sèlman yon peman konfime ka ranbouse');
    const [used] = await query(`SELECT status FROM attempts WHERE payment_id=?`, [pid], conn);
    if (used && used.status !== 'void') fail(409, 'ALREADY_USED', 'Peman sa a deja sèvi pou yon tès. Anile tès la anvan');
    await query(`UPDATE payments SET status='refunded' WHERE id=?`, [pid], conn);
    await audit(req.user.id, 'payment.refund', 'payment', pid, { reason }, conn);
  });
  res.json({ id: pid, status: 'refunded' });
});

admin.get('/attempts', admins, async (req, res) => {
  res.json({
    attempts: await query(
      `SELECT a.*, u.name FROM attempts a JOIN users u ON u.id=a.user_id ORDER BY a.id DESC LIMIT 100 OFFSET ?`,
      [page(req)],
    ),
  });
});

admin.post('/attempts/:id/void', admins, async (req, res) => {
  const aid = id(req);
  const { reason } = parse(z.object({ reason: text(255) }), req.body);
  await tx(async (conn) => {
    const [a] = await query('SELECT * FROM attempts WHERE id=? FOR UPDATE', [aid], conn);
    if (!a || a.status === 'void') fail(409, 'NOT_VOIDABLE', 'Tès sa a pa ka anile');
    await query(`UPDATE attempts SET status='void' WHERE id=?`, [aid], conn);
    await audit(req.user.id, 'attempt.void', 'attempt', aid, { reason, score: a.score }, conn);
  });
  res.json({ id: aid, status: 'void' });
});

admin.get('/winners', admins, async (_req, res) => {
  res.json({
    winners: await query(
      `SELECT w.*, u.name, u.phone, u.flagged_reason FROM winners w JOIN users u ON u.id=w.user_id
       ORDER BY w.month_key DESC, w.rank_no`,
    ),
  });
});

async function pendingWinner(conn, wid) {
  const [w] = await query('SELECT * FROM winners WHERE id=? FOR UPDATE', [wid], conn);
  if (!w || w.status !== 'pending') fail(409, 'NOT_PENDING', 'Gayan sa a pa an atant');
  if (w.payout_status === 'pending') fail(409, 'PAYOUT_PENDING', 'Yon peman an kou: verifye l anvan');
  return w;
}

admin.post('/winners/:id/pay', admins, async (req, res) => {
  const wid = id(req);
  const { proof } = parse(z.object({ proof: text(255) }), req.body);
  await tx(async (conn) => {
    await pendingWinner(conn, wid);
    await query(`UPDATE winners SET status='paid', payment_proof=?, updated_at=? WHERE id=?`, [proof, new Date(), wid], conn);
    await audit(req.user.id, 'winner.paid', 'winner', wid, { proof }, conn);
  });
  res.json({ id: wid, status: 'paid' });
});

admin.post('/winners/:id/disqualify', admins, async (req, res) => {
  const wid = id(req);
  const { reason } = parse(z.object({ reason: text(255) }), req.body);
  const nextUserId = await tx(async (conn) => {
    const w = await pendingWinner(conn, wid);
    await query(`UPDATE winners SET status='disqualified', reason=?, updated_at=? WHERE id=?`, [reason, new Date(), wid], conn);
    const [next] = await query(
      `SELECT r.user_id, r.rank_no FROM rankings r JOIN users u ON u.id=r.user_id
       WHERE r.month_key=? AND r.rank_no>? AND u.blocked=FALSE AND u.deleted_at IS NULL
         AND u.prize_ineligible=FALSE ORDER BY r.rank_no LIMIT 1`,
      [w.month_key, w.rank_no], conn,
    );
    if (next) {
      await query('INSERT INTO winners (month_key, user_id, rank_no, prize_htg, updated_at) VALUES (?,?,?,?,?)',
        [w.month_key, next.user_id, next.rank_no, w.prize_htg, new Date()], conn);
    }
    await audit(req.user.id, 'winner.disqualified', 'winner', wid, { reason }, conn);
    return next?.user_id ?? null;
  });
  res.json({ id: wid, status: 'disqualified', nextUserId });
});

// Lajan k ap soti: yon nouvo kòd pa imèl, pa sèlman sesyon an
admin.post('/payout-code', admins, async (req, res) => {
  await sendCode(req.user, 'payout');
  res.json({ message: 'Nou voye yon kòd sou imèl ou' });
});

admin.post('/winners/:id/payout', admins, async (req, res) => {
  const wid = id(req);
  const body = parse(z.object({ method: z.enum(['moncash', 'natcash']), code: z.string().regex(/^\d{6}$/) }), req.body);
  await useCode(req.user.id, 'payout', body.code);
  res.json(await payWinner(req.user.id, wid, body.method));
});

admin.post('/winners/:id/payout-check', admins, async (req, res) => {
  res.json(await checkPayout(req.user.id, id(req)));
});

admin.get('/audit', admins, async (req, res) => {
  res.json({ entries: await query('SELECT * FROM audit_log ORDER BY id DESC LIMIT 100 OFFSET ?', [page(req)]) });
});

// ---- rapò (F9) ----
const sendCsv = (res, name, csv) => res.type('text/csv').attachment(name).send(`\uFEFF${csv}`);

admin.get('/reports/payments.csv', admins, async (_req, res) => {
  const rows = await query(PAYMENTS_SQL);
  sendCsv(res, 'peman.csv', toCsv(
    ['id', 'order_id', 'provider', 'provider_txn_id', 'amount_htg', 'status', 'created_at', 'confirmed_at', 'name', 'phone'],
    rows,
  ));
});

admin.get('/reports/leaderboard.csv', admins, async (req, res) => {
  const month = parse(monthSchema, req.query.month);
  const rows = await leaderboard(month);
  sendCsv(res, `klasman-${month}.csv`, toCsv(['rank_no', 'user_id', 'name', 'score', 'duration_ms'], rows));
});
