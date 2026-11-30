async function notifySprintpediaFinancialEvent(payload,{
  notifier,
  logger=console
}={}){
  try{
    const activeNotifier=notifier||require('../telegram/order-notification.service');
    if(typeof activeNotifier?.notifySprintpediaFinancialEvent!=='function')return false;
    await activeNotifier.notifySprintpediaFinancialEvent(payload);
    return true;
  }catch(error){
    logger.warn?.('[Sprintpedia] Financial notification failed.',{
      event:String(payload?.event||'unknown'),
      code:String(error?.code||error?.name||'NOTIFICATION_ERROR').slice(0,64)
    });
    return false;
  }
}

module.exports={notifySprintpediaFinancialEvent};
