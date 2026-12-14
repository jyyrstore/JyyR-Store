process.env.CSRF_SECRET=process.env.CSRF_SECRET||'dwigital-finance-route-test-secret';

const test=require('node:test');
const assert=require('node:assert/strict');
const express=require('express');
const request=require('supertest');
const {csrfMiddleware}=require('../../src/middleware/security.middleware');
const {errorHandler}=require('../../src/middleware/error.middleware');

const authPath=require.resolve('../../src/middleware/auth.middleware');
const controllerPath=require.resolve('../../src/controllers/dwigital-finance.controller');
const routesPath=require.resolve('../../src/routes');
const savedAuth=require.cache[authPath];
const savedController=require.cache[controllerPath];
let providerCalls=0;

require.cache[authPath]={
  id:authPath,filename:authPath,loaded:true,exports:{
    requireAuth:(req,res,next)=>{
      req.user={id:'00000000-0000-4000-8000-000000000001'};
      req.profile={role:req.get('x-test-role')||'USER'};
      next();
    }
  }
};
require.cache[controllerPath]={
  id:controllerPath,filename:controllerPath,loaded:true,exports:{
    dashboard:(req,res)=>res.json({success:true}),
    createDeposit:(req,res)=>{providerCalls++;res.status(201).json({success:true});},
    refreshDeposit:(req,res)=>{providerCalls++;res.json({success:true});},
    reconcileUnknown:(req,res)=>{providerCalls++;res.json({success:true});}
  }
};
delete require.cache[routesPath];
const {apiRouter}=require('../../src/routes');

const app=express();
const testSession={};
app.use(express.json());
app.use((req,res,next)=>{req.session=testSession;next();});
app.use(csrfMiddleware);
app.use((req,res,next)=>{res.set('x-test-csrf',req.csrfToken());next();});
app.use('/api',apiRouter);
app.use(errorHandler);

test('non-owner cannot create or reconcile Dwigital deposits even with valid CSRF',async()=>{
  const token=(await request(app).get('/api/owner/dwigital-finance').set('x-test-role','USER'))
    .headers['x-test-csrf'];
  const create=await request(app).post('/api/owner/dwigital-finance/deposits')
    .set('x-test-role','USER').set('x-csrf-token',token)
    .send({amount:50000,idempotencyKey:'test-key-0001'});
  const reconcile=await request(app).post('/api/owner/dwigital-finance/deposits/00000000-0000-4000-8000-000000000001/reconcile')
    .set('x-test-role','USER').set('x-csrf-token',token)
    .send({confirmedNotCreated:true,reason:'Sudah diperiksa manual'});
  assert.equal(create.status,403);
  assert.equal(reconcile.status,403);
  assert.equal(providerCalls,0);
});

test('Owner without CSRF cannot create or reconcile and reaches no provider handler',async()=>{
  const create=await request(app).post('/api/owner/dwigital-finance/deposits')
    .set('x-test-role','OWNER').send({amount:50000,idempotencyKey:'test-key-0002'});
  const reconcile=await request(app).post('/api/owner/dwigital-finance/deposits/00000000-0000-4000-8000-000000000001/reconcile')
    .set('x-test-role','OWNER').send({confirmedNotCreated:true,reason:'Sudah diperiksa manual'});
  assert.equal(create.status,403);
  assert.equal(reconcile.status,403);
  assert.equal(providerCalls,0);
});

test.after(()=>{
  if(savedAuth)require.cache[authPath]=savedAuth;
  else delete require.cache[authPath];
  if(savedController)require.cache[controllerPath]=savedController;
  else delete require.cache[controllerPath];
  delete require.cache[routesPath];
});
