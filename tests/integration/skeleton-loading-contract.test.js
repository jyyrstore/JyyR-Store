const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const ejs=require('ejs');

const root=path.resolve(__dirname,'../..');
const styles=fs.readFileSync(path.join(root,'public/css/components.css'),'utf8');
const app=fs.readFileSync(path.join(root,'public/js/app.js'),'utf8');
const search=fs.readFileSync(path.join(root,'public/js/pages.js'),'utf8');
const card=fs.readFileSync(path.join(root,'views/partials/product-card.ejs'),'utf8');
const detail=fs.readFileSync(path.join(root,'views/pages/product-detail.ejs'),'utf8');
const dwigital=fs.readFileSync(path.join(root,'views/pages/dwigital-product-detail.ejs'),'utf8');

test('shared skeleton styles support shimmer, fade states, and reduced motion',()=>{
  assert.match(styles,/\.jyyr-skeleton\s*\{/);
  assert.match(styles,/@keyframes jyyrSkeletonShimmer/);
  assert.match(styles,/\.jyyr-skeleton-content-enter/);
  assert.match(styles,/prefers-reduced-motion:\s*reduce[\s\S]*?\.jyyr-skeleton/);
});

test('product card and detail images expose their real loading state',()=>{
  assert.ok(/data-image-skeleton(?:\s|<%)/.test(card));
  assert.ok(/data-image-skeleton-target/.test(card));
  assert.ok(/data-image-skeleton/.test(detail));
  assert.ok(/data-image-skeleton-target/.test(detail));
  assert.ok(/data-image-skeleton/.test(dwigital));
  assert.ok(/data-image-skeleton-target/.test(dwigital));
  assert.ok(/data-image-skeleton-target/.test(app));

  const imageUrlDeclaration=detail.indexOf('const productDetailImageUrl=');
  const imageWrapper=detail.indexOf('data-image-skeleton');
  assert.ok(imageUrlDeclaration>=0&&imageUrlDeclaration<imageWrapper);
});

test('search loading uses the shared skeleton and fades only after its request resolves',()=>{
  assert.match(search,/jyyr-skeleton search-skeleton-bone/);
  assert.match(search,/JYYRLoading\.replace\(root,/);
  assert.match(app,/async replace\(root,markup\)/);
  assert.match(app,/prefers-reduced-motion/);
});

test('product loading templates remain valid EJS',()=>{
  for(const template of [card,detail,dwigital]){
    assert.doesNotThrow(()=>ejs.compile(template));
  }
});
