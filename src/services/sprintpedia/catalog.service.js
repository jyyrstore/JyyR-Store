const PLATFORM_KEYS=Object.freeze([
  'tiktok','instagram','facebook','youtube','spotify','telegram','shopee','whatsapp',
  'google','kick','roblox',
  'twitch','x','website'
]);
const SPRINTPEDIA_PRICE_UNIT='per_1000';
const sprintpediaGroupCollator=new Intl.Collator('id',{sensitivity:'base',numeric:true});
const SUPPLIER_PRICE_UNIT_LABELS=Object.freeze({per_1000:'K'});
const {formatIDR}=require('../../utils/currency');

function classifySprintpediaProviderCategory(providerCategory){
  const category=String(providerCategory||'').trim();
  if(!category)return 'unclassified';
  return /\bindonesia\b/i.test(category)?'indonesia':'non_indonesia';
}

function normalizeGroupName(value){
  return String(value||'').normalize('NFC').replace(/\s+/g,' ').trim();
}

function sortSprintpediaDisplayGroups(groups){
  const classificationRank={indonesia:0,non_indonesia:1,unclassified:2};
  return [...groups].sort((left,right)=>{
    const leftClass=classificationRank[classifySprintpediaProviderCategory(left.provider_category)];
    const rightClass=classificationRank[classifySprintpediaProviderCategory(right.provider_category)];
    if(leftClass!==rightClass)return leftClass-rightClass;
    const categoryOrder=sprintpediaGroupCollator.compare(
      normalizeGroupName(left.provider_category),
      normalizeGroupName(right.provider_category)
    );
    if(categoryOrder)return categoryOrder;
    const leftKey=String(left.category_key||'');
    const rightKey=String(right.category_key||'');
    return leftKey<rightKey?-1:leftKey>rightKey?1:0;
  });
}

function supplierPriceValue(service){
  const value=String(service?.supplier_price??'').trim();
  if(!/^\d+$/.test(value))return null;
  const unit=String(service?.supplier_price_unit||'').trim().toLowerCase();
  const match=/^per_(\d+)$/.exec(unit);
  if(!match)return null;
  try{
    const quantity=BigInt(match[1]);
    if(quantity<1n)return null;
    return {amount:BigInt(value),quantity};
  }catch{return null;}
}

function formatSupplierPriceUnit(unit){
  const normalized=String(unit||'').trim().toLowerCase();
  return SUPPLIER_PRICE_UNIT_LABELS[normalized]||null;
}

function formatSprintpediaServiceLabel(service){
  const serviceId=String(service?.service_id??'').trim()||'ID tidak tersedia';
  const name=String(service?.provider_name||'').trim()||'Nama layanan tidak tersedia';
  const rawPrice=service?.supplier_price;
  const price=rawPrice===null||rawPrice===undefined||rawPrice===''?Number.NaN:Number(rawPrice);
  const unit=formatSupplierPriceUnit(service?.supplier_price_unit);
  const priceLabel=Number.isSafeInteger(price)&&price>=0&&unit
    ?`( ${formatIDR(price).replace(/\u00a0/g,' ').trim()}/${unit} )`
    :' ( Harga/unit tidak tersedia )';
  return `${serviceId} - ${name} - ${priceLabel.trimStart()}`;
}

function sortSprintpediaServicesByPrice(services){
  return [...services].sort((left,right)=>{
    const leftPrice=supplierPriceValue(left);
    const rightPrice=supplierPriceValue(right);
    if(leftPrice===null&&rightPrice!==null)return 1;
    if(leftPrice!==null&&rightPrice===null)return -1;
    if(leftPrice!==null&&rightPrice!==null){
      const leftNormalized=leftPrice.amount*rightPrice.quantity;
      const rightNormalized=rightPrice.amount*leftPrice.quantity;
      if(leftNormalized!==rightNormalized)return leftNormalized<rightNormalized?-1:1;
    }
    const leftOrder=left?.provider_sort_order===null||left?.provider_sort_order===undefined||left?.provider_sort_order===''?
      Number.NaN:Number(left.provider_sort_order);
    const rightOrder=right?.provider_sort_order===null||right?.provider_sort_order===undefined||right?.provider_sort_order===''?
      Number.NaN:Number(right.provider_sort_order);
    const safeLeft=Number.isSafeInteger(leftOrder)&&leftOrder>=0?leftOrder:Number.MAX_SAFE_INTEGER;
    const safeRight=Number.isSafeInteger(rightOrder)&&rightOrder>=0?rightOrder:Number.MAX_SAFE_INTEGER;
    if(safeLeft!==safeRight)return safeLeft-safeRight;
    const leftId=String(left?.service_id||'');
    const rightId=String(right?.service_id||'');
    return leftId<rightId?-1:leftId>rightId?1:0;
  });
}

function catalogError(code,message,status=502){
  const error=new Error(message);
  error.code=code;
  error.status=status;
  error.expose=false;
  return error;
}

function text(value,name,max=500){
  if(typeof value!=='string'&&typeof value!=='number'){
    throw catalogError('SPRINTPEDIA_INVALID_SERVICE',`${name} layanan Sprintpedia tidak valid.`);
  }
  const result=String(value).trim();
  if(!result||result.length>max||Array.from(result).some(character=>{
    const code=character.codePointAt(0);
    return code<32&&![9,10,13].includes(code)||code===127;
  })){
    throw catalogError('SPRINTPEDIA_INVALID_SERVICE',`${name} layanan Sprintpedia tidak valid.`);
  }
  return result;
}

function integer(value,name,{minimum=0,required=false}={}){
  if((value===undefined||value===null||value==='')&&!required)return null;
  const result=Number(value);
  if(!Number.isSafeInteger(result)||result<minimum){
    throw catalogError('SPRINTPEDIA_INVALID_SERVICE',`${name} layanan Sprintpedia tidak valid.`);
  }
  return result;
}

function bool(value,name){
  if(typeof value!=='boolean')throw catalogError('SPRINTPEDIA_INVALID_SERVICE',`${name} layanan Sprintpedia tidak valid.`);
  return value;
}

function descriptionRefill(description){
  const lines=String(description||'').replace(/<br\s*\/?>/gi,'\n');
  const value=lines.match(/(?:^|\n)\s*refill\s*:\s*([^\r\n]*)/i)?.[1]?.trim();
  if(value===undefined)return null;
  if(/^(?:tidak|no|false|0|n\/?a|none|tanpa refill|-)$/i.test(value)){
    return {eligible:false,days:null};
  }
  const numberMatch=/^(\d+)\s*(?:hari|days?)?/i.exec(value);
  if(/^(?:ya|yes|true)$/i.test(value)||Boolean(numberMatch&&Number(numberMatch[1])>0)){
    const dayMatch=/^(\d+)\s*(?:hari|days?)/i.exec(value);
    return {eligible:true,days:dayMatch?Number(dayMatch[1]):null};
  }
  return null;
}

function classifyPlatform(category){
  const normalized=String(category||'').toLowerCase();
  const aliases={
    tiktok:['tiktok'],instagram:['instagram'],facebook:['facebook'],
    youtube:['youtube','yt'],spotify:['spotify'],telegram:['telegram','tg'],
    shopee:['shopee'],whatsapp:['whatsapp'],google:['google'],
    kick:['kick'],roblox:['roblox'],twitch:['twitch'],x:['twitter','x'],
    website:['website']
  };
  for(const platform of PLATFORM_KEYS){
    if(aliases[platform].some(alias=>new RegExp(`(^|[^a-z0-9])${alias}([^a-z0-9]|$)`,'i').test(normalized))){
      return platform;
    }
  }
  return null;
}

function normalizeOrderStatus(value){
  const status=String(value||'').trim().toLowerCase();
  const mapping={
    pending:'PENDING',processing:'PROCESSING',partial:'PARTIAL',
    error:'FAILED',success:'COMPLETED'
  };
  return mapping[status]||null;
}

function normalizeService(raw){
  if(!raw||typeof raw!=='object'||Array.isArray(raw)){
    throw catalogError('SPRINTPEDIA_INVALID_SERVICE','Layanan Sprintpedia harus berupa object.');
  }
  const id=text(raw.id,'ID',128);
  const category=text(raw.category,'Kategori',160);
  const name=text(raw.name,'Nama',300);
  const price=integer(raw.price,'Harga supplier',{required:true});
  const min=integer(raw.min,'Minimum',{minimum:1,required:true});
  const max=integer(raw.max,'Maksimum',{minimum:1,required:true});
  if(min>max)throw catalogError('SPRINTPEDIA_INVALID_SERVICE','Batas quantity layanan Sprintpedia tidak valid.');
  const refillDaysFromProvider=integer(raw.refill_days,'Masa refill');
  const avgTime=raw.avg_time===undefined||raw.avg_time===null?null:text(raw.avg_time,'Estimasi waktu',120);
  const description=raw.description===undefined||raw.description===null?'':text(raw.description,'Deskripsi',5000);
  const providerRefill=bool(raw.refill,'Refill');
  const describedRefill=descriptionRefill(description);
  const refillEligible=describedRefill?.eligible??providerRefill;
  const refillDays=refillEligible
    ?describedRefill?.days??refillDaysFromProvider
    :null;
  return {
    service_id:id,
    provider_type:text(raw.type,'Tipe',80),
    provider_category:category,
    provider_name:name,
    supplier_price:price,
    supplier_price_unit:SPRINTPEDIA_PRICE_UNIT,
    minimum_quantity:min,
    maximum_quantity:max,
    description,
    cancel_eligible:bool(raw.cancel,'Cancel'),
    refill_eligible:refillEligible,
    refill_days:refillDays,
    avg_time:avgTime,
    platform_key:classifyPlatform(category),
    raw:raw
  };
}

function normalizeSnapshot(items){
  if(!Array.isArray(items)||items.length===0){
    throw catalogError('SPRINTPEDIA_EMPTY_CATALOG','Daftar layanan Sprintpedia kosong; snapshot lama dipertahankan.');
  }
  const seen=new Set();
  const services=items.map((item,index)=>({
    ...normalizeService(item),provider_sort_order:index
  }));
  for(const service of services){
    if(seen.has(service.service_id))throw catalogError('SPRINTPEDIA_DUPLICATE_SERVICE_ID','Sprintpedia mengembalikan ID layanan duplikat.');
    seen.add(service.service_id);
  }
  return services;
}

async function syncCatalog({client,repository}={}){
  if(typeof client?.listServices!=='function'||typeof repository?.replaceSnapshot!=='function'){
    throw new TypeError('Sprintpedia client dan catalog repository wajib tersedia.');
  }
  const services=normalizeSnapshot(await client.listServices());
  const result=await repository.replaceSnapshot(services);
  return {syncedCount:services.length,deactivatedCount:Number(result?.deactivatedCount||0)};
}

module.exports={PLATFORM_KEYS,SPRINTPEDIA_PRICE_UNIT,classifySprintpediaProviderCategory,sortSprintpediaDisplayGroups,sortSprintpediaServicesByPrice,formatSupplierPriceUnit,formatSprintpediaServiceLabel,classifyPlatform,normalizeOrderStatus,normalizeService,normalizeSnapshot,syncCatalog};
