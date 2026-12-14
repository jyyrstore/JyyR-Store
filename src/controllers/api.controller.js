const { ok }=require('../utils/response');
const auth=require('../services/auth/auth.service');
const product=require('../services/product/product.service');
const cart=require('../services/cart/cart.service');
const orders=require('../services/order/order.service');
const payment=require('../services/payment/payment.service');
const deposit=require('../services/deposit/deposit.service');
const wallet=require('../services/wallet/wallet.service');
const delivery=require('../services/delivery/delivery.service');
const profile=require('../services/profile/profile.service');
const tickets=require('../services/support/ticket.service');
const notifications=require('../services/notification/notification.service');
const services=require('../services/service/service.service');
const messages=require('../services/support/message.service');
const rolesRepo=require('../repositories/roles.repository');
const loginHistory=require('../repositories/login-history.repository');
const search=require('../services/search/search.service');
const analytics=require('../services/analytics/analytics.service');
const settings=require('../services/settings/settings.service');
const users=require('../repositories/users.repository');
const { query }=require('../config/database');
const info=require('../repositories/information.repository');
const faq=require('../repositories/faq.repository');
const categories=require('../repositories/categories.repository');
const categoryService=require('../services/category/category.service');
const productReviews=require('../repositories/product-reviews.repository');
const storage=require('../config/storage');
const { log }=require('../config/logging');
const { loadEnv }=require('../config/env');
const { validateUploadDescriptor, validateFile }=require('../utils/file');
const crypto=require('crypto');
const {safeNextPath,safeSameOriginUrl}=require('../utils/url');
const {setAuthSession}=require('../utils/auth-session');

const authController={
 register:async(req,res)=>ok(res,await auth.register(req.body),201),
 verifyEmail:async(req,res)=>{
  const data=await auth.verifyEmailOtp(
   req.body.email,
   req.body.code,
   {
    ip:req.ip,
    userAgent:req.get('user-agent')
   }
  );

  await setAuthSession(req,data);

  return ok(res,{verified:true});
 },
 resendEmailOtp:async(req,res)=>ok(res,await auth.resendEmailOtp(req.body.email)),
 login:async(req,res)=>{
  const {rememberMe,...credentials}=req.body;
  const d=await auth.login(credentials,{ip:req.ip,userAgent:req.get('user-agent')});
  await setAuthSession(req,d,{rememberMe:rememberMe===true});
  return ok(res,{user:d.user},200)
 },
 logout:async(req,res)=>{await require('../services/audit.service').record(req,{action:'LOGOUT',entityType:'session'}).catch(()=>{});await auth.logout();req.session.destroy(()=>{});return ok(res,{})},
 resetRequest:async(req,res)=>{await auth.sendPasswordReset(req.body.email);return ok(res,{message:'Reset email request accepted.'})},
 resetPassword:async(req,res)=>{
   await auth.updatePassword({
     accessToken:req.session.auth?.accessToken,
     refreshToken:req.session.auth?.refreshToken
   },req.body.password);

   await new Promise((resolve,reject)=>{
     req.session.destroy(error=>{
       if(error) return reject(error);
       resolve();
     });
   });

   res.clearCookie('connect.sid',{
     path:'/',
     httpOnly:true,
     sameSite:'lax',
     secure:loadEnv().NODE_ENV==='production'
   });

   return ok(res,{message:'Password updated.'});
 },
 callback:async(req,res)=>{const d=await auth.exchangeCode(req.query.code);await setAuthSession(req,d);res.redirect(safeNextPath(req.query.next))},
 me:async(req,res)=>ok(res,{user:req.user,profile:req.profile})
};

const productController={
 list:async(req,res)=>{const data=await product.catalog(req.query); const items=data.items.map(p=>({...p,thumbnail_url:p.thumbnail_path?storage.publicUrl(loadEnv().PUBLIC_ASSET_BUCKET,p.thumbnail_path):null}));return ok(res,{...data,items})},
 detail:async(req,res)=>{
    const p=await product.detailBySlug(
      req.params.slug,
      req.user?.id
    );

    if(p.thumbnail_path){
      p.thumbnail_url=storage.publicUrl(
        loadEnv().PUBLIC_ASSET_BUCKET,
        p.thumbnail_path
      );
    }

    return ok(res,p)
  },
 categories:async(req,res)=>ok(res,await categories.list(true)),
  review:async(req,res)=>ok(
    res,
    await productReviews.upsertForBuyer(
      req.params.id,
      req.user.id,
      req.body
    )
  ),
  dwigitalReview:async(req,res)=>ok(
    res,
    await productReviews.upsertForDwigitalBuyer(
      req.params.type,
      req.params.productId,
      req.user.id,
      req.body
    )
  ),

 create:async(req,res)=>ok(res,await product.create(req.body),201),
 update:async(req,res)=>ok(res,await product.update(req.params.id,req.body))
};
const cartController={
 get:async(req,res)=>ok(res,await cart.get(req.user.id)),
 add:async(req,res)=>ok(
   res,
   await cart.add(
     req.user.id,
     req.body.productId,
     Number(req.body.quantity||1),
     req.body.variantId||null
   ),
   201
 ),
 update:async(req,res)=>ok(
   res,
   await cart.set(
     req.user.id,
     req.params.id,
     Number(req.body.quantity)
   )
 ),
 remove:async(req,res)=>{
   await cart.remove(
     req.user.id,
     req.params.id
   );
   return ok(res,{});
 },
 clear:async(req,res)=>{
   await cart.clear(req.user.id);
   return ok(res,{});
 },
 setContact:async(req,res)=>
   ok(
     res,
     await cart.setContact(
       req.user.id,
       req.body
     )
   )
};
function assertOrderPaymentMode(order,requestedMode){
  const persistedMethod=String(order?.payment_method||'').toUpperCase();
  const persistedPaymentMode=
    persistedMethod==='BALANCE'
      ? 'BALANCE'
      : persistedMethod==='SANDBOX'
        ? 'SANDBOX'
        : ['GATEWAY','LIVE'].includes(persistedMethod)
          ? 'LIVE'
          : null;

  if(persistedPaymentMode!==requestedMode){
    throw Object.assign(
      new Error('Mode pembayaran tidak cocok dengan order yang sudah tersimpan.'),
      {
        status:409,
        code:'ORDER_PAYMENT_MODE_MISMATCH',
        expose:true
      }
    );
  }
}

const orderController={
 preview:async(req,res)=>ok(res,await orders.preview(req.user.id,{buyNowProductId:req.query.buyNowProductId||null,buyNowVariantId:req.query.buyNowVariantId||null})),
 create:async(req,res)=>{
   const method=String(req.body.paymentMethod||'BALANCE').toUpperCase();
   const buyNowProductId=req.body.buyNowProductId||null;
   const buyNowVariantId=req.body.buyNowVariantId||null;

   if(method==='BALANCE'){
     const created=await orders.createWalletOrder(
       req.user.id,
       req.body.idempotencyKey||crypto.randomUUID(),
       {buyNowProductId,buyNowVariantId}
     );
     assertOrderPaymentMode(created.order,'BALANCE');
     return ok(res,created,201);
   }

   const paymentMode=
     method==='SANDBOX'
       ? 'SANDBOX'
       : ['LIVE','GATEWAY'].includes(method)
         ? 'LIVE'
         : null;

   if(!paymentMode){
     throw Object.assign(
       new Error('Metode pembayaran tidak valid.'),
       {status:400,code:'INVALID_PAYMENT_METHOD',expose:true}
     );
   }

   if(paymentMode==='SANDBOX' && req.profile?.role!=='OWNER'){
     throw Object.assign(
       new Error('Mode Sandbox hanya dapat digunakan oleh Owner.'),
       {status:403,code:'SANDBOX_OWNER_ONLY',expose:true}
     );
   }

   const env=loadEnv();
   const providerName=String(env.PAYMENT_PROVIDER||'generic-json').toLowerCase();

   if(paymentMode==='SANDBOX' && providerName!=='buatqris'){
     throw Object.assign(
       new Error('Mode Sandbox saat ini hanya didukung oleh BuatQris.'),
       {status:400,code:'SANDBOX_PROVIDER_UNSUPPORTED',expose:true}
     );
   }

   if(
     paymentMode==='SANDBOX' &&
     env.NODE_ENV==='production' &&
     !env.BUATQRIS_ALLOW_PRODUCTION_SANDBOX
   ){
     throw Object.assign(
       new Error('Sandbox Production belum diizinkan.'),
       {status:503,code:'SANDBOX_PRODUCTION_DISABLED',expose:true}
     );
   }

   payment.assertProviderReady({testMode:paymentMode==='SANDBOX'});

   const returnUrl=safeSameOriginUrl(
     req.body.returnUrl,
     '/orders',
     env.APP_ALLOWED_URLS
   );

   const created=await orders.createGatewayOrder(
     req.user.id,
     {
       idempotencyKey:req.body.idempotencyKey||crypto.randomUUID(),
       returnUrl,
       buyNowProductId,
       buyNowVariantId,
       paymentMode
     }
   );

   // Idempotency dapat mengembalikan order lama; pastikan metode cocok.
   assertOrderPaymentMode(created.order,paymentMode);

   const reviewReturnUrl=(()=>{
     try{
       const url=new URL(returnUrl);
       url.pathname='/orders/'+encodeURIComponent(created.order.id);
       url.search='';
       url.searchParams.set('review','1');
       return url.toString();
     }catch{return returnUrl;}
   })();

   const p=await payment.createForOrder(
     req.user.id,
     created.order,
     reviewReturnUrl,
     {paymentMode}
   );
   return ok(res,{...created,payment:p},201)
 },
 list:async(req,res)=>{
   return ok(res,await orders.getUserOrders(req.user.id,req.query));
 },
 detail:async(req,res)=>{
   const o=await require('../repositories/orders.repository').findForUser(req.params.id,req.user.id);
   if(!o) throw Object.assign(new Error('Order not found.'),{status:404,code:'ORDER_NOT_FOUND',expose:true});

   const dwigitalOrder=await require('../services/dwigital/purchase.service')
     .createDwigitalPurchaseService()
     .getOrderForUser(req.params.id,req.user.id);

   if(dwigitalOrder){
     const storedPayment=await require('../repositories/payments.repository')
       .findLatestForOrderForUser(req.params.id,req.user.id);
     const dwigitalReview=await productReviews.findDwigitalForUser(
       dwigitalOrder.provider_type,
       dwigitalOrder.provider_product_id,
       req.user.id
     );
     const {
       review_image_path:reviewImagePath,
       ...safeDwigitalOrder
     }=dwigitalOrder;

     return ok(res,{
       ...o,
       items:[],
       dwigital:{
         ...safeDwigitalOrder,
         has_review:Boolean(dwigitalReview),
         review_image_url:reviewImagePath
           ? storage.publicUrl(
               loadEnv().PUBLIC_ASSET_BUCKET,
               reviewImagePath
             )
           : null
       },
       payment:storedPayment
     });
   }

   const sprintpediaOrder=await require('../services/sprintpedia/order.service')
     .getSupplierOrderForUser({orderId:req.params.id,userId:req.user.id});
   if(sprintpediaOrder){
     const storedPayment=await require('../repositories/payments.repository')
       .findLatestForOrderForUser(req.params.id,req.user.id);
     return ok(res,{...o,items:[],sprintpedia:sprintpediaOrder,payment:storedPayment});
   }

   if(!['PAID','PROCESSING','COMPLETED'].includes(String(o.status||'').trim().toUpperCase())){
     throw Object.assign(new Error('Order detail is only available for confirmed orders.'),{status:403,code:'ORDER_DETAIL_LOCKED',expose:true});
   }
   const publicAssetBucket=loadEnv().PUBLIC_ASSET_BUCKET;
   const items=(Array.isArray(o.items)?o.items:[]).map(item=>{
     const {
       product_thumbnail_path,
       variant_icon_path,
       pricing_mode,
       ...orderItem
     }=item;

     const imagePath=
       String(pricing_mode||'').toUpperCase()==='VARIANT'
         ? (variant_icon_path||product_thumbnail_path)
         : product_thumbnail_path;

     return {
       ...orderItem,
       review_image_url:imagePath
         ? storage.publicUrl(publicAssetBucket,imagePath)
         : null
     };
   });

   return ok(res,{...o,items})
 }
};
const dwigitalOrderController={
 prepareCheckout:async(req,res)=>{
   req.session.dwigitalCheckout={
     userId:req.user.id,
     type:req.body.type,
     productId:req.body.productId,
     variantId:req.body.variantId,
     target:req.body.target,
     targetZone:req.body.targetZone||'',
     createdAt:Date.now()
   };

   await new Promise((resolve,reject)=>{
     req.session.save(error=>
       error?reject(error):resolve()
     );
   });

   return ok(res,{redirectUrl:'/checkout?dwigital=1'});
 },
 create:async(req,res)=>{
   const method=String(req.body.paymentMethod||'').toUpperCase();
   const env=loadEnv();

   if(!['BALANCE','GATEWAY'].includes(method)){
     throw Object.assign(
       new Error('Metode pembayaran Dwigital tidak valid.'),
       {status:400,code:'INVALID_PAYMENT_METHOD',expose:true}
     );
   }

   if(method==='GATEWAY'){
     payment.assertProviderReady({testMode:false});
   }

   const returnUrl=safeSameOriginUrl(
     req.body.returnUrl,
     '/orders',
     env.APP_ALLOWED_URLS
   );

   const purchaseService=require('../services/dwigital/purchase.service')
     .createDwigitalPurchaseService();

   const created=await purchaseService.createOrder({
     ...req.body,
     userId:req.user.id,
     idempotencyKey:req.body.idempotencyKey||crypto.randomUUID(),
     paymentMethod:method
   });

   assertOrderPaymentMode(
     created.order,
     method==='BALANCE'?'BALANCE':'LIVE'
   );

   let paymentResult=null;
   let fulfillment=null;

   if(method==='BALANCE'){
     try{
       fulfillment=await purchaseService.fulfillOrder(created.order.id);
     }catch(error){
       log('warn','dwigital_wallet_fulfillment_deferred',{
         orderId:String(created.order.id),
         code:String(error?.code||'DWIGITAL_FULFILLMENT_DEFERRED').slice(0,96)
       });

       fulfillment={unknown:true};
     }
   }else if(String(created.order.status).toUpperCase()==='PENDING'){
     paymentResult=await payment.createForOrder(
       req.user.id,
       created.order,
       (()=> {
         try{
           const url=new URL(returnUrl);
           url.pathname='/orders/'+encodeURIComponent(created.order.id);
           url.search='';
           url.searchParams.set('review','1');
           return url.toString();
         }catch{
           return returnUrl;
         }
       })(),
       {paymentMode:'LIVE'}
     );
   }else{
     paymentResult=await require('../repositories/payments.repository')
       .findLatestForOrderForUser(created.order.id,req.user.id);
   }

   const draft=req.session?.dwigitalCheckout;

   if(
     draft&&
     String(draft.userId)===String(req.user.id)&&
     draft.type===req.body.type&&
     draft.productId===req.body.productId&&
     draft.variantId===req.body.variantId&&
     draft.target===req.body.target&&
     String(draft.targetZone||'')===String(req.body.targetZone||'')
   ){
     delete req.session.dwigitalCheckout;
   }

   return ok(
     res,
     {
       order:created.order,
       duplicate:created.duplicate===true,
       fulfillment,
       payment:paymentResult
     },
     created.duplicate?200:201
   );
 }
};

const sprintpediaOrderController={
 quote:async(req,res)=>{
   const serviceId=String(req.query.serviceId||'');
   const quantity=Number(req.query.quantity);
   if(!/^\d{1,24}$/.test(serviceId)||!Number.isSafeInteger(quantity)||quantity<1){
     throw Object.assign(new Error('Parameter harga Sprintpedia tidak valid.'),{status:400,code:'SPRINTPEDIA_PRICE_INPUT_INVALID',expose:true});
   }
   const catalog=require('../repositories/sprintpedia-catalog.repository');
   const orderService=require('../services/sprintpedia/order.service');
   await orderService.ensureSupplierCatalogFresh(catalog);
   const service=await catalog.findVisibleService(serviceId);
   const quote=orderService.getSprintpediaPriceQuote(service,quantity);
   return ok(res,quote);
 },
 create:async(req,res)=>{
   const env=loadEnv();
   const returnUrl=safeSameOriginUrl(req.body.returnUrl,'/orders',env.APP_ALLOWED_URLS);
   const purchase=require('../services/sprintpedia/order.service')
     .createSprintpediaPurchaseService();
   const created=await purchase.createOrder({
     ...req.body,
     userId:req.user.id,
     returnUrl:(()=>{
       try{
         const url=new URL(returnUrl);
         url.pathname='/orders';
         url.search='';
         return url.toString();
       }catch{return returnUrl;}
     })()
   });
   return ok(res,created,created.duplicate?200:201);
 },
 action:async(req,res)=>{
   const action=String(req.params.action||'').toLowerCase();
   if(!['refill','cancel'].includes(action)){
     throw Object.assign(new Error('Aksi pesanan tidak valid.'),{status:400,code:'SPRINTPEDIA_ORDER_ACTION_INVALID',expose:true});
   }
   const result=await require('../services/sprintpedia/order.service').requestSupplierOrderAction({
     orderId:req.params.id,userId:req.user.id,action
   });
   await require('../services/audit.service').record(req,{
     action:`SPRINTPEDIA_${action.toUpperCase()}_REQUESTED`,entityType:'sprintpedia_order',entityId:req.params.id
   }).catch(()=>{});
   return ok(res,result);
 }
};

const paymentController={
 create:async(req,res)=>{
     const order=await require('../repositories/orders.repository').findForUser(
       req.body.orderId,
       req.user.id
     );
     if(!order){
       throw Object.assign(
         new Error('Order not found.'),
         {status:404,code:'ORDER_NOT_FOUND',expose:true}
       );
     }

     const paymentMode=
       String(order.payment_method||'').toUpperCase()==='SANDBOX'
         ? 'SANDBOX'
         : 'LIVE';

     if(paymentMode==='SANDBOX' && req.profile?.role!=='OWNER'){
       throw Object.assign(
         new Error('Mode Sandbox hanya dapat digunakan oleh Owner.'),
         {status:403,code:'SANDBOX_OWNER_ONLY',expose:true}
       );
     }

     const env=loadEnv();
     const returnUrl=safeSameOriginUrl(
       req.body.returnUrl,
       '/orders',
       env.APP_ALLOWED_URLS
     );

     return ok(
       res,
       await payment.createForOrder(
         req.user.id,
         order,
         returnUrl,
         {paymentMode}
       ),
       201
     )
   },
 status:async(req,res)=>{
    const p=await payment.getStatus(req.params.id,req.user.id);
    return ok(res,{
      id:p.id,
      provider:p.provider,
      reference:p.reference,
      amount:Number(p.amount),
      status:p.status,
      expires_at:p.expires_at||null,
      paid_at:p.paid_at||null,
      created_at:p.created_at||null,
      updated_at:p.updated_at||null
    });
  },
 simulateSandbox:async(req,res)=>{
    if(req.profile?.role!=='OWNER'){
      throw Object.assign(
        new Error('Simulasi pembayaran hanya tersedia untuk Owner.'),
        {status:403,code:'SANDBOX_OWNER_ONLY',expose:true}
      );
    }

    return ok(
      res,
      await payment.simulateSandboxPayment(
        req.params.id,
        req.user.id
      )
    );
  }
};
const depositController={
 create:async(req,res)=>ok(res,await deposit.createAndPay(req.user.id,{amount:Number(req.body.amount),idempotencyKey:req.body.idempotencyKey||crypto.randomUUID(),returnUrl:safeSameOriginUrl(req.body.returnUrl,'/deposit',loadEnv().APP_ALLOWED_URLS)}),201),
 list:async(req,res)=>ok(res,await deposit.list(req.user.id)),
 wallet:async(req,res)=>ok(res,await wallet.get(req.user.id)),
 mutations:async(req,res)=>ok(res,await wallet.mutations(req.user.id))
};
const deliveryController={ access:async(req,res)=>ok(res,await delivery.access(req.user.id,req.params.contentId,{ip:req.ip,userAgent:req.get('user-agent')})) };
const profileController={
 get:async(req,res)=>ok(res,await profile.get(req.user.id)),
 update:async(req,res)=>ok(res,await profile.update(req.user.id,req.body)),
 history:async(req,res)=>ok(res,await profile.loginHistory(req.user.id))
};
const ticketController={
 list:async(req,res)=>ok(res,await tickets.list(req.user.id)),
 create:async(req,res)=>ok(res,await tickets.create(req.user.id,req.body),201),
 detail:async(req,res)=>{const t=await tickets.detail(req.params.id,req.user.id);if(!t)throw Object.assign(new Error('Ticket not found.'),{status:404,code:'TICKET_NOT_FOUND',expose:true});return ok(res,t)},
 reply:async(req,res)=>ok(res,await tickets.reply(req.params.id,req.user.id,req.body.body)),
 status:async(req,res)=>ok(res,await tickets.setStatus(req.params.id,req.user.id,req.body.status))
};
const notificationController={
 list:async(req,res)=>ok(res,await notifications.list(req.user.id)),
 unread:async(req,res)=>ok(res,{count:await notifications.unreadCount(req.user.id)}),
 readAll:async(req,res)=>
   ok(res,await notifications.markAllRead(req.user.id)),
 read:async(req,res)=>{
   const item=await notifications.markRead(req.params.id,req.user.id);

   if(!item){
     throw Object.assign(
       new Error('Notifikasi tidak ditemukan.'),
       {
         status:404,
         code:'NOTIFICATION_NOT_FOUND',
         expose:true
       }
     );
   }

   return ok(res,item);
 },
 deleteSelected:async(req,res)=>
   ok(
     res,
     await notifications.deleteSelected(
       req.user.id,
       req.body.ids
     )
   ),
 deleteAll:async(req,res)=>
   ok(
     res,
     await notifications.deleteAll(
       req.user.id
     )
   )
};
const serviceController={list:async(req,res)=>ok(res,await services.list(true)),order:async(req,res)=>ok(res,await services.purchaseWithBalance(req.user.id,req.body.serviceId,req.body.requestData),201)};
const messageController={list:async(req,res)=>ok(res,await messages.list(req.user.id)),detail:async(req,res)=>{const m=await require('../repositories/messages.repository').findForUser(req.params.id,req.user.id);if(!m)throw Object.assign(new Error('Message not found.'),{status:404,code:'MESSAGE_NOT_FOUND',expose:true});return ok(res,m)},create:async(req,res)=>{const m=await messages.sendFromUser(req.user.id,req.body.body);await require('../services/audit.service').record(req,{action:'SEND_MESSAGE',entityType:'message',entityId:m.id}).catch(()=>{});const owner=await require('../repositories/messages.repository').firstOwner();if(owner) await notifications.notify(owner.id,{type:'SYSTEM',title:'Pesan baru dari user',body:`User ${req.profile?.username||req.user.id} mengirim pesan baru.`,link:'/owner/messages'}).catch(()=>{});return ok(res,m,201)}};
const contentController={faq:async(req,res)=>ok(res,await faq.listPublic()),information:async(req,res)=>ok(res,await info.listPublic()),search:async(req,res)=>ok(res,await search.search(req.query.q||''))};
async function removeUnusedProductStorage(inputPath,defaultBucket){
  if(!inputPath)return;

  const path=String(inputPath);
  const legacyPublic=path.startsWith('public-assets/');
  const bucket=legacyPublic
    ?loadEnv().PUBLIC_ASSET_BUCKET
    :defaultBucket;
  const objectPath=legacyPublic
    ?path.replace(/^public-assets\//,'')
    :path;

  const referenced=(await query(
    'select 1 where exists(select 1 from product_contents where storage_path=$1) or exists(select 1 from products where thumbnail_path=$1) or exists(select 1 from product_variants pv where pv.icon_path=$1 and (pv.is_active=true or exists(select 1 from order_items oi where oi.variant_id=pv.id)))',
    [path]
  )).rowCount;

  if(!referenced){
    await storage.remove(bucket,objectPath).catch(()=>{});
  }
}

async function recordOwnerAudit(req,payload){
  try{
    await require('../services/audit.service').record(req,payload);
  }catch(error){
    log(
      'warn',
      'owner_audit_failed',
      {
        action:payload?.action||null,
        entityType:payload?.entityType||null,
        entityId:payload?.entityId||null,
        message:error?.message||String(error)
      }
    );
  }
}

function createSprintpediaFinancialProvider(){
  const env=loadEnv();
  return require('../services/sprintpedia/sprintpedia.service').createSprintpediaClient({
    secretKey:env.SPRINTPEDIA_SECRET_KEY,
    apiKey:env.SPRINTPEDIA_API_KEY,
    contentType:env.SPRINTPEDIA_REQUEST_CONTENT_TYPE,
    orderRequestVerified:env.SPRINTPEDIA_ORDER_REQUEST_VERIFIED,
    orderChargeVerified:env.SPRINTPEDIA_ORDER_CHARGE_VERIFIED,
    orderSubmissionEnabled:env.SPRINTPEDIA_ORDER_SUBMISSION_ENABLED
  });
}

function normalizeCategoryWriteError(error){
  if(
    error?.code==='23505' &&
    error?.constraint==='categories_name_key'
  ){
    return Object.assign(
      new Error('Nama kategori sudah digunakan. Silakan pilih nama lain.'),
      {
        status:409,
        code:'CATEGORY_ALREADY_EXISTS',
        expose:true
      }
    );
  }

  return error;
}

function assertOwnerProductContentAccess(accessType,variantId){
  if(!variantId||accessType==='PURCHASED')return;

  throw Object.assign(
    new Error('Konten khusus varian hanya boleh diatur sebagai Hanya pembeli.'),
    {status:400,code:'PRODUCT_VARIANT_CONTENT_PRIVATE',expose:true}
  );
}

const ownerController={
 dashboard:async(req,res)=>ok(res,await analytics.dashboard()),
 analytics:async(req,res)=>ok(res,await analytics.period(req.query.period||'30d',req.query.from,req.query.to)),
 topOrders:async(req,res)=>ok(res,(await analytics.period(req.query.period||'30d',req.query.from,req.query.to)).top),

 sprintpediaFinancial:async(req,res)=>ok(res,await require('../repositories/sprintpedia-financial.repository').listOwnerFinancialData()),
 sprintpediaLiveBalance:async(req,res)=>{
   const profile=await createSprintpediaFinancialProvider().getProfile();
   return ok(res,{balance:profile.balance,refreshedAt:new Date().toISOString()});
 },
 sprintpediaDepositMethods:async(req,res)=>ok(res,await createSprintpediaFinancialProvider().listDepositMethods()),
 sprintpediaDepositCancel:async(req,res)=>{
   const result=await require('../repositories/sprintpedia-deposits.repository')
     .cancelLocalProviderDeposit(req.params.id);
   await recordOwnerAudit(req,{action:result.transaction_status==='EXPIRED'
     ?'SPRINTPEDIA_DEPOSIT_EXPIRED_LOCALLY':'SPRINTPEDIA_DEPOSIT_CANCELED_LOCALLY',
     entityType:'sprintpedia_deposit',entityId:null,
     metadata:{providerDepositId:result.provider_deposit_id,localDepositId:result.id,status:result.transaction_status}});
   return ok(res,{id:result.id,status:result.transaction_status});
 },
 sprintpediaDeposit:async(req,res)=>{
   const depositResult=await createSprintpediaFinancialProvider().createDeposit({
     method:req.body.method,amount:req.body.amount,phoneNumber:req.body.phoneNumber
   });
   let historySaved=true;
   let historyEntry=null;
   try{
     historyEntry=await require('../repositories/sprintpedia-deposits.repository').recordProviderDeposit({
       ownerUserId:req.user.id,providerDepositId:depositResult.depositId,
       paymentMethod:depositResult.paymentMethod,amount:depositResult.amount,
       creditedBalance:depositResult.balance,transactionStatus:depositResult.status,
       description:depositResult.description,invoiceUrl:depositResult.redirectUrl
     });
   }catch(error){
     historySaved=false;
     require('../config/logging').log('error','sprintpedia_deposit_history_save_failed',{
       providerDepositId:depositResult.depositId,code:String(error?.code||'DATABASE_ERROR').slice(0,80)
     });
   }
   await recordOwnerAudit(req,{action:'SPRINTPEDIA_DEPOSIT_CREATED',entityType:'sprintpedia_deposit',entityId:null,
     metadata:{providerDepositId:depositResult.depositId,amount:depositResult.amount,method:req.body.method}});
   return ok(res,{...depositResult,historySaved,historyEntry:historyEntry?{
     provider_deposit_id:historyEntry.provider_deposit_id,payment_method:historyEntry.payment_method,
     amount:historyEntry.amount,credited_balance:historyEntry.credited_balance,
     transaction_status:historyEntry.transaction_status,invoice_url:historyEntry.invoice_url,
     created_at:historyEntry.created_at
   }:null},201);
 },
 sprintpediaTopUpPrepare:async(req,res)=>{
   const repo=require('../repositories/sprintpedia-financial.repository');
   const result=await require('../services/sprintpedia/financial-reconciliation.service')
     .prepareManualSprintpediaTopUp({input:req.body,actorUserId:req.user.id,provider:createSprintpediaFinancialProvider(),repository:repo});
   if(!result.duplicate)await recordOwnerAudit(req,{action:'SPRINTPEDIA_TOPUP_PREPARED',entityType:'sprintpedia_capital',entityId:result.id,
     metadata:{expectedAmount:Number(result.expected_amount),balanceBefore:Number(result.balance_before),verificationStatus:result.verification_status}});
   return ok(res,result,result.duplicate?200:201);
 },
 sprintpediaTopUpConfirm:async(req,res)=>{
   const repo=require('../repositories/sprintpedia-financial.repository');
   const result=await require('../services/sprintpedia/financial-reconciliation.service')
     .confirmManualSprintpediaTopUp({id:req.params.id,input:req.body,actorUserId:req.user.id,
       provider:createSprintpediaFinancialProvider(),repository:repo,telegram:require('../services/telegram/order-notification.service')});
   if(!result.duplicate)await recordOwnerAudit(req,{action:'SPRINTPEDIA_TOPUP_CONFIRMED',entityType:'sprintpedia_capital',entityId:result.id,
     metadata:{providerReference:result.provider_reference,amount:Number(result.observed_change),verificationStatus:result.verification_status}});
   let queue=null;
   if(!result.duplicate){
     const provider=createSprintpediaFinancialProvider();
     if(provider.orderSubmissionEnabled===true){
       queue=await require('../services/sprintpedia/order.service')
         .reconcilePaidPendingBalanceOrders({repository:require('../repositories/sprintpedia-orders.repository'),provider,limit:1})
         .catch(error=>({errors:1,code:String(error?.code||'SPRINTPEDIA_RECONCILIATION_FAILED').slice(0,96)}));
     }
   }
   return ok(res,{topup:result,queue});
 },
 sprintpediaBalanceReconcile:async(req,res)=>{
   const provider=createSprintpediaFinancialProvider();
   const profile=await provider.getProfile();
   const observedBalance=require('../services/sprintpedia/provider-balance.service').toProviderBalanceUnits(profile.balance);
   const result=await require('../repositories/sprintpedia-financial.repository').recordSupplierBalanceReconciliation({
     actorUserId:req.user.id,observedBalance,...req.body
   });
   await recordOwnerAudit(req,{action:'SPRINTPEDIA_BALANCE_RECONCILED',entityType:'sprintpedia_capital',entityId:result.id,
     metadata:{observedBalance:profile.balance,recordedWholeUnits:observedBalance,evidenceReference:result.evidence_reference}});
   return ok(res,result);
 },
 sprintpediaSupplierDebitReconcile:async(req,res)=>{
   const provider=createSprintpediaFinancialProvider();
   const profile=await provider.getProfile();
   const observedBalanceNow=require('../services/sprintpedia/provider-balance.service').toProviderBalanceUnits(profile.balance);
   const repo=require('../repositories/sprintpedia-financial.repository');
   const result=await repo.reconcileSupplierDebit({orderId:req.params.id,actorUserId:req.user.id,
     observedBalanceNow,...req.body});
   if(result.reconciled!==false){
     await recordOwnerAudit(req,{action:'SPRINTPEDIA_SUPPLIER_DEBIT_RECONCILED',entityType:'sprintpedia_order',entityId:req.params.id,
       metadata:{verifiedSupplierDebit:Number(result.verified_supplier_debit),evidenceReference:result.evidence_reference}});
   }
   let queue=null;
   if(result.reconciled!==false&&provider.orderSubmissionEnabled===true){
     queue=await require('../services/sprintpedia/order.service')
       .reconcilePaidPendingBalanceOrders({repository:require('../repositories/sprintpedia-orders.repository'),provider,limit:1})
       .catch(error=>({errors:1,code:String(error?.code||'SPRINTPEDIA_RECONCILIATION_FAILED').slice(0,96)}));
   }
   return ok(res,{reconciliation:result,queue});
 },
 sprintpediaUnknownReconcile:async(req,res)=>{
   const repo=require('../repositories/sprintpedia-financial.repository');
   const result=await require('../services/sprintpedia/financial-reconciliation.service')
     .reconcileAmbiguousSupplierSubmission({orderId:req.params.id,input:req.body,actorUserId:req.user.id,
       provider:createSprintpediaFinancialProvider(),repository:repo,telegram:require('../services/telegram/order-notification.service')});
   await recordOwnerAudit(req,{action:'SPRINTPEDIA_UNKNOWN_SUBMISSION_RECONCILED',entityType:'sprintpedia_order',entityId:req.params.id,
     metadata:{supplierOrderId:result.supplier_order_id,status:result.supplier_status,evidenceReference:req.body.evidenceReference}});
   return ok(res,result);
 },
 sprintpediaProfitReconcile:async(req,res)=>{
   const result=await require('../repositories/sprintpedia-financial.repository').recordOwnerProfitReconciliation({
     orderId:req.params.id,actorUserId:req.user.id,...req.body
   });
   if(!result.duplicate)await recordOwnerAudit(req,{action:'SPRINTPEDIA_FINANCIAL_RECONCILIATION',entityType:'sprintpedia_order',entityId:req.params.id,
     metadata:{profitStatus:result.profit_status,realizedProfit:result.realized_profit===null?null:Number(result.realized_profit)}});
   if(!result.duplicate&&result.profit_status==='WITHDRAWABLE'){
     await require('../services/telegram/order-notification.service')
       .notifySprintpediaFinancialEvent({event:'profit_confirmed',orderNumber:result.order_number,amount:Number(result.realized_profit)}).catch(()=>false);
   }
   return ok(res,result);
 },

 providerProductSave:async(req,res)=>{
  if(req.params.type==='sprintpedia'){
   const repo=require('../repositories/sprintpedia-catalog.repository');
   const saved=await repo.saveOwnerProduct(req.params.productId,req.body);
   await recordOwnerAudit(req,{
    action:'SAVE_SPRINTPEDIA_DISPLAY_PRODUCT',
    entityType:'sprintpedia_display_product',
    entityId:null,
    metadata:{categoryKey:req.params.productId,isVisible:saved.isActive,variantCount:saved.variantCount}
   });
   return ok(res,saved);
  }
  const repo=require('../repositories/dwigital-display.repository');
  const previous=await repo.findProviderProduct(
    req.params.type,
    req.params.productId
  );
  const saved=await repo.saveProviderProduct(
    req.params.type,
    req.params.productId,
    req.body
  );

  const savedIconPaths=new Set(
    (saved.variants||[])
      .map(variant=>variant.icon_path)
      .filter(Boolean)
  );

  for(const path of new Set(
    (previous?.variants||[])
      .map(variant=>variant.icon_path)
      .filter(Boolean)
  )){
    if(savedIconPaths.has(path))continue;

    let referenced;
    try{
      referenced=await repo.isMediaReferenced(path);
    }catch{
      continue;
    }

    if(referenced)continue;

    await storage.remove(
      loadEnv().PUBLIC_ASSET_BUCKET,
      storage.publicObjectPath(path)
    ).catch(()=>{});
  }

  await recordOwnerAudit(req,{
    action:'SAVE_DWIGITAL_DISPLAY_PRODUCT',
    entityType:'dwigital_display_product',
    entityId:null,
    metadata:{
      providerType:req.params.type,
      providerProductId:req.params.productId,
      isVisible:saved.is_visible,
      variantCount:saved.variants.length
    }
  });

  return ok(res,saved);
 },
 providerCategorySave:async(req,res)=>{
  if(req.body.catalogType==='sprintpedia'){
   const saved=await require('../repositories/sprintpedia-catalog.repository')
    .updateDisplayCategory(req.params.categoryKey,{
      name:req.body.name,iconKey:req.body.iconKey,sortOrder:req.body.sortOrder,
      isActive:req.body.isActive,platformKey:req.body.platformKey
    });
   await recordOwnerAudit(req,{
    action:'SAVE_SPRINTPEDIA_DISPLAY_CATEGORY',
    entityType:'sprintpedia_display_category',
    entityId:null,
    metadata:{categoryKey:req.params.categoryKey,isActive:saved.is_active,platformKey:saved.platform_key}
   });
   return ok(res,saved);
  }
  const saved=await require('../repositories/dwigital-display.repository')
    .updateCategory(req.params.categoryKey,{
      name:req.body.name,
      iconKey:req.body.iconKey,
      sortOrder:req.body.sortOrder,
      isActive:req.body.isActive
    });

  await recordOwnerAudit(req,{
    action:'SAVE_DWIGITAL_DISPLAY_CATEGORY',
    entityType:'dwigital_display_category',
    entityId:null,
    metadata:{
      categoryKey:req.params.categoryKey,
      isActive:saved.is_active
    }
  });

  return ok(res,saved);
 },
 products:async(req,res)=>ok(res,await require('../repositories/products.repository').adminList({search:req.query.search,status:req.query.status||'',sort:req.query.sort||'position',limit:req.query.limit||100,offset:req.query.offset||0})),
 productCreate:async(req,res)=>{const payload={...req.body,status:'DRAFT'};const p=await product.create(payload);await recordOwnerAudit(req,{action:'CREATE_PRODUCT',entityType:'product',entityId:p.id,metadata:{name:p.name,status:'DRAFT'}});return ok(res,p,201)},
 productUpdate:async(req,res)=>{const repo=require('../repositories/products.repository');const current=await repo.findById(req.params.id);if(!current)throw Object.assign(new Error('Product not found.'),{status:404,code:'PRODUCT_NOT_FOUND',expose:true});const payload={...req.body};delete payload.status;delete payload.thumbnail_path;const p=await product.update(req.params.id,payload);await recordOwnerAudit(req,{action:'EDIT_PRODUCT',entityType:'product',entityId:p.id});return ok(res,p)},
 productVariantsSave:async(req,res)=>{const variants=await product.saveVariants(req.params.id,req.body.variants);await recordOwnerAudit(req,{action:'SAVE_PRODUCT_VARIANTS',entityType:'product',entityId:req.params.id,metadata:{variantCount:variants.length}});return ok(res,{variants})},
 productPush:async(req,res)=>{const p=await product.pushToTop(req.params.id);await recordOwnerAudit(req,{action:'PUSH_PRODUCT_TO_TOP',entityType:'product',entityId:p.id});return ok(res,p)},
 productArchive:async(req,res)=>{
   const repo=require('../repositories/products.repository');
   const p=await repo.remove(req.params.id);
   if(!p)throw Object.assign(new Error('Product not found.'),{status:404,code:'PRODUCT_NOT_FOUND',expose:true});
   await recordOwnerAudit(req,{action:'ARCHIVE_PRODUCT',entityType:'product',entityId:p.id});
   return ok(res,p);
 },
 productUnpublish:async(req,res)=>{const p=await require('../repositories/products.repository').unpublish(req.params.id);if(!p)throw Object.assign(new Error('Product not found.'),{status:404,code:'PRODUCT_NOT_FOUND',expose:true});await recordOwnerAudit(req,{action:'UNPUBLISH_PRODUCT',entityType:'product',entityId:p.id});return ok(res,p)},
 productDuplicate:async(req,res)=>{const p=await require('../repositories/products.repository').duplicate(req.params.id);if(!p)throw Object.assign(new Error('Product not found.'),{status:404,code:'PRODUCT_NOT_FOUND',expose:true});await recordOwnerAudit(req,{action:'DUPLICATE_PRODUCT',entityType:'product',entityId:p.id});return ok(res,p,201)},
 productDelete:async(req,res)=>{
   const repo=require('../repositories/products.repository');
   const deleted=await repo.deletePermanently(req.params.id);
   if(!deleted)throw Object.assign(new Error('Product not found.'),{status:404,code:'PRODUCT_NOT_FOUND',expose:true});

   const p=deleted.product;

   await recordOwnerAudit(req,{
     action:'DELETE_PRODUCT',
     entityType:'product',
     entityId:p.id,
     metadata:{name:p.name}
   });

   const env=loadEnv();

   for(const item of deleted.contents){
     await removeUnusedProductStorage(
       item.storage_path,
       env.PRIVATE_PRODUCT_BUCKET
     );
   }

   for(const item of deleted.variantIcons){
     await removeUnusedProductStorage(
       item.icon_path,
       env.PUBLIC_ASSET_BUCKET
     );
   }

   await removeUnusedProductStorage(
     p.thumbnail_path,
     env.PUBLIC_ASSET_BUCKET
   );

   return ok(res,p);
 },
 productPublish:async(req,res)=>{const repo=require('../repositories/products.repository');const current=await repo.findById(req.params.id);if(!current)throw Object.assign(new Error('Product not found.'),{status:404,code:'PRODUCT_NOT_FOUND',expose:true});if(current.status==='ARCHIVED')throw Object.assign(new Error('Produk ARCHIVED tidak dapat dipublish.'),{status:400,code:'PRODUCT_ARCHIVED',expose:true});if(!current.thumbnail_path)throw Object.assign(new Error('Tambahkan thumbnail sebelum publish produk.'),{status:400,code:'PRODUCT_THUMBNAIL_REQUIRED',expose:true});const contents=(await repo.contents(req.params.id)).filter(c=>!c.variant_id||c.variant_is_active===true);if(!contents.length)throw Object.assign(new Error('Tambahkan minimal satu content sebelum publish produk.'),{status:400,code:'PRODUCT_CONTENT_REQUIRED',expose:true});const invalid=contents.find(c=>(['FILE','IMAGE','VIDEO','AUDIO'].includes(c.type)&&!c.storage_path)||(c.type==='TEXT'&&!String(c.text_content||'').trim())||(c.type==='LINK'&&!String(c.url||'').trim()));if(invalid)throw Object.assign(new Error('Ada content yang belum lengkap. Pastikan file, text, atau URL sudah benar.'),{status:400,code:'PRODUCT_CONTENT_INVALID',expose:true});if(current.pricing_mode==='VARIANT'&&!(await repo.listVariants(req.params.id)).length)throw Object.assign(new Error('Tambahkan minimal satu variasi aktif sebelum publish produk.'),{status:400,code:'PRODUCT_VARIANT_REQUIRED',expose:true});const p=await product.update(req.params.id,{status:'PUBLISHED'});await recordOwnerAudit(req,{action:'PUBLISH_PRODUCT',entityType:'product',entityId:p.id,metadata:{contentCount:contents.length}});return ok(res,p)},
 productContent:async(req,res)=>{const repo=require('../repositories/products.repository');const current=await repo.findById(req.params.id);if(!current)throw Object.assign(new Error('Product not found.'),{status:404,code:'PRODUCT_NOT_FOUND',expose:true});if(current.status==='ARCHIVED')throw Object.assign(new Error('Produk ARCHIVED tidak dapat diubah.'),{status:400,code:'PRODUCT_ARCHIVED',expose:true});const accessType=
  String(req.body.access_type||'PURCHASED').toUpperCase();
const variantId=String(req.body.variant_id||'').trim()||null;

if(variantId){
  const variant=await repo.findVariant(req.params.id,variantId);

  if(!variant){
    throw Object.assign(
      new Error('Varian produk tidak ditemukan atau tidak aktif.'),
      {status:400,code:'PRODUCT_VARIANT_INVALID',expose:true}
    );
  }

  assertOwnerProductContentAccess(accessType,variantId);
}

const p=await repo.addContent({
  ...req.body,
  product_id:req.params.id,
  variant_id:variantId,
  access_type:accessType,
  is_preview:accessType==='PREVIEW'
});
await recordOwnerAudit(req,{
  action:'CREATE_PRODUCT_CONTENT',
  entityType:'product_content',
  entityId:p.id,
  metadata:{productId:req.params.id,type:p.type,variantId}
});
return ok(res,p,201)},
 productContents:async(req,res)=>{
  const repo=require('../repositories/products.repository');
  const [items,variants]=await Promise.all([
    repo.contents(req.params.id),
    repo.listVariants(req.params.id)
  ]);
  const publicAssetBucket=loadEnv().PUBLIC_ASSET_BUCKET;
  return ok(res,{
   items,
   variants:variants.map(variant=>({
    ...variant,
    icon_url:variant.icon_path?storage.publicUrl(publicAssetBucket,variant.icon_path):null
   }))
  });
},
 productContentUpdate:async(req,res)=>{
  const repo=require('../repositories/products.repository');
  const current=await repo.findById(req.params.id);

  if(!current){
    throw Object.assign(
      new Error('Product not found.'),
      {status:404,code:'PRODUCT_NOT_FOUND',expose:true}
    );
  }

  if(current.status==='ARCHIVED'){
    throw Object.assign(
      new Error('Produk ARCHIVED tidak dapat diubah.'),
      {status:400,code:'PRODUCT_ARCHIVED',expose:true}
    );
  }

  const existing=(await repo.contents(req.params.id)).find(
    item=>String(item.id)===String(req.params.contentId)
  );

  if(!existing){
    throw Object.assign(
      new Error('Content tidak ditemukan pada product tersebut.'),
      {status:404,code:'PRODUCT_CONTENT_NOT_FOUND',expose:true}
    );
  }

  const existingVariantId=String(existing.variant_id||'').trim()||null;

  const variantId=Object.prototype.hasOwnProperty.call(req.body,'variant_id')
    ? String(req.body.variant_id||'').trim()||null
    : existingVariantId;

  if(variantId!==existingVariantId){
    throw Object.assign(
      new Error('Target varian tidak dapat diubah saat mengedit content.'),
      {status:400,code:'PRODUCT_CONTENT_VARIANT_IMMUTABLE',expose:true}
    );
  }

  const accessType=String(
    req.body.access_type??existing.access_type??'PURCHASED'
  ).toUpperCase();

  const textContent=
    req.body.text_content??existing.text_content;

  const contentUrl=
    req.body.url??existing.url;

  assertOwnerProductContentAccess(accessType,variantId);

  if(
    existing.type==='TEXT' &&
    !String(textContent||'').trim()
  ){
    throw Object.assign(
      new Error('Isi teks wajib diisi.'),
      {status:400,code:'PRODUCT_CONTENT_INVALID',expose:true}
    );
  }

  if(
    existing.type==='LINK' &&
    !String(contentUrl||'').trim()
  ){
    throw Object.assign(
      new Error('URL wajib diisi.'),
      {status:400,code:'PRODUCT_CONTENT_INVALID',expose:true}
    );
  }

  const updated=await repo.updateContent(
    req.params.contentId,
    {
      ...req.body,
      description:req.body.description??existing.description,
      text_content:textContent,
      url:contentUrl,
      sort_order:req.body.sort_order??existing.sort_order,
      access_type:accessType,
      is_preview:accessType==='PREVIEW'
    },
    req.params.id
  );

  if(!updated){
    throw Object.assign(
      new Error('Content tidak ditemukan pada product tersebut.'),
      {status:404,code:'PRODUCT_CONTENT_NOT_FOUND',expose:true}
    );
  }

  await recordOwnerAudit(req,{
    action:'UPDATE_PRODUCT_CONTENT',
    entityType:'product_content',
    entityId:updated.id,
    metadata:{
      productId:req.params.id,
      type:existing.type,
      variantId
    }
  });

  return ok(res,updated);
 },
 productContentDelete:async(req,res)=>{const repo=require('../repositories/products.repository');const deleted=await repo.deleteContent(req.params.contentId,req.params.id);if(!deleted)throw Object.assign(new Error('Content tidak ditemukan pada product tersebut.'),{status:404,code:'PRODUCT_CONTENT_NOT_FOUND',expose:true});await removeUnusedProductStorage(deleted.storage_path,loadEnv().PRIVATE_PRODUCT_BUCKET);await recordOwnerAudit(req,{action:'DELETE_PRODUCT_CONTENT',entityType:'product_content',entityId:req.params.contentId,metadata:{productId:req.params.id}});return ok(res,{})},
 categories:async(req,res)=>ok(res,await categories.list(false)),
 categoryCreate:async(req,res)=>{
   try{
     return ok(res,await categoryService.create(req.body),201);
   }catch(error){
     throw normalizeCategoryWriteError(error);
   }
 },
 categoryUpdate:async(req,res)=>{
   try{
     return ok(res,await categoryService.update(req.params.id,req.body));
   }catch(error){
     throw normalizeCategoryWriteError(error);
   }
 },
 categoryDelete:async(req,res)=>{const deleted=await categories.remove(req.params.id);if(!deleted)throw Object.assign(new Error('Kategori tidak ditemukan.'),{status:404,code:'CATEGORY_NOT_FOUND',expose:true});await recordOwnerAudit(req,{action:'DELETE_CATEGORY',entityType:'category',entityId:deleted.id,metadata:{name:deleted.name,slug:deleted.slug}});return ok(res,deleted)},
 orders:async(req,res)=>ok(res,await require('../repositories/orders.repository').adminList(req.query)),
 orderStatus:async(req,res)=>{const o=await orders.ownerUpdateStatus(req.user.id,req.params.id,req.body.status);await require('../services/audit.service').record(req,{action:'OWNER_ORDER_STATUS',entityType:'order',entityId:req.params.id,metadata:{status:req.body.status}});return ok(res,o)},
 payments:async(req,res)=>ok(res,await require('../repositories/payments.repository').list(req.query)),
 deposits:async(req,res)=>ok(res,await require('../repositories/deposits.repository').adminList(req.query)),
 users:async(req,res)=>ok(res,await users.list(req.query)),
 ban:async(req,res)=>{if(req.params.id===req.user.id)throw Object.assign(new Error('Owner tidak dapat membanned akun sendiri.'),{status:400,code:'SELF_ACTION_BLOCKED',expose:true});const target=await require('../repositories/profiles.repository').findById(req.params.id);if(target?.role==='OWNER')throw Object.assign(new Error('Akun OWNER lain membutuhkan prosedur khusus.'),{status:403,code:'OWNER_TARGET_PROTECTED',expose:true});const p=await users.changeStatus(req.params.id,'BANNED');await users.resetSessions(req.params.id);await require('../services/audit.service').record(req,{action:'BAN_USER',entityType:'profile',entityId:req.params.id});return ok(res,p)},
 unban:async(req,res)=>{const p=await users.changeStatus(req.params.id,'ACTIVE');await require('../services/audit.service').record(req,{action:'UNBAN_USER',entityType:'profile',entityId:req.params.id});return ok(res,p)},
 suspend:async(req,res)=>{if(req.params.id===req.user.id)throw Object.assign(new Error('Owner tidak dapat men-suspend akun sendiri.'),{status:400,code:'SELF_ACTION_BLOCKED',expose:true});const target=await require('../repositories/profiles.repository').findById(req.params.id);if(target?.role==='OWNER')throw Object.assign(new Error('Akun OWNER lain membutuhkan prosedur khusus.'),{status:403,code:'OWNER_TARGET_PROTECTED',expose:true});const p=await users.changeStatus(req.params.id,'SUSPENDED');await require('../services/audit.service').record(req,{action:'SUSPEND_USER',entityType:'profile',entityId:req.params.id});return ok(res,p)},
 unsuspend:async(req,res)=>{const p=await users.changeStatus(req.params.id,'ACTIVE');await require('../services/audit.service').record(req,{action:'UNSUSPEND_USER',entityType:'profile',entityId:req.params.id});return ok(res,p)},
 role:async(req,res)=>{if(req.params.id===req.user.id)throw Object.assign(new Error('Role akun aktif tidak dapat diubah sendiri.'),{status:400,code:'SELF_ACTION_BLOCKED',expose:true});if(req.body.role==='OWNER')throw Object.assign(new Error('Role OWNER hanya dapat diberikan melalui bootstrap Owner.'),{status:403,code:'OWNER_BOOTSTRAP_ONLY',expose:true});const target=await require('../repositories/profiles.repository').findById(req.params.id);if(target?.role==='OWNER' && req.body.role!=='OWNER')throw Object.assign(new Error('Role OWNER tidak dapat diturunkan melalui aksi ini.'),{status:403,code:'OWNER_TARGET_PROTECTED',expose:true});const p=await users.changeRole(req.params.id,req.body.role);await require('../services/audit.service').record(req,{action:'CHANGE_ROLE',entityType:'profile',entityId:req.params.id,metadata:{role:req.body.role}});return ok(res,p)},
 resetSessions:async(req,res)=>{await users.resetSessions(req.params.id);await require('../services/audit.service').record(req,{action:'RESET_SESSIONS',entityType:'profile',entityId:req.params.id});return ok(res,{})},
 deleteUser:async(req,res)=>{if(req.params.id===req.user.id)throw Object.assign(new Error('Owner tidak dapat menghapus/anonymize akun sendiri.'),{status:400,code:'SELF_ACTION_BLOCKED',expose:true});const target=await require('../repositories/profiles.repository').findById(req.params.id);if(target?.role==='OWNER')throw Object.assign(new Error('Akun OWNER dilindungi.'),{status:403,code:'OWNER_TARGET_PROTECTED',expose:true});const p=await users.anonymize(req.params.id);await users.resetSessions(req.params.id);await require('../services/audit.service').record(req,{action:'DELETE_USER',entityType:'profile',entityId:req.params.id});return ok(res,p)},
 tickets:async(req,res)=>ok(res,await tickets.adminList(req.query.status)),
 ticketReply:async(req,res)=>ok(res,await tickets.ownerReply(req.params.id,req.user.id,req.body.body)),
 ticketStatus:async(req,res)=>ok(res,await tickets.ownerSetStatus(req.params.id,req.body.status)),
 services:async(req,res)=>ok(res,await services.list(false)),
 serviceCreate:async(req,res)=>ok(res,await services.create(req.body),201),
 serviceUpdate:async(req,res)=>ok(res,await services.update(req.params.id,req.body)),
 settings:async(req,res)=>ok(res,{items:await settings.ownerSettings(),maintenance:await settings.maintenance()}),
 settingsSave:async(req,res)=>{const items=await settings.save(req.body.items||[]);await require('../services/audit.service').record(req,{action:'SETTINGS_CHANGE',entityType:'settings'});return ok(res,items)},
 maintenance:async(req,res)=>ok(res,await settings.maintenance()),
 maintenanceSave:async(req,res)=>{const m=await settings.setMaintenance(req.body);await require('../services/audit.service').record(req,{action:'MAINTENANCE_CHANGE',entityType:'maintenance',metadata:m});return ok(res,m)},
 activity:async(req,res)=>ok(res,await require('../repositories/audit.repository').list(500)),
 reports:async(req,res)=>ok(res,await analytics.period(req.query.period||'30d')),
 security:async(req,res)=>ok(res,{loginHistory:(await query('select * from login_history order by created_at desc limit 200')).rows}),
 roles:async(req,res)=>ok(res,await rolesRepo.list()),
 storage:async(req,res)=>ok(res,{publicBucket:loadEnv().PUBLIC_ASSET_BUCKET,privateBucket:loadEnv().PRIVATE_PRODUCT_BUCKET,userBucket:loadEnv().USER_UPLOAD_BUCKET,configured:true}),
 system:async(req,res)=>ok(res,{node:process.version,environment:loadEnv().NODE_ENV,uptime:process.uptime(),timestamp:new Date().toISOString()}),
 loginHistory:async(req,res)=>ok(res,await loginHistory.listAll()),
 messages:async(req,res)=>ok(res,await require('../repositories/messages.repository').listAll()),
 messageReply:async(req,res)=>{const user=await require('../repositories/profiles.repository').findById(req.params.userId);if(!user)throw Object.assign(new Error('User not found.'),{status:404,code:'USER_NOT_FOUND',expose:true});const m=await messages.create({user_id:user.id,sender_id:req.user.id,body:req.body.body});await require('../services/audit.service').record(req,{action:'SEND_MESSAGE',entityType:'message',entityId:m.id,metadata:{userId:user.id}});return ok(res,m,201)},
 faq:async(req,res)=>ok(res,await faq.listAll()),
 faqCreate:async(req,res)=>ok(res,await faq.create(req.body),201),
 faqUpdate:async(req,res)=>ok(res,await faq.update(req.params.id,req.body)),
 information:async(req,res)=>ok(res,await info.listAll()),
 informationCreate:async(req,res)=>ok(res,await info.create(req.body),201),
 informationUpdate:async(req,res)=>ok(res,await info.update(req.params.id,req.body)),
 notifications:async(req,res)=>ok(res,await notifications.adminList()),
 notificationCreate:async(req,res)=>{const item=req.body.user_id  ? await notifications.notify(req.body.user_id,{      type:req.body.type,      title:req.body.title,      body:req.body.body,      link:req.body.link    })  : await notifications.create({      user_id:null,      type:req.body.type,      title:req.body.title,      body:req.body.body,      link:req.body.link    });await require('../services/audit.service').record(req,{action:'CREATE_NOTIFICATION',entityType:'notification',entityId:item.id,metadata:{type:item.type,userId:item.user_id}});return ok(res,item,201)},
 notificationBroadcast:async(req,res)=>{const item=await notifications.create({user_id:null,type:req.body.type,title:req.body.title,body:req.body.body,link:req.body.link});await require('../services/audit.service').record(req,{action:'BROADCAST_NOTIFICATION',entityType:'notification',entityId:item.id,metadata:{type:item.type}});return ok(res,item,201)},
 refunds:async(req,res)=>ok(res,await require('../repositories/refunds.repository').list()),
 refund:async(req,res)=>ok(res,await require('../services/refund.service').refund(req.user.id,req.params.id,req.body.reason))
};


const UPLOAD_PROBE_BYTES=64*1024;

async function readUploadProbe(bucket,path){
  const url=await storage.signedUrl(bucket,path,120);

  const response=await fetch(url,{
    method:'GET',
    headers:{
      Range:`bytes=0-${UPLOAD_PROBE_BYTES-1}`
    },
    redirect:'error'
  });

  if(!response.ok){
    throw Object.assign(
      new Error('Tidak dapat membaca file upload dari Storage.'),
      {status:400,code:'UPLOAD_PROBE_FAILED',expose:true}
    );
  }

  if(!response.body||typeof response.body.getReader!=='function'){
    throw Object.assign(
      new Error('Storage upload probe tidak menyediakan body stream.'),
      {status:400,code:'UPLOAD_PROBE_FAILED',expose:true}
    );
  }

  const reader=response.body.getReader();
  const chunks=[];
  let total=0;

  try{
    while(total<UPLOAD_PROBE_BYTES){
      const {done,value}=await reader.read();
      if(done) break;

      const remaining=UPLOAD_PROBE_BYTES-total;
      const take=Math.min(value.byteLength,remaining);

      if(take>0){
        chunks.push(value.subarray(0,take));
        total+=take;
      }

      if(take<value.byteLength) break;
    }
  }finally{
    await reader.cancel().catch(()=>{});
  }

  if(total===0){
    throw Object.assign(
      new Error('File upload kosong atau tidak dapat dibaca.'),
      {status:400,code:'UPLOAD_EMPTY',expose:true}
    );
  }

  return Buffer.concat(chunks,total);
}

async function validateUploadedObject({
  bucket,
  path,
  contentType,
  originalName,
  mimeType,
  fileSize
}){
  const normalized=contentType==='THUMBNAIL'
    ?'THUMBNAIL'
    :contentType;

  const probe=await readUploadProbe(bucket,path);

  const detected=await validateFile({
    buffer:probe,
    originalname:originalName,
    mimetype:mimeType,
    size:fileSize
  },normalized);

  const declared=String(mimeType||'').toLowerCase();

  if(
    declared!=='application/octet-stream' &&
    detected.mime!==declared
  ){
    throw Object.assign(
      new Error('MIME file di Storage tidak cocok dengan MIME yang dideklarasikan.'),
      {
        status:400,
        code:'UPLOAD_CONTENT_MISMATCH',
        expose:true
      }
    );
  }

  return detected;
}

async function ownerUploadInit(req,res){
  const repo=require('../repositories/products.repository');
  const productRecord=await repo.findById(req.params.id);

  if(!productRecord){
    throw Object.assign(new Error('Product not found.'),{
      status:404,code:'PRODUCT_NOT_FOUND',expose:true
    });
  }

  if(productRecord.status==='ARCHIVED'){
    throw Object.assign(new Error('Produk ARCHIVED tidak dapat menerima upload.'),{
      status:400,code:'PRODUCT_ARCHIVED',expose:true
    });
  }

  const contentType=String(req.body.contentType||'FILE').toUpperCase();
  const allowed=['THUMBNAIL','VARIANT_ICON','FILE','IMAGE','VIDEO','AUDIO'];

  if(!allowed.includes(contentType)){
    throw Object.assign(new Error('Content type upload tidak didukung.'),{
      status:400,code:'INVALID_CONTENT_TYPE',expose:true
    });
  }

  if(contentType==='VARIANT_ICON'){
    const variantId=String(req.body.variantId||'').trim();
    if(!variantId||!(await repo.findVariant(req.params.id,variantId))){
      throw Object.assign(
        new Error('Varian produk tidak ditemukan atau tidak aktif.'),
        {status:400,code:'PRODUCT_VARIANT_INVALID',expose:true}
      );
    }
  }

  const originalName=String(req.body.originalName||'').trim();
  const mimeType=String(req.body.mimeType||'').toLowerCase();
  const fileSize=Number(req.body.fileSize||0);

  const env=loadEnv();
  const maxBytes=Math.floor(Number(env.MAX_UPLOAD_MB||100)*1024*1024);
  const thumbnailMax=Math.min(maxBytes,100*1024*1024);
  const variantIconMax=Math.min(maxBytes,5*1024*1024);

  if(!Number.isSafeInteger(fileSize)||fileSize<=0){
    throw Object.assign(new Error('Ukuran file tidak valid.'),{
      status:400,code:'INVALID_FILE_SIZE',expose:true
    });
  }

  if(fileSize>maxBytes){
    throw Object.assign(new Error(`File melebihi batas upload ${env.MAX_UPLOAD_MB} MB.`),{
      status:413,code:'UPLOAD_TOO_LARGE',expose:true
    });
  }

  if(contentType==='THUMBNAIL'&&fileSize>thumbnailMax){
    throw Object.assign(new Error('Ukuran thumbnail maksimal 100 MB.'),{
      status:413,code:'THUMBNAIL_TOO_LARGE',expose:true
    });
  }

  if(contentType==='VARIANT_ICON'&&fileSize>variantIconMax){
    throw Object.assign(new Error('Ukuran ikon varian maksimal 5 MB.'),{
      status:413,code:'VARIANT_ICON_TOO_LARGE',expose:true
    });
  }

  const descriptor=validateUploadDescriptor({
    originalName,
    mime:mimeType
  },contentType);

  const bucket=['THUMBNAIL','VARIANT_ICON'].includes(contentType)
    ?env.PUBLIC_ASSET_BUCKET
    :env.PRIVATE_PRODUCT_BUCKET;

  const path=`products/${req.params.id}/${crypto.randomUUID()}.${descriptor.extension}`;

  const signed=await storage.createSignedUploadUrl(bucket,path,false);

  return ok(res,{
    bucket,
    path,
    token:signed.token,
    signedUrl:signed.signedUrl,
    uploadEndpoint:storage.resumableUploadUrl(),
    expiresIn:7200,
    contentType,
    mimeType:descriptor.mime,
    originalName:descriptor.originalName,
    fileSize
  });
}

async function ownerUploadComplete(req,res){
  const repo=require('../repositories/products.repository');
  const env=loadEnv();
  const productId=req.params.id;
  const current=await repo.findById(productId);

  if(!current){
    throw Object.assign(new Error('Product not found.'),{
      status:404,code:'PRODUCT_NOT_FOUND',expose:true
    });
  }

  if(current.status==='ARCHIVED'){
    throw Object.assign(new Error('Produk ARCHIVED tidak dapat menerima content.'),{
      status:400,code:'PRODUCT_ARCHIVED',expose:true
    });
  }

  const contentType=String(req.body.contentType||'FILE').toUpperCase();
  const allowed=['THUMBNAIL','VARIANT_ICON','FILE','IMAGE','VIDEO','AUDIO'];

  if(!allowed.includes(contentType)){
    throw Object.assign(new Error('Content type upload tidak didukung.'),{
      status:400,code:'INVALID_CONTENT_TYPE',expose:true
    });
  }

  if(contentType==='VARIANT_ICON'){
    const variantId=String(req.body.variantId||'').trim();
    if(!variantId||!(await repo.findVariant(req.params.id,variantId))){
      throw Object.assign(
        new Error('Varian produk tidak ditemukan atau tidak aktif.'),
        {status:400,code:'PRODUCT_VARIANT_INVALID',expose:true}
      );
    }
  }

  const originalName=String(req.body.originalName||'').trim();
  const mimeType=String(req.body.mimeType||'').toLowerCase();
  const fileSize=Number(req.body.fileSize||0);
  const path=String(req.body.path||'');
  const prefix=`products/${productId}/`;
  const leaf=path.startsWith(prefix)?path.slice(prefix.length):'';

  if(
    !path.startsWith(prefix)||
    path.includes('..')||
    path.length>500||
    !/^[0-9a-f-]{36}\.[a-z0-9]+$/i.test(leaf)
  ){
    throw Object.assign(new Error('Upload path tidak valid.'),{
      status:400,code:'INVALID_UPLOAD_PATH',expose:true
    });
  }

  const maxBytes=Math.floor(Number(env.MAX_UPLOAD_MB||100)*1024*1024);
  const thumbnailMax=Math.min(maxBytes,100*1024*1024);
  const variantIconMax=Math.min(maxBytes,5*1024*1024);

  if(!Number.isSafeInteger(fileSize)||fileSize<=0){
    throw Object.assign(new Error('Ukuran file tidak valid.'),{
      status:400,code:'INVALID_FILE_SIZE',expose:true
    });
  }

  if(fileSize>maxBytes){
    throw Object.assign(new Error(`File melebihi batas upload ${env.MAX_UPLOAD_MB} MB.`),{
      status:413,code:'UPLOAD_TOO_LARGE',expose:true
    });
  }

  if(contentType==='THUMBNAIL'&&fileSize>thumbnailMax){
    throw Object.assign(new Error('Ukuran thumbnail maksimal 100 MB.'),{
      status:413,code:'THUMBNAIL_TOO_LARGE',expose:true
    });
  }

  if(contentType==='VARIANT_ICON'&&fileSize>variantIconMax){
    throw Object.assign(new Error('Ukuran ikon varian maksimal 5 MB.'),{
      status:413,code:'VARIANT_ICON_TOO_LARGE',expose:true
    });
  }

  const descriptor=validateUploadDescriptor({
    originalName,
    mime:mimeType
  },contentType);

  if(!leaf.toLowerCase().endsWith('.'+descriptor.extension.toLowerCase())){
    throw Object.assign(new Error('Extension path dan file tidak cocok.'),{
      status:400,code:'UPLOAD_EXTENSION_MISMATCH',expose:true
    });
  }

  const expectedBucket=['THUMBNAIL','VARIANT_ICON'].includes(contentType)
    ?env.PUBLIC_ASSET_BUCKET
    :env.PRIVATE_PRODUCT_BUCKET;

  const existing=await storage.fileExists(expectedBucket,path);

  if(!existing){
    throw Object.assign(new Error('File belum ditemukan di Storage. Upload mungkin belum selesai.'),{
      status:400,code:'UPLOAD_NOT_FOUND',expose:true
    });
  }

  try{
    await validateUploadedObject({
      bucket:expectedBucket,
      path,
      contentType,
      originalName:descriptor.originalName,
      mimeType:descriptor.mime,
      fileSize
    });
  }catch(error){
    await storage.remove(expectedBucket,path).catch(()=>{});
    throw error;
  }

  const actualFileInfo=await storage.fileInfo(expectedBucket,path);
  const actualFileSize=Number(actualFileInfo?.size||0);

  if(!Number.isSafeInteger(actualFileSize)||actualFileSize!==fileSize){
    await storage.remove(expectedBucket,path).catch(()=>{});
    throw Object.assign(new Error('Ukuran file di Storage tidak cocok dengan ukuran upload.'),{
      status:400,code:'UPLOAD_SIZE_MISMATCH',expose:true
    });
  }

  try{
    if(contentType==='THUMBNAIL'){
      const previousThumbnailPath=current.thumbnail_path||null;
      const updated=await repo.update(productId,{thumbnail_path:path});

      if(previousThumbnailPath && previousThumbnailPath!==path){
        const ref=(await query(
          'select 1 from products where thumbnail_path=$1 limit 1',
          [previousThumbnailPath]
        )).rowCount;

        if(!ref){
          await storage.remove(
            env.PUBLIC_ASSET_BUCKET,
            storage.publicObjectPath(previousThumbnailPath)
          ).catch(()=>{});
        }
      }

      await recordOwnerAudit(req,{action:'UPLOAD_PRODUCT_THUMBNAIL',
        entityType:'product',
        entityId:productId,
        metadata:{
          path,
          size:fileSize,
          mimeType:descriptor.mime
        }
      });

      return ok(res,{product:updated,path});
    }

    if(contentType==='VARIANT_ICON'){
      const variantId=String(req.body.variantId||'').trim();
      const result=variantId
        ?await repo.updateVariantIcon(productId,variantId,path)
        :null;

      if(!result){
        throw Object.assign(
          new Error('Varian produk tidak ditemukan atau tidak aktif.'),
          {status:400,code:'PRODUCT_VARIANT_INVALID',expose:true}
        );
      }

      if(result.previousIconPath&&result.previousIconPath!==path){
        await removeUnusedProductStorage(
          result.previousIconPath,
          env.PUBLIC_ASSET_BUCKET
        );
      }

      await recordOwnerAudit(req,{
        action:'UPLOAD_PRODUCT_VARIANT_ICON',
        entityType:'product_variant',
        entityId:variantId,
        metadata:{productId,path,size:fileSize,mimeType:descriptor.mime}
      });

      return ok(res,{variant:result.variant,path});
    }

    const variantId=String(req.body.variantId||'').trim()||null;
    const accessType=String(req.body.accessType||'PURCHASED').toUpperCase();

    if(variantId){
      const variant=await repo.findVariant(productId,variantId);

      if(!variant){
        throw Object.assign(
          new Error('Varian produk tidak ditemukan atau tidak aktif.'),
          {status:400,code:'PRODUCT_VARIANT_INVALID',expose:true}
        );
      }

      if(accessType!=='PURCHASED'){
        throw Object.assign(
          new Error('Konten khusus varian hanya boleh diatur sebagai Hanya pembeli.'),
          {status:400,code:'PRODUCT_VARIANT_CONTENT_PRIVATE',expose:true}
        );
      }
    }

    const content=await repo.addContent({
      product_id:productId,
      variant_id:variantId,
      type:contentType,
      title:req.body.title||descriptor.originalName,
      description:req.body.description||null,
      storage_path:path,
      mime_type:descriptor.mime,
      file_size:fileSize,
      sort_order:Number(req.body.sortOrder||0),
      is_preview:accessType==='PREVIEW',
      access_type:accessType
    });

    await recordOwnerAudit(req,{action:'CREATE_PRODUCT_CONTENT_UPLOAD',
      entityType:'product_content',
      entityId:content.id,
      metadata:{
        productId,
        type:contentType,
        path,
        size:fileSize,
        mimeType:descriptor.mime
      }
    });

    return ok(res,content,201);
  }catch(error){
    await storage.remove(expectedBucket,path).catch(()=>{});
    throw error;
  }
}


function providerUploadError(code,message,status=400){
  return Object.assign(
    new Error(message),
    {status,code,expose:true}
  );
}

function providerUploadIdentity(req){
  const type=String(req.params.type||'');
  const productId=String(req.params.productId||'');

  if(!['digital','game','sprintpedia'].includes(type)){
    throw providerUploadError(
      'INVALID_DWIGITAL_PROVIDER_TYPE',
      'Tipe provider tidak didukung.'
    );
  }

  if(!/^[A-Za-z0-9_-]{1,128}$/.test(productId)){
    throw providerUploadError(
      'INVALID_DWIGITAL_PRODUCT_ID',
      'ID produk provider tidak valid.'
    );
  }

  return {type,productId};
}

async function ownerProviderUploadInit(req,res){
  const {type,productId}=providerUploadIdentity(req);
  const repo=type==='sprintpedia'
    ?require('../repositories/sprintpedia-catalog.repository')
    :require('../repositories/dwigital-display.repository');
  const current=type==='sprintpedia'
    ?await repo.findOwnerProduct(productId)
    :await repo.findProviderProduct(type,productId);

  if(!current){
    throw providerUploadError(
      'DWIGITAL_PROVIDER_PRODUCT_NOT_FOUND',
      'Produk provider tidak ditemukan.',
      404
    );
  }

  const contentType=String(req.body.contentType||'').toUpperCase();

  if(!['THUMBNAIL','VARIANT_ICON'].includes(contentType)){
    throw providerUploadError(
      'INVALID_DWIGITAL_MEDIA_TYPE',
      'Tipe media tidak didukung.'
    );
  }

  const variantId=String(req.body.variantId||'').trim()||null;

  if(
    contentType==='VARIANT_ICON' &&
    (!variantId||!current.variants.some(v=>(v.variant_id||v.service_id)===variantId))
  ){
    throw providerUploadError(
      'DWIGITAL_PROVIDER_VARIANT_NOT_FOUND',
      'Varian provider tidak ditemukan.'
    );
  }

  if(contentType==='THUMBNAIL'&&variantId){
    throw providerUploadError(
      'INVALID_DWIGITAL_MEDIA_TARGET',
      'Cover produk tidak menggunakan target varian.'
    );
  }

  const originalName=String(req.body.originalName||'').trim();
  const mimeType=String(req.body.mimeType||'').toLowerCase();
  const fileSize=Number(req.body.fileSize||0);
  const env=loadEnv();
  const maxBytes=Math.floor(Number(env.MAX_UPLOAD_MB||100)*1024*1024);
  const imageMax=contentType==='VARIANT_ICON'
    ?Math.min(maxBytes,5*1024*1024)
    :Math.min(maxBytes,100*1024*1024);

  if(!Number.isSafeInteger(fileSize)||fileSize<=0){
    throw providerUploadError('INVALID_FILE_SIZE','Ukuran file tidak valid.');
  }

  if(fileSize>imageMax){
    throw providerUploadError(
      contentType==='VARIANT_ICON'?'VARIANT_ICON_TOO_LARGE':'THUMBNAIL_TOO_LARGE',
      contentType==='VARIANT_ICON'
        ?'Ukuran ikon varian maksimal 5 MB.'
        :'Ukuran cover maksimal 100 MB.',
      413
    );
  }

  const descriptor=validateUploadDescriptor(
    {originalName,mime:mimeType},
    contentType
  );

  const bucket=env.PUBLIC_ASSET_BUCKET;
  const path=type==='sprintpedia'
    ?`sprintpedia/${productId}/${crypto.randomUUID()}.${descriptor.extension}`
    :`dwigital/${type}/${productId}/${crypto.randomUUID()}.${descriptor.extension}`;
  const signed=await storage.createSignedUploadUrl(bucket,path,false);

  return ok(res,{
    bucket,
    path,
    token:signed.token,
    signedUrl:signed.signedUrl,

    expiresIn:7200,
    contentType,
    mimeType:descriptor.mime,
    originalName:descriptor.originalName,
    fileSize
  });
}

async function ownerProviderUploadComplete(req,res){
  const {type,productId}=providerUploadIdentity(req);
  const repo=type==='sprintpedia'
    ?require('../repositories/sprintpedia-catalog.repository')
    :require('../repositories/dwigital-display.repository');
  const current=type==='sprintpedia'
    ?await repo.findOwnerProduct(productId)
    :await repo.findProviderProduct(type,productId);

  if(!current){
    throw providerUploadError(
      'DWIGITAL_PROVIDER_PRODUCT_NOT_FOUND',
      'Produk provider tidak ditemukan.',
      404
    );
  }

  const contentType=String(req.body.contentType||'').toUpperCase();

  if(!['THUMBNAIL','VARIANT_ICON'].includes(contentType)){
    throw providerUploadError(
      'INVALID_DWIGITAL_MEDIA_TYPE',
      'Tipe media tidak didukung.'
    );
  }

  const variantId=String(req.body.variantId||'').trim()||null;

  if(
    contentType==='VARIANT_ICON' &&
    (!variantId||!current.variants.some(v=>(v.variant_id||v.service_id)===variantId))
  ){
    throw providerUploadError(
      'DWIGITAL_PROVIDER_VARIANT_NOT_FOUND',
      'Varian provider tidak ditemukan.'
    );
  }

  if(contentType==='THUMBNAIL'&&variantId){
    throw providerUploadError(
      'INVALID_DWIGITAL_MEDIA_TARGET',
      'Cover produk tidak menggunakan target varian.'
    );
  }

  const originalName=String(req.body.originalName||'').trim();
  const mimeType=String(req.body.mimeType||'').toLowerCase();
  const fileSize=Number(req.body.fileSize||0);
  const path=String(req.body.path||'');
  const prefix=type==='sprintpedia'
    ?`sprintpedia/${productId}/`
    :`dwigital/${type}/${productId}/`;
  const leaf=path.startsWith(prefix)?path.slice(prefix.length):'';

  if(
    !path.startsWith(prefix)||
    path.includes('..')||
    path.length>500||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.[a-z0-9]+$/i.test(leaf)
  ){
    throw providerUploadError('INVALID_UPLOAD_PATH','Upload path tidak valid.');
  }

  const env=loadEnv();
  const maxBytes=Math.floor(Number(env.MAX_UPLOAD_MB||100)*1024*1024);
  const imageMax=contentType==='VARIANT_ICON'
    ?Math.min(maxBytes,5*1024*1024)
    :Math.min(maxBytes,100*1024*1024);

  if(!Number.isSafeInteger(fileSize)||fileSize<=0){
    throw providerUploadError('INVALID_FILE_SIZE','Ukuran file tidak valid.');
  }

  if(fileSize>imageMax){
    throw providerUploadError(
      contentType==='VARIANT_ICON'?'VARIANT_ICON_TOO_LARGE':'THUMBNAIL_TOO_LARGE',
      'Ukuran file melebihi batas.',
      413
    );
  }

  const descriptor=validateUploadDescriptor(
    {originalName,mime:mimeType},
    contentType
  );

  if(!leaf.toLowerCase().endsWith('.'+descriptor.extension.toLowerCase())){
    throw providerUploadError(
      'UPLOAD_EXTENSION_MISMATCH',
      'Extension path dan file tidak cocok.'
    );
  }

  const bucket=env.PUBLIC_ASSET_BUCKET;

  if(!(await storage.fileExists(bucket,path))){
    throw providerUploadError(
      'UPLOAD_NOT_FOUND',
      'File belum ditemukan di Storage.'
    );
  }

  try{
    await validateUploadedObject({
      bucket,
      path,
      contentType,
      originalName:descriptor.originalName,
      mimeType:descriptor.mime,
      fileSize
    });
  }catch(error){
    await storage.remove(bucket,path).catch(()=>{});
    throw error;
  }

  const actualFileInfo=await storage.fileInfo(bucket,path);
  const actualFileSize=Number(actualFileInfo?.size||0);

  if(!Number.isSafeInteger(actualFileSize)||actualFileSize!==fileSize){
    await storage.remove(bucket,path).catch(()=>{});
    throw providerUploadError(
      'UPLOAD_SIZE_MISMATCH',
      'Ukuran file di Storage tidak cocok.'
    );
  }

  let updated;

  try{
    updated=type==='sprintpedia'
      ?await repo.updateMediaPath(productId,{contentType,variantId,path})
      :await repo.updateMediaPath(type,productId,{contentType,variantId,path});
  }catch(error){
    await storage.remove(bucket,path).catch(()=>{});
    throw error;
  }

  if(!updated){
    await storage.remove(bucket,path).catch(()=>{});
    throw providerUploadError(
      'DWIGITAL_PROVIDER_MEDIA_TARGET_NOT_FOUND',
      'Target media provider tidak ditemukan.',
      404
    );
  }

  const previousPath=updated.previousPath;

  if(
    previousPath &&
    previousPath!==path &&
    !(await repo.isMediaReferenced(previousPath))
  ){
    await storage.remove(
      bucket,
      storage.publicObjectPath(previousPath)
    ).catch(()=>{});
  }

  await recordOwnerAudit(req,{
    action:contentType==='THUMBNAIL'
      ?(type==='sprintpedia'?'UPLOAD_SPRINTPEDIA_PRODUCT_COVER':'UPLOAD_DWIGITAL_PRODUCT_COVER')
      :(type==='sprintpedia'?'UPLOAD_SPRINTPEDIA_VARIANT_ICON':'UPLOAD_DWIGITAL_VARIANT_ICON'),
    entityType:contentType==='THUMBNAIL'
      ?(type==='sprintpedia'?'sprintpedia_display_product':'dwigital_display_product')
      :(type==='sprintpedia'?'sprintpedia_display_variant':'dwigital_display_variant'),
    entityId:null,
    metadata:{type,productId,variantId,path,size:fileSize,mimeType:descriptor.mime}
  });

  return ok(res,{path,contentType,variantId});
}


module.exports={authController,productController,cartController,orderController,dwigitalOrderController,sprintpediaOrderController,paymentController,depositController,deliveryController,profileController,ticketController,notificationController,serviceController,messageController,contentController,ownerController,ownerUploadInit,ownerUploadComplete,ownerProviderUploadInit,ownerProviderUploadComplete};
