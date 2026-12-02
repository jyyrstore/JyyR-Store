const crypto=require('node:crypto');
const {query,withTransaction}=require('../config/database');

function failure(code,message,status=409){return Object.assign(new Error(message),{code,status,expose:false});}

async function prepareManualTopUp({idempotencyKey,expectedAmount,balanceBefore,actorUserId}={}){
  if(!/^[a-zA-Z0-9_-]{8,160}$/.test(String(idempotencyKey||''))||
    !Number.isSafeInteger(expectedAmount)||expectedAmount<=0||
    !Number.isSafeInteger(balanceBefore)||balanceBefore<0||!actorUserId){
    throw failure('SPRINTPEDIA_TOPUP_INPUT_INVALID','Data persiapan top-up Sprintpedia tidak valid.',400);
  }
  return withTransaction(async client=>{
    const result=await client.query(
      `insert into sprintpedia_supplier_capital_events(
        event_type,idempotency_key,expected_amount,balance_before,verification_status,
        actor_user_id,metadata
       ) values('MANUAL_TOPUP_PENDING',$1,$2,$3,'PENDING_RECONCILIATION',$4,$5::jsonb)
       on conflict(idempotency_key) do nothing returning *`,
      [idempotencyKey,expectedAmount,balanceBefore,actorUserId,JSON.stringify({source:'owner_manual_topup'})]
    );
    if(result.rowCount){
      await client.query(
        `insert into sprintpedia_financial_audit_events(capital_event_id,event_type,actor_user_id,metadata)
         values($1,'SPRINTPEDIA_MANUAL_TOPUP_PREPARED',$2,$3::jsonb)`,
        [result.rows[0].id,actorUserId,JSON.stringify({expectedAmount,balanceBefore})]
      );
      return result.rows[0];
    }
    const existing=(await client.query('select * from sprintpedia_supplier_capital_events where idempotency_key=$1',[idempotencyKey])).rows[0];
    if(!existing||Number(existing.expected_amount)!==expectedAmount||Number(existing.balance_before)!==balanceBefore){
      throw failure('SPRINTPEDIA_TOPUP_IDEMPOTENCY_CONFLICT','Kunci top-up sudah digunakan untuk data berbeda.');
    }
    return {...existing,duplicate:true};
  });
}

async function findManualTopUp(id){
  return (await query('select * from sprintpedia_supplier_capital_events where id=$1 and event_type in (\'MANUAL_TOPUP_PENDING\',\'MANUAL_TOPUP_CONFIRMED\')',[id])).rows[0]||null;
}

async function confirmManualTopUp({id,reportedAmount,balanceAfter,providerReference,evidenceReference,actorUserId,ownerAttestedNoOtherBalanceActivity}={}){
  return withTransaction(async client=>{
    const row=(await client.query('select * from sprintpedia_supplier_capital_events where id=$1 for update',[id])).rows[0];
    if(!row)throw failure('SPRINTPEDIA_TOPUP_NOT_FOUND','Catatan top-up tidak ditemukan.',404);
    if(row.verification_status==='CONFIRMED')return {...row,duplicate:true};
    const expected=Number(row.expected_amount),before=Number(row.balance_before),reported=Number(reportedAmount),after=Number(balanceAfter);
    const reference=String(providerReference||'').trim(),evidence=String(evidenceReference||'').trim();
    if(!Number.isSafeInteger(reported)||reported<=0||!Number.isSafeInteger(after)||after<0||
      reported!==expected||after-before!==expected||reference.length<3||reference.length>200||
      evidence.length<3||evidence.length>500||ownerAttestedNoOtherBalanceActivity!==true){
      throw failure('SPRINTPEDIA_TOPUP_RECONCILIATION_FAILED','Saldo, nominal, referensi, atau attestasi top-up tidak cocok.');
    }
    const result=await client.query(
      `update sprintpedia_supplier_capital_events set event_type='MANUAL_TOPUP_CONFIRMED',
        reported_amount=$2,balance_after=$3,observed_change=$3-balance_before,provider_reference=$4,
        evidence_reference=$5,owner_attested_no_other_balance_activity=true,
        verification_status='CONFIRMED',actor_user_id=$6,confirmed_at=now(),updated_at=now()
       where id=$1 and verification_status='PENDING_RECONCILIATION' returning *`,
      [id,reported,after,reference,evidence,actorUserId]
    );
    if(!result.rowCount)throw failure('SPRINTPEDIA_TOPUP_STATE_CONFLICT','Status top-up berubah selama rekonsiliasi.');
    await client.query(
      `insert into sprintpedia_financial_audit_events(capital_event_id,event_type,actor_user_id,metadata)
       values($1,'SPRINTPEDIA_MANUAL_TOPUP_CONFIRMED',$2,$3::jsonb)`,
      [id,actorUserId,JSON.stringify({expectedAmount:expected,reportedAmount:reported,balanceBefore:before,balanceAfter:after,observedChange:after-before,evidenceReference:evidence})]
    );
    const outstanding=Number((await client.query(
      `select count(*)::int count from sprintpedia_supplier_reservations
       where reservation_status in ('ACTIVE','SUBMISSION_UNKNOWN','RECONCILIATION_REQUIRED')`
    )).rows[0].count);
    if(outstanding===0){
      await client.query(
        `update sprintpedia_supplier_capital_state set reconciliation_status='READY',last_reconciled_balance=$1,
         latest_unconfirmed_balance=null,last_reconciled_at=now(),updated_at=now() where id=1`,[after]
      );
    }else{
      await client.query(
        `update sprintpedia_supplier_capital_state set reconciliation_status='RECONCILIATION_REQUIRED',last_reconciled_balance=null,last_reconciled_at=null,
         latest_unconfirmed_balance=$1,updated_at=now() where id=1`,[after]
      );
    }
    return result.rows[0];
  });
}

async function listOwnerFinancialData(){
  const [capital,pendingOrders,profit,capitalState]=await Promise.all([
    query(`select * from sprintpedia_supplier_capital_events order by created_at desc limit 50`),
    query(`select s.order_id,o.order_number,o.status order_status,s.payment_verified_at,s.supplier_cost_snapshot,s.supplier_charge_raw,s.margin_snapshot,s.submission_state,s.supplier_order_id,s.supplier_status,
       p.reference payment_reference,p.amount payment_amount,
       p.raw_reference->'settlement'->>'total_amount' payment_total_amount,
       p.raw_reference->'settlement'->>'admin_fee' payment_admin_fee,
       p.raw_reference->'settlement'->>'credit_amount' payment_credit_amount,
       p.raw_reference->'settlement'->>'amount' settlement_amount,
       r.reservation_status,r.observed_balance_before,r.observed_balance_after,r.verified_supplier_debit,r.evidence_reference supplier_evidence_reference
      from sprintpedia_orders s join orders o on o.id=s.order_id
      left join lateral(select reference,amount,raw_reference from payments where order_id=o.id and status='PAID' order by paid_at desc nulls last limit 1) p on true
      left join sprintpedia_supplier_reservations r on r.order_id=s.order_id
      where o.status in ('PAID','PROCESSING','PARTIAL','COMPLETED','REFUNDED') order by s.payment_verified_at desc nulls last limit 50`),
    query('select * from sprintpedia_profit_ledger order by updated_at desc limit 50'),
    query('select reconciliation_status,last_reconciled_balance,latest_unconfirmed_balance,last_reconciled_at,last_profile_sync_at from sprintpedia_supplier_capital_state where id=1')
  ]);
  return {capitalEvents:capital.rows,pendingOrders:pendingOrders.rows,profitLedger:profit.rows,capitalState:capitalState.rows[0]||null};
}

async function listOwnerFinancialSummary(){
  const [profit,capitalState]=await Promise.all([
    query('select * from sprintpedia_profit_ledger order by updated_at desc limit 50'),
    query('select reconciliation_status,last_reconciled_balance,latest_unconfirmed_balance,last_reconciled_at,last_profile_sync_at from sprintpedia_supplier_capital_state where id=1')
  ]);
  return {profitLedger:profit.rows,capitalState:capitalState.rows[0]||null};
}

async function recordOwnerProfitReconciliation({orderId,actorUserId,verifiedMerchantCredit,settlementEvidenceReference,
  verifiedSupplierDebit,supplierEvidenceReference,otherVerifiedStoreCosts=0,otherVerifiedStoreCostEvidenceReference,confirmedTransactionId,
  ownerAttestedDashboardMatch,ownerAttestedSupplierDebit}={}){
  return withTransaction(async client=>{
    const order=(await client.query(
      `select o.id,o.status order_status,o.total,o.order_number,s.margin_snapshot,s.supplier_cost_snapshot,s.supplier_order_id,s.supplier_status,s.submission_state,
         p.id payment_id,p.reference payment_reference,p.amount payment_amount,p.raw_reference payment_raw_reference,p.status payment_status
       from orders o join sprintpedia_orders s on s.order_id=o.id
       left join lateral(select id,reference,amount,raw_reference,status from payments where order_id=o.id order by paid_at desc nulls last limit 1) p on true
       where o.id=$1 for update of o,s`,[orderId]
    )).rows[0];
    if(!order)throw failure('SPRINTPEDIA_FINANCIAL_ORDER_NOT_FOUND','Order Sprintpedia tidak ditemukan.',404);
    const raw=order.payment_raw_reference||{},settlement=raw.settlement||{};
    const paymentAmount=Number(settlement.amount??order.payment_amount);
    const paymentTotalAmount=Number(settlement.total_amount??raw.totalAmount??raw.total_amount);
    const adminFee=Number.isSafeInteger(Number(settlement.admin_fee))?Number(settlement.admin_fee):null;
    const creditAmount=Number.isSafeInteger(Number(settlement.credit_amount))?Number(settlement.credit_amount):null;
    const transactionId=String(order.payment_reference||settlement.transaction_id||'').trim();
    const confirmedId=String(confirmedTransactionId||'').trim();
    const merchantCredit=Number(verifiedMerchantCredit),supplierDebit=Number(verifiedSupplierDebit),otherCosts=Number(otherVerifiedStoreCosts);
    const settlementEvidence=String(settlementEvidenceReference||'').trim();
    const supplierEvidence=String(supplierEvidenceReference||'').trim();
    const otherCostEvidence=String(otherVerifiedStoreCostEvidenceReference||'').trim();
    if(order.order_status==='REFUNDED'){
      const update=await client.query(
        `insert into sprintpedia_profit_ledger(order_id,payment_id,expected_markup,payment_amount,payment_total_amount,payment_admin_fee,payment_credit_amount,payment_transaction_id,profit_status,actor_user_id,metadata)
         values($1,$2,$3,$4,$5,$6,$7,$8,'REVERSED',$9,'{}'::jsonb)
         on conflict(order_id) do update set profit_status='REVERSED',realized_profit=null,actor_user_id=excluded.actor_user_id,updated_at=now() returning *`,
        [orderId,order.payment_id,Number(order.margin_snapshot)||0,paymentAmount,paymentTotalAmount,adminFee,creditAmount,transactionId,actorUserId]
      );
      await audit(orderId,actorUserId,'SPRINTPEDIA_PROFIT_REVERSED',{reason:'order_refunded'},client);
      return {...update.rows[0],order_number:order.order_number};
    }
    if(order.payment_status!=='PAID'||order.order_status!=='COMPLETED'||!transactionId||confirmedId!==transactionId||
      ownerAttestedDashboardMatch!==true||ownerAttestedSupplierDebit!==true||!Number.isSafeInteger(paymentAmount)||paymentAmount!==Number(order.total)||
      !Number.isSafeInteger(paymentTotalAmount)||paymentTotalAmount<paymentAmount||
      !Number.isSafeInteger(merchantCredit)||merchantCredit<0||settlementEvidence.length<3||
      !Number.isSafeInteger(supplierDebit)||supplierDebit<0||supplierEvidence.length<3||
      !Number.isSafeInteger(otherCosts)||otherCosts<0||(otherCosts>0&&otherCostEvidence.length<3)||!order.supplier_order_id||
      order.submission_state!=='submitted'||order.supplier_status!=='completed'){
      throw failure('SPRINTPEDIA_FINANCIAL_EVIDENCE_INVALID','Payment, supplier fulfillment, atau bukti rekonsiliasi belum lengkap.');
    }
    const {calculateVerifiedProfit}=require('../services/sprintpedia/financial-reconciliation.service');
    const calculation=calculateVerifiedProfit({paymentVerified:order.payment_status==='PAID',paymentAmount,paymentTotalAmount,
      orderAmount:Number(order.total),settlementTransactionId:transactionId,verifiedMerchantCredit:merchantCredit,
      settlementEvidenceReference:settlementEvidence,supplierOrderAccepted:Boolean(order.supplier_order_id),supplierStatus:order.supplier_status,
      verifiedSupplierDebit:supplierDebit,supplierEvidenceReference:supplierEvidence,otherVerifiedStoreCosts:otherCosts,
      otherVerifiedStoreCostEvidenceReference:otherCostEvidence,refunded:false});
    if(!['WITHDRAWABLE','SETTLEMENT_CONFIRMED'].includes(calculation.status)){
      throw failure('SPRINTPEDIA_FINANCIAL_EVIDENCE_INVALID','Settlement atau debit supplier belum memenuhi kriteria rekonsiliasi.');
    }
    const reservation=(await client.query('select reservation_status,verified_supplier_debit,evidence_reference from sprintpedia_supplier_reservations where order_id=$1 for update',[orderId])).rows[0];
    if(!reservation||reservation.reservation_status!=='CONSUMED'||
      Number(reservation.verified_supplier_debit)!==supplierDebit||
      String(reservation.evidence_reference||'')!==supplierEvidence){
      throw failure('SPRINTPEDIA_RESERVATION_RECONCILIATION_REQUIRED','Debit supplier harus direkonsiliasi sebelum profit dihitung.');
    }
    const profit=calculation.realizedProfit;
    const status=calculation.status;
    const previous=(await client.query('select * from sprintpedia_profit_ledger where order_id=$1 for update',[orderId])).rows[0];
    if(previous&&previous.profit_status===status&&Number(previous.verified_merchant_credit)===merchantCredit&&
      String(previous.settlement_evidence_reference)===settlementEvidence&&Number(previous.verified_supplier_debit)===supplierDebit&&
      String(previous.supplier_evidence_reference)===supplierEvidence&&Number(previous.other_verified_store_costs)===otherCosts&&
      String(previous.other_verified_store_cost_evidence_reference||'')===otherCostEvidence&&
      Number(previous.realized_profit)===profit){
      return {...previous,order_number:order.order_number,duplicate:true};
    }
    const result=await client.query(
      `insert into sprintpedia_profit_ledger(order_id,payment_id,expected_markup,payment_amount,payment_total_amount,payment_admin_fee,payment_credit_amount,payment_transaction_id,
        verified_merchant_credit,settlement_evidence_reference,settlement_verified_at,verified_supplier_debit,supplier_evidence_reference,supplier_verified_at,
        other_verified_store_costs,other_verified_store_cost_evidence_reference,realized_profit,profit_status,actor_user_id,metadata)
       values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,now(),$11,$12,now(),$13,$14,$15,$16,$17,$18::jsonb)
       on conflict(order_id) do update set payment_id=excluded.payment_id,payment_amount=excluded.payment_amount,payment_total_amount=excluded.payment_total_amount,
        payment_admin_fee=excluded.payment_admin_fee,payment_credit_amount=excluded.payment_credit_amount,payment_transaction_id=excluded.payment_transaction_id,
        verified_merchant_credit=excluded.verified_merchant_credit,settlement_evidence_reference=excluded.settlement_evidence_reference,settlement_verified_at=now(),
        verified_supplier_debit=excluded.verified_supplier_debit,supplier_evidence_reference=excluded.supplier_evidence_reference,supplier_verified_at=now(),
        other_verified_store_costs=excluded.other_verified_store_costs,other_verified_store_cost_evidence_reference=excluded.other_verified_store_cost_evidence_reference,
        realized_profit=excluded.realized_profit,profit_status=excluded.profit_status,
        actor_user_id=excluded.actor_user_id,updated_at=now() returning *`,
      [orderId,order.payment_id,Number(order.margin_snapshot)||0,paymentAmount,paymentTotalAmount,adminFee,creditAmount,transactionId,merchantCredit,settlementEvidence,supplierDebit,supplierEvidence,otherCosts,otherCostEvidence||null,profit,status,actorUserId,
        JSON.stringify({creditAmountIsProviderMetadata:true,settlementEvidenceReference:settlementEvidence,supplierEvidenceReference:supplierEvidence,otherCostEvidenceReference:otherCostEvidence||null})]
    );
    await audit(orderId,actorUserId,status==='WITHDRAWABLE'?'SPRINTPEDIA_PROFIT_WITHDRAWABLE':'SPRINTPEDIA_SETTLEMENT_CONFIRMED',
      {transactionId,merchantCredit,supplierDebit,otherVerifiedStoreCosts:otherCosts,realizedProfit:profit},client);
    return {...result.rows[0],order_number:order.order_number};
  });
}

async function audit(orderId,actorUserId,eventType,metadata,client){
  await client.query('insert into sprintpedia_financial_audit_events(order_id,event_type,actor_user_id,metadata) values($1,$2,$3,$4::jsonb)',
    [orderId,eventType,actorUserId,JSON.stringify(metadata)]);
}

async function acquireSupplierProcessorLock({leaseToken=crypto.randomUUID(),leaseSeconds=120}={}){
  const result=await query(
    `update sprintpedia_supplier_processor_lock set lease_token=$1::uuid,lease_expires_at=now()+($2::int*interval '1 second')
     where id=1 and (lease_token is null or lease_expires_at<=now()) returning lease_token`,[leaseToken,leaseSeconds]
  );
  return result.rowCount?leaseToken:null;
}

async function releaseSupplierProcessorLock(leaseToken){
  await query('update sprintpedia_supplier_processor_lock set lease_token=null,lease_expires_at=null where id=1 and lease_token=$1::uuid',[leaseToken]);
}

async function reserveSupplierCapital({orderId,requiredAmount,observedBalance}={}){
  if(!Number.isSafeInteger(requiredAmount)||requiredAmount<=0||!Number.isSafeInteger(observedBalance)||observedBalance<0){
    throw failure('SPRINTPEDIA_RESERVATION_INPUT_INVALID','Data reservasi modal Sprintpedia tidak valid.',400);
  }
  return withTransaction(async client=>{
    await client.query("select pg_advisory_xact_lock(hashtext('jyyrstore:sprintpedia:capital_reservation'))");
    const state=(await client.query('select * from sprintpedia_supplier_capital_state where id=1 for update')).rows[0];
    if(!state||state.reconciliation_status!=='READY'||Number(state.last_reconciled_balance)!==observedBalance){
      if(state&&state.reconciliation_status==='READY')await client.query(
        `update sprintpedia_supplier_capital_state set reconciliation_status='RECONCILIATION_REQUIRED',last_reconciled_balance=null,last_reconciled_at=null,
         latest_unconfirmed_balance=$1,updated_at=now() where id=1`,[observedBalance]
      );
      return {reserved:false,available:0,reconciliationRequired:true};
    }
    const order=(await client.query('select supplier_cost_snapshot,submission_state,supplier_order_id from sprintpedia_orders where order_id=$1 for update',[orderId])).rows[0];
    if(!order||Number(order.supplier_cost_snapshot)!==requiredAmount)throw failure('SPRINTPEDIA_RESERVATION_ORDER_INVALID','Snapshot biaya supplier tidak cocok.');
    const existing=(await client.query('select * from sprintpedia_supplier_reservations where order_id=$1 for update',[orderId])).rows[0];
    if(existing){
      if(Number(existing.required_amount)!==requiredAmount)throw failure('SPRINTPEDIA_RESERVATION_CONFLICT','Reservasi order memiliki nominal berbeda.');
      if(existing.reservation_status==='RELEASED'&&order.submission_state==='submitting'&&!order.supplier_order_id){
        const active=(await client.query(
          `select coalesce(sum(required_amount),0)::bigint amount from sprintpedia_supplier_reservations
           where reservation_status in ('ACTIVE','SUBMISSION_UNKNOWN','RECONCILIATION_REQUIRED')`
        )).rows[0];
        const available=observedBalance-Number(active.amount);
        if(available<requiredAmount)return {reserved:false,available,activeReservations:Number(active.amount)};
        const reactivated=(await client.query(
          `update sprintpedia_supplier_reservations set reservation_status='ACTIVE',observed_balance_before=$2,
           observed_balance_after=null,verified_supplier_debit=null,evidence_reference=null,actor_user_id=null,
           reconciled_at=null,updated_at=now() where order_id=$1 and reservation_status='RELEASED' returning *`,
          [orderId,observedBalance]
        )).rows[0];
        if(reactivated)await audit(orderId,null,'SPRINTPEDIA_CAPITAL_RESERVATION_REACTIVATED',{requiredAmount,observedBalance},client);
        return {reserved:Boolean(reactivated),duplicate:Boolean(reactivated),reservation:reactivated,availableAfter:available-requiredAmount};
      }
      return {reserved:['ACTIVE','SUBMISSION_UNKNOWN','RECONCILIATION_REQUIRED'].includes(existing.reservation_status),duplicate:true,reservation:existing};
    }
    const active=(await client.query(
      `select coalesce(sum(required_amount),0)::bigint amount from sprintpedia_supplier_reservations
       where reservation_status in ('ACTIVE','SUBMISSION_UNKNOWN','RECONCILIATION_REQUIRED')`
    )).rows[0];
    const reserved=Number(active.amount),available=observedBalance-reserved;
    if(available<requiredAmount)return {reserved:false,available,activeReservations:reserved};
    const reservation=(await client.query(
      `insert into sprintpedia_supplier_reservations(order_id,required_amount,reservation_status,observed_balance_before,metadata)
       values($1,$2,'ACTIVE',$3,$4::jsonb) returning *`,[orderId,requiredAmount,observedBalance,JSON.stringify({scope:'internal_jyyr_allocation_only'})]
    )).rows[0];
    await audit(orderId,null,'SPRINTPEDIA_CAPITAL_RESERVED',{requiredAmount,observedBalance,activeReservationsBefore:reserved,availableBefore:available},client);
    return {reserved:true,duplicate:false,reservation,availableAfter:available-requiredAmount};
  });
}

async function supplierReservationsCoveredByBalance({observedBalance}={}){
  if(!Number.isSafeInteger(observedBalance)||observedBalance<0)return false;
  return withTransaction(async client=>{
    await client.query("select pg_advisory_xact_lock(hashtext('jyyrstore:sprintpedia:capital_reservation'))");
    const state=(await client.query('select * from sprintpedia_supplier_capital_state where id=1 for update')).rows[0];
    const result=await client.query(
      `select coalesce(sum(required_amount),0)::bigint amount from sprintpedia_supplier_reservations
       where reservation_status in ('ACTIVE','SUBMISSION_UNKNOWN','RECONCILIATION_REQUIRED')`
    );
    const reservations=Number(result.rows[0].amount);
    if(!state||state.reconciliation_status!=='READY'||Number(state.last_reconciled_balance)!==observedBalance||
      observedBalance<reservations){
      if(state&&state.reconciliation_status==='READY')await client.query(
        `update sprintpedia_supplier_capital_state set reconciliation_status='RECONCILIATION_REQUIRED',last_reconciled_balance=null,last_reconciled_at=null,latest_unconfirmed_balance=$1,updated_at=now() where id=1`,[observedBalance]
      );
      return false;
    }
    return true;
  });
}

async function reconcileSupplierReservation({orderId,status,supplierOrderId,observedBalanceAfter,verifiedSupplierDebit,evidenceReference,actorUserId}={}){
  const allowed=new Set(['SUBMISSION_UNKNOWN','RECONCILIATION_REQUIRED','RELEASED','CONSUMED']);
  if(!allowed.has(status))throw failure('SPRINTPEDIA_RESERVATION_STATUS_INVALID','Status rekonsiliasi reservasi tidak valid.',400);
  return withTransaction(async client=>{
    await client.query("select pg_advisory_xact_lock(hashtext('jyyrstore:sprintpedia:capital_reservation'))");
    const row=(await client.query('select * from sprintpedia_supplier_reservations where order_id=$1 for update',[orderId])).rows[0];
    if(!row)throw failure('SPRINTPEDIA_RESERVATION_NOT_FOUND','Reservasi supplier tidak ditemukan.',404);
    if(status==='RELEASED'&&supplierOrderId)throw failure('SPRINTPEDIA_RELEASE_AFTER_ACCEPTANCE_FORBIDDEN','Reservasi tidak dapat dilepas setelah supplier menerima order.');
    if(status==='CONSUMED'&&(!Number.isSafeInteger(verifiedSupplierDebit)||verifiedSupplierDebit<0||String(evidenceReference||'').trim().length<3)){
      throw failure('SPRINTPEDIA_DEBIT_EVIDENCE_REQUIRED','Bukti debit supplier wajib tersedia sebelum reservasi diselesaikan.');
    }
    const reconciled=['RELEASED','CONSUMED'].includes(status);
    const updated=(await client.query(
      `update sprintpedia_supplier_reservations set reservation_status=$2,supplier_order_id=coalesce($3,supplier_order_id),
       observed_balance_after=coalesce($4,observed_balance_after),verified_supplier_debit=coalesce($5,verified_supplier_debit),
       evidence_reference=coalesce($6,evidence_reference),actor_user_id=coalesce($7,actor_user_id),
       reconciled_at=case when $8 then now() else null end,updated_at=now() where order_id=$1 returning *`,
      [orderId,status,supplierOrderId||null,Number.isSafeInteger(observedBalanceAfter)?observedBalanceAfter:null,
        Number.isSafeInteger(verifiedSupplierDebit)?verifiedSupplierDebit:null,String(evidenceReference||'').trim()||null,actorUserId||null,reconciled]
    )).rows[0];
    await audit(orderId,actorUserId||null,`SPRINTPEDIA_RESERVATION_${status}`,{supplierOrderId:supplierOrderId||null,verifiedSupplierDebit:verifiedSupplierDebit??null,evidenceReference:evidenceReference||null},client);
    return updated;
  });
}

async function reconcileSupplierDebit({orderId,actorUserId,verifiedSupplierDebit,evidenceReference,
  observedBalanceNow,ownerAttestedNoOtherBalanceActivity}={}){
  if(!Number.isSafeInteger(verifiedSupplierDebit)||verifiedSupplierDebit<=0||
    !Number.isSafeInteger(observedBalanceNow)||observedBalanceNow<0||
    String(evidenceReference||'').trim().length<3||ownerAttestedNoOtherBalanceActivity!==true){
    throw failure('SPRINTPEDIA_DEBIT_EVIDENCE_INVALID','Bukti debit supplier tidak valid.',400);
  }
  return withTransaction(async client=>{
    await client.query("select pg_advisory_xact_lock(hashtext('jyyrstore:sprintpedia:capital_reservation'))");
    const order=(await client.query(
      `select s.submission_state,s.supplier_status,s.supplier_order_id,o.order_number
       from sprintpedia_orders s join orders o on o.id=s.order_id where s.order_id=$1 for update of s,o`,[orderId]
    )).rows[0];
    const reservation=(await client.query('select * from sprintpedia_supplier_reservations where order_id=$1 for update',[orderId])).rows[0];
    if(!order||!order.supplier_order_id||order.submission_state!=='submitted'||
      !['pending','processing','partial','completed'].includes(order.supplier_status)||!reservation){
      throw failure('SPRINTPEDIA_DEBIT_RECONCILIATION_UNAVAILABLE','Order supplier belum memiliki identitas/status yang dapat direkonsiliasi.');
    }
    if(reservation.reservation_status==='CONSUMED'){
      if(Number(reservation.verified_supplier_debit)===verifiedSupplierDebit&&String(reservation.evidence_reference)===String(evidenceReference).trim()){
        return {...reservation,duplicate:true,order_number:order.order_number};
      }
      throw failure('SPRINTPEDIA_DEBIT_ALREADY_RECONCILED','Debit supplier sudah direkonsiliasi; gunakan audit koreksi terpisah.');
    }
    const before=Number(reservation.observed_balance_before);
    const after=reservation.observed_balance_after===null?observedBalanceNow:Number(reservation.observed_balance_after);
    if(reservation.observed_balance_before===null||!Number.isSafeInteger(before)||!Number.isSafeInteger(after)||
      before-after!==verifiedSupplierDebit||observedBalanceNow!==after){
      await client.query(
        `update sprintpedia_supplier_capital_state set reconciliation_status='RECONCILIATION_REQUIRED',last_reconciled_balance=null,last_reconciled_at=null,
         latest_unconfirmed_balance=$1,updated_at=now() where id=1`,[observedBalanceNow]
      );
      await audit(orderId,actorUserId,'SPRINTPEDIA_DEBIT_BALANCE_MISMATCH',
        {observedBalanceBefore:reservation.observed_balance_before,observedBalanceAfter:reservation.observed_balance_after,
          observedBalanceNow,reportedDebit:verifiedSupplierDebit,evidenceReference},client);
      return {reconciled:false,reconciliationRequired:true,order_number:order.order_number};
    }
    const updated=(await client.query(
      `update sprintpedia_supplier_reservations set reservation_status='CONSUMED',verified_supplier_debit=$2,
       observed_balance_after=$5,evidence_reference=$3,actor_user_id=$4,reconciled_at=now(),updated_at=now()
       where order_id=$1 returning *`,[orderId,verifiedSupplierDebit,String(evidenceReference).trim(),actorUserId,observedBalanceNow]
    )).rows[0];
    const remaining=Number((await client.query(
      `select count(*)::int count from sprintpedia_supplier_reservations
       where reservation_status in ('ACTIVE','SUBMISSION_UNKNOWN','RECONCILIATION_REQUIRED')`
    )).rows[0].count);
    if(remaining===0){
      await client.query(
        `update sprintpedia_supplier_capital_state set reconciliation_status='READY',last_reconciled_balance=$1,
         latest_unconfirmed_balance=null,last_reconciled_at=now(),updated_at=now() where id=1`,[observedBalanceNow]
      );
    }
    await audit(orderId,actorUserId,'SPRINTPEDIA_SUPPLIER_DEBIT_CONFIRMED',
      {verifiedSupplierDebit,observedBalanceBefore:before,observedBalanceAfter:after,evidenceReference},client);
    return {...updated,order_number:order.order_number};
  });
}

async function attachVerifiedUnknownSupplierOrder({orderId,actorUserId,supplierOrderId,providerStatus,
  observedBalanceAfter,evidenceReference,ownerAttestedOrderMatch}={}){
  const status=String(providerStatus||'');
  const statusMap={Pending:'pending',Processing:'processing',Partial:'partial',Error:'failed',Success:'completed'};
  if(!/^\d+$/.test(String(supplierOrderId||''))||!statusMap[status]||
    !Number.isSafeInteger(observedBalanceAfter)||observedBalanceAfter<0||
    String(evidenceReference||'').trim().length<3||ownerAttestedOrderMatch!==true){
    throw failure('SPRINTPEDIA_UNKNOWN_RECONCILIATION_INVALID','Data rekonsiliasi submission ambigu tidak valid.',400);
  }
  return withTransaction(async client=>{
    const order=(await client.query(
      `select o.status order_status,o.order_number,s.submission_state,s.supplier_order_id
       from orders o join sprintpedia_orders s on s.order_id=o.id where o.id=$1 for update of o,s`,[orderId]
    )).rows[0];
    if(!order||order.order_status!=='PAID'||order.submission_state!=='unknown'||order.supplier_order_id){
      throw failure('SPRINTPEDIA_UNKNOWN_RECONCILIATION_STATE','Order tidak lagi berada pada status submission ambigu.');
    }
    const updated=(await client.query(
      `update sprintpedia_orders set supplier_order_id=$2,submission_state='submitted',supplier_status=$3,
       provider_status=$4,submitted_at=coalesce(submitted_at,now()),last_polled_at=now(),updated_at=now()
       where order_id=$1 and submission_state='unknown' and supplier_order_id is null returning order_id`,
      [orderId,supplierOrderId,statusMap[status],status]
    )).rows[0];
    if(!updated)throw failure('SPRINTPEDIA_UNKNOWN_RECONCILIATION_STATE','Status order berubah selama rekonsiliasi.');
    const orderStatus=status==='Success'?'COMPLETED':status==='Error'?'FAILED':'PROCESSING';
    await client.query("update orders set status=$2::order_status,updated_at=now() where id=$1 and status='PAID'",[orderId,orderStatus]);
    const reservation=await client.query(
      `update sprintpedia_supplier_reservations set reservation_status='RECONCILIATION_REQUIRED',supplier_order_id=$2,
       observed_balance_after=$3,actor_user_id=$4,evidence_reference=$5,updated_at=now()
       where order_id=$1 and reservation_status='SUBMISSION_UNKNOWN' returning order_id`,
      [orderId,supplierOrderId,observedBalanceAfter,actorUserId,String(evidenceReference).trim()]
    );
    if(!reservation.rowCount)throw failure('SPRINTPEDIA_RESERVATION_NOT_FOUND','Reservation submission ambigu tidak ditemukan.');
    await client.query(
      `update sprintpedia_supplier_capital_state set reconciliation_status='RECONCILIATION_REQUIRED',last_reconciled_balance=null,last_reconciled_at=null,
       latest_unconfirmed_balance=$1,updated_at=now() where id=1`,[observedBalanceAfter]
    );
    await audit(orderId,actorUserId,'SPRINTPEDIA_UNKNOWN_SUBMISSION_ATTACHED',
      {supplierOrderId,providerStatus:status,evidenceReference},client);
    return {order_number:order.order_number,supplier_order_id:supplierOrderId,supplier_status:statusMap[status],order_status:orderStatus};
  });
}

async function recordSupplierBalanceReconciliation({actorUserId,observedBalance,evidenceReference,ownerAttestedNoOtherBalanceActivity}={}){
  if(!Number.isSafeInteger(observedBalance)||observedBalance<0||String(evidenceReference||'').trim().length<3||
    ownerAttestedNoOtherBalanceActivity!==true){
    throw failure('SPRINTPEDIA_BALANCE_EVIDENCE_INVALID','Bukti rekonsiliasi saldo tidak valid.',400);
  }
  return withTransaction(async client=>{
    await client.query("select pg_advisory_xact_lock(hashtext('jyyrstore:sprintpedia:capital_reservation'))");
    const active=Number((await client.query(
      `select count(*)::int count from sprintpedia_supplier_reservations
       where reservation_status in ('ACTIVE','SUBMISSION_UNKNOWN','RECONCILIATION_REQUIRED')`
    )).rows[0].count);
    if(active)throw failure('SPRINTPEDIA_ACTIVE_RESERVATION_REQUIRES_RECONCILIATION','Selesaikan rekonsiliasi setiap reservation aktif terlebih dahulu.');
    const idempotencyKey=`balance-${crypto.randomUUID()}`;
    const event=(await client.query(
      `insert into sprintpedia_supplier_capital_events(event_type,idempotency_key,expected_amount,reported_amount,
        balance_before,balance_after,observed_change,verification_status,evidence_reference,owner_attested_no_other_balance_activity,
        actor_user_id,confirmed_at,metadata)
       values('BALANCE_RECONCILED',$1,$2,$2,$2,$2,0,'CONFIRMED',$3,true,$4,now(),$5::jsonb) returning *`,
      [idempotencyKey,observedBalance,String(evidenceReference).trim(),actorUserId,JSON.stringify({kind:'balance_snapshot_only',not_a_topup:true})]
    )).rows[0];
    await client.query(
      `update sprintpedia_supplier_capital_state set reconciliation_status='READY',last_reconciled_balance=$1,
       latest_unconfirmed_balance=null,last_reconciled_at=now(),updated_at=now() where id=1`,[observedBalance]
    );
    await client.query(
      `insert into sprintpedia_financial_audit_events(capital_event_id,event_type,actor_user_id,metadata)
       values($1,'SPRINTPEDIA_BALANCE_RECONCILED',$2,$3::jsonb)`,
      [event.id,actorUserId,JSON.stringify({observedBalance,evidenceReference})]
    );
    return event;
  });
}

async function getSupplierBalanceSyncState(){
  return (await query(
    `select state.reconciliation_status,state.last_reconciled_balance,state.latest_unconfirmed_balance,
       state.last_reconciled_at,state.last_profile_sync_at,state.last_profile_sync_attempted_at,
       (select count(*)::int from sprintpedia_supplier_reservations
        where reservation_status in ('ACTIVE','SUBMISSION_UNKNOWN','RECONCILIATION_REQUIRED')) active_reservations,
       (select count(*)::int from sprintpedia_supplier_capital_events
        where event_type='MANUAL_TOPUP_PENDING' and verification_status='PENDING_RECONCILIATION') pending_manual_topups,
       (select count(*)::int from sprintpedia_orders where submission_state='submitting') submitting_orders
     from sprintpedia_supplier_capital_state state where state.id=1`
  )).rows[0]||null;
}

async function acquireAutomaticSupplierBalanceSyncLease({minimumIntervalMs=5*60*1000}={}){
  const token=crypto.randomUUID();
  const interval=Math.max(5*60*1000,Number(minimumIntervalMs)||5*60*1000);
  const result=await query(
    `update sprintpedia_supplier_capital_state
     set profile_sync_lease_token=$1::uuid,last_profile_sync_attempted_at=now(),
         profile_sync_lease_expires_at=now()+interval '120 seconds',updated_at=now()
     where id=1
       and (last_profile_sync_attempted_at is null or last_profile_sync_attempted_at<=now()-($2::bigint*interval '1 millisecond'))
       and (profile_sync_lease_token is null or profile_sync_lease_expires_at<=now())
     returning id`,[token,interval]
  );
  return result.rowCount===1?token:null;
}

async function releaseAutomaticSupplierBalanceSyncLease(token){
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(token||'')))return false;
  const result=await query(
    `update sprintpedia_supplier_capital_state set profile_sync_lease_token=null,
       profile_sync_lease_expires_at=null,updated_at=now()
     where id=1 and profile_sync_lease_token=$1::uuid`,[token]
  );
  return result.rowCount===1;
}

async function recordAutomaticSupplierBalanceSnapshot({observedBalance,exactBalance,leaseToken}={}){
  if(!Number.isSafeInteger(observedBalance)||observedBalance<0||
    !Number.isFinite(Number(exactBalance))||Number(exactBalance)<observedBalance||Number(exactBalance)>=observedBalance+1||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(leaseToken||''))){
    throw failure('SPRINTPEDIA_BALANCE_SNAPSHOT_INVALID','Snapshot saldo otomatis Sprintpedia tidak valid.',400);
  }
  return withTransaction(async client=>{
    await client.query("select pg_advisory_xact_lock(hashtext('jyyrstore:sprintpedia:capital_reservation'))");
    const state=(await client.query('select * from sprintpedia_supplier_capital_state where id=1 for update')).rows[0];
    if(!state)throw failure('SPRINTPEDIA_CAPITAL_STATE_MISSING','State modal supplier Sprintpedia tidak ditemukan.',503);
    if(state.profile_sync_lease_token!==leaseToken){
      throw failure('SPRINTPEDIA_BALANCE_SYNC_LEASE_LOST','Lease sinkronisasi saldo Sprintpedia sudah tidak berlaku.');
    }
    const autoReconcileCandidates=(await client.query(
      `select r.order_id,r.observed_balance_before,r.observed_balance_after
       from sprintpedia_supplier_reservations r
       join sprintpedia_orders s on s.order_id=r.order_id
       where r.reservation_status in ('RECONCILIATION_REQUIRED','SUBMISSION_UNKNOWN')
         and r.observed_balance_before is not null and r.observed_balance_after is not null
         and s.submission_state='submitted' and s.supplier_order_id is not null
         and s.supplier_status in ('pending','processing','partial','completed')
       order by r.created_at,r.order_id for update of r`)
    ).rows;
    let autoReconciledReservations=0;
    for(const candidate of autoReconcileCandidates){
      const before=Number(candidate.observed_balance_before);
      const after=Number(candidate.observed_balance_after);
      if(!Number.isSafeInteger(before)||!Number.isSafeInteger(after)||after!==observedBalance)continue;
      const delta=BigInt(before)-BigInt(after);
      if(delta<=0n||delta>BigInt(Number.MAX_SAFE_INTEGER))continue;
      const verifiedDebit=Number(delta);
      const updated=await client.query(
        `update sprintpedia_supplier_reservations set reservation_status='CONSUMED',verified_supplier_debit=$2,
         evidence_reference='SPRINTPEDIA_PROFILE_BALANCE_DELTA',reconciled_at=now(),updated_at=now()
         where order_id=$1 and reservation_status in ('RECONCILIATION_REQUIRED','SUBMISSION_UNKNOWN')
           and not exists(select 1 from sprintpedia_supplier_reservations other
             where other.order_id<>$1 and other.reservation_status in ('ACTIVE','SUBMISSION_UNKNOWN','RECONCILIATION_REQUIRED'))
           and not exists(select 1 from sprintpedia_supplier_capital_events
             where event_type='MANUAL_TOPUP_PENDING' and verification_status='PENDING_RECONCILIATION')
           and not exists(select 1 from sprintpedia_orders where submission_state='submitting') returning order_id`,
        [candidate.order_id,verifiedDebit]
      );
      if(!updated.rowCount)continue;
      await client.query(
        `insert into sprintpedia_financial_audit_events(order_id,event_type,metadata)
         values($1,'SPRINTPEDIA_SUPPLIER_DEBIT_AUTO_VERIFIED',$2::jsonb)`,
        [candidate.order_id,JSON.stringify({source:'sprintpedia_profile_cron',verifiedSupplierDebit:verifiedDebit,
          observedBalanceBefore:before,observedBalanceAfter:after,evidence:'unique_provider_profile_balance_delta'})]
      );
      autoReconciledReservations++;
    }
    const activeReservations=Number((await client.query(
      `select count(*)::int count from sprintpedia_supplier_reservations
       where reservation_status in ('ACTIVE','SUBMISSION_UNKNOWN','RECONCILIATION_REQUIRED')`
    )).rows[0].count);
    const pendingTopUps=Number((await client.query(
      `select count(*)::int count from sprintpedia_supplier_capital_events
       where event_type='MANUAL_TOPUP_PENDING' and verification_status='PENDING_RECONCILIATION'`
    )).rows[0].count);
    const submittingOrders=Number((await client.query(
      `select count(*)::int count from sprintpedia_orders where submission_state='submitting'`
    )).rows[0].count);
    const previousBalance=state.last_reconciled_balance===null?null:Number(state.last_reconciled_balance);
    if(activeReservations||submittingOrders){
      await client.query(
        `update sprintpedia_supplier_capital_state set reconciliation_status='RECONCILIATION_REQUIRED',
         last_reconciled_balance=null,last_reconciled_at=null,latest_unconfirmed_balance=$1,
         last_profile_sync_at=now(),profile_sync_lease_token=null,profile_sync_lease_expires_at=null,updated_at=now()
         where id=1`,[observedBalance]
      );
      return {synced:true,state:'observed_unconfirmed',balance:observedBalance,activeReservations,pendingTopUps,submittingOrders,autoReconciledReservations};
    }
    if(state.reconciliation_status==='READY'&&previousBalance===observedBalance){
      await client.query(
        `update sprintpedia_supplier_capital_state set last_reconciled_at=now(),last_profile_sync_at=now(),
         profile_sync_lease_token=null,profile_sync_lease_expires_at=null,updated_at=now() where id=1`
      );
      return {synced:true,state:'unchanged',balance:observedBalance};
    }
    const baseline=(await client.query(
      `select id from sprintpedia_supplier_capital_events where verification_status='CONFIRMED'
       order by confirmed_at desc,created_at desc limit 1`
    )).rows[0];
    const delta=previousBalance===null?0:observedBalance-previousBalance;
    await client.query(
      `update sprintpedia_supplier_capital_state set reconciliation_status='READY',last_reconciled_balance=$1,
       latest_unconfirmed_balance=null,last_reconciled_at=now(),last_profile_sync_at=now(),
       profile_sync_lease_token=null,profile_sync_lease_expires_at=null,updated_at=now() where id=1`,[observedBalance]
    );
    if(baseline)await client.query(
      `insert into sprintpedia_financial_audit_events(capital_event_id,event_type,metadata)
       values($1,'SPRINTPEDIA_BALANCE_AUTO_SYNCED',$2::jsonb)`,
      [baseline.id,JSON.stringify({source:'sprintpedia_profile_cron',previousBalance,observedBalance,
        providerBalance:Number(exactBalance),wholeUnitsFloor:true,observedChange:delta})]
    );
    return {synced:true,state:'ready',previousBalance,balance:observedBalance,observedChange:delta};
  });
}

async function listPendingPaidBalanceOrders({limit=25}={}){
  const cap=Math.min(100,Math.max(1,Number(limit)||25));
  return (await query(
    `select s.order_id,s.supplier_cost_snapshot,s.payment_verified_at from sprintpedia_orders s join orders o on o.id=s.order_id
     where o.status='PAID' and s.payment_verified_at is not null and s.submission_state='pending_balance' and s.supplier_order_id is null
     order by s.payment_verified_at asc,s.order_id asc limit $1`,[cap]
  )).rows;
}

module.exports={prepareManualTopUp,findManualTopUp,confirmManualTopUp,listOwnerFinancialData,listOwnerFinancialSummary,recordOwnerProfitReconciliation,
  acquireSupplierProcessorLock,releaseSupplierProcessorLock,reserveSupplierCapital,supplierReservationsCoveredByBalance,
  reconcileSupplierReservation,reconcileSupplierDebit,attachVerifiedUnknownSupplierOrder,
  recordSupplierBalanceReconciliation,getSupplierBalanceSyncState,acquireAutomaticSupplierBalanceSyncLease,releaseAutomaticSupplierBalanceSyncLease,recordAutomaticSupplierBalanceSnapshot,listPendingPaidBalanceOrders};
