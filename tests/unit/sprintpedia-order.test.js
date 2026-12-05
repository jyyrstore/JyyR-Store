const test=require('node:test');
const assert=require('node:assert/strict');
const {calculateOrderPrice,validateOrderInput,createSprintpediaPurchaseService,fulfillPaidSupplierOrder,pollSupplierStatuses,reconcilePaidPendingBalanceOrders,recoverStaleSupplierSubmissions,getSupplierOrderForUser,requestSupplierOrderAction,isSprintpediaQrisEligible,ensureSupplierCatalogFresh}=require('../../src/services/sprintpedia/order.service');
const {BUATQRIS_MINIMUM_AMOUNT,BUATQRIS_MAXIMUM_AMOUNT,isValidBuatQrisAmount}=require('../../src/config/payment');

const primary={service_id:'25',provider_type:'primary',minimum_quantity:10,maximum_quantity:100,is_active:true,source_active:true,display_active:true};
const comments={...primary,provider_type:'custom_comments'};


test('order detail exposes the provider order ID above supplier status data',async()=>{
  const {encrypt}=require('../../src/utils/crypto');
  const key=Buffer.alloc(32,7).toString('base64');
  const order=await getSupplierOrderForUser({orderId:'local-order',userId:'user-1',env:{ENCRYPTION_KEY:key},repository:{
    findForUser:async()=>({order_id:'local-order',order_number:'JYR-1',user_id:'user-1',total:243,payment_method:'BALANCE',
      order_status:'PROCESSING',service_id:'602',product_name_snapshot:'Platform',service_name_snapshot:'Service',
      provider_type_snapshot:'primary',quantity:100,submission_state:'submitted',supplier_order_id:'2051607',
      supplier_status:'completed',provider_status:'Success',target_encrypted:encrypt(JSON.stringify({target:'target'}),key),
      supplier_cost_snapshot:162,margin_snapshot:81,markup_percent_snapshot:50,transaction_cost_snapshot:0,retail_price_snapshot:243})
  }});
  assert.equal(order.supplier_order_id,'2051607');
  const template=require('node:fs').readFileSync('views/pages/order-detail.ejs','utf8');
  const sprintpediaBlock=template.slice(
    template.indexOf("else if(typeof sprintpediaOrder!=='undefined'&&sprintpediaOrder)"),
    template.indexOf('<% } else { %>',template.indexOf("else if(typeof sprintpediaOrder!=='undefined'&&sprintpediaOrder)"))
  );
  const providerIdRow=sprintpediaBlock.indexOf('Order ID provider');
  const supplierStatusRow=sprintpediaBlock.indexOf('Status supplier',providerIdRow);
  assert.ok(providerIdRow>=0&&supplierStatusRow>providerIdRow);
  assert.match(sprintpediaBlock,/<span>Produk<\/span>/);
  assert.match(sprintpediaBlock,/showSprintpediaCancel=Boolean\(sprintpediaOrder\.cancel_eligible&&sprintpediaHasSupplierOrder&&!sprintpediaOrderSucceeded\)/);
  assert.match(sprintpediaBlock,/showSprintpediaRefill=Boolean\(sprintpediaOrder\.refill_eligible&&sprintpediaHasSupplierOrder&&sprintpediaOrderSucceeded\)/);
  assert.match(sprintpediaBlock,/data-sprintpedia-order-action="cancel"/);
  assert.match(sprintpediaBlock,/data-sprintpedia-order-action="refill"/);
  assert.match(sprintpediaBlock,/hideProductAmount:true/);
  assert.match(sprintpediaBlock,/paymentMethodLabel:/);
  assert.match(sprintpediaBlock,/partials\/payment-details/);
  for(const removedLabel of [
    'Nomor pesanan','Pendapatan Toko','Harga Jual','Biaya Transaksi','<span>Total</span>',
    'Dibuat','Ringkasan pembayaran'
  ]) assert.equal(sprintpediaBlock.includes(removedLabel),false,`${removedLabel} should not appear in the Sprintpedia order panels`);
  const paymentDetails=require('node:fs').readFileSync('views/partials/payment-details.ejs','utf8');
  assert.match(paymentDetails,/if\(typeof hideProductAmount===.undefined.\|\|!hideProductAmount\)/);
  assert.match(paymentDetails,/<span>Metode pembayaran<\/span>/);
});

test('supplier cancel requires service support and is blocked after Success',async()=>{
  let cancelled=0;
  const provider={requestCancel:async()=>{cancelled++;return {status:true};}};
  const repository={findForUser:async()=>({user_id:'user-1',supplier_order_id:'2051607',submission_state:'submitted',cancel_eligible:true,supplier_status:'Processing'})};
  await requestSupplierOrderAction({orderId:'local-order',userId:'user-1',action:'cancel',repository,provider});
  assert.equal(cancelled,1);
  repository.findForUser=async()=>({user_id:'user-1',supplier_order_id:'2051607',submission_state:'submitted',cancel_eligible:false,supplier_status:'Processing'});
  await assert.rejects(requestSupplierOrderAction({orderId:'local-order',userId:'user-1',action:'cancel',repository,provider}),{code:'SPRINTPEDIA_CANCEL_UNAVAILABLE'});
  repository.findForUser=async()=>({user_id:'user-1',supplier_order_id:'2051607',submission_state:'submitted',cancel_eligible:true,supplier_status:'Success'});
  await assert.rejects(requestSupplierOrderAction({orderId:'local-order',userId:'user-1',action:'cancel',repository,provider}),{code:'SPRINTPEDIA_CANCEL_UNAVAILABLE'});
  assert.equal(cancelled,1);
});

test('supplier refill requires service support',async()=>{
  let refilled=0;
  const provider={requestRefill:async()=>{refilled++;return {status:true};}};
  const repository={findForUser:async()=>({user_id:'user-1',supplier_order_id:'2051607',submission_state:'submitted',refill_eligible:true,supplier_status:'Success'})};
  await requestSupplierOrderAction({orderId:'local-order',userId:'user-1',action:'refill',repository,provider});
  repository.findForUser=async()=>({user_id:'user-1',supplier_order_id:'2051607',submission_state:'submitted',refill_eligible:false,supplier_status:'Success'});
  await assert.rejects(requestSupplierOrderAction({orderId:'local-order',userId:'user-1',action:'refill',repository,provider}),{code:'SPRINTPEDIA_REFILL_UNAVAILABLE'});
  repository.findForUser=async()=>({user_id:'user-1',supplier_order_id:'2051607',submission_state:'submitted',refill_eligible:true,supplier_status:'Processing'});
  await assert.rejects(requestSupplierOrderAction({orderId:'local-order',userId:'user-1',action:'refill',repository,provider}),{code:'SPRINTPEDIA_REFILL_UNAVAILABLE'});
  assert.equal(refilled,1);
});

test('Sprintpedia applies 50 percent markup to actual supplier cost and ignores legacy flat margin',()=>{
  const service={supplier_price:27000,supplier_price_unit:'per_1000',minimum_quantity:50,maximum_quantity:5000,margin_per_order:100};
  const fifty=calculateOrderPrice(service,50);
  assert.deepEqual(fifty,{supplierPricePerThousand:27000,supplierPriceUnit:'per_1000',quantity:50,supplierCost:1350,transactionCost:0,markupPercentage:50,markupAmount:675,preTransactionTotal:2025,customerTotal:2025,netProfit:675,rounding:'ceil-rupiah'});
  const thousand=calculateOrderPrice(service,1000);
  assert.equal(thousand.supplierCost,27000);
  assert.equal(thousand.customerTotal,40500);
  assert.equal(thousand.markupAmount,13500);
  assert.equal(calculateOrderPrice({supplier_price:100000,supplier_price_unit:'per_1000',minimum_quantity:1,maximum_quantity:1000,margin_per_order:100000},1000).customerTotal,150000);
  assert.deepEqual([1,100,500,1000,1500].map(quantity=>calculateOrderPrice({supplier_price:100000,supplier_price_unit:'per_1000',minimum_quantity:1,maximum_quantity:2000},quantity).supplierCost),[100,10000,50000,100000,150000]);
  const fiveHundred=calculateOrderPrice({supplier_price:100000,supplier_price_unit:'per_1000',minimum_quantity:1,maximum_quantity:2000},500);
  assert.equal(fiveHundred.markupAmount,25000);
  assert.equal(fiveHundred.preTransactionTotal,75000);
  assert.equal(calculateOrderPrice({supplier_price:24375,supplier_price_unit:'per_1000',minimum_quantity:1,maximum_quantity:100,margin_per_order:100},1).markupAmount,13);
  assert.throws(()=>calculateOrderPrice({...service,supplier_price_unit:'per_order'},50),{code:'SPRINTPEDIA_PRICE_INPUT_INVALID'});
  assert.throws(()=>calculateOrderPrice(service,49),{code:'SPRINTPEDIA_PRICE_INPUT_INVALID'});
  assert.throws(()=>calculateOrderPrice({...service,supplier_price:null},50),{code:'SPRINTPEDIA_PRICE_INPUT_INVALID'});
});

test('Sprintpedia acceptance quote for Rp936 supplier cost is Rp1,404 before QRIS fee',()=>{
  const quote=calculateOrderPrice({supplier_price:936,supplier_price_unit:'per_1000',minimum_quantity:1000,maximum_quantity:1000},1000);
  assert.equal(quote.supplierCost,936);
  assert.equal(quote.markupPercentage,50);
  assert.equal(quote.markupAmount,468);
  assert.equal(quote.preTransactionTotal,1404);
  assert.equal(quote.customerTotal,1404);
  assert.equal(quote.netProfit,468);
});

test('order quote calculates markup before the separately supplied payment fee',()=>{
  const quote=calculateOrderPrice({supplier_price:'27000',supplier_price_unit:'per_1000',minimum_quantity:1,maximum_quantity:1000,margin_per_order:100},50,{transactionCost:25});
  assert.equal(quote.supplierCost,1350);
  assert.equal(quote.markupAmount,675);
  assert.equal(quote.preTransactionTotal,2025);
  assert.equal(quote.transactionCost,25);
  assert.equal(quote.customerTotal,2050);
  assert.equal(quote.netProfit,675);
});

test('primary validation builds only documented service, target, and quantity fields',()=>{
  assert.deepEqual(validateOrderInput(primary,{target:'https://example.test/post',quantity:'20'}),{
    service:'25',target:'https://example.test/post',quantity:20
  });
});

test('custom_comments validation preserves exact line order and text',()=>{
  const customComments='First comment\r\nSecond comment';
  assert.deepEqual(validateOrderInput(comments,{target:'https://example.test/post',quantity:10,customComments}),{
    service:'25',target:'https://example.test/post',quantity:10,custom_comments:customComments
  });
});

test('invalid target, quantity, service type, and comments are rejected',()=>{
  assert.throws(()=>validateOrderInput(primary,{quantity:10}),{code:'SPRINTPEDIA_TARGET_REQUIRED'});
  assert.throws(()=>validateOrderInput(primary,{target:'x',quantity:9}),{code:'SPRINTPEDIA_QUANTITY_INVALID'});
  assert.throws(()=>validateOrderInput({...primary,provider_type:'bundle'},{target:'x',quantity:10}),{code:'SPRINTPEDIA_SERVICE_TYPE_UNSUPPORTED'});
  assert.throws(()=>validateOrderInput(comments,{target:'x',quantity:10}),{code:'SPRINTPEDIA_COMMENTS_REQUIRED'});
});

test('supplier is not called before the verified-paid repository claim',async()=>{
  let submitted=0;
  await assert.rejects(fulfillPaidSupplierOrder({
    orderId:'order-1',
    repository:{
      claimSupplierSubmission:async()=>{throw Object.assign(new Error('unpaid'),{code:'SPRINTPEDIA_PAYMENT_NOT_VERIFIED'});},
      markSupplierSubmitted:async()=>{},markSubmissionUnknown:async()=>{},markSubmissionRejected:async()=>{}
    },
    provider:{orderSubmissionEnabled:true,createOrder:async()=>{submitted+=1;}}
  }),{code:'SPRINTPEDIA_PAYMENT_NOT_VERIFIED'});
  assert.equal(submitted,0);
});


test('provider profile errors stay retryable and do not start the confirmed shortage deadline',async()=>{
  const states=[];
  const repository={
    claimSupplierSubmission:async()=>({claimed:true,supplierCostRequired:100,parameters:{service:'25',target:'x',quantity:10}}),
    markSupplierPendingBalance:async input=>states.push(input),
    markSupplierSubmitted:async()=>assert.fail('must not submit after profile API failure'),
    markSubmissionUnknown:async()=>assert.fail('profile failure is safely retryable before POST order'),
    markSubmissionRejected:async()=>assert.fail('profile failure is not provider rejection')
  };
  const result=await fulfillPaidSupplierOrder({orderId:'order-profile-error',repository,
    provider:{orderSubmissionEnabled:true,getProfile:async()=>{throw Object.assign(new Error('network'),{code:'SPRINTPEDIA_NETWORK_ERROR'});},createOrder:async()=>assert.fail('must not submit')}});
  assert.deepEqual(result,{submitted:false,state:'pending_balance'});
  assert.deepEqual(states,[{orderId:'order-profile-error',errorCode:'SPRINTPEDIA_PROVIDER_BALANCE_UNVERIFIED',confirmedShortage:false}]);
});

test('unknown submission is recorded and duplicate local claims do not resubmit',async()=>{
  let state='not_submitted';
  let reservation='ACTIVE';
  let calls=0;
  const repository={
    reserveSupplierCapital:async()=>({reserved:true}),
    supplierReservationsCoveredByBalance:async()=>true,
    claimSupplierSubmission:async()=>{
      if(state!=='not_submitted')return {claimed:false,state};
      state='submitting';
      return {claimed:true,supplierCostRequired:100,parameters:{service:'25',target:'x',quantity:10}};
    },
    markSupplierSubmitted:async()=>{state='submitted';},
    markSubmissionUnknown:async()=>{state='unknown';reservation='SUBMISSION_UNKNOWN';},
    markSubmissionRejected:async()=>{state='rejected';}
  };
  const provider={orderSubmissionEnabled:true,getProfile:async()=>({balance:1000}),createOrder:async()=>{calls+=1;throw Object.assign(new Error('timeout'),{code:'SPRINTPEDIA_TIMEOUT',submissionUnknown:true});}};
  assert.deepEqual(await fulfillPaidSupplierOrder({orderId:'order-2',repository,provider}),{submitted:false,state:'unknown'});
  assert.deepEqual(await fulfillPaidSupplierOrder({orderId:'order-2',repository,provider}),{submitted:false,state:'unknown'});
  assert.equal(calls,1);
  assert.equal(reservation,'SUBMISSION_UNKNOWN');
});

test('two workers and an expired processor lease cannot allocate the same supplier balance twice',async()=>{
  let now=0,lease=null,leaseSequence=0;
  const states=new Map([['a','not_submitted'],['b','not_submitted']]);
  const reservations=new Map();
  let createCalls=0,enteredResolve,releaseResolve;
  const entered=new Promise(resolve=>{enteredResolve=resolve;});
  const releaseProvider=new Promise(resolve=>{releaseResolve=resolve;});
  const repository={
    acquireSupplierProcessorLock:async({leaseSeconds})=>{
      if(lease&&lease.expires>now)return null;
      lease={token:`lease-${++leaseSequence}`,expires:now+leaseSeconds*1000};
      return lease.token;
    },
    releaseSupplierProcessorLock:async token=>{if(lease?.token===token)lease=null;},
    claimSupplierSubmission:async orderId=>{
      if(states.get(orderId)!=='not_submitted')return {claimed:false,state:states.get(orderId)};
      states.set(orderId,'submitting');
      return {claimed:true,supplierCostRequired:80,parameters:{service:'25',target:orderId,quantity:10}};
    },
    reserveSupplierCapital:async({orderId,requiredAmount,observedBalance})=>{
      const used=[...reservations.values()].reduce((sum,row)=>sum+row.amount,0);
      if(observedBalance-used<requiredAmount)return {reserved:false,available:observedBalance-used};
      reservations.set(orderId,{amount:requiredAmount,status:'ACTIVE'});
      return {reserved:true};
    },
    supplierReservationsCoveredByBalance:async({observedBalance})=>
      [...reservations.values()].reduce((sum,row)=>sum+row.amount,0)<=observedBalance,
    markSupplierPendingBalance:async({orderId})=>{states.set(orderId,'pending_balance');},
    markSupplierSubmitted:async({orderId})=>{states.set(orderId,'submitted');reservations.get(orderId).status='RECONCILIATION_REQUIRED';},
    markSubmissionUnknown:async({orderId})=>{states.set(orderId,'unknown');reservations.get(orderId).status='SUBMISSION_UNKNOWN';},
    markSubmissionRejected:async({orderId})=>{states.set(orderId,'rejected');reservations.get(orderId).status='RELEASED';}
  };
  const provider={orderSubmissionEnabled:true,getProfile:async()=>({balance:100}),createOrder:async()=>{
    createCalls++;enteredResolve();await releaseProvider;return {supplierOrderId:'123',supplierChargeRaw:'80'};
  }};
  const first=fulfillPaidSupplierOrder({orderId:'a',repository,provider});
  await entered;
  now=121000;
  const second=await fulfillPaidSupplierOrder({orderId:'b',repository,provider});
  releaseResolve();
  const firstResult=await first;
  assert.equal(firstResult.submitted,true);
  assert.equal(second.state,'pending_balance');
  assert.equal(createCalls,1);
  assert.equal(reservations.get('a').status,'RECONCILIATION_REQUIRED');
});

test('order submission feature gate prevents claiming or sending',async()=>{
  let claimed=0;
  const repository={
    claimSupplierSubmission:async()=>{claimed+=1;},
    markSupplierSubmitted:async()=>{},markSubmissionUnknown:async()=>{},markSubmissionRejected:async()=>{}
  };
  await assert.rejects(fulfillPaidSupplierOrder({
    orderId:'order-3',repository,provider:{orderSubmissionEnabled:false,createOrder:async()=>{}}
  }),{code:'SPRINTPEDIA_ORDER_SUBMISSION_DISABLED'});
  assert.equal(claimed,0);
});

test('status polling batches no more than 100 and maps documented statuses',async()=>{
  const updates=[];
  let requested;
  const rows=[
    {order_id:'local-1',supplier_order_id:'101'},
    {order_id:'local-2',supplier_order_id:'102'},
    {order_id:'local-3',supplier_order_id:'103'}
  ];
  const result=await pollSupplierStatuses({
    repository:{
      listOrdersForStatusPoll:async({limit})=>{assert.equal(limit,100);return rows;},
      updateSupplierStatus:async(...args)=>updates.push(args)
    },
    provider:{getStatuses:async(ids)=>{requested=ids;return {
      status:true,orders:{
        '101':{status:'Processing'},
        '102':{status:'Success'},
        '103':{msg:'Pesanan tidak ditemukan.'}
      }
    };}}
  });
  assert.deepEqual(requested,['101','102','103']);
  assert.equal(result.scanned,3);
  assert.equal(result.updated,2);
  assert.equal(result.unknown,1);
  assert.deepEqual(updates,[['local-1','Processing','Processing'],['local-2','Success','Success']]);
});

test('status polling accepts a single order envelope and does not submit orders',async()=>{
  let updates=0;
  const result=await pollSupplierStatuses({
    repository:{
      listOrdersForStatusPoll:async()=>[{order_id:'local',supplier_order_id:'77'}],
      updateSupplierStatus:async()=>{updates+=1;}
    },
    provider:{getStatuses:async()=>({status:true,data:{id:'77',status:'Partial'}})}
  });
  assert.equal(result.updated,1);
  assert.equal(updates,1);
});

test('status polling failure leaves supplier reservation untouched for reconciliation',async()=>{
  let updates=0;
  let reservation='RECONCILIATION_REQUIRED';
  await assert.rejects(()=>pollSupplierStatuses({
    repository:{
      listOrdersForStatusPoll:async()=>[{order_id:'local',supplier_order_id:'77'}],
      updateSupplierStatus:async()=>{updates++;reservation='RELEASED';}
    },
    provider:{getStatuses:async()=>{throw new Error('temporary provider outage');}}
  }));
  assert.equal(updates,0);
  assert.equal(reservation,'RECONCILIATION_REQUIRED');
});

function purchaseHarness({type='primary',method='BALANCE',duplicate=false,duplicateState='submitted',telegram={notifyCreatedOrder:async()=>true},supplierPrice=27000,quantity=50,createLocalOrderOverride=null}={}){
  const key=Buffer.alloc(32,7).toString('base64');
  const order={service_id:'2549',provider_type:type,supplier_price:supplierPrice,supplier_price_unit:'per_1000',
    minimum_quantity:1,maximum_quantity:1000,margin_per_order:100,is_orderable:true,
    source_active:true,variant_active:true,product_active:true,category_active:true,platform_active:true};
  const quote=calculateOrderPrice(order,quantity);
  const calls={created:[],submitted:0,payments:0,verified:0,profileReads:0,paymentOrderTotal:null};
  const repository={
    createLocalOrder:async input=>{calls.created.push(input);if(createLocalOrderOverride)return createLocalOrderOverride(input);return {duplicate,order:{id:'local-1',total:quote.customerTotal,status:method==='BALANCE'?'PAID':'PENDING',payment_method:method,...(duplicate?{paid_at:new Date().toISOString(),submission_state:duplicateState,supplier_cost_snapshot:quote.supplierCost,transaction_cost_snapshot:0,margin_snapshot:quote.markupAmount,markup_percent_snapshot:50,retail_price_snapshot:quote.customerTotal}:{})}};},
    markPaymentVerified:async()=>{calls.verified+=1;},
    claimSupplierSubmission:async()=>({claimed:true,supplierCostRequired:1350,parameters:{service:'2549',target:'target',quantity:50,...(type==='custom_comments'?{custom_comments:'alpha\nbeta'}:{})}}),
    markSupplierSubmitted:async()=>{},markSubmissionUnknown:async()=>{},markSubmissionRejected:async()=>{}
  };
  const provider={orderSubmissionEnabled:true,getProfile:async()=>{calls.profileReads+=1;return {balance:1000000};},createOrder:async()=>{calls.submitted+=1;return {supplierOrderId:'s-1',supplierChargeRaw:'1350'};}};
  const catalogRepository={findOrderableService:async()=>order,
    getSyncState:async()=>({last_synced_at:new Date(Date.now()-60_000).toISOString(),
      next_sync_at:new Date(Date.now()+60_000).toISOString(),last_error_code:null})};
  const service=createSprintpediaPurchaseService({
    env:{SPRINTPEDIA_ORDERABILITY_ENABLED:true,SPRINTPEDIA_ORDER_REQUEST_VERIFIED:true,
      SPRINTPEDIA_ORDER_CHARGE_VERIFIED:true,SPRINTPEDIA_ORDER_SUBMISSION_ENABLED:true,
      SPRINTPEDIA_BALANCE_VERIFIED:true,SPRINTPEDIA_BALANCE_RESERVATION_VERIFIED:true,
      SPRINTPEDIA_BUATQRIS_ENABLED:true,PAYMENT_PROVIDER:'buatqris',BUATQRIS_FEE_BY:'buyer',
      BUATQRIS_ACCOUNT_ID:'test-account',BUATQRIS_SECRET_TOKEN:'test-secret-token-long-enough-123',
      BUATQRIS_SIGNING_SECRET:'test-signing-secret',BUATQRIS_CALLBACK_URL:'https://store.example/api/payment/webhook/buatqris',
      BUATQRIS_TEST_MODE:true,ENCRYPTION_KEY:key},
    repository,catalogRepository,provider,refreshCatalog:async()=>({status:'skipped'}),
    telegram,
    payment:{createForOrder:async(_userId,createdOrder)=>{calls.payments+=1;calls.paymentOrderTotal=createdOrder.total;return {payment:{id:'payment-1',status:'PENDING',raw_reference:{total_amount:Number(createdOrder.total)+25}}};}},
    paymentRepository:{findLatestForOrderForUser:async()=>({status:'PENDING'})}
  });
  const input={userId:'8d2aa899-32ce-4f8d-a895-11dcd9fd7a50',idempotencyKey:'idem-key-123',
    serviceId:'2549',target:'target',quantity,paymentMethod:method,
    expectedPreTransactionTotal:quote.preTransactionTotal,...(type==='custom_comments'?{customComments:'alpha\nbeta'}:{})};
  return {service,input,calls,quote,catalogRepository};
}


test('checkout blocks new customer charges when SprintPedia catalog sync is stale or failed',async()=>{
  const stale=purchaseHarness();
  stale.catalogRepository.getSyncState=async()=>({last_synced_at:'2026-11-28T16:22:39.299Z',
    next_sync_at:'2026-11-30T14:52:04.221Z',last_error_code:'SPRINTPEDIA_API_ERROR'});
  await assert.rejects(stale.service.createOrder(stale.input),{
    code:'SPRINTPEDIA_CATALOG_STALE',status:503
  });
  assert.equal(stale.calls.created.length,0);
  assert.equal(stale.calls.payments,0);
  assert.equal(stale.calls.submitted,0);

  const missing=purchaseHarness();
  missing.catalogRepository.getSyncState=async()=>null;
  await assert.rejects(missing.service.createOrder(missing.input),{
    code:'SPRINTPEDIA_CATALOG_STALE',status:503
  });
  assert.equal(missing.calls.created.length,0);

  const aged=purchaseHarness();
  aged.catalogRepository.getSyncState=async()=>({last_synced_at:new Date(Date.now()-7*60*60_000).toISOString(),
    next_sync_at:new Date(Date.now()+60_000).toISOString(),last_error_code:null});
  await assert.rejects(aged.service.createOrder(aged.input),{
    code:'SPRINTPEDIA_CATALOG_STALE',status:503
  });
  assert.equal(aged.calls.created.length,0);
});

test('a stale SprintPedia quote refreshes the catalog once and rechecks freshness before quoting',async()=>{
  let state={last_synced_at:new Date(Date.now()-7*60*60_000).toISOString(),
    next_sync_at:new Date(Date.now()-60_000).toISOString(),last_error_code:null};
  let syncs=0;
  const catalog={getSyncState:async()=>state};
  const refreshed=await ensureSupplierCatalogFresh(catalog,{refreshCatalog:async()=>{
    syncs++;
    state={last_synced_at:new Date().toISOString(),next_sync_at:new Date(Date.now()+60*60_000).toISOString(),last_error_code:null};
    return {status:'synced'};
  }});
  assert.equal(syncs,1);
  assert.equal(refreshed.last_synced_at,state.last_synced_at);
});

test('wallet checkout persists a price snapshot, verifies debit, then submits once',async()=>{
  const harness=purchaseHarness();
  const result=await harness.service.createOrder(harness.input);
  assert.equal(harness.calls.created[0].supplierCostSnapshot,1350);
  assert.equal(harness.calls.created[0].marginSnapshot,675);
  assert.equal(harness.calls.created[0].markupPercentageSnapshot,50);
  assert.equal(harness.calls.created[0].retailPriceSnapshot,2025);
  assert.equal(result.quote.netProfit,675);
  assert.equal(harness.calls.verified,1);
  assert.equal(harness.calls.submitted,1);
  assert.equal(harness.calls.payments,0);
});

test('QRIS checkout creates local pending order and payment without supplier submission',async()=>{
  const harness=purchaseHarness({method:'GATEWAY'});
  const result=await harness.service.createOrder(harness.input);
  assert.equal(result.order.status,'PENDING');
  assert.equal(harness.calls.payments,1);
  assert.equal(harness.calls.submitted,0);
  assert.equal(harness.calls.verified,0);
  assert.equal(harness.calls.paymentOrderTotal,2025);
  assert.equal(harness.calls.created[0].transactionCostSnapshot,0);
  assert.equal(result.quote.customerTotal,2025);
  assert.equal(result.quote.transactionCost,0);
});

test('QRIS range is Rp1,000 through Rp1,000,000 and Sprintpedia keeps its service minimum',()=>{
  assert.equal(BUATQRIS_MINIMUM_AMOUNT,1000);
  assert.equal(BUATQRIS_MAXIMUM_AMOUNT,1000000);
  for(const amount of [165,500,999])assert.equal(isValidBuatQrisAmount(amount),false);
  assert.equal(isValidBuatQrisAmount(1000),true);
  assert.equal(isValidBuatQrisAmount(1001),true);
  assert.equal(isValidBuatQrisAmount(1000000),true);
  assert.equal(isValidBuatQrisAmount(1000001),false);
  assert.equal(isSprintpediaQrisEligible(1000),true);
  assert.equal(isSprintpediaQrisEligible(1001),true);
  assert.equal(isSprintpediaQrisEligible(1000000),true);
  assert.equal(isSprintpediaQrisEligible(1000001),false);
});

test('Sprintpedia rejects sub-minimum BuatQris quotes before creating an order or payment',async()=>{
  const cases=[[165,109001],[500,332001],[999,665001]];
  for(const [amount,supplierPrice] of cases){
    const harness=purchaseHarness({method:'GATEWAY',supplierPrice,quantity:1});
    assert.equal(harness.quote.preTransactionTotal,amount);
    if(amount===165)harness.input.expectedPreTransactionTotal=1000;
    await assert.rejects(harness.service.createOrder(harness.input),{
      code:'BUATQRIS_INVALID_AMOUNT',
      message:'Nominal layanan QRIS minimum adalah Rp1.000. Pilih Wallet atau tingkatkan quantity layanan.'
    });
    assert.equal(harness.calls.created.length,0);
    assert.equal(harness.calls.payments,0);
    assert.equal(harness.calls.submitted,0);
  }
});

test('invalid payment method is rejected before creating an order',async()=>{
  const harness=purchaseHarness({method:'GATEWAY'});
  harness.input.paymentMethod='CREDIT';
  await assert.rejects(harness.service.createOrder(harness.input),{code:'SPRINTPEDIA_CHECKOUT_INVALID'});
  assert.equal(harness.calls.created.length,0);
  assert.equal(harness.calls.payments,0);
});

test('Sprintpedia QRIS accepts Rp1,001 and rejects service amounts above Rp1,000,000',async()=>{
  assert.equal(isValidBuatQrisAmount(1000),true);
  const eligible=purchaseHarness({method:'GATEWAY',supplierPrice:666001,quantity:1});
  assert.equal(eligible.quote.preTransactionTotal,1001);
  const result=await eligible.service.createOrder(eligible.input);
  assert.equal(result.order.total,1001);
  assert.equal(eligible.calls.created.length,1);
  assert.equal(eligible.calls.payments,1);
  assert.equal(eligible.calls.submitted,0);

  const overLimit=purchaseHarness({method:'GATEWAY',supplierPrice:666667000,quantity:1});
  assert.equal(overLimit.quote.preTransactionTotal,1000001);
  await assert.rejects(overLimit.service.createOrder(overLimit.input),{
    code:'BUATQRIS_INVALID_AMOUNT',
    message:'Maksimum transaksi QRIS adalah Rp1.000.000. Pilih Wallet atau kurangi quantity layanan.'
  });
  assert.equal(overLimit.calls.created.length,0);
  assert.equal(overLimit.calls.payments,0);
  assert.equal(overLimit.calls.submitted,0);
});

test('Wallet checkout remains available below the BuatQris minimum when balance is sufficient',async()=>{
  const cases=[[165,109001],[500,332001],[999,665001]];
  for(const [amount,supplierPrice] of cases){
    const harness=purchaseHarness({method:'BALANCE',supplierPrice,quantity:1});
    assert.equal(harness.quote.customerTotal,amount);
    const result=await harness.service.createOrder(harness.input);
    assert.equal(result.order.total,amount);
    assert.equal(harness.calls.created.length,1);
    assert.equal(harness.calls.payments,0);
    assert.equal(harness.calls.verified,1);
    assert.equal(harness.calls.submitted,1);
  }
});

test('Wallet checkout under Rp1,000 still rejects insufficient balance through the existing wallet path',async()=>{
  const harness=purchaseHarness({method:'BALANCE',supplierPrice:109001,quantity:1,
    createLocalOrderOverride:async()=>{throw Object.assign(new Error('Saldo Wallet JYYR tidak mencukupi.'),{code:'INSUFFICIENT_BALANCE',status:400});}});
  await assert.rejects(harness.service.createOrder(harness.input),{code:'INSUFFICIENT_BALANCE'});
  assert.equal(harness.calls.created.length,1);
  assert.equal(harness.calls.payments,0);
  assert.equal(harness.calls.verified,0);
  assert.equal(harness.calls.submitted,0);
});

test('Sprintpedia notifies only newly committed orders and isolates Telegram failures',async()=>{
  const sent=[];
  const fresh=purchaseHarness({method:'GATEWAY',telegram:{notifyCreatedOrder:async(...args)=>{sent.push(args);return true;}}});
  await fresh.service.createOrder(fresh.input);
  assert.equal(sent.length,1);
  assert.equal(sent[0][0].order.id,'local-1');
  assert.equal(sent[0][0].order.total,2050);
  assert.equal(sent[0][1][0].quantity,50);

  const duplicate=purchaseHarness({method:'GATEWAY',duplicate:true,telegram:{notifyCreatedOrder:async()=>{throw new Error('Telegram unavailable');}}});
  await duplicate.service.createOrder(duplicate.input);
  assert.equal(duplicate.calls.payments,0);

  const unavailable=purchaseHarness({method:'GATEWAY',telegram:{notifyCreatedOrder:async()=>{throw new Error('Telegram unavailable');}}});
  assert.equal((await unavailable.service.createOrder(unavailable.input)).order.id,'local-1');
});

test('supplier balance is checked only after payment through the fulfillment service',async()=>{
  let pending=0,submitted=0;
  const result=await fulfillPaidSupplierOrder({orderId:'paid-order',repository:{
    claimSupplierSubmission:async()=>({claimed:true,supplierCostRequired:1350,parameters:{service:'25',target:'x',quantity:50}}),
    markSupplierPendingBalance:async()=>{pending++;},markSupplierSubmitted:async()=>{},
    markSubmissionUnknown:async()=>{},markSubmissionRejected:async()=>{}
  },provider:{orderSubmissionEnabled:true,getProfile:async()=>({balance:1349}),createOrder:async()=>{submitted++;}}});
  assert.equal(result.state,'pending_balance');
  assert.equal(pending,1);
  assert.equal(submitted,0);
});

test('paid fulfillment records insufficient supplier balance as pending_balance, not rejected',async()=>{
  const calls={pending:0,rejected:0,submitted:0};
  const repository={
    claimSupplierSubmission:async()=>({claimed:true,supplierCostRequired:1350,parameters:{service:'25',target:'x',quantity:50}}),
    markSupplierSubmitted:async()=>{},markSubmissionUnknown:async()=>{},
    markSupplierPendingBalance:async()=>{calls.pending+=1;},
    markSubmissionRejected:async()=>{calls.rejected+=1;}
  };
  const result=await fulfillPaidSupplierOrder({orderId:'paid-order',repository,
    provider:{orderSubmissionEnabled:true,getProfile:async()=>({balance:1349}),createOrder:async()=>{calls.submitted+=1;}}});
  assert.equal(result.state,'pending_balance');
  assert.deepEqual(calls,{pending:1,rejected:0,submitted:0});
});

test('paid fulfillment rechecks provider balance and marks shortage for admin without submitting',async()=>{
  const calls={submitted:0,rejected:0};
  const repository={
    claimSupplierSubmission:async()=>({claimed:true,supplierCostRequired:1350,parameters:{service:'25',target:'x',quantity:50}}),
    markSupplierSubmitted:async()=>{},
    markSubmissionUnknown:async()=>{},
    markSupplierPendingBalance:async()=>{calls.pending=(calls.pending||0)+1;},
    markSubmissionRejected:async()=>{calls.rejected+=1;}
  };
  const result=await fulfillPaidSupplierOrder({
    orderId:'paid-order',repository,
    provider:{orderSubmissionEnabled:true,getProfile:async()=>({balance:1349}),createOrder:async()=>{calls.submitted+=1;}}
  });
  assert.equal(result.state,'pending_balance');
  assert.equal(calls.submitted,0);
  assert.equal(calls.rejected,0);
});

test('QRIS timeout refund uses the actual total_amount and refuses missing settlement evidence',()=>{
  const {sprintpediaRefundAmount}=require('../../src/repositories/sprintpedia-orders.repository');
  assert.equal(sprintpediaRefundAmount({payment_method:'GATEWAY',total:1404,payment_amount:1404,
    payment_raw_reference:{settlement:{amount:1404,total_amount:1704}}}),1704);
  assert.equal(sprintpediaRefundAmount({payment_method:'GATEWAY',total:1404,payment_amount:1404,
    payment_raw_reference:{totalAmount:1404}}),1404);
  assert.equal(sprintpediaRefundAmount({payment_method:'GATEWAY',total:1404,payment_amount:1404,
    payment_raw_reference:{}}),null);
  assert.equal(sprintpediaRefundAmount({payment_method:'GATEWAY',total:1404,payment_amount:1403,
    payment_raw_reference:{totalAmount:1704}}),null);
  assert.equal(sprintpediaRefundAmount({payment_method:'BALANCE',total:1404}),1404);
  assert.equal(sprintpediaRefundAmount({payment_method:'BALANCE',total:150000}),150000);
});

test('pending balance retries fulfillment and refunds only at the persisted 30 minute deadline',async()=>{
  let refundCalls=0,submissions=0;
  const repository={
    listPaidOrdersPendingBalance:async()=>[{order_id:'paid-order',supplier_cost_snapshot:936,
      payment_verified_at:'2026-11-29T00:00:00.000Z',balance_shortage_at:'2026-11-29T00:10:00.000Z'}],
    refundExpiredPendingBalance:async()=>{refundCalls++;return {refunded:true};},
    claimSupplierSubmission:async()=>({claimed:false,state:'pending_balance'}),
    markSupplierPendingBalance:async()=>{},markSupplierSubmitted:async()=>{submissions++;},
    markSubmissionUnknown:async()=>{},markSubmissionRejected:async()=>{}
  };
  const provider={orderSubmissionEnabled:true,getProfile:async()=>({balance:900}),createOrder:async()=>{submissions++;}};
  const before=await reconcilePaidPendingBalanceOrders({repository,provider,now:Date.parse('2026-11-29T00:39:59.999Z')});
  assert.equal(before.pending,1);
  assert.equal(refundCalls,0);
  const due=await reconcilePaidPendingBalanceOrders({repository,provider,now:Date.parse('2026-11-29T00:40:00.000Z')});
  assert.equal(due.refunded,1);
  assert.equal(refundCalls,1);
  assert.equal(submissions,0);
});

test('provider acceptance followed by local persistence failure remains unknown and is not resent',async()=>{
  const states={unknown:0,rejected:0,submitted:0};
  let reservation='ACTIVE';
  const repository={
    reserveSupplierCapital:async()=>({reserved:true}),
    supplierReservationsCoveredByBalance:async()=>true,
    claimSupplierSubmission:async()=>({claimed:true,supplierCostRequired:100,parameters:{service:'25',target:'x',quantity:10}}),
    markSupplierSubmitted:async()=>{throw new Error('database unavailable after provider response');},
    markSubmissionUnknown:async()=>{states.unknown++;reservation='SUBMISSION_UNKNOWN';},
    markSubmissionRejected:async()=>{states.rejected++;}
  };
  const result=await fulfillPaidSupplierOrder({orderId:'paid-order',repository,
    provider:{orderSubmissionEnabled:true,getProfile:async()=>({balance:1000}),createOrder:async()=>{states.submitted++;return {supplierOrderId:'supplier-1',supplierChargeRaw:'100'};}}});
  assert.equal(result.state,'unknown');
  assert.deepEqual(states,{unknown:1,rejected:0,submitted:1});
  assert.equal(reservation,'SUBMISSION_UNKNOWN');
});

test('stale submission reconciliation uses the persistent processor lease and never resubmits',async()=>{
  const calls=[];
  const repository={
    acquireSupplierProcessorLock:async()=>{calls.push('lease');return 'lease-token';},
    releaseSupplierProcessorLock:async token=>calls.push(`release:${token}`),
    recoverStaleSupplierSubmissions:async({limit})=>{calls.push(`recover:${limit}`);return {ambiguous:1,requeuedBeforeSubmission:1};}
  };
  const result=await recoverStaleSupplierSubmissions({repository,limit:10});
  assert.deepEqual(result,{ambiguous:1,requeuedBeforeSubmission:1});
  assert.deepEqual(calls,['lease','recover:10','release:lease-token']);
});

test('stale recovery does not mutate when another worker still owns the processor lease',async()=>{
  let recovered=0;
  const result=await recoverStaleSupplierSubmissions({repository:{
    acquireSupplierProcessorLock:async()=>null,
    recoverStaleSupplierSubmissions:async()=>{recovered++;return {};}
  }});
  assert.equal(result.state,'processor_locked');
  assert.equal(recovered,0);
});

test('successful supplier fulfillment can be claimed and submitted only once',async()=>{
  let state='not_submitted';
  let submitted=0;
  const repository={
    claimSupplierSubmission:async()=>{
      if(state!=='not_submitted')return {claimed:false,state};
      state='submitting';
      return {claimed:true,supplierCostRequired:1350,parameters:{service:'25',target:'x',quantity:50}};
    },
    markSupplierSubmitted:async()=>{state='submitted';},
    markSubmissionUnknown:async()=>{},markSubmissionRejected:async()=>{}
  };
  const provider={orderSubmissionEnabled:true,getProfile:async()=>({balance:100000}),createOrder:async()=>{submitted+=1;return {supplierOrderId:'supplier-1',supplierChargeRaw:'1350'};}};
  assert.deepEqual(await fulfillPaidSupplierOrder({orderId:'paid-order',repository,provider}),{submitted:true,state:'submitted',supplierOrderId:'supplier-1'});
  assert.deepEqual(await fulfillPaidSupplierOrder({orderId:'paid-order',repository,provider}),{submitted:false,state:'submitted'});
  assert.equal(submitted,1);
});

test('custom comments survive validation and are encrypted before repository persistence',async()=>{
  const harness=purchaseHarness({type:'custom_comments'});
  await harness.service.createOrder(harness.input);
  assert.ok(harness.calls.created[0].customCommentsEncrypted);
  assert.notEqual(harness.calls.created[0].customCommentsEncrypted,'alpha\nbeta');
});

test('duplicate checkout does not debit or submit again and returns stored quote',async()=>{
  const harness=purchaseHarness({duplicate:true});
  const result=await harness.service.createOrder(harness.input);
  assert.equal(result.quote.customerTotal,2025);
  assert.equal(harness.calls.submitted,0);
  assert.equal(harness.calls.verified,0);
});

test('duplicate wallet checkout resumes a recent paid order that was not submitted',async()=>{
  const harness=purchaseHarness({duplicate:true,duplicateState:'not_submitted'});
  const result=await harness.service.createOrder(harness.input);
  assert.equal(result.duplicate,true);
  assert.equal(result.fulfillment.submitted,true);
  assert.equal(harness.calls.verified,1);
  assert.equal(harness.calls.submitted,1);
  assert.equal(harness.calls.created.length,1);
});

test('wallet idempotency checks an existing order before locking or debiting its balance',()=>{
  const source=require('node:fs').readFileSync('src/repositories/sprintpedia-orders.repository.js','utf8');
  const createLocalOrder=source.slice(source.indexOf('async function createLocalOrder'),source.indexOf('async function markPaymentVerified'));
  const lock=createLocalOrder.indexOf('pg_advisory_xact_lock');
  const existing=createLocalOrder.indexOf('if(existing)');
  const walletDebit=createLocalOrder.indexOf("if(paymentMethod==='BALANCE')");
  const walletLock=createLocalOrder.indexOf('for update',[walletDebit]);
  const ledger=createLocalOrder.indexOf("'PURCHASE'",walletDebit);
  assert.ok(lock>=0&&lock<existing);
  assert.ok(existing>=0&&existing<walletDebit);
  assert.ok(walletDebit>=0&&walletDebit<walletLock);
  assert.ok(walletLock>=0&&walletLock<ledger);
});

test('stale SprintPedia catalog price example would undercharge and preserves 50 percent markup formula',()=>{
  const quote=calculateOrderPrice({supplier_price:118,supplier_price_unit:'per_1000',minimum_quantity:1,maximum_quantity:1000},100);
  assert.equal(quote.supplierCost,12);
  assert.equal(quote.markupAmount,6);
  assert.equal(quote.customerTotal,18);
  assert.equal(Number('28.9')-quote.supplierCost,16.9);
});

test('purchase stays closed while any feature gate is false',async()=>{
  const harness=purchaseHarness();
  const closed=createSprintpediaPurchaseService({
    env:{SPRINTPEDIA_ORDERABILITY_ENABLED:false,SPRINTPEDIA_ORDER_REQUEST_VERIFIED:true,
      SPRINTPEDIA_ORDER_CHARGE_VERIFIED:true,SPRINTPEDIA_ORDER_SUBMISSION_ENABLED:true},
    repository:{},catalogRepository:{},provider:{}
  });
  await assert.rejects(closed.createOrder(harness.input),{code:'SPRINTPEDIA_PURCHASE_DISABLED'});
});

test('checkout rejects a stale client estimate before creating or charging an order',async()=>{
  const harness=purchaseHarness();
  harness.input.expectedPreTransactionTotal=2024;
  await assert.rejects(harness.service.createOrder(harness.input),{code:'SPRINTPEDIA_PRICE_CHANGED',status:409});
  assert.equal(harness.calls.created.length,0);
  assert.equal(harness.calls.submitted,0);
});
