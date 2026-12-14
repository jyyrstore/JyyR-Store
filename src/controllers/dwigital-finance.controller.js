const {ok}=require('../utils/response');
const {createDwigitalFinanceService}=require('../services/dwigital/dwigital-finance.service');

function createDwigitalFinanceController(dependencies={}){
  const serviceFactory=dependencies.serviceFactory||(()=>createDwigitalFinanceService());
  const audit=dependencies.audit||require('../services/audit.service');

  async function record(req,action,deposit){
    try{
      await audit.record(req,{
        action,
        entityType:'dwigital_account_deposit',
        entityId:deposit?.id||null,
        metadata:{refId:deposit?.ref_id||null,status:deposit?.status||null,amount:Number(deposit?.amount)||null}
      });
    }catch(error){
      require('../config/logging').log('warn','dwigital_finance_audit_failed',{
        code:String(error?.code||'AUDIT_WRITE_FAILED').slice(0,80)
      });
    }
  }

  return Object.freeze({
    dashboard:async(req,res)=>ok(res,await serviceFactory().getDashboard()),
    createDeposit:async(req,res)=>{
      const result=await serviceFactory().createDeposit({
        ownerUserId:req.user.id,
        idempotencyKey:req.body.idempotencyKey,
        amount:req.body.amount
      });
      if(!result.duplicate)await record(req,'DWIGITAL_BALANCE_DEPOSIT_CREATED',result.deposit);
      return ok(res,result,result.duplicate?200:201);
    },
    refreshDeposit:async(req,res)=>{
      if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(req.params.id||''))){
        throw Object.assign(new Error('ID deposit tidak valid.'),{code:'DWIGITAL_DEPOSIT_ID_INVALID',status:400,expose:true});
      }
      return ok(res,await serviceFactory().refreshDeposit({depositId:req.params.id}));
    },
    reconcileUnknown:async(req,res)=>{
      if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(req.params.id||''))){
        throw Object.assign(new Error('ID deposit tidak valid.'),{code:'DWIGITAL_DEPOSIT_ID_INVALID',status:400,expose:true});
      }
      const deposit=await serviceFactory().reconcileUnknown({
        attemptId:req.params.id,
        ownerUserId:req.user.id,
        input:req.body
      });
      await record(req,'DWIGITAL_BALANCE_DEPOSIT_RECONCILED',deposit);
      return ok(res,deposit);
    }
  });
}

module.exports={...createDwigitalFinanceController(),createDwigitalFinanceController};
