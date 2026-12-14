const {requestPath}=require('../utils/request-path');
const { log } = require('../config/logging');
function errorHandler(err,req,res,next){
  if(res.headersSent) return next(err);
  const status=err.status||500;
  const code=err.code||'INTERNAL_ERROR';
  const expectedUnavailable=code==='DWIGITAL_LIVE_DEPOSIT_UNAVAILABLE';
  const message=status<500 && err.expose!==false ? err.message : 'Terjadi kesalahan pada server.';
  log(status>=500&&!expectedUnavailable?'error':'warn','request_error',{requestId:req.id,code,status,error:err.message,...(Number.isFinite(Number(err.providerStatus))?{providerStatus:Number(err.providerStatus)}:{}),...(err.providerMessage?{providerMessage:err.providerMessage}:{}),...(Array.isArray(err.providerResponseKeys)?{providerResponseKeys:err.providerResponseKeys}:{}),...(err.providerResultStatus?{providerResultStatus:err.providerResultStatus}:{}),...(err.providerResponseShape?{providerResponseShape:err.providerResponseShape}:{}),stack:status>=500&&!expectedUnavailable?err.stack:undefined,path:requestPath(req)});
  if(req.originalUrl.startsWith('/api/')) return res.status(status).json({success:false,error:{code,message,...(status<500&&err.details?{details:err.details}:{}),requestId:req.id}});
  return res.status(status).render('app',{title:'Error',seo:null,view:'pages/error',req,csrfToken:req.csrfToken?.()||null,currentUser:req.user||null,profile:req.profile||null,status,code,message,requestId:req.id||'unknown'});
}
module.exports={errorHandler};
