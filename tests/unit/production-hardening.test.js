const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const ejs=require('ejs');

const root=path.resolve(__dirname,'../..');

function read(file){
  return fs.readFileSync(path.join(root,file),'utf8');
}

test('cart quantity is atomically capped at 100',()=>{
  const source=read('src/repositories/cart.repository.js');

  assert.match(
    source,
    /where cart_items\.quantity\+excluded\.quantity<=100/
  );

  assert.match(
    source,
    /CART_QUANTITY_LIMIT/
  );
});

test('orders pagination is clamped',()=>{
  const source=read('src/repositories/orders.repository.js');

  assert.match(source,/function safeLimit/);
  assert.match(source,/function safeOffset/);
  assert.match(source,/Math\.min\(100,Math\.max\(1,n\)\)/);
});

test('deposit pagination is clamped',()=>{
  const source=read('src/repositories/deposits.repository.js');

  assert.match(source,/function safeLimit/);
  assert.match(source,/Math\.min\(100,Math\.max\(1,n\)\)/);
});

test('product events reject unknown types',()=>{
  const source=read('src/repositories/products.repository.js');

  assert.match(source,/PRODUCT_EVENT_TYPES/);
  assert.match(source,/INVALID_PRODUCT_EVENT/);
});

test('payment provider call is outside the DB transaction',()=>{
  const source=read('src/services/payment/payment.service.js');

  const prepared=source.indexOf('const prepared=await withTransaction');
  const providerCall=source.indexOf('result=await provider().createPayment',prepared);
  const finalize=source.indexOf('withTransaction',providerCall);

  assert.ok(prepared>=0);
  assert.ok(providerCall>prepared);
  assert.ok(finalize>providerCall);
});

test('liveness and readiness endpoints exist',()=>{
  const source=read('server.js');

  assert.match(source,/app\.get\('\/live'/);
  assert.match(source,/app\.get\('\/ready'/);
  assert.match(source,/await db\(\)\.query\('select 1'\)/);
});

test('production hardening migration contains critical indexes',()=>{
  const source=read('database/migrations/033_production_hardening.sql');

  assert.match(source,/idx_notification_reads_user_notification/);
  assert.match(source,/idx_notifications_broadcast_created_at/);
  assert.match(source,/idx_orders_status_created_at/);
  assert.match(source,/idx_payments_status_created_at/);
  assert.match(source,/idx_idempotency_keys_created_at/);
});

test('CI requires lint',()=>{
  const testWorkflow=read('.github/workflows/test.yml');
  const deployWorkflow=read('.github/workflows/deploy.yml');
  const securityWorkflow=read('.github/workflows/security.yml');

  assert.match(testWorkflow,/npm run lint/);
  assert.match(deployWorkflow,/npm run lint/);
  assert.match(securityWorkflow,/npm run lint/);
});

// PROFILE UI/UX FINAL TESTS

test('profile account uses a compact read view with expandable editor',()=>{
  const source=read('views/pages/profile.ejs');

  assert.match(source,/profile-account-view/);
  assert.match(source,/profile-detail-list/);
  assert.match(source,/data-profile-detail="username"/);
  assert.match(source,/data-profile-detail="display_name"/);
  assert.match(source,/data-profile-detail="phone"/);
  assert.match(source,/data-profile-detail="bio"/);
  assert.match(source,/details class="profile-edit-disclosure"/);
  assert.match(source,/id="profile-form"/);
});

test('profile account compact styles include responsive rows and bio counter',()=>{
  const source=read('public/css/pages.css');
  const scripts=read('public/js/pages.js');

  assert.match(source,/PROFILE ACCOUNT COMPACT UX V1/);
  assert.match(source,/\.profile-detail-row/);
  assert.match(source,/\.profile-bio-help/);
  assert.match(source,/@media\(max-width:600px\)/);
  assert.match(scripts,/data-profile-bio-count/);
  assert.match(scripts,/profile-edit-disclosure/);
});


test('profile page contains final identity and account summary',()=>{
  const source=read('views/pages/profile.ejs');

  assert.match(source,/class="profile-hero panel"/);
  assert.match(source,/data-profile-display/);
  assert.match(source,/data-profile-username/);
  assert.match(source,/data-profile-email/);
  assert.match(source,/class="profile-stat-grid"/);
  assert.match(source,/profile\.total_orders/);
  assert.match(source,/profile\.total_deposit/);
  assert.match(source,/profile\.balance/);
});

test('profile form has account-friendly controls',()=>{
  const source=read('views/pages/profile.ejs');

  assert.match(source,/id="profile-form"/);
  assert.match(source,/autocomplete="username"/);
  assert.match(source,/autocomplete="name"/);
  assert.match(source,/autocomplete="email"/);
  assert.match(source,/type="tel"/);
  assert.match(source,/inputmode="tel"/);
  assert.match(source,/maxlength="500"/);
  assert.match(source,/readonly/);
});

test('profile exposes security entry points through the whole-card link',()=>{
  const source=read('views/pages/profile.ejs');

  assert.match(
    source,
    /<a\b(?=[^>]*\bclass="profile-security-card")(?=[^>]*\bhref="\/security")[^>]*>/s
  );

  assert.match(source,/Keamanan akun/);
  assert.doesNotMatch(source,/profile-security-action-label/);
});

test('profile login activity has responsive structure',()=>{
  const source=read('views/pages/profile.ejs');

  assert.match(source,/profile-login-list/);
  assert.match(source,/profile-login-item/);
  assert.match(source,/data-login-status=/);
  assert.match(source,/profile-login-time/);
});

test('profile save prevents duplicate submission',()=>{
  const source=read('public/js/pages.js');

  assert.match(source,/pf\.dataset\.submitting==='1'/);
  assert.match(source,/aria-busy/);
  assert.match(source,/Profil diperbarui/);
});

test('profile save updates identity without reload',()=>{
  const source=read('public/js/pages.js');

  assert.match(source,/data-profile-name/);
  assert.match(source,/data-profile-avatar/);
  assert.match(source,/data-profile-display/);
  assert.match(source,/data-profile-username/);
});

test('header exposes theme toggle instead of profile update hooks',()=>{
  const source=read('views/partials/header.ejs');

  assert.match(source,/<%- include\('theme-toggle'\) %>/);
  assert.doesNotMatch(source,/data-profile-avatar|data-profile-name|class="profile-chip"/);
});

test('profile CSS is responsive',()=>{
  const source=read('public/css/pages.css');

  assert.match(source,/PROFILE PAGE FINAL UIUX START/);
  assert.match(source,/\.profile-stat-grid/);
  assert.match(source,/\.profile-login-item/);
  assert.match(source,/@media\(max-width:600px\)/);
});


test('owner users UI uses filtered admin repository and responsive table labels',()=>{
  const page=read('src/controllers/page.controller.js');
  const view=read('views/owner/index.ejs');
  const repo=read('src/repositories/users.repository.js');
  const css=read('public/css/pages.css');

  assert.match(
    page,
    /require\('\.\.\/repositories\/users\.repository'\)/
  );

  assert.match(
    page,
    /repo\.list\(filters\)/
  );

  assert.match(
    page,
    /repo\.count\(filters\)/
  );

  assert.match(
    repo,
    /USER_ROLES/
  );

  assert.match(
    repo,
    /USER_STATUSES/
  );

  assert.match(
    repo,
    /async function count/
  );

  for(const label of [
    'User',
    'Role',
    'Status',
    'Balance',
    'Orders',
    'Registered',
    'Aksi'
  ]){
    assert.match(
      view,
      new RegExp(`data-label="${label}"`)
    );
  }

  assert.match(view,/name="search"/);
  assert.match(view,/name="role"/);
  assert.match(view,/name="status"/);
  assert.match(css,/\.owner-users-table/);
  assert.match(css,/\.owner-users-filter/);
});



test('auth callback URLs stay environment-driven',()=>{
  const auth=read('src/services/auth/auth.service.js');
  const controller=read('src/controllers/api.controller.js');
  const env=read('src/config/env.js');


  assert.match(
    auth,
    /redirectTo:\s*`\$\{loadEnv\(\)\.APP_URL\}\/auth\/callback\?next=\/auth\/reset-password`/
  );

  assert.match(
    controller,
    /exchangeCode\(req\.query\.code\)/
  );

  assert.doesNotMatch(
    auth,
    /jyyrstore\.vercel\.app\/auth\/callback/
  );

  assert.doesNotMatch(
    auth,
    /jyyrsh\.my\.id\/auth\/callback/
  );

  assert.doesNotMatch(
    controller,
    /jyyrstore\.vercel\.app\/auth\/callback/
  );

  assert.doesNotMatch(
    controller,
    /jyyrsh\.my\.id\/auth\/callback/
  );

  assert.match(
    env,
    /APP_URL:\s*process\.env\.APP_URL/
  );

  assert.match(
    env,
    /APP_ALLOWED_URLS:\s*String\(/
  );
});

test('global picker system removes user-facing native selectors',()=>{
  const app=read('views/app.ejs');
  const owner=read('views/owner/index.ejs');
  const store=read('views/pages/store.ejs');
  const pages=read('public/js/pages.js');
  const picker=read('public/js/pickers.js');
  const components=read('public/css/components.css');

  assert.match(
    app,
    /\/js\/pickers\.js/
  );

  assert.doesNotMatch(
    owner,
    /<\s*select\b/i
  );

  assert.doesNotMatch(
    store,
    /<\s*select\b/i
  );

  assert.doesNotMatch(
    pages,
    /<\s*select\b/i
  );

  assert.doesNotMatch(
    owner,
    /type=["'](?:date|datetime-local|time|month|week)["']/i
  );

  const files=
    pages.match(
      /class="jyyr-native-file-input"/g
    )||[];

  const inputs=
    pages.match(
      /type=["']file["']/gi
    )||[];

  assert.equal(
    files.length,
    inputs.length
  );

  assert.match(
    picker,
    /data-jyyr-select/
  );

  assert.match(
    picker,
    /data-jyyr-picker/
  );

  assert.match(
    picker,
    /data-jyyr-file-picker/
  );

  assert.match(
    components,
    /\.jyyr-select/
  );

  assert.match(
    components,
    /\.jyyr-picker-input/
  );

  assert.match(
    components,
    /\.jyyr-file-picker/
  );
});


// PRODUCT CONTENT ACCESS CONSISTENCY V3

test('public product detail is metadata-only and keeps VIEW tracking',()=>{
  const api=read('src/controllers/api.controller.js');
  const page=read('src/controllers/page.controller.js');
  const service=read('src/services/product/product.service.js');

  const apiMatch=api.match(
    /const productController=\{[\s\S]*?\nconst cartController=\{/
  );

  assert.ok(apiMatch);

  const apiProduct=apiMatch[0];

  assert.ok(
    apiProduct.includes(
      'product.detailBySlug('
    )
  );

  assert.ok(
    apiProduct.includes(
      'req.user?.id'
    )
  );

  assert.ok(
    !apiProduct.includes(
      'delete p.contents'
    )
  );

  const pageMatch=page.match(
    /async function productDetail\(req,res,next\)\{[\s\S]*?\n\s*async function dashboard/
  );

  assert.ok(pageMatch);

  const productDetail=pageMatch[0];

  assert.ok(
    productDetail.includes(
      'products.detailBySlug('
    )
  );

  assert.ok(
    productDetail.includes(
      'req.user?.id'
    )
  );

  assert.ok(
    !productDetail.includes(
      'product.contents'
    )
  );

  assert.ok(
    !productDetail.includes(
      'delivery.repository'
    )
  );

  assert.ok(
    !service.includes(
      'product.contents=await products.contents(product.id)'
    )
  );

  assert.ok(
    service.includes(
      "products.event(product.id,userId,'VIEW')"
    )
  );
});

test('product content delete keeps public/private bucket routing',()=>{
  const source=read('src/controllers/api.controller.js');

  assert.ok(
    source.includes(
      "const legacyPublic=path.startsWith('public-assets/')"
    )
  );

  assert.ok(
    source.includes(
      'loadEnv().PUBLIC_ASSET_BUCKET'
    )
  );

  assert.ok(
    source.includes(
      'loadEnv().PRIVATE_PRODUCT_BUCKET'
    )
  );

  assert.ok(
    source.includes(
      "path.replace(/^public-assets\\//,'')"
    )
  );

  assert.ok(
    source.includes(
      'storage.remove(bucket,objectPath)'
    )
  );
});

test('product duplicate preserves legacy public storage semantics',()=>{
  const source=read(
    'src/repositories/products.repository.js'
  );

  assert.ok(
    source.includes(
      'const sourceBucket=legacyPublic'
    )
  );

  assert.ok(
    source.includes(
      'const sourceObjectPath=legacyPublic'
    )
  );

  assert.ok(
    source.includes(
      'const destinationObjectPath='
    )
  );

  assert.ok(
    source.includes(
      'const destinationBucket=legacyPublic'
    )
  );

  assert.ok(
    source.includes(
      'storagePath=legacyPublic'
    )
  );

  assert.ok(
    source.includes(
      'bucket:destinationBucket'
    )
  );
});

test('product content preview migration is idempotent',()=>{
  const source=read(
    'database/migrations/035_product_content_preview_invariant.sql'
  );

  assert.ok(
    source.includes(
      'if not exists'
    )
  );

  assert.ok(
    source.includes(
      'pg_constraint'
    )
  );

  assert.ok(
    source.includes(
      'product_contents_preview_invariant'
    )
  );

  assert.ok(
    source.includes(
      "is_preview = (access_type = 'PREVIEW')"
    )
  );
});


// SINGLE THUMBNAIL PREVIEW V1


test('owner edit product uses the same single thumbnail preview stage',()=>{
  const pages=read('public/js/pages.js');

  const start=pages.indexOf('<form data-owner-product-edit');
  assert.ok(start>=0);

  const end=pages.indexOf('</form>',start);
  assert.ok(end>start);

  const editForm=pages.slice(start,end);

  assert.equal(
    (editForm.match(/data-thumbnail-stage/g)||[]).length,
    1
  );

  assert.equal(
    (editForm.match(/data-thumbnail-preview/g)||[]).length,
    1
  );

  const stageMatch=editForm.match(
    /<div\s+class="product-thumbnail-preview-stage"[\s\S]*?<\/div>\s*<div class="product-upload-info">/
  );

  assert.ok(stageMatch);
  assert.ok(
    stageMatch[0].includes('data-current-thumbnail') ||
    stageMatch[0].includes('data-thumbnail-empty')
  );
  assert.ok(stageMatch[0].includes('data-thumbnail-preview'));
  assert.match(editForm,/Belum ada perubahan cover\./);

  const coverPos=editForm.indexOf('<strong>Cover Produk</strong>');
  const infoPos=editForm.indexOf('<strong>Informasi Produk</strong>');

  assert.ok(coverPos>=0);
  assert.ok(infoPos>coverPos);
});

test('thumbnail change handler restores the existing cover when no new file is selected',()=>{
  const pages=read('public/js/pages.js');

  assert.match(
    pages,
    /const scope=input\.closest\('\[data-provider-variant\]'\)\|\|input\.closest\('form'\)/
  );

  assert.match(
    pages,
    /const current=scope\?\.querySelector\('\[data-current-thumbnail\]'\)/
  );

  assert.match(
    pages,
    /if\(current\)current\.hidden=false/
  );

  assert.match(
    pages,
    /if\(current\)current\.hidden=true/
  );
});

test('thumbnail preview hidden state is explicitly suppressed by CSS',()=>{
  const css=read('public/css/components.css');

  assert.match(
    css,
    /\.product-thumbnail-preview-stage \.product-thumbnail-empty\[hidden\][\s\S]*display:none !important/
  );

  assert.match(
    css,
    /\.product-thumbnail-preview-stage \.product-thumbnail-preview\[hidden\][\s\S]*display:none !important/
  );
});

test('owner create product uses one thumbnail preview area',()=>{
  const pages=read('public/js/pages.js');
  const css=read('public/css/components.css');

  const createMatch=pages.match(
    /products:`<form data-owner-product-form[\s\S]*?<\/form>`,\s*services:/
  );

  assert.ok(createMatch);

  const createForm=createMatch[0];

  assert.equal(
    (createForm.match(/data-thumbnail-stage/g)||[]).length,
    1
  );

  assert.equal(
    (createForm.match(/data-thumbnail-empty/g)||[]).length,
    1
  );

  assert.equal(
    (createForm.match(/data-thumbnail-preview/g)||[]).length,
    1
  );

  const stageMatch=createForm.match(
    /<div\s+class="product-thumbnail-preview-stage"[\s\S]*?<\/div>\s*<div class="product-upload-info">/
  );

  assert.ok(stageMatch);

  const stage=stageMatch[0];

  assert.ok(
    stage.includes('data-thumbnail-empty')
  );

  assert.ok(
    stage.includes('data-thumbnail-preview')
  );

  assert.ok(
    css.includes('.product-thumbnail-preview-stage{')
  );

  assert.ok(
    css.includes(
      '.product-thumbnail-preview-stage .product-thumbnail-empty'
    )
  );

  assert.ok(
    css.includes(
      '.product-thumbnail-preview-stage .product-thumbnail-preview'
    )
  );
});

// CONSISTENCY HARDENING V1


test('gateway payment keeps a fallback expiry when provider omits expiry',()=>{
  const source=read('src/services/payment/payment.service.js');

  assert.match(
    source,
    /const expiresAt=/
  );

  assert.match(
    source,
    /const providerDeadline=Date\.parse\(String\(result\.expiresAt\|\|''\)\)/
  );

  assert.match(
    source,
    /paymentConfig\.paymentExpiryFallbackMinutes\(providerName\)/
  );

  assert.match(
    source,
    /paymentCreatedAt\+fallbackExpiryMinutes\*60\*1000/
  );

  assert.match(
    source,
    /prepared\.idempotencyKey,\s*expiresAt/
  );
});

test('gateway payment creates a local payment placeholder before provider call',()=>{
  const source=read('src/services/payment/payment.service.js');

  const placeholder=source.indexOf(
    "insert into payments("
  );

  const providerCall=source.indexOf(
    "result=await provider().createPayment"
  );

  assert.ok(placeholder>=0);
  assert.ok(providerCall>placeholder);
  assert.match(
    source,
    /now\(\)\+interval '30 minutes'/
  );
  assert.match(
    source,
    /when lower\(\$3\)='buatqris'[\s\S]*?then now\(\)\+interval '30 minutes'/
  );
  assert.match(
    source,
    /idempotencyKey=`order:\$\{order\.id\}:payment`/
  );
});

test('gateway expiration recovers orders without payment rows',()=>{
  const source=read('src/jobs/payment-expiration.job.js');

  assert.match(
    source,
    /payment_method in \('GATEWAY','SANDBOX'\)/
  );

  assert.match(
    source,
    /not exists\(\s*select 1\s*from payments/
  );

  assert.match(
    source,
    /reserved_stock=greatest\(reserved_stock-\$2,0\)/
  );

  assert.match(
    source,
    /orphanOrdersExpired/
  );
  assert.match(
    source,
    /least\(coalesce\(expires_at,created_at\+interval '30 minutes'\),created_at\+interval '30 minutes'\)<=clock_timestamp\(\)/i
  );
});

test('payment-expiration cron checks BuatQris status before expiring pending payments',()=>{
  const job=read('src/jobs/payment-expiration.job.js');
  const cron=read('src/controllers/cron.controller.js');
  const endpoint=cron.split('async function paymentExpiration')[1].split('const PRODUCT_UPLOAD_GRACE_MS')[0];
  assert.match(job,/least\(coalesce\(expires_at,created_at\+interval '30 minutes'\),created_at\+interval '30 minutes'\)<=clock_timestamp\(\)/);
  assert.ok(endpoint.indexOf('reconcilePendingBuatQris')<endpoint.indexOf(".run({limit:100})"));
});

test('wallet cart clear receives transaction client',()=>{
  const order=read('src/services/order/order.service.js');
  const cart=read('src/repositories/cart.repository.js');

  assert.match(
    order,
    /await carts\.clear\(userId,client\)/
  );

  assert.match(
    cart,
    /async function clear\(userId,client=null\)/
  );

  assert.match(
    cart,
    /client\.query\(sql,\[userId\]\)/
  );
});

test('legacy public thumbnail paths are normalized centrally',()=>{
  const storage=read('src/config/storage.js');
  const products=read('src/repositories/products.repository.js');
  const api=read('src/controllers/api.controller.js');

  assert.match(
    storage,
    /function publicObjectPath\(path\)/
  );

  assert.ok(
    storage.includes("replace(/^public-assets\\//,'')")
  );

  assert.match(
    products,
    /storage\.publicObjectPath\(sourcePath\)/
  );

  assert.match(
    api,
    /storage\.publicObjectPath\(previousThumbnailPath\)/
  );
});

test('catalog rejects invalid price filters before SQL',()=>{
  const service=read('src/services/product/product.service.js');
  const repo=read('src/repositories/products.repository.js');

  assert.match(
    service,
    /parsePriceFilter/
  );

  assert.match(
    service,
    /INVALID_PRICE_FILTER/
  );

  assert.match(
    service,
    /INVALID_PRICE_RANGE/
  );

  assert.match(
    repo,
    /Number\.isSafeInteger\(n\)/
  );
});

test('mutation deduplication includes request payload',()=>{
  const source=read('public/js/api.js');

  assert.match(
    source,
    /function mutationFingerprint\(body\)/
  );

  assert.match(
    source,
    /const key=fingerprint===null/
  );

  assert.match(
    source,
    /`\$\{method\}:\$\{url\}:\$\{fingerprint\}`/
  );

  assert.match(
    source,
    /FormData/
  );
});

test('product controller has no manual auth event handler',()=>{
  const source=read('src/controllers/api.controller.js');

  assert.doesNotMatch(
    source,
    /event:async\(req,res\)=>\{await requireAuth/
  );
});

test('payment webhook can recover placeholder by order id',()=>{
  const source=read('src/services/payment/payment.service.js');

  assert.match(
    source,
    /if\(!candidate&&parsed\.orderId\)/
  );

  assert.match(
    source,
    /from payments where order_id=\$1/
  );
});


// OWNER SIDEBAR -> MAIN SIDEBAR V2


// CENTRAL ICON REGISTRY V1

test('all UI icons use the central icon registry',()=>{
  const icons=read('src/utils/icons.js');
  const server=read('server.js');
  const app=read('views/app.ejs');
  const pages=read('public/js/pages.js');
  const modal=read('public/js/modal.js');

  assert.match(
    icons,
    /module\.exports\s*=\s*\{\s*icon\s*,\s*icons\s*\}/
  );

  assert.match(
    server,
    /const\s+\{\s*icon\s*,\s*icons\s*\}\s*=\s*require\('\.\/src\/utils\/icons'\)/
  );

  assert.match(
    server,
    /app\.locals\.icon\s*=\s*icon/
  );

  assert.match(
    server,
    /app\.locals\.iconPaths\s*=\s*icons/
  );

  assert.match(
    app,
    /icons:\s*<%- JSON\.stringify\(iconPaths \|\| \{\}\) %>/
  );

  assert.match(
    app,
    /window\.JYYRIcon\s*=\s*function\(\s*name,\s*cls='icon',\s*label=''\s*\)/
  );

  assert.doesNotMatch(
    app,
    /<(?:path|circle|rect|ellipse|line|polyline|polygon)\b/i
  );

  assert.doesNotMatch(
    pages,
    /const svg=name=>\(\{/
  );

  assert.doesNotMatch(
    pages,
    /<svg\b/i
  );

  assert.doesNotMatch(
    modal,
    /<svg\b/i
  );

  assert.match(
    pages,
    /window\.JYYRIcon\?\.\(type==='LINK'\?'plus':'package'\)/
  );

  assert.match(
    pages,
    /window\.JYYRIcon\?\.\('package'\)/
  );

  assert.match(
    modal,
    /window\.JYYRIcon\?\.\('circle-x'/
  );
});

test('owner mode replaces the main sidebar content instead of nesting a second sidebar',()=>{
  const sidebar=read('views/partials/sidebar.ejs');
  const owner=read('views/owner/index.ejs');
  const navigation=read('public/js/navigation.js');
  const navigationCss=read('public/css/navigation.css');
  const responsiveCss=read('public/css/responsive.css');
  const routes=read('src/routes/index.js');
  const ownerPartial=path.join(root,'views/partials/owner-sidebar.ejs');

  assert.match(
    sidebar,
    /const ownerMode=profile\?\.role==='OWNER'/
  );

  assert.match(
    sidebar,
    /const currentPath=String\(req\.originalUrl\|\|req\.path\|\|''\)\.split\('\?'\)\[0\];/
  );

  assert.match(
    sidebar,
    /currentPath==='\/owner' \|\| currentPath\.startsWith\('\/owner\/'\)/
  );

  assert.match(
    sidebar,
    /const activeOwnerSection=currentPath\.split\('\/'\)\[2\] \|\| 'dashboard';/
  );

  const renderSidebar=({path,originalUrl})=>ejs.render(
    sidebar,
    {
      req:{path,originalUrl},
      profile:{role:'OWNER'},
      currentUser:{id:'owner-regression-test'},
      icon:()=>'<svg aria-hidden="true"></svg>'
    }
  );

  // Simulate Express mounted router:
  // pageRouter.use('/owner', owner)
  // /owner            -> req.path='/'
  // /owner/products   -> req.path='/products'
  const ownerRoot=renderSidebar({
    path:'/',
    originalUrl:'/owner'
  });

  const ownerProducts=renderSidebar({
    path:'/products',
    originalUrl:'/owner/products?create=1'
  });

  assert.match(
    ownerRoot,
    /class="sidebar sidebar-owner"/
  );

  assert.match(
    ownerRoot,
    /Kembali ke Dashboard/
  );

  assert.match(
    ownerRoot,
    /class="nav-link active"[\s\S]*?href="\/owner\/dashboard"/
  );

  assert.match(
    ownerProducts,
    /class="sidebar sidebar-owner"/
  );

  assert.match(
    ownerProducts,
    /class="nav-link active"[\s\S]*?href="\/owner\/products"/
  );

  assert.match(
    sidebar,
    /<% if \(ownerMode\) \{ %>[\s\S]*?Kembali ke Dashboard[\s\S]*?<% \} else \{ %>/
  );

  assert.doesNotMatch(
    sidebar,
    /\bownerSection\b/
  );

  assert.match(
    sidebar,
    /sidebar-owner-back/
  );

  assert.match(
    sidebar,
    /href="\/dashboard"[\s\S]*?Kembali ke Dashboard/
  );

  const routeMatch=routes.match(
    /const ownerSections=\[([\s\S]*?)\];/
  );

  assert.ok(routeMatch);

  const sections=[...routeMatch[1].matchAll(/'([^']+)'/g)]
    .map(match=>match[1]);

  assert.equal(
    sections.length,
    25
  );

  assert.match(
    sidebar,
    /href="\/owner\/<%= key %>"/
  );

  const ownerNavMatch=sidebar.match(
    /const ownerNav=(\[[\s\S]*?\]);/
  );

  assert.ok(ownerNavMatch);

  const ownerNavKeys=[...ownerNavMatch[1].matchAll(
    /\['([^']+)'/g
  )].map(match=>match[1]);

  assert.deepEqual(
    ownerNavKeys,
    sections
  );

  assert.match(
    sidebar,
    /<div class="sidebar-section-label">Profil & Sesi<\/div>/
  );

  assert.match(
    sidebar,
    /data-logout/
  );

  assert.doesNotMatch(
    owner,
    /partials\/owner-sidebar/
  );

  assert.doesNotMatch(
    owner,
    /class="owner-layout"/
  );

  assert.doesNotMatch(
    navigationCss,
    /\.owner-layout|\.owner-sidebar/
  );

  assert.doesNotMatch(
    responsiveCss,
    /\.owner-layout|\.owner-sidebar/
  );

  assert.match(
    navigation,
    /document\.querySelector\('\.sidebar'\)/
  );

  assert.equal(
    fs.existsSync(ownerPartial),
    false
  );
});

test('order detail checks entitlement for the exact order',()=>{
  const access=read('src/services/delivery/access-control.service.js');
  const delivery=read('src/repositories/delivery.repository.js');
  const orders=read('src/repositories/orders.repository.js');
  const products=read('src/repositories/products.repository.js');
  const controller=read('src/controllers/page.controller.js');

  assert.match(access,/async function canAccess\(userId,productId,orderId\)/);
  assert.match(access,/repo\.entitlement\(\s*userId,\s*productId,\s*orderId\s*\)/);
  assert.match(delivery,/async function entitlement\(userId,productId,orderId=null\)/);
  assert.match(delivery,/and \(\$3::uuid is null or order_id=\$3\)/);

  const orderDetail=controller.match(
    /async function orderDetail\(req,res,next\)\{[\s\S]*?\n\}\nasync function history/
  );

  assert.ok(orderDetail);
  assert.match(orders,/'product_status',p\.status/);
  assert.match(orderDetail[0],/for\s*\(\s*const item of order\.items\s*\)/);
  assert.match(orderDetail[0],/item\.product_status/);
  assert.doesNotMatch(orderDetail[0],/productRepo\.findById/);

  assert.match(access,/async function accessibleProductsForOrder\(userId,orderId,productIds=\[\]\)/);
  assert.match(access,/repo\.entitlementsForOrder/);
  assert.match(delivery,/async function entitlementsForOrder\(userId,orderId,productIds=\[\]\)/);
  assert.match(delivery,/e\.user_id=\$1/);
  assert.match(delivery,/e\.order_id=\$2/);
  assert.match(delivery,/e\.product_id=any\(\$3::uuid\[\]\)/);
  assert.match(delivery,/e\.status='ACTIVE'/);
  assert.match(delivery,/o\.status in \('PAID','PROCESSING','COMPLETED'\)/);

  assert.match(products,/async function contentsForOrder\(items=\[\]\)/);
  assert.match(products,/unnest\(\$1::uuid\[\],\s*\$2::uuid\[\]\)/);
  assert.match(products,/pc\.variant_id is null or pc\.variant_id=requested\.variant_id/);

  assert.match(orderDetail[0],/productRepo\.contentsForOrder\(order\.items\)/);
  assert.match(orderDetail[0],/accessControl\.accessibleProductsForOrder/);
  assert.doesNotMatch(orderDetail[0],/productRepo\.contents\(/);
  assert.doesNotMatch(orderDetail[0],/accessControl\.canAccess\(/);
});

test('production requires distributed rate limiting over HTTPS',()=>{
  const environment=read('src/config/env.js');
  const verifier=read('scripts/verify-env.js');

  assert.match(
    environment,
    /'CRON_SECRET',\s*'UPSTASH_REDIS_REST_URL',\s*'UPSTASH_REDIS_REST_TOKEN'/
  );
  assert.match(
    environment,
    /UPSTASH_REDIS_REST_URL must use HTTPS in production/
  );
  assert.match(
    verifier,
    /required\.push\(\s*'CRON_SECRET',\s*'UPSTASH_REDIS_REST_URL',\s*'UPSTASH_REDIS_REST_TOKEN'\s*\)/
  );
});
