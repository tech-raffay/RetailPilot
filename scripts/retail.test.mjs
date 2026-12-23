import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {api} from '../src/api.js';
import {demandPlan} from '../public/demand.js';
import {openDatabase} from './local-db.mjs';
import {verifyEvent} from '../src/payments.js';
import {flushEmail} from '../src/email.js';
import {flushWhatsApp,normalizeWhatsAppPhone} from '../src/whatsapp.js';
const DB=openDatabase();
async function call(path,body,cookie='',person='',email='',env={}){
 const res=await api(new Request('https://retail.test/api/'+path,{method:body===undefined?'GET':'POST',headers:{Cookie:cookie,'Content-Type':'application/json',...(person?{'oai-authenticated-user-id':person,'oai-authenticated-user-email':email||person+'@example.com'}:{})},body:body===undefined?undefined:JSON.stringify(body)}),{DB,...env});
 return {status:res.status,body:await res.json(),cookie:res.headers.get('Set-Cookie')?.split(';')[0]};
}
async function demo(role='Owner'){const r=await call('demo',{role});assert.equal(r.status,200);return r.cookie}
const cart=(key,qty=2)=>({key,method:'Cash',store:'london',items:[{id:'JKT-001',qty}],received:200000});
test('forecasts use completed UTC days, paid lines by store, and outstanding deliveries only',()=>{
 const day=86400000,today=Date.UTC(2026,11,23),now=today+day/2;
 const order=(days,qty,status='Paid',store='a')=>({date:today-days*day,status,store,items:[{id:'p',qty}]});
 const shop={stores:[{id:'a'},{id:'b'}],products:[{id:'p',sku:'A',threshold:4,stock:{a:5,b:0}}],
   movements:[],orders:[order(28,14),order(1,15),order(29,50),order(0,50),
     order(3,40,'Pending'),order(2,8,'Refunded'),order(2,5,'Cancelled'),order(28,3,'Paid','b')],
   purchaseOrders:[{store:'a',product:'p',qty:6,status:'Ordered'},{store:'a',product:'p',qty:8,status:'Received'},
     {store:'b',product:'p',qty:10,status:'Ordered'}]};
 const [a,b]=demandPlan(shop,{now});
 assert.equal(a.units,29);
 assert.deepEqual(a.weeks,[14,0,0,15]);
 assert.equal(a.pace,'Fast');
 assert.equal(a.stockout,today+4*day);
 assert.equal(a.demand,15);
 assert.equal(a.incoming,6);
 assert.equal(a.reorder,8);
 assert.equal(b.pace,'Slow');
 assert.equal(b.stockout,today);
 assert.equal(b.reorder,0);
 assert.equal(demandPlan(shop,{now,store:'a',cover:28})[0].reorder,22);
 assert.equal(demandPlan(shop,{now,store:'a',history:56})[0].units,79);
});

test('old inactive items are distinct from new, restocked or never observed stock',()=>{
 const day=86400000,now=Date.UTC(2026,11,23);
 const shop={stores:[{id:'s'}],products:['old','new','added','unknown','quiet'].map(id=>({id,sku:id,threshold:10,stock:{s:5}})),
   orders:[{store:'s',date:now-70*day,status:'Paid',items:[{id:'old',qty:100}]},
     {store:'s',date:now-2*day,status:'Paid',items:[{id:'new',qty:8}]}],
   movements:[['added',75],['added',1],['quiet',35]].map(([product,days])=>({product,date:now-days*day,store:'s',delta:5})),
   purchaseOrders:[]};
 const rows=demandPlan(shop,{now,history:84});
 const byId=id=>rows.find(r=>r.product.id===id);
 assert.equal(byId('old').pace,'Dead stock');
 assert.equal(byId('new').pace,'Learning');
 assert.equal(byId('added').dead,false);
 assert.equal(byId('unknown').days,0);
 assert.equal(byId('quiet').pace,'No sales');
 assert.ok(rows.every(r=>!r.reorder&&r.stockout===null));
});

test('simultaneous orders from the same forecast cannot double the incoming quantity',async()=>{
 const c=await demo();
 const order={product:'JKT-001',store:'london',supplier:'v0',qty:5,expectedIncoming:0,expectedOnHand:10,expectedThreshold:9};
 const results=await Promise.all([call('purchase',order,c),call('purchase',order,c)]);
 assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
 assert.equal((await call('purchase',{...order,expectedIncoming:5,expectedOnHand:9},c)).status,409);
 assert.equal((await call('state',undefined,c)).body.workspace.purchaseOrders.length,1);
 assert.equal((await call('purchase',order,await demo('Cashier'))).status,403);
});

test('health reads workspace storage without disclosing records or database errors',async()=>{
 const health=await call('health');
 assert.equal(health.status,200);
 assert.deepEqual(health.body,{status:'ok'});
 assert.equal((await call('health',{})).status,405);
 const broken=await call('health',undefined,'','','',{DB:{prepare(){throw Error('private path')}}});
 assert.equal(broken.status,503);
 assert.deepEqual(broken.body,{status:'unavailable'});
});

test('photo uploads validate access and dimensions and commit with the product revision',async t=>{
 const db=openDatabase();
 t.after(()=>db.raw.close());
 const env={DB:db};
 const as=async role=>(await call('demo',{role},'','','',env)).cookie;
 const owner=await as('Owner'),cashier=await as('Cashier');
 const upload='data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/2wBDAQMDAwQDBAgEBAgQCwkLEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBD/wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAn/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFAEBAAAAAAAAAAAAAAAAAAAAAP/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/AJVAA//Z'; // 1 x 1 canvas
 const product={name:'Scarf',sku:'PHOTO',category:'Test',price:1000,cost:250,store:'london',threshold:0,upload};
 const save=(fields={},cookie=owner)=>call('product',{...product,...fields},cookie,'','',env);
 assert.equal((await save({},cashier)).status,403);
 const oversized=Buffer.from(upload.split(',')[1],'base64');
 oversized.writeUInt16BE(961,oversized.indexOf(Buffer.from([255,192]))+7);
 for(const invalid of ['data:image/png;base64,AA==','data:image/jpeg;base64,AA==','data:image/jpeg;base64,'+oversized.toString('base64'),upload+'a'.repeat(480000)]){
   assert.equal((await save({upload:invalid})).status,400);
 }
 assert.equal((await save({imageUrl:'https://example.test/photo.jpg'})).status,400);
 const created=await save();
 assert.equal(created.status,200);
 const {id,imageId}=created.body;
 const images=()=>db.raw.prepare('SELECT id FROM product_images').all().map(row=>row.id);
 assert.deepEqual(images(),[imageId]);
 db.raw.exec("CREATE TRIGGER block_edit BEFORE UPDATE ON organizations BEGIN SELECT RAISE(ABORT,'failed edit'); END");
 assert.equal((await save({id})).status,500);
 assert.deepEqual(images(),[imageId]);
 db.raw.exec('DROP TRIGGER block_edit');
 const replacement=await save({id});
 assert.equal(replacement.status,200);
 assert.notEqual(replacement.body.imageId,imageId);
 assert.deepEqual(images(),[replacement.body.imageId]);
 const url=await save({id,upload:null,imageUrl:'https://example.test/scarf.jpg'});
 assert.equal(url.status,200);
 assert.equal(url.body.imageId,undefined);
 assert.deepEqual(images(),[]);
});

test('POS releases a rejected Stripe checkout once and keeps ambiguous reservations',async t=>{
 const env={DB:openDatabase(),STRIPE_TEST_KEY:'sk_test_fixture',STRIPE_WEBHOOK_SECRET:'fixture'};
 t.after(()=>env.DB.raw.close());
 const owner=(await call('onboard',{owner:'A',name:'POS shop',store:'London'},'','pos-owner','',env)).cookie;
 const request=(path,data)=>call(path,data,owner,'pos-owner','',env);
 const org=(await request('identity')).body.workspaces[0].org_id;
 env.STRIPE_ACCOUNTS=org+'=acct_pos';
 await request('stripe/account',{account:'acct_pos'});
 const item=await request('product',{name:'Coat',sku:'COAT',category:'Test',price:500,cost:100,quantity:1,threshold:0,store:'london'});
 const checkout=key=>request('checkout',{key,method:'Stripe',store:'london',items:[{id:item.body.id,qty:1}]});
 const stock=async()=>(await request('state')).body.workspace.products[0].stock.london;
 let status=400;
 t.mock.method(globalThis,'fetch',async()=>Response.json({error:{message:'Checkout failed'}},{status}));
 assert.equal((await checkout('rejected')).body.code,'checkout_cancelled');
 assert.equal((await checkout('rejected')).body.status,'Cancelled');
 assert.equal(await stock(),1);
 status=503;
 assert.equal((await checkout('uncertain')).status,502);
 assert.equal(await stock(),0);
 status=403;
 assert.equal((await checkout('uncertain')).status,502);
 assert.equal(await stock(),0);
});

test('subscription checkout, delayed settlement, portal and cancellation use platform billing',async t=>{
 const env={DB:openDatabase(),STRIPE_TEST_KEY:'sk_test_fixture',STRIPE_WEBHOOK_SECRET:'fixture',STRIPE_PRICE_GROWTH:'price_growth'};
 t.after(()=>env.DB.raw.close());
 const owner=(await call('onboard',{owner:'A',name:'Billing shop',store:'London'},'','billing-owner','',env)).cookie;
 const request=(path,data)=>call(path,data,owner,'billing-owner','',env);
 const org=(await request('identity')).body.workspaces[0].org_id;
 const state=async()=>(await request('state')).body.workspace;
 t.mock.method(globalThis,'fetch',async(url,{headers,body})=>{
   assert.equal(headers['Stripe-Account'],undefined);
   if(url.endsWith('/billing_portal/sessions'))assert.equal(body.get('customer'),'cus_fixture');
   else{
     assert.equal(body.get('mode'),'subscription');
     assert.equal(body.get('line_items[0][price]'),'price_growth');
     assert.equal(body.get('subscription_data[metadata][org]'),org);
   }
   return Response.json({url:'https://example.test/session'});
 });
 assert.equal((await request('stripe/billing',{plan:'Growth'})).status,200);
 async function send(id,type,fields){
   const object={metadata:{org,flow:'billing',plan:'Growth'},customer:'cus_fixture',subscription:'sub_fixture',...fields};
   const raw=JSON.stringify({id,type,livemode:false,data:{object}});
   const time=Math.floor(Date.now()/1000);
   const signature=createHmac('sha256',env.STRIPE_WEBHOOK_SECRET).update(time+'.'+raw).digest('hex');
   const response=await api(new Request('https://retail.test/api/stripe/webhook',{
     method:'POST',body:raw,headers:{'Stripe-Signature':'t='+time+',v1='+signature}
   }),env);
   assert.equal(response.status,200);
 }
 await send('pending','checkout.session.completed',{payment_status:'unpaid'});
 assert.equal((await state()).billing,'trial');
 await send('paid','checkout.session.async_payment_succeeded',{payment_status:'paid'});
 assert.equal((await state()).plan,'Growth');
 assert.equal((await state()).billing,'active');
 assert.equal((await request('stripe/portal',{})).status,200);
 assert.equal((await request('stripe/billing',{plan:'Growth'})).status,400);
 await send('cancel','customer.subscription.deleted',{id:'sub_fixture',status:'canceled'});
 await send('late','checkout.session.completed',{payment_status:'paid'});
 assert.equal((await state()).billing,'canceled');
 assert.ok((await state()).graceEnd>Date.now());
});
test('platform directory requires an approved identity and only exposes business usage',async t=>{
 const db=openDatabase(); t.after(()=>db.raw.close());
 const env={DB:db,RETAILPILOT_PLATFORM_ADMINS:'ops-two, ops-one, demo:fixture'};
 const directory=(suffix='',person='ops-one',body,cookie='')=>call('platform/businesses'+suffix,body,cookie,person,'',env);
 const owner=(await call('onboard',{name:'100% Cotton',owner:'Private Owner',store:'London'},'','merchant','',env)).cookie;
 const merchant=(path,body)=>call(path,body,owner,'merchant','',env);
 const id=(await merchant('identity')).body.workspaces[0].org_id;
 const product=await merchant('product',{sku:'DIR',name:'Private product',category:'Test',price:100,cost:10,threshold:0,quantity:2,store:'london'});
 assert.equal((await merchant('checkout',{...cart('directory-order',1),items:[{id:product.body.id,qty:1}]})).status,200);
 await call('demo',{role:'Cashier'},'','','',env);
 assert.equal((await directory('','')).status,401);
 assert.equal((await directory('','merchant',undefined,owner)).status,403);
 assert.equal((await directory('','demo:fixture')).status,403);
 assert.equal((await directory('','ops')).status,403);
 assert.equal((await call('platform/businesses',undefined,'','ops-one','',{DB:db})).status,403);
 assert.equal((await directory('','ops-one',{})).status,405);
 assert.equal((await directory('?page=0')).status,400);
 const {workspace}= (await merchant('state')).body;
 const expected={id,name:'100% Cotton',plan:workspace.plan,billing:workspace.billing,stores:1,staff:1,variants:1,orders:1,suspendedAt:null,suspensionReason:null,suspended:false};
 assert.deepEqual((await directory()).body,{businesses:[expected],page:1,hasMore:false});
 assert.deepEqual((await directory('?q='+id)).body.businesses,[expected]);
 const insert=db.raw.prepare('INSERT INTO organizations(id,document) VALUES(?,?)');
 for(let i=0;i<25;i++)insert.run('org-'+i,JSON.stringify({...workspace,name:'Another shop'}));
 assert.deepEqual((await directory('?q=%25')).body.businesses,[expected]);
 assert.deepEqual((await directory('?q=COTTON')).body.businesses,[expected]);
 const first=(await directory()).body,second=(await directory('?page=2')).body;
 assert.equal(first.businesses.length,25);assert.equal(first.hasMore,true);
 assert.equal(second.businesses.length,1);assert.equal(second.hasMore,false);
 assert.equal(new Set([...first.businesses,...second.businesses].map(b=>b.id)).size,26);
});
test('platform operators can suspend and reactivate a business while keeping its records',async t=>{
 const db=openDatabase(); t.after(()=>db.raw.close());
 const env={DB:db,RETAILPILOT_PLATFORM_ADMINS:'ops-one'};
 const operator=async(org,action,body={},person='ops-one',origin='https://retail.test',cookie='')=>{
  const res=await api(new Request('https://retail.test/api/platform/businesses/'+org+'/'+action,{method:'POST',headers:{'Content-Type':'application/json',Cookie:cookie,...(origin?{Origin:origin}:{}),...(person?{'oai-authenticated-user-id':person,'oai-authenticated-user-email':person+'@example.com'}:{})},body:JSON.stringify(body)}),env);
  return {status:res.status,body:await res.json()};
 };
 const owner=(await call('onboard',{name:'Paused Goods',owner:'Pat Owner',store:'Leeds'},'','pat','',env)).cookie;
 const second=(await call('onboard',{name:'Open Goods',owner:'Pat Owner',store:'York'},'','pat','',env)).cookie;
 const as=(path,body,cookie=owner)=>call(path,body,cookie,'pat','',env);
 const workspaces=(await as('identity')).body.workspaces;
 const id=workspaces.find(w=>w.name==='Paused Goods').org_id,otherId=workspaces.find(w=>w.name==='Open Goods').org_id;
 const product=await as('product',{sku:'PAUSE',name:'Paused product',category:'Test',price:500,cost:100,threshold:0,quantity:4,store:'london'});
 assert.equal(product.status,200);
 assert.equal((await as('checkout',{key:'pause-order',method:'Cash',store:'london',items:[{id:product.body.id,qty:1}],received:500})).status,200);
 assert.equal((await as('storefront/settings',{enabled:true,store:'london'})).status,200);
 assert.equal((await call('shop/'+id,undefined,'','','',env)).status,200);
 const invite=await as('invite',{email:'mia@example.com',role:'Manager'});
 const inviteToken=new URL(invite.body.link).searchParams.get('invite');
 await call('demo',{role:'Owner'},'','','',env);
 const demoOrg=db.raw.prepare("SELECT id FROM organizations WHERE json_extract(document,'$.demo')=1").get().id;

 assert.equal((await operator(id,'suspend',{reason:'Chargeback review'},'')).status,401);
 assert.equal((await operator(id,'suspend',{reason:'Chargeback review'},'pat',undefined,owner)).status,403);
 assert.equal((await operator(id,'suspend',{reason:'Chargeback review'},'ops-one','https://evil.test')).status,403);
 assert.equal((await operator(id,'suspend',{reason:'Chargeback review'},'ops-one','')).status,403);
 assert.equal((await operator(id,'suspend',{reason:'  '})).status,400);
 assert.equal((await operator('missing-org','suspend',{reason:'x'})).status,404);
 assert.equal((await operator(demoOrg,'suspend',{reason:'x'})).status,409);
 assert.equal((await operator(id,'reactivate')).status,409);

 const suspended=await operator(id,'suspend',{reason:'Chargeback review'});
 assert.equal(suspended.status,200);
 assert.equal(suspended.body.suspended,true);
 assert.equal(suspended.body.suspensionReason,'Chargeback review');
 assert.equal((await operator(id,'suspend',{reason:'Again'})).status,409);
 const listed=(await call('platform/businesses?q='+id,undefined,'','ops-one','',env)).body.businesses[0];
 assert.equal(listed.suspended,true);assert.equal(listed.suspensionReason,'Chargeback review');

 const blocked=await as('state');
 assert.equal(blocked.status,403);assert.equal(blocked.body.code,'workspace_suspended');
 assert.equal((await as('product',{sku:'NOPE',name:'Blocked',category:'Test',price:1,cost:1,threshold:0,quantity:1,store:'london'})).status,403);
 assert.equal((await as('customer/export?id=x')).status,403);
 assert.equal((await call('shop/'+id,undefined,'','','',env)).status,404);
 assert.equal((await as('switch',{org:id},second)).status,403);
 assert.equal((await call('join',{token:inviteToken,name:'Mia'},'','mia','mia@example.com',env)).status,403);
 const identity=(await as('identity')).body.workspaces;
 assert.equal(identity.find(w=>w.org_id===id).suspended,true);
 assert.equal(identity.find(w=>w.org_id===otherId).suspended,false);
 assert.equal((await as('state',undefined,second)).status,200);
 assert.equal((await as('logout',{})).status,200);

 const reactivated=await operator(id,'reactivate');
 assert.equal(reactivated.status,200);assert.equal(reactivated.body.suspended,false);
 const login=await as('switch',{org:id},second);
 assert.equal(login.status,200);
 const restored=(await as('state',undefined,login.cookie)).body.workspace;
 assert.equal(restored.name,'Paused Goods');
 assert.equal(restored.orders.length,1);
 assert.equal(restored.products.find(p=>p.sku==='PAUSE').stock.london,3);
 assert.equal(restored.suspension,undefined);
 assert.equal((await call('shop/'+id,undefined,'','','',env)).status,200);
 const audit=JSON.parse(db.raw.prepare('SELECT document FROM organizations WHERE id=?').get(id).document).audit.filter(a=>a.action.startsWith('platform/'));
 assert.deepEqual(audit.map(a=>[a.action,a.principal,a.reason]),[['platform/suspend','ops-one','Chargeback review'],['platform/reactivate','ops-one',undefined]]);
 assert.equal((await call('join',{token:inviteToken,name:'Mia'},'','mia','mia@example.com',env)).status,200);
});
test('owners can diagnose restricted payments and expired WhatsApp credentials without sending messages',async t=>{
 const person='connection-owner';
 const env={DB:openDatabase(),STRIPE_TEST_KEY:'sk_test_fixture',STRIPE_WEBHOOK_SECRET:'fixture',
   WHATSAPP_ACCESS_TOKEN:'token_fixture',WHATSAPP_PHONE_NUMBER_ID:'123'};
 t.after(()=>env.DB.raw.close());
 const owner=(await call('onboard',{name:'Connections',store:'London',owner:'Owner'},'',person,'',env)).cookie;
 const request=(path,body)=>call(path,body,owner,person,'',env);
 const org=(await request('identity')).body.workspaces[0].org_id;
 env.STRIPE_ACCOUNTS=org+'=acct_fixture';
 await request('stripe/account',{account:'acct_fixture'});
 let ready=false;
 t.mock.method(globalThis,'fetch',async(url,options)=>{
   assert.equal(options.method??'GET','GET');
   if(new URL(url).hostname==='graph.facebook.com')return ready?Response.json({id:'123'}):Response.json({error:{error_subcode:463}},{status:401});
   assert.equal(url,'https://api.stripe.com/v1/accounts/acct_fixture');
   return Response.json({charges_enabled:ready,capabilities:{card_payments:'active'},requirements:{currently_due:['business_type']}});
 });
 const check=async()=>(await request('integrations/check',{})).body;
 const blocked=await check();
 assert.match(blocked.merchant,/restricted/);
 assert.match(blocked.whatsapp,/expired/);
 assert.doesNotMatch(JSON.stringify(blocked),/fixture|business_type/);
 ready=true;
 const ok=await check();
 assert.match(ok.merchant,/charges enabled/);
 assert.match(ok.whatsapp,/accessible/);
 assert.equal((await call('integrations/check',{},await demo())).status,403);
});
test('storefront limits public data and shares inventory with the register',async()=>{
 const owner=await demo();
 const state=async()=>(await call('state',undefined,owner)).body.workspace;
 const shopPath='shop/'+new URL((await state()).storefrontUrl,'https://retail.test').searchParams.get('shop');
 const configure=enabled=>call('storefront/settings',{enabled,store:'london'},owner);
 assert.equal((await call('storefront/settings',{enabled:true,store:'london',logo:'javascript:alert(1)'},owner)).status,400);
 assert.equal((await call('storefront/settings',{enabled:true,store:'london',theme:'unknown'},owner)).status,400);
 assert.equal((await call(shopPath)).status,404);
 assert.equal((await call('storefront/settings',{enabled:true,store:'london'},await demo('Cashier'))).status,403);
 await configure(true);
 const catalog=(await call(shopPath)).body;
 assert.equal(catalog.name,'Northline Outfitters');
 assert.equal(catalog.customers,undefined);assert.equal(catalog.products[0].cost,undefined);
 const key=crypto.randomUUID();
 const checkout={key,store:'london',items:[{id:'JKT-001',qty:1}],total:5999,discount:99,method:'Cash'};
 assert.equal((await call(shopPath+'/checkout',{...checkout,total:1})).status,409);
 assert.equal((await state()).products[0].stock.london,10);
 const [first,repeat]=await Promise.all([call(shopPath+'/checkout',checkout),call(shopPath+'/checkout',checkout)]);
 assert.deepEqual(first.body,repeat.body);
 assert.equal(first.body.status,'Paid');
 assert.equal((await state()).products[0].stock.london,9);
 const staffOrder=(await state()).orders.find(o=>o.id===first.body.id);
 assert.equal(staffOrder.channel,'Click & collect');
 assert.equal(staffOrder.pickup.code,undefined);
 assert.equal(staffOrder.key,undefined);
 assert.equal((await call(shopPath+'/status',{key:crypto.randomUUID()})).status,404);
 await configure(false);
 assert.equal((await call(shopPath)).status,404);
 assert.equal((await call(shopPath+'/status',{key})).body.code,first.body.code);
 assert.equal((await call('pickup/collect',{id:first.body.id,code:'wrong'},owner)).status,400);
 assert.equal((await call('pickup/collect',{id:first.body.id,code:first.body.code},owner)).status,200);
 assert.equal((await call(shopPath+'/status',{key})).body.collected,true);
 await configure(true);
 await call('adjust',{product:'JKT-001',store:'london',delta:-8,reason:'Count'},owner);
 const results=await Promise.all([call(shopPath+'/checkout',{...checkout,key:crypto.randomUUID()}),call('checkout',cart('last-pos',1),owner)]);
 assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
 assert.equal((await state()).products[0].stock.london,0);
});
test('storefront checkout uses the merchant and releases stock after a definitive session rejection',async t=>{
 const person='online-owner',env={STRIPE_TEST_KEY:'sk_test_fixture',STRIPE_WEBHOOK_SECRET:'fixture'};
 const owner=(await call('onboard',{name:'Online shop',store:'London',owner:'Owner'},'',person)).cookie;
 const post=(path,data)=>call(path,data,owner,person,'',env);
 const org=(await post('identity',undefined)).body.workspaces[0].org_id;
 env.STRIPE_ACCOUNTS=org+'=acct_pickup';
 await post('storefront/settings',{enabled:true,store:'london'});
 const p=(await post('product',{sku:'ON',name:'Online item',category:'Test',price:500,cost:100,threshold:0,quantity:2,store:'london'})).body;
 const path='shop/'+org,guest=(action,data)=>call(path+'/'+action,data,'','','',env);
 const payload={key:crypto.randomUUID(),store:'london',total:500,items:[{id:p.id,qty:1}]};
 assert.equal((await guest('checkout',payload)).status,503);
 await post('stripe/account',{account:'acct_pickup'});
 let reject=true;
 t.mock.method(globalThis,'fetch',async(url,{headers,body})=>{
   assert.equal(headers['Stripe-Account'],'acct_pickup');
   assert.equal(body.has('payment_method_types[0]'),false);
   assert.ok(body.get('success_url').includes('/shop.html?shop='+org+'#'));
   return reject?Response.json({error:{type:'invalid_request_error'}},{status:400}):Response.json({url:'https://checkout.example.test/test'});
 });
 assert.equal((await guest('checkout',payload)).status,502);
 assert.equal((await guest('status',payload)).body.status,'Cancelled');
 assert.equal((await call(path)).body.products[0].stock,2);
 reject=false;payload.key=crypto.randomUUID();
 const pending=await guest('checkout',payload);
 assert.equal(pending.body.status,'Pending');assert.equal(pending.body.code,undefined);
 reject=true;
 assert.equal((await guest('checkout',{key:payload.key})).body.url,pending.body.url);
 async function event(order,type,paymentStatus){
   const raw=JSON.stringify({id:order+type,type,account:'acct_pickup',livemode:false,data:{object:{
     metadata:{org,flow:'retail',order},currency:'gbp',amount_total:500,payment_status:paymentStatus,payment_intent:'pi_pickup'}}});
   const time=Math.floor(Date.now()/1000),sig=createHmac('sha256',env.STRIPE_WEBHOOK_SECRET).update(time+'.'+raw).digest('hex');
   const response=await api(new Request('https://retail.test/api/stripe/webhook',{method:'POST',body:raw,headers:{'Stripe-Signature':'t='+time+',v1='+sig}}),{DB,...env});
   assert.equal(response.status,200);
 }
 await event(pending.body.id,'checkout.session.completed','unpaid');
 const processing=(await guest('checkout',{key:payload.key})).body;
 assert.equal(processing.processing,true);
 assert.equal(processing.code,undefined);assert.equal(processing.url,undefined);
 await event(pending.body.id,'checkout.session.async_payment_succeeded','paid');
 assert.match((await guest('status',payload)).body.code,/^[A-F0-9]{8}$/);
 assert.equal((await call(path)).body.products[0].stock,1);
 reject=false;payload.key=crypto.randomUUID();
 const next=(await guest('checkout',payload)).body;
 await event(next.id,'checkout.session.completed','unpaid');
 for(let i=0;i<2;i++)await event(next.id,'checkout.session.async_payment_failed','unpaid');
 assert.equal((await guest('status',payload)).body.status,'Cancelled');
 assert.equal((await call(path)).body.products[0].stock,1);
});
test('loyalty rewards cannot be spent twice and returns reverse both sides of a sale',async()=>{
 const owner=await demo();
 const post=(path,data)=>call(path,data,owner);
 const buyer=(await post('customer',{name:'Reward buyer'})).body;
 const balance=async()=>(await post('customer/export?id='+buyer.id,undefined)).body.customer.availablePoints;
 const purchase=async(key,qty,extra={})=>post('checkout',{...cart(key,qty),customer:buyer.id,...extra});
 await post('loyalty/settings',{enabled:false});
 assert.equal((await purchase('before',1)).body.loyalty,undefined);
 assert.equal((await call('loyalty/settings',{enabled:true},await demo('Cashier'))).status,403);
 await post('loyalty/settings',{enabled:true});
 const initial=(await purchase('earn',2)).body;
 assert.equal(await balance(),119);
 assert.equal((await purchase('stack',1,{redeemReward:true,discount:5})).status,400);
 const result=await Promise.all(['reward-a','reward-b'].map(key=>purchase(key,1,{redeemReward:true})));
 assert.deepEqual(result.map(r=>r.status).sort(),[200,409]);
 const reward=result.find(r=>r.status===200).body;
 assert.equal(reward.total,5399);
 assert.deepEqual(reward.loyalty,{earned:53,redeemed:100});
 assert.equal((await purchase(reward.key,1,{redeemReward:true})).body.id,reward.id);
 assert.equal(await balance(),72);
 await post('refund',{id:initial.id,reason:'Return',restock:true});
 assert.equal(await balance(),-47);
 for(let i=0;i<2;i++)await post('refund',{id:reward.id,reason:'Return',restock:true});
 assert.equal(await balance(),0);
});
test('an expired Stripe checkout releases reserved loyalty points',async t=>{
 const person='loyalty-expiry';
 const env={STRIPE_TEST_KEY:'sk_test_fixture',STRIPE_WEBHOOK_SECRET:'fixture'};
 const cookie=(await call('onboard',{name:'Reward shop',store:'London',owner:'Owner'},'',person)).cookie;
 const post=(path,data)=>call(path,data,cookie,person,'',env);
 const org=(await post('identity',undefined)).body.workspaces[0].org_id;
 env.STRIPE_ACCOUNTS=org+'=acct_loyalty';
 await post('stripe/account',{account:'acct_loyalty'});
 await post('loyalty/settings',{enabled:true});
 const customer=(await post('customer',{name:'Buyer'})).body.id;
 const product=(await post('product',{name:'Jacket',sku:'JKT',category:'Clothes',price:5999,cost:0,quantity:3,threshold:0,store:'london'})).body.id;
 t.mock.method(globalThis,'fetch',async()=>Response.json({url:'https://checkout.example.test/reward'}));
 const balance=async()=>(await post('customer/export?id='+customer,undefined)).body.customer.availablePoints;
 await post('checkout',{...cart('points-earn'),customer,items:[{id:product,qty:2}]});
 assert.equal(await balance(),119);
 const pending=await post('checkout',{...cart('points-hold'),customer,items:[{id:product,qty:1}],method:'Stripe',redeemReward:true});
 assert.equal(pending.body.status,'Pending');
 assert.equal(await balance(),19);
 const raw=JSON.stringify({id:'evt_reward_expired',type:'checkout.session.expired',account:'acct_loyalty',
   livemode:false,data:{object:{metadata:{org,order:pending.body.id,flow:'retail'}}}});
 const time=Math.floor(Date.now()/1000);
 const sig=createHmac('sha256',env.STRIPE_WEBHOOK_SECRET).update(time+'.'+raw).digest('hex');
 const event=await api(new Request('https://retail.test/api/stripe/webhook',{method:'POST',body:raw,
   headers:{'Stripe-Signature':'t='+time+',v1='+sig}}),{DB,...env});
 assert.equal(event.status,200);
 assert.equal(await balance(),119);
});
test('stock check finds ledger drift and incomplete transfers without changing stored records',t=>{
 const dir=mkdtempSync(join(tmpdir(),'retailpilot-stock-'));
 const db=openDatabase(join(dir,'retail.sqlite')).raw;
 t.after(()=>{db.close();rmSync(dir,{recursive:true,force:true})});
 const put=db.prepare('INSERT OR REPLACE INTO organizations(id,document) VALUES (?,?)');
 const shop={stores:[{id:'london'},{id:'york'}],products:[{id:'j',sku:'JKT',stock:{london:8,york:2}}],movements:[
   {id:'open',product:'j',store:'london',delta:10,after:10,reason:'Opening stock'},
   {id:'out',product:'j',store:'london',otherStore:'york',delta:-2,after:8,reason:'Transfer out',ref:'TR-1'},
   {id:'in',product:'j',store:'york',otherStore:'london',delta:2,after:2,reason:'Transfer in',ref:'TR-1'}
 ]};
 const run=()=>spawnSync(process.execPath,['scripts/check-stock.mjs'],{encoding:'utf8',env:{...process.env,RETAILPILOT_DATA_DIR:dir}});
 put.run('shop',JSON.stringify(shop));
 put.run('demo',JSON.stringify({demo:true}));
 const clean=run();
 assert.equal(clean.status,0,clean.stderr);
 assert.match(clean.stdout,/Business workspaces checked: 1. Demos skipped: 1/);
 shop.movements.pop();
 shop.movements[1].after=9;
 shop.products[0].stock.london=7;
 const before=JSON.stringify(shop);
 put.run('shop',before);
 const drift=run();
 assert.equal(drift.status,2,drift.stderr);
 assert.match(drift.stderr,/Movement balance mismatch/);
 assert.match(drift.stderr,/Inventory balance mismatch/);
 assert.match(drift.stderr,/Unmatched stock transfer/);
 assert.equal(db.prepare("SELECT document FROM organizations WHERE id='shop'").get().document,before);
 put.run('broken','{}');
 assert.equal(run().status,1);
});
test('Stripe checkout reserves once and a confirmed refund restores stock once',async t=>{
 const person='sandbox-check',account='acct_check',intent='pi_checkout_check';
 const DB=openDatabase();
 t.after(()=>DB.raw.close());
 const env={DB,STRIPE_TEST_KEY:'sk_test_fixture',STRIPE_WEBHOOK_SECRET:'webhook-fixture',
   RESEND_API_KEY:'mail-fixture',RETAILPILOT_FROM_EMAIL:'shop@example.test'};
 const owner=(await call('onboard',{name:'Sandbox shop',store:'London',owner:'Owner'},'',person,'',env)).cookie;
 const org=(await call('identity',undefined,owner,person,'',env)).body.workspaces[0].org_id;
 env.STRIPE_ACCOUNTS=org+'='+account;
 const post=(path,data)=>call(path,data,owner,person,'',env);
 assert.equal((await post('stripe/account',{account})).status,200);
 await post('loyalty/settings',{enabled:true});
 const product=(await post('product',{name:'Test item',sku:'TEST',category:'Test',price:100,cost:10,quantity:2,threshold:0,store:'london'})).body;
 const customer=(await post('customer',{name:'Buyer',email:'buyer@example.test'})).body;
 const requests=[];
 let refundAvailable=false;
 t.mock.method(globalThis,'fetch',async(url,{headers,body})=>{
   assert.equal(headers['Stripe-Account'],account);
   const path=new URL(url).pathname;
   requests.push({path,key:headers['Idempotency-Key']});
   if(path==='/v1/checkout/sessions'){
     assert.equal(body.get('line_items[0][price_data][unit_amount]'),'100');
     assert.equal(body.get('metadata[org]'),org);
     return Response.json({url:'https://checkout.example.test/session'});
   }
   assert.equal(path,'/v1/refunds');
   assert.equal(body.get('payment_intent'),intent);
   return refundAvailable?Response.json({status:'succeeded'}):Response.json({error:{message:'Temporary failure'}},{status:503});
 });
 const sale={key:'sandbox-sale',store:'london',method:'Stripe',customer:customer.id,emailReceipt:true,items:[{id:product.id,qty:1}]};
 const pending=await post('checkout',sale);
 assert.equal(pending.status,200);
 assert.equal(pending.body.status,'Pending');
 assert.equal((await post('checkout',sale)).body.id,pending.body.id);
 assert.equal(requests[0].key,requests[1].key);
 const state=async()=>(await call('state',undefined,owner,person,'',env)).body.workspace;
 const receipts=()=>DB.raw.prepare("SELECT count(*) AS n FROM email_outbox WHERE org_id=? AND kind='receipt'").get(org).n;
 assert.equal((await state()).products[0].stock.london,1);
 assert.equal(receipts(),0);
 assert.equal((await state()).customers[0].availablePoints,0);
 const raw=JSON.stringify({id:'evt_checkout_check',type:'checkout.session.completed',livemode:false,account,data:{object:{
   metadata:{org,order:pending.body.id,flow:'retail'},currency:'gbp',amount_total:100,payment_status:'paid',payment_intent:intent}}});
 const time=Math.floor(Date.now()/1000),sig=createHmac('sha256',env.STRIPE_WEBHOOK_SECRET).update(time+'.'+raw).digest('hex');
 for(let i=0;i<2;i++){
   const res=await api(new Request('https://retail.test/api/stripe/webhook',{method:'POST',body:raw,headers:{'Stripe-Signature':'t='+time+',v1='+sig}}),{DB,...env});
   assert.equal(res.status,200);
 }
 assert.equal(receipts(),1);
 assert.equal((await state()).customers[0].availablePoints,1);
 const refund={id:pending.body.id,reason:'Test return',restock:true};
 assert.equal((await post('refund',refund)).status,502);
 const beforeRetry=await state();
 assert.equal(beforeRetry.orders[0].status,'Paid');
 assert.equal(beforeRetry.products[0].stock.london,1);
 refundAvailable=true;
 for(let i=0;i<2;i++)assert.equal((await post('refund',refund)).body.status,'Refunded');
 const after=await state();
 assert.equal(after.customers[0].availablePoints,0);
 assert.equal(after.products[0].stock.london,2);
 assert.equal(after.movements.filter(m=>m.reason==='Return').length,1);
 assert.equal(requests.length,4);
 assert.equal(requests[2].key,requests[3].key);
 assert.notEqual(requests[0].key,requests[2].key);
});
test('Stripe receipt waits for a signed paid event and pending receipt data is removed with its customer',async()=>{
 const env={DB,RESEND_API_KEY:'mock',RETAILPILOT_FROM_EMAIL:'shop@example.test',STRIPE_WEBHOOK_SECRET:'whsec_mock'};
 const owner=(await call('onboard',{name:'Stripe Mail',store:'London',owner:'Owner'},'','stripe-mail')).cookie;
 const org=(await call('identity',undefined,owner,'stripe-mail')).body.workspaces[0].org_id;
 const shop=JSON.parse(DB.raw.prepare('SELECT document FROM organizations WHERE id=?').get(org).document);
 shop.stripeAccount='acct_mail';shop.customers.push({id:'buyer',email:'test@example.test'});
 shop.orders.push({id:'ORD-23',method:'Stripe',status:'Pending',emailReceipt:true,customer:'buyer',date:Date.now(),store:'london',items:[],discount:0,tax:200,total:1200});
 DB.raw.prepare('UPDATE organizations SET document=? WHERE id=?').run(JSON.stringify(shop),org);
 async function event(id,payment_status){
   const raw=JSON.stringify({id,type:'checkout.session.completed',livemode:false,account:'acct_mail',data:{object:{
     currency:'gbp',amount_total:1200,payment_status,payment_intent:'pi_mail',metadata:{org,flow:'retail',order:'ORD-23'}}}});
   const t=Math.floor(Date.now()/1000),signature=createHmac('sha256',env.STRIPE_WEBHOOK_SECRET).update(t+'.'+raw).digest('hex');
   return api(new Request('https://retail.test/api/stripe/webhook',{method:'POST',headers:{'Stripe-Signature':'t='+t+',v1='+signature},body:raw}),env);
 }
 const count=()=>DB.raw.prepare('SELECT count(*) AS n FROM email_outbox WHERE org_id=?').get(org).n;
 assert.equal((await event('evt_unpaid','unpaid')).status,200);assert.equal(count(),0);
 for(let i=0;i<2;i++)assert.equal((await event('evt_paid','paid')).status,200);
 assert.equal(count(),1);
 await call('customer/remove',{id:'buyer'},owner,'stripe-mail','',env);
 assert.equal(count(),0);
});
test('transactional emails survive provider failure and deduplicate sales, threshold crossings and invites',async()=>{
 const sent=[],env={DB,RESEND_API_KEY:'unit-test',RETAILPILOT_FROM_EMAIL:'shop@example.test',
   MAIL_FETCH:async(url,init)=>{sent.push({key:init.headers['Idempotency-Key'],payload:JSON.parse(init.body)});return new Response(null,{status:503})}};
 const person='mail-owner',owner=(await call('onboard',{name:'Mail Shop',store:'London',owner:'Mail Owner'},'',person)).cookie;
 const org=(await call('identity',undefined,owner,person)).body.workspaces[0].org_id;
 const post=(path,data)=>call(path,data,owner,person,'',env);
 const product=(await post('product',{sku:'MAIL',name:'Jacket',category:'Coats',price:5999,cost:1000,threshold:9,quantity:10,store:'london'})).body;
 const customer=(await post('customer',{name:'Buyer',email:'buyer@example.test'})).body;
 const sale={...cart('email-sale'),items:[{id:product.id,qty:2}],customer:customer.id,emailReceipt:true};
 for(let i=0;i<2;i++)assert.equal((await post('checkout',sale)).body.status,'Paid');
 const jobs=()=>DB.raw.prepare('SELECT * FROM email_outbox WHERE org_id=? ORDER BY kind').all(org);
 assert.deepEqual(jobs().map(j=>j.kind),['receipt','stock']);
 await post('checkout',{...sale,key:'below-threshold',emailReceipt:false});
 assert.equal(jobs().length,2);
 assert.equal(JSON.parse(jobs()[1].payload).to[0],person+'@example.com');
 assert.match(JSON.parse(jobs()[0].payload).text,/£119\.98/);
 await flushEmail(env);
 assert(jobs().every(j=>j.status==='queued'&&j.attempts===1));
 const first=sent.slice();
 DB.raw.prepare('UPDATE email_outbox SET next_attempt=0 WHERE org_id=?').run(org);
 env.MAIL_FETCH=async(url,init)=>{sent.push({key:init.headers['Idempotency-Key'],payload:JSON.parse(init.body)});return new Response('{}')};
 await Promise.all([flushEmail(env),flushEmail(env)]);
 assert.deepEqual(sent.slice(2).sort((a,b)=>a.key.localeCompare(b.key)),first.sort((a,b)=>a.key.localeCompare(b.key)));
 assert(jobs().every(j=>j.status==='accepted'&&j.payload===null));
 const invitation={email:'staff@example.test',role:'Cashier',key:crypto.randomUUID()};
 const invite=await post('invite',invitation);
 assert.equal(invite.body.sent,true);
 assert.equal((await post('invite',invitation)).body.link,invite.body.link);
 assert.equal(sent.length,5);
 assert.match(sent.at(-1).payload.text,/invite=/);
 const status=await post('email/status',undefined);
 assert.equal(status.body.counts.length,3);
 const demoCookie=await demo();
 await call('checkout',cart('demo-no-mail'),demoCookie,'','',env);
 assert.equal(DB.raw.prepare('SELECT count(*) AS n FROM email_outbox WHERE org_id<>?').get(org).n,0);
});
test('a stock transfer is atomic, permission-checked and safe to retry',async()=>{
 const owner=await demo(),cashier=await demo('Cashier'),other=await demo();
 const request={product:'JKT-001',from:'london',to:'manchester',qty:4,key:'shift-1'};
 const state=async cookie=>(await call('state',undefined,cookie)).body.workspace;
 const start=(await state(owner)).products[0].stock;
 for(const invalid of [{to:'london'},{qty:0},{qty:1.5},{qty:-1},{key:''}]){
   assert.equal((await call('transfer',{...request,...invalid},owner)).status,400);
 }
 assert.equal((await call('transfer',{...request,to:'unknown'},owner)).status,404);
 assert.equal((await call('transfer',{...request,qty:11},owner)).status,409);
 assert.equal((await call('transfer',request,cashier)).status,403);
 assert.equal((await state(owner)).movements.length,0);
 const retries=await Promise.all([call('transfer',request,owner),call('transfer',request,owner)]);
 assert.deepEqual(retries.map(r=>r.status),[200,200]);
 assert.equal(retries[0].body.id,retries[1].body.id);
 assert.equal((await call('transfer',{...request,qty:1},owner)).status,409);
 const after=await state(owner);
 assert.deepEqual(after.products[0].stock,{london:start.london-4,manchester:start.manchester+4});
 assert.deepEqual(after.movements.map(m=>[m.ref,m.store,m.otherStore,m.delta,m.after]),[
   ['TR-shift-1','london','manchester',-4,start.london-4],
   ['TR-shift-1','manchester','london',4,start.manchester+4]
 ]);
 assert.deepEqual((await state(other)).products[0].stock,start);
 const remaining=start.london-4;
 const contenders=await Promise.all([call('transfer',{...request,key:'last-transfer',qty:remaining},owner),
   call('checkout',cart('last-sale',remaining),owner)]);
 assert.deepEqual(contenders.map(r=>r.status).sort(),[200,409]);
 assert.equal((await state(owner)).products[0].stock.london,0);
});
test('CSV preview is read-only and concurrent confirmations create one batch in the selected store',async()=>{
 const cookie=await demo(),other=await demo(),cashier=await demo('Cashier');
 const csv='\uFEFFname,price,sku,category,quantity,barcode,cost\r\n"Coat, ""Blue""",19.95,CSV-1,Coats,4,001234,8.40\r\n"Summer\nShirt",12,CSV-2,Shirts,0,,\r\n';
 const batch={store:'manchester',csv};
 const preview=await call('products/import/preview',batch,cookie);
 assert.equal(preview.body.valid,true);
 assert.deepEqual(preview.body.rows.map(r=>r.line),[2,3]);
 assert.equal(preview.body.rows[0].product.name,'Coat, "Blue"');
 const commit={...batch,preview:preview.body.preview};
 assert.equal((await call('state',undefined,cookie)).body.workspace.products.some(p=>p.sku==='CSV-1'),false);
 assert.equal((await call('products/import',commit,other)).status,409);
 assert.equal((await call('products/import',{...commit,store:'london'},cookie)).status,409);
 assert.equal((await call('products/import/preview',batch,cashier)).status,403);
 assert.equal((await call('products/import',commit,cashier)).status,403);
 const results=await Promise.all([call('products/import',commit,cookie),call('products/import',commit,cookie)]);
 assert.deepEqual(results.map(r=>r.body.alreadyImported).sort(),[false,true]);
 assert.equal((await call('products/import/preview',batch,cookie)).body.alreadyImported,true);
 const s=(await call('state',undefined,cookie)).body.workspace;
 const imported=s.products.filter(p=>p.sku.startsWith('CSV-'));
 assert.equal(imported.length,2);
 assert.equal(imported[0].price,1995);assert.equal(imported[0].cost,840);assert.equal(imported[0].barcode,'001234');
 assert.deepEqual(imported[0].stock,{manchester:4});assert.equal(imported[1].name,'Summer\nShirt');
 assert.equal(s.movements.filter(m=>m.product===imported[0].id&&m.delta===4&&m.store==='manchester').length,1);
});

test('CSV import reports bad rows, enforces file limits and rechecks conflicts atomically',async()=>{
 const c=await demo(),header='sku,name,category,price,quantity,barcode';
 const preview=csv=>call('products/import/preview',{store:'london',csv},c);
 const invalid=await preview(header+'\nJKT-001,Existing,Coats,2,1,001\nNEW,X,Tops,-1,2.5,001\nnew,Y,Tops,3,0,\nBAD,X,Tops');
 assert.equal(invalid.body.valid,false);
 assert.deepEqual(invalid.body.rows.map(r=>r.line),[2,3,4,5]);
 assert.match(invalid.body.rows[1].errors.join(' '),/Barcode/);
 assert.match(invalid.body.rows[1].errors.join(' '),/price/);
 assert.match(invalid.body.rows[1].errors.join(' '),/quantity/);
 assert.match(invalid.body.rows[2].errors.join(' '),/SKU/);
 assert.match(invalid.body.rows[3].errors.join(' '),/Column count/);
 for(const csv of ['name,price\nx,2',header+'\n"open',header+',sku\n',header+'\n',header+',mystery\n',header+'\n'+('a,x,c,2,1,\n').repeat(501),'x'.repeat(262145)]){
   assert.equal((await preview(csv)).status,400);
 }
 const csv=header+'\nA-1,One,Tops,2,1,\nA-2,Two,Tops,2,1,';
 const p=await preview(csv);
 await call('product',{sku:'A-2',name:'Manual addition',category:'Tops',price:200,cost:0,quantity:1,threshold:5,store:'london'},c);
 const commit=await call('products/import',{store:'london',csv,preview:p.body.preview},c);
 assert.equal(commit.status,409);
 assert.equal((await call('state',undefined,c)).body.workspace.products.some(row=>row.sku==='A-1'),false);
});
test('manager edits a customer without losing purchases or overwriting a newer consent choice',async()=>{
 const owner=(await call('onboard',{name:'Profile shop',store:'London',owner:'Owner'},'','profile-owner')).cookie;
 const post=(path,data)=>call(path,data,owner,'profile-owner');
 const invite=await post('invite',{email:'profile-manager@example.com',role:'Manager'});
 const token=new URL(invite.body.link).searchParams.get('invite');
 const manager=(await call('join',{token,name:'Manager'},'','profile-manager')).cookie;
 const customer=(await post('customer',{name:'Buyer',email:'old@example.test',consent:true})).body;
 const item=(await post('product',{sku:'EDIT',name:'Shirt',category:'Clothes',price:900,cost:100,threshold:0,quantity:2,store:'london'})).body;
 const sale=await post('checkout',{...cart('edit-profile-order'),items:[{id:item.id,qty:1}],customer:customer.id});
 assert.equal(sale.status,200);
 const edit={id:customer.id,name:'Updated buyer',email:'new@example.test',phone:'',consent:false,revision:0};
 assert.equal((await post('customer/update',{...edit,email:'invalid'})).status,400);
 assert.equal((await call('customer/update',edit,await demo('Cashier'))).status,403);
 assert.equal((await call('customer/update',edit,await demo())).status,404);
 assert.equal((await call('customer/update',edit,manager,'profile-manager')).status,200);
 assert.equal((await post('customer/update',{...edit,consent:true})).status,409);
 const report=(await post('customer/export?id='+customer.id,undefined)).body;
 assert.equal(report.customer.marketingConsent,false);
 assert.equal(report.customer.email,edit.email);
 assert.deepEqual(report.purchases.map(o=>o.order),[sale.body.id]);
});
test('removing a customer detaches only that profile and preserves stock and sale records',async()=>{
 const owner=await demo();
 const {body:customer}=await call('customer',{name:'Removal test',email:'remove@example.test',phone:'123',consent:true},owner);
 const {body:sale}=await call('checkout',{...cart('profile-removal'),customer:customer.id},owner);
 const before=(await call('state',undefined,owner)).body.workspace;
 const request={id:customer.id};
 assert.equal((await call('customer/remove',request,await demo('Cashier'))).status,403);
 assert.equal((await call('customer/remove',request,await demo())).status,404);
 assert.equal((await call('customer/remove',request,owner)).status,200);
 assert.equal((await call('customer/remove',request,owner)).status,404);
 assert.equal((await call('customer/export?id='+customer.id,undefined,owner)).status,404);
 const after=(await call('state',undefined,owner)).body.workspace;
 assert.deepEqual(after.customers,before.customers.filter(c=>c.id!==customer.id));
 assert.deepEqual(after.orders,before.orders.map(o=>o.id===sale.id?{...o,customer:null}:o));
 assert.deepEqual(after.products,before.products);
 assert.deepEqual(after.movements,before.movements);
 assert.equal((await call('refund',{id:sale.id,reason:'Size',restock:true},owner)).body.status,'Refunded');
});
test('customer download is owner-only, tenant-scoped and limited to the requested buyer',async()=>{
 const owner=await demo();
 const {body:customer}=await call('customer',{name:'Export buyer',email:'buyer@example.test',consent:true},owner);
 const path='customer/export?id='+customer.id;
 await call('checkout',cart('walk-in'),owner);
 const {body:sale}=await call('checkout',{...cart('customer-sale'),customer:customer.id},owner);
 await call('refund',{id:sale.id,reason:'Wrong size',restock:true},owner);
 const report=await call(path,undefined,owner);
 assert.equal(report.status,200);
 assert.equal(report.body.customer.marketingConsent,true);
 assert.deepEqual(report.body.purchases.map(o=>o.order),[sale.id]);
 const [purchase]=report.body.purchases;
 assert.equal(purchase.totalPence,11998);
 assert.equal(purchase.refund.reason,'Wrong size');
 assert.equal(purchase.items[0].cost,undefined);
 assert.equal(purchase.key,undefined);
 assert.equal((await call(path,undefined,await demo())).status,404);
 assert.equal((await call(path,undefined,await demo('Cashier'))).status,403);
 assert.equal((await call(path)).status,401);
});
test('queued cash is scoped, repriced on the server and retried once after a lost response',async()=>{
 const c=await demo('Cashier'),other=await demo();
 const state=async()=> (await call('state',undefined,c)).body;
 const {register}=await state();
 const sale={...cart(crypto.randomUUID(),1),discount:0,received:6000,
   register:{scope:register.scope,capturedAt:Date.now(),total:5999,tax:1000,inclusive:true},
   items:[{id:'JKT-001',sku:'JKT-001',qty:1,price:5999,tax:20}]};
 const submit=(extra={},cookie=c)=>call('checkout',{...sale,...extra},cookie);
 assert.equal((await submit({},other)).status,403);
 assert.equal((await submit({method:'Demo card'})).status,400);
 assert.equal((await submit({customer:'c0'})).status,400);
 assert.equal((await submit({register:{...sale.register,scope:'other'}})).status,403);
 assert.equal((await submit({register:{...sale.register,total:4999}})).status,409);
 assert.equal((await submit({items:[{...sale.items[0],price:4999}]})).status,409);
 assert.equal((await state()).workspace.products[0].stock.london,10);
 const [first,retry]=await Promise.all([submit(),submit()]);
 assert.equal(first.status,200);
 assert.deepEqual(first.body,retry.body);
 assert.equal((await submit({received:7000})).status,409);
 const shop=(await state()).workspace;
 assert.equal(shop.products[0].stock.london,9);
 assert.equal(shop.orders.filter(o=>o.key===sale.key).length,1);
});

test('cash sale, VAT-inclusive receipt, refund, restock, and duplicate submissions',async()=>{
 const c=await demo(),before=(await call('state',undefined,c)).body.workspace;
 const r=await call('checkout',cart('sale-1'),c);assert.equal(r.status,200);assert.equal(r.body.total,11998);assert.equal(r.body.tax,2000);assert.equal(r.body.received-r.body.total,188002);
 assert.equal((await call('checkout',cart('sale-1'),c)).body.id,r.body.id);
 let after=(await call('state',undefined,c)).body.workspace;assert.equal(after.products[0].stock.london,8);assert.equal(after.orders.length,before.orders.length+1);assert.equal(after.movements.length,1);
 const b={id:r.body.id,reason:'Wrong size',restock:true};assert.equal((await call('refund',b,c)).body.status,'Refunded');await call('refund',b,c);
 after=(await call('state',undefined,c)).body.workspace;assert.equal(after.products[0].stock.london,10);assert.equal(after.movements.length,2);
});
test('competing checkouts and failed cards leave consistent inventory',async()=>{
 const c=await demo();await call('adjust',{product:'JKT-001',store:'london',delta:-9,reason:'Stock count'},c);
 const declined=await call('checkout',{...cart('decline',1),method:'Demo card',decline:true},c);assert.equal(declined.status,402);
 const results=await Promise.all([call('checkout',cart('first',1),c),call('checkout',cart('second',1),c)]);assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
 const s=(await call('state',undefined,c)).body.workspace;assert.equal(s.products[0].stock.london,0);assert.equal(s.movements.length,2);
});
test('tenant isolation, managed identities, membership invitations and plan limits',async()=>{
 const a=(await call('onboard',{name:'A',store:'Shop A',owner:'Alice'},'','alice')).cookie;
 const b=(await call('onboard',{name:'B',store:'Shop B',owner:'Bob'},'','bob')).cookie;
 assert.equal((await call('state',undefined,a,'bob')).status,401);
 assert.equal((await call('store',{name:'Too many'},a,'alice')).status,403);
 const product=await call('product',{name:'A only',sku:'SKU123',category:'Shirts',price:100,cost:20,threshold:1,store:'london',quantity:4},a,'alice');
 assert.equal((await call('adjust',{product:product.body.id,store:'london',delta:9,reason:'Count'},b,'bob')).status,404);
 const org=(await call('identity',undefined,a,'alice')).body.workspaces[0].org_id;
 assert.equal((await call('switch',{org},b,'bob')).status,404);
 const inv=await call('invite',{email:'lee@example.com',role:'Cashier'},a,'alice');assert.equal(inv.status,200);const token=new URL(inv.body.link).searchParams.get('invite');
 assert.equal((await call('join',{token,name:'Lee'},'','eve')).status,403);
 const joined=await call('join',{token,name:'Lee'},'','lee');assert.equal(joined.status,200);assert.equal((await call('invite',{email:'third@example.com',role:'Manager'},a,'alice')).status,403);
 assert.equal((await call('state',undefined,joined.cookie,'lee')).body.member.role,'Cashier');
});
test('cashier restrictions are enforced by the API',async()=>{const c=await demo('Cashier');for(const [path,b] of [['plan',{plan:'Business'}],['settings',{name:'X'}],['invite',{}],['adjust',{delta:1}],['product',{}]])assert.equal((await call(path,b,c)).status,403);
 const r=await call('checkout',cart('expensive'),c);assert.equal((await call('refund',{id:r.body.id,reason:'Return',restock:true},c)).status,403);
 const state=(await call('state',undefined,c)).body;assert.equal(state.workspace.products[0].cost,undefined);assert.equal(state.members.length,0);});
test('signed Stripe events settle once and reject altered payloads',async()=>{
 const s=await call('onboard',{name:'Pay shop',store:'London',owner:'Owner'},'','merchant');const id=(await call('identity',undefined,s.cookie,'merchant')).body.workspaces[0].org_id;
 const data=JSON.parse(DB.raw.prepare('SELECT document FROM organizations WHERE id=?').get(id).document);data.stripeAccount='acct_test';data.orders.push({id:'ORD-50',status:'Pending',total:1000,items:[]});DB.raw.prepare('UPDATE organizations SET document=? WHERE id=?').run(JSON.stringify(data),id);
 const secret='whsec_unit_test',event={id:'evt_test',type:'checkout.session.completed',livemode:false,account:'acct_test',data:{object:{metadata:{flow:'retail',org:id,order:'ORD-50'},currency:'gbp',amount_total:1000,payment_status:'paid',payment_intent:'pi_test'}}},raw=JSON.stringify(event),t=Math.floor(Date.now()/1000),sig='t='+t+',v1='+createHmac('sha256',secret).update(t+'.'+raw).digest('hex');
 await assert.rejects(verifyEvent(raw+' ',sig,secret));for(let i=0;i<2;i++){const r=await api(new Request('https://retail.test/api/stripe/webhook',{method:'POST',headers:{'Stripe-Signature':sig},body:raw}),{DB,STRIPE_WEBHOOK_SECRET:secret});assert.equal(r.status,200)}
 const after=JSON.parse(DB.raw.prepare('SELECT document FROM organizations WHERE id=?').get(id).document);assert.equal(after.events.length,1);assert.equal(after.orders[0].status,'Paid');});
test('purchase receiving is idempotent and stock is store-specific',async()=>{const c=await demo();const b={product:'JKT-001',store:'london',supplier:'v0',qty:5};const po=await call('purchase',b,c);assert.equal(po.status,200);for(let i=0;i<2;i++)await call('receive',{id:po.body.id},c);
 const s=(await call('state',undefined,c)).body.workspace;assert.equal(s.products[0].stock.london,15);assert.equal(s.products[0].stock.manchester,3);});
test('demo dashboard and all app pages render from persisted records',async()=>{const c=await demo(),{workspace,member,members}= (await call('state',undefined,c)).body;const {ctx}=await import('../public/core.js');Object.assign(ctx,{s:workspace,member,members});const {dashboard}=await import('../public/dashboard.js');assert.match(dashboard(),/Business overview/);const v=await import('../public/views.js');for(const name of ['products','inventory','sales','customers','suppliers','reports','staff','settings','billing','pos'])assert.ok(v[name]().length>200,name);});
test('role changes and removal take effect for an active staff session',async()=>{
 const owner=(await call('onboard',{name:'Staff shop',store:'Manchester',owner:'Mo'},'','mo')).cookie;
 const invite=await call('invite',{email:'rita@example.com',role:'Manager'},owner,'mo');
 const token=new URL(invite.body.link).searchParams.get('invite');const staff=(await call('join',{token,name:'Rita'},'','rita')).cookie;
 const updated=await call('member',{principal:'rita',role:'Cashier'},owner,'mo');assert.equal(updated.status,200);
 assert.equal((await call('state',undefined,staff,'rita')).body.member.role,'Cashier');
 await call('member',{principal:'rita',remove:true},owner,'mo');assert.equal((await call('state',undefined,staff,'rita')).status,401);
});
test('supplier and staff operations cannot cross workspaces',async()=>{const a=await demo(),b=await demo(),p=(await call('purchase',{supplier:'v0',product:'JKT-001',qty:1,store:'london'},a)).body;
 assert.equal((await call('receive',{id:p.id},b)).status,404);
 const who=(await call('state',undefined,a)).body.members.find(m=>m.role==='Manager');assert.equal((await call('member',{principal:who.principal,remove:true},b)).status,404);
});
test('WhatsApp delivery normalizes phones, retries failures, verifies webhooks and tracks delivery',async t=>{
 assert.equal(normalizeWhatsAppPhone('+44 7700 900123'),'447700900123');
 assert.equal(normalizeWhatsAppPhone('07700 900123'),'447700900123');
 assert.equal(normalizeWhatsAppPhone('0044-7700-900123'),'447700900123');
 assert.equal(normalizeWhatsAppPhone('not-a-phone'),'');
 assert.equal(normalizeWhatsAppPhone('123'),'');

 const db=openDatabase(); t.after(()=>db.raw.close());
 const sent=[]; let responseStatus=503,msgSeq=0;
 const appSecret='wa_test_secret',verifyToken='wa_verify_123';
 const env={DB:db,WHATSAPP_ACCESS_TOKEN:'wa-token',WHATSAPP_PHONE_NUMBER_ID:'100200300',WHATSAPP_APP_SECRET:appSecret,WHATSAPP_VERIFY_TOKEN:verifyToken,
   WHATSAPP_FETCH:async(url,init)=>{
     sent.push({url,auth:init.headers.Authorization,payload:JSON.parse(init.body)});
     if(responseStatus===200)return new Response(JSON.stringify({messages:[{id:'wamid.test.'+(++msgSeq)}]}),{status:200,headers:{'Content-Type':'application/json'}});
     return new Response(JSON.stringify({error:{message:'fail'}}),{status:responseStatus});
   }};
 const owner=(await call('onboard',{name:'WhatsApp Shop',store:'London',owner:'Wa Owner'},'','wa-owner','',env)).cookie;
 const as=(path,body,overrideEnv=env)=>call(path,body,owner,'wa-owner','',overrideEnv);
 const org=(await as('identity')).body.workspaces[0].org_id;
 const inv=await as('invite',{email:'cashier@example.com',role:'Cashier'});
 const cashier=(await call('join',{token:new URL(inv.body.link).searchParams.get('invite'),name:'Cashier'},'','wa-cashier','cashier@example.com',env)).cookie;

 assert.equal((await call('whatsapp/status',undefined,cashier,'wa-cashier','',env)).status,403);
 assert.equal((await call('integrations/check',{},cashier,'wa-cashier','',env)).status,403);
 assert.equal((await call('whatsapp/settings',{alertPhone:'+447700900111'},cashier,'wa-cashier','',env)).status,403);
 assert.equal((await as('whatsapp/settings',{alertPhone:'bad'})).status,400);
 const cfg=await as('whatsapp/settings',{alertPhone:'07700 900111'});
 assert.equal(cfg.status,200); assert.equal(cfg.body.alertPhone,'447700900111');

 const product=(await as('product',{sku:'WA-1',name:'Cotton Scarf',category:'Accessories',price:2500,cost:800,threshold:3,quantity:5,store:'london'})).body;
 const noPhone=(await as('customer',{name:'No Phone',email:'np@example.com',phone:''})).body;
 const buyer=(await as('customer',{name:'Sam Buyer',email:'sam@example.com',phone:'+44 7700 900222'})).body;

 assert.equal((await as('checkout',{key:'wa-no-cfg',method:'Cash',store:'london',items:[{id:product.id,qty:1}],received:2500,customer:buyer.id,whatsappReceipt:true},{DB:db})).status,503);
 assert.equal((await as('checkout',{key:'wa-no-phone',method:'Cash',store:'london',items:[{id:product.id,qty:1}],received:2500,customer:noPhone.id,whatsappReceipt:true})).status,400);

 const sale=await as('checkout',{key:'wa-sale-1',method:'Cash',store:'london',items:[{id:product.id,qty:2}],received:5000,customer:buyer.id,whatsappReceipt:true});
 assert.equal(sale.status,200);
 assert.equal((await as('checkout',{key:'wa-sale-1',method:'Cash',store:'london',items:[{id:product.id,qty:2}],received:5000,customer:buyer.id,whatsappReceipt:true})).status,200);
 // Stock dropped 5 -> 3 (crossed threshold 3): queues 1 receipt + 1 stock alert.
 // Another sale 3 -> 2 stays below threshold: no second stock alert.
 assert.equal((await as('checkout',{key:'wa-sale-2',method:'Cash',store:'london',items:[{id:product.id,qty:1}],received:2500})).status,200);
 const queued=db.raw.prepare('SELECT id,kind,status FROM whatsapp_outbox WHERE org_id=? ORDER BY kind').all(org);
 assert.deepEqual(queued.map(r=>[r.kind,r.status]),[['receipt','queued'],['stock','queued']]);

 await flushWhatsApp(env);
 assert.equal(sent.length,2);
 assert.equal(sent[0].url,'https://graph.facebook.com/v21.0/100200300/messages');
 assert.equal(sent[0].auth,'Bearer wa-token');
 assert.equal(db.raw.prepare("SELECT count(*) AS c FROM whatsapp_outbox WHERE org_id=? AND status='queued'").get(org).c,2);

 // Simulate backoff elapsed and Meta accepting messages.
 db.raw.prepare('UPDATE whatsapp_outbox SET next_attempt=0 WHERE org_id=?').run(org);
 responseStatus=200;
 await flushWhatsApp(env);
 const accepted=db.raw.prepare('SELECT id,kind,status,provider_id,payload FROM whatsapp_outbox WHERE org_id=? ORDER BY kind').all(org);
 assert.deepEqual(accepted.map(r=>[r.kind,r.status,r.payload]),[['receipt','accepted',null],['stock','accepted',null]]);
 assert.ok(accepted[0].provider_id.startsWith('wamid.test.'));

 // Webhook GET verification.
 const badVerify=await api(new Request('https://retail.test/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=abc'),env);
 assert.equal(badVerify.status,403);
 const goodVerify=await api(new Request('https://retail.test/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token='+verifyToken+'&hub.challenge=challenge-42'),env);
 assert.equal(goodVerify.status,200); assert.equal(await goodVerify.text(),'challenge-42');

 // Webhook POST signature checks & status updates.
 const whBody=JSON.stringify({entry:[{changes:[{value:{statuses:[{id:accepted[0].provider_id,status:'delivered'},{id:accepted[1].provider_id,status:'failed'}]}}]}]});
 const badSig=await api(new Request('https://retail.test/api/whatsapp/webhook',{method:'POST',headers:{'Content-Type':'application/json','X-Hub-Signature-256':'sha256='+'0'.repeat(64)},body:whBody}),env);
 assert.equal(badSig.status,401);
 const noSecret=await api(new Request('https://retail.test/api/whatsapp/webhook',{method:'POST',headers:{'Content-Type':'application/json'},body:whBody}),{...env,WHATSAPP_APP_SECRET:''});
 assert.equal(noSecret.status,503);
 const sig='sha256='+createHmac('sha256',appSecret).update(whBody).digest('hex');
 const goodHook=await api(new Request('https://retail.test/api/whatsapp/webhook',{method:'POST',headers:{'Content-Type':'application/json','X-Hub-Signature-256':sig},body:whBody}),env);
 assert.equal(goodHook.status,200);

 const status=(await as('whatsapp/status')).body;
 assert.equal(status.configured,true); assert.equal(status.webhookConfigured,true); assert.equal(status.alertPhone,'447700900111');
 assert.deepEqual(status.counts.sort((a,b)=>a.kind.localeCompare(b.kind)),[{kind:'receipt',status:'delivered',count:1},{kind:'stock',status:'failed',count:1}]);
});
test('Stripe WhatsApp receipt waits for signed paid event and is deleted when customer is removed',async t=>{
 const db=openDatabase(); t.after(()=>db.raw.close());
 const env={DB:db,WHATSAPP_ACCESS_TOKEN:'wa-token',WHATSAPP_PHONE_NUMBER_ID:'100200300',STRIPE_TEST_KEY:'sk_test_mock',STRIPE_WEBHOOK_SECRET:'whsec_wa_mock',STRIPE_ACCOUNTS:''};
 const owner=(await call('onboard',{name:'Stripe WA',store:'London',owner:'Owner'},'','stripe-wa','',env)).cookie;
 const org=(await call('identity',undefined,owner,'stripe-wa','',env)).body.workspaces[0].org_id;
 env.STRIPE_ACCOUNTS=org+'=acct_wa';
 const origFetch=globalThis.fetch; t.after(()=>{globalThis.fetch=origFetch});
 globalThis.fetch=async()=>new Response(JSON.stringify({id:'cs_wa_1',url:'https://checkout.stripe.test/wa'}),{status:200,headers:{'Content-Type':'application/json'}});
 assert.equal((await call('stripe/account',{account:'acct_wa'},owner,'stripe-wa','',env)).status,200);
 const product=(await call('product',{sku:'SWA-1',name:'Wool Hat',category:'Hats',price:2000,cost:500,threshold:0,quantity:5,store:'london'},owner,'stripe-wa','',env)).body;
 const customer=(await call('customer',{name:'Pat WA',email:'',phone:'+44 7700 900333'},owner,'stripe-wa','',env)).body;

 const pending=await call('checkout',{key:'swa-1',method:'Stripe',store:'london',items:[{id:product.id,qty:1}],customer:customer.id,whatsappReceipt:true},owner,'stripe-wa','',env);
 assert.equal(pending.status,200); assert.equal(pending.body.status,'Pending');
 assert.equal(db.raw.prepare('SELECT count(*) AS c FROM whatsapp_outbox WHERE org_id=?').get(org).c,0);

 const ts=Math.floor(Date.now()/1000);
 const raw=JSON.stringify({id:'evt_wa_paid',type:'checkout.session.completed',livemode:false,account:'acct_wa',data:{object:{amount_total:2000,currency:'gbp',payment_status:'paid',payment_intent:'pi_wa_1',metadata:{org,order:pending.body.id,flow:'retail'}}}});
 const sig='t='+ts+',v1='+createHmac('sha256',env.STRIPE_WEBHOOK_SECRET).update(ts+'.'+raw).digest('hex');
 const hook=await api(new Request('https://retail.test/api/stripe/webhook',{method:'POST',headers:{'Stripe-Signature':sig},body:raw}),env);
 assert.equal(hook.status,200);
 assert.equal(db.raw.prepare("SELECT count(*) AS c FROM whatsapp_outbox WHERE org_id=? AND kind='receipt' AND status='queued'").get(org).c,1);

 assert.equal((await call('customer/remove',{id:customer.id},owner,'stripe-wa','',env)).status,200);
 assert.equal(db.raw.prepare('SELECT count(*) AS c FROM whatsapp_outbox WHERE org_id=?').get(org).c,0);
});
