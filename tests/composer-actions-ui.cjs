const {_electron}=require('playwright-core');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),work=path.resolve(root,'../work');fs.mkdirSync(work,{recursive:true});
let app,p;const checks=[];
async function page(id){await p.locator(`#nav [data-page="${id}"]`).click();await p.waitForFunction(id=>document.querySelector('#main').dataset.page===id,id);}
async function reveal(selector){
 const target=p.locator(selector).first();
 for(let i=0;i<5;i++){
  const closed=target.locator('xpath=ancestor::details[not(@open)]');if(!await closed.count())break;
  await closed.first().locator(':scope > summary').click();
 }
 return target;
}
async function saveEditor(){await p.locator('#save-record').click();await p.locator('#editor').waitFor({state:'hidden'});}
(async()=>{try{
 const exe=process.env.BANXING_PACKAGED_TEST,env={...process.env,COMPANION_TEST:'1',COMPANION_TEST_HIDDEN:'1',COMPANION_DATA_DIR:fs.mkdtempSync(path.join(work,'composer-actions-'))};delete env.ELECTRON_RUN_AS_NODE;
 app=await _electron.launch({executablePath:exe||require('electron'),args:exe?[]:[root],env});p=await app.firstWindow();p.setDefaultTimeout(12000);
 const errors=[];p.on('pageerror',e=>errors.push(e.message));
 await app.evaluate(({BrowserWindow})=>{const w=BrowserWindow.getAllWindows()[0];w.webContents.setBackgroundThrottling(false);w.setSize(1200,850);});
 await p.emulateMedia({reducedMotion:'reduce'});await p.locator('.daily-plan').waitFor();await p.locator('#nav [data-open-chat-mode]').click();
 await p.locator('#chat-input').fill('未连接时也保留草稿');await p.locator('#send-chat').click();
 assert.equal(await p.locator('#chat-input').inputValue(),'未连接时也保留草稿');assert.equal(await p.evaluate(()=>state.messages.length),0);
 await p.locator('#chat-input').fill('   ');assert.equal(await p.locator('#send-chat').isDisabled(),true);
 checks.push('offline send preserves draft and empty input is disabled');

 await app.evaluate(({app})=>{
  const req=process.getBuiltinModule('module').createRequire(app.getAppPath()+'/main.cjs'),{Agent}=req('./lib/agent.cjs');globalThis.protocolCalls=[];
  Agent.prototype.connect=async function(){globalThis.chatHub=this;this.status.connected=true;this.status.loggedIn=true;this.status.models=[{id:'gpt-6-astra',model:'gpt-6-astra',displayName:'GPT-6-Astra',isDefault:true,defaultReasoningEffort:'high',supportedReasoningEfforts:[{reasoningEffort:'high'}]}];this.publish();return this.publicStatus();};
  let n=0;Agent.prototype.request=async function(method,params){globalThis.protocolCalls.push({method,params});return method==='thread/start'?{thread:{id:'actions-thread-'+ ++n}}:method==='turn/start'?{turn:{id:'actions-turn-'+n}}:{};};
 });
 await p.evaluate(async()=>{await api('connect');await refresh();});
 await p.locator('#chat-input').fill('帮我安排学习');await p.locator('#chat-input').press('Shift+Enter');
 assert.equal(await p.evaluate(()=>state.messages.length),0);assert.ok((await p.locator('#chat-input').inputValue()).includes('\n'));
 await p.locator('#chat-input').press('Enter');await p.waitForFunction(()=>state.agent.busy);
 assert.equal(await p.locator('#send-chat').isVisible(),true);assert.equal(await p.locator('#stop-chat').isVisible(),true);
 await p.locator('#chat-input').fill('补充：保留晚上的休息时间');assert.equal(await p.locator('#send-chat').getAttribute('aria-label'),'补充要求');
 await p.locator('#send-chat').click();await p.waitForFunction(()=>state.messages.some(m=>m.role==='user'&&m.text.includes('补充：')));
 assert.ok(await app.evaluate(()=>globalThis.protocolCalls.some(c=>c.method==='turn/steer')));
 await p.locator('#stop-chat').click();await p.waitForFunction(()=>!state.agent.busy);
 assert.equal(await p.locator('#stop-chat').isVisible(),false);assert.equal(await p.locator('#send-chat').isVisible(),true);
 checks.push('Enter sends, Shift+Enter inserts a line, active reply accepts additions and can stop');
 console.log('Verified conversation composer behavior');

 // Goals, actions and schedule use the same real persistence path as the UI.
 await page('goals');await p.locator('[data-add="goals"]').first().click();await p.locator('#field-title').fill('准备数据结构考试');await saveEditor();
 const goal=await p.evaluate(()=>state.goals.find(g=>g.title==='准备数据结构考试').id);
 assert.equal(await p.locator(`details[data-disclosure="goal-${goal}"]`).getAttribute('open'),null);
 await (await reveal(`[data-add="tasks"][data-goal="${goal}"]`)).click();await p.locator('#field-title').fill('整理树与图的错题');await saveEditor();
 const task=await p.evaluate(()=>state.tasks.find(t=>t.title==='整理树与图的错题').id);
 await (await reveal(`[data-check="${task}"]`)).click();await p.waitForFunction(id=>state.tasks.find(t=>t.id===id)?.status==='done',task);
 await (await reveal(`[data-edit="tasks"][data-id="${task}"]`)).click();await p.locator('#field-title').fill('整理树与图的错题集');await saveEditor();
 await (await reveal(`[data-edit="tasks"][data-id="${task}"]`)).click();await p.locator('#archive-record').click();await p.locator('#editor').waitFor({state:'hidden'});await p.waitForFunction(id=>!state.tasks.some(t=>t.id===id),task);
 await (await reveal(`[data-edit="goals"][data-id="${goal}"]`)).click();await p.locator('#archive-record').click();await p.locator('#editor').waitFor({state:'hidden'});await p.waitForFunction(id=>!state.goals.some(g=>g.id===id),goal);
 checks.push('goal/action disclosure, create, edit, complete and archive');
 console.log('Verified goal/action CRUD');

 await page('today');await p.locator('[data-add="events"][data-plan-add]').first().click();await p.locator('#field-title').fill('小组讨论');
 const date=await p.evaluate(()=>new Date().toLocaleDateString('sv-SE'));await p.locator('#field-start').fill(date+'T14:00');await p.locator('#field-end').fill(date+'T15:00');await p.locator('#field-location').fill('图书馆');await saveEditor();
 const event=await p.evaluate(()=>state.events.find(e=>e.title==='小组讨论').id);
 await p.locator(`.plan-entry-button[data-edit="events"][data-id="${event}"]`).click();await p.locator('#field-location').fill('图书馆 201');await saveEditor();assert.equal(await p.evaluate(id=>state.events.find(e=>e.id===id).location,event),'图书馆 201');
 await p.locator(`.plan-entry-button[data-edit="events"][data-id="${event}"]`).click();await p.locator('#archive-record').click();await p.locator('#editor').waitFor({state:'hidden'});await p.waitForFunction(id=>!state.events.some(e=>e.id===id),event);
 checks.push('schedule create, edit and archive from today');

 await page('profile');await p.locator('[data-memory-new]').first().click();await p.locator('#memory-form [name="title"]').fill('学习时间');await p.locator('#memory-form [name="content"]').fill('晚上九点后不安排新的学习任务');
 assert.equal(await p.locator('[data-memory-expiry]').isVisible(),false);
 await p.locator('#memory-form [name="status"]').selectOption('temporary');assert.equal(await p.locator('[data-memory-expiry]').isVisible(),true);
 await p.locator('#memory-form [name="status"]').selectOption('confirmed');assert.equal(await p.locator('[data-memory-expiry]').isVisible(),false);
 await p.locator('#memory-form [type="submit"]').click();await p.locator('#memory-dialog').waitFor({state:'hidden'});
 const memory=await p.evaluate(()=>state.memory.find(m=>m.title==='学习时间').id);
 assert.equal(await p.locator(`[data-memory-edit="${memory}"]`).isVisible(),false);
 await (await reveal(`[data-memory-edit="${memory}"]`)).click();await p.locator('#memory-form [name="content"]').fill('晚上十点后不安排新的学习任务');await p.locator('#memory-form [type="submit"]').click();await p.locator('#memory-dialog').waitFor({state:'hidden'});
 await (await reveal(`[data-memory-forget="${memory}"]`)).click();await p.waitForFunction(id=>!state.memory.some(m=>m.id===id),memory);
 checks.push('personal information create/edit/forget and temporary expiry disclosure');

 // Add a local test article; no feed or model request is performed.
 await app.evaluate(()=>{const s=globalThis.chatHub.store,n=s.getKV('newsV1');n.articles.push({id:'ui-news',sourceId:'ui-source',source:'测试来源',title:'机器人学习的测试资料',summary:'仅用于界面回归的合成资料。',url:'https://example.com/test',publishedAt:new Date().toISOString(),fetchedAt:new Date().toISOString(),category:'科研',kind:'article',saved:false,read:false,hidden:false});s.transaction(()=>s.setKV('newsV1',n));});
 await p.evaluate(()=>refresh());await page('learning');
 assert.equal(await p.locator('[data-news-mark="ui-news"][data-field="saved"]').isVisible(),false);
 await p.locator('[data-news-expand="ui-news"]').click();await p.locator('[data-news-mark="ui-news"][data-field="saved"]').click();await p.waitForFunction(()=>state.news.articles.find(a=>a.id==='ui-news')?.saved);
 await p.locator('#toggle-chat').click();await p.locator('#chat-input').fill('已有草稿');await page('learning');await p.locator('[data-news-discuss="ui-news"]').click();assert.equal(await p.locator('#chat-input').inputValue(),'已有草稿');
 await p.locator('#toggle-chat').click();await p.locator('#chat-input').fill('');await page('learning');await p.locator('[data-news-discuss="ui-news"]').click();assert.ok((await p.locator('#chat-input').inputValue()).includes('机器人学习的测试资料'));assert.equal(await p.evaluate(()=>state.agent.busy),false);await p.locator('#chat-input').fill('');
 checks.push('article details disclose actions, save works, discussing an article protects an existing draft');
 console.log('Verified schedule, personal information and article interactions');

 await page('learning');await p.locator('[data-news-tab="concepts"]').click();await p.locator('[data-learning-tab="interests"]').click();
 await p.locator('#learning-topics').fill('算法\n机器人');await p.locator('#learning-requested').fill('图神经网络');
 await p.evaluate(()=>refresh());assert.equal(await p.locator('#learning-topics').inputValue(),'算法\n机器人');
 await p.locator('#learning-preferences [type="submit"]').click();await p.waitForFunction(()=>state.learning.settings.requestedTerms==='图神经网络');
 await p.locator('#learning-topics').fill('未保存的改动');await p.locator('[data-learning-cancel-preferences]').click();assert.equal(await p.locator('#learning-topics').inputValue(),'算法\n机器人');
 await p.locator('[data-learning-tab="known"]').click();await p.locator('#learning-known-text').fill('二叉树');await p.locator('#learning-known-form [type="submit"]').click();await p.waitForFunction(()=>state.learning.known.some(word=>word.term==='二叉树'));
 await p.locator('[data-news-tab="classics"]').click();const paper=await p.evaluate(()=>state.classicReading.current.paper.id);await p.locator(`[data-classic-read="${paper}"]`).click();await p.waitForFunction(()=>!!state.classicReading.current.readAt);assert.equal(await p.locator('[data-classic-read]').count(),0);
 checks.push('learning preferences save/cancel and survive refresh; known words and classic read state persist');

 await page('settings');await p.locator('[data-settings-tab="general"]').first().click();
 await p.locator('[data-setting="theme"]').selectOption('dark');await p.waitForFunction(()=>state.settings.theme==='dark');assert.equal(await p.locator('html').getAttribute('data-theme'),'dark');
 await p.locator('[data-settings-tab="companion"]').first().click();assert.equal(await p.locator('[data-setting="intervalMinutes"]').count(),0);
 await p.locator('[data-setting="backgroundEnabled"]').check();await p.waitForFunction(()=>state.settings.backgroundEnabled);
 assert.equal(await p.locator('[data-setting="intervalMinutes"]').isVisible(),false);await (await reveal('[data-setting="intervalMinutes"]')).selectOption('240');await p.waitForFunction(()=>state.settings.intervalMinutes===240);
 await p.locator('[data-setting="backgroundEnabled"]').uncheck();await p.waitForFunction(()=>!state.settings.backgroundEnabled);assert.equal(await p.locator('[data-setting="intervalMinutes"]').count(),0);
 await p.locator('[data-settings-tab="account"]').first().click();assert.equal(await p.locator('[data-setting="model"]').isEnabled(),true);
 await p.locator('[data-settings-tab="data"]').first().click();assert.match(await p.locator('#settings-content').innerText(),/不含附件原件/);assert.match(await p.locator('#settings-content').innerText(),/不支持.*恢复/);
 checks.push('settings tabs, saved appearance, dependent reminder fields and accurate export description');

 await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setSize(440,650));await p.waitForTimeout(100);
 for(const tab of ['general','companion','account','data']){await p.locator(`[data-settings-tab="${tab}"]`).first().click();assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&document.querySelector('#main').scrollWidth<=document.querySelector('#main').clientWidth+1),true,tab);}
 await p.locator('#toggle-chat').click();await p.locator('#chat-input').fill('窄窗中的消息');assert.equal(await p.locator('#send-chat').isEnabled(),true);assert.equal(await p.locator('#send-chat').evaluate(el=>el.getAnimations().length),0);
 const bounds=await p.locator('#send-chat').boundingBox();assert.ok(bounds.x>=0&&bounds.x+bounds.width<=440);await app.evaluate(async({BrowserWindow},file)=>{const image=await BrowserWindow.getAllWindows()[0].webContents.capturePage(undefined,{stayHidden:true,stayAwake:true});process.getBuiltinModule('fs').writeFileSync(file,image.toPNG());},path.join(work,'composer-narrow-dark.png'));assert.deepEqual(errors,[]);
 checks.push('narrow dark layout and reduced motion without overflowing controls');
 console.log(JSON.stringify({passed:true,packaged:!!exe,checks,errors}));
}finally{await app?.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
