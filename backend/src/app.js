import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { config } from './config.js';
import { AppError } from './lib/errors.js';
import { auth } from './routes/auth.js';
import { player } from './routes/player.js';
import { admin } from './routes/admin.js';
import { plopplopWebhook } from './routes/webhooks.js';

// Sit la (apre `npm run build`), sèvi pa menm sèvè a an pwodiksyon
const site = fileURLToPath(new URL('../../frontend/dist', import.meta.url));

export function createApp() {
  const app = express();
  app.set('trust proxy', config.trustProxy);
  app.use(helmet());
  app.use(cors({ origin: config.corsOrigin }));
  // Anvan express.json: siyati a kalkile sou kò brit la
  app.post('/api/webhooks/plopplop', express.raw({ type: '*/*', limit: '50kb' }), plopplopWebhook);
  app.use(express.json({ limit: '100kb' }));

  app.get('/api/health', (_req, res) => res.json({ ok: true }));
  app.use('/api/auth', auth);
  app.use('/api/admin', admin);
  app.use('/api', player);

  if (config.env === 'production' && existsSync(site)) {
    app.use(express.static(site));
    // Tout lòt paj yo se React ki jere yo
    app.use((req, res, next) => (req.method === 'GET' && !req.path.startsWith('/api')
      ? res.sendFile('index.html', { root: site })
      : next()));
  }

  app.use((_req, res) => res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Paj la pa egziste' } }));
  app.use((err, _req, res, _next) => {
    if (err instanceof AppError) {
      return res.status(err.status).json({ error: { code: err.code, message: err.message } });
    }
    if (err.status && err.status < 500) {
      return res.status(err.status).json({ error: { code: 'BAD_REQUEST', message: 'Rekèt la pa bon' } });
    }
    console.error(err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Gen yon erè sou sèvè a' } });
  });
  return app;
}
