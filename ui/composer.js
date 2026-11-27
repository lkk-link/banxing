/* Composer state is separate from rendering, so streaming never erases a draft. */
window.Composer=(()=>{
 const e=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 let getState,getViewContext,api,refresh,toast,menu,kind='',editId='',previousDraft='',previousImages=[],previousFiles=[],sending=false,serial=0;
 let lastBusy=null,actionAnimation=null;
 const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
 reducedMotion.addEventListener('change',()=>{if(reducedMotion.matches)actionAnimation?.cancel();});
 const $=s=>document.querySelector(s),number=n=>Number.isFinite(n)?n.toLocaleString('zh-CN'):'尚未返回';
 function capture(){return {text:$('#chat-input').value,images:ChatImages.get(),files:ChatFiles.get(),editId,previousDraft,previousImages,previousFiles};}
 function restore(d={}){++serial;sending=false;editId=d.editId||'';previousDraft=d.previousDraft||'';previousImages=d.previousImages||[];previousFiles=d.previousFiles||[];$('#chat-input').value=d.text||'';ChatImages.set(d.images||[]);ChatFiles.set(d.files||[]);close();resize();}
 function resize(){const t=$('#chat-input');t.style.height='auto';t.style.height=Math.min(t.scrollHeight,160)+'px';}
 function syncAction(busy){
  const send=$('#send-chat'),stop=$('#stop-chat'),next=busy?stop:send,previous=busy?send:stop;
  const transferFocus=previous===document.activeElement;
  send.hidden=false;stop.hidden=!busy;send.title=busy?'补充要求':'发送消息';$('#chat-input').placeholder=busy?'可以继续补充要求…':'说说你的安排，或需要调整的事';
  if(lastBusy!==null&&lastBusy!==busy){
   actionAnimation?.cancel();
   if(transferFocus)(next.disabled?$('#chat-input'):next).focus({preventScroll:true});
  }
  lastBusy=busy;
 }
 function sync(){const s=getState();if(!s)return;const busy=s.agent.busy||sending;
  $('#send-chat').disabled=sending||(ChatImages.busy()||ChatFiles.busy())||(!$('#chat-input').value.trim()&&!ChatImages.get().length&&!ChatFiles.get().length);$('#send-chat').setAttribute('aria-label',editId?'保存编辑并重发':s.agent.busy?'补充要求':'发送消息');syncAction(busy);
  $('#composer-context').innerHTML='<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 3v7h7a7 7 0 1 1-7-7Z"/><path d="M13 3.7A7 7 0 0 1 16.3 7"/></svg><span class="tool-label">上下文</span>';$('#composer-edit').hidden=!editId;
  $('#chat-suggestions').hidden=busy||!!editId||s.messages.some(m=>m.role==='user');
  $('#composer-error').textContent=s.agent.error||'';$('#composer-error').hidden=!s.agent.error;
 }
 function close(){if(menu.matches(':popover-open'))menu.hidePopover();kind='';document.querySelectorAll('[data-composer-menu]').forEach(b=>b.setAttribute('aria-expanded','false'));}
 function menuContent(){const s=getState();
  const c=s.context||{},u=s.agent.usage,last=u?.last;
  return `<h3>对话上下文</h3><p>每次带入当前事务、有效个人记忆和最近对话；更早的相关内容可按需检索。</p><div class="context-facts"><div>最近对话<strong>${c.historyCount||0} / ${c.historyLimit||16} 条</strong></div><div>目标 · 行动<strong>${s.goals.length} · ${s.tasks.length}</strong></div><div>日程 · 已确认档案<strong>${s.events.length} · ${s.profile.length+(s.memory||[]).filter(m=>m.status==='confirmed').length}</strong></div></div><h4>${s.agent.busy?'本轮服务用量':'上一轮服务用量'}</h4>${u?`<div class="context-facts"><div>输入 Tokens<strong>${number(last?.inputTokens)}</strong></div><div>输出 Tokens<strong>${number(last?.outputTokens)}</strong></div><div>模型窗口上限<strong>${number(u.modelContextWindow)}</strong></div></div><p>服务实际返回 · ${e(u.model||'账号默认模型')}。不是下一条消息的占用预测。</p>`:'<p>尚未收到用量，不显示估算的百分比。</p>'}<button type="button" class="button secondary" data-reset-context ${s.agent.busy?'disabled':''}>重置当前上下文</button><p>不再引用之前的聊天，历史和事务记录仍保留。普通聊天图片最多回带最近 4 张；保存到关于我的图片可在询问地图时再次引用。</p>`;
 }
 function position(){const b=document.querySelector(`[data-composer-menu="${kind}"]`);if(!b)return;const r=b.getBoundingClientRect(),w=Math.min(326,innerWidth-24);menu.style.width=w+'px';menu.style.left=Math.max(12,Math.min(r.left,innerWidth-w-12))+'px';const above=r.top-20,below=innerHeight-r.bottom-20;menu.style.maxHeight=Math.max(80,Math.min(520,Math.max(above,below)))+'px';if(above>=below){menu.style.top='auto';menu.style.bottom=(innerHeight-r.top+8)+'px';}else{menu.style.bottom='auto';menu.style.top=(r.bottom+8)+'px';}}
 function open(which){if(which!=='context')return;if(kind===which){close();return;}close();ModelPicker.close(false);kind=which;menu.setAttribute('aria-label',{skills:'技能',context:'对话上下文'}[kind]);menu.innerHTML=menuContent();position();menu.showPopover();document.querySelector(`[data-composer-menu="${kind}"]`)?.setAttribute('aria-expanded','true');(menu.querySelector('button:not(:disabled)')||menu).focus({preventScroll:true});}
 function edit(id){const s=getState(),m=s.messages.find(x=>x.id===id);if(s.agent.busy||sending||(ChatImages.busy()||ChatFiles.busy())){toast('先停止当前回复并等图片读取完成，再编辑消息');return;}if(!m||m.role!=='user'||m.meta?.supersededBy)return;if(!editId){previousDraft=$('#chat-input').value;previousImages=ChatImages.get();previousFiles=ChatFiles.get();}editId=id;ChatImages.set(m.meta?.attachments||[]);ChatFiles.set(m.meta?.files||[]);$('#chat-input').value=m.text;close();resize();sync();ChatSessions.saveSoon();$('#chat-input').focus();}
 function cancelEdit(){if((ChatImages.busy()||ChatFiles.busy())){toast('请等图片读取完成');return;}editId='';ChatImages.set(previousImages);previousImages=[];ChatFiles.set(previousFiles);previousFiles=[];$('#chat-input').value=previousDraft;previousDraft='';resize();sync();ChatSessions.saveSoon();}
 async function submit(ev){ev.preventDefault();const s=getState(),text=$('#chat-input').value.trim();if((!text&&!ChatImages.get().length&&!ChatFiles.get().length)||sending||(ChatImages.busy()||ChatFiles.busy()))return;if(!s.agent.loggedIn){toast('请先在设置的“账号与模型”中连接账号');return;}const conversationId=s.conversation.id,request=++serial,edited=editId,images=ChatImages.get(),files=ChatFiles.get(),startedAt=Date.now(),beforeEdit={previousDraft,previousImages,previousFiles};editId='';previousDraft='';previousImages=[];previousFiles=[];ChatImages.clear();ChatFiles.clear();$('#chat-input').value='';sending=true;close();resize();sync();ChatSessions.saveSoon();try{await api('chat',{conversationId,text,editId:edited,attachmentIds:images.map(a=>a.id),fileIds:files.map(f=>f.id),viewContext:getViewContext?.()});}catch(err){await refresh();if(request===serial&&!$('#chat-input').value&&!ChatImages.get().length&&!ChatFiles.get().length){ChatImages.set(images);ChatFiles.set(files);$('#chat-input').value=text;const last=getState().messages.filter(m=>m.role==='user'&&!m.meta?.supersededBy).at(-1);editId=last&&last.text===text&&new Date(last.createdAt).getTime()>=startedAt?last.id:edited;if(edited){previousDraft=beforeEdit.previousDraft;previousImages=beforeEdit.previousImages;previousFiles=beforeEdit.previousFiles;}resize();ChatSessions.saveSoon();}else if(getState().conversation.id!==conversationId){ChatSessions.recoverDraft(conversationId,{text,images,files,editId:edited,...beforeEdit});}toast(err.message);}finally{if(request===serial)sending=false;await refresh();sync();}}
 async function stop(){++serial;sending=false;$('#stop-chat').disabled=true;try{await api('stop',{conversationId:getState().conversation.id});await refresh();}catch(err){toast(err.message);}finally{$('#stop-chat').disabled=false;sync();}}
 function mount(config){({getState,getViewContext,api,refresh,toast}=config);menu=document.createElement('div');menu.id='composer-menu';menu.className='picker-popover composer-menu';menu.setAttribute('popover','auto');menu.tabIndex=-1;menu.setAttribute('role','dialog');document.body.append(menu);
  ChatImages.mount({api,toast,getState,onChange:()=>{sync();window.ChatSessions?.saveSoon();}});
  ChatFiles.mount({api,toast,refresh,getState,onChange:()=>{sync();window.ChatSessions?.saveSoon();}});
  $('#chat-form').onsubmit=submit;$('#stop-chat').onclick=stop;$('#cancel-message-edit').onclick=cancelEdit;
  $('#chat-input').addEventListener('input',()=>{resize();sync();ChatSessions.saveSoon();});$('#chat-input').onkeydown=ev=>{if(ev.isComposing)return;if(ev.key==='Enter'&&!ev.shiftKey){ev.preventDefault();$('#chat-form').requestSubmit();}if(ev.key==='Escape'&&editId){ev.preventDefault();cancelEdit();}};
  document.addEventListener('click',async ev=>{const b=ev.target.closest('button');if(!b)return;try{if(b.dataset.composerMenu)open(b.dataset.composerMenu);if(b.dataset.editMessage)edit(b.dataset.editMessage);if(b.hasAttribute('data-reset-context')){await api('resetContext',{conversationId:getState().conversation.id});close();await refresh();toast('当前上下文已重置，历史记录仍保留');}if(b.dataset.picker||b.dataset.page||b.id==='toggle-chat')close();if(b.dataset.prompt){resize();sync();ChatSessions.saveSoon();}}catch(err){b.disabled=false;toast(err.message);}});
  $('#chat-messages').addEventListener('dblclick',ev=>{const m=ev.target.closest('.message.user');if(m)edit(m.dataset.message);});
  menu.addEventListener('keydown',ev=>{if(ev.key==='Escape'){ev.preventDefault();ev.stopPropagation();const old=kind;close();document.querySelector(`[data-composer-menu="${old}"]`)?.focus();}if(['ArrowDown','ArrowUp','Home','End'].includes(ev.key)){const items=[...menu.querySelectorAll('button:not(:disabled)')];if(!items.length)return;ev.preventDefault();const i=items.indexOf(document.activeElement);items[ev.key==='Home'?0:ev.key==='End'?items.length-1:(i+(ev.key==='ArrowDown'?1:-1)+items.length)%items.length].focus();}});
  menu.addEventListener('toggle',ev=>{if(ev.newState==='closed'&&!menu.matches(':popover-open')){kind='';document.querySelectorAll('[data-composer-menu]').forEach(b=>b.setAttribute('aria-expanded','false'));}});addEventListener('resize',close);
 }
 return {mount,sync,edit,close,resize,capture,restore};
})();
