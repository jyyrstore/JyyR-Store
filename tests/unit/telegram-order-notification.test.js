const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {createTelegramOrderNotifier}=require('../../src/services/telegram/order-notification.service');

function sampleOrder(overrides={}){
  return {
    id:'order-1',order_number:'JYR-20261129-ABC123',created_at:'2026-11-29T03:00:00.000Z',
    total:1404,payment_method:'GATEWAY',status:'PENDING',
    recipient_email:'private@example.test',recipient_phone:'08123456789',
    ...overrides
  };
}

test('new order sends a minimal Telegram message after creation metadata is available',async()=>{
  const requests=[];
  const notifier=createTelegramOrderNotifier({
    env:{TELEGRAM_BOT_TOKEN:'test-token',TELEGRAM_CHAT_ID:'-100123'},
    fetchImpl:async(url,options)=>{
      requests.push({url:String(url),body:JSON.parse(options.body)});
      return {ok:true,status:200,json:async()=>({ok:true})};
    },logger:{warn(){}}
  });
  const sent=await notifier.notifyCreatedOrder({order:sampleOrder(),duplicate:false},[
    {product_name:'Produk A',variant_label:'Paket 1',quantity:2}
  ]);
  assert.equal(sent,true);
  assert.equal(requests.length,1);
  assert.match(requests[0].url,/\/bottest-token\/sendMessage$/);
  assert.equal(requests[0].body.chat_id,'-100123');
  assert.match(requests[0].body.text,/PESANAN BARU/);
  assert.match(requests[0].body.text,/JYR-20261129-ABC123/);
  assert.match(requests[0].body.text,/Produk A — Paket 1 × 2/);
  assert.match(requests[0].body.text,/Rp1\.404/);
  assert.match(requests[0].body.text,/Gateway/);
  assert.match(requests[0].body.text,/Menunggu pembayaran/);
  assert.doesNotMatch(requests[0].body.text,/private@example|08123456789|order-1/);
});

test('idempotent duplicate orders do not send a second Telegram message',async()=>{
  let sends=0;
  const notifier=createTelegramOrderNotifier({
    env:{TELEGRAM_BOT_TOKEN:'test-token',TELEGRAM_CHAT_ID:'-100123'},
    fetchImpl:async()=>{sends++;return {ok:true,status:200,json:async()=>({ok:true})};},
    logger:{warn(){}}
  });
  assert.equal(await notifier.notifyCreatedOrder({order:sampleOrder(),duplicate:true},[]),false);
  assert.equal(sends,0);
});

test('unconfigured Telegram is a no-op and HTTP errors do not throw',async()=>{
  let sends=0;
  const unconfigured=createTelegramOrderNotifier({env:{},fetchImpl:async()=>{sends++;},logger:{warn(){}}});
  assert.equal(await unconfigured.notifyCreatedOrder({order:sampleOrder()},[]),false);
  assert.equal(sends,0);

  const rejected=createTelegramOrderNotifier({
    env:{TELEGRAM_BOT_TOKEN:'test-token',TELEGRAM_CHAT_ID:'-100123'},
    fetchImpl:async()=>({ok:false,status:500,json:async()=>({ok:false,description:'secret-bearing provider detail'})}),
    logger:{warn(){}}
  });
  assert.equal(await rejected.notifyCreatedOrder({order:sampleOrder()},[]),false);
});

test('Sprintpedia paid notification states the persisted lifecycle without customer data',async()=>{
  let text='';
  const notifier=createTelegramOrderNotifier({
    env:{TELEGRAM_BOT_TOKEN:'test-token',TELEGRAM_CHAT_ID:'-100123'},
    fetchImpl:async(_url,options)=>{text=JSON.parse(options.body).text;return {ok:true,status:200,json:async()=>({ok:true})};},
    logger:{warn(){}}
  });
  assert.equal(await notifier.notifySprintpediaPaymentVerified({orderNumber:'JYR-20261129-ABC123',status:'pending_balance'}),true);
  assert.match(text,/PEMBAYARAN TERVERIFIKASI/);
  assert.match(text,/Status: pending_balance/);
  assert.doesNotMatch(text,/private@example|08123456789|target/);
});

test('Telegram timeout is bounded and does not throw into order creation',async()=>{
  const notifier=createTelegramOrderNotifier({
    env:{TELEGRAM_BOT_TOKEN:'test-token',TELEGRAM_CHAT_ID:'-100123'},
    timeoutMs:10,
    fetchImpl:(_url,{signal})=>new Promise((resolve,reject)=>{
      signal.addEventListener('abort',()=>reject(Object.assign(new Error('aborted'),{name:'AbortError'})),{once:true});
    }),
    logger:{warn(){}}
  });
  assert.equal(await notifier.notifyCreatedOrder({order:sampleOrder()},[]),false);
});

test('all canonical order services notify after creation and skip duplicate results',()=>{
  const read=file=>fs.readFileSync(require('node:path').join(__dirname,'../..',file),'utf8');
  const regular=read('src/services/order/order.service.js');
  const dwigital=read('src/services/dwigital/purchase.service.js');
  const sprintpedia=read('src/services/sprintpedia/order.service.js');
  assert.match(regular,/if\(!result\?\.duplicate\)\{\s*await telegramOrderNotification\.notifyCreatedOrder\(result,result\.items\|\|\[\]\)/);
  assert.match(regular,/created=await withTransaction\(async\(client\)=>\{/);
  assert.match(regular,/if\(!created\?\.duplicate\)\{\s*await telegramOrderNotification\.notifyCreatedOrder\(created,created\.items\|\|\[\]\)/);
  assert.match(dwigital,/const created=await orders\.createPurchase\([\s\S]*?if\(!created\?\.duplicate\)\{\s*await telegram\.notifyCreatedOrder\(created,/);
  assert.match(sprintpedia,/const payment=await payments\.createForOrder[\s\S]*?await telegram\.notifyCreatedOrder\(finalOrder,/);
});
