import { query, tx } from '../db.js';
import { newCode, sha256 } from '../lib/crypto.js';
import { fail } from '../lib/errors.js';
import { renderEmail } from '../lib/emailTemplate.js';
import { mailer } from './mailer.js';

export async function sendCode(user, purpose) {
  const now = new Date();
  const [prev] = await query('SELECT sent_at FROM otp_codes WHERE user_id=? AND purpose=?', [user.id, purpose]);
  if (!user.email || (prev && now - prev.sent_at < 60_000)) return; // yon imèl pa minit
  const value = newCode();
  await query(
    `REPLACE INTO otp_codes (user_id, purpose, code_hash, expires_at, sent_at) VALUES (?,?,?,?,?)`,
    [user.id, purpose, sha256(value), new Date(now.getTime() + 10 * 60_000), now],
  );
  try {
    const html = renderEmail({
      heading: 'Kòd verifikasyon ou',
      lines: ['Itilize kòd sa a pou konfime kont ou sou USFAH-Kwiz. Li bon pou 10 minit sèlman.'],
      code: value,
      footerNote: 'Si se pa ou ki mande kòd sa a, ou ka inyore imèl sa a.',
    });
    await mailer.send(user.email, 'Kòd USFAH-Kwiz ou', `USFAH-Kwiz: kòd ou se ${value}. Li bon pou 10 minit.`, html);
  } catch (err) {
    console.error(err.message);
    await query('DELETE FROM otp_codes WHERE user_id=? AND purpose=?', [user.id, purpose]);
    fail(502, 'EMAIL_FAILED', 'Nou pa t ka voye imèl la. Eseye ankò');
  }
}

/** Konsome yon kòd (5 esè maksimòm). */
export async function useCode(userId, purpose, value) {
  const ok = await tx(async (conn) => {
    const [row] = await query(
      'SELECT * FROM otp_codes WHERE user_id=? AND purpose=? FOR UPDATE', [userId, purpose], conn,
    );
    if (!row || row.expires_at < new Date() || row.tries >= 5) return false;
    if (row.code_hash !== sha256(value)) {
      await query('UPDATE otp_codes SET tries=tries+1 WHERE user_id=? AND purpose=?', [userId, purpose], conn);
      return false;
    }
    await query('DELETE FROM otp_codes WHERE user_id=? AND purpose=?', [userId, purpose], conn);
    return true;
  });
  if (!ok) fail(400, 'BAD_CODE', 'Kòd la pa bon oswa li ekspire');
}

