const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('fs'); const path=require('path');
const root=path.join(__dirname,'..','..');
function walk(dir){const out=[];for(const name of fs.readdirSync(dir)){const p=path.join(dir,name),st=fs.statSync(p);if(st.isDirectory()&&!['node_modules','.git'].includes(name))out.push(...walk(p));else if(/\.(js|ejs|html|css|sql|md)$/.test(name))out.push(p)}return out}
test('service role key never appears in public/views source',()=>{for(const dir of ['public','views']){for(const f of walk(path.join(root,dir))){assert.doesNotMatch(fs.readFileSync(f,'utf8'),/SUPABASE_SERVICE_ROLE_KEY\s*[:=]\s*['"]?[^$\s<"']+/)}}});
test('browser source has no role-based localStorage authorization',()=>{for(const f of walk(path.join(root,'public'))){const s=fs.readFileSync(f,'utf8');assert.doesNotMatch(s,/localStorage\s*\.\s*(role|permission|admin)/i)}});
test('private delivery uses signed URLs',()=>{const s=fs.readFileSync(path.join(root,'src/services/delivery/delivery.service.js'),'utf8');assert.match(s,/signedUrl\(/);assert.match(s,/entitlement\(/)});
test('payment webhook has signature + idempotency controls',()=>{const s=fs.readFileSync(path.join(root,'src/services/payment/payment.service.js'),'utf8');assert.match(s,/verifyWebhook\(/);assert.match(s,/payment_events/);assert.match(s,/for update/)});
test('critical secret files are gitignored',()=>{const s=fs.readFileSync(path.join(root,'.gitignore'),'utf8');assert.match(s,/\.env/);assert.match(s,/node_modules/)});

test('server-auth callback rejects external open redirects',()=>{const s=fs.readFileSync(path.join(root,'src/utils/url.js'),'utf8');assert.match(s,/startsWith\('\/\/'\)/);assert.match(s,/safeNextPath/)});
test('direct client message/ticket insert policies are removed',()=>{const m=fs.readFileSync(path.join(root,'database/policies/messages.sql'),'utf8');const t=fs.readFileSync(path.join(root,'database/policies/tickets.sql'),'utf8');assert.doesNotMatch(m,/for insert/i);assert.doesNotMatch(t,/create\s+policy\s+tickets_insert_self[^;]*for\s+insert/i) });
test('user message API and owner reply API are wired',()=>{const r=fs.readFileSync(path.join(root,'src/routes/index.js'),'utf8');assert.match(r,/apiRouter\.get\('\/messages'/);assert.match(r,/ownerApi\.post\('\/messages\/:userId\/reply'/)});


test('session and CSRF never fall back to hardcoded secrets',()=>{
  const session=fs.readFileSync(path.join(root,'src/config/session.js'),'utf8');
  const security=fs.readFileSync(path.join(root,'src/config/security.js'),'utf8');
  assert.doesNotMatch(session,/dev-insecure-session/);
  assert.doesNotMatch(security,/dev-csrf/);
  assert.match(session,/SESSION_SECRET is required/);
  assert.match(security,/CSRF_SECRET is required/);
});

test('webhook event insert is concurrency-safe and provider-scoped',()=>{
  const s=fs.readFileSync(path.join(root,'src/services/payment/payment.service.js'),'utf8');
  const migrations=fs.readdirSync(path.join(root,'database/migrations'))
    .filter(file=>file.endsWith('.sql'))
    .map(file=>fs.readFileSync(path.join(root,'database/migrations',file),'utf8'))
    .join('\n');

  assert.equal(
    (s.match(/where provider=\$1 and provider_event_id=\$2 for update/gi)||[]).length,
    2
  );
  assert.match(s,/on conflict \(provider,provider_event_id\) do nothing returning id/i);
  assert.match(migrations,/drop constraint if exists payment_events_provider_event_id_key/i);
  assert.match(migrations,/unique\s*\(\s*provider\s*,\s*provider_event_id\s*\)/i);
  assert.equal((s.match(/insert into payment_events/g)||[]).length,1);
});

test('deposit payment persistence does not infer provider failure from local errors',()=>{
  const s=fs.readFileSync(path.join(root,'src/services/deposit/deposit.service.js'),'utf8');
  assert.doesNotMatch(s,/update deposits set status='FAILED'/i);
  assert.match(s,/status='PENDING'/i);
});


test('auth middleware uses a request-scoped public Supabase client',()=>{
  const s=fs.readFileSync(path.join(root,'src/middleware/auth.middleware.js'),'utf8');
  assert.match(s,/supabasePublic\(\)/);
  assert.doesNotMatch(s,/supabase\(\)/);
});


test('payment returnUrl is normalized before provider use',()=>{
  const s=fs.readFileSync(path.join(root,'src/controllers/api.controller.js'),'utf8');
  assert.match(s,/safeSameOriginUrl\(req\.body\.returnUrl/);
});


test('footer social links use configured environment entries only',()=>{
  const server=fs.readFileSync(
    path.join(root,'server.js'),
    'utf8'
  );
  const footer=fs.readFileSync(
    path.join(root,'views/partials/footer.ejs'),
    'utf8'
  );
  const layout=fs.readFileSync(
    path.join(root,'public/css/layout.css'),
    'utf8'
  );
  const responsive=fs.readFileSync(
    path.join(root,'public/css/responsive.css'),
    'utf8'
  );
  for(const key of [
    'SOCIAL_INSTAGRAM',
    'SOCIAL_TIKTOK',
    'SOCIAL_WHATSAPP',
    'SOCIAL_TELEGRAM'
  ]){
    assert.match(server,new RegExp(key));
  }

  assert.match(server,/socialLinks/);
  assert.match(footer,/socialLinks/);

  assert.doesNotMatch(footer,/https:\/\/www\.tiktok\.com\/@jyyr26/);
  assert.doesNotMatch(footer,/https:\/\/whatsapp\.com\/channel\//);
  assert.doesNotMatch(footer,/https:\/\/t\.me\/JyyR_Mentahan/);
  assert.doesNotMatch(footer,/https:\/\/www\.instagram\.com\/jyy_rsh/);

  assert.doesNotMatch(layout,/transform:translateX\(30px\)/);
  assert.doesNotMatch(responsive,/\.site-footer-help\s*\{[\s\S]{0,120}transform:/);

  assert.match(server,/SOCIAL_WHATSAPP/);
  assert.doesNotMatch(footer,/YouTube/);
  assert.doesNotMatch(footer,/GitHub/);
});

test('permission mapping is centralized',()=>{
  const permissions=fs.readFileSync(
    path.join(root,'src/constants/permissions.js'),
    'utf8'
  );
  const middleware=fs.readFileSync(
    path.join(root,'src/middleware/permission.middleware.js'),
    'utf8'
  );

  assert.match(permissions,/ROLE_PERMISSIONS/);
  assert.match(middleware,/ROLE_PERMISSIONS/);
  assert.doesNotMatch(middleware,/rolePermissions\s*=\s*\{/);
});

test('distributed rate limiting fails closed when configured service is unavailable',()=>{
  const security=fs.readFileSync(
    path.join(root,'src/middleware/security.middleware.js'),
    'utf8'
  );

  assert.match(security,/RATE_LIMIT_UNAVAILABLE/);
  assert.match(security,/return res\.status\(503\)\.json/);
  assert.match(security,/env\.NODE_ENV\s*===\s*['"]production['"]\s*&&\s*kind\s*===\s*['"]sensitive['"]/);
});


test('owner Sprintpedia financial routes create sensitive rate limiters at router initialization',()=>{
  const routes=fs.readFileSync(path.join(root,'src/routes/index.js'),'utf8');
  const ownerRoutes=routes.slice(routes.indexOf('const ownerApi='),routes.indexOf('const providerRetailPriceSchema='));
  assert.doesNotMatch(ownerRoutes,/ownerApi\.post\([^;]*,sensitiveRateLimit,/s);
  assert.equal((ownerRoutes.match(/ownerApi\.post\([^;]*sensitiveRateLimit\(\)/gs)||[]).length,6);
});

test('security card rules do not concatenate CSS margin declarations',()=>{
  const styles=fs.readFileSync(path.join(root,'public/css/components.css'),'utf8');
  const rules=[...styles.matchAll(/\.security-card(?: h3|>svg)\{([^}]*)\}/g)];

  assert.equal(rules.length,2);
  for(const [,declarations] of rules){
    assert.doesNotMatch(declarations,/margin\s*:[^;{}]*margin\s*:/);
  }
});
