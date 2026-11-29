const crypto=require('crypto');
const {loadEnv}=require('../config/env');
const repository=require('../repositories/sprintpedia-catalog.repository');
const {createSprintpediaClient}=require('../services/sprintpedia/sprintpedia.service');
const {syncCatalog}=require('../services/sprintpedia/catalog.service');

async function runSprintpediaCatalogSync({
  env=loadEnv(),
  repo=repository,
  clientFactory=options=>createSprintpediaClient(options),
  runSync=syncCatalog
}={}){
  if(!env.SPRINTPEDIA_SECRET_KEY||!env.SPRINTPEDIA_API_KEY||!env.SPRINTPEDIA_REQUEST_CONTENT_TYPE){
    return {status:'disabled'};
  }
  const token=crypto.randomUUID();
  const claim=await repo.claimSync({leaseToken:token,leaseMinutes:15});
  if(claim?.acquired!==true)return {status:'skipped'};
  try{
    const client=clientFactory({
      secretKey:env.SPRINTPEDIA_SECRET_KEY,
      apiKey:env.SPRINTPEDIA_API_KEY,
      contentType:env.SPRINTPEDIA_REQUEST_CONTENT_TYPE,
      orderRequestVerified:env.SPRINTPEDIA_ORDER_REQUEST_VERIFIED,
      orderChargeVerified:env.SPRINTPEDIA_ORDER_CHARGE_VERIFIED,
      orderSubmissionEnabled:env.SPRINTPEDIA_ORDER_SUBMISSION_ENABLED
    });
    const result=await runSync({client,repository:repo});
    await repo.completeSync({leaseToken:token,intervalMinutes:env.SPRINTPEDIA_SYNC_INTERVAL_MINUTES});
    return {status:'synced',...result};
  }catch(error){
    await repo.failSync({leaseToken:token,errorCode:error?.code||'SPRINTPEDIA_SYNC_FAILED'}).catch(()=>{});
    throw error;
  }
}

module.exports={runSprintpediaCatalogSync};
