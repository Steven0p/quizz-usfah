import { config } from '../../config.js';

// API REST MonCash (Digicel). Verifye ak sandbox la anvan pwodiksyon.
const hosts = {
  sandbox: 'https://sandbox.moncashbutton.digicelgroup.com',
  live: 'https://moncashbutton.digicelgroup.com',
};
const base = () => hosts[config.moncash.mode] ?? hosts.sandbox;
let cached = { token: null, until: 0 };

async function accessToken() {
  if (cached.token && Date.now() < cached.until) return cached.token;
  const { clientId, clientSecret } = config.moncash;
  const res = await fetch(`${base()}/Api/oauth/token`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}`,
      Accept: 'application/json',
    },
    body: new URLSearchParams({ scope: 'read,write', grant_type: 'client_credentials' }),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`MonCash token: ${res.status}`);
  const data = await res.json();
  cached = { token: data.access_token, until: Date.now() + (data.expires_in - 30) * 1000 };
  return cached.token;
}

async function call(path, body) {
  return fetch(`${base()}/Api${path}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${await accessToken()}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
}

export const moncash = {
  async create({ orderId, amount }) {
    const res = await call('/v1/CreatePayment', { amount, orderId });
    if (!res.ok) throw new Error(`MonCash CreatePayment: ${res.status}`);
    const data = await res.json();
    const token = encodeURIComponent(data.payment_token.token);
    return { redirectUrl: `${base()}/Moncash-middleware/Payment/Redirect?token=${token}` };
  },
  async lookup(orderId) {
    const res = await call('/v1/RetrieveOrderPayment', { orderId });
    if (res.status === 404) return { paid: false };
    if (!res.ok) throw new Error(`MonCash RetrieveOrderPayment: ${res.status}`);
    const { payment } = await res.json();
    return {
      paid: payment?.message === 'successful',
      amount: payment?.cost,
      transactionId: String(payment?.transaction_id),
      payer: payment?.payer,
    };
  },
};
