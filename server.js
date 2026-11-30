const crypto = require('crypto');
const express = require('express');
const compression = require('compression');
const helmet = require('helmet');
const path = require('path');
const { loadEnv, isConfigured } = require('./src/config/env');
const { initDatabase, db, closeDatabase } = require('./src/config/database');
const { initSupabase } = require('./src/config/supabase');
const storage = require('./src/config/storage');
const { initStorage } = storage;
const { initPaymentProvider } = require('./src/config/payment');
const { initEmail } = require('./src/config/email');
const { createSessionMiddleware } = require('./src/config/session');
const { requestId, loggingMiddleware, csrfMiddleware, securityHeaders } = require('./src/middleware/security.middleware');
const { authMiddleware } = require('./src/middleware/auth.middleware');
const { maintenanceMiddleware } = require('./src/middleware/maintenance.middleware');
const { notFound } = require('./src/middleware/not-found.middleware');
const { errorHandler } = require('./src/middleware/error.middleware');
const { generalRateLimit, sensitiveRateLimit } = require('./src/middleware/security.middleware');
const { icon, icons } = require('./src/utils/icons');
const { apiRouter, pageRouter, cronRouter, webhookRouter, dwigitalWebhookRouter, legacyXenditWebhookRouter, buatQrisWebhookRouter } = require('./src/routes');

const PACKAGE_VERSION = require('./package.json').version;

function resolveAssetVersion() {
  const candidates = [
    process.env.VERCEL_GIT_COMMIT_SHA,
    process.env.VERCEL_DEPLOYMENT_ID,
    PACKAGE_VERSION
  ];

  for (const candidate of candidates) {
    const value = String(candidate || '').trim();
    if (value) {
      return value.replace(/[^a-zA-Z0-9._-]/g, '').slice(0, 48);
    }
  }

  return 'dev';
}

const ASSET_VERSION = resolveAssetVersion();

function staticAsset(assetPath) {
  const value = String(assetPath || '').trim();

  if (
    !value.startsWith('/') ||
    value.includes('\n') ||
    value.includes('\r')
  ) {
    throw new Error('Invalid static asset path.');
  }

  const separator = value.includes('?') ? '&' : '?';
  return value + separator + 'v=' + encodeURIComponent(ASSET_VERSION);
}


async function createApp() {
  const env = loadEnv();
  initSupabase(env);
  await Promise.all([
    initDatabase(env),
    initStorage(env)
  ]);
  initPaymentProvider(env);
  initEmail(env);

  const app = express();

  const queryParser = app.get('query parser fn') || require('querystring').parse;

  app.use((req, res, next) => {
    const rawUrl = String(req.url || '');
    const queryStart = rawUrl.indexOf('?');
    const rawQuery = queryStart === -1 ? '' : rawUrl.slice(queryStart + 1);

    Object.defineProperty(req, 'query', {
      value: queryParser(rawQuery),
      enumerable: true,
      configurable: true,
      writable: false
    });

    next();
  });

  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.set('view engine', 'ejs');
  app.set('views', path.join(__dirname, 'views'));

  app.locals.appName = env.APP_NAME;
  app.locals.assetVersion = ASSET_VERSION;
  app.locals.staticAsset = staticAsset;
  app.locals.appUrl = env.APP_URL;
  app.locals.icon = icon;
  app.locals.iconPaths = icons;
  app.locals.assetUrl = (bucket, filePath) => filePath ? storage.publicUrl(bucket, filePath) : null;
  app.locals.formatIDR = (value) => new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(Number(value || 0));
  app.locals.formatDate = (value) => value ? new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : '—';
  const STATUS_LABELS = {
    PENDING: 'Menunggu',
    PROCESSING: 'Diproses',
    PARTIAL: 'Partial',
    PAID: 'Berhasil',
    COMPLETED: 'Selesai',
    FAILED: 'Gagal',
    CANCELLED: 'Dibatalkan',
    EXPIRED: 'Kedaluwarsa',
    REFUNDED: 'Dikembalikan',
    DRAFT: 'Draft',
    PUBLISHED: 'Tersedia',
    ARCHIVED: 'Diarsipkan',
    OUT_OF_STOCK: 'Habis',
    ACTIVE: 'Aktif',
    INACTIVE: 'Nonaktif',
    OPEN: 'Terbuka',
    IN_PROGRESS: 'Diproses',
    RESOLVED: 'Selesai',
    CLOSED: 'Ditutup',
    SUCCESS: 'Berhasil',
    REJECTED: 'Ditolak'
  };

  app.locals.labelStatus = (value) => {
    const raw = String(value || '').trim();
    if (!raw) return '—';

    const key = raw.toUpperCase();

    if (STATUS_LABELS[key]) {
      return STATUS_LABELS[key];
    }

    return raw
      .toLowerCase()
      .replace(/_/g, ' ')
      .replace(/(^|\s)\S/g, char => char.toUpperCase());
  };
  app.locals.isConfigured = isConfigured();
  app.locals.publicAssetBucket = env.PUBLIC_ASSET_BUCKET;
  function normalizeSocialUrl(value){
    const raw=String(value||'').trim();

    if(!raw)return '';

    try{
      const url=new URL(raw);

      if(!['http:','https:'].includes(url.protocol)){
        return '';
      }

      return url.toString();
    }catch{
      return '';
    }
  }

  app.locals.socialLinks = [
    ['SOCIAL_INSTAGRAM','Instagram',normalizeSocialUrl(env.SOCIAL_INSTAGRAM),'instagram'],
    ['SOCIAL_TIKTOK','TikTok',normalizeSocialUrl(env.SOCIAL_TIKTOK),'tiktok'],
    ['SOCIAL_WHATSAPP','WhatsApp',normalizeSocialUrl(env.SOCIAL_WHATSAPP),'whatsapp'],
    ['SOCIAL_TELEGRAM','Telegram',normalizeSocialUrl(env.SOCIAL_TELEGRAM),'telegram']
  ].filter(([, , url])=>Boolean(url));

  app.use(requestId);
  app.use(loggingMiddleware);
  app.use(securityHeaders);
  app.use((req,res,next)=>{ res.locals.cspNonce=crypto.randomBytes(16).toString('base64'); helmet({crossOriginEmbedderPolicy:false,contentSecurityPolicy:{directives:{defaultSrc:["'self'"],scriptSrc:["'self'",'https://cdn.jsdelivr.net',`'nonce-${res.locals.cspNonce}'`],styleSrc:["'self'","'unsafe-inline'"],imgSrc:["'self'",'data:','blob:','https:'],mediaSrc:["'self'",'blob:','https:'],fontSrc:["'self'",'data:'],connectSrc:["'self'",'https:'],frameAncestors:["'none'"],objectSrc:["'none'"]}}})(req,res,next); });
  app.use(compression());
  app.use(express.urlencoded({ extended: true, limit: '2mb' }));

  // Webhook must see the raw body for signature verification.
  app.use('/api/payment/webhook/buatqris', buatQrisWebhookRouter);
  app.use('/api/payment/webhook', webhookRouter);
  app.use('/api/webhook/xendit', legacyXenditWebhookRouter);
  app.use('/api/webhook/dwigital', dwigitalWebhookRouter);

  // Vercel Cron calls this protected endpoint; keep it outside session/CSRF.
  app.use('/api/cron', cronRouter);

  app.use(express.json({ limit: '2mb' }));

  app.get('/live', (req, res) => {
    return res.status(200).json({
      success:true,
      status:'ok',
      service:'jyyr-store',
      requestId:req.id
    });
  });

  app.get('/ready', async (req, res) => {
    if(!isConfigured()){
      return res.status(503).json({
        success:false,
        status:'not_ready',
        service:'jyyr-store',
        checks:{configuration:false},
        requestId:req.id
      });
    }

    try{
      await db().query('select 1');

      return res.status(200).json({
        success:true,
        status:'ready',
        service:'jyyr-store',
        checks:{
          configuration:true,
          database:true
        },
        requestId:req.id
      });
    }catch(error){
      return res.status(503).json({
        success:false,
        status:'not_ready',
        service:'jyyr-store',
        checks:{
          configuration:true,
          database:false
        },
        requestId:req.id
      });
    }
  });

  app.use('/api', generalRateLimit());
  app.use('/api/auth', sensitiveRateLimit());
  app.use('/api/payment', sensitiveRateLimit());
  app.use('/api/deposit', sensitiveRateLimit());
  app.use('/api/orders', sensitiveRateLimit());
  app.use('/api/download', sensitiveRateLimit());
  app.use('/api/tickets', sensitiveRateLimit());
  app.use('/api/messages', sensitiveRateLimit());
  app.use('/api/owner', sensitiveRateLimit());
  app.use(express.static(path.join(__dirname, 'public'), { maxAge: env.NODE_ENV === 'production' ? '1d' : 0 }));
  app.use(createSessionMiddleware());
  app.use(authMiddleware);
  app.use(csrfMiddleware);
  app.use(maintenanceMiddleware);

  app.get('/health', async (req, res) => {
    const status = isConfigured() ? 'ok' : 'degraded';
    res.status(status === 'ok' ? 200 : 503).json({ success: true, status, service: 'jyyr-store', requestId: req.id });
  });

  app.use('/api', apiRouter);
  app.use('/', pageRouter);
  app.use(notFound);
  app.use(errorHandler);

  return app;
}

async function start() {
  try {
    const app = await createApp();
    const env = loadEnv();
    const server = app.listen(env.PORT, () => console.log(`[JyyR Store] listening on ${env.APP_URL}`));
    const runSprintpediaWalletTimeoutRefund=async()=>{
      try{
        const repository=require('./src/repositories/sprintpedia-orders.repository');
        await require('./src/services/sprintpedia/order.service')
          .recoverStaleSupplierSubmissions({repository,limit:25});
        const result=await repository.refundUnconfirmedWalletOrders({limit:100});
        if(result.refunded)console.log(`[JyyR Store] refunded ${result.refunded} unconfirmed Sprintpedia wallet order(s)`);
      }catch(error){
        console.error('[JyyR Store] Sprintpedia wallet timeout refund failed:',error.code||error.message);
      }
    };
    const sprintpediaWalletRefundTimer=setInterval(()=>{void runSprintpediaWalletTimeoutRefund();},30_000);
    sprintpediaWalletRefundTimer.unref();
    void runSprintpediaWalletTimeoutRefund();
    const runSprintpediaBalanceSync=async()=>{
      try{
        const env=loadEnv();
        const provider=require('./src/services/sprintpedia/sprintpedia.service').createSprintpediaClient({
          secretKey:env.SPRINTPEDIA_SECRET_KEY,
          apiKey:env.SPRINTPEDIA_API_KEY,
          contentType:env.SPRINTPEDIA_REQUEST_CONTENT_TYPE,
          orderRequestVerified:env.SPRINTPEDIA_ORDER_REQUEST_VERIFIED,
          orderChargeVerified:env.SPRINTPEDIA_ORDER_CHARGE_VERIFIED,
          orderSubmissionEnabled:env.SPRINTPEDIA_ORDER_SUBMISSION_ENABLED
        });
        const result=await require('./src/services/sprintpedia/financial-reconciliation.service')
          .syncSprintpediaSupplierBalance({
            provider,
            repository:require('./src/repositories/sprintpedia-financial.repository')
          });
        if(result.synced)console.log('[JyyR Store] Sprintpedia provider balance synchronized.');
      }catch(error){
        console.error('[JyyR Store] Sprintpedia balance sync failed:',error.code||error.message);
      }
    };
    const sprintpediaBalanceSyncTimer=setInterval(()=>{void runSprintpediaBalanceSync();},5*60_000);
    sprintpediaBalanceSyncTimer.unref();
    void runSprintpediaBalanceSync();
    let shuttingDown = false;
    const shutdown = async (signal) => {
      if (shuttingDown) return;
      shuttingDown = true;

      console.log(`[JyyR Store] ${signal} received, shutting down`);

      const forceExit = setTimeout(() => {
        console.error('[JyyR Store] forced shutdown after timeout');
        process.exit(1);
      }, 5000);

      try {
        clearInterval(sprintpediaWalletRefundTimer);
        clearInterval(sprintpediaBalanceSyncTimer);
        server.close();

        if (typeof server.closeIdleConnections === 'function') {
          server.closeIdleConnections();
        }

        if (typeof server.closeAllConnections === 'function') {
          server.closeAllConnections();
        }

        await closeDatabase();

        clearTimeout(forceExit);
        process.exit(0);
      } catch (error) {
        clearTimeout(forceExit);
        console.error('[JyyR Store] shutdown failed:', error.message);
        process.exit(1);
      }
    };
    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));
  } catch (error) {
    console.error('[JyyR Store] startup failed:', error.message);
    process.exit(1);
  }
}

let vercelAppPromise;

async function vercelHandler(req, res) {
  if (!vercelAppPromise) {
    vercelAppPromise = createApp();
  }

  const app = await vercelAppPromise;
  return app(req, res);
}

if (require.main === module) start();

if (process.env.VERCEL) {
  module.exports = vercelHandler;
} else {
  module.exports = { createApp };
}
