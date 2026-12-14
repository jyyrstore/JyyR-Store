const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');

const read=file=>fs.readFileSync(file,'utf8');

test('Dwigital finance page and API are nested under Owner authentication',()=>{
  const routes=read('src/routes/index.js');
  assert.match(routes,/const owner=express\.Router\(\);\s*owner\.use\(requireAuth,requireOwner\)/);
  assert.match(routes,/ownerSections=.*dwigital-finance/);
  assert.match(routes,/const ownerApi=express\.Router\(\);\s*ownerApi\.use\(requireAuth,requireOwner\)/);
  assert.match(routes,/ownerApi\.get\(['"]\/dwigital-finance['"]/);
  assert.match(routes,/ownerApi\.post\(['"]\/dwigital-finance\/deposits['"],\s*sensitiveRateLimit\(\),\s*validate\(/s);
  assert.match(routes,/ownerApi\.get\(['"]\/dwigital-finance\/deposits\/:id\/status['"]/);
  assert.match(routes,/ownerApi\.post\(['"]\/dwigital-finance\/deposits\/:id\/reconcile['"],\s*sensitiveRateLimit\(\),\s*validate\(/s);
});

test('deposit controller only delegates validated Owner input to finance service',()=>{
  const controller=read('src/controllers/dwigital-finance.controller.js');
  assert.match(controller,/createDwigitalFinanceService/);
  assert.match(controller,/req\.user\.id/);
  assert.match(controller,/createDeposit\(/);
  assert.match(controller,/refreshDeposit\(/);
  assert.match(controller,/reconcileUnknown\(/);
  assert.match(controller.slice(controller.indexOf('reconcileUnknown:')),/ID deposit tidak valid/);
});

test('SSR owner page renders dashboard and ledger while balance may be unavailable',()=>{
  const page=read('src/controllers/page.controller.js');
  const template=read('views/owner/dwigital-finance.ejs');
  const owner=read('views/owner/index.ejs');
  const nav=read('views/partials/sidebar.ejs');
  assert.match(page,/section==='dwigital-finance'/);
  assert.match(owner,/include\('dwigital-finance'\)/);
  assert.match(nav,/Keuangan Dwigital/);
  assert.match(template,/data-owner-dwigital-finance/);
  assert.match(template,/qr_string/);
  assert.match(template,/unknown/);
});

test('Dwigital finance table has server-only access and no public policy',()=>{
  const migration=read('database/migrations/069_dwigital_finance.sql');
  assert.match(migration,/ENABLE ROW LEVEL SECURITY/i);
  assert.match(migration,/REVOKE ALL ON public\.dwigital_account_deposits FROM anon, authenticated/i);
  assert.match(migration,/checkout_url_encrypted/);
  assert.match(migration,/qr_string_encrypted/);
});
