const {_electron}=require('playwright-core');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),work=path.resolve(root,'../work');
fs.mkdirSync(work,{recursive:true});
const data=fs.mkdtempSync(path.join(work,'conversations-ui-')),exe=process.env.BANXING_PACKAGED_TEST;
let app;
async function screenshot(file){await app.evaluate(async({BrowserWindow},file)=>{const image=await BrowserWindow.getAllWindows()[0].webContents.capturePage(undefined,{stayHidden:true,stayAwake:true});process.getBuiltinModule('fs').writeFileSync(file,image.toPNG());},file);}
async function launch(){
 const env={...process.env,COMPANION_TEST:'1',COMPANION_TEST_HIDDEN:'1',COMPANION_DATA_DIR:data};delete env.ELECTRON_RUN_AS_NODE;
 app=await _electron.launch({executablePath:exe||require('electron'),args:exe?[]:[root],env});
 const p=await app.firstWindow();p.setDefaultTimeout(12000);
 await app.evaluate(({BrowserWindow})=>{const w=BrowserWindow.getAllWindows()[0];w.webContents.setBackgroundThrottling(false);w.setSize(1200,850);});
 await p.emulateMedia({reducedMotion:'reduce'});await p.locator('.daily-plan').waitFor();
 assert.equal(await p.locator('#toggle-chat').getAttribute('aria-expanded'),'false','launch opens the schedule workspace');
 await p.locator('#nav [data-open-chat-mode]').click();return p;
}
async function selectConversation(p,id){await p.locator('#conversation-list-toggle').click();await p.locator(`[data-session="${id}"]`).click();await p.waitForFunction(id=>state.conversation.id===id,id);}
(async()=>{try{
 let p=await launch();const errors=[];p.on('pageerror',e=>errors.push(e.message));
 // Model replies stay in the test process: no account, network or real data is used.
 await app.evaluate(({app})=>{
  const req=process.getBuiltinModule('module').createRequire(app.getAppPath()+'/main.cjs');const {Agent}=req('./lib/agent.cjs');
  Agent.prototype.connect=async function(){globalThis.chatHub=this;this.status.connected=true;this.status.loggedIn=true;this.status.models=[{id:'gpt-6-astra',model:'gpt-6-astra',displayName:'GPT-6-Astra',isDefault:true,defaultReasoningEffort:'high',supportedReasoningEfforts:[{reasoningEffort:'high'}]}];this.publish();return this.publicStatus();};
  let n=0;Agent.prototype.request=async function(method){return method==='thread/start'?{thread:{id:'ui-thread-'+ ++n}}:method==='turn/start'?{turn:{id:'ui-turn-'+n}}:{};};
 });
 await p.evaluate(async()=>{await api('connect');await refresh();});const first=await p.evaluate(()=>state.conversation.id);
 const image=await p.evaluate(()=>{const c=document.createElement('canvas');c.width=24;c.height=24;c.getContext('2d').fillRect(0,0,24,24);return c.toDataURL().split(',')[1];});
 await p.locator('#chat-image-input').setInputFiles({name:'draft.png',mimeType:'image/png',buffer:Buffer.from(image,'base64')});await p.waitForFunction(()=>ChatImages.get().length===1&&!ChatImages.busy());
 await p.locator('#chat-input').fill('第一段对话的输入草稿');await p.locator('#new-conversation').click();await p.waitForFunction(()=>!document.querySelector('#new-conversation').disabled);
 assert.equal(await p.evaluate(()=>state.conversation.id),first);assert.equal(await p.locator('#chat-input').inputValue(),'第一段对话的输入草稿');assert.equal(await p.evaluate(()=>ChatImages.get().length),1);
 await app.evaluate(()=>globalThis.chatHub.store.addMessage('user','已有的一条消息'));await p.locator('#new-conversation').click();await p.waitForFunction(id=>state.conversation.id!==id,first);
 const second=await p.evaluate(()=>state.conversation.id);assert.equal(await p.locator('#chat-input').inputValue(),'');await p.locator('#chat-input').fill('第二段对话的输入草稿');
 await selectConversation(p,first);assert.equal(await p.locator('#chat-input').inputValue(),'第一段对话的输入草稿');assert.equal(await p.evaluate(()=>ChatImages.get().length),1);await p.evaluate(()=>ChatImages.clear());
 await p.locator('#chat-input').fill('请讨论算法');await p.locator('#send-chat').click();await p.waitForFunction(()=>state.agent.phase==='thinking');
 await selectConversation(p,second);assert.equal(await p.locator('#chat-input').inputValue(),'第二段对话的输入草稿');assert.equal(await p.locator('#stop-chat').isVisible(),false);
 await p.locator('#chat-input').fill('请讨论英语');await p.locator('#send-chat').click();await p.waitForFunction(()=>state.agent.phase==='thinking');
 await app.evaluate(async(_,ids)=>{for(const [id,text] of [[ids[0],'第一段：算法回复'],[ids[1],'第二段：英语回复']]){const a=globalThis.chatHub,r=a.runner(id);await a.onMessage({method:'item/agentMessage/delta',params:{threadId:r.active.threadId,delta:text}});}},[first,second]);
 await p.locator('.message.assistant .bubble').filter({hasText:'第二段：英语回复'}).waitFor();assert.equal(await p.getByText('第一段：算法回复',{exact:true}).count(),0);
 await selectConversation(p,first);await p.locator('.message.assistant .bubble').filter({hasText:'第一段：算法回复'}).waitFor();await p.locator('#stop-chat').click();await p.waitForFunction(()=>!state.agent.busy);assert.equal(await app.evaluate((_,id)=>globalThis.chatHub.publicStatus(id).busy,second),true);
 await p.locator('#chat-input').fill('保留的未发送草稿');await p.locator('[data-edit-message]').first().click();await selectConversation(p,second);await selectConversation(p,first);
 assert.equal(await p.locator('#composer-edit').isVisible(),true);await p.locator('#cancel-message-edit').click();assert.equal(await p.locator('#chat-input').inputValue(),'保留的未发送草稿');
 // A rejected edit must keep both the edit and the ordinary draft it displaced.
 await app.evaluate(()=>{const hub=globalThis.chatHub;hub.chat=async()=>{throw Error('测试：重发失败');};});
 await p.locator('[data-edit-message]').first().click();
 await p.locator('#chat-input').fill('重发失败的修改');await p.locator('#send-chat').click();
 await p.waitForFunction(()=>document.querySelector('#chat-input').value==='重发失败的修改'&&!document.querySelector('#composer-edit').hidden);
 await p.locator('#cancel-message-edit').click();assert.equal(await p.locator('#chat-input').inputValue(),'保留的未发送草稿');
 await app.evaluate(()=>{delete globalThis.chatHub.chat;});

 for(const [trigger,inside] of [['#attach-image','[data-add-image]'],['#project-toggle','[data-project-id][aria-current="true"]'],['#composer-context','[data-reset-context]']]){
  // Keyboard activation keeps tooltip hover timing out of this focus test.
  await p.locator(trigger).focus();await p.keyboard.press('Enter');
  await p.waitForFunction(sel=>document.activeElement.matches(sel),inside);
  await p.keyboard.press('Escape');
  assert.equal(await p.evaluate(()=>document.activeElement.id),trigger.slice(1));
  assert.equal(await p.locator('#toggle-chat').getAttribute('aria-expanded'),'true');
 }

 // A background switch can complete while the native file reader is pending.
 await p.evaluate(()=>{
  const read=FileReader.prototype.readAsDataURL;
  FileReader.prototype.readAsDataURL=function(file){
   FileReader.prototype.readAsDataURL=read;
   window.resumeImageRead=()=>read.call(this,file);
  };
 });
 await p.locator('#chat-image-input').setInputFiles({name:'跨会话.png',mimeType:'image/png',buffer:Buffer.from(image,'base64')});
 await p.waitForFunction(()=>!!window.resumeImageRead);
 await p.evaluate(async id=>{await api('conversation',{action:'select',id});await refresh();},second);
 await p.locator('#nav [data-page="today"]').click();
 await p.evaluate(()=>window.resumeImageRead());await p.waitForFunction(()=>!ChatImages.busy());
 assert.equal(await p.evaluate(()=>ChatImages.get().length),0);
 assert.equal(await p.locator('#toggle-chat').getAttribute('aria-expanded'),'false');
 await p.locator('#nav [data-open-chat-mode]').click();await selectConversation(p,first);
 assert.equal(await p.evaluate(()=>ChatImages.get().at(-1)?.name),'跨会话.png');
 await p.evaluate(()=>ChatImages.clear());

 // Delay the native picker so the app changes conversation before a real document is imported.
 const documentFixture=path.join(data,'课堂提纲.txt');
 fs.writeFileSync(documentFixture,'第一讲的阅读提纲','utf8');
 await app.evaluate(({dialog},fixture)=>{
  const original=dialog.showOpenDialog;
  dialog.showOpenDialog=()=>new Promise(resolve=>{
   globalThis.finishDocumentPicker=()=>{
    dialog.showOpenDialog=original;
    resolve({canceled:false,filePaths:[fixture]});
    delete globalThis.finishDocumentPicker;
   };
  });
 },documentFixture);
 await p.locator('#attach-image').click();await p.locator('[data-add-file]').click();
 await p.waitForFunction(()=>ChatFiles.busy());
 await p.evaluate(async id=>{await api('conversation',{action:'select',id});await refresh();},second);
 await app.evaluate(()=>globalThis.finishDocumentPicker());
 await p.waitForFunction(()=>!ChatFiles.busy());
 assert.equal(await p.evaluate(()=>ChatFiles.get().length),0);
 await selectConversation(p,first);
 assert.equal(await p.evaluate(()=>ChatFiles.get().at(-1)?.name),path.basename(documentFixture));
 await p.evaluate(()=>ChatFiles.clear());

 await p.locator('#conversation-list-toggle').click();await p.locator(`[data-rename="${first}"]`).click();
 const nameInput=p.getByRole('textbox',{name:'对话名称',exact:true});
 await nameInput.fill(' ');await nameInput.press('Enter');assert.equal(await nameInput.getAttribute('aria-invalid'),'true');
 await nameInput.fill('算法学习');await p.getByRole('button',{name:'保存名称',exact:true}).click();
 await p.waitForFunction(()=>state.conversation.title==='算法学习');await p.keyboard.press('Escape');
 await app.evaluate((_,id)=>globalThis.chatHub.runner(id).finish(),second);await p.locator('#conversation-list-toggle').click();await p.locator(`[data-archive="${second}"]`).click();
 await p.locator('#conversation-list-toggle').click();await p.locator('[data-session-tab="archived"]').click();await p.locator(`[data-restore="${second}"]`).click();await p.locator('[data-session-tab="active"]').click();await p.locator('#conversation-search').fill('算法');assert.equal(await p.locator('.conversation-pick').count(),1);await p.keyboard.press('Escape');
 await p.evaluate(async()=>{await api('save',{kind:'goals',record:{title:'用中文理解机器人学习中的重要论文与实验结果',description:'这是测试用的较长目标说明，用来确认窄栏中的段落可以完整换行。'}});await api('save',{kind:'profile',record:{title:'阅读习惯',content:'先读中文概括，再查看英文论文，并记录实验结果与方法的适用条件。'}});const date=new Date().toLocaleDateString('sv-SE');await api('save',{kind:'events',record:{title:'机器人学习论文讨论与实验计划',start:date+'T09:00',end:date+'T10:00',location:'复旦大学图书馆讨论室'}});await refresh();});
 for(const width of [1370,960,760,440]){
  await app.evaluate(({BrowserWindow},width)=>BrowserWindow.getAllWindows()[0].setSize(width,760),width);await p.waitForTimeout(100);
  if(await p.locator('#toggle-chat').getAttribute('aria-expanded')!=='true')await p.locator('#toggle-chat').click();await p.waitForTimeout(120);
  const layout=await p.evaluate(()=>{const m=document.querySelector('#main'),c=document.querySelector('#chat-panel'),f=document.querySelector('#chat-form').getBoundingClientRect(),s=document.querySelector('#send-chat').getBoundingClientRect();return {narrow:innerWidth<=960,mainHidden:m.getAttribute('aria-hidden'),inert:m.inert,overlap:m.getBoundingClientRect().right>c.getBoundingClientRect().left+1,overflow:document.documentElement.scrollWidth>innerWidth,sendInside:s.left>=f.left&&s.right<=f.right,panel:c.clientWidth};});
  assert.equal(layout.overflow,false,JSON.stringify({width,...layout}));assert.equal(layout.sendInside,true);assert.equal(layout.inert,true);assert.equal(layout.mainHidden,'true');assert.ok(layout.panel>=300,'the conversation workspace needs a usable width');
  await p.locator('#conversation-list-toggle').click();const menu=await p.locator('#conversation-browser').boundingBox();assert.ok(menu.x>=0&&menu.x+menu.width<=width);await p.keyboard.press('Escape');assert.equal(await p.locator('#toggle-chat').getAttribute('aria-expanded'),'true','Escape closes a menu before the conversation pane');
  await screenshot(path.join(work,`conversations-${width}${exe?'-packaged':''}.png`));
  await p.locator('#chat-input').fill('切换工作区时保留这份草稿');await p.keyboard.press('Escape');assert.equal(await p.locator('#toggle-chat').getAttribute('aria-expanded'),'false');assert.equal(await p.evaluate(()=>document.activeElement.id),'toggle-chat');await p.locator('#toggle-chat').click();assert.equal(await p.locator('#chat-input').inputValue(),'切换工作区时保留这份草稿');
  for(const section of ['goals','learning','profile','settings','today']){
   await p.locator(`#nav [data-page="${section}"]`).click();await p.waitForFunction(section=>document.querySelector('#main').dataset.page===section,section);
   const bounds=await p.evaluate(()=>{const m=document.querySelector('#main');return {overflow:m.scrollWidth>m.clientWidth+1,inert:m.inert,hidden:m.getAttribute('aria-hidden'),width:m.clientWidth,scrollWidth:m.scrollWidth};});assert.equal(bounds.overflow,false,JSON.stringify({width,section,...bounds}));assert.equal(bounds.inert,false);assert.equal(bounds.hidden,'false');
   assert.equal(await p.locator('#toggle-chat').getAttribute('aria-expanded'),'false','navigation returns to main workspace');if(section==='settings')await screenshot(path.join(work,`workspace-settings-${width}.png`));
  }
  console.log('Verified conversation/navigation layout at '+width+'px');
 }
 await p.evaluate(async()=>{await api('settings',{theme:'dark'});await refresh();});await screenshot(path.join(work,'conversations-dark.png'));
 if(await p.locator('#toggle-chat').getAttribute('aria-expanded')!=='true')await p.locator('#toggle-chat').click();await p.locator('#chat-input').fill('重启后保留这个草稿');await p.waitForTimeout(500);
 const trustedURL=p.url();for(const href of [new URL('pet.html',trustedURL).href,'https://example.com/']){await p.evaluate(href=>{const a=document.createElement('a');a.href=href;document.body.append(a);a.click();a.remove();},href);await p.waitForTimeout(100);assert.equal(p.url(),trustedURL);assert.ok(await p.evaluate(async()=>!!(await api('snapshot')).conversation));}
 await app.close();app=null;p=await launch();assert.equal(await p.locator('#conversation-title').textContent(),'算法学习');assert.equal(await p.locator('#chat-input').inputValue(),'重启后保留这个草稿');assert.ok(await p.locator('.message.user').count());assert.deepEqual(errors,[]);
 console.log(JSON.stringify({passed:true,packaged:!!exe,checks:['conversation lifecycle, rename validation and draft persistence','isolated concurrent replies and stop','failed edit and cancellation restore their drafts','pending image and document imports return to their originating drafts','separate conversation workspace with schedule as default','Escape closes menus and returns keyboard focus','five pages at 1370/960/760/440 and dark mode','menus and send button stay in bounds','untrusted navigation is blocked'],errors}));
}finally{await app?.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
