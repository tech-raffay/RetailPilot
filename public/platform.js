import {api,esc} from './core.js';

const el=id=>document.getElementById(id);
let page=1,term='',requestId=0,businesses=[];
const when=n=>new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}).format(n);
function access(b){
  if(!b.suspended)return `<td><span class="state">Active</span><button type="button" data-suspend="${esc(b.id)}">Suspend</button></td>`;
  return `<td><span class="state suspended">Suspended</span><small>${esc(when(b.suspendedAt))} UTC · ${esc(b.suspensionReason)}</small><button type="button" data-reactivate="${esc(b.id)}">Reactivate</button></td>`;
}
async function loadBusinesses(){
  const current=++requestId;
  el('results').hidden=el('pager').hidden=el('signin').hidden=true;
  document.querySelector('tbody').replaceChildren();
  el('status').textContent='Loading businesses…';
  try{
    const data=await api('platform/businesses?'+new URLSearchParams({page,q:term}));
    if(current!==requestId)return;
    businesses=data.businesses;
    el('search').hidden=false;
    const rows=data.businesses.map(b=>`<tr><th scope="row">${esc(b.name)}<small>${esc(b.id)}</small></th>
      <td>${esc(b.plan)}</td><td>${esc(b.billing)}</td><td>${b.stores}</td><td>${b.staff}</td><td>${b.variants}</td><td>${b.orders}</td>${access(b)}</tr>`);
    document.querySelector('tbody').innerHTML=rows.join('');
    el('status').textContent=rows.length?'':term?'No matching businesses.':'No businesses yet.';
    el('results').hidden=!rows.length;
    el('pager').hidden=page===1&&!data.hasMore;
    el('prev').disabled=page===1;
    el('next').disabled=!data.hasMore;
    el('number').textContent='Page '+page;
  }catch(error){
    if(current!==requestId)return;
    el('status').textContent=error.message;
    el('signin').hidden=error.status!==401;
    if(error.status===401||error.status===403)el('search').hidden=true;
  }
}
function openSuspend(id){
  const b=businesses.find(x=>x.id===id);if(!b)return;
  const dialog=el('suspend-dialog');
  dialog.dataset.id=id;
  el('suspend-name').textContent=b.name;
  el('suspend-reason').value='';
  el('suspend-error').textContent='';
  dialog.showModal();
}
el('suspend-form').onsubmit=async e=>{
  e.preventDefault();
  const dialog=el('suspend-dialog'),submit=e.submitter||el('suspend-confirm');
  if(submit.value==='cancel')return dialog.close();
  submit.disabled=true;
  try{
    await api('platform/businesses/'+encodeURIComponent(dialog.dataset.id)+'/suspend',{reason:el('suspend-reason').value});
    dialog.close();
    await loadBusinesses();
    el('status').textContent='Workspace suspended. Staff sign-in, workspace actions and the storefront are blocked.';
  }catch(error){el('suspend-error').textContent=error.message}
  finally{submit.disabled=false}
};
document.querySelector('tbody').addEventListener('click',async e=>{
  const suspend=e.target.closest('[data-suspend]');
  if(suspend)return openSuspend(suspend.dataset.suspend);
  const reactivate=e.target.closest('[data-reactivate]');
  if(!reactivate)return;
  const b=businesses.find(x=>x.id===reactivate.dataset.reactivate);
  if(!b||!confirm('Reactivate '+b.name+'? Staff regain access with their existing records and roles.'))return;
  reactivate.disabled=true;
  try{
    await api('platform/businesses/'+encodeURIComponent(b.id)+'/reactivate',{});
    await loadBusinesses();
    el('status').textContent='Workspace reactivated.';
  }catch(error){reactivate.disabled=false;el('status').textContent=error.message}
});
el('search').onsubmit=e=>{e.preventDefault();term=el('query').value.trim();page=1;loadBusinesses()};
el('prev').onclick=()=>{page--;loadBusinesses()};
el('next').onclick=()=>{page++;loadBusinesses()};
window.addEventListener('pageshow',e=>{if(e.persisted)loadBusinesses()});
loadBusinesses();
