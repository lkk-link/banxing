window.ChatImages=(()=>{
 const e=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 let items=[],loading=false,ingesting=false,api,toast,onChange,getState,previewSerial=0,dialogOwner=null;
 const owner=()=>({id:getState().conversation.id,count:items.length});
 const isImage=file=>['image/png','image/jpeg','image/webp'].includes(file.type);
 async function ingest(files){
  if(ingesting||loading||ChatFiles.busy()){toast('正在读取资料，请稍等');return;}
  files=Array.from(files);if(!files.length)return;const origin=owner();ingesting=true;render();
  if(document.getElementById('toggle-chat').getAttribute('aria-expanded')!=='true')Preferences.toggleChat();
  try{const documents=files.filter(file=>!isImage(file)),images=files.filter(isImage);if(documents.length)await ChatFiles.drop(documents);if(images.length)await add(images,origin);}
  catch(err){toast(err.message);}
  finally{ingesting=false;render();}
 }
 function render(){const el=document.getElementById('chat-attachments');el.hidden=!items.length&&!loading;el.innerHTML=items.map(a=>`<div class="chat-attachment"><button type="button" class="attachment-thumb" data-image-preview="${a.id}" aria-label="预览 ${e(a.name)}"><img src="${e(a.preview)}" alt="${e(a.name)}"></button><span title="${e(a.name)}">${e(a.name)}</span><button type="button" class="attachment-remove" data-image-remove="${a.id}" aria-label="移除 ${e(a.name)}">×</button></div>`).join('')+(loading?'<div class="attachment-loading" role="status">正在读取图片…</div>':'');document.getElementById('attach-image').disabled=loading||ingesting;onChange?.();}
 const read=file=>new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(new Error('图片读取失败，请重新选择'));reader.readAsDataURL(file);});
 async function add(files,origin){
  if(loading){toast('正在读取图片，请稍等');return;}
  files=Array.from(files);if(!files.length)return;
  if(files.length+origin.count>4){toast('每条消息最多 4 张图片，请分批发送');return;}
  loading=true;render();
  try{
   for(const file of files){
    if(!isImage(file)){toast('请选择 PNG、JPEG 或 WebP 图片');continue;}
    if(file.size>10*1024*1024){toast('每张图片最多 10 MB');continue;}
    const attachment=await api('attachmentImport',{name:file.name,dataUrl:await read(file)});
    if(getState().conversation.id===origin.id){items.push(attachment);render();}
    else await ChatSessions.addImageToDraft(origin.id,attachment);
   }
  }catch(error){toast(error.message);}finally{loading=false;render();}
 }
 async function preview(id){const n=++previewSerial,dialog=document.getElementById('image-preview'),img=dialog.querySelector('img');img.hidden=true;img.removeAttribute('src');dialog.querySelector('p').textContent='正在打开图片…';dialog.showModal();try{const r=await api('attachmentPreview',{id});if(n!==previewSerial||!dialog.open)return;img.src=r.dataUrl;img.hidden=false;dialog.querySelector('p').textContent='图片保存在本机；发送后才交给云端模型。';}catch(err){if(n===previewSerial)dialog.querySelector('p').textContent=err.message;}}
 function message(attachments=[]){return attachments.length?`<div class="message-images">${attachments.map(a=>`<button type="button" data-image-preview="${e(a.id)}" aria-label="查看图片 ${e(a.name)}"><img src="${e(a.preview)}" alt="${e(a.name)}" loading="lazy"><span>${e(a.name)}</span></button>`).join('')}</div>`:'';}
 function mount(config){({api,toast,onChange,getState}=config);const file=document.getElementById('chat-image-input'),panel=document.getElementById('chat-panel');
  file.addEventListener('click',()=>dialogOwner=owner());
  file.onchange=async()=>{const origin=dialogOwner||owner();dialogOwner=null;await add(file.files,origin);file.value='';};
  document.getElementById('chat-input').addEventListener('paste',ev=>{const files=Array.from(ev.clipboardData?.files||[]);if(files.length){ev.preventDefault();ingest(files);}});
  document.addEventListener('dragover',ev=>{if(Array.from(ev.dataTransfer?.types||[]).includes('Files')){ev.preventDefault();panel.classList.add('image-drop-target');ev.dataTransfer.dropEffect='copy';}});
  document.addEventListener('dragleave',ev=>{if(!ev.relatedTarget)panel.classList.remove('image-drop-target');});document.addEventListener('drop',ev=>{panel.classList.remove('image-drop-target');if(ev.dataTransfer?.files.length){ev.preventDefault();ingest(ev.dataTransfer.files);}});
  document.addEventListener('click',ev=>{const b=ev.target.closest('button');if(b?.dataset.imageRemove){items=items.filter(a=>a.id!==b.dataset.imageRemove);render();}if(b?.dataset.imagePreview)preview(b.dataset.imagePreview);});
  const dialog=document.getElementById('image-preview');dialog.querySelector('button').onclick=()=>dialog.close();dialog.addEventListener('close',()=>{++previewSerial;dialog.querySelector('img').removeAttribute('src');});render();
 }
 return {mount,message,get:()=>items.slice(),set:a=>{items=a.slice();render();},clear:()=>{items=[];render();},busy:()=>loading||ingesting};
})();

