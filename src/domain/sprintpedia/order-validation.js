function orderError(code,message,status=400){
  const error=new Error(message);
  error.code=code;
  error.status=status;
  error.expose=true;
  return error;
}

function cleanText(value,name,maxLength){
  if(typeof value!=='string')throw orderError('SPRINTPEDIA_ORDER_INPUT_INVALID',`${name} wajib diisi.`);
  const hasControlCharacter=Array.from(value).some(character=>{
    const code=character.codePointAt(0);
    return (code<32&&code!==9&&code!==10&&code!==13)||code===127;
  });
  if(value.length>maxLength||hasControlCharacter){
    throw orderError('SPRINTPEDIA_ORDER_INPUT_INVALID',`${name} tidak valid.`);
  }
  return value;
}

function validateOrderInput(service,input={}){
  if(!service||service.is_active===false||service.source_active===false||service.display_active===false){
    throw orderError('SPRINTPEDIA_SERVICE_UNAVAILABLE','Layanan Sprintpedia tidak tersedia.',409);
  }
  const serviceId=String(service.service_id||service.serviceId||'');
  if(!/^\d+$/.test(serviceId))throw orderError('SPRINTPEDIA_SERVICE_ID_INVALID','ID layanan Sprintpedia tidak valid.');
  const type=String(service.provider_type||service.type||'');
  if(!['primary','custom_comments'].includes(type)){
    throw orderError('SPRINTPEDIA_SERVICE_TYPE_UNSUPPORTED','Tipe layanan Sprintpedia belum didukung.',409);
  }
  const target=cleanText(String(input.target??''),'Target',2048);
  if(!target.trim())throw orderError('SPRINTPEDIA_TARGET_REQUIRED','Target wajib diisi.');
  const quantity=Number(input.quantity);
  const minimum=Number(service.minimum_quantity??service.min);
  const maximum=Number(service.maximum_quantity??service.max);
  if(!Number.isSafeInteger(quantity)||!Number.isSafeInteger(minimum)||!Number.isSafeInteger(maximum)||
    minimum<1||maximum<minimum||quantity<minimum||quantity>maximum){
    throw orderError('SPRINTPEDIA_QUANTITY_INVALID',`Quantity harus berupa bilangan bulat antara ${minimum} dan ${maximum}.`);
  }
  const params={service:serviceId,target,quantity};
  if(type==='custom_comments'){
    const comments=cleanText(String(input.customComments??''),'Daftar komentar',20000);
    if(!comments.trim()||!comments.split(/\r?\n/).some(line=>line.trim())){
      throw orderError('SPRINTPEDIA_COMMENTS_REQUIRED','Daftar komentar wajib diisi.');
    }
    params.custom_comments=comments;
  }
  if(input.customLink!==undefined&&input.customLink!==null&&String(input.customLink)!==''){
    params.custom_link=cleanText(String(input.customLink),'Custom link',2048);
  }
  return params;
}

module.exports={validateOrderInput};
