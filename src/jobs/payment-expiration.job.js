const {query,withTransaction}=require('../config/database');
async function expirePayment(payment){
  return withTransaction(async(client)=>{
    /* Lock order before payment to match checkout/webhook order. */
    const lockedOrder=payment.order_id
      ? (await client.query('select * from orders where id=$1 for update',[payment.order_id])).rows[0]||null
      : null;
    const current=(await client.query(
      "select * from payments where id=$1 and status='PENDING' and least(coalesce(expires_at,created_at+interval '30 minutes'),created_at+interval '30 minutes')<=clock_timestamp() for update",
      [payment.id]
    )).rows[0];
    if(!current||current.order_id!==payment.order_id)return false;
    await client.query("update payments set status='EXPIRED',updated_at=now() where id=$1",[payment.id]);
    await client.query("update deposits set status='EXPIRED',webhook_status='EXPIRED',updated_at=now() where payment_id=$1 and status='PENDING'",[payment.id]);
    if(current.order_id&&lockedOrder?.status==='PENDING'){
      await client.query("update orders set status='EXPIRED',updated_at=now() where id=$1",[lockedOrder.id]);
      if(lockedOrder.payment_method!=='SANDBOX'){
        const items=(await client.query('select product_id,variant_id,quantity from order_items where order_id=$1',[lockedOrder.id])).rows;
        for(const item of items){
          if(item.variant_id)await client.query('update product_variants set reserved_stock=greatest(reserved_stock-$2,0),updated_at=now() where id=$1',[item.variant_id,item.quantity]);
          else await client.query('update products set reserved_stock=greatest(reserved_stock-$2,0),updated_at=now() where id=$1',[item.product_id,item.quantity]);
        }
      }
    }
    return true;
  });
}

async function expirePayments(candidates){
  let expired=0;
  for(const payment of candidates){
    if(await expirePayment(payment))expired++;
  }
  return expired;
}

async function run({limit=500}={}){
  const cap=Math.max(1,Math.min(500,Number(limit)||500));
  const expired=(await query("select id,order_id from payments where status='PENDING' and least(coalesce(expires_at,created_at+interval '30 minutes'),created_at+interval '30 minutes')<=clock_timestamp() order by expires_at asc nulls first,id asc limit $1",[cap])).rows;
  const expiredCount=await expirePayments(expired);
  /*
   * Safety net for the tiny window between the gateway order transaction
   * and creation of its local payment placeholder.
   */
  await query(
    "update deposits set status='EXPIRED',webhook_status=coalesce(webhook_status,'EXPIRED'),updated_at=now() where status='PENDING' and expires_at is not null and expires_at < now() and not exists(select 1 from payments p where p.id=deposits.payment_id and p.status in ('PAID','PENDING'))"
  );

  const orphanOrders=(
    await query(
      `select o.id
       from orders o
       where o.payment_method in ('GATEWAY','SANDBOX')
         and o.status='PENDING'
         and o.created_at < now()-interval '30 minutes'
         and not exists(
           select 1
           from payments p
           where p.order_id=o.id
             and p.status in ('PENDING','PAID')
         )
       limit $1`,[cap]
    )
  ).rows;

  for(const item of orphanOrders){
    await withTransaction(async(client)=>{
      const order=(
        await client.query(
          'select * from orders where id=$1 for update',
          [item.id]
        )
      ).rows[0];

      if(
        !order||
        !['GATEWAY','SANDBOX'].includes(order.payment_method)||
        order.status!=='PENDING'
      ){
        return;
      }

      const activePayment=(
        await client.query(
          "select 1 from payments where order_id=$1 and status in ('PENDING','PAID') limit 1",
          [order.id]
        )
      ).rowCount;

      if(activePayment){
        return;
      }

      if(order.payment_method!=='SANDBOX'){
        const items=(
          await client.query(
            'select product_id,variant_id,quantity from order_items where order_id=$1',
            [order.id]
          )
        ).rows;

        for(const item of items){
          if(item.variant_id) await client.query('update product_variants set reserved_stock=greatest(reserved_stock-$2,0),updated_at=now() where id=$1',[item.variant_id,item.quantity]);
          else await client.query('update products set reserved_stock=greatest(reserved_stock-$2,0),updated_at=now() where id=$1',[item.product_id,item.quantity]);
        }
      }

      await client.query(
        "update orders set status='EXPIRED',updated_at=now() where id=$1",
        [order.id]
      );
    });
  }

  return {
    expired:expiredCount,
    orphanOrdersExpired:orphanOrders.length
  };
}
module.exports={run};
