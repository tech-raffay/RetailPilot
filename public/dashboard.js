import {ctx,esc,money,icon,date,orders,net,margin,sum,startDay,dateRange,lowItems,btn,cardTitle,pageTitle,buyer,photo,empty,select,badge} from './core.js';
const colors=['#5269ec','#48bba5','#f4b85a'];
function smooth(list){if(!list.length)return '';let d='M'+list[0].join(' ');for(let i=1;i<list.length;i++){const a=list[i-1],b=list[i],prev=list[i-2]||a,next=list[i+1]||b;d+=` C${a[0]+(b[0]-prev[0])/6},${a[1]+(b[1]-prev[1])/6} ${b[0]-(next[0]-a[0])/6},${b[1]-(next[1]-a[1])/6} ${b[0]},${b[1]}`}return d}
function spark(vals,color){const max=Math.max(...vals,1),min=Math.min(...vals)*.85;const pts=vals.map((v,i)=>[2+i*74/(vals.length-1),27-(v-min)/Math.max(1,max-min)*25]);const d=smooth(pts);return `<svg class="spark" viewBox="0 0 78 32" aria-hidden="true"><path d="${d} L76 32 L2 32Z" fill="${color}" opacity=".08"/><path d="${d}" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round"/></svg>`}
function metric(label,value,ico,color,cls,vals,cur,prev){const diff=prev?100*(cur-prev)/prev:null;return `<article class="metric"><div class="metric-label"><span class="metric-icon ${cls}">${icon(ico,17)}</span>${label}</div><div class="metric-value"><strong>${value}</strong>${spark(vals,color)}</div><div class="metric-foot">${diff===null?'<span>No previous sales</span>':`<span class="change ${diff<0?'negative':''}">${icon(diff<0?'down':'up',13)} ${Math.abs(diff).toFixed(1)}%</span><span>vs. previous period</span>`}</div></article>`}
function series(arr,n,fn,offset=0){const start=startDay()-(n-1+offset)*86400000;return Array.from({length:n},(_,i)=>sum(arr.filter(o=>o.date>=start+i*86400000&&o.date<start+(i+1)*86400000),fn))}
export function rangeSelect(){return `<label class="with-icon">${icon('calendar',16)}${select('days',[[7,'Last 7 days'],[30,'Last 30 days'],[90,'Last 90 days']],ctx.days,'Reporting period')}</label>`}
function chart(arr){
 const n=ctx.days,values=series(arr,n,net),previous=series(arr,n,net,n),m=Math.max(...values,...previous,10000);
 const step=Math.max(100,Math.ceil(m/4/25000)*25000),top=step*4,w=640,h=164;
 const points=vals=>vals.map((v,i)=>[i*w/(n-1),h-6-Math.min(v/top,1)*(h-12)]);
 const path=smooth(points(values)),comparison=smooth(points(previous));
 const days=Array.from({length:7},(_,j)=>date(startDay()-(n-1-Math.round(j*(n-1)/6))*86400000,n===7?{weekday:'short'}:{month:'short',day:'numeric'}));
 return `<article class="panel chart-card">${cardTitle('Revenue overview','trend',`<span class="chart-period">${n===7?'Weekly':n===30?'Monthly':'Quarterly'} view</span>`)}<div class="chart-meta"><span><i class="legend-line"></i> This period</span><span><i class="legend-line previous"></i> Previous period</span></div><div class="plot-frame"><div class="y-axis">${[4,3,2,1,0].map(i=>'<span>'+(i&&step*i>=100000?'£'+Number((i*step/100000).toFixed(1))+'k':money(i*step,0))+'</span>').join('')}</div><div class="plot"><svg viewBox="0 0 640 164" preserveAspectRatio="none" role="img" aria-label="Revenue trend, current and previous period"><defs><linearGradient id="area" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#8093ff" stop-opacity=".36"/><stop offset="100%" stop-color="#b8c4ff" stop-opacity=".035"/></linearGradient></defs>${[0,1,2,3,4].map(i=>`<line x1="0" y1="${6+i*(h-12)/4}" x2="640" y2="${6+i*(h-12)/4}" stroke="#e9ecf2" stroke-dasharray="4 4" vector-effect="non-scaling-stroke"/>`).join('')}<path d="${path} L640 ${h} L0 ${h}Z" fill="url(#area)"/><path d="${comparison}" fill="none" stroke="#a7b5d8" stroke-width="2" stroke-dasharray="5 5" vector-effect="non-scaling-stroke"/><path d="${path}" fill="none" stroke="#5369ed" stroke-width="3" vector-effect="non-scaling-stroke"/>${points(values).map((p,i)=>`<rect x="${p[0]-w/n/2}" y="0" width="${w/n}" height="164" fill="transparent"><title>${date(startDay()-(n-1-i)*86400000)} · ${money(values[i])}</title></rect>`).join('')}</svg><div class="x-axis">${days.map(d=>'<span>'+d+'</span>').join('')}</div></div></div></article>`;
}
function channels(arr){const names=['In-store','Online store','Click & collect'],values=names.map(n=>sum(arr.filter(o=>o.channel===n),net)),total=sum(values,v=>v);let pos=0;
 const segs=values.map((v,i)=>{const width=total?100*v/total:0;const s=`<circle cx="65" cy="65" r="52" fill="none" stroke="${colors[i]}" stroke-width="14" pathLength="100" stroke-dasharray="${Math.max(0,width-1.1)} ${100-Math.max(0,width-1.1)}" stroke-dashoffset="${-pos}" transform="rotate(-90 65 65)"/>`;pos+=width;return s}).join('');
 return `<article class="panel channels">${cardTitle('Sales by channel','pie')}<div class="ring-wrap"><svg viewBox="0 0 130 130" role="img" aria-label="Sales share by channel"><circle cx="65" cy="65" r="52" fill="none" stroke="#edf0f5" stroke-width="14"/>${segs}</svg><div class="ring-copy"><span>Total sales</span><strong>${total>=100000?'£'+(total/100000).toFixed(1)+'k':money(total,0)}</strong></div></div><div class="channel-list">${names.map((name,i)=>`<div><span><i style="background:${colors[i]}"></i>${name}</span><b>${money(values[i],0)}</b><small>${total?Math.round(values[i]/total*100):0}%</small></div>`).join('')}</div></article>`;
}
export function best(arr){
  const products=new Map(ctx.s.products.map(product=>[product.id,product]));
  const byName=new Map();
  for(const order of arr){
    if(order.status!=='Paid')continue;
    const subtotal=sum(order.items,item=>item.qty*item.price);
    const includesTax=order.total===Math.round(subtotal*(1-(order.discount||0)/100));
    const weights=order.items.map(item=>item.qty*item.price*(includesTax?100:100+(item.tax??0)));
    const totalWeight=sum(weights,value=>value);
    // Round cumulative shares so the last penny always reconciles to the receipt.
    let weight=0,allocated=0;
    order.items.forEach((item,index)=>{
      weight+=weights[index];
      const cumulative=totalWeight?Math.round(order.total*(weight/totalWeight)):0;
      const p=products.get(item.id)||item;
      const row=byName.get(p.name)||{p,qty:0,total:0};
      row.qty+=item.qty;
      row.total+=cumulative-allocated;
      allocated=cumulative;
      byName.set(p.name,row);
    });
  }
  return [...byName.values()].sort((a,b)=>b.qty-a.qty);
}
export function dashboard(){
 const arr=orders(),cur=dateRange(arr,ctx.days),prev=dateRange(arr,ctx.days,1),low=lowItems(),paid=o=>Number(o.status==='Paid');
 const stats=[['Total sales',money(sum(cur,net),0),'pound','#5b70ed','violet',net],['Total orders',sum(cur,paid).toLocaleString(),'bag','#279f89','mint',paid],['Gross profit',money(sum(cur,margin),0),'trend','#9972d9','lilac',margin]];
 const grouped=stats.map(([label,value,ico,color,cls,fn])=>metric(label,value,ico,color,cls,series(arr,7,fn),sum(cur,fn),sum(prev,fn))).join('');
 return pageTitle('Business overview','A snapshot of your retail performance.',rangeSelect()+btn('Open POS','go-pos','pos','primary'))+
 `<div class="metrics">${grouped}<article class="metric low-card"><div class="metric-label"><span class="metric-icon peach">${icon('package',17)}</span>Low stock</div><div class="metric-value"><strong>${low.length}</strong><span class="stock-bars" aria-hidden="true">${[6,11,8,15,12,18,15,23,20,26,24,29].map(v=>'<i style="height:'+v+'px"></i>').join('')}</span></div><button class="stock-link" data-act="low"><span class="status-dot gold"></span>${low.length?'Items need attention':'Stock levels healthy'} ${icon('chevright',13)}</button></article></div>
 <div class="dash-grid">${chart(arr)}${channels(cur)}
 <article class="panel recent">${cardTitle('Recent orders','receipt',btn('View all','go-orders','','text'))}${arr.length?`<div class="table-scroll"><table><thead><tr><th>Order</th><th>Customer</th><th>Status</th><th class="right">Amount</th></tr></thead><tbody>${arr.slice(0,5).map(o=>`<tr class="clickrow" data-act="order" data-id="${o.id}" tabindex="0"><td class="order-id">#${esc(o.id)}</td><td>${esc(buyer(o.customer))}</td><td>${badge(o.status)}</td><td class="right strong">${money(o.total)}</td></tr>`).join('')}</tbody></table></div>`:empty('No orders yet')}</article>
 <article class="panel top-products">${cardTitle('Top products','bag',btn('View all','go-products','','text'))}<div class="top-list">${best(cur).slice(0,4).map((x,i)=>`<button class="top-product" data-act="showProduct" data-id="${esc(x.p.id)}"><small>${String(i+1).padStart(2,'0')}</small>${photo(x.p)}<span><b>${esc(x.p.name)}</b><em>${x.qty} units sold</em></span><strong>${money(x.total,0)}</strong></button>`).join('')||empty('No sales this period')}</div></article></div>`;
}
