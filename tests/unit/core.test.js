const test=require('node:test');
const assert=require('node:assert/strict');
const {formatIDR}=require('../../src/utils/currency');
const {hmac,encrypt,decrypt}=require('../../src/utils/crypto');
const {pageParams}=require('../../src/utils/pagination');
const {icon,icons}=require('../../src/utils/icons');
const {safeSameOriginUrl}=require('../../src/utils/url');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'../..');


test('balance checkout respects fixed stock reservations',()=>{
  const {hasAvailableStock}=require('../../src/services/order/order.service');

  // Stok total 10, empat unit sudah direservasi: hanya enam yang tersedia.
  assert.equal(hasAvailableStock({stock:10,reserved_stock:4,quantity:7}),false);
  assert.equal(hasAvailableStock({stock:10,reserved_stock:4,quantity:6}),true);
  assert.equal(hasAvailableStock({stock:5,reserved_stock:5,quantity:1}),false);
  assert.equal(hasAvailableStock({stock:5,reserved_stock:0,quantity:5}),true);

  const source=fs.readFileSync(
    path.join(root,'src/services/order/order.service.js'),
    'utf8'
  );
  const start=source.indexOf('async function createWalletOrder(');
  const end=source.indexOf('\nasync function createGatewayOrder(',start);

  assert.ok(start>=0&&end>start,'Wallet checkout function is absent.');
  const walletCheckout=source.slice(start,end);
  assert.match(
    walletCheckout,
    /!directBuyNow\s*&&\s*!hasAvailableStock\(item\)/,
    'Saldo checkout must reject quantities above available stock.'
  );
});


test('webhook parser prefers provider event ID',()=>{
  const crypto=require('crypto');
  const {
    initPaymentProvider,
    paymentProvider
  }=require('../../src/config/payment');

  initPaymentProvider({
    PAYMENT_PROVIDER:'generic-json',
    PAYMENT_WEBHOOK_SECRET:'test-secret',
    PAYMENT_WEBHOOK_SIGNATURE_ALGORITHM:'sha256'
  });

  const rawBody=JSON.stringify({
    id:'provider-id-001',
    reference:'PAY-001',
    amount:15000,
    status:'PAID'
  });

  const parsed=paymentProvider().parseWebhook(
    JSON.parse(rawBody),
    rawBody
  );

  assert.equal(parsed.eventId,'provider-id-001');
});

test('webhook parser falls back to raw-body SHA-256 when provider event ID is missing',()=>{
  const crypto=require('crypto');
  const {
    initPaymentProvider,
    paymentProvider
  }=require('../../src/config/payment');

  initPaymentProvider({
    PAYMENT_PROVIDER:'generic-json',
    PAYMENT_WEBHOOK_SECRET:'test-secret',
    PAYMENT_WEBHOOK_SIGNATURE_ALGORITHM:'sha256'
  });

  const rawBody=JSON.stringify({
    reference:'PAY-002',
    amount:25000,
    status:'PENDING'
  });

  const expected=
    'sha256:'+
    crypto.createHash('sha256')
      .update(rawBody)
      .digest('hex');

  const parsed=paymentProvider().parseWebhook(
    JSON.parse(rawBody),
    rawBody
  );

  assert.equal(parsed.eventId,expected);
});

test('webhook parser never uses payment reference as event ID fallback',()=>{
  const {
    initPaymentProvider,
    paymentProvider
  }=require('../../src/config/payment');

  initPaymentProvider({
    PAYMENT_PROVIDER:'generic-json',
    PAYMENT_WEBHOOK_SECRET:'test-secret',
    PAYMENT_WEBHOOK_SIGNATURE_ALGORITHM:'sha256'
  });

  const rawBody=JSON.stringify({
    reference:'PAY-003',
    amount:30000,
    status:'PAID'
  });

  const parsed=paymentProvider().parseWebhook(
    JSON.parse(rawBody),
    rawBody
  );

  assert.notEqual(parsed.eventId,'PAY-003');
  assert.match(parsed.eventId,/^sha256:[a-f0-9]{64}$/);
});


// BEGIN JYYR BUATQRIS TESTS
test('BuatQris rejects amounts above maximum or below minimum before sending a request',async()=>{
  const {BuatQrisProvider}=require('../../src/config/payment');
  const originalFetch=global.fetch;
  let requests=0;
  global.fetch=async()=>{requests++;throw new Error('provider should not be called');};
  try{
    const provider=new BuatQrisProvider({
      BUATQRIS_ACCOUNT_ID:'account-test',
      BUATQRIS_SECRET_TOKEN:'unit-test-secret-token-long-enough-123',
      BUATQRIS_FEE_BY:'buyer'
    });
    await assert.rejects(provider.createPayment({amount:999,testMode:true}),{
      code:'BUATQRIS_INVALID_AMOUNT',status:400
    });
    await assert.rejects(provider.createPayment({amount:1000001,testMode:true}),{
      code:'BUATQRIS_INVALID_AMOUNT',status:400
    });
    assert.equal(requests,0);
  }finally{global.fetch=originalFetch;}
});

test('BuatQris sends form-urlencoded request and stores total_amount',async()=>{
  const {BuatQrisProvider}=require('../../src/config/payment');
  const originalFetch=global.fetch;
  let requestUrl='';
  let requestOptions;

  global.fetch=async(url,options)=>{
    requestUrl=String(url);
    requestOptions=options;
    return {
      ok:true,
      status:200,
      json:async()=>({
        success:true,
        data:{
          transaction_id:'BQ-UNIT-001',
          amount:1000,
          total_amount:1017,
          payment_url:'https://pay.example.test/BQ-UNIT-001',
          qr_url:'https://images.example.test/BQ-UNIT-001.png',
          expired_at:'2026-10-12T12:00:00+07:00',
          status:'pending',
          is_test:true
        }
      })
    };
  };

  try{
    const provider=new BuatQrisProvider({
      BUATQRIS_ACCOUNT_ID:'account-test',
      BUATQRIS_SECRET_TOKEN:'unit-test-secret-token-long-enough-123',
      BUATQRIS_SIGNING_SECRET:'unit-test-signing-secret',
      BUATQRIS_CALLBACK_URL:'https://jyyrsh.my.id/api/payment/webhook',
      BUATQRIS_FEE_BY:'buyer',
      BUATQRIS_QRIS_METHOD:'qris_two',
      BUATQRIS_TEST_MODE:true,
      PAYMENT_REQUEST_TIMEOUT_MS:15000,
      APP_NAME:'JYYR STORE',
      APP_URL:'https://jyyrsh.my.id'
    });

    const result=await provider.createPayment({
      orderId:'ORDER-UNIT-001',
      amount:1000,
      testMode:true
    });

    const form=new URLSearchParams(requestOptions.body);

    assert.equal(requestUrl,'https://api.buatqris.site');
    assert.equal(requestOptions.method,'POST');
    assert.match(
      requestOptions.headers['content-type'],
      /^application\/x-www-form-urlencoded/
    );
    assert.equal(form.get('action'),'api_create_qris');
    assert.equal(form.get('account_id'),'account-test');
    assert.equal(form.get('amount'),'1000');
    assert.equal(form.get('fee_by'),'buyer');
    assert.equal(form.get('qris_method'),'qris_two');
    assert.equal(form.get('test'),'1');
    assert.equal(
      form.get('callback_url'),
      'https://jyyrsh.my.id/api/payment/webhook'
    );
    assert.equal(result.reference,'BQ-UNIT-001');
    assert.equal(result.raw.amount,1000);
    assert.equal(result.raw.totalAmount,1017);
    assert.equal(result.raw.isTest,true);
    assert.equal(result.paymentUrl,'https://pay.example.test/BQ-UNIT-001');
  }finally{
    global.fetch=originalFetch;
  }
});

test('BuatQris keeps requested amount, buyer total, and settlement fields distinct',async()=>{
  const {BuatQrisProvider}=require('../../src/config/payment');
  const originalFetch=global.fetch;
  let form;
  global.fetch=async(_url,options)=>{
    form=new URLSearchParams(options.body);
    return {ok:true,status:200,json:async()=>({success:true,data:{
      transaction_id:'BQ-ACCEPTANCE-1404',amount:1404,total_amount:1704,
      admin_fee:300,credit_amount:1104,payment_url:'https://pay.example.test/acceptance'
    }})};
  };
  try{
    const provider=new BuatQrisProvider({BUATQRIS_ACCOUNT_ID:'account-test',
      BUATQRIS_SECRET_TOKEN:'unit-test-secret-token-long-enough-123',BUATQRIS_FEE_BY:'buyer'});
    const result=await provider.createPayment({amount:1404,testMode:true});
    assert.equal(form.get('amount'),'1404');
    assert.equal(form.get('fee_by'),'buyer');
    assert.equal(result.raw.amount,1404);
    assert.equal(result.raw.totalAmount,1704);
    assert.equal(result.raw.totalAmount-result.raw.amount,300);
    assert.equal(result.raw.admin_fee,300);
    // credit_amount is settlement metadata, not the amount the customer paid.
    assert.equal(result.raw.credit_amount,1104);
  }finally{global.fetch=originalFetch;}
});

test('BuatQris rejects missing, invalid, lower, or mismatched returned amounts',async()=>{
  const {BuatQrisProvider}=require('../../src/config/payment');
  const originalFetch=global.fetch;
  const baseEnv={
    BUATQRIS_ACCOUNT_ID:'account-test',
    BUATQRIS_SECRET_TOKEN:'unit-test-secret-token-long-enough-123',
    BUATQRIS_FEE_BY:'buyer'
  };

  try{
    for(const data of [
      {transaction_id:'BQ-MISSING-TOTAL',amount:1000},
      {transaction_id:'BQ-INVALID-TOTAL',amount:1000,total_amount:'NaN'},
      {transaction_id:'BQ-LOWER-TOTAL',amount:1000,total_amount:999},
      {transaction_id:'BQ-MISMATCH-AMOUNT',amount:999,total_amount:1017}
    ]){
      global.fetch=async()=>({ok:true,status:200,json:async()=>({success:true,data:{
        ...data,payment_url:'https://pay.example.test/transaction'
      }})});
      await assert.rejects(
        new BuatQrisProvider(baseEnv).createPayment({amount:1000,testMode:true}),
        {code:'BUATQRIS_INVALID_RESPONSE'}
      );
    }
  }finally{
    global.fetch=originalFetch;
  }
});

test('BuatQris verifies sha256-prefixed HMAC over the raw body',()=>{
  const crypto=require('crypto');
  const {BuatQrisProvider}=require('../../src/config/payment');
  const secret='unit-test-signing-secret';
  const raw=Buffer.from(
    '{"event":"payment.success","transaction_id":"BQ-UNIT-002"}'
  );
  const signature='sha256='+crypto.createHmac('sha256',secret).update(raw).digest('hex');
  const provider=new BuatQrisProvider({BUATQRIS_SIGNING_SECRET:secret});

  assert.equal(provider.verifyWebhook(raw,signature),true);
  assert.equal(provider.verifyWebhook(raw,'sha256='+'0'.repeat(64)),false);
  assert.equal(provider.verifyWebhook(raw,''),false);
});

test('BuatQris maps success, expired, failed and the buyer total',()=>{
  const {BuatQrisProvider}=require('../../src/config/payment');
  const provider=new BuatQrisProvider({});
  const base={
    transaction_id:'BQ-UNIT-003',
    amount:1000,
    total_amount:1017,
    is_test:true
  };

  const success=provider.parseWebhook({
    ...base,event:'payment.success',status:'success'
  });
  const expired=provider.parseWebhook({
    ...base,event:'payment.expired',status:'expired'
  });
  const failed=provider.parseWebhook({
    ...base,event:'payment.failed',status:'failed'
  });

  assert.equal(success.reference,'BQ-UNIT-003');
  assert.equal(success.amount,1000);
  assert.equal(success.totalAmount,1017);
  assert.equal(success.status,'SUCCESS');
  assert.equal(success.isTest,true);
  assert.equal(expired.status,'EXPIRED');
  assert.equal(failed.status,'FAILED');
});

test('BuatQris webhook requires both the stored base amount and actual total snapshot',()=>{
  const {validateBuatQrisWebhookAmounts}=require('../../src/services/payment/payment.service');
  const payment={amount:1000,raw_reference:{totalAmount:1017}};
  assert.doesNotThrow(()=>validateBuatQrisWebhookAmounts(payment,{amount:1000,totalAmount:1017}));
  assert.throws(()=>validateBuatQrisWebhookAmounts(payment,{amount:999,totalAmount:1017}),{code:'PAYMENT_AMOUNT_MISMATCH'});
  assert.throws(()=>validateBuatQrisWebhookAmounts(payment,{amount:1000,totalAmount:1016}),{code:'PAYMENT_AMOUNT_MISMATCH'});
  assert.throws(()=>validateBuatQrisWebhookAmounts(payment,{amount:1000,totalAmount:1018}),{code:'PAYMENT_AMOUNT_MISMATCH'});
});

test('BuatQris settlement snapshot keeps customer total, admin fee, and credit separate',()=>{
  const {buildBuatQrisSettlementSnapshot}=require('../../src/services/payment/payment.service');
  const settlement=buildBuatQrisSettlementSnapshot({
    reference:'BQ-SETTLEMENT-1',amount:1404,totalAmount:1704,paidAt:'2026-11-29T01:00:00Z',
    metadata:{admin_fee:200,credit_amount:1204}
  },'PAID');
  assert.equal(settlement.amount,1404);
  assert.equal(settlement.total_amount,1704);
  assert.equal(settlement.qris_fee,300);
  assert.equal(settlement.admin_fee,200);
  assert.equal(settlement.credit_amount,1204);
  assert.notEqual(settlement.credit_amount,settlement.amount);
  assert.throws(()=>buildBuatQrisSettlementSnapshot({amount:1404,totalAmount:1403}),{code:'PAYMENT_AMOUNT_MISMATCH'});
});

test('BuatQris event identity is stable for repeated webhook deliveries',()=>{
  const {BuatQrisProvider}=require('../../src/config/payment');
  const provider=new BuatQrisProvider({});
  const event={
    event:'payment.success',
    transaction_id:'BQ-UNIT-004',
    status:'success',
    total_amount:1017
  };

  assert.equal(
    provider.parseWebhook(event).eventId,
    provider.parseWebhook({...event}).eventId
  );
  assert.notEqual(
    provider.parseWebhook(event).eventId,
    provider.parseWebhook({
      ...event,event:'payment.expired',status:'expired'
    }).eventId
  );
});
// END JYYR BUATQRIS TESTS

test('currency formatting is IDR-localized',()=>assert.match(formatIDR(15000),/15[.]000|Rp\s?15[.]000/i));
test('pagination clamps page/limit safely',()=>assert.deepEqual(pageParams({page:0,limit:500}),{page:1,limit:100,offset:0}));
test('webhook HMAC helper is deterministic',()=>assert.equal(hmac('hello','secret'),'88aab3ede8d3adf94d26ab90d3bafd4a2083070c3bcce9c014ee04a443847c0b'));
test('payment return URLs stay same-origin',()=>{
  assert.equal(
    safeSameOriginUrl('https://store.example/orders/123','/orders','https://store.example'),
    'https://store.example/orders/123'
  );
  assert.equal(
    safeSameOriginUrl('https://attacker.example/steal','/orders','https://store.example'),
    'https://store.example/orders'
  );
  assert.equal(
    safeSameOriginUrl('/deposit','/orders','https://store.example'),
    'https://store.example/deposit'
  );
});

test('Xendit return URLs require HTTPS',()=>{
  const {XenditProvider}=require('../../src/config/payment');
  const provider=new XenditProvider({XENDIT_RETURN_URL:'https://store.example/success'});
  assert.equal(provider.normalizeReturnUrl(),'https://store.example/success');
  assert.equal(provider.normalizeHttpsUrl('', 'XENDIT_CANCEL_RETURN_URL'),null);
  assert.throws(
    ()=>provider.normalizeHttpsUrl('http://store.example/cancel','XENDIT_CANCEL_RETURN_URL'),
    /harus HTTPS/
  );
});
test('icon system returns SVG',()=>assert.match(icon('download'),/^<svg[\s\S]*<\/svg>$/));

test('obsolete icon keys are removed and UI uses canonical replacements',()=>{
  const removed=[
    'activity','back','bar-chart','dashboard','tool','trash-can',
    'x','signal','users','deposit','inbox'
  ];

  for(const name of removed){
    assert.equal(
      Object.prototype.hasOwnProperty.call(icons,name),
      false,
      `${name} tidak boleh tersedia lagi di registry`
    );
  }

  const replacements=[
    'bar-chart-outlined','wrench','trash','circle-x','signal-slash',
    'interface-user-circle-circle-geometric','wallet','envelope'
  ];

  for(const name of replacements){
    assert.equal(typeof icons[name],'string',`${name} harus tersedia`);
  }

  assert.equal(typeof icons['nav-dashboards'],'string');

  const read=file=>fs.readFileSync(path.join(root,file),'utf8');
  const owner=read('views/owner/index.ejs');
  const notifications=read('views/pages/notifications.ejs');
  const cart=read('views/pages/cart.ejs');
  const browser=read('public/js/pages.js');

  const count=(text,value)=>text.split(value).length-1;

  assert.equal(count(owner,"icon('trash')"),3);
  assert.equal(count(owner,"icon('envelope')"),1);
  assert.equal(count(notifications,"icon('trash')"),1);
  assert.equal(count(cart,"icon('trash')"),1);
  assert.equal(count(browser,"window.JYYRIcon?.('trash')"),3);

  assert.ok(notifications.includes("n.type==='DEPOSIT'"));
  assert.ok(notifications.includes("? 'wallet'"));
  assert.ok(browser.includes("everySelected?'circle-x':'list-check'"));
  assert.ok(browser.includes("enabled?'circle-x':'layers'"));
  assert.ok(browser.includes("shouldSelect?'circle-x':'list-check'"));

  assert.equal(owner.includes("icon('trash-can')"),false);
  assert.equal(owner.includes("icon('inbox')"),false);
  assert.equal(notifications.includes("icon('trash-can')"),false);
  assert.equal(notifications.includes("? 'deposit'"),false);
  assert.equal(cart.includes("icon('trash-can')"),false);
  assert.equal(browser.includes("JYYRIcon?.('trash-can')"),false);
});

test('global icon registry preserves multicolor SVG viewBoxes',()=>{
  const cases=[
    ['withicons-lunar:crown','0 0 24 24'],
    ['streamline-plump-color:star-medal','0 0 48 48'],
    ['trophy-v1','0 0 128 128'],
    ['video-game','0 0 128 128']
  ];

  for(const [name,viewBox] of cases){
    const markup=icon(name);
    assert.match(markup,/^<svg[\s\S]*<\/svg>$/);
    assert.ok(
      markup.includes(`viewBox="${viewBox}"`),
      `${name} harus menggunakan viewBox aslinya`
    );
    assert.ok(
      markup.includes('stroke="none"'),
      `${name} tidak boleh mewarisi stroke monochrome`
    );
  }

  assert.match(icon('streamline-plump-color:star-medal'),/fill="#8fbffa"/);

  const trophyV1=icon('trophy-v1');
  assert.match(trophyV1,/fill="#2f2f2f"/);
  assert.match(trophyV1,/fill="#fcc21b"/);
  assert.match(trophyV1,/fill="#855c52"/);

  const trophyFirst=icon('trophy-v1')
    .match(/id="(jyyr-trophy-v1-[0-9]+)"/)?.[1];
  const trophySecond=icon('trophy-v1')
    .match(/id="(jyyr-trophy-v1-[0-9]+)"/)?.[1];

  assert.ok(trophyFirst && trophySecond);
  assert.notEqual(
    trophyFirst,
    trophySecond,
    'render trophy-v1 berulang tidak boleh menduplikasi ID SVG'
  );

  const appTemplate=fs.readFileSync(
    path.join(root,'views/app.ejs'),
    'utf8'
  );

  assert.ok(
    appTemplate.includes("'trophy-v1':'0 0 128 128'")
  );

  assert.ok(
    appTemplate.includes(
      "body=body.replace(/SVGKFFKCdLp/g,svgId);"
    )
  );
  assert.match(icon('video-game'),/fill="#464c4f"/);

  const first=icon('withicons-lunar:crown')
    .match(/id="(jyyr-crown-gradient-\d+)"/)?.[1];
  const second=icon('withicons-lunar:crown')
    .match(/id="(jyyr-crown-gradient-\d+)"/)?.[1];

  assert.ok(first && second);
  assert.notEqual(
    first,
    second,
    'render crown berulang tidak boleh menduplikasi ID gradient'
  );
});


test('navigation icons stay visibly scalable',()=>{
  const fs=require('fs');
  const nav=fs.readFileSync(require.resolve('../../public/css/navigation.css'),'utf8');
  const responsive=fs.readFileSync(require.resolve('../../public/css/responsive.css'),'utf8');
  const components=fs.readFileSync(require.resolve('../../public/css/components.css'),'utf8');

  assert.match(
    nav,
    /\.nav-link svg\{width:32px;height:32px;max-width:32px;max-height:32px;min-width:32px;min-height:32px;flex:0 0 32px/
  );

  assert.match(
    responsive,
    /\.bottom-item svg\{width:32px;height:32px;max-width:32px;max-height:32px;min-width:32px;min-height:32px;flex:0 0 32px/
  );

  assert.match(
    components,
    /\.icon\{[^}]*max-width:none;max-height:none/
  );
});

// BEGIN JYYR_BUATQRIS_STATUS_CONFLICT_TEST
test('BuatQris rejects conflicting event and body status',()=>{
  const {BuatQrisProvider}=require('../../src/config/payment');
  const parsed=new BuatQrisProvider({}).parseWebhook({
    event:'payment.success',
    transaction_id:'BQ-STATUS-CONFLICT',
    status:'failed',
    amount:1000,
    total_amount:1060,
    is_test:true
  });
  assert.equal(parsed.status,'');
});


test('AES-256-GCM encrypts and decrypts sensitive values',()=>{
  const secret=Buffer.alloc(32,7).toString('base64');
  const plaintext=JSON.stringify({
    target:'123456789',
    targetZone:'2345'
  });

  const encrypted=encrypt(plaintext,secret);

  assert.notEqual(encrypted,plaintext);
  assert.match(encrypted,/^v1\.[^.]+\.[^.]+\.[^.]+$/);
  assert.equal(decrypt(encrypted,secret),plaintext);
});

test('AES-256-GCM rejects tampered ciphertext and invalid keys',()=>{
  const secret=Buffer.alloc(32,7).toString('base64');
  const encrypted=encrypt('sensitive-value',secret);
  const parts=encrypted.split('.');
  parts[3]=(parts[3][0]==='A'?'B':'A')+parts[3].slice(1);

  assert.throws(()=>decrypt(parts.join('.'),secret));
  assert.throws(
    ()=>encrypt('sensitive-value','invalid-key'),
    error=>error.code==='ENCRYPTION_KEY_INVALID'
  );
});

// END JYYR_BUATQRIS_STATUS_CONFLICT_TEST
