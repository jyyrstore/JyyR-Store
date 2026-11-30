const DEFAULT_TIMEOUT_MS=5000;

function safeText(value,fallback='—'){
  const text=String(value??'').replace(/[\r\n\t]+/g,' ').trim();
  return text||fallback;
}

function initialStatus(value){
  const status=String(value||'').toUpperCase();
  if(status==='PENDING')return 'Pending';
  if(status==='PROCESSING')return 'Processing';
  if(status==='PARTIAL')return 'Partial';
  if(['PAID','COMPLETED'].includes(status))return status==='PAID'?'Paid':'Completed';
  return safeText(status,'Status tidak tersedia');
}

function statusIcon(value){
  const status=String(value||'').toUpperCase();
  return status==='PENDING'?'🟡':status==='PROCESSING'?'🔵':status==='PARTIAL'?'⚫':'🛒';
}

function paymentLabel(value){
  const method=String(value||'').toUpperCase();
  if(method==='BALANCE')return 'Wallet JYYR';
  if(method==='SANDBOX')return 'QRIS Sandbox';
  if(['GATEWAY','LIVE'].includes(method))return 'QRIS';
  return safeText(method);
}

function formatOrderMessage(order,items=[]){
  const createdAt=new Date(order?.created_at||Date.now());
  const parts=Number.isNaN(createdAt.getTime())?[]:new Intl.DateTimeFormat('en-GB',{
    timeZone:'Asia/Jakarta',day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'
  }).formatToParts(createdAt);
  const part=type=>parts.find(value=>value.type===type)?.value||'';
  const month=part('month');
  const time=parts.length?`${part('day')} ${month.slice(0,1).toUpperCase()}${month.slice(1)} ${part('year')}, ${part('hour')}.${part('minute')}`:'Waktu tidak tersedia';
  const category=String(items?.[0]?.order_type||'store').toLowerCase();
  const title=category==='dwigital'?'Transaksi Baru Dwigital':category==='sprintpedia'?'Transaksi Baru Sprintpedia':'Transaksi Baru JYYR-STORE';
  const status=String(order?.status||'PENDING').toUpperCase();
  const target=items?.[0]?.target;
  const serviceId=items?.[0]?.service_id;
  const itemName=safeText(items?.[0]?.product_name||items?.[0]?.service_name||items?.[0]?.name);
  const lines=[
    `${statusIcon(status)} ${title}`,
    `ID Transaksi — ${safeText(order?.order_number)}`,
    `Nama — ${safeText(order?.customer_name||order?.user_name)}`
  ];
  if(category==='sprintpedia')lines.push(`Service — ${safeText(serviceId)}`);
  else lines.push(`Produk — ${itemName}${items?.[0]?.variant_label?` / ${safeText(items[0].variant_label)}`:''}`);
  if(target)lines.push(`Target — ${safeText(target)}`);
  lines.push(`Quantity — ${Number.isSafeInteger(Number(items?.[0]?.quantity))?Number(items[0].quantity):1}`);
  lines.push(`Status — ${initialStatus(status)}`);
  lines.push(`Payment — ${paymentLabel(order?.payment_method)}`);
  lines.push(`Nominal — Rp${Number(order?.total||0).toLocaleString('id-ID')}`);
  lines.push(`Tanggal — ${time}`);
  return lines.join('\n');
}

function createTelegramOrderNotifier({env,fetchImpl=global.fetch,logger=console,timeoutMs=DEFAULT_TIMEOUT_MS}={}){
  const settings=env||require('../../config/env').loadEnv();
  async function sendMessage(text){
    const token=String(settings.TELEGRAM_BOT_TOKEN||'').trim();
    const chatId=String(settings.TELEGRAM_CHAT_ID||'').trim();
    if(!token||!chatId||typeof fetchImpl!=='function')return false;
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),Math.max(1,Number(timeoutMs)||DEFAULT_TIMEOUT_MS));
    try{
      const response=await fetchImpl(`https://api.telegram.org/bot${token}/sendMessage`,{
        method:'POST',headers:{'content-type':'application/json'},
        body:JSON.stringify({chat_id:chatId,text}),signal:controller.signal
      });
      const body=await response.json().catch(()=>null);
      if(!response.ok||body?.ok!==true){
        logger?.warn?.('[TELEGRAM ORDER] notification delivery failed',{status:Number(response.status)||0});
        return false;
      }
      return true;
    }catch(error){
      logger?.warn?.('[TELEGRAM ORDER] notification delivery failed',{reason:error?.name==='AbortError'?'timeout':'request_error'});
      return false;
    }finally{clearTimeout(timeout);}
  }
  return Object.freeze({
    async notifyCreatedOrder(created,items=[]){
      if(!created||created.duplicate===true||!created.order)return false;
      let order=created.order;
      if(!order.customer_name&&!order.user_name&&order.user_id){
        try{
          const profile=await require('../../repositories/profiles.repository').findById(order.user_id);
          order={...order,customer_name:profile?.username||profile?.full_name||profile?.name};
        }catch{/* Telegram remains best-effort when profile lookup is unavailable. */}
      }
      return sendMessage(formatOrderMessage(order,items));
    },
    async notifySprintpediaPaymentVerified({orderNumber,status}={}){
      const safeStatus=safeText(status,'reconciliation_required').replace(/[^a-zA-Z0-9_ -]/g,'').slice(0,64);
      return sendMessage([
        'JYYR-STORE NOTIFICATION','PEMBAYARAN TERVERIFIKASI',
        `Order ID: ${safeText(orderNumber)}`,
        `Status: ${safeStatus}`
      ].join('\n'));
    },
    async notifyOrderStatusChanged({orderNumber,status,category='store'}={}){
      const normalized=String(status||'').toUpperCase();
      if(!['PENDING','PROCESSING','PARTIAL'].includes(normalized))return false;
      const title=String(category).toLowerCase()==='dwigital'?'Transaksi Dwigital Diperbarui':
        String(category).toLowerCase()==='sprintpedia'?'Transaksi Sprintpedia Diperbarui':'Transaksi JYYR-STORE Diperbarui';
      return sendMessage([
        `${statusIcon(normalized)} ${title}`,
        `ID Transaksi — ${safeText(orderNumber)}`,
        `Status — ${initialStatus(normalized)}`
      ].join('\n'));
    },
    async notifySprintpediaFinancialEvent({event,orderNumber,reference,amount}={}){
      const order=safeText(orderNumber,'—');
      const titles={
        pending_balance:'MENUNGGU SALDO SPRINTPEDIA',
        topup_confirmed:'TOP-UP SPRINTPEDIA TERVERIFIKASI',
        processing:'ORDER SPRINTPEDIA DIPROSES',
        partial:'ORDER SPRINTPEDIA PARTIAL',
        refunded:'REFUND BERHASIL',
        completed:'ORDER SPRINTPEDIA SELESAI',
        settlement_pending:'SETTLEMENT MENUNGGU REKONSILIASI',
        profit_confirmed:'PROFIT TERKONFIRMASI'
      };
      const title=titles[String(event||'')];
      if(!title)return false;
      const icon=event==='partial'||event==='refunded'?'⚫':event==='processing'||event==='completed'?'🔵':event==='pending_balance'?'🟡':'🔔';
      const lines=[`${icon} ${title}`];
      if(order!=='—')lines.push(`Order ID: ${order}`);
      const persistedStatus=event==='partial'||event==='refunded'?'Partial':event==='processing'?'Processing':event==='pending_balance'?'Pending':null;
      if(persistedStatus)lines.push(`Status: ${persistedStatus}`);
      if(reference)lines.push(`Referensi: ${safeText(reference).slice(0,100)}`);
      if(Number.isSafeInteger(Number(amount))&&Number(amount)>=0){
        lines.push(`Nominal terverifikasi: Rp${Number(amount).toLocaleString('id-ID')}`);
      }
      return sendMessage(lines.join('\n'));
    }
  });
}

const defaultNotifier=createTelegramOrderNotifier();

module.exports={
  createTelegramOrderNotifier,
  formatOrderMessage,
  notifyCreatedOrder:defaultNotifier.notifyCreatedOrder,
  notifySprintpediaPaymentVerified:defaultNotifier.notifySprintpediaPaymentVerified,
  notifyOrderStatusChanged:defaultNotifier.notifyOrderStatusChanged,
  notifySprintpediaFinancialEvent:defaultNotifier.notifySprintpediaFinancialEvent
};
