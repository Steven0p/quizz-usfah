import { config } from '../config.js';
import { pool, query, tx } from '../db.js';
import { shuffle } from '../lib/crypto.js';
import { fail } from '../lib/errors.js';
import { haitiDay, monthKey } from '../lib/time.js';
import { renderEmail } from '../lib/emailTemplate.js';
import { activeSubjects } from '../subjects.js';
import { mailer } from './mailer.js';

const maxScore = config.points.easy * config.mix.easy
  + config.points.medium * config.mix.medium + config.points.hard * config.mix.hard;

/** Voye imèl rezilta a apre tès la fini. Pa dwe janm kraze repons API a. */
async function emailScore(userId, score) {
  try {
    const [user] = await query('SELECT name, email FROM users WHERE id=?', [userId]);
    if (!user?.email) return;
    const html = renderEmail({
      heading: 'Rezilta tès ou',
      lines: [
        `Bonjou ${user.name},`,
        `Ou fèk fini yon tès sou USFAH-Kwiz. Pi bon tès ou nan mwa a konte pou klasman an ak pou genyen pri a. Kontinye eseye pou amelyore nòt ou!`,
      ],
      stat: { value: `${score}/${maxScore}`, label: 'PWEN' },
      cta: { text: 'Wè klasman an', url: `${config.siteUrl}/klasman` },
    });
    await mailer.send(
      user.email,
      'Rezilta tès USFAH-Kwiz ou',
      `Bonjou ${user.name},\n\n`
      + `Ou fèk fini yon tès sou USFAH-Kwiz. Nòt ou: ${score}/${maxScore} pwen.\n\n`
      + `Pi bon tès ou nan mwa a konte pou klasman an ak pou genyen pri a. Kontinye eseye pou amelyore nòt ou!\n\n`
      + `USFAH-Kwiz`,
      html,
    );
  } catch (err) {
    console.error('emailScore echwe:', err.message);
  }
}

/**
 * Kesyon jwè a PA JANM wè: ni menm kesyon an, ni yon kopi ki gen menm tèks la
 * (egzanp yon CSV ki enpòte de fwa). Tout ansyen tès konte, menm sa ki anile.
 */
async function freshQuestions(userId, conn = pool) {
  const seen = await query(
    `SELECT aq.question_id, aq.body, q.body AS source FROM attempt_questions aq
     JOIN attempts a ON a.id = aq.attempt_id JOIN questions q ON q.id = aq.question_id
     WHERE a.user_id = ?`,
    [userId], conn,
  );
  const ids = new Set(seen.map((r) => r.question_id));
  // aq.body ka an franse; source se vèsyon kreyòl la
  const texts = new Set(seen.flatMap((r) => [sameText(r.body), sameText(r.source)]));
  const subjects = await activeSubjects(conn);
  if (!subjects.length) return [];
  const rows = await query(
    // Se sèlman kesyon ki gen toude lang yo: tout jwè gen menm bank kesyon an
    'SELECT * FROM questions WHERE active=TRUE AND body_fr IS NOT NULL AND category IN (?)', [subjects], conn,
  );
  return shuffle(rows).filter((q) => {
    const text = sameText(q.body);
    if (ids.has(q.id) || texts.has(text)) return false;
    texts.add(text); // pa de kopi nan menm tès la
    return true;
  });
}
const sameText = (s) => s.toLowerCase().replace(/\s+/g, ' ').trim();

/** Konbyen tès konplè ak kesyon nèf jwè sa a ka pase ankò. */
export async function testsAvailable(userId) {
  const fresh = await freshQuestions(userId);
  return Math.min(...Object.entries(config.mix)
    .filter(([, n]) => n > 0)
    .map(([level, n]) => Math.floor(fresh.filter((q) => q.difficulty === level).length / n)));
}

/**
 * Chwazi kesyon yo o aza: menm kantite fasil/mwayen/difisil pou tout moun,
 * ak matyè yo pataje ekilibre. Si yon matyè manke kesyon nèf nan yon nivo,
 * yon lòt matyè ranplase l (nivo a pa chanje).
 */
async function pickQuestions(userId, conn) {
  const fresh = await freshQuestions(userId, conn);
  const levels = shuffle(Object.entries(config.mix).flatMap(([level, n]) => Array(n).fill(level)));
  const order = shuffle(await activeSubjects(conn));
  const used = new Set();
  return levels.map((level, i) => {
    const subject = order[i % order.length];
    const free = (q) => q.difficulty === level && !used.has(q.id);
    const q = fresh.find((x) => free(x) && x.category === subject) ?? fresh.find(free);
    if (!q) fail(503, 'NOT_ENOUGH_QUESTIONS', 'Pa gen ase kesyon nèf pou ou kounye a. Peman ou a rete valab');
    used.add(q.id);
    return q;
  });
}

const limitMs = () => config.secondsPerQuestion * 1000;
const deadline = (q) => new Date(q.served_at.getTime() + limitMs() + config.graceMs);

/** Fèmen tès la: nòt = sòm pwen sèvè a bay yo. */
async function finish(conn, attempt, at) {
  const [{ score }] = await query(
    'SELECT COALESCE(SUM(awarded),0) AS score FROM attempt_questions WHERE attempt_id=?',
    [attempt.id], conn,
  );
  await query(
    `UPDATE attempts SET status='finished', score=?, finished_at=?, duration_ms=?, month_key=? WHERE id=?`,
    [Number(score), at, at - attempt.started_at, monthKey(at), attempt.id], conn,
  );
  return { finished: true, score: Number(score), attemptId: attempt.id };
}

/**
 * Avanse tès la jiska eta aktyèl la: kesyon ki depase tan yo vin san repons,
 * epi pwochen kesyon an "sèvi" (kwonomèt li kòmanse) si serve=true.
 * Dwe rele anndan yon tranzaksyon ki deja bloke ranje attempt la.
 */
async function advance(conn, attempt, now, serve = true) {
  if (now >= attempt.expires_at) return finish(conn, attempt, attempt.expires_at);
  const open = await query(
    'SELECT * FROM attempt_questions WHERE attempt_id=? AND answered_at IS NULL ORDER BY position',
    [attempt.id], conn,
  );
  for (const [i, q] of open.entries()) {
    if (q.served_at && now > deadline(q)) {
      await query(
        'UPDATE attempt_questions SET answered_at=? WHERE attempt_id=? AND position=?',
        [deadline(q), attempt.id, q.position], conn,
      );
      if (i === open.length - 1) return finish(conn, attempt, deadline(q));
      continue;
    }
    if (!q.served_at && serve) {
      q.served_at = now;
      await query(
        'UPDATE attempt_questions SET served_at=? WHERE attempt_id=? AND position=?',
        [now, attempt.id, q.position], conn,
      );
    }
    return { finished: false, attempt, question: q };
  }
  return finish(conn, attempt, now);
}

/** Sa sèlman kite sèvè a: pa gen okenn enfòmasyon sou bon repons lan. */
function view(state, now) {
  if (state.finished) return { status: 'finished', attemptId: state.attemptId, score: state.score };
  const q = state.question;
  const options = typeof q.options === 'string' ? JSON.parse(q.options) : q.options;
  const left = q.served_at.getTime() + limitMs() - now.getTime();
  return {
    status: 'in_progress',
    attemptId: state.attempt.id,
    lang: state.attempt.lang,
    position: q.position,
    total: config.mix.easy + config.mix.medium + config.mix.hard,
    question: q.body,
    options: [...q.option_order].map((i) => options[Number(i)]),
    secondsLeft: Math.max(0, Math.ceil(left / 1000)),
  };
}

const lockOpenAttempt = async (conn, userId) => (await query(
  `SELECT * FROM attempts WHERE user_id=? AND status='in_progress' FOR UPDATE`, [userId], conn,
))[0];

export function startAttempt(userId, now = new Date(), lang = 'ht') {
  return tx(async (conn) => {
    // Bloke itilizatè a pou de klik an menm tan pa kreye de tès
    await query('SELECT id FROM users WHERE id=? FOR UPDATE', [userId], conn);
    const open = await lockOpenAttempt(conn, userId);
    if (open) {
      const state = await advance(conn, open, now);
      if (!state.finished) return view(state, now);
    }

    if (config.dailyAttemptLimit) {
      const recent = await query(
        'SELECT started_at FROM attempts WHERE user_id=? AND started_at > ?',
        [userId, new Date(now - 48 * 3600_000)], conn,
      );
      const today = recent.filter((a) => haitiDay(a.started_at) === haitiDay(now)).length;
      if (today >= config.dailyAttemptLimit) fail(429, 'DAILY_LIMIT', 'Ou rive nan limit tès pou jodi a');
    }

    const [payment] = await query(
      `SELECT p.id FROM payments p LEFT JOIN attempts a ON a.payment_id = p.id
       WHERE p.user_id=? AND p.status='confirmed' AND a.id IS NULL
       ORDER BY p.confirmed_at LIMIT 1 FOR UPDATE`,
      [userId], conn,
    );
    if (!payment) fail(402, 'PAYMENT_REQUIRED', 'Ou dwe peye anvan ou pase tès la');

    const picked = await pickQuestions(userId, conn);

    const expiresAt = new Date(now.getTime() + config.attemptMaxMinutes * 60_000);
    const { insertId } = await query(
      'INSERT INTO attempts (user_id, payment_id, started_at, expires_at, lang) VALUES (?,?,?,?,?)',
      [userId, payment.id, now, expiresAt, lang], conn,
    );
    const rows = shuffle(picked).map((q, i) => [
      insertId, i + 1, q.id, shuffle([0, 1, 2, 3]).join(''), lang === 'fr' ? q.body_fr : q.body,
      JSON.stringify(lang === 'fr'
        ? [q.option_a_fr, q.option_b_fr, q.option_c_fr, q.option_d_fr]
        : [q.option_a, q.option_b, q.option_c, q.option_d]),
      q.correct_index, config.points[q.difficulty],
    ]);
    await query(
      `INSERT INTO attempt_questions
       (attempt_id, position, question_id, option_order, body, options, correct_index, points) VALUES ?`,
      [rows], conn,
    );
    const attempt = { id: insertId, started_at: now, expires_at: expiresAt, lang };
    return view(await advance(conn, attempt, now), now);
  });
}

export async function currentQuestion(userId, now = new Date()) {
  const result = await tx(async (conn) => {
    const attempt = await lockOpenAttempt(conn, userId);
    if (!attempt) fail(404, 'NO_ATTEMPT', 'Ou pa gen tès ki ouvè');
    return view(await advance(conn, attempt, now), now);
  });
  if (result.status === 'finished') await emailScore(userId, result.score);
  return result;
}

export async function answer(userId, { position, choice }, now = new Date()) {
  const result = await tx(async (conn) => {
    const attempt = await lockOpenAttempt(conn, userId);
    if (!attempt) fail(404, 'NO_ATTEMPT', 'Ou pa gen tès ki ouvè');
    const state = await advance(conn, attempt, now, false);
    if (state.finished) return view(state, now);
    const q = state.question;
    // Repons an reta oswa doub: pa konte, men montre eta aktyèl la
    if (q.position !== position || !q.served_at) return view(await advance(conn, attempt, now), now);

    const chosen = choice === null ? null : Number(q.option_order[choice]);
    const wasCorrect = chosen === q.correct_index;
    await query(
      `UPDATE attempt_questions SET answered_at=?, chosen_index=?, awarded=?
       WHERE attempt_id=? AND position=?`,
      [now, chosen, wasCorrect ? q.points : 0, attempt.id, position], conn,
    );
    return { ...view(await advance(conn, attempt, now), now), wasCorrect };
  });
  if (result.status === 'finished') await emailScore(userId, result.score);
  return result;
}

/**
 * Rekapitilasyon apre tès la fini: pou chak kesyon, si repons li te bon, ak sa li te reponn.
 * PA JANM voye bon repons lan lè li twonpe: sèl bagay ki kite sèvè a se pwòp chwa jwè a.
 */
export async function attemptReview(userId, attemptId) {
  const [attempt] = await query(
    `SELECT a.id, a.status, p.amount_htg FROM attempts a JOIN payments p ON p.id = a.payment_id
     WHERE a.id=? AND a.user_id=?`, [attemptId, userId],
  );
  if (!attempt) fail(404, 'NOT_FOUND', 'Tès sa a pa egziste');
  if (attempt.status === 'in_progress') fail(409, 'IN_PROGRESS', 'Tès sa a poko fini');

  const rows = await query(
    `SELECT position, body, options, chosen_index, correct_index FROM attempt_questions
     WHERE attempt_id=? ORDER BY position`, [attemptId],
  );
  const questions = rows.map((q) => {
    const options = typeof q.options === 'string' ? JSON.parse(q.options) : q.options;
    return {
      position: q.position,
      question: q.body,
      correct: q.chosen_index !== null && q.chosen_index === q.correct_index,
      yourAnswer: q.chosen_index === null ? null : options[q.chosen_index],
    };
  });

  let retry = null;
  if (attempt.status === 'finished' && attempt.amount_htg === config.priceHtg) {
    const [already] = await query(
      `SELECT id FROM payments WHERE retry_of_attempt_id=? AND status='confirmed'`, [attemptId],
    );
    if (!already) retry = { priceHtg: config.retryPriceHtg };
  }
  return { questions, retry };
}

/** Fèmen tès moun abandone yo. */
export async function sweepAttempts(now = new Date()) {
  const stale = await query(
    `SELECT id FROM attempts WHERE status='in_progress' AND expires_at <= ?`, [now], pool,
  );
  for (const { id } of stale) {
    const result = await tx(async (conn) => {
      const [a] = await query(
        `SELECT * FROM attempts WHERE id=? AND status='in_progress' FOR UPDATE`, [id], conn,
      );
      if (!a) return null;
      return { ...(await finish(conn, a, a.expires_at)), userId: a.user_id };
    });
    if (result) await emailScore(result.userId, result.score);
  }
}
