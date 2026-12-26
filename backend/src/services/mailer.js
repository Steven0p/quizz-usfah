import { config } from '../config.js';

/**
 * Voye imèl ak Resend. An devlopman (san kle, oswa si voye a echwe) mesaj la
 * ekri nan konsòl la pou ou ka kontinye teste.
 */
export const mailer = {
  last: null,
  async send(to, subject, text, html) {
    mailer.last = { to, subject, text, html };
    if (config.env === 'test') return;
    try {
      if (!config.resendApiKey) throw new Error('RESEND_API_KEY pa konfigire');
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${config.resendApiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: config.emailFrom, to: [to], subject, text, ...(html && { html }) }),
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) throw new Error(`Resend ${res.status}: ${(await res.text()).slice(0, 300)}`);
    } catch (err) {
      if (config.env === 'production') throw err;
      console.warn(`[imèl pa voye: ${err.message}]`);
      console.log(`[IMÈL → ${to}] ${text}`);
    }
  },
};
