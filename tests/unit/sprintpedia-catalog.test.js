const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const {
  classifySprintpediaProviderCategory,
  sortSprintpediaDisplayGroups,
  sortSprintpediaServicesByPrice,
  formatSupplierPriceUnit,
  formatSprintpediaServiceLabel,
  classifyPlatform,normalizeOrderStatus,normalizeService,normalizeSnapshot,syncCatalog
}=require('../../src/services/sprintpedia/catalog.service');

const service={
  id:'001',type:'primary',category:'Instagram Followers',name:'Followers S1',
  price:'10000',min:'100',max:'10000',description:'Super Fast',
  cancel:true,refill:true,refill_days:30,avg_time:'-'
};

test('SSM Panel ordering guide is linked from the platform panel and has a public route',()=>{
  const detail=fs.readFileSync('views/pages/sprintpedia-product-detail.ejs','utf8');
  const guide=fs.readFileSync('views/pages/sprintpedia-ordering-guide.ejs','utf8');
  const routes=fs.readFileSync('src/routes/index.js','utf8');
  const controller=fs.readFileSync('src/controllers/page.controller.js','utf8');
  assert.match(detail,/href="\/ssm-panel\/cara-pemesanan"/);
  assert.match(detail,/icon\('help-circle','icon'\)/);
  assert.match(routes,/pageRouter\.get\('\/ssm-panel\/cara-pemesanan',asyncHandler\(page\.sprintpediaOrderingGuide\)\)/);
  assert.match(controller,/function sprintpediaOrderingGuide\(req,res\)/);
  assert.match(guide,/Langkah-langkah membuat pesanan baru/);
  assert.match(guide,/Ketentuan membuat pesanan baru/);
  assert.match(guide,/Wajib untuk Instagram Followers/);
  assert.match(guide,/Penting untuk Reseller JYYR-STORE/);
});

test('maps known platform names and keeps unknown categories for owner review',()=>{
  assert.equal(classifyPlatform('Instagram Followers'),'instagram');
  assert.equal(classifyPlatform('YouTube Views'),'youtube');
  assert.equal(classifyPlatform('Google Maps Buzzer Indonesia'),'google');
  assert.equal(classifyPlatform('Pre Order Create Gmail Fresh'),null);
  assert.equal(classifyPlatform('Kick.com Live Stream Viewers'),'kick');
  assert.equal(classifyPlatform('Linkedin Buzzer Indonesia'),null);
  assert.equal(classifyPlatform('Roblox Favorites Asset'),'roblox');
  assert.equal(classifyPlatform('SoundCloud Followers'),null);
  assert.equal(classifyPlatform('Threads Buzzer Indonesia'),null);
  assert.equal(classifyPlatform('TokoPedia Buzzer Indonesia'),null);
  assert.equal(classifyPlatform('Twitch Live Stream Viewers'),'twitch');
  assert.equal(classifyPlatform('Twitter Followers'),'x');
  assert.equal(classifyPlatform('X Likes'),'x');
  assert.equal(classifyPlatform('Website Traffic'),'website');
  assert.equal(classifyPlatform('Whatsapp Channel Members'),'whatsapp');
  assert.equal(classifyPlatform('Unknown Social Network'),null);
});

test('maps only documented Sprintpedia statuses to internal statuses',()=>{
  assert.equal(normalizeOrderStatus('Pending'),'PENDING');
  assert.equal(normalizeOrderStatus('Partial'),'PARTIAL');
  assert.equal(normalizeOrderStatus('Error'),'FAILED');
  assert.equal(normalizeOrderStatus('Success'),'COMPLETED');
  assert.equal(normalizeOrderStatus('Unknown'),null);
});

test('Sprintpedia display groups keep all categories and sort Indonesia before other categories alphabetically',()=>{
  const groups=[
    {category_key:'youtube-views',provider_category:'YouTube Views',display_name:'Indonesia promo'},
    {category_key:'instagram-indonesia',provider_category:'Instagram Followers Indonesia',display_name:'Instagram Followers Indonesia'},
    {category_key:'tiktok-indonesia',provider_category:'TikTok Followers Indonesia',display_name:'TikTok Followers Indonesia'},
    {category_key:'youtube-indonesia',provider_category:'YouTube Indonesia',display_name:'YouTube Indonesia'},
    {category_key:'spotify',provider_category:'Spotify Plays',display_name:'Spotify Plays'},
    {category_key:'unknown',provider_category:'',display_name:'Unclassified group'}
  ];
  const sorted=sortSprintpediaDisplayGroups(groups);
  assert.equal(sorted.length,groups.length);
  assert.deepEqual(sorted.map(group=>group.category_key),[
    'instagram-indonesia','tiktok-indonesia','youtube-indonesia','spotify','youtube-views','unknown'
  ]);
  assert.equal(classifySprintpediaProviderCategory('Instagram Followers Indonesia'),'indonesia');
  assert.equal(classifySprintpediaProviderCategory('YouTube Views'),'non_indonesia');
  assert.equal(classifySprintpediaProviderCategory(''),'unclassified');
  const ties=sortSprintpediaDisplayGroups([
    {category_key:'z',provider_category:'YouTube Views S10',display_name:'YouTube Same'},
    {category_key:'z2',provider_category:'YouTube Views S2',display_name:'YouTube Same'},
    {category_key:'a',provider_category:'YouTube Views S2',display_name:'YouTube Same'}
  ]);
  assert.deepEqual(ties.map(group=>group.category_key),['a','z2','z']);
  const ownerNamesDoNotChangeCategoryOrder=sortSprintpediaDisplayGroups([
    {category_key:'views',provider_category:'YouTube Views',display_name:'A owner override'},
    {category_key:'comments',provider_category:'YouTube Comments',display_name:'Z owner override'}
  ]);
  assert.deepEqual(ownerNamesDoNotChangeCategoryOrder.map(group=>group.category_key),['comments','views']);
});

test('Sprintpedia services sort by unit-normalized supplier rate with provider and service ID tie-breaks',()=>{
  const services=[
    {service_id:'27k',supplier_price:'27000',supplier_price_unit:'per_1000',provider_sort_order:4},
    {service_id:'9k-late',supplier_price:'9000',supplier_price_unit:'per_1000',provider_sort_order:8},
    {service_id:'9k-early',supplier_price:'9000',supplier_price_unit:'per_1000',provider_sort_order:2},
    {service_id:'per100-late',supplier_price:'1',supplier_price_unit:'per_100',provider_sort_order:5},
    {service_id:'per100-early',supplier_price:'10',supplier_price_unit:'per_1000',provider_sort_order:3},
    {service_id:'tie-z',supplier_price:'27000',supplier_price_unit:'per_1000',provider_sort_order:4},
    {service_id:'tie-a',supplier_price:'27000',supplier_price_unit:'per_1000',provider_sort_order:4},
    {service_id:'tie-no-order',supplier_price:'27000',supplier_price_unit:'per_1000',provider_sort_order:null},
    {service_id:'invalid-unit',supplier_price:'1',supplier_price_unit:'per_order',provider_sort_order:6},
    {service_id:'invalid-price',supplier_price:null,supplier_price_unit:'per_1000',provider_sort_order:9}
  ];
  assert.deepEqual(sortSprintpediaServicesByPrice(services).map(item=>item.service_id),[
    'per100-early','per100-late','9k-early','9k-late','27k','tie-a','tie-z','tie-no-order','invalid-unit','invalid-price'
  ]);
  assert.deepEqual(services.map(item=>item.service_id),[
    '27k','9k-late','9k-early','per100-late','per100-early','tie-z','tie-a','tie-no-order','invalid-unit','invalid-price'
  ]);
  assert.equal(formatSupplierPriceUnit('per_1000'),'K');
  assert.equal(formatSupplierPriceUnit('per_100'),null);
  assert.equal(formatSupplierPriceUnit('per_item'),null);
});

test('Sprintpedia option labels use explicit unit mapping and never interpolate missing values',()=>{
  assert.equal(formatSprintpediaServiceLabel({
    service_id:'4096',provider_name:'Nama Varian',variant_name:'Owner override',supplier_price:24375,supplier_price_unit:'per_1000'
  }),'4096 - Nama Varian - ( Rp 24.375/K )');
  const unknownUnit=formatSprintpediaServiceLabel({
    service_id:'4097',provider_name:'Nama Varian',supplier_price:30000,supplier_price_unit:'per_unknown'
  });
  assert.match(unknownUnit,/Harga\/unit tidak tersedia/);
  assert.doesNotMatch(unknownUnit,/undefined|null|NaN/);
  const missingPrice=formatSprintpediaServiceLabel({
    service_id:'4098',provider_name:'Nama Varian',supplier_price:null,supplier_price_unit:'per_1000'
  });
  assert.match(missingPrice,/Harga\/unit tidak tersedia/);
  assert.doesNotMatch(missingPrice,/undefined|null|NaN/);
});

test('normalizes provider service fields with the verified per-thousand unit',()=>{
  const normalized=normalizeService(service);
  assert.equal(normalized.service_id,'001');
  assert.equal(normalized.supplier_price,10000);
  assert.equal(normalized.supplier_price_unit,'per_1000');
  assert.equal(normalized.minimum_quantity,100);
  assert.equal(normalized.maximum_quantity,10000);
  assert.equal(normalized.platform_key,'instagram');
  assert.equal(normalized.avg_time,'-');
  assert.equal(Object.hasOwn(normalized,'price_unit'),false);
});

test('rejects duplicate service IDs and malformed supplier fields',()=>{
  assert.throws(()=>normalizeSnapshot([service,service]),{code:'SPRINTPEDIA_DUPLICATE_SERVICE_ID'});
  assert.throws(()=>normalizeService({...service,min:'10001'}),{code:'SPRINTPEDIA_INVALID_SERVICE'});
  assert.throws(()=>normalizeService({...service,refill:'true'}),{code:'SPRINTPEDIA_INVALID_SERVICE'});
});

test('catalog snapshot is not persisted when provider returns an empty list',async()=>{
  let persisted=false;
  await assert.rejects(syncCatalog({
    client:{listServices:async()=>[]},
    repository:{replaceSnapshot:async()=>{persisted=true;}}
  }),{code:'SPRINTPEDIA_EMPTY_CATALOG'});
  assert.equal(persisted,false);
});

test('catalog snapshot persists only after all rows pass validation',async()=>{
  let saved;
  const result=await syncCatalog({
    client:{listServices:async()=>[service]},
    repository:{replaceSnapshot:async rows=>{saved=rows;return {deactivatedCount:2};}}
  });
  assert.equal(result.syncedCount,1);
  assert.equal(result.deactivatedCount,2);
  assert.equal(saved[0].service_id,'001');
});


test('sync processes the complete provider response without taking a sample',async()=>{
  const items=Array.from({length:1298},(_,index)=>({
    ...service,
    id:String(index+1),
    category:index%7===0?'TikTok Likes':index%7===1?'Instagram Likes':index%7===2?'Facebook Likes':index%7===3?'YouTube Views':index%7===4?'Spotify Plays':index%7===5?'Telegram Views':'Shopee Followers'
  }));
  let persistedCount=0;
  let persistedOrder=[];
  const result=await syncCatalog({
    client:{listServices:async()=>items},
    repository:{replaceSnapshot:async rows=>{
      persistedCount=rows.length;
      persistedOrder=[rows[0].provider_sort_order,rows[1].provider_sort_order,rows.at(-1).provider_sort_order];
      return {deactivatedCount:0};
    }}
  });
  assert.equal(result.syncedCount,1298);
  assert.equal(persistedCount,1298);
  assert.deepEqual(persistedOrder,[0,1,1297]);
});

test('orderability and supplier submission remain distinct from catalog visibility',()=>{
  const migration=require('node:fs').readFileSync('database/migrations/056_sprintpedia_visibility_lifecycle.sql','utf8');
  const repository=require('node:fs').readFileSync('src/repositories/sprintpedia-catalog.repository.js','utf8');
  assert.match(migration,/is_orderable boolean NOT NULL DEFAULT false/);
  assert.match(repository,/publishMappedCatalog/);
  assert.match(repository,/listVisibleCatalog/);
  assert.match(repository,/orderabilityEnabled===true/);
});

test('store uses the owner display name and publishes mapped services without a retail price',()=>{
  const controller=require('node:fs').readFileSync('src/controllers/page.controller.js','utf8');
  const repository=require('node:fs').readFileSync('src/repositories/sprintpedia-catalog.repository.js','utf8');
  assert.match(controller,/product_name\|\|category\.name/);
  assert.match(repository,/async function listVisibleCatalog/);
  assert.doesNotMatch(repository,/retail_price\s*>=\s*source\.supplier_price/);
});

test('home shows SSM Panel platforms above local product filters using the Store platform links',()=>{
  const controller=require('node:fs').readFileSync('src/controllers/page.controller.js','utf8');
  const home=require('node:fs').readFileSync('views/pages/home.ejs','utf8');
  const styles=require('node:fs').readFileSync('public/css/store.css','utf8');

  assert.match(controller,/sprintpediaRepo\.listPlatformCategories\(\{includeInactive:false\}\)/);
  assert.match(controller,/sprintpediaCatalog\s*\}\)\);/);
  assert.match(home,/SSM PANEL/);
  assert.match(home,/data-home-category-filter="sprintpedia"/);
  assert.match(home,/data-home-category-group="sprintpedia"/);
  assert.match(home,/sprintpediaCatalog\.forEach\(platform=>\{/);
  assert.match(home,/href="\/store\/ssm-panel-/);
  assert.match(home,/partials\/sprintpedia-platform-image/);
  assert.ok(home.indexOf('home-category-filters')<home.indexOf('data-home-category-group="sprintpedia"'));
  assert.match(styles,/\.home-page > \.store-sprintpedia-catalog\{\s*margin-top:12px;/);
});

test('Sprintpedia detail shows per-thousand rate and a quantity quote, not a fixed retail override',()=>{
  const detail=require('node:fs').readFileSync('views/pages/sprintpedia-product-detail.ejs','utf8');
  const store=require('node:fs').readFileSync('views/pages/store.ejs','utf8');
  const owner=require('node:fs').readFileSync('views/owner/provider-products-sprintpedia.ejs','utf8');
  const client=require('node:fs').readFileSync('public/js/pages.js','utf8');
  const routes=require('node:fs').readFileSync('src/routes/index.js','utf8');
  const controller=require('node:fs').readFileSync('src/controllers/page.controller.js','utf8');
  assert.match(store,/store-sprintpedia-platform-grid/);
  assert.match(store,/platform\.category_key/);
  assert.match(store,/href="\/store\/ssm-panel-/);
  assert.match(detail,/href="\/store\/ssm-panel-/);
  assert.match(routes,/pageRouter\.get\('\/store\/ssm-panel-:platformSlug'/);
  assert.match(routes,/pageRouter\.get\('\/store\/sprintpedia\/:categoryKey'/);
  assert.match(controller,/res\.redirect\(301,`\/store\/ssm-panel-/);
  assert.doesNotMatch(store,/sprintpediaCatalog\.forEach\(platform=>\{\s*<section/);
  assert.match(detail,/data-sprintpedia-group/);
  assert.match(detail,/data-sprintpedia-service/);
  assert.match(detail,/data-sprintpedia-price-badge/);
  assert.match(detail,/data-sprintpedia-quantity/);
  assert.match(detail,/data-sprintpedia-comments/);
  assert.match(detail,/data-sprintpedia-order-status/);
  assert.match(detail,/data-buatqris-minimum-amount/);
  assert.match(detail,/initialWalletAvailable/);
  assert.match(detail,/initialQrisAvailable/);
  assert.doesNotMatch(detail,/value="BALANCE" checked/);
  assert.match(detail,/data-sprintpedia-payment-status/);
  assert.match(client,/initializeSprintpediaOrderForm/);
  assert.match(client,/walletBalance>=amount/);
  assert.match(client,/amount>=buatqrisMinimum&&amount<=buatqrisMaximum/);
  assert.match(detail,/initialAmount>=sprintpediaPlatform\.buatqris_minimum_amount&&initialAmount<=sprintpediaPlatform\.buatqris_maximum_amount/);
  assert.match(client,/if\(!selectedPayment\|\|selectedPayment\.disabled\)/);
  assert.match(client,/if\(hasQuote&&!walletAvailable&&walletPayment\.checked\)walletPayment\.checked=false/);
  assert.match(client,/if\(hasQuote&&!qrisAvailable&&qrisPayment\.checked\)qrisPayment\.checked=false/);
  assert.match(client,/api\.request\(`\/api\/sprintpedia\/quote\?/);
  assert.doesNotMatch(client,/const customerTotal=supplierCost\+BigInt\(margin\)/);
  assert.match(client,/expectedPreTransactionTotal/);
  assert.match(detail,/data-sprintpedia-customer-total/);
  assert.match(detail,/initialService\?\.initial_price_quote\?formatIDR\(initialService\.initial_price_quote\.customerTotal\)/);
  assert.match(client,/api\.request\('\/api\/sprintpedia\/orders'/);
  assert.doesNotMatch(owner,/data-provider-variant-price/);
  assert.doesNotMatch(owner,/data-provider-variant-margin/);
});

test('Sprintpedia platform without services keeps the checkout layout and shows an unavailable variant option',()=>{
  const detail=require('node:fs').readFileSync('views/pages/sprintpedia-product-detail.ejs','utf8');
  assert.doesNotMatch(detail,/if\(!sprintpediaPlatform\.groups\.length\)[\s\S]*partials\/empty/);
  assert.match(detail,/data-jyyr-select-option data-value="" data-label="Varian Tidak Tersedia" aria-disabled="true" disabled>Varian Tidak Tersedia/);
  assert.match(detail,/aria-labelledby="sprintpedia-input-heading">\s*<h2 id="sprintpedia-input-heading">Detail pesanan/);
  assert.match(detail,/aria-labelledby="sprintpedia-payment-heading">\s*<h2 id="sprintpedia-payment-heading">Metode Pembayaran/);
  assert.doesNotMatch(detail,/Belum ada kelompok layanan aktif untuk platform ini/);
});

test('Sprintpedia order selectors use the inline picker and Min/Max buttons read the active service',()=>{
  const detail=require('node:fs').readFileSync('views/pages/sprintpedia-product-detail.ejs','utf8');
  const client=require('node:fs').readFileSync('public/js/pages.js','utf8');
  const picker=require('node:fs').readFileSync('public/js/pickers.js','utf8');
  const css=require('node:fs').readFileSync('public/css/store.css','utf8');
  assert.equal((detail.match(/data-jyyr-select-inline/g)||[]).length,2);
  assert.match(detail,/data-sprintpedia-min-button/);
  assert.match(detail,/data-sprintpedia-max-button/);
  assert.doesNotMatch(detail,/<select\b[^>]*data-sprintpedia-(?:group|service)/);
  assert.match(client,/serviceSelect\.value=''/);
  assert.match(client,/applyQuantityBound\('min'\)/);
  assert.match(client,/applyQuantityBound\('max'\)/);
  assert.match(client,/quantity\.dispatchEvent\(new Event\('input'/);
  assert.match(picker,/hasAttribute\('data-jyyr-select-inline'\)/);
  assert.match(css,/\.sprintpedia-order-select \.jyyr-select-menu\s*\{[^}]*position:absolute/s);
});

test('Sprintpedia quote and checkout read the service ID from the canonical picker option value',()=>{
  const client=require('node:fs').readFileSync('public/js/pages.js','utf8');
  assert.match(client,/serviceId=service\.dataset\.value/);
  assert.match(client,/serviceId:service\.dataset\.value/);
  assert.doesNotMatch(client,/\bservice\.value\b/);
});

test('Sprintpedia detail applies platform-scoped group and price order without changing provider sync order',()=>{
  const controller=require('node:fs').readFileSync('src/controllers/page.controller.js','utf8');
  const repository=require('node:fs').readFileSync('src/repositories/sprintpedia-catalog.repository.js','utf8');
  const migration=require('node:fs').readFileSync('database/migrations/058_sprintpedia_provider_order.sql','utf8');
  const detailController=controller.slice(controller.indexOf('async function sprintpediaProductDetail'),controller.indexOf('async function dwigitalProductDetail'));
  assert.match(repository,/provider_sort_order=excluded\.provider_sort_order/);
  assert.match(repository,/orderBy=preserveProviderOrder\s*\?\s*'platform\.sort_order,source\.provider_sort_order'/);
  assert.match(detailController,/const platformRows=rows\.filter\(row=>row\.platform_key===platform\.category_key\)/);
  assert.match(detailController,/display_name:row\.provider_category/);
  assert.match(detailController,/listVisibleCatalog\(\{orderabilityEnabled,preserveProviderOrder:true\}\)/);
  assert.match(detailController,/sortSprintpediaDisplayGroups\(Array\.from\(grouped\.values\(\)\)\)/);
  assert.match(detailController,/sortSprintpediaServicesByPrice\(group\.services\)/);
  assert.match(detailController,/orderable:checkoutPrerequisites&&row\.is_orderable===true/);
  assert.doesNotMatch(detailController,/TikTok|TIKTOK_DISPLAY_GROUP_ORDER/);
  assert.match(migration,/ADD COLUMN IF NOT EXISTS provider_sort_order integer/);
});

test('all Sprintpedia dropdown labels include service ID and localized supplier rate while retaining ID value',()=>{
  const detail=require('node:fs').readFileSync('views/pages/sprintpedia-product-detail.ejs','utf8');
  const client=require('node:fs').readFileSync('public/js/pages.js','utf8');
  assert.match(detail,/data-value="<%= service\.service_id %>" data-label="<%= serviceOptionLabel\(service\) %>"/);
  assert.match(detail,/data-label="<%= serviceOptionLabel\(service\) %>"\s+data-group=/);
  assert.match(detail,/serviceOptionLabel=service=>sprintpediaServiceLabel\(service\)/);
  assert.match(detail,/data-value="<%= service\.service_id %>"/);
  assert.match(client,/source\.dataset\.label\|\|source\.textContent/);
});

test('Sprintpedia descriptions preserve provider text, separate notes, and place provider estimate last',()=>{
  const detail=require('node:fs').readFileSync('views/pages/sprintpedia-product-detail.ejs','utf8');
  const client=require('node:fs').readFileSync('public/js/pages.js','utf8');
  const css=require('node:fs').readFileSync('public/css/store.css','utf8');
  assert.match(detail,/data-sprintpedia-notes-list/);
  assert.match(detail,/data-sprintpedia-avg-time/);
  assert.match(detail,/aria-controls="sprintpedia-description-extra"/);
  assert.match(detail,/data-sprintpedia-description aria-live="polite"><\/div>/);
  assert.match(detail,/data-sprintpedia-description-extra hidden/);
  assert.match(detail,/data-sprintpedia-description-toggle hidden>Lihat Selengkapnya/);
  assert.doesNotMatch(detail,/Kembali ke SSM PANEL/);
  assert.match(client,/const fieldOrder=\['target','start','speed','refill','quality','drop'\]/);
  assert.match(client,/summaryLines\.join\('\\n'\)/);
  assert.match(client,/replace\(\/\\s\+\(\?=\(\?:target\|start\|speed\|refill\|quality\|drop\|catatan\|notes\?\)\\s\*:\)\/gi,'\\n'\)/);
  assert.doesNotMatch(client,/descriptionExtra\.hidden=!hasAdditional/);
  assert.match(client,/service\.dataset\.description/);
  assert.match(client,/cleanProviderText\(service\.dataset\.avgTime\|\|'',true\)/);
  assert.match(client,/paragraph\.textContent=text/);
  assert.match(client,/descriptionToggle\?\.addEventListener\('click'/);
  assert.match(client,/setAttribute\('aria-expanded',String\(!expanded\)\)/);
  assert.match(client,/descriptionToggle\.textContent=expanded\?'Lihat Selengkapnya':'Ciutkan'/);
  assert.doesNotMatch(client,/description\.innerHTML|description\.reverse\(/);
  assert.match(css,/\.sprintpedia-order-description>\.sprintpedia-description-toggle\s*\{[^}]*width:calc\(100% \+ var\(--space-3\) \+ var\(--space-3\)\)[^}]*box-sizing:border-box/s);
  assert.match(css,/\.sprintpedia-order-limit-button\s*\{[^}]*border-radius:var\(--radius-md\)/s);
  assert.match(client,/minButton\?\.addEventListener\('click'/);
  assert.match(client,/maxButton\?\.addEventListener\('click'/);
});

test('Sprintpedia provider description cleaner strips malformed tags and collapses estimate whitespace',()=>{
  const client=require('node:fs').readFileSync('public/js/pages.js','utf8');
  const start=client.indexOf('function cleanProviderText(');
  assert.notEqual(start,-1);
  const open=client.indexOf('{',start);
  let depth=0;
  let end=-1;
  for(let index=open;index<client.length;index++){
    if(client[index]==='{')depth++;
    if(client[index]==='}'&&--depth===0){end=index+1;break;}
  }
  const cleaner=vm.runInNewContext(`(${client.slice(start,end)})`);
  assert.equal(cleaner('Target: Link Vt\nStart: 0-1Menit\nSpeed: 10JT/Hari'),
    'Target: Link Vt\nStart: 0-1Menit\nSpeed: 10JT/Hari');
  assert.equal(cleaner('Jumlah Pesan Rata-Rata: <b>4.030</br></b>Waktu Proses Rata-Rata 9 Menit 59 Detik',true),
    'Jumlah Pesan Rata-Rata: 4.030 Waktu Proses Rata-Rata 9 Menit 59 Detik');
  assert.doesNotMatch(cleaner('Info: <b>Aktif</b> /br>'),/<\/?b>|\/?br>/i);
});

test('catalog and order snapshots persist the verified supplier price unit',()=>{
  const migration=require('node:fs').readFileSync('database/migrations/057_sprintpedia_per_thousand_pricing.sql','utf8');
  const catalog=require('node:fs').readFileSync('src/repositories/sprintpedia-catalog.repository.js','utf8');
  const orders=require('node:fs').readFileSync('src/repositories/sprintpedia-orders.repository.js','utf8');
  assert.match(migration,/supplier_price_unit text NOT NULL DEFAULT 'per_1000'/);
  assert.match(migration,/supplier_price_unit_snapshot text NOT NULL DEFAULT 'per_1000'/);
  assert.match(catalog,/supplier_price_unit=excluded\.supplier_price_unit/);
  assert.match(orders,/supplier_price_unit_snapshot/);
});

test('new Sprintpedia orders snapshot markup percentage without recalculating legacy orders',()=>{
  const migration=require('node:fs').readFileSync('database/migrations/059_sprintpedia_markup_percentage_snapshot.sql','utf8');
  const orders=require('node:fs').readFileSync('src/repositories/sprintpedia-orders.repository.js','utf8');
  assert.match(migration,/ADD COLUMN IF NOT EXISTS markup_percent_snapshot smallint/);
  assert.match(migration,/markup_percent_snapshot IS NULL OR markup_percent_snapshot BETWEEN 0 AND 100/);
  assert.match(orders,/retail_price_snapshot,markup_percent_snapshot/);
  assert.match(orders,/input\.markupPercentageSnapshot\?\?null/);
});
