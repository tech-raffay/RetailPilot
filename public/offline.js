import {api,btn,ctx,date,esc,load,localStore,modal,money,notify,storeName} from './core.js';

// One durable queue per browser, workspace and staff principal. Never persist
// the authenticated workspace, customer details, credentials or card data.
const prefix='retailpilot:cash:v1:';
const scope=()=>ctx.register?.scope;
let syncing=false;
let storageError=false;
function read(id=scope()){
  if(!id)return [];
  try{
    const rows=JSON.parse(localStorage.getItem(prefix+id)||'[]');
    if(!Array.isArray(rows)||rows.some(row=>row?.payload?.register?.scope!==id||!Array.isArray(row.payload.items)))throw Error();
    storageError=false;
    return rows;
  }catch{
    storageError=true;
    return [];
  }
}
function save(id,rows){
  try{
    if(rows.length)localStorage.setItem(prefix+id,JSON.stringify(rows));
    else localStorage.removeItem(prefix+id);
  }catch{throw new Error('Could not save the cash queue. Check browser storage before taking cash.')}
}
function exclusive(id,fn){
  return navigator.locks.request(prefix+id,()=>{
    if(scope()!==id)throw new Error('Workspace changed. Reopen the original register.');
    const rows=read(id);
    if(storageError)throw new Error('Cash queue unavailable. Check browser storage.');
    return fn(rows);
  });
}
export function pendingCash(){return read()}
export function stockAfterQueue(store=localStore(),rows=read()){
  const confirmed=rows.length?new Set(ctx.s.orders.map(o=>o.key)):null;
  const held=new Map();
  for(const {payload} of rows){
    if(payload.store!==store||confirmed.has(payload.key))continue;
    for(const line of payload.items)held.set(line.id,(held.get(line.id)||0)+line.qty);
  }
  return product=>Math.max(0,(product.stock[store]||0)-(held.get(product.id)||0));
}
const offlineMessage='Offline sales require cash and a walk-in customer. Customer rewards and digital receipts need a connection.';
function canQueue(b){
  return b.method==='Cash'&&!b.customer&&!b.redeemReward&&!b.emailReceipt&&!b.whatsappReceipt;
}
function definitive(error){
  return error.status>=400&&error.status<500&&![408,429].includes(error.status);
}
async function post(payload){
  const result=await api('checkout',payload);
  if(result.key!==payload.key||result.total!==payload.register.total||!['Paid','Refunded'].includes(result.status)){
    throw new Error('The server did not confirm this sale.');
  }
  // If the next state refresh fails, keep this tab's stock estimate conservative.
  if(scope()===payload.register.scope&&result.status==='Paid'&&!ctx.s.orders.some(o=>o.key===result.key)){
    for(const line of payload.items){
      const product=ctx.s.products.find(p=>p.id===line.id);
      if(product)product.stock[payload.store]=Math.max(0,(product.stock[payload.store]||0)-line.qty);
    }
  }
  return result;
}

export async function submitSale(b,lines,totals){
  const id=scope();
  if(!canQueue(b)||!id||!navigator.locks){
    if(!navigator.onLine)throw new Error(canQueue(b)?'Offline storage requires a supported browser on HTTPS or localhost.':offlineMessage);
    return api('checkout',b);
  }
  if(ctx.register.readOnly)throw new Error('Your workspace is read-only. Update billing to continue.');
  if(!lines.length||lines.length>100||lines.some(l=>l.qty>9999)||!Number.isSafeInteger(b.received)||b.received<totals.total||b.received>999999999){
    throw new Error('Check the quantities and cash received.');
  }
  const payload={...b,items:lines.map(({p,qty})=>({id:p.id,qty,sku:p.sku,name:p.name,price:p.price,tax:p.tax??ctx.s.vat})),
    register:{scope:id,capturedAt:Date.now(),inclusive:ctx.s.inclusive,total:totals.total,tax:totals.tax}};
  return exclusive(id,async rows=>{
    if(rows.some(r=>r.payload.key===b.key))throw new Error('This sale is already in the cash queue.');
    const available=stockAfterQueue(b.store,rows);
    if(lines.some(({p,qty})=>qty>available(p)))throw new Error('Insufficient stock after pending sales.');
    const row={payload};
    // Persist before the request so a lost response can be retried with the same key.
    save(id,[...rows,row]);
    if(navigator.onLine){
      try{
        const result=await post(payload);
        save(id,rows);
        return result;
      }catch(error){
        if(definitive(error)){
          save(id,rows);
          throw error;
        }
      }
    }
    return {queued:row};
  });
}

export const cashReference=order=>order.registeredAt?'CASH-'+order.key.slice(0,8).toUpperCase():'';
const reference=row=>cashReference({registeredAt:row.payload.register.capturedAt,key:row.payload.key});
export function queueBanner(){
  const rows=read(),issues=rows.filter(row=>row.issue).length;
  if(storageError)return '<div class="cash-banner" role="alert">Cash queue unavailable. Check browser storage before taking cash.</div>';
  if(!navigator.onLine&&(!navigator.locks||!scope()))return '<div class="cash-banner" role="alert">Offline storage unavailable. Reconnect before taking payment.</div>';
  if(navigator.onLine&&!rows.length)return '';
  const offline=!navigator.onLine;
  const title=offline?'Offline':syncing?'Syncing cash sales':issues?'Cash sales need review':'Awaiting sync';
  const count=rows.length+' pending cash sale'+(rows.length===1?'':'s');
  return `<div class="cash-banner" role="status"><div><strong>${title} · ${count}</strong>
    <small>${offline?'Keep this tab open. Walk-in cash only. Stock is estimated until sync.':
      issues?'Check rejected sales before retrying.':'Sales appear in Orders after server confirmation.'}</small></div>
    ${rows.length?btn('Cash queue','cashQueue','receipt','secondary'):''}</div>`;
}
function receipt(row){
  const {payload:b}=row,q=b.register;
  return `<article class="cash-record">
    <h3>${reference(row)} · ${esc(storeName(b.store))}</h3>
    <p>${date(q.capturedAt,{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'})} · ${esc(ctx.s.name)}</p>
    ${b.items.map(i=>`<div class="receipt-line"><span>${esc(i.name)} <small>${esc(i.sku)} · ${i.qty} × ${money(i.price)}</small></span><b>${money(i.qty*i.price)}</b></div>`).join('')}
    <dl>${b.discount?`<dt>Discount</dt><dd>${b.discount}%</dd>`:''}
      <dt>VAT${q.inclusive?' included':''}</dt><dd>${money(q.tax)}</dd>
      <dt>Total</dt><dd>${money(q.total)}</dd><dt>Cash received</dt><dd>${money(b.received)}</dd>
      <dt>Change</dt><dd>${money(b.received-q.total)}</dd></dl>
    <p>${row.issue?esc(row.issue):'Provisional receipt · Pending server confirmation. Do not take payment again.'}</p>
  </article>`;
}
export function showPending(row){
  modal('Cash sale saved on this device',receipt(row)+`<div class="form-foot">${btn('Print provisional receipt','print','print') }${btn('Done','close','','primary')}</div>`);
}
export function showQueue(){
  const rows=read();
  modal('Cash queue',`<section class="cash-queue">
    <p>Sales stay in this browser until confirmed. Use the same staff account and workspace. Keep site data intact.</p>
    ${rows.map(row=>`<div>${receipt(row)}${btn('View receipt','cashReceipt','','text',`data-id="${esc(row.payload.key)}"`)}
      ${row.issue?btn('Resolve manually','cashResolve','','text',`data-id="${esc(row.payload.key)}"`):''}</div>`).join('')||'<p>All sales synced.</p>'}
    </section><div class="form-foot">${btn('Close','close')}${rows.length?btn('Retry sync','cashSync','','primary',syncing||!navigator.onLine?'disabled':''):''}</div>`);
}
export function resolvePrompt(row){
  if(!row?.issue)return showQueue();
  modal('Resolve '+reference(row),receipt(row)+`<p>Only remove this rejected sale after reconciling payment and stock separately. This removes the local record permanently. It does not issue a refund or update inventory.</p>
    <div class="form-foot">${btn('Cancel','cashQueue')}${btn('Remove resolved sale','cashRemove','','primary',`data-id="${esc(row.payload.key)}"`)}</div>`);
}
export async function removeResolved(key){
  const id=scope();
  await exclusive(id,rows=>save(id,rows.filter(r=>r.payload.key!==key||!r.issue)));
}

export async function syncCash(render,manual=false){
  const id=scope();
  if(!id||!navigator.locks||syncing||!navigator.onLine||!read(id).some(row=>manual||!row.issue))return;
  syncing=true;
  let synced=0;
  try{
    await exclusive(id,async rows=>{
      for(const row of [...rows]){
        if(scope()!==id||!navigator.onLine)break;
        if(row.issue&&!manual)continue;
        try{
          await post(row.payload);
          rows.splice(rows.indexOf(row),1);
          synced++;
        }catch(error){
          if(!definitive(error)||error.status===401||error.status===403){
            delete row.issue;
            save(id,rows);
            notify(error.status===401||error.status===403?error.message:'Cash saved. Sync will retry when connected.');
            break;
          }
          row.issue=error.message;
        }
        save(id,rows);
      }
      if(scope()===id)await load(id);
    });
    if(synced)notify(synced+' cash sale'+(synced===1?'':'s')+' synced. Check Orders for receipts.');
  }catch(error){notify('Register refresh failed. '+error.message)}
  finally{
    syncing=false;
    if(scope()===id){
      render();
      if(document.querySelector('dialog[open] .cash-queue'))showQueue();
    }
  }
}
