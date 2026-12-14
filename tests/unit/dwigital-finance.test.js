const test=require('node:test');
const assert=require('node:assert/strict');
const {createDwigitalFinanceService}=require('../../src/services/dwigital/dwigital-finance.service');

function fakeRepository(){
  const deposits=[];
  const events=new Set();
  let unresolved=null;
  let reconciliationWrites=0;
  return {
    deposits,
    get reconciliationWrites(){return reconciliationWrites;},
    async createDepositAttempt(input){
      const prior=deposits.find(item=>item.idempotency_key===input.idempotencyKey);
      if(prior)return {...prior,duplicate:true};
      if(unresolved)throw Object.assign(new Error('unknown lock'),{code:'DWIGITAL_DEPOSIT_RECONCILIATION_REQUIRED',status:409});
      const row={id:`dep-${deposits.length+1}`,owner_user_id:input.ownerUserId,idempotency_key:input.idempotencyKey,amount:input.amount,status:'creating'};
      deposits.push(row);
      return row;
    },
    async attachProviderDeposit(id,data){
      const row=deposits.find(item=>item.id===id);
      Object.assign(row,data);
      if(row.status==='unknown')unresolved=row;
      return row;
    },
    async markDepositUnknown(id){
      const row=deposits.find(item=>item.id===id);
      row.status='unknown';
      unresolved=row;
      return row;
    },
    async markDepositFailed(id){
      const row=deposits.find(item=>item.id===id);
      row.status='failed';
      return row;
    },
    async findUnresolvedDeposit(){return unresolved;},
    async findDepositById(id){return deposits.find(item=>item.id===id)||null;},
    async listRecentDeposits(){return deposits;},
    async resolveUnknownDeposit(input){
      reconciliationWrites++;
      const row=deposits.find(item=>item.id===input.attemptId);
      if(input.providerRefId){
        Object.assign(row,input.providerData,{status:input.providerData.status});
        unresolved=null;
      }else{
        row.status='not_created';
        row.reconciliation_reason=input.reason;
        unresolved=null;
      }
      return row;
    },
    async applyDepositStatus({refId,status,eventKey,providerData}){
      if(events.has(eventKey))return {duplicate:true,updated:false,deposit:null};
      events.add(eventKey);
      const row=deposits.find(item=>item.ref_id===refId);
      if(!row)return {duplicate:false,updated:false,deposit:null};
      if(Number(row.amount)!==Number(providerData?.amount))throw Object.assign(new Error('amount mismatch'),{code:'DWIGITAL_DEPOSIT_AMOUNT_MISMATCH',status:409});
      if(row.status==='paid'&&status!=='paid')return {duplicate:false,updated:false,deposit:row};
      row.status=status;
      return {duplicate:false,updated:true,deposit:row};
    }
  };
}

function finance({client={},repository=fakeRepository(),env={}}={}){
  return {service:createDwigitalFinanceService({
    env:{DWIGITAL_API_KEY:'live-secret',DWIGITAL_API_BASE_URL:'https://dwigital.id/api/v1',ENCRYPTION_KEY:Buffer.alloc(32,7).toString('base64'),...env},
    clientFactory:()=>client,
    repository
  }),repository};
}

function deposit(overrides={}){
  return {
    ref_id:'REF-100',status:'pending',amount:50000,bonus_amount:0,
    fee_customer:1000,total_amount:51000,
    checkout_url:'https://pay.dwigital.id/REF-100',qr_string:'000201...',
    expires_at:'2026-12-13T10:00:00Z',...overrides
  };
}

test('deposit memvalidasi nominal minimum, maksimum, dan angka bulat',async()=>{
  const {service}=finance({client:{getBalance:async()=>({environment:'production'}),createDeposit:async()=>deposit({amount:10000})}});
  await assert.rejects(service.createDeposit({ownerUserId:'owner',idempotencyKey:'key-0001',amount:9999}),e=>e.code==='DWIGITAL_DEPOSIT_AMOUNT_INVALID');
  await assert.rejects(service.createDeposit({ownerUserId:'owner',idempotencyKey:'key-0002',amount:2000001}),e=>e.code==='DWIGITAL_DEPOSIT_AMOUNT_INVALID');
  await assert.rejects(service.createDeposit({ownerUserId:'owner',idempotencyKey:'key-0003',amount:10000.5}),e=>e.code==='DWIGITAL_DEPOSIT_AMOUNT_INVALID');
});

test('deposit hanya dikirim setelah saldo memastikan environment production',async()=>{
  let posts=0;
  const {service}=finance({client:{getBalance:async()=>({environment:'development',balance:100000}),createDeposit:async()=>{posts++;return deposit();}}});
  await assert.rejects(service.createDeposit({ownerUserId:'owner',idempotencyKey:'key-0004',amount:50000}),e=>e.code==='DWIGITAL_LIVE_DEPOSIT_UNAVAILABLE');
  assert.equal(posts,0);
});

test('saldo Production dengan nominal rusak tidak boleh memicu POST deposit',async()=>{
  for(const [index,balance] of [null,'',true,false,'tidak-valid'] .entries()){
    let posts=0;
    const {service}=finance({client:{getBalance:async()=>({environment:'production',balance}),createDeposit:async()=>{posts++;return deposit();}}});
    await assert.rejects(service.createDeposit({ownerUserId:'owner',idempotencyKey:`key-001${index+3}`,amount:50000}),e=>e.code==='DWIGITAL_BALANCE_INVALID');
    assert.equal(posts,0);
  }
});

test('deposit valid memakai hasil provider dan idempotent replay tidak membuat POST kedua',async()=>{
  let posts=0;
  const {service,repository}=finance({client:{getBalance:async()=>({environment:'production',balance:100000}),createDeposit:async()=>{posts++;return deposit();}}});
  const first=await service.createDeposit({ownerUserId:'owner',idempotencyKey:'key-0005',amount:50000});
  const again=await service.createDeposit({ownerUserId:'owner',idempotencyKey:'key-0005',amount:50000});
  assert.equal(posts,1);
  assert.equal(first.deposit.ref_id,'REF-100');
  assert.equal(first.deposit.checkout_url,'https://pay.dwigital.id/REF-100');
  assert.ok(first.deposit.qr_string);
  assert.equal(again.duplicate,true);
  assert.equal(repository.deposits.length,1);
});

test('timeout meninggalkan attempt unknown dan mengunci deposit baru sampai direkonsiliasi',async()=>{
  let posts=0;
  const repo=fakeRepository();
  const {service}=finance({repository:repo,client:{getBalance:async()=>({environment:'production',balance:100000}),createDeposit:async()=>{posts++;throw Object.assign(new Error('timeout'),{code:'DWIGITAL_TIMEOUT'});}}});
  await assert.rejects(service.createDeposit({ownerUserId:'owner',idempotencyKey:'key-0006',amount:50000}),e=>e.code==='DWIGITAL_DEPOSIT_RESULT_UNKNOWN');
  assert.equal(repo.deposits[0].status,'unknown');
  await assert.rejects(service.createDeposit({ownerUserId:'owner',idempotencyKey:'key-0007',amount:50000}),e=>e.code==='DWIGITAL_DEPOSIT_RECONCILIATION_REQUIRED');
  assert.equal(posts,1);
});

test('rekonsiliasi reference mencocokkan reference dan nominal provider',async()=>{
  const repo=fakeRepository();
  let provider=deposit();
  const checkedReferences=[];
  const {service}=finance({repository:repo,client:{getDeposit:async refId=>{checkedReferences.push(refId);return provider;}}});
  const attempt=await repo.createDepositAttempt({ownerUserId:'owner',idempotencyKey:'key-0008',amount:50000});
  await repo.markDepositUnknown(attempt.id);
  provider=deposit({amount:40000});
  await assert.rejects(service.reconcileUnknown({attemptId:attempt.id,ownerUserId:'owner',input:{providerRefId:'REF-100',reason:'Ditemukan'}}),e=>e.code==='DWIGITAL_DEPOSIT_RECONCILIATION_MISMATCH');
  provider=deposit();
  await assert.rejects(service.reconcileUnknown({attemptId:attempt.id,ownerUserId:'owner',input:{providerRefId:'REF-WRONG',reason:'Ditemukan'}}),e=>e.code==='DWIGITAL_DEPOSIT_RECONCILIATION_MISMATCH');
  assert.deepEqual(checkedReferences,['REF-100','REF-WRONG']);
  assert.equal(repo.reconciliationWrites,0);
  provider=deposit();
  const linked=await service.reconcileUnknown({attemptId:attempt.id,ownerUserId:'owner',input:{providerRefId:'REF-100',reason:'Ditemukan'}});
  assert.equal(repo.reconciliationWrites,1);
  assert.equal(linked.ref_id,'REF-100');
  assert.equal((await repo.findUnresolvedDeposit()),null);
});

test('konfirmasi tidak dibuat memerlukan alasan rekonsiliasi',async()=>{
  const repo=fakeRepository();
  const {service}=finance({repository:repo});
  const attempt=await repo.createDepositAttempt({ownerUserId:'owner',idempotencyKey:'key-0009',amount:50000});
  await repo.markDepositUnknown(attempt.id);
  await assert.rejects(service.reconcileUnknown({attemptId:attempt.id,ownerUserId:'owner',input:{confirmedNotCreated:true,reason:' '}}),e=>e.code==='DWIGITAL_RECONCILIATION_REASON_REQUIRED');
  const resolved=await service.reconcileUnknown({attemptId:attempt.id,ownerUserId:'owner',input:{confirmedNotCreated:true,reason:'Tidak ada pada dashboard'}});
  assert.equal(resolved.status,'not_created');
  assert.equal(resolved.reconciliation_reason,'Tidak ada pada dashboard');
});

test('validasi deposit provider menolak reference atau nilai yang tidak konsisten',async()=>{
  const {service}=finance({client:{getBalance:async()=>({environment:'production',balance:100000}),createDeposit:async()=>deposit({amount:49999})}});
  await assert.rejects(service.createDeposit({ownerUserId:'owner',idempotencyKey:'key-0010',amount:50000}),e=>e.code==='DWIGITAL_DEPOSIT_RESULT_UNKNOWN');
});

test('webhook deposit valid memperbarui status, event duplikat tidak mengulang efek',async()=>{
  const repo=fakeRepository();
  const attempt=await repo.createDepositAttempt({ownerUserId:'owner',idempotencyKey:'key-0011',amount:50000});
  await repo.attachProviderDeposit(attempt.id,deposit());
  const {service}=finance({repository:repo});
  const event={event:'deposit.updated',environment:'production',ref_id:'REF-100',status:'paid',amount:50000};
  assert.deepEqual(await service.processDepositWebhook(event,{eventKey:'a'.repeat(64)}),{accepted:true,duplicate:false,updated:true});
  assert.deepEqual(await service.processDepositWebhook(event,{eventKey:'a'.repeat(64)}),{accepted:true,duplicate:true,updated:false});
  assert.equal(repo.deposits[0].status,'paid');
});

test('webhook menolak environment atau nominal yang tidak cocok dan paid tidak dapat turun',async()=>{
  const repo=fakeRepository();
  const attempt=await repo.createDepositAttempt({ownerUserId:'owner',idempotencyKey:'key-0012',amount:50000});
  await repo.attachProviderDeposit(attempt.id,deposit({status:'paid'}));
  const {service}=finance({repository:repo});
  await assert.rejects(service.processDepositWebhook({event:'deposit.updated',environment:'development',ref_id:'REF-100',status:'paid',amount:50000},{eventKey:'b'.repeat(64)}),e=>e.code==='DWIGITAL_DEPOSIT_WEBHOOK_ENVIRONMENT_INVALID');
  await assert.rejects(service.processDepositWebhook({event:'deposit.updated',environment:'production',ref_id:'REF-100',status:'paid',amount:40000},{eventKey:'c'.repeat(64)}),e=>e.code==='DWIGITAL_DEPOSIT_AMOUNT_MISMATCH');
  const result=await service.processDepositWebhook({event:'deposit.updated',environment:'production',ref_id:'REF-100',status:'expired',amount:50000},{eventKey:'d'.repeat(64)});
  assert.equal(result.updated,false);
  assert.equal(repo.deposits[0].status,'paid');
});
