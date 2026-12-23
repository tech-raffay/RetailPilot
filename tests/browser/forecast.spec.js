import {test,expect} from '@playwright/test';

test.beforeEach(async({page})=>{
  await page.route('https://fonts.googleapis.com/**',route=>route.fulfill({body:''}));
});

test('forecast filters by store, exports the plan and accounts for a purchase before and after receipt',async({page})=>{
  await page.goto('/#inventory');
  await page.getByRole('button',{name:'Forecast',exact:true}).click();
  await expect(page).toHaveURL(/#inventory\/forecast$/);
  await page.getByLabel('Store location').selectOption('manchester');
  await page.getByLabel('Find product, SKU or store').fill('OXF-001');
  await expect(page.locator('.forecast tbody tr')).toHaveCount(1);
  await expect(page.locator('.plan-stats strong')).toHaveText(['1','11','£236.50','0 units']);
  await page.getByLabel('Target cover').selectOption('28');
  await expect(page.locator('.suggestion')).toHaveText('21');
  await page.getByLabel('Target cover').selectOption('14');
  const file=page.waitForEvent('download');
  await page.getByRole('button',{name:'Export CSV'}).click();
  const stream=await (await file).createReadStream();
  let csv='';
  for await (const part of stream)csv+=part;
  expect(csv.split('\r\n')).toHaveLength(2);
  expect(csv).toContain('"Manchester","OXF-001"');
  expect(csv).toContain('"11","236.50"');
  await page.getByRole('button',{name:'Review OXF-001 at Manchester'}).click();
  await expect(page.locator('.plan-chart b')).toHaveText(['10','4','0','6']);
  await expect(page.getByLabel('Units to order')).toHaveValue('11');
  await page.getByRole('combobox',{name:'Supplier'}).selectOption('v0');
  await page.getByRole('button',{name:'Place order'}).click();
  await expect(page.locator('.forecast tbody')).toContainText('+11 ordered');
  await expect(page.locator('.suggestion')).toHaveText('—');
  const {workspace}=await (await page.request.get('/api/state')).json();
  expect(workspace.purchaseOrders).toHaveLength(1);
  const po=workspace.purchaseOrders[0];
  expect(po).toMatchObject({product:'OXF-001',store:'manchester',qty:11,status:'Ordered'});
  await page.getByRole('link',{name:'Suppliers'}).click();
  await page.getByRole('button',{name:'Purchase orders',exact:true}).click();
  const order=page.getByRole('row').filter({hasText:po.id});
  await expect(order).toContainText('OXF-001');
  await order.getByRole('button',{name:'Receive'}).click();
  await expect(order).toContainText('Received');
  await page.getByRole('link',{name:/Inventory/}).click();
  await page.getByRole('button',{name:'Forecast',exact:true}).click();
  await page.getByLabel('Find product, SKU or store').fill('OXF-001');
  await expect(page.locator('.forecast tbody td').nth(2)).toContainText('15');
  await expect(page.locator('.suggestion')).toHaveText('—');
  await page.getByLabel('Forecast filter').selectOption('Reorder');
  await expect(page.getByText('No matching variants')).toBeVisible();
});

test('mobile forecasts handle changing orders and reject stale suggestions',async({page})=>{
  await page.setViewportSize({width:375,height:812});
  await page.goto('/#inventory/forecast');
  await page.getByLabel('Sales history').selectOption('56');
  await page.getByLabel('Sales history').selectOption('28');
  await page.getByRole('button',{name:'Review OXF-001 at Manchester'}).click();
  expect(await page.locator('dialog').evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
  await page.request.post('/api/purchase',{data:{product:'OXF-001',store:'manchester',supplier:'v0',qty:6}});
  await page.getByRole('combobox',{name:'Supplier'}).selectOption('v0');
  await page.getByRole('button',{name:'Place order'}).click();
  await expect(page.getByRole('alert')).toContainText('Stock or orders changed');
  await page.getByRole('button',{name:'Refresh forecast'}).click();
  await expect(page.locator('.forecast tbody')).toContainText('+6 ordered');
  await page.getByRole('button',{name:'Review OXF-001 at Manchester'}).click();
  await expect(page.getByLabel('Units to order')).toHaveValue('5');
  await page.keyboard.press('Escape');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
test('cashiers opening the forecast link stay on the register',async({page})=>{
  await page.request.post('/api/demo',{data:{role:'Cashier'}});
  await page.goto('/#inventory/forecast');
  await expect(page.getByRole('heading',{name:'Point of sale'})).toBeVisible();
  await expect(page.locator('.forecast')).toHaveCount(0);
});
