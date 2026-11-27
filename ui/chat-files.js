window.ChatFiles=(()=>{
 const $=s=>document.querySelector(s),e=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 let api,toast,refresh,getState,onChange,items=[],loading=false,menu,projects,preview,previewSerial=0,newProject=false,renaming=false,lastProjectsHTML='';
 function close(el){if(el.matches(':popover-open'))el.hidePopover();}
 function position(el,trigger,above=false){const r=trigger.getBoundingClientRect(),width=Math.min(el===projects?360:220,innerWidth-24);el.style.width=width+'px';el.style.left=Math.max(12,Math.min(r.left,innerWidth-width-12))+'px';el.style.maxHeight=Math.max(120,Math.min(560,above?r.top-20:innerHeight-r.bottom-20))+'px';el.style.top=above?'auto':(r.bottom+8)+'px';el.style.bottom=above?(innerHeight-r.top+8)+'px':'auto';}
 function message(files=[]){return files.length?'<div class="message-files">'+files.map(f=>`<button type="button" data-document="${e(f.id)}" title="${e(f.name)}"><span class="file-symbol">${f.kind==='folder'?'▱':'≡'}</span><span>${e(f.name)}</span><small>${f.count} 个文件</small></button>`).join('')+'</div>':'';}
 function render(){const shelf=$('#chat-files');shelf.hidden=!items.length&&!loading;shelf.innerHTML=items.map(f=>`<div class="file-chip"><button type="button" data-document="${e(f.id)}" title="${e(f.name)}">${e(f.name)}</button><button type="button" data-remove-document="${f.id}" aria-label="移除 ${e(f.name)}">×</button></div>`).join('')+(loading?'<span role="status">正在读取资料…</span>':'');onChange?.();}
 async function importFiles(folder=false,shared=false,dropped=null){
  if(loading){toast('正在读取资料，请稍等');return;}
  if(!shared&&items.length>=16){toast('每条消息最多 16 份资料');return;}
  const state=getState(),conversationId=state.conversation.id,projectId=shared?state.conversation.projectId:null;
  if(shared&&!projectId)return;
  close(menu);loading=true;render();drawProjects();
  try{
   const owner={folder,conversationId,projectId,maxCount:shared?16:16-items.length};
   let result;
   if(dropped){const response=await window.companion.importDroppedFiles(Array.from(dropped),owner);if(!response.ok)throw Error(response.error);result=response.data;}
   else result=await api('documentImport',owner);
   if(!shared){
    if(getState().conversation.id===conversationId){items=[...new Map([...items,...result.items].map(f=>[f.id,f])).values()].slice(0,16);render();}
    else await ChatSessions.addFilesToDraft(conversationId,result.items);
   }
   const details=result.items.filter(f=>f.readable<f.count||f.skipped).map(f=>`${f.name}：可读 ${f.readable}/${f.count} 个，跳过 ${f.skipped} 项`);
   if(result.errors.length||details.length)toast([...result.errors,...details].join('；'));
   else if(result.items.length)toast(result.items.every(f=>f.reused)?'已刷新现有资料':shared?'已加入项目资料':'资料已添加，可随消息发送');
   await refresh();
  }catch(err){toast(err.message);}finally{loading=false;render();drawProjects();}
 }
 function drawProjects(){if(!projects)return;const s=getState();if(!s?.conversation)return;const active=s.conversation.projectId||'',p=(s.projects||[]).find(p=>p.id===active);const html=`<div class="project-heading"><strong>项目</strong><button type="button" data-project-new aria-label="新建项目">＋ 新建</button></div>${newProject||renaming?`<form id="project-name-form"><input aria-label="项目名称" maxlength="80" placeholder="项目名称" value="${renaming?e(p?.name):''}" required><button type="submit">保存</button><button type="button" data-project-cancel>取消</button></form>`:''}<div class="project-list"><button type="button" data-project-id="" aria-current="${!active}"><span>未分类对话</span></button>${(s.projects||[]).map(p=>`<button type="button" data-project-id="${p.id}" aria-current="${active===p.id}"><span>${e(p.name)}</span><small>${s.conversations.filter(c=>c.projectId===p.id&&!c.archived).length}</small></button>`).join('')}</div>${p?`<div class="project-heading project-library-heading"><strong>${e(p.name)}</strong><button type="button" data-project-rename>改名</button></div><div class="project-import-actions"><button type="button" data-shared-file ${loading?'disabled':''}>＋ 文件</button><button type="button" data-shared-folder ${loading?'disabled':''}>＋ 文件夹</button></div><div class="project-library">${message(s.projectFiles||[])||'<p>项目资料会供这里的所有对话使用</p>'}</div>`:'<p class="project-help">为任意计划建立项目，集中放置资料和对话。</p>'}`;
  if(html!==lastProjectsHTML){projects.innerHTML=html;lastProjectsHTML=html;}
 }
 function sync(s){const p=(s.projects||[]).find(p=>p.id===s.conversation.projectId);$('#project-title').textContent=p?.name||'未分类对话';$('#project-toggle').title=p?'项目：'+p.name:'选择或新建项目';if(projects?.matches(':popover-open')&&!newProject&&!renaming)drawProjects();}
 async function showPreview(id){
  const serial=++previewSerial,cid=getState().conversation.id;
  preview.innerHTML='<header><strong>资料预览</strong><div class="document-preview-actions"><button type="button" data-refresh-document aria-label="刷新资料">↻ 刷新</button><button type="button" data-close-preview aria-label="关闭资料预览">×</button></div></header><div class="document-preview-body"><select aria-label="选择资料中的文件"></select><p class="document-preview-status" role="status" aria-live="polite"></p><pre tabindex="0" aria-label="资料正文"></pre><button type="button" class="button secondary" data-more-document hidden>继续阅读</button></div>';
  if(!preview.open)preview.showModal();
  const body=preview.querySelector('.document-preview-body'),select=body.querySelector('select'),status=body.querySelector('.document-preview-status'),content=body.querySelector('pre'),more=body.querySelector('[data-more-document]'),reload=preview.querySelector('[data-refresh-document]');
  let all=[],next=null,revision='',readSerial=0;
  const alive=()=>serial===previewSerial&&preview.open;
  const busy=value=>{select.disabled=value;reload.disabled=value;more.disabled=value;body.setAttribute('aria-busy',String(value));};
  const failure=error=>{content.textContent='';status.textContent=error;next=null;more.hidden=true;};
  async function read(append=false){
   const reading=++readSerial,f=all.find(f=>f.id===select.value);if(!f){failure('文件夹里暂时没有可读取的文件。添加文件后点击刷新。');return;}
   busy(true);status.textContent='正在读取…';
   try{
    let r=await api('documentRead',{action:'read',conversationId:cid,importId:id,fileId:f.id,offset:append?next:0,...(append&&revision?{revision}:{})});
    if(!alive()||reading!==readSerial)return;
    let updated=false;
    if(r.changed){append=false;updated=true;r=await api('documentRead',{action:'read',conversationId:cid,importId:id,fileId:f.id,offset:0});if(!alive()||reading!==readSerial)return;}
    if(r.error){failure(r.error);return;}
    content.textContent=(append?content.textContent:'')+(r.text||'');
    if(!append)content.scrollTop=0;
    revision=r.revision||'';next=r.nextOffset;more.hidden=next==null;
    status.textContent=(updated?'文件已更新，已回到开头 · ':'')+(r.totalChars??f.chars).toLocaleString()+' 字'+(f.originalPath?' · 与原文件同步':'');
   }catch(err){if(alive()&&reading===readSerial)failure(err.message);}finally{if(alive()&&reading===readSerial)busy(false);}
  }
  async function load(){
   ++readSerial;const previous=select.value;busy(true);status.textContent='正在同步原文件…';more.hidden=true;
   try{
    const files=[];let offset=0,syncIssue;
    do{const r=await api('documentRead',{action:'list',conversationId:cid,offset});if(!alive())return;files.push(...r.files.filter(f=>f.importId===id));syncIssue=r.syncErrors?.find(f=>f.id===id)?.error||syncIssue;offset=r.nextOffset;}while(offset!=null);
    all=files;select.innerHTML=all.map(f=>`<option value="${e(f.id)}">${e(f.relativePath)}${f.status!=='ready'?' · 暂不可读':''}</option>`).join('');select.hidden=!all.length;
    if(all.some(f=>f.id===previous))select.value=previous;
    revision='';next=null;
    if(syncIssue){failure(syncIssue);return;}
    await read();
   }catch(err){if(alive())failure(err.message);}finally{if(alive())busy(false);}
  }
  select.onchange=()=>read();more.onclick=()=>read(true);reload.onclick=load;
  await load();
 }

 function registerMenu(panel,selector,label){
  const trigger=$(selector);
  panel.setAttribute('role','dialog');panel.setAttribute('aria-label',label);
  trigger.setAttribute('aria-haspopup','dialog');trigger.setAttribute('aria-controls',panel.id);
  trigger.setAttribute('aria-expanded','false');
  panel.addEventListener('beforetoggle',event=>trigger.setAttribute('aria-expanded',String(event.newState==='open')));
  SoftPopovers.register(panel,{trigger:selector,close:restore=>{
   close(panel);if(restore)trigger.focus({preventScroll:true});
  }});
 }
 function mount(config){({api,toast,refresh,getState,onChange}=config);menu=document.createElement('div');menu.className='picker-popover file-menu';menu.id='file-menu';menu.innerHTML='<button type="button" data-add-image>添加图片</button><button type="button" data-add-file>添加文件</button><button type="button" data-add-folder>添加文件夹</button>';registerMenu(menu,'#attach-image','添加附件');document.body.append(menu);const trigger=$('#attach-image');trigger.title='添加图片、文档或文件夹';trigger.setAttribute('aria-label','添加附件');trigger.onclick=()=>{if(menu.matches(':popover-open'))close(menu);else{position(menu,trigger,true);menu.showPopover();menu.querySelector('button')?.focus({preventScroll:true});}};
  projects=document.createElement('div');projects.id='project-browser';projects.className='picker-popover project-browser';projects.setAttribute('role','dialog');projects.setAttribute('aria-label','管理项目');registerMenu(projects,'#project-toggle','管理项目');document.body.append(projects);$('#project-toggle').onclick=()=>{if(projects.matches(':popover-open'))close(projects);else{newProject=false;renaming=false;drawProjects();position(projects,$('#project-toggle'));projects.showPopover();projects.querySelector('[aria-current="true"]')?.focus({preventScroll:true});}};
  projects.onsubmit=async ev=>{ev.preventDefault();const b=ev.target.querySelector('button');b.disabled=true;try{const id=renaming?getState().conversation.projectId:null,r=await api('project',{action:renaming?'rename':'create',id,name:ev.target.querySelector('input').value});newProject=false;renaming=false;await ChatSessions.change('project',r.id);await refresh();drawProjects();close(projects);}catch(err){toast(err.message);}finally{b.disabled=false;}};
  preview=document.createElement('dialog');preview.id='document-preview';preview.setAttribute('aria-label','资料预览');document.body.append(preview);preview.onclose=()=>++previewSerial;
  document.addEventListener('click',async ev=>{const b=ev.target.closest('button');if(!b)return;try{if(b.hasAttribute('data-add-image')){close(menu);$('#chat-image-input').click();}if(b.hasAttribute('data-add-file'))await importFiles(false);if(b.hasAttribute('data-add-folder'))await importFiles(true);if(b.hasAttribute('data-shared-file'))await importFiles(false,true);if(b.hasAttribute('data-shared-folder'))await importFiles(true,true);if(b.dataset.removeDocument){items=items.filter(f=>f.id!==b.dataset.removeDocument);render();}if(b.dataset.document)await showPreview(b.dataset.document);if(b.hasAttribute('data-close-preview'))preview.close();if(b.hasAttribute('data-project-new')||b.hasAttribute('data-project-rename')){newProject=b.hasAttribute('data-project-new');renaming=!newProject;drawProjects();projects.querySelector('input').focus();}if(b.hasAttribute('data-project-cancel')){const selector=renaming?'[data-project-rename]':'[data-project-new]';newProject=false;renaming=false;drawProjects();projects.querySelector(selector)?.focus();}if(b.hasAttribute('data-project-id')){await ChatSessions.change('project',b.dataset.projectId||null);close(projects);}}catch(err){toast(err.message);}});addEventListener('resize',()=>{close(menu);close(projects);});render();
 }
 return {mount,sync,message,drop:files=>importFiles(false,false,files),get:()=>items.slice(),set:value=>{items=(value||[]).slice();render();},clear:()=>{items=[];render();},busy:()=>loading};
})();
