const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('fs'),path=require('path');
const root=path.join(__dirname,'..','..');
const route=fs.readFileSync(path.join(root,'src/routes/index.js'),'utf8');
const page=fs.readFileSync(path.join(root,'src/controllers/page.controller.js'),'utf8');
const homeView=fs.readFileSync(path.join(root,'views/pages/home.ejs'),'utf8');
const dashboardView=fs.readFileSync(path.join(root,'views/pages/dashboard.ejs'),'utf8');
const migrations=fs.readdirSync(path.join(root,'database/migrations')).filter(x=>x.endsWith('.sql')).map(x=>fs.readFileSync(path.join(root,'database/migrations',x),'utf8')).join('\n');
for(const r of ['/','/store','/product/:slug','/dashboard','/cart','/checkout','/orders','/deposit','/history','/profile','/tickets','/notifications','/messages','/services','/faq','/security','/owner']) test(`required route ${r}`,()=>assert.ok(route.includes(`'${r}'`),r));

test('light theme separates interactive controls from card surfaces',()=>{
  const variables=fs.readFileSync(
    path.join(root,'public/css/variables.css'),
    'utf8'
  );
  const components=fs.readFileSync(
    path.join(root,'public/css/components.css'),
    'utf8'
  );
  const store=fs.readFileSync(
    path.join(root,'public/css/store.css'),
    'utf8'
  );
  const pages=fs.readFileSync(
    path.join(root,'public/css/pages.css'),
    'utf8'
  );

  const lightStart=variables.indexOf(':root[data-theme="light"]{');
  assert.ok(lightStart>=0,'light theme token block must exist');

  const light=variables.slice(lightStart);

  assert.match(light,/--surface-card-bg:#FFFFFF;/);
  assert.match(light,/--secondary-button-bg:#F1F1F3;/);
  assert.match(light,/--secondary-button-hover-bg:#E7E7EB;/);
  assert.match(light,/--deep-control-bg:#F1F1F3;/);
  assert.match(light,/--surface-control-bg:#F1F1F3;/);

  assert.match(variables,/--deep-control-bg:var\(--deep\);/);
  assert.match(variables,/--surface-control-bg:var\(--surface\);/);

  assert.match(
    components,
    /\.button-secondary\{[^}]*background:var\(--secondary-button-bg\)/s
  );
  assert.match(
    components,
    /\.pagination-link\{[^}]*background:var\(--surface-control-bg\)/s
  );
  assert.match(
    components,
    /\.jyyr-stepper button\{[^}]*background:var\(--deep-control-bg\)/s
  );
  assert.match(
    components,
    /\.jyyr-time-preset\{[^}]*background:var\(--deep-control-bg\)/s
  );

  assert.match(
    store,
    /\.amount-button\{[^}]*background:var\(--surface-control-bg\)/s
  );
  assert.match(
    store,
    /\.payment-option\{[^}]*background:var\(--deep-control-bg\)/s
  );
  assert.match(
    store,
    /\.product-review-star-button\{[^}]*background:var\(--deep-control-bg\)/s
  );
  assert.match(
    store,
    /\.recipient-country-option\{[^}]*background:var\(--deep-control-bg\)/s
  );

  assert.match(
    pages,
    /\.product-detail \.detail-variant-card \[data-product-variant-picker\] \.product-variant-card-option\{[^}]*background:var\(--surface-control-bg\)/s
  );
});

test('owner order status bar track uses a raised surface distinct from cards',()=>{
  const variables=fs.readFileSync(
    path.join(root,'public/css/variables.css'),
    'utf8'
  );
  const store=fs.readFileSync(
    path.join(root,'public/css/store.css'),
    'utf8'
  );

  const dark=variables.match(/:root\{([^}]*)\}/)?.[1];
  const light=variables.match(/:root\[data-theme="light"\]\{([^}]*)\}/)?.[1];
  const bar=store.match(/\.status-bars \.bar\{([^}]*)\}/)?.[1];

  assert.ok(dark&&light&&bar,'theme tokens and status bar styles must exist');

  for(const theme of [dark,light]){
    const surface=theme.match(/--surface:([^;]+);/)?.[1];
    const raised=theme.match(/--surface-raised:([^;]+);/)?.[1];

    assert.ok(
      surface&&raised&&surface!==raised,
      'status bar track must differ from card surface'
    );
  }

  assert.match(bar,/background:var\(--surface-raised\);/);
});

test('customer page titles use consistent contextual icons',()=>{
  const registry=fs.readFileSync(
    path.join(root,'src/utils/icons.js'),'utf8'
  );
  const styles=fs.readFileSync(
    path.join(root,'public/css/components.css'),'utf8'
  );

  const pages=[
    ['views/pages/store.ejs','shop-twotone','Katalog produk'],
    ['views/pages/orders.ejs','transaction-history','Pesanan saya'],
    ['views/pages/delivery.ejs','archive-box-arrow-down','Produk Saya'],
    ['views/pages/history.ejs','dialog-history','Riwayat aktivitas'],
    ['views/pages/deposit.ejs','wallet-plus','Isi Saldo'],
    ['views/pages/notifications.ejs','bell','Notifikasi'],
    ['views/pages/services.ejs','layanan','Layanan'],
    ['views/pages/faq.ejs','help-circle','Pertanyaan yang sering diajukan'],
    ['views/pages/security.ejs','shield-key-outline','Keamanan Jyyr Store']
  ];

  for(const [file,name,title] of pages){
    const view=fs.readFileSync(path.join(root,file),'utf8');

    assert.ok(
      view.includes(`icon('${name}','icon page-title-icon')`),
      `${title} harus memiliki icon yang sesuai.`
    );

    assert.ok(
      view.includes(`<span>${title}</span>`),
      `${title} harus mempertahankan teks judul.`
    );

    assert.ok(
      registry.includes(`'${name}':`) ||
      registry.includes(`${name}:`),
      `Icon ${name} harus tersedia di registry.`
    );
  }

  assert.match(
    styles,
    /\.page-title-with-icon\s*\{[^}]*display:flex;[^}]*align-items:center;/s
  );

  assert.match(
    styles,
    /\.page-title-with-icon>\.page-title-icon\s*\{[^}]*width:24px;[^}]*height:24px;/s
  );
});

test('messages and tickets pages omit their removed page headers',()=>{
  for(const file of ['views/pages/messages.ejs','views/pages/tickets.ejs']){
    const view=fs.readFileSync(path.join(root,file),'utf8');
    assert.doesNotMatch(view,/<header class="messages-header/);
    assert.match(view,/<section class="messages-panel/);
  }
});

test('dashboard retains public information without the removed service section',()=>{
  const homeStart=page.indexOf('async function home(');
  const storeStart=page.indexOf('async function store(',homeStart);
  const dashboardStart=page.indexOf('async function dashboard(');
  const cartStart=page.indexOf('async function cartPage(',dashboardStart);

  assert.ok(homeStart>=0 && storeStart>homeStart);
  assert.ok(dashboardStart>=0 && cartStart>dashboardStart);

  const homeController=page.slice(homeStart,storeStart);
  const dashboardController=page.slice(dashboardStart,cartStart);

  assert.equal(homeController.includes('services.list(true)'),false);
  assert.equal(homeController.includes('infoRepo.listPublic()'),false);

  assert.equal(dashboardController.includes('services.list(true)'),false);
  assert.ok(dashboardController.includes('infoRepo.listPublic()'));
  assert.ok(dashboardController.includes('announcements:announcements.slice(0,5)'));

  assert.equal(homeView.includes('<h2>Service</h2>'),false);
  assert.equal(homeView.includes('<h2>New Information</h2>'),false);
  assert.equal(dashboardView.includes('<h2>Layanan pilihan</h2>'),false);
  assert.ok(dashboardView.includes('<h2 id="dashboard-information-title">Informasi</h2>'));
  assert.ok(dashboardView.includes("icon('interface-user-circle-circle-geometric','icon dashboard-greeting-icon')"));
  assert.ok(dashboardView.indexOf("icon('interface-user-circle-circle-geometric','icon dashboard-greeting-icon')") < dashboardView.indexOf('Halo,'));

  const dashboardStyles=fs.readFileSync(
    path.join(root,'public/css/pages.css'),
    'utf8'
  );

  assert.match(
    dashboardStyles,
    /body\[data-view="pages\/dashboard"\]\s+\.dashboard-greeting\s*\{[^}]*display:\s*inline-flex;/
  );

  assert.match(
    dashboardStyles,
    /body\[data-view="pages\/dashboard"\]\s+\.dashboard-greeting-icon\s*\{[^}]*width:\s*22px;[^}]*height:\s*22px;/
  );

  assert.ok(route.includes("pageRouter.get('/dashboard',requireAuth,asyncHandler(page.dashboard));"));
});

test('top-order adds authenticated customer ranking and preserves product ranking',()=>{
  const analyticsRepository=fs.readFileSync(
    path.join(root,'src/repositories/analytics.repository.js'),
    'utf8'
  );
  const analyticsService=fs.readFileSync(
    path.join(root,'src/services/analytics/analytics.service.js'),
    'utf8'
  );
  const controller=fs.readFileSync(
    path.join(root,'src/controllers/page.controller.js'),
    'utf8'
  );
  const view=fs.readFileSync(
    path.join(root,'views/pages/top-order.ejs'),
    'utf8'
  );
  const styles=fs.readFileSync(
    path.join(root,'public/css/pages.css'),
    'utf8'
  );

  const repository=analyticsRepository.replace(/\s+/g,' ').toLowerCase();
  const marker='/* TOP ORDER CUSTOMER LEADERBOARD */';
  const styleStart=styles.indexOf(marker);

  assert.ok(styleStart>=0);
  const styleEnd=styles.indexOf('/*',styleStart+marker.length);
  const leaderboardStyles=styles.slice(
    styleStart,
    styleEnd>=0?styleEnd:undefined
  );

  assert.ok(repository.includes('async function topcustomers()'));
  assert.ok(repository.includes('sum(o.total)::bigint as total_spent'));
  assert.ok(repository.includes('count(*)::int as order_count'));
  assert.ok(repository.includes("o.status in ('paid','processing','completed')"));
  assert.ok(repository.includes("o.payment_method is distinct from 'sandbox'"));
  assert.ok(repository.includes('p.deleted_at is null'));
  assert.ok(repository.includes('order by total_spent desc,order_count desc,p.username asc limit 10'));

  assert.ok(analyticsService.includes('async function topCustomers()'));
  assert.ok(analyticsService.includes('repo.topCustomers()'));

  assert.match(
    controller,
    /req\.user\?\.id\s*\?\s*analytics\.topCustomers\(\)\s*:\s*Promise\.resolve\(\[\]\)/
  );
  assert.ok(controller.includes('items:data.top'));
  assert.ok(controller.includes('topCustomers'));

  assert.ok(view.includes('10 Pesanan Terbanyak'));
  assert.ok(view.includes('customer.name'));
  assert.ok(view.includes('customer.total_spent'));
  assert.ok(view.includes('customer.order_count'));
  assert.ok(view.includes('currentUser?.id'));
  assert.ok(view.includes('<h2>Produk Populer</h2>'));
  assert.ok(view.includes('ranking-list top-order-customers-list'));
  assert.ok(view.includes('class="ranking-card'));

  const iconRegistry=fs.readFileSync(
    path.join(root,'src/utils/icons.js'),
    'utf8'
  );

  assert.ok(iconRegistry.includes("'withicons-lunar:crown':"));
  assert.ok(iconRegistry.includes("'streamline-plump-color:star-medal':"));

  const normalizedRanking=view.replace(/\s+/g,' ');
  const expectedRankingMarkup=
    "<% if(i===0){ %> <%- icon('trophy-v1') %> " +
    "<% } else if(i===1){ %> <%- icon('withicons-lunar:crown') %> " +
    "<% } else if(i===2){ %> <%- icon('streamline-plump-color:star-medal') %> " +
    "<% } else { %> <%= i+1 %> <% } %>";

  assert.equal(
    normalizedRanking.split(expectedRankingMarkup).length-1,
    3,
    'ketiga daftar harus mempertahankan trophy, crown, medal, lalu angka'
  );
  for(const field of [
    'p.name',
    'p.purchase_count',
    'formatIDR(p.price)',
    'p.view_count',
    'p.cart_add_count'
  ]){
    assert.ok(view.includes(field),field);
  }
  assert.ok(leaderboardStyles.includes('.ranking-card.is-first'));

  for(const className of [
    'top-order-customers-panel',
    'top-order-customer-card',
    'top-order-customer-rank',
    'top-order-customer-stats',
    'is-first',
    'is-current-user'
  ]){
    assert.ok(view.includes(className),className);
    assert.ok(leaderboardStyles.includes(className),className);
  }

  for(const token of [
    '--surface',
    '--surface-raised',
    '--panel',
    '--border',
    '--text',
    '--muted',
    '--warning',
    '--primary-2'
  ]){
    assert.ok(leaderboardStyles.includes(`var(${token})`),token);
  }

  assert.doesNotMatch(leaderboardStyles,/#[0-9a-f]{3,8}\b/i);
});

test('top-order adds successful deposit ranking in a separate card',()=>{
  const repository=fs.readFileSync(
    path.join(root,'src/repositories/analytics.repository.js'),
    'utf8'
  );
  const service=fs.readFileSync(
    path.join(root,'src/services/analytics/analytics.service.js'),
    'utf8'
  );
  const controller=fs.readFileSync(
    path.join(root,'src/controllers/page.controller.js'),
    'utf8'
  );
  const view=fs.readFileSync(
    path.join(root,'views/pages/top-order.ejs'),
    'utf8'
  );
  const normalized=repository.replace(/\s+/g,' ').toLowerCase();

  assert.ok(normalized.includes('async function topdeposits()'));
  assert.ok(normalized.includes('sum(d.amount)::bigint as total_deposited'));
  assert.ok(normalized.includes('count(*)::int as deposit_count'));
  assert.ok(normalized.includes("d.status='success'"));
  assert.ok(normalized.includes('p.deleted_at is null'));
  assert.ok(normalized.includes('limit 10'));

  assert.ok(service.includes('repo.topDeposits()'));
  assert.ok(controller.includes('analytics.topDeposits()'));
  assert.ok(controller.includes('topDeposits'));

  const ordersStart=view.indexOf(
    '<section class="top-order-customers-section">'
  );
  const depositsStart=view.indexOf(
    '<section class="top-order-customers-section top-order-deposits-section">'
  );
  const productsStart=view.indexOf(
    '<section class="top-order-customers-section top-order-products-section">'
  );

  const ordersEnd=view.indexOf('</section>',ordersStart);
  const depositsBlock=view.slice(depositsStart,productsStart);

  assert.ok(ordersStart>=0);
  assert.ok(ordersEnd>ordersStart);
  assert.ok(depositsStart>ordersEnd);
  assert.ok(productsStart>depositsStart);

  assert.ok(view.slice(ordersStart,ordersEnd).includes(
    '<div class="panel top-order-customers-panel">'
  ));
  assert.ok(depositsBlock.includes(
    '<div class="panel top-order-customers-panel">'
  ));

  assert.ok(view.includes('10 Pesanan Terbanyak'));
  assert.ok(view.includes('10 Deposit Terbanyak'));
  assert.ok(depositsBlock.includes('topDeposits.forEach((customer,i)=>{'));
  assert.ok(depositsBlock.includes('customer.total_deposited'));
  assert.ok(depositsBlock.includes('customer.deposit_count'));
  assert.ok(depositsBlock.includes('is-current-user'));
  assert.ok(view.includes('<h2>Produk Populer</h2>'));
});

test('dashboard information uses timeline markup and global theme tokens',()=>{
  const dashboard=fs.readFileSync(
    path.join(root,'views/pages/dashboard.ejs'),
    'utf8'
  );
  const styles=fs.readFileSync(
    path.join(root,'public/css/pages.css'),
    'utf8'
  );

  const marker='/* DASHBOARD INFORMATION TIMELINE */';
  const styleStart=styles.indexOf(marker);

  assert.ok(styleStart>=0);
  const styleEnd=styles.indexOf('/*',styleStart+marker.length);
  const timelineStyles=styles.slice(
    styleStart,
    styleEnd>=0?styleEnd:undefined
  );

  for(const className of [
    'dashboard-information-panel',
    'dashboard-information-timeline',
    'dashboard-information-marker',
    'dashboard-information-type',
    'dashboard-information-date',
    'dashboard-information-title',
    'dashboard-information-body'
  ]){
    assert.ok(dashboard.includes(className),className);
    assert.ok(timelineStyles.includes(className),className);
  }

  assert.ok(dashboard.includes('a.type || \'INFO\''));
  assert.ok(dashboard.includes('a.publish_at||a.created_at'));
  assert.ok(dashboard.includes('formatDate(informationDate)'));
  assert.ok(dashboard.includes('a.body'));
  assert.ok(timelineStyles.includes('white-space:pre-line'));

  for(const token of [
    '--panel',
    '--surface-raised',
    '--border',
    '--border-strong',
    '--text',
    '--muted',
    '--muted-strong',
    '--primary-2'
  ]){
    assert.ok(timelineStyles.includes(`var(${token})`),token);
  }

  assert.doesNotMatch(timelineStyles,/#[0-9a-f]{3,8}\b/i);
});
for(const t of ['profiles','roles','categories','products','product_variants','dwigital_catalog','dwigital_catalog_sync_state','product_contents','carts','cart_items','orders','order_items','payments','payment_events','deposits','wallets','wallet_transactions','idempotency_keys','entitlements','download_logs','services','service_orders','tickets','ticket_messages','messages','notifications','notification_preferences','login_history','activity_logs','announcements','faqs','maintenance_settings','site_settings','refunds']) test(`schema includes ${t}`,()=>assert.match(migrations,new RegExp(`create table if not exists ${t}\\b`,'i')));
test('database verifier includes critical payment and idempotency tables',()=>{
  const verifier=fs.readFileSync(
    path.join(root,'scripts/verify-database.js'),
    'utf8'
  );

  for(const table of ['payment_events','wallet_transactions','idempotency_keys']){
    assert.match(verifier,new RegExp(`'${table}'`),`${table} must be verified`);
  }
});

test('duplicate Owner category names return a dedicated toast',()=>{
  const api=fs.readFileSync(path.join(root,'src/controllers/api.controller.js'),'utf8');
  const browser=fs.readFileSync(path.join(root,'public/js/pages.js'),'utf8');

  assert.ok(api.includes("error?.code==='23505'"));
  assert.ok(api.includes("error?.constraint==='categories_name_key'"));
  assert.ok(api.includes("code:'CATEGORY_ALREADY_EXISTS'"));
  assert.ok(api.includes("new Error('Nama kategori sudah digunakan. Silakan pilih nama lain.')"));
  assert.equal((api.match(/throw normalizeCategoryWriteError\(error\)/g)||[]).length,2);
  assert.ok(browser.includes("if(err.code==='CATEGORY_ALREADY_EXISTS')toast.error(err.message,{title:'Category Sudah Dimiliki'});else toast.error(err.message)"));
});


test('Owner category edit omits an empty optional slug',()=>{
  const browser=fs.readFileSync(
    path.join(root,'public/js/pages.js'),
    'utf8'
  );

  assert.ok(browser.includes(
    "const categoryPayload={name:fd.name,is_active:fd.is_active,subcategory:String(fd.subcategory||'').trim(),icon_key:String(fd.icon_key||'').trim()||null,subcategory_icon_key:String(fd.subcategory_icon_key||'').trim()||null};" +
    "const categorySlug=String(fd.slug||'').trim();" +
    "if(categorySlug)categoryPayload.slug=categorySlug;"
  ));
  assert.ok(browser.includes(
    "ownerAction('/api/owner/categories/'+id,categoryPayload,'PUT','Kategori diperbarui.')"
  ));
  assert.ok(browser.includes(
    "ownerAction('/api/owner/categories',categoryPayload,'POST','Kategori dibuat.')"
  ));
  assert.equal(
    browser.includes("name:fd.name,slug:fd.slug,is_active:fd.is_active"),
    false
  );
});


test('Owner category hierarchy uses text inputs and transactional persistence',()=>{
  const browser=fs.readFileSync(
    path.join(root,'public/js/pages.js'),
    'utf8'
  );
  const route=fs.readFileSync(
    path.join(root,'src/routes/index.js'),
    'utf8'
  );
  const service=fs.readFileSync(
    path.join(root,'src/services/category/category.service.js'),
    'utf8'
  );
  const repository=fs.readFileSync(
    path.join(root,'src/repositories/categories.repository.js'),
    'utf8'
  );

  assert.ok(browser.includes('<input name="name"'));
  assert.ok(browser.includes('<input name="subcategory"'));
  assert.ok(browser.includes('<input name="slug"'));
  assert.ok(browser.includes(
    "subcategory:String(fd.subcategory||'').trim()"
  ));
  assert.equal(
    browser.includes("name:'parent_id',value:'',options:[['','Kategori utama']"),
    false
  );
  assert.ok(route.includes(
    'subcategory:z.string().trim().max(120).optional()'
  ));
  assert.ok(service.includes('repo.createWithSubcategory'));
  assert.ok(service.includes('repo.updateHierarchy'));
  assert.ok(repository.includes('withTransaction(async(client)=>{'));
});

test('category update preserves omitted metadata',async()=>{
  const Module=require('module');
  const databasePath=require.resolve(
    path.join(root,'src/config/database.js')
  );
  const repositoryPath=require.resolve(
    path.join(root,'src/repositories/categories.repository.js')
  );

  const previousDatabaseModule=require.cache[databasePath];
  const previousRepositoryModule=require.cache[repositoryPath];
  const calls=[];

  const databaseModule=new Module(databasePath);
  databaseModule.filename=databasePath;
  databaseModule.loaded=true;
  databaseModule.exports={
    query:async(sql,values=[])=>{
      calls.push({sql,values});
      return {rows:[{id:values[0]}]};
    },
    withTransaction:async callback=>callback()
  };

  try{
    require.cache[databasePath]=databaseModule;
    delete require.cache[repositoryPath];

    const repository=require(repositoryPath);

    const updated=await repository.update('category-1',{
      name:'Updated',
      slug:'updated',
      unexpected:'ignored'
    });

    assert.equal(updated.id,'category-1');
    assert.equal(calls.length,1);
    assert.equal(
      calls[0].sql,
      'update categories set name=$2,slug=$3 where id=$1 returning *'
    );
    assert.deepEqual(
      calls[0].values,
      ['category-1','Updated','updated']
    );

    calls.length=0;

    await repository.update('category-2',{
      description:'',
      sort_order:0,
      is_active:false,
      parent_id:null
    });

    assert.equal(calls.length,1);
    assert.equal(
      calls[0].sql,
      'update categories set description=$2,sort_order=$3,is_active=$4,parent_id=$5 where id=$1 returning *'
    );
    assert.deepEqual(
      calls[0].values,
      ['category-2',null,0,false,null]
    );

    calls.length=0;

    await repository.update('category-3',{
      unexpected:'ignored'
    });

    assert.equal(calls.length,1);
    assert.equal(
      calls[0].sql,
      'select * from categories where id=$1'
    );
    assert.deepEqual(calls[0].values,['category-3']);
  }finally{
    delete require.cache[repositoryPath];

    if(previousRepositoryModule){
      require.cache[repositoryPath]=previousRepositoryModule;
    }

    if(previousDatabaseModule){
      require.cache[databasePath]=previousDatabaseModule;
    }else{
      delete require.cache[databasePath];
    }
  }
});

test('Owner icon page shows every icon from the global registry',()=>{
  const routes=fs.readFileSync(
    path.join(root,'src/routes/index.js'),
    'utf8'
  );
  const server=fs.readFileSync(
    path.join(root,'server.js'),
    'utf8'
  );
  const sidebar=fs.readFileSync(
    path.join(root,'views/partials/sidebar.ejs'),
    'utf8'
  );
  const owner=fs.readFileSync(
    path.join(root,'views/owner/index.ejs'),
    'utf8'
  );
  const registry=fs.readFileSync(
    path.join(root,'src/utils/icons.js'),
    'utf8'
  );

  assert.ok(routes.includes("'categories','font','icon','orders'"));
  assert.ok(routes.includes(
    'const owner=express.Router(); owner.use(requireAuth,requireOwner);'
  ));
  assert.ok(server.includes('app.locals.iconPaths = icons;'));
  assert.ok(registry.includes('module.exports = { icon, icons };'));
  assert.ok(sidebar.includes("['icon','Ikon','image']"));
  assert.ok(sidebar.includes("['font','Font','text-box-multiple-outline']"));
  assert.ok(owner.includes("ownerSection==='icon'"));
  assert.ok(owner.includes('Object.keys(iconPaths).sort()'));
  assert.ok(owner.includes("icon(iconName,'icon owner-icon-preview')"));
});

test('Owner category cards edit from the card surface and use icon-only delete',()=>{
  const ownerView=fs.readFileSync(
    path.join(root,'views/owner/index.ejs'),
    'utf8'
  );
  const responsive=fs.readFileSync(
    path.join(root,'public/css/responsive.css'),
    'utf8'
  );

  const start=ownerView.indexOf(
    "      <% } else if(ownerSection==='categories'){ %>"
  );
  const end=ownerView.indexOf(
    "      <% } else if(ownerSection==='users'){ %>"
  );
  assert.ok(start!==-1 && end>start);
  const section=ownerView.slice(start,end);

  assert.ok(section.includes('const rootCategories=categoryRows.filter(row=>'));
  assert.ok(section.includes('const subcategories=categoryRows.filter('));
  assert.ok(section.includes('class="owner-category-sublist"'));
  assert.ok(section.includes('subcategories.forEach(subcategory=>{'));

  assert.equal((section.match(/class="owner-category-edit"/g)||[]).length,2);
  assert.equal((section.match(/class="owner-category-delete"/g)||[]).length,2);

  assert.ok(section.includes('data-owner-edit-category='));
  assert.ok(section.includes('data-owner-delete-category="<%= row.id %>"'));
  assert.ok(section.includes('data-owner-delete-category="<%= subcategory.id %>"'));

  assert.ok(section.includes('<%= subcategories.length %> subkategori'));
  assert.ok(section.includes('title="<%= row.slug %>"'));
  assert.ok(section.includes('title="<%= subcategory.slug %>"'));
  assert.ok(section.includes("row.is_active?'is-active':'is-inactive'"));
  assert.ok(section.includes("subcategory.is_active?'is-active':'is-inactive'"));

  assert.ok(section.includes('aria-label="Edit kategori <%= row.name %>"'));
  assert.ok(section.includes('aria-label="Edit subkategori <%= subcategory.name %>"'));
  assert.ok(section.includes('aria-label="Hapus kategori <%= row.name %>"'));
  assert.ok(section.includes('aria-label="Hapus subkategori <%= subcategory.name %>"'));

  assert.equal(section.includes('>Hapus</button>'),false);
  assert.equal(section.includes('>Edit</button>'),false);
  assert.equal(section.includes('owner-category-fields'),false);
  assert.equal(section.includes('owner-category-actions'),false);

  assert.ok(responsive.includes(
    '.owner-page .owner-categories-grid{display:grid;grid-template-columns:minmax(0,1fr);gap:12px;min-width:0;max-width:100%;overflow:visible;padding:0}'
  ));
  assert.ok(responsive.includes(
    '.owner-page .owner-category-item{display:flex;flex-direction:column;gap:8px;min-width:0;max-width:100%}'
  ));
  assert.match(responsive,/\.owner-page \.owner-category-edit\s*\{[^}]*display\s*:\s*flex;[^}]*\}/);
  assert.match(responsive,/\.owner-page \.owner-category-meta\s*\{[^}]*justify-content\s*:\s*space-between;[^}]*\}/);

  const editRule=responsive.match(
    /\.owner-page \.owner-category-edit\s*\{([^}]*)\}/
  );
  assert.ok(editRule);
  assert.match(editRule[1],/padding:\s*14px;/);

  const headingRule=responsive.match(
    /\.owner-page \.owner-category-heading\s*\{([^}]*)\}/
  );
  assert.ok(headingRule);
  assert.match(headingRule[1],/padding-right:\s*40px;/);

  assert.ok(responsive.includes(
    '.owner-page .owner-category-meta>span:last-child{text-align:right}'
  ));
  assert.match(responsive,/\.owner-page \.owner-category-delete\s*\{[^}]*position\s*:\s*absolute;[^}]*width\s*:\s*32px;[^}]*height\s*:\s*32px;[^}]*\}/);

  assert.equal(
    responsive.includes('.owner-page .owner-category-fields'),
    false
  );
  assert.equal(
    responsive.includes('.owner-page .owner-category-actions'),
    false
  );
  assert.ok(responsive.includes(
    '.owner-page .owner-category-sublist{display:flex;flex-direction:column;gap:8px;margin-left:12px;padding-left:12px;border-left:1px solid var(--border-strong);min-width:0}'
  ));
});

test('Owner category deletion is owner-protected and keeps products',()=>{
  const repository=fs.readFileSync(
    path.join(root,'src/repositories/categories.repository.js'),
    'utf8'
  );
  const controller=fs.readFileSync(
    path.join(root,'src/controllers/api.controller.js'),
    'utf8'
  );
  const ownerView=fs.readFileSync(
    path.join(root,'views/owner/index.ejs'),
    'utf8'
  );
  const browser=fs.readFileSync(
    path.join(root,'public/js/pages.js'),
    'utf8'
  );

  assert.ok(route.includes(
    "ownerApi.delete('/categories/:id',asyncHandler(api.ownerController.categoryDelete));"
  ));
  assert.ok(repository.includes(
    "delete from categories where id=$1 returning *"
  ));
  assert.match(controller,/categoryDelete:async\(req,res\)=>/);
  assert.match(controller,/code:'CATEGORY_NOT_FOUND'/);
  assert.match(controller,/action:'DELETE_CATEGORY'/);
  assert.ok(ownerView.includes(
    'data-owner-delete-category="<%= row.id %>"'
  ));
  assert.ok(browser.includes(
    "window.JYYRModal.confirm('Hapus kategori ini? Produk yang menggunakan kategori ini akan tetap ada tanpa kategori.')"
  ));
  assert.ok(browser.includes(
    "ownerAction('/api/owner/categories/'+encodeURIComponent(deleteCat.dataset.ownerDeleteCategory),{},'DELETE','Kategori dihapus.')"
  ));
  assert.match(
    migrations,
    /category_id uuid references categories\(id\) on delete set null/i
  );
});

test('webhook route is raw-body protected before JSON parser',()=>{const server=fs.readFileSync(path.join(root,'server.js'),'utf8');const webhook=server.indexOf("app.use('/api/payment/webhook'");const json=server.indexOf('express.json');assert.ok(webhook!==-1&&json!==-1&&webhook<json)});

// BEGIN JYYR BUATQRIS CONTRACT TESTS
test('BuatQris and legacy Xendit callback routes coexist',()=>{
  const server=fs.readFileSync(path.join(root,'server.js'),'utf8');
  const routes=fs.readFileSync(path.join(root,'src/routes/index.js'),'utf8');

  assert.match(server,/app\.use\('\/api\/payment\/webhook',\s*webhookRouter\)/);
  assert.match(server,/app\.use\('\/api\/webhook\/xendit',\s*legacyXenditWebhookRouter\)/);
  assert.match(routes,/createWebhookRouter\('xendit'\)/);
});

test('BuatQris webhook code scopes providers and guards sandbox/early events',()=>{
  const source=fs.readFileSync(
    path.join(root,'src/services/payment/payment.service.js'),
    'utf8'
  );

  assert.match(source,/lower\(provider\)=lower\(\$2\)/);
  assert.match(source,/PAYMENT_REFERENCE_NOT_READY/);
  assert.match(source,/PAYMENT_WEBHOOK_SANDBOX_IGNORED/);
  assert.match(source,/raw_reference\?\.totalAmount|assertBuatQrisTotalAmount\(parsed,payment\)/);
});

test('public content and preview require PUBLISHED products',()=>{
  const s=fs.readFileSync(path.join(root,'src/services/delivery/delivery.service.js'),'utf8');
  assert.match(s,/p\.status product_status/);
  assert.match(s,/if\(!content\.variant_id\s*&&\s*published\s*&&\s*content\.access_type==='PUBLIC'\)/);
  assert.match(s,/if\(\s*!content\.variant_id\s*&&\s*published\s*&&\s*content\.access_type==='PREVIEW'/);
});

test('variant-specific content preserves shared legacy access and checks the purchased variant',()=>{
  const migration=fs.readFileSync(
    path.join(root,'database/migrations/042_product_content_variants.sql'),
    'utf8'
  );
  const repository=fs.readFileSync(
    path.join(root,'src/repositories/products.repository.js'),
    'utf8'
  );
  const controller=fs.readFileSync(
    path.join(root,'src/controllers/api.controller.js'),
    'utf8'
  );
  const routes=fs.readFileSync(
    path.join(root,'src/routes/index.js'),
    'utf8'
  );
  const browser=fs.readFileSync(
    path.join(root,'public/js/pages.js'),
    'utf8'
  );
  const delivery=fs.readFileSync(
    path.join(root,'src/services/delivery/delivery.service.js'),
    'utf8'
  );
  const page=fs.readFileSync(
    path.join(root,'src/controllers/page.controller.js'),
    'utf8'
  );
  const orders=fs.readFileSync(
    path.join(root,'src/repositories/orders.repository.js'),
    'utf8'
  );

  assert.match(migration,/add column if not exists variant_id uuid/i);
  assert.match(
    migration,
    /foreign key\s*\(variant_id,\s*product_id\)\s*references product_variants\(id,\s*product_id\)\s*on delete cascade/i
  );
  assert.match(repository,/const variantMap=new Map\(\)/);
  assert.match(repository,/variantMap\.set\(String\(v\.id\),String\(copiedVariant\.id\)\)/);
  assert.match(repository,/const activeByLabel=new Map/);
  assert.match(repository,/pc\.variant_id is null or pc\.variant_id=\$2/);
  assert.match(controller,/PRODUCT_VARIANT_CONTENT_PRIVATE/);
  assert.match(controller,/variant_id:variantId/);
  assert.match(routes,/variant_id:z\.string\(\)\.uuid\(\)\.nullable\(\)\.optional\(\)/);
  assert.match(routes,/variantId:z\.string\(\)\.uuid\(\)\.nullable\(\)\.optional\(\)/);
  assert.match(browser,/data-owner-content-variant/);
  assert.match(browser,/variantId:meta\.variantId\|\|null/);
  assert.match(browser,/variant_id:variantId/);
  assert.match(delivery,/oi\.variant_id=\$3/);
  assert.match(delivery,/e\.status='ACTIVE'/);
  assert.match(delivery,/!content\.variant_id/);
  assert.match(repository,/async function contentsForOrder\(items=\[\]\)/);
  assert.match(repository,/unnest\(\$1::uuid\[\],\s*\$2::uuid\[\]\)/);
  assert.match(repository,/pc\.variant_id is null or pc\.variant_id=requested\.variant_id/);
  assert.match(page,/productRepo\.contentsForOrder\(order\.items\)/);
  assert.match(page,/itemKey\(item\.product_id,item\.variant_id\)/);
  assert.match(orders,/'variant_id',oi\.variant_id/);
});
test('Owner content target variant dropdown displays saved variant icons',()=>{
  const controller=fs.readFileSync(
    path.join(root,'src/controllers/api.controller.js'),
    'utf8'
  );
  const browser=fs.readFileSync(
    path.join(root,'public/js/pages.js'),
    'utf8'
  );
  const picker=fs.readFileSync(
    path.join(root,'public/js/pickers.js'),
    'utf8'
  );
  const components=fs.readFileSync(
    path.join(root,'public/css/components.css'),
    'utf8'
  );

  assert.ok(controller.includes(
    'icon_url:variant.icon_path?storage.publicUrl(publicAssetBucket,variant.icon_path):null'
  ));

  const normalizedBrowser=browser.replace(/\s+/g,'');
  assert.ok(normalizedBrowser.includes(
    '...variants.map(variant=>[variant.id,variant.label,variant.icon_url'
  ));

  assert.ok(browser.includes(
    'data-icon-url="${esc(optionIconUrl||\'\')}"'
  ));

  assert.ok(picker.includes('selected.dataset.iconUrl'));
  assert.ok(components.includes('.jyyr-select-icon{'));
});

test('Product card stock badge reflects reliable available stock state',()=>{
  const fs=require('node:fs');
  const path=require('node:path');
  const root=path.resolve(__dirname,'../..');

  const repository=fs.readFileSync(
    path.join(root,'src/repositories/products.repository.js'),
    'utf8'
  );
  const card=fs.readFileSync(
    path.join(root,'views/partials/product-card.ejs'),
    'utf8'
  );
  const styles=fs.readFileSync(
    path.join(root,'public/css/store.css'),
    'utf8'
  );

  assert.doesNotMatch(repository,/stock_capacity/);
  assert.match(repository,/sum\(greatest\(pv\.stock-pv\.reserved_stock,0\)\)/);

  assert.doesNotMatch(card,/stockCapacity|initialStock|purchase_count|Sedikit/);
  assert.match(card,/const stockStatus = stock <= 0 \? 'sold-out' : 'green';/);
  assert.match(card,/const stockLabel = stockStatus === 'sold-out' \? 'Habis' : 'Tersedia';/);
  assert.match(card,/product-stock--<%= stockStatus %>/);
  assert.match(card,/<%= stockLabel %>/);

  assert.match(styles,/\.product-stock--green\{color:var\(--success\)\}/);
  assert.match(styles,/\.product-stock--orange\{color:var\(--warning\)\}/);
  assert.match(styles,/\.product-stock--sold-out\{color:var\(--error\)\}/);
});

test('Product detail image preview crops to 4:5 and opens active image',()=>{
  const detail=fs.readFileSync(
    path.join(root,'views/pages/product-detail.ejs'),
    'utf8'
  );
  const css=fs.readFileSync(
    path.join(root,'public/css/store.css'),
    'utf8'
  );
  const browser=fs.readFileSync(
    path.join(root,'public/js/pages.js'),
    'utf8'
  );
  const runtime=fs.readFileSync(
    path.join(root,'public/js/app.js'),
    'utf8'
  );
  const modal=fs.readFileSync(
    path.join(root,'public/js/modal.js'),
    'utf8'
  );

  assert.match(detail,/data-product-image-open/);
  assert.match(detail,/class="detail-image-frame"/);

  assert.match(
    css,/\.detail-media\s*\{[^}]*max-width:\s*544px/s
  );
  assert.match(
    css,/\.detail-image-frame\s*\{[^}]*aspect-ratio:\s*4\s*\/\s*5/s
  );
  assert.match(
    css,/\.detail-image\s*\{[^}]*object-fit:\s*cover/s
  );
  assert.match(
    css,/\.detail-image-open\s*\{[^}]*cursor:\s*zoom-in/s
  );
  assert.match(css,/\.modal\.product-image-modal\s*\{/);
  assert.match(
    css,/\.product-image-modal-content img\s*\{[^}]*object-fit:\s*contain/s
  );

  assert.match(
    css,/\.detail-image-frame > \.product-image-transition-previous\s*\{/
  );

  assert.match(
    css,/\.product-image-modal-content > \.product-image-transition-previous\s*\{/
  );

  assert.match(browser,/window\.JYYRModal\?\.open\(/);
  assert.match(browser,/image\.currentSrc\|\|image\.src/);
  assert.match(browser,/imageOpenButton\.hidden=!nextIconUrl/);
  assert.match(browser,/PRODUCT DETAIL IMAGE VARIANT SWIPE/);
  assert.match(browser,/document\.addEventListener\('pointerdown'/);
  assert.match(browser,/document\.addEventListener\('pointerup'/);
  assert.match(browser,/targetOption\.click\(\)/);
  assert.match(detail,/if\(productImageVariants\.length\)/);
  assert.match(detail,/data-product-variant-nav aria-label/);
  assert.match(detail,/data-product-variant-prev/);
  assert.match(detail,/data-product-variant-next/);
  assert.match(browser,/function productVariantOptions\(\)/);
  assert.match(browser,/function syncProductVariantNavigation\(\)/);
  assert.ok(browser.includes("?`[ ${String(options[currentIndex].dataset.label||'Pilih varian')} ]`"));
  assert.match(css,/\[data-product-variant-prev\]\s+\.product-image-variant-arrow\s*\{[^}]*border-left:3px solid currentColor/s);
  assert.match(css,/\[data-product-variant-next\]\s+\.product-image-variant-arrow\s*\{[^}]*border-right:3px solid currentColor/s);
  assert.match(browser,/function moveProductVariant\(direction\)/);
  assert.match(browser,/variantNav\.cloneNode\(true\)/);
  assert.match(detail,/class="product-image-variant-arrow"/);
  assert.match(css,/\.product-image-variant-nav\s*\{[^}]*background:\s*transparent/s);
  assert.match(css,/\.product-image-variant-nav\s*\{[^}]*border:\s*0/s);
  assert.match(css,/\.product-image-variant-nav button\s*\{[^}]*align-items:\s*center/s);
  assert.match(css,/^\.product-image-variant-arrow\s*\{/m);
  assert.match(css,/\[data-product-variant-next\]\s+\.product-image-variant-arrow/);
  assert.match(browser,/syncProductVariantNavigation\(\)/);
  assert.match(css,/\.product-image-variant-nav\s*\{[^}]*position:\s*absolute/s);
  assert.match(css,/\.product-image-variant-nav button:disabled/);
  assert.ok(browser.includes('function swapProductDetailImage(image,nextUrl){'));
  assert.ok(browser.includes('preload.decode()'));
  assert.ok(browser.includes('prefers-reduced-motion: reduce'));
  assert.ok(browser.includes('previous.animate('));
  assert.ok(browser.includes('swapProductDetailImage(selectedIcon,nextIconUrl)'));
  assert.ok(browser.includes('swapProductDetailImage(modalImage,nextIconUrl)'));
  assert.match(css,/\.detail-image-open\s*\{[^}]*touch-action:\s*pan-y/s);
  assert.match(css,/\.product-image-modal-content\s*\{[^}]*touch-action:\s*none/s);
  assert.match(runtime,/img\.matches\('\.detail-image'\)/);
  assert.match(runtime,/querySelector\('\[data-product-image-open\]'\)/);
  assert.match(browser,/window\.setTimeout\(\(\)=>\{\s*suppressProductImageSwipeClick=false;\s*\},0\)/);

  assert.match(modal,/window\.JYYRModal=\{open,close,confirm\}/);
  assert.ok(modal.includes("function open(html, modalClass='')"));
  assert.match(
    css,/\.modal\.product-image-modal \.modal-close\s*\{\s*display:\s*none;\s*\}/
  );

  assert.match(browser,/product-image-modal-content" tabindex="0"/);
  assert.doesNotMatch(browser,/showCloseButton:false/);
  assert.match(browser,/function closeProductImageModal\(direction\)/);
  assert.match(browser,/Math\.abs\(deltaY\)>=72/);
  assert.match(browser,/closeProductImageModal\(deltaY<0\?-1:1\)/);
  assert.match(browser,/backdrop\.animate\(/);
});

test('Product detail variant cards select through shared picker',()=>{
  const fs=require('node:fs');
  const path=require('node:path');
  const root=path.resolve(__dirname,'../..');

  const template=fs.readFileSync(
    path.join(root,'views/pages/product-detail.ejs'),
    'utf8'
  );
  const picker=fs.readFileSync(
    path.join(root,'public/js/pickers.js'),
    'utf8'
  );

  assert.match(template,/data-product-variant-picker/);
  assert.match(template,/data-product-variant-select/);
  assert.match(template,/data-jyyr-select-option/);

  assert.match(picker,/const option=\s*event\.target\.closest\(\s*'\[data-jyyr-select-option\]'\s*\)/);
  assert.match(picker,/chooseOption\(option\)/);
  assert.match(picker,/const inlinePicker=option\.closest\('\[data-product-variant-picker\]'\)/);
  assert.match(picker,/value\.value=String\(option\.dataset\.value\|\|''\)/);
  assert.match(picker,/syncSelect\(inlinePicker\)/);
  assert.match(picker,/new Event\('input',\{bubbles:true\}\)/);
  assert.match(picker,/new Event\('change',\{bubbles:true\}\)/);
});

test('Owner content icon follows the selected target',()=>{
  const fs=require('node:fs');
  const path=require('node:path');
  const root=path.resolve(__dirname,'../..');

  const view=fs.readFileSync(
    path.join(root,'views/owner/index.ejs'),
    'utf8'
  );
  const pages=fs.readFileSync(
    path.join(root,'public/js/pages.js'),
    'utf8'
  );
  const styles=fs.readFileSync(
    path.join(root,'public/css/pages.css'),
    'utf8'
  );

  assert.ok(view.includes(
    'thumbnailUrl:ownerProduct.thumbnail_path?assetUrl(publicAssetBucket,ownerProduct.thumbnail_path):null'
  ));
  const normalizedPages=pages.replace(/\s+/g,'');
  assert.ok(normalizedPages.includes(
    'constproductThumbnailUrl=window.__OWNER_PRODUCT_EDITOR?.id===productId'
  ));
  assert.ok(pages.includes(
    'variants.find(variant=>String(variant.id)===String(c.variant_id))'
  ));
  assert.ok(pages.includes(
    'String(targetVariant?.icon_url||productThumbnailUrl)'
  ));
  assert.ok(pages.includes(
    '<div class="owner-content-icon">${iconMarkup}</div>'
  ));
  assert.ok(styles.includes('.owner-content-icon img{'));
});

test('Owner content edit uses scoped metadata updates and preserves stored files',()=>{
  const route=fs.readFileSync(
    path.join(root,'src/routes/index.js'),
    'utf8'
  );
  const api=fs.readFileSync(
    path.join(root,'src/controllers/api.controller.js'),
    'utf8'
  );
  const repository=fs.readFileSync(
    path.join(root,'src/repositories/products.repository.js'),
    'utf8'
  );
  const browser=fs.readFileSync(
    path.join(root,'public/js/pages.js'),
    'utf8'
  );
  const styles=fs.readFileSync(
    path.join(root,'public/css/pages.css'),
    'utf8'
  );

  assert.ok(route.includes(
    "ownerApi.put('/products/:id/content/:contentId',validate(ownerProductContentUpdateSchema),asyncHandler(api.ownerController.productContentUpdate));"
  ));
  assert.ok(api.includes('productContentUpdate:async(req,res)=>'));
  const normalizedApi=api.replace(/\s+/g,'');
  assert.ok(normalizedApi.includes('repo.updateContent(req.params.contentId,'));

  assert.ok(api.includes("Object.prototype.hasOwnProperty.call(req.body,'variant_id')"));
  assert.ok(api.includes("req.body.access_type??existing.access_type??'PURCHASED'"));
  assert.ok(api.includes('req.body.description??existing.description'));
  assert.ok(api.includes('req.body.text_content??existing.text_content'));
  assert.ok(api.includes('req.body.url??existing.url'));
  assert.ok(api.includes('req.body.sort_order??existing.sort_order'));

  assert.ok(browser.includes('name="sort_order" value="${esc(editingContent?.sort_order??0)}"'));
  assert.ok(browser.includes("sort_order:Number(fd.get('sort_order')??0)"));
  assert.ok(browser.includes('!form.dataset.ownerContentId'));

  const updateStart=repository.indexOf(
    'async function updateContent(id,data,productId=null)'
  );
  const updateEnd=repository.indexOf(
    'async function deleteContent',
    updateStart
  );

  assert.ok(updateStart>=0&&updateEnd>updateStart);

  const update=repository.slice(updateStart,updateEnd);
  assert.ok(update.includes('product_id=$9'));
  assert.doesNotMatch(update,/storage_path\s*=/);

  assert.ok(browser.includes('data-owner-content-edit="${esc(c.id)}"'));
  assert.ok(browser.includes("window.JYYRIcon?.('edit')"));
  assert.ok(browser.includes("isEditing?'PUT':'POST'"));
  assert.ok(styles.includes('.owner-content-row-actions{'));
});

test('OWNER role cannot be assigned through the normal role API/repository',()=>{
  const repo=fs.readFileSync(path.join(root,'src/repositories/users.repository.js'),'utf8');
  const api=fs.readFileSync(path.join(root,'src/controllers/api.controller.js'),'utf8');
  assert.match(repo,/OWNER_BOOTSTRAP_ONLY/);
  assert.match(api,/OWNER_BOOTSTRAP_ONLY/);
});
test('gateway order checks payment readiness before reserving stock',()=>{
  const s=fs.readFileSync(path.join(root,'src/controllers/api.controller.js'),'utf8');
  assert.match(s,/payment\.assertProviderReady\(\{testMode:paymentMode==='SANDBOX'\}\);[\s\S]*?orders\.createGatewayOrder/);
});
test('checkout and deposit retries reuse stable keys and prevent payment-mode crossover',()=>{
  const browser=fs.readFileSync(path.join(root,'public/js/pages.js'),'utf8');
  const controller=fs.readFileSync(path.join(root,'src/controllers/api.controller.js'),'utf8');
  const orderService=fs.readFileSync(path.join(root,'src/services/order/order.service.js'),'utf8');

  assert.match(browser,/function beginIdempotentAction/);
  assert.match(browser,/idempotencyKey:checkoutAction\.key/);
  assert.match(browser,/idempotencyKey:depositAction\.key/);
  assert.match(browser,/completeIdempotentAction\(checkoutAction\)/);
  assert.match(browser,/completeIdempotentAction\(depositAction\)/);
  assert.match(controller,/assertOrderPaymentMode\(created\.order,'BALANCE'\)/);
  assert.match(controller,/assertOrderPaymentMode\(created\.order,paymentMode\)/);
  assert.equal((orderService.match(/await resolveIdempotencyConflict\(error,userId,idempotencyKey\)/g)||[]).length,2);
});
test('deposit idempotency is scoped and lookup is user-bound',()=>{
  const s=fs.readFileSync(path.join(root,'src/services/deposit/deposit.service.js'),'utf8');
  assert.match(s,/scopedIdempotencyKey\('dep',userId,idempotencyKey\)/);
  assert.match(s,/scopedIdempotencyKey\('pdep',userId,requestKey\)/);
  assert.match(s,/paymentService\.assertProviderReady\(\)/);
  assert.match(s,/where user_id=\$1 and \(idempotency_key=\$2/);
});
test('paid deposit webhook retries and expiry races are reconciled idempotently',()=>{
  const payment=fs.readFileSync(
    path.join(root,'src/services/payment/payment.service.js'),
    'utf8'
  );
  const expiry=fs.readFileSync(
    path.join(root,'src/services/deposit/expiration.service.js'),
    'utf8'
  );
  const cron=fs.readFileSync(
    path.join(root,'src/controllers/cron.controller.js'),
    'utf8'
  );

  assert.match(payment,/async function settlePaidDeposit/);
  assert.match(payment,/lateDepositPayment/);
  assert.match(payment,/PAYMENT_DEPOSIT_RECONCILIATION_REQUIRED/);
  assert.match(payment,/async function reconcilePaidDeposits/);
  assert.match(payment,/metadata->>'requestedStatus'='PAID'/);
  assert.match(
    expiry,
    /not exists\s*\(\s*select 1\s+from payments p[\s\S]*?p\.status in \('PENDING','PAID'\)/
  );
  assert.match(cron,/paymentService\.reconcilePaidDeposits/);
  assert.match(cron,/depositReconciliation/);
});

test('checkout idempotency key is independent of payment method and reflects intent',()=>{
  const browser=fs.readFileSync(
    path.join(root,'public/js/pages.js'),
    'utf8'
  );
  const template=fs.readFileSync(
    path.join(root,'views/pages/checkout.ejs'),
    'utf8'
  );

  assert.match(template,/data-checkout-intent=/);

  const start=browser.indexOf(
    'const checkoutAction=beginIdempotentAction('
  );
  const end=browser.indexOf('checkout.disabled=true;',start);

  assert.ok(start>=0&&end>start,'Checkout idempotency action is absent.');

  const action=browser.slice(start,end);
  assert.match(action,/checkout\.dataset\.checkoutIntent/);
  assert.doesNotMatch(action,/paymentMethod\s*:/);
});

test('deposit expiration updates pending deposits',()=>{
  const s=fs.readFileSync(path.join(root,'src/jobs/payment-expiration.job.js'),'utf8');
  assert.match(s,/update deposits set status='EXPIRED'/);
});


test('deposit placeholder is created before external provider call',()=>{
  const s=fs.readFileSync(
    path.join(root,'src/services/deposit/deposit.service.js'),
    'utf8'
  );
  const start=s.indexOf('async function createAndPay(');
  const placeholder=s.indexOf('insert into payments(',start);
  const providerCall=s.indexOf('paymentProvider.createPayment(',start);
  assert.ok(start>=0 && placeholder>start && providerCall>placeholder);
  assert.match(s,/select \* from deposits where id=\$1 and user_id=\$2 for update/);
  assert.match(s,/PAYMENT_PROVISIONING_IN_PROGRESS/);
  assert.match(s,/PROVIDER_RESULT_UNKNOWN/);
  assert.match(s,/paymentExpiryFallbackMinutes/);
  assert.match(s,/fallbackExpiryMinutes\*60\*1000/);
});


test('BuatQris order retry blocks uncertain placeholders',()=>{
  const s=fs.readFileSync(
    path.join(root,'src/services/payment/payment.service.js'),
    'utf8'
  );
  assert.match(s,/providerName==='buatqris'/);
  assert.match(s,/provisioningBlocked:true/);
  assert.match(s,/PAYMENT_PROVISIONING_IN_PROGRESS/);
  assert.match(s,/PROVIDER_RESULT_UNKNOWN/);
});

test('order payment locks follow order before payment',()=>{
  const s=fs.readFileSync(
    path.join(root,'src/services/payment/payment.service.js'),
    'utf8'
  );
  const start=s.indexOf('async function processWebhook(');
  const candidate=s.indexOf(
    'select * from payments where reference=$1 and lower(provider)=lower($2)',
    start
  );
  const orderLock=s.indexOf(
    'select * from orders where id=$1 for update',
    start
  );
  const paymentLock=s.indexOf(
    'select * from payments where id=$1 for update',
    start
  );
  assert.ok(start>=0 && candidate>start && orderLock>candidate);
  assert.ok(paymentLock>orderLock);

  const job=fs.readFileSync(
    path.join(root,'src/jobs/payment-expiration.job.js'),
    'utf8'
  );
  const loop=job.indexOf('async function expirePayment');
  const expiryOrderLock=job.indexOf(
    'select * from orders where id=$1 for update',
    loop
  );
  const expiryPaymentLock=job.indexOf(
    'select * from payments where id=$1 and status=',
    loop
  );
  assert.ok(loop>=0 && expiryOrderLock>loop);
  assert.ok(expiryPaymentLock>expiryOrderLock);
});

test('payment webhook preserves provider metadata',()=>{
  const s=fs.readFileSync(
    path.join(root,'src/services/payment/payment.service.js'),
    'utf8'
  );
  assert.match(
    s,
    /raw_reference=coalesce\(raw_reference,'\{\}'::jsonb\)\|\|jsonb_build_object\('_lastWebhook',\$4::jsonb\)/
  );
  assert.match(s,/reference=coalesce\(reference,\$2\)/);
});

test('BuatQris production config has no Xendit token dependency',()=>{
  const s=fs.readFileSync(
    path.join(root,'src/config/env.js'),
    'utf8'
  );
  const start=s.indexOf("} else if (paymentProvider === 'buatqris') {");
  const end=s.indexOf(
    "} else if (paymentProvider === 'generic-json') {",
    start
  );
  assert.ok(start>=0 && end>start);
  const block=s.slice(start,end);
  assert.match(block,/BUATQRIS_SIGNING_SECRET/);
  assert.doesNotMatch(block,/XENDIT_WEBHOOK_TOKEN/);
});

// END JYYR BUATQRIS CONTRACT TESTS

test('Owner product create/edit selects subcategories',()=>{
  const browser=fs.readFileSync(
    path.join(root,'public/js/pages.js'),
    'utf8'
  );

  assert.match(
    browser,
    /<span>Subkategori<\/span>\s*\$\{pickerSelect\(\{\s*name:'category_id',\s*value:'',/
  );
  assert.match(
    browser,
    /<span>Subkategori<\/span>\s*\$\{pickerSelect\(\{\s*name:'category_id',\s*value:d\.category_id\|\|''/
  );
  assert.match(browser, /\.filter\(c=>!!c\.parent_id\)/);
  assert.match(
    browser,
    /\.filter\(c=>!!c\.parent_id \|\| String\(c\.id\)===String\(d\.category_id\)\)/
  );
  assert.match(browser, /'Kategori lama · '\+c\.name/);
});

test('Owner category icons use the global registry and persist both hierarchy levels',()=>{
  const route=fs.readFileSync(path.join(root,'src/routes/index.js'),'utf8');
  const service=fs.readFileSync(path.join(root,'src/services/category/category.service.js'),'utf8');
  const repository=fs.readFileSync(path.join(root,'src/repositories/categories.repository.js'),'utf8');
  const browser=fs.readFileSync(path.join(root,'public/js/pages.js'),'utf8');
  const picker=fs.readFileSync(path.join(root,'public/js/pickers.js'),'utf8');
  const app=fs.readFileSync(path.join(root,'views/app.ejs'),'utf8');
  const migration=fs.readFileSync(path.join(root,'database/migrations/046_category_icon_keys.sql'),'utf8');

  assert.match(route,/icon_key:z\.string\(\)\.trim\(\)\.max\(120\)\.nullable\(\)\.optional\(\)/);
  assert.match(route,/subcategory_icon_key:z\.string\(\)\.trim\(\)\.max\(120\)\.nullable\(\)\.optional\(\)/);

  assert.ok(browser.includes("Object.keys(window.JYYR?.icons||{}).sort()"));
  assert.ok(browser.includes("categoryIconPicker('icon_key'"));
  assert.ok(browser.includes("categoryIconPicker('subcategory_icon_key'"));
  assert.ok(browser.includes("icon_key:String(fd.icon_key||'').trim()||null"));
  assert.ok(browser.includes("subcategory_icon_key:String(fd.subcategory_icon_key||'').trim()||null"));

  assert.ok(service.includes('subcategory_icon_key'));
  assert.ok(repository.includes('icon_key=$4'));
  assert.ok(repository.includes('subcategory_icon_key||null'));
  assert.ok(picker.includes("selected.dataset.iconName"));

  assert.ok(app.includes("'streamline-plump-color:star-medal':'0 0 48 48'"));
  assert.ok(app.includes("'video-game':'0 0 128 128'"));
  assert.ok(app.includes("'qris':'0 0 108.37466 17.412731'"));
  assert.ok(app.includes('jyyr-crown-gradient-client-'));
  assert.match(migration,/add column if not exists icon_key text/i);
});

test('category and subcategory icons render across product surfaces',()=>{
  const storeView=fs.readFileSync(
    path.join(root,'views/pages/store.ejs'),
    'utf8'
  );
  const detailView=fs.readFileSync(
    path.join(root,'views/pages/product-detail.ejs'),
    'utf8'
  );
  const ownerView=fs.readFileSync(
    path.join(root,'views/owner/index.ejs'),
    'utf8'
  );
  const browser=fs.readFileSync(
    path.join(root,'public/js/pages.js'),
    'utf8'
  );
  const productsRepository=fs.readFileSync(
    path.join(root,'src/repositories/products.repository.js'),
    'utf8'
  );
  const styles=fs.readFileSync(
    path.join(root,'public/css/store.css'),
    'utf8'
  );

  assert.ok(homeView.includes("icon(c.icon_key||'category-management'"));
  assert.ok(homeView.includes("icon(parentCategory.icon_key||'category-management'"));
  assert.ok(homeView.includes("icon(group.category.icon_key||'category-management'"));

  assert.ok(storeView.includes('data-icon-name="<%= c.icon_key||\'category-management\' %>"'));
  assert.ok(storeView.includes("icon(categoryParent.icon_key||'category-management'"));
  assert.ok(storeView.includes("icon(c.icon_key||'category-management'"));

  assert.ok(detailView.includes("product.category_parent_icon_key||product.category_icon_key||'category-management'"));
  assert.ok(detailView.includes("icon(product.category_parent_icon_key||product.category_icon_key||'category-management'"));
  assert.doesNotMatch(
    detailView,
    /Jelajahi Kategori|product-detail-category-grid|product-category-title/
  );

  assert.ok(ownerView.includes("icon(row.icon_key||'category-management'"));
  assert.ok(ownerView.includes("icon(subcategory.icon_key||'category-management'"));
  assert.ok(ownerView.includes('row.category_icon_key'));

  assert.ok(browser.includes("window.JYYRIcon(p.category_icon_key||'category-management'"));
  assert.ok(browser.includes("window.JYYRIcon(c.icon_key||'category-management'"));
  assert.ok(browser.includes("return [c.id,categoryLabel,'',c.icon_key||'category-management'];"));

  assert.ok(productsRepository.includes('c.icon_key category_icon_key'));
  assert.ok(productsRepository.includes('parent_c.icon_key category_parent_icon_key'));
  assert.ok(styles.includes('.category-name-with-icon'));

  const sharedStyles=fs.readFileSync(
    path.join(root,'public/css/components.css'),
    'utf8'
  );

  assert.doesNotMatch(
    sharedStyles,
    /\.category-card span,\.category-card small\{display:block\}/
  );

  assert.match(
    styles,
    /\.category-name-with-icon\s*\{[^}]*display\s*:\s*inline-flex;/
  );

  assert.match(
    styles,
    /\.category-card__content\s*\{[^}]*display\s*:\s*flex;/
  );
});

test('category hierarchy supports one-level subcategories',()=>{
  const categoryRepository=fs.readFileSync(
    path.join(root,'src/repositories/categories.repository.js'),
    'utf8'
  );
  const categoryService=fs.readFileSync(
    path.join(root,'src/services/category/category.service.js'),
    'utf8'
  );
  const productRepository=fs.readFileSync(
    path.join(root,'src/repositories/products.repository.js'),
    'utf8'
  );
  const ownerView=fs.readFileSync(
    path.join(root,'views/owner/index.ejs'),
    'utf8'
  );
  const browser=fs.readFileSync(
    path.join(root,'public/js/pages.js'),
    'utf8'
  );
  const storeView=fs.readFileSync(
    path.join(root,'views/pages/store.ejs'),
    'utf8'
  );
  const homeView=fs.readFileSync(
    path.join(root,'views/pages/home.ejs'),
    'utf8'
  );

  assert.match(
    migrations,
    /alter table categories\s+add column if not exists parent_id uuid\s+references categories\(id\) on delete set null/i
  );
  assert.match(
    route,
    /parent_id:z\.string\(\)\.uuid\(\)\.nullable\(\)\.optional\(\)/
  );
  assert.match(categoryRepository,/parent_id/);
  assert.match(categoryService,/CATEGORY_DEPTH_LIMIT/);
  assert.match(productRepository,/parent_c\.slug=\$3/);
  assert.match(ownerView,/const rootCategories=categoryRows\.filter\(row=>/);
  assert.match(ownerView,/const subcategories=categoryRows\.filter\(/);
  assert.match(ownerView,/class="owner-category-sublist"/);
  assert.match(ownerView,/subcategories\.forEach\(subcategory=>\{/);
  assert.ok(browser.includes(
    "subcategory:String(fd.subcategory||'').trim()"
  ));
  assert.match(storeView,/categoryParent/);
  assert.match(storeView,/categoryLabel/);
  assert.match(homeView,/categories\.filter\(c=>!c\.parent_id\)/);
});


test('homepage displays products across active category groups and uncategorized products',()=>{
  const repository=fs.readFileSync(
    path.join(root,'src/repositories/products.repository.js'),
    'utf8'
  );
  const service=fs.readFileSync(
    path.join(root,'src/services/product/product.service.js'),
    'utf8'
  );
  const controller=fs.readFileSync(
    path.join(root,'src/controllers/page.controller.js'),
    'utf8'
  );
  const homeView=fs.readFileSync(
    path.join(root,'views/pages/home.ejs'),
    'utf8'
  );
  const homeStyles=fs.readFileSync(
    path.join(root,'public/css/store.css'),
    'utf8'
  );

  assert.match(repository,/async function listHomepageHighlights\(limitPerCategory=6\)/);
  assert.match(repository,/p\.status='PUBLISHED'/);
  assert.match(repository,/homepage_category_id/);
  assert.match(repository,/count\(\*\) over\s*\(\s*partition by homepage_category_id\s*\)::int as category_product_count/);
  assert.match(repository,/row_number\(\) over\s*\(\s*partition by homepage_category_id\s*order by sort_order asc,created_at desc,id desc\s*\) as category_product_rank/);
  assert.match(service,/async function homepageHighlights\(limitPerCategory=6\)/);
  assert.match(service,/products\.listHomepageHighlights\(limitPerCategory\)/);
  assert.match(service,/categoryTotals\.get\(String\(category\.id\)\)\|\|0/);
  assert.match(service,/category:\{id:null,name:'Produk lainnya',slug:null,parent_id:null\}/);
  assert.match(controller,/products\.homepageHighlights\(6\)/);
  assert.match(controller,/total:group\.total/);
  assert.match(homeView,/subcategoryGroups\.forEach\(group=>/);
  assert.match(homeView,/<h2><span class="category-name-with-icon">[\s\S]*?<%= group\.category\.name %><\/span><\/span><\/h2>[\s\S]*?home-subcategory-count/);
  assert.match(homeView,/home-subcategory-count" aria-label="<%= group\.total %> item produk">[\s\S]*?<%= group\.total %>/);
  assert.match(homeStyles,/\.home-page \.home-subcategory-rule[\s\S]*?height:1px/);
  assert.match(homeStyles,/\.home-page \.home-subcategory-count,\s*\.store-provider-catalog \.home-subcategory-count\{[\s\S]*?\bborder:1px solid var\(--border\);[\s\S]*?\}/);
  assert.match(homeStyles,/\.home-page \.home-subcategory-count,\s*\.store-provider-catalog \.home-subcategory-count\{(?=[^{}]*border-radius:999px;)(?=[^{}]*padding:2px 7px;)[^{}]*\}/);
  assert.match(homeView,/group\.products\.forEach\(product=>/);
  assert.match(homeView,/productCardImageLoading:homepageProductIndex===1\?'eager':'lazy'/);
  assert.match(homeView,/productCardImageFetchPriority:homepageProductIndex===1\?'high':null/);
  assert.ok(homeView.includes('src="/images/banners/brand-banner.jpg"'));
  assert.match(homeView,/width="1600"\s+height="900"/);
  assert.doesNotMatch(homeView,/brand-banner\.webp/);

  assert.ok(homeView.includes(
    'aria-label="Lihat semua produk kategori <%= group.category.name %>"'
  ));

  assert.ok(homeStyles.includes(
    '.home-page .home-subcategory-header .text-link{\n  grid-column:3;\n  grid-row:2;\n  font-size:15px;\n  color:var(--info);'
  ));

  const appView=fs.readFileSync(
    path.join(root,'views/app.ejs'),
    'utf8'
  );

  const pagesStyles=fs.readFileSync(
    path.join(root,'public/css/pages.css'),
    'utf8'
  );

  const animationsStyles=fs.readFileSync(
    path.join(root,'public/css/animations.css'),
    'utf8'
  );

  assert.ok(appView.includes("<% if (view !== 'pages/home') { %>"));
  assert.ok(animationsStyles.includes('@keyframes page-reveal'));
  assert.ok(animationsStyles.includes('/* GLOBAL PAGE ENTRANCE SEQUENCE */'));
  assert.match(
    animationsStyles,
    /\.main-content\s*>\s*\*\s*>\s*\*,\s*\.auth-shell:not\(\.auth-shell-login\)\s+\.auth-card\s*>\s*\*\s*\{\s*animation:page-reveal \.48s cubic-bezier\(\.22,1,\.36,1\) both;\s*\}/
  );
  assert.match(
    animationsStyles,
    /\.main-content\s*>\s*\*\s*>\s*:nth-child\(2\),\s*\.auth-shell:not\(\.auth-shell-login\)\s+\.auth-card\s*>\s*:nth-child\(2\)\s*\{\s*animation-delay:\.08s;\s*\}/
  );
  assert.match(
    animationsStyles,
    /\.main-content\s*>\s*\*\s*>\s*:nth-child\(12\),\s*\.auth-shell:not\(\.auth-shell-login\)\s+\.auth-card\s*>\s*:nth-child\(12\)\s*\{\s*animation-delay:\.88s;\s*\}/
  );
  assert.match(
    animationsStyles,
    /@media\(prefers-reduced-motion:reduce\)[\s\S]*?\.main-content\s*>\s*\*\s*>\s*\*,\s*\.auth-shell:not\(\.auth-shell-login\)\s+\.auth-card\s*>\s*\*\s*\{\s*animation:none!important;/
  );
  assert.ok(pagesStyles.includes('/* LOGIN ENTRANCE SEQUENCE */'));
  assert.ok(pagesStyles.includes('animation:page-reveal .48s cubic-bezier(.22,1,.36,1) both;'));
  assert.ok(!pagesStyles.includes('@keyframes page-reveal'));
  assert.ok(!pagesStyles.includes('/* GLOBAL PAGE ENTRANCE SEQUENCE */'));

  const productCard=fs.readFileSync(
    path.join(root,'views/partials/product-card.ejs'),
    'utf8'
  );
  assert.match(productCard,/width="600"[\s\S]*?height="600"[\s\S]*?loading="<%= imageLoading %>"/);
  assert.match(productCard,/fetchpriority="<%= imageFetchPriority %>"/);
  assert.match(productCard,/typeof productCardImageLoading !== 'undefined' \? productCardImageLoading : 'lazy'/);
  assert.doesNotMatch(homeView,/<h2>New Product<\/h2>/);
});

test('owner APIs require auth + owner middleware',()=>assert.match(route,/const ownerApi=express\.Router\(\); ownerApi\.use\(requireAuth,requireOwner\)/));




test('Owner ticket status trigger centers its vertical dots',()=>{
  const ownerTicketView=fs.readFileSync(
    path.join(root,'views/owner/ticket-detail.ejs'),
    'utf8'
  );
  const css=fs.readFileSync(
    path.join(root,'public/css/pages.css'),
    'utf8'
  );

  assert.match(
    ownerTicketView,
    /<span class="owner-ticket-status-dots" aria-hidden="true"><\/span>/
  );
  assert.match(
    ownerTicketView,
    /<span data-jyyr-select-label hidden><%= ticketStatus %><\/span>/
  );
  assert.match(
    ownerTicketView,
    /<span class="jyyr-select-chevron" aria-hidden="true" hidden><\/span>/
  );
  assert.doesNotMatch(
    ownerTicketView,
    />[ \t]+<span class="owner-ticket-status-dots"/,
    'Markup ikon harus berada pada baris terpisah.'
  );

  const button=css.match(
    /\.owner-ticket-detail-page\s+\.owner-ticket-status-trigger\s*\{([^}]+)\}/
  );
  assert.ok(button,'CSS tombol status harus tersedia.');
  assert.match(button[1],/position\s*:\s*relative\s*;/);
  assert.match(button[1],/width\s*:\s*38px\s*;/);
  assert.match(button[1],/height\s*:\s*38px\s*;/);
  assert.match(button[1],/display\s*:\s*grid\s*;/);
  assert.match(button[1],/place-items\s*:\s*center\s*;/);
  assert.match(button[1],/border-radius\s*:\s*50%\s*;/);

  const dots=css.match(/\.owner-ticket-status-dots\s*\{([^}]+)\}/);
  assert.ok(dots,'CSS tiga titik harus tersedia.');
  assert.match(dots[1],/position\s*:\s*absolute\s*;/);
  assert.match(dots[1],/left\s*:\s*50%\s*;/);
  assert.match(dots[1],/top\s*:\s*50%\s*;/);
  assert.match(dots[1],/transform\s*:\s*translate\(-50%,-50%\)\s*;/);
  assert.match(
    dots[1],
    /box-shadow\s*:\s*0\s+-7px\s+0\s+currentColor,\s*0\s+7px\s+0\s+currentColor\s*;/
  );

  const card=css.match(
    /\.owner-ticket-detail-page\s+\.message-detail-card\s*\{([^}]+)\}/
  );
  assert.ok(card,'CSS kartu detail Owner harus tersedia.');
  assert.match(card[1],/backdrop-filter\s*:\s*none\s*;/);
  assert.match(card[1],/-webkit-backdrop-filter\s*:\s*none\s*;/);
});







test('Customer message and ticket detail panels are white in light theme only',()=>{
  const css=fs.readFileSync(
    path.join(root,'public/css/pages.css'),
    'utf8'
  );
  const messageTemplate=fs.readFileSync(
    path.join(root,'views/pages/message-detail.ejs'),
    'utf8'
  );
  const ticketTemplate=fs.readFileSync(
    path.join(root,'views/pages/ticket-detail.ejs'),
    'utf8'
  );

  assert.match(messageTemplate,/class="[^"]*\bmessage-detail-page\b/);
  assert.match(ticketTemplate,/class="[^"]*\bmessage-detail-page\b/);

  const detailRule=css.match(
    /:root\[data-theme="light"\]\s+\.page-shell\.message-detail-page:not\(\.owner-message-detail-page\):not\(\.owner-ticket-detail-page\)\s+:is\(\.message-detail-card,\s*\.message-detail-header,\s*\.message-detail-body,\s*\.message-detail-composer\)\s*\{([^}]*)\}/
  );

  assert.ok(
    detailRule,
    'Panel detail customer harus memiliki aturan khusus tema light.'
  );
  assert.match(
    detailRule[1],
    /background\s*:\s*var\(--surface-card-bg\)\s*;/,
    'Panel detail harus menggunakan permukaan kartu putih.'
  );
});test('Messages and tickets use white outer cards in light theme only',()=>{
  const css=fs.readFileSync(
    path.join(root,'public/css/pages.css'),
    'utf8'
  );

  const panelRule=css.match(
    /:root\[data-theme="light"\]\s+\.page-shell\.messages-page:not\(\.owner-messages-page\):not\(\.owner-tickets-page\)\s+:is\(\.messages-panel,\s*\.messages-composer\)\s*\{([^}]*)\}/
  );

  assert.ok(
    panelRule,
    'CSS panel putih untuk halaman Pesan dan Tiket pada light theme harus tersedia.'
  );
  assert.match(
    panelRule[1],
    /background\s*:\s*var\(--surface-card-bg\)\s*;/,
    'Panel utama dan composer harus menggunakan permukaan kartu putih.'
  );

  assert.doesNotMatch(
    css,
    /:where\(:root\[data-theme="light"\][\s\S]{0,180}?\.message-chat-row\s*\{/,
    'Warna putih tidak boleh diterapkan pada baris percakapan.'
  );
});

test('Messages filter text is centered inside its chip',()=>{
  const css=fs.readFileSync(
    path.join(root,'public/css/pages.css'),
    'utf8'
  );

  const rule=css.match(/\.messages-filter\s*\{([^}]+)\}/);

  assert.ok(rule,'CSS messages filter harus tersedia.');
  assert.match(rule[1],/display\s*:\s*inline-flex\s*;/);
  assert.match(rule[1],/align-items\s*:\s*center\s*;/);
  assert.match(rule[1],/justify-content\s*:\s*center\s*;/);
  assert.match(rule[1],/box-sizing\s*:\s*border-box\s*;/);
});



test('Owner ticket cards use whole-card navigation',()=>{
  const ownerView=fs.readFileSync(
    path.join(root,'views/owner/index.ejs'),
    'utf8'
  );
  const css=fs.readFileSync(
    path.join(root,'public/css/pages.css'),
    'utf8'
  );

  const marker='class="message-chat-row owner-ticket-row"';
  assert.equal(
    (ownerView.match(/class="message-chat-row owner-ticket-row"/g)||[]).length,
    1
  );

  const markerIndex=ownerView.indexOf(marker);
  const cardStart=ownerView.lastIndexOf('<a',markerIndex);
  const cardEnd=ownerView.indexOf('</a>',markerIndex);

  assert.ok(cardStart>=0&&cardEnd>markerIndex,'Kartu harus berupa anchor.');
  const card=ownerView.slice(cardStart,cardEnd+4);

  assert.match(card,/href="\/owner\/tickets\/<%= row\.id %>"/);
  assert.match(card,/data-message-row/);
  assert.match(card,/data-message-search-text=/);
  assert.doesNotMatch(card,/owner-ticket-action|Lihat\s*\/\s*Balas/);
  assert.equal(
    (card.match(/<a\b/g)||[]).length,
    1,
    'Kartu tidak boleh berisi anchor bersarang.'
  );

  const rowRule=css.match(/\.owner-ticket-row\s*\{([^{}]+)\}/);
  assert.ok(rowRule,'CSS kartu tiket harus tersedia.');
  assert.match(
    rowRule[1],
    /grid-template-columns\s*:\s*48px\s+minmax\(0,1fr\)\s*;/
  );
  assert.match(rowRule[1],/cursor\s*:\s*pointer\s*;/);
  assert.doesNotMatch(css,/\.owner-ticket-action\b/);
});


test('Owner ticket detail route is protected and wired to its detail template',()=>{
  const ownerRoutes=fs.readFileSync(
    path.join(root,'src/routes/index.js'),
    'utf8'
  );
  const ownerPage=fs.readFileSync(
    path.join(root,'src/controllers/page.controller.js'),
    'utf8'
  );
  const ownerTicketView=fs.readFileSync(
    path.join(root,'views/owner/ticket-detail.ejs'),
    'utf8'
  );

  const ownerRouter=ownerRoutes.indexOf(
    'const owner=express.Router(); owner.use(requireAuth,requireOwner)'
  );
  const detailRoute=ownerRoutes.indexOf(
    "owner.get('/tickets/:id',asyncHandler(page.ownerTicketDetail));"
  );

  assert.ok(ownerRouter>=0,'Owner router must enforce authentication and Owner authorization');
  assert.ok(detailRoute>ownerRouter,'Owner ticket detail route must use the protected Owner router');
  assert.match(
    ownerPage,
    /async function ownerTicketDetail\(req,res,next\)[\s\S]*?repo\.detail\(req\.params\.id\)[\s\S]*?view:'owner\/ticket-detail'/
  );
  assert.match(ownerTicketView,/data-owner-ticket-form/);
  assert.match(ownerTicketView,/data-initial-status="<%= ticketStatus %>"/);
  assert.match(ownerTicketView,/class="[^"]*\bowner-ticket-status-menu\b[^"]*"/);
});

test('Owner ticket list no longer uses its legacy popup opener',()=>{
  const ownerView=fs.readFileSync(
    path.join(root,'views/owner/index.ejs'),
    'utf8'
  );
  const browser=fs.readFileSync(
    path.join(root,'public/js/pages.js'),
    'utf8'
  );

  assert.match(ownerView,/href="\/owner\/tickets\/<%= row\.id %>"/);
  assert.doesNotMatch(browser,/e\.target\.closest\('\[data-owner-ticket\]'\)/);
});

test('Owner ticket replies keep automatic REPLIED unless a different status is selected',()=>{
  const browser=fs.readFileSync(
    path.join(root,'public/js/pages.js'),
    'utf8'
  );
  const ownerTicketView=fs.readFileSync(
    path.join(root,'views/owner/ticket-detail.ejs'),
    'utf8'
  );
  const ticketService=fs.readFileSync(
    path.join(root,'src/services/support/ticket.service.js'),
    'utf8'
  );

  const start=browser.indexOf(
    "const tf=e.target.closest('[data-owner-ticket-form]')"
  );
  const end=browser.indexOf(
    "const rf=e.target.closest('[data-refund-form]')",
    start
  );

  assert.ok(start>=0&&end>start,'Owner ticket submit handler must exist');
  const handler=browser.slice(start,end);

  assert.ok(handler.includes('const initialStatus=String('));
  assert.ok(handler.includes('nextStatus&&nextStatus!==initialStatus'));
  assert.ok(handler.includes('if(hasReply){'));
  assert.ok(handler.includes('if(updateStatus){'));
  assert.ok(handler.includes("'/api/owner/tickets/'+fd.id+'/reply'"));
  assert.ok(handler.includes("'/api/owner/tickets/'+fd.id+'/status'"));
  assert.match(ticketService,/await repo\.setStatus\(ticketId,'REPLIED'\)/);

  const bodyField=ownerTicketView.match(
    /<textarea\b[^>]*name="body"[\s\S]*?<\/textarea>/
  );

  assert.ok(bodyField,'Owner ticket reply textarea must exist');
  assert.doesNotMatch(
    bodyField[0],
    /\brequired\b/,
    'Changing a status must not require a reply body'
  );
});

test('Messages search and composer legacy rules stay removed',()=>{
  const css=fs.readFileSync(
    path.join(root,'public/css/pages.css'),
    'utf8'
  );

  const start=css.indexOf('/* =========================================================\n   MESSAGES / CHAT UI');
  const end=css.indexOf('/* MESSAGES SEARCH INPUT — CANONICAL */');

  assert.ok(start>=0&&end>start,'Messages CSS and canonical search section must exist');

  const legacy=css.slice(start,end);
  const selectors=[
    '.messages-search',
    '.messages-search:focus-within',
    '.messages-search-icon',
    '.messages-search input',
    '.messages-search input::placeholder',
    '.messages-compose-form',
    '.messages-compose-field',
    '.messages-compose-field textarea',
    '.messages-compose-field textarea:focus',
    '.messages-compose-field textarea::placeholder',
    '.messages-send-button',
    '.messages-send-button .icon'
  ];

  for(const selector of selectors){
    const escaped=selector.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
    assert.doesNotMatch(
      legacy,
      new RegExp('^[\\t ]*'+escaped+'[\\t ]*\\{','m'),
      `Legacy duplicate CSS rule remains: ${selector}`
    );
  }

  assert.equal(
    (css.match(/MESSAGES SEARCH INPUT — CANONICAL/g)||[]).length,
    1
  );
  assert.equal(
    (css.match(/MESSAGES COMPOSER — CANONICAL/g)||[]).length,
    1
  );
});


test('owner extended sections are routed',()=>{for(const r of ['roles','messages','storage','login-history','system','top-orders']) assert.ok(page.includes(`'${r}'`),r)});
test('explicit owner URL routes exist',()=>{
  assert.match(route,/owner\.get\('\/products\/create'/);

  for(const section of ['create_produk','edit_produk','content_produk']){
    assert.ok(
      route.includes(`owner.get('/products/${section}',asyncHandler(page.ownerPage('${section}')));`),
      section
    );
  }

  assert.match(route,/ownerApi\.get\('\/top-orders'/);

  const ownerView=fs.readFileSync(path.join(root,'views/owner/index.ejs'),'utf8');
  const browser=fs.readFileSync(path.join(root,'public/js/pages.js'),'utf8');

  assert.ok(ownerView.includes('data-owner-product-page='));
  assert.ok(browser.includes('/owner/products/edit_produk?id='));
  assert.ok(browser.includes('/owner/products/content_produk?id='));
});
test('owner order fulfillment status API is routed',()=>{assert.match(route,/ownerApi\.post\('\/orders\/:id\/status'/);assert.match(fs.readFileSync(path.join(root,'src/services/order/order.service.js'),'utf8'),/ownerUpdateStatus/)});
test('Owner product create cancel button stays in the page header',()=>{
  const ownerView=fs.readFileSync(
    path.join(root,'views/owner/index.ejs'),
    'utf8'
  );
  const pages=fs.readFileSync(
    path.join(root,'public/js/pages.js'),
    'utf8'
  );

  const createStart=pages.indexOf(
    'products:`<form data-owner-product-form class="product-form-modal">'
  );
  const createEnd=pages.indexOf(
    '\n      services:`<form data-owner-service-form',
    createStart
  );

  assert.ok(
    createStart>=0&&createEnd>createStart,
    'Create product form harus ditemukan.'
  );

  const createForm=pages.slice(createStart,createEnd);

  assert.match(
    ownerView,
    /owner-product-create-page-header-topline[\s\S]*?Katalog Produk[\s\S]*?data-owner-editor-back[\s\S]*?Batal[\s\S]*?<\/button>/
  );

  assert.doesNotMatch(
    createForm,
    /Batal/,
    'Tombol Batal tidak boleh tersisa di form create.'
  );

  assert.match(
    createForm,
    /<button class="button button-primary" type="submit">Simpan Produk<\/button>/
  );
});

test('Owner product cover status text stays above file trigger',()=>{
  const pages=fs.readFileSync(
    path.join(root,'public/js/pages.js'),
    'utf8'
  );
  const css=fs.readFileSync(
    path.join(root,'public/css/pages.css'),
    'utf8'
  );

  const createStart=pages.indexOf(
    'products:`<form data-owner-product-form class="product-form-modal">'
  );
  const createEnd=pages.indexOf(
    '\n      services:`<form data-owner-service-form',
    createStart
  );

  assert.ok(
    createStart>=0&&createEnd>createStart,
    'Create product form harus ditemukan.'
  );

  const createForm=pages.slice(createStart,createEnd);
  const helperStart=pages.indexOf('const pickerFile=({');
  const helperEnd=pages.indexOf(
    '\\n  async function saveRecipientContact',
    helperStart
  );
  const pickerHelper=pages.slice(helperStart,helperEnd);

  assert.ok(
    createForm.includes("statusText:'Belum ada thumbnail dipilih.'"),
    'Status thumbnail harus memakai picker cover yang sama.'
  );
  assert.ok(
    pickerHelper.includes('class="jyyr-file-picker-status-row"'),
    'Kedua teks status harus berada dalam satu baris.'
  );

  const fileNamePosition=pickerHelper.indexOf('data-jyyr-file-name');
  const thumbnailStatusPosition=pickerHelper.indexOf('data-thumbnail-status');
  const fileButtonPosition=pickerHelper.indexOf('data-jyyr-file-trigger');

  assert.ok(
    fileNamePosition>=0 &&
    thumbnailStatusPosition>fileNamePosition &&
    fileButtonPosition>thumbnailStatusPosition,
    'Kedua teks harus berada di atas tombol Pilih file.'
  );
  assert.match(
    css,
    /\.jyyr-file-picker-status-row\s*\{[^}]*display\s*:\s*flex\s*;[^}]*flex-direction\s*:\s*row\s*;/
  );
  assert.match(
    css,
    /\.jyyr-file-picker-main\.jyyr-file-picker-main-cover\s*\{[^}]*flex-direction\s*:\s*column\s*;/
  );
});

test('Owner product pricing modes use shared selectable cards on create and edit',()=>{
  const pages=fs.readFileSync(
    path.join(root,'public/js/pages.js'),
    'utf8'
  );
  const css=fs.readFileSync(
    path.join(root,'public/css/pages.css'),
    'utf8'
  );

  const helperStart=pages.indexOf(
    "function productPricingModesMarkup(value='FIXED'){"
  );
  const helperEnd=pages.indexOf(
    '\n  function productVariantRowMarkup',
    helperStart
  );
  assert.ok(
    helperStart>=0&&helperEnd>helperStart,
    'Renderer Mode Harga bersama harus ditemukan.'
  );

  const helper=pages.slice(helperStart,helperEnd);
  assert.ok(helper.includes('name="pricing_mode" value="FIXED"'));
  assert.ok(helper.includes('name="pricing_mode" value="VARIANT"'));
  assert.match(helper,/selected==='FIXED'\?'checked':''/);
  assert.match(helper,/selected==='VARIANT'\?'checked':''/);
  assert.ok(helper.includes('Harga tetap'));
  assert.ok(helper.includes('Harga per variasi'));

  const createStart=pages.indexOf(
    'products:`<form data-owner-product-form class="product-form-modal">'
  );
  const createEnd=pages.indexOf(
    '\n      services:`<form data-owner-service-form',
    createStart
  );
  assert.ok(
    createStart>=0&&createEnd>createStart,
    'Create product form harus ditemukan.'
  );

  const createForm=pages.slice(createStart,createEnd);
  const createModes=createForm.indexOf(
    "${productPricingModesMarkup('FIXED')}"
  );
  const createCover=createForm.indexOf(
    '<strong>Cover Produk</strong>',
    createModes
  );
  assert.ok(
    createModes>=0&&createCover>createModes,
    'Mode Harga Tambah Produk harus tampil sebelum Cover Produk.'
  );

  const editStart=pages.indexOf(
    "const ep=e.target.closest('[data-owner-edit-product]');"
  );
  const editEnd=pages.indexOf(
    "const content=e.target.closest('[data-owner-content]');",
    editStart
  );
  assert.ok(editStart>=0&&editEnd>editStart,'Template edit produk harus ditemukan.');

  const edit=pages.slice(editStart,editEnd);
  const editModes=edit.indexOf(
    "${productPricingModesMarkup(d.pricing_mode||'FIXED')}"
  );
  const editCover=edit.indexOf(
    '<strong>Cover Produk</strong>',
    editModes
  );
  assert.ok(
    editModes>=0&&editCover>editModes,
    'Mode Harga Edit Produk harus tampil sebelum Cover Produk.'
  );
  assert.doesNotMatch(edit,/<span>Mode Harga<\/span>/);
  assert.doesNotMatch(edit,/name:'pricing_mode'/);
  assert.ok(edit.includes("${productVariantEditorMarkup(d.variants||[],d.pricing_mode||'FIXED')}"));
  assert.match(pages,/function productVariantEditorMarkup\(variants=\[\],pricingMode='FIXED'\)/);
  assert.match(pages,/const showAddVariant=String\(pricingMode\|\|'FIXED'\)\.toUpperCase\(\)==='VARIANT'/);
  assert.match(pages,/\u0024\{showAddVariant\?'':'hidden'\}/);
  assert.match(pages,/const pricingModeInput=e\.target\.closest\('input\[name="pricing_mode"\]'\)/);

  assert.match(
    css,
    /\.owner-product-pricing-modes\s*\{[^}]*grid-template-columns\s*:\s*repeat\(2,minmax\(0,1fr\)/
  );
  assert.match(css,/\.owner-product-pricing-option:has\(input:checked\)/);
  assert.match(
    css,
    /\.owner-product-pricing-option:has\(input:checked\)\s*\.owner-product-pricing-check/
  );
});

test('Owner product edit and content typography follows create product',()=>{
  const css=fs.readFileSync(
    path.join(root,'public/css/pages.css'),
    'utf8'
  );
  const ownerView=fs.readFileSync(
    path.join(root,'views/owner/index.ejs'),
    'utf8'
  );

  assert.ok(
    ownerView.includes(
      "['create_produk','edit_produk','content_produk'].includes(ownerSection)?' owner-product-workflow-page-header':''"
    ),
    'Ketiga halaman harus menggunakan header workflow bersama.'
  );

  const workflow='.owner-product-editor-page:is([data-owner-product-page="create_produk"],[data-owner-product-page="edit_produk"],[data-owner-product-page="content_produk"])';

  assert.ok(css.includes(workflow+' .product-modal-head h2'));
  assert.ok(css.includes(workflow+' .field>span'));
  assert.ok(css.includes(workflow+' .product-flow-steps span{'));
  assert.ok(css.includes(workflow+' .product-flow-steps span.active{'));
  assert.ok(css.includes('.owner-product-workflow-page-header h1'));
  assert.ok(
    css.includes('.owner-product-editor-page[data-owner-product-page="content_produk"] .owner-section-title h3')
  );
  assert.ok(
    css.includes('.owner-product-editor-page[data-owner-product-page="content_produk"] .owner-publish-head h3')
  );
});

test('Owner product edit and content layout follows create product',()=>{
  const css=fs.readFileSync(
    path.join(root,'public/css/pages.css'),
    'utf8'
  );

  const edit='.owner-product-editor-page:is([data-owner-product-page="create_produk"],[data-owner-product-page="edit_produk"])';
  const workflow='.owner-product-editor-page:is([data-owner-product-page="create_produk"],[data-owner-product-page="edit_produk"],[data-owner-product-page="content_produk"])';

  assert.match(
    css,
    /\.owner-product-editor-page\[data-owner-product-page="create_produk"\]\s+\.product-form-modal\s*\{[^}]*--owner-product-card-gap:\s*15px/
  );
  assert.match(
    css,
    /\.owner-product-editor-page\[data-owner-product-page="edit_produk"\]\s+\.product-form-modal\s*\{[^}]*gap:\s*15px/
  );
  assert.equal(
    (css.match(/--owner-product-card-gap\s*:\s*15px/g)||[]).length,
    1,
    'Variabel jarak card varian hanya boleh didefinisikan pada halaman Tambah Produk.'
  );
  assert.ok(
    css.includes(workflow+' .product-modal-head{'),
    'Ketiga halaman harus menggunakan card header workflow yang sama.'
  );
  assert.ok(
    css.includes(edit+' .product-modal-section{'),
    'Section form edit harus menggunakan card yang sama dengan create.'
  );
  assert.ok(
    css.includes(workflow+' .field input,'),
    'Kontrol input harus konsisten pada ketiga halaman.'
  );
  assert.match(
    css,
    /\.owner-content-list-section,\s*\.owner-content-form\{[^}]*padding:22px;[^}]*border-radius:18px;[^}]*box-shadow:var\(--shadow-sm\);/
  );
  assert.match(
    css,
    /\.owner-publish-panel\{[^}]*border-radius:18px;/
  );
  assert.match(
    css,
    /@media\(max-width:700px\)\{[\s\S]*?\.owner-content-row\{[^}]*display:grid;[^}]*grid-template-columns:minmax\(0,1fr\) auto;[^}]*\}/
  );
});

test('Owner product card spacing is aligned only on the create page',()=>{
  const css=fs.readFileSync(
    path.join(root,'public/css/pages.css'),
    'utf8'
  );

  assert.match(
    css,
    /\.owner-product-editor-page\[data-owner-product-page="create_produk"\]\s+\.product-form-modal\s*\{[^}]*--owner-product-card-gap:\s*15px/
  );

  assert.match(
    css,
    /\.owner-product-variant-layout\s*\{[^}]*gap:\s*var\(--owner-product-card-gap,\s*10px\)/
  );

  assert.match(
    css,
    /\.owner-product-variant-list\s*\{[^}]*gap:\s*var\(--owner-product-card-gap,\s*10px\)/
  );

  assert.equal(
    (css.match(/--owner-product-card-gap\s*:\s*15px/g)||[]).length,
    1,
    'Jarak 20px hanya boleh ditetapkan pada halaman Tambah Produk.'
  );
});

test('Owner product variant editor stays in title card while saved cards stay below',()=>{
  const pages=fs.readFileSync(
    path.join(root,'public/js/pages.js'),
    'utf8'
  );

  const start=pages.indexOf('function productVariantEditorMarkup(');
  const end=pages.indexOf('\n  function readProductVariants(form){',start);
  assert.ok(start>=0&&end>start,'Renderer varian harus ditemukan.');

  const markup=pages.slice(start,end);
  const sectionStart=markup.indexOf('<section');
  const sectionEnd=markup.indexOf('</section>',sectionStart);
  const draftHost=markup.indexOf('data-product-variant-draft-host');
  const savedList=markup.indexOf('data-product-variant-list');

  assert.ok(
    sectionStart>=0&&draftHost>sectionStart&&draftHost<sectionEnd,
    'Host input harus berada di dalam card Daftar Varian.'
  );
  assert.ok(
    savedList>sectionEnd,
    'Card varian tersimpan harus berada di bawah card judul.'
  );
  assert.match(pages,/draftHost\.insertAdjacentHTML\('beforeend',productVariantRowMarkup/);
  assert.match(pages,/data-product-variant-editing-card/);
});
test('Owner product variant edit section is not nested inside product information',()=>{
  const pages=fs.readFileSync(
    path.join(root,'public/js/pages.js'),
    'utf8'
  );
  const css=fs.readFileSync(
    path.join(root,'public/css/pages.css'),
    'utf8'
  );

  const editStart=pages.indexOf(
    "const ep=e.target.closest('[data-owner-edit-product]');"
  );
  const editEnd=pages.indexOf(
    "const content=e.target.closest('[data-owner-content]');",
    editStart
  );

  assert.ok(editStart>=0&&editEnd>editStart,'Template edit produk harus ditemukan.');

  const editMarkup=pages.slice(editStart,editEnd);
  const infoTitle=editMarkup.indexOf('<strong>Informasi Produk</strong>');
  const infoEnd=editMarkup.indexOf('</section>',infoTitle);
  const variant=editMarkup.indexOf("${productVariantEditorMarkup(d.variants||[],d.pricing_mode||'FIXED')}");

  assert.ok(
    infoTitle>=0&&infoEnd>infoTitle&&variant>infoEnd,
    'Card Daftar Varian harus menjadi sibling Informasi Produk.'
  );

  const editorRules=[
    ...css.matchAll(/\.owner-product-variant-editor-form\s*\{([^{}]*)\}/g)
  ].map(match=>match[1]);

  assert.equal(editorRules.length,2,'Rule desktop dan mobile harus tetap tersedia.');
  for(const rule of editorRules){
    assert.doesNotMatch(
      rule,
      /(^|\n)\s*(?:padding|border(?:-[a-z-]+)?|background(?:-[a-z-]+)?)\s*:/,
      'Form input varian tidak boleh membuat card tambahan.'
    );
  }
});

test('Owner product variants use structured inputs instead of JSON text',()=>{
  const pages=fs.readFileSync(
    path.join(root,'public/js/pages.js'),
    'utf8'
  );
  const routes=fs.readFileSync(
    path.join(root,'src/routes/index.js'),
    'utf8'
  );

  const variantCardStart=pages.indexOf(
    'function productVariantCardMarkup(variant={}){'
  );
  const variantCardEnd=pages.indexOf(
    '\n  function productVariantEditorMarkup(',
    variantCardStart
  );
  assert.ok(
    variantCardStart>=0&&variantCardEnd>variantCardStart,
    'Renderer kartu varian harus ditemukan.'
  );

  const variantCardMarkup=pages.slice(variantCardStart,variantCardEnd);
  assert.match(
    variantCardMarkup,
    /<div class="owner-product-variant-name-row">\s*<button[^>]*data-product-variant-push[^>]*>[\s\S]*?<\/button>\s*<small>Nama Varian<\/small>\s*<button[^>]*data-product-variant-edit>/
  );
  assert.match(
    variantCardMarkup,
    /<div class="owner-product-variant-name-row owner-product-variant-name-row-value">\s*<strong>[\s\S]*?<\/strong>\s*<button[^>]*data-product-variant-remove>/
  );

  assert.match(pages,/function productVariantEditorMarkup/);
  const editorMarkupStart=pages.indexOf(
    "function productVariantEditorMarkup("
  );
  const editorMarkupEnd=pages.indexOf(
    '\n  function readProductVariants(form){',
    editorMarkupStart
  );

  assert.ok(
    editorMarkupStart>=0&&editorMarkupEnd>editorMarkupStart,
    'Renderer varian harus ditemukan.'
  );

  const editorMarkup=pages.slice(editorMarkupStart,editorMarkupEnd);
  const titleCardEnd=editorMarkup.indexOf('</section>');
  const variantListStart=editorMarkup.indexOf('data-product-variant-list');

  assert.ok(
    titleCardEnd>=0&&variantListStart>titleCardEnd,
    'Variant list must be rendered after the title section card.'
  );

  assert.match(pages,/function readProductVariants/);
  assert.match(pages,/data-product-variant-add/);
  assert.match(pages,/data-product-variant-remove/);
  assert.match(pages,/productVariantEditorMarkup\(d\.variants\|\|\[\],d\.pricing_mode\|\|'FIXED'\)/);
  assert.match(pages,/variants=readProductVariants\(pfm\)/);
  assert.match(pages,/variants=readProductVariants\(pem\)/);
  assert.doesNotMatch(pages,/variants_json/);
  assert.ok(
    pages.includes("'/api/owner/products/'+created.id+'/variants'"),
    'Product creation must preserve the existing variants endpoint.'
  );
  assert.ok(
    pages.includes("'/api/owner/products/'+id+'/variants'"),
    'Product edit must preserve the existing variants endpoint.'
  );
  assert.ok(
    routes.includes("ownerApi.put('/products/:id/variants'"),
    'The existing API route must remain canonical.'
  );

  const createStart = pages.indexOf(
    'products:`<form data-owner-product-form class="product-form-modal">'
  );
  const createEnd = pages.indexOf(
    '\n      services:`<form data-owner-service-form',
    createStart
  );

  assert.ok(
    createStart >= 0 && createEnd > createStart,
    'Create product form harus ditemukan.'
  );

  const createForm = pages.slice(createStart, createEnd);
  const informationTitle = createForm.indexOf(
    '<strong>Informasi Produk</strong>'
  );
  const informationEnd = createForm.indexOf(
    '\n  </section>',
    informationTitle
  );
  const variantsCard = createForm.indexOf(
    '${productVariantEditorMarkup()}'
  );
  const afterSaveCard = createForm.indexOf(
    '<section class="product-modal-section product-flow-note">'
  );
  const afterSaveTitle = createForm.indexOf(
    '<strong>Setelah disimpan</strong>'
  );

  assert.ok(
    informationTitle >= 0 &&
    informationEnd > informationTitle &&
    informationEnd < variantsCard,
    'Informasi Produk harus ditutup sebelum card Daftar Varian.'
  );
  assert.ok(
    variantsCard >= 0 && variantsCard < afterSaveCard,
    'Card Daftar Varian harus berada sebelum Setelah disimpan.'
  );
  assert.ok(
    afterSaveCard > variantsCard && afterSaveTitle > afterSaveCard,
    'Setelah disimpan harus menjadi card tersendiri.'
  );
});


test('owner product and variant push controls preserve manual position ordering',()=>{
  const repository=fs.readFileSync(
    path.join(root,'src/repositories/products.repository.js'),
    'utf8'
  );
  const migration=fs.readFileSync(
    path.join(root,'database/migrations/047_product_sort_order.sql'),
    'utf8'
  );
  const service=fs.readFileSync(
    path.join(root,'src/services/product/product.service.js'),
    'utf8'
  );
  const controller=fs.readFileSync(
    path.join(root,'src/controllers/api.controller.js'),
    'utf8'
  );
  const routes=fs.readFileSync(
    path.join(root,'src/routes/index.js'),
    'utf8'
  );
  const pageController=fs.readFileSync(
    path.join(root,'src/controllers/page.controller.js'),
    'utf8'
  );
  const store=fs.readFileSync(
    path.join(root,'views/pages/store.ejs'),
    'utf8'
  );
  const owner=fs.readFileSync(
    path.join(root,'views/owner/index.ejs'),
    'utf8'
  );
  const browser=fs.readFileSync(
    path.join(root,'public/js/pages.js'),
    'utf8'
  );
  const responsive=fs.readFileSync(
    path.join(root,'public/css/responsive.css'),
    'utf8'
  );
  const pageCss=fs.readFileSync(
    path.join(root,'public/css/pages.css'),
    'utf8'
  );
  const {icons}=require('../../src/utils/icons');

  assert.ok(icons.upload,'Icon upload harus tersedia di registry.');
  assert.match(migration,/sort_order integer NOT NULL DEFAULT 0/i);
  assert.match(repository,/async function pushToTop\(id\)/);
  assert.match(repository,/pg_advisory_xact_lock\(hashtext\(/);
  assert.ok(repository.includes("sort='position'"));
  assert.match(repository,/order by sort_order asc,created_at desc,id desc/);
  assert.ok(routes.includes("ownerApi.post('/products/:id/push'"));
  assert.ok(controller.includes('productPush:async(req,res)=>'));
  assert.ok(service.includes("sort:q.sort||'position'"));
  assert.ok(service.includes('pushToTop'));
  assert.ok(pageController.includes("sort:'position'"));
  assert.ok(store.includes("req.query.sort||'position'"));
  assert.ok(store.includes('data-value="position"'));
  assert.ok(owner.includes('data-owner-product-push'));
  assert.ok(owner.includes("icon('upload','icon')"));
  assert.ok(browser.includes('data-owner-product-push'));
  assert.ok(browser.includes('data-product-variant-push'));
  assert.ok(browser.includes("window.JYYRIcon?.('upload')"));
  assert.match(repository,/lag\(id\)\s+over\s*\(/i);
  assert.ok(browser.includes('row.previousElementSibling'));
  assert.ok(browser.includes('list.insertBefore(row,previous)'));
  assert.ok(browser.includes('productVariantPushUpCount'));
  assert.ok(responsive.includes('owner-product-card-heading'));
  assert.ok(pageCss.includes('owner-product-variant-name-control'));
});

test('owner product cards use a compact cover layout and swipe actions',()=>{
  const owner=fs.readFileSync(
    path.join(root,'views/owner/index.ejs'),
    'utf8'
  );
  const browser=fs.readFileSync(
    path.join(root,'public/js/pages.js'),
    'utf8'
  );
  const responsive=fs.readFileSync(
    path.join(root,'public/css/responsive.css'),
    'utf8'
  );

  const start=owner.indexOf('class="owner-product-card-grid"');
  const end=owner.indexOf(
    '\n            </div>\n          <% } %>',
    start
  );

  assert.ok(start>=0&&end>start,'Markup kartu Owner harus tersedia.');

  const markup=owner.slice(start,end);

  assert.match(markup,/data-owner-product-card/);
  assert.match(markup,/assetUrl\(publicAssetBucket,row\.thumbnail_path\)/);
  assert.doesNotMatch(markup,/<%= row\.slug %>/);
  assert.match(markup,/aria-keyshortcuts="Enter Space ArrowLeft"/);
  assert.match(markup,/data-owner-product-actions/);
  assert.match(markup,/data-owner-delete-product/);

  for(const metric of ['Kategori','Status','Harga','Stock']){
    assert.ok(
      !markup.includes(`<span>${metric}</span>`),
      `Label ${metric} tidak boleh ditampilkan.`
    );
    assert.ok(
      markup.includes(`role="group" aria-label="${metric}"`),
      `Nama aksesibel ${metric} harus tetap tersedia.`
    );
  }

  assert.match(browser,/function openOwnerProductActionsSheet\(card\)/);
  assert.match(browser,/template\.innerHTML/);
  assert.match(browser,/owner-product-actions-sheet/);
  assert.match(browser,/data-owner-product-sheet-handle/);
  assert.match(browser,/OWNER_PRODUCT_DELETE_REVEAL/);
  assert.match(browser,/setPointerCapture/);

  assert.match(responsive,/\.owner-product-card-cover/);
  assert.match(responsive,/\.owner-product-card-delete/);
  assert.match(responsive,/\.owner-product-card-swipe\.is-delete-revealed/);
  assert.match(responsive,/\.modal\.owner-product-actions-sheet/);
  assert.match(responsive,/@keyframes owner-product-sheet-enter/);
});



test('owner product card aligns category and price below title with a compact push button',()=>{
  const responsive=fs.readFileSync(
    path.join(root,'public/css/responsive.css'),
    'utf8'
  );

  assert.match(
    responsive,
    /\.owner-product-card-content\{[\s\S]*?justify-content:flex-start;[\s\S]*?gap:8px;/
  );

  assert.match(
    responsive,
    /\.owner-product-card-metric>strong\{[\s\S]*?justify-content:flex-start;[\s\S]*?text-align:left;/
  );

  assert.match(
    responsive,
    /\.owner-product-card-metric:nth-child\(even\)>strong\{[\s\S]*?justify-content:flex-end;[\s\S]*?text-align:right;/
  );

  assert.match(
    responsive,
    /\.owner-product-card-metric \.category-name-with-icon\{[\s\S]*?justify-content:flex-start;/
  );

  assert.match(
    responsive,
    /\.owner-product-push\{[\s\S]*?flex:0 0 30px;[\s\S]*?width:30px;[\s\S]*?height:30px;/
  );

  assert.match(
    responsive,
    /\.owner-product-push \.icon\{[\s\S]*?width:15px;[\s\S]*?height:15px;/
  );
});


test('owner product action sheet enters smoothly without conflicting with drag',()=>{
  const responsive=fs.readFileSync(
    path.join(root,'public/css/responsive.css'),
    'utf8'
  );
  const browser=fs.readFileSync(
    path.join(root,'public/js/pages.js'),
    'utf8'
  );
  const sharedCss=fs.readFileSync(
    path.join(root,'public/css/components.css'),
    'utf8'
  );
  const modal=fs.readFileSync(
    path.join(root,'public/js/modal.js'),
    'utf8'
  );

  assert.match(
    responsive,
    /^\.modal\.owner-product-actions-sheet\{[\s\S]*?animation:owner-product-sheet-enter 280ms cubic-bezier\(\.22,\.61,\.36,1\) both;/m
  );

  assert.match(
    responsive,
    /@keyframes owner-product-sheet-enter\{\s*from\{\s*translate:0 24px;\s*opacity:\.96;\s*\}\s*to\{\s*translate:0 0;\s*opacity:1;\s*\}\s*\}/
  );

  assert.match(
    responsive,
    /^\.modal-backdrop\.owner-product-actions-backdrop\{\s*animation:owner-product-backdrop-enter 220ms ease-out both;/m
  );

  assert.match(
    responsive,
    /@keyframes owner-product-backdrop-enter\{[\s\S]*?background:rgba\(0,0,0,0\);[\s\S]*?background:rgba\(0,0,0,\.76\);/
  );

  assert.match(
    browser,
    /backdrop\?\.classList\.add\('owner-product-actions-backdrop'\);/
  );

  assert.doesNotMatch(
    sharedCss,
    /owner-product-actions-(?:sheet|backdrop)/
  );

  assert.doesNotMatch(
    modal,
    /owner-product-actions-(?:sheet|backdrop)/
  );

  assert.match(
    modal,
    /@media \(prefers-reduced-motion: reduce\)/
  );
});

test('owner variant icons remain separate from the product cover',()=>{
  const migration=fs.readFileSync(
    path.join(root,'database/migrations/043_product_variant_icons.sql'),
    'utf8'
  );
  const routes=fs.readFileSync(
    path.join(root,'src/routes/index.js'),
    'utf8'
  );
  const controller=fs.readFileSync(
    path.join(root,'src/controllers/api.controller.js'),
    'utf8'
  );
  const repository=fs.readFileSync(
    path.join(root,'src/repositories/products.repository.js'),
    'utf8'
  );
  const browser=fs.readFileSync(
    path.join(root,'public/js/pages.js'),
    'utf8'
  );
  const detail=fs.readFileSync(
    path.join(root,'views/pages/product-detail.ejs'),
    'utf8'
  );
  const cron=fs.readFileSync(
    path.join(root,'src/controllers/cron.controller.js'),
    'utf8'
  );

  assert.match(migration,/ADD COLUMN IF NOT EXISTS icon_path text/i);
  assert.match(routes,/VARIANT_ICON/);
  assert.match(controller,/repo\.updateVariantIcon\(productId,variantId,path\)/);
  assert.match(
    controller,
    /const expectedBucket=\['THUMBNAIL','VARIANT_ICON'\]\.includes\(contentType\)/
  );
  assert.match(
    repository,
    /json_build_object\('id',pv\.id,'label',pv\.label,'amount',pv\.amount,'price',pv\.price,'stock',pv\.stock,'icon_path',pv\.icon_path/
  );
  assert.match(browser,/data-product-variant-icon-input/);
  assert.match(browser,/contentType:'VARIANT_ICON'/);
  assert.match(detail,/data-icon="<%= iconUrl %>"/);
  assert.match(cron,/select icon_path[\s\S]*from product_variants/);
  assert.match(
    cron,
    /from product_variants[\s\S]*?is_active=true[\s\S]*?from order_items oi[\s\S]*?oi\.variant_id=product_variants\.id/i
  );
  assert.match(
    controller,
    /product_variants pv[\s\S]*?pv\.icon_path=\$1[\s\S]*?pv\.is_active=true[\s\S]*?order_items oi[\s\S]*?oi\.variant_id=pv\.id/i
  );
});

test('storage owner policies use the canonical text UUID comparison',()=>{
  const policy=fs.readFileSync(
    path.join(root,'database/policies/storage.sql'),
    'utf8'
  );
  const migration=fs.readFileSync(
    path.join(root,'database/migrations/031_policy_reconciliation.sql'),
    'utf8'
  );

  assert.equal(
    (policy.match(/owner_id=\(select auth\.uid\(\)::text\)/g)||[]).length,
    5
  );
  assert.doesNotMatch(policy,/owner_id=\(select auth\.uid\(\)\)/);
  assert.match(migration,/owner_id=\(select auth\.uid\(\)::text\)/);
});

test('product detail shows only the main category under the cover',()=>{
  const detail=fs.readFileSync(
    path.join(root,'views/pages/product-detail.ejs'),
    'utf8'
  );

  assert.ok(detail.includes(
    "<span><%= product.category_parent_name || product.category_name || 'Produk' %></span>"
  ));
  assert.equal(
    detail.includes("product.category_parent_name+' / '+product.category_name"),
    false
  );
});

test('product detail variant choices render in a standalone card after statistics',()=>{
  const detail=fs.readFileSync(
    path.join(root,'views/pages/product-detail.ejs'),
    'utf8'
  );
  const css=fs.readFileSync(
    path.join(root,'public/css/pages.css'),
    'utf8'
  );

  const stats=detail.indexOf(
    '<div class="detail-product-stats" aria-label="Statistik produk">'
  );
  const statsToVariant=detail.indexOf(
    "    </div>\n    <% if(product.pricing_mode==='VARIANT'){ const availableVariants=",
    stats
  );
  const variant=detail.indexOf(
    '<section class="detail-variant-card" aria-labelledby="product-variant-title">'
  );
  const copy=detail.indexOf('<div class="detail-copy">');

  assert.ok(
    stats>=0&&statsToVariant>stats&&variant>statsToVariant&&copy>variant,
    'Card Pilih Nominal harus berada tepat setelah statistik dan sebelum detail-copy.'
  );

  const cardEnd=detail.indexOf('</section>',variant);
  assert.ok(cardEnd>variant,'Card nominal harus memiliki penutup section.');

  const markup=detail.slice(variant,cardEnd);

  assert.match(markup,/data-product-variant-select/);
  assert.match(markup,/data-jyyr-select-option/);
  assert.match(markup,/data-price=/);
  assert.match(markup,/data-stock=/);
  assert.match(markup,/data-icon=/);
  assert.match(markup,/product-variant-card-price/);
  assert.match(markup,/product-variant-card-stock/);
  assert.doesNotMatch(markup,/jyyr-select-trigger|jyyr-select-menu/);

  const browser=fs.readFileSync(
    path.join(root,'public/js/pages.js'),
    'utf8'
  );

  assert.ok(
    detail.indexOf('data-product-variant-selected-icon')>=0 &&
    detail.indexOf('data-product-variant-selected-icon')<
      detail.indexOf('data-product-variant-picker'),
    'Target gambar utama harus berada sebelum card pilihan varian.'
  );
  assert.match(detail,/data-product-variant-default-src=/);
  assert.match(
    browser,
    /const selectedIcon=document\.querySelector\('\[data-product-variant-selected-icon\]'\);/
  );
  assert.match(
    browser,
    /const nextIconUrl=selected&&iconUrl\?iconUrl:defaultIconUrl;/
  );
  assert.match(
    browser,
    /selectedIcon\.nextElementSibling\?\.setAttribute\('hidden',''\)/
  );
  assert.match(
    browser,
    /selectedIcon\.nextElementSibling\?\.removeAttribute\('hidden'\)/
  );

  const detailTitle=detail.indexOf(
    '<div class="detail-title-row">',
    copy
  );
  assert.ok(
    copy>=0&&detailTitle>copy,
    'Area detail produk harus tetap tersedia setelah card nominal.'
  );
  assert.doesNotMatch(
    detail.slice(copy,detailTitle),
    /data-product-variant-select|data-product-variant-field/
  );

  assert.match(css,/\.detail-variant-card\s*\{/);
  assert.match(css,/\.detail-variant-options\s*\{/);
  assert.match(css,/\.product-variant-card-option/);
  assert.match(
    css,
    /\.product-detail \.detail-variant-card \[data-product-variant-picker\] \.product-variant-card-option\s*\{[^}]*position:\s*relative;/
  );
  assert.match(
    css,
    /\.product-variant-card-price\s*\{[^}]*grid-column:\s*1;[^}]*grid-row:\s*2;/
  );
  assert.match(
    css,
    /\.product-variant-card-stock\s*\{[^}]*position:\s*absolute;[^}]*top:\s*10px;[^}]*right:\s*12px;/
  );

  assert.match(
    css,
    /\.product-detail\s+\.detail-variant-card\s+\[data-product-variant-picker\]\s+\.product-variant-card-option\.active\s+\.product-variant-card-price::after\s*\{[^}]*content:\s*["']✓["'];/
  );
  assert.match(
    css,
    /\.product-variant-card-price\s*\{[^}]*display:\s*flex;[^}]*align-items:\s*center;[^}]*justify-content:\s*space-between;/
  );

  const componentsCss = fs.readFileSync(
    path.join(root, 'public/css/components.css'),
    'utf8'
  );
  assert.match(
    componentsCss,
    /\.jyyr-select-option\.active:not\(\.product-variant-card-option\)::after\s*\{[^}]*content:\s*['"]✓['"]\s*;/
  );
  assert.match(
    css,
    /\.product-variant-card-details\s*\{[^}]*flex:\s*1 1 0;/
  );

  assert.match(
    css,
    /\.detail-variant-options\s*\{[^}]*align-items:\s*start;/
  );
  assert.match(
    css,
    /\.product-detail\s+\.detail-variant-card\s+\[data-product-variant-picker\]\s+\.product-variant-card-option\s*\{[^}]*min-height:\s*0;/
  );
});


test('renaming a variant preserves its source icon reference',()=>{
  const routes=fs.readFileSync(
    path.join(root,'src/routes/index.js'),
    'utf8'
  );
  const repository=fs.readFileSync(
    path.join(root,'src/repositories/products.repository.js'),
    'utf8'
  );
  const browser=fs.readFileSync(
    path.join(root,'public/js/pages.js'),
    'utf8'
  );

  assert.match(
    routes,
    /icon_source_id:z\.string\(\)\.uuid\(\)\.nullable\(\)\.optional\(\)/
  );
  assert.match(
    browser,
    /icon_source_id:String\(row\.dataset\.productVariantSourceId\|\|''\)\.trim\(\)\|\|null/
  );
  assert.match(
    repository,
    /const activeById=new Map\(active\.map\(row=>\[String\(row\.id\),row\]\)\)/
  );
  assert.match(
    repository,
    /const sourceVariant=activeById\.get\(String\(v\.icon_source_id\|\|''\)\)/
  );
  assert.match(repository,/sourceVariant\?\.icon_path\|\|null/);
  assert.match(
    repository,
    /sort_order,icon_path\) values\(\$1,\$2,\$3,\$4,\$5,0,true,\$6,\$7\)/
  );
});

test('variant icon uploader is above the variant input fields',()=>{
  const browser=fs.readFileSync(
    path.join(root,'public/js/pages.js'),
    'utf8'
  );
  const css=fs.readFileSync(
    path.join(root,'public/css/pages.css'),
    'utf8'
  );

  const rowStart=browser.indexOf('function productVariantRowMarkup(');
  const cardStart=browser.indexOf('function productVariantCardMarkup(',rowStart);
  const editorStart=browser.indexOf('function productVariantEditorMarkup(',cardStart);

  assert.ok(rowStart>=0&&cardStart>rowStart,'Variant editor markup is absent.');
  assert.ok(editorStart>cardStart,'Variant summary markup is absent.');

  const editorMarkup=browser.slice(rowStart,cardStart);
  const uploaderPosition=editorMarkup.indexOf('data-product-variant-icon-field');
  const inputPosition=editorMarkup.indexOf('<label class="field">');

  assert.ok(
    uploaderPosition>=0&&inputPosition>uploaderPosition,
    'Icon uploader must appear above the variant inputs.'
  );

  const summaryMarkup=browser.slice(cardStart,editorStart);
  assert.doesNotMatch(
    summaryMarkup,
    /data-product-variant-icon-field/,
    'Variant summary cards must not contain the upload card.'
  );

  assert.match(
    css,
    /\.owner-product-variant-editor-form\s*>\s*\.owner-product-variant-icon-control\s*\{\s*grid-column:1\/-1;/
  );
});

test('variant saves are no-op when unchanged and preserve fixed cart items',()=>{
  const repository=fs.readFileSync(path.join(root,'src/repositories/products.repository.js'),'utf8');
  const saveStart=repository.indexOf('async function saveVariants(productId,variants){');
  const saveEnd=repository.indexOf('\nasync function contents(',saveStart);
  assert.ok(saveStart>=0&&saveEnd>saveStart,'Variant repository function is absent.');

  const save=repository.slice(saveStart,saveEnd);
  const noOp=save.indexOf('if(unchanged) return active;');
  const pending=save.indexOf('const pending=');
  const mutation=save.indexOf('update product_variants set is_active=false');

  assert.ok(noOp>=0&&pending>noOp&&mutation>pending,'No-op, reservation guard, and mutation order must remain safe.');
  assert.ok(save.includes("'delete from cart_items where product_id=$1 and variant_id is not null'"),'Only variant cart lines may be removed.');

  const adminStart=repository.indexOf('async function adminList(');
  const adminEnd=repository.indexOf('\nasync function count(',adminStart);
  assert.ok(adminStart>=0&&adminEnd>adminStart,'Owner product query is absent.');

  const admin=repository.slice(adminStart,adminEnd);
  assert.ok(admin.includes("sum(greatest(pv.stock-pv.reserved_stock,0))"),'Owner stock must use available active-variant stock.');
  assert.ok(admin.includes('as stock')&&admin.includes('else p.stock'),'FIXED stock contract must be preserved.');
});
test('customer stock display excludes pending reservations for fixed products',()=>{
  const products=fs.readFileSync(
    path.join(root,'src/repositories/products.repository.js'),
    'utf8'
  );
  const cart=fs.readFileSync(
    path.join(root,'src/repositories/cart.repository.js'),
    'utf8'
  );
  const productService=fs.readFileSync(
    path.join(root,'src/services/product/product.service.js'),
    'utf8'
  );

  assert.ok(
    products.includes('else greatest(p.stock-p.reserved_stock,0) end as stock'),
    'Public catalog stock must exclude reserved FIXED stock.'
  );
  assert.ok(
    cart.includes('else greatest(p.stock-p.reserved_stock,0) end'),
    'Cart display stock must exclude reserved FIXED stock.'
  );
  assert.ok(
    productService.includes('product.stock=Math.max(0,Number(product.stock||0)-Number(product.reserved_stock||0));'),
    'Product detail stock must exclude reserved FIXED stock.'
  );
});
test('service metadata migration exists',()=>assert.ok(fs.existsSync(path.join(root,'database/migrations/029_service_metadata.sql'))));
test('views do not read process.env directly',()=>{for(const f of fs.readdirSync(path.join(root,'views'),{recursive:true}).filter(x=>x.endsWith('.ejs'))){const s=fs.readFileSync(path.join(root,'views',f),'utf8');assert.doesNotMatch(s,/process\.env\./,f)}});

test('owner content editor uses contextual fields',()=>{
  const js=fs.readFileSync(
    path.join(root,'public/js/pages.js'),
    'utf8'
  );

  assert.match(
    js,
    /data-owner-content-field="file"/
  );

  assert.match(
    js,
    /data-owner-content-field="text"/
  );

  assert.match(
    js,
    /data-owner-content-field="url"/
  );

  assert.match(
    js,
    /data-owner-content-type/
  );

  assert.match(
    js,
    /data-owner-content-access/
  );
});

test('PREVIEW content automatically enables preview semantics',()=>{
  const js=fs.readFileSync(
    path.join(root,'public/js/pages.js'),
    'utf8'
  );

  assert.match(
    js,
    /isPreview\s*:/
  );

  assert.match(
    js,
    /is_preview\s*:\s*access==='PREVIEW'/
  );
});

test('owner publish UI has readiness checklist',()=>{
  const js=fs.readFileSync(
    path.join(root,'public/js/pages.js'),
    'utf8'
  );

  assert.match(
    js,
    /owner-publish-checklist/
  );

  assert.match(
    js,
    /data-owner-publish/
  );

  assert.match(
    js,
    /canPublish/
  );
});


test('Storage startup rejects unsafe bucket names and visibility',async()=>{
  const Module=require('node:module');
  const supabasePath=require.resolve(
    path.join(root,'src/config/supabase.js')
  );
  const storagePath=require.resolve(
    path.join(root,'src/config/storage.js')
  );
  const previousSupabase=require.cache[supabasePath];
  const previousStorage=require.cache[storagePath];

  let buckets=[];
  let listCalls=0;
  const createCalls=[];

  const client={
    storage:{
      listBuckets:async()=>{
        listCalls++;
        return {data:buckets.map(bucket=>({...bucket})),error:null};
      },
      createBucket:async(name,options)=>{
        createCalls.push({name,options});
        buckets.push({name,public:options.public});
        return {data:{name},error:null};
      }
    }
  };

  const mockedSupabase=new Module(supabasePath);
  mockedSupabase.filename=supabasePath;
  mockedSupabase.loaded=true;
  mockedSupabase.exports={supabaseAdmin:()=>client};

  const env={
    SUPABASE_URL:'https://project.example.test',
    SUPABASE_SECRET_KEY:'test-secret',
    PUBLIC_ASSET_BUCKET:'public-assets',
    PRIVATE_PRODUCT_BUCKET:'private-products',
    USER_UPLOAD_BUCKET:'user-uploads',
    MAX_UPLOAD_MB:100
  };

  try{
    require.cache[supabasePath]=mockedSupabase;
    delete require.cache[storagePath];
    const storage=require(storagePath);

    await assert.rejects(
      storage.initStorage({
        ...env,
        PRIVATE_PRODUCT_BUCKET:'public-assets'
      }),
      /bucket names must be distinct/i
    );
    assert.equal(listCalls,0);
    assert.equal(createCalls.length,0);

    buckets=[{name:'public-assets',public:false}];
    listCalls=0;
    createCalls.length=0;

    await assert.rejects(
      storage.initStorage(env),
      /incorrect visibility/i
    );
    assert.equal(listCalls,1);
    assert.equal(createCalls.length,0);

    buckets=[{name:'public-assets',public:true}];
    listCalls=0;
    createCalls.length=0;

    await storage.initStorage(env);

    assert.equal(listCalls,2);
    assert.deepEqual(
      createCalls.map(({name,options})=>[name,options.public]),
      [['private-products',false],['user-uploads',false]]
    );

    const actual=new Map(
      buckets.map(bucket=>[bucket.name,Boolean(bucket.public)])
    );
    assert.equal(actual.get('public-assets'),true);
    assert.equal(actual.get('private-products'),false);
    assert.equal(actual.get('user-uploads'),false);
  }finally{
    if(previousSupabase){
      require.cache[supabasePath]=previousSupabase;
    }else{
      delete require.cache[supabasePath];
    }

    if(previousStorage){
      require.cache[storagePath]=previousStorage;
    }else{
      delete require.cache[storagePath];
    }
  }

  const verifier=fs.readFileSync(
    path.join(root,'scripts/verify-storage.js'),
    'utf8'
  );

  assert.match(verifier,/storage\.listBuckets\(\)/);
  assert.match(
    verifier,
    /new Set\(required\.map\(bucket=>bucket\.name\)\)\.size!==required\.length/
  );
  assert.match(verifier,/Boolean\(actual\.public\)!==expected\.isPublic/);
  assert.equal((verifier.match(/await\s+initStorage\s*\(/g)||[]).length,0);
});

test('production generic-json requires API URL, API key, and HTTPS',()=>{
  const {spawnSync}=require('node:child_process');

  const baseEnv={
    ...process.env,
    NODE_ENV:'production',
    APP_URL:'https://store.example.test',
    SUPABASE_URL:'https://project.example.test',
    SUPABASE_PUBLISHABLE_KEY:'test-publishable-key',
    SUPABASE_ANON_KEY:'',
    SUPABASE_SECRET_KEY:'test-server-key',
    DATABASE_URL:'postgres://test:test@127.0.0.1:5432/test',
    SESSION_SECRET:'test-session-secret',
    COOKIE_SECRET:'test-cookie-secret',
    CSRF_SECRET:'test-csrf-secret',
    CRON_SECRET:'test-cron-secret',
    UPSTASH_REDIS_REST_URL:'https://redis.example.test',
    UPSTASH_REDIS_REST_TOKEN:'test-upstash-token',
    PAYMENT_PROVIDER:'generic-json',
    PAYMENT_API_BASE_URL:'',
    PAYMENT_API_KEY:'',
    PAYMENT_WEBHOOK_SECRET:'test-webhook-secret',
    ENCRYPTION_KEY:'',
    BUATQRIS_SECRET_TOKEN:'',
    BUATQRIS_FEE_BY:'user',
    BUATQRIS_QRIS_METHOD:''
  };

  const run=overrides=>spawnSync(
    process.execPath,
    ['-e',"require('./src/config/env').loadEnv()"],
    {
      cwd:root,
      env:{...baseEnv,...overrides},
      encoding:'utf8'
    }
  );

  const missing=run();
  assert.notEqual(missing.status,0);
  assert.match(
    `${missing.stdout}\n${missing.stderr}`,
    /Missing required production environment variables:[\s\S]*PAYMENT_API_BASE_URL[\s\S]*PAYMENT_API_KEY/
  );

  const http=run({
    PAYMENT_API_BASE_URL:'http://payments.example.test',
    PAYMENT_API_KEY:'test-payment-key'
  });
  assert.notEqual(http.status,0);
  assert.match(
    `${http.stdout}\n${http.stderr}`,
    /PAYMENT_API_BASE_URL must use HTTPS/
  );

  const valid=run({
    PAYMENT_API_BASE_URL:'https://payments.example.test',
    PAYMENT_API_KEY:'test-payment-key'
  });
  assert.equal(valid.status,0,`${valid.stdout}\n${valid.stderr}`);

  const missingPublishable=run({
    PAYMENT_API_BASE_URL:'https://payments.example.test',
    PAYMENT_API_KEY:'test-payment-key',
    SUPABASE_PUBLISHABLE_KEY:'',
    SUPABASE_ANON_KEY:''
  });

  assert.notEqual(missingPublishable.status,0);
  assert.match(
    `${missingPublishable.stdout}\n${missingPublishable.stderr}`,
    /Missing required production environment variables:[\s\S]*SUPABASE_PUBLISHABLE_KEY/
  );

  const insecureAppUrl=run({
    APP_URL:'http://store.example.test',
    PAYMENT_API_BASE_URL:'https://payments.example.test',
    PAYMENT_API_KEY:'test-payment-key'
  });

  assert.notEqual(insecureAppUrl.status,0);
  assert.match(
    `${insecureAppUrl.stdout}\n${insecureAppUrl.stderr}`,
    /APP_URL must be a public HTTPS URL in production/
  );

  const localhostAppUrl=run({
    APP_URL:'https://localhost:3000',
    PAYMENT_API_BASE_URL:'https://payments.example.test',
    PAYMENT_API_KEY:'test-payment-key'
  });

  assert.notEqual(localhostAppUrl.status,0);
  assert.match(
    `${localhostAppUrl.stdout}\n${localhostAppUrl.stderr}`,
    /APP_URL must be a public HTTPS URL in production/
  );
});

test('BuatQris payment verification has no Xendit token dependency',()=>{
  const verifier=fs.readFileSync(
    path.join(root,'scripts/verify-payment.js'),
    'utf8'
  );

  const start=verifier.indexOf(
    "}else if(String(env.PAYMENT_PROVIDER||'').toLowerCase()==='buatqris'){"
  );
  const end=verifier.indexOf('}else{',start+1);

  assert.ok(start>=0&&end>start,'BuatQris verification branch is absent.');

  const block=verifier.slice(start,end);

  for(const key of [
    'BUATQRIS_ACCOUNT_ID',
    'BUATQRIS_SECRET_TOKEN',
    'BUATQRIS_SIGNING_SECRET',
    'BUATQRIS_CALLBACK_URL'
  ]){
    assert.ok(block.includes(key),`${key} must still be checked.`);
  }

  assert.doesNotMatch(block,/XENDIT_WEBHOOK_TOKEN/);
});

test('Supabase Auth is isolated from admin Storage client',()=>{
  const supabase=fs.readFileSync(
    path.join(root,'src/config/supabase.js'),
    'utf8'
  );

  const auth=fs.readFileSync(
    path.join(root,'src/services/auth/auth.service.js'),
    'utf8'
  );

  const storage=fs.readFileSync(
    path.join(root,'src/config/storage.js'),
    'utf8'
  );

  assert.match(
    supabase,
    /function supabaseAdmin\(/
  );

  assert.match(
    supabase,
    /function supabasePublic\(/
  );

  assert.match(
    auth,
    /supabasePublic\(\)/
  );

  assert.doesNotMatch(
    auth,
    /supabase\(\)\.auth\./
  );

  assert.match(auth,/auth\.admin\.createUser/);
  assert.match(auth,/auth\.admin\.updateUserById/);
  assert.match(auth,/crypto\.randomInt\(0,10000\)/);
  assert.match(auth,/crypto\.timingSafeEqual/);
  assert.match(auth,/attempt_count/);
  assert.match(auth,/email_confirmed_at/);

  const otpMigration=fs.readFileSync(
    path.join(root,'database/migrations/039_email_verification_otps.sql'),
    'utf8'
  );

  const routes=fs.readFileSync(
    path.join(root,'src/routes/index.js'),
    'utf8'
  );

  const authView=fs.readFileSync(
    path.join(root,'views/pages/auth.ejs'),
    'utf8'
  );

  assert.match(otpMigration,/enable row level security/i);
  assert.match(otpMigration,/revoke all/i);
  assert.ok(routes.includes("apiRouter.post('/auth/verify-email'"));
  assert.ok(routes.includes("apiRouter.post('/auth/resend-email-otp'"));
  assert.ok(authView.includes('data-auth-form="verify"'));
  assert.ok(authView.includes('data-auth-form="resend"'));
  assert.ok(authView.includes('data-register-verification'));
  assert.equal(
    (authView.match(/data-otp-digit/g)||[]).length,
    4
  );
  assert.ok(!routes.includes("pageRouter.get('/auth/verify-email'"));

  assert.match(
    storage,
    /supabaseAdmin\(\)/
  );
});

test('email OTP verification supports browsers without JavaScript',()=>{
  const authView=fs.readFileSync(
    path.join(root,'views/pages/auth.ejs'),
    'utf8'
  );
  const pageScript=fs.readFileSync(
    path.join(root,'public/js/pages.js'),
    'utf8'
  );
  const routes=fs.readFileSync(
    path.join(root,'src/routes/index.js'),
    'utf8'
  );

  const fallbackIndex=authView.indexOf('data-otp-fallback');
  assert.ok(fallbackIndex>=0,'OTP fallback input must exist');

  const fallbackStart=authView.lastIndexOf('<input',fallbackIndex);
  const fallbackEnd=authView.indexOf('>',fallbackIndex);
  assert.ok(fallbackStart>=0 && fallbackEnd>fallbackIndex);

  const fallbackField=authView.slice(fallbackStart,fallbackEnd+1);
  assert.ok(fallbackField.includes('name="code"'));
  assert.ok(fallbackField.includes('pattern="[0-9]{4}"'));
  assert.ok(fallbackField.includes('minlength="4"'));
  assert.ok(fallbackField.includes('maxlength="4"'));
  assert.ok(fallbackField.includes('required'));
  assert.ok(!fallbackField.includes('hidden'));

  assert.ok(
    authView.includes('data-otp-fields\n            hidden\n'),
    'Four-digit UI must start hidden until JavaScript initializes it'
  );
  assert.ok(
    authView.includes('<input type="hidden" value="" data-otp-code>')
  );

  for(const fragment of [
    'function initializeRegisterOtp(){',
    "code.name='code';",
    'fallback.disabled=true;',
    'fallback.hidden=true;',
    'group.hidden=false;',
    'input.required=true;',
    '  initializeRegisterOtp();'
  ]){
    assert.ok(pageScript.includes(fragment),fragment);
  }

  assert.ok(
    routes.includes("pageRouter.post(\n  '/auth/verify-email',")
  );
  assert.ok(
    routes.includes("code:z.string().regex(/^[0-9]{4}$/)")
  );
});

test('general limiter skips routes already protected by sensitive limiter',()=>{
  const security=fs.readFileSync(
    path.join(
      root,
      'src/middleware/security.middleware.js'
    ),
    'utf8'
  );

  assert.match(
    security,
    /sensitiveApiPrefixes/
  );

  assert.match(
    security,
    /kind==='general'[\s\S]{0,200}isSensitiveApiPath\(req\)/
  );
});

test('API mutation requests are deduplicated and have loading feedback',()=>{
  const api=fs.readFileSync(
    path.join(root,'public/js/api.js'),
    'utf8'
  );

  assert.match(
    api,
    /const inFlight=new Map\(\)/
  );

  assert.match(
    api,
    /if\(existing\)\s*\{\s*return existing;/
  );

  assert.match(
    api,
    /jyyr-request-progress/
  );

  assert.match(
    api,
    /retryAfter/
  );
});

test('API 429 responses create a client cooldown',()=>{
  const api=fs.readFileSync(
    path.join(root,'public/js/api.js'),
    'utf8'
  );

  assert.match(
    api,
    /const cooldowns=new Map\(\)/
  );

  assert.match(
    api,
    /function getCooldownError/
  );

  assert.match(
    api,
    /cooldowns\.set\(/
  );

  assert.match(
    api,
    /res\.status===429 && retryAfter>0/
  );
});


test('Cover Produk uses signed direct upload instead of TUS',()=>{
  const controller=fs.readFileSync(
    path.join(root,'src/controllers/api.controller.js'),
    'utf8'
  );

  const pages=fs.readFileSync(
    path.join(root,'public/js/pages.js'),
    'utf8'
  );

  assert.match(
    controller,
    /signedUrl:signed\.signedUrl/
  );

  assert.match(
    pages,
    /function uploadSignedFile\(/
  );

  assert.match(
    pages,
    /xhr\.open\('PUT',signedUrl,true\)/
  );

  assert.match(
    pages,
    /contentType==='THUMBNAIL'/
  );

  assert.match(
    pages,
    /uploadSignedFile\(\s*file,\s*init\.signedUrl/
  );

  assert.doesNotMatch(
    pages,
    /optimizeThumbnailFile|createImageBitmap|canvas\.toBlob|Mengoptimalkan thumbnail/
  );

  assert.match(
    pages,
    /originalName:file\.name\|\|'file'[\s\S]*?mimeType:file\.type\|\|'application\/octet-stream'[\s\S]*?fileSize:file\.size/
  );
});

test('content file is cleared only when content type changes',()=>{
  const js=fs.readFileSync(
    path.join(root,'public/js/pages.js'),
    'utf8'
  );

  assert.match(
    js,
    /ownerContentLastType/
  );

  assert.match(
    js,
    /if\(\s*lastType\s*&&\s*lastType!==type\s*\)\s*\{\s*file\.value=''/
  );
});

test('owner content UI has single active submit state',()=>{
  const js=fs.readFileSync(
    path.join(root,'public/js/pages.js'),
    'utf8'
  );

  assert.match(
    js,
    /cfm\.dataset\.submitting/
  );

  assert.match(
    js,
    /aria-busy/
  );

  assert.match(
    js,
    /Mengunggah…/
  );
});


test('scheduled expiry routes are protected and configured for Supabase Cron',()=>{
  const server=fs.readFileSync(path.join(root,'server.js'),'utf8');
  const routes=fs.readFileSync(path.join(root,'src/routes/index.js'),'utf8');
  const cron=fs.readFileSync(path.join(root,'src/controllers/cron.controller.js'),'utf8');
  const workflow=fs.readFileSync(path.join(root,'.github/workflows/cron.yml'),'utf8');
  const migration=fs.readFileSync(path.join(root,'database/migrations/067_sprintpedia_cron_scheduler.sql'),'utf8');

  assert.match(server,/app\.use\('\/api\/cron',\s*cronRouter\)/);
  assert.match(routes,/cronRouter\.get\('\/expire',cron\.requireCronSecret/);
  assert.match(routes,/cronRouter\.get\('\/payment-expiration',cron\.requireCronSecret/);
  assert.match(cron,/DB_CRON_SECRET/);
  assert.doesNotMatch(workflow,/^\s+schedule:/m);
  assert.match(workflow,/secrets\.CRON_SECRET/);
  assert.match(workflow,/APP_URL:\s*\$\{\{\s*secrets\.APP_URL\s*\}\}/);
assert.match(workflow,/\$\{APP_URL%\/\}\/api\/cron\/expire/);
assert.match(workflow,/\$\{APP_URL%\/\}\/api\/cron\/payment-expiration/);
  assert.match(migration,/CREATE EXTENSION IF NOT EXISTS pg_cron/);
  assert.match(migration,/CREATE EXTENSION IF NOT EXISTS pg_net/);
  assert.match(migration,/jyyr_cron_secret/);
  assert.match(migration,/jyyr-sprintpedia-balance-wait/);
});

// BEGIN JYYR_BUATQRIS_ISOLATED_ROUTE_TEST
test('BuatQris route is isolated and mounted before JSON parsing',()=>{
  const fs=require('node:fs');
  const path=require('node:path');
  const root=path.resolve(__dirname,'../..');
  const server=fs.readFileSync(path.join(root,'server.js'),'utf8');
  const routes=fs.readFileSync(path.join(root,'src/routes/index.js'),'utf8');

  assert.match(
    server,
    /app\.use\('\/api\/payment\/webhook\/buatqris',\s*buatQrisWebhookRouter\)/
  );
  assert.match(routes,/createWebhookRouter\('buatqris'\)/);
  assert.match(
    routes,
    /processWebhook\(raw,signature,payload,providerName\)/
  );

  const specific=server.indexOf(
    "app.use('/api/payment/webhook/buatqris', buatQrisWebhookRouter)"
  );
  const generic=server.indexOf(
    "app.use('/api/payment/webhook', webhookRouter)"
  );
  const parser=server.indexOf('app.use(express.json');

  assert.ok(specific>=0 && generic>specific);
  assert.ok(parser>specific);
});
// END JYYR_BUATQRIS_ISOLATED_ROUTE_TEST


// Contracts for late successful order-payment callbacks.
{
  const { test } = require('node:test');
  const assert = require('node:assert/strict');
  const fs = require('node:fs');
  const path = require('node:path');
  const source = fs.readFileSync(
    path.join(__dirname, '../../src/services/payment/payment.service.js'),
    'utf8'
  );

  test('late paid order requires reconciliation contract', () => {
    assert.match(source, /const lateOrderPayment=/);
    assert.match(
      source,
      /PAYMENT_PAID_ORDER_REQUIRES_RECONCILIATION/
    );
    assert.match(
      source,
      /if\s*\(\s*next==='PAID'\s*&&\s*order\.status==='PENDING'\s*\)/
    );
  });

  test('order ID recovery includes terminal payment states', () => {
    assert.match(
      source,
      /status in \('PENDING','PAID','FAILED','EXPIRED','CANCELLED'\) order by created_at desc limit 1/
    );
  });
}


// Contract for safe retries of BuatQris pre-request failures.
{
  const { test } = require('node:test');
  const assert = require('node:assert/strict');
  const fs = require('node:fs');
  const path = require('node:path');

  const source = fs.readFileSync(
    path.join(__dirname, '../../src/services/payment/payment.service.js'),
    'utf8'
  );

  test('BuatQris retries only when request was definitely not sent', () => {
    assert.match(source, /PROVIDER_REQUEST_NOT_SENT/);
    assert.match(source, /PROVIDER_RESULT_UNKNOWN/);
    assert.match(source, /PROVIDER_RETRY_IN_PROGRESS/);
    assert.match(
      source,
      /existing\.raw_reference\?\.state\s*===\s*'PROVIDER_REQUEST_NOT_SENT'/
    );
    assert.match(source, /BUATQRIS_INVALID_AMOUNT/);
    assert.match(source, /BUATQRIS_FEE_CONFIG_INVALID/);
    assert.match(source, /BUATQRIS_METHOD_CONFIG_INVALID/);
  });
}


// Verify expiry is checked using the current database clock.
{
  const { test } = require('node:test');
  const assert = require('node:assert/strict');
  const fs = require('node:fs');
  const path = require('node:path');

  const paymentSource = fs.readFileSync(
    path.join(__dirname, '../../src/services/payment/payment.service.js'),
    'utf8'
  );
  const expirySource = fs.readFileSync(
    path.join(__dirname, '../../src/jobs/payment-expiration.job.js'),
    'utf8'
  );

  test('BuatQris checks expiry before retrying a placeholder', () => {
    assert.match(
      paymentSource,
      /least\(\s*coalesce\(expires_at,created_at\+interval '30 minutes'\),\s*created_at\+interval '30 minutes'\s*\) <= clock_timestamp\(\)/
    );
    assert.match(paymentSource, /provisioningReason:'PAYMENT_EXPIRED'/);
    assert.match(
      paymentSource,
      /expires_at=created_at\+interval '30 minutes'/
    );
  });

  test('expiration job checks current expiry while locking payment', () => {
    const fallbackChecks = expirySource.match(
      /least\(coalesce\(expires_at,created_at\+interval '30 minutes'\),created_at\+interval '30 minutes'\)<=clock_timestamp\(\)/g
    ) || [];
    assert.ok(
      fallbackChecks.length >= 2,
      'Kandidat expiry dan query penguncian harus memakai fallback yang sama.'
    );
    assert.match(expirySource, /for update/);
  });

  test('BuatQris caps stored expiry at 30 minutes from placeholder creation', () => {
    assert.match(
      paymentSource,
      /least\(\s*coalesce\(expires_at,created_at\+interval '30 minutes'\),\s*created_at\+interval '30 minutes'\)/
    );
    assert.match(paymentSource, /expires_at is null/);
    assert.match(
      paymentSource,
      /set expires_at=created_at \+ interval '30 minutes'/
    );
    assert.match(
      paymentSource,
      /effective_expires_at/
    );
  });
}


test('mobile sidebar navigation items enter sequentially when drawer opens', () => {
  const sidebar = fs.readFileSync(
    path.join(root, 'views/partials/sidebar.ejs'),
    'utf8'
  );
  const styles = fs.readFileSync(
    path.join(root, 'public/css/navigation.css'),
    'utf8'
  );
  const navigation = fs.readFileSync(
    path.join(root, 'public/js/navigation.js'),
    'utf8'
  );

  assert.ok(sidebar.includes('<div class="sidebar-inner">'));
  assert.ok(sidebar.includes('class="nav-link'));

  assert.ok(styles.includes('@keyframes sidebar-nav-enter{'));
  assert.ok(styles.includes(
    'animation:sidebar-nav-enter .36s cubic-bezier(.22,1,.36,1) both;'
  ));

  assert.ok(styles.includes(
    '.sidebar.open .sidebar-inner > .nav-link:nth-child(2){'
  ));
  assert.ok(styles.includes('animation-delay:.035s;'));

  assert.ok(styles.includes(
    '.sidebar.open .sidebar-inner > .nav-link:nth-child(28){'
  ));
  assert.ok(styles.includes('animation-delay:.945s;'));
  assert.ok(styles.includes(
    '.sidebar.open .sidebar-inner > .nav-link:nth-child(29){'
  ));
  assert.ok(styles.includes('animation-delay:.980s;'));

  assert.ok(styles.includes('@media(prefers-reduced-motion:reduce){'));
  assert.ok(styles.includes('animation:none!important;'));

  assert.ok(navigation.includes(
    "drawer?.classList.toggle('open',open)"
  ));
});


test('mobile bottom navigation matches the floating dark capsule design', () => {
  const nav = fs.readFileSync(
    path.join(root, 'views/partials/bottom-nav.ejs'),
    'utf8'
  );
  const styles = fs.readFileSync(
    path.join(root, 'public/css/responsive.css'),
    'utf8'
  );

  assert.match(
    nav,
    /href="\/store"[\s\S]*?Toko[\s\S]*?href="\/orders"[\s\S]*?Pesanan[\s\S]*?href="\/"[\s\S]*?Beranda[\s\S]*?href="\/deposit"[\s\S]*?Wallet[\s\S]*?href="\/profile"[\s\S]*?Profil/
  );
  assert.match(styles, /border-radius:25px/);
  assert.match(styles, /backdrop-filter:blur\(16px\) saturate\(140%\)/);
  assert.match(styles, /\.bottom-nav \.bottom-item\[href="\/"\]::before/);
  assert.match(
    styles,
    /\.bottom-nav \.bottom-item\.active:not\(\[href="\/"\]\)::after/
  );
});


test('mobile bottom navigation hides tab labels visually while preserving accessible text', () => {
  const styles = fs.readFileSync(
    path.join(root, 'public/css/responsive.css'),
    'utf8'
  );

  assert.match(styles, /JYYR BOTTOM NAV ICON-ONLY LABELS/);
  assert.match(
    styles,
    /\.bottom-nav \.bottom-item > span\{[^}]*clip-path:inset\(50%\)!important/s
  );
  assert.match(styles, /overflow:hidden!important/);
});


test('mobile bottom navigation centers the home icon inside its circle', () => {
  const styles = fs.readFileSync(
    path.join(root, 'public/css/responsive.css'),
    'utf8'
  );

  assert.match(
    styles,
    /\.bottom-nav \.bottom-item\[href="\/"\]::before\{[^}]*box-sizing:border-box/s
  );
  assert.match(
    styles,
    /\.bottom-nav \.bottom-item\[href="\/"\] svg\{[^}]*top:clamp\(4px, calc\(7\.5vw - 25px\), 8px\)/s
  );
  assert.match(
    styles,
    /\.bottom-nav \.bottom-item\[href="\/"\] svg\{[^}]*transform:translate\(-50%,-50%\)/s
  );
});


test('mobile home button glow remains subtle', () => {
  const styles = fs.readFileSync(
    path.join(root, 'public/css/responsive.css'),
    'utf8'
  );
  const match = styles.match(
    /\.bottom-nav \.bottom-item\[href="\/"\]::before\s*\{([^{}]*)\}/s
  );

  assert.ok(match, 'Home button circle styles must exist');
  assert.match(match[1], /0 0 0 4px rgba\(38,100,255,\.05\)/);
  assert.match(match[1], /0 0 12px 2px rgba\(36,99,255,\.24\)/);
});


// JYYR NOTIFICATION AUDIT REGRESSION TESTS
test('notification page marks unread cards correctly', () => {
  const template = fs.readFileSync(
    path.join(root, 'views/pages/notifications.ejs'),
    'utf8'
  );

  assert.match(
    template,
    /class="notification-card <%= n\.is_read \? '' : 'unread' %>"/
  );
});

test('owner broadcast read status reports reader and recipient counts', () => {
  const repository = fs.readFileSync(
    path.join(root, 'src/repositories/notification.repository.js'),
    'utf8'
  );
  const ownerView = fs.readFileSync(
    path.join(root, 'views/owner/index.ejs'),
    'utf8'
  );

  assert.match(repository, /as read_count/);
  assert.match(repository, /as recipient_count/);
  assert.match(repository, /nr\.read_at is not null/);
  assert.match(repository, /nr\.deleted_at is null/);
  assert.ok(ownerView.includes('row.read_count'));
  assert.ok(ownerView.includes('row.recipient_count'));
});

test('ticket lifecycle sends notifications to the relevant party', () => {
  const source = fs.readFileSync(
    path.join(root, 'src/services/support/ticket.service.js'),
    'utf8'
  );

  assert.ok(source.includes('async function notifyOwner'));
  assert.ok(source.includes('title:`Tiket baru ${t.ticket_number}`'));
  assert.ok(source.includes('title:`Balasan baru ${t.ticket_number}`'));
  assert.ok(source.includes('title:`Status tiket ${t.ticket_number} diperbarui`'));
  assert.ok(source.includes('notifications.notify(t.user_id'));
  assert.ok(source.includes('/owner/tickets/'));
});

test('failed and expired payment paths create user notifications', () => {
  const source = fs.readFileSync(
    path.join(root, 'src/services/payment/payment.service.js'),
    'utf8'
  );

  assert.ok(source.includes('// JYYR DEPOSIT FAILURE NOTIFICATION'));
  assert.ok(source.includes('// JYYR ORDER PAYMENT FAILURE NOTIFICATION'));
  assert.ok(source.includes("title:'Deposit gagal'"));
  assert.ok(source.includes("title:'Deposit kedaluwarsa'"));
  assert.ok(source.includes("title:'Pembayaran gagal'"));
  assert.ok(source.includes("title:'Pembayaran kedaluwarsa'"));
});


test('cart shows variant icon and keeps product cover for fixed items', () => {
  const repository = fs.readFileSync(
    path.join(root, 'src/repositories/cart.repository.js'),
    'utf8'
  );
  const template = fs.readFileSync(
    path.join(root, 'views/pages/cart.ejs'),
    'utf8'
  );

  assert.match(
    repository,
    /\\'variant_icon_path\\',v\.icon_path/
  );

  assert.ok(
    template.includes(
      'if(i.variant_id && i.variant_icon_path)'
    )
  );
  assert.ok(
    template.includes(
      'assetUrl(publicAssetBucket,i.variant_icon_path)'
    )
  );

  assert.ok(
    template.includes(
      'else if(!i.variant_id && i.thumbnail_path)'
    )
  );
  assert.ok(
    template.includes(
      'assetUrl(publicAssetBucket,i.thumbnail_path)'
    )
  );
});


test('Product detail hides only the duplicate picker label',()=>{
  const fs=require('node:fs');
  const path=require('node:path');
  const root=path.resolve(__dirname,'../..');

  const css=fs.readFileSync(
    path.join(root,'public/css/components.css'),
    'utf8'
  );
  const view=fs.readFileSync(
    path.join(root,'views/pages/product-detail.ejs'),
    'utf8'
  );

  assert.match(
    css,
    /\.jyyr-select \[data-jyyr-select-label\]:not\(\[hidden\]\),/
  );
  assert.match(view,/<span data-jyyr-select-label hidden>/);
  assert.match(view,/<p class="detail-selected-variant" data-product-selected-variant/);
  assert.match(view,/<strong><%= v\.label %><\/strong>/);
});

test('provider catalog categories reuse homepage category hierarchy styles',()=>{
  const storeView=fs.readFileSync(
    path.join(root,'views/pages/store.ejs'),
    'utf8'
  );
  const storeStyles=fs.readFileSync(
    path.join(root,'public/css/store.css'),
    'utf8'
  );

  assert.match(
    storeView,
    /class="store-provider-root section" aria-label="Kategori <%= root\.name %>"/
  );
  assert.match(
    storeView,
    /class="section-header home-subcategory-header"/
  );
  assert.match(
    storeView,
    /class="home-parent-category-name"[\s\S]*?root\.name/
  );
  assert.match(
    storeView,
    /class="home-subcategory-heading"[\s\S]*?<h2>[\s\S]*?category\.name/
  );
  assert.match(
    storeView,
    /class="home-subcategory-count" aria-label="<%= category\.products\.length %> produk"><%= category\.products\.length %><\/span>/
  );
  assert.match(storeView,/category\.products\.forEach\(product=>/);

  assert.match(
    storeStyles,
    /\.home-page \.home-subcategory-header,\s*\.store-provider-catalog \.home-subcategory-header\{\s*display:grid;/
  );
  assert.match(
    storeStyles,
    /\.home-page \.home-parent-category-name,\s*\.store-provider-catalog \.home-parent-category-name\{[\s\S]*?font-size:20px/
  );
  assert.match(
    storeStyles,
    /\.home-page \.home-subcategory-heading h2,\s*\.store-provider-catalog \.home-subcategory-heading h2\{[\s\S]*?font-size:17px/
  );
  assert.match(
    storeStyles,
    /\.home-page \.home-subcategory-heading \.category-name-with-icon>\.icon,\s*\.store-provider-catalog \.home-subcategory-heading \.category-name-with-icon>\.icon\{\s*width:24px;[\s\S]*?height:24px;/
  );
  assert.match(
    storeStyles,
    /\.home-page \.home-parent-category-name \.category-name-with-icon>\.icon,\s*\.store-provider-catalog \.home-parent-category-name \.category-name-with-icon>\.icon\{\s*width:30px;[\s\S]*?height:30px;/
  );
  assert.match(
    storeStyles,
    /\.home-page \.home-subcategory-count,\s*\.store-provider-catalog \.home-subcategory-count\{[\s\S]*?padding:2px 7px;[\s\S]*?border-radius:999px/
  );
  assert.match(
    storeStyles,
    /\.home-page \.home-subcategory-rule,\s*\.store-provider-catalog \.home-subcategory-rule\{[\s\S]*?height:1px/
  );
  assert.match(
    storeStyles,
    /@media\(max-width:380px\)\{[\s\S]*?\.home-page \.home-subcategory-header,\s*\.store-provider-catalog \.home-subcategory-header\{gap:7px\}[\s\S]*?\.home-page \.home-subcategory-heading,\s*\.store-provider-catalog \.home-subcategory-heading\{gap:5px\}/
  );
});
