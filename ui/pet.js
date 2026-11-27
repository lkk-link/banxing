let state=null,refreshTimer,expanded=false,gesture=null,presentedId=null,attentionId=null,refreshSerial=0,currentConversation='';const q=s=>document.querySelector(s);
const drafts=new Map(),draftTimers=new Map(),draftWrites=new Map();
async function api(action,p={}){const r=await window.companion.request(action,p);if(!r.ok)throw Error(r.error);return r.data;}
function currentDraft(){return drafts.get(currentConversation);}
function saveDraft(id=currentConversation){
 clearTimeout(draftTimers.get(id));draftTimers.delete(id);const draft=drafts.get(id);if(!draft)return Promise.resolve();
 const snapshot=JSON.parse(JSON.stringify(draft));const job=(draftWrites.get(id)||Promise.resolve()).catch(()=>{}).then(()=>api('petDraft',{conversationId:id,draft:snapshot}));draftWrites.set(id,job);
 return job.finally(()=>{if(draftWrites.get(id)===job)draftWrites.delete(id);});
}
function saveSoon(){const id=currentConversation;if(!id)return;clearTimeout(draftTimers.get(id));draftTimers.set(id,setTimeout(()=>saveDraft(id).catch(fail),250));}
function syncComposer(){
 const draft=currentDraft();q('#send').disabled=!draft||draft.pending!==null||!draft.text.trim()||draft.failed.length>=5;
 q('#send').setAttribute('aria-label',draft?.pending!==null&&draft?'正在发送':state?.busy?'补充要求':'发送消息');
 q('#send').classList.toggle('sending',!!draft&&draft.pending!==null);
 const recovery=q('#pet-recovery');recovery.hidden=!draft?.failed.length;
 if(draft?.failed.length){recovery.querySelector('span').textContent='发送未确认'+(draft.failed.length>1?' · '+draft.failed.length+' 条':'');recovery.title=draft.failed[0].error;}
}
async function refresh(){
 const serial=++refreshSerial,snapshot=await api('petSnapshot');if(serial!==refreshSerial)return;state=snapshot;
 const id=state.conversationId;
 if(!drafts.has(id)){
  const draft=state.draft||{text:'',failed:[],pending:null};draft.failed??=[];draft.pending??=null;
  // An app/window restart cannot prove whether an in-flight request reached the model.
  if(draft.pending!==null){draft.failed.push({text:draft.pending,error:'上次发送未确认，请先查看对话，再决定是否重发。'});draft.pending=null;}
  drafts.set(id,draft);saveDraft(id).catch(fail);
 }
 if(currentConversation!==id){currentConversation=id;q('textarea').value=currentDraft().text;q('#error').textContent='';}
 expanded=state.expanded;q('#bubble').hidden=!expanded;document.body.classList.toggle('dark',state.appearance.theme==='dark'||state.appearance.theme==='system'&&matchMedia('(prefers-color-scheme:dark)').matches);document.documentElement.style.setProperty('--accent',state.appearance.accent);q('#title').textContent=state.message?.title||'我在这里。';q('#body').textContent=state.message?.body||'新安排、新进展，或者想聊的事情，都可以告诉我。';const last=state.messages.filter(m=>m.role==='assistant'&&m.text&&m.meta?.proactiveId!==state.message?.id).at(-1);q('#recent').textContent=last?'最近的回复\n'+last.text.slice(-1600):'';q('#send').hidden=false;q('#stop').hidden=!state.busy;q('#activity').hidden=!state.busy;q('#activity').textContent=state.activity||'正在准备当前对话';if(!state.settings.voiceEnabled&&'speechSynthesis' in window)speechSynthesis.cancel();q('#speak').hidden=!state.settings.voiceEnabled||!('speechSynthesis' in window);syncComposer();acknowledgePresentation();
}
function acknowledgePresentation(){const id=state?.message?.id;if(!expanded||!id||document.hidden)return;if(attentionId!==id){attentionId=id;q('#bubble').classList.remove('arriving');q('#pet').classList.remove('hopping');void q('#bubble').offsetWidth;q('#bubble').classList.add('arriving');q('#pet').classList.add('hopping');}if(presentedId===id)return;requestAnimationFrame(()=>requestAnimationFrame(()=>{if(!expanded||state?.message?.id!==id||document.hidden)return;api('petPresented',{id}).then(ok=>{if(ok)presentedId=id;}).catch(fail);}));}
addEventListener('visibilitychange',()=>{if(!document.hidden)refresh().catch(fail);});
function fail(e){q('#error').textContent=e.message;}
q('#pet').onclick=ev=>{if(ev.detail!==0){ev.preventDefault();return;}api('petToggle').then(refresh).catch(fail);};q('#collapse').onclick=()=>api('petToggle').then(refresh).catch(fail);q('#snooze').onclick=()=>api('petSnooze').then(refresh).catch(fail);q('#open').onclick=()=>api('petOpen',{page:'today'}).catch(fail);q('#conversation').onclick=()=>saveDraft().then(()=>api('petConversation')).catch(fail);q('#news').onclick=()=>api('petOpen',{page:'learning'}).catch(fail);
q('#pet-chat').onsubmit=async ev=>{
 ev.preventDefault();const id=currentConversation,draft=currentDraft(),text=draft?.text.trim();if(!text||q('#send').disabled)return;
 draft.pending=draft.text;draft.text='';q('textarea').value='';q('#error').textContent='';syncComposer();
 try{await saveDraft(id);await api('chat',{text,conversationId:id});}
 catch(e){draft.failed.push({text:draft.pending,error:String(e.message).slice(0,500)});if(currentConversation===id)fail(Error('这条消息尚未确认发送，内容已保留。请先查看对话再重发。'));}
 finally{draft.pending=null;if(currentConversation===id)syncComposer();await saveDraft(id).catch(fail);await refresh().catch(fail);}
};
q('textarea').addEventListener('input',()=>{const draft=currentDraft();if(draft){draft.text=q('textarea').value;saveSoon();syncComposer();}});
q('#recover-send').onclick=()=>{const draft=currentDraft();if(!draft?.failed.length)return;if(draft.text.trim()){fail(Error('输入框中还有草稿，请先处理它；未确认的内容已保留。'));return;}draft.text=draft.failed.shift().text;q('textarea').value=draft.text;q('#error').textContent='';syncComposer();saveDraft().catch(fail);q('textarea').focus();};
q('#discard-send').onclick=()=>{const draft=currentDraft();if(!draft?.failed.length)return;draft.failed.shift();q('#error').textContent='';syncComposer();saveDraft().catch(fail);};
addEventListener('pagehide',()=>{if(currentConversation)saveDraft().catch(()=>{});});
q('textarea').onkeydown=ev=>{if(ev.key==='Enter'&&!ev.shiftKey&&!ev.isComposing&&ev.keyCode!==229){ev.preventDefault();q('#pet-chat').requestSubmit();}};q('#stop').onclick=()=>api('stop',{conversationId:state?.conversationId}).then(refresh).catch(fail);
q('#speak').onclick=()=>{if(!state.settings.voiceEnabled)return;speechSynthesis.cancel();const utterance=new SpeechSynthesisUtterance(q('#title').textContent+'。'+q('#body').textContent);utterance.lang='zh-CN';utterance.onerror=()=>fail(Error('系统朗读不可用，请检查 Windows 语音包'));speechSynthesis.speak(utterance);};
window.companion.subscribe(({type,payload})=>{if(type==='petSize'){expanded=payload;q('#bubble').hidden=!expanded;if(!expanded&&'speechSynthesis' in window)speechSynthesis.cancel();if(expanded)refresh().catch(fail);}if(type==='petHop'){q('#pet').classList.remove('hopping');void q('#pet').offsetWidth;q('#pet').classList.add('hopping');return;}if(type==='delta'){if(payload.conversationId&&payload.conversationId!==state?.conversationId)return;q('#recent').textContent=payload.text.slice(-1600);return;}if(['changed','agent','pet'].includes(type)){clearTimeout(refreshTimer);refreshTimer=setTimeout(()=>refresh().catch(fail),80);}});refresh().catch(fail);

const pet=q('#pet'),reduced=matchMedia('(prefers-reduced-motion:reduce)');
pet.addEventListener('pointerdown',event=>{if(event.button!==0||gesture)return;gesture={id:event.pointerId};pet.setPointerCapture(event.pointerId);pet.classList.remove('hopping');pet.classList.add('held');api('petDrag',{phase:'start'}).catch(fail);});
function endGesture(event){if(!gesture)return;if(event?.pointerId!==undefined&&event.pointerId!==gesture.id)return;gesture=null;pet.classList.remove('held');const cancelled=event?.type!=='pointerup';api('petDrag',{phase:'end',cancelled}).then(result=>{if(!cancelled&&!result.moved)return api('petToggle').then(refresh);}).catch(fail);}
pet.addEventListener('pointerup',endGesture);pet.addEventListener('pointercancel',endGesture);pet.addEventListener('lostpointercapture',endGesture);addEventListener('blur',endGesture);
pet.addEventListener('pointerenter',()=>api('petPause',{reason:'hover',paused:true}).catch(fail));pet.addEventListener('pointerleave',()=>api('petPause',{reason:'hover',paused:false}).catch(fail));
pet.addEventListener('contextmenu',event=>{event.preventDefault();endGesture();api('petMenu').catch(fail);});
pet.addEventListener('animationend',event=>{if(event.animationName==='pet-hop')pet.classList.remove('hopping');});
const syncMotion=()=>api('petPause',{reason:'reduced',paused:reduced.matches}).catch(fail);reduced.addEventListener('change',syncMotion);syncMotion();

q('textarea').addEventListener('focus',()=>api('petPause',{reason:'chat',paused:true}).catch(fail));q('textarea').addEventListener('blur',()=>{saveDraft().catch(fail);api('petPause',{reason:'chat',paused:false}).catch(fail);});
