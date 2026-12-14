const {requestPath}=require('../utils/request-path');
const products = require('../services/product/product.service');
const categories = require('../repositories/categories.repository');
const services = require('../services/service/service.service');
const notifications = require('../services/notification/notification.service');
const profile = require('../services/profile/profile.service');
const orderService = require('../services/order/order.service');
const cart = require('../services/cart/cart.service');
const productReviews=require('../repositories/product-reviews.repository');
const wallet = require('../services/wallet/wallet.service');
const tickets = require('../services/support/ticket.service');
const faqRepo = require('../repositories/faq.repository');
const infoRepo = require('../repositories/information.repository');
const analytics = require('../services/analytics/analytics.service');
const settings = require('../services/settings/settings.service');
const { query } = require('../config/database');
const { isConfigured, loadEnv } = require('../config/env');
const storage = require('../config/storage');
const auth = require('../services/auth/auth.service');
const messages = require('../services/support/message.service');
const {safeNextPath}=require('../utils/url');
const {setAuthSession}=require('../utils/auth-session');
const {pageParams,paginationUrl}=require('../utils/pagination');
const {paginationMeta}=require('../utils/pagination-meta');
const {createSeo}=require('../utils/seo');

const OWNER_PAGE_SIZE=10;

function ownerPager(req){
  return pageParams({
    page:req.query.page,
    limit:OWNER_PAGE_SIZE
  });
}

function base(req, extra={}) {
  const data={
    title:"Jyyr Store",
    req,
    csrfToken:req.csrfToken?.() || null,
    paginationUrl:(param,page,query={})=>
      paginationUrl(req,param,page,query),
    ...extra
  };
  data.seo=createSeo(req,{
    appName:loadEnv().APP_NAME,
    appUrl:loadEnv().APP_URL,
    title:data.title,
    product:data.product,
    providerProduct:data.providerProduct,
    categories:data.categories,
    view:data.view,
    legalTitle:data.legalTitle
  });
  return data;
}
function configurationPage(req,res) {
  const env = loadEnv();
  return res.status(503).render('app', base(req, { title:'Configuration Required', view:'pages/configuration', configured:false, env:{nodeEnv:env.NODE_ENV, appUrl:env.APP_URL} }));
}
async function home(req,res,next){
  if(!isConfigured()) return configurationPage(req,res);
  try {
    const sprintpediaRepo=require('../repositories/sprintpedia-catalog.repository');
    const [homeData,sprintpediaCategories]=await Promise.all([
      products.homepageHighlights(6),
      sprintpediaRepo.listPlatformCategories({includeInactive:false})
    ]);
    const cat=homeData.categories;
    const publicAssetBucket=loadEnv().PUBLIC_ASSET_BUCKET;
    const sprintpediaCatalog=sprintpediaCategories
      .filter(category=>category.is_platform&&category.category_key!=='sprintpedia-unmapped');
    const subcategoryGroups=homeData.groups.map(group=>({
      category:group.category,
      total:group.total,
      products:group.products.map(p=>({
        ...p,
        thumbnail_url:p.thumbnail_path
          ? storage.publicUrl(publicAssetBucket,p.thumbnail_path)
          : null
      }))
    }));
    res.render('app', base(req,{
      view:'pages/home',
      categories:cat,
      subcategoryGroups,
      sprintpediaCatalog
    }));
  } catch(e){ next(e); }
}
async function store(req,res,next){
  try{
    const displayRepo=require('../repositories/dwigital-display.repository');
    const sprintpediaRepo=require('../repositories/sprintpedia-catalog.repository');

    const [data,publicCatalog,sprintpediaRows,sprintpediaCategories]=await Promise.all([
      products.catalog({
        ...req.query,
        limit:20
      }),
      displayRepo.listPublicCatalog(),
      sprintpediaRepo.listVisibleCatalog({orderabilityEnabled:loadEnv().SPRINTPEDIA_ORDERABILITY_ENABLED}),
      sprintpediaRepo.listPlatformCategories({includeInactive:false})
    ]);

    const publicAssetBucket=loadEnv().PUBLIC_ASSET_BUCKET;

    data.items=data.items.map(p=>({
      ...p,
      thumbnail_url:p.thumbnail_path
        ? storage.publicUrl(
            publicAssetBucket,
            p.thumbnail_path
          )
        : null
    }));

    const providerCatalog=publicCatalog.map(root=>({
      ...root,
      subcategories:root.subcategories.map(category=>({
        ...category,
        products:category.products.map(product=>({
          ...product,
          cover_url:product.cover_path
            ? storage.publicUrl(publicAssetBucket,product.cover_path)
            : null,
          variants:product.variants.map(variant=>({
            ...variant,
            icon_url:variant.icon_path
              ? storage.publicUrl(publicAssetBucket,variant.icon_path)
              : null
          }))
        }))
      }))
    }));

    const sprintpediaCatalog=sprintpediaCategories
      .filter(category=>category.is_platform&&category.category_key!=='sprintpedia-unmapped')
      .map(platform=>({
        ...platform,
        products:sprintpediaCategories
          .filter(category=>!category.is_platform&&category.platform_key===platform.category_key)
          .map(category=>({
            category_key:category.category_key,
            category_name:sprintpediaRows.find(row=>row.category_key===category.category_key)?.product_name||category.name,
            variants:sprintpediaRows
              .filter(row=>row.category_key===category.category_key)
              .map(row=>({
                ...row,
                cover_url:row.cover_path?storage.publicUrl(publicAssetBucket,row.cover_path):null,
                icon_url:row.icon_path?storage.publicUrl(publicAssetBucket,row.icon_path):null
              }))
          })).map(product=>({
            ...product,
            minimum_supplier_price_per_thousand:product.variants.length
              ?Math.min(...product.variants.map(variant=>Number(variant.supplier_price)))
              :null
          }))
      }));

    res.render(
      'app',
      base(req,{
        view:'pages/store',
        ...data,
        providerCatalog,
        sprintpediaCatalog,
        storePagination:
          paginationMeta(
            data.total,
            data.page,
            data.limit
          )
      })
    );
  }catch(e){
    next(e);
  }
}

async function sprintpediaProductDetail(req,res,next){
  try{
    const {SPRINTPEDIA_MARKUP_PERCENT,calculateOrderPrice}=require('../services/sprintpedia/order.service');
    const {BUATQRIS_MINIMUM_AMOUNT,BUATQRIS_MAXIMUM_AMOUNT}=require('../config/payment');
    const {
      sortSprintpediaDisplayGroups,
      sortSprintpediaServicesByPrice,
      formatSprintpediaServiceLabel
    }=require('../services/sprintpedia/catalog.service');
    const legacyCategoryKey=typeof req.params.categoryKey==='string';
    const requestedKey=String(req.params.platformSlug??req.params.categoryKey??'');
    const key=legacyCategoryKey?requestedKey:`sprintpedia-platform-${requestedKey}`;
    const repository=require('../repositories/sprintpedia-catalog.repository');
    const env=loadEnv();
    const platformCategories=await repository.listPlatformCategories({includeInactive:false});
    const platform=platformCategories.find(item=>item.is_platform&&item.category_key===key);
    if(!platform){
      const product=await repository.findOwnerProduct(key);
      if(product?.is_active&&product.category_active&&product.platform_active&&product.platform_category_key){
        const platformSlug=String(product.platform_category_key).replace(/^sprintpedia-platform-/,'');
        const query=`?group=${encodeURIComponent(key)}`;
        return res.redirect(301,`/store/ssm-panel-${encodeURIComponent(platformSlug)}${query}`);
      }
      const error=new Error('Produk SSM Panel tidak ditemukan.');
      error.status=404;error.expose=true;throw error;
    }
    if(legacyCategoryKey){
      const platformSlug=String(platform.category_key).replace(/^sprintpedia-platform-/,'');
      const queryIndex=String(req.originalUrl||'').indexOf('?');
      const query=queryIndex>=0?String(req.originalUrl).slice(queryIndex):'';
      return res.redirect(301,`/store/ssm-panel-${encodeURIComponent(platformSlug)}${query}`);
    }
    const orderabilityEnabled=env.SPRINTPEDIA_ORDERABILITY_ENABLED===true;
    const {getSprintpediaCheckoutReadiness}=require('../services/sprintpedia/order.service');
    const readiness=getSprintpediaCheckoutReadiness(env);
    const checkoutPrerequisites=readiness.checkout.ready;
    const buatQrisAvailable=readiness.buatQrisCheckout.ready;
    const walletState=req.user?.id?await wallet.get(req.user.id):null;
    const walletBalance=walletState?.balance===undefined||walletState?.balance===null
      ?null:Number(walletState.balance);
    const rows=await repository.listVisibleCatalog({orderabilityEnabled,preserveProviderOrder:true});
    const platformRows=rows.filter(row=>row.platform_key===platform.category_key);
    const sprintpediaOrdersRepository=require('../repositories/sprintpedia-orders.repository');
    const [orderStatistics,recentProviderOrders]=await Promise.all([
      sprintpediaOrdersRepository.getPlatformOrderStatistics(platform.category_key),
      sprintpediaOrdersRepository.getRecentPlatformOrders(platform.category_key,{limit:3})
    ]);
    const grouped=new Map();
    for(const row of platformRows){
      if(!grouped.has(row.category_key)){
        grouped.set(row.category_key,{
          category_key:row.category_key,
          provider_category:row.provider_category,
          display_name:row.provider_category,
          services:[]
        });
      }
      let initialQuote=null;
      try{
        initialQuote=calculateOrderPrice(row,row.minimum_quantity);
      }catch{
        initialQuote=null;
      }
      grouped.get(row.category_key).services.push({
        ...row,
        initial_price_quote:initialQuote,
        orderable:checkoutPrerequisites&&row.is_orderable===true
      });
    }
    const groups=sortSprintpediaDisplayGroups(Array.from(grouped.values()))
      .map(group=>({...group,services:sortSprintpediaServicesByPrice(group.services)}));
    const requestedGroup=String(req.query.group||'');
    const selectedGroupKey=groups.some(group=>group.category_key===requestedGroup)
      ?requestedGroup:(groups[0]?.category_key||'');
    res.render('app',base(req,{
      title:`SSM Panel ${platform.name}`,
      view:'pages/sprintpedia-product-detail',
      headerWalletBalance:walletBalance,
      sprintpediaMarkupPercent:SPRINTPEDIA_MARKUP_PERCENT,
      sprintpediaServiceLabel:formatSprintpediaServiceLabel,
      sprintpediaPlatform:{
        ...platform,
        platforms:platformCategories.filter(item=>
          item.is_platform&&item.is_active&&item.category_key!=='sprintpedia-unmapped'
        ),
        groups,
        order_statistics:orderStatistics,
        recent_provider_orders:recentProviderOrders,
        selected_group_key:selectedGroupKey,
        checkout_prerequisites:checkoutPrerequisites,
        buatqris_available:buatQrisAvailable,
        buatqris_minimum_amount:BUATQRIS_MINIMUM_AMOUNT,
        buatqris_maximum_amount:BUATQRIS_MAXIMUM_AMOUNT,
        wallet_balance:Number.isSafeInteger(walletBalance)&&walletBalance>=0?walletBalance:null,
        wallet_ready:Boolean(req.user?.id&&checkoutPrerequisites&&Number.isSafeInteger(walletBalance)&&walletBalance>=0),
        checkout_readiness:readiness
      }
    }));
  }catch(error){next(error);}
}

function sprintpediaOrderingGuide(req,res){
  return res.render('app',base(req,{
    title:'Cara Pemesanan SSM Panel',
    view:'pages/sprintpedia-ordering-guide'
  }));
}

async function dwigitalProductDetail(req,res,next){
  try{
    const type=String(req.params.type||'').trim().toLowerCase();
    const productId=String(req.params.productId||'').trim();

    const notFound=()=>{
      const error=new Error('Produk Dwigital tidak ditemukan.');
      error.status=404;
      error.expose=true;
      return error;
    };

    if(
      !['digital','game'].includes(type)||
      !/^[A-Za-z0-9_-]{1,128}$/.test(productId)
    ){
      throw notFound();
    }

    const displayRepo=require('../repositories/dwigital-display.repository');
    const providerProduct=await displayRepo.findProviderProduct(
      type,
      productId,
      {publicOnly:true}
    );

    if(
      !providerProduct||
      !Array.isArray(providerProduct.variants)||
      !providerProduct.variants.length
    ){
      throw notFound();
    }

    const reviewPager=pageParams({
      page:req.query.reviewPage,
      limit:5
    });

    const [
      dwigitalReviews,
      dwigitalReviewSummary
    ]=await Promise.all([
      productReviews.listForDwigitalProduct(type,productId,{
        limit:reviewPager.limit,
        offset:reviewPager.offset
      }),
      productReviews.summaryForDwigitalProduct(type,productId)
    ]);

    const publicAssetBucket=loadEnv().PUBLIC_ASSET_BUCKET;

    providerProduct.cover_url=providerProduct.cover_path
      ? storage.publicUrl(publicAssetBucket,providerProduct.cover_path)
      : null;

    providerProduct.variants=providerProduct.variants.map(variant=>({
      ...variant,
      icon_url:variant.icon_path
        ? storage.publicUrl(publicAssetBucket,variant.icon_path)
        : null
    }));

    // Catat view sebelum membaca katalog agar metrik terbaru terbaca.
    const viewCount=await displayRepo.recordProviderProductView(
      type,
      productId
    );

    const publicCatalog=await displayRepo.listPublicCatalog();

    const catalogProducts=publicCatalog.flatMap(root=>
      root.subcategories.flatMap(category=>
        category.products.map(product=>({
          ...product,
          category_key:category.category_key,
          category_name:category.name,
          root_key:root.category_key
        }))
      )
    );

    const currentCatalogProduct=catalogProducts.find(product=>
      product.provider_type===type&&
      product.provider_product_id===productId
    );

    providerProduct.view_count=Number(
      viewCount??currentCatalogProduct?.view_count??0
    );

    providerProduct.purchase_count=Number(
      currentCatalogProduct?.purchase_count||0
    );

    const recommendationProducts=catalogProducts
      .filter(product=>
        product.provider_type!==type||
        product.provider_product_id!==productId
      )
      .map(product=>({
        ...product,
        cover_url:product.cover_path
          ? storage.publicUrl(publicAssetBucket,product.cover_path)
          : null
      }));

    const relatedProducts=recommendationProducts
      .filter(product=>
        product.category_key===providerProduct.category_key
      )
      .slice(0,4);

    const bestSellerProducts=recommendationProducts
      .filter(product=>Number(product.purchase_count)>0)
      .sort((a,b)=>
        Number(b.purchase_count)-Number(a.purchase_count)||
        Number(b.view_count)-Number(a.view_count)
      )
      .slice(0,4);
    const headerWallet=req.user?.id?await wallet.get(req.user.id):null;

    return res.render(
      'app',
      base(req,{
        title:`${providerProduct.display_name} | Jyyr Store`,
        view:'pages/dwigital-product-detail',
        headerWalletBalance:headerWallet?.balance??null,
        providerProduct,
        relatedProducts,
        bestSellerProducts,
        dwigitalReviews,
        dwigitalReviewTotal:dwigitalReviewSummary.reviewCount,
        dwigitalReviewSummary,
        dwigitalReviewsPagination:paginationMeta(
          dwigitalReviewSummary.reviewCount,
          reviewPager.page,
          reviewPager.limit
        ),
        isAuthenticated:Boolean(req.user?.id),
      })
    );
  }catch(error){
    next(error);
  }
}

async function productDetail(req,res,next){
  try{
    const product=await products.detailBySlug(
      req.params.slug,
      req.user?.id
    );

    const reviewPager=pageParams({
      page:req.query.reviewPage,
      limit:5
    });

    let recipientContact=null;
    let recipientCountries=[];

    const [
      reviews,
      reviewsTotal,
      reviewSummary,
      relatedData,
      bestSellerData
    ]=await Promise.all([
      productReviews.listForProduct(
        product.id,
        {
          limit:reviewPager.limit,
          offset:reviewPager.offset
        }
      ),
      productReviews.countForProduct(product.id),
      productReviews.summaryForProduct(product.id),
      products.catalog({
        category:product.category_slug||'',
        sort:'position',
        limit:6
      }),
      products.catalog({
        sort:'popular',
        limit:6
      })
    ]);

    if(req.user?.id){
      const {countryOptions}=require('../utils/recipient-contact');
      const userCart=await cart.get(req.user.id);
      recipientContact=userCart.recipientContact||null;
      recipientCountries=countryOptions();
    }
    const headerWallet=req.user?.id?await wallet.get(req.user.id):null;

    const mapThumbnail=items=>items
      .filter(item=>String(item.id)!==String(product.id))
      .map(item=>({
        ...item,
        thumbnail_url:item.thumbnail_path
          ? storage.publicUrl(
              loadEnv().PUBLIC_ASSET_BUCKET,
              item.thumbnail_path
            )
          : null
      }));

    const relatedProducts=mapThumbnail(
      relatedData.items
    ).slice(0,4);

    const bestSellerProducts=mapThumbnail(
      bestSellerData.items
    ).slice(0,4);

    if(product.thumbnail_path){
      product.thumbnail_url=storage.publicUrl(
        loadEnv().PUBLIC_ASSET_BUCKET,
        product.thumbnail_path
      );
    }

    res.render(
      'app',
      base(req,{
        view:'pages/product-detail',
        headerWalletBalance:headerWallet?.balance??null,
        product,
        recipientContact,
        recipientCountries,
        reviews,
        reviewSummary,
        reviewTotal:reviewsTotal,
        reviewsPagination:paginationMeta(
          reviewsTotal,
          reviewPager.page,
          reviewPager.limit
        ),
        relatedProducts,
        bestSellerProducts
      })
    );
  }catch(e){
    next(e);
  }
}
async function dashboard(req,res,next){
  try{
    const orderPager=pageParams({
      page:req.query.page,
      limit:5
    });
    const walletPager=pageParams({
      page:req.query.walletPage,
      limit:5
    });
    const ordersRepo=require('../repositories/orders.repository');
    const [p,n,c,o,orderTotal,announcements,chartData,mut,mutationTotal]=await Promise.all([
      profile.get(req.user.id),
      notifications.list(req.user.id),
      cart.get(req.user.id),
      orderService.getUserOrderItems(req.user.id,{
        limit:orderPager.limit,
        offset:orderPager.offset
      }),
      ordersRepo.countItemsForUser(req.user.id),
      infoRepo.listPublic(),
      ordersRepo.dashboardChartsForUser(req.user.id),
      wallet.mutations(req.user.id,walletPager.limit,walletPager.offset),
      wallet.countMutations(req.user.id)
    ]);

    const statusNames={
      PENDING:'Pending',
      PROCESSING:'Processing',
      PARTIAL:'Partial',
      FAILED:'Error',
      CANCELLED:'Error',
      EXPIRED:'Expired',
      REFUNDED:'Refund',
      PAID:'Processing',
      COMPLETED:'Success'
    };
    const statusTotals=new Map();
    for(const row of chartData.statuses){
      const name=statusNames[row.status]||'Other';
      statusTotals.set(name,(statusTotals.get(name)||0)+Number(row.total));
    }
    const statusOrder=['Pending','Processing','Partial','Error','Expired','Refund','Success','Other'];
    const dashboardOrderStatuses=statusOrder
      .filter(name=>statusTotals.has(name))
      .map(name=>({name,total:statusTotals.get(name)}));
    const dashboardRevenueMonths=chartData.revenue.map(row=>{
      const month=new Date(row.month_start);
      return {
        label:new Intl.DateTimeFormat('id-ID',{month:'short'}).format(month),
        year:month.getFullYear(),
        amount:Number(row.amount)
      };
    });

    res.render(
      'app',
      base(req,{
        view:'pages/dashboard',
        profile:p,
        notifications:n.slice(0,6),
        cart:c,
        orders:o,
        dashboardOrderStatuses,
        dashboardRevenueMonths,
        ordersPagination:
          paginationMeta(
            orderTotal,
            orderPager.page,
            orderPager.limit
          ),
        mutations:mut,
        mutationsPagination:paginationMeta(
          mutationTotal,
          walletPager.page,
          walletPager.limit
        ),
        announcements:announcements.slice(0,5)
      })
    );
  }catch(e){
    next(e);
  }
}
async function cartPage(req,res,next){
  try{
    const {
      countryOptions
    }=require('../utils/recipient-contact');

    res.render(
      'app',
      base(req,{
        view:'pages/cart',
        cart:await cart.get(req.user.id),
        recipientCountries:countryOptions()
      })
    );
  }catch(e){
    next(e);
  }
}
async function checkout(req,res,next){
  try{
    if(String(req.query.dwigital||'')==='1'){
      const draft=req.session?.dwigitalCheckout;
      const createdAt=Number(draft?.createdAt);

      if(
        !draft||
        String(draft.userId)!==String(req.user.id)||
        !Number.isFinite(createdAt)||
        createdAt>Date.now()||
        Date.now()-createdAt>30*60*1000
      ){
        if(req.session?.dwigitalCheckout){
          delete req.session.dwigitalCheckout;
        }
        return res.redirect('/store');
      }

      const type=String(draft.type||'').trim().toLowerCase();
      const productId=String(draft.productId||'').trim();
      const variantId=String(draft.variantId||'').trim();

      if(
        !['digital','game'].includes(type)||
        !/^[A-Za-z0-9_-]{1,128}$/.test(productId)||
        !/^[A-Za-z0-9_-]{1,128}$/.test(variantId)
      ){
        delete req.session.dwigitalCheckout;
        return res.redirect('/store');
      }

      const detailUrl=
        '/store/dwigital/'+type+'/'+encodeURIComponent(productId);

      const displayRepo=require('../repositories/dwigital-display.repository');
      const providerProduct=await displayRepo.findProviderProduct(
        type,
        productId,
        {publicOnly:true}
      );

      const variant=(providerProduct?.variants||[]).find(
        item=>String(item.variant_id)===variantId
      );

      if(
        !providerProduct||
        !variant||
        variant.is_visible!==true||
        providerProduct.is_visible===false
      ){
        delete req.session.dwigitalCheckout;
        return res.redirect('/store');
      }

      const fields=Array.isArray(variant.fields)?variant.fields:[];
      const targetField=fields.find(field=>field?.name==='target');
      const zoneField=fields.find(field=>field?.name==='target_zone');

      const unsupportedField=fields.some(
        field=>
          field?.required===true&&
          !['target','target_zone'].includes(String(field.name||''))
      );

      const priceUnit=String(variant.price_unit||'per_order').toLowerCase();
      const extraField=String(variant.extra_field||'').trim();
      const price=Number(variant.retail_price||0);

      if(
        priceUnit!=='per_order'||
        extraField||
        unsupportedField||
        !Number.isSafeInteger(price)||
        price<=0
      ){
        delete req.session.dwigitalCheckout;
        return res.redirect(detailUrl);
      }

      const target=String(draft.target||'').trim();
      const targetZone=String(draft.targetZone||'').trim();

      const zoneRequired=
        ['true','1','yes'].includes(
          String(variant.zone_required||'').toLowerCase()
        )||
        zoneField?.required===true;

      const zoneVisible=zoneRequired||Boolean(zoneField);

      if(!target||(zoneRequired&&!targetZone)){
        delete req.session.dwigitalCheckout;
        return res.redirect(detailUrl);
      }

      const walletState=await wallet.get(req.user.id);
      const walletSufficient=
        Number(walletState?.balance||0)>=price;

      const preview={
        items:[{
          id:null,
          name:providerProduct.display_name,
          variant_label:variant.display_name||variant.source_name||'Varian',
          quantity:1,
          price,
          lineTotal:price,
          variant_icon_path:variant.icon_path||null,
          thumbnail_path:providerProduct.cover_path||null
        }],
        total:price,
        directBuyNow:true,
        buyNowProductId:null,
        buyNowVariantId:null,
        dwigital:{
          type,
          productId,
          variantId,
          target,
          targetZone,
          targetLabel:
            targetField?.label||variant.target_label||'Target',
          zoneLabel:
            zoneField?.label||variant.zone_label||'Zone',
          zoneVisible,
          detailUrl
        }
      };

      return res.render(
        'app',
        base(req,{
          view:'pages/checkout',
          preview,
          wallet:walletState,
          walletSufficient,
          selectedPaymentMethod:walletSufficient?'BALANCE':'GATEWAY',
          isOwner:req.profile?.role==='OWNER',
          sandboxAvailable:false
        })
      );
    }

    const buyNowProductId=
      String(req.query.buy_now||'').trim()||null;

    const buyNowVariantId=String(req.query.variant_id||'').trim()||null;
    const preview=await orderService.preview(
      req.user.id,
      {buyNowProductId,buyNowVariantId}
    );
    const walletState=await wallet.get(req.user.id);
    const walletSufficient=
      Number(walletState?.balance||0)>=Number(preview.total||0);

    const env=loadEnv();
    const requested=String(req.query.payment||'').toUpperCase();
    const isOwner=req.profile?.role==='OWNER';
    const providerName=String(env.PAYMENT_PROVIDER||'generic-json').toLowerCase();

    const sandboxAvailable=Boolean(
      isOwner &&
      providerName==='buatqris' &&
      (
        env.NODE_ENV!=='production' ||
        env.BUATQRIS_ALLOW_PRODUCTION_SANDBOX
      )
    );

    const selectedPaymentMethod=
      requested==='SANDBOX' && sandboxAvailable
        ? 'SANDBOX'
        : ['LIVE','GATEWAY'].includes(requested)
          ? 'LIVE'
          : walletSufficient
            ? 'BALANCE'
            : 'LIVE';

    res.render(
      'app',
      base(req,{
        view:'pages/checkout',
        preview,
        wallet:walletState,
        walletSufficient,
        selectedPaymentMethod,
        isOwner,
        sandboxAvailable
      })
    );
  }catch(e){
    next(e);
  }
}
async function orders(req,res,next){
  try{
    const pager=pageParams({
      page:req.query.page,
      limit:5
    });

    const ordersRepo=require('../repositories/orders.repository');

    const [items,total]=await Promise.all([
      orderService.getUserOrderItems(
        req.user.id,
        {
          limit:pager.limit,
          offset:pager.offset
        }
      ),
      ordersRepo.countItemsForUser(req.user.id)
    ]);

    res.render(
      'app',
      base(req,{
        view:'pages/orders',
        orders:items,
        ordersPagination:
          paginationMeta(
            total,
            pager.page,
            pager.limit
          )
      })
    );
  }catch(e){
    next(e);
  }
}

async function orderDetail(req,res,next){
  try{
    const orderId=String(req.params.id||'').trim();

    if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(orderId)){
      const e=new Error('Order not found.');
      e.status=404;
      e.expose=true;
      throw e;
    }

    const order=await require('../repositories/orders.repository').findForUser(
      orderId,
      req.user.id
    );

    if(!order){
      const e=new Error('Order not found.');
      e.status=404;
      e.expose=true;
      throw e;
    }


    const dwigitalOrder=await require('../services/dwigital/purchase.service')
      .createDwigitalPurchaseService()
      .getOrderForUser(orderId,req.user.id);

    if(dwigitalOrder){
      const storedPayment=await require('../repositories/payments.repository')
        .findLatestForOrderForUser(orderId,req.user.id);

      const isBalanceOrder=
        String(order.payment_method||'').trim().toUpperCase()==='BALANCE';

      const payment=isBalanceOrder
        ? {
            payment_method:'BALANCE',
            provider:'wallet',
            amount:order.total,
            raw_reference:{paymentMode:'BALANCE'},
            reference:order.order_number,
            status:'COMPLETED',
            created_at:order.paid_at||order.created_at
          }
        : storedPayment;

      return res.render(
        'app',
        base(req,{
          title:'Detail Pesanan Digital',
          view:'pages/order-detail',
          order,
          dwigitalOrder,
          payment
        })
      );
    }

    const sprintpediaOrder=await require('../services/sprintpedia/order.service')
      .getSupplierOrderForUser({orderId,userId:req.user.id});
    if(sprintpediaOrder){
      const storedPayment=await require('../repositories/payments.repository')
        .findLatestForOrderForUser(orderId,req.user.id);
      const payment=String(order.payment_method||'').trim().toUpperCase()==='BALANCE'
        ? {payment_method:'BALANCE',provider:'wallet',amount:order.total,
          raw_reference:{paymentMode:'BALANCE'},reference:order.order_number,
          status:'COMPLETED',created_at:order.paid_at||order.created_at}
        : storedPayment;
      return res.render('app',base(req,{
        title:'Detail Pesanan SSM Panel',
        view:'pages/order-detail',order,sprintpediaOrder,payment
      }));
    }

    if(!['PAID','PROCESSING','COMPLETED','REFUNDED'].includes(
      String(order.status||'').trim().toUpperCase()
    )){
      return res.redirect('/orders?notice=order-payment-required');
    }

    const productRepo=require('../repositories/products.repository');
    const accessControl=require('../services/delivery/access-control.service');

    const [orderContents,ownedProductIds]=await Promise.all([
      productRepo.contentsForOrder(order.items),
      accessControl.accessibleProductsForOrder(
        req.user.id,
        order.id,
        order.items.map(item=>item.product_id)
      )
    ]);

    const itemKey=(productId,variantId)=>`${productId}:${variantId||''}`;
    const contentsByItem=new Map();

    for (const content of orderContents) {
      const key=itemKey(
        content.requested_product_id,
        content.requested_variant_id
      );
      const scoped=contentsByItem.get(key)||[];
      scoped.push(content);
      contentsByItem.set(key,scoped);
    }

    const items=[];

    for (const item of order.items) {
      const contents=contentsByItem.get(
        itemKey(item.product_id,item.variant_id)
      )||[];
      const owned=ownedProductIds.has(item.product_id);

      const published=
        String(item.product_status||'').toUpperCase()==='PUBLISHED';

      const mappedContents=await Promise.all(
        contents.map(async content=>{
          const allowed=
            (!content.variant_id && published && content.access_type==='PUBLIC') ||
            (!content.variant_id && published && content.access_type==='PREVIEW' && content.is_preview) ||
            owned;

          let preview_url=null;

          if(allowed && content.storage_path){
            const bucket=
              content.storage_path.startsWith('public-assets/')
                ? loadEnv().PUBLIC_ASSET_BUCKET
                : loadEnv().PRIVATE_PRODUCT_BUCKET;

            preview_url=await storage.signedUrl(
              bucket,
              content.storage_path.replace(/^public-assets\//,''),
              loadEnv().SIGNED_URL_EXPIRATION
            ).catch(()=>null);
          }

          return {
            ...content,
            allowed,
            preview_url
          };
        })
      );

      items.push({
        ...item,
        contents:mappedContents
      });
    }

    const storedPayment=await require('../repositories/payments.repository').findLatestForOrderForUser(
      orderId,
      req.user.id
    );
    const isBalanceOrder=String(order.payment_method||'').trim().toUpperCase()==='BALANCE';
    const payment=isBalanceOrder
      ? {
          payment_method:'BALANCE',
          provider:'wallet',
          amount:order.total,
          raw_reference:{paymentMode:'BALANCE'},
          reference:order.order_number,
          status:'COMPLETED',
          created_at:order.paid_at||order.created_at
        }
      : storedPayment;
    const viewOrder={...order,items};
    res.render(
      'app',
      base(req,{
        view:'pages/order-detail',
        order:viewOrder,
        payment
      })
    );
  }catch(e){
    next(e);
  }
}
async function history(req,res,next){
  try{
    const orderPager=pageParams({
      page:req.query.ordersPage,
      limit:5
    });

    const mutationPager=pageParams({
      page:req.query.mutationsPage,
      limit:5
    });

    const [
      orders,
      orderTotal,
      mutations,
      mutationTotal
    ]=await Promise.all([
      orderService.getUserOrderItems(
        req.user.id,
        {
          limit:orderPager.limit,
          offset:orderPager.offset
        }
      ),
      require('../repositories/orders.repository')
        .countItemsForUser(req.user.id),
      wallet.mutations(
        req.user.id,
        mutationPager.limit,
        mutationPager.offset
      ),
      wallet.countMutations(
        req.user.id
      )
    ]);

    res.render(
      'app',
      base(req,{
        view:'pages/history',
        orders,
        mutations,
        activeHistoryTab:
          req.query.tab==='mutations'
            ? 'mutations'
            : 'orders',
        ordersPagination:
          paginationMeta(
            orderTotal,
            orderPager.page,
            orderPager.limit
          ),
        mutationsPagination:
          paginationMeta(
            mutationTotal,
            mutationPager.page,
            mutationPager.limit
          )
      })
    );
  }catch(e){
    next(e);
  }
}
async function deposit(req,res,next){
  try{
    const pager=pageParams({
      page:req.query.page,
      limit:5
    });

    const depositsRepo=require('../repositories/deposits.repository');
    const depositService=require('../services/deposit/deposit.service');

    const [w,deposits,total,latestDeposits]=await Promise.all([
      wallet.get(req.user.id),
      depositService.list(
        req.user.id,
        {
          limit:pager.limit,
          offset:pager.offset
        }
      ),
      depositsRepo.countForUser(req.user.id),
      depositService.list(req.user.id,{limit:1,offset:0})
    ]);

    res.render(
      'app',
      base(req,{
        view:'pages/deposit',
        wallet:w,
        deposits,
        lastDeposit:latestDeposits[0]||null,
        depositsPagination:
          paginationMeta(
            total,
            pager.page,
            pager.limit
          )
      })
    );
  }catch(e){
    next(e);
  }
}

async function profilePage(req,res,next){
  try{
    const pager=pageParams({
      page:req.query.loginPage,
      limit:5
    });

    const [
      p,
      history,
      total
    ]=await Promise.all([
      profile.get(req.user.id),
      profile.loginHistory(
        req.user.id,
        {
          limit:pager.limit,
          offset:pager.offset
        }
      ),
      profile.countLoginHistory(
        req.user.id
      )
    ]);

    res.render(
      'app',
      base(req,{
        view:'pages/profile',
        profile:p,
        loginHistory:history,
        loginPagination:
          paginationMeta(
            total,
            pager.page,
            pager.limit
          )
      })
    );
  }catch(e){
    next(e);
  }
}
async function messagesPage(req,res,next){
  try{
    const pager=pageParams({
      page:req.query.page,
      limit:5
    });

    const messageRepo=require('../repositories/messages.repository');

    const [items,total]=await Promise.all([
      messages.list(
        req.user.id,
        {
          limit:pager.limit,
          offset:pager.offset
        }
      ),
      messageRepo.countForUser(req.user.id)
    ]);

    res.render(
      'app',
      base(req,{
        view:'pages/messages',
        messages:items,
        messagesPagination:
          paginationMeta(
            total,
            pager.page,
            pager.limit
          )
      })
    );
  }catch(e){
    next(e);
  }
}

async function messageDetail(req,res,next){
  try{
    const repo=require('../repositories/messages.repository');

    const seed=await repo.findForUser(
      req.params.id,
      req.user.id
    );

    if(!seed){
      const e=new Error('Message not found.');
      e.status=404;
      e.expose=true;
      throw e;
    }

    const thread=await repo.listThreadForUser(
      req.user.id
    );

    res.render(
      'app',
      base(req,{
        view:'pages/message-detail',
        message:seed,
        messages:thread
      })
    );
  }catch(e){
    next(e);
  }
}

async function ticketsPage(req,res,next){
  try{
    const pager=pageParams({
      page:req.query.page,
      limit:5
    });

    const ticketRepo=require('../repositories/tickets.repository');

    const [items,total]=await Promise.all([
      tickets.list(
        req.user.id,
        {
          limit:pager.limit,
          offset:pager.offset
        }
      ),
      ticketRepo.countForUser(req.user.id)
    ]);

    res.render(
      'app',
      base(req,{
        view:'pages/tickets',
        tickets:items,
        ticketsPagination:
          paginationMeta(
            total,
            pager.page,
            pager.limit
          )
      })
    );
  }catch(e){
    next(e);
  }
}

async function ticketDetail(req,res,next){try{const t=await tickets.detail(req.params.id,req.user.id);if(!t){const e=new Error('Ticket not found.');e.status=404;e.expose=true;throw e;}res.render('app',base(req,{view:'pages/ticket-detail',ticket:t}));}catch(e){next(e)}}
async function notificationsPage(req,res,next){
  try{
    const pager=pageParams({
      page:req.query.page,
      limit:5
    });

    const [
      items,
      total
    ]=await Promise.all([
      notifications.list(
        req.user.id,
        {
          limit:pager.limit,
          offset:pager.offset
        }
      ),
      notifications.count(
        req.user.id
      )
    ]);

    res.render(
      'app',
      base(req,{
        view:'pages/notifications',
        notifications:items,
        notificationsPagination:
          paginationMeta(
            total,
            pager.page,
            pager.limit
          )
      })
    );
  }catch(e){
    next(e);
  }
}
async function servicesPage(req,res,next){try{res.render('app',base(req,{view:'pages/services',services:await services.list(true)}));}catch(e){next(e)}}
async function topOrder(req,res,next){
  try{
    const [data,topCustomers,topDeposits]=await Promise.all([
      analytics.period('30d'),
      req.user?.id
        ? analytics.topCustomers()
        : Promise.resolve([]),
      req.user?.id
        ? analytics.topDeposits()
        : Promise.resolve([])
    ]);

    res.render(
      'app',
      base(req,{
        view:'pages/top-order',
        items:data.top,
        topCustomers,
        topDeposits
      })
    );
  }catch(e){
    next(e);
  }
}
async function faq(req,res,next){try{res.render('app',base(req,{view:'pages/faq',faqs:await faqRepo.listPublic()}));}catch(e){next(e)}}
async function security(req,res){res.render('app',base(req,{view:'pages/security'}))}
async function legal(req,res){const key=requestPath(req).slice(1);const titles={privacy:'Privacy Policy',terms:'Terms of Service',refund:'Refund Policy',dmca:'DMCA / Hak Cipta'}; res.render('app',base(req,{view:'pages/legal',legalKey:key,legalTitle:titles[key]||'Policy'}))}
async function search(req,res,next){try{res.render('app',base(req,{view:'pages/search',q:req.query.q||'',results:null}));}catch(e){next(e)}}
async function login(req,res){if(req.user)return res.redirect('/dashboard');res.render('app',base(req,{view:'pages/auth',mode:'login',error:req.query.error||'',success:req.query.success||'',nextPath:safeNextPath(req.query.next,'/dashboard')}))}
async function googleLogin(req,res,next){
 if(req.user)return res.redirect('/dashboard');

 try{
  const nextPath=safeNextPath(
   req.query.next,
   '/dashboard'
  );

  const callbackUrl=new URL(
   '/auth/callback',
   loadEnv().APP_URL
  );

  callbackUrl.searchParams.set('provider','google');
  callbackUrl.searchParams.set('next',nextPath);

  const destination=await auth.startGoogleOAuth(
   req.session,
   callbackUrl.toString()
  );

  await new Promise((resolve,reject)=>{
   req.session.save(error=>
    error?reject(error):resolve()
   );
  });

  return res.redirect(303,destination);
 }catch(error){
  if(error?.expose){
   return res.redirect(
    '/auth/login?error='+
    encodeURIComponent(error.message)
   );
  }

  return next(error);
 }
}

async function register(req,res){
 const verificationEmail=
  typeof req.query.email==='string'
   ?req.query.email.trim().slice(0,254)
   :'';

 const verificationStep=
  req.query.step==='verify'&&Boolean(verificationEmail);

 return res.render('app',base(req,{
  view:'pages/auth',
  mode:'register',
  verificationEmail,
  verificationStep,
  error:req.query.error||'',
  success:req.query.success||''
 }));
}
async function resetPassword(req,res){res.render('app',base(req,{view:'pages/auth',mode:'reset',error:req.query.error||'',success:req.query.success||''}))}
async function authCallback(req,res,next){
 try{
  const tokenHash=
   typeof req.query.token_hash==='string'
    ? req.query.token_hash.trim()
    : '';
  const authType=String(req.query.type||'').toLowerCase();

  if(tokenHash && authType==='recovery'){
   const d=await auth.verifyRecoveryToken(tokenHash);
   await setAuthSession(req,d);
   return res.redirect('/auth/reset-password');
  }

  if(!req.query.code){
   return res.redirect(
    '/auth/login?error='+
    encodeURIComponent('Kode autentikasi tidak tersedia.')
   );
  }

  const isGoogleOAuth=
   String(req.query.provider||'').toLowerCase()==='google';

  const d=isGoogleOAuth
   ?await auth.exchangeGoogleOAuthCode(
      req.query.code,
      req.session,
      {
       ip:req.ip,
       userAgent:req.get('user-agent')
      }
     )
   :await auth.exchangeCode(req.query.code);

  await setAuthSession(req,d);
  return res.redirect(safeNextPath(req.query.next));
 }catch(e){
  return next(e);
 }
}
async function paymentStatus(req,res,next){try{const p=await require('../services/payment/payment.service').getStatus(req.params.id,req.user.id);res.render('app',base(req,{view:'pages/payment',payment:p}));}catch(e){next(e)}}
async function delivery(req,res,next){
  try{
    const pager=pageParams({
      page:req.query.page,
      limit:5
    });

    const deliveryRepo=require('../repositories/delivery.repository');

    const [entitlements,total]=await Promise.all([
      deliveryRepo.entitlements(
        req.user.id,
        {
          limit:pager.limit,
          offset:pager.offset
        }
      ),
      deliveryRepo.countEntitlements(req.user.id)
    ]);

    res.render(
      'app',
      base(req,{
        view:'pages/delivery',
        entitlements:entitlements||[],
        deliveryPagination:
          paginationMeta(
            total,
            pager.page,
            pager.limit
          )
      })
    );
  }catch(e){
    next(e);
  }
}

async function ownerMessageDetail(req,res,next){
  try{
    const repo=require('../repositories/messages.repository');

    const seed=await repo.findForOwner(
      req.params.id
    );

    if(!seed){
      const e=new Error('Message not found.');
      e.status=404;
      e.expose=true;
      throw e;
    }

    const thread=await repo.listThreadForUser(
      seed.user_id
    );

    res.render(
      'app',
      base(req,{
        view:'owner/message-detail',
        message:seed,
        messages:thread
      })
    );
  }catch(e){
    next(e);
  }
}

async function ownerTicketDetail(req,res,next){
  try{
    const repo=require('../repositories/tickets.repository');
    const ticket=await repo.detail(req.params.id);

    if(!ticket){
      const e=new Error('Ticket not found.');
      e.status=404;
      e.expose=true;
      throw e;
    }

    res.render(
      'app',
      base(req,{
        view:'owner/ticket-detail',
        ticket
      })
    );
  }catch(e){
    next(e);
  }
}

function ownerPage(section){
  return async (req,res,next)=>{
    try{
      let data={};
      if(section==='dashboard'){
        const [dashboardData,analyticsData]=await Promise.all([
          analytics.dashboard(),
          analytics.period(
            req.query.period||'30d',
            req.query.from,
            req.query.to
          )
        ]);

        data.dashboard=dashboardData;
        data.analytics=analyticsData;
      }
      else if(section==='provider-products'){
        const requestedType=String(req.query.type||'');
        if(requestedType==='sprintpedia'){
          const sprintpedia=require('../repositories/sprintpedia-catalog.repository');
          data.sprintpediaMarkupPercent=require('../services/sprintpedia/order.service').SPRINTPEDIA_MARKUP_PERCENT;
          const search=String(req.query.search||'').trim();
          const pager=ownerPager(req);
          const productId=String(req.query.product||'').trim();
          const [providerProducts,total,providerCategories]=await Promise.all([
            sprintpedia.listOwnerProducts({search,limit:pager.limit,offset:pager.offset}),
            sprintpedia.countOwnerProducts({search}),
            sprintpedia.listPlatformCategories({includeInactive:true})
          ]);
          data.providerType='sprintpedia';
          data.providerSearch=search;
          data.providerProducts=providerProducts;
          data.providerCategories=providerCategories;
          data.providerProductTotal=total;
          data.ownerPagination=paginationMeta(total,pager.page,pager.limit);
          data.providerProduct=productId?await sprintpedia.findOwnerProduct(productId):null;
          if(productId&&!data.providerProduct){
            return res.redirect('/owner/provider-products?type=sprintpedia');
          }
          if(data.providerProduct){
            const bucket=loadEnv().PUBLIC_ASSET_BUCKET;
            data.providerProduct.cover_url=data.providerProduct.cover_path
              ?storage.publicUrl(bucket,data.providerProduct.cover_path):null;
            data.providerProduct.variants=data.providerProduct.variants.map(variant=>({
              ...variant,icon_url:variant.icon_path?storage.publicUrl(bucket,variant.icon_path):null
            }));
          }
        }else{
        const repo=require('../repositories/dwigital-display.repository');
        const type=requestedType==='game'?'game':'digital';
        const search=String(req.query.search||'').trim();
        const pager=ownerPager(req);
        const productId=String(req.query.product||'').trim();

        const [providerProducts,total,providerCategories]=await Promise.all([
          repo.listProviderProducts({
            type,
            search,
            limit:pager.limit,
            offset:pager.offset
          }),
          repo.countProviderProducts({type,search}),
          repo.listCategories({includeInactive:true})
        ]);

        data.providerType=type;
        data.providerSearch=search;
        data.providerProducts=providerProducts;
        data.providerCategories=providerCategories;
        data.providerProductTotal=total;
        data.ownerPagination=paginationMeta(
          total,
          pager.page,
          pager.limit
        );

        data.providerProduct=null;

        if(productId){
          const providerProduct=await repo.findProviderProduct(type,productId);

          if(!providerProduct){
            return res.redirect(
              '/owner/provider-products?type='+encodeURIComponent(type)
            );
          }

          const bucket=loadEnv().PUBLIC_ASSET_BUCKET;

          providerProduct.cover_url=providerProduct.cover_path
            ? storage.publicUrl(bucket,providerProduct.cover_path)
            : null;

          providerProduct.variants=providerProduct.variants.map(variant=>({
            ...variant,
            icon_url:variant.icon_path
              ? storage.publicUrl(bucket,variant.icon_path)
              : null
          }));

          data.providerProduct=providerProduct;
        }
        }
      }

      else if(section==='products'){
        const repo=require('../repositories/products.repository');
        const pager=ownerPager(req);

        data.items=await repo.adminList({
          ...req.query,
          limit:pager.limit,
          offset:pager.offset
        });

        const total=await repo.countAdmin(req.query);

        data.ownerPagination=
          paginationMeta(
            total,
            pager.page,
            pager.limit
          );

        data.categories=await categories.list(false);
      }

      else if(section==='create_produk'){
        data.categories=await categories.list(false);
      }
      else if(section==='edit_produk'||section==='content_produk'){
        const productId=String(req.query.id||'').trim();

        if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(productId)){
          return res.redirect('/owner/products');
        }

        const repo=require('../repositories/products.repository');
        data.ownerProduct=await repo.findById(productId);

        if(!data.ownerProduct){
          return res.redirect('/owner/products');
        }

        if(section==='edit_produk'){
          data.ownerProduct.variants=await repo.listVariants(productId);
          data.categories=await categories.list(false);
        }
      }
      else if(section==='categories'){ data.items=await categories.list(false); }
      else if(section==='orders'){
        const repo=require('../repositories/orders.repository');
        const pager=ownerPager(req);

        data.items=await repo.adminList({
          ...req.query,
          limit:pager.limit,
          offset:pager.offset
        });

        const total=await repo.countAdmin(req.query);

        data.ownerPagination=
          paginationMeta(
            total,
            pager.page,
            pager.limit
          );
      }

      else if(section==='payments'){
        const repo=require('../repositories/payments.repository');
        const pager=ownerPager(req);

        data.items=await repo.list({
          ...req.query,
          limit:pager.limit,
          offset:pager.offset
        });

        const total=await repo.countAdmin(req.query);

        data.ownerPagination=
          paginationMeta(
            total,
            pager.page,
            pager.limit
          );
      }

      else if(section==='deposits'){
        const repo=require('../repositories/deposits.repository');
        const pager=ownerPager(req);

        data.items=await repo.adminList({
          ...req.query,
          limit:pager.limit,
          offset:pager.offset
        });

        const total=await repo.countAdmin(req.query);

        data.ownerPagination=
          paginationMeta(
            total,
            pager.page,
            pager.limit
          );
      }

      else if(section==='refunds'){
        const repo=require('../repositories/refunds.repository');
        const pager=ownerPager(req);

        data.items=await repo.list({
          limit:pager.limit,
          offset:pager.offset
        });

        const total=await repo.count();

        data.ownerPagination=
          paginationMeta(
            total,
            pager.page,
            pager.limit
          );
      }

      else if(section==='users'){
        const repo=require('../repositories/users.repository');
        const pager=ownerPager(req);

        const filters={
          search:req.query.search||'',
          role:req.query.role||'',
          status:req.query.status||'',
          limit:pager.limit,
          offset:pager.offset
        };

        const [items,total]=await Promise.all([
          repo.list(filters),
          repo.count(filters)
        ]);

        data.items=items;

        data.ownerPagination=
          paginationMeta(
            total,
            pager.page,
            pager.limit
          );
      }

      else if(section==='roles'){ data.items=await require('../repositories/roles.repository').list(); }
      else if(section==='messages'){
        const repo=require('../repositories/messages.repository');
        const pager=ownerPager(req);

        data.items=await repo.listConversationsForOwner({
          limit:pager.limit,
          offset:pager.offset
        });

        const total=await repo.countConversationsForOwner();

        data.ownerPagination=
          paginationMeta(
            total,
            pager.page,
            pager.limit
          );
      }

      else if(section==='tickets'){
        const repo=require('../repositories/tickets.repository');
        const pager=ownerPager(req);

        data.items=await repo.adminList(
          req.query.status,
          {
            limit:pager.limit,
            offset:pager.offset
          }
        );

        const total=await repo.countAdmin(
          req.query.status
        );

        data.ownerPagination=
          paginationMeta(
            total,
            pager.page,
            pager.limit
          );
      }

      else if(section==='activity'){
        const repo=require('../repositories/audit.repository');
        const pager=ownerPager(req);

        data.items=await repo.list(
          pager.limit,
          pager.offset
        );

        const total=await repo.count();

        data.ownerPagination=
          paginationMeta(
            total,
            pager.page,
            pager.limit
          );
      }

      else if(section==='services'){ data.items=await services.list(false); }
      else if(section==='sprintpedia-finance'){
        data.sprintpediaFinancial=await require('../repositories/sprintpedia-financial.repository').listOwnerFinancialSummary();
        data.sprintpediaDeposits=await require('../repositories/sprintpedia-deposits.repository').listRecentProviderDeposits();
        const {getSprintpediaCheckoutReadiness}=require('../services/sprintpedia/order.service');
        data.sprintpediaCheckoutReadiness=getSprintpediaCheckoutReadiness(loadEnv());
      }
      else if(section==='dwigital-finance'){
        data.dwigitalFinance=await require('../services/dwigital/dwigital-finance.service')
          .createDwigitalFinanceService().getDashboard();
        data.title='Keuangan Dwigital | JYYR-STORE';
      }
      else if(section==='settings'){ data.items=await settings.ownerSettings(); data.maintenance=await settings.maintenance(); }
      else if(section==='maintenance'){ data.maintenance=await settings.maintenance(); }
      else if(section==='notifications'){
        const repo=require('../repositories/notification.repository');
        const pager=ownerPager(req);

        data.items=await repo.adminList({
          limit:pager.limit,
          offset:pager.offset
        });

        const total=await repo.countAdmin();

        data.ownerPagination=
          paginationMeta(
            total,
            pager.page,
            pager.limit
          );
      }

      else if(section==='reports'){ data.analytics=await analytics.period(req.query.period||'30d',req.query.from,req.query.to); }
      else if(section==='top-orders'){ data.items=(await analytics.period(req.query.period||'30d',req.query.from,req.query.to)).top; }
      else if(section==='login-history'){
        const pager=ownerPager(req);

        data.logins=(
          await query(
            'select * from login_history order by created_at desc limit $1 offset $2',
            [pager.limit,pager.offset]
          )
        ).rows;

        const total=Number(
          (
            await query(
              'select count(*)::int count from login_history'
            )
          ).rows[0].count
        );

        data.ownerPagination=
          paginationMeta(
            total,
            pager.page,
            pager.limit
          );
      }

      else if(section==='storage'){ data.storage={publicBucket:loadEnv().PUBLIC_ASSET_BUCKET,privateBucket:loadEnv().PRIVATE_PRODUCT_BUCKET,userBucket:loadEnv().USER_UPLOAD_BUCKET}; }
      else if(section==='system'){ data.system={node:process.version,environment:loadEnv().NODE_ENV,uptime:process.uptime(),configured:isConfigured()}; }
      else if(section==='faq'){ data.items=await faqRepo.listAll(); }
      else if(section==='information'){ data.items=await infoRepo.listAll(); }
      if(section==='messages'){
        return res.render(
          'app',
          base(req,{
            view:'owner/messages',
            messages:data.items||[],
            messagesPagination:data.ownerPagination
          })
        );
      }

      res.render('app',base(req,{view:'owner/index',ownerSection:section,...data}));
    }catch(e){next(e)}
  }
}
module.exports={home,store,dwigitalProductDetail,sprintpediaProductDetail,sprintpediaOrderingGuide,productDetail,dashboard,cartPage,checkout,orders,orderDetail,history,deposit,profilePage,messagesPage,messageDetail,ownerMessageDetail,ownerTicketDetail,ticketsPage,ticketDetail,notificationsPage,servicesPage,topOrder,faq,security,legal,search,login,googleLogin,register,resetPassword,authCallback,paymentStatus,delivery,ownerPage,configurationPage};
