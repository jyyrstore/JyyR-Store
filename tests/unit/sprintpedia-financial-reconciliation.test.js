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
const financialRepository=require('../../src/repositories/sprintpedia-financial.repository');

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

test('automatic profile sync floors decimals, uses an independent lease, and records once',async()=>{
  const now=Date.now();
  const calls=[];
  let released=0;
  const result=await syncSprintpediaSupplierBalance({now,provider:{getProfile:async()=>({balance:6118.41})},repository:{
    acquireSupplierProcessorLock:async()=>assert.fail('balance polling must not depend on the order processor lock'),
    getSupplierBalanceSyncState:async()=>({reconciliation_status:'RECONCILIATION_REQUIRED',last_profile_sync_attempted_at:null,active_reservations:0,pending_manual_topups:0}),
    acquireAutomaticSupplierBalanceSyncLease:async()=> 'balance-lease-1',
    releaseAutomaticSupplierBalanceSyncLease:async token=>{assert.equal(token,'balance-lease-1');released++;},
    recordAutomaticSupplierBalanceSnapshot:async input=>{calls.push(input);return {synced:true,state:'ready',balance:input.observedBalance};}
  }});
  assert.deepEqual(calls,[{observedBalance:6118,exactBalance:6118.41,leaseToken:'balance-lease-1'}]);
  assert.deepEqual(result,{synced:true,state:'ready',balance:6118});
  assert.equal(released,1);
});

test('automatic profile sync records the latest provider balance while reservations or top-ups remain unresolved',async()=>{
  for(const state of [
    {active_reservations:1,pending_manual_topups:0},
    {active_reservations:0,pending_manual_topups:1},
    {active_reservations:0,pending_manual_topups:0,submitting_orders:1}
  ]){
    const calls=[];
    let profileReads=0;
    const result=await syncSprintpediaSupplierBalance({provider:{getProfile:async()=>{profileReads++;return {balance:500.75};}},repository:{
      getSupplierBalanceSyncState:async()=>({reconciliation_status:'READY',last_profile_sync_attempted_at:null,...state}),
      acquireAutomaticSupplierBalanceSyncLease:async()=> 'lease-unresolved',
      releaseAutomaticSupplierBalanceSyncLease:async()=>true,
      recordAutomaticSupplierBalanceSnapshot:async input=>{calls.push(input);return {synced:true,state:'observed_unconfirmed',balance:input.observedBalance};}
    }});
    assert.deepEqual(result,{synced:true,state:'observed_unconfirmed',balance:500});
    assert.equal(profileReads,1);
    assert.deepEqual(calls,[{observedBalance:500,exactBalance:500.75,leaseToken:'lease-unresolved'}]);
  }
});

test('automatic profile sync does not depend on an active supplier processor lease',async()=>{
  let profileReads=0;
  let released=0;
  const result=await syncSprintpediaSupplierBalance({provider:{getProfile:async()=>{profileReads++;return {balance:500};}},repository:{
    acquireSupplierProcessorLock:async()=>null,
    getSupplierBalanceSyncState:async()=>({last_profile_sync_at:null}),
    acquireAutomaticSupplierBalanceSyncLease:async()=> 'sync-lease',
    releaseAutomaticSupplierBalanceSyncLease:async()=>{released++;},
    recordAutomaticSupplierBalanceSnapshot:async()=>({synced:true,state:'ready',balance:500})
  }});
  assert.deepEqual(result,{synced:true,state:'ready',balance:500});
  assert.equal(profileReads,1);
  assert.equal(released,1);
});

test('automatic profile sync is throttled and wired to protected Supabase Cron',()=>{
  const now=Date.now();
  const cron=fs.readFileSync('src/controllers/cron.controller.js','utf8');
  const routes=fs.readFileSync('src/routes/index.js','utf8');
  const server=fs.readFileSync('server.js','utf8');
  const config=JSON.parse(fs.readFileSync('vercel.json','utf8'));
  const workflow=fs.readFileSync('.github/workflows/cron.yml','utf8');
  const migration=fs.readFileSync('database/migrations/067_sprintpedia_cron_scheduler.sql','utf8');
  assert.equal(config.crons,undefined);
  assert.doesNotMatch(workflow,/^\s+schedule:/m);
  assert.match(workflow,/workflow_dispatch/);
  assert.match(workflow,/secrets\.CRON_SECRET/);
  assert.match(workflow,/\/api\/cron\/sprintpedia-balance-sync/);
  assert.match(migration,/jyyr-sprintpedia-balance-sync/);
  assert.match(migration,/timeout_milliseconds := 60000/);
  assert.match(routes,/cronRouter\.get\('\/sprintpedia-balance-sync',cron\.requireCronSecret,asyncHandler\(cron\.sprintpediaBalanceSync\)\)/);
  assert.match(cron,/syncSprintpediaSupplierBalance/);
  assert.doesNotMatch(cron,/pendingBalance:\(\)=>orderService\.reconcilePaidPendingBalanceOrders/);
  assert.doesNotMatch(server,/sprintpediaBalanceSyncTimer=setInterval/);
  return syncSprintpediaSupplierBalance({now,provider:{getProfile:async()=>assert.fail('must respect sync interval')},repository:{
    getSupplierBalanceSyncState:async()=>({reconciliation_status:'READY',last_profile_sync_attempted_at:new Date(now-1000).toISOString()}),
    acquireAutomaticSupplierBalanceSyncLease:async()=>assert.fail('must not claim a lease when sync is not due'),
    releaseAutomaticSupplierBalanceSyncLease:async()=>assert.fail('must not release a missing lease'),
    recordAutomaticSupplierBalanceSnapshot:async()=>assert.fail('must not write when sync is not due')
  }}).then(result=>assert.deepEqual(result,{synced:false,state:'not_due'}));
});

test('internal available capital subtracts active reservations without claiming provider-side locking',()=>{
  assert.equal(availableSupplierCapital({observedBalance:100000,activeReservations:[80000,5000]}),15000);
  assert.equal(availableSupplierCapital({observedBalance:10,activeReservations:[11]}),0);
  assert.equal(availableSupplierCapital({observedBalance:null,activeReservations:[]}),null);
});

test('live profile balance and active reservations gate fulfillment independently from reconciliation status',()=>{
  const repository=fs.readFileSync('src/repositories/sprintpedia-financial.repository.js','utf8');
  const reserve=repository.split('async function reserveSupplierCapital')[1].split('async function supplierReservationsCoveredByBalance')[0];
  const covered=repository.split('async function supplierReservationsCoveredByBalance')[1].split('async function reconcileSupplierReservation')[0];
  assert.doesNotMatch(reserve,/reconciliation_status\s*!==\s*'READY'/);
  assert.doesNotMatch(covered,/reconciliation_status\s*!==\s*'READY'/);
  assert.match(reserve,/pg_advisory_xact_lock/);
  assert.match(reserve,/reservation_status in \('ACTIVE','SUBMISSION_UNKNOWN','RECONCILIATION_REQUIRED'\)/);
  assert.match(covered,/return observedBalance>=reservations/);
});

test('live balance migration removes only the identified unsupported Rp1,000 top-up draft and its preparation audit',()=>{
  const migration=fs.readFileSync('database/migrations/068_sprintpedia_live_balance_fulfillment.sql','utf8');
  assert.match(migration,/event_type='MANUAL_TOPUP_PENDING'/);
  assert.match(migration,/verification_status='PENDING_RECONCILIATION'/);
  assert.match(migration,/expected_amount=1000/);
  assert.match(migration,/balance_before=5794/);
  assert.match(migration,/provider_reference IS NULL/);
  assert.match(migration,/evidence_reference IS NULL/);
  assert.match(migration,/event_type='SPRINTPEDIA_MANUAL_TOPUP_PREPARED'/);
  assert.match(migration,/2026-12-01 03:57:27\.62\+00/);
});

test('canonical Sprintpedia order repository exposes the persistent financial reservation and lease boundary',()=>{
  for(const method of ['acquireSupplierProcessorLock','releaseSupplierProcessorLock','reserveSupplierCapital',
    'supplierReservationsCoveredByBalance','reconcileSupplierDebit']){
    assert.equal(typeof canonicalOrderRepository[method],'function',`${method} must be wired into cron/fulfillment repository`);
  }
});


test('automatic balance sync repository owns its distinct durable lease APIs',()=>{
  for(const method of ['getSupplierBalanceSyncState','acquireAutomaticSupplierBalanceSyncLease',
    'releaseAutomaticSupplierBalanceSyncLease','recordAutomaticSupplierBalanceSnapshot']){
    assert.equal(typeof financialRepository[method],'function',`${method} must exist for protected cron polling`);
  }
});

test('automatic provider polling has durable timestamp and independent lease migration',()=>{
  const migration=fs.readFileSync('database/migrations/065_sprintpedia_automatic_balance_sync.sql','utf8');
  const repository=fs.readFileSync('src/repositories/sprintpedia-financial.repository.js','utf8');
  assert.match(migration,/ADD COLUMN IF NOT EXISTS last_profile_sync_at timestamptz/);
  assert.match(migration,/ADD COLUMN IF NOT EXISTS last_profile_sync_attempted_at timestamptz/);
  assert.match(migration,/ADD COLUMN IF NOT EXISTS profile_sync_lease_token uuid/);
  assert.match(repository,/async function acquireAutomaticSupplierBalanceSyncLease/);
  assert.match(repository,/async function releaseAutomaticSupplierBalanceSyncLease/);
  assert.match(repository,/SPRINTPEDIA_BALANCE_SYNC_LEASE_LOST/);
});

test('automatic balance sync migration is safe when its columns were previously created',()=>{
  const migration=fs.readFileSync('database/migrations/065_sprintpedia_automatic_balance_sync.sql','utf8');
  assert.match(migration,/ADD COLUMN IF NOT EXISTS last_profile_sync_at timestamptz/i);
  assert.match(migration,/ADD COLUMN IF NOT EXISTS profile_sync_lease_token uuid/i);
  assert.match(migration,/IF NOT EXISTS \(\s*SELECT 1 FROM pg_constraint/s);
});

test('a valid automatic provider profile establishes the current balance baseline without manual confirmation',()=>{
  const repository=fs.readFileSync('src/repositories/sprintpedia-financial.repository.js','utf8');
  const snapshot=repository.split('async function recordAutomaticSupplierBalanceSnapshot')[1].split('async function listPendingPaidBalanceOrders')[0];
  assert.doesNotMatch(snapshot,/if\(!baseline\)/);
  assert.match(snapshot,/set reconciliation_status='READY',last_reconciled_balance=\$1/);
  assert.match(snapshot,/if\(baseline\)await client\.query/);
});

test('successful provider submissions automatically consume a unique observed profile balance debit',()=>{
  const repository=fs.readFileSync('src/repositories/sprintpedia-orders.repository.js','utf8');
  const submitted=repository.split('async function markSupplierSubmitted')[1].split('async function markSubmissionUnknown')[0];
  assert.match(submitted,/observed_balance_before>\$3::bigint[\s\S]*?then 'CONSUMED'/);
  assert.match(submitted,/verified_supplier_debit=case when/);
  assert.match(submitted,/SPRINTPEDIA_SUPPLIER_DEBIT_AUTO_VERIFIED/);
  assert.match(submitted,/else 'RECONCILIATION_REQUIRED' end/);
});

test('automatic balance sync reconciles a single legacy accepted order from matching profile snapshots',()=>{
  const repository=fs.readFileSync('src/repositories/sprintpedia-financial.repository.js','utf8');
  const snapshot=repository.split('async function recordAutomaticSupplierBalanceSnapshot')[1].split('async function listPendingPaidBalanceOrders')[0];
  assert.match(snapshot,/s\.submission_state='submitted' and s\.supplier_order_id is not null/);
  assert.match(snapshot,/s\.supplier_status in \('pending','processing','partial','completed'\)/);
  assert.match(snapshot,/after!==observedBalance/);
  assert.match(snapshot,/not exists\(select 1 from sprintpedia_supplier_reservations other/);
  assert.match(snapshot,/SPRINTPEDIA_SUPPLIER_DEBIT_AUTO_VERIFIED/);
});

test('RECONCILIATION_REQUIRED transitions invalidate the READY balance snapshot before updating state',()=>{
  for(const path of ['src/repositories/sprintpedia-orders.repository.js','src/repositories/sprintpedia-financial.repository.js']){
    const source=fs.readFileSync(path,'utf8');
    const transitions=[...source.matchAll(/set reconciliation_status='RECONCILIATION_REQUIRED',[\s\S]{0,220}?where id=1/g)];
    assert.ok(transitions.length>0,`${path} must contain guarded state transitions`);
    for(const [transition] of transitions){
      assert.match(transition,/last_reconciled_balance=null/);
      assert.match(transition,/last_reconciled_at=null/);
    }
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

test('automatic refund requires a confirmed shortage and the full 30 minute deadline',()=>{
  const repository=fs.readFileSync('src/repositories/sprintpedia-orders.repository.js','utf8');
  const cron=fs.readFileSync('src/controllers/cron.controller.js','utf8');
  const server=fs.readFileSync('server.js','utf8');
  const refund=repository.split('async function refundExpiredPendingBalance')[1].split('async function markSubmissionRejected')[0];
  assert.match(refund,/balance_shortage_at<=now\(\)-interval '30 minutes'/);
  assert.match(refund,/row.submission_state!=='pending_balance'/);
  assert.match(refund,/status='REFUNDED'/);
  assert.doesNotMatch(cron,/refundUnconfirmedWalletOrders/);
  assert.doesNotMatch(server,/setInterval/);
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
