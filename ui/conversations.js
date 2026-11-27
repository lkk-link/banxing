window.ChatSessions=(()=>{
 const $=s=>document.querySelector(s),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 let api,refresh,toast,getState,menu,current='',switching=false,restoring=false,archived=false,query='',renaming='',deleting='',deleteBusy=false,animation,lastRowsHTML='';
 const drafts=new Map(),timers=new Map(),scrolls=new Map();
 function capture(){if(current&&!restoring)drafts.set(current,Composer.capture());}
 async function persist(id){clearTimeout(timers.get(id));timers.delete(id);const draft=drafts.get(id);if(draft)await api('conversation',{action:'draft',id,draft:{text:draft.text,attachmentIds:draft.images.map(a=>a.id),fileIds:(draft.files||[]).map(f=>f.id)}});}
 function recoverDraft(id,draft){const old=drafts.get(id);if(!old?.text&&!old?.images?.length&&!old?.files?.length){drafts.set(id,draft);persist(id).catch(e=>toast(e.message));}}
 function saveSoon(){if(!current||restoring)return;capture();const id=current;clearTimeout(timers.get(id));timers.set(id,setTimeout(()=>persist(id).catch(e=>toast(e.message)),350));}
 async function addFilesToDraft(id,files){const draft=drafts.get(id);if(!draft)throw Error('原对话草稿已不可用，资料保留在原对话中');draft.files=[...new Map([...(draft.files||[]),...files].map(f=>[f.id,f])).values()].slice(0,16);await persist(id);}
 async function addImageToDraft(id,attachment){
  const draft=drafts.get(id);
  if(!draft)throw Error('原对话的草稿已不可用');
  if(draft.images.some(image=>image.id===attachment.id))return;
  if(draft.images.length>=4)throw Error('原对话的草稿已有 4 张图片');
  draft.images.push(attachment);
  await persist(id);
 }
 function close(){if(menu?.matches(':popover-open'))menu.hidePopover();$('#conversation-list-toggle')?.setAttribute('aria-expanded','false');}
 function position(){
  const trigger=$('#conversation-list-toggle').getBoundingClientRect();
  const width=Math.min(360,innerWidth-16);
  menu.style.width=width+'px';
  menu.style.left=Math.max(8,Math.min(trigger.left,innerWidth-width-8))+'px';
  menu.style.top=(trigger.bottom+6)+'px';
  menu.style.maxHeight=Math.max(64,innerHeight-trigger.bottom-14)+'px';
 }
 function rows(){const s=getState(),busy=s.agent.busyConversationIds||[],items=(s.conversations||[]).filter(c=>!!c.archived===archived&&(c.projectId||null)===(s.conversation.projectId||null)&&c.title.toLowerCase().includes(query.toLowerCase()));const html=items.length?items.map(c=>`<div class="conversation-row ${c.id===current?'selected':''}">${deleting===c.id?`<div class="conversation-delete-confirm"><span>删除「${esc(c.title)}」及聊天记录？</span><button type="button" data-cancel-delete ${deleteBusy?'disabled':''}>取消</button><button type="button" class="conversation-delete" data-confirm-delete="${c.id}" ${deleteBusy?'disabled':''}>${deleteBusy?'删除中…':'删除'}</button></div>`:renaming===c.id?`<form data-rename-form="${c.id}"><input aria-label="对话名称" maxlength="80" value="${esc(c.title)}"><button type="submit" aria-label="保存名称">保存</button><button type="button" data-cancel-rename aria-label="取消重命名">取消</button><span class="rename-error" role="alert" hidden></span></form>`:`<button class="conversation-pick" data-session="${c.id}" ${archived?'disabled':''} aria-current="${c.id===current?'true':'false'}" title="${esc(c.title)}"><span>${esc(c.title)}</span>${busy.includes(c.id)?'<i class="conversation-busy" aria-label="正在回复"></i>':''}</button><button class="conversation-small" data-rename="${c.id}" aria-label="重命名 ${esc(c.title)}" title="重命名">✎</button><button class="conversation-small" data-${archived?'restore':'archive'}="${c.id}" aria-label="${archived?'恢复':'归档'} ${esc(c.title)}" title="${archived?'恢复':'归档'}" ${busy.includes(c.id)?'disabled':''}>${archived?'↶':'<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 7v9h12V7M3 3h14v4H3zM8 10h4"/></svg>'}</button>${archived?`<button type="button" class="conversation-small conversation-delete" data-delete="${c.id}" aria-label="删除 ${esc(c.title)}" title="删除对话" ${busy.includes(c.id)?'disabled':''}><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3.5 5.5h13M7.5 5.5V3.5h5v2M5.5 5.5l.7 11h7.6l.7-11M8.5 8.5v5M11.5 8.5v5"/></svg></button>`:''}`}</div>`).join(''):'<div class="conversation-empty">'+(query?'没有匹配的对话':archived?'暂无归档对话':'暂无对话')+'</div>';if(lastRowsHTML!==html){$('#conversation-rows').innerHTML=html;lastRowsHTML=html;}}
 function open(){if(menu.matches(':popover-open')){close();return;}Composer.close();ModelPicker.close(false);renaming='';deleting='';query='';lastRowsHTML='';menu.innerHTML='<div class="conversation-tabs"><button type="button" data-session-tab="active" aria-pressed="true">对话</button><button type="button" data-session-tab="archived" aria-pressed="false">已归档</button></div><input id="conversation-search" type="search" aria-label="搜索对话" placeholder="搜索对话"><div id="conversation-rows"></div>';archived=false;rows();position();menu.showPopover();$('#conversation-list-toggle').setAttribute('aria-expanded','true');$('#conversation-search').focus({preventScroll:true});}
 async function change(action,id){if(switching)return false;if(ChatImages.busy()||ChatFiles.busy()){toast('资料读取完成后即可切换对话');return false;}switching=true;$('#new-conversation').disabled=true;try{capture();if(current)await persist(current);await api(action==='project'?'project':'conversation',{action:action==='project'?'select':action,id});close();await refresh();$('#chat-input').focus({preventScroll:true});return true;}catch(e){toast(e.message);return false;}finally{switching=false;$('#new-conversation').disabled=false;}}
 function sync(s){if(!s.conversation)return;ChatFiles.sync(s);const id=s.conversation.id;
  if(id!==current){capture();if(current){scrolls.set(current,$('#chat-messages').scrollTop);persist(current).catch(e=>toast(e.message));}current=id;restoring=true;const d=s.conversation.draft||{};Composer.restore(drafts.get(id)||{text:d.text||'',images:d.attachments||[],files:d.files||[]});restoring=false;close();}
  $('#conversation-title').textContent=s.conversation.title;$('#conversation-list-toggle').title=s.conversation.title;$('#conversation-list-toggle').setAttribute('aria-label','对话列表：'+s.conversation.title);
  if(menu.matches(':popover-open')&&!renaming)rows();
 }
 function restoreScroll(){const list=$('#chat-messages');list.scrollTop=scrolls.get(current)??list.scrollHeight;animation?.cancel();if(!matchMedia('(prefers-reduced-motion: reduce)').matches)animation=list.animate([{opacity:0,translate:'0 5px'},{opacity:1,translate:'0 0'}],{duration:180,easing:'cubic-bezier(.22,1,.36,1)'});}
 function mount(config){({api,refresh,toast,getState}=config);menu=document.createElement('div');menu.id='conversation-browser';menu.className='picker-popover conversation-browser';SoftPopovers.register(menu,{trigger:'#conversation-list-toggle',close:restore=>{close();if(restore)$('#conversation-list-toggle')?.focus({preventScroll:true});}});menu.setAttribute('role','dialog');menu.setAttribute('aria-label','管理对话');document.body.append(menu);
  $('#new-conversation').onclick=()=>change('create');$('#conversation-list-toggle').onclick=open;
  menu.addEventListener('input',e=>{if(e.target.id==='conversation-search'){query=e.target.value;rows();}});
  menu.addEventListener('click',async e=>{const b=e.target.closest('button');if(!b)return;try{
   if(b.dataset.session)await change('select',b.dataset.session);
   if(b.dataset.sessionTab){archived=b.dataset.sessionTab==='archived';renaming='';deleting='';menu.querySelectorAll('[data-session-tab]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));rows();}
   if(b.dataset.rename){renaming=b.dataset.rename;rows();const input=menu.querySelector('[data-rename-form] input');input.focus();input.select();}
   if(b.hasAttribute('data-cancel-rename')){const id=renaming;renaming='';rows();menu.querySelector('[data-rename="'+CSS.escape(id)+'"]')?.focus();}
   if(b.dataset.archive&&await change('archive',b.dataset.archive))toast('对话已归档');
   if(b.dataset.delete){if(deleteBusy)return;deleting=b.dataset.delete;renaming='';rows();menu.querySelector('[data-cancel-delete]')?.focus({preventScroll:true});}
   if(b.hasAttribute('data-cancel-delete')){deleting='';rows();}
   if(b.dataset.confirmDelete){if(deleteBusy)return;const id=b.dataset.confirmDelete;deleteBusy=true;rows();try{await api('conversation',{action:'delete',id});clearTimeout(timers.get(id));timers.delete(id);drafts.delete(id);scrolls.delete(id);deleting='';await refresh();toast('对话已删除');}finally{deleteBusy=false;rows();}}
   if(b.dataset.restore){await api('conversation',{action:'restore',id:b.dataset.restore});await refresh();rows();}
  }catch(err){toast(err.message);}});
  menu.addEventListener('submit',async event=>{
   event.preventDefault();
   const form=event.target;
   if(form.getAttribute('aria-busy')==='true')return;
   const id=form.dataset.renameForm,input=form.querySelector('input'),error=form.querySelector('.rename-error');
   const title=input.value.trim();
   if(!title){error.hidden=false;error.textContent='请输入对话名称';input.setAttribute('aria-invalid','true');input.focus();return;}
   error.hidden=true;input.removeAttribute('aria-invalid');form.setAttribute('aria-busy','true');
   for(const field of form.elements)field.disabled=true;
   try{
    await api('conversation',{action:'rename',id,title});
    await refresh();
    if(form.isConnected&&renaming===id){
     renaming='';rows();
     if(menu.matches(':popover-open'))menu.querySelector('[data-rename="'+CSS.escape(id)+'"]')?.focus({preventScroll:true});
    }
   }catch(err){if(form.isConnected){error.hidden=false;error.textContent=err.message;}else toast(err.message);}
   finally{
    form.removeAttribute('aria-busy');for(const field of form.elements)field.disabled=false;
    if(form.isConnected&&menu.matches(':popover-open')&&!error.hidden)input.focus({preventScroll:true});
   }
  });
  menu.addEventListener('toggle',e=>{if(e.newState==='closed')$('#conversation-list-toggle').setAttribute('aria-expanded','false');});
  document.addEventListener('click',e=>{if(e.target.closest('#toggle-chat,[data-page]'))close();});addEventListener('resize',close);
  addEventListener('pagehide',()=>{capture();if(current)persist(current).catch(()=>{});});
 }
 return {mount,sync,change,saveSoon,restoreScroll,recoverDraft,addFilesToDraft,addImageToDraft};
})();

