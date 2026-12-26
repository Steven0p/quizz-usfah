import { createApp } from './app.js';
import { config } from './config.js';
import { pool, query } from './db.js';
import { closeFinishedMonths } from './services/leaderboard.js';
import { expireStalePayments, verifyPayment } from './services/payments.js';

/** Travay chak minit. Re-verifye peman yo si jwè a pa t retounen sou sit la. */
async function jobs() {
  const now = new Date();
  await closeFinishedMonths(now);
  const pending = await query(
    // Sa ki poko janm verifye (oswa ki verifye depi pi lontan) pase an premye: yon pil peman vid pa ka bloke lòt yo
    `SELECT order_id FROM payments WHERE status='pending' AND created_at > ?
     ORDER BY checked_at IS NOT NULL, checked_at, id LIMIT 50`,
    [new Date(now - 24 * 3600_000)],
  );
  for (const p of pending) {
    await query('UPDATE payments SET checked_at=? WHERE order_id=?', [new Date(), p.order_id]);
    await verifyPayment(p.order_id).catch((e) => console.error('verify', p.order_id, e.message));
  }
  // Apre 24è nou sispann re-verifye yo (anwo a): si yo poko konfime, yo echwe pou tout bon
  await expireStalePayments(new Date(now - 24 * 3600_000));
  await query('DELETE FROM sessions WHERE expires_at < ?', [now]);
}

let running = false;
const tick = async () => {
  if (running) return;
  running = true;
  try { await jobs(); } catch (e) { console.error('jobs', e); } finally { running = false; }
};

const server = createApp().listen(config.port, () => console.log(`API sou http://localhost:${config.port}`));
const timer = setInterval(tick, 60_000);
tick();

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    clearInterval(timer);
    server.close(() => pool.end());
  });
}
