const { query, withTransaction } = require('../config/database');

function safeLimit(value,fallback=50){
  const n=Number.parseInt(value,10);
  if(!Number.isFinite(n)) return fallback;
  return Math.min(100,Math.max(1,n));
}

function safeOffset(value){
  const n=Number.parseInt(value,10);
  if(!Number.isFinite(n)) return 0;
  return Math.min(1000000,Math.max(0,n));
}

async function listForUser(userId,{limit=50,offset=0}={}){
  const lim=safeLimit(limit,50);
  const off=safeOffset(offset);

  return (
    await query(
      `select o.*,
       (select p.id
 from payments p
 where p.order_id=o.id
   and p.status='PENDING'
   and lower(p.provider)='buatqris'
 order by p.created_at desc, p.id desc
 limit 1) as pending_payment_id,
(select lower(p.provider)
 from payments p
 where p.order_id=o.id
   and p.status='PENDING'
   and lower(p.provider)='buatqris'
 order by p.created_at desc, p.id desc
 limit 1) as pending_payment_provider,
       coalesce(json_agg(json_build_object('product_id',oi.product_id,'product_name',oi.product_name,'variant_id',oi.variant_id,'variant_label',oi.variant_label,'variant_amount',oi.variant_amount,'unit_price',oi.unit_price,'quantity',oi.quantity,'line_total',oi.line_total,'product_thumbnail_path',p.thumbnail_path,'variant_icon_path',pv.icon_path) order by oi.id) filter(where oi.id is not null),'[]') items
       from orders o
       left join order_items oi on oi.order_id=o.id
       left join products p on p.id=oi.product_id
       left join product_variants pv on pv.id=oi.variant_id and pv.product_id=oi.product_id
       where o.user_id=$1
       group by o.id
       order by o.created_at desc
       limit $2 offset $3`,
      [userId,lim,off]
    )
  ).rows;
}

async function countForUser(userId){
  return Number(
    (
      await query(
        'select count(*)::int count from orders where user_id=$1',
        [userId]
      )
    ).rows[0].count
  );
}

async function dashboardChartsForUser(userId){
  const [statusResult,revenueResult]=await Promise.all([
    query(
      `select status,count(*)::int as total
       from orders
       where user_id=$1
       group by status
       order by count(*) desc,status asc`,
      [userId]
    ),
    query(
      `with months as (
         select generate_series(
           date_trunc('month',now())-interval '5 months',
           date_trunc('month',now()),
           interval '1 month'
         ) as month_start
       ), revenue as (
         select date_trunc('month',paid_at) as month_start,
                sum(total)::bigint as amount
         from orders
         where user_id=$1
           and paid_at>=date_trunc('month',now())-interval '5 months'
           and paid_at<date_trunc('month',now())+interval '1 month'
           and status in ('PAID','PROCESSING','PARTIAL','COMPLETED')
         group by date_trunc('month',paid_at)
       )
       select months.month_start,
              coalesce(revenue.amount,0)::bigint as amount
       from months
       left join revenue using(month_start)
       order by months.month_start`,
      [userId]
    )
  ]);

  return {
    statuses:statusResult.rows,
    revenue:revenueResult.rows
  };
}


async function listItemsForUser(userId,{limit=50,offset=0}={}){
  const lim=safeLimit(limit,50);
  const off=safeOffset(offset);

  return (
    await query(
      `with ordered_items as (
         select
           o.*,
           (
             select payment.id
             from payments payment
             where payment.order_id=o.id
               and payment.status='PENDING'
               and lower(payment.provider)='buatqris'
             order by payment.created_at desc,payment.id desc
             limit 1
           ) as pending_payment_id,
           (
             select lower(payment.provider)
             from payments payment
             where payment.order_id=o.id
               and payment.status='PENDING'
               and lower(payment.provider)='buatqris'
             order by payment.created_at desc,payment.id desc
             limit 1
           ) as pending_payment_provider,
           oi.id as order_item_id,
           oi.product_id,
           oi.product_name,
           oi.variant_id,
           oi.variant_label,
           oi.variant_amount,
           oi.unit_price,
           oi.quantity,
           oi.line_total,
           product.thumbnail_path as product_thumbnail_path,
           variant.icon_path as variant_icon_path,
           false as is_dwigital,
           null::text as dwigital_supplier_status,
           false as is_sprintpedia,
           null::text as sprintpedia_supplier_status,
           null::text as sprintpedia_provider_status,
           null::text as sprintpedia_platform_name,
           null::text as sprintpedia_platform_icon_key
         from orders o
         join order_items oi
           on oi.order_id=o.id
         left join products product
           on product.id=oi.product_id
         left join product_variants variant
           on variant.id=oi.variant_id
          and variant.product_id=oi.product_id
         where o.user_id=$1

         UNION ALL

         select
           o.*,
           (
             select payment.id
             from payments payment
             where payment.order_id=o.id
               and payment.status='PENDING'
               and lower(payment.provider)='buatqris'
             order by payment.created_at desc,payment.id desc
             limit 1
           ) as pending_payment_id,
           (
             select lower(payment.provider)
             from payments payment
             where payment.order_id=o.id
               and payment.status='PENDING'
               and lower(payment.provider)='buatqris'
             order by payment.created_at desc,payment.id desc
             limit 1
           ) as pending_payment_provider,
           digital.order_id as order_item_id,
           null::uuid as product_id,
           digital.product_name,
           null::uuid as variant_id,
           digital.variant_name as variant_label,
           null::bigint as variant_amount,
           digital.retail_price as unit_price,
           1::integer as quantity,
           digital.retail_price as line_total,
           display.cover_path as product_thumbnail_path,
           null::text as variant_icon_path,
           true as is_dwigital,
           digital.supplier_status as dwigital_supplier_status,
           false as is_sprintpedia,
           null::text as sprintpedia_supplier_status,
           null::text as sprintpedia_provider_status,
           null::text as sprintpedia_platform_name,
           null::text as sprintpedia_platform_icon_key
         from orders o
         join dwigital_orders digital
           on digital.order_id=o.id
         left join dwigital_display_products display
           on display.provider_type=digital.provider_type
          and display.provider_product_id=digital.provider_product_id
         where o.user_id=$1

         UNION ALL

         select
           o.*,
           (select payment.id from payments payment
             where payment.order_id=o.id and payment.status='PENDING'
               and lower(payment.provider)='buatqris'
             order by payment.created_at desc,payment.id desc limit 1) as pending_payment_id,
           (select lower(payment.provider) from payments payment
             where payment.order_id=o.id and payment.status='PENDING'
               and lower(payment.provider)='buatqris'
             order by payment.created_at desc,payment.id desc limit 1) as pending_payment_provider,
           sprint.order_id as order_item_id,
           null::uuid as product_id,
           sprint.product_name_snapshot as product_name,
           null::uuid as variant_id,
           sprint.service_name_snapshot as variant_label,
           null::bigint as variant_amount,
           sprint.retail_price_snapshot as unit_price,
           1::integer as quantity,
           sprint.retail_price_snapshot as line_total,
           display.cover_path as product_thumbnail_path,
           null::text as variant_icon_path,
           false as is_dwigital,
           null::text as dwigital_supplier_status,
           true as is_sprintpedia,
           sprint.supplier_status as sprintpedia_supplier_status,
           sprint.provider_status as sprintpedia_provider_status,
           platform.name as sprintpedia_platform_name,
           platform.icon_key as sprintpedia_platform_icon_key
         from orders o
         join sprintpedia_orders sprint on sprint.order_id=o.id
         left join sprintpedia_display_variants sprint_variant
           on sprint_variant.service_id=sprint.service_id
         left join sprintpedia_display_products display
           on display.category_key=sprint_variant.category_key
         left join sprintpedia_display_categories platform
           on platform.category_key=display.platform_category_key
         where o.user_id=$1
       ),
       page_items as (
         select *
         from ordered_items
         order by created_at desc,id desc,order_item_id asc
         limit $2 offset $3
       )
       select
         page_items.*,
         row_number() over (
           partition by id
           order by order_item_id
         )=1 as is_first_order_item
       from page_items
       order by created_at desc,id desc,order_item_id asc`,
      [userId,lim,off]
    )
  ).rows;
}

async function countItemsForUser(userId){
  return Number(
    (
      await query(
        `select
           (
             select count(*)
             from orders o
             join order_items oi on oi.order_id=o.id
             where o.user_id=$1
           )
           +
           (
             select count(*)
             from orders o
             join dwigital_orders digital on digital.order_id=o.id
             where o.user_id=$1
           )
           +
           (
             select count(*)
             from orders o
             join sprintpedia_orders sprint on sprint.order_id=o.id
             where o.user_id=$1
           ) as count`,
        [userId]
      )
    ).rows[0].count
  );
}

async function findForUser(id,userId){
  return (
    await query(
      `select o.*,coalesce(json_agg(json_build_object(
        'id',oi.id,
        'product_id',oi.product_id,
        'variant_id',oi.variant_id,
        'product_name',coalesce(oi.product_name,p.name),
        'variant_label',oi.variant_label,
        'variant_amount',oi.variant_amount,
        'pricing_mode',p.pricing_mode,
        'product_status',p.status,
        'product_thumbnail_path',p.thumbnail_path,
        'variant_icon_path',pv.icon_path,
        'quantity',oi.quantity,
        'unit_price',oi.unit_price,
        'line_total',oi.line_total,
        'has_review',exists(
          select 1
          from product_reviews pr
          where pr.product_id=oi.product_id
            and pr.user_id=o.user_id
        )
      )) filter(where oi.id is not null),'[]') items
       from orders o
       left join order_items oi on oi.order_id=o.id
       left join products p on p.id=oi.product_id
       left join product_variants pv
         on pv.id=oi.variant_id and pv.product_id=oi.product_id
       where o.id=$1 and o.user_id=$2
       group by o.id`,
      [id,userId]
    )
  ).rows[0]||null;
}

async function findById(id){
  return (await query('select * from orders where id=$1',[id])).rows[0]||null;
}

async function adminList(filters={}){
  let where=['1=1'];
  let args=[];

  if(filters.status){
    args.push(filters.status);
    where.push(`o.status=$${args.length}`);
  }

  if(filters.search){
    args.push(`%${filters.search}%`);
    where.push(
      `(o.order_number ilike $${args.length} or p.username ilike $${args.length})`
    );
  }

  const lim=safeLimit(filters.limit,50);
  const off=safeOffset(filters.offset);

  args.push(lim);
  args.push(off);

  return (
    await query(
      `select o.*,p.username,p.email
       from orders o
       join profiles p on p.id=o.user_id
       where ${where.join(' and ')}
       order by o.created_at desc
       limit $${args.length-1}
       offset $${args.length}`,
      args
    )
  ).rows;
}

async function countAdmin(filters={}){
  let where=['1=1'];
  let args=[];

  if(filters.status){
    args.push(filters.status);
    where.push(`o.status=$${args.length}`);
  }

  if(filters.search){
    args.push(`%${filters.search}%`);
    where.push(
      `(o.order_number ilike $${args.length} or p.username ilike $${args.length})`
    );
  }

  return Number(
    (
      await query(
        `select count(*)::int count
         from orders o
         join profiles p on p.id=o.user_id
         where ${where.join(' and ')}`,
        args
      )
    ).rows[0].count
  );
}

module.exports={
  listForUser,
  countForUser,
  dashboardChartsForUser,
  listItemsForUser,
  countItemsForUser,
  findForUser,
  findById,
  adminList,
  withTransaction,
  countAdmin
};
