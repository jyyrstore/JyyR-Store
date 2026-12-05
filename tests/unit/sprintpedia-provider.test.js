const test=require('node:test');
const assert=require('node:assert/strict');
const {createSprintpediaClient}=require('../../src/services/sprintpedia/sprintpedia.service');

test('does not construct a client until request body format is explicitly configured',()=>{
  assert.throws(()=>createSprintpediaClient({secretKey:'s',apiKey:'a'}),{code:'SPRINTPEDIA_REQUEST_FORMAT_UNVERIFIED'});
});

test('uses only the configured POST encoding and does not return credentials',async()=>{
  let request;
  const client=createSprintpediaClient({
    secretKey:'secret',apiKey:'private',contentType:'application/json',
    fetchImpl:async(url,options)=>{
      request={url,options};
      return {ok:true,status:200,json:async()=>({status:true,data:{username:'seller',full_name:'Sprintpedia',balance:100}})};
    }
  });
  const result=await client.getProfile();
  assert.equal(request.url,'https://sprintpedia.id/api/profile');
  assert.equal(request.options.method,'POST');
  assert.equal(request.options.headers['content-type'],'application/json');
  assert.deepEqual(JSON.parse(request.options.body),{secret_key:'secret',api_key:'private'});
  assert.deepEqual(result,{username:'seller',full_name:'Sprintpedia',balance:100});
  assert.equal(JSON.stringify(result).includes('private'),false);
});


test('accepts the documented top-level profile balance and rejects incomplete profile contracts',async()=>{
  const client=createSprintpediaClient({secretKey:'s',apiKey:'a',contentType:'application/json',
    fetchImpl:async()=>({ok:true,status:200,json:async()=>({status:true,username:'jyyrs26',Balance:10900.41})})});
  assert.deepEqual(await client.getProfile(),{username:'jyyrs26',full_name:null,balance:10900.41});
  const invalid=createSprintpediaClient({secretKey:'s',apiKey:'a',contentType:'application/json',
    fetchImpl:async()=>({ok:true,status:200,json:async()=>({status:true,username:'jyyrs26'})})});
  await assert.rejects(invalid.getProfile(),{code:'SPRINTPEDIA_INVALID_RESPONSE'});
});

test('encodes Sprintpedia form bodies only when that format is selected',async()=>{
  let request;
  const client=createSprintpediaClient({
    secretKey:'s',apiKey:'a',contentType:'application/x-www-form-urlencoded',
    fetchImpl:async(url,options)=>{
      request=options;
      return {ok:true,status:200,json:async()=>({status:true,data:[{id:'1'}]})};
    }
  });
  await client.listServices();
  assert.equal(request.headers['content-type'],'application/x-www-form-urlencoded');
  assert.equal(request.body,'secret_key=s&api_key=a');
});

test('rejects invalid supplier JSON and never leaks provider error data',async()=>{
  const client=createSprintpediaClient({
    secretKey:'s',apiKey:'a',contentType:'application/json',
    fetchImpl:async()=>({ok:true,status:200,json:async()=>({status:false,data:'API Key salah'})})
  });
  await assert.rejects(client.getProfile(),error=>{
    assert.equal(error.code,'SPRINTPEDIA_API_ERROR');
    assert.equal(error.message.includes('API Key salah'),false);
    return true;
  });
});

test('limits bulk status IDs to 100',async()=>{
  const client=createSprintpediaClient({
    secretKey:'s',apiKey:'a',contentType:'application/json',
    fetchImpl:async()=>({ok:true,status:200,json:async()=>({status:true,orders:{}})})
  });
  await assert.rejects(client.getStatuses(Array.from({length:101},(_,index)=>String(index+1))),{code:'SPRINTPEDIA_ORDER_IDS_INVALID'});
});

test('requests provider refill and cancel actions for a numeric supplier order ID',async()=>{
  const requests=[];
  const client=createSprintpediaClient({secretKey:'s',apiKey:'a',contentType:'application/json',
    fetchImpl:async(url,options)=>{
      requests.push({url,body:JSON.parse(options.body)});
      return {ok:true,status:200,json:async()=>({status:true,data:{accepted:true}})};
    }});
  await client.requestRefill('12345');
  await client.requestCancel('12345');
  assert.deepEqual(requests,[
    {url:'https://sprintpedia.id/api/refill',body:{secret_key:'s',api_key:'a',id:'12345'}},
    {url:'https://sprintpedia.id/api/cancel',body:{secret_key:'s',api_key:'a',id:'12345'}}
  ]);
});

test('rejects malformed supplier order IDs for refill and cancel actions',async()=>{
  const client=createSprintpediaClient({secretKey:'s',apiKey:'a',contentType:'application/json',fetchImpl:async()=>{
    throw new Error('must not call provider');
  }});
  await assert.rejects(client.requestRefill('12x'),{code:'SPRINTPEDIA_ORDER_IDS_INVALID'});
  await assert.rejects(client.requestCancel('12x'),{code:'SPRINTPEDIA_ORDER_IDS_INVALID'});
});


test('order submission stays disabled unless both order gates are enabled',async()=>{
  let calls=0;
  const client=createSprintpediaClient({
    secretKey:'s',apiKey:'a',contentType:'application/x-www-form-urlencoded',
    fetchImpl:async()=>{calls+=1;return {ok:true,status:200,json:async()=>({status:true,data:{id:42,price:100}})};}
  });
  await assert.rejects(client.createOrder({service:'1',target:'https://example.test',quantity:10}),{code:'SPRINTPEDIA_ORDER_REQUEST_UNVERIFIED'});
  assert.equal(calls,0);
  const contractOnly=createSprintpediaClient({
    secretKey:'s',apiKey:'a',contentType:'application/x-www-form-urlencoded',orderRequestVerified:true,
    fetchImpl:async()=>{calls+=1;return {ok:true,status:200,json:async()=>({status:true,data:{id:42,price:100}})};}
  });
  await assert.rejects(contractOnly.createOrder({service:'1',target:'https://example.test',quantity:10}),{code:'SPRINTPEDIA_ORDER_SUBMISSION_DISABLED'});
  assert.equal(calls,0);
});

test('mock order adapter preserves documented form parameters and response snapshots',async()=>{
  let request;
  const client=createSprintpediaClient({
    secretKey:'s',apiKey:'a',contentType:'application/x-www-form-urlencoded',
    orderRequestVerified:true,orderChargeVerified:true,orderSubmissionEnabled:true,
    fetchImpl:async(url,options)=>{
      request={url,options};
      return {ok:true,status:200,json:async()=>({status:true,data:{id:42,price:'12.50'}})};
    }
  });
  const result=await client.createOrder({service:'25',target:'https://example.test/item',quantity:10,custom_comments:'first\nsecond',custom_link:'https://example.test/source'});
  assert.equal(request.url,'https://sprintpedia.id/api/order');
  assert.equal(request.options.method,'POST');
  assert.equal(request.options.headers['content-type'],'application/x-www-form-urlencoded');
  assert.equal(request.options.body,'secret_key=s&api_key=a&service=25&target=https%3A%2F%2Fexample.test%2Fitem&quantity=10&custom_comments=first%0Asecond&custom_link=https%3A%2F%2Fexample.test%2Fsource');
  assert.deepEqual(result,{supplierOrderId:'42',supplierChargeRaw:'12.50'});
  assert.equal(JSON.stringify(request).includes('secret_key=s'),true);
});

test('primary mock order sends only documented primary parameters',async()=>{
  let body;
  const client=createSprintpediaClient({
    secretKey:'s',apiKey:'a',contentType:'application/x-www-form-urlencoded',
    orderRequestVerified:true,orderChargeVerified:true,orderSubmissionEnabled:true,
    fetchImpl:async(_url,options)=>{
      body=options.body;
      return {ok:true,status:200,json:async()=>({status:true,data:{id:55,price:1350}})};
    }
  });
  const result=await client.createOrder({service:'2549',target:'https://example.test',quantity:50,type:'primary',ignored:'not-sent'});
  assert.equal(body,'secret_key=s&api_key=a&service=2549&target=https%3A%2F%2Fexample.test&quantity=50');
  assert.deepEqual(result,{supplierOrderId:'55',supplierChargeRaw:'1350'});
});

test('provider create order rejection does not expose provider message',async()=>{
  const client=createSprintpediaClient({
    secretKey:'s',apiKey:'a',contentType:'application/x-www-form-urlencoded',
    orderRequestVerified:true,orderChargeVerified:true,orderSubmissionEnabled:true,
    fetchImpl:async()=>({ok:true,status:200,json:async()=>({status:false,data:'secret detail'})})
  });
  await assert.rejects(client.createOrder({service:'1',target:'x',quantity:1}),error=>{
    assert.equal(error.code,'SPRINTPEDIA_API_ERROR');
    assert.equal(error.message.includes('secret detail'),false);
    return true;
  });
});

test('provider timeout covers response body parsing and marks order result ambiguous',async()=>{
  const client=createSprintpediaClient({
    secretKey:'s',apiKey:'a',contentType:'application/x-www-form-urlencoded',timeoutMs:5,
    orderRequestVerified:true,orderChargeVerified:true,orderSubmissionEnabled:true,
    fetchImpl:async(_url,options)=>({
      ok:true,status:200,
      json:()=>new Promise((_resolve,reject)=>options.signal.addEventListener('abort',()=>{
        reject(Object.assign(new Error('aborted'),{name:'AbortError'}));
      },{once:true}))
    })
  });
  await assert.rejects(client.createOrder({service:'1',target:'target',quantity:1}),error=>{
    assert.equal(error.code,'SPRINTPEDIA_TIMEOUT');
    assert.equal(error.submissionUnknown,true);
    return true;
  });
});
