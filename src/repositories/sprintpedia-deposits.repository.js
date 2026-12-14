const {query,db}=require('../config/database');

async function recordProviderDeposit(input,client){
  const connection=client||db();
  const result=await connection.query(
    `insert into sprintpedia_provider_deposits(
       owner_user_id,provider_deposit_id,payment_method,amount,credited_balance,
       transaction_status,description,invoice_url
     ) values($1,$2,$3,$4,$5,$6,$7,$8)
     on conflict(provider_deposit_id) do update set provider_deposit_id=excluded.provider_deposit_id
     returning *`,
    [input.ownerUserId,input.providerDepositId,input.paymentMethod,input.amount,input.creditedBalance,
      input.transactionStatus||'PENDING',input.description||null,input.invoiceUrl||null]
  );
  return result.rows[0];
}

async function listRecentProviderDeposits(limit=100){
  const safeLimit=Math.min(200,Math.max(1,Number(limit)||100));
  await query(
    `update sprintpedia_provider_deposits set transaction_status='EXPIRED'
     where transaction_status='PENDING' and created_at<=now()-interval '1 hour'`
  );
  return (await query(
    `select id,provider_deposit_id,payment_method,amount,credited_balance,transaction_status,
            description,invoice_url,created_at,created_at+interval '1 hour' as expires_at
     from sprintpedia_provider_deposits
     order by created_at desc
     limit $1`,[safeLimit]
  )).rows;
}

async function cancelLocalProviderDeposit(id){
  await query(
    `update sprintpedia_provider_deposits set transaction_status='EXPIRED'
     where id=$1 and transaction_status='PENDING' and created_at<=now()-interval '1 hour'`,[id]
  );
  const canceled=await query(
    `update sprintpedia_provider_deposits set transaction_status='CANCELED'
     where id=$1 and transaction_status='PENDING' and created_at>now()-interval '1 hour' returning *`,[id]
  );
  if(canceled.rowCount)return canceled.rows[0];
  const existing=(await query('select * from sprintpedia_provider_deposits where id=$1',[id])).rows[0];
  if(!existing)throw Object.assign(new Error('Deposit tidak ditemukan.'),{code:'SPRINTPEDIA_DEPOSIT_NOT_FOUND',status:404,expose:true});
  if(existing.transaction_status==='CANCELED')return existing;
  if(existing.transaction_status==='EXPIRED')return existing;
  throw Object.assign(new Error('Hanya deposit berstatus PENDING yang dapat dibatalkan di riwayat lokal.'),{code:'SPRINTPEDIA_DEPOSIT_NOT_PENDING',status:409,expose:true});
}

module.exports={recordProviderDeposit,listRecentProviderDeposits,cancelLocalProviderDeposit};
