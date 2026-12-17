const {providerError}=require('./sprintpedia.service');
const {toProviderBalanceUnits}=require('./provider-balance.service');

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

module.exports={fulfillPaidSupplierOrder,verifySupplierBalance};
