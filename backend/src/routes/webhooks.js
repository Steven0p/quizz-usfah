import { fail } from '../lib/errors.js';
import { verifyPayment } from '../services/payments.js';
import { plopplop } from '../services/providers/plopplop.js';

/**
 * Notifikasyon an sèlman di "ale verifye": se apèl paiement-verify ki deside.
 */
export function plopplopWebhook(req, res) {
  if (!plopplop.validSignature(req.body, req.get('x-webhook-signature'))) {
    fail(401, 'BAD_SIGNATURE', 'Siyati a pa bon');
  }
  let reference;
  try {
    reference = JSON.parse(req.body).transaction?.reference_id;
  } catch {
    fail(400, 'BAD_REQUEST', 'Rekèt la pa bon');
  }
  res.json({ received: true });
  if (typeof reference === 'string') {
    verifyPayment(reference).catch((e) => console.error('webhook', reference, e.message));
  }
}
