const $=s=>document.querySelector(s);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pad=n=>String(n).padStart(2,'0');
const day=(d=new Date())=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const stamp=(d=new Date())=>`${day(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
const formatDate=s=>s?String(s).replace('T',' '):'尚未设定';
const shortTime=s=>s?s.slice(11,16):'';
let settingsTab='general';
let state=null,page='today',filter='全部',weekOffset=0,editing=null,toastTimer,refreshTimer;
const ALL_NAV=[['today','日程','<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 2v6M17 2v6M3 11h18M7 15h3M14 15h3"/>'],['learning','新知','<path d="M12 3v18M3 5c3-2 6-2 9 0 3-2 6-2 9 0v14c-3-2-6-2-9 0-3-2-6-2-9 0Z"/>'],['goals','目标与计划','<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>'],['calendar','我的日历','<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 2v6M17 2v6M3 11h18M7 15h3M14 15h3"/>'],['profile','关于我','<circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/>'],['history','变更记录','<path d="M3 10a9 9 0 1 1 1 7M3 3v7h7M12 7v6l4 2"/>'],['settings','设置','<path d="M5 4v16M12 4v16M19 4v16"/><circle cx="5" cy="9" r="2" fill="currentColor"/><circle cx="12" cy="16" r="2" fill="currentColor"/><circle cx="19" cy="8" r="2" fill="currentColor"/>']];
const NAV=['today','goals','learning','profile','settings'].map(id=>ALL_NAV.find(n=>n[0]===id));
$('#nav').innerHTML=NAV.map(([id,label,svg])=>`<button class="nav-btn" title="${label}" aria-label="${label}" data-page="${id}"><svg viewBox="0 0 24 24" aria-hidden="true">${svg}</svg><span>${label}</span></button>`).join('');
$('#nav').insertAdjacentHTML('afterbegin','<button type="button" class="nav-btn" title="对话" aria-label="对话" data-open-chat-mode><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-6 3V6a2 2 0 0 1 2-2Z"/></svg><span>对话</span></button>');
$('#date-label').textContent=new Date().toLocaleDateString('zh-CN',{month:'long',day:'numeric',weekday:'long'});
async function api(action,p={}){const r=await window.companion.request(action,p);if(!r.ok)throw new Error(r.error);return r.data;}
function toast(message){$('#toast').textContent=message;$('#toast').classList.add('visible');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').classList.remove('visible'),4500);}
let refreshSerial=0;async function refresh(){const serial=++refreshSerial;const next=await api('snapshot');if(serial!==refreshSerial)return;state=next;render();}
function queueRefresh(){clearTimeout(refreshTimer);refreshTimer=setTimeout(()=>refresh().catch(e=>toast(e.message)),70);}
function heading(title,sub,action=''){return `<div class="page-heading"><div><h1>${title}</h1></div>${action}</div>`;}
function empty(title,description,button=''){return `<div class="empty"><strong>${title}</strong><p>${description}</p>${button}</div>`;}
function addButton(kind,label='添加',extra=''){return `<button class="button primary" data-add="${kind}" ${extra}>${label}</button>`;}
function tag(category){return `<span class="tag ${category==='项目'?'project':category==='生活'?'life':''}">${esc(category)}</span>`;}
function taskRows(tasks){return tasks.map(t=>`<div class="task-row ${t.status==='done'?'done':''}"><button class="check" data-check="${t.id}" aria-label="${t.status==='done'?'标为未完成':'完成'} ${esc(t.title)}">${t.status==='done'?'✓':''}</button><div class="task-body" data-edit="tasks" data-id="${t.id}"><strong>${esc(t.title)}</strong><div class="task-meta">${tag(t.category)}${t.goalId?`<span>↳ ${esc(state.goals.find(g=>g.id===t.goalId)?.title||'已归档目标')}</span>`:''}<span>${t.duration} 分钟</span>${t.due?`<span>截止 ${esc(formatDate(t.due))}</span>`:'<span>未设截止</span>'}${t.scheduled?`<span>安排 ${esc(formatDate(t.scheduled))}</span>`:''}</div></div>${t.priority==='高'?'<span class="tag high">优先</span>':''}</div>`).join('');}
function eventOccurrences(from,to){const out=[];for(const e of state.events){if(!e.recurring){if(new Date(e.end)>from&&new Date(e.start)<to)out.push({...e,kind:'events'});continue;}const d=new Date(from);d.setHours(0,0,0,0);while(d<to){const ymd=day(d);if(d.getDay()===e.weekday&&(!e.startDate||ymd>=e.startDate)&&(!e.endDate||ymd<=e.endDate))out.push({...e,kind:'events',start:ymd+'T'+e.startTime,end:ymd+'T'+e.endTime});d.setDate(d.getDate()+1);}}return out.sort((a,b)=>a.start.localeCompare(b.start));}
function todayPage(){const {from,to}=DayPlan.range();return Hub.home(state,DayPlan.page(state,eventOccurrences(from,to),from,to));}
function goalsPage(){return Hub.reviews(state)+PlanningUI.goals(state,filter);}
function calendarPage(){const start=new Date();start.setHours(0,0,0,0);start.setDate(start.getDate()-(start.getDay()+6)%7+weekOffset*7);const end=new Date(start);end.setDate(end.getDate()+7);const blocks=eventOccurrences(start,end);for(const block of PlanningUI.blocks(state)){if(new Date(block.start)<end&&new Date(block.end)>start)blocks.push(block);}blocks.sort((a,b)=>a.start.localeCompare(b.start));const last=new Date(end);last.setDate(last.getDate()-1);return heading('我的日历','课程、约定和目标行动，放在同一个时间框架里。',addButton('events','添加日程'))+`<div class="calendar-toolbar"><strong>${start.getMonth()+1} 月 ${start.getDate()} 日 — ${last.getMonth()+1} 月 ${last.getDate()} 日</strong><button class="button secondary small" data-week="-1" aria-label="上一周">‹</button><button class="button secondary small" data-week="0">本周</button><button class="button secondary small" data-week="1" aria-label="下一周">›</button></div><div class="week-grid">${Array.from({length:7},(_,i)=>{const d=new Date(start);d.setDate(d.getDate()+i);const items=blocks.filter(b=>b.start.slice(0,10)===day(d));return `<div class="day-col ${day(d)===day()?'today':''}"><div class="day-head">${['周一','周二','周三','周四','周五','周六','周日'][i]}<b>${d.getDate()}</b></div>${items.map(b=>`<button class="calendar-block ${b.kind==='tasks'?'task':''} ${b.status==='done'?'done':''}" data-edit="${b.kind}" data-id="${b.id}"><small>${shortTime(b.start)}–${shortTime(b.end)}</small><strong>${esc(b.title)}</strong></button>`).join('')||'<div class="day-empty">—</div>'}</div>`;}).join('')}</div><p class="page-note">点击安排即可编辑。固定课程按每周重复展示；为行动设置“安排时间”后，它也会出现在日历里。</p><div class="section-title"><h2>固定课程与日程</h2><span class="meta">${state.events.length} 项记录</span></div><div class="panel">${state.events.map(e=>`<div class="event-row" data-edit="events" data-id="${e.id}"><div class="event-time">${e.recurring?['周日','周一','周二','周三','周四','周五','周六'][e.weekday]:esc(e.start.slice(5,10))}</div><div class="event-info"><strong>${esc(e.title)}</strong><span>${e.recurring?`${e.startTime}–${e.endTime} · 每周重复`:`${formatDate(e.start)} 至 ${formatDate(e.end)}`}${e.location?' · '+esc(e.location):''}</span></div><span class="tag">${e.recurring?'课程':'日程'}</span></div>`).join('')||empty('你的时间框架还没有录入','先录入一门每周固定的课程，或本周的一次约定。')}</div>`;}
function profilePage(){return Hub.memory(state);}
const historyLabels={
 title:'名称',category:'领域',location:'地点',due:'截止日期',scheduled:'安排时间',status:'状态',priority:'优先级',
 description:'说明',success:'完成标准',duration:'预计用时',start:'开始',end:'结束',content:'内容',archived:'归档',
 notes:'备注',goalId:'关联目标',recurring:'重复方式',startTime:'开始时间',endTime:'结束时间',weekday:'星期',
 startDate:'重复开始日期',endDate:'重复结束日期'
};
function historyValue(key,value){
 if(key==='goalId'){
  if(!value)return '独立行动';
  return state.goals.find(goal=>goal.id===value)?.title||state.history.find(log=>log.kind==='goals'&&log.entityId===value)?.after?.title||'历史目标';
 }
 if(value==null||value==='')return '未设置';
 if(key==='status')return ({active:'进行中',paused:'暂停',completed:'已完成',todo:'待开始',doing:'进行中',done:'已完成'})[value]||value;
 if(key==='weekday')return ['周日','周一','周二','周三','周四','周五','周六'][value];
 if(key==='recurring')return value?'每周重复':'仅此一次';
 if(key==='archived')return value?'已归档':'未归档';
 if(key==='duration')return value+' 分钟';
 return String(value).replace(/^(\d{4}-\d\d-\d\d)T(?=\d\d:)/,'$1 ');
}
function historyPage(){
 const back='<button type="button" class="button secondary small" data-settings-tab="data">返回数据与隐私</button>';
 const title=heading('变更记录','',back);
 if(!state.history.length)return title+empty('还没有变更记录','添加或修改安排后，可以在这里查看。');
 const rows=state.history.map(entry=>{
  const {before,after}=entry;
  const name=after?.title||before?.title||'记录';
  const differences=Object.keys(historyLabels)
   .filter(key=>before&&before[key]!==after?.[key])
   .map(key=>historyLabels[key]+'：'+historyValue(key,before[key])+' → '+historyValue(key,after?.[key]));
  const current=state[entry.kind]?.find(record=>record.id===entry.entityId);
  const newer=current&&current.version!==after?.version;
  const reason=entry.undone?'已撤销':newer?'已有后续修改':'';
  const changes=differences.length?'<div class="history-changes">'+esc(differences.join('\n'))+'</div>':'';
  const date=new Date(entry.createdAt).toLocaleString('zh-CN');
  const who=entry.actor==='agent'?'搭档':'你';
  const action=reason?'<span class="history-state">'+reason+'</span>':'<button type="button" class="text-button" data-undo="'+esc(entry.id)+'" aria-label="'+esc('撤销对“'+name+'”的这次修改')+'">撤销</button>';
  return '<div class="history-row" data-history-id="'+esc(entry.id)+'"><div class="history-text"><strong>'+esc(name)+'</strong><p>'+esc(before?entry.reason||'修改记录':'新增记录')+' · '+who+'</p>'+changes+'<small>'+esc(date)+'</small></div>'+action+'</div>';
 }).join('');
 return title+'<div class="panel">'+rows+'</div>';
}
function toggle(key,label,sub){return `<label class="setting-row setting-switch"><span class="setting-label"><strong>${label}</strong>${sub?`<small>${sub}</small>`:''}</span><input class="toggle" type="checkbox" aria-label="${label}" data-setting="${key}" ${state.settings[key]?'checked':''}></label>`;}
function settingsPage(){const a=state.agent,s=state.settings;const tabs=[['general','通用'],['companion','提醒与陪伴'],['account','账号与模型'],['data','数据与隐私']];
 const navigation=`<div class="settings-tabs" role="tablist" aria-label="设置分类">${tabs.map(([id,label])=>`<button type="button" role="tab" id="settings-tab-${id}" aria-controls="settings-content" aria-selected="${settingsTab===id}" tabindex="${settingsTab===id?'0':'-1'}" data-settings-tab="${id}">${label}</button>`).join('')}</div>`;
 const general=()=>Preferences.panel(s)+`<section class="panel settings-section"><h2>启动与关闭</h2>${toggle('closeToTray','关闭后留在托盘','关闭窗口后继续运行，可从系统托盘退出。')}${toggle('startup','登录 Windows 后启动','')}${s.startup&&!state.startupStatus?.enabled&&!state.startupStatus?.testing?'<div class="setting-row"><span>开机启动尚未生效</span><button class="button secondary small" id="repair-startup">修复</button></div>':''}</section>`;
 const companion=()=>`<section class="panel settings-section"><h2>提醒</h2>${toggle('backgroundEnabled','主动跟进','检查临近截止的行动与时间冲突。')}${s.backgroundEnabled?`<div class="dependent-settings">${toggle('notifications','桌面通知','同时受 Windows 通知权限和勿扰设置影响。')}<label class="setting-row setting-switch"><span class="setting-label"><strong>限制提醒时段</strong></span><input type="checkbox" class="toggle" aria-label="限制提醒时段" data-companion-setting="quietEnabled" ${state.companion?.settings?.quietEnabled?'checked':''}></label>${state.companion?.settings?.quietEnabled?`<div class="setting-row"><strong>允许提醒</strong><div class="inline"><input type="time" class="setting-input" aria-label="提醒开始时间" data-setting="quietStart" value="${s.quietStart}"><span aria-hidden="true">—</span><input type="time" class="setting-input" aria-label="提醒结束时间" data-setting="quietEnd" value="${s.quietEnd}"></div></div>`:''}<details class="settings-details" data-disclosure="review"><summary>检查与分析选项</summary>${toggle('aiReview','有新情况时调用模型分析','需要账号连接，使用模型额度；此项只生成建议。')}<div class="setting-row"><strong>检查间隔</strong><select class="setting-input" data-setting="intervalMinutes" aria-label="检查间隔">${[15,30,60,120,240,480].map(n=>`<option value="${n}" ${s.intervalMinutes===n?'selected':''}>每 ${n<60?n+' 分钟':n/60+' 小时'}</option>`).join('')}</select></div></details></div>`:''}<div class="setting-row"><small>上次检查：${state.lastCheck?new Date(state.lastCheck).toLocaleString('zh-CN'):'尚未检查'}</small><button id="check-now" class="button secondary small">立即检查</button></div></section>`+Hub.settings(state);
 const account=()=>`<section class="panel settings-section connection-settings"><h2>账号连接</h2><div class="account-box"><div class="account-text"><strong>${a.loggedIn?'账号已连接':a.connected?'等待登录':'尚未连接账号'}</strong><p>${a.loggedIn?'可以通过对话整理目标与安排。':'本地日程、目标和资料管理仍可使用。'}</p></div><div class="account-actions"><button class="button primary small" id="login-account">${a.loggedIn?'刷新状态':'连接账号'}</button>${a.loggedIn?'<button class="text-button" id="logout-account">退出登录</button>':a.connected?'<button class="text-button" id="cancel-login">取消登录</button>':''}</div></div><p>对话使用本机 Codex 服务，登录在官方浏览器页面完成。</p>${a.error?`<div class="error-box" role="alert"><strong>连接暂不可用</strong><p>${esc(a.error)}</p><span>检查网络与本机 Codex 后重试；已有记录仍保存在本机。</span></div>`:''}<div class="setting-row"><div><strong>默认对话模型</strong></div><select class="setting-input" data-setting="model" aria-label="对话模型" ${!a.loggedIn?'disabled':''}><option value="">账号默认</option>${a.models.map(m=>`<option value="${esc(m.model||m.id)}" ${s.model===(m.model||m.id)?'selected':''}>${esc(m.displayName||m.model||m.id)}</option>`).join('')}</select></div></section><section class="panel settings-section"><h2>哪些内容会发送给模型</h2><p>发送消息或运行模型分析时，会把当前对话、目标、行动、日程、个人档案及有效记忆提供给所连接的模型服务。你选择的图片与资料也可能参与处理。</p><p>未连接账号时，你仍可在本机管理日程和目标。</p><button type="button" class="text-button" data-settings-tab="data">查看数据与隐私</button></section>`;
 const data=()=>`<section class="panel settings-section"><h2>本地数据</h2><p>日程、目标、资料和对话保存在这台电脑上。云端模型处理范围见“账号与模型”。</p><div class="setting-row"><div><strong>导出数据</strong><small>导出可读的 JSON 记录，不含附件原件与登录凭据；当前不支持从此文件恢复应用。</small></div><button class="button secondary small" id="export-data">导出数据</button></div><div class="setting-row"><div><strong>查看数据目录</strong><small>完整备份需在退出伴行后复制整个数据目录。目录内包含登录状态，请妥善保管。</small></div><button class="button secondary small" id="open-data">打开文件夹</button></div></section><section class="panel settings-section"><h2>资料与修改记录</h2><div class="setting-row"><div><strong>管理个人资料</strong><small>查看和修正伴行安排日程时参考的信息。</small></div><button class="button secondary small" data-page="profile">关于我</button></div><div class="setting-row"><div><strong>修改历史</strong><small>查看目标、行动和日程的修改；无后续冲突时可以撤销。</small></div><button class="button secondary small" data-page="history">查看记录</button></div></section><p class="app-version">伴行 ${esc(state.version)} · Windows 桌面版</p>`;
 return heading('设置','管理外观、提醒和数据。')+navigation+`<div id="settings-content" role="tabpanel" aria-labelledby="settings-tab-${settingsTab}">${({general,companion,account,data})[settingsTab]()}</div>`;}
function captureFocus(root){
 const node=document.activeElement;if(!root.contains(node))return null;
 const key=['data-setting','data-companion-setting'].find(key=>node.hasAttribute(key));
 if(!node.id&&!key)return null;
 return {id:node.id,key,value:key?node.getAttribute(key):null,start:node.selectionStart,end:node.selectionEnd,direction:node.selectionDirection,scrollTop:node.scrollTop,scrollLeft:node.scrollLeft};
}
function restoreFocus(root,snapshot){
 if(!snapshot)return;
 const node=snapshot.id?document.getElementById(snapshot.id):[...root.querySelectorAll('input,select,textarea')].find(node=>node.getAttribute(snapshot.key)===snapshot.value);
 if(!node||!root.contains(node)||node.disabled||!node.getClientRects().length||node.closest('[hidden],[inert]'))return;
 node.focus({preventScroll:true});
 if(Number.isInteger(snapshot.start)&&node.setSelectionRange)try{node.setSelectionRange(snapshot.start,snapshot.end,snapshot.direction);}catch{}
 node.scrollTop=snapshot.scrollTop;node.scrollLeft=snapshot.scrollLeft;
}
let displayedPage=null;
function render(){
 if(!state)return;
 SegmentedMotion.beforeRender();
 HomeMotion.beforeRender();
 ChatSessions.sync(state);
 const main=$('#main');
 const switching=displayedPage!==null&&displayedPage!==page;
 const disclosures=[...main.querySelectorAll('details[open][data-disclosure]')].map(item=>item.dataset.disclosure);
 const focused=switching?null:captureFocus(main);
 displayedPage=page;
 $('#date-label').textContent=new Date().toLocaleDateString('zh-CN',{month:'long',day:'numeric',weekday:'long'});
 Preferences.apply(state.settings);
 const pages={today:todayPage,learning:()=>Hub.news(state),goals:goalsPage,calendar:calendarPage,profile:profilePage,history:historyPage,settings:settingsPage};
 main.innerHTML=pages[page]();
 main.dataset.page=page;
 if(switching)main.scrollTop=0;
 else{
  for(const item of main.querySelectorAll('details[data-disclosure]')){
   if(disclosures.includes(item.dataset.disclosure))item.open=true;
  }
  restoreFocus(main,focused);
 }
 Preferences.layout();
 SegmentedMotion.afterRender();
 renderStatus();
 renderChat();
}
function renderStatus(){const a=state.agent;$('#window-close').title=state.settings.closeToTray?'关闭到系统托盘':'退出伴行';$('#window-close').setAttribute('aria-label',$('#window-close').title);const controls=Preferences.modelControls(state);if($('#model-controls').innerHTML!==controls)$('#model-controls').innerHTML=controls;$('#connection-pill span').textContent=a.busy?'搭档正在处理':a.loggedIn?'搭档已连接':a.connected?'等待账号登录':'尚未连接';$('#connection-pill').classList.toggle('online',a.loggedIn);const availability=state.companion?.availability;$('#background-state').textContent=!state.settings.backgroundEnabled||availability?.enabled===false?'主动跟进已关闭':availability?.pausedUntil?'暂停至 '+new Date(availability.pausedUntil).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'}):availability?.allowed===false?'当前为安静时段':'主动跟进已开启';$('#background-state').dataset.enabled=String(state.settings.backgroundEnabled&&availability?.allowed!==false);Composer.sync();}

let lastChatHTML='',lastChatMessages='',lastConversation='';
function renderChat(){const switched=lastConversation!==state.conversation.id;lastConversation=state.conversation.id;const list=$('#chat-messages');const scrollTop=list.scrollTop,bottom=list.scrollHeight-scrollTop-list.clientHeight<100;const msgs=state.messages.filter(m=>m.text!=='[SILENT]');const messagesKey=JSON.stringify(msgs),messagesChanged=messagesKey!==lastChatMessages;const html=msgs.length?msgs.map(m=>{const meta=m.meta||{},replaced=!!meta.supersededBy;return `<div class="message ${esc(m.role)} ${esc(m.status)} ${replaced?'superseded':''}" data-message="${m.id}"><div class="role"><span>${m.role==='user'?'你':m.role==='review'?'搭档 · 主动跟进':'伴行'}</span><span>${new Date(m.createdAt).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'})}</span></div>${m.role==='user'&&(meta.skillId||meta.replaces)?`<div class="message-note">${meta.skillId?`<span class="message-badge">${esc(state.agent.skills?.find(x=>x.id===meta.skillId)?.name||meta.skillId)}</span>`:''}${meta.replaces?'编辑重发':''}</div>`:''}${m.role==='user'?ChatImages.message(meta.attachments||[])+ChatFiles.message(meta.files||[]):''}<div class="bubble" ${m.role==='user'&&!replaced?'title="双击编辑，或使用下方编辑按钮"':''}>${ConversationView.message(m)}</div>${m.status==='running'?'<div class="message-status" role="status"><i></i>'+esc(state.agent.activity||'正在准备当前对话')+'</div>':''}${m.status==='interrupted'?'<div class="message-note">已停止 · 已保存的事务修改仍保留</div>':''}${m.status==='failed'?`<div class="message-note">回复未完成${meta.error?' · '+esc(meta.error):''}</div>`:''}${ConversationView.extras(m,m.id===msgs.at(-1)?.id&&!state.agent.busy)}${replaced?'<div class="message-note">旧分支 · 已保留，不再带入上下文</div>':m.role==='user'?`<div class="message-actions"><button type="button" data-edit-message="${m.id}" ${state.agent.busy?'disabled':''}>编辑并重发</button></div>`:''}</div>`;}).join(''):`<div class="chat-welcome"><h3>有什么需要安排的？</h3>${!state.agent.loggedIn?'<button class="button secondary" data-settings-tab="account">连接账号</button>':''}</div>`;
 // Settings/status refreshes must not replace the message DOM or pull readers to the bottom.
 lastChatMessages=messagesKey;
 if(html===lastChatHTML&&!switched)return;
 ConversationView.patch(list,html);lastChatHTML=html;
 if(switched)ChatSessions.restoreScroll();else list.scrollTop=messagesChanged&&bottom?list.scrollHeight:scrollTop;requestAnimationFrame(ConversationView.syncJump);
}
function options(values,current,labels={}){return values.map(v=>`<option value="${esc(v)}" ${String(v)===String(current)?'selected':''}>${esc(labels[v]??v)}</option>`).join('');}
function field(name,label,value='',type='text',full=false,extra=''){return `<div class="field ${full?'full':''}"><label for="field-${name}">${label}</label>${type==='textarea'?`<textarea id="field-${name}" name="${name}" ${extra}>${esc(value)}</textarea>`:`<input id="field-${name}" name="${name}" type="${type}" value="${esc(value)}" ${extra}>`}</div>`;}
function select(name,label,values,current,labels={},full=false){return `<div class="field ${full?'full':''}"><label for="field-${name}">${label}</label><select id="field-${name}" name="${name}">${options(values,current,labels)}</select></div>`;}
function editorFields(kind,r){let html=field('title',kind==='profile'?'档案名称':'名称',r.title||'','text',true,'required maxlength="200"');
 if(kind==='goals')html+=select('category','领域',['学习','项目','生活'],r.category||'学习')+select('priority','优先级',['高','中','低'],r.priority||'中')+field('due','目标日期',r.due||'','date')+select('status','状态',['active','paused','completed'],r.status||'active',{active:'进行中',paused:'暂停',completed:'完成'})+field('success','做到什么，算完成？',r.success||'','textarea',true)+field('description','补充说明',r.description||'','textarea',true);
 if(kind==='tasks'){const labels={'':'独立行动'};for(const g of state.goals)labels[g.id]=g.title;html+=select('goalId','关联目标',['',...state.goals.map(g=>g.id)],r.goalId||'',labels,true)+select('category','领域',['学习','项目','生活'],r.category||'学习')+select('priority','优先级',['高','中','低'],r.priority||'中')+field('due','截止时间',r.due?.length===10?r.due+'T23:59':r.due||'','datetime-local')+(state.planning?.blocks.some(b=>b.taskId===r.id&&b.source!=='legacy')?'<p class="page-note">已使用分段安排，请在目标页点击具体时段调整。</p>':field('scheduled','安排时间（可暂留空）',r.scheduled||'','datetime-local'))+field('duration','预计用时（分钟）',r.duration||45,'number',false,'min="5" max="1440" required')+select('status','状态',['todo','doing','done'],r.status||'todo',{todo:'待开始',doing:'进行中',done:'已完成'})+field('notes','行动说明',r.notes||'','textarea',true);}
 if(kind==='events'){html+=select('recurring','重复方式',['false','true'],String(r.recurring||false),{false:'一次性安排',true:'每周固定课程'},true);if(r.recurring)html+=select('weekday','星期',[1,2,3,4,5,6,0],r.weekday??1,{0:'周日',1:'周一',2:'周二',3:'周三',4:'周四',5:'周五',6:'周六'})+field('startTime','开始时间',r.startTime||'09:00','time',false,'required')+field('endTime','结束时间',r.endTime||'10:00','time',false,'required')+field('startDate','从哪天开始',r.startDate||'','date')+field('endDate','在哪天结束（可留空）',r.endDate||'','date');else{const now=new Date();now.setMinutes(0,0,0);now.setHours(now.getHours()+1);html+=field('start','开始时间',r.start||stamp(now),'datetime-local',false,'required')+field('end','结束时间',r.end||stamp(new Date(+now+3600000)),'datetime-local',false,'required');}html+=field('location','地点',r.location||'','text',true)+field('notes','备注',r.notes||'','textarea',true);}
 if(kind==='profile')html+=field('content','你希望搭档知道什么',r.content||'','textarea',true,'required');return html;}
function editorOrigin(){
 const node=document.activeElement,keys=['id','data-edit','data-id','data-add','data-plan-add','data-goal'];
 return {node,attributes:keys.filter(key=>node?.hasAttribute?.(key)).map(key=>[key,node.getAttribute(key)])};
}
function restoreEditorOrigin(origin){
 if(!origin||document.querySelector('dialog[open]'))return;
 const node=origin.node?.isConnected?origin.node:origin.attributes.length?[...document.querySelectorAll('button')].find(button=>origin.attributes.every(([key,value])=>button.getAttribute(key)===value)&&button.getClientRects().length):null;
 (node&&!node.disabled?node:$('#main')).focus({preventScroll:true});
}
function setEditorBusy(entry,busy,action='save'){
 entry.busy=busy;if(editing!==entry)return;
 $('#editor-form').setAttribute('aria-busy',String(busy));
 $('#editor-fields').querySelectorAll('input,textarea,select,button').forEach(node=>node.disabled=busy);
 $('#save-record').disabled=busy;$('#archive-record').disabled=busy;
 $('#save-record').textContent=busy&&action==='save'?'保存中…':'保存';
 $('#archive-record').textContent=busy&&action==='archive'?'归档中…':'归档这项记录';
 $('#cancel-editor').textContent=busy?'关闭':'取消';
}
function openEditor(kind,id,defaults={}){
 ModelPicker.close(false);const r=id?state[kind].find(x=>x.id===id):defaults;if(!r)return;
 editing={kind,record:{...r},origin:editorOrigin(),busy:false};
 $('#editor-title').textContent=(id?'编辑':'添加')+({goals:'目标',tasks:'行动',events:'日程',profile:'个人档案'}[kind]);
 $('#editor-fields').innerHTML=editorFields(kind,r);$('#editor-error').textContent='';$('#archive-record').hidden=!id;
 setEditorBusy(editing,false);$('#editor').showModal();$('#field-title')?.focus({preventScroll:true});
}
function closeEditor(){const origin=editing?.origin;$('#editor').close();editing=null;restoreEditorOrigin(origin);}
$('#close-editor').onclick=closeEditor;$('#cancel-editor').onclick=closeEditor;
$('#editor').addEventListener('cancel',event=>{event.preventDefault();closeEditor();});
$('#editor-form').addEventListener('change',event=>{
 if(event.target.name!=='recurring'||!editing||editing.busy)return;
 editing.record={...editing.record,...Object.fromEntries(new FormData($('#editor-form'))),recurring:event.target.value==='true'};
 const draft=editing.record;
 if(draft.recurring&&draft.start){
  draft.weekday??=new Date(draft.start).getDay();
  draft.startDate??=draft.start.slice(0,10);
  draft.startTime??=draft.start.slice(11,16);
  draft.endTime??=draft.end?.slice(11,16);
 }
 $('#editor-error').textContent='';
 $('#editor-fields').innerHTML=editorFields('events',editing.record);$('#field-recurring')?.focus({preventScroll:true});
});
function invalidScheduleField(data){
 if(!data.recurring&&data.start&&data.end&&data.end<=data.start)return ['end','结束时间应晚于开始时间'];
 if(data.recurring&&data.startTime&&data.endTime&&data.endTime<=data.startTime)return ['endTime','课程结束时间应晚于开始时间'];
 if(data.recurring&&data.startDate&&data.endDate&&data.endDate<data.startDate)return ['endDate','结束日期不能早于开始日期'];
}
function clearEditorError(){
 $('#editor-error').textContent='';
 for(const field of $('#editor-fields').querySelectorAll('[aria-invalid="true"]')){
  field.removeAttribute('aria-invalid');field.removeAttribute('aria-describedby');
 }
}
$('#editor-form').addEventListener('input',clearEditorError);
async function commitEditor(action){
 const entry=editing;if(!entry||entry.busy)return;
 const {kind,record}=entry,form=$('#editor-form');
 if(action==='save'&&!form.reportValidity())return;
 const data={...record,...Object.fromEntries(new FormData(form))};
 if(kind==='tasks')data.duration=Number(data.duration);
 if(kind==='events'){data.recurring=data.recurring==='true';if(data.recurring)data.weekday=Number(data.weekday);}
 clearEditorError();
 if(kind==='events'&&action==='save'){
  const problem=invalidScheduleField(data);
  if(problem){
   const [name,message]=problem,field=form.elements.namedItem(name);
   field.setAttribute('aria-invalid','true');field.setAttribute('aria-describedby','editor-error');
   $('#editor-error').textContent=message;field.focus();return;
  }
 }
 setEditorBusy(entry,true,action);
 let saved=false;
 try{
  if(action==='archive')await api('archive',{kind,id:record.id,version:record.version});else await api('save',{kind,record:data});
  saved=true;const ownsDialog=editing===entry;if(ownsDialog)closeEditor();
  await refresh();if(ownsDialog)restoreEditorOrigin(entry.origin);
  toast(action==='archive'?'已归档，可在变更记录中查看':'已保存');
 }catch(error){
  if(saved)toast('已保存，页面刷新失败，请重新打开页面');
  else if(editing===entry){$('#editor-error').textContent=error.message;}
  else toast(error.message);
 }finally{setEditorBusy(entry,false);}
}
$('#editor-form').onsubmit=event=>{event.preventDefault();commitEditor('save');};
$('#archive-record').onclick=()=>commitEditor('archive');
document.addEventListener('click',async e=>{const el=e.target.closest('button,[data-edit],[data-read]');if(!el)return;try{
 if(el.hasAttribute('data-open-chat-mode')){Preferences.showChat();$('#chat-input').focus();}
 if(el.dataset.settingsTab){Preferences.showMain();settingsTab=el.dataset.settingsTab;page='settings';render();document.getElementById('settings-tab-'+settingsTab)?.focus();}
 if(el.dataset.page){Preferences.showMain();page=el.dataset.page;render();$('#main').scrollTop=0;}
 if(el.dataset.add){const d=el.dataset.planAdd;openEditor(el.dataset.add,null,{...(el.dataset.goal?{goalId:el.dataset.goal}:{}),...(d?(el.dataset.add==='tasks'?{scheduled:d+'T09:00'}:{start:d+'T09:00',end:d+'T10:00'}):{})});}
 if(el.dataset.edit)openEditor(el.dataset.edit,el.dataset.id);
 if(el.dataset.filter){filter=el.dataset.filter;render();}
 if(el.dataset.week){weekOffset=el.dataset.week==='0'?0:weekOffset+Number(el.dataset.week);render();}
 if(el.dataset.check){const t=state.tasks.find(t=>t.id===el.dataset.check);await api('save',{kind:'tasks',record:{...t,status:t.status==='done'?'todo':'done'},reason:t.status==='done'?'恢复为待完成':'用户确认完成'});await refresh();}
 if(el.dataset.undo){await api('undo',{id:el.dataset.undo});await refresh();toast('已撤销这次修改');}
 if(el.dataset.read){await api('readNotice',{id:el.dataset.read});await refresh();}
 if(el.dataset.prompt){if($('#chat-input').value.trim()){toast('输入框中已有草稿，请先发送或清空。');return;}Preferences.showChat();$('#chat-input').value=el.dataset.prompt;$('#chat-input').dispatchEvent(new Event('input',{bubbles:true}));$('#chat-input').focus();}
 if(el.id==='connection-pill'){Preferences.showMain();settingsTab='account';page='settings';render();}
 if(el.id==='toggle-chat')Preferences.toggleChat();
 if(el.dataset.stylePreset){await api('settings',Preferences.preset(el.dataset.stylePreset));await refresh();toast('界面风格已保存');}
 if(el.id==='check-now'){el.disabled=true;const r=await api('inspect');await refresh();toast(r.added?`检查完成，有 ${r.added} 项新情况`:'检查完成，暂无新的提醒');el.disabled=false;}
 if(el.id==='login-account'){el.disabled=true;if(state.agent.loggedIn){await api('account');await refresh();toast('账号状态已刷新');}else{await api('login');toast('已打开官方登录页，请在浏览器完成登录');}el.disabled=false;}
 if(el.id==='logout-account'){await api('logout');await refresh();}
 if(el.id==='cancel-login'){await api('cancelLogin');toast('已取消本次登录');}
 if(el.id==='repair-startup'){el.disabled=true;await api('repairStartup');await refresh();toast('已核实自启，并开启关闭窗口后留在托盘');}
 if(el.id==='export-data'){if(await api('export'))toast('数据已导出');}
 if(el.id==='open-data')await api('openData');
 }catch(err){el.disabled=false;toast(err.message);}});
async function saveCustomZoom(input){const value=Number(input.value.trim().replace(/%$/,''));if(!Number.isInteger(value)||value<25||value>500){toast('请输入 25–500 的整数百分比');input.value=state.settings.uiScale;return;}if(value===state.settings.uiScale)return;await api('settings',{uiScale:value});await refresh();}
document.addEventListener('change',e=>{if(e.target.hasAttribute('data-custom-zoom'))saveCustomZoom(e.target).catch(err=>toast(err.message));});
document.addEventListener('keydown',e=>{if(e.target.hasAttribute('data-custom-zoom')&&e.key==='Enter'){e.preventDefault();saveCustomZoom(e.target).catch(err=>toast(err.message));}if((e.ctrlKey||e.metaKey)&&e.key==='0'){e.preventDefault();api('settings',{uiScale:100}).then(refresh).catch(err=>toast(err.message));}});
document.addEventListener('change',async e=>{const key=e.target.dataset.setting;if(!key)return;let value=e.target.type==='checkbox'?e.target.checked:e.target.value;if(['intervalMinutes','uiScale'].includes(key))value=Number(value);try{await api('settings',{[key]:value});await refresh();toast('设置已保存');}catch(err){toast(err.message);await refresh();}});
Learning.mount({api,refresh,toast,render});
DayPlan.mount({api,refresh,toast,render});
ClassicPapers.mount({getState:()=>state,api,refresh,toast});
Hub.mount({getState:()=>state,api,refresh,toast,render});
PlanningUI.mount({getState:()=>state,api,refresh,toast});
Composer.mount({getState:()=>state,getViewContext:()=>({page,date:DayPlan.range().date,...(page==='learning'?Hub.context():{})}),api,refresh,toast});
ChatSessions.mount({getState:()=>state,api,refresh,toast});
ConversationView.mount({getState:()=>state,api,toast,refresh});
window.companion.subscribe(({type,payload})=>{if(type==='openProactiveChat'){Preferences.showChat();queueRefresh();}if(type==='draftPrompt')Hub.prompt(payload);if(type==='navigate'&&['learning','today'].includes(payload)){page=payload;Preferences.showMain();queueRefresh();}if(type==='changed')queueRefresh();if(type==='newsTranslation'&&state){state.news=payload;if(page==='learning')Hub.updateNews();}if(type==='classicReading'&&state){state.classicReading=payload;if(page==='learning')Hub.updateClassics();}if(type==='agent'&&state&&(!payload.conversationId||payload.conversationId===state.conversation.id)){const connectionChanged=JSON.stringify([state.agent.connected,state.agent.loggedIn,state.agent.error,state.agent.models])!==JSON.stringify([payload.connected,payload.loggedIn,payload.error,payload.models]);state.agent=payload;ChatSessions.sync(state);renderStatus();document.querySelectorAll('.message.running .message-status').forEach(el=>{el.lastChild.textContent=state.agent.activity||'正在准备当前对话';});if(page==='settings'&&connectionChanged&&!document.querySelector('#main :focus'))render();}if(type==='delta'&&state&&(!payload.conversationId||payload.conversationId===state.conversation.id)){let msg=state.messages.find(m=>m.id===payload.id);if(!msg){queueRefresh();return;}msg.text=payload.text;renderChat();}if(type==='error')toast(payload);});
ModelPicker.mount({getState:()=>state,save:async patch=>{await api('settings',patch);await refresh();toast('对话设置已更新');},onError:toast});
Preferences.layout();
function startupError(e){document.querySelector('#main').innerHTML=`<section class="startup-error"><h1>暂时无法载入数据</h1><p>${esc(e.message)}</p><button id="retry-startup" class="button primary">重试</button></section>`;document.getElementById('retry-startup').onclick=()=>refresh().catch(startupError);}
refresh().catch(startupError);

document.addEventListener('keydown',event=>{const tab=event.target.closest('[role="tab"][data-settings-tab]');if(!tab||!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;event.preventDefault();const tabs=[...document.querySelectorAll('.settings-tabs [role="tab"]')],index=tabs.indexOf(tab),next=event.key==='Home'?0:event.key==='End'?tabs.length-1:(index+(event.key==='ArrowRight'?1:-1)+tabs.length)%tabs.length;tabs[next].click();});

