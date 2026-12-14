const {query,withTransaction}=require('../config/database');

function repositoryError(code,message,status=409){
  return Object.assign(new Error(message),{code,status,expose:status<500});
}

function providerValues(data={}){
  return [
    data.ref_id,data.amount,data.bonus_amount||0,data.fee_customer||0,
    data.total_amount,data.status,data.checkout_url_encrypted||null,
    data.qr_string_encrypted||null,data.expires_at||null,
    data.environment||'production'
  ];
}

async function createDepositAttempt({ownerUserId,idempotencyKey,amount}){
  return withTransaction(async client=>{
    await client.query("select pg_advisory_xact_lock(hashtextextended('dwigital-account-deposit-create',0))");
    const existing=(await client.query(
      'select * from public.dwigital_account_deposits where idempotency_key=$1 for update',
      [idempotencyKey]
    )).rows[0];
    if(existing){
      if(existing.owner_user_id!==ownerUserId||Number(existing.amount)!==amount){
        throw repositoryError('DWIGITAL_DEPOSIT_IDEMPOTENCY_CONFLICT','Kunci idempotensi sudah digunakan untuk data deposit lain.');
      }
      return {...existing,duplicate:true};
    }
    const unresolved=(await client.query(
      "select id from public.dwigital_account_deposits where status in ('creating','unknown') limit 1 for update"
    )).rows[0];
    if(unresolved){
      throw repositoryError('DWIGITAL_DEPOSIT_RECONCILIATION_REQUIRED','Selesaikan rekonsiliasi deposit yang belum diketahui sebelum top up baru.');
    }
    const inserted=await client.query(
      `insert into public.dwigital_account_deposits(owner_user_id,idempotency_key,amount,status)
       values($1,$2,$3,'creating') returning *`,
      [ownerUserId,idempotencyKey,amount]
    );
    return inserted.rows[0];
  });
}

async function attachProviderDeposit(attemptId,data){
  const values=providerValues(data);
  const result=await query(
    `update public.dwigital_account_deposits set ref_id=$2,amount=$3,bonus_amount=$4,
      fee_customer=$5,total_amount=$6,status=$7,checkout_url_encrypted=$8,
      qr_string_encrypted=$9,expires_at=$10,provider_environment=$11,updated_at=now()
     where id=$1 and status in ('creating','unknown') returning *`,
    [attemptId,...values]
  );
  if(!result.rowCount)throw repositoryError('DWIGITAL_DEPOSIT_STATE_CONFLICT','Status deposit lokal berubah sebelum hasil Dwigital tersimpan.');
  return result.rows[0];
}

async function markDepositUnknown(attemptId){
  const result=await query(
    "update public.dwigital_account_deposits set status='unknown',updated_at=now() where id=$1 and status in ('creating','unknown') returning *",
    [attemptId]
  );
  if(!result.rowCount)throw repositoryError('DWIGITAL_DEPOSIT_STATE_CONFLICT','Deposit tidak dapat ditandai untuk rekonsiliasi.');
  return result.rows[0];
}

async function markDepositFailed(attemptId){
  const result=await query(
    "update public.dwigital_account_deposits set status='failed',updated_at=now() where id=$1 and status in ('creating','unknown') returning *",
    [attemptId]
  );
  return result.rows[0]||null;
}

async function applyDepositStatus({refId,status,eventKey,providerData}={}){
  return withTransaction(async client=>{
    if(eventKey){
      const event=await client.query(
        'insert into public.dwigital_deposit_webhook_events(event_key) values($1) on conflict do nothing returning event_key',
        [eventKey]
      );
      if(!event.rowCount)return {duplicate:true,updated:false,deposit:null};
    }
    const current=(await client.query(
      'select * from public.dwigital_account_deposits where ref_id=$1 for update',[refId]
    )).rows[0];
    if(!current)return {duplicate:false,updated:false,deposit:null};
    if(Number(current.amount)!==Number(providerData?.amount)){
      throw repositoryError('DWIGITAL_DEPOSIT_AMOUNT_MISMATCH','Nominal event Dwigital tidak cocok dengan ledger.',409);
    }
    if(current.status==='paid'&&status!=='paid')return {duplicate:false,updated:false,deposit:current};
    const result=await client.query(
      `update public.dwigital_account_deposits set bonus_amount=coalesce($2,bonus_amount),
        fee_customer=coalesce($3,fee_customer),total_amount=coalesce($4,total_amount),
        status=$5,checkout_url_encrypted=coalesce($6,checkout_url_encrypted),
        qr_string_encrypted=coalesce($7,qr_string_encrypted),expires_at=coalesce($8,expires_at),
        provider_environment=$9,updated_at=now() where id=$1 returning *`,
      [current.id,providerData.bonus_amount,providerData.fee_customer,providerData.total_amount,
        status,providerData.checkout_url_encrypted||null,providerData.qr_string_encrypted||null,
        providerData.expires_at||null,providerData.environment||'production']
    );
    return {duplicate:false,updated:result.rows[0].status!==current.status,deposit:result.rows[0]};
  });
}

async function findUnresolvedDeposit(){
  return (await query(
    "select * from public.dwigital_account_deposits where status in ('creating','unknown') order by created_at asc limit 1"
  )).rows[0]||null;
}

async function findDepositById(id){
  return (await query('select * from public.dwigital_account_deposits where id=$1',[id])).rows[0]||null;
}

async function listRecentDeposits(limit=50){
  return (await query(
    'select * from public.dwigital_account_deposits order by created_at desc limit $1',[Math.min(Math.max(Number(limit)||50,1),100)]
  )).rows;
}

async function resolveUnknownDeposit({attemptId,ownerUserId,providerRefId,reason,confirmedNotCreated,providerData}={}){
  return withTransaction(async client=>{
    const row=(await client.query(
      "select * from public.dwigital_account_deposits where id=$1 and status in ('unknown','creating') for update",
      [attemptId]
    )).rows[0];
    if(!row)throw repositoryError('DWIGITAL_DEPOSIT_NOT_RECONCILABLE','Deposit tidak memerlukan rekonsiliasi.',409);
    if(confirmedNotCreated===true){
      const result=await client.query(
        `update public.dwigital_account_deposits set status='not_created',reconciliation_actor_id=$2,
          reconciliation_reason=$3,reconciled_at=now(),updated_at=now() where id=$1 returning *`,
        [attemptId,ownerUserId,reason]
      );
      return result.rows[0];
    }
    if(!providerData||providerData.ref_id!==providerRefId||Number(providerData.amount)!==Number(row.amount)){
      throw repositoryError('DWIGITAL_DEPOSIT_RECONCILIATION_MISMATCH','Reference atau nominal deposit tidak cocok.',409);
    }
    const values=providerValues(providerData);
    const result=await client.query(
      `update public.dwigital_account_deposits set ref_id=$2,bonus_amount=$3,fee_customer=$4,
        total_amount=$5,status=$6,checkout_url_encrypted=$7,qr_string_encrypted=$8,
        expires_at=$9,provider_environment=$10,reconciliation_actor_id=$11,
        reconciliation_reason=$12,reconciled_at=now(),updated_at=now()
       where id=$1 returning *`,
      [attemptId,providerRefId,values[2],values[3],values[4],values[5],values[6],values[7],values[8],values[9],ownerUserId,reason]
    );
    return result.rows[0];
  });
}

module.exports={
  createDepositAttempt,attachProviderDeposit,markDepositUnknown,markDepositFailed,
  applyDepositStatus,findUnresolvedDeposit,findDepositById,listRecentDeposits,
  resolveUnknownDeposit
};
