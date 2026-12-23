import {ctx,esc,money,date,buyer,modal,btn,sum} from './core.js';

function invoiceDate(timestamp){
  return date(timestamp,{day:'numeric',month:'long',year:'numeric'});
}

function invoiceLine(item){
  return `<tr>
    <td><b>${esc(item.name)}</b><small>${esc([item.sku,item.size].filter(Boolean).join(' · '))}</small></td>
    <td>${item.qty}</td><td>${money(item.price)}</td><td>${money(item.price*item.qty)}</td>
  </tr>`;
}

export function openInvoice(id){
  const order=ctx.s.orders.find(row=>row.id===id);
  if(!order||!['Paid','Refunded'].includes(order.status))return;
  const shop=ctx.s;
  const store=shop.stores.find(row=>row.id===order.store);
  const branding=shop.storefront?.branding||{};
  const subtotal=sum(order.items,item=>item.price*item.qty);
  const discounted=Math.round(subtotal*(1-(order.discount||0)/100));
  const refunded=order.status==='Refunded';
  const logo=branding.logo?`<img src="${esc(branding.logo)}" alt="" referrerpolicy="no-referrer">`:'';
  const totals=[['Subtotal',subtotal]];
  if(order.discount)totals.push(['Discount ('+order.discount+'%)',discounted-subtotal]);
  const inclusive=order.inclusive??(discounted===order.total);
  totals.push([inclusive?'VAT included':'VAT',order.tax],['Total',order.total]);
  if(refunded)totals.push(['Refunded',-order.total]);
  totals.push(['Balance due',0]);

  modal('Invoice '+id,`<article class="invoice" data-theme="${esc(branding.theme||'forest')}">
    <div class="invoice-header">
      <div>${logo}<h2>${esc(shop.name)}</h2>
        <p>${esc([order.pickup?.location||store?.name,order.pickup?.address||store?.address].filter(Boolean).join(' · '))}</p>
      </div>
      <div><h3>Invoice</h3><b>${esc(id)}</b><p>${invoiceDate(order.date)}</p></div>
    </div>
    <div class="invoice-meta">
      <div><small>Customer</small>${esc(buyer(order.customer))}</div>
      <div><small>Payment</small>${esc(order.method)} · ${esc(order.status)}</div>
    </div>
    <table><thead><tr><th>Item</th><th>Qty</th><th>Unit price</th><th>Amount</th></tr></thead>
      <tbody>${order.items.map(invoiceLine).join('')}</tbody>
    </table>
    <div class="invoice-end">
      <dl>${totals.map(([label,value])=>`<dt>${label}</dt><dd>${money(value)}</dd>`).join('')}</dl>
      ${order.refund?.date?`<p>Full refund issued on ${invoiceDate(order.refund.date)}.</p>`:''}
    </div>
  </article>
  <div class="form-foot">
    ${btn('Back to receipt','order','','secondary',`data-id="${esc(id)}"`)}
    ${btn('Print / Save PDF','print','print','primary')}
  </div>`,true);
  const image=document.querySelector('.invoice-header img');
  if(image){
    image.onerror=()=>image.remove();
    if(image.complete&&!image.naturalWidth)image.remove();
  }
}
