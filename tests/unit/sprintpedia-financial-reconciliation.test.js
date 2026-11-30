const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {
  validateManualTopUp,
  availableSupplierCapital,
  orderPendingCapitalFifo,
  calculateVerifiedProfit,
  prepareManualSprintpediaTopUp,
  confirmManualSprintpediaTopUp,
  syncSprintpediaSupplierBalance
}=require('../../src/services/sprintpedia/financial-reconciliation.service');
const canonicalOrderRepository=require('../../src/repositories/sprintpedia-orders.repository');

test('manual top-up confirmation needs a matching observed balance increase and evidence attestation',()=>{
  const valid={expectedAmount:100000,reportedAmount:100000,balanceBefore:250000,balanceAfter:350000,
    evidenceReference:'SPR-DEP-492',ownerAttestedNoOtherBalanceActivity:true};
  assert.equal(validateManualTopUp(valid).status,'CONFIRMED');
  assert.equal(validateManualTopUp(valid).observedChange,100000);
  assert.throws(()=>validateManualTopUp({...valid,balanceAfter:349000}),{code:'SPRINTPEDIA_TOPUP_DELTA_MISMATCH'});
  assert.throws(()=>validateManualTopUp({...valid,evidenceReference:''}),{code:'SPRINTPEDIA_TOPUP_EVIDENCE_REQUIRED'});
  assert.throws(()=>validateManualTopUp({...valid,ownerAttestedNoOtherBalanceActivity:false}),{code:'SPRINTPEDIA_TOPUP_ATTRIBUTION_UNVERIFIED'});
});

test('manual top-up captures an actual profile snapshot and remains pending until delta and evidence match',async()=>{
  const calls=[];
  const repository={
    prepareManualTopUp:async input=>{calls.push(['prepare',input]);return {verification_status:'PENDING_RECONCILIATION',...input};},
    findManualTopUp:async()=>({id:'topup-1',expected_amount:100000,balance_before:250000,verification_status:'PENDING_RECONCILIATION'}),
    confirmManualTopUp:async input=>{calls.push(['confirm',input]);return {verification_status:'CONFIRMED',...input};}
  };
  const provider={getProfile:async()=>({balance:250000})};
  const pending=await prepareManualSprintpediaTopUp({input:{expectedAmount:100000,idempotencyKey:'topup-key-001'},actorUserId:'owner-1',provider,repository});
  assert.equal(pending.verification_status,'PENDING_RECONCILIATION');
  assert.equal(calls[0][1].balanceBefore,250000);
  provider.getProfile=async()=>({balance:350000});
  const confirmed=await confirmManualSprintpediaTopUp({id:'topup-1',input:{reportedAmount:100000,providerReference:'SP-REF-1',evidenceReference:'receipt-1',ownerAttestedNoOtherBalanceActivity:true},actorUserId:'owner-1',provider,repository});
  assert.equal(confirmed.verification_status,'CONFIRMED');
  assert.equal(calls[1][1].balanceAfter,350000);
});

test('manual top-up mismatch stays unconfirmed and does not write a confirmation',async()=>{
  let confirmed=0;
  await assert.rejects(()=>confirmManualSprintpediaTopUp({id:'topup-1',input:{reportedAmount:100000,providerReference:'SP-REF-1',evidenceReference:'receipt-1',ownerAttestedNoOtherBalanceActivity:true},
    provider:{getProfile:async()=>({balance:349999})},repository:{findManualTopUp:async()=>({id:'topup-1',expected_amount:100000,balance_before:250000,verification_status:'PENDING_RECONCILIATION'}),confirmManualTopUp:async()=>{confirmed++;}}}),
  {code:'SPRINTPEDIA_TOPUP_DELTA_MISMATCH'});
  assert.equal(confirmed,0);
});

test('automatic profile sync floors provider decimals and persists current whole-unit balance',async()=>{
  const now=Date.now();
  const calls=[];
  let released=0;
  const result=await syncSprintpediaSupplierBalance({now,provider:{getProfile:async()=>({balance:6118.41})},repository:{
    acquireSupplierProcessorLock:async()=> 'lease-1',
    releaseSupplierProcessorLock:async()=>{released++;},
    getSupplierBalanceSyncState:async()=>({reconciliation_status:'RECONCILIATION_REQUIRED',active_reservations:0,pending_manual_topups:0}),
    recordAutomaticSupplierBalanceSnapshot:async input=>{calls.push(input);return {synced:true,state:'ready',balance:input.observedBalance};}
  }});
  assert.deepEqual(calls,[{observedBalance:6118,exactBalance:6118.41}]);
  assert.deepEqual(result,{synced:true,state:'ready',balance:6118});
  assert.equal(released,1);
});

test('automatic profile sync waits while supplier reservations or a manual top-up are unresolved',async()=>{
  for(const state of [
    {active_reservations:1,pending_manual_topups:0},
    {active_reservations:0,pending_manual_topups:1}
  ]){
    let profileReads=0;
    const result=await syncSprintpediaSupplierBalance({provider:{getProfile:async()=>{profileReads++;return {balance:500};}},repository:{
      getSupplierBalanceSyncState:async()=>({reconciliation_status:'READY',...state}),
      recordAutomaticSupplierBalanceSnapshot:async()=>assert.fail('must not write while unresolved')
    }});
    assert.equal(result.synced,false);
    assert.equal(profileReads,0);
  }
});

test('automatic profile sync quietly skips while another supplier worker owns the lease',async()=>{
  let profileReads=0;
  const result=await syncSprintpediaSupplierBalance({provider:{getProfile:async()=>{profileReads++;return {balance:500};}},repository:{
    acquireSupplierProcessorLock:async()=>null,
    getSupplierBalanceSyncState:async()=>assert.fail('must skip before reading state'),
    recordAutomaticSupplierBalanceSnapshot:async()=>assert.fail('must not write while locked')
  }});
  assert.deepEqual(result,{synced:false,state:'processor_locked'});
  assert.equal(profileReads,0);
});

test('automatic profile sync is throttled and wired to a protected GitHub Actions cron',()=>{
  const now=Date.now();
  const cron=fs.readFileSync('src/controllers/cron.controller.js','utf8');
  const routes=fs.readFileSync('src/routes/index.js','utf8');
  const server=fs.readFileSync('server.js','utf8');
  const config=JSON.parse(fs.readFileSync('vercel.json','utf8'));
  const workflow=fs.readFileSync('.github/workflows/cron.yml','utf8');
  assert.equal(config.crons,undefined);
  assert.match(workflow,/cron:\s*'3-59\/5 \* \* \* \*'/);
  assert.match(workflow,/secrets\.CRON_SECRET/);
  assert.match(workflow,/\/api\/cron\/sprintpedia-balance-sync/);
  assert.match(routes,/cronRouter\.get\('\/sprintpedia-balance-sync',cron\.requireCronSecret,asyncHandler\(cron\.sprintpediaBalanceSync\)\)/);
  assert.match(cron,/syncSprintpediaSupplierBalance/);
  assert.match(server,/sprintpediaBalanceSyncTimer=setInterval\(\(\)=>\{void runSprintpediaBalanceSync\(\);\},5\*60_000\)/);
  return syncSprintpediaSupplierBalance({now,provider:{getProfile:async()=>assert.fail('must respect sync interval')},repository:{
    getSupplierBalanceSyncState:async()=>({reconciliation_status:'READY',last_reconciled_at:new Date(now-1000).toISOString(),active_reservations:0,pending_manual_topups:0}),
    recordAutomaticSupplierBalanceSnapshot:async()=>assert.fail('must not write when sync is not due')
  }}).then(result=>assert.deepEqual(result,{synced:false,state:'not_due'}));
});

test('internal available capital subtracts active reservations without claiming provider-side locking',()=>{
  assert.equal(availableSupplierCapital({observedBalance:100000,activeReservations:[80000,5000]}),15000);
  assert.equal(availableSupplierCapital({observedBalance:10,activeReservations:[11]}),0);
  assert.equal(availableSupplierCapital({observedBalance:null,activeReservations:[]}),null);
});

test('canonical Sprintpedia order repository exposes the persistent financial reservation and lease boundary',()=>{
  for(const method of ['acquireSupplierProcessorLock','releaseSupplierProcessorLock','reserveSupplierCapital',
    'supplierReservationsCoveredByBalance','reconcileSupplierDebit','recordSupplierBalanceReconciliation',
    'getSupplierBalanceSyncState','recordAutomaticSupplierBalanceSnapshot']){
    assert.equal(typeof canonicalOrderRepository[method],'function',`${method} must be wired into cron/fulfillment repository`);
  }
});

test('migration keeps profit-cost constraints inside the profit ledger table',()=>{
  const sql=fs.readFileSync('database/migrations/061_sprintpedia_financial_reconciliation.sql','utf8');
  const capital=sql.split('CREATE TABLE public.sprintpedia_supplier_capital_events (')[1].split(');')[0];
  const profit=sql.split('CREATE TABLE public.sprintpedia_profit_ledger (')[1].split(');')[0];
  assert.doesNotMatch(capital,/other_verified_store_costs/);
  assert.match(profit,/other_verified_store_costs=0 OR length\(btrim\(other_verified_store_cost_evidence_reference\)\) BETWEEN 3 AND 500/);
});

test('stale submission recovery is FIFO, locked, and keeps ambiguous reservations held',()=>{
  const repository=fs.readFileSync('src/repositories/sprintpedia-orders.repository.js','utf8');
  const cron=fs.readFileSync('src/controllers/cron.controller.js','utf8');
  const recovery=repository.split('async function recoverStaleSupplierSubmissions')[1].split('async function updateSupplierStatus')[0];
  assert.match(recovery,/submission_started_at<=now\(\)-interval '5 minutes'/);
  assert.match(recovery,/order by s\.submission_started_at asc,s\.order_id asc[\s\S]*?for update of s skip locked/i);
  assert.match(recovery,/reservation_status='SUBMISSION_UNKNOWN'/);
  assert.doesNotMatch(recovery,/reservation_status='RELEASED'/);
  assert.match(recovery,/'not_submitted'/);
  assert.match(recovery,/'pending_balance'/);
  assert.match(cron,/staleRecovery:\(\)=>orderService\.recoverStaleSupplierSubmissions/);
});

test('pending supplier orders are FIFO with a stable order ID tie-breaker',()=>{
  const orders=orderPendingCapitalFifo([
    {order_id:'b',payment_verified_at:'2026-11-29T00:00:00Z'},
    {order_id:'a',payment_verified_at:'2026-11-29T00:00:00Z'},
    {order_id:'c',payment_verified_at:'2026-11-29T00:00:01Z'}
  ]);
  assert.deepEqual(orders.map(row=>row.order_id),['a','b','c']);
});

test('wallet timeout refunds only definite pre-submission outcomes and recovers ambiguous submissions first',()=>{
  const repository=fs.readFileSync('src/repositories/sprintpedia-orders.repository.js','utf8');
  const cron=fs.readFileSync('src/controllers/cron.controller.js','utf8');
  const server=fs.readFileSync('server.js','utf8');
  const refund=repository.split('async function refundUnconfirmedWalletOrders')[1].split('async function refundExpiredPendingBalance')[0];
  assert.match(refund,/submission_state in \('not_submitted','pending_balance','rejected'\)/);
  assert.doesNotMatch(refund,/submission_state in \([^)]*'submitting'/);
  assert.doesNotMatch(refund,/submission_state in \([^)]*'unknown'/);
  assert.match(cron,/recoverStaleSupplierSubmissions\(\{repository,limit:25\}\)[\s\S]*?refundUnconfirmedWalletOrders/);
  assert.match(server,/recoverStaleSupplierSubmissions\(\{repository,limit:25\}\)[\s\S]*?refundUnconfirmedWalletOrders/);
});

test('profit stays pending until both transaction settlement and supplier debit are evidenced',()=>{
  const base={paymentVerified:true,paymentAmount:1404,paymentTotalAmount:1704,orderAmount:1404,
    settlementTransactionId:'BQ-1',verifiedMerchantCredit:1404,settlementEvidenceReference:'BQ-DASH-1',
    supplierOrderAccepted:true,supplierStatus:'completed',verifiedSupplierDebit:936,
    supplierEvidenceReference:'SP-DASH-9',refunded:false,otherVerifiedStoreCosts:0};
  assert.deepEqual(calculateVerifiedProfit(base),{status:'WITHDRAWABLE',realizedProfit:468});
  assert.equal(calculateVerifiedProfit({...base,verifiedMerchantCredit:null}).status,'PENDING_RECONCILIATION');
  assert.equal(calculateVerifiedProfit({...base,verifiedSupplierDebit:null}).status,'PENDING_RECONCILIATION');
  assert.equal(calculateVerifiedProfit({...base,refunded:true}).status,'REVERSED');
  assert.equal(calculateVerifiedProfit({...base,paymentTotalAmount:1403}).status,'PENDING_RECONCILIATION');
  assert.equal(calculateVerifiedProfit({...base,otherVerifiedStoreCosts:10}).status,'PENDING_RECONCILIATION');
  assert.equal(calculateVerifiedProfit({...base,otherVerifiedStoreCosts:10,otherVerifiedStoreCostEvidenceReference:'cost-ref'}).realizedProfit,458);
});

test('profit uses manually verified transaction credit and never substitutes credit_amount',()=>{
  const result=calculateVerifiedProfit({paymentVerified:true,paymentAmount:1404,paymentTotalAmount:1704,orderAmount:1404,
    creditAmount:1204,verifiedMerchantCredit:1404,settlementTransactionId:'BQ-1',settlementEvidenceReference:'receipt',
    supplierOrderAccepted:true,supplierStatus:'completed',verifiedSupplierDebit:936,supplierEvidenceReference:'provider history',
    otherVerifiedStoreCosts:0,refunded:false});
  assert.equal(result.realizedProfit,468);
  assert.equal(result.status,'WITHDRAWABLE');
});
