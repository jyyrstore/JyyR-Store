const PAGE_COPY = {
  '/': ['Jyyr Store', 'Temukan produk digital dan layanan online di Jyyr Store. Nikmati proses pemesanan yang aman, praktis, dan cepat.', '/images/banners/brand-banner.jpg'],
  '/store': ['Store Jyyr Store', 'Jelajahi produk digital dan layanan online yang tersedia di Jyyr Store.', '/images/banners/brand-banner.jpg'],
  '/services': ['Layanan', 'Lihat layanan digital yang tersedia di Jyyr Store.', '/images/banners/brand-banner.jpg'],
  '/faq': ['Pertanyaan Umum', 'Temukan jawaban atas pertanyaan tentang produk dan layanan Jyyr Store.', '/images/banners/brand-banner.jpg'],
  '/security': ['Keamanan', 'Informasi tentang keamanan transaksi dan akun di Jyyr Store.', '/images/banners/brand-banner.jpg'],
  '/privacy': ['Kebijakan Privasi', 'Pelajari cara Jyyr Store menangani informasi dan privasi pengguna.', '/images/banners/brand-banner.jpg'],
  '/terms': ['Ketentuan Layanan', 'Baca ketentuan penggunaan produk dan layanan Jyyr Store.', '/images/banners/brand-banner.jpg'],
  '/refund': ['Kebijakan Refund', 'Informasi kebijakan pengembalian dana Jyyr Store.', '/images/banners/brand-banner.jpg'],
  '/dmca': ['DMCA / Hak Cipta', 'Informasi hak cipta dan pelaporan konten di Jyyr Store.', '/images/banners/brand-banner.jpg'],
  '/ssm-panel/cara-pemesanan': ['Cara Pemesanan SSM Panel', 'Panduan memesan layanan SSM Panel di Jyyr Store.', '/images/banners/brand-banner.jpg']
};

function cleanText(value, maxLength = 300) {
  return String(value || '').replace(/<[^>]*>/g, ' ').replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/[*_~`>#]/g, '').replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ').trim().slice(0, maxLength);
}

function absoluteUrl(value, baseUrl) {
  if (!value) return '';
  try {
    const url = new URL(value, baseUrl);
    return ['http:', 'https:'].includes(url.protocol) ? url.toString() : '';
  } catch {
    return '';
  }
}

function createSeo(req, { appName, appUrl, title, product, providerProduct, view, legalTitle, categories } = {}) {
  let configuredUrl = String(appUrl || '').replace(/\/$/, '');
  if (/^https?:\/\/localhost(?::\d+)?$/i.test(configuredUrl) && process.env.VERCEL) {
    const vercelHost = process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL;
    if (vercelHost) configuredUrl = `https://${vercelHost}`;
  }
  const baseUrl = configuredUrl;
  const pathname = String(req.path || '/').replace(/\/$/, '') || '/';
  const canonicalUrl = new URL(pathname, baseUrl);
  const canonical = absoluteUrl(canonicalUrl.toString(), baseUrl);
  let pageTitle = cleanText(title || appName, 160);
  let description;
  let image = '/images/banners/brand-banner.jpg';
  let type = 'website';
  let productJsonLd = null;

  if (product) {
    pageTitle = cleanText(product.name, 160);
    description = cleanText(product.description, 300) || `${pageTitle} tersedia di ${appName}.`;
    image = product.thumbnail_url || (product.thumbnail_path
      ? require('../config/storage').publicUrl(require('../config/env').loadEnv().PUBLIC_ASSET_BUCKET, product.thumbnail_path)
      : image);
    type = 'product';
    productJsonLd = {
      '@context': 'https://schema.org', '@type': 'Product', name: pageTitle,
      description, image: absoluteUrl(image, baseUrl), url: canonical,
      brand: { '@type': 'Brand', name: appName },
      offers: { '@type': 'Offer', url: canonical, priceCurrency: 'IDR', price: String(product.price || 0), availability: Number(product.stock) > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock' }
    };
  } else if (providerProduct) {
    pageTitle = cleanText(providerProduct.display_name || providerProduct.name, 160);
    description = cleanText(providerProduct.description, 300) || `${pageTitle} tersedia di ${appName}.`;
    image = providerProduct.cover_url || (providerProduct.cover_path
      ? require('../config/storage').publicUrl(require('../config/env').loadEnv().PUBLIC_ASSET_BUCKET, providerProduct.cover_path)
      : image);
  } else {
    const copy = PAGE_COPY[pathname];
    const categorySlug = view === 'pages/store' ? String(req.query?.category || '') : '';
    const category = categorySlug && (categories || []).find(item => item.slug === categorySlug);
    if (category) {
      pageTitle = `${cleanText(category.name, 100)} | Store`;
      description = cleanText(category.description, 300) || `Jelajahi produk kategori ${category.name} di ${appName}.`;
      canonicalUrl.searchParams.set('category', category.slug);
    } else if (copy) {
      pageTitle = legalTitle || (pathname === '/' ? copy[0] : (title && title !== 'Jyyr Store' ? title : copy[0]));
      description = copy[1];
      image = copy[2];
    } else if (view === 'pages/store') {
      pageTitle = title || 'Store Jyyr Store';
      description = 'Jelajahi katalog produk digital dan layanan online Jyyr Store.';
    } else {
      description = `${pageTitle} di ${appName}.`;
    }
  }

  let imageType = '';
  try {
    const extension = new URL(absoluteUrl(image, baseUrl)).pathname.split('.').pop().toLowerCase();
    imageType = ({ jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', avif: 'image/avif' })[extension] || '';
  } catch { /* An unknown image extension does not affect the preview URL. */ }

  return {
    title: pageTitle,
    description: cleanText(description, 300),
    canonical: absoluteUrl(canonicalUrl.toString(), baseUrl),
    image: absoluteUrl(image, baseUrl),
    imageType,
    imageWidth: image === '/images/banners/brand-banner.jpg' ? 1600 : null,
    imageHeight: image === '/images/banners/brand-banner.jpg' ? 900 : null,
    imageAlt: product ? `${pageTitle} — gambar produk` : `${pageTitle} — Jyyr Store`,
    type,
    productJsonLd
  };
}

module.exports = { createSeo };
