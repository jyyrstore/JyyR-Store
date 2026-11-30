const test=require('node:test');
const assert=require('node:assert/strict');
const {notifySprintpediaFinancialEvent}=require('../../src/services/sprintpedia/financial-notification.service');

test('financial notification failures do not interrupt Sprintpedia processing',async()=>{
  const warnings=[];
  const logger={warn:(message,details)=>warnings.push({message,details})};

  assert.equal(await notifySprintpediaFinancialEvent({event:'settlement_pending'}, {notifier:{},logger}),false);
  assert.equal(await notifySprintpediaFinancialEvent({event:'settlement_pending'}, {
    notifier:{notifySprintpediaFinancialEvent(){throw new TypeError('missing notifier export');}},logger
  }),false);
  assert.equal(await notifySprintpediaFinancialEvent({event:'settlement_pending'}, {
    notifier:{notifySprintpediaFinancialEvent:async()=>{throw new Error('telegram unavailable');}},logger
  }),false);

  assert.equal(warnings.length,2);
  assert.deepEqual(await notifySprintpediaFinancialEvent({event:'processing'}, {
    notifier:{notifySprintpediaFinancialEvent:async()=>{}},logger
  }),true);
});
