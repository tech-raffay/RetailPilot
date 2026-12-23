const DAY=86400000;
const key=(product,store)=>product+'|'+store;

// Use complete UTC days for velocity. Current stock already reflects today's
// activity, so only the historical rate excludes the partial trading day.
export function demandPlan(shop,{store='all',history=28,cover=14,now=Date.now()}={}){
  const today=Math.floor(now/DAY)*DAY;
  const start=today-history*DAY;
  const rows=new Map();
  for(const location of shop.stores){
    if(store!=='all'&&location.id!==store)continue;
    for(const product of shop.products){
      const id=key(product.id,location.id);
      rows.set(id,{id,product,location,onHand:product.stock[location.id]||0,incoming:0,
        first:Infinity,lastSale:0,lastAdded:0,units:0,weeks:Array(history/7).fill(0)});
    }
  }
  for(const movement of shop.movements){
    const row=rows.get(key(movement.product,movement.store));
    if(!row||movement.date>now)continue;
    row.first=Math.min(row.first,movement.date);
    if(movement.delta>0)row.lastAdded=Math.max(row.lastAdded,movement.date);
  }
  for(const order of shop.orders){
    if(order.status!=='Paid'||order.date>now)continue;
    for(const item of order.items){
      const row=rows.get(key(item.id,order.store));
      if(!row)continue;
      row.first=Math.min(row.first,order.date);
      row.lastSale=Math.max(row.lastSale,order.date);
      if(order.date<start||order.date>=today)continue;
      row.units+=item.qty;
      row.weeks[Math.floor((order.date-start)/(7*DAY))]+=item.qty;
    }
  }
  for(const po of shop.purchaseOrders){
    const row=rows.get(key(po.product,po.store));
    if(row&&po.status==='Ordered')row.incoming+=po.qty;
  }
  for(const row of rows.values()){
    const {first,lastSale,lastAdded,onHand,incoming,units,product}=row;
    // With no catalog creation date, the first recorded sale or movement
    // is the earliest evidence we have for this variant at this store.
    row.days=Number.isFinite(first)?Math.min(history,Math.max(0,Math.ceil((today-first)/DAY))):0;
    row.rate=row.days>=7?units/row.days:null;
    row.dead=onHand>0&&Math.max(first,lastSale,lastAdded)<today-60*DAY;
    row.pace=row.dead?'Dead stock':row.rate===null?'Learning':!units?'No sales':
      row.rate>=1?'Fast':row.rate<1/7?'Slow':'Steady';
    row.daysLeft=!onHand?0:row.rate&&!row.dead?Math.floor(onHand*row.days/units):null;
    row.stockout=row.daysLeft===null?null:today+row.daysLeft*DAY;
    row.demand=row.rate&&!row.dead?Math.ceil(units*cover/row.days):0;
    row.reorder=row.demand?Math.max(0,row.demand+product.threshold-onHand-incoming):0;
  }
  return [...rows.values()].sort((a,b)=>
    Number(b.reorder>0)-Number(a.reorder>0)||
    (a.daysLeft??Infinity)-(b.daysLeft??Infinity)||b.reorder-a.reorder||
    a.product.sku.localeCompare(b.product.sku)||a.location.name.localeCompare(b.location.name)
  );
}
