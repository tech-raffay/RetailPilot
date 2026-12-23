import {ctx,esc,money,date,orders,net,margin,sum,startDay,lowItems,btn,cardTitle,pageTitle,buyer,photo,empty,select,badge,stock,localStore,storeName,table,searchInput,filtered,filteredProducts,pager,slice,cashRole,owner,icon,initials} from './core.js';
import {cashReference,stockAfterQueue} from './offline.js';
import {reportOrders,reportInsights,comparison} from './analytics.js';
import {rangeSelect,best} from './dashboard.js';
import {forecastView} from './forecast.js';
import {retailPlans,planAllowance} from './plans.js';
const tr=(cells,act='',id='')=>`<tr ${act?`class="clickrow" data-act="${act}" data-id="${esc(id)}" tabindex="0"`:''}>${cells.map(x=>'<td>'+x+'</td>').join('')}</tr>`;
const productCell=p=>`<span class="product-cell">${photo(p)}<span><b>${esc(p.name)}</b><small>${esc([p.color,p.size].filter(Boolean).join(' · ')||p.sku)}</small></span></span>`;
export const tabs=(names)=>`<div class="tabs">${names.map(n=>`<button data-act="tab" data-id="${esc(n)}" class="${ctx.tab===n?'active':''}">${esc(n)}</button>`).join('')}</div>`;
const options=values=>values.map(s=>[s,s]);
function listing(title,desc,action,controls,cols,data,row){return pageTitle(title,desc,action)+`<section class="panel listing"><div class="toolbar">${controls}<span class="count">${data.length} records</span></div>${table(cols,slice(data).map(row))}${pager(data.length)}</section>`}
export function products(){const data=filteredProducts();
 return listing('Products','Manage your product catalog and variants.',cashRole()?'':btn('Print labels','barcodeLabels','print')+btn('Import CSV','catalogImportForm','upload')+btn('Add product','productForm','plus','primary'),searchInput('Search products, SKU or barcode')+select('filter',options(['All',...new Set(ctx.s.products.map(p=>p.category))]),ctx.filter,'Category'),['Product','SKU','Category','Price','Stock'],data,p=>tr([productCell(p),esc(p.sku),esc(p.category),money(p.price),String(stock(p))],'showProduct',p.id))}
export function inventory(){
 const sections=tabs(['Stock levels','Low stock','Movements','Forecast']);
 if(ctx.tab==='Forecast'&&!cashRole()){
   return pageTitle('Inventory','Plan replenishment for each product and store.')+
     `<section class="panel listing inventory-plan">${sections}${forecastView()}</section>`;
 }
 const moves=ctx.tab==='Movements',low=ctx.tab==='Low stock';
 const rows=moves?ctx.s.movements.filter(m=>(ctx.store==='all'||m.store===ctx.store)&&filtered([m.name,m.reason,m.ref])).reverse():ctx.s.products.flatMap(p=>ctx.s.stores.filter(s=>(ctx.store==='all'||ctx.store===s.id)&&(!low||(p.stock[s.id]||0)<=p.threshold)&&filtered([p.name,p.sku,s.name])).map(s=>({p,s,n:p.stock[s.id]||0})));
 const canTransfer=ctx.s.stores.length>1&&ctx.s.products.length>0;
 const transfer=btn('Transfer stock','transferForm','','secondary',canTransfer?'':'disabled title="Add a product and a second store to transfer stock."');
 return pageTitle('Inventory','Track stock levels and movements across your stores.',transfer+btn('Adjust stock','adjustForm','sliders','primary'))+`<section class="panel listing">${sections}<div class="toolbar">${searchInput('Search inventory')}<span class="count">${rows.length} records</span></div>${moves?table(['Product','Store','Change','Reason','Reference','Date'],slice(rows).map(m=>tr([esc(m.name),esc(storeName(m.store)),(m.delta>0?'+':'')+m.delta,esc(m.reason)+(m.otherStore?' · '+esc(storeName(m.otherStore)):''),esc(m.ref||'—'),date(m.date)])),'No stock movements yet'):table(['Product','Store','On hand','Threshold','Status'],slice(rows).map(({p,s,n})=>tr([productCell(p),esc(s.name),'<b>'+n+'</b>',p.threshold,badge(n===0?'Out of stock':n<=p.threshold?'Low stock':'In stock')],'adjustForm',p.id+'|'+s.id)))}${pager(rows.length)}</section>`}
export function sales(){const data=orders().filter(o=>filtered([o.id,cashReference(o),buyer(o.customer),o.method])&&(ctx.filter==='All'||o.status===ctx.filter));return listing('Orders','Review sales, print receipts, and manage returns.',btn('Export CSV','export','download'),searchInput('Search order or customer')+select('filter',options(['All','Paid','Refunded','Pending','Cancelled']),ctx.filter,'Order status'),['Order','Customer','Store','Date','Status','Amount'],data,o=>tr(['<b class="order-id">#'+esc(o.id)+'</b>',esc(buyer(o.customer)),esc(storeName(o.store)),date(o.date),badge(o.status),money(o.total)],'order',o.id))}
export function customers(){const data=ctx.s.customers.filter(c=>filtered([c.name,c.email]));return listing('Customers','Customer profiles and purchase history.',btn('Add customer','customerForm','plus','primary'),searchInput('Search customers'),['Customer','Email','Orders','Total spent'],data,c=>{const os=orders().filter(o=>o.customer===c.id&&o.status==='Paid');return tr([`<span class="person"><span class="avatar small">${initials(esc(c.name))}</span><b>${esc(c.name)}</b></span>`,esc(c.email),os.length,money(sum(os,net))],'customerDetail',c.id)})}
function purchaseProduct(id){
 const product=ctx.s.products.find(row=>row.id===id);
 if(!product)return esc(id);
 return `<span class="product-cell">${photo(product)}<span><b>${esc(product.name)}</b><small>${esc(product.sku)}</small></span></span>`;
}
export function suppliers(){const po=ctx.tab==='Purchase orders';return pageTitle('Suppliers','Manage suppliers, purchase orders, and deliveries.',btn(po?'New purchase order':'Add supplier',po?'poForm':'supplierForm','plus','primary'))+`<section class="panel listing">${tabs(['Suppliers','Purchase orders'])}${po?table(['Order','Supplier','Product','Qty','Store','Status',''],ctx.s.purchaseOrders.map(o=>tr([esc(o.id),esc(ctx.s.suppliers.find(s=>s.id===o.supplier)?.name),purchaseProduct(o.product),o.qty,esc(storeName(o.store)),badge(o.status),o.status==='Ordered'?btn('Receive','receive','','text',`data-id="${o.id}"`):''])),'No purchase orders yet'):table(['Supplier','Email','Phone'],ctx.s.suppliers.map(s=>tr([esc(s.name),esc(s.email),esc(s.phone||'—')])),'No suppliers yet')}</section>`}
export function reports(){
  const paid = reportOrders();
  const prior = reportOrders(1);
  const previousSales = sum(prior,net);
  const channel = select('filter',[['All','All channels'],...options(['In-store','Online store','Click & collect'])],ctx.filter,'Sales channel');
  const sales = sum(paid,net);
  const end = startDay();
  const start = end - (ctx.days - 1) * 86400000;
  const dateFormat = {day:'numeric', month:'short', year:'numeric', timeZone:'UTC'};
  const period = date(start,dateFormat) + ' – ' + date(end,dateFormat) + ' (UTC)';
  const actions = channel + rangeSelect() + btn('Export CSV','export','download') + btn('Print / Save PDF','print');
  const summary = [
    ['Paid sales',sales,previousSales],
    ['Average order',paid.length?sales/paid.length:0,prior.length?previousSales/prior.length:0],
    ['Gross profit',sum(paid,margin),sum(prior,margin)]
  ];
  const rows = best(paid).map(({p,qty,total}) => tr([
    `<span class="product-cell">${photo(p)}<b>${esc(p.name)}</b></span>`, qty, money(total)
  ]));
  return `<div class="sales-report">
    ${pageTitle('Reports','Paid orders compared with the previous '+ctx.days+' days.',actions)}
    <header class="report-print-heading">
      <h1>Sales report</h1><p>${esc(ctx.s.name)} · ${esc(storeName(ctx.store))}</p><p>${period} &middot; ${esc(ctx.filter==='All'?'All channels':ctx.filter)}</p>
    </header>
    <div class="summary-strip">${summary.map(([label,value,previous]) => `<div class="panel"><span>${label}</span><strong>${money(value)}</strong>${comparison(value,previous,prior.length)}</div>`).join('')}</div>
    ${reportInsights(paid)}
    <section class="panel listing">${cardTitle('Product performance','bars')}${rows.length ? table(['Product','Units sold','Sales'],rows) : empty('No paid sales in this period')}</section>
  </div>`;
}
export function staff(){return pageTitle('Team members','Manage workspace access and staff roles.',btn('Invite member','inviteForm','plus','primary'))+`<section class="panel listing">${table(['Name','Email','Role'],ctx.members.map(m=>tr([`<span class="person"><span class="avatar small">${initials(esc(m.name))}</span><b>${esc(m.name)}</b></span>`,esc(m.email),esc(m.role)],m.role==='Owner'?'':'memberForm',m.principal)))}</section>`}
export function settings(){return pageTitle('Store settings','Business details, locations, and payment settings.')+`<div class="setting-grid"><section class="panel settings">${cardTitle('Business details','building',btn('Edit','settingsForm','edit','text'))}<dl><dt>Business name</dt><dd>${esc(ctx.s.name)}</dd><dt>Currency</dt><dd>GBP (£)</dd><dt>Default VAT</dt><dd>${ctx.s.vat}%</dd><dt>Tax display</dt><dd>${ctx.s.inclusive?'Tax inclusive':'Tax exclusive'}</dd></dl></section><section class="panel settings">${cardTitle('Store locations','store',btn('Add store','storeForm','plus','text'))}${ctx.s.stores.map(s=>`<div class="item-line"><span>${icon('pin')} ${esc(s.name)}</span><small>${esc(s.address)}</small></div>`).join('')}</section><section class="panel settings">${cardTitle('Payments','card')}<dl><dt>Cash</dt><dd>Enabled</dd><dt>Card processing</dt><dd>${ctx.s.demo?'Demo provider':ctx.cardEnabled?'Stripe test mode':'Disconnected'}</dd></dl>${ctx.s.demo?'':btn('Connect merchant','stripeForm','card')+(ctx.s.stripeAccount?btn('Continue Stripe setup','merchantSetup','','primary'):'')+btn('Check connections','checkConnections','','text')}</section><section class="panel settings">${cardTitle('Online storefront','store',btn('Edit storefront','storefrontForm','edit','text'))}<dl><dt>Pickup shop</dt><dd>${ctx.s.storefront?.enabled?esc(storeName(ctx.s.storefront.store)):'Closed'}</dd></dl>${ctx.s.storefront?.enabled?'<a class="btn secondary" target="_blank" rel="noopener" href="'+esc(ctx.s.storefrontUrl)+'">Open storefront</a>':''}</section><section class="panel settings">${cardTitle('Customer loyalty','users',btn('Edit loyalty program','loyaltyForm','edit','text'))}<dl><dt>Program</dt><dd>${ctx.s.loyaltyEnabled?'Enabled':'Off'}</dd><dt>Earn</dt><dd>1 point per £1</dd><dt>Reward</dt><dd>${ctx.s.loyaltyReward.points} points for ${ctx.s.loyaltyReward.discount}% off</dd></dl></section><section class="panel settings">${cardTitle('Workspace','grid')}${ctx.s.demo?'':btn('Email delivery','emailStatus','','text')+btn('WhatsApp delivery','whatsappStatus','','text')}<div class="item-line"><span>${ctx.s.demo?'Demo workspace':'Business workspace'}</span>${btn('Switch workspace','workspace','','text')}</div></section></div>`}
export function billing(){
 const {plan:currentPlan,billing:status,demo}=ctx.s;
 const trial=!demo&&status==='trial';
 function planButton(plan){
   const current=plan===currentPlan;
   const label=current&&trial?'Subscribe to '+plan:current?'Current plan':'Choose '+plan;
   return btn(label,'choosePlan','','secondary',`data-id="${plan}" ${current&&!trial?'disabled':''}`);
 }
 return pageTitle('Billing & plans',ctx.s.demo?'Compare plans and try plan limits in this demo.':'Manage your subscription and workspace limits.',!ctx.s.demo&&ctx.s.stripeCustomer?btn('Manage subscription','portal','card'):'')+`<section class="panel settings billing-info">${cardTitle('Current subscription','card')}<dl><dt>Plan</dt><dd>${esc(ctx.s.plan)}</dd><dt>Status</dt><dd>${esc(ctx.s.billing)}</dd>${ctx.s.billing==='trial'?`<dt>Trial ends</dt><dd>${date(ctx.s.trialEnd)}</dd>`:''}</dl></section><div class="plans">${Object.entries(retailPlans).map(([plan,{price:p,stores,staff}])=>`<div class="panel plan ${plan===ctx.s.plan?'current':''}"><h2>${plan}</h2><strong>£${p}<small>/ month</small></strong><p>${icon('store')} ${planAllowance(stores,'store')}</p><p>${icon('users')} ${planAllowance(staff,'staff')}</p>${planButton(plan)}</div>`).join('')}</div>`}
export function cartLines(){return Object.entries(ctx.cart).map(([id,qty])=>({p:ctx.s.products.find(x=>x.id===id),qty})).filter(l=>l.p&&l.qty>0)}
function saleDiscount(){return ctx.redeemReward?ctx.s.loyaltyReward.discount:ctx.discount}
function loyaltyControl(){
  const customer=ctx.s.customers.find(c=>c.id===ctx.customer);
  if(!ctx.s.loyaltyEnabled||!customer)return '';
  const reward=ctx.s.loyaltyReward;
  const eligible=customer.availablePoints>=reward.points&&!ctx.discount;
  const label=ctx.redeemReward?'Remove reward':'Use '+reward.points+' points for '+reward.discount+'% off';
  return `<div class="item-line"><span>${customer.availablePoints} loyalty points</span>${eligible||ctx.redeemReward?btn(label,'toggleReward','','text'):''}</div>`;
}
export function totals(){const discount=saleDiscount(),lines=cartLines(),sub=sum(lines,l=>l.p.price*l.qty),after=Math.round(sub*(1-discount/100)),tax=Math.round(sum(lines,l=>l.p.price*l.qty*(1-discount/100)*(l.p.tax??ctx.s.vat)/(ctx.s.inclusive?100+(l.p.tax??ctx.s.vat):100)));return {sub,after,tax,total:after+(ctx.s.inclusive?0:tax)}}
export function pos(){const units=stockAfterQueue(),data=ctx.s.products.filter(p=>filtered([p.name,p.sku,p.barcode,p.size])&&(ctx.filter==='All'||p.category===ctx.filter)),lines=cartLines(),t=totals();return pageTitle('Point of sale',storeName(localStore())+' · Register 01 · F2 search · F4 checkout',btn('Exit register',cashRole()?'go-orders':'go-overview','exit'))+`<div class="pos-grid"><section><div class="pos-tools">${searchInput('Find a product or scan barcode')}${select('filter',options(['All',...new Set(ctx.s.products.map(p=>p.category))]),ctx.filter,'Category')}</div><div class="catalog">${data.map(p=>`<button class="catalog-item" data-act="cartAdd" data-id="${esc(p.id)}" ${units(p)===0?'disabled':''}>${photo(p,'catalog-photo')}<strong>${esc(p.name)}</strong><small>${esc(p.size)} · ${units(p)} in stock</small><b>${money(p.price)}</b></button>`).join('')||empty('No products found')}</div></section><section class="panel cart">${cardTitle('Current sale','cart',`<span class="count">${sum(lines,l=>l.qty)} item${sum(lines,l=>l.qty)===1?'':'s'}</span>`)}${select('customer',[['','Walk-in customer'],...ctx.s.customers.map(c=>[c.id,c.name])],ctx.customer,'Customer')}${loyaltyControl()}<div class="cart-items">${lines.map(({p,qty})=>`<div class="cart-item">${photo(p)}<div><b>${esc(p.name)}</b><small>${esc(p.size)} · ${money(p.price)}</small><span class="stepper">${btn('','cartMinus','minus','quiet',`aria-label="Remove one" data-id="${esc(p.id)}"`)}${qty}${btn('','cartAdd','plus','quiet',`aria-label="Add one" data-id="${esc(p.id)}"`)}</span></div><strong>${money(p.price*qty)}</strong></div>`).join('')||empty('Your cart is empty','Select a product to start a sale.')}</div><dl><dt>Subtotal</dt><dd>${money(t.sub)}</dd><dt>Discount</dt><dd>${btn(String(saleDiscount())+'%','discount','edit','text')}</dd><dt>VAT ${ctx.s.inclusive?'(included)':''}</dt><dd>${money(t.tax)}</dd><dt class="total">Total</dt><dd class="total">${money(t.total)}</dd></dl>${btn('Checkout','checkoutForm','card','primary full',lines.length?'':'disabled')}</section></div>`}

