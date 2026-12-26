import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { config } from '../config.js';

export const limiter = (options) => config.env === 'test'
  ? (_req, _res, next) => next()
  : rateLimit({ windowMs: 15 * 60_000, standardHeaders: true, legacyHeaders: false, ...options });

// Kle yo dwe menm jan ak sa sèvè a sèvi vre: "3700 0000" ak "+50937000000" se menm nimewo a
export const phoneKey = (v) => String(v ?? '').replace(/\D/g, '').slice(-8);
export const emailKey = (v) => String(v ?? '').trim().toLowerCase();
export const identifierKey = (v) => (String(v ?? '').includes('@') ? emailKey(v) : phoneKey(v));
// Dèyè Railway, req.ip se adrès yon sèvè entèmedyè; adrès vizitè a nan X-Real-IP (Railway ki mete l)
export const ipKey = (req) => ipKeyGenerator((config.trustProxy && req.get('x-real-ip')) || req.ip);
