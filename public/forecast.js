import {ctx,esc,btn,icon,select,searchInput,filtered,pager,slice,sum,photo,empty,
  money,date,table,csv,modal,form,field,selectField,notify} from './core.js';
import {demandPlan} from './demand.js';

const options=()=>({store:ctx.store,history:ctx.historyDays||28,cover:ctx.coverDays||14});
const dayLabel=ms=>date(ms,{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
const dayCount=n=>n===0?'<1 day':n+(n===1?' day':' days');
const filters=['All variants','Reorder','Out within 7 days','Fast','Steady','Slow','Dead stock','Learning','No sales'];
const pick=values=>values.map(n=>[n,n+' days']);
const paceClass=pace=>({'Fast':'fast','Dead stock':'dead','Slow':'slow'}[pace]||'');
function matching(){
  const filter=ctx.forecastFilter||filters[0];
  return demandPlan(ctx.s,options()).filter(r=>{
    if(!filtered([r.product.name,r.product.sku,r.product.barcode,r.product.size,r.location.name]))return false;
    return filter===filters[0]||filter===r.pace||(filter==='Reorder'&&r.reorder>0)||
      (filter==='Out within 7 days'&&r.daysLeft!==null&&r.daysLeft<=7);
  });
}
function summary(label,value,note){
  return `<div><span>${label}</span><strong>${value}</strong><small>${note}</small></div>`;
}
function weeklyBars(weeks){
  const peak=Math.max(1,...weeks);
  return `<span class="weekly-bars" title="Weekly sales, oldest first: ${weeks.join(', ')}" aria-hidden="true">${weeks.map(n=>
    `<i style="height:${Math.max(2,Math.round(26*n/peak))}px"></i>`).join('')}</span>`;
}
function rowView(row){
  const {product:p,location,daysLeft,stockout,onHand,incoming,units,pace,reorder}=row;
  const detail=onHand===0?'Out of stock':stockout?dayLabel(stockout):'No estimate';
  return `<tr class="clickrow" data-act="forecastDetail" data-id="${esc(row.id)}" tabindex="0">
    <td><span class="product-cell">${photo(p)}<span><b>${esc(p.name)}</b><small>${esc(p.sku)} · ${esc(location.name)}</small></span></span></td>
    <td><div class="pace-cell"><span><span class="pace ${paceClass(pace)}">${pace}</span><small>${units} sold</small></span>${weeklyBars(row.weeks)}</div></td>
    <td><b>${onHand}</b><small>${incoming?'+'+incoming+' ordered':'On hand'}</small></td>
    <td><b class="${daysLeft!==null&&daysLeft<=7?'urgent':''}">${detail}</b>
      <small>${stockout&&onHand?esc(dayCount(daysLeft))+' left':onHand?'Limited demand':'No units left'}</small></td>
    <td><b class="suggestion">${reorder||'—'}</b>${reorder?'<small>units</small>':''}</td>
    <td>${btn('Review','forecastDetail','','text',`data-id="${esc(row.id)}" aria-label="Review ${esc(p.sku)} at ${esc(location.name)}"`)}</td>
  </tr>`;
}
export function forecastView(){
  const {history,cover}=options();
  const data=matching();
  const toOrder=data.filter(r=>r.reorder);
  const risk=data.filter(r=>r.daysLeft!==null&&r.daysLeft<=7);
  const inactive=data.filter(r=>r.dead);
  ctx.pageNo=Math.min(ctx.pageNo,Math.max(0,Math.ceil(data.length/20)-1));
  return `<div class="forecast">
    <div class="plan-head"><div><h2>Stock forecast</h2><p>Paid sales over completed UTC days. Estimates update with each inventory refresh.</p></div>
      <div>${btn('How it works','forecastHelp','help','text') }${btn('Export CSV','forecastExport','download','secondary',data.length?'':'disabled')}</div>
    </div>
    <div class="plan-options">
      <label>Sales history ${select('historyDays',pick([28,56,84]),history,'Sales history')}</label>
      <label>Target cover ${select('coverDays',pick([7,14,28]),cover,'Target cover')}</label>
      ${btn('Refresh','forecastRefresh','','text')}
    </div>
    <div class="plan-stats">
      ${summary('Out within 7 days',risk.length,risk.filter(r=>!r.onHand).length+' already out of stock')}
      ${summary('Units to reorder',sum(toOrder,r=>r.reorder),toOrder.length+' suggested restocks')}
      ${summary('Estimated cost',money(sum(toOrder,r=>r.reorder*r.product.cost)),'At current unit costs')}
      ${summary('Dead stock',sum(inactive,r=>r.onHand)+' units',money(sum(inactive,r=>r.onHand*r.product.cost))+' at cost')}
    </div>
    <div class="toolbar">${searchInput('Find product, SKU or store')}
      ${select('forecastFilter',filters.map(f=>[f,f]),ctx.forecastFilter||filters[0],'Forecast filter')}
      <span class="count">${data.length} results</span></div>
    ${data.length?table(['Product · Store','Sales pace','Stock','Est. stockout','Reorder',''],slice(data).map(rowView)):
      empty(ctx.s.products.length?'No matching variants':'Add a product to start forecasting',ctx.s.products.length?'Try another store, search or filter.':'Sales and stock movements build the history for each store.')}
    ${pager(data.length)}
  </div>`;
}
export function forecastHelp(){
  modal('How the forecast works',`<div class="plan-help">
    <h3>Demand by store</h3><p>Only paid sales count. We divide units sold by completed UTC days in the selected window, starting at the first recorded stock movement or paid sale if later. Learning means fewer than seven days of history.</p>
    <h3>Sales pace</h3><p>Fast means at least one unit a day. Slow means fewer than one per week. Steady falls in between. No sales means zero units in the window. Dead stock flags units held with 60 full days of history and no recent paid sale or stock addition.</p>
    <h3>Stockout and reorder</h3><p>Stockout assumes the same sales pace and no deliveries. Reorder covers the selected number of days, rounded up, plus the low-stock threshold as a buffer. We subtract on-hand units and open purchase orders.</p>
    <p>We skip recommendations for dead stock, new variants and zero demand. Check lead times and recent stockouts before ordering. Sales missed while out of stock are unknown. Pending offline sales appear after sync.</p>
  </div>`);
}
function chart(row){
  const max=Math.max(1,...row.weeks);
  return `<figure class="plan-chart"><figcaption>Weekly units sold · oldest to newest</figcaption>
    <div>${row.weeks.map(n=>`<span><b>${n}</b><i style="height:${Math.max(2,Math.round(62*n/max))}px"></i></span>`).join('')}</div></figure>`;
}
function orderForm(row){
  const {product,location,onHand,incoming,reorder}=row;
  if(!reorder)return '';
  if(!ctx.s.suppliers.length)return `<p>Add a supplier before placing a purchase order.</p>${btn('Go to suppliers','go-suppliers','truck')}`;
  const fields={product:product.id,store:location.id,expectedIncoming:incoming,expectedOnHand:onHand,expectedThreshold:product.threshold};
  const hidden=Object.entries(fields).map(([k,v])=>`<input type="hidden" name="${k}" value="${esc(v)}">`).join('');
  return form('purchase',hidden+
    selectField('Supplier','supplier',[['','Select a supplier'],...ctx.s.suppliers.map(s=>[s.id,s.name])],'')+
    field('Units to order','qty','number',Math.min(reorder,99999),'required min="1" max="99999"')+
    (reorder>99999?'<small>Up to 99,999 units per order.</small>':'')+
    '<small>Records a purchase order for '+esc(location.name)+'. Contact the supplier separately.</small>',
    'Place order',btn('Refresh forecast','forecastRefresh','','text','type="button"'));
}
export function forecastDetail(id){
  const row=demandPlan(ctx.s,options()).find(r=>r.id===id);
  if(!row)return;
  const {product:p,location,units,days,rate,onHand,incoming,lastSale,dead,demand,reorder,stockout}=row;
  const reason=dead?'Review this stock for transfer or clearance.':rate===null?'At least seven completed days are needed to estimate demand.':
    !units?'No paid units in this window. Check availability before reordering.':
    `${demand} forecast units for ${options().cover} days + ${p.threshold} buffer − ${onHand} on hand − ${incoming} ordered.${reorder?'':' Current stock and open orders cover the target.'}`;
  modal('Reorder review',`<div class="plan-review"><div class="product-cell">${photo(p)}<div><b>${esc(p.name)}</b><small>${esc(p.sku)} · ${esc(location.name)}</small></div></div>
    ${chart(row)}
    <dl><dt>Paid units / days observed</dt><dd>${units} / ${days}</dd>
    <dt>Daily demand</dt><dd>${rate===null?'Learning':rate.toFixed(2)+' units'}</dd>
    <dt>Last paid sale</dt><dd>${lastSale?dayLabel(lastSale):'None recorded'}</dd>
    <dt>On hand / on order</dt><dd>${onHand} / ${incoming}</dd>
    <dt>Est. stockout</dt><dd>${!onHand?'Out of stock':stockout?dayLabel(stockout):'No estimate'}</dd></dl>
    <div class="plan-reason"><strong>Suggested order · ${reorder} units · ${money(p.cost*reorder)}</strong><p>${reason}</p></div>
    ${orderForm(row)}</div>`);
}
export function forecastExport(){
  const rows=matching();
  const {history,cover}=options();
  csv('retailpilot-stock-forecast',['Store','SKU','Product','History days','Days observed','Target days','Paid units','Units per day','Pace','Last paid UTC','On hand','On order','Estimated stockout UTC','Buffer','Suggested units','Cost GBP'],
    rows.map(r=>[r.location.name,r.product.sku,r.product.name,history,r.days,cover,r.units,r.rate?.toFixed(3)??'',r.pace,
      r.lastSale?dayLabel(r.lastSale):'',r.onHand,r.incoming,!r.onHand?'Out of stock':r.stockout?dayLabel(r.stockout):'',
      r.product.threshold,r.reorder,(r.product.cost*r.reorder/100).toFixed(2)]));
  notify('Forecast exported.');
}
