const {loadEnv}=require('../src/config/env');
const {
  initDatabase,
  query,
  closeDatabase
}=require('../src/config/database');

const REQUIRED_TABLES=[
  'profiles',
  'email_verification_otps',
  'products',
  'product_variants',
  'dwigital_catalog',
  'dwigital_catalog_sync_state',
  'dwigital_orders',
  'dwigital_webhook_events',
  'sprintpedia_catalog',
  'sprintpedia_display_categories',
  'sprintpedia_display_products',
  'sprintpedia_display_variants',
  'sprintpedia_catalog_sync_state',
  'sprintpedia_orders',
  'sprintpedia_supplier_capital_events',
  'sprintpedia_supplier_reservations',
  'sprintpedia_supplier_processor_lock',
  'sprintpedia_supplier_capital_state',
  'sprintpedia_profit_ledger',
  'sprintpedia_financial_audit_events',
  'product_contents',
  'orders',
  'payments',
  'payment_events',
  'deposits',
  'wallets',
  'wallet_transactions',
  'idempotency_keys',
  'entitlements',
  'tickets',
  'notifications',
  'activity_logs'
];
const REQUIRED_COLUMNS=[
  ['sprintpedia_catalog','supplier_price_unit'],
  ['sprintpedia_orders','supplier_price_unit_snapshot'],
  ['sprintpedia_supplier_capital_state','last_profile_sync_at'],
  ['sprintpedia_supplier_capital_state','last_profile_sync_attempted_at'],
  ['sprintpedia_supplier_capital_state','profile_sync_lease_token'],
  ['sprintpedia_supplier_capital_state','profile_sync_lease_expires_at']
];

async function verifyDatabase(){
  try{
    const env=loadEnv();

    if(!env.DATABASE_URL){
      throw new Error('DATABASE_URL is missing');
    }

    await initDatabase(env);

    const rows=(await query(
      `select table_name
       from information_schema.tables
       where table_schema='public'
         and table_name = any($1::text[])
       order by table_name`,
      [REQUIRED_TABLES]
    )).rows;

    const existing=new Set(rows.map(row=>row.table_name));
    const missing=REQUIRED_TABLES.filter(name=>!existing.has(name));

    console.log(
      `Critical tables found: ${existing.size}/${REQUIRED_TABLES.length}`
    );

    if(existing.size){
      console.log('Found:',[...existing].sort().join(', '));
    }

    if(missing.length){
      console.error('Missing critical tables:',missing.join(', '));
      process.exitCode=1;
      return;
    }

    const columnRows=(await query(
      `select table_name,column_name from information_schema.columns
       where table_schema='public' and
         (table_name,column_name) in (select * from unnest($1::text[],$2::text[]))`,
      [REQUIRED_COLUMNS.map(([table])=>table),REQUIRED_COLUMNS.map(([,column])=>column)]
    )).rows;
    const existingColumns=new Set(columnRows.map(row=>`${row.table_name}.${row.column_name}`));
    const missingColumns=REQUIRED_COLUMNS
      .map(([table,column])=>`${table}.${column}`)
      .filter(name=>!existingColumns.has(name));
    if(missingColumns.length){
      console.error('Missing critical columns:',missingColumns.join(', '));
      process.exitCode=1;
      return;
    }

    console.log(`Critical Sprintpedia price-unit columns found: ${existingColumns.size}/${REQUIRED_COLUMNS.length}`);
    console.log('Database verification passed.');
  }catch(error){
    console.error('Database verification failed:',error.message);
    process.exitCode=1;
  }finally{
    try{
      await closeDatabase();
    }catch(error){
      console.error('Database connection cleanup failed:',error.message);
      process.exitCode=1;
    }
  }
}

verifyDatabase();
