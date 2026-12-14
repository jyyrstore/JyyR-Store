const {loadEnv}=require('../../config/env');
const {encrypt,decrypt}=require('../../utils/crypto');
const {createDwigitalClient}=require('./dwigital.service');
const defaultRepository=require('../../repositories/dwigital-finance.repository');

const DEPOSIT_STATUSES=new Set(['pending','paid','expired','failed','rejected']);

function financeError(code,message,status=400){
  return Object.assign(new Error(message),{code,status,expose:status<500});
}

function validObject(value){return Boolean(value&&typeof value==='object'&&!Array.isArray(value));}

function normalizeProviderDeposit(data,expectedAmount,expectedRef){
  const refId=String(data?.ref_id??'').trim();
  const status=String(data?.status??'').trim().toLowerCase();
  const amount=Number(data?.amount);
  const bonus=Number(data?.bonus_amount??0);
  const fee=Number(data?.fee_customer??0);
  const total=Number(data?.total_amount);
  const checkout=String(data?.checkout_url??'').trim();
  const qr=String(data?.qr_string??'').trim();
  const expiry=data?.expires_at??null;

  if(!/^[A-Za-z0-9._-]{1,128}$/.test(refId)||
    !DEPOSIT_STATUSES.has(status)||
    !Number.isSafeInteger(amount)||amount<=0||
    !Number.isSafeInteger(bonus)||bonus<0||
    !Number.isSafeInteger(fee)||fee<0||
    !Number.isSafeInteger(total)||total!==amount+fee||
    (expectedAmount!==undefined&&amount!==expectedAmount)||
    (expectedRef&&refId!==expectedRef)||
    (checkout&&(!/^https:\/\//i.test(checkout)||checkout.length>2048))||
    (qr.length>10000)||
    (expiry&&Number.isNaN(Date.parse(expiry)))){
    throw financeError('DWIGITAL_DEPOSIT_DATA_INVALID','Data deposit Dwigital tidak valid.',502);
  }

  if(checkout){
    let url;
    try{url=new URL(checkout);}catch{throw financeError('DWIGITAL_DEPOSIT_DATA_INVALID','URL checkout Dwigital tidak valid.',502);}
    if(url.protocol!=='https:'||url.username||url.password){
      throw financeError('DWIGITAL_DEPOSIT_DATA_INVALID','URL checkout Dwigital tidak valid.',502);
    }
  }

  return {
    ref_id:refId,status,amount,bonus_amount:bonus,fee_customer:fee,
    total_amount:total,checkout_url:checkout||null,qr_string:qr||null,
    expires_at:expiry
  };
}

function createDwigitalFinanceService(dependencies={}){
  const env=dependencies.env||loadEnv();
  const repository=dependencies.repository||defaultRepository;
  const clientFactory=dependencies.clientFactory||(()=>createDwigitalClient({
    apiKey:env.DWIGITAL_API_KEY,
    baseUrl:env.DWIGITAL_API_BASE_URL
  }));
  const encryptionKey=String(env.ENCRYPTION_KEY||'');

  function client(){
    try{return clientFactory();}
    catch(error){throw financeError(error.code||'DWIGITAL_UNAVAILABLE',error.message,error.status||503);}
  }

  function prepareProviderData(data,amount,refId){
    const normalized=normalizeProviderDeposit(data,amount,refId);
    if(Buffer.from(encryptionKey,'base64').length!==32){
      throw financeError('DWIGITAL_ENCRYPTION_NOT_CONFIGURED','ENCRYPTION_KEY harus berupa Base64 32-byte.',503);
    }
    return {
      ...normalized,
      checkout_url_encrypted:normalized.checkout_url?encrypt(normalized.checkout_url,encryptionKey):null,
      qr_string_encrypted:normalized.qr_string?encrypt(normalized.qr_string,encryptionKey):null
    };
  }

  function presentDeposit(row){
    if(!row)return row;
    const safeRow={...row};
    const checkoutEncrypted=safeRow.checkout_url_encrypted;
    const qrEncrypted=safeRow.qr_string_encrypted;
    delete safeRow.owner_user_id;
    delete safeRow.idempotency_key;
    delete safeRow.checkout_url_encrypted;
    delete safeRow.qr_string_encrypted;
    delete safeRow.reconciliation_actor_id;
    let checkoutUrl=row.checkout_url||null;
    let qrString=row.qr_string||null;
    if(!checkoutUrl&&checkoutEncrypted){
      try{checkoutUrl=decrypt(checkoutEncrypted,encryptionKey);}catch{checkoutUrl=null;}
    }
    if(!qrString&&qrEncrypted){
      try{qrString=decrypt(qrEncrypted,encryptionKey);}catch{qrString=null;}
    }
    return {...safeRow,checkout_url:checkoutUrl,qr_string:qrString};
  }

  async function getDashboard(){
    const [deposits,unresolved]=await Promise.all([
      repository.listRecentDeposits(),
      repository.findUnresolvedDeposit()
    ]);
    let balance=null,balanceError=null,refreshedAt=new Date().toISOString();
    try{
      balance=await client().getBalance();
      if(!validObject(balance))throw financeError('DWIGITAL_BALANCE_INVALID','Respons saldo Dwigital tidak valid.',502);
    }catch(error){balanceError=error.code||'DWIGITAL_BALANCE_UNAVAILABLE';}
    return {
      balance,
      environment:balance?.environment||'unavailable',
      refreshedAt,
      balanceError,
      unresolved:presentDeposit(unresolved),
      deposits:deposits.map(presentDeposit)
    };
  }

  async function createDeposit({ownerUserId,idempotencyKey,amount}={}){
    if(!Number.isSafeInteger(amount)||amount<10000||amount>2000000){
      throw financeError('DWIGITAL_DEPOSIT_AMOUNT_INVALID','Nominal deposit harus bilangan bulat Rp10.000–Rp2.000.000.');
    }
    const owner=String(ownerUserId||'').trim();
    const key=String(idempotencyKey||'').trim();
    if(!owner||!/^[A-Za-z0-9_-]{8,160}$/.test(key)){
      throw financeError('DWIGITAL_DEPOSIT_INPUT_INVALID','Data deposit tidak valid.');
    }
    if(Buffer.from(encryptionKey,'base64').length!==32){
      throw financeError('DWIGITAL_ENCRYPTION_NOT_CONFIGURED','ENCRYPTION_KEY harus berupa Base64 32-byte.',503);
    }
    const provider=client();
    if(typeof provider.getBalance!=='function'||typeof provider.createDeposit!=='function'){
      throw financeError('DWIGITAL_CLIENT_INVALID','Layanan keuangan Dwigital tidak tersedia.',503);
    }

    const attempt=await repository.createDepositAttempt({ownerUserId:owner,idempotencyKey:key,amount});
    if(attempt.duplicate)return {deposit:presentDeposit(attempt),duplicate:true};

    let balance;
    try{balance=await provider.getBalance();}
    catch(error){
      await repository.markDepositFailed(attempt.id);
      throw error;
    }
    if(!validObject(balance)||typeof balance.balance!=='number'||
      !Number.isSafeInteger(balance.balance)||balance.balance<0){
      await repository.markDepositFailed(attempt.id);
      throw financeError('DWIGITAL_BALANCE_INVALID','Respons saldo Dwigital tidak valid.',502);
    }
    if(String(balance.environment||'').toLowerCase()!=='production'){
      await repository.markDepositFailed(attempt.id);
      throw financeError('DWIGITAL_LIVE_DEPOSIT_UNAVAILABLE','Deposit hanya dapat dibuat saat akun Dwigital terhubung ke environment Production.',503);
    }

    let providerDeposit;
    try{
      providerDeposit=await provider.createDeposit({amount});
      const normalized=prepareProviderData(providerDeposit,amount);
      const saved=await repository.attachProviderDeposit(attempt.id,normalized);
      return {deposit:presentDeposit(saved),duplicate:false};
    }catch(error){
      if(error?.permanentRejection===true){
        await repository.markDepositFailed(attempt.id);
        throw financeError(error.code||'DWIGITAL_DEPOSIT_REJECTED',error.message||'Dwigital menolak deposit.',error.status||502);
      }
      const marked=await repository.markDepositUnknown(attempt.id).catch(()=>null);
      if(!marked){
        const persisted=await repository.findDepositById(attempt.id).catch(()=>null);
        if(persisted?.ref_id&&DEPOSIT_STATUSES.has(persisted.status)){
          return {deposit:presentDeposit(persisted),duplicate:false};
        }
      }
      throw financeError('DWIGITAL_DEPOSIT_RESULT_UNKNOWN','Hasil permintaan deposit belum diketahui. Rekonsiliasi reference di akun Dwigital sebelum mencoba top up lagi.',503);
    }
  }

  async function refreshDeposit({depositId}={}){
    const current=await repository.findDepositById(depositId);
    if(!current)throw financeError('DWIGITAL_DEPOSIT_NOT_FOUND','Deposit tidak ditemukan.',404);
    if(!current.ref_id)throw financeError('DWIGITAL_DEPOSIT_REFERENCE_MISSING','Deposit belum memiliki reference provider.',409);
    const data=await client().getDeposit(current.ref_id);
    const normalized=prepareProviderData(data,Number(current.amount),current.ref_id);
    const result=await repository.applyDepositStatus({refId:current.ref_id,status:normalized.status,providerData:normalized});
    return presentDeposit(result.deposit||current);
  }

  async function reconcileUnknown({attemptId,ownerUserId,input={}}={}){
    const attempt=await repository.findDepositById(attemptId);
    if(!attempt||!['unknown','creating'].includes(attempt.status)){
      throw financeError('DWIGITAL_DEPOSIT_NOT_RECONCILABLE','Deposit tidak memerlukan rekonsiliasi.',409);
    }
    const reason=String(input.reason||'').trim();
    if(reason.length<5||reason.length>500){
      throw financeError('DWIGITAL_RECONCILIATION_REASON_REQUIRED','Alasan rekonsiliasi wajib diisi (5–500 karakter).');
    }
    const providerRefId=String(input.providerRefId||'').trim();
    if(providerRefId){
      const data=await client().getDeposit(providerRefId);
      let normalized;
      try{normalized=prepareProviderData(data,Number(attempt.amount),providerRefId);}
      catch{throw financeError('DWIGITAL_DEPOSIT_RECONCILIATION_MISMATCH','Reference atau nominal deposit Dwigital tidak cocok.',409);}
      return presentDeposit(await repository.resolveUnknownDeposit({
        attemptId,ownerUserId,providerRefId,reason,confirmedNotCreated:false,
        providerData:normalized
      }));
    }
    if(input.confirmedNotCreated!==true){
      throw financeError('DWIGITAL_RECONCILIATION_INPUT_INVALID','Masukkan reference deposit atau konfirmasi bahwa deposit tidak dibuat.');
    }
    return presentDeposit(await repository.resolveUnknownDeposit({
      attemptId,ownerUserId,reason,confirmedNotCreated:true
    }));
  }

  async function processDepositWebhook(event,{eventKey}={}){
    if(!validObject(event)||String(event.event||'').trim().toLowerCase()!=='deposit.updated'){
      throw financeError('DWIGITAL_DEPOSIT_WEBHOOK_INVALID','Event webhook deposit Dwigital tidak valid.');
    }
    const data=validObject(event.data)?event.data:event;
    const environment=String(data.environment??event.environment??'').trim().toLowerCase();
    if(environment!=='production'){
      throw financeError('DWIGITAL_DEPOSIT_WEBHOOK_ENVIRONMENT_INVALID','Webhook deposit bukan dari environment Production.',409);
    }
    const refId=String(data.ref_id??'').trim();
    const status=String(data.status??'').trim().toLowerCase();
    const amount=Number(data.amount);
    if(!/^[A-Za-z0-9._-]{1,128}$/.test(refId)||
      !DEPOSIT_STATUSES.has(status)||
      !Number.isSafeInteger(amount)||amount<10000||amount>2000000||
      !/^[0-9a-f]{64}$/.test(String(eventKey||''))){
      throw financeError('DWIGITAL_DEPOSIT_WEBHOOK_INVALID','Data webhook deposit Dwigital tidak valid.');
    }
    const result=await repository.applyDepositStatus({
      refId,status,eventKey,
      providerData:{
        ref_id:refId,status,amount,
        bonus_amount:Number.isSafeInteger(Number(data.bonus_amount))?Number(data.bonus_amount):undefined,
        fee_customer:Number.isSafeInteger(Number(data.fee_customer))?Number(data.fee_customer):undefined,
        total_amount:Number.isSafeInteger(Number(data.total_amount))?Number(data.total_amount):undefined,
        checkout_url_encrypted:null,qr_string_encrypted:null,
        expires_at:data.expires_at||null,environment
      }
    });
    return {accepted:true,duplicate:Boolean(result.duplicate),updated:Boolean(result.updated)};
  }

  return Object.freeze({getDashboard,createDeposit,refreshDeposit,reconcileUnknown,processDepositWebhook});
}

module.exports={createDwigitalFinanceService,normalizeProviderDeposit};
