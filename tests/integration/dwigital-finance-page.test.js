const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const ejs=require('ejs');

const template=fs.readFileSync('views/owner/dwigital-finance.ejs','utf8');
const browser=fs.readFileSync('public/js/pages.js','utf8');
const render=data=>ejs.render(template,{
  csrfToken:'csrf-test-token',
  dwigitalFinance:data,
  formatIDR:value=>`Rp ${Number(value).toLocaleString('id-ID')}`,
  formatDate:value=>String(value||'—')
});

test('Owner Dwigital page renders live balance, amount limits, checkout and QR details',()=>{
  const html=render({
    environment:'production',refreshedAt:'2026-12-14T00:00:00Z',balance:{balance:250000,tier:'Gold',daily_limit:2000000,spent_today:100000},
    deposits:[{id:'deposit-1',ref_id:'REF-100',amount:50000,fee_customer:1000,total_amount:51000,status:'pending',checkout_url:'https://pay.dwigital.id/REF-100',qr_string:'000201-QR',created_at:'2026-12-14'}]
  });
  assert.match(html,/data-owner-dwigital-finance/);
  assert.match(html,/name="amount" min="10000" max="2000000" step="1"/);
  assert.match(html,/csrf-test-token/);
  assert.match(html,/250\.000/);
  assert.match(html,/REF-100/);
  assert.match(html,/pay\.dwigital\.id/);
  assert.match(html,/000201-QR/);
  assert.match(html,/Biaya QRIS/);
  assert.match(html,/Total bayar/);
  assert.match(html,/data-dwigital-daily-limit/);
  assert.match(html,/data-dwigital-spent/);
  assert.match(html,/data-dwigital-refresh/);
  assert.match(html,/data-dwigital-status=/);
});

test('Unknown result keeps top up disabled and shows both manual reconciliation paths',()=>{
  const html=render({
    environment:'unavailable',balance:null,unresolved:{id:'attempt-1',status:'unknown'},
    deposits:[{id:'attempt-1',amount:50000,status:'unknown',created_at:'2026-12-14'}]
  });
  assert.match(html,/Top up baru ditahan sampai rekonsiliasi selesai/);
  assert.match(html,/data-reconcile-link/);
  assert.match(html,/data-reconcile-not-created/);
  assert.match(html,/name="amount"[^>]*disabled/);
});

test('Browser uses only protected JYYR finance endpoints and CSRF-aware API client',()=>{
  assert.match(browser,/api\.request\('\/api\/owner\/dwigital-finance'/);
  assert.match(browser,/\/api\/owner\/dwigital-finance\/deposits/);
  assert.match(browser,/sessionStorage/);
  assert.match(browser,/data-dwigital-daily-limit/);
  assert.match(browser,/data-dwigital-spent/);
  assert.match(browser,/data-copy-qr/);
  assert.doesNotMatch(browser,/api\.dwigital\.id|qrserver|quickchart|DWIGITAL_API_KEY/);
});
