const test=require('node:test');
const assert=require('node:assert/strict');
const {toProviderBalanceUnits}=require('../../src/services/sprintpedia/provider-balance.service');

test('provider balance decimals are floored to whole units without overstating funds',()=>{
  assert.equal(toProviderBalanceUnits(6118.41),6118);
  assert.equal(toProviderBalanceUnits('6118.41'),6118);
  assert.equal(toProviderBalanceUnits(6118),6118);
});

test('invalid provider balances cannot be used for reconciliation or order submission',()=>{
  for(const value of [null,undefined,NaN,Infinity,-0.01,Number.MAX_SAFE_INTEGER+1]){
    assert.equal(toProviderBalanceUnits(value),null);
  }
});
