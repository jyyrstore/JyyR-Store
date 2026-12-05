const {query,withTransaction}=require('../config/database');
const {decrypt}=require('../utils/crypto');
const {loadEnv}=require('../config/env');
const wallet=require('./wallet.repository');
const {notifySprintpediaFinancialEvent}=require('../services/sprintpedia/financial-notification.service');

function stateError(code,message,status=409){
  return Object.assign(new Error(message),{code,status,expose:false});
}

function sprintpediaRefundAmount(order){
  const orderAmount=Number(order?.total);
  if(!Number.isSafeInteger(orderAmount)||orderAmount<=0)return null;
  if(String(order?.payment_method||'').toUpperCase()!=='GATEWAY')return orderAmount;
  const raw=order.payment_raw_reference||{};
  const settlement=raw.settlement||{};
  const paidAmount=Number(settlement.amount??order.payment_amount);
  const totalAmount=Number(settlement.total_amount??raw.totalAmount??raw.total_amount);
  if(!Number.isSafeInteger(paidAmount)||paidAmount!==orderAmount||
    !Number.isSafeInteger(totalAmount)||totalAmount<paidAmount)return null;
  return totalAmount;
}

async function createForOrder(input={},client){
  if(!loadEnv().SPRINTPEDIA_ORDERABILITY_ENABLED){
    throw stateError('SPRINTPEDIA_ORDERABILITY_DISABLED','Orderability Sprintpedia sedang dinonaktifkan.');
  }
  const run=async db=>{
    const result=await db.query(
      `insert into sprintpedia_orders(
         order_id,service_id,product_name_snapshot,service_name_snapshot,provider_type_snapshot,
         target_encrypted,custom_comments_encrypted,quantity,supplier_price_api_snapshot,supplier_price_unit_snapshot,
         supplier_cost_snapshot,transaction_cost_snapshot,margin_snapshot,retail_price_snapshot,markup_percent_snapshot
       )
       select $1,$2,product.display_name,variant.display_name,source.provider_type,
         $3,$4,$5,source.supplier_price,source.supplier_price_unit,$6,$7,$8,$9,$10
       from sprintpedia_catalog source
       join sprintpedia_display_variants variant on variant.service_id=source.service_id
       join sprintpedia_display_products product on product.category_key=variant.category_key
       join sprintpedia_display_categories category on category.category_key=product.category_key
       where source.service_id=$2 and source.is_active and variant.is_active and product.is_active
         and category.is_active and variant.is_orderable
       returning *`,
      [input.orderId,input.serviceId,input.targetEncrypted,input.customCommentsEncrypted||null,input.quantity,
        input.supplierCostSnapshot??null,input.transactionCostSnapshot||0,input.marginSnapshot??100,input.retailPriceSnapshot??null,input.markupPercentageSnapshot??null]
    );
    if(!result.rowCount)throw stateError('SPRINTPEDIA_ORDER_NOT_ORDERABLE','Layanan belum orderable.');
    return result.rows[0];
  };
  return client?run(client):withTransaction(run);
}

async function createLocalOrder(input={}){
  const {userId,idempotencyKey,orderNumber,paymentMethod,serviceId,targetEncrypted,
    customCommentsEncrypted=null,quantity,supplierCostSnapshot,transactionCostSnapshot=0,
    marginSnapshot=100,retailPriceSnapshot,markupPercentageSnapshot}=input;
  if(!userId||!idempotencyKey||!orderNumber||!['BALANCE','GATEWAY'].includes(paymentMethod)||
    !/^\d+$/.test(String(serviceId||''))||!targetEncrypted||
    !Number.isSafeInteger(quantity)||quantity<1||
    !Number.isSafeInteger(supplierCostSnapshot)||supplierCostSnapshot<0||
    !Number.isSafeInteger(transactionCostSnapshot)||transactionCostSnapshot<0||
    !Number.isSafeInteger(marginSnapshot)||marginSnapshot<0||
    !Number.isSafeInteger(markupPercentageSnapshot)||markupPercentageSnapshot<0||markupPercentageSnapshot>100||
    !Number.isSafeInteger(retailPriceSnapshot)||retailPriceSnapshot<1){
    throw stateError('SPRINTPEDIA_LOCAL_ORDER_INVALID','Data checkout SSM Panel tidak valid.',400);
  }
  const result=await withTransaction(async client=>{
    await client.query(
      "select pg_advisory_xact_lock(hashtext($1))",
      [`jyyrstore:sprintpedia:checkout:${userId}:${idempotencyKey}`]
    );
    const existing=(await client.query(
      `select o.*,s.service_id,s.quantity s_quantity,s.payment_verified_at,
         s.supplier_order_id,s.submission_state,s.supplier_status,
         s.supplier_cost_snapshot,s.transaction_cost_snapshot,s.margin_snapshot,
         s.retail_price_snapshot,s.markup_percent_snapshot,s.supplier_price_api_snapshot,s.supplier_price_unit_snapshot
       from orders o join sprintpedia_orders s on s.order_id=o.id
       where o.user_id=$1 and o.idempotency_key=$2 limit 1`,[userId,idempotencyKey]
    )).rows[0];
    if(existing){
      if(String(existing.service_id)!==String(serviceId)||Number(existing.s_quantity)!==quantity||
        String(existing.payment_method)!==String(paymentMethod)){
        throw stateError('IDEMPOTENCY_KEY_REUSED','Kunci idempotensi sudah dipakai untuk data checkout lain.',409);
      }
      return {order:existing,duplicate:true};
    }
    let lockedWallet=null;
    let balanceBefore=0;
    if(paymentMethod==='BALANCE'){
      await wallet.ensure(client,userId);
      lockedWallet=(await client.query('select * from wallets where user_id=$1 for update',[userId])).rows[0];
      balanceBefore=Number(lockedWallet.balance);
      if(balanceBefore<retailPriceSnapshot)throw stateError('INSUFFICIENT_BALANCE','Saldo Wallet JYYR tidak mencukupi.',400);
    }
    let order=(await client.query(
      `insert into orders(order_number,user_id,subtotal,total,payment_method,status,idempotency_key,paid_at)
       values($1,$2,$3,$3,$4,'PENDING',$5,null) returning *`,
      [orderNumber,userId,retailPriceSnapshot,paymentMethod,idempotencyKey]
    )).rows[0];
    await createForOrder({orderId:order.id,serviceId,targetEncrypted,customCommentsEncrypted,quantity,
      supplierCostSnapshot,transactionCostSnapshot,marginSnapshot,retailPriceSnapshot,markupPercentageSnapshot},client);
    if(paymentMethod==='BALANCE'){
      const after=balanceBefore-retailPriceSnapshot;
      await client.query('update wallets set balance=$2,updated_at=now() where user_id=$1',[userId,after]);
      await client.query(
        `insert into wallet_transactions(wallet_id,user_id,type,amount,balance_before,balance_after,reference,status,reason,metadata)
         values($1,$2,'PURCHASE',$3,$4,$5,$6,'COMPLETED','Pembelian SSM Panel',$7::jsonb)`,
        [lockedWallet.id,userId,retailPriceSnapshot,balanceBefore,after,orderNumber,
          JSON.stringify({orderId:order.id,provider:'sprintpedia'})]
      );
      order=(await client.query(
        `update orders set status='PAID',paid_at=now(),updated_at=now()
         where id=$1 and status='PENDING' returning *`,[order.id]
      )).rows[0];
      if(!order)throw stateError('SPRINTPEDIA_WALLET_PAYMENT_STATE_INVALID','Status pembayaran wallet tidak dapat diperbarui.');
    }
    return {order,duplicate:false};
  });
  return result;
}

async function markPaymentVerified(orderId){
  const result=await withTransaction(async client=>{
    const order=(await client.query(
      `select id,status,paid_at,payment_method,order_number,s.payment_verified_at,
         exists(select 1 from payments payment where payment.order_id=orders.id and payment.status='PAID') gateway_paid,
         exists(select 1 from wallet_transactions tx where tx.reference=orders.order_number and tx.type='PURCHASE' and tx.status='COMPLETED') wallet_paid
       from orders join sprintpedia_orders s on s.order_id=orders.id where orders.id=$1 for update of orders,s`,[orderId]
    )).rows[0];
    if(!order||order.status!=='PAID'||!order.paid_at||
      !(order.gateway_paid||order.wallet_paid)){
      throw stateError('SPRINTPEDIA_PAYMENT_NOT_VERIFIED','Pembayaran belum terverifikasi.');
    }
    const payment=(await client.query(
      `select amount,raw_reference from payments where order_id=$1 and status='PAID' order by paid_at desc nulls last limit 1`,[orderId]
    )).rows[0];
    const settlement=payment?.raw_reference?.settlement||null;
    const amount=payment?Number(settlement?.amount??payment.amount):null;
    const totalAmount=payment?Number(settlement?.total_amount??payment.raw_reference?.totalAmount??payment.raw_reference?.total_amount):null;
    if(payment&&(!Number.isSafeInteger(amount)||amount<0||!Number.isSafeInteger(totalAmount)||totalAmount<amount)){
      throw stateError('SPRINTPEDIA_PAYMENT_SETTLEMENT_INVALID','Data settlement pembayaran Sprintpedia tidak valid.',409);
    }
    const actualFee=payment?totalAmount-amount:null;
    const updated=await client.query(
      `update sprintpedia_orders set payment_verified_at=coalesce(payment_verified_at,$2),
         transaction_cost_snapshot=coalesce($3,transaction_cost_snapshot),updated_at=now()
       where order_id=$1 returning order_id`,[orderId,order.paid_at,actualFee]
    );
    if(!updated.rowCount)throw stateError('SPRINTPEDIA_ORDER_NOT_FOUND','Order SSM Panel tidak ditemukan.',404);
    const markup=Number((await client.query('select margin_snapshot from sprintpedia_orders where order_id=$1',[orderId])).rows[0]?.margin_snapshot)||0;
    if(payment)await client.query(
      `insert into sprintpedia_profit_ledger(order_id,payment_id,expected_markup,payment_amount,payment_total_amount,payment_admin_fee,payment_credit_amount,payment_transaction_id,profit_status)
       select $1,p.id,$2,$3,$4,$5,$6,p.reference,'PENDING_RECONCILIATION'
       from payments p where p.order_id=$1 and p.status='PAID' order by p.paid_at desc nulls last limit 1
       on conflict(order_id) do nothing`,
      [orderId,markup,amount,totalAmount,Number.isSafeInteger(Number(settlement?.admin_fee))?Number(settlement.admin_fee):null,
        Number.isSafeInteger(Number(settlement?.credit_amount))?Number(settlement.credit_amount):null]
    );
    const newlyVerified=!order.payment_verified_at;
    if(newlyVerified)await client.query(
      `insert into sprintpedia_financial_audit_events(order_id,event_type,metadata)
       values($1,'SPRINTPEDIA_PAYMENT_VERIFIED','{}'::jsonb)`,[orderId]
    );
    return newlyVerified;
  });
  if(result){
    const order=(await query('select order_number from orders where id=$1',[orderId])).rows[0];
    await notifySprintpediaFinancialEvent({event:'settlement_pending',orderNumber:order?.order_number});
  }
  return result;
}

async function findForUser(orderId,userId){
  const result=await query(
    `select o.id order_id,o.order_number,o.user_id,o.total,o.status order_status,
       o.payment_method,o.paid_at,o.created_at order_created_at,s.*,
       coalesce(platform.name,catalog_platform.name) sprintpedia_platform_name,
       catalog.refill_eligible,catalog.cancel_eligible
     from orders o join sprintpedia_orders s on s.order_id=o.id
     left join sprintpedia_display_variants display_variant on display_variant.service_id=s.service_id
     left join sprintpedia_display_products display_product on display_product.category_key=display_variant.category_key
     left join sprintpedia_display_categories platform on platform.category_key=display_product.platform_category_key
     left join sprintpedia_catalog catalog on catalog.service_id=s.service_id
     left join sprintpedia_display_categories service_category
       on service_category.provider_category=catalog.provider_category and service_category.is_platform=false
     left join sprintpedia_display_categories catalog_platform
       on catalog_platform.category_key=service_category.platform_key
     where o.id=$1 and o.user_id=$2 limit 1`,[orderId,userId]
  );
  return result.rows[0]||null;
}

async function claimSupplierSubmission(orderId){
  if(!loadEnv().SPRINTPEDIA_ORDERABILITY_ENABLED){
    throw stateError('SPRINTPEDIA_ORDERABILITY_DISABLED','Orderability Sprintpedia sedang dinonaktifkan.');
  }
  return withTransaction(async client=>{
    await client.query("select pg_advisory_xact_lock(hashtext('jyyrstore:sprintpedia:capital_reservation'))");
    const row=(await client.query(
      `select s.*,o.status order_status,o.paid_at,source.is_active source_active,
         source.provider_name,source.minimum_quantity,source.maximum_quantity,source.provider_type,source.supplier_price_unit,
         variant.is_active variant_active,variant.is_orderable,variant.retail_price,
         product.is_active product_active,category.is_active category_active,
         platform.is_active platform_active
       from sprintpedia_orders s
       join orders o on o.id=s.order_id
       join sprintpedia_catalog source on source.service_id=s.service_id
       join sprintpedia_display_variants variant on variant.service_id=source.service_id
       join sprintpedia_display_products product on product.category_key=variant.category_key
       join sprintpedia_display_categories category on category.category_key=product.category_key
       join sprintpedia_display_categories platform on platform.category_key=product.platform_category_key
       where s.order_id=$1 for update of s,o`,[orderId]
    )).rows[0];
    if(!row)return {claimed:false,state:'not_found'};
    if(row.order_status!=='PAID'||!row.paid_at||!row.payment_verified_at){
      throw stateError('SPRINTPEDIA_PAYMENT_NOT_VERIFIED','Pembayaran belum terverifikasi.');
    }
    if(!row.source_active||!row.variant_active||!row.product_active||!row.category_active||!row.platform_active||
      !row.is_orderable){
      throw stateError('SPRINTPEDIA_ORDERABILITY_DISABLED','Layanan belum memenuhi gate orderability.');
    }
    if(!['not_submitted','pending_balance'].includes(row.submission_state))return {claimed:false,state:row.submission_state};
    const env=loadEnv();
    if(!env.ENCRYPTION_KEY)throw stateError('SPRINTPEDIA_ORDER_ENCRYPTION_UNAVAILABLE','Kunci enkripsi order belum tersedia.',503);
    let target;
    let customComments='';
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
      throw stateError('SPRINTPEDIA_ORDER_DATA_UNREADABLE','Data order SSM Panel tidak dapat dibaca.',503);
    }
    const {validateOrderInput}=require('../services/sprintpedia/order.service');
    const parameters=validateOrderInput({
      service_id:row.service_id,provider_type:row.provider_type,
      minimum_quantity:row.minimum_quantity,maximum_quantity:row.maximum_quantity,
      is_active:row.source_active,display_active:row.variant_active,source_active:row.source_active
    },{target,quantity:row.quantity,customComments,customLink});
    const supplierCostRequired=Number(row.supplier_cost_snapshot);
    if(!Number.isSafeInteger(supplierCostRequired)||supplierCostRequired<0){
      throw stateError('SPRINTPEDIA_PROVIDER_BALANCE_UNVERIFIED','Biaya supplier pada snapshot order tidak valid.',503);
    }
    const updated=await client.query(
      `update sprintpedia_orders set submission_state='submitting',submission_started_at=now(),updated_at=now()
       where order_id=$1 and submission_state in ('not_submitted','pending_balance') returning order_id`,[orderId]
    );
    if(!updated.rowCount)return {claimed:false,state:'submitting'};
    return {claimed:true,state:'submitting',parameters,supplierCostRequired};
  });
}

async function markSupplierSubmitted({orderId,supplierOrderId,supplierChargeRaw,observedBalanceAfter=null}={}){
  const id=String(supplierOrderId||'');
  const charge=String(supplierChargeRaw??'');
  if(!/^\d+$/.test(id)||!/^\d+(?:\.\d+)?$/.test(charge))throw stateError('SPRINTPEDIA_ORDER_RESULT_INVALID','Respons supplier order tidak valid.',502);
  const result=await withTransaction(async client=>{
    await client.query("select pg_advisory_xact_lock(hashtext('jyyrstore:sprintpedia:capital_reservation'))");
    const result=await client.query(
      `update sprintpedia_orders set supplier_order_id=$2,supplier_charge_raw=$3,
         submission_state='submitted',supplier_status='pending',submitted_at=now(),updated_at=now()
       where order_id=$1 and submission_state='submitting' returning order_id`,[orderId,id,charge]
    );
    if(!result.rowCount)throw stateError('SPRINTPEDIA_SUBMISSION_STATE_INVALID','Transisi pengiriman order tidak valid.');
    const reservation=await client.query(
      `update sprintpedia_supplier_reservations set reservation_status=case
          when $3::bigint is not null and observed_balance_before>$3::bigint
           and not exists(select 1 from sprintpedia_supplier_reservations other
             where other.order_id<>$1 and other.reservation_status in ('ACTIVE','SUBMISSION_UNKNOWN','RECONCILIATION_REQUIRED'))
           and not exists(select 1 from sprintpedia_orders where submission_state='submitting') then 'CONSUMED'
          else 'RECONCILIATION_REQUIRED' end,
       supplier_order_id=$2,observed_balance_after=$3,
       verified_supplier_debit=case when $3::bigint is not null and observed_balance_before>$3::bigint
          and not exists(select 1 from sprintpedia_supplier_reservations other
            where other.order_id<>$1 and other.reservation_status in ('ACTIVE','SUBMISSION_UNKNOWN','RECONCILIATION_REQUIRED'))
          and not exists(select 1 from sprintpedia_orders where submission_state='submitting')
          then observed_balance_before-$3::bigint else null end,
       evidence_reference=case when $3::bigint is not null and observed_balance_before>$3::bigint
          and not exists(select 1 from sprintpedia_supplier_reservations other
            where other.order_id<>$1 and other.reservation_status in ('ACTIVE','SUBMISSION_UNKNOWN','RECONCILIATION_REQUIRED'))
          and not exists(select 1 from sprintpedia_orders where submission_state='submitting')
          then 'SPRINTPEDIA_PROFILE_BALANCE_DELTA' else null end,
       reconciled_at=case when $3::bigint is not null and observed_balance_before>$3::bigint
          and not exists(select 1 from sprintpedia_supplier_reservations other
            where other.order_id<>$1 and other.reservation_status in ('ACTIVE','SUBMISSION_UNKNOWN','RECONCILIATION_REQUIRED'))
          and not exists(select 1 from sprintpedia_orders where submission_state='submitting')
          then now() else null end,updated_at=now()
       where order_id=$1 and reservation_status='ACTIVE'
       returning order_id,reservation_status,required_amount,observed_balance_before,verified_supplier_debit`,[orderId,id,observedBalanceAfter]
    );
    if(!reservation.rowCount)throw stateError('SPRINTPEDIA_CAPITAL_RESERVATION_MISSING','Reservasi modal supplier tidak tersedia setelah submission.');
    await client.query("update orders set status='PROCESSING',updated_at=now() where id=$1 and status='PAID'",[orderId]);
    const unresolved=Number((await client.query(
      `select count(*)::int count from sprintpedia_supplier_reservations
       where reservation_status in ('ACTIVE','SUBMISSION_UNKNOWN','RECONCILIATION_REQUIRED')`
    )).rows[0].count);
    const submitting=Number((await client.query(
      `select count(*)::int count from sprintpedia_orders where submission_state='submitting'`
    )).rows[0].count);
    if(reservation.rows[0].reservation_status==='CONSUMED'&&!unresolved&&!submitting){
      await client.query(
        `update sprintpedia_supplier_capital_state set reconciliation_status='READY',last_reconciled_balance=$1,
         latest_unconfirmed_balance=null,last_reconciled_at=now(),last_profile_sync_at=now(),updated_at=now() where id=1`,
        [observedBalanceAfter]
      );
      await client.query(
        `insert into sprintpedia_financial_audit_events(order_id,event_type,metadata)
         values($1,'SPRINTPEDIA_SUPPLIER_DEBIT_AUTO_VERIFIED',$2::jsonb)`,
        [orderId,JSON.stringify({requiredAmount:Number(reservation.rows[0].required_amount),
          verifiedSupplierDebit:Number(reservation.rows[0].verified_supplier_debit),
          observedBalanceBefore:Number(reservation.rows[0].observed_balance_before),observedBalanceAfter,
          evidence:'unique_provider_profile_balance_delta'})]
      );
    }else{
      await client.query(
        `update sprintpedia_supplier_capital_state set reconciliation_status='RECONCILIATION_REQUIRED',
         last_reconciled_balance=null,last_reconciled_at=null,latest_unconfirmed_balance=$1,updated_at=now() where id=1`,
        [observedBalanceAfter]
      );
    }
    return (await client.query('select order_number from orders where id=$1',[orderId])).rows[0];
  });
  await notifySprintpediaFinancialEvent({event:'processing',orderNumber:result?.order_number,supplierOrderId:id});
  return result;
}

async function markSubmissionUnknown({orderId,errorCode,supplierOrderId,observedBalanceAfter=null}={}){
  await withTransaction(async client=>{
    const changed=await client.query(
      `update sprintpedia_orders set submission_state='unknown',supplier_order_id=coalesce($3,supplier_order_id),last_error_code=$2,updated_at=now()
       where order_id=$1 and submission_state='submitting' returning order_id`,[orderId,String(errorCode||'SPRINTPEDIA_RESULT_UNKNOWN').slice(0,96),/^\d+$/.test(String(supplierOrderId||''))?String(supplierOrderId):null]
    );
    if(changed.rowCount)await client.query(
      `update sprintpedia_supplier_reservations set reservation_status='SUBMISSION_UNKNOWN',supplier_order_id=coalesce($2,supplier_order_id),
       observed_balance_after=coalesce($3,observed_balance_after),updated_at=now()
       where order_id=$1 and reservation_status='ACTIVE'`,[orderId,/^\d+$/.test(String(supplierOrderId||''))?String(supplierOrderId):null,observedBalanceAfter]
    );
    if(changed.rowCount)await client.query(
      `update sprintpedia_supplier_capital_state set reconciliation_status='RECONCILIATION_REQUIRED',last_reconciled_balance=null,last_reconciled_at=null,updated_at=now() where id=1`
    );
  });
}

async function markSupplierPendingBalance({orderId,errorCode,confirmedShortage=true}={}){
  const result=await withTransaction(async client=>{
    const current=(await client.query(
      `select balance_shortage_at from sprintpedia_orders where order_id=$1 and submission_state='submitting' for update`,
      [orderId]
    )).rows[0];
    if(!current)throw stateError('SPRINTPEDIA_SUBMISSION_STATE_INVALID','Transisi saldo provider tidak valid.');
    const result=await client.query(
      `update sprintpedia_orders set submission_state='pending_balance',
         balance_shortage_at=case when $3 then coalesce(balance_shortage_at,now()) else balance_shortage_at end,
         last_error_code=$2,updated_at=now()
       where order_id=$1 and submission_state='submitting' returning order_id`,[orderId,String(errorCode||'SPRINTPEDIA_PROVIDER_BALANCE_INSUFFICIENT').slice(0,96),confirmedShortage===true]
    );
    if(!result.rowCount)return null;
    await client.query(
      `update sprintpedia_supplier_reservations set reservation_status='RELEASED',reconciled_at=now(),updated_at=now()
       where order_id=$1 and reservation_status='ACTIVE'`,[orderId]
    );
    if(confirmedShortage&&!current.balance_shortage_at)await client.query(
      `insert into sprintpedia_financial_audit_events(order_id,event_type,metadata) values($1,'SPRINTPEDIA_PENDING_BALANCE','{}'::jsonb)`,[orderId]
    );
    return {...(await client.query('select order_number from orders where id=$1',[orderId])).rows[0],firstShortage:confirmedShortage&&!current.balance_shortage_at};
  });
  if(result?.firstShortage)await notifySprintpediaFinancialEvent({event:'pending_balance',orderNumber:result?.order_number});
}

async function listPaidOrdersPendingBalance({limit=25}={}){
  const cap=Math.max(1,Math.min(100,Number(limit)||25));
  return (await query(
    `select s.order_id,s.supplier_cost_snapshot,s.payment_verified_at,s.balance_shortage_at
     from sprintpedia_orders s join orders o on o.id=s.order_id
     where o.status='PAID' and s.payment_verified_at is not null
       and s.submission_state='pending_balance' and s.supplier_order_id is null
     order by s.payment_verified_at asc,s.order_id asc limit $1`,[cap]
  )).rows;
}

async function refundExpiredPendingBalance(orderId){
  const leaseToken=await module.exports.acquireSupplierProcessorLock({leaseSeconds:120});
  if(!leaseToken)return {refunded:false,locked:true};
  try{
  const result=await withTransaction(async client=>{
    const row=(await client.query(
      `select o.*,s.submission_state,s.payment_verified_at,s.supplier_order_id,s.supplier_status,
         p.id payment_id,p.amount payment_amount,p.raw_reference payment_raw_reference
       from orders o join sprintpedia_orders s on s.order_id=o.id
       left join lateral (select id,amount,raw_reference from payments where order_id=o.id and status='PAID' order by paid_at desc nulls last limit 1) p on true
       where o.id=$1 and s.balance_shortage_at<=now()-interval '30 minutes' for update of o,s`,[orderId]
    )).rows[0];
    if(!row||row.status!=='PAID'||row.submission_state!=='pending_balance'||row.supplier_order_id||
      !row.payment_verified_at)return {refunded:false};
    const existing=(await client.query("select id from refunds where order_id=$1 and status='COMPLETED' limit 1",[orderId])).rows[0];
    if(existing)return {refunded:false,duplicate:true};
    const amount=sprintpediaRefundAmount(row);
    if(!Number.isSafeInteger(amount)||amount<=0)throw stateError('SPRINTPEDIA_REFUND_AMOUNT_INVALID','Nominal refund settlement tidak tersedia atau tidak cocok.',409);
    await wallet.ensure(client,row.user_id);
    const walletRow=(await client.query('select * from wallets where user_id=$1 for update',[row.user_id])).rows[0];
    const before=Number(walletRow.balance),after=before+amount;
    if(!Number.isSafeInteger(before)||!Number.isSafeInteger(after))throw stateError('SPRINTPEDIA_REFUND_WALLET_INVALID','Saldo Wallet tidak valid.',409);
    const refund=(await client.query(
      `insert into refunds(order_id,payment_id,user_id,amount,reason,status,created_by)
       values($1,$2,$3,$4,$5,'COMPLETED',null) returning id`,
      [row.id,row.payment_id||null,row.user_id,amount,'Sprintpedia belum memiliki saldo dalam 30 menit; refund ke Deposit Wallet.']
    )).rows[0];
    await client.query('update wallets set balance=$2,updated_at=now() where user_id=$1',[row.user_id,after]);
    await client.query(
      `insert into wallet_transactions(wallet_id,user_id,type,amount,balance_before,balance_after,reference,status,reason,metadata)
       values($1,$2,'REFUND',$3,$4,$5,$6,'COMPLETED',$7,$8::jsonb)`,
      [walletRow.id,row.user_id,amount,before,after,row.order_number,'Refund timeout Sprintpedia',JSON.stringify({orderId:row.id,refundId:refund.id,provider:'sprintpedia',paymentStatus:'PAID',includesPaymentFee:true})]
    );
    await client.query("update orders set status='REFUNDED',updated_at=now() where id=$1",[row.id]);
    await client.query("update sprintpedia_orders set submission_state='refunded',supplier_status='failed',last_error_code='SPRINTPEDIA_BALANCE_TIMEOUT_REFUNDED',updated_at=now() where order_id=$1",[row.id]);
    const merchantCredit=Number(row.payment_raw_reference?.settlement?.credit_amount??row.payment_raw_reference?.credit_amount??row.total);
    if(!Number.isSafeInteger(merchantCredit)||merchantCredit<0){
      throw stateError('SPRINTPEDIA_REFUND_SETTLEMENT_INVALID','Nominal settlement merchant tidak valid.',409);
    }
    const storeLoss=Math.max(0,amount-merchantCredit);
    await client.query(
      `update sprintpedia_profit_ledger set profit_status='REVERSED',realized_profit=null,
         other_verified_store_costs=other_verified_store_costs+$2,
         other_verified_store_cost_evidence_reference=case
           when $2=0 then other_verified_store_cost_evidence_reference
           when other_verified_store_cost_evidence_reference is null then $3
           else left(other_verified_store_cost_evidence_reference||'; '||$3,500)
         end,updated_at=now() where order_id=$1`,[row.id,storeLoss,`refund:${refund.id}`]
    );
    await client.query(
      `update sprintpedia_supplier_reservations set reservation_status='RELEASED',reconciled_at=now(),updated_at=now()
       where order_id=$1 and reservation_status='ACTIVE'`,[row.id]
    );
    await require('../services/notification/notification.service').notify(row.user_id,{
      type:'PAYMENT',title:'Refund berhasil',
      body:`Order ${row.order_number} belum dapat diproses Sprintpedia. Rp${amount.toLocaleString('id-ID')} telah dikreditkan ke Deposit Wallet.`,
      link:`/orders/${row.id}`
    },client);
    await client.query(
      `insert into activity_logs(action,entity_type,entity_id,metadata)
       values('SPRINTPEDIA_BALANCE_TIMEOUT_REFUND','order',$1,$2::jsonb)`,
      [row.id,JSON.stringify({refundId:refund.id,amount,paymentId:row.payment_id||null,paymentStatus:'PAID',submissionState:'pending_balance',
        paymentTotal:Number(row.payment_raw_reference?.settlement?.total_amount??row.payment_raw_reference?.totalAmount??row.payment_raw_reference?.total_amount??row.total),
        buatqrisCredit:merchantCredit,
        transactionFee:Math.max(0,amount-Number(row.total)),storeLoss,
        refundedAt:new Date().toISOString(),reason:'Sprintpedia balance shortage exceeded 30 minutes',includesPaymentFee:true})]
    );
    await client.query(
      `insert into sprintpedia_financial_audit_events(order_id,event_type,metadata)
       values($1,'SPRINTPEDIA_BALANCE_TIMEOUT_FULL_REFUND',$2::jsonb)`,
      [row.id,JSON.stringify({refundId:refund.id,paymentTotal:amount,merchantCredit,
        transactionFee:Math.max(0,amount-Number(row.total)),storeLoss,reason:'SPRINTPEDIA_BALANCE_TIMEOUT'})]
    );
    return {refunded:true,amount,orderNumber:row.order_number};
  });
  if(result?.refunded){
    await notifySprintpediaFinancialEvent({event:'refunded',orderNumber:result.orderNumber,amount:result.amount});
  }
  return result;
  }finally{
    await module.exports.releaseSupplierProcessorLock(leaseToken).catch(()=>{});
  }
}

async function markSubmissionRejected({orderId,errorCode,verifiedBalanceAfter}={}){
  await withTransaction(async client=>{
    const reservation=(await client.query('select observed_balance_before from sprintpedia_supplier_reservations where order_id=$1 for update',[orderId])).rows[0];
    if(!reservation||reservation.observed_balance_before===null||
      !Number.isSafeInteger(verifiedBalanceAfter)||Number(reservation.observed_balance_before)!==verifiedBalanceAfter){
      throw stateError('SPRINTPEDIA_REJECTION_BALANCE_UNVERIFIED','Penolakan supplier belum terbukti tanpa debit.');
    }
    const result=await client.query(
      `update sprintpedia_orders set submission_state='rejected',supplier_status='failed',last_error_code=$2,updated_at=now()
       where order_id=$1 and submission_state='submitting' returning order_id`,[orderId,String(errorCode||'SPRINTPEDIA_ORDER_REJECTED').slice(0,96)]
    );
    if(result.rowCount){
      await client.query("update orders set status='FAILED',updated_at=now() where id=$1 and status in ('PAID','PROCESSING')",[orderId]);
      await client.query(
        `update sprintpedia_supplier_reservations set reservation_status='RELEASED',reconciled_at=now(),updated_at=now()
         where order_id=$1 and reservation_status='ACTIVE'`,[orderId]
      );
      await client.query(
        `update sprintpedia_supplier_capital_state set reconciliation_status='READY',last_reconciled_balance=$1,
         latest_unconfirmed_balance=null,last_reconciled_at=now(),updated_at=now() where id=1`,[verifiedBalanceAfter]
      );
      await client.query(
        `insert into sprintpedia_financial_audit_events(order_id,event_type,metadata)
         values($1,'SPRINTPEDIA_REJECTION_NO_DEBIT_VERIFIED',$2::jsonb)`,[orderId,JSON.stringify({observedBalance:verifiedBalanceAfter})]
      );
    }
  });
}

async function recoverStaleSupplierSubmissions({limit=25}={}){
  const cap=Math.min(100,Math.max(1,Number(limit)||25));
  return withTransaction(async client=>{
    const rows=(await client.query(
      `select s.order_id,r.reservation_status
       from sprintpedia_orders s
       left join sprintpedia_supplier_reservations r on r.order_id=s.order_id
       where s.submission_state='submitting' and s.submission_started_at<=now()-interval '5 minutes'
       order by s.submission_started_at asc,s.order_id asc
       limit $1 for update of s skip locked`,[cap]
    )).rows;
    let ambiguous=0,requeuedBeforeSubmission=0;
    for(const row of rows){
      const mayHaveReachedProvider=row.reservation_status&&row.reservation_status!=='RELEASED';
      const next=mayHaveReachedProvider?'unknown':row.reservation_status==='RELEASED'?'pending_balance':'not_submitted';
      const result=await client.query(
        `update sprintpedia_orders set submission_state=$2,last_error_code=$3,updated_at=now()
         where order_id=$1 and submission_state='submitting' returning order_id`,
        [row.order_id,next,mayHaveReachedProvider?'SPRINTPEDIA_STALE_SUBMISSION_UNKNOWN':'SPRINTPEDIA_STALE_BEFORE_SUBMISSION']
      );
      if(!result.rowCount)continue;
      if(mayHaveReachedProvider){
        ambiguous++;
        await client.query(
          `update sprintpedia_supplier_reservations set reservation_status='SUBMISSION_UNKNOWN',updated_at=now()
           where order_id=$1 and reservation_status='ACTIVE'`,[row.order_id]
        );
        await client.query(
          `update sprintpedia_supplier_capital_state set reconciliation_status='RECONCILIATION_REQUIRED',last_reconciled_balance=null,last_reconciled_at=null,updated_at=now() where id=1`
        );
      }else requeuedBeforeSubmission++;
      await client.query(
        `insert into sprintpedia_financial_audit_events(order_id,event_type,metadata)
         values($1,$2,$3::jsonb)`,
        [row.order_id,mayHaveReachedProvider?'SPRINTPEDIA_STALE_SUBMISSION_UNKNOWN':'SPRINTPEDIA_STALE_PRE_SUBMISSION_REQUEUED',
          JSON.stringify({previousState:'submitting',reservationStatus:row.reservation_status||null,nextState:next,ageThresholdMinutes:5})]
      );
    }
    return {scanned:rows.length,ambiguous,requeuedBeforeSubmission};
  });
}

async function updateSupplierStatus(orderId,status,providerStatus){
  const mapping={Pending:'pending',Processing:'processing',Partial:'partial',Error:'failed',Success:'completed'};
  const next=mapping[String(providerStatus||'')];
  if(!next)throw stateError('SPRINTPEDIA_STATUS_INVALID','Status Sprintpedia tidak dikenal.');
  const result=await withTransaction(async client=>{
    const result=await client.query(
      `update sprintpedia_orders set supplier_status=$2,provider_status=$3,last_polled_at=now(),updated_at=now()
       where order_id=$1 and submission_state in ('submitted','unknown') and supplier_order_id is not null and supplier_status is distinct from $2 returning order_id`,[orderId,next,providerStatus]
    );
    if(!result.rowCount){
      const existing=(await client.query(
        `select o.order_number,s.supplier_status from sprintpedia_orders s join orders o on o.id=s.order_id
         where s.order_id=$1 and s.submission_state in ('submitted','unknown') and s.supplier_order_id is not null`,[orderId]
      )).rows[0];
      if(!existing)throw stateError('SPRINTPEDIA_ORDER_NOT_FOUND','Supplier order tidak ditemukan.',404);
      await client.query('update sprintpedia_orders set last_polled_at=now() where order_id=$1',[orderId]);
      return {changed:false,orderNumber:existing.order_number};
    }
    await client.query("update sprintpedia_orders set submission_state='submitted' where order_id=$1 and submission_state='unknown'",[orderId]);
    await client.query(
      `update sprintpedia_supplier_reservations set reservation_status='RECONCILIATION_REQUIRED',updated_at=now()
       where order_id=$1 and reservation_status='SUBMISSION_UNKNOWN'`,[orderId]
    );
    const orderStatus=next==='completed'?'COMPLETED':next==='failed'?'FAILED':next==='partial'?'PARTIAL':'PROCESSING';
    await client.query('update orders set status=$2::order_status,updated_at=now() where id=$1 and status in (\'PAID\',\'PROCESSING\')',[orderId,orderStatus]);
    const order=(await client.query('select order_number from orders where id=$1',[orderId])).rows[0];
    await client.query(
      `insert into sprintpedia_financial_audit_events(order_id,event_type,metadata) values($1,$2,$3::jsonb)`,
      [orderId,next==='completed'?'SPRINTPEDIA_ORDER_COMPLETED':'SPRINTPEDIA_STATUS_UPDATED',JSON.stringify({providerStatus})]
    );
    return {changed:true,orderNumber:order?.order_number};
  });
  if(result?.changed&&['completed','partial','processing'].includes(next)){
    await notifySprintpediaFinancialEvent({event:next==='partial'?'partial':next==='completed'?'completed':'processing',orderNumber:result.orderNumber});
  }
  return result;
}

async function listOrdersForStatusPoll({limit=100}={}){
  const cap=Math.max(1,Math.min(100,Number(limit)||100));
  const result=await query(
    `select order_id,supplier_order_id from sprintpedia_orders
     where submission_state in ('submitted','unknown') and supplier_order_id is not null
       and (submission_state='unknown' or supplier_status in ('pending','processing','partial'))
     order by coalesce(last_polled_at,submitted_at) asc limit $1`,[cap]
  );
  return result.rows;
}

async function getPlatformOrderStatistics(platformKey){
  const result=await query(
    `select count(*)::integer total,
       count(*) filter(where provider_status='Pending')::integer pending,
       count(*) filter(where provider_status='Processing')::integer processing,
       count(*) filter(where provider_status='Success')::integer success,
       count(*) filter(where provider_status='Partial')::integer partial,
       count(*) filter(where provider_status='Error')::integer error
     from (
       select coalesce(s.provider_status,case s.supplier_status
         when 'pending' then 'Pending'
         when 'processing' then 'Processing'
         when 'completed' then 'Success'
         when 'partial' then 'Partial'
         when 'failed' then 'Error'
         else null end) provider_status
       from sprintpedia_orders s
       join sprintpedia_catalog service on service.service_id=s.service_id
       join sprintpedia_display_categories category
         on category.provider_category=service.provider_category
       where category.platform_key=$1
         and s.supplier_order_id is not null
         and s.submission_state in ('submitted','unknown')
     ) provider_orders`,
    [String(platformKey||'')]
  );
  const row=result.rows[0]||{};
  return Object.fromEntries(['total','pending','processing','success','partial','error']
    .map(key=>[key,Number(row[key]||0)]));
}

async function getRecentPlatformOrders(platformKey,{limit=3}={}){
  const cap=Math.max(1,Math.min(10,Number(limit)||3));
  const result=await query(
    `select s.order_id,s.quantity,s.supplier_order_id,s.provider_status,
       s.submitted_at,
       greatest(extract(epoch from (now()-s.submitted_at)),0)::bigint order_age_seconds,
       greatest(extract(epoch from (
         case when s.provider_status in ('Success','Partial','Error')
           then s.updated_at else now() end-s.submitted_at
       )),0)::bigint process_seconds
     from sprintpedia_orders s
     join sprintpedia_catalog service on service.service_id=s.service_id
     join sprintpedia_display_categories category
       on category.provider_category=service.provider_category
     where category.platform_key=$1
       and s.supplier_order_id is not null
       and s.submission_state in ('submitted','unknown')
       and s.provider_status is not null
       and s.submitted_at is not null
     order by s.submitted_at desc,s.order_id desc
     limit $2`,
    [String(platformKey||''),cap]
  );
  return result.rows.map(row=>({
    orderId:String(row.order_id),
    supplierOrderId:String(row.supplier_order_id),
    quantity:Number(row.quantity),
    providerStatus:row.provider_status,
    orderAgeSeconds:Number(row.order_age_seconds||0),
    processSeconds:Number(row.process_seconds||0)
  }));
}

async function listPaidOrdersPendingSubmission({limit=25}={}){
  const cap=Math.max(1,Math.min(100,Number(limit)||25));
  const result=await query(
    `select s.order_id from sprintpedia_orders s
     join orders o on o.id=s.order_id
     where o.status='PAID' and o.paid_at is not null
       and s.submission_state='not_submitted'
       and (exists(select 1 from payments p where p.order_id=o.id and p.status='PAID')
         or exists(select 1 from wallet_transactions w where w.reference=o.order_number
           and w.type='PURCHASE' and w.status='COMPLETED'))
     order by o.paid_at asc,o.id asc limit $1`,[cap]
  );
  return result.rows;
}

module.exports={...require('./sprintpedia-financial.repository'),createForOrder,createLocalOrder,markPaymentVerified,findForUser,claimSupplierSubmission,markSupplierSubmitted,markSubmissionUnknown,markSubmissionRejected,recoverStaleSupplierSubmissions,markSupplierPendingBalance,listPaidOrdersPendingBalance,refundExpiredPendingBalance,sprintpediaRefundAmount,updateSupplierStatus,listOrdersForStatusPoll,getPlatformOrderStatistics,getRecentPlatformOrders,listPaidOrdersPendingSubmission};
