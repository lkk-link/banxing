const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');

function samePath(a,b){return process.platform==='win32'?a.toLowerCase()===b.toLowerCase():a===b;}
function verifyDirectory(directory){
 const absolute=path.resolve(directory);
 if(absolute===path.parse(absolute).root)throw Error('不能将磁盘根目录作为打包目录');
 if(!fs.statSync(absolute).isDirectory()||fs.lstatSync(absolute).isSymbolicLink()||!samePath(fs.realpathSync(absolute),absolute))throw Error('打包目录不能是链接或重定向目录：'+absolute);
 return absolute;
}
function childOf(directory,name){
 if(!name||name==='.'||name==='..'||/[\\/]/.test(name))throw Error('无效的打包目录名称');
 const child=path.resolve(directory,name);
 if(!samePath(path.dirname(child),directory))throw Error('打包路径超出预期目录');
 return child;
}
function entry(file){try{return fs.lstatSync(file);}catch(error){if(error.code==='ENOENT')return null;throw error;}}
function copy(source,target){
 if(entry(target)?.isSymbolicLink())throw Error('拒绝写入链接目标：'+target);
 if(fs.statSync(source).isDirectory()){
  fs.mkdirSync(target,{recursive:true});
  for(const name of fs.readdirSync(source))copy(path.join(source,name),path.join(target,name));
 }else fs.copyFileSync(source,target);
}
function removeStagingTree(root,directory=root){
 const relative=path.relative(root,directory);
 if(path.isAbsolute(relative)||relative==='..'||relative.startsWith('..'+path.sep))throw Error('暂存清理路径超出预期范围');
 const info=entry(directory);if(!info)return;
 if(info.isSymbolicLink())throw Error('暂存目录含链接，停止自动清理：'+directory);
 if(info.isDirectory()){
  for(const name of fs.readdirSync(directory))removeStagingTree(root,childOf(directory,name));
  fs.rmdirSync(directory);
 }else fs.unlinkSync(directory);
}

// Build before touching the installed application. Backups are deliberately kept.
function publishApp(resourcesDirectory,build){
 const requested=path.resolve(resourcesDirectory);
 if(path.basename(requested)!=='resources')throw Error('应用发布目录必须是桌面程序的 resources 目录');
 verifyDirectory(path.dirname(requested));
 fs.mkdirSync(requested,{recursive:true});
 const resources=verifyDirectory(requested),app=childOf(resources,'app');
 const suffix=new Date().toISOString().replace(/[-:.]/g,'')+'-'+crypto.randomUUID().slice(0,8);
 const staging=childOf(resources,'.app-staging-'+suffix),backup=childOf(resources,'app.previous-'+suffix),lock=childOf(resources,'.app-package.lock');
 let lockHandle,oldMoved=false,published=false,stagingCreated=false;
 try{lockHandle=fs.openSync(lock,'wx');}catch(error){if(error.code==='EEXIST')throw Error('已有打包任务或上次中断的锁文件，请先确认打包任务已退出：'+lock);throw error;}
 const cleanStaging=()=>{
  verifyDirectory(resources);
  if(!samePath(path.dirname(staging),resources)||!path.basename(staging).startsWith('.app-staging-'))throw Error('拒绝清理非暂存目录');
  if(stagingCreated&&entry(staging)){verifyDirectory(staging);removeStagingTree(staging);}
 };
 try{
  fs.writeFileSync(lockHandle,JSON.stringify({pid:process.pid,startedAt:new Date().toISOString()}));
  if(entry(app))verifyDirectory(app);
  fs.mkdirSync(staging);stagingCreated=true;
  build(staging);
  verifyDirectory(resources);verifyDirectory(staging);
  if(entry(backup))throw Error('备份路径已存在，停止更新：'+backup);
  if(entry(app)){verifyDirectory(app);fs.renameSync(app,backup);oldMoved=true;}
  try{fs.renameSync(staging,app);published=true;}
  catch(error){
   if(oldMoved){
    if(entry(app))throw new Error('切换失败且目标目录被其他进程创建。旧程序保留在 '+backup,{cause:error});
    try{fs.renameSync(backup,app);oldMoved=false;}
    catch(restoreError){throw new Error('切换失败，自动恢复也未完成。旧程序完整保留在 '+backup+'；请退出伴行后恢复该目录。',{cause:restoreError});}
   }
   throw error;
  }
  return {app,backup:oldMoved?backup:null};
 }finally{
  try{if(!published)cleanStaging();}
  finally{fs.closeSync(lockHandle);fs.unlinkSync(lock);}
 }
}

function assertExecutableAvailable(executable){
 if(process.platform!=='win32'||!fs.existsSync(executable))return;
 // Windows refuses a writable handle while an executable image is in use.
 // Opening and closing this handle does not modify the file.
 let handle;
 try{handle=fs.openSync(executable,'r+');}
 catch(error){throw new Error('无法更新桌面程序，请从托盘退出伴行，并确认目录可写：'+executable,{cause:error});}
 finally{if(handle!==undefined)fs.closeSync(handle);}
}

function packageApp(){
 const source=path.resolve(__dirname,'..'),target=path.resolve(source,'../伴行桌面'),resources=path.join(target,'resources');
 if(path.basename(target)!=='伴行桌面'||!samePath(path.dirname(target),path.dirname(source)))throw Error('桌面程序目标路径不符合预期');
 fs.mkdirSync(target,{recursive:true});verifyDirectory(target);
 const executable=childOf(target,'伴行.exe');assertExecutableAvailable(executable);
 const dist=path.dirname(require('electron')),lock=require('../package-lock.json');
 const png=require('../lib/icon.cjs').png(),ico=Buffer.alloc(22);
 ico.writeUInt16LE(1,2);ico.writeUInt16LE(1,4);ico[6]=0;ico[7]=0;ico.writeUInt16LE(1,10);ico.writeUInt16LE(32,12);ico.writeUInt32LE(png.length,14);ico.writeUInt32LE(22,18);
 const result=publishApp(resources,staging=>{
  for(const name of ['main.cjs','preload.cjs','package.json','lib','ui','skills'])copy(path.join(source,name),path.join(staging,name));
  if(fs.existsSync(path.join(source,'THIRD_PARTY_NOTICES.md')))copy(path.join(source,'THIRD_PARTY_NOTICES.md'),path.join(staging,'THIRD_PARTY_NOTICES.md'));
  fs.mkdirSync(path.join(staging,'node_modules'),{recursive:true});
  for(const [relative,info] of Object.entries(lock.packages)){
   if(!relative.startsWith('node_modules/')||info.dev)continue;
   const src=path.resolve(source,relative),destination=path.resolve(staging,relative);
   if(!src.startsWith(source+path.sep)||!destination.startsWith(staging+path.sep))throw Error('依赖路径超出应用目录：'+relative);
   if(fs.existsSync(src))copy(src,destination);
  }
  copy(path.join(source,'models'),path.join(staging,'models'));
  // Recheck after the potentially long copy; the app may have been opened meanwhile.
  assertExecutableAvailable(executable);
  if(!process.argv.includes('--app-only')){
   for(const name of fs.readdirSync(dist)){
    if(name==='resources')continue;
    copy(path.join(dist,name),childOf(target,name==='electron.exe'?'伴行.exe':name));
   }
  }
  fs.writeFileSync(childOf(target,'伴行.png'),png);
  fs.writeFileSync(childOf(target,'伴行.ico'),Buffer.concat([ico,png]));
 });
 console.log(JSON.stringify({executable,data:path.join(target,'data'),...result}));
 return result;
}

module.exports={publishApp};
if(require.main===module){try{packageApp();}catch(error){console.error('打包未完成：'+error.message);if(error.cause)console.error(error.cause.message);process.exitCode=1;}}
