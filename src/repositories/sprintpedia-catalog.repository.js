const crypto=require('crypto');
const {query,withTransaction}=require('../config/database');

const PLATFORMS=[
  ['tiktok','TikTok','tiktok'],['instagram','Instagram','instagram'],
  ['facebook','Facebook','facebook'],['youtube','YouTube','youtube'],
  ['spotify','Spotify','spotify'],['telegram','Telegram','telegram'],
  ['shopee','Shopee','shopee'],['whatsapp','WhatsApp','whatsapp'],
  ['google','Google','search'],
  ['kick','Kick','play'],['roblox','Roblox','video-game'],
  ['twitch','Twitch','video-game'],['x','X / Twitter','share'],
  ['website','Website','link']
];
const EXCLUDED_PLATFORM_KEYS=[
  'sprintpedia-platform-gmail','sprintpedia-platform-linkedin','sprintpedia-platform-soundcloud',
  'sprintpedia-platform-threads','sprintpedia-platform-tokopedia'
];

function categoryKey(name){
  const slug=String(name).toLowerCase()
    .replace(/[^a-z0-9]+/g,'-')
    .replace(/^-|-$/g,'').slice(0,48)||'category';
  const digest=crypto.createHash('sha256').update(String(name)).digest('hex').slice(0,12);
  return `sprintpedia-${slug}-${digest}`;
}

async function replaceSnapshot(services){
  const serviceIds=services.map(service=>service.service_id);
  const rows=services.map(service=>({
    ...service,category_key:categoryKey(service.provider_category)
  }));
  const snapshot=JSON.stringify(rows);
  return withTransaction(async client=>{
    await client.query("select pg_advisory_xact_lock(hashtext('jyyrstore:sprintpedia_catalog:snapshot'))");
    for(const [key,name,icon] of PLATFORMS){
      await client.query(
        `insert into sprintpedia_display_categories(category_key,name,platform_key,icon_key,sort_order,is_active,is_platform)
         values($1,$2,$1,$3,$4,true,true) on conflict(category_key) do nothing`,
        [`sprintpedia-platform-${key}`,name,icon,PLATFORMS.findIndex(row=>row[0]===key)+1]
      );
    }
    await client.query(
      `insert into sprintpedia_display_categories(category_key,name,platform_key,icon_key,sort_order,is_active,is_platform)
       values('sprintpedia-unmapped','Belum Dipetakan',null,'category-management',1000,true,true)
       on conflict(category_key) do nothing`
    );
    await client.query(
      `insert into sprintpedia_display_categories(category_key,provider_category,platform_key,name,icon_key,sort_order,is_active,is_platform)
       select distinct on (incoming.category_key)
         incoming.category_key,incoming.provider_category,
         case when incoming.platform_key is null then 'sprintpedia-unmapped' else 'sprintpedia-platform-'||incoming.platform_key end,
         incoming.provider_category,'category-management',0,true,false
       from jsonb_to_recordset($1::jsonb) as incoming(category_key text,provider_category text,platform_key text)
       order by incoming.category_key
       on conflict(category_key) do update set
         provider_category=excluded.provider_category,
         platform_key=excluded.platform_key,
         updated_at=now()`,[snapshot]
    );
    await client.query(
      `insert into sprintpedia_catalog(service_id,provider_sort_order,provider_type,provider_category,provider_name,supplier_price,supplier_price_unit,minimum_quantity,maximum_quantity,description,cancel_eligible,refill_eligible,refill_days,avg_time,raw,is_active,synced_at)
       select service_id,provider_sort_order,provider_type,provider_category,provider_name,supplier_price,supplier_price_unit,minimum_quantity,maximum_quantity,description,cancel_eligible,refill_eligible,refill_days,avg_time,raw,true,now()
       from jsonb_to_recordset($1::jsonb) as incoming(
         service_id text,provider_sort_order integer,provider_type text,provider_category text,provider_name text,supplier_price bigint,supplier_price_unit text,
         minimum_quantity integer,maximum_quantity integer,description text,cancel_eligible boolean,refill_eligible boolean,
         refill_days integer,avg_time text,raw jsonb,category_key text,platform_key text
       ) on conflict(service_id) do update set
         provider_type=excluded.provider_type,provider_category=excluded.provider_category,
         provider_sort_order=excluded.provider_sort_order,provider_name=excluded.provider_name,
         supplier_price=excluded.supplier_price,supplier_price_unit=excluded.supplier_price_unit,
         minimum_quantity=excluded.minimum_quantity,maximum_quantity=excluded.maximum_quantity,
         description=excluded.description,cancel_eligible=excluded.cancel_eligible,
         refill_eligible=excluded.refill_eligible,refill_days=excluded.refill_days,
         avg_time=excluded.avg_time,raw=excluded.raw,is_active=true,synced_at=now(),updated_at=now()`,
      [snapshot]
    );
    await client.query(
      `insert into sprintpedia_display_products(category_key,platform_category_key,display_name,is_active)
       select distinct on (category_key) category_key,
         case when platform_key is null then 'sprintpedia-unmapped' else 'sprintpedia-platform-'||platform_key end,
         provider_category,platform_key is not null
       from jsonb_to_recordset($1::jsonb) as incoming(category_key text,provider_category text,platform_key text)
       order by category_key
       on conflict(category_key) do update set
         platform_category_key=excluded.platform_category_key,
         updated_at=now()`,[snapshot]
    );
    await client.query(
      `insert into sprintpedia_display_variants(service_id,category_key,display_name,retail_price,margin,is_active,is_orderable,margin_per_order)
       select service_id,category_key,provider_name,null,null,platform_key is not null,false,100
       from jsonb_to_recordset($1::jsonb) as incoming(service_id text,category_key text,provider_name text,platform_key text)
       on conflict(service_id) do nothing`,[snapshot]
    );
    const inactive=await client.query(
      `update sprintpedia_catalog set is_active=false,updated_at=now()
       where is_active=true and not(service_id=any($1::text[]))`,[serviceIds]
    );
    return {deactivatedCount:Number(inactive.rowCount||0)};
  });
}

async function publishMappedCatalog(){
  return withTransaction(async client=>{
    await client.query("select pg_advisory_xact_lock(hashtext('jyyrstore:sprintpedia_catalog:publish'))");
    const roots=PLATFORMS.map(([key])=>`sprintpedia-platform-${key}`);
    await client.query(
      `update sprintpedia_display_categories set is_active=true,updated_at=now()
       where category_key=any($1::text[])`,[roots]
    );
    const categories=await client.query(
      `update sprintpedia_display_categories set is_active=true,updated_at=now()
       where is_platform=false and platform_key=any($1::text[]) returning category_key`,[roots]
    );
    const products=await client.query(
      `update sprintpedia_display_products product set is_active=true,updated_at=now()
       where product.platform_category_key=any($1::text[])
         and exists(select 1 from sprintpedia_catalog source
                    where source.provider_category=(select provider_category from sprintpedia_display_categories category where category.category_key=product.category_key)
                      and source.is_active)
       returning category_key`,[roots]
    );
    const variants=await client.query(
      `update sprintpedia_display_variants variant set is_active=true,updated_at=now()
       where exists(select 1 from sprintpedia_catalog source
                    join sprintpedia_display_categories category on category.provider_category=source.provider_category
                    join sprintpedia_display_products product on product.category_key=variant.category_key
                    where source.service_id=variant.service_id and source.is_active
                      and category.platform_key=any($1::text[])
                      and product.platform_category_key=any($1::text[]))
       returning service_id`,[roots]
    );
    return {
      categories:Number(categories.rowCount||0),
      products:Number(products.rowCount||0),
      variants:Number(variants.rowCount||0)
    };
  });
}

async function listCatalog({includeInactive=false}={}){
  const result=await query(
    `select c.*,d.category_key,d.display_name,d.retail_price,d.margin,d.sort_order variant_sort_order,d.is_active display_active,
            p.display_name product_display_name,p.cover_path,p.sort_order product_sort_order,p.is_active product_active,
            category.name category_display_name,category.platform_key
     from sprintpedia_catalog c
     join sprintpedia_display_variants d on d.service_id=c.service_id
     join sprintpedia_display_products p on p.category_key=d.category_key
     join sprintpedia_display_categories category on category.category_key=d.category_key
     where ($1::boolean or (c.is_active and d.is_active and p.is_active and category.is_active))
     order by category.platform_key,category.sort_order,p.sort_order,d.sort_order,c.service_id`,
    [includeInactive===true]
  );
  return result.rows;
}

async function findOrderableService(serviceId){
  const result=await query(
    `select source.service_id,source.provider_type,source.provider_name,source.supplier_price,
       source.supplier_price_unit,source.minimum_quantity,source.maximum_quantity,source.is_active source_active,
       variant.display_name,variant.margin_per_order,variant.retail_price,variant.is_active variant_active,
       variant.is_orderable,product.is_active product_active,category.is_active category_active,
       platform.is_active platform_active,platform.platform_key
     from sprintpedia_catalog source
     join sprintpedia_display_variants variant on variant.service_id=source.service_id
     join sprintpedia_display_products product on product.category_key=variant.category_key
     join sprintpedia_display_categories category on category.category_key=product.category_key
     join sprintpedia_display_categories platform on platform.category_key=product.platform_category_key
     where source.service_id=$1 and platform.category_key<>all($2::text[]) limit 1`,
    [String(serviceId||''),EXCLUDED_PLATFORM_KEYS]
  );
  return result.rows[0]||null;
}

async function findVisibleService(serviceId){
  const result=await query(
    `select source.service_id,source.provider_type,source.provider_name,source.supplier_price,
       source.supplier_price_unit,source.minimum_quantity,source.maximum_quantity,source.is_active source_active,
       variant.display_name,variant.is_active variant_active,product.is_active product_active,
       category.is_active category_active,platform.is_active platform_active
     from sprintpedia_catalog source
     join sprintpedia_display_variants variant on variant.service_id=source.service_id
     join sprintpedia_display_products product on product.category_key=variant.category_key
     join sprintpedia_display_categories category on category.category_key=product.category_key
     join sprintpedia_display_categories platform on platform.category_key=product.platform_category_key
     where source.service_id=$1 and platform.category_key<>all($2::text[]) limit 1`,
    [String(serviceId||''),EXCLUDED_PLATFORM_KEYS]
  );
  return result.rows[0]||null;
}

async function listPlatformCategories({includeInactive=true}={}){
  const result=await query(
    `select category_key,provider_category,platform_key,name,icon_key,sort_order,is_active,is_platform
     from sprintpedia_display_categories
     where category_key<>all($2::text[])
       and coalesce(platform_key,'')<>all($2::text[])
       and ($1::boolean or is_active=true)
     order by is_platform desc,sort_order,name`,[includeInactive===true,EXCLUDED_PLATFORM_KEYS]
  );
  return result.rows;
}

async function listOwnerProducts({search='',limit=50,offset=0}={}){
  const term=String(search||'').trim();
  const safeLimit=Math.max(1,Math.min(100,Number(limit)||50));
  const safeOffset=Math.max(0,Math.min(1000000,Number(offset)||0));
  const result=await query(
    `select product.category_key,product.display_name,product.cover_path,product.sort_order,
            product.is_active,category.provider_category,category.platform_key,
            category.name category_name,platform.name platform_name,
            count(source.service_id)::integer variant_count,
            count(source.service_id) filter(where variant.is_active)::integer active_variant_count,
            count(source.service_id) filter(where variant.is_orderable)::integer orderable_variant_count,
            min(source.supplier_price) filter(where variant.is_orderable) minimum_supplier_price_per_thousand
     from sprintpedia_display_products product
     join sprintpedia_display_categories category on category.category_key=product.category_key
     join sprintpedia_display_categories platform on platform.category_key=product.platform_category_key
     left join sprintpedia_catalog source on source.provider_category=category.provider_category
     left join sprintpedia_display_variants variant on variant.service_id=source.service_id
     where product.platform_category_key<>all($4::text[])
       and ($1='' or product.display_name ilike '%'||$1||'%' or category.provider_category ilike '%'||$1||'%')
     group by product.category_key,category.category_key,platform.category_key
     order by platform.sort_order,category.sort_order,product.sort_order,product.display_name
     limit $2 offset $3`,[term,safeLimit,safeOffset,EXCLUDED_PLATFORM_KEYS]
  );
  return result.rows;
}

async function countOwnerProducts({search=''}={}){
  const result=await query(
    `select count(*)::integer count from sprintpedia_display_products product
     join sprintpedia_display_categories category on category.category_key=product.category_key
     where product.platform_category_key<>all($2::text[])
       and ($1='' or product.display_name ilike '%'||$1||'%' or category.provider_category ilike '%'||$1||'%')`,
    [String(search||'').trim(),EXCLUDED_PLATFORM_KEYS]
  );
  return Number(result.rows[0]?.count||0);
}

async function findOwnerProduct(categoryKey){
  const result=await query(
    `select product.category_key,product.display_name,product.cover_path,product.sort_order product_sort_order,
            product.is_active product_active,product.platform_category_key,
            category.provider_category,category.name category_name,category.platform_key,
            source.service_id,source.provider_name,source.supplier_price,source.supplier_price_unit,source.minimum_quantity,source.maximum_quantity,
            source.description,source.refill_eligible,source.refill_days,source.cancel_eligible,source.avg_time,source.is_active source_active,
            variant.display_name variant_display_name,variant.retail_price,variant.margin,variant.margin_per_order,variant.is_orderable,variant.sort_order variant_sort_order,
            variant.icon_path,variant.is_active variant_active,category.is_active category_active,platform.is_active platform_active
     from sprintpedia_display_products product
     join sprintpedia_display_categories category on category.category_key=product.category_key
     join sprintpedia_display_categories platform on platform.category_key=product.platform_category_key
     join sprintpedia_catalog source on source.provider_category=category.provider_category
     join sprintpedia_display_variants variant on variant.service_id=source.service_id
     where product.category_key=$1 and product.platform_category_key<>all($2::text[])
     order by variant.sort_order,source.service_id`,[categoryKey,EXCLUDED_PLATFORM_KEYS]
  );
  if(!result.rows.length)return null;
  const first=result.rows[0];
  return {
    category_key:first.category_key,provider_category:first.provider_category,
    display_name:first.display_name,cover_path:first.cover_path,
    sort_order:first.product_sort_order,is_active:first.product_active,
    platform_category_key:first.platform_category_key,
    platform_key:first.platform_key,category_name:first.category_name,
    category_active:first.category_active===true,platform_active:first.platform_active===true,
    variants:result.rows.map(row=>({
      service_id:row.service_id,provider_name:row.provider_name,supplier_price:Number(row.supplier_price),supplier_price_unit:row.supplier_price_unit,
      minimum_quantity:row.minimum_quantity,maximum_quantity:row.maximum_quantity,
      description:row.description,refill_eligible:row.refill_eligible,
      refill_days:row.refill_days,cancel_eligible:row.cancel_eligible,avg_time:row.avg_time,
      source_active:row.source_active,display_name:row.variant_display_name,
      retail_price:row.retail_price===null?null:Number(row.retail_price),
      margin:row.margin===null?null:Number(row.margin),sort_order:row.variant_sort_order,
      icon_path:row.icon_path,is_active:row.variant_active,
      is_orderable:row.is_orderable===true,margin_per_order:Number(row.margin_per_order||0)
    }))
  };
}

function configError(code,message,status=400){
  return Object.assign(new Error(message),{code,status,expose:true});
}

async function saveOwnerProduct(categoryKey,input={}){
  if(!/^[a-z0-9-]{1,80}$/.test(String(categoryKey||'')))throw configError('SPRINTPEDIA_CATEGORY_INVALID','Kategori provider tidak valid.');
  const displayName=String(input.displayName||'').trim();
  const variants=input.variants;
  if(displayName.length<2||displayName.length>160||!Array.isArray(variants)||!variants.length||variants.length>1000){
    throw configError('SPRINTPEDIA_DISPLAY_INVALID','Pengaturan katalog tidak valid.');
  }
  return withTransaction(async client=>{
    const product=(await client.query(
      'select * from sprintpedia_display_products where category_key=$1 for update',[categoryKey]
    )).rows[0];
    if(!product)throw configError('SPRINTPEDIA_PRODUCT_NOT_FOUND','Kelompok layanan tidak ditemukan.',404);
    const sources=(await client.query(
      `select source.service_id
       from sprintpedia_catalog source join sprintpedia_display_variants variant on variant.service_id=source.service_id
       where source.provider_category=(select provider_category from sprintpedia_display_categories where category_key=$1)
       order by source.service_id for update of variant`,[categoryKey]
    )).rows;
    const sourceById=new Map(sources.map(row=>[row.service_id,row]));
    const seen=new Set();
    for(const item of variants){
      const id=String(item?.serviceId||item?.variantId||'');
      const source=sourceById.get(id);
      if(!source||seen.has(id)||!Number.isSafeInteger(Number(item.sortOrder))||Number(item.sortOrder)<0){
        throw configError('SPRINTPEDIA_VARIANT_CONFIG_INVALID','Urutan atau identitas varian tidak valid.');
      }
      seen.add(id);
    }
    if(seen.size!==sourceById.size)throw configError('SPRINTPEDIA_VARIANT_CONFIG_INCOMPLETE','Semua varian harus disertakan saat menyimpan.');
    await client.query(
      `update sprintpedia_display_products set display_name=$2,sort_order=$3,is_active=$4,updated_at=now() where category_key=$1`,
      [categoryKey,displayName,Number(input.sortOrder),input.isActive===true]
    );
    for(const item of variants){
      const id=String(item.serviceId||item.variantId);
      const source=sourceById.get(id);
      await client.query(
        `update sprintpedia_display_variants set display_name=$2,retail_price=null,sort_order=$3,is_active=$4,updated_at=now()
         where service_id=$1`,[id,String(item.displayName||'').trim()||source.service_id,Number(item.sortOrder),item.isActive===true||item.isVisible===true]
      );
    }
    return {categoryKey,displayName,isActive:input.isActive===true,variantCount:variants.length};
  });
}

async function updateDisplayCategory(categoryKey,input={}){
  const platformKey=String(input.platformKey||'');
  return withTransaction(async client=>{
    const result=await client.query(
      `update sprintpedia_display_categories set name=$2,icon_key=$3,sort_order=$4,is_active=$5,
         platform_key=case when is_platform then platform_key else $6 end,updated_at=now()
       where category_key=$1 and category_key<>all($7::text[])
         and coalesce(platform_key,'')<>all($7::text[])
         and (is_platform or $6 in (
         'sprintpedia-platform-tiktok','sprintpedia-platform-instagram','sprintpedia-platform-facebook',
         'sprintpedia-platform-youtube','sprintpedia-platform-spotify','sprintpedia-platform-telegram',
         'sprintpedia-platform-shopee','sprintpedia-platform-whatsapp','sprintpedia-platform-google',
         'sprintpedia-platform-kick',
         'sprintpedia-platform-roblox','sprintpedia-platform-twitch','sprintpedia-platform-x',
         'sprintpedia-platform-website','sprintpedia-unmapped')) returning *`,
      [categoryKey,String(input.name||'').trim(),input.iconKey||null,Number(input.sortOrder),input.isActive===true,platformKey,EXCLUDED_PLATFORM_KEYS]
    );
    if(!result.rowCount)throw configError('SPRINTPEDIA_CATEGORY_NOT_FOUND','Kategori atau platform tidak valid.',404);
    if(!result.rows[0].is_platform){
      await client.query('update sprintpedia_display_products set platform_category_key=$2,updated_at=now() where category_key=$1',[categoryKey,platformKey]);
    }
    return result.rows[0];
  });
}

async function updateMediaPath(categoryKey,{contentType,variantId,path}={}){
  return withTransaction(async client=>{
    if(contentType==='THUMBNAIL'){
      const current=(await client.query(
        'select cover_path from sprintpedia_display_products where category_key=$1 for update',[categoryKey]
      )).rows[0];
      if(!current)throw configError('SPRINTPEDIA_PRODUCT_NOT_FOUND','Kelompok layanan tidak ditemukan.',404);
      await client.query(
        `update sprintpedia_display_products set cover_path=$2,updated_at=now()
         where category_key=$1`,[categoryKey,path]
      );
      return {previousPath:current.cover_path};
    }
    const current=(await client.query(
      'select icon_path from sprintpedia_display_variants where service_id=$1 and category_key=$2 for update',
      [String(variantId||''),categoryKey]
    )).rows[0];
    if(!current)throw configError('SPRINTPEDIA_VARIANT_NOT_FOUND','Varian layanan tidak ditemukan.',404);
    await client.query(
      `update sprintpedia_display_variants set icon_path=$3,updated_at=now()
       where service_id=$1 and category_key=$2`,
      [String(variantId||''),categoryKey,path]
    );
    return {previousPath:current.icon_path};
  });
}

async function isMediaReferenced(path){
  const result=await query(
    `select exists(select 1 from sprintpedia_display_products where cover_path=$1)
       or exists(select 1 from sprintpedia_display_variants where icon_path=$1) referenced`,[path]
  );
  return result.rows[0]?.referenced===true;
}

async function listVisibleCatalog({orderabilityEnabled=false,preserveProviderOrder=false}={}){
  const orderBy=preserveProviderOrder
    ?'platform.sort_order,source.provider_sort_order'
    :'platform.sort_order,category.sort_order,product.sort_order,variant.sort_order,source.service_id';
  const result=await query(
    `select platform.category_key platform_key,platform.name platform_name,platform.icon_key platform_icon_key,platform.sort_order platform_sort_order,
       category.category_key,category.name category_name,category.icon_key category_icon_key,category.sort_order category_sort_order,
       product.display_name product_name,product.cover_path,product.sort_order product_sort_order,
       source.service_id,source.provider_sort_order,source.provider_category,source.provider_name,source.provider_type,source.supplier_price,source.supplier_price_unit,source.minimum_quantity,source.maximum_quantity,
       source.description,source.refill_eligible,source.refill_days,source.cancel_eligible,source.avg_time,
       variant.display_name variant_name,variant.retail_price,variant.margin_per_order,variant.is_orderable,
       ($1::boolean and variant.is_orderable) orderable,
       variant.icon_path,variant.sort_order variant_sort_order
     from sprintpedia_display_categories platform
     join sprintpedia_display_products product on product.platform_category_key=platform.category_key
     join sprintpedia_display_categories category on category.category_key=product.category_key
     join sprintpedia_catalog source on source.provider_category=category.provider_category
     join sprintpedia_display_variants variant on variant.service_id=source.service_id
     where platform.is_platform and platform.category_key<>'sprintpedia-unmapped'
       and platform.category_key<>all($2::text[])
       and platform.is_active and category.is_active and product.is_active and source.is_active and variant.is_active
     order by ${orderBy}`,
    [orderabilityEnabled===true,EXCLUDED_PLATFORM_KEYS]
  );
  return result.rows;
}

async function listPublicCatalog({orderabilityEnabled=false}={}){
  const result=await query(
    `select platform.category_key platform_key,platform.name platform_name,platform.icon_key platform_icon_key,platform.sort_order platform_sort_order,
       category.category_key,category.name category_name,category.icon_key category_icon_key,category.sort_order category_sort_order,
       product.display_name product_name,product.cover_path,product.sort_order product_sort_order,
       source.service_id,source.provider_name,source.supplier_price,source.supplier_price_unit,source.minimum_quantity,source.maximum_quantity,
       source.description,source.refill_eligible,source.refill_days,source.cancel_eligible,source.avg_time,
       variant.display_name variant_name,variant.retail_price,variant.icon_path,variant.sort_order variant_sort_order
     from sprintpedia_display_categories platform
     join sprintpedia_display_products product on product.platform_category_key=platform.category_key
     join sprintpedia_display_categories category on category.category_key=product.category_key
     join sprintpedia_catalog source on source.provider_category=category.provider_category
     join sprintpedia_display_variants variant on variant.service_id=source.service_id
     where platform.is_platform and platform.category_key<>'sprintpedia-unmapped'
       and platform.category_key<>all($2::text[])
       and platform.is_active and category.is_active and product.is_active and source.is_active and variant.is_active
       and $1::boolean and variant.is_orderable
     order by platform.sort_order,category.sort_order,product.sort_order,variant.sort_order,source.service_id`,
    [orderabilityEnabled===true,EXCLUDED_PLATFORM_KEYS]
  );
  return result.rows;
}

function validLeaseToken(value){
  return typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

async function claimSync({leaseToken,leaseMinutes=15}={}){
  if(!validLeaseToken(leaseToken))throw new TypeError('Sprintpedia sync lease token tidak valid.');
  const duration=Math.max(1,Math.min(30,Number.isSafeInteger(Number(leaseMinutes))?Number(leaseMinutes):15));
  return withTransaction(async client=>{
    await client.query("select pg_advisory_xact_lock(hashtext('jyyrstore:sprintpedia_catalog:sync_state'))");
    await client.query('insert into sprintpedia_catalog_sync_state(id) values(1) on conflict(id) do nothing');
    const result=await client.query(
      `update sprintpedia_catalog_sync_state set lease_token=$1::uuid,
       lease_expires_at=now()+($2::int*interval '1 minute'),updated_at=now()
       where id=1 and next_sync_at<=now() and (lease_expires_at is null or lease_expires_at<=now()) returning id`,
      [leaseToken,duration]
    );
    return {acquired:result.rowCount===1};
  });
}

async function completeSync({leaseToken,intervalMinutes=360}={}){
  if(!validLeaseToken(leaseToken))throw new TypeError('Sprintpedia sync lease token tidak valid.');
  const interval=Math.max(60,Math.min(10080,Number.isSafeInteger(Number(intervalMinutes))?Number(intervalMinutes):360));
  const result=await query(
    `update sprintpedia_catalog_sync_state set last_synced_at=now(),next_sync_at=now()+($2::int*interval '1 minute'),
     lease_token=null,lease_expires_at=null,last_error_code=null,last_error_at=null,updated_at=now()
     where id=1 and lease_token=$1::uuid and lease_expires_at>now() returning id`,[leaseToken,interval]
  );
  if(result.rowCount!==1)throw Object.assign(new Error('Sprintpedia sync lease sudah tidak berlaku.'),{code:'SPRINTPEDIA_SYNC_LEASE_LOST'});
}

async function failSync({leaseToken,errorCode,retryMinutes=15}={}){
  if(!validLeaseToken(leaseToken))throw new TypeError('Sprintpedia sync lease token tidak valid.');
  const safeCode=/^[A-Z0-9_]{1,64}$/.test(String(errorCode||''))?String(errorCode):'SPRINTPEDIA_SYNC_FAILED';
  await query(
    `update sprintpedia_catalog_sync_state set next_sync_at=now()+($2::int*interval '1 minute'),
     lease_token=null,lease_expires_at=null,last_error_code=$3,last_error_at=now(),updated_at=now()
     where id=1 and lease_token=$1::uuid`,[leaseToken,Math.max(1,Math.min(60,Number(retryMinutes)||15)),safeCode]
  );
}

async function getSyncState(){
  return (await query(
    `select last_synced_at,next_sync_at,last_error_code,last_error_at
     from sprintpedia_catalog_sync_state where id=1`
  )).rows[0]||null;
}

module.exports={categoryKey,replaceSnapshot,publishMappedCatalog,listCatalog,findOrderableService,findVisibleService,listPlatformCategories,listOwnerProducts,countOwnerProducts,findOwnerProduct,saveOwnerProduct,updateDisplayCategory,updateMediaPath,isMediaReferenced,listVisibleCatalog,listPublicCatalog,claimSync,completeSync,failSync,getSyncState};
