const API_BASE_URL='https://sprintpedia.id';
const DEFAULT_TIMEOUT_MS=15000;
const ALLOWED_CONTENT_TYPES=new Set([
  'application/json',
  'application/x-www-form-urlencoded'
]);

function providerError(code,message,status=502,cause){
  const error=new Error(message,cause?{cause}:undefined);
  error.code=code;
  error.status=status;
  error.expose=false;
  return error;
}

function positiveInteger(value,name,fallback){
  const number=value===undefined||value===null?fallback:Number(value);
  if(!Number.isSafeInteger(number)||number<1){
    throw providerError('SPRINTPEDIA_CONFIGURATION_INVALID',`${name} tidak valid.`,500);
  }
  return number;
}

function createSprintpediaClient(options={}){
  const secretKey=String(options.secretKey||'').trim();
  const apiKey=String(options.apiKey||'').trim();
  const contentType=String(options.contentType||'').trim().toLowerCase();
  const fetchImpl=options.fetchImpl||global.fetch;
  const timeoutMs=positiveInteger(options.timeoutMs,'timeoutMs',DEFAULT_TIMEOUT_MS);
  const orderRequestVerified=options.orderRequestVerified===true;
  const orderChargeVerified=options.orderChargeVerified===true;
  const orderSubmissionEnabled=options.orderSubmissionEnabled===true&&
    orderRequestVerified&&orderChargeVerified;

  function safeProviderDetails(result){
    const details=[];
    const sensitiveKey=/(?:secret|api.?key|token|password|credential|target|url|email|phone|mobile|order.?id|\bid\b)/i;
    function visit(value,path,depth){
      if(depth>3||details.length>=10||value===null||value===undefined)return;
      if(typeof value==='string'){
        const safe=Array.from(value,character=>{
          const code=character.codePointAt(0);
          return (code<32||code===127)?' ':character;
        }).join('')
          .replaceAll(secretKey,'[REDACTED]').replaceAll(apiKey,'[REDACTED]')
          .replace(/((?:secret|api)[_-]?key\s*[:=]\s*)[^\s,;]+/gi,'$1[REDACTED]')
          .replace(/https?:\/\/[^\s,;]+/gi,'[URL]')
          .replace(/\b\d{6,}\b/g,'[ID]').trim().slice(0,140);
        if(safe)details.push(`${path}=${safe}`);
        return;
      }
      if(typeof value!=='object')return;
      for(const [key,item] of Object.entries(value)){
        if(details.length>=10)break;
        if(sensitiveKey.test(key))continue;
        const nextPath=path?`${path}.${key}`:key;
        if(typeof item==='string'){
          visit(item,nextPath,depth+1);
        }else if(item&&typeof item==='object'){
          if(Array.isArray(item)){
            item.slice(0,3).forEach((entry,index)=>visit(entry,`${nextPath}[${index}]`,depth+1));
          }else visit(item,nextPath,depth+1);
        }else if(typeof item==='number'||typeof item==='boolean'){
          details.push(`${nextPath}=${String(item)}`);
        }
      }
    }
    visit(result,'response',0);
    return details.join('; ').slice(0,500);
  }

  if(!secretKey||!apiKey){
    throw providerError('SPRINTPEDIA_CREDENTIALS_MISSING','Kredensial Sprintpedia belum dikonfigurasi.',503);
  }
  if(!ALLOWED_CONTENT_TYPES.has(contentType)){
    throw providerError(
      'SPRINTPEDIA_REQUEST_FORMAT_UNVERIFIED',
      'Format request Sprintpedia belum diverifikasi dan dikonfigurasi.',
      503
    );
  }
  if(typeof fetchImpl!=='function'){
    throw providerError('SPRINTPEDIA_FETCH_UNAVAILABLE','Runtime tidak menyediakan HTTP fetch.',503);
  }

  async function post(path,params={},allowArray=false){
    const body={secret_key:secretKey,api_key:apiKey,...params};
    const headers={accept:'application/json','content-type':contentType};
    let requestBody;

    if(contentType==='application/json'){
      requestBody=JSON.stringify(body);
    }else{
      const form=new URLSearchParams();
      for(const [key,value] of Object.entries(body)){
        form.set(key,Array.isArray(value)?value.join(','):String(value??''));
      }
      requestBody=form.toString();
    }

    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),timeoutMs);
    let response;
    let result;
    try{
      response=await fetchImpl(`${API_BASE_URL}/api/${path}`,{
        method:'POST',headers,body:requestBody,signal:controller.signal
      });
      try{
        result=await response.json();
      }catch(error){
        if(error?.name==='AbortError')throw error;
        throw providerError('SPRINTPEDIA_INVALID_RESPONSE','Sprintpedia mengembalikan JSON yang tidak valid.',502,error);
      }
    }catch(error){
      if(error?.name==='AbortError'){
        throw providerError('SPRINTPEDIA_TIMEOUT','Request ke Sprintpedia melewati batas waktu.',504,error);
      }
      if(error?.code==='SPRINTPEDIA_INVALID_RESPONSE')throw error;
      throw providerError('SPRINTPEDIA_NETWORK_ERROR','Tidak dapat terhubung ke Sprintpedia API.',502,error);
    }finally{
      clearTimeout(timer);
    }

    if(Array.isArray(result)&&allowArray&&response.ok)return result;
    if(!result||typeof result!=='object'||Array.isArray(result)){
      throw providerError('SPRINTPEDIA_INVALID_RESPONSE','Struktur respons Sprintpedia tidak valid.');
    }
    if(!response.ok||result.status!==true){
      const actionRejected=response.ok&&result.status===false&&['cancel','refill'].includes(path);
      const providerMessage=safeProviderDetails(result)||'';
      const providerReason=providerMessage
        .replace(/^response\.status=false;?\s*/,'')
        .replace(/^response\.data(?:\.[^=]+)?=/,'');
      const error=providerError(
        response.status===429?'SPRINTPEDIA_RATE_LIMITED':actionRejected
          ?`SPRINTPEDIA_${path.toUpperCase()}_REJECTED`:'SPRINTPEDIA_API_ERROR',
        actionRejected
          ?`Provider menolak permintaan ${path}.${providerReason?` Alasan: ${providerReason}`:''}`
          :'Provider menolak permintaan atau mengembalikan kegagalan.',
        response.status===429?429:actionRejected?409:502
      );
      error.providerStatus=Number(response.status)||0;
      error.providerMessage=providerMessage||null;
      error.providerResponseKeys=Object.keys(result).slice(0,12);
      error.providerResultStatus=typeof result.status==='boolean'?String(result.status):null;
      if(actionRejected)error.expose=true;
      throw error;
    }
    return result;
  }

  return Object.freeze({
    async getProfile(){
      const result=await post('profile');
      const data=result.data&&typeof result.data==='object'&&!Array.isArray(result.data)
        ?result.data:result;
      const username=data.username;
      const balance=data.Balance??data.balance;
      if(typeof username!=='string'||!username.trim()||
        balance===null||balance===undefined||String(balance).trim()===''||
        !/^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(String(balance))||
        !Number.isFinite(Number(balance))||Number(balance)<0){
        throw providerError('SPRINTPEDIA_INVALID_RESPONSE','Data profil Sprintpedia tidak valid.');
      }
      return {username:username.trim(),full_name:typeof data.full_name==='string'?data.full_name:null,balance:Number(balance)};
    },
    async listDepositMethods(){
      const result=await post('deposit_method',{},true);
      if(!Array.isArray(result))throw providerError('SPRINTPEDIA_INVALID_RESPONSE','Daftar metode deposit Sprintpedia tidak valid.');
      const parseLimit=value=>{
        if(typeof value==='number')return Number.isSafeInteger(value)&&value>0?value:null;
        const normalized=String(value??'').trim().replace(/[,.](?=\d{3}(?:\D|$))/g,'');
        if(!/^\d+$/.test(normalized))return null;
        const parsed=Number(normalized);
        return Number.isSafeInteger(parsed)&&parsed>0?parsed:null;
      };
      const methods=result.map(item=>{
        const method=String(item?.method??item?.method_id??item?.id??'').trim();
        const name=String(item?.name??item?.method_name??'').trim();
        const min=parseLimit(item?.min??item?.minimum??item?.min_amount);
        const max=parseLimit(item?.max??item?.maximum??item?.max_amount);
        if(!/^\d{1,32}$/.test(method)||!name||name.length>160||min===null||max===null||max<min)return null;
        return {method,name,min,max};
      }).filter(Boolean);
      if(!methods.length)throw providerError('SPRINTPEDIA_INVALID_RESPONSE','Daftar metode deposit Sprintpedia tidak memiliki metode yang valid.');
      return methods;
    },
    async createDeposit({method,amount,phoneNumber}={}){
      const normalizedMethod=String(method??'').trim();
      const normalizedAmount=Number(amount);
      if(!/^\d{1,32}$/.test(normalizedMethod)||!Number.isSafeInteger(normalizedAmount)||normalizedAmount<1){
        throw providerError('SPRINTPEDIA_DEPOSIT_INPUT_INVALID','Metode atau nominal deposit Sprintpedia tidak valid.',400);
      }
      const methods=await this.listDepositMethods();
      const selectedMethod=methods.find(item=>item.method===normalizedMethod);
      if(!selectedMethod)throw providerError('SPRINTPEDIA_DEPOSIT_METHOD_INVALID','Metode deposit Sprintpedia tidak tersedia.',400);
      if(normalizedAmount<selectedMethod.min||normalizedAmount>selectedMethod.max){
        throw providerError('SPRINTPEDIA_DEPOSIT_AMOUNT_INVALID',`Nominal untuk ${selectedMethod.name} harus ${selectedMethod.min.toLocaleString('id-ID')}–${selectedMethod.max.toLocaleString('id-ID')}.`,400);
      }
      const needsPhone=/\bOVO\b|\bDANA\b|E-WALLET|EWALLET/i.test(selectedMethod.name);
      const normalizedPhone=String(phoneNumber??'').trim();
      if(needsPhone&&!/^\+?[0-9][0-9 -]{5,38}$/.test(normalizedPhone)){
        throw providerError('SPRINTPEDIA_DEPOSIT_PHONE_REQUIRED','Nomor pengirim E-Wallet wajib diisi dengan format yang valid.',400);
      }
      const params={method:normalizedMethod,amount:normalizedAmount};
      if(needsPhone){
        params.phone_number=normalizedPhone;
      }
      // Unlike catalog/order API responses, deposit uses a top-level status and payload.
      const result=await post('deposit',params);
      const parseProviderAmount=value=>{
        if(typeof value==='number')return Number.isFinite(value)?value:null;
        let normalized=String(value??'').trim().replace(/^rp\s*/i,'').replace(/\s+/g,'');
        if(!normalized)return null;
        const dot=normalized.lastIndexOf('.');
        const comma=normalized.lastIndexOf(',');
        if(dot>=0&&comma>=0){
          if(comma>dot)normalized=normalized.replace(/\./g,'').replace(',','.');
          else normalized=normalized.replace(/,/g,'');
        }else if(dot>=0||comma>=0){
          const separator=dot>=0?'.':',';
          const pieces=normalized.split(separator);
          if(pieces.length>2)return null;
          if(pieces[1].length===3)normalized=pieces.join('');
          else normalized=pieces.join('.');
        }
        if(!/^-?\d+(?:\.\d+)?$/.test(normalized))return null;
        const parsed=Number(normalized);
        return Number.isFinite(parsed)?parsed:null;
      };
      const depositId=String(result.deposit??'').trim();
      const returnedAmount=parseProviderAmount(result.amount);
      const balance=parseProviderAmount(result.balance);
      const description=typeof result.description==='string'?result.description.trim():'';
      const redirectUrl=typeof result.redirect_url==='string'?result.redirect_url.trim():'';
      if(!/^[A-Za-z0-9._-]{1,128}$/.test(depositId)||!Number.isSafeInteger(returnedAmount)||returnedAmount!==normalizedAmount||
        balance===null||balance<0||description.length>2000||
        (redirectUrl&&redirectUrl.length>2048)){
        const error=providerError('SPRINTPEDIA_INVALID_RESPONSE','Data deposit Sprintpedia tidak valid.');
        error.providerResponseKeys=Object.keys(result).slice(0,12);
        error.providerResponseShape={
          deposit:typeof result.deposit,amount:typeof result.amount,balance:typeof result.balance,
          description:typeof result.description,redirect_url:typeof result.redirect_url,
          amountMatches:Number.isSafeInteger(returnedAmount)&&returnedAmount===normalizedAmount
        };
        throw error;
      }
      let safeRedirectUrl=null;
      if(redirectUrl){
        try{
          const parsed=new URL(redirectUrl);
          if(parsed.protocol!=='https:'||parsed.username||parsed.password)throw new Error('Invalid redirect URL');
          safeRedirectUrl=parsed.toString();
        }catch(error){
          throw providerError('SPRINTPEDIA_INVALID_RESPONSE','URL pembayaran Sprintpedia tidak valid.',502,error);
        }
      }
      return {
        depositId,method:normalizedMethod,paymentMethod:selectedMethod.name,amount:returnedAmount,balance,
        status:'PENDING',
        description:description||'Instruksi pembayaran belum disertakan oleh API. Buka detail deposit di akun Sprintpedia untuk melanjutkan pembayaran.',
        redirectUrl:safeRedirectUrl
      };
    },
    async listServices(){
      const result=await post('services');
      if(!Array.isArray(result.data)){
        throw providerError('SPRINTPEDIA_INVALID_RESPONSE','Daftar layanan Sprintpedia tidak valid.');
      }
      return result.data;
    },
    async getStatuses(ids){
      const normalized=Array.isArray(ids)?ids.map(String):[String(ids||'')];
      if(!normalized.length||normalized.length>100||normalized.some(id=>!/^\d+$/.test(id))){
        throw providerError('SPRINTPEDIA_ORDER_IDS_INVALID','ID pesanan Sprintpedia tidak valid.',400);
      }
      return post('status',{id:normalized.join(',')});
    },
    orderSubmissionEnabled,
    async getRefillStatus(id){return post('refill_status',{id:String(id)});},
    async requestRefill(id){
      const orderId=String(id||'');
      if(!/^\d+$/.test(orderId))throw providerError('SPRINTPEDIA_ORDER_IDS_INVALID','ID pesanan Sprintpedia tidak valid.',400);
      return post('refill',{id:orderId});
    },
    async requestCancel(id){
      const orderId=String(id||'');
      if(!/^\d+$/.test(orderId))throw providerError('SPRINTPEDIA_ORDER_IDS_INVALID','ID pesanan Sprintpedia tidak valid.',400);
      return post('cancel',{id:orderId});
    },
    async createOrder(params={}){
      if(!orderRequestVerified){
        throw providerError('SPRINTPEDIA_ORDER_REQUEST_UNVERIFIED','Kontrak request order Sprintpedia belum diverifikasi.',503);
      }
      if(!orderSubmissionEnabled){
        throw providerError('SPRINTPEDIA_ORDER_SUBMISSION_DISABLED','Pengiriman order Sprintpedia sedang dinonaktifkan.',503);
      }
      const type=String(params.provider_type||params.type||
        (Object.prototype.hasOwnProperty.call(params,'custom_comments')?'custom_comments':'primary'));
      if(!['primary','custom_comments'].includes(type)){
        throw providerError('SPRINTPEDIA_SERVICE_TYPE_UNSUPPORTED','Tipe layanan order Sprintpedia tidak didukung.',400);
      }
      const service=String(params.service||'');
      const target=String(params.target||'');
      const quantity=Number(params.quantity);
      if(!/^\d+$/.test(service)||!target.trim()||!Number.isSafeInteger(quantity)||quantity<1){
        throw providerError('SPRINTPEDIA_ORDER_INPUT_INVALID','Parameter order Sprintpedia tidak valid.',400);
      }
      const orderParams={service,target,quantity};
      if(type==='custom_comments'){
        if(typeof params.custom_comments!=='string'||!params.custom_comments.trim()){
          throw providerError('SPRINTPEDIA_ORDER_INPUT_INVALID','Komentar custom wajib tersedia.',400);
        }
        orderParams.custom_comments=params.custom_comments;
      }
      if(params.custom_link!==undefined&&params.custom_link!==null&&String(params.custom_link)!==''){
        orderParams.custom_link=String(params.custom_link);
      }
      let result;
      try{
        result=await post('order',orderParams);
      }catch(error){
        if(['SPRINTPEDIA_TIMEOUT','SPRINTPEDIA_NETWORK_ERROR','SPRINTPEDIA_INVALID_RESPONSE'].includes(error?.code)||
          Number(error?.providerStatus)>=500){
          error.submissionUnknown=true;
        }
        throw error;
      }
      const data=result.data;
      if(!data||typeof data!=='object'||Array.isArray(data)||
        !/^\d+$/.test(String(data.id??''))||
        !/^[0-9]+(?:\.[0-9]+)?$/.test(String(data.price??''))){
        const error=providerError('SPRINTPEDIA_ORDER_RESULT_UNKNOWN','Respons order Sprintpedia tidak dapat dipastikan.');
        error.submissionUnknown=true;
        throw error;
      }
      // Preserve provider charge verbatim. The API contract does not define whether
      // data.price is a charge snapshot or its rounding/fee semantics.
      return {supplierOrderId:String(data.id),supplierChargeRaw:String(data.price)};
    }
  });
}

module.exports={API_BASE_URL,createSprintpediaClient,providerError};
