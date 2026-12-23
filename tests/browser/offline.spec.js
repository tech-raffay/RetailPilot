import {test,expect} from '@playwright/test';

test.beforeEach(async({page,context})=>{
  await context.route('https://fonts.googleapis.com/**',route=>route.fulfill({body:''}));
  await page.request.post('/api/demo',{data:{role:'Cashier'}});
  await page.goto('/#pos');
  await expect(page.getByRole('heading',{name:'Point of sale'})).toBeVisible();
});
async function checkout(page,offline=true){
  await page.getByLabel('Find a product or scan barcode').fill('JKT-001');
  await page.getByRole('button',{name:/Canvas Field Jacket/}).click();
  await page.getByRole('button',{name:'Checkout'}).click();
  if(offline)await expect(page.getByLabel('Payment method').locator('option')).toHaveCount(1);
  await page.getByLabel('Cash received').fill('60');
  await page.getByRole('button',{name:'Confirm payment'}).click();
  const receipt=page.getByRole('dialog');
  await expect(receipt).toContainText('Provisional receipt');
  await expect(receipt).toContainText('£0.01');
  const ref=(await receipt.locator('.cash-record h3').innerText()).split(' ')[0];
  await receipt.getByRole('button',{name:'Done'}).click();
  return ref;
}
async function state(page){return (await (await page.request.get('/api/state')).json()).workspace}
const stock=s=>s.products.find(p=>p.id==='JKT-001').stock.london;

test('offline cash reduces available stock on this device and syncs multiple sales on reconnect',async({page,context})=>{
  await page.setViewportSize({width:375,height:812});
  await context.setOffline(true);
  await expect(page.locator('.cash-banner')).toContainText('Offline');
  await checkout(page);
  await checkout(page);
  await expect(page.locator('.cash-banner')).toContainText('2 pending cash sales');
  await expect(page.getByRole('button',{name:/Canvas Field Jacket/})).toContainText('8 in stock');
  await page.getByRole('button',{name:'Cash queue'}).click();
  await expect(page.locator('.cash-record')).toHaveCount(2);
  await expect(page.getByRole('button',{name:'Retry sync'})).toBeDisabled();
  await page.keyboard.press('Escape');
  await context.setOffline(false);
  await expect(page.locator('.cash-banner')).toHaveCount(0);
  const shop=await state(page);
  expect(stock(shop)).toBe(8);
  expect(shop.orders.filter(o=>o.registeredAt)).toHaveLength(2);
  await page.reload();
  await expect(page.locator('.cash-banner')).toHaveCount(0);
  expect(stock(await state(page))).toBe(8);
});

test('lost checkout response is recovered on reload without taking stock twice',async({page})=>{
  let count=0;
  await page.route('**/api/checkout',async route=>{
    if(++count!==1)return route.continue();
    const res=await route.fetch();
    expect(res.status()).toBe(200);
    await route.abort('failed');
  });
  const ref=await checkout(page,false);
  expect(stock(await state(page))).toBe(9);
  await page.reload();
  await expect.poll(()=>count).toBe(2);
  await expect(page.locator('.cash-banner')).toHaveCount(0);
  const shop=await state(page);
  expect(stock(shop)).toBe(9);
  expect(shop.orders.filter(o=>o.registeredAt)).toHaveLength(1);
  await page.getByRole('button',{name:'Exit register'}).click();
  await page.getByLabel('Search order or customer').fill(ref);
  await page.getByRole('row').filter({hasText:'ORD-'}).click();
  await expect(page.getByRole('dialog')).toContainText(ref);
});

test('a different workspace cannot receive a pending sale, even with the same SKU',async({page,context})=>{
  await context.setOffline(true);
  await checkout(page);
  await page.request.post('/api/demo',{data:{role:'Owner'}});
  await context.setOffline(false);
  await expect(page.locator('#toast')).toContainText('original workspace');
  await expect(page.locator('.cash-banner')).toContainText('1 pending');
  await page.reload();
  await expect(page.getByRole('heading',{name:'Point of sale'})).toBeVisible();
  await expect(page.locator('.cash-banner')).toHaveCount(0);
  expect(stock(await state(page))).toBe(10);
});

test('a second register selling the last units leaves a rejected cash sale for review',async({page,context})=>{
  await context.setOffline(true);
  await checkout(page);
  const remote=await page.request.post('/api/checkout',{data:{
    key:'remote-sale',method:'Cash',store:'london',items:[{id:'JKT-001',qty:10}],received:60000
  }});
  expect(remote.status()).toBe(200);
  await context.setOffline(false);
  await expect(page.locator('.cash-banner')).toContainText('need review');
  await page.getByRole('button',{name:'Cash queue'}).click();
  await expect(page.locator('.cash-record')).toContainText('Insufficient stock');
  await page.getByRole('button',{name:'Resolve manually'}).click();
  await expect(page.getByRole('dialog')).toContainText('does not issue a refund');
  await page.getByRole('button',{name:'Cancel'}).click();
  await expect(page.locator('.cash-record')).toHaveCount(1);
  await page.getByRole('button',{name:'Resolve manually'}).click();
  await page.getByRole('button',{name:'Remove resolved sale'}).click();
  await expect(page.locator('.cash-record')).toHaveCount(0);
  const shop=await state(page);
  expect(stock(shop)).toBe(0);
  expect(shop.orders.filter(o=>o.registeredAt)).toHaveLength(0);
});

test('changed prices block sync until an explicit retry at the original price',async({page,context})=>{
  await page.request.post('/api/demo',{data:{role:'Owner'}});
  await page.reload();
  await expect(page.locator('.catalog-item').first()).toBeVisible();
  const jacket=(await state(page)).products.find(p=>p.id==='JKT-001');
  const price=async value=>{
    const response=await page.request.post('/api/product',{data:{...jacket,price:value}});
    expect(response.status()).toBe(200);
  };
  await context.setOffline(true);
  await checkout(page);
  await price(6200);
  await context.setOffline(false);
  await expect(page.locator('.cash-banner')).toContainText('need review');
  expect(stock(await state(page))).toBe(10);
  await page.getByRole('button',{name:'Cash queue'}).click();
  await expect(page.locator('.cash-record')).toContainText('Prices, tax or sale details changed');
  await price(5999);
  await page.getByRole('button',{name:'Retry sync'}).click();
  await expect(page.getByRole('dialog')).toContainText('All sales synced');
  expect(stock(await state(page))).toBe(9);
});
