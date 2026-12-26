import { config } from '../config.js';
import { query, tx } from '../db.js';
import { audit } from '../lib/audit.js';
import { fail } from '../lib/errors.js';
import { plopplop } from './providers/plopplop.js';

const enabled = () => {
  if (!config.plopplop.payouts || !config.plopplop.clientSecret) {
    fail(503, 'PAYOUTS_DISABLED', 'Peman gayan pa aktive (PLOPPLOP_PAYOUTS)');
  }
};

async function record(actorId, winnerId, reference, result) {
  return tx(async (conn) => {
    if (result.status === 'success') {
      await query(
        `UPDATE winners SET status='paid', payout_status='success', payment_proof=?, updated_at=?
         WHERE id=? AND payout_reference=?`,
        [`${reference} / ${result.providerRef}`, new Date(), winnerId, reference], conn,
      );
    } else if (result.status === 'failed') {
      await query(`UPDATE winners SET payout_status='failed', updated_at=? WHERE id=? AND payout_reference=?`,
        [new Date(), winnerId, reference], conn);
    }
    await audit(actorId, `payout.${result.status}`, 'winner', winnerId, { reference, message: result.message }, conn);
    return { id: winnerId, payout: result.status, message: result.message };
  });
}

export async function payWinner(actorId, winnerId, method) {
  enabled();
  // Ekri referans lan ANVAN apèl la: si sèvè a tonbe, nou konn yon peman te ka pati
  const job = await tx(async (conn) => {
    const [w] = await query(
      'SELECT w.*, u.phone FROM winners w JOIN users u ON u.id=w.user_id WHERE w.id=? FOR UPDATE',
      [winnerId], conn,
    );
    if (!w || w.status !== 'pending') fail(409, 'NOT_PENDING', 'Gayan sa a pa an atant');
    if (w.payout_status === 'pending') fail(409, 'PAYOUT_PENDING', 'Yon peman deja an kou: verifye l anvan');
    if (!w.phone) fail(409, 'NO_PHONE', 'Gayan an pa gen nimewo telefòn');
    const reference = `WD-${w.month_key}-${w.id}-${Date.now()}`;
    await query(`UPDATE winners SET payout_reference=?, payout_status='pending', updated_at=? WHERE id=?`,
      [reference, new Date(), w.id], conn);
    await audit(actorId, 'payout.start', 'winner', w.id, { reference, method, amount: w.prize_htg }, conn);
    return { reference, amount: w.prize_htg, recipient: w.phone.replace(/\D/g, '') };
  });
  const result = await plopplop.withdraw({ ...job, method });
  return record(actorId, winnerId, job.reference, result);
}

export async function checkPayout(actorId, winnerId) {
  enabled();
  const [w] = await query('SELECT * FROM winners WHERE id=?', [winnerId]);
  if (!w || w.payout_status !== 'pending') fail(409, 'NOT_PENDING', 'Pa gen peman an kou');
  let result = await plopplop.withdrawStatus(w.payout_reference).catch((e) => {
    console.error(e.message);
    fail(502, 'PROVIDER_UNAVAILABLE', 'Founisè peman an pa reponn. Eseye ankò');
  });
  if (result.status === 'not_found') {
    // Jeton retrait la dire 2 minit: apre 5 minit, demann lan pa ka pase ankò
    const old = Date.now() - w.updated_at.getTime() > 5 * 60_000;
    result = { status: old ? 'failed' : 'pending', message: 'Founisè a pa jwenn retrait la' };
  }
  return record(actorId, winnerId, w.payout_reference, result);
}
