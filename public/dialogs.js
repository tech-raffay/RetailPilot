import {ctx,esc,money,icon,date,buyer,photo,badge,btn,field,selectField,form,modal,api,notify,localStore,storeName,stock,cashRole,owner,orders,net,sum,table,empty,lowItems} from './core.js';
import {bindPhotoInput,photoControls} from './product-photo.js';
import {cashReference} from './offline.js';
import {totals} from './views.js';
const shops=()=>ctx.s.stores.map(s=>[s.id,s.name]);
const variants=()=>ctx.s.products.map(p=>[p.id,p.name+' · '+p.sku+' · '+p.size]);
const check=(name,label,checked=false)=>`<label class="checkbox"><input name="${name}" type="checkbox" ${checked?'checked':''}>${esc(label)}</label>`;
const desc=v=>`<p class="dialog-desc">${esc(v)}</p>`;
function pointsReceipt(order){
 const {earned,redeemed}=order.loyalty;
 if(order.status==='Refunded')return '<dt>Points reversed</dt><dd>'+earned+'</dd>'+(redeemed?'<dt>Points restored</dt><dd>'+redeemed+'</dd>':'');
 if(order.status==='Cancelled')return '';
 return (redeemed?'<dt>Points '+(order.status==='Pending'?'reserved':'used')+'</dt><dd>'+redeemed+'</dd>':'')
   +'<dt>Points '+(order.status==='Pending'?'on payment':'earned')+'</dt><dd>'+earned+'</dd>';
}
export function orderDetail(id){const o=ctx.s.orders.find(x=>x.id===id);if(!o)return;
 modal('Order #'+o.id,`<div class="receipt"><div class="receipt-brand"><img src="/mark.svg" width="32" alt=""><h3>${esc(ctx.s.name)}</h3>${badge(o.status)}</div><p>${esc(storeName(o.store))} · ${date(o.date,{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'})}</p><dl>${o.registeredAt?`<dt>Cash reference</dt><dd>${esc(cashReference(o))}</dd>`:''}<dt>Customer</dt><dd>${esc(buyer(o.customer))}</dd><dt>Cashier</dt><dd>${esc(o.operator)}</dd><dt>Payment</dt><dd>${esc(o.method)}</dd></dl>${o.items.map(l=>`<div class="receipt-line"><span>${esc(l.name)}<small>${esc(l.sku)} · ${l.qty} × ${money(l.price)}</small></span><b>${money(l.price*l.qty)}</b></div>`).join('')}<dl>${o.discount?`<dt>Discount</dt><dd>${o.discount}%</dd>`:''}${o.loyalty?pointsReceipt(o):''}<dt>VAT</dt><dd>${money(o.tax)}</dd><dt class="total">Total</dt><dd class="total">${money(o.total)}</dd>${o.method==='Cash'&&o.received!=null?`<dt>Cash received</dt><dd>${money(o.received)}</dd><dt>Change</dt><dd>${money(o.received-o.total)}</dd>`:''}</dl>${o.pickup?desc('Pickup at '+o.pickup.location+(o.pickup.collectedAt?' · Collected':'')):''}${o.refund?desc('Return reason: '+o.refund.reason):''}</div><div class="form-foot order-actions">${['Paid','Refunded'].includes(o.status)?btn('Invoice','invoice','receipt','secondary',`data-id="${esc(o.id)}"`):''}${o.pickup&&o.status==='Paid'&&!o.pickup.collectedAt?btn('Collect order','collectForm','','secondary',`data-id="${esc(id)}"`):''}${o.status==='Paid'?btn('Return order','refundForm','','secondary',`data-id="${esc(id)}"`):''}${(!o.pickup&&!o.paymentProcessing&&o.status==='Pending'&&o.method==='Stripe'?btn('Resume checkout','resumePay','card','primary',`data-id="${esc(id)}"`):'')+btn('Print receipt','print','print','primary')}</div>`)}
export function showForm(act,id=''){
 const p=ctx.s.products.find(x=>x.id===id),s=ctx.s;
 if(act==='transferForm'){
   if(cashRole()||s.stores.length<2||!s.products.length)return;
   const source=localStore(),destination=s.stores.find(store=>store.id!==source);
   const fields=selectField('Product variant','product',variants())+
     selectField('From store','from',shops(),source)+selectField('To store','to',shops(),destination.id)+
     field('Units to transfer','qty','number',1,'required min="1" step="1" aria-describedby="transfer-stock"')+
     '<p id="transfer-stock" aria-live="polite"></p><input type="hidden" name="key" value="'+crypto.randomUUID()+'">';
   modal('Transfer stock',form('transfer',fields,'Confirm transfer'));
   const transfer=document.querySelector('form[data-form="transfer"]');
   function updateStock(){
     const {product,from,to,qty}=transfer.elements;
     for(const option of to.options)option.disabled=option.value===from.value;
     if(to.value===from.value)to.value=s.stores.find(store=>store.id!==from.value).id;
     const available=s.products.find(item=>item.id===product.value).stock[from.value]||0;
     qty.max=Math.min(available,999999);
     transfer.querySelector('#transfer-stock').textContent=available+' units available at '+storeName(from.value)+'.';
     transfer.querySelector('[type="submit"]').disabled=available===0;
   }
   transfer.addEventListener('change',updateStock);
   updateStock();
   return;
 }
 if(act==='order')return orderDetail(id);
 if(act==='showProduct'&&p)return modal(p.name,`<div class="detail-product">${photo(p,'detail-photo')}<div><span class="muted">${esc(p.category)}</span><h3>${money(p.price)}</h3><p>${esc(p.color)} · ${esc(p.size)}</p><small>${esc(p.sku)}</small></div></div><dl>${s.stores.map(st=>`<dt>${esc(st.name)}</dt><dd>${p.stock[st.id]||0} in stock</dd>`).join('')}</dl><div class="form-foot">${cashRole()?'':btn('Print labels','barcodeLabels','print','secondary',`data-id="${esc(id)}"`)+btn('Edit product','productForm','edit','secondary',`data-id="${esc(id)}"`)}${btn('Add to sale','addFromProduct','cart','primary',`data-id="${esc(id)}"`)}</div>`);
 if(act==='productForm'){
   modal(p?'Edit product':'Add product',form('product',`<input type="hidden" name="id" value="${esc(p?.id)}">${field('Product name','name','text',p?.name)}<div class="form-grid">${field('SKU','sku','text',p?.sku)}${field('Barcode','barcode','text',p?.barcode,'')}${field('Category','category','text',p?.category)}${field('Colour','color','text',p?.color,'')}${field('Size','size','text',p?.size,'')}${field('VAT (%)','tax','number',p?.tax??s.vat,'required min="0" max="100"')}${field('Retail price (£)','price','number',(p?.price||0)/100,'required min="0" step=".01"')}${field('Unit cost (£)','cost','number',(p?.cost||0)/100,'required min="0" step=".01"')}${field('Low-stock threshold','threshold','number',p?.threshold??5,'required min="0"')}${p?'':field('Opening quantity','quantity','number',0,'required min="0"')}</div>${p?'':selectField('Opening stock location','store',shops(),localStore())}${photoControls(p)}`,'Save product'),true);
   return bindPhotoInput(document.querySelector('[data-form="product"]'));
 }
 if(act==='adjustForm'){const [pid,store]=id.split('|');return modal('Adjust stock',form('adjust',selectField('Product','product',variants(),pid)+selectField('Location','store',shops(),store||localStore())+field('Quantity change','delta','number','','required placeholder="e.g. 5 or -2"')+field('Reason','reason','text','','required placeholder="e.g. Stock count correction"'),'Save adjustment'))}
 if(act==='refundForm')return modal('Return order #'+id,form('refund',`<input type="hidden" name="id" value="${esc(id)}">${desc('Record a full refund against this sale.')}${field('Reason for return','reason')}${check('restock','Return items to available stock',true)}`,'Confirm return'));
 if(act==='customerForm'||act==='supplierForm'||act==='editCustomerForm'){
   const editing=act==='editCustomerForm';
   const customer=editing?s.customers.find(row=>row.id===id):null;
   if(editing&&(!customer||cashRole()))return;
   const entity=act==='supplierForm'?'supplier':'customer';
   const editFields=editing?`<input type="hidden" name="id" value="${esc(id)}"><input type="hidden" name="revision" value="${customer.revision??0}">`:'';
   const fields=field('Name','name','text',customer?.name,'required maxlength="120"')
     +field('Email','email','email',customer?.email,'maxlength="120"')
     +field('Phone','phone','tel',customer?.phone,'maxlength="120"');
   const preference=entity==='customer'?check('consent','Customer agreed to marketing messages',customer?.consent)
     +'<a href="/privacy.html" target="_blank" rel="noopener">Customer privacy notice</a>':'';
   return modal(editing?'Edit customer profile':'Add '+entity,
     form(editing?'customer/update':entity,editFields+fields+preference,editing?'Save changes':'Save '+entity));
 }
 if(act==='customerDetail'){
   const customer=s.customers.find(row=>row.id===id);
   if(!customer)return;
   const os=orders().filter(o=>o.customer===id);
   const details=[['Email',customer.email||'—'],['Phone',customer.phone||'—'],
     ['Marketing consent',customer.consent?'Opted in':'Not opted in'],['Total spent',money(sum(os,net))]];
   if(s.loyaltyEnabled||customer.availablePoints)details.push(['Available loyalty points',customer.availablePoints]);
   const history=table(['Order','Date','Total'],os.slice(0,20).map(o=>
     `<tr data-act="order" data-id="${esc(o.id)}" class="clickrow" tabindex="0"><td>#${esc(o.id)}</td><td>${date(o.date)}</td><td>${money(o.total)}</td></tr>`),'No purchases yet');
   const target=`data-id="${esc(id)}"`;
   const edit=cashRole()?'':btn('Edit profile','editCustomerForm','edit','secondary',target);
   const ownerActions=owner()?'<a class="btn secondary" href="/api/customer/export?id='+encodeURIComponent(id)+'" download>Download customer data</a>'
     +btn('Remove profile','removeCustomerForm','','secondary',target):'';
   return modal(customer.name,details.map(([label,value])=>`<div class="item-line"><span>${label}</span><b>${esc(value)}</b></div>`).join('')
     +'<h3>Purchase history</h3>'+history+(edit||ownerActions?'<div class="form-foot">'+edit+ownerActions+'</div>':''));
 }
 if(act==='removeCustomerForm'&&owner()){
   const customer=s.customers.find(c=>c.id===id);
   if(!customer)return;
   return modal('Remove '+customer.name+'?',form('customer/remove',
     '<input type="hidden" name="id" value="'+esc(id)+'">'+desc('This permanently removes the profile, contact details and marketing consent from this workspace. Past orders will show “Removed customer”.'),'Confirm removal'));
 }
 if(act==='poForm')return modal('New purchase order',form('purchase',selectField('Supplier','supplier',s.suppliers.map(x=>[x.id,x.name]))+selectField('Product','product',variants())+selectField('Deliver to','store',shops(),localStore())+field('Units to order','qty','number',1,'required min="1"'),'Place order'));
 if(act==='storefrontForm'&&owner())return modal('Online storefront',form('storefront/settings',
   desc('Share all catalog variants, prices and availability at one pickup location. Business orders use Stripe test checkout.')
   +selectField('Pickup location','store',shops(),s.storefront?.store||s.stores[0].id)
   +field('Shop headline','headline','text',s.storefront?.branding?.headline,'maxlength="70" placeholder="Shop for pickup"')
   +field('Logo URL','logo','url',s.storefront?.branding?.logo,'maxlength="512" placeholder="https://example.com/logo.png"')
   +selectField('Brand colour','theme',[['forest','Forest green'],['navy','Midnight blue'],['berry','Berry'],['clay','Terracotta']],s.storefront?.branding?.theme||'forest')
   +check('enabled','Open storefront to shoppers',s.storefront?.enabled),'Save storefront'));
 if(act==='collectForm')return modal('Collect pickup order',form('pickup/collect',
   '<input type="hidden" name="id" value="'+esc(id)+'">'+field('Customer pickup code','code'),'Confirm collection'));
 if(act==='loyaltyForm'&&owner())return modal('Customer loyalty',form('loyalty/settings',
   desc('Customers earn 1 point per whole £1 on new paid purchases. '+s.loyaltyReward.points+' points give '+s.loyaltyReward.discount+'% off one sale.')
   +check('enabled','Enable loyalty points and rewards',s.loyaltyEnabled),'Save changes'));
 if(act==='settingsForm')return modal('Edit business details',form('settings',field('Business name','name','text',s.name)+field('Default VAT (%)','vat','number',s.vat,'required min="0" max="100"')+check('inclusive','Prices include VAT',s.inclusive),'Save changes'));
 if(act==='storeForm')return modal('Add store',form('store',field('Store name','name')+field('Address','address','text','',''),'Create store'));
 if(act==='memberForm'){const m=ctx.members.find(x=>x.principal===id);if(!m)return;return modal('Manage '+m.name, form('member',desc(m.email)+'<input type="hidden" name="principal" value="'+esc(id)+'">'+selectField('Staff role','role',[['Cashier','Cashier'],['Manager','Manager']],m.role)+check('remove','Remove this member and revoke access'),'Save member'))}
 if(act==='inviteForm')return s.demo?modal('Invite a team member',desc('The demo includes four fictional staff. Create a business workspace to invite your own team.')+btn('Create workspace','onboardForm','plus','primary')):modal('Invite a team member',form('invite','<input type="hidden" name="key" value="'+crypto.randomUUID()+'">'+field('Staff email','email','email')+selectField('Role','role',[['Cashier','Cashier'],['Manager','Manager']])+desc('Share the one-time invitation link with your colleague. The link expires in seven days.'),'Create invitation'));
 if(act==='stripeForm')return modal('Connect test merchant',form('stripe/account',field('Assigned Stripe connected account','account','text','','required placeholder="acct_…"'),'Connect account'));
 if(act==='discount')return modal('Sale discount',form('discount',field('Discount (%)','discount','number',ctx.discount,'required min="0" max="100"'),'Apply discount'));
 if(act==='checkoutForm'){
   if(!navigator.onLine&&ctx.customer)return modal('Walk-in cash only',desc('Customer sales and loyalty rewards need a connection. Select Walk-in customer to continue offline.'));
   const buyerRow=s.customers.find(c=>c.id===ctx.customer);const receiptEmail=buyerRow?.email,receiptPhone=buyerRow?.phone;const methods=!navigator.onLine?[['Cash','Cash']]:[['Cash','Cash'],...(s.demo?[['Demo card','Demo card · approved'],['Decline','Demo card · declined']]:ctx.cardEnabled?[['Stripe','Stripe test checkout']]:[])];modal('Checkout',form('checkout',(navigator.onLine?'':desc('Offline cash sale. Keep this tab open until the sale syncs.'))+`<div class="pay-total"><span>Amount due</span><strong>${money(totals().total)}</strong></div>${selectField('Payment method','method',methods,'Cash')}<div id="cash-input">${field('Cash received (£)','received','number',(totals().total/100).toFixed(2),`min="${totals().total/100}" step=".01" required`)}</div>`+(ctx.emailEnabled&&receiptEmail?check('emailReceipt','Email receipt to '+receiptEmail):'')+(ctx.whatsappEnabled&&receiptPhone?check('whatsappReceipt','WhatsApp receipt to '+receiptPhone):''),'Confirm payment'));
   const checkout=document.querySelector('form[data-form="checkout"]');
   checkout.dataset.total=totals().total;
   checkout.dataset.key=ctx.cartKey;
   return;
 }
 if(act==='notifications')return modal('Inventory alerts',lowItems().length?lowItems().slice(0,30).map(({p,store,n})=>`<button class="alert-row" data-act="${cashRole()?'showProduct':'adjustForm'}" data-id="${esc(p.id+(cashRole()?'':'|'+store))}">${photo(p)}<span><b>${esc(p.name)}</b><small>${esc(storeName(store))} · ${esc(p.sku)}</small></span><em>${n} left</em></button>`).join(''):empty('Stock levels are healthy'));
 if(act==='onboardForm')return ctx.signedIn?modal('Create a workspace',form('onboard',field('Business name','name')+field('Your name','owner')+field('First store name','store')+desc('Your business starts with a 14-day Starter trial.'),'Create workspace')):modal('Create a workspace',desc(ctx.localAuth?'Sign in or create a local account to start your business workspace.':'Sign in with ChatGPT to create a business and invite staff.')+'<a class="btn primary" href="/signin-with-chatgpt?return_to=%2F%3Fnew%3D1" target="_top">'+(ctx.localAuth?'Continue to sign in':'Sign in with ChatGPT')+'</a>');
 if(act==='workspace')return workspaceDialog();
 if(act==='search')return modal('Search workspace',`<label class="searchfield full">${icon('search')}<input id="global-search" autofocus placeholder="Find a page, product or order" aria-label="Search workspace"></label><div id="global-results"></div>`);
 if(act==='help')return modal('Workspace help','<h3>Make your first sale</h3>'+desc('Open Point of sale, find a product by name, SKU or barcode, and add it to the cart. Confirm a cash payment or try a demo card. Open the order to print its receipt or process a return.')+'<h3>Keyboard shortcuts</h3>'+desc('Press Ctrl + K (⌘ + K on Mac) to search your workspace. In the register, press F2 to focus product search. Scan a barcode or enter a SKU and press Enter to add it. Press F4 to open checkout, Tab to review payment controls and Escape to close a dialog.'));
}
export async function workspaceDialog(){const data=await api('identity');modal('Switch workspace',`<div class="workspace-choices">${data.workspaces.map(w=>btn(esc(w.name)+(w.suspended?' (suspended)':''),'switchOrg','building','secondary',`data-id="${esc(w.org_id)}"${w.suspended?' disabled':''}`)).join('')}${btn('Create business workspace','onboardForm','plus','primary')}${btn('New owner demo','newDemo','','secondary','data-id="Owner"')}${btn('New cashier demo','newDemo','','secondary','data-id="Cashier"')}${data.localSignOut?btn('Sign out','localSignOut','','secondary'):''}</div>`)}

