const test=require('node:test');
const assert=require('node:assert/strict');
const {getBuatQrisReadiness}=require('../../src/config/payment');
const {getSprintpediaCheckoutReadiness,createSprintpediaPurchaseService}=require('../../src/services/sprintpedia/order.service');

const liveGatewayEnv={
  PAYMENT_PROVIDER:'buatqris',
  BUATQRIS_ACCOUNT_ID:'account',
  BUATQRIS_SECRET_TOKEN:'test-secret-token-long-enough-for-contract',
  BUATQRIS_SIGNING_SECRET:'signing-secret',
  BUATQRIS_CALLBACK_URL:'https://store.example/api/payment/webhook/buatqris',
  BUATQRIS_FEE_BY:'buyer',
  BUATQRIS_TEST_MODE:true
};

function readySprintpediaEnv(overrides={}){
  return {
    SPRINTPEDIA_ORDERABILITY_ENABLED:true,
    SPRINTPEDIA_ORDER_REQUEST_VERIFIED:true,
    SPRINTPEDIA_ORDER_CHARGE_VERIFIED:true,
    SPRINTPEDIA_ORDER_SUBMISSION_ENABLED:true,
    SPRINTPEDIA_BALANCE_VERIFIED:true,
    SPRINTPEDIA_BALANCE_RESERVATION_VERIFIED:true,
    SPRINTPEDIA_BUATQRIS_ENABLED:true,
    ENCRYPTION_KEY:'configured',
    ...overrides
  };
}

test('BuatQris LIVE readiness accepts explicit LIVE despite test-mode fallback and validates webhook contract',()=>{
  const result=getBuatQrisReadiness(liveGatewayEnv,{paymentMode:'LIVE'});
  assert.equal(result.ready,true);
  assert.deepEqual(result.blockers,[]);
});

test('BuatQris LIVE readiness blocks missing account, token, signing secret, callback, provider, fee mode, or non-LIVE mode',()=>{
  const cases=[
    [{...liveGatewayEnv,BUATQRIS_ACCOUNT_ID:''},'account_id'],
    [{...liveGatewayEnv,BUATQRIS_SECRET_TOKEN:'short'},'secret_token'],
    [{...liveGatewayEnv,BUATQRIS_SIGNING_SECRET:''},'signing_secret'],
    [{...liveGatewayEnv,BUATQRIS_CALLBACK_URL:'http://store.example/api/payment/webhook/buatqris'},'callback_url'],
    [{...liveGatewayEnv,BUATQRIS_CALLBACK_URL:'https://store.example/api/payment/webhook'},'callback_url'],
    [{...liveGatewayEnv,PAYMENT_PROVIDER:'xendit'},'provider'],
    [{...liveGatewayEnv,BUATQRIS_FEE_BY:'user'},'fee_mode']
  ];
  for(const [env,blocker] of cases){
    const result=getBuatQrisReadiness(env,{paymentMode:'LIVE'});
    assert.equal(result.ready,false);
    assert.ok(result.blockers.includes(blocker));
  }
  assert.equal(getBuatQrisReadiness(liveGatewayEnv,{paymentMode:'SANDBOX'}).ready,false);
  assert.equal(getBuatQrisReadiness(liveGatewayEnv,{paymentMode:'SANDBOX',requireLive:false,requireBuyerFee:false}).ready,true);
});

test('Sprintpedia checkout readiness separates gateway from acceptance and fulfillment gates',()=>{
  const gateway=getBuatQrisReadiness(liveGatewayEnv,{paymentMode:'LIVE'});
  const ready=getSprintpediaCheckoutReadiness(readySprintpediaEnv(),gateway);
  assert.equal(ready.gateway.ready,true);
  assert.equal(ready.sprintpediaBuatQrisGate.ready,true);
  assert.equal(ready.orderAcceptance.ready,true);
  assert.equal(ready.orderAcceptance.requestVerification,true);
  assert.equal(ready.orderAcceptance.chargeVerification,true);
  assert.equal(ready.supplierBalance.ready,true);
  assert.equal(ready.reservation.ready,true);
  assert.equal(ready.supplierSubmission.ready,true);
  assert.equal(ready.checkout.ready,true);
  const blocked=getSprintpediaCheckoutReadiness(readySprintpediaEnv({SPRINTPEDIA_ORDER_SUBMISSION_ENABLED:false}),gateway);
  assert.equal(blocked.gateway.ready,true);
  assert.equal(blocked.supplierSubmission.ready,false);
  assert.equal(blocked.checkout.ready,false);
  assert.ok(blocked.checkout.blockers.includes('supplier_submission'));
});

test('Sprintpedia checkout does not accept or create payment when supplier fulfillment is not ready',async()=>{
  const key=Buffer.alloc(32,7).toString('base64');
  let created=0,payments=0;
  const service=createSprintpediaPurchaseService({
    env:{...readySprintpediaEnv({SPRINTPEDIA_ORDER_SUBMISSION_ENABLED:false}),...liveGatewayEnv,ENCRYPTION_KEY:key},
    repository:{createLocalOrder:async()=>{created++;}},
    catalogRepository:{},
    provider:{},
    payment:{createForOrder:async()=>{payments++;}}
  });
  await assert.rejects(service.createOrder({
    userId:'8d2aa899-32ce-4f8d-a895-11dcd9fd7a50',idempotencyKey:'idem-key-123',
    serviceId:'2549',target:'target',quantity:50,paymentMethod:'GATEWAY',expectedPreTransactionTotal:2025
  }),{code:'SPRINTPEDIA_PURCHASE_DISABLED'});
  assert.equal(created,0);
  assert.equal(payments,0);
});

test('BuatQris provider omits test parameter when LIVE is passed explicitly',async()=>{
  const {BuatQrisProvider}=require('../../src/config/payment');
  const originalFetch=global.fetch;
  let form;
  global.fetch=async(_url,options)=>{
    form=new URLSearchParams(options.body);
    return {ok:true,status:200,json:async()=>({success:true,data:{
      transaction_id:'BQ-LIVE-MOCK',amount:1404,total_amount:1704,
      payment_url:'https://pay.example.test/mock',qr_url:'https://pay.example.test/mock.png'
    }})};
  };
  try{
    const provider=new BuatQrisProvider({...liveGatewayEnv,BUATQRIS_QRIS_METHOD:'qris_two'});
    await provider.createPayment({orderId:'local-order',amount:1404,testMode:false});
    assert.equal(form.get('amount'),'1404');
    assert.equal(form.get('fee_by'),'buyer');
    assert.equal(form.has('test'),false);
  }finally{global.fetch=originalFetch;}
});
