const DEFAULT_TIMEOUT_MS=5000;

function safeText(value,fallback='—'){
  const text=String(value??'').replace(/[\r\n\t]+/g,' ').trim();
  return text||fallback;
}

function initialStatus(value){
  const status=String(value||'').toUpperCase();
  if(status==='PENDING')return 'Menunggu pembayaran';
  if(['PAID','PROCESSING','COMPLETED'].includes(status))return 'Sudah dibayar';
  return safeText(status,'Status tidak tersedia');
}

function paymentLabel(value){
  const method=String(value||'').toUpperCase();
  if(method==='BALANCE')return 'Wallet JYYR';
  if(method==='SANDBOX')return 'QRIS Sandbox';
  if(['GATEWAY','LIVE'].includes(method))return 'Gateway';
  return safeText(method);
}

function formatOrderMessage(order,items=[]){
  const createdAt=new Date(order?.created_at||Date.now());
  const time=Number.isNaN(createdAt.getTime())
    ?'Waktu tidak tersedia'
    :createdAt.toLocaleString('id-ID',{timeZone:'Asia/Jakarta',dateStyle:'medium',timeStyle:'short'});
  const productLines=(Array.isArray(items)?items:[]).map(item=>{
    const name=safeText(item?.product_name||item?.service_name||item?.name);
    const variant=String(item?.variant_label||'').trim();
    const quantity=Number(item?.quantity);
    return `• ${name}${variant?` — ${safeText(variant)}`:''} × ${Number.isSafeInteger(quantity)&&quantity>0?quantity:1}`;
  });
  return [
    '🛒 PESANAN BARU',
    `Nomor order: ${safeText(order?.order_number)}`,
    `Waktu pesanan: ${time} WIB`,
    `Produk/layanan:\n${productLines.length?productLines.join('\n'):'• Layanan'}`,
    `Total transaksi: Rp${Number(order?.total||0).toLocaleString('id-ID')}`,
    `Metode pembayaran: ${paymentLabel(order?.payment_method)}`,
    `Status awal: ${initialStatus(order?.status)}`
  ].join('\n');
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
      return sendMessage(formatOrderMessage(created.order,items));
    },
    async notifySprintpediaPaymentVerified({orderNumber,status}={}){
      const safeStatus=safeText(status,'reconciliation_required').replace(/[^a-zA-Z0-9_ -]/g,'').slice(0,64);
      return sendMessage([
        'JYYR-STORE NOTIFICATION','PEMBAYARAN TERVERIFIKASI',
        `Order ID: ${safeText(orderNumber)}`,
        `Status: ${safeStatus}`
      ].join('\n'));
    },
    async notifySprintpediaFinancialEvent({event,orderNumber,reference,amount}={}){
      const order=safeText(orderNumber,'—');
      const titles={
        pending_balance:'MENUNGGU SALDO SPRINTPEDIA',
        topup_confirmed:'TOP-UP SPRINTPEDIA TERVERIFIKASI',
        processing:'ORDER SPRINTPEDIA DIPROSES',
        refunded:'REFUND BERHASIL',
        completed:'ORDER SPRINTPEDIA SELESAI',
        settlement_pending:'SETTLEMENT MENUNGGU REKONSILIASI',
        profit_confirmed:'PROFIT TERKONFIRMASI'
      };
      const title=titles[String(event||'')];
      if(!title)return false;
      const lines=['JYYR-STORE NOTIFICATION',title];
      if(order!=='—')lines.push(`Order ID: ${order}`);
      if(reference)lines.push(`Referensi: ${safeText(reference).slice(0,100)}`);
      if(Number.isSafeInteger(Number(amount))&&Number(amount)>=0){
        lines.push(`Nominal terverifikasi: Rp${Number(amount).toLocaleString('id-ID')}`);
      }
      return sendMessage(lines.join('\n'));
    }
  });
}

const defaultNotifier=createTelegramOrderNotifier();

module.exports={createTelegramOrderNotifier,formatOrderMessage,notifyCreatedOrder:defaultNotifier.notifyCreatedOrder};
