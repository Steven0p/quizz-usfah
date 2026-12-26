import { config } from '../config.js';
import { pool, query, tx } from '../db.js';
import { audit } from '../lib/audit.js';
import { monthKey, previousMonthKey } from '../lib/time.js';
import { sweepAttempts } from './quiz.js';

// Pi bon tès chak jwè, apre sa: nòt, dire, lè li fini
const RANKED = `
  WITH best AS (
    SELECT a.*, ROW_NUMBER() OVER (
      PARTITION BY a.user_id ORDER BY a.score DESC, a.duration_ms, a.finished_at, a.id) AS rn
    FROM attempts a JOIN users u ON u.id = a.user_id
    WHERE a.month_key = ? AND a.status = 'finished'
      AND u.prize_ineligible = FALSE AND u.blocked = FALSE AND u.deleted_at IS NULL
  )
  SELECT ROW_NUMBER() OVER (ORDER BY b.score DESC, b.duration_ms, b.finished_at, b.id) AS rank_no,
         b.user_id, b.id AS attempt_id, b.score, b.duration_ms, u.name
  FROM best b JOIN users u ON u.id = b.user_id
  WHERE b.rn = 1
  ORDER BY rank_no`;

export async function leaderboard(month, conn = pool) {
  const [closed] = await query('SELECT 1 FROM month_closures WHERE month_key=?', [month], conn);
  if (!closed) return query(RANKED, [month], conn);
  return query(
    `SELECT r.*, u.name FROM rankings r JOIN users u ON u.id = r.user_id
     WHERE r.month_key=? ORDER BY r.rank_no`,
    [month], conn,
  );
}

export async function closeMonth(month) {
  return tx(async (conn) => {
    const r = await query(
      'INSERT IGNORE INTO month_closures (month_key, closed_at) VALUES (?,?)', [month, new Date()], conn,
    );
    if (!r.affectedRows) return false;
    const rows = await query(RANKED, [month], conn);
    if (rows.length) {
      await query(
        'INSERT INTO rankings (month_key, rank_no, user_id, attempt_id, score, duration_ms) VALUES ?',
        [rows.map((x) => [month, x.rank_no, x.user_id, x.attempt_id, x.score, x.duration_ms])], conn,
      );
      await query(
        'INSERT INTO winners (month_key, user_id, rank_no, prize_htg, updated_at) VALUES (?,?,1,?,?)',
        [month, rows[0].user_id, config.prizeHtg, new Date()], conn,
      );
    }
    await audit(null, 'month.closed', 'month', month, { players: rows.length }, conn);
    return true;
  });
}

/** Fèmen mwa pase a (ak nenpòt mwa ki te rate) 2 minit apre minwi. */
export async function closeFinishedMonths(now = new Date()) {
  await sweepAttempts(now);
  const limit = previousMonthKey(monthKey(new Date(now - 2 * 60_000)));
  const pending = await query(
    `SELECT DISTINCT month_key FROM attempts
     WHERE month_key IS NOT NULL AND month_key <= ?
       AND month_key NOT IN (SELECT month_key FROM month_closures)
     ORDER BY month_key`,
    [limit],
  );
  for (const { month_key } of pending) await closeMonth(month_key);
}
