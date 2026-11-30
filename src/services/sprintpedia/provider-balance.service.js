function toProviderBalanceUnits(value){
  if(value===null||value===undefined||String(value).trim()==='')return null;
  const balance=Number(value);
  if(!Number.isFinite(balance)||balance<0||balance>Number.MAX_SAFE_INTEGER)return null;
  const wholeUnits=Math.floor(balance);
  return Number.isSafeInteger(wholeUnits)?wholeUnits:null;
}

module.exports={toProviderBalanceUnits};
