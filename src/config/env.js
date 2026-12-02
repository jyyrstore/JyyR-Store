const dotenv = require('dotenv');
const crypto = require('crypto');
dotenv.config();

const bool = (v, fallback = false) => v == null ? fallback : ['1', 'true', 'yes', 'on'].includes(String(v).toLowerCase());
const int = (v, fallback) => Number.isFinite(Number(v)) ? Number(v) : fallback;

let cached;
function loadEnv() {
  if (cached) return cached;
  const nodeEnv = process.env.NODE_ENV || 'development';
  const env = {
    NODE_ENV: nodeEnv,
    PORT: int(process.env.PORT, 3000),
    APP_URL: process.env.APP_URL || 'http://localhost:3000',
    APP_ALLOWED_URLS: String(
      process.env.APP_ALLOWED_URLS ||
      process.env.APP_URL ||
      'http://localhost:3000'
    ).split(',').map(value => value.trim()).filter(Boolean),
    APP_NAME: process.env.APP_NAME || "Jyyr Store",
    TELEGRAM_BOT_TOKEN: process.env.TELEGRAM_BOT_TOKEN || '',
    TELEGRAM_CHAT_ID: process.env.TELEGRAM_CHAT_ID || '',
    SUPABASE_URL: process.env.SUPABASE_URL || '',
    SUPABASE_PUBLISHABLE_KEY:
      process.env.SUPABASE_PUBLISHABLE_KEY ||
      process.env.SUPABASE_ANON_KEY ||
      '',
    SUPABASE_SECRET_KEY:
      process.env.SUPABASE_SECRET_KEY ||
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
      '',
    SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY || '',
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY || '',
    DATABASE_URL: process.env.DATABASE_URL || '',
    DATABASE_SSL_CA: process.env.DATABASE_SSL_CA || '',
    PUBLIC_ASSET_BUCKET: process.env.PUBLIC_ASSET_BUCKET || 'public-assets',
    PRIVATE_PRODUCT_BUCKET: process.env.PRIVATE_PRODUCT_BUCKET || 'private-products',
    USER_UPLOAD_BUCKET: process.env.USER_UPLOAD_BUCKET || 'user-uploads',
    SIGNED_URL_EXPIRATION: int(process.env.SIGNED_URL_EXPIRATION, 300),
    MAX_UPLOAD_MB: int(process.env.MAX_UPLOAD_MB, 100),
    SESSION_SECRET: process.env.SESSION_SECRET || '',
    COOKIE_SECRET: process.env.COOKIE_SECRET || '',
    CSRF_SECRET: process.env.CSRF_SECRET || '',
    ENCRYPTION_KEY: process.env.ENCRYPTION_KEY || '',
    DWIGITAL_API_KEY: process.env.DWIGITAL_API_KEY || '',
    DWIGITAL_API_BASE_URL: process.env.DWIGITAL_API_BASE_URL || 'https://dwigital.id/api/v1',
    DWIGITAL_SYNC_INTERVAL_MINUTES: int(process.env.DWIGITAL_SYNC_INTERVAL_MINUTES, 360),
    DWIGITAL_WEBHOOK_SECRET: process.env.DWIGITAL_WEBHOOK_SECRET || '',
    SPRINTPEDIA_SECRET_KEY: process.env.SPRINTPEDIA_SECRET_KEY || '',
    SPRINTPEDIA_API_KEY: process.env.SPRINTPEDIA_API_KEY || '',
    SPRINTPEDIA_REQUEST_CONTENT_TYPE: process.env.SPRINTPEDIA_REQUEST_CONTENT_TYPE || '',
    SPRINTPEDIA_ORDERABILITY_ENABLED: bool(process.env.SPRINTPEDIA_ORDERABILITY_ENABLED, false),
    SPRINTPEDIA_ORDER_REQUEST_VERIFIED: bool(process.env.SPRINTPEDIA_ORDER_REQUEST_VERIFIED, false),
    SPRINTPEDIA_ORDER_CHARGE_VERIFIED: bool(process.env.SPRINTPEDIA_ORDER_CHARGE_VERIFIED, false),
    SPRINTPEDIA_ORDER_SUBMISSION_ENABLED: bool(process.env.SPRINTPEDIA_ORDER_SUBMISSION_ENABLED, false),
    SPRINTPEDIA_BALANCE_VERIFIED: bool(process.env.SPRINTPEDIA_BALANCE_VERIFIED, false),
    SPRINTPEDIA_BALANCE_RESERVATION_VERIFIED: bool(process.env.SPRINTPEDIA_BALANCE_RESERVATION_VERIFIED, false),
    SPRINTPEDIA_BUATQRIS_ENABLED: bool(process.env.SPRINTPEDIA_BUATQRIS_ENABLED, false),
    SPRINTPEDIA_SYNC_INTERVAL_MINUTES: int(process.env.SPRINTPEDIA_SYNC_INTERVAL_MINUTES, 360),
    PAYMENT_PROVIDER: process.env.PAYMENT_PROVIDER || 'generic-json',
    PAYMENT_API_BASE_URL: process.env.PAYMENT_API_BASE_URL || '',
    PAYMENT_API_KEY: process.env.PAYMENT_API_KEY || '',
    PAYMENT_SECRET_KEY: process.env.PAYMENT_SECRET_KEY || '',
    PAYMENT_WEBHOOK_SECRET: process.env.PAYMENT_WEBHOOK_SECRET || '',
    PAYMENT_WEBHOOK_SIGNATURE_HEADER: process.env.PAYMENT_WEBHOOK_SIGNATURE_HEADER || (String(process.env.PAYMENT_PROVIDER||'').toLowerCase()==='xendit' ? 'x-callback-token' : 'x-signature'),
    PAYMENT_WEBHOOK_SIGNATURE_ALGORITHM: process.env.PAYMENT_WEBHOOK_SIGNATURE_ALGORITHM || 'sha256',
    PAYMENT_ENVIRONMENT: process.env.PAYMENT_ENVIRONMENT || 'sandbox',
    XENDIT_API_BASE_URL: process.env.XENDIT_API_BASE_URL || 'https://api.xendit.co',
    XENDIT_SECRET_KEY: process.env.XENDIT_SECRET_KEY || '',
    XENDIT_WEBHOOK_TOKEN: process.env.XENDIT_WEBHOOK_TOKEN || '',
    XENDIT_RETURN_URL: process.env.XENDIT_RETURN_URL || '',
    XENDIT_CANCEL_RETURN_URL: process.env.XENDIT_CANCEL_RETURN_URL || '',
    BUATQRIS_ACCOUNT_ID: process.env.BUATQRIS_ACCOUNT_ID || '',
    BUATQRIS_SECRET_TOKEN: process.env.BUATQRIS_SECRET_TOKEN || '',
    BUATQRIS_SIGNING_SECRET: process.env.BUATQRIS_SIGNING_SECRET || '',
    BUATQRIS_CALLBACK_URL: process.env.BUATQRIS_CALLBACK_URL ||
      (process.env.APP_URL
        ? `${String(process.env.APP_URL).replace(/\/$/, '')}/api/payment/webhook/buatqris`
        : ''),
    BUATQRIS_TEST_MODE: bool(process.env.BUATQRIS_TEST_MODE, true),
    BUATQRIS_ALLOW_PRODUCTION_SANDBOX:
      bool(process.env.BUATQRIS_ALLOW_PRODUCTION_SANDBOX, false),
    BUATQRIS_FEE_BY: String(process.env.BUATQRIS_FEE_BY || 'user').toLowerCase(),
    BUATQRIS_QRIS_METHOD: String(process.env.BUATQRIS_QRIS_METHOD || '').toLowerCase(),
    EMAIL_PROVIDER: process.env.EMAIL_PROVIDER || 'smtp',
    EMAIL_FROM: process.env.EMAIL_FROM || '',
    EMAIL_FROM_NAME: process.env.EMAIL_FROM_NAME || "Jyyr Store",
    EMAIL_REPLY_TO: process.env.EMAIL_REPLY_TO || '',
    SMTP_HOST: process.env.SMTP_HOST || '',
    SMTP_PORT: int(process.env.SMTP_PORT, 587),
    SMTP_USER: process.env.SMTP_USER || '',
    SMTP_PASSWORD: process.env.SMTP_PASSWORD || '',
    SMTP_FROM: process.env.SMTP_FROM || '',
    RATE_LIMIT_WINDOW_MS: int(process.env.RATE_LIMIT_WINDOW_MS, 60000),
    RATE_LIMIT_MAX: int(process.env.RATE_LIMIT_MAX, 120),
    SENSITIVE_RATE_LIMIT_MAX: int(process.env.SENSITIVE_RATE_LIMIT_MAX, 20),
    PAYMENT_REQUEST_TIMEOUT_MS: int(process.env.PAYMENT_REQUEST_TIMEOUT_MS, 15000),
    UPSTASH_REDIS_REST_URL: process.env.UPSTASH_REDIS_REST_URL || '',
    UPSTASH_REDIS_REST_TOKEN: process.env.UPSTASH_REDIS_REST_TOKEN || '',
    ENABLE_CRON: bool(process.env.ENABLE_CRON, false),
    CRON_SECRET: process.env.CRON_SECRET || '',
    DB_CRON_SECRET: process.env.DB_CRON_SECRET || '',
    ALLOW_INCOMPLETE_DEV_CONFIG: bool(process.env.ALLOW_INCOMPLETE_DEV_CONFIG, true),
    LOG_LEVEL: process.env.LOG_LEVEL || 'info',
    WHATSAPP_ORDER: process.env.WHATSAPP_ORDER || '',
    WHATSAPP_SUPPORT: process.env.WHATSAPP_SUPPORT || '',
    SOCIAL_INSTAGRAM: process.env.SOCIAL_INSTAGRAM || '',
    SOCIAL_TIKTOK: process.env.SOCIAL_TIKTOK || '',
    SOCIAL_WHATSAPP: process.env.SOCIAL_WHATSAPP || '',
    SOCIAL_YOUTUBE: process.env.SOCIAL_YOUTUBE || '',
    SOCIAL_TELEGRAM: process.env.SOCIAL_TELEGRAM || '',
    SOCIAL_DISCORD: process.env.SOCIAL_DISCORD || '',
    SOCIAL_GITHUB: process.env.SOCIAL_GITHUB || '',
    OWNER_USER_ID: process.env.OWNER_USER_ID || ''
  };
  if (env.BUATQRIS_SECRET_TOKEN && env.BUATQRIS_SECRET_TOKEN.length < 20) {
    throw new Error('BUATQRIS_SECRET_TOKEN must contain at least 20 characters.');
  }
  if (!['user', 'buyer'].includes(env.BUATQRIS_FEE_BY)) {
    throw new Error('BUATQRIS_FEE_BY must be user or buyer.');
  }
  if (env.BUATQRIS_QRIS_METHOD &&
      !['qris_one', 'qris_two', 'qris_three', 'qris_four'].includes(env.BUATQRIS_QRIS_METHOD)) {
    throw new Error('BUATQRIS_QRIS_METHOD is invalid.');
  }

  const required = ['SESSION_SECRET', 'COOKIE_SECRET', 'CSRF_SECRET'];
  if (nodeEnv === 'production') {
    required.push(
      'SUPABASE_URL',
      'SUPABASE_PUBLISHABLE_KEY',
      'SUPABASE_SECRET_KEY',
      'DATABASE_URL',
      'CRON_SECRET',
      'UPSTASH_REDIS_REST_URL',
      'UPSTASH_REDIS_REST_TOKEN'
    );
    const paymentProvider = String(env.PAYMENT_PROVIDER || '').toLowerCase();

    if (paymentProvider === 'xendit') {
      required.push('XENDIT_SECRET_KEY', 'XENDIT_WEBHOOK_TOKEN', 'XENDIT_RETURN_URL');
    } else if (paymentProvider === 'buatqris') {
      required.push(
        'BUATQRIS_ACCOUNT_ID',
        'BUATQRIS_SECRET_TOKEN',
        'BUATQRIS_SIGNING_SECRET',
        'BUATQRIS_CALLBACK_URL'
      );
    } else if (paymentProvider === 'generic-json') {
      required.push(
        'PAYMENT_API_BASE_URL',
        'PAYMENT_API_KEY',
        'PAYMENT_WEBHOOK_SECRET'
      );
    } else {
      throw new Error('Unsupported PAYMENT_PROVIDER: ' + paymentProvider);
    }

    const missing = required.filter((key) => !env[key]);
    if (missing.length) {
      throw new Error(
        `Missing required production environment variables: ${missing.join(', ')}`
      );
    }

    let appUrl;
    try {
      appUrl = new URL(env.APP_URL);
    } catch {
      throw new Error('APP_URL must be a valid absolute URL.');
    }

    if (
      appUrl.protocol !== 'https:' ||
      ['localhost', '127.0.0.1', '[::1]'].includes(appUrl.hostname)
    ) {
      throw new Error(
        'APP_URL must be a public HTTPS URL in production'
      );
    }

    let redisUrl;
    try {
      redisUrl = new URL(env.UPSTASH_REDIS_REST_URL);
    } catch {
      throw new Error(
        'UPSTASH_REDIS_REST_URL must be a valid HTTPS URL in production.'
      );
    }
    if (redisUrl.protocol !== 'https:') {
      throw new Error(
        'UPSTASH_REDIS_REST_URL must use HTTPS in production.'
      );
    }

    if (paymentProvider === 'buatqris') {
      let callback;
      try {
        callback = new URL(env.BUATQRIS_CALLBACK_URL);
      } catch {
        throw new Error('BUATQRIS_CALLBACK_URL must be a valid absolute URL.');
      }
      if (
        callback.protocol !== 'https:' ||
        callback.pathname.replace(/\/$/, '') !== '/api/payment/webhook/buatqris'
      ) {
        throw new Error(
          'BUATQRIS_CALLBACK_URL must use HTTPS and end with /api/payment/webhook/buatqris.'
        );
      }
    }
    if (paymentProvider === 'generic-json') {
      let paymentApiUrl;

      try {
        paymentApiUrl = new URL(env.PAYMENT_API_BASE_URL);
      } catch {
        throw new Error(
          'PAYMENT_API_BASE_URL must be a valid absolute URL.'
        );
      }

      if (paymentApiUrl.protocol !== 'https:') {
        throw new Error(
          'PAYMENT_API_BASE_URL must use HTTPS in production.'
        );
      }
    }
  } else if (!env.SESSION_SECRET && !env.ALLOW_INCOMPLETE_DEV_CONFIG) {
    throw new Error('SESSION_SECRET is required. Set ALLOW_INCOMPLETE_DEV_CONFIG=true only for local scaffolding/verification.');
  }
  if (env.ENCRYPTION_KEY) {
    try { const raw = Buffer.from(env.ENCRYPTION_KEY, 'base64'); if (raw.length !== 32) throw new Error(); } catch { throw new Error('ENCRYPTION_KEY must be a base64 encoded 32-byte key.'); }
  }
  if (!/^https?:\/\//.test(env.APP_URL)) throw new Error('APP_URL must be an absolute HTTP(S) URL.');
  cached = env;
  return env;
}

function isConfigured() {
  const env = loadEnv();
  return Boolean(
    env.SUPABASE_URL &&
    env.SUPABASE_PUBLISHABLE_KEY &&
    env.SUPABASE_SECRET_KEY &&
    env.DATABASE_URL &&
    env.SESSION_SECRET
  );
}

function generateSecret() { return crypto.randomBytes(32).toString('base64url'); }
module.exports = { loadEnv, isConfigured, generateSecret };
