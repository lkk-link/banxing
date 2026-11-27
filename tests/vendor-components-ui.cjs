const {_electron}=require('playwright-core');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),work=path.resolve(root,'../work');
fs.mkdirSync(work,{recursive:true});
const data=fs.mkdtempSync(path.join(work,'vendor-components-ui-'));

(async()=>{
 let app;
 try{
  const env={...process.env,COMPANION_TEST:'1',COMPANION_TEST_HIDDEN:'1',COMPANION_DATA_DIR:data};delete env.ELECTRON_RUN_AS_NODE;
  const executable=process.env.BANXING_PACKAGED_TEST;
  app=await _electron.launch({executablePath:executable||require('electron'),args:executable?[]:[root],env});
  const page=await app.firstWindow(),errors=[],external=[];page.setDefaultTimeout(12000);
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',request=>{if(/^https?:/.test(request.url()))external.push(request.url());});
  await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setSize(1200,850));
  await page.reload();
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.waitForFunction(()=>customElements.get('wa-tooltip')&&document.querySelectorAll('wa-tooltip').length===3);
  if(await page.locator('#toggle-chat').getAttribute('aria-expanded')!=='true')await page.locator('#toggle-chat').click();
  for(const id of ['new-conversation','attach-image','toggle-chat']){
   const button=page.locator('#'+id),tooltip=page.locator('#tooltip-'+id);
   await button.hover();
   await page.waitForFunction(id=>document.getElementById('tooltip-'+id).open,id);
   assert.equal(await tooltip.locator('[part="body"]').isVisible(),true,`${id} hover tooltip is rendered`);
   assert.equal(await tooltip.textContent(),await button.getAttribute('aria-label'));
   assert.equal(await button.getAttribute('title'),null,'the native title does not duplicate the component');
   await page.keyboard.press('Escape');
   await page.waitForFunction(id=>!document.getElementById('tooltip-'+id).open,id);
   assert.equal(await page.locator('#toggle-chat').getAttribute('aria-expanded'),'true','Escape dismisses the hint before the workspace');
   await page.mouse.move(600,500);await button.focus();
   await page.waitForFunction(id=>document.getElementById('tooltip-'+id).open,id);
   assert.equal(await tooltip.locator('[part="body"]').isVisible(),true,`${id} keyboard tooltip is rendered`);
   await page.keyboard.press('Escape');
   await page.waitForFunction(id=>!document.getElementById('tooltip-'+id).open,id);
   await page.locator('#chat-input').focus();
  }
  const original=await page.locator('#toggle-chat').getAttribute('aria-label');
  await page.locator('#toggle-chat').evaluate(button=>button.setAttribute('aria-label','显示对话'));
  await page.waitForFunction(()=>document.getElementById('tooltip-toggle-chat').textContent==='显示对话');
  await page.locator('#toggle-chat').evaluate((button,label)=>button.setAttribute('aria-label',label),original);
  await page.locator('#new-conversation').hover();
  await page.waitForFunction(()=>document.getElementById('tooltip-new-conversation').open);
  await page.waitForTimeout(160);
  const capture=async name=>{const png=await app.evaluate(async({BrowserWindow})=>(await BrowserWindow.getAllWindows()[0].webContents.capturePage(undefined,{stayHidden:true,stayAwake:true})).toPNG().toString('base64'));fs.writeFileSync(path.join(work,name),Buffer.from(png,'base64'));};
  await capture('vendor-tooltip-light.png');
  await page.evaluate(async()=>{await api('settings',{theme:'dark'});await refresh();});
  await page.waitForFunction(()=>document.documentElement.dataset.theme==='dark');
  await page.locator('#new-conversation').hover();
  await page.waitForTimeout(160);
  await capture('vendor-tooltip-dark.png');
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  console.log(JSON.stringify({tooltipVersion:require('@awesome.me/webawesome/package.json').version,buttons:3,hover:true,focus:true,escape:true,dynamicLabel:true,externalRequests:external.length,pageErrors:errors.length}));
 }finally{if(app)await app.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
