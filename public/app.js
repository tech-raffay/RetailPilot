import {cashReference,stockAfterQueue,pendingCash,queueBanner,removeResolved,resolvePrompt,showPending,showQueue,submitSale,syncCash} from './offline.js';
import {forecastDetail,forecastExport,forecastHelp} from './forecast.js';
import {reportOrders} from './analytics.js';
import {ctx,buyer,esc,icon,money,initials,api,load,notify,modal,close,btn,field,form,lowItems,localStore,storeName,orders,date,csv,owner,cashRole,empty} from './core.js';
import {dashboard,best} from './dashboard.js';
import {products,inventory,sales,customers,suppliers,reports,staff,settings,billing,pos,cartLines,totals} from './views.js';
import {showForm,orderDetail} from './dialogs.js';
import {catalogImportForm,previewCatalogFile} from './catalog-import.js';
const nav=[
 ['Workspace',[['overview','Overview','grid',dashboard],['pos','Point of sale','pos',pos],['orders','Orders','receipt',sales],['products','Products','box',products],['inventory','Inventory','layers',inventory],['customers','Customers','users',customers]]],
 ['Management',[['reports','Reports','chart',reports],['suppliers','Suppliers','truck',suppliers],['staff','Team members','team',staff],['billing','Billing & plans','card',billing],['settings','Settings','settings',settings]]]
];
const links=nav.flatMap(n=>n[1]);const app=document.querySelector('#app');let busy=false,lastScope;
function allowed(id){return (!cashRole()||['pos','orders','products','customers'].includes(id))&&(owner()||!['staff','billing','settings'].includes(id))}
function resetPage(id){ctx.forecastFilter='All variants';ctx.page=id;ctx.q='';ctx.filter='All';ctx.pageNo=0;ctx.tab=id==='inventory'?'Stock levels':id==='suppliers'?'Suppliers':'Overview'}
function go(id){if(!allowed(id))id=cashRole()?'pos':'overview';if(ctx.page!==id||ctx.tab==='Forecast')resetPage(id);if(location.hash!=='#'+id)history.pushState(null,'','#'+id);close();render();window.scrollTo(0,0)}
function render(){const r=links.find(x=>x[0]===ctx.page);if(!r)return;
 app.innerHTML=`<div class="shell ${ctx.page==='pos'?'register':''}"><button class="scrim" data-act="menu" aria-label="Close navigation"></button><aside class="sidebar"><a href="#overview" class="brand"><img src="/mark.svg" alt="" width="32" height="32"><span>Retail<span>Pilot</span></span></a><button class="workspace-switch" data-act="workspace"><span class="shop-icon">${icon('store',19)}</span><span class="workspace-name"><b>${esc(ctx.s.name)}</b><small><i></i> ${ctx.s.demo?'Demo workspace':'Business workspace'}</small></span>${icon('switch',14)}</button><nav>${nav.map(([group,items])=>{const a=items.filter(i=>allowed(i[0]));return a.length?`<div class="nav-group"><h3>${group}</h3>${a.map(([id,label,ic])=>`<a href="#${id}" class="nav-link ${id===ctx.page?'active':''}" ${id===ctx.page?'aria-current="page"':''}>${icon(ic,18)}<span>${label}</span>${id==='inventory'&&lowItems().length?`<small class="nav-number">${lowItems().length}</small>`:''}</a>`).join('')}</div>`:''}).join('')}</nav><div class="sidebar-foot"><button class="help-link" data-act="help">${icon('help',17)} Help &amp; shortcuts</button><button class="profile" data-act="workspace"><span class="avatar">${initials(esc(ctx.member.name))}</span><span><b>${esc(ctx.member.name)}</b><small>${esc(ctx.member.role)}</small></span>${icon('switch',15)}</button></div></aside><div class="main-shell"><header class="topbar"><div class="crumb"><button data-act="menu" class="iconbtn mobile-menu" aria-label="Toggle navigation">${icon('menu')}</button><span class="crumb-icon">${icon('panel',17)}</span><span class="crumb-parent">Workspace</span><span class="slash">/</span><strong>${r[1]}</strong></div><div class="top-actions"><button class="global-search" data-act="search">${icon('search',16)}<span>Search anything...</span><kbd>⌘ K</kbd></button><i class="vline"></i><button class="bell iconbtn" data-act="notifications" aria-label="Inventory notifications">${icon('bell',19)}${lowItems().length?'<i></i>':''}</button><span class="top-avatar">${initials(esc(ctx.member.name))}</span></div></header><main><div class="context-row"><span class="location-select">${icon('store',15)}<select aria-label="Store location" data-select="store">${(ctx.page==='pos'?[]:[['all','All stores']]).concat(ctx.s.stores.map(s=>[s.id,s.name])).map(([id,name])=>`<option value="${esc(id)}" ${id===(ctx.page==='pos'?localStore():ctx.store)?'selected':''}>${esc(name)}</option>`).join('')}</select></span><span class="context-sep"></span><span class="today">${date(Date.now(),{weekday:'short',day:'numeric',month:'short',year:'numeric'})}</span></div><div id="pagebody">${r[3]()}</div><footer class="page-foot">${ctx.platformAdmin?'<a href="/platform.html">Platform administration</a>':''}<a href="/welcome.html">RetailPilot demo &amp; pricing</a><a href="/privacy.html" target="_blank" rel="noopener">Customer privacy notice</a><span>${esc(ctx.s.name)}</span></footer></main></div></div>`;
 document.querySelector('.context-row').insertAdjacentHTML('afterend',queueBanner());
 if(lastScope!==ctx.register?.scope){
   lastScope=ctx.register?.scope;
   queueMicrotask(()=>syncCash(render));
 }
 document.title=r[1]+' · RetailPilot';
}
function bodyOnly(){const p=links.find(x=>x[0]===ctx.page);document.querySelector('#pagebody').innerHTML=p[3]()}
function searchGlobal(value=''){const v=value.toLowerCase();const rows=[...links.filter(l=>allowed(l[0])).map(l=>({name:l[1],sub:'Page',action:'go-'+l[0],id:'',icon:l[2]})),...ctx.s.products.map(p=>({name:p.name,sub:p.sku+' · '+p.size,action:'showProduct',id:p.id,icon:'box'})),...orders().map(o=>({name:'#'+o.id,sub:money(o.total),action:'order',id:o.id,icon:'receipt'}))].filter(r=>(r.name+' '+r.sub).toLowerCase().includes(v)).slice(0,10);document.querySelector('#global-results').innerHTML=rows.map(r=>`<button data-act="${r.action}" data-id="${esc(r.id)}" class="result">${icon(r.icon)}<span>${esc(r.name)}</span><small>${esc(r.sub)}</small></button>`).join('')||empty('No results found')}
function resetCart(){ctx.cart={};ctx.customer='';ctx.discount=0;ctx.redeemReward=false;ctx.cartKey=crypto.randomUUID()}
async function refresh(message){await load(ctx.register?.scope);render();if(message)notify(message)}
function add(id,clearSearch=false){const p=ctx.s.products.find(p=>p.id===id),q=(ctx.cart[id]||0)+1;if(!p||q>stockAfterQueue()(p)){notify('No more units available at this store.');return}if(clearSearch)ctx.q='';ctx.cart[id]=q;ctx.cartKey=crypto.randomUUID();bodyOnly()}
async function act(action,id=''){
 if(action==='cashQueue')return showQueue();
 if(action==='cashSync')return syncCash(render,true);
 if(action==='cashRemove'){await removeResolved(id);render();return showQueue()}
 if(action==='cashReceipt'||action==='cashResolve'){
   const row=pendingCash().find(row=>row.payload.key===id);
   if(!row)return showQueue();
   return action==='cashReceipt'?showPending(row):resolvePrompt(row);
 }
 if(action==='newDemo'&&ctx.s.demo&&pendingCash().length)throw new Error('Sync the cash queue before replacing this demo.');
 if(action==='toggleReward'){
   ctx.redeemReward=!ctx.redeemReward;
   ctx.cartKey=crypto.randomUUID();
   return bodyOnly();
 }
 if(action==='emailStatus'){
   const {configured,counts}=await api('email/status');
   const kinds={receipt:'Sale receipts',stock:'Low-stock alerts',invite:'Staff invitations'};
   const statuses={queued:'Queued',accepted:'Accepted by provider',failed:'Failed'};
   const rows=counts.map(r=>'<div class="item-line"><span>'+esc(kinds[r.kind])+' · '+esc(statuses[r.status])+'</span><b>'+r.count+'</b></div>').join('');
   return modal('Email delivery','<p>'+(configured?'Resend configured.':'Set RESEND_API_KEY and RETAILPILOT_FROM_EMAIL on the server to enable email.')+'</p>'+(rows||'<p>No email activity yet.</p>'));
 }
 if(action==='merchantSetup'){
   const link=await api('stripe/onboarding',{});
   location.assign(link.url);
   return;
 }
 if(action==='checkConnections'){
   modal('Connections','<p id="connection-check" role="status">Checking Stripe and WhatsApp…</p>');
   const result=document.getElementById('connection-check');
   try{
     const data=await api('integrations/check',{});
     const rows=[['Stripe merchant',data.merchant],['Workspace billing',data.plan+' · '+data.billing],
       ['WhatsApp',data.whatsapp],['Delivery webhooks',data.callbacks]];
     result.innerHTML=rows.map(([name,value])=>'<strong>'+name+'</strong><br>'+esc(value)).join('<br><br>');
   }catch(error){result.textContent=error.message}
   return;
 }
 if(action==='whatsappStatus'){
   const {configured,webhookConfigured,alertPhone,counts}=await api('whatsapp/status');
   const kinds={receipt:'Sale receipts',stock:'Low-stock alerts'};
   const statuses={queued:'Queued',accepted:'Accepted by Meta',delivered:'Delivered',failed:'Failed'};
   const rows=counts.map(r=>'<div class="item-line"><span>'+esc(kinds[r.kind]||r.kind)+' · '+esc(statuses[r.status]||r.status)+'</span><b>'+r.count+'</b></div>').join('');
   const statusText=configured?'Credentials saved. Use Check connections under Payments to check access.'+(webhookConfigured?' Webhook signing secret saved.':' Webhook signing secret missing.'):'Set WHATSAPP_ACCESS_TOKEN and WHATSAPP_PHONE_NUMBER_ID on the server to enable WhatsApp delivery.';
   return modal('WhatsApp delivery','<p>'+esc(statusText)+'</p>'+(rows||'<p>No WhatsApp activity yet.</p>')+form('whatsapp/settings',field('Owner low-stock alert phone (E.164 or UK mobile)','alertPhone','tel',alertPhone,'placeholder="+44 7700 900123"'),'Save alert phone'));
 }
 if(action==='catalogImportForm')return catalogImportForm();
 if(action==='localSignOut'){
   const response=await fetch('/local/logout',{method:'POST'});
   if(!response.ok)throw new Error('Sign out failed. Please try again.');
   try{localStorage.setItem('retailpilot-signout',crypto.randomUUID())}finally{location.replace('/local/signin')}
   return;
 }
 if(action.startsWith('go-'))return go(action.slice(3));
 if(action==='close')return close();
 if(action==='menu')return document.querySelector('.shell').classList.toggle('menu-open');
 if(action==='prev'||action==='next'){ctx.pageNo+=action==='prev'?-1:1;return bodyOnly()}
 if(action==='tab'){
   if(ctx.page==='inventory'&&(ctx.tab==='Forecast'||id==='Forecast')){
     history.pushState(null,'','#inventory'+(id==='Forecast'?'/forecast':''));
     ctx.q='';ctx.forecastFilter='All variants';
   }
   ctx.tab=id;ctx.pageNo=0;return bodyOnly();
 }
 if(ctx.page==='inventory'&&ctx.tab==='Forecast'&&!cashRole()){
   if(action==='forecastHelp')return forecastHelp();
   if(action==='forecastDetail')return forecastDetail(id);
   if(action==='forecastExport')return forecastExport();
   if(action==='forecastRefresh'){close();return refresh('Forecast updated.')}
 }
 if(action==='low'){go(cashRole()?'products':'inventory');if(!cashRole()){ctx.tab='Low stock';bodyOnly()}return}
 if(action==='cartAdd')return add(id);
 if(action==='cartMinus'){if(--ctx.cart[id]<=0)delete ctx.cart[id];ctx.cartKey=crypto.randomUUID();return bodyOnly()}
 if(action==='addFromProduct'){go('pos');return add(id)}
 if(action==='invoice'){
   const {openInvoice}=await import('./invoice.js');
   return openInvoice(id);
 }
 if(action==='barcodeLabels'&&!cashRole()){
   const {openLabels}=await import('./labels.js');
   return openLabels(id);
 }
 if(action==='print')return window.print();
 if(action==='export'){if(ctx.page==='reports'){const rows=best(reportOrders());csv('retailpilot-product-report',['Product','Units','Sales GBP'],rows.map(x=>[x.p.name,x.qty,(x.total/100).toFixed(2)]))}else{const os=orders().filter(o=>(ctx.filter==='All'||o.status===ctx.filter)&&[o.id,cashReference(o),buyer(o.customer),o.method].join(' ').toLowerCase().includes(ctx.q.toLowerCase()));csv('retailpilot-orders',['Order','Date','Store','Status','Amount GBP'],os.map(o=>[o.id,new Date(o.date).toISOString(),storeName(o.store),o.status,(o.total/100).toFixed(2)]))}return notify('CSV exported.')}
 if(action==='receive'){await api('receive',{id});return refresh('Delivery received. Stock updated.')}
 if(action==='choosePlan'){if(ctx.s.demo){await api('plan',{plan:id});return refresh('Demo plan updated.')}const r=await api('stripe/billing',{plan:id});location.assign(r.url);return}
 if(action==='resumePay'){const r=await api('payment/resume',{id});location.assign(r.url);return}
 if(action==='portal'){const r=await api('stripe/portal',{});location.assign(r.url);return}
 if(action==='newDemo'||action==='switchOrg'){await api(action==='newDemo'?'demo':'switch',action==='newDemo'?{role:id}:{org:id});await load();resetCart();ctx.store='all';return go(cashRole()?'pos':'overview')}
 await showForm(action,id);if(action==='search'){searchGlobal();document.querySelector('#global-search').focus()}
}
document.addEventListener('click',async e=>{const a=e.target.closest('a[href^="#"]');if(a&&ctx.s){e.preventDefault();return go(a.hash.slice(1))}const b=e.target.closest('[data-act]');if(!b)return;e.preventDefault();if(b.disabled)return;try{await act(b.dataset.act,b.dataset.id)}catch(err){notify(err.message)}});
document.addEventListener('change',e=>{const t=e.target,key=t.dataset.select;if(['coverDays','historyDays','forecastFilter'].includes(key)){
  ctx[key]=key==='forecastFilter'?t.value:Number(t.value);ctx.pageNo=0;bodyOnly();
 }else if(key==='store'){if(Object.keys(ctx.cart).length)resetCart();ctx.store=t.value;ctx.pageNo=0;render()}else if(key==='days'){ctx.days=Number(t.value);bodyOnly()}else if(key==='filter'){ctx.filter=t.value;ctx.pageNo=0;bodyOnly()}else if(key==='customer'){ctx.customer=t.value;ctx.redeemReward=false;ctx.cartKey=crypto.randomUUID();bodyOnly()}else if(t.name==='method'){const f=document.querySelector('#cash-input');if(f){f.hidden=t.value!=='Cash';f.querySelector('input').disabled=f.hidden}}});
document.addEventListener('input',e=>{if(e.target.id==='filterSearch'){ctx.q=e.target.value;ctx.pageNo=0;const pos=e.target.selectionStart;bodyOnly();const el=document.querySelector('#filterSearch');el.focus();el.setSelectionRange(pos,pos)}if(e.target.id==='global-search')searchGlobal(e.target.value)});
document.addEventListener('keydown',e=>{
 if(e.defaultPrevented||e.isComposing||!ctx.s)return;
 if(e.key==='Enter'&&e.target.matches('tr[data-act]')){
   e.preventDefault();if(!e.repeat)e.target.click();return;
 }
 if(document.querySelector('#modal').open)return;
 if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'){
   e.preventDefault();if(!e.repeat)act('search');return;
 }
 if(ctx.page!=='pos'||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return;
 const search=document.querySelector('#filterSearch');
 if(e.key==='F2'){e.preventDefault();search.focus();search.select();return}
 if(e.key==='F4'){
   e.preventDefault();
   const checkout=document.querySelector('[data-act="checkoutForm"]');
   if(!e.repeat&&checkout&&!checkout.disabled)checkout.click();
   return;
 }
 if(e.key==='Enter'&&e.target===search&&ctx.q.trim()){
   const code=ctx.q.trim();
   const product=ctx.s.products.find(p=>p.barcode===code||p.sku.toLowerCase()===code.toLowerCase());
   if(product){
     e.preventDefault();
     if(!e.repeat){add(product.id,true);document.querySelector('#filterSearch').focus()}
   }
 }
});
document.querySelector('#modal').addEventListener('close',()=>{
 if(ctx.page==='pos'&&!document.querySelector('#modal').open&&document.activeElement===document.body){
   document.querySelector('#filterSearch')?.focus();
 }
});
document.querySelector('#modal').addEventListener('click',e=>{if(e.target===e.currentTarget){const r=e.currentTarget.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)close()}});
document.addEventListener('submit',async e=>{const f=e.target.closest('form[data-form]');if(!f)return;e.preventDefault();if(busy)return;busy=true;const button=f.querySelector('[type=submit]');button.disabled=true;const b=Object.fromEntries(new FormData(f)),action=f.dataset.form;try{
 if(action==='loyalty/settings'||action==='storefront/settings')b.enabled=b.enabled==='on';
 if(action==='discount'){ctx.redeemReward=false;ctx.discount=Number(b.discount);ctx.cartKey=crypto.randomUUID();close();bodyOnly();return}
 if(action==='checkout'){
   if(f.dataset.total!==String(totals().total)||f.dataset.key!==ctx.cartKey)throw new Error('Your basket changed. Reopen checkout to review the amount.');
   const method=b.method==='Decline'?'Demo card':b.method;const lines=cartLines();const r=await submitSale({method,decline:b.method==='Decline',emailReceipt:b.emailReceipt==='on',whatsappReceipt:b.whatsappReceipt==='on',received:Math.round((Number(b.received)||0)*100),items:lines.map(l=>({id:l.p.id,qty:l.qty})),discount:ctx.discount,redeemReward:ctx.redeemReward,customer:ctx.customer,store:localStore(),key:ctx.cartKey},lines,totals());
   if(r.queued){resetCart();render();showPending(r.queued);return}
   if(r.url){location.assign(r.url);return}
   if(r.status==='Cancelled'){
     ctx.cartKey=crypto.randomUUID();
     throw new Error('This checkout was cancelled. Review your basket and try again.');
   }
   resetCart();close();
   try{await refresh(r.status==='Pending'?'Stripe is processing the payment.':'Sale completed. Inventory updated.')}
   catch{render();notify('Order '+r.id+' saved. Reconnect and refresh before starting another sale.');return}
   orderDetail(r.id);return}
 if(action==='catalogPreview'){await previewCatalogFile(f);return}
 if(action==='catalogCommit'){
   const result=await api('products/import',f.importPayload);
   close();await refresh(result.alreadyImported?'File already imported.':result.count+' products imported.');
   return;
 }
 if(action==='member')b.remove=b.remove==='on';
 if(action==='customer/update'){
   await api(action,{...b,revision:Number(b.revision),consent:b.consent==='on'});
   await refresh('Customer profile updated.');
   return showForm('customerDetail',b.id);
 }
 if(action==='transfer'){
   await api('transfer',b);
   if(ctx.store!=='all'&&ctx.store!==b.from&&ctx.store!==b.to)ctx.store=b.from;
   close();ctx.tab='Movements';ctx.pageNo=0;ctx.q='';
   await refresh('Stock transferred.');
   return;
 }
 if(action==='product'){
   b.price=Math.round(Number(b.price)*100);
   b.cost=Math.round(Number(b.cost)*100);
   b.removeImage=b.removeImage==='on';
   if(f.photoUpload)b.upload=await f.photoUpload;
   if(!f.isConnected)return;
 }
 if(action==='invite'){const r=await api(action,b);modal(r.sent?'Invitation emailed':r.queued?'Invitation email queued':'Invitation ready','<p>Share this link with '+esc(b.email)+'.</p><input class="full" readonly value="'+esc(r.link)+'" aria-label="Invitation link">');return}
 const r=await api(action,b);if(action==='onboard'||action==='join'){await load();resetCart();ctx.store='all';go('overview');notify('Workspace ready.');return}
 if(action==='purchase'&&b.expectedIncoming!==undefined){
   close();await refresh(r.id+' placed. '+r.qty+' units added to open orders.');return;
 }
 close();await refresh(action==='refund'?'Return recorded.':'Changes saved.');if(action==='refund')orderDetail(r.id)
 }catch(err){
   if(err.code==='checkout_cancelled')ctx.cartKey=crypto.randomUUID();
   f.querySelector('.form-error').textContent=err.message;
 }finally{busy=false;button.disabled=false}});
function openLocation(){
 const id=location.hash.slice(1);
 if(id==='inventory/forecast'&&allowed('inventory')){
   resetPage('inventory');ctx.tab='Forecast';
 }else resetPage(links.some(r=>r[0]===id)&&allowed(id)?id:cashRole()?'pos':'overview');
 render();
}
window.addEventListener('popstate',()=>{if(ctx.s){close();openLocation()}});
async function boot(){try{try{await load()}catch(e){const suspended=e.code==='workspace_suspended';if(e.status!==401&&!suspended)throw e;const who=await api('identity');const open=who.workspaces.find(w=>!w.suspended);if(open)await api('switch',{org:open.org_id});else if(who.workspaces.length)throw suspended?e:new Error('Your workspaces are suspended. Contact RetailPilot support to restore access.');else await api('demo',{role:'Owner'});await load()}openLocation();const params=new URLSearchParams(location.search);if(params.get('onboarding')==='expired')notify('Stripe link expired. Select Continue Stripe setup for a fresh link.');if(params.has('new'))await showForm('onboardForm');if(params.has('invite')){const token=params.get('invite');modal('Accept team invitation',ctx.signedIn?form('join',field('Your name','name')+'<input type="hidden" name="token" value="'+esc(token)+'">','Join workspace'):'<a class="btn primary" target="_top" href="/signin-with-chatgpt?return_to='+encodeURIComponent(location.pathname+location.search)+'">Sign in to accept</a>')}}
 catch(e){app.innerHTML='<div class="startup"><img src="/mark.svg" width="42" alt=""><b>RetailPilot</b><p>'+esc(e.message)+'</p><button class="btn primary" id="retry">Retry connection</button></div>';document.querySelector('#retry').onclick=boot}}
window.addEventListener('storage',event=>{if(event.key==='retailpilot-signout')location.replace('/local/signin')});
function connectionChanged(){
 if(!ctx.s)return;
 render();
 if(document.querySelector('dialog[open] .cash-queue'))showQueue();
 if(navigator.onLine&&!busy&&!document.querySelector('form[data-form="checkout"]'))syncCash(render);
}
window.addEventListener('online',connectionChanged);
window.addEventListener('offline',connectionChanged);
window.addEventListener('storage',event=>{
 if(ctx.register&&event.key==='retailpilot:cash:v1:'+ctx.register.scope){
   render();
   if(!event.newValue&&navigator.onLine&&!busy)load(ctx.register.scope).then(render).catch(()=>{});
 }
});
setInterval(()=>{if(!busy&&ctx.s&&!document.querySelector('form[data-form="checkout"]'))syncCash(render)},30000);
window.addEventListener('pageshow',event=>{if(event.persisted)location.reload()});
boot();
