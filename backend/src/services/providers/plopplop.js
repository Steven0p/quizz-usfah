import { createHmac, timingSafeEqual } from 'node:crypto';
import { config } from '../../config.js';

// Konpòtman reyèl API a (skill haiti-payments, references/paym.md) pase devan dokiman ofisyèl la
async function call(path, body, token) {
  const res = await fetch(`${config.plopplop.baseUrl}/${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...(token && { 'x-access-token': token }), // PA Authorization: Bearer (401)
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30000),
  });
  return { status: res.status, ok: res.ok, data: await res.json().catch(() => null) };
}

export const plopplop = {
  async create({ orderId, amount, method, phone }) {
    const { ok, status, data } = await call('api/paiement-marchand', {
      client_id: config.plopplop.clientId,
      refference_id: orderId, // òtograf API a
      montant: amount,
      payment_method: method,
      ...(method.endsWith('_ussd') && { phone_number: phone }),
    });
    if (!ok || !data?.status) throw new Error(`Plop Plop paiement-marchand: ${status} ${data?.message ?? ''}`);
    return { redirectUrl: data.url ?? null };
  },

  async lookup(orderId) {
    const { ok, status, data } = await call('api/paiement-verify', {
      client_id: config.plopplop.clientId, refference_id: orderId,
    });
    if (status === 404) return { paid: false };
    if (!ok) throw new Error(`Plop Plop paiement-verify: ${status}`);
    // Repons reyèl la ka pa gen `status` ni `refference_id`
    if (data?.refference_id && data.refference_id !== orderId) return { paid: false };
    // Nou pa sèvi ak `toPhone`: dokiman an pa di si se nimewo kliyan an oswa machann nan
    return {
      paid: data?.trans_status === 'ok',
      amount: Number(data?.montant),
      transactionId: String(data?.transaction_id ?? data?.id_transaction ?? orderId),
    };
  },

  validSignature(rawBody, header) {
    const secret = config.plopplop.clientSecret;
    if (!secret || !Buffer.isBuffer(rawBody)) return false;
    const expected = Buffer.from(`sha256=${createHmac('sha256', secret).update(rawBody).digest('hex')}`);
    const received = Buffer.from(String(header ?? ''));
    return received.length === expected.length && timingSafeEqual(received, expected);
  },

  // ---- Retrait machann (peman gayan an) ----
  async authToken() {
    const { data } = await call('api/auth/marchand', {
      client_id: config.plopplop.clientId, client_secret: config.plopplop.clientSecret,
    });
    if (!data?.success || !data.token) throw new Error(`Plop Plop auth: ${data?.message ?? 'echèk'}`);
    return data.token;
  },

  /**
   * 'success' | 'failed' | 'pending'. 'pending' = nou pa konnen: PA JANM relanse
   * ak yon lòt referans anvan ou verifye.
   */
  async withdraw({ amount, method, recipient, reference }) {
    let token;
    try {
      const auth = await this.authToken();
      const timestamp = Math.floor(Date.now() / 1000);
      const signature = createHmac('sha256', config.plopplop.clientSecret)
        .update([amount, method, recipient, reference, timestamp].join('|')).digest('hex');
      const { data } = await call('api/auth/marchand/withdrawal-token',
        { amount, method, recipient, reference, timestamp, withdrawal_signature: signature }, auth);
      if (!data?.withdrawal_token) {
        throw new Error([data?.error_code, data?.message].filter(Boolean).join(': ') || 'pa gen jeton retrait');
      }
      token = data.withdrawal_token;
    } catch (err) {
      return { status: 'failed', message: err.message }; // pa gen lajan ki deplase
    }
    try {
      const { status, data } = await call('api/withdraw/marchand', { amount, method, recipient, reference }, token);
      if (data?.success && data.data?.status === 'success') {
        return { status: 'success', providerRef: String(data.data.api_reference ?? data.data.transaction_id) };
      }
      const refused = data?.data?.status === 'failed' || [400, 401, 403, 404, 429].includes(status);
      const message = [data?.error_code, data?.message].filter(Boolean).join(': ');
      if (message) console.error(`Plop Plop retrait ${reference}: ${status} ${message}`);
      return { status: refused ? 'failed' : 'pending', message };
    } catch (err) {
      return { status: 'pending', message: err.message };
    }
  },

  async withdrawStatus(reference) {
    const { status, data } = await call('api/withdraw/marchand/verify', { reference }, await this.authToken());
    if (status === 404) return { status: 'not_found' };
    if (!data?.success) throw new Error(`Plop Plop verify retrait: ${status}`);
    const s = data.data.status;
    return {
      status: s === 'success' ? 'success' : s === 'pending' ? 'pending' : 'failed',
      providerRef: String(data.data.transaction_id ?? ''),
    };
  },
};
