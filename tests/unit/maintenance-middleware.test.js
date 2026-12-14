process.env.DATABASE_URL='';

const test=require('node:test');
const assert=require('node:assert/strict');

test('maintenance middleware skips PostgreSQL query when database is not configured',async()=>{
  const databasePath=require.resolve('../../src/config/database');
  const middlewarePath=require.resolve('../../src/middleware/maintenance.middleware');
  const previousDatabase=require.cache[databasePath];
  const previousMiddleware=require.cache[middlewarePath];
  let queries=0;
  require.cache[databasePath]={
    id:databasePath,
    filename:databasePath,
    loaded:true,
    exports:{query:async()=>{queries++;throw new Error('Database is not configured.');}}
  };
  delete require.cache[middlewarePath];

  try{
    const {maintenanceMiddleware}=require('../../src/middleware/maintenance.middleware');
    let nextError=null;
    await new Promise(resolve=>maintenanceMiddleware({originalUrl:'/',url:'/',method:'GET'}, {},error=>{
      nextError=error||null;
      resolve();
    }));
    assert.equal(nextError,null);
    assert.equal(queries,0);
  }finally{
    if(previousDatabase)require.cache[databasePath]=previousDatabase;
    else delete require.cache[databasePath];
    if(previousMiddleware)require.cache[middlewarePath]=previousMiddleware;
    else delete require.cache[middlewarePath];
  }
});
