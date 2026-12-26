// Tès entegrasyon. Bezwen yon baz done VID ki rele *_test (li efase tout tab yo).
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

process.env.NODE_ENV = 'test';
process.env.PAYMENT_PROVIDER = 'mock';

const { config } = await import('../src/config.js');
const { pool, query } = await import('../src/db.js');
const { createApp } = await import('../src/app.js');
const { mock } = await import('../src/services/providers/mock.js');
const { mailer } = await import('../src/services/mailer.js');
const { startAttempt, answer, currentQuestion, sweepAttempts } = await import('../src/services/quiz.js');
const { expireStalePayments } = await import('../src/services/payments.js');
const { closeFinishedMonths, leaderboard } = await import('../src/services/leaderboard.js');
const { hashPassword } = await import('../src/lib/crypto.js');
const { monthKey } = await import('../src/lib/time.js');
const { activeSubjects } = await import('../src/subjects.js');

let base, server;
async function api(path, { body, token, method, csv } = {}) {
  const res = await fetch(`${base}/api${path}`, {
    method: method ?? (body || csv ? 'POST' : 'GET'),
    headers: {
      ...(token && { authorization: `Bearer ${token}` }),
      'content-type': csv ? 'text/csv' : 'application/json',
    },
    body: csv ?? (body && JSON.stringify(body)),
  });
  const type = res.headers.get('content-type') || '';
  return { status: res.status, body: type.includes('json') ? await res.json() : await res.text() };
}

async function register(name, phone) {
  const email = `j${phone.replace(/\D/g, '').slice(-8)}@example.com`;
  await api('/auth/register', { body: { name, phone, email, password: 'modpas-sekre', acceptRules: true, isAdult: true } });
  assert.equal(mailer.last.to, email);
  const code = /\d{6}/.exec(mailer.last.text)[0];
  const r = await api('/auth/verify-phone', { body: { phone, code } });
  assert.equal(r.status, 200);
  return r.body;
}

async function pay(token) {
  const { body } = await api('/payments', { token, method: 'POST' });
  mock.pay(body.orderId);
  const v = await api(`/payments/${body.orderId}/verify`, { token, method: 'POST' });
  assert.equal(v.body.status, 'confirmed');
  return body.orderId;
}

/** Jwe yon tès; `good` = kantite bon repons, `ms` = tan pa kesyon. */
async function play(userId, start, good = 20, ms = 1000) {
  let t = new Date(start);
  let state = await startAttempt(userId, t);
  let n = 0;
  while (state.status === 'in_progress') {
    const [q] = await query('SELECT * FROM attempt_questions WHERE attempt_id=? AND position=?',
      [state.attemptId, state.position]);
    const right = q.option_order.indexOf(String(q.correct_index));
    t = new Date(t.getTime() + ms);
    state = await answer(userId, { position: state.position, choice: n++ < good ? right : (right + 1) % 4 }, t);
  }
  return state;
}

let SUBJECTS;

const haiti = (iso) => new Date(`${iso}-05:00`); // lè Pòtoprens an ivè

before(async () => {
  assert.match(config.db.database, /_test$/, 'DB_NAME dwe fini ak _test');
  await query('SET FOREIGN_KEY_CHECKS=0');
  const conn = await pool.getConnection();
  await conn.query('SET FOREIGN_KEY_CHECKS=0');
  for (const row of await query('SHOW TABLES', [], conn)) await conn.query(`DROP TABLE \`${Object.values(row)[0]}\``);
  const schema = await readFile(new URL('../sql/schema.sql', import.meta.url), 'utf8');
  for (const s of schema.replace(/^\s*--.*$/gm, '').split(';')) if (s.trim()) await conn.query(s);
  await conn.query('SET FOREIGN_KEY_CHECKS=1');
  conn.release();

  SUBJECTS = await activeSubjects();
  const now = new Date();
  for (const difficulty of ['easy', 'medium', 'hard']) {
    for (let i = 0; i < 64; i++) {
      await query(
        `INSERT INTO questions (body,option_a,option_b,option_c,option_d,correct_index,difficulty,category,created_at,updated_at,
           body_fr,option_a_fr,option_b_fr,option_c_fr,option_d_fr) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [`${difficulty} ${i}`, 'w', 'x', 'y', 'z', i % 4, difficulty, SUBJECTS[i % SUBJECTS.length], now, now, `fr ${difficulty} ${i}`, 'wf', 'xf', 'yf', 'zf'],
      );
    }
  }
  server = createApp().listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  server?.close();
  await pool.end();
});

describe('USFAH-Kwiz', () => {
  let ana, bob;

  it('enskripsyon ak verifikasyon telefòn; yon kont pa nimewo', async () => {
    ana = await register('Ana Pierre', '37000001');
    bob = await register('Bob Jean', '+509 3700-0002');
    const dup = await api('/auth/register', {
      body: { name: 'Lòt', phone: '37000001', email: 'lot@example.com', password: 'modpas-sekre', acceptRules: true, isAdult: true },
    });
    assert.equal(dup.status, 409);
    const sameMail = await api('/auth/register', {
      body: { name: 'Lòt', phone: '37000077', email: 'J37000001@example.com', password: 'modpas-sekre', acceptRules: true, isAdult: true },
    });
    assert.equal(sameMail.body.error.code, 'EMAIL_TAKEN');
  });

  it('tès la pa louvri san peman konfime', async () => {
    const r = await api('/attempts', { token: ana.token, method: 'POST' });
    assert.equal(r.status, 402);
    const p = await api('/payments', { token: ana.token, method: 'POST' });
    const v = await api(`/payments/${p.body.orderId}/verify`, { token: ana.token, method: 'POST' });
    assert.equal(v.body.status, 'pending');
    assert.equal((await api('/attempts', { token: ana.token, method: 'POST' })).status, 402);
  });

  it('montan ki pa egal pa konfime', async () => {
    const p = await api('/payments', { token: ana.token, method: 'POST' });
    mock.pay(p.body.orderId, { amount: 1 });
    const v = await api(`/payments/${p.body.orderId}/verify`, { token: ana.token, method: 'POST' });
    assert.equal(v.body.status, 'pending');
  });

  it('peman ki rete an atant plis pase 24è vin echwe; sa ki pi fre yo rete an atant', async () => {
    const gad = await register('Gad Peman', '37000035');
    const fresh = await api('/payments', { token: gad.token, method: 'POST' });
    const stale = await api('/payments', { token: gad.token, method: 'POST' });
    await query('UPDATE payments SET created_at=? WHERE order_id=?',
      [new Date(Date.now() - 25 * 3600_000), stale.body.orderId]);

    await expireStalePayments(new Date(Date.now() - 24 * 3600_000));

    const list = (await api('/payments', { token: gad.token })).body.payments;
    assert.equal(list.find((p) => p.orderId === stale.body.orderId).status, 'failed');
    assert.equal(list.find((p) => p.orderId === fresh.body.orderId).status, 'pending');
  });

  it('chak repons bay yon tchèk/kwa, san janm revele bon repons lan lè li mal', async () => {
    const kim = await register('Kim Fidbak', '37000036');
    await pay(kim.token);
    const state = await startAttempt(kim.user.id, new Date());

    const [q1] = await query('SELECT * FROM attempt_questions WHERE attempt_id=? AND position=1', [state.attemptId]);
    const wrong1 = (q1.option_order.indexOf(String(q1.correct_index)) + 1) % 4;
    const afterWrong = await answer(kim.user.id, { position: 1, choice: wrong1 }, new Date());
    assert.equal(afterWrong.wasCorrect, false);
    assert.ok(!JSON.stringify(afterWrong).match(/correct_index|correctIndex/i));

    const [q2] = await query('SELECT * FROM attempt_questions WHERE attempt_id=? AND position=2', [state.attemptId]);
    const right2 = q2.option_order.indexOf(String(q2.correct_index));
    const afterGood = await answer(kim.user.id, { position: 2, choice: right2 }, new Date());
    assert.equal(afterGood.wasCorrect, true);
  });

  it('rekapitilasyon tès la ak ofri repase pou mwatye pri a (yon sèl fwa, sèlman apre yon tès pri plen)', async () => {
    const lea = await register('Lea Repase', '37000037');
    await pay(lea.token);
    const done = await play(lea.user.id, new Date(), 5);

    const review = await api(`/attempts/${done.attemptId}/review`, { token: lea.token });
    assert.equal(review.status, 200);
    assert.equal(review.body.questions.length, 20);
    assert.ok(review.body.questions.some((r) => r.correct === true));
    assert.ok(review.body.questions.some((r) => r.correct === false));
    assert.ok(!JSON.stringify(review.body).match(/correct_index|correctIndex/i));
    assert.equal(review.body.retry.priceHtg, config.retryPriceHtg);

    // Yon lòt kont pa ka wè rekapitilasyon tès sa a
    const outsider = await register('Dehors Moun', '37000038');
    assert.equal((await api(`/attempts/${done.attemptId}/review`, { token: outsider.token })).status, 404);

    // Kreye epi konfime peman repase a: pri redui, makè sou tès orijinal la
    const retryPay = await api(`/attempts/${done.attemptId}/retry-payment`, { token: lea.token, method: 'POST' });
    assert.equal(retryPay.status, 201);
    assert.equal(retryPay.body.amount, config.retryPriceHtg);
    mock.pay(retryPay.body.orderId);
    await api(`/payments/${retryPay.body.orderId}/verify`, { token: lea.token, method: 'POST' });

    // Ofri a disparèt apre li itilize l yon fwa
    const after = await api(`/attempts/${done.attemptId}/review`, { token: lea.token });
    assert.equal(after.body.retry, null);
    const blocked = await api(`/attempts/${done.attemptId}/retry-payment`, { token: lea.token, method: 'POST' });
    assert.equal(blocked.body.error.code, 'ALREADY_USED');

    // Tès ki soti nan peman repase a gen kesyon diferan ak premye a
    const retryDone = await play(lea.user.id, new Date(Date.now() + 1000), 20);
    const q1 = await query('SELECT question_id FROM attempt_questions WHERE attempt_id=?', [done.attemptId]);
    const q2 = await query('SELECT question_id FROM attempt_questions WHERE attempt_id=?', [retryDone.attemptId]);
    assert.ok(!q1.some((a) => q2.some((b) => b.question_id === a.question_id)));

    // Yon tès ki soti nan yon repase pa ka li menm ofri yon lòt repase pou 50 goud
    const reviewOfRetry = await api(`/attempts/${retryDone.attemptId}/review`, { token: lea.token });
    assert.equal(reviewOfRetry.body.retry, null);
  });

  it('imèl konfimasyon peman voye yon sèl fwa, pa pou peman ki rejte', async () => {
    const fay = await register('Fay Peman', '37000033');
    mailer.last = null;
    const orderId = await pay(fay.token);
    assert.equal(mailer.last.to, fay.user.email);
    assert.match(mailer.last.text, new RegExp(`${config.priceHtg} goud`));
    mailer.last = null;
    // Menm peman an deja konfime: dezyèm apèl la pa voye yon lòt imèl
    await api(`/payments/${orderId}/verify`, { token: fay.token, method: 'POST' });
    assert.equal(mailer.last, null);
  });

  it('menm konfimasyon de fwa bay yon sèl tès; repons yo pa parèt; nòt maksimòm 295', async () => {
    const orderId = await pay(ana.token);
    await api(`/payments/${orderId}/verify`, { token: ana.token, method: 'POST' });
    const first = await api('/attempts', { token: ana.token, method: 'POST' });
    assert.equal(first.status, 200);
    assert.ok(!JSON.stringify(first.body).match(/correct|points|difficulty/));
    const again = await api('/attempts', { token: ana.token, method: 'POST' });
    assert.equal(again.body.attemptId, first.body.attemptId, 'retounen nan menm tès la');
    const mix = await query(
      `SELECT q.category, q.difficulty FROM attempt_questions aq JOIN questions q ON q.id=aq.question_id
       WHERE aq.attempt_id=?`, [first.body.attemptId]);
    const count = (key) => mix.reduce((m, r) => ({ ...m, [r[key]]: (m[r[key]] ?? 0) + 1 }), {});
    assert.deepEqual(count('difficulty'), { easy: 7, medium: 7, hard: 6 });
    assert.equal(Object.keys(count('category')).length, SUBJECTS.length, 'tout matyè yo');
    assert.ok(Object.values(count('category')).every((n) => n === 2 || n === 3), 'ekilibre');
    const done = await play(ana.user.id, new Date());
    assert.equal(done.score, 295);
    assert.equal((await api('/attempts', { token: ana.token, method: 'POST' })).status, 402);
    // Imèl rezilta a voye apre tès la fini
    assert.equal(mailer.last.to, ana.user.email);
    assert.match(mailer.last.text, /295\/295/);
  });

  it('repons apre tan an pa konte; tès abandone a fèmen', async () => {
    await pay(bob.token);
    const t0 = haiti('2026-10-10T10:00:00');
    const s = await startAttempt(bob.user.id, t0);
    const late = await answer(bob.user.id, { position: 1, choice: 0 }, new Date(t0.getTime() + 60_000));
    assert.equal(late.position, 2);
    const [q] = await query('SELECT * FROM attempt_questions WHERE attempt_id=? AND position=1', [s.attemptId]);
    assert.equal(q.chosen_index, null);
    assert.equal(q.awarded, 0);
    assert.equal((await currentQuestion(bob.user.id, new Date(t0.getTime() + 65_000))).secondsLeft, 15);
    await sweepAttempts(new Date(t0.getTime() + 31 * 60_000));
    const [a] = await query('SELECT * FROM attempts WHERE id=?', [s.attemptId]);
    assert.equal(a.status, 'finished');
    assert.equal(a.score, 0);
    // Imèl rezilta a voye menm pou tès abandone sweepAttempts fèmen yo
    assert.equal(mailer.last.to, bob.user.email);
    assert.match(mailer.last.text, /0\/295/);
  });

  it('klasman: pi bon tès, egalite pa dire, limit minwi; fèmti mwa a', async () => {
    // Ana: de tès an novanm (pa adisyone). Bob: menm nòt, pi vit.
    await pay(ana.token); await play(ana.user.id, haiti('2026-11-05T10:00:00'), 10, 3000);
    await pay(ana.token); await play(ana.user.id, haiti('2026-11-06T10:00:00'), 5);
    await pay(bob.token); await play(bob.user.id, haiti('2026-11-07T10:00:00'), 20, 2000);
    // Fini apre minwi 30 novanm => desanm
    await pay(ana.token); await play(ana.user.id, haiti('2026-11-30T23:59:50'), 20, 1000);

    const nov = await leaderboard('2026-11');
    assert.deepEqual(nov.map((r) => r.user_id), [bob.user.id, ana.user.id]);
    assert.equal(nov[0].score, 295);
    assert.equal(monthKey(haiti('2026-11-30T23:59:59')), '2026-11');

    await closeFinishedMonths(haiti('2026-12-01T00:05:00'));
    await closeFinishedMonths(haiti('2026-12-01T00:06:00'));
    const winners = await query(`SELECT * FROM winners WHERE month_key='2026-11'`);
    assert.equal(winners.length, 1);
    assert.equal(winners[0].user_id, bob.user.id);
    assert.equal(winners[0].prize_htg, 10000);
    assert.equal((await api('/winners')).status, 401, 'kont obligatwa');
    assert.equal((await api('/leaderboard')).status, 401);
    const pub = await api('/winners', { token: ana.token });
    assert.equal(pub.body.winners.find((w) => w.month === '2026-11').name, 'B. J.');
  });

  it('admin: imèl + modpas, CSV, diskalifikasyon, pa gen dwa jwe', async () => {
    const now = new Date();
    await query(
      `INSERT INTO users (name,phone,email,password_hash,role,prize_ineligible,phone_verified_at,rules_accepted_at,created_at)
       VALUES ('Adm','+50937000009','adm@example.com',?,'admin',TRUE,?,?,?)`,
      [await hashPassword('modpas-sekre'), now, now, now],
    );
    const cred = { identifier: 'ADM@example.com', password: 'modpas-sekre' };
    const byPhone = await api('/auth/login', { body: { ...cred, identifier: '37000009' } });
    assert.equal(byPhone.body.error.code, 'STAFF_EMAIL_ONLY');
    const login = await api('/auth/login', { body: cred });
    assert.equal(login.status, 200);
    const token = login.body.token;

    assert.equal((await api('/admin/users', { token: ana.token })).status, 403);
    assert.equal((await api('/payments', { token, method: 'POST' })).status, 403);

    const bad = await api('/admin/questions/import', { token, csv: 'question,a,b,c,d,correct,difficulty,category\nQ?,1,2,3,4,Z,fasil,x\n' });
    assert.equal(bad.status, 400);
    const ok = await api('/admin/questions/import', { token, csv: 'question,a,b,c,d,correct,difficulty,category,question_fr,a_fr,b_fr,c_fr,d_fr\n"Kapital Ayiti, se?",Jakmèl,Pòtoprens,Okap,Jeremi,B,fasil,istwa ayiti,Capitale?,Jacmel,Port-au-Prince,Cap,Jérémie\n' });
    assert.equal(ok.body.imported, 1);

    const { body } = await api('/admin/winners', { token });
    const w = body.winners.find((x) => x.month_key === '2026-11');
    const dq = await api(`/admin/winners/${w.id}/disqualify`, { token, body: { reason: 'fwod' } });
    assert.equal(dq.body.nextUserId, ana.user.id);

    const csv = await api('/admin/reports/payments.csv', { token });
    assert.match(csv.body, /order_id/);

    // Rezime kòb antre a monte menm kantite ak yon nouvo peman konfime
    const before = (await api('/admin/payments/summary', { token })).body;
    const gigi = await register('Gigi Rezime', '37000034');
    await pay(gigi.token);
    const after = (await api('/admin/payments/summary', { token })).body;
    assert.equal(after.allTimeTotal, before.allTimeTotal + config.priceHtg);
    assert.equal(after.allTimeCount, before.allTimeCount + 1);
    assert.equal(after.monthTotal, before.monthTotal + config.priceHtg);
    assert.equal(after.monthCount, before.monthCount + 1);
  });

  it('matyè: admin ka kreye/chanje non/dezaktive/efase yon matyè', async () => {
    const [adm] = await query(`SELECT * FROM users WHERE phone='+50937000009'`);
    const token = 'jeton-tes-matye';
    await query('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (SHA2(?,256),?,?)',
      [token, adm.id, new Date(Date.now() + 60_000)]);

    // Yon editè ka wè lis la, men se admin sèlman ki ka modifye l
    await register('Edi Tè', '37000060');
    await query(`UPDATE users SET role='editor' WHERE phone='+50937000060'`);
    // Estaf yo konekte ak imèl yo, pa telefòn
    const editorLogin = await api('/auth/login', { body: { identifier: 'j37000060@example.com', password: 'modpas-sekre' } });
    const editorToken = editorLogin.body.token;
    assert.equal((await api('/admin/subjects', { token: editorToken })).status, 200);
    assert.equal((await api('/admin/subjects', { token: editorToken, method: 'POST', body: { name: 'Literati' } })).status, 403);

    // Kreye yon nouvo matyè, pa ka gen de ak menm non
    const created = await api('/admin/subjects', { token, method: 'POST', body: { name: 'Literati' } });
    assert.equal(created.status, 201);
    const dup = await api('/admin/subjects', { token, method: 'POST', body: { name: 'Literati' } });
    assert.equal(dup.body.error.code, 'ALREADY_EXISTS');

    // Konfigirasyon piblik la gen nouvo matyè a
    assert.ok((await api('/config')).body.subjects.includes('Literati'));

    // Yon kesyon ka itilize l
    const q = await api('/admin/questions', { token, method: 'POST', body: {
      body: 'Ki woman...?', options: ['A', 'B', 'C', 'D'], bodyFr: 'Quel roman...?', optionsFr: ['A', 'B', 'C', 'D'],
      correctIndex: 0, difficulty: 'easy', category: 'LITERATI',
    } });
    assert.equal(q.status, 201);

    // Yon matyè ki pa egziste refize
    const bad = await api('/admin/questions', { token, method: 'POST', body: {
      body: 'X?', options: ['A', 'B', 'C', 'D'], bodyFr: 'X?', optionsFr: ['A', 'B', 'C', 'D'],
      correctIndex: 0, difficulty: 'easy', category: 'Pa Egziste',
    } });
    assert.equal(bad.body.error.code, 'BAD_SUBJECT');

    // Pa ka efase yon matyè ki gen kesyon ladan l; dezaktive l pito
    assert.equal((await api('/admin/subjects/Literati', { token, method: 'DELETE' })).body.error.code, 'IN_USE');
    const off = await api('/admin/subjects/Literati', { token, method: 'PATCH', body: { active: false } });
    assert.equal(off.status, 200);
    assert.ok(!(await api('/config')).body.subjects.includes('Literati'));

    // Chanje non an mete ajou kesyon ki te deja la yo
    const renamed = await api('/admin/subjects/Literati', { token, method: 'PATCH', body: { name: 'Lèt ak Literati', active: true } });
    assert.equal(renamed.body.name, 'Lèt ak Literati');
    const [moved] = await query(`SELECT category FROM questions WHERE id=?`, [q.body.id]);
    assert.equal(moved.category, 'Lèt ak Literati');

    // Efase apre ou retire kesyon an mache
    await api(`/admin/questions/${q.body.id}`, { token, method: 'PATCH', body: { category: 'Istwa Ayiti' } });
    assert.equal((await api('/admin/subjects/Lèt ak Literati', { token, method: 'DELETE' })).status, 204);
    assert.equal((await api('/admin/subjects/Lèt ak Literati', { token, method: 'DELETE' })).status, 404);
  });

  it('Groq: kesyon yo antre dezaktive, sa ki pa bon yo rejte', async () => {
    const [adm] = await query(`SELECT * FROM users WHERE phone='+50937000009'`);
    const token = 'jeton-tes-groq';
    await query('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (SHA2(?,256),?,?)',
      [token, adm.id, new Date(Date.now() + 60_000)]);
    const realFetch = globalThis.fetch;
    config.groqApiKey = 'fo-kle';
    const content = JSON.stringify({ questions: [
      { body: 'Ki kapital Ayiti?', correct: 'Pòtoprens', wrong: ['Okap', 'Jakmèl', 'Jeremi'],
        fr: { body: 'Quelle est la capitale ?', correct: 'Port-au-Prince', wrong: ['Cap', 'Jacmel', 'Jérémie'] } },
      { body: 'Kesyon ak repons doub?', correct: 'A', wrong: ['A', 'B', 'C'],
        fr: { body: 'Question double ?', correct: 'A', wrong: ['A', 'B', 'C'] } },
    ] });
    globalThis.fetch = (url, opts) => String(url).includes('api.groq.com')
      ? Promise.resolve(Response.json({ choices: [{ message: { content } }] }))
      : realFetch(url, opts);
    try {
      const r = await api('/admin/questions/generate', { token, body: { topic: 'Istwa Ayiti', difficulty: 'easy', count: 2 } });
      assert.equal(r.body.created, 1);
      const [q] = await query(`SELECT * FROM questions WHERE body='Ki kapital Ayiti?'`);
      assert.equal(q.active, 0);
      assert.equal([q.option_a, q.option_b, q.option_c, q.option_d][q.correct_index], 'Pòtoprens');
      assert.equal([q.option_a_fr, q.option_b_fr, q.option_c_fr, q.option_d_fr][q.correct_index], 'Port-au-Prince');
      assert.equal((await api('/admin/questions/generate', { token: 'x', body: {} })).status, 401);
    } finally {
      globalThis.fetch = realFetch;
    }
  });


  it('Plop Plop: peman, webhook siyen, retrait san doub peman', async () => {
    const { createHmac } = await import('node:crypto');
    const realFetch = globalThis.fetch;
    let paid = false, withdrawMode = 'timeout', reference;
    const sent = [];
    Object.assign(config.plopplop, { clientId: 'pp_tes', clientSecret: 'sekre', payouts: true });
    config.paymentProvider = 'plopplop';
    globalThis.fetch = async (url, opts) => {
      if (!String(url).startsWith(config.plopplop.baseUrl)) return realFetch(url, opts);
      const path = new URL(url).pathname;
      const body = JSON.parse(opts.body);
      sent.push({ path, body });
      if (path === '/api/paiement-marchand') return Response.json({ status: true, url: null, transaction_id: '1' });
      if (path === '/api/paiement-verify') {
        // Fòma reyèl: montan an tèks, `id_transaction`, san `refference_id`
        return Response.json({ trans_status: paid ? 'ok' : 'no', montant: String(config.priceHtg),
          id_transaction: `PM_${body.refference_id}` });
      }
      if (path.startsWith('/api/auth/marchand/') || path.startsWith('/api/withdraw/')) {
        assert.ok(opts.headers['x-access-token'], 'x-access-token obligatwa');
        assert.equal(opts.headers.Authorization, undefined);
      }
      if (path === '/api/auth/marchand') return Response.json({ success: true, token: 't' });
      if (path.endsWith('withdrawal-token')) {
        const expected = createHmac('sha256', 'sekre')
          .update([body.amount, body.method, body.recipient, body.reference, body.timestamp].join('|')).digest('hex');
        assert.equal(body.withdrawal_signature, expected);
        return Response.json({ success: true, withdrawal_token: 'w' });
      }
      if (path === '/api/withdraw/marchand') {
        if (withdrawMode === 'timeout') throw new Error('timeout');
        return Response.json({ success: true, data: { status: 'success', api_reference: '999' } });
      }
      return Response.json({ success: true, data: { status: 'success', transaction_id: '555' } });
    };
    try {
      const cara = await register('Cara Noel', '37000021');
      const p = await api('/payments', { token: cara.token, body: { method: 'moncash_ussd' } });
      assert.equal(p.status, 201);
      assert.equal(sent[0].body.phone_number, '50937000021');
      reference = p.body.orderId;

      paid = true;
      const raw = JSON.stringify({ event: 'transaction.status_changed', transaction: { reference_id: reference } });
      const hook = (signature) => realFetch(`${base}/api/webhooks/plopplop`, {
        method: 'POST', body: raw, headers: { 'content-type': 'application/json', 'x-webhook-signature': signature },
      });
      assert.equal((await hook('sha256=fo')).status, 401);
      assert.equal((await hook(`sha256=${createHmac('sha256', 'sekre').update(raw).digest('hex')}`)).status, 200);
      let row;
      for (let i = 0; i < 50 && row?.status !== 'confirmed'; i++) {
        await new Promise((r) => setTimeout(r, 20));
        [row] = await query('SELECT status FROM payments WHERE order_id=?', [reference]);
      }
      assert.equal(row.status, 'confirmed');
      // Yon dezyèm peman dwe konfime tou (idantifyan tranzaksyon yo diferan)
      const p2 = await api('/payments', { token: cara.token, body: { method: 'moncash' } });
      const v2 = await api(`/payments/${p2.body.orderId}/verify`, { token: cara.token, method: 'POST' });
      assert.equal(v2.body.status, 'confirmed');

      const { payWinner, checkPayout } = await import('../src/services/payouts.js');
      const [w] = await query(`SELECT * FROM winners WHERE status='pending' LIMIT 1`);
      assert.equal((await payWinner(null, w.id, 'moncash')).payout, 'pending');
      await assert.rejects(payWinner(null, w.id, 'moncash'), { code: 'PAYOUT_PENDING' });
      assert.equal((await checkPayout(null, w.id)).payout, 'success');
      const [done] = await query('SELECT * FROM winners WHERE id=?', [w.id]);
      assert.equal(done.status, 'paid');
      await assert.rejects(payWinner(null, w.id, 'moncash'), { code: 'NOT_PENDING' });
      assert.equal(sent.filter((x) => x.path === '/api/withdraw/marchand').length, 1);
    } finally {
      globalThis.fetch = realFetch;
      config.paymentProvider = 'mock';
      config.plopplop.payouts = false;
    }
  });


  it('efase kont: done pèsonèl yo disparèt', async () => {
    const dan = await register('Dan Efase', '37000031');
    const r = await api('/me', { token: dan.token, method: 'DELETE', body: { password: 'modpas-sekre' } });
    assert.equal(r.status, 204);
    const [u] = await query('SELECT * FROM users WHERE id=?', [dan.user.id]);
    assert.equal(u.email, null);
    assert.equal(u.phone, null);
    assert.equal((await api('/me', { token: dan.token })).status, 401);
  });

  it('chanje modpas: ansyen modpas obligatwa, lòt sesyon dekonekte, sa a rete', async () => {
    const eli = await register('Eli Modpas', '37000032');
    const token2 = (await api('/auth/login', { body: { identifier: '37000032', password: 'modpas-sekre' } })).body.token;

    const bad = await api('/me/password', { token: eli.token, method: 'PATCH', body: { currentPassword: 'pa-bon', newPassword: 'nouvo-modpas-long' } });
    assert.equal(bad.body.error.code, 'BAD_CREDENTIALS');

    const ok = await api('/me/password', { token: eli.token, method: 'PATCH', body: { currentPassword: 'modpas-sekre', newPassword: 'nouvo-modpas-long' } });
    assert.equal(ok.status, 200);

    // Sesyon ki te sèvi pou chanje a rete valab; lòt sesyon an dekonekte
    assert.equal((await api('/me', { token: eli.token })).status, 200);
    assert.equal((await api('/me', { token: token2 })).status, 401);

    // Ansyen modpas la pa mache ankò; nouvo a mache
    assert.equal((await api('/auth/login', { body: { identifier: '37000032', password: 'modpas-sekre' } })).status, 401);
    assert.equal((await api('/auth/login', { body: { identifier: '37000032', password: 'nouvo-modpas-long' } })).status, 200);
  });

  it('yon jwè pa janm wè menm kesyon an de fwa; san kesyon nèf, pa gen peman', async () => {
    const eve = await register('Eve Aza', '37000041');
    const seen = [];
    let tests = 0;
    // 64 kesyon pa nivo: 9 tès (7 fasil, 7 mwayen), apre sa pa gen ase ankò
    for (;;) {
      const p = await api('/payments', { token: eve.token, method: 'POST' });
      if (p.status !== 201) {
        assert.equal(p.body.error.code, 'NO_NEW_QUESTIONS');
        break;
      }
      mock.pay(p.body.orderId);
      await api(`/payments/${p.body.orderId}/verify`, { token: eve.token, method: 'POST' });
      const s = await startAttempt(eve.user.id);
      const rows = await query('SELECT body FROM attempt_questions WHERE attempt_id=?', [s.attemptId]);
      seen.push(...rows.map((r) => r.body));
      await play(eve.user.id, new Date());
      assert.ok(++tests < 20);
    }
    assert.equal(tests, 9);
    assert.equal(seen.length, 9 * 20);
    assert.equal(new Set(seen).size, seen.length, 'okenn repetisyon');
  });


  it('jwè a chwazi lang tès la; franse a rete lè li retounen', async () => {
    const fre = await register('Frè Lang', '37000052');
    const p = await api('/payments', { token: fre.token, method: 'POST' });
    mock.pay(p.body.orderId);
    await api(`/payments/${p.body.orderId}/verify`, { token: fre.token, method: 'POST' });
    assert.equal((await api('/attempts', { token: fre.token, body: { lang: 'en' } })).status, 400);
    const first = await api('/attempts', { token: fre.token, body: { lang: 'fr' } });
    assert.equal(first.body.lang, 'fr');
    assert.match(first.body.question, /^fr /);
    assert.deepEqual([...first.body.options].sort(), ['wf', 'xf', 'yf', 'zf']);
    const again = await api('/attempts', { token: fre.token, body: { lang: 'ht' } });
    assert.equal(again.body.lang, 'fr');
  });

});
