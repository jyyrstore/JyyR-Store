const TOPUP_DELTA_MISMATCH='SPRINTPEDIA_TOPUP_DELTA_MISMATCH';
const {toProviderBalanceUnits}=require('./provider-balance.service');
const SUPPLIER_BALANCE_SYNC_INTERVAL_MS=5*60*1000;

async function withSupplierProcessorLease(repository,work){
  if(typeof repository?.acquireSupplierProcessorLock!=='function')return work();
  const token=await repository.acquireSupplierProcessorLock({leaseSeconds:120});
  if(!token)throw Object.assign(new Error('Pemrosesan saldo Sprintpedia sedang berjalan.'),{code:'SPRINTPEDIA_PROCESSOR_BUSY',status:409});
  try{return await work();}
  finally{await repository.releaseSupplierProcessorLock(token).catch(()=>{});}
}

async function syncSprintpediaSupplierBalance({provider,repository,now=Date.now(),minimumIntervalMs=SUPPLIER_BALANCE_SYNC_INTERVAL_MS}={}){
  if(typeof provider?.getProfile!=='function'||
    typeof repository?.getSupplierBalanceSyncState!=='function'||
    typeof repository?.recordAutomaticSupplierBalanceSnapshot!=='function'){
    throw Object.assign(new Error('Sinkronisasi saldo Sprintpedia tidak tersedia.'),{code:'SPRINTPEDIA_BALANCE_SYNC_UNAVAILABLE',status:503});
  }
  const hasLease=typeof repository.acquireSupplierProcessorLock==='function';
  const leaseToken=hasLease?await repository.acquireSupplierProcessorLock({leaseSeconds:120}):null;
  if(hasLease&&!leaseToken)return {synced:false,state:'processor_locked'};
  try{
    const state=await repository.getSupplierBalanceSyncState();
    if(!state)return {synced:false,state:'capital_state_missing'};
    if(Number(state.active_reservations)>0)return {synced:false,state:'active_reservations'};
    if(Number(state.pending_manual_topups)>0)return {synced:false,state:'pending_manual_topup'};
    const lastSync=Date.parse(state.last_reconciled_at||'');
    if(state.reconciliation_status==='READY'&&Number.isFinite(lastSync)&&
      Number(now)-lastSync<minimumIntervalMs){
      return {synced:false,state:'not_due'};
    }
    const profile=await provider.getProfile();
    const observedBalance=toProviderBalanceUnits(profile?.balance);
    if(observedBalance===null){
      throw Object.assign(new Error('Saldo provider Sprintpedia tidak valid.'),{code:'SPRINTPEDIA_PROVIDER_BALANCE_UNVERIFIED',status:503});
    }
    return repository.recordAutomaticSupplierBalanceSnapshot({
      observedBalance,
      exactBalance:Number(profile.balance)
    });
  }finally{
    if(leaseToken)await repository.releaseSupplierProcessorLock(leaseToken).catch(()=>{});
  }
}

function requirePositiveInteger(value,name){
  const amount=Number(value);
  if(!Number.isSafeInteger(amount)||amount<=0){
    throw Object.assign(new Error(`${name} tidak valid.`),{code:'SPRINTPEDIA_FINANCIAL_AMOUNT_INVALID',status:400});
  }
  return amount;
}
function requireNonNegativeInteger(value,name){
  const amount=Number(value);
  if(!Number.isSafeInteger(amount)||amount<0){
    throw Object.assign(new Error(`${name} tidak valid.`),{code:'SPRINTPEDIA_FINANCIAL_AMOUNT_INVALID',status:400});
  }
  return amount;
}

function validateManualTopUp(input={}){
  const expectedAmount=requirePositiveInteger(input.expectedAmount,'Nominal top-up yang diharapkan');
  const reportedAmount=requirePositiveInteger(input.reportedAmount,'Nominal top-up yang dilaporkan');
  const balanceBefore=requireNonNegativeInteger(input.balanceBefore,'Snapshot saldo sebelum top-up');
  const balanceAfter=requireNonNegativeInteger(input.balanceAfter,'Snapshot saldo sesudah top-up');
  const evidenceReference=String(input.evidenceReference||'').trim();
  if(evidenceReference.length<4||evidenceReference.length>200){
    throw Object.assign(new Error('Referensi bukti top-up wajib diisi.'),{code:'SPRINTPEDIA_TOPUP_EVIDENCE_REQUIRED',status:400});
  }
  if(input.ownerAttestedNoOtherBalanceActivity!==true){
    throw Object.assign(new Error('Owner harus memastikan tidak ada aktivitas saldo lain di antara snapshot.'),{code:'SPRINTPEDIA_TOPUP_ATTRIBUTION_UNVERIFIED',status:409});
  }
  const observedChange=balanceAfter-balanceBefore;
  if(reportedAmount!==expectedAmount||observedChange!==expectedAmount){
    throw Object.assign(new Error('Kenaikan saldo provider tidak cocok dengan nominal dan bukti top-up.'),{code:TOPUP_DELTA_MISMATCH,status:409});
  }
  return {status:'CONFIRMED',expectedAmount,reportedAmount,balanceBefore,balanceAfter,observedChange,evidenceReference};
}

function availableSupplierCapital({observedBalance,activeReservations=[]}={}){
  if(observedBalance===null||observedBalance===undefined||observedBalance==='')return null;
  const balance=Number(observedBalance);
  if(!Number.isSafeInteger(balance)||balance<0)return null;
  const reserved=activeReservations.reduce((sum,value)=>{
    const amount=Number(value);
    return sum+(Number.isSafeInteger(amount)&&amount>0?amount:0);
  },0);
  return Math.max(0,balance-reserved);
}

function orderPendingCapitalFifo(rows=[]){
  return [...rows].sort((left,right)=>{
    const leftTime=Date.parse(left.payment_verified_at)||0;
    const rightTime=Date.parse(right.payment_verified_at)||0;
    return leftTime-rightTime||String(left.order_id).localeCompare(String(right.order_id));
  });
}

function calculateVerifiedProfit(input={}){
  if(input.refunded===true)return {status:'REVERSED',realizedProfit:null};
  const validPayment=input.paymentVerified===true&&
    input.paymentAmount!==null&&input.paymentAmount!==undefined&&
    input.paymentTotalAmount!==null&&input.paymentTotalAmount!==undefined&&
    Number.isSafeInteger(Number(input.paymentAmount))&&
    Number(input.paymentAmount)===Number(input.orderAmount)&&
    Number.isSafeInteger(Number(input.paymentTotalAmount))&&
    Number(input.paymentTotalAmount)>=Number(input.paymentAmount);
  const validSettlement=String(input.settlementTransactionId||'').trim().length>0&&
    String(input.settlementEvidenceReference||'').trim().length>=4&&
    input.verifiedMerchantCredit!==null&&input.verifiedMerchantCredit!==undefined&&
    Number.isSafeInteger(Number(input.verifiedMerchantCredit))&&Number(input.verifiedMerchantCredit)>=0;
  const validSupplier=input.supplierOrderAccepted===true&&input.supplierStatus==='completed'&&
    String(input.supplierEvidenceReference||'').trim().length>=4&&
    input.verifiedSupplierDebit!==null&&input.verifiedSupplierDebit!==undefined&&
    Number.isSafeInteger(Number(input.verifiedSupplierDebit))&&Number(input.verifiedSupplierDebit)>=0;
  const otherCosts=Number(input.otherVerifiedStoreCosts??0);
  const otherCostEvidence=String(input.otherVerifiedStoreCostEvidenceReference||'').trim();
  if(!validPayment||!validSettlement||!validSupplier||
    !Number.isSafeInteger(otherCosts)||otherCosts<0||(otherCosts>0&&otherCostEvidence.length<3)){
    return {status:'PENDING_RECONCILIATION',realizedProfit:null};
  }
  const realizedProfit=Number(input.verifiedMerchantCredit)-Number(input.verifiedSupplierDebit)-otherCosts;
  if(realizedProfit<=0)return {status:'SETTLEMENT_CONFIRMED',realizedProfit};
  return {status:'WITHDRAWABLE',realizedProfit};
}

async function prepareManualSprintpediaTopUp({input={},actorUserId,provider,repository}={}){
  if(typeof provider?.getProfile!=='function'||typeof repository?.prepareManualTopUp!=='function'){
    throw Object.assign(new Error('Provider dan repository top-up Sprintpedia wajib tersedia.'),{code:'SPRINTPEDIA_TOPUP_UNAVAILABLE',status:503});
  }
  const expectedAmount=requirePositiveInteger(input.expectedAmount,'Nominal top-up yang diharapkan');
  const idempotencyKey=String(input.idempotencyKey||'');
  if(!/^[a-zA-Z0-9_-]{8,160}$/.test(idempotencyKey)){
    throw Object.assign(new Error('Kunci idempotensi top-up tidak valid.'),{code:'SPRINTPEDIA_TOPUP_INPUT_INVALID',status:400});
  }
  return withSupplierProcessorLease(repository,async()=>{
    const profile=await provider.getProfile();
    const balanceBefore=requireNonNegativeInteger(toProviderBalanceUnits(profile?.balance),'Saldo Sprintpedia');
    return repository.prepareManualTopUp({idempotencyKey,expectedAmount,balanceBefore,actorUserId});
  });
}

async function confirmManualSprintpediaTopUp({id,input={},actorUserId,provider,repository,telegram}={}){
  if(typeof repository?.findManualTopUp!=='function'||typeof repository?.confirmManualTopUp!=='function'||
    typeof provider?.getProfile!=='function'){
    throw Object.assign(new Error('Rekonsiliasi top-up Sprintpedia tidak tersedia.'),{code:'SPRINTPEDIA_TOPUP_UNAVAILABLE',status:503});
  }
  return withSupplierProcessorLease(repository,async()=>{
    const pending=await repository.findManualTopUp(id);
    if(!pending)throw Object.assign(new Error('Catatan top-up tidak ditemukan.'),{code:'SPRINTPEDIA_TOPUP_NOT_FOUND',status:404});
    if(pending.verification_status==='CONFIRMED')return {...pending,duplicate:true};
    const profile=await provider.getProfile();
    const validation=validateManualTopUp({
      expectedAmount:Number(pending.expected_amount),reportedAmount:input.reportedAmount,
      balanceBefore:Number(pending.balance_before),balanceAfter:toProviderBalanceUnits(profile?.balance),
      evidenceReference:input.evidenceReference,ownerAttestedNoOtherBalanceActivity:input.ownerAttestedNoOtherBalanceActivity
    });
    const result=await repository.confirmManualTopUp({id,reportedAmount:validation.reportedAmount,balanceAfter:validation.balanceAfter,
      providerReference:input.providerReference,evidenceReference:validation.evidenceReference,actorUserId,
      ownerAttestedNoOtherBalanceActivity:input.ownerAttestedNoOtherBalanceActivity});
    if(!result.duplicate&&typeof telegram?.notifySprintpediaFinancialEvent==='function'){
      await telegram.notifySprintpediaFinancialEvent({event:'topup_confirmed',reference:result.provider_reference,amount:validation.observedChange}).catch(()=>false);
    }
    return result;
  });
}

async function reconcileAmbiguousSupplierSubmission({orderId,input={},actorUserId,provider,repository,telegram}={}){
  if(typeof provider?.getStatuses!=='function'||typeof provider?.getProfile!=='function'||
    typeof repository?.attachVerifiedUnknownSupplierOrder!=='function'){
    throw Object.assign(new Error('Rekonsiliasi submission Sprintpedia tidak tersedia.'),{code:'SPRINTPEDIA_UNKNOWN_RECONCILIATION_UNAVAILABLE',status:503});
  }
  const supplierOrderId=String(input.supplierOrderId||'');
  if(!/^\d+$/.test(supplierOrderId))throw Object.assign(new Error('ID order provider wajib berupa ID dari dashboard Sprintpedia.'),{code:'SPRINTPEDIA_SUPPLIER_ORDER_ID_INVALID',status:400});
  return withSupplierProcessorLease(repository,async()=>{
  const response=await provider.getStatuses([supplierOrderId]);
  const statuses=new Map();
  if(response?.data&&typeof response.data==='object'&&String(response.data.id??'')===supplierOrderId){
    statuses.set(supplierOrderId,response.data);
  }
  if(response?.orders&&typeof response.orders==='object'&&!Array.isArray(response.orders)){
    for(const [id,value] of Object.entries(response.orders))statuses.set(String(id),value);
  }
  const snapshot=statuses.get(supplierOrderId);
  const providerStatus=String(snapshot?.status||'');
  if(!snapshot||!['Pending','Processing','Partial','Error','Success'].includes(providerStatus)){
    throw Object.assign(new Error('Sprintpedia belum dapat mengonfirmasi ID order tersebut; status tetap unknown.'),{code:'SPRINTPEDIA_UNKNOWN_PROVIDER_STATUS',status:409});
  }
  const profile=await provider.getProfile();
    const observedBalanceAfter=requireNonNegativeInteger(toProviderBalanceUnits(profile?.balance),'Saldo Sprintpedia');
  const result=await repository.attachVerifiedUnknownSupplierOrder({orderId,actorUserId,supplierOrderId,providerStatus,
    observedBalanceAfter,evidenceReference:input.evidenceReference,ownerAttestedOrderMatch:input.ownerAttestedOrderMatch});
  if(typeof telegram?.notifySprintpediaFinancialEvent==='function'){
    await telegram.notifySprintpediaFinancialEvent({event:result.order_status==='COMPLETED'?'completed':'processing',orderNumber:result.order_number}).catch(()=>false);
  }
  return result;
  });
}

module.exports={validateManualTopUp,availableSupplierCapital,orderPendingCapitalFifo,calculateVerifiedProfit,
  syncSprintpediaSupplierBalance,SUPPLIER_BALANCE_SYNC_INTERVAL_MS,
  prepareManualSprintpediaTopUp,confirmManualSprintpediaTopUp,reconcileAmbiguousSupplierSubmission,withSupplierProcessorLease};
