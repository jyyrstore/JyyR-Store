const crypto = require('crypto');
const { loadEnv } = require('../config/env');
const { query } = require('../config/database');
const storage = require('../config/storage');
const { log } = require('../config/logging');

function safeEqual(a, b) {
  const left = Buffer.from(String(a || ''));
  const right = Buffer.from(String(b || ''));
  return left.length > 0 && left.length === right.length && crypto.timingSafeEqual(left, right);
}

function requireCronSecret(req, res, next) {
  const env=loadEnv();
  const secrets=[env.CRON_SECRET,env.DB_CRON_SECRET]
    .map(value=>String(value||''))
    .filter(Boolean);
  if (!secrets.length) {
    return res.status(503).json({
      success: false,
      error: { code: 'CRON_SECRET_NOT_CONFIGURED', message: 'Cron endpoint is not configured.' }
    });
  }

  const authorization = String(req.get('authorization') || '');
  const bearer = authorization.startsWith('Bearer ')
    ? authorization.slice(7).trim()
    : '';
  const supplied = bearer || String(req.get('x-cron-secret') || '');

  if (!secrets.some(secret=>safeEqual(supplied,secret))) {
    return res.status(401).json({
      success: false,
      error: { code: 'CRON_UNAUTHORIZED', message: 'Cron authorization is invalid.' }
    });
  }

  return next();
}

async function sprintpediaWalletTimeouts(req,res){
  const repository=require('../repositories/sprintpedia-orders.repository');
  const staleRecovery=await require('../services/sprintpedia/order.service')
    .recoverStaleSupplierSubmissions({repository,limit:25});
  const env=loadEnv();
  let reconciliation={state:'provider_not_configured'};
  if(env.SPRINTPEDIA_SECRET_KEY&&env.SPRINTPEDIA_API_KEY&&env.SPRINTPEDIA_REQUEST_CONTENT_TYPE){
    const provider=require('../services/sprintpedia/sprintpedia.service').createSprintpediaClient({
      secretKey:env.SPRINTPEDIA_SECRET_KEY,apiKey:env.SPRINTPEDIA_API_KEY,
      contentType:env.SPRINTPEDIA_REQUEST_CONTENT_TYPE,
      orderRequestVerified:env.SPRINTPEDIA_ORDER_REQUEST_VERIFIED,
      orderChargeVerified:env.SPRINTPEDIA_ORDER_CHARGE_VERIFIED,
      orderSubmissionEnabled:env.SPRINTPEDIA_ORDER_SUBMISSION_ENABLED
    });
    reconciliation=await require('../services/sprintpedia/order.service')
      .reconcilePaidPendingBalanceOrders({repository,provider,limit:25});
  }
  return res.json({success:true,sprintpediaStaleRecovery:staleRecovery,
    sprintpediaPendingBalance:reconciliation,requestId:req.id});
}

async function sprintpediaBalanceSync(req,res){
  const env=loadEnv();
  const provider=require('../services/sprintpedia/sprintpedia.service').createSprintpediaClient({
    secretKey:env.SPRINTPEDIA_SECRET_KEY,
    apiKey:env.SPRINTPEDIA_API_KEY,
    contentType:env.SPRINTPEDIA_REQUEST_CONTENT_TYPE,
    orderRequestVerified:env.SPRINTPEDIA_ORDER_REQUEST_VERIFIED,
    orderChargeVerified:env.SPRINTPEDIA_ORDER_CHARGE_VERIFIED,
    orderSubmissionEnabled:env.SPRINTPEDIA_ORDER_SUBMISSION_ENABLED
  });
  const result=await require('../services/sprintpedia/financial-reconciliation.service')
    .syncSprintpediaSupplierBalance({
      provider,
      repository:require('../repositories/sprintpedia-financial.repository')
    });
  if(result.synced)log('info','sprintpedia_balance_auto_synced',{observedChange:result.observedChange});
  return res.json({success:true,sprintpediaBalanceSync:result,requestId:req.id});
}

async function paymentExpiration(req,res){
  let paymentReconciliation={scanned:0,transitioned:0,stillPending:0,errors:0};
  try{
    paymentReconciliation=await require('../services/payment/payment.service')
      .reconcilePendingBuatQris({limit:50});
  }catch(error){
    log('warn','payment_status_reconciliation_failed',{
      code:String(error?.code||'PAYMENT_STATUS_RECONCILIATION_FAILED').slice(0,64)
    });
    paymentReconciliation.errors=1;
  }
  const result=await require('../jobs/payment-expiration.job').run({limit:100});
  return res.json({success:true,paymentReconciliation,paymentExpiration:result,requestId:req.id});
}


const PRODUCT_UPLOAD_GRACE_MS=6*60*60*1000;
const PRODUCT_FOLDER_PAGE_SIZE=1000;
const PRODUCT_FILE_PAGE_SIZE=1000;
const MAX_ORPHAN_REMOVALS_PER_RUN=50;

const PRODUCT_FOLDER_RE=/^[0-9a-f-]{36}$/i;

const PRODUCT_FILE_RE=
  /^[0-9a-f-]{36}\.(jpg|jpeg|png|webp|mp4|webm|mov|mp3|wav|ogg|m4a|zip|pdf)$/i;

async function cleanupProductUploadOrphans(){
  const env=loadEnv();

  const [
    contentRefs,
    thumbnailRefs,
    variantIconRefs
  ]=await Promise.all([
    query(
      `select storage_path
       from product_contents
       where storage_path is not null`
    ),
    query(
      `select thumbnail_path
       from products
       where thumbnail_path is not null`
    ),
    query(
      `select icon_path
       from product_variants
       where icon_path is not null
         and (
           is_active=true
           or exists (
             select 1
             from order_items oi
             where oi.variant_id=product_variants.id
           )
         )`
    )
  ]);

  const privateRefs=new Set(
    contentRefs.rows
      .map(row=>String(row.storage_path||''))
      .filter(
        path=>
          Boolean(path) &&
          !path.startsWith('public-assets/')
      )
  );

  const publicRefs=new Set([
    ...thumbnailRefs.rows
      .map(row=>String(row.thumbnail_path||''))
      .filter(Boolean),

    ...variantIconRefs.rows
      .map(row=>String(row.icon_path||''))
      .filter(Boolean),

    ...contentRefs.rows
      .map(row=>String(row.storage_path||''))
      .filter(
        path=>
          path.startsWith('public-assets/')
      )
      .map(
        path=>
          path.replace(/^public-assets\//,'')
      )
      .filter(Boolean)
  ]);

  const cutoff=
    Date.now()-PRODUCT_UPLOAD_GRACE_MS;

  let scanned=0;
  let removed=0;
  let skipped=0;

  async function cleanupBucket(bucket,refs){
    let folderOffset=0;

    while(
      removed<
      MAX_ORPHAN_REMOVALS_PER_RUN
    ){
      const folders=
        await storage.listObjects(
          bucket,
          'products',
          {
            limit:PRODUCT_FOLDER_PAGE_SIZE,
            offset:folderOffset,
            sortBy:{
              column:'name',
              order:'asc'
            }
          }
        );

      if(!folders.length)break;

      const productFolders=
        folders.filter(
          item=>
            item &&
            item.id===null &&
            PRODUCT_FOLDER_RE.test(
              String(item.name||'')
            )
        );

      for(const folder of productFolders){
        if(
          removed>=
          MAX_ORPHAN_REMOVALS_PER_RUN
        )break;

        const folderName=
          String(folder.name);

        let fileOffset=0;

        while(
          removed<
          MAX_ORPHAN_REMOVALS_PER_RUN
        ){
          const files=
            await storage.listObjects(
              bucket,
              `products/${folderName}`,
              {
                limit:PRODUCT_FILE_PAGE_SIZE,
                offset:fileOffset,
                sortBy:{
                  column:'created_at',
                  order:'asc'
                }
              }
            );

          if(!files.length)break;

          const candidates=[];

          for(const file of files){
            if(!file || file.id===null){
              continue;
            }

            const name=
              String(file.name||'');

            if(!PRODUCT_FILE_RE.test(name)){
              skipped++;
              continue;
            }

            const objectPath=
              `products/${folderName}/${name}`;

            scanned++;

            if(refs.has(objectPath)){
              continue;
            }

            const createdAt=
              Date.parse(
                String(
                  file.created_at||
                  file.updated_at||
                  ''
                )
              );

            if(
              !Number.isFinite(createdAt) ||
              createdAt>cutoff
            ){
              skipped++;
              continue;
            }

            candidates.push(objectPath);

            if(
              candidates.length>=
              MAX_ORPHAN_REMOVALS_PER_RUN-removed
            ){
              break;
            }
          }

          let removedFromPage=0;

          for(const objectPath of candidates){
            try{
              await storage.remove(
                bucket,
                objectPath
              );

              removed++;
              removedFromPage++;
            }catch(error){
              log(
                'warn',
                'product_orphan_cleanup_failed',
                {
                  bucket,
                  path:objectPath,
                  message:
                    error?.message||
                    String(error)
                }
              );
            }

            if(
              removed>=
              MAX_ORPHAN_REMOVALS_PER_RUN
            ){
              break;
            }
          }

          if(
            removed>=
            MAX_ORPHAN_REMOVALS_PER_RUN
          ){
            break;
          }

          /*
           * Deleting files changes the next page's offset.
           * Restart from offset 0 after any successful deletion
           * so no object can be skipped.
           */
          if(removedFromPage>0){
            fileOffset=0;
            continue;
          }

          if(
            files.length<
            PRODUCT_FILE_PAGE_SIZE
          ){
            break;
          }

          fileOffset+=files.length;
        }
      }

      if(
        folders.length<
        PRODUCT_FOLDER_PAGE_SIZE
      ){
        break;
      }

      folderOffset+=folders.length;
    }
  }

  await cleanupBucket(
    env.PRIVATE_PRODUCT_BUCKET,
    privateRefs
  );

  if(
    removed<
    MAX_ORPHAN_REMOVALS_PER_RUN
  ){
    await cleanupBucket(
      env.PUBLIC_ASSET_BUCKET,
      publicRefs
    );
  }

  return {
    scanned,
    removed,
    skipped,
    graceHours:6,
    maxRemovalsPerRun:
      MAX_ORPHAN_REMOVALS_PER_RUN
  };
}

async function expire(req, res) {
  const depositExpiration = require('../jobs/deposit-expiration.job');

  const paymentService = require('../services/payment/payment.service');
  let paymentReconciliation = {
    scanned: 0,
    transitioned: 0,
    stillPending: 0,
    errors: 0
  };

  try {
    paymentReconciliation =
      await paymentService.reconcilePendingBuatQris({limit: 50});
  } catch (error) {
    log('warn', 'payment_status_reconciliation_failed', {
      message: String(error?.message || error).slice(0, 180)
    });
    paymentReconciliation.errors = 1;
  }

  let depositReconciliation={
    scanned:0,
    credited:0,
    stillPending:0,
    errors:0
  };

  try{
    depositReconciliation=
      await paymentService.reconcilePaidDeposits({limit:50});
  }catch(error){
    log('warn','paid_deposit_reconciliation_failed',{
      message:String(error?.message||error).slice(0,180)
    });
    depositReconciliation.errors=1;
  }

  const [payments, deposits] = await Promise.all([
    Promise.resolve({delegatedTo:'/api/cron/payment-expiration'}),
    depositExpiration.run()
  ]);

  let productUploads={
    scanned:0,
    removed:0,
    skipped:0,
    graceHours:6,
    maxRemovalsPerRun:MAX_ORPHAN_REMOVALS_PER_RUN
  };

  try{
    productUploads=
      await cleanupProductUploadOrphans();
  }catch(error){
    log(
      'warn',
      'product_orphan_cleanup_unavailable',
      {
        message:
          error?.message||
          String(error)
      }
    );
  }

  let dwigitalOrders={
    scanned:0,
    submitted:0,
    updated:0,
    stillPending:0,
    errors:0
  };

  try{
    dwigitalOrders=await require('../services/dwigital/purchase.service')
      .createDwigitalPurchaseService()
      .reconcilePending({limit:25});
  }catch(error){
    log('warn','dwigital_order_reconciliation_failed',{
      code:String(error?.code||'DWIGITAL_RECONCILIATION_FAILED').slice(0,96)
    });
    dwigitalOrders.errors=1;
  }

  let dwigitalCatalog;

  try{
    const {runDwigitalCatalogSync}=require('../jobs/dwigital-catalog-sync.job');
    dwigitalCatalog=await runDwigitalCatalogSync();
  }catch(error){
    log('warn','dwigital_catalog_sync_failed',{
      code:String(error?.code||'DWIGITAL_SYNC_FAILED').slice(0,64)
    });
    dwigitalCatalog={status:'failed'};
  }

  let sprintpediaCatalog;

  try{
    const {runSprintpediaCatalogSync}=require('../jobs/sprintpedia-catalog-sync.job');
    sprintpediaCatalog=await runSprintpediaCatalogSync();
  }catch(error){
    log('warn','sprintpedia_catalog_sync_failed',{
      code:String(error?.code||'SPRINTPEDIA_SYNC_FAILED').slice(0,64)
    });
    sprintpediaCatalog={status:'failed'};
  }

  let sprintpediaOrders={scanned:0,updated:0,unknown:0,errors:0,
    staleRecovery:{scanned:0,ambiguous:0,requeuedBeforeSubmission:0},
    submission:{scanned:0,submitted:0,deferred:0}};
  try{
    const env=loadEnv();
    if(env.SPRINTPEDIA_SECRET_KEY&&env.SPRINTPEDIA_API_KEY&&env.SPRINTPEDIA_REQUEST_CONTENT_TYPE){
      const {createSprintpediaClient}=require('../services/sprintpedia/sprintpedia.service');
      const orderService=require('../services/sprintpedia/order.service');
      const repository=require('../repositories/sprintpedia-orders.repository');
      const provider=createSprintpediaClient({
          secretKey:env.SPRINTPEDIA_SECRET_KEY,
          apiKey:env.SPRINTPEDIA_API_KEY,
          contentType:env.SPRINTPEDIA_REQUEST_CONTENT_TYPE,
          orderRequestVerified:env.SPRINTPEDIA_ORDER_REQUEST_VERIFIED,
          orderChargeVerified:env.SPRINTPEDIA_ORDER_CHARGE_VERIFIED,
          orderSubmissionEnabled:env.SPRINTPEDIA_ORDER_SUBMISSION_ENABLED
      });
      const stages={
        staleRecovery:()=>orderService.recoverStaleSupplierSubmissions({repository,limit:25}),
        statuses:()=>orderService.pollSupplierStatuses({repository,provider,limit:100}),
        submission:()=>orderService.reconcilePaidSupplierOrders({repository,provider,limit:25})
      };
      for(const [stage,run] of Object.entries(stages)){
        try{
          const result=await run();
          if(stage==='statuses')sprintpediaOrders={...sprintpediaOrders,...result};
          else sprintpediaOrders[stage]=result;
        }catch(error){
          sprintpediaOrders.errors++;
          log('warn',`sprintpedia_${stage}_failed`,{
            code:String(error?.code||`SPRINTPEDIA_${stage.toUpperCase()}_FAILED`).slice(0,96)
          });
        }
      }
    }
  }catch(error){
    log('warn','sprintpedia_status_poll_failed',{
      code:String(error?.code||'SPRINTPEDIA_STATUS_POLL_FAILED').slice(0,96)
    });
    sprintpediaOrders.errors=1;
  }

  return res.json({
    success: true,
    paymentReconciliation,
    depositReconciliation,
    payments,
    deposits,
    productUploads,
    dwigitalCatalog,
    sprintpediaCatalog,
    sprintpediaOrders,
    dwigitalOrders,
    requestId: req.id
  });
}

module.exports = { requireCronSecret, expire, paymentExpiration, sprintpediaWalletTimeouts, sprintpediaBalanceSync };
