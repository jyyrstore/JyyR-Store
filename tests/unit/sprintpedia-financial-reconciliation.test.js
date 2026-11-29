const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {
  validateManualTopUp,
  availableSupplierCapital,
  orderPendingCapitalFifo,
  calculateVerifiedProfit,
  prepareManualSprintpediaTopUp,
  confirmManualSprintpediaTopUp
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

test('internal available capital subtracts active reservations without claiming provider-side locking',()=>{
  assert.equal(availableSupplierCapital({observedBalance:100000,activeReservations:[80000,5000]}),15000);
  assert.equal(availableSupplierCapital({observedBalance:10,activeReservations:[11]}),0);
  assert.equal(availableSupplierCapital({observedBalance:null,activeReservations:[]}),null);
});

test('canonical Sprintpedia order repository exposes the persistent financial reservation and lease boundary',()=>{
  for(const method of ['acquireSupplierProcessorLock','releaseSupplierProcessorLock','reserveSupplierCapital',
    'supplierReservationsCoveredByBalance','reconcileSupplierDebit','recordSupplierBalanceReconciliation']){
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
