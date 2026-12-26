import { config } from '../config.js';

const NAVY = '#17365d';
const NAVY_DARK = '#0f2440';
const GOLD = '#e0a100';
const INK = '#1f2937';
const MUTED = '#64748b';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * Chapant HTML comen pou tout imèl yo: antèt ak logo, kat blan, bouton opsyonèl, pye paj.
 * Tab + style enline paske yo mache pati tout kliyan imèl (Gmail, Outlook, elatriye).
 * `lines` se yon lis paragraf (tèks sèlman, HTML eskape otomatikman); `cta` opsyonèl: {text, url}.
 */
export function renderEmail({ heading, lines, code, stat, cta, footerNote }) {
  const paragraphs = lines.map((p) => `
    <p style="margin:0 0 16px;font-size:16px;line-height:1.6;color:${INK};">${esc(p)}</p>`).join('');

  const codeBlock = code ? `
    <table role="presentation" cellpadding="0" cellspacing="0" style="margin:4px 0 20px;">
      <tr><td style="background:#fff5d6;border:2px solid ${GOLD};border-radius:10px;padding:14px 20px;">
        <span style="font-family:'Courier New',monospace;font-size:28px;font-weight:bold;letter-spacing:.3em;color:${NAVY_DARK};">${esc(code)}</span>
      </td></tr>
    </table>` : '';

  const statBlock = stat ? `
    <table role="presentation" cellpadding="0" cellspacing="0" style="margin:4px 0 20px;">
      <tr><td style="background:#fff5d6;border:2px solid ${GOLD};border-radius:10px;padding:16px 24px;text-align:center;">
        <span style="display:block;font-size:32px;font-weight:bold;color:${NAVY};line-height:1;">${esc(stat.value)}</span>
        <span style="display:block;font-size:12px;color:${MUTED};font-family:Arial,sans-serif;margin-top:6px;letter-spacing:.04em;">${esc(stat.label)}</span>
      </td></tr>
    </table>` : '';

  const button = cta ? `
    <table role="presentation" cellpadding="0" cellspacing="0" style="margin:24px 0 8px;">
      <tr><td style="border-radius:10px;background:${GOLD};">
        <a href="${cta.url}" style="display:inline-block;padding:13px 28px;font-size:15px;font-weight:700;
          color:${NAVY_DARK};text-decoration:none;border-radius:10px;">${esc(cta.text)}</a>
      </td></tr>
    </table>` : '';

  return `<!DOCTYPE html>
<html lang="ht"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(heading)}</title></head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:Georgia,'Times New Roman',serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;padding:24px 12px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;">
        <tr><td style="background:${NAVY};border-radius:14px 14px 0 0;padding:22px 24px;text-align:center;">
          <img src="${config.siteUrl}/usfah.png" width="40" height="40" alt=""
            style="border-radius:999px;background:#fff;display:inline-block;vertical-align:middle;margin-right:10px;">
          <span style="font-size:19px;font-weight:bold;color:#fff;vertical-align:middle;letter-spacing:.02em;">USFAH-Kwiz</span>
        </td></tr>
        <tr><td style="background:${GOLD};height:4px;line-height:4px;font-size:0;">&nbsp;</td></tr>
        <tr><td style="background:#ffffff;padding:32px 28px;border-radius:0 0 14px 14px;box-shadow:0 1px 3px rgba(15,36,64,.08);">
          <h1 style="margin:0 0 18px;font-size:21px;color:${NAVY};">${esc(heading)}</h1>
          ${paragraphs}
          ${codeBlock}
          ${statBlock}
          ${button}
        </td></tr>
        <tr><td style="padding:20px 10px 0;text-align:center;">
          <p style="margin:0;font-size:12px;color:${MUTED};font-family:Arial,sans-serif;">
            ${footerNote ? esc(footerNote) + '<br>' : ''}USFAH-Kwiz · Université Saint François d’Assise d’Haïti
          </p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;
}
