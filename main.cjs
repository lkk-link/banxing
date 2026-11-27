const {app,BrowserWindow,ipcMain,Tray,Menu,nativeImage,Notification,shell,dialog,nativeTheme,screen,powerMonitor,clipboard}=require('electron');
const path=require('node:path');const fs=require('node:fs');
const {Store,checkPlans,inHours}=require('./lib/store.cjs');const {ConversationAgent:Agent}=require('./lib/conversation-agent.cjs');
const {Briefing}=require('./lib/briefing.cjs');
const {PetMotion}=require('./lib/pet-motion.cjs');const {Startup}=require('./lib/startup.cjs');
const {ClassicReading}=require('./lib/classic-reading.cjs');
const {modelSettingsPatch}=require('./lib/model-options.cjs');
const {protectWindow,isTrustedSender}=require('./lib/security.cjs');
const dataDir=process.env.COMPANION_DATA_DIR||path.join(app.isPackaged?path.dirname(process.execPath):__dirname,'data');
fs.mkdirSync(path.join(dataDir,'window-state'),{recursive:true});
app.setPath('userData',path.join(dataDir,'window-state'));app.setAppUserModelId('cn.banxing.companion');
let win,mainReady=Promise.resolve(),tray,store,agent,briefing,classicReading,dailyWindow,news,companion,petWindow,petExpanded=false,timer,quitting=false,lastAuto=0;
const testing=process.env.COMPANION_TEST==='1';
const hiddenTest=testing&&process.env.COMPANION_TEST_HIDDEN==='1';
let petMotion,petDismissed=false,petPendingExpand=false,startup;
function lifecycle(event,details={}){try{const file=path.join(dataDir,'lifecycle.jsonl');if(fs.existsSync(file)&&fs.statSync(file).size>1024*1024)fs.writeFileSync(file,fs.readFileSync(file,'utf8').split('\n').slice(-500).join('\n'));fs.appendFileSync(file,JSON.stringify({at:new Date().toISOString(),event,pid:process.pid,...details})+'\n');}catch{}}
let desktopLocked=false,proactiveRetryTimer;
let presenceReady=!process.argv.includes('--updated-in-background'),lastBusiness='';
function logRuntimeError(error){try{fs.appendFileSync(path.join(dataDir,'runtime-errors.log'),new Date().toISOString()+' '+String(error?.stack||error)+'\n');}catch{}}
process.on('uncaughtExceptionMonitor',logRuntimeError);
if(!app.requestSingleInstanceLock()){app.quit();}else{
 app.on('second-instance',(_event,argv)=>{if(argv.includes('--background')){lifecycle('background-relaunch');launchNewDay();return;}showMainWindow().then(launchNewDay).catch(logRuntimeError);});
 app.whenReady().then(start).catch(e=>{logRuntimeError(e);if(testing){console.error('BANXING_TEST_STARTUP_ERROR',e.stack);app.exit(1);}else{dialog.showErrorBox('伴行启动失败',e.message);app.quit();}});
}
function emit(type,payload){for(const w of [win,petWindow])if(w&&!w.isDestroyed())w.webContents.send('companion:event',{type,payload});}
function changed(){if(store){const sig=store.planning.fingerprint();if(sig!==lastBusiness){lastBusiness=sig;lastAuto=0;}}emit('changed',{});if(dailyWindow&&!dailyWindow.isDestroyed())dailyWindow.webContents.send('companion:event',{type:'changed'});}
function applyWindowStyle(){if(!win||win.isDestroyed()||!store)return;const s=store.settings(),dark=s.theme==='dark'||(s.theme==='system'&&nativeTheme.shouldUseDarkColors);win.setBackgroundColor(dark?'#101012':'#f2f2f7');}
nativeTheme.on('updated',applyWindowStyle);
function windowState(){return {maximized:!!win&&!win.isDestroyed()&&win.isMaximized(),fullScreen:!!win&&!win.isDestroyed()&&win.isFullScreen()};}
async function showMainWindow(){if(quitting||!store)return;if(!win||win.isDestroyed())createMainWindow();const target=win;try{await mainReady;}catch(error){if(quitting||target.isDestroyed()||target!==win)return;throw error;}if(quitting||target.isDestroyed()||target!==win)return;if(target.isMinimized())target.restore();if(!hiddenTest){target.show();target.focus();}}
function icon(){return nativeImage.createFromBuffer(require('./lib/icon.cjs').png());}
function notify(title,body){if(testing||!store.settings().notifications)return;if(Notification.isSupported()){const n=new Notification({title,body:body.slice(0,180)});n.on('click',()=>showMainWindow().catch(logRuntimeError));n.show();}}
async function inspect(manual=false){
 const settings=store.settings();const now=new Date();
 const within=inHours(now,settings.quietStart,settings.quietEnd);
 if(!manual&&(!companion.allowed(now)||!settings.backgroundEnabled||(companion.settings().quietEnabled&&!within)||agent.status.busy))return {skipped:true};
 const items=checkPlans(store,now);changed();
 if(items.length&&companion.allowed(now)){const key=require('node:crypto').createHash('sha256').update(items.map(i=>i.id).sort().join('|')).digest('hex').slice(0,20);deliverCompanion({id:'notice-batch:'+key,title:items.length===1?items[0].title:'有 '+items.length+' 件事需要留意',body:items.slice(0,5).map(i=>i.body).join('\n\n')+(items.length>5?'\n另有 '+(items.length-5)+' 项，可以一起查看。':''),sourceNoticeIds:items.map(i=>i.id),page:'today'});}
 if(items.length&&within&&settings.backgroundEnabled&&!companion.settings().enabled&&(!companion.settings().snoozedUntil||Date.parse(companion.settings().snoozedUntil)<=+now))notify('伴行 · 有件事想和你确认',items.length===1?items[0].body:`发现 ${items.length} 项值得留意的安排，打开伴行查看。`);
 if(!manual&&items.length&&settings.aiReview&&agent.status.loggedIn&&!agent.status.busy){
  const today=now.toLocaleDateString('sv-SE');const usage=store.getKV('dailyReview')||{day:today,count:0};if(usage.day!==today){usage.day=today;usage.count=0;}
  if(usage.count<6){usage.count++;store.transaction(()=>store.setKV('dailyReview',usage));agent.chat(`发现这些新情况：${JSON.stringify(items.map(i=>({title:i.title,body:i.body})))}。结合目标和日程，给一个最有帮助的下一步建议；不重复列出全部任务，不修改数据。`,true,{conversationId:companion.invitations.conversation().id}).catch(e=>{store.addNotice('review-error:'+today,'智能巡检暂时未完成',e.message);changed();});}
 }
 return {added:items.length,checkedAt:store.getKV('lastCheck')};
}
function openDailyWindow(){
 if(dailyWindow&&!dailyWindow.isDestroyed()){dailyWindow.showInactive();return;}
 const area=screen.getPrimaryDisplay().workArea;const width=Math.min(410,area.width-24),height=Math.min(650,area.height-48);
 dailyWindow=new BrowserWindow({width,height,minWidth:320,minHeight:360,x:area.x+area.width-width-18,y:area.y+24,show:false,title:'每日新知 · 伴行',titleBarStyle:'hidden',titleBarOverlay:{color:'#f2f2f7',symbolColor:'#24242a',height:42},icon:icon(),autoHideMenuBar:true,backgroundColor:store.settings().theme==='dark'?'#101012':'#f2f2f7',webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true,backgroundThrottling:!testing}});
 protectWindow(dailyWindow,path.join(__dirname,'ui/daily.html'));dailyWindow.on('closed',()=>dailyWindow=null);
 const dark=store.settings().theme==='dark'||store.settings().theme==='system'&&nativeTheme.shouldUseDarkColors;dailyWindow.setTitleBarOverlay({color:dark?'#171719':'#f2f2f7',symbolColor:dark?'#f2f2f7':'#24242a',height:42});
 dailyWindow.loadFile(path.join(__dirname,'ui/daily.html')).then(()=>!hiddenTest&&dailyWindow?.showInactive()).catch(e=>emit('error',e.message));
}
function newsChanged(type){if(type==='translation'){emit('newsTranslation',news.snapshot());return;}changed();if(!news||news.busy||!companion||!presenceReady||testing||!companion.allowed(new Date()))return;const article=news.snapshot().articles.find(a=>!a.classic&&!a.hidden&&a.publishedAt&&Date.now()-Date.parse(a.publishedAt)<7*864e5);if(!article)return;const message=companion.claim('news:'+new Date().toLocaleDateString('sv-SE'),{title:'有一条新知，留给你',body:article.title+'\n来源：'+article.source+' · '+new Date(article.publishedAt).toLocaleDateString('zh-CN')+'\n可以去新知页读摘要，或和我聊聊它。',page:'learning'},new Date());if(message)deliverCompanion(message);}
function prepareLearning(){if(testing||quitting||!presenceReady||!briefing||classicReading?.busy)return;briefing.tick().catch(logRuntimeError);}
let syncingFiles;
async function syncLinkedFiles(){if(syncingFiles)return syncingFiles;syncingFiles=(async()=>{const docs=await store.documents.refreshAll(),reviews=await store.studyReviews.sync();if(docs||reviews)changed();})().finally(()=>syncingFiles=null);return syncingFiles;}
async function runCompanion(now=new Date()){
 if(quitting||!companion||!presenceReady||desktopLocked)return;
 try{await syncLinkedFiles();if(quitting||desktopLocked)return;const message=companion.tick(now);if(message){lifecycle('proactive-created',{id:message.id});changed();}pumpProactive(now);}catch(e){logRuntimeError(e);}
}
function launchNewDay(){if(testing||quitting||!companion)return;news.refresh().catch(logRuntimeError);if(!presenceReady||desktopLocked)return;prepareLearning();if(classicReading&&!briefing?.busy)classicReading.tick().catch(logRuntimeError);runCompanion();}
function deliverCompanion(message){if(!message)return false;const row=companion.invitations.enqueue(message.id,message);lifecycle('proactive-queued',{id:row.id});changed();pumpProactive();return true;}
function pumpProactive(now=new Date()){
 if(quitting||!presenceReady||desktopLocked||!companion?.allowed(now)||petMotion?.drag||petMotion?.pauses.has('chat')||petMotion?.pauses.has('menu'))return false;
 const selection=require('./lib/reminder-delivery.cjs').select(companion,now);if(selection.changed)changed();
 const next=selection.next;if(!next)return false;
 const current=companion.current&&companion.invitations.get(companion.current.id);
 if(current&&current.id!==next.id&&current.status==='presented'&&!current.respondedAt&&next.priority<=current.priority&&petExpanded&&+now-Date.parse(current.shownAt)<45000)return false;
 const channel=petDismissed?'notification':'pet';companion.invitations.attempt(next.id,channel,now);companion.current=next;
 try{
  if(petDismissed){
   if(testing||!store.settings().notifications||!Notification.isSupported())throw Error('系统通知当前不可用，邀请已保留在对话中');
   const notification=new Notification({title:next.title,body:next.body.slice(0,180)});
   notification.on('show',()=>confirmProactive(next.id,'notification'));
   notification.on('failed',(_e,error)=>proactiveFailed(next.id,error||'系统通知未能显示'));
   notification.on('click',()=>openProactiveConversation(next).catch(logRuntimeError));notification.show();
  }else{
   showPet(true);emit('pet',companion.snapshot());
  }
  lifecycle('proactive-attempt',{id:next.id,channel});return true;
 }catch(e){proactiveFailed(next.id,e.message);return false;}
}
function proactiveFailed(id,error){companion.invitations.patch(id,{lastError:String(error).slice(0,500)});lifecycle('proactive-failed',{id,error:String(error).slice(0,500)});}
function confirmProactive(id,channel){const row=companion.invitations.presented(id,channel);if(row){lifecycle('proactive-presented',{id,channel});changed();}return !!row;}
async function openProactiveConversation(message){
 if(message?.conversationId){try{const c=store.conversations.get(message.conversationId);if(!c.archived)store.conversations.select(c.id);}catch{}}
 await showMainWindow();changed();emit('openProactiveChat',{conversationId:store.conversations.activeId()});
}
function updateTray(){if(!tray||tray.isDestroyed())return;tray.setContextMenu(Menu.buildFromTemplate([{label:'打开伴行',click:()=>showMainWindow().catch(logRuntimeError)},{id:'show-pet',label:'显示桌面宠物',click:()=>showPet(false,true)},{label:'检查当前安排',click:()=>inspect(true)},{type:'separator'},{label:'退出伴行',click:()=>{quitting=true;app.quit();}}]));}
function closePet(){petDismissed=true;petPendingExpand=false;petMotion?.cancel();petMotion?.end();if(petWindow&&!petWindow.isDestroyed()){resizePet(false);petWindow.hide();}lifecycle('pet-hidden');updateTray();}
function showPet(expand=false,manual=false){if(manual){petDismissed=false;if(!companion.settings().enabled)companion.configure({enabled:true});petMotion?.pause('hover',false);}if(!companion.settings().enabled||petDismissed)return;if(expand&&petMotion?.drag){petPendingExpand=true;return;}
 if(!petWindow||petWindow.isDestroyed()){const area=screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;petExpanded=expand;petWindow=new BrowserWindow({width:86,height:86,x:area.x+area.width-106,y:area.y+area.height-106,show:false,frame:false,transparent:true,resizable:false,alwaysOnTop:true,skipTaskbar:true,hasShadow:false,title:'伴行桌面搭档',webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true,backgroundThrottling:false}});
 const target=petWindow;protectWindow(target,path.join(__dirname,'ui/pet.html'));target.on('closed',()=>{if(petWindow===target)petWindow=null;petMotion?.end();petMotion?.pause('hover',false);});target.loadFile(path.join(__dirname,'ui/pet.html')).then(()=>{if(quitting||target.isDestroyed()||target!==petWindow)return;resizePet(petExpanded);if(petExpanded)bringPetToCurrentScreen();if(!hiddenTest&&!petDismissed){target.showInactive();target.moveTop();target.webContents.send('companion:event',{type:'pet',payload:companion.snapshot()});}}).catch(logRuntimeError);
 }else{if(expand){resizePet(true);bringPetToCurrentScreen();}if(!hiddenTest){if(petWindow.isMinimized())petWindow.restore();petWindow.setAlwaysOnTop(true,'pop-up-menu');petWindow.showInactive();if(expand)petWindow.moveTop();}}
}
function bringPetToCurrentScreen(){if(!petWindow||petWindow.isDestroyed())return;const display=screen.getDisplayNearestPoint(screen.getCursorScreenPoint()),b=petWindow.getBounds();if(screen.getDisplayMatching(b).id!==display.id){const a=display.workArea,w=Math.min(b.width,a.width),h=Math.min(b.height,a.height);petWindow.setBounds({x:a.x+a.width-w,y:a.y+a.height-h,width:w,height:h});}}
function resizePet(expand){if(!petWindow||petWindow.isDestroyed())return;petMotion?.cancel();petExpanded=expand;const b=petWindow.getBounds(),area=screen.getDisplayMatching(b).workArea,w=expand?Math.min(360,area.width):86,h=expand?Math.min(470,area.height):86;petWindow.setBounds({width:w,height:h,x:Math.max(area.x,Math.min(area.x+area.width-w,b.x+b.width-w)),y:Math.max(area.y,Math.min(area.y+area.height-h,b.y+b.height-h))});petWindow.webContents.send('companion:event',{type:'petSize',payload:expand});}
function petMenu(){if(!petWindow||petWindow.isDestroyed())return;petMotion?.pause('menu',true);Menu.buildFromTemplate([{id:'pet-chat',label:petExpanded?'收起聊天':'展开聊天',click:()=>resizePet(!petExpanded)},{id:'pet-main',label:'打开伴行',click:()=>showMainWindow().catch(logRuntimeError)},{type:'separator'},{id:'close-pet',label:'关闭宠物',click:closePet}]).popup({window:petWindow,callback:()=>petMotion?.pause('menu',false)});}
function createMainWindow(){
 win=new BrowserWindow({width:1370,height:900,minWidth:440,minHeight:460,resizable:true,maximizable:true,frame:false,thickFrame:true,title:'伴行 · 你的个人事务搭档',icon:icon(),backgroundColor:'#f6f7f4',show:false,autoHideMenuBar:true,webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true,backgroundThrottling:!testing}});
 const target=win;
 target.webContents.setZoomFactor(store.settings().uiScale/100);
 applyWindowStyle();
 for(const event of ['maximize','unmaximize','enter-full-screen','leave-full-screen'])win.on(event,()=>emit('windowState',windowState()));
 protectWindow(win,path.join(__dirname,'ui/index.html'));
 const showWindow=()=>{if(!quitting&&!hiddenTest&&!process.argv.includes('--background')&&!target.isDestroyed())target.show();};
 target.once('ready-to-show',showWindow);mainReady=target.loadFile(path.join(__dirname,'ui','index.html'));mainReady.then(showWindow).catch(e=>{if(!quitting&&!target.isDestroyed())emit('error',e.message);});
 target.on('close',e=>{if(quitting)return;if(store?.settings().closeToTray){if(!testing){e.preventDefault();target.hide();lifecycle('main-hidden-to-tray');}}else{e.preventDefault();lifecycle('main-close-exits');app.quit();}});
 target.on('closed',()=>{if(win===target)win=null;});
 if(!testing)target.on('show',()=>{presenceReady=true;launchNewDay();});
}
async function start(){
 store=await Store.open(dataDir);startup=new Startup(app,{testing});if(process.argv.includes('--repair-background')&&!testing){startup.set(true);store.updateSettings({startup:true,backgroundEnabled:true,closeToTray:true});lifecycle('background-repaired',{startup:startup.status(true)});}
 if(!testing&&!store.settings().startup){startup.set(false);lifecycle('startup-disabled-reconciled',{startup:startup.status(true)});}
 lifecycle('start',{build:'daily-companion-polish-20260921',background:process.argv.includes('--background'),executable:process.execPath,startupRequested:store.settings().startup,startup:startup.status(true),closeToTray:store.settings().closeToTray});
 petMotion=new PetMotion({getWindow:()=>petWindow,isExpanded:()=>petExpanded,screen,onDragStart:()=>{if(petExpanded)resizePet(false);},onHop:duration=>{if(petWindow&&!petWindow.isDestroyed())petWindow.webContents.send('companion:event',{type:'petHop',payload:{duration}});}});for(const event of ['display-added','display-removed','display-metrics-changed'])screen.on(event,()=>petMotion?.keepVisible());
 for(const m of store.allMessages().filter(m=>m.status==='running'))store.updateMessage(m.id,m.text+'\n上次运行已中断，可重新发送。','interrupted');
 agent=new Agent(store);news=new (require('./lib/news.cjs').News)(store,newsChanged,fetch,testing?null:new (require('./lib/local-translator.cjs').LocalTranslator)());companion=new (require('./lib/companion.cjs').Companion)(store);agent.on('changed',changed);agent.on('status',s=>{emit('agent',s);if(!testing)setImmediate(prepareLearning);});agent.on('delta',s=>emit('delta',s));agent.on('review',result=>{const {body,messageId}=result;const id='ai-review:'+new Date().toISOString();store.addNotice(id,'搭档的跟进建议',body);deliverCompanion({id,title:'搭档的跟进建议',body,messageId,page:'today'});changed();});
 briefing=new Briefing(store,agent,()=>{changed();if(dailyWindow&&!dailyWindow.isDestroyed())dailyWindow.webContents.send('companion:event',{type:'learning'});});
 classicReading=new ClassicReading(store,agent,()=>emit('classicReading',classicReading.snapshot()));
 agent.reading=new (require('./lib/reading-tool.cjs').ReadingTool)({news,briefing,classicReading},changed);
 createMainWindow();
 if(!testing){tray=new Tray(icon());tray.setToolTip('伴行 · 个人事务搭档');updateTray();tray.on('double-click',()=>showMainWindow().catch(logRuntimeError));}
 ipcMain.handle('companion:request',async(event,action,p={})=>{
  if(!isTrustedSender(event,[win,dailyWindow,petWindow]))throw new Error('未授权的页面');
  try{if(['petDrag','petPause','petMenu','petPresented'].includes(action)&&(!petWindow||petWindow.isDestroyed()||event.sender!==petWindow.webContents))throw Error('仅宠物窗口可以操作宠物');if(['windowState','windowControl'].includes(action)&&(!win||win.isDestroyed()||event.sender!==win.webContents))throw Error('仅主窗口可以操作窗口控件');return {ok:true,data:await dispatch(action,p)};}catch(e){return {ok:false,error:e.message};}
 });
 proactiveRetryTimer=setInterval(()=>{if(!testing)runCompanion();},15000);
 ipcMain.handle('companion:importDroppedFiles',async(event,paths,p={})=>{
  if(!isTrustedSender(event,[win]))throw Error('仅主窗口可以导入资料');
  try{return {ok:true,data:await importDocuments(paths,p)};}catch(e){return {ok:false,error:e.message};}
 });
 timer=setInterval(()=>{if(!testing){if(!presenceReady&&powerMonitor.getSystemIdleTime()<20)presenceReady=true;launchNewDay();}const interval=store.settings().intervalMinutes*60000;if(Date.now()-lastAuto>=interval){if(store.settings().backgroundEnabled&&!agent.status.busy&&(!companion.settings().quietEnabled||inHours(new Date(),store.settings().quietStart,store.settings().quietEnd))){lastAuto=Date.now();inspect(false).catch(e=>emit('error',e.message));}}},testing?1000:60000);
 if(!testing){news.scheduleTranslations();agent.connect().catch(e=>{agent.status.error=e.message;agent.publish();});const wake=reason=>{desktopLocked=false;presenceReady=true;petMotion.pause('locked',false);lastAuto=0;lifecycle(reason);launchNewDay();inspect(false).catch(logRuntimeError);};powerMonitor.on('resume',()=>wake('resume'));powerMonitor.on('unlock-screen',()=>wake('unlock'));powerMonitor.on('lock-screen',()=>{desktopLocked=true;petMotion.pause('locked',true);lifecycle('lock');});powerMonitor.on('suspend',()=>{desktopLocked=true;petMotion.pause('locked',true);lifecycle('suspend');});showPet(false);launchNewDay();}
}
async function importDocuments(paths,p){
 const owner=p.projectId?{projectId:store.projects.get(p.projectId).id}:{conversationId:store.conversations.get(p.conversationId).id};
 if(!Array.isArray(paths)||paths.some(file=>typeof file!=='string'||!path.isAbsolute(file)))throw Error('资料路径无效');
 paths=[...new Set(paths)];if(paths.length>Math.max(1,Math.min(16,Number(p.maxCount)||16)))throw Error('所选资料超过本次可添加数量，请减少选择');
 const items=[],errors=[];
 for(const file of paths){try{items.push(await store.documents.import(file,owner));}catch(e){errors.push(path.basename(file)+'：'+e.message);}}
 changed();return {items,errors};
}
async function dispatch(action,p){
 switch(action){
 case 'windowState':return windowState();
 case 'windowControl':{
  if(p.action==='minimize')win.minimize();
  else if(p.action==='toggleMaximize'){if(win.isFullScreen())win.setFullScreen(false);else if(win.isMaximized())win.unmaximize();else win.maximize();}
  else if(p.action==='close'){const target=win;setImmediate(()=>{if(!quitting&&target&&!target.isDestroyed())target.close();});}
  else throw Error('未知窗口操作');
  return windowState();
 }
 case 'snapshot':return {...store.snapshot(),startupStatus:startup.status(),messages:agent.messages(store.messages()),conversation:{...store.conversations.get(),draft:{...store.conversations.get().draft,files:(store.conversations.get().draft.fileIds||[]).map(id=>store.documents.summary(store.documents.get(id))),attachments:(store.conversations.get().draft.attachmentIds||[]).flatMap(id=>{try{return [agent.attachments.get(id)];}catch{return [];}})}},learning:briefing.snapshot(),classicReading:classicReading.snapshot(),news:news.snapshot(),companion:companion.snapshot(),planningContext:store.getKV('planningContext')||'',agent:agent.publicStatus(),dataDir,version:app.getVersion()};
 case 'classicGenerate':return classicReading.generate(p.id);
 case 'classicRead':return classicReading.markRead(p.id);
 case 'classicSource':{const href=classicReading.source(p.id,p.index);if(!testing)await shell.openExternal(href);return true;}
 case 'newsRefresh':return news.refresh(true);
 case 'newsTranslate':if(!news.translator)news.translator=new (require('./lib/local-translator.cjs').LocalTranslator)();return news.translate(p.id);
 case 'newsUpdate':return news.update(p);
 case 'newsChannel':{const channel=require('./lib/news.cjs').CHANNELS.find(x=>x.id===p.id);if(!channel)throw Error('视频来源不存在');if(!testing)await shell.openExternal(require('./lib/news.cjs').url(channel.url));return true;}
 case 'newsSource':{const article=news.state().articles.find(x=>x.id===p.id);if(!article)throw Error('文章不存在');if(!testing)await shell.openExternal(require('./lib/news.cjs').url(article.url));news.update({action:'mark',id:p.id,field:'read',value:true});return true;}
 case 'memory':{const r=store.memory.dispatch(p);changed();return r;}
 case 'companionSettings':{const r=companion.configure(p);if(!r.enabled){petMotion.cancel();petWindow?.hide();}else if(p.enabled===true)showPet(false,true);changed();return r;}
 case 'petSnapshot':{const chat=require('./lib/pet-chat.cjs'),conversationId=chat.conversation(companion).id;return {...companion.snapshot(),expanded:petExpanded,conversationId,draft:chat.read(store,conversationId),appearance:store.settings(),messages:agent.messages(store.messages(conversationId)).filter(m=>!m.meta?.supersededBy).slice(-4),busy:agent.publicStatus(conversationId).busy,activity:agent.publicStatus(conversationId).activity};}
 case 'petDraft':return require('./lib/pet-chat.cjs').save(store,p.conversationId,p.draft);
 case 'petPresented':if(!petExpanded||!petWindow?.isVisible()||petWindow.isMinimized()||desktopLocked||p.id!==companion.current?.id||!companion.allowed(new Date()))return false;return confirmProactive(p.id,'pet');
 case 'petConversation':await openProactiveConversation({conversationId:require('./lib/pet-chat.cjs').conversation(companion).id});resizePet(false);return true;
 case 'petDrag':if(p.phase==='start'){petMotion.beginTracking();return true;}if(p.phase==='end'){const result=petMotion.endTracking(!!p.cancelled);if(petPendingExpand){petPendingExpand=false;if(result.moved)setTimeout(()=>showPet(true),500);else showPet(true);}return result;}throw Error('未知拖动操作');
 case 'petPause':if(!['hover','reduced','chat'].includes(p.reason)||typeof p.paused!=='boolean')throw Error('无效动作设置');petMotion.pause(p.reason,p.paused);return true;
 case 'petMenu':petMenu();return true;
 case 'petShow':showPet(true,true);return true;
 case 'petToggle':resizePet(!petExpanded);return petExpanded;
 case 'petSnooze':companion.configure({snoozedUntil:new Date(Date.now()+3600000).toISOString()});resizePet(false);emit('pet',companion.snapshot());return true;
 case 'petOpen':await showMainWindow();emit('navigate',p.page==='learning'?'learning':'today');if(p.prompt)emit('draftPrompt',String(p.prompt).slice(0,1000));resizePet(false);return true;
 case 'learningSnapshot':return {...briefing.snapshot(),appearance:store.settings()};
 case 'learningDay':return briefing.day(p.date);
 case 'learningSettings':return briefing.saveSettings(p);
 case 'learningGenerate':return briefing.generate({date:p.date,replaceId:p.replaceId});
 case 'learningKnown':return briefing.addKnown(p.text);
 case 'learningLearned':return briefing.markLearned(p.date,p.id);
 case 'learningForget':return briefing.forget(p.key);
 case 'learningWindow':showPet(true,true);return true;
 case 'learningOpenMain':await showMainWindow();emit('navigate','learning');return true;
 case 'learningSource':{const term=briefing.day(p.date)?.terms.find(t=>t.id===p.id),source=term?.sources[p.index];if(!source)throw new Error('参考资料不存在');const url=new URL(source.url);if(url.protocol!=='https:'||url.username||url.password)throw new Error('链接不可打开');if(!testing)await shell.openExternal(url.href);return true;}
 case 'planning':{const r=store.planning.dispatch(p);if(p.action!=='read')changed();return r;}
 case 'planningContext':if(typeof p.text!=='string'||p.text.length>6000)throw new Error('安排说明最多 6000 字');store.transaction(()=>store.setKV('planningContext',p.text.trim()));changed();return true;
 case 'save':{const r=store.put(p.kind,p.record,'user',p.reason||'在界面编辑');changed();return r;}
 case 'archive':{const r=store.archive(p.kind,p.id,p.version);changed();return r;}
 case 'undo':{const r=store.undo(p.id);changed();return r;}
 case 'settings':{
  const before=store.settings();
  p=modelSettingsPatch(agent.status.models,before,p);
  if(p.startup!==undefined){if(typeof p.startup!=='boolean')throw Error('无效自启设置');startup.set(p.startup);}
  try{const s=store.updateSettings(p);if(p.uiScale!==undefined&&win&&!win.isDestroyed())win.webContents.setZoomFactor(s.uiScale/100);applyWindowStyle();lastAuto=0;changed();return s;}catch(e){if(p.startup!==undefined&&!testing)startup.set(before.startup);throw e;}
 }
 case 'repairStartup':{const r=startup.set(true);store.updateSettings({startup:true,closeToTray:true});lifecycle('startup-repaired',{startup:r});changed();return r;}
 case 'connect':return agent.connect();
 case 'account':await agent.connect();return agent.refreshAccount();
 case 'login':{const r=await agent.login();const u=new URL(r.authUrl);if(u.protocol!=='https:'||!['auth.openai.com','chatgpt.com'].includes(u.hostname))throw new Error('登录地址不属于预期的官方域名');if(!testing)await shell.openExternal(r.authUrl);return {opened:!testing};}
 case 'cancelLogin':return agent.cancelLogin();
 case 'logout':return agent.logout();
 case 'project':{let r;if(p.action==='create'||p.action==='rename')r=store.projects.save(p.name,p.action==='rename'?p.id:null);else if(p.action==='select')r=store.projects.select(p.id||null);else throw Error('未知项目操作');agent.publish();changed();return r;}
 case 'documentImport':{const result=await dialog.showOpenDialog(win,{title:p.folder?'导入文件夹':'导入文档、表格或代码',properties:p.folder?['openDirectory']:['openFile','multiSelections']});if(result.canceled)return {items:[],errors:[]};return importDocuments(result.filePaths,p);}
 case 'documentRead':{const c=store.conversations.get(p.conversationId);const ids=[...store.documents.shared(c.projectId).map(d=>d.id),...store.documents.all().filter(d=>d.conversationId===c.id).map(d=>d.id)];await store.documents.refreshAll(ids);return store.documents.read(ids,p);}
 case 'attachmentImport':return agent.attachments.import(p.dataUrl,p.name,nativeImage);
 case 'attachmentPreview':return {dataUrl:'data:image/png;base64,'+fs.readFileSync(agent.attachments.file(p.id)).toString('base64')};
 case 'chat':return agent.chat(p.text,false,{conversationId:p.conversationId,editId:p.editId,skillId:p.skillId,attachmentIds:p.attachmentIds,fileIds:p.fileIds,viewContext:p.viewContext});
 case 'continueChat':return require('./lib/chat-continuation.cjs').continueLatest(store,agent,p);
 case 'resetContext':{const id=p.conversationId||store.conversations.activeId();if(agent.publicStatus(id).busy)throw new Error('请先停止当前回复');store.resetContext(id);if(agent.runners.has(id))agent.runners.get(id).status.usage=null;changed();return {reset:true};}
 case 'skills':await agent.connect();return agent.refreshSkills();
 case 'stop':return agent.stop(p.conversationId);
 case 'conversation':{const c=store.conversations;let r;switch(p.action){case 'create':r=c.create();break;case 'select':r=c.select(p.id);break;case 'rename':r=c.rename(p.id,p.title);break;case 'archive':if(agent.publicStatus(p.id).busy)throw Error('请先停止这段对话的回复');r=c.archive(p.id);break;case 'restore':r=c.archive(p.id,false);break;case 'delete':if(agent.publicStatus(p.id).busy)throw Error('请先停止这段对话的回复');r=c.delete(p.id);agent.runners.delete(p.id);break;case 'draft':return c.saveDraft(p.id,p.draft);default:throw Error('未知对话操作');}agent.publish();changed();return r;}
 case 'inspect':return inspect(true);
 case 'readNotice':store.readNotice(p.id);changed();return true;
 case 'export':{const result=await dialog.showSaveDialog(win,{title:'导出事务数据（不含登录凭据）',defaultPath:'伴行数据.json',filters:[{name:'JSON',extensions:['json']}]});if(result.canceled)return false;const s=store.snapshot();s.conversations=store.conversations.list();s.messages=agent.messages(store.allMessages());s.learning={settings:briefing.settings(),days:store.rows('SELECT data FROM learning_days').map(r=>JSON.parse(r.data)),words:briefing.words()};s.planningContext=store.getKV('planningContext')||'';s.news=news.state();s.companionSettings=companion.settings();delete s.settings.codexPath;fs.writeFileSync(result.filePath,JSON.stringify({...s,exportedAt:new Date().toISOString()},null,2));return true;}
 case 'followupConversation':return companion.invitations.conversation();
 case 'copyText':if(typeof p.text!=='string'||p.text.length>400000)throw Error('复制内容无效');clipboard.writeText(p.text);return true;
 case 'openChatLink':{const url=new URL(p.url);if(!['https:','http:'].includes(url.protocol)||url.username||url.password)throw Error('链接不可打开');if(!testing)await shell.openExternal(url.href);return true;}
 case 'openData':await shell.openPath(dataDir);return true;
 case 'pickCodex':{const result=await dialog.showOpenDialog(win,{title:'选择 codex.exe',properties:['openFile'],filters:[{name:'程序',extensions:['exe']}]});if(result.canceled)return false;store.updateSettings({codexPath:result.filePaths[0]});agent.close();agent.status.connected=false;changed();return true;}
 default:throw new Error('未知操作');
 }
}
app.on('before-quit',()=>{quitting=true;lifecycle('quit');petMotion?.close();clearInterval(timer);clearInterval(proactiveRetryTimer);briefing?.close();classicReading?.close();news?.close();agent?.close();store?.close();store=null;});
app.on('window-all-closed',()=>{if(quitting||!store?.settings().closeToTray)app.quit();});

if(testing)module.exports.__proactiveTest={runCompanion,pumpProactive,deliverCompanion,get companion(){return companion;},setLocked(value){desktopLocked=value;},get petWindow(){return petWindow;}};
