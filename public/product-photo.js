import {field,photo} from './core.js';

export function photoControls(product){
  const existing=product?.photo||product?.imageId||product?.imageUrl;
  return `<div class="product-photo">
    <div class="photo-preview">${existing?photo(product,'photo-thumb'):''}</div>
    <label class="field">Upload photo
      <input type="file" accept="image/jpeg,image/png,image/webp">
      <small>JPEG, PNG or WebP up to 8 MB</small>
    </label>
    ${field('Product image URL','imageUrl','url',product?.imageUrl,'maxlength="1000" placeholder="https://…" pattern="https://.+"')}
    <label class="checkbox" ${existing?'':'hidden'}><input type="checkbox" name="removeImage">Remove photo</label>
  </div>`;
}

async function compressPhoto(file){
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>8*1024*1024){
    throw new Error('Choose a JPEG, PNG or WebP file up to 8 MB.');
  }
  let bitmap;
  try{bitmap=await createImageBitmap(file)}
  catch{throw new Error('Unable to read this image. Choose another photo.')}
  try{
    const scale=Math.min(1,960/Math.max(bitmap.width,bitmap.height));
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(bitmap.width*scale));
    canvas.height=Math.max(1,Math.round(bitmap.height*scale));
    const context=canvas.getContext('2d');
    context.fillStyle='white';
    context.fillRect(0,0,canvas.width,canvas.height);
    context.drawImage(bitmap,0,0,canvas.width,canvas.height);
    for(const quality of [0.86,0.7,0.5,0.35]){
      const image=canvas.toDataURL('image/jpeg',quality);
      if(image.length<=480000)return image;
    }
    throw new Error('This photo is too detailed. Try a smaller image.');
  }finally{bitmap.close()}
}

export function bindPhotoInput(form){
  const input=form.querySelector('input[type=file]');
  const preview=form.querySelector('.photo-preview');
  const url=form.elements.imageUrl;
  const remove=form.elements.removeImage;
  const initial=preview.innerHTML;
  const error=form.querySelector('.form-error');
  const save=form.querySelector('[type=submit]');
  function resetFile(){
    form.photoUpload=null;
    save.disabled=false;
    input.value='';
    error.textContent='';
  }
  remove.onchange=()=>{
    resetFile();
    url.value=remove.checked?'':url.defaultValue;
    preview.innerHTML=remove.checked?'':initial;
  };
  url.oninput=()=>{
    resetFile();
    remove.checked=false;
    preview.innerHTML=url.value===url.defaultValue?initial:'';
  };
  input.onchange=async()=>{
    const file=input.files[0];
    if(!file){
      resetFile();
      if(!remove.checked)url.value=url.defaultValue;
      preview.innerHTML=remove.checked?'':initial;
      return;
    }
    const upload=compressPhoto(file);
    form.photoUpload=upload;
    save.disabled=true;
    error.textContent='';
    try{
      const data=await upload;
      if(form.photoUpload!==upload)return;
      remove.checked=false;
      remove.parentElement.hidden=false;
      url.value='';
      const image=new Image();
      image.alt='Selected product photo';
      image.className='photo-thumb';
      image.src=data;
      preview.replaceChildren(image);
    }catch(err){
      if(form.photoUpload!==upload)return;
      resetFile();
      if(!remove.checked)url.value=url.defaultValue;
      preview.innerHTML=remove.checked?'':initial;
      error.textContent=err.message;
    }finally{if(form.photoUpload===upload)save.disabled=false}
  };
}
