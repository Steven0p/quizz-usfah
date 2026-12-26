const int = (name, def) => {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return def;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 0) throw new Error(`${name} dwe yon nonm antye pozitif`);
  return n;
};
const env = process.env;

export const config = {
  env: env.NODE_ENV || 'development',
  port: int('PORT', 4000),
  corsOrigin: env.CORS_ORIGIN || 'http://localhost:5173',
  trustProxy: int('TRUST_PROXY', 0),
  db: {
    host: env.DB_HOST || '127.0.0.1',
    port: int('DB_PORT', 3306),
    user: env.DB_USER || 'usfah',
    password: env.DB_PASSWORD || '',
    database: env.DB_NAME || 'usfah_kwiz',
    socketPath: env.DB_SOCKET || undefined,
  },
  priceHtg: int('TEST_PRICE_HTG', 100),
  retryPriceHtg: int('RETRY_PRICE_HTG', 50),
  prizeHtg: int('PRIZE_HTG', 10000),
  mix: { easy: int('MIX_EASY', 0), medium: int('MIX_MEDIUM', 0), hard: int('MIX_HARD', 20) },
  points: { easy: 10, medium: 15, hard: 20 },
  secondsPerQuestion: int('SECONDS_PER_QUESTION', 5),
  graceMs: 2000,
  attemptMaxMinutes: int('ATTEMPT_MAX_MINUTES', 30),
  dailyAttemptLimit: int('DAILY_ATTEMPT_LIMIT', 0),
  resendApiKey: env.RESEND_API_KEY || '',
  emailFrom: env.EMAIL_FROM || 'USFAH-Kwiz <onboarding@resend.dev>',
  siteUrl: (env.SITE_URL || 'https://www.quizzusfah.online').replace(/\/$/, ''),
  groqApiKey: env.GROQ_API_KEY || '',
  groqModel: env.GROQ_MODEL || 'openai/gpt-oss-120b',
  paymentProvider: env.PAYMENT_PROVIDER || 'mock',
  plopplop: {
    baseUrl: (env.PLOPPLOP_BASE_URL || 'https://plopplop.solutionip.app').replace(/\/$/, ''),
    clientId: env.PLOPPLOP_CLIENT_ID || '',
    clientSecret: env.PLOPPLOP_CLIENT_SECRET || '',
    methods: (env.PLOPPLOP_METHODS || 'moncash,natcash,moncash_ussd').split(',').map((m) => m.trim()),
    // Retrait = vrè lajan k ap soti. Fèmen toutotan ou pa mete 'on'.
    payouts: env.PLOPPLOP_PAYOUTS === 'on',
  },
  moncash: {
    mode: env.MONCASH_MODE || 'sandbox',
    clientId: env.MONCASH_CLIENT_ID || '',
    clientSecret: env.MONCASH_CLIENT_SECRET || '',
  },
};

if (config.paymentProvider === 'plopplop' && (!config.plopplop.clientId || config.priceHtg < 20 || config.retryPriceHtg < 20)) {
  throw new Error('Plop Plop bezwen PLOPPLOP_CLIENT_ID, TEST_PRICE_HTG ak RETRY_PRICE_HTG >= 20');
}
if (config.env === 'production' && config.paymentProvider === 'mock') {
  throw new Error('PAYMENT_PROVIDER=mock entèdi an pwodiksyon');
}
