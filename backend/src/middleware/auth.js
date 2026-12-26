import { query } from '../db.js';
import { sha256 } from '../lib/crypto.js';
import { fail } from '../lib/errors.js';

export async function authenticate(req, _res, next) {
  const token = /^Bearer (\S+)$/.exec(req.get('authorization') || '')?.[1];
  if (!token) fail(401, 'UNAUTHENTICATED', 'Ou dwe konekte');
  const [user] = await query(
    `SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.expires_at > ? AND u.blocked = FALSE AND u.deleted_at IS NULL`,
    [sha256(token), new Date()],
  );
  if (!user) fail(401, 'UNAUTHENTICATED', 'Sesyon an fini. Konekte ankò');
  req.user = user;
  req.tokenHash = sha256(token);
  next();
}

/** Aksè estaf selon wòl la. */
export const requireRole = (...roles) => (req, _res, next) => {
  if (!roles.includes(req.user.role)) fail(403, 'FORBIDDEN', 'Ou pa gen dwa fè sa');
  next();
};

export function playerOnly(req, _res, next) {
  if (req.user.prize_ineligible) fail(403, 'STAFF_CANNOT_PLAY', 'Kont estaf yo pa ka patisipe');
  next();
}
