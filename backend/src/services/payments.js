import { randomUUID } from 'node:crypto';
import { config } from '../config.js';
import { query, tx } from '../db.js';
import { audit } from '../lib/audit.js';
import { fail } from '../lib/errors.js';
import { renderEmail } from '../lib/emailTemplate.js';
import { mailer } from './mailer.js';
import { moncash } from './providers/moncash.js';
import { testsAvailable } from './quiz.js';
import { mock } from './providers/mock.js';
import { plopplop } from './providers/plopplop.js';

const providers = { moncash, mock, plopplop };
export const provider = () => providers[config.paymentProvider] ?? fail(500, 'CONFIG', 'Founisè peman enkoni');

const unavailable = (err) => {
  console.error(err.message);
  fail(502, 'PROVIDER_UNAVAILABLE', 'Founisè peman an pa reponn. Eseye ankò');
};

/** Voye imèl konfimasyon peman an. Pa dwe janm kraze konfimasyon an. */
async function emailPaymentConfirmed(userId, amount) {
  try {
    const [user] = await query('SELECT name, email FROM users WHERE id=?', [userId]);
    if (!user?.email) return;
    const html = renderEmail({
      heading: 'Peman ou konfime ✓',
      lines: [
        `Bonjou ${user.name},`,
        `Nou konfime peman ${amount} goud ou a sou USFAH-Kwiz. Ou gen yon tès ki disponib pou ou pase kounye a.`,
      ],
      cta: { text: 'Kòmanse tès la', url: `${config.siteUrl}/tes` },
    });
    await mailer.send(
      user.email,
      'Peman ou konfime',
      `Bonjou ${user.name},\n\n`
      + `Nou konfime peman ${amount} goud ou a sou USFAH-Kwiz. Ou gen yon tès ki disponib pou ou pase kounye a.\n\n`
      + `USFAH-Kwiz`,
      html,
    );
  } catch (err) {
    console.error('emailPaymentConfirmed echwe:', err.message);
  }
}

export async function createPayment(user, { method, phone, retryOfAttemptId } = {}) {
  if (config.paymentProvider === 'none') fail(503, 'PAYMENTS_CLOSED', 'Peman yo poko louvri. Tounen byento');
  let chosen;
  if (config.paymentProvider === 'plopplop') {
    chosen = method ?? config.plopplop.methods[0];
    if (!config.plopplop.methods.includes(chosen)) fail(400, 'BAD_METHOD', 'Mwayen peman sa a pa disponib');
  }
  const ussd = chosen?.endsWith('_ussd');
  const digits = String(phone || user.phone || '').replace(/\D/g, '').slice(-8);
  if (ussd && digits.length !== 8) fail(400, 'BAD_PHONE', 'Antre nimewo telefòn kont peman an');
  const payer = ussd ? `509${digits}` : null;

  // Pa pran lajan pou yon tès nou pa ka bay ak kesyon nèf
  const [{ unused }] = await query(
    `SELECT COUNT(*) AS unused FROM payments p LEFT JOIN attempts a ON a.payment_id = p.id
     WHERE p.user_id=? AND p.status='confirmed' AND a.id IS NULL`, [user.id],
  );
  if ((await testsAvailable(user.id)) <= unused) {
    fail(409, 'NO_NEW_QUESTIONS', 'Pa gen ase kesyon nèf pou yon lòt tès kounye a. Tounen pita');
  }

  const amount = retryOfAttemptId ? config.retryPriceHtg : config.priceHtg;
  const orderId = `KWZ-${randomUUID()}`;
  await query(
    'INSERT INTO payments (user_id, provider, order_id, payer, amount_htg, retry_of_attempt_id, created_at) VALUES (?,?,?,?,?,?,?)',
    [user.id, config.paymentProvider, orderId, payer, amount, retryOfAttemptId ?? null, new Date()],
  );
  const { redirectUrl } = await provider()
    .create({ orderId, amount, method: chosen, phone: payer })
    .catch(unavailable);
  return { orderId, redirectUrl, amount };
}

/**
 * Repase yon tès pou mwatye pri a: sèlman si tès orijinal la fini, li te koute pri plen
 * an (pa yon lòt repase deja), epi jwè a poko itilize ofri sa a pou tès sa a.
 */
export async function createRetryPayment(user, attemptId, opts = {}) {
  const [attempt] = await query(
    `SELECT a.id, a.status, p.amount_htg FROM attempts a JOIN payments p ON p.id = a.payment_id
     WHERE a.id=? AND a.user_id=?`, [attemptId, user.id],
  );
  if (!attempt) fail(404, 'NOT_FOUND', 'Tès sa a pa egziste');
  if (attempt.status !== 'finished') fail(409, 'NOT_FINISHED', 'Tès sa a poko fini');
  if (attempt.amount_htg !== config.priceHtg) fail(409, 'NOT_ELIGIBLE', 'Ofri repase a pa disponib pou tès sa a');
  const [already] = await query(
    `SELECT id FROM payments WHERE retry_of_attempt_id=? AND status='confirmed'`, [attemptId],
  );
  if (already) fail(409, 'ALREADY_USED', 'Ou deja itilize ofri repase a pou tès sa a');
  return createPayment(user, { ...opts, retryOfAttemptId: attemptId });
}

/**
 * Mande founisè a si peman an fèt. Idempotan: ou ka rele l plizyè fwa,
 * yon peman pa janm bay plis pase yon tès (attempts.payment_id UNIQUE).
 */
export async function verifyPayment(orderId) {
  const [payment] = await query('SELECT * FROM payments WHERE order_id = ?', [orderId]);
  if (!payment) fail(404, 'NOT_FOUND', 'Peman an pa egziste');
  if (payment.status !== 'pending') return payment.status;

  const result = await providers[payment.provider].lookup(orderId).catch(unavailable);
  if (!result?.paid) return 'pending';
  // Refize si li peye mwens (oswa montan an pa lizib)
  if (!(Number(result.amount) >= payment.amount_htg)) {
    await audit(null, 'payment.amount_mismatch', 'payment', payment.id, { received: result.amount });
    return 'pending';
  }

  const payer = result.payer ?? payment.payer;
  let justConfirmed = false;
  try {
    await tx(async (conn) => {
      const r = await query(
        `UPDATE payments SET status='confirmed', provider_txn_id=?, payer=?, confirmed_at=?
         WHERE id=? AND status='pending'`,
        [result.transactionId, payer ?? null, new Date(), payment.id],
        conn,
      );
      if (!r.affectedRows) return;
      justConfirmed = true;
      await audit(null, 'payment.confirmed', 'payment', payment.id, { txn: result.transactionId }, conn);
      // Menm nimewo peyè sou plizyè kont = sispèk, yon moun dwe verifye
      if (payer) {
        const others = await query(
          'SELECT DISTINCT user_id FROM payments WHERE payer=? AND user_id<>?',
          [payer, payment.user_id], conn,
        );
        if (others.length) {
          await query(
            `UPDATE users SET flagged_reason='Menm nimewo peyè sou plizyè kont' WHERE id IN (?)`,
            [[payment.user_id, ...others.map((o) => o.user_id)]], conn,
          );
        }
      }
    });
  } catch (err) {
    if (err.code !== 'ER_DUP_ENTRY') throw err;
    await audit(null, 'payment.duplicate_txn', 'payment', payment.id, { txn: result.transactionId });
    return 'pending';
  }
  if (justConfirmed) await emailPaymentConfirmed(payment.user_id, payment.amount_htg);
  return 'confirmed';
}

/** Peman ki rete 'pending' depi pase `cutoff` pa gen espwa ankò (nou sispann re-verifye yo): make yo echwe. */
export async function expireStalePayments(cutoff) {
  await query(`UPDATE payments SET status='failed' WHERE status='pending' AND created_at <= ?`, [cutoff]);
}
