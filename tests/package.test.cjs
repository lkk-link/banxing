const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {publishApp}=require('../scripts/package.cjs');
const work=path.resolve(__dirname,'../../work');
function fixture(){
 fs.mkdirSync(work,{recursive:true});const root=fs.mkdtempSync(path.join(work,'package-transaction-'));
 const resources=path.join(root,'resources'),app=path.join(resources,'app'),data=path.join(root,'data');
 fs.mkdirSync(app,{recursive:true});fs.mkdirSync(data);
 fs.writeFileSync(path.join(app,'main.cjs'),'original application');fs.writeFileSync(path.join(app,'obsolete.js'),'old file');
 fs.writeFileSync(path.join(data,'private-record.txt'),'user data sentinel');return {root,resources,app,data};
}
function assertData(f){assert.equal(fs.readFileSync(path.join(f.data,'private-record.txt'),'utf8'),'user data sentinel');}
function noTemporaryFiles(f){assert.equal(fs.readdirSync(f.resources).some(n=>n.startsWith('.app-staging-')||n==='.app-package.lock'),false);}

test('app publication replaces a complete tree, keeps the previous version and leaves data intact',()=>{
 const f=fixture();const result=publishApp(f.resources,stage=>{fs.writeFileSync(path.join(stage,'main.cjs'),'new application');fs.mkdirSync(path.join(stage,'ui'));fs.writeFileSync(path.join(stage,'ui','index.html'),'<main>new interface</main>');});
 assert.equal(fs.readFileSync(path.join(f.app,'main.cjs'),'utf8'),'new application');
 assert.equal(fs.existsSync(path.join(f.app,'obsolete.js')),false,'old removed resources must not leak into the new app');
 assert.equal(fs.readFileSync(path.join(result.backup,'main.cjs'),'utf8'),'original application');
 assert.equal(fs.existsSync(path.join(result.backup,'obsolete.js')),true);assertData(f);noTemporaryFiles(f);
});

test('failed copying preserves the installed version and removes only its staging directory',()=>{
 const f=fixture();assert.throws(()=>publishApp(f.resources,stage=>{fs.writeFileSync(path.join(stage,'partial'),'incomplete');throw Error('simulated disk write failure');}),/simulated disk write failure/);
 assert.equal(fs.readFileSync(path.join(f.app,'main.cjs'),'utf8'),'original application');assert.deepEqual(fs.readdirSync(f.resources),['app']);assertData(f);noTemporaryFiles(f);
});

test('a failed final rename rolls back the installed application',()=>{
 const f=fixture(),rename=fs.renameSync;
 fs.renameSync=(from,to)=>{if(path.basename(from).startsWith('.app-staging-')&&to===f.app){const error=Error('simulated Windows directory lock');error.code='EPERM';throw error;}return rename(from,to);};
 try{assert.throws(()=>publishApp(f.resources,stage=>fs.writeFileSync(path.join(stage,'main.cjs'),'new application')),/simulated Windows directory lock/);}
 finally{fs.renameSync=rename;}
 assert.equal(fs.readFileSync(path.join(f.app,'main.cjs'),'utf8'),'original application');assert.deepEqual(fs.readdirSync(f.resources),['app']);assertData(f);noTemporaryFiles(f);
});

test('a concurrent package lock is rejected without touching data',()=>{
 const f=fixture(),lock=path.join(f.resources,'.app-package.lock');fs.writeFileSync(lock,'another package task');
 assert.throws(()=>publishApp(f.resources,()=>assert.fail('build should not start')),/已有打包任务/);
 assert.equal(fs.readFileSync(lock,'utf8'),'another package task');assertData(f);fs.unlinkSync(lock);
});

test('a redirected app directory is rejected without touching data',t=>{
 const f=fixture();
 const old=path.join(f.resources,'old-app');fs.renameSync(f.app,old);
 try{fs.symlinkSync(f.data,f.app,process.platform==='win32'?'junction':'dir');}
 catch(error){if(error.code==='EPERM'){t.skip('Windows policy prevents creating the test directory junction');return;}throw error;}
 assert.throws(()=>publishApp(f.resources,()=>assert.fail('build should not start')),/链接或重定向/);assertData(f);
 assert.equal(fs.lstatSync(f.app).isSymbolicLink(),true);noTemporaryFiles(f);
});
