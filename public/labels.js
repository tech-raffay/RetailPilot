import {ctx,esc,money,modal,btn,opt,filteredProducts} from './core.js';
import './vendor/jsbarcode-code128.js';

function labelFor(product){
  const code=product.barcode||product.sku;
  if(!/^[\x20-\x7e]+$/.test(code)||code.trim()!==code){
    throw new Error('Use a barcode or SKU with printable ASCII characters and no surrounding spaces.');
  }
  const matches=ctx.s.products.filter(p=>p.barcode===code||p.sku.toLowerCase()===code.toLowerCase());
  if(matches.length!==1)throw new Error('This code matches multiple variants. Assign a unique barcode before printing.');
  const label=document.createElement('div');
  label.className='product-label';
  const variant=[product.sku,product.color,product.size].filter(Boolean).join(' · ');
  label.innerHTML=`<div><strong>${esc(product.name)}</strong><b>${money(product.price)}${ctx.s.inclusive?'':' + VAT'}</b></div>
    <small>${esc(variant)}</small><svg role="img" aria-label="Code 128 barcode"></svg><span>${esc(code)}</span>`;
  const svg=label.querySelector('svg');
  window.JsBarcode(svg,code,{format:'CODE128',width:2,height:90,margin:0,marginLeft:22,marginRight:22,displayValue:false});
  const modules=parseFloat(svg.getAttribute('width'))/2;
  if(modules>300)throw new Error('This code is too long for the label. Assign a shorter barcode.');
  svg.setAttribute('preserveAspectRatio','none');
  svg.style.width=Math.min(80,modules*0.4)+'mm';
  return label;
}

export function openLabels(id){
  const products=id?ctx.s.products.filter(p=>p.id===id):filteredProducts();
  if(!products.length)throw new Error('Choose a product before printing labels.');
  const choices=products.map(p=>opt(p.id,[p.sku,p.name,p.color,p.size].filter(Boolean).join(' · '),id)).join('');
  modal('Print barcode labels',`<div class="label-options">
    <label class="field">Product variant<select id="label-product">${choices}</select></label>
    <label class="field">Copies<input id="label-count" type="number" min="1" max="100" value="1" required></label>
    <p class="dialog-desc">88 × 38 mm · Print on A4 at 100% scale. Scan the barcode or SKU at the register.</p>
    <div id="label-preview"></div><p class="form-error" role="alert"></p>
    <div class="form-foot">${btn('Cancel','close')}${btn('Print / Save PDF','print','print','primary')}</div>
  </div>`,true);
  const dialog=document.getElementById('modal');
  const product=dialog.querySelector('#label-product');
  const copies=dialog.querySelector('#label-count');
  const preview=dialog.querySelector('#label-preview');
  const print=dialog.querySelector('[data-act="print"]');
  const error=dialog.querySelector('.form-error');
  const sheet=document.createElement('div');
  sheet.className='label-sheet';
  document.body.append(sheet);
  dialog.addEventListener('close',()=>sheet.remove(),{once:true});
  function update(){
    sheet.replaceChildren();
    preview.replaceChildren();
    print.disabled=true;
    try{
      const label=labelFor(products.find(p=>p.id===product.value));
      preview.append(label);
      if(!copies.validity.valid)throw new Error('Enter a whole number from 1 to 100.');
      for(let i=0;i<copies.valueAsNumber;i++)sheet.append(label.cloneNode(true));
      print.disabled=false;
      error.textContent='';
    }catch(err){
      error.textContent=err.message||'Unable to generate this barcode.';
    }
  }
  product.onchange=update;
  copies.oninput=update;
  update();
}
