const {providerError}=require('./sprintpedia.service');
const defaultRepository=require('../../repositories/sprintpedia-orders.repository');
const defaultCatalogRepository=require('../../repositories/sprintpedia-catalog.repository');
const {loadEnv}=require('../../config/env');
const {toProviderBalanceUnits}=require('./provider-balance.service');
const {getBuatQrisReadiness,BUATQRIS_MAXIMUM_AMOUNT,isValidBuatQrisAmount}=require('../../config/payment');
const {encrypt,decrypt,randomId}=require('../../utils/crypto');

function orderError(code,message,status=400){
  const error=new Error(message);
  error.code=code;
  error.status=status;
  error.expose=true;
  return error;
}

function cleanText(value,name,maxLength){
  if(typeof value!=='string')throw orderError('SPRINTPEDIA_ORDER_INPUT_INVALID',`${name} wajib diisi.`);
  const hasControlCharacter=Array.from(value).some(character=>{
    const code=character.codePointAt(0);
    return (code<32&&code!==9&&code!==10&&code!==13)||code===127;
  });
  if(value.length>maxLength||hasControlCharacter){
    throw orderError('SPRINTPEDIA_ORDER_INPUT_INVALID',`${name} tidak valid.`);
  }
  return value;
}

const SPRINTPEDIA_MARKUP_PERCENT=50;
const SPRINTPEDIA_WALLET_CONFIRMATION_TIMEOUT_MS=5*60*1000;

function isSprintpediaQrisEligible(serviceAmount){
  return isValidBuatQrisAmount(serviceAmount);
}

function calculateOrderPrice(service,quantity,{transactionCost=0}={}){
  const supplierPrice=Number(service?.supplier_price??service?.price);
  const supplierPriceUnit=String(service?.supplier_price_unit||'');
  const amount=Number(quantity);
  const fee=Number(transactionCost);
  const minimum=Number(service?.minimum_quantity??service?.min);
  const maximum=Number(service?.maximum_quantity??service?.max);
  if(supplierPriceUnit!=='per_1000'||!Number.isSafeInteger(supplierPrice)||supplierPrice<0||
    !Number.isSafeInteger(amount)||!Number.isSafeInteger(minimum)||!Number.isSafeInteger(maximum)||
    amount<minimum||amount>maximum||minimum<1||maximum<minimum||
    !Number.isSafeInteger(fee)||fee<0){
    throw orderError('SPRINTPEDIA_PRICE_INPUT_INVALID','Harga atau quantity layanan tidak valid.');
  }
  const numerator=BigInt(supplierPrice)*BigInt(amount);
  const supplierCostBig=(numerator+999n)/1000n;
  const markupBig=(supplierCostBig*BigInt(SPRINTPEDIA_MARKUP_PERCENT)+99n)/100n;
  const preTransactionTotalBig=supplierCostBig+markupBig;
  const totalBig=preTransactionTotalBig+BigInt(fee);
  if(supplierCostBig>BigInt(Number.MAX_SAFE_INTEGER)||totalBig>BigInt(Number.MAX_SAFE_INTEGER)){
    throw orderError('SPRINTPEDIA_PRICE_OVERFLOW','Total harga layanan berada di luar batas aman.');
  }
  const supplierCost=Number(supplierCostBig);
  const markup=Number(markupBig);
  const preTransactionTotal=Number(preTransactionTotalBig);
  const total=Number(totalBig);
  return {
    supplierPricePerThousand:supplierPrice,
    supplierPriceUnit,
    quantity:amount,
    supplierCost,
    transactionCost:fee,
    markupPercentage:SPRINTPEDIA_MARKUP_PERCENT,
    markupAmount:markup,
    preTransactionTotal,
    customerTotal:total,
    netProfit:markup,
    rounding:'ceil-rupiah'
  };
}

async function assertSupplierCatalogFresh(catalog=defaultCatalogRepository,{now=Date.now(),
  intervalMinutes=loadEnv().SPRINTPEDIA_SYNC_INTERVAL_MINUTES}={}){
  if(typeof catalog?.getSyncState!=='function'){
    throw providerError('SPRINTPEDIA_CATALOG_UNVERIFIED','Katalog harga Sprintpedia belum dapat diverifikasi. Coba lagi setelah sinkronisasi berhasil.',503);
  }
  const state=await catalog.getSyncState();
  const lastSyncedAt=Date.parse(state?.last_synced_at||'');
  const nextSyncAt=Date.parse(state?.next_sync_at||'');
  const maxAgeMinutes=Math.max(60,Math.min(10080,Number(intervalMinutes)||360));
  if(!Number.isFinite(lastSyncedAt)||lastSyncedAt>now||now-lastSyncedAt>maxAgeMinutes*60_000||
    !Number.isFinite(nextSyncAt)||nextSyncAt<=now||state?.last_error_code){
    throw providerError('SPRINTPEDIA_CATALOG_STALE','Harga SprintPedia sedang diperbarui karena katalog provider belum terverifikasi. Pesanan belum dibuat atau ditagih; coba lagi setelah sinkronisasi berhasil.',503);
  }
  return state;
}

async function ensureSupplierCatalogFresh(catalog=defaultCatalogRepository,options={}){
  try{return await assertSupplierCatalogFresh(catalog,options);}
  catch(error){
    if(!['SPRINTPEDIA_CATALOG_STALE','SPRINTPEDIA_CATALOG_UNVERIFIED'].includes(error?.code))throw error;
    const refresh=options.refreshCatalog||(()=>require('../../jobs/sprintpedia-catalog-sync.job').runSprintpediaCatalogSync());
    try{await refresh();}
    catch(syncError){
      require('../../config/logging').log('warn','sprintpedia_catalog_on_demand_sync_failed',{
        code:String(syncError?.code||'SPRINTPEDIA_SYNC_FAILED').slice(0,64)
      });
      throw error;
    }
    return assertSupplierCatalogFresh(catalog,options);
  }
}

function getSprintpediaPriceQuote(service,quantity){
  if(!service||service.is_active===false||service.source_active===false||service.variant_active===false||
    service.product_active===false||service.category_active===false||service.platform_active===false){
    throw orderError('SPRINTPEDIA_SERVICE_UNAVAILABLE','Layanan Sprintpedia tidak tersedia.',404);
  }
  const quote=calculateOrderPrice(service,quantity);
  return quote;
}

function validateOrderInput(service,input={}){
  if(!service||service.is_active===false||service.source_active===false||service.display_active===false){
    throw orderError('SPRINTPEDIA_SERVICE_UNAVAILABLE','Layanan Sprintpedia tidak tersedia.',409);
  }
  const serviceId=String(service.service_id||service.serviceId||'');
  if(!/^\d+$/.test(serviceId))throw orderError('SPRINTPEDIA_SERVICE_ID_INVALID','ID layanan Sprintpedia tidak valid.');
  const type=String(service.provider_type||service.type||'');
  if(!['primary','custom_comments'].includes(type)){
    throw orderError('SPRINTPEDIA_SERVICE_TYPE_UNSUPPORTED','Tipe layanan Sprintpedia belum didukung.',409);
  }
  const target=cleanText(String(input.target??''),'Target',2048);
  if(!target.trim())throw orderError('SPRINTPEDIA_TARGET_REQUIRED','Target wajib diisi.');
  const quantity=Number(input.quantity);
  const minimum=Number(service.minimum_quantity??service.min);
  const maximum=Number(service.maximum_quantity??service.max);
  if(!Number.isSafeInteger(quantity)||!Number.isSafeInteger(minimum)||!Number.isSafeInteger(maximum)||
    minimum<1||maximum<minimum||quantity<minimum||quantity>maximum){
    throw orderError('SPRINTPEDIA_QUANTITY_INVALID',`Quantity harus berupa bilangan bulat antara ${minimum} dan ${maximum}.`);
  }
  const params={service:serviceId,target,quantity};
  if(type==='custom_comments'){
    const comments=cleanText(String(input.customComments??''),'Daftar komentar',20000);
    if(!comments.trim()||!comments.split(/\r?\n/).some(line=>line.trim())){
      throw orderError('SPRINTPEDIA_COMMENTS_REQUIRED','Daftar komentar wajib diisi.');
    }
    params.custom_comments=comments;
  }
  if(input.customLink!==undefined&&input.customLink!==null&&String(input.customLink)!==''){
    params.custom_link=cleanText(String(input.customLink),'Custom link',2048);
  }
  return params;
}

function getSprintpediaCheckoutReadiness(env={},gatewayReadiness=getBuatQrisReadiness(env,{paymentMode:'LIVE'})){
  const depositRequestFormat=['application/json','application/x-www-form-urlencoded']
    .includes(String(env.SPRINTPEDIA_REQUEST_CONTENT_TYPE||'').trim().toLowerCase());
  const deposit={ready:Boolean(env.SPRINTPEDIA_SECRET_KEY&&env.SPRINTPEDIA_API_KEY&&depositRequestFormat)};
  const orderAcceptance={
    ready:env.SPRINTPEDIA_ORDERABILITY_ENABLED===true&&
      env.SPRINTPEDIA_ORDER_REQUEST_VERIFIED===true&&
      env.SPRINTPEDIA_ORDER_CHARGE_VERIFIED===true&&Boolean(env.ENCRYPTION_KEY),
    orderability:env.SPRINTPEDIA_ORDERABILITY_ENABLED===true,
    requestVerification:env.SPRINTPEDIA_ORDER_REQUEST_VERIFIED===true,
    chargeVerification:env.SPRINTPEDIA_ORDER_CHARGE_VERIFIED===true,
    encryption:Boolean(env.ENCRYPTION_KEY),
    blockers:[]
  };
  if(env.SPRINTPEDIA_ORDERABILITY_ENABLED!==true)orderAcceptance.blockers.push('orderability');
  if(env.SPRINTPEDIA_ORDER_REQUEST_VERIFIED!==true)orderAcceptance.blockers.push('order_request_verification');
  if(env.SPRINTPEDIA_ORDER_CHARGE_VERIFIED!==true)orderAcceptance.blockers.push('order_charge_verification');
  if(!env.ENCRYPTION_KEY)orderAcceptance.blockers.push('order_encryption');

  const supplierBalance={ready:env.SPRINTPEDIA_BALANCE_VERIFIED===true};
  const reservation={ready:env.SPRINTPEDIA_BALANCE_RESERVATION_VERIFIED===true};
  const supplierSubmission={ready:env.SPRINTPEDIA_ORDER_SUBMISSION_ENABLED===true};
  const fulfillmentBlockers=[];
  if(!supplierBalance.ready)fulfillmentBlockers.push('supplier_balance');
  if(!reservation.ready)fulfillmentBlockers.push('supplier_reservation');
  if(!supplierSubmission.ready)fulfillmentBlockers.push('supplier_submission');
  const fulfillment={ready:fulfillmentBlockers.length===0,blockers:fulfillmentBlockers};
  const checkoutBlockers=[...orderAcceptance.blockers,...fulfillmentBlockers];
  const checkout={ready:checkoutBlockers.length===0,blockers:checkoutBlockers};
  const gateway={ready:gatewayReadiness.ready===true,paymentMode:gatewayReadiness.paymentMode||'LIVE',blockers:[...(gatewayReadiness.blockers||[])]};
  const sprintpediaBuatQrisGate={ready:env.SPRINTPEDIA_BUATQRIS_ENABLED===true};
  const gatewayBlockers=[...gateway.blockers];
  if(!sprintpediaBuatQrisGate.ready)gatewayBlockers.push('sprintpedia_buatqris_gate');
  const buatQrisCheckout={
    ready:checkout.ready&&gateway.ready&&sprintpediaBuatQrisGate.ready,
    blockers:[...checkoutBlockers,...gatewayBlockers]
  };
  return {gateway,deposit,sprintpediaBuatQrisGate,orderAcceptance,supplierBalance,reservation,supplierSubmission,fulfillment,checkout,buatQrisCheckout};
}

function createSprintpediaPurchaseService(dependencies={}){
  const env=dependencies.env||loadEnv();
  const orders=dependencies.repository||defaultRepository;
  const catalog=dependencies.catalogRepository||defaultCatalogRepository;
  const payments=dependencies.payment||require('../payment/payment.service');
  const paymentRepository=dependencies.paymentRepository||require('../../repositories/payments.repository');
  const telegram=dependencies.telegram||require('../telegram/order-notification.service');
  const refreshCatalog=dependencies.refreshCatalog;
  let provider=dependencies.provider||null;
  const encryptionKey=String(env.ENCRYPTION_KEY||'');

  function assertPurchaseEnabled(method){
    const readiness=getSprintpediaCheckoutReadiness(env);
    if(!readiness.checkout.ready){
      throw providerError('SPRINTPEDIA_PURCHASE_DISABLED','Checkout Sprintpedia belum dibuka karena prasyarat acceptance atau fulfillment belum lengkap.',503);
    }
    if(method==='GATEWAY'&&!readiness.buatQrisCheckout.ready){
      throw providerError('SPRINTPEDIA_BUATQRIS_DISABLED','Pembayaran BuatQris Sprintpedia belum tersedia.',503);
    }
    if(!encryptionKey)throw providerError('SPRINTPEDIA_ORDER_ENCRYPTION_UNAVAILABLE','Kunci enkripsi order belum tersedia.',503);
  }

  async function createOrder(input={}){
    if(!provider){
      const {createSprintpediaClient}=require('./sprintpedia.service');
      provider=createSprintpediaClient({
        secretKey:env.SPRINTPEDIA_SECRET_KEY,
        apiKey:env.SPRINTPEDIA_API_KEY,
        contentType:env.SPRINTPEDIA_REQUEST_CONTENT_TYPE,
        orderRequestVerified:env.SPRINTPEDIA_ORDER_REQUEST_VERIFIED,
        orderChargeVerified:env.SPRINTPEDIA_ORDER_CHARGE_VERIFIED,
        orderSubmissionEnabled:env.SPRINTPEDIA_ORDER_SUBMISSION_ENABLED
      });
    }
    const userId=String(input.userId||'');
    const idempotencyKey=String(input.idempotencyKey||'');
    const method=String(input.paymentMethod||'').toUpperCase();
    if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(userId)||
      idempotencyKey.length<8||idempotencyKey.length>100||!['BALANCE','GATEWAY'].includes(method)){
      throw orderError('SPRINTPEDIA_CHECKOUT_INVALID','Data checkout Sprintpedia tidak valid.');
    }
    assertPurchaseEnabled(method);
    await ensureSupplierCatalogFresh(catalog,{intervalMinutes:env.SPRINTPEDIA_SYNC_INTERVAL_MINUTES,refreshCatalog});
    const service=await catalog.findOrderableService(String(input.serviceId||''));
    if(!service||service.is_orderable!==true||service.source_active!==true||service.variant_active!==true||
      service.product_active!==true||service.category_active!==true||service.platform_active!==true){
      throw orderError('SPRINTPEDIA_SERVICE_UNAVAILABLE','Layanan Sprintpedia tidak tersedia.',409);
    }
    const parameters=validateOrderInput({
      ...service,service_id:service.service_id,is_active:service.source_active,
      source_active:service.source_active,display_active:service.variant_active
    },input);
    const baseQuote=calculateOrderPrice(service,parameters.quantity);
    if(method==='GATEWAY'&&String(env.PAYMENT_PROVIDER||'').toLowerCase()==='buatqris'&&
      !isSprintpediaQrisEligible(baseQuote.customerTotal)){
      const amountMessage=baseQuote.customerTotal>BUATQRIS_MAXIMUM_AMOUNT
        ?'Maksimum transaksi QRIS adalah Rp1.000.000. Pilih Wallet atau kurangi quantity layanan.'
        :'Nominal layanan QRIS minimum adalah Rp1.000. Pilih Wallet atau tingkatkan quantity layanan.';
      throw orderError('BUATQRIS_INVALID_AMOUNT',
        amountMessage,400);
    }
    const expectedPreTransactionTotal=Number(input.expectedPreTransactionTotal);
    if(!Number.isSafeInteger(expectedPreTransactionTotal)||expectedPreTransactionTotal!==baseQuote.preTransactionTotal){
      throw orderError('SPRINTPEDIA_PRICE_CHANGED','Harga layanan berubah. Periksa estimasi terbaru sebelum checkout.',409);
    }
    // BuatQris returns the actual buyer total. Never estimate its account fee here.
    const quote=baseQuote;
    const orderNumber=`JYR-${new Date().toISOString().slice(0,10).replace(/-/g,'')}-${randomId().slice(-6).toUpperCase()}`;
    const created=await orders.createLocalOrder({
      userId,idempotencyKey,orderNumber,paymentMethod:method,serviceId:service.service_id,
      targetEncrypted:encrypt(JSON.stringify({target:parameters.target}),encryptionKey),
      customCommentsEncrypted:(parameters.custom_comments||parameters.custom_link)
        ?encrypt(JSON.stringify({
          custom_comments:parameters.custom_comments||'',
          custom_link:parameters.custom_link||''
        }),encryptionKey):null,
      quantity:parameters.quantity,supplierCostSnapshot:quote.supplierCost,
      transactionCostSnapshot:quote.transactionCost,marginSnapshot:quote.markupAmount,
      markupPercentageSnapshot:quote.markupPercentage,retailPriceSnapshot:quote.customerTotal
    });
    if(created.duplicate){
      const snapshot=created.order;
      const storedQuote={
        supplierCost:Number(snapshot.supplier_cost_snapshot),
        transactionCost:Number(snapshot.transaction_cost_snapshot),
        markupPercentage:snapshot.markup_percent_snapshot===null||snapshot.markup_percent_snapshot===undefined?null:Number(snapshot.markup_percent_snapshot),
        markupAmount:Number(snapshot.margin_snapshot),
        preTransactionTotal:Number(snapshot.supplier_cost_snapshot)+Number(snapshot.margin_snapshot),
        customerTotal:Number(snapshot.retail_price_snapshot),
        netProfit:Number(snapshot.retail_price_snapshot)-Number(snapshot.supplier_cost_snapshot)-Number(snapshot.transaction_cost_snapshot)
      };
      let payment=null;
      if(method==='GATEWAY'){
        payment=await paymentRepository.findLatestForOrderForUser(created.order.id,userId);
        if(!payment){
          payment=await payments.createForOrder(userId,created.order,
            String(input.returnUrl||'/orders'),{paymentMode:'LIVE'});
        }
      }
      let fulfillment=null;
      const paidAt=Date.parse(snapshot.paid_at);
      const resumableWalletOrder=method==='BALANCE'&&snapshot.payment_method==='BALANCE'&&
        snapshot.status==='PAID'&&['not_submitted','pending_balance'].includes(snapshot.submission_state)&&
        Number.isFinite(paidAt)&&Date.now()-paidAt<SPRINTPEDIA_WALLET_CONFIRMATION_TIMEOUT_MS;
      if(resumableWalletOrder){
        await orders.markPaymentVerified(snapshot.id);
        try{
          fulfillment=await fulfillPaidSupplierOrder({orderId:snapshot.id,repository:orders,provider});
        }catch(error){
          fulfillment={submitted:false,state:'deferred',code:error.code||'SPRINTPEDIA_FULFILLMENT_DEFERRED'};
        }
      }
      return {...created,quote:storedQuote,payment,fulfillment};
    }
    if(method==='BALANCE'){
      await telegram.notifyCreatedOrder(created,[{
        order_type:'sprintpedia',service_id:service.service_id,target:parameters.target,
        service_name:service.display_name||service.service_name||service.name||`Sprintpedia ${service.service_id}`,
        quantity:parameters.quantity
      }]).catch(()=>false);
      await orders.markPaymentVerified(created.order.id);
      let fulfillment;
      try{
        fulfillment=await fulfillPaidSupplierOrder({orderId:created.order.id,repository:orders,provider});
      }catch(error){
        fulfillment={submitted:false,state:'deferred',code:error.code||'SPRINTPEDIA_FULFILLMENT_DEFERRED'};
      }
      return {...created,quote,payment:null,fulfillment};
    }
    const payment=await payments.createForOrder(userId,created.order,
      String(input.returnUrl||'/orders'),{paymentMode:'LIVE'});
    const finalTotal=Number(payment.payment?.raw_reference?.totalAmount??payment.payment?.raw_reference?.total_amount);
    if(Number.isSafeInteger(finalTotal)&&finalTotal>=baseQuote.preTransactionTotal){
      const finalOrder={...created,order:{...created.order,total:finalTotal}};
      await telegram.notifyCreatedOrder(finalOrder,[{
        order_type:'sprintpedia',service_id:service.service_id,target:parameters.target,
        service_name:service.display_name||service.service_name||service.name||`Sprintpedia ${service.service_id}`,
        quantity:parameters.quantity
      }]).catch(()=>false);
    }
    return {...created,quote,payment,fulfillment:null};
  }

  return Object.freeze({createOrder});
}

async function fulfillPaidSupplierOrder({orderId,repository,provider}={}){
  if(!orderId||typeof repository?.claimSupplierSubmission!=='function'||
    typeof repository?.markSupplierSubmitted!=='function'||
    typeof repository?.markSubmissionUnknown!=='function'||
    typeof repository?.markSubmissionRejected!=='function'||
    typeof provider?.createOrder!=='function'){
    throw new TypeError('Repository order, provider, dan order ID wajib tersedia.');
  }
  if(provider.orderSubmissionEnabled!==true){
    throw providerError('SPRINTPEDIA_ORDER_SUBMISSION_DISABLED','Pengiriman order Sprintpedia sedang dinonaktifkan.',503);
  }
  const leaseToken=typeof repository.acquireSupplierProcessorLock==='function'
    ?await repository.acquireSupplierProcessorLock({leaseSeconds:120})
    :null;
  if(typeof repository.acquireSupplierProcessorLock==='function'&&!leaseToken){
    return {submitted:false,state:'processor_locked'};
  }
  try{
    const claim=await repository.claimSupplierSubmission(orderId);
    if(!claim?.claimed)return {submitted:false,state:claim?.state||'not_claimed'};
    let observedBalance;
    try{
      observedBalance=await verifySupplierBalance(provider,claim.supplierCostRequired);
      if(typeof repository.reserveSupplierCapital==='function'){
        const reservation=await repository.reserveSupplierCapital({orderId,requiredAmount:claim.supplierCostRequired,observedBalance});
        if(!reservation?.reserved){
          await repository.markSupplierPendingBalance({orderId,errorCode:'SPRINTPEDIA_INTERNAL_CAPITAL_RESERVED',confirmedShortage:true});
          return {submitted:false,state:'pending_balance',available:reservation?.available};
        }
        observedBalance=await verifySupplierBalance(provider,claim.supplierCostRequired);
        if(typeof repository.supplierReservationsCoveredByBalance==='function'&&
          !(await repository.supplierReservationsCoveredByBalance({observedBalance}))){
          await repository.markSupplierPendingBalance({orderId,errorCode:'SPRINTPEDIA_EXTERNAL_BALANCE_MISMATCH',confirmedShortage:true});
          return {submitted:false,state:'pending_balance'};
        }
      }
    }catch(error){
      if(typeof repository.markSupplierPendingBalance==='function'){
        const insufficient=error?.code==='SPRINTPEDIA_PROVIDER_BALANCE_INSUFFICIENT';
        const code=insufficient?error.code:'SPRINTPEDIA_PROVIDER_BALANCE_UNVERIFIED';
        await repository.markSupplierPendingBalance({orderId,errorCode:code,confirmedShortage:insufficient});
        return {submitted:false,state:'pending_balance'};
      }
      await repository.markSubmissionUnknown({orderId,errorCode:'SPRINTPEDIA_CAPITAL_RESERVATION_UNAVAILABLE'});
      throw error;
    }
    let result;
    try{
      result=await provider.createOrder(claim.parameters);
    }catch(error){
      if(error?.submissionUnknown===true||['SPRINTPEDIA_TIMEOUT','SPRINTPEDIA_NETWORK_ERROR','SPRINTPEDIA_INVALID_RESPONSE'].includes(error?.code)){
        await repository.markSubmissionUnknown({orderId,errorCode:error.code||'SPRINTPEDIA_RESULT_UNKNOWN'});
        return {submitted:false,state:'unknown'};
      }
      let balanceAfterRejection=null;
      try{
        const profile=await provider.getProfile();
        balanceAfterRejection=toProviderBalanceUnits(profile?.balance);
      }catch{
        // Without a post-rejection balance snapshot, the submission stays unknown.
      }
      if(balanceAfterRejection!==observedBalance){
        await repository.markSubmissionUnknown({orderId,errorCode:'SPRINTPEDIA_REJECTION_BALANCE_UNVERIFIED'});
        return {submitted:false,state:'unknown'};
      }
      await repository.markSubmissionRejected({orderId,errorCode:error?.code||'SPRINTPEDIA_ORDER_REJECTED',verifiedBalanceAfter:balanceAfterRejection});
      throw error;
    }
    let observedBalanceAfter=null;
    try{
      observedBalanceAfter=await provider.getProfile().then(profile=>
        toProviderBalanceUnits(profile?.balance)
      ).catch(()=>null);
      await repository.markSupplierSubmitted({
        orderId,supplierOrderId:result.supplierOrderId,supplierChargeRaw:result.supplierChargeRaw,
        observedBalanceAfter:observedBalanceAfter??null
      });
      return {submitted:true,state:'submitted',supplierOrderId:result.supplierOrderId};
    }catch{
      await repository.markSubmissionUnknown({orderId,errorCode:'SPRINTPEDIA_RESULT_PERSISTENCE_UNKNOWN',
        supplierOrderId:result.supplierOrderId,observedBalanceAfter});
      return {submitted:false,state:'unknown'};
    }
  }finally{
    if(leaseToken)await repository.releaseSupplierProcessorLock(leaseToken).catch(()=>{});
  }
}

async function verifySupplierBalance(provider,requiredAmount){
  if(!Number.isSafeInteger(requiredAmount)||requiredAmount<0||
    typeof provider?.getProfile!=='function'){
    throw providerError('SPRINTPEDIA_PROVIDER_BALANCE_UNVERIFIED','Saldo deposit Sprintpedia tidak dapat diverifikasi.',503);
  }
  let profile;
  try{profile=await provider.getProfile();}
  catch{
    throw providerError('SPRINTPEDIA_PROVIDER_BALANCE_UNVERIFIED','Saldo deposit Sprintpedia tidak dapat diverifikasi.',503);
  }
  const availableBalance=toProviderBalanceUnits(profile?.balance);
  if(availableBalance===null){
    throw providerError('SPRINTPEDIA_PROVIDER_BALANCE_UNVERIFIED','Saldo deposit Sprintpedia tidak dapat diverifikasi.',503);
  }
  if(availableBalance<requiredAmount){
    throw providerError('SPRINTPEDIA_PROVIDER_BALANCE_INSUFFICIENT','Saldo deposit Sprintpedia tidak mencukupi untuk pesanan ini.',409);
  }
  return availableBalance;
}

async function reconcilePaidPendingBalanceOrders({repository,provider,now=Date.now(),limit=25}={}){
  if(typeof repository?.listPaidOrdersPendingBalance!=='function'||
    typeof repository?.refundExpiredPendingBalance!=='function'){
    throw new TypeError('Repository rekonsiliasi saldo Sprintpedia wajib tersedia.');
  }
  const rows=await repository.listPaidOrdersPendingBalance({limit});
  let submitted=0,refunded=0,pending=0,errors=0;
  for(const row of rows){
    try{
      let enough=false;
      try{await verifySupplierBalance(provider,Number(row.supplier_cost_snapshot));enough=true;}
      catch(error){if(error?.code!=='SPRINTPEDIA_PROVIDER_BALANCE_INSUFFICIENT')throw error;}
      if(enough){
        const result=await fulfillPaidSupplierOrder({orderId:row.order_id,repository,provider});
        if(result.submitted)submitted++;
        else pending++;
      }else if(Date.parse(row.balance_shortage_at)+30*60*1000<=Number(now)){
        const result=await repository.refundExpiredPendingBalance(row.order_id);
        if(result?.refunded)refunded++;
        else pending++;
      }else pending++;
    }catch{errors++;}
  }
  return {scanned:rows.length,submitted,refunded,pending,errors};
}

async function recoverStaleSupplierSubmissions({repository,limit=25}={}){
  if(typeof repository?.recoverStaleSupplierSubmissions!=='function'){
    throw new TypeError('Repository pemulihan submission Sprintpedia wajib tersedia.');
  }
  const hasLease=typeof repository.acquireSupplierProcessorLock==='function';
  const token=hasLease?await repository.acquireSupplierProcessorLock({leaseSeconds:120}):null;
  if(hasLease&&!token)return {state:'processor_locked',ambiguous:0,requeuedBeforeSubmission:0};
  try{return await repository.recoverStaleSupplierSubmissions({limit});}
  finally{if(token)await repository.releaseSupplierProcessorLock(token).catch(()=>{});}
}

async function pollSupplierStatuses({repository,provider,limit=100}={}){
  if(typeof repository?.listOrdersForStatusPoll!=='function'||
    typeof repository?.updateSupplierStatus!=='function'||
    typeof provider?.getStatuses!=='function'){
    throw new TypeError('Repository status dan provider Sprintpedia wajib tersedia.');
  }
  const rows=await repository.listOrdersForStatusPoll({limit:Math.min(100,Math.max(1,Number(limit)||100))});
  if(!rows.length)return {scanned:0,updated:0,unknown:0};
  const ids=rows.map(row=>String(row.supplier_order_id||''));
  const response=await provider.getStatuses(ids);
  const data=response?.data;
  const statuses=new Map();
  if(data&&typeof data==='object'&&!Array.isArray(data)&&data.id!==undefined){
    statuses.set(String(data.id),data);
  }
  const batch=response?.orders;
  if(batch&&typeof batch==='object'&&!Array.isArray(batch)){
    for(const [id,value] of Object.entries(batch))statuses.set(String(id),value);
  }
  let updated=0;
  let unknown=0;
  const allowed=new Set(['Pending','Processing','Partial','Error','Success']);
  for(const row of rows){
    const snapshot=statuses.get(String(row.supplier_order_id));
    const status=String(snapshot?.status||'');
    if(!snapshot||!allowed.has(status)){
      unknown++;
      continue;
    }
    await repository.updateSupplierStatus(row.order_id,status,status);
    updated++;
  }
  return {scanned:rows.length,updated,unknown};
}

async function reconcilePaidSupplierOrders({repository,provider,limit=25}={}){
  if(typeof repository?.listPaidOrdersPendingSubmission!=='function'||
    typeof repository?.markPaymentVerified!=='function'){
    throw new TypeError('Repository rekonsiliasi order Sprintpedia tidak tersedia.');
  }
  const rows=await repository.listPaidOrdersPendingSubmission({limit});
  let submitted=0;
  let deferred=0;
  for(const row of rows){
    try{
      await repository.markPaymentVerified(row.order_id);
      const result=await fulfillPaidSupplierOrder({orderId:row.order_id,repository,provider});
      if(result.submitted)submitted++;
      else deferred++;
    }catch(error){
      deferred++;
      if(error?.code==='SPRINTPEDIA_ORDER_SUBMISSION_DISABLED'||
        error?.code==='SPRINTPEDIA_ORDER_REQUEST_UNVERIFIED'){
        break;
      }
      // A later cron run may retry only local pre-submission failures. Unknown
      // submissions are transitioned out of not_submitted and are never retried.
    }
  }
  return {scanned:rows.length,submitted,deferred};
}

async function getSupplierOrderForUser({orderId,userId,repository=defaultRepository,env=loadEnv()}={}){
  const row=await repository.findForUser(orderId,userId);
  if(!row)return null;
  let target;
  let customComments;
  let customLink='';
  try{
    target=String(JSON.parse(decrypt(row.target_encrypted,env.ENCRYPTION_KEY)).target||'');
    if(row.custom_comments_encrypted){
      const privateInput=decrypt(row.custom_comments_encrypted,env.ENCRYPTION_KEY);
      try{
        const parsed=JSON.parse(privateInput);
        if(parsed&&typeof parsed==='object'&&!Array.isArray(parsed)){
          customComments=String(parsed.custom_comments||'');
          customLink=String(parsed.custom_link||'');
        }else customComments=privateInput;
      }catch{customComments=privateInput;}
    }
  }catch{
    throw providerError('SPRINTPEDIA_ORDER_DATA_UNREADABLE','Data detail order tidak dapat dibaca.',503);
  }
  return {
    order_id:row.order_id,order_number:row.order_number,user_id:row.user_id,
    total:Number(row.total),payment_method:row.payment_method,
    order_status:row.order_status,paid_at:row.paid_at,
    order_created_at:row.order_created_at,service_id:row.service_id,
    product_name_snapshot:row.product_name_snapshot,
    sprintpedia_platform_name:row.sprintpedia_platform_name||null,
    service_name_snapshot:row.service_name_snapshot,
    refill_eligible:row.refill_eligible===true,
    cancel_eligible:row.cancel_eligible===true,
    provider_type_snapshot:row.provider_type_snapshot,
    quantity:Number(row.quantity),submission_state:row.submission_state,
    supplier_order_id:row.supplier_order_id===null||row.supplier_order_id===undefined?null:String(row.supplier_order_id),
    supplier_status:row.supplier_status,provider_status:row.provider_status,
    target,custom_comments:customComments||null,custom_link:customLink||null,
    supplier_cost_snapshot:row.supplier_cost_snapshot===null||row.supplier_cost_snapshot===undefined?null:Number(row.supplier_cost_snapshot),
    markup_percent_snapshot:row.markup_percent_snapshot===null||row.markup_percent_snapshot===undefined?null:Number(row.markup_percent_snapshot),
    markup_amount_snapshot:row.margin_snapshot===null||row.margin_snapshot===undefined?null:Number(row.margin_snapshot),
    pre_transaction_total_snapshot:row.supplier_cost_snapshot===null||row.supplier_cost_snapshot===undefined||row.margin_snapshot===null||row.margin_snapshot===undefined
      ?null:Number(row.supplier_cost_snapshot)+Number(row.margin_snapshot),
    transaction_cost_snapshot:Number(row.transaction_cost_snapshot||0),
    retail_price:Number(row.retail_price_snapshot)
  };
}

async function requestSupplierOrderAction({orderId,userId,action,repository=defaultRepository,provider}={}){
  if(!['refill','cancel'].includes(action))throw orderError('SPRINTPEDIA_ORDER_ACTION_INVALID','Aksi pesanan tidak valid.');
  if(typeof repository?.findForUser!=='function')throw new TypeError('Repository order Sprintpedia wajib tersedia.');
  const row=await repository.findForUser(orderId,userId);
  if(!row)throw orderError('SPRINTPEDIA_ORDER_NOT_FOUND','Pesanan tidak ditemukan.',404);
  const eligible=action==='cancel'?row.cancel_eligible===true:row.refill_eligible===true;
  const supplierOrderId=String(row.supplier_order_id||'');
  const status=String(row.provider_status||row.supplier_status||'').trim().toLowerCase();
  const successful=['success','completed'].includes(status);
  if(!eligible||!/^\d+$/.test(supplierOrderId)||!['submitted','unknown'].includes(row.submission_state)||
    (action==='cancel'&&successful)||(action==='refill'&&!successful)){
    throw orderError(`SPRINTPEDIA_${action.toUpperCase()}_UNAVAILABLE`,
      action==='cancel'?'Cancel tidak tersedia untuk pesanan ini.':'Refill tidak tersedia untuk pesanan ini.',409);
  }
  let activeProvider=provider;
  if(!activeProvider){
    const env=loadEnv();
    activeProvider=require('./sprintpedia.service').createSprintpediaClient({
      secretKey:env.SPRINTPEDIA_SECRET_KEY,
      apiKey:env.SPRINTPEDIA_API_KEY,
      contentType:env.SPRINTPEDIA_REQUEST_CONTENT_TYPE,
      orderRequestVerified:env.SPRINTPEDIA_ORDER_REQUEST_VERIFIED,
      orderChargeVerified:env.SPRINTPEDIA_ORDER_CHARGE_VERIFIED,
      orderSubmissionEnabled:env.SPRINTPEDIA_ORDER_SUBMISSION_ENABLED
    });
  }
  const providerAction=action==='cancel'?activeProvider.requestCancel:activeProvider.requestRefill;
  if(typeof providerAction!=='function')throw providerError('SPRINTPEDIA_ORDER_ACTION_UNAVAILABLE','Aksi pesanan belum tersedia.',503);
  await providerAction.call(activeProvider,supplierOrderId);
  return {accepted:true,action};
}

module.exports={SPRINTPEDIA_MARKUP_PERCENT,calculateOrderPrice,getSprintpediaPriceQuote,isSprintpediaQrisEligible,assertSupplierCatalogFresh,ensureSupplierCatalogFresh,validateOrderInput,getSprintpediaCheckoutReadiness,createSprintpediaPurchaseService,fulfillPaidSupplierOrder,pollSupplierStatuses,reconcilePaidSupplierOrders,reconcilePaidPendingBalanceOrders,recoverStaleSupplierSubmissions,getSupplierOrderForUser,requestSupplierOrderAction};
