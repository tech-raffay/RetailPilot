import {ctx,orders,dateRange,startDay,esc,money,cardTitle,sum} from './core.js';

export function reportOrders(offset=0){
  return dateRange(orders(),ctx.days,offset).filter(order=>
    order.status==='Paid' && (ctx.filter==='All'||order.channel===ctx.filter)
  );
}

export function comparison(current,previous,hasPrior){
  if(!hasPrior)return '<small>No previous sales</small>';
  const change=current-previous;
  const amount=previous>0?(Math.abs(change)*100/previous).toFixed(1)+'%':money(Math.abs(change));
  if(Math.round(current)===Math.round(previous))return '<small>No change</small>';
  return `<small class="${change>0?'gain':'loss'}">${change>0?'+':'−'}${amount} vs prior period</small>`;
}

export function reportInsights(paid){
  if(!paid.length)return '';
  const weekdays=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
  const dayIndex=date=>(new Date(date).getUTCDay()+6)%7;
  const days=weekdays.map(name=>({name,count:0,total:0}));
  const today=startDay();
  for(let i=0;i<ctx.days;i++)days[dayIndex(today-i*86400000)].count++;
  const methods=new Map();
  for(const order of paid){
    days[dayIndex(order.date)].total+=order.total;
    const method=order.method||'Other';
    methods.set(method,(methods.get(method)||0)+order.total);
  }
  const averages=days.map(day=>day.total/day.count);
  const peak=Math.max(...averages);
  const sales=sum(paid,order=>order.total);
  const bars=days.map(({name},i)=>{
    const amount=averages[i];
    return `<div class="weekday">
      <span>${money(amount,0)}</span>
      <div><i class="${amount===peak?'peak':''}" style="height:${peak?100*amount/peak:0}%"></i></div>
      <b>${name}</b>
    </div>`;
  }).join('');
  const payments=[...methods].sort((a,b)=>b[1]-a[1]).map(([name,amount])=>{
    const share=sales?100*amount/sales:0;
    return `<div class="method-row">
      <span>${esc(name)}</span><strong>${money(amount)}</strong><small>${share.toFixed(1)}%</small>
      <div><i style="width:${share}%"></i></div>
    </div>`;
  }).join('');
  return `<div class="insights">
    <section class="panel">${cardTitle('Average sales by weekday','chart','<small>UTC</small>')}
      <div class="weekdays">${bars}</div>
    </section>
    <section class="panel">${cardTitle('Payment methods','card','<small>'+paid.length+(paid.length===1?' paid order':' paid orders')+'</small>')}
      <div class="methods">${payments}</div>
    </section>
  </div>`;
}
