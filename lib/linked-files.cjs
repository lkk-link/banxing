const fs=require('node:fs'),path=require('node:path'),{createHash,randomUUID}=require('node:crypto');
const hash=b=>createHash('sha256').update(b).digest('hex');
const sourceKey=file=>process.platform==='win32'?path.resolve(file).toLowerCase():path.resolve(file);
function syncError(e){if(e.code==='ENOENT')return '找不到原文件，可能已移动或删除。恢复到原位置后点击刷新；如果换了位置，请重新导入。';if(['EACCES','EPERM','EBUSY'].includes(e.code))return '暂时无法访问原文件，请保存并关闭占用它的程序后重试。';return String(e.message);}
function regular(file){const full=path.resolve(file);let p=full;for(;;){if(fs.lstatSync(p).isSymbolicLink())throw Error('关联路径包含符号链接或目录联接');const parent=path.dirname(p);if(parent===p)break;p=parent;}if(!fs.statSync(full).isFile())throw Error('原文件不可用');return full;}
function replaceOriginal(store,file,expected,bytes,guard=()=>{}){
 regular(file);if(bytes.length>25*1024*1024)throw Error('修改后的文件超过 25 MB');
 const old=fs.readFileSync(file);if(hash(old)!==expected)throw Error('原文件已被修改，未覆盖。请重新读取原件并合并修改；工作副本已保留。');
 if(fs.existsSync(path.join(path.dirname(file),'~$'+path.basename(file))))throw Error('文件正在 Office 中编辑，请保存并关闭后重试；修改副本已保留。');
 const backup=path.join(store.dir,'file-backups',randomUUID());fs.mkdirSync(backup,{recursive:true});fs.writeFileSync(path.join(backup,path.basename(file)),old,{flag:'wx'});
 const temp=path.join(path.dirname(file),'.banxing-'+randomUUID()+'.tmp');
 try{fs.writeFileSync(temp,bytes,{flag:'wx'});guard();regular(file);if(hash(fs.readFileSync(file))!==expected)throw Error('保存期间原件发生变化，已取消覆盖；修改副本已保留。');fs.renameSync(temp,file);}finally{if(fs.existsSync(temp))fs.unlinkSync(temp);}
 return {saved:true,backup:path.join(backup,path.basename(file)),hash:hash(bytes)};
}
function extend(Documents,{TEXT,SKIP,privateDirectory,privateFile}){
 const proto=Documents.prototype,originalImport=proto.import,originalRead=proto.read,originalSummary=proto.summary;
 proto.persist=function(d){this.store.transaction(()=>this.store.db.run('INSERT OR REPLACE INTO file_imports VALUES (?,?)',[d.id,JSON.stringify(d)]));};
 proto.summary=function(d){return {...originalSummary.call(this,d),linked:!!d.originalPath,syncError:d.syncError||'',syncedAt:d.syncedAt||null};};
 proto.import=async function(source,{projectId=null,conversationId=null}={}){
  if(projectId)this.store.projects.get(projectId);else this.store.conversations.get(conversationId);
  const key=sourceKey(source),owner=projectId?'project:'+projectId:'conversation:'+conversationId;
  return this.exclusive('import:'+owner+':'+key,async()=>{
   const existing=this.all().find(d=>d.originalPath&&sourceKey(d.originalPath)===key&&(projectId?d.projectId===projectId:!d.projectId&&d.conversationId===conversationId));
   if(existing){await this.refresh(existing.id);const d=this.get(existing.id);if(d.syncError)throw Error(d.syncError);return {...this.summary(d),reused:true};}
   const result=await originalImport.call(this,source,{projectId,conversationId}),d=this.get(result.id);d.originalPath=path.resolve(source);for(const f of d.files){f.originalPath=d.kind==='folder'?path.join(d.originalPath,f.relativePath):d.originalPath;f.sourceHash=hash(fs.readFileSync(path.join(this.dir,d.id,f.id+'.source')));}d.syncedAt=new Date().toISOString();this.persist(d);return this.summary(d);
  });
 };
 proto.exclusive=function(id,job){this.jobs??=new Map();const next=(this.jobs.get(id)||Promise.resolve()).catch(()=>{}).then(job);this.jobs.set(id,next);return next.finally(()=>{if(this.jobs.get(id)===next)this.jobs.delete(id);});};
 proto.refresh=async function(id){return this.exclusive(id,async()=>{
  const d=this.get(id);if(!d.originalPath)return false;let changed=false;
  try{
   const candidates=[];let bytes=0,visited=0,skipped=0;const walk=(file,relative='')=>{if(++visited>4000)throw Error('目录项目过多');const stat=fs.lstatSync(file);if(stat.isSymbolicLink()){skipped++;return;}
    if(stat.isDirectory()){if(SKIP.has(path.basename(file).toLowerCase())||privateDirectory(file)){skipped++;return;}for(const name of fs.readdirSync(file))walk(path.join(file,name),relative?relative+'/'+name:name);return;}
    const ext=path.extname(file).slice(1).toLowerCase(),name=path.basename(file);if(!stat.isFile()||(!TEXT.has(ext)&&!['pdf','docx','xlsx','xls'].includes(ext)&&!['Dockerfile','Makefile','LICENSE'].includes(name))||(d.kind==='folder'&&privateFile(file))){skipped++;return;}
    if(stat.size>25*1024*1024||(bytes+=stat.size)>100*1024*1024||candidates.length>=500)throw Error('关联资料超过 500 个文件或 100 MB');regular(file);candidates.push({file,relativePath:relative||name,name,ext});};
   // Reject replacement of the root by a junction, even for an imported folder.
   let p=d.originalPath;for(;;){if(fs.lstatSync(p).isSymbolicLink())throw Error('关联路径不能是符号链接');const parent=path.dirname(p);if(parent===p)break;p=parent;}
   const rootStat=fs.statSync(d.originalPath);if(d.kind==='file'?!rootStat.isFile():!rootStat.isDirectory())throw Error('原位置的文件类型已改变，请重新选择要关联的资料。');walk(d.originalPath);
   const next=[];
   for(const item of candidates){const data=fs.readFileSync(item.file),digest=hash(data),old=d.files.find(f=>f.relativePath===item.relativePath);if(old?.sourceHash===digest&&old.status!=='missing'){next.push(old);continue;}
    changed=true;const f={id:old?.id||randomUUID(),name:item.name,relativePath:item.relativePath,originalPath:item.file,ext:item.ext,size:data.length,sourceHash:digest,chars:0,status:'ready'},copy=path.join(this.dir,d.id,f.id+'.source'),temp=copy+'.refresh';fs.writeFileSync(temp,data);
    try{const text=await this.extract(temp,f.ext);if(text.length>2000000||!text.trim())throw Error('没有可读取的正文，或正文过大');f.chars=text.length;fs.writeFileSync(path.join(this.dir,d.id,f.id+'.txt'),text);}
    catch(e){f.status='unreadable';f.error=String(e.message).slice(0,180);}finally{fs.renameSync(temp,copy);}next.push(f);
   }
   if(next.length!==d.files.length||d.skipped!==skipped||d.syncError)changed=true;d.files=next;d.skipped=skipped;d.syncError='';if(changed){d.syncedAt=new Date().toISOString();this.persist(d);}return changed;
  }catch(e){const error=syncError(e);if(d.syncError!==error){d.syncError=error;this.persist(d);return true;}return changed;}
 });};
 proto.refreshAll=async function(ids=this.all().filter(d=>d.originalPath).map(d=>d.id)){let changed=false;for(const id of [...new Set(ids)])changed=await this.refresh(id)||changed;return changed;};
 proto.read=function(allowed,args={}){
  const errors=allowed.map(id=>this.get(id)).filter(d=>d.syncError).map(d=>({id:d.id,error:d.syncError}));let revision;
  if(args.action==='read'){
   const d=allowed.includes(args.importId)?this.get(args.importId):null;
   if(d?.syncError)return {error:d.syncError,stale:true,nextOffset:null};
   revision=d?.files.find(f=>f.id===args.fileId)?.sourceHash;
   if(args.revision&&revision&&args.revision!==revision)return {changed:true,revision,error:'原文件已更新，请从头读取最新版。',nextOffset:null};
  }
  // A failed refresh must not turn cached search results into apparently current facts.
  const readable=args.action==='search'?allowed.filter(id=>!errors.some(e=>e.id===id)):allowed;
  const result=originalRead.call(this,readable,args);
  if(result.files)result.files=result.files.map(f=>{const error=errors.find(e=>e.id===f.importId);return error?{...f,status:'unavailable',error:error.error}:f;});
  return {...result,...(revision?{revision}:{}),...(errors.length?{syncErrors:errors}:{})};
 };
 proto.prepare=async function(allowed,args,run){if(!allowed.includes(args.importId))throw Error('当前对话无权编辑这份资料');await this.refresh(args.importId);if(run.cancelled)throw Error('对话已停止');const d=this.get(args.importId),f=d.files.find(f=>f.id===args.fileId);if(!f)throw Error('文件不存在');if(!d.originalPath||!f.originalPath)throw Error('旧资料未关联原件，请重新导入一次');if(d.syncError)throw Error('原件同步失败：'+d.syncError);
  run.edits??=new Map();const key=d.id+':'+f.id,previous=run.edits.get(key);if(previous&&args.action!=='rebase')return {...previous.info,sourceChanged:previous.hash!==f.sourceHash};
  regular(f.originalPath);const data=fs.readFileSync(f.originalPath);if(hash(data)!==f.sourceHash)throw Error('原件刚刚发生变化，请重试');const dir=path.join(run.workspace,'files',d.id,f.id,randomUUID());fs.mkdirSync(dir,{recursive:true});const copy=path.join(dir,f.name);fs.writeFileSync(copy,data,{flag:'wx'});
  const info={importId:d.id,fileId:f.id,workingPath:copy,originalName:f.relativePath,sourceHash:f.sourceHash,...(previous?{previousWorkingPath:previous.info.workingPath,mergeRequired:true}:{})};run.edits.set(key,{info,originalPath:f.originalPath,hash:f.sourceHash});return info;
 };
 proto.commit=async function(allowed,args,run){if(!allowed.includes(args.importId))throw Error('当前对话无权保存这份资料');return this.exclusive(args.importId,async()=>{
  const d=this.get(args.importId),f=d.files.find(f=>f.id===args.fileId),edit=run.edits?.get(args.importId+':'+args.fileId);if(!f||!edit||f.originalPath!==edit.originalPath)throw Error('请先 prepare 建立工作副本');regular(edit.info.workingPath);const bytes=fs.readFileSync(edit.info.workingPath);if(hash(bytes)===edit.hash)return {saved:false,unchanged:true};
  // Parse structured formats before committing, so malformed generated files do not replace the original.
  if(['pdf','docx','xlsx','xls'].includes(f.ext))await this.extract(edit.info.workingPath,f.ext);
  const result=replaceOriginal(this.store,edit.originalPath,edit.hash,bytes,()=>{if(run.cancelled)throw Error('对话已停止，未写回原件');});edit.hash=result.hash;edit.info.sourceHash=result.hash;return result;
 }).then(async result=>{await this.refresh(args.importId);return result;});};
}
const editTool=()=>({type:'function',name:'edit_project_files',description:'仅在用户授权修改资料时使用。prepare 提供工作副本；用终端/文件工具编辑并验证，保留原格式；commit 检查冲突、备份并写回原件。原件冲突后用 rebase 取得最新版副本和 previousWorkingPath，阅读比较两者并合并修改后 commit，不能直接用旧副本覆盖新副本。不得直接写原路径。PDF、DOCX、Excel、文本和代码共享此机制，无法可靠保留格式时明确说明。',inputSchema:{type:'object',properties:{action:{type:'string',enum:['prepare','rebase','commit']},importId:{type:'string'},fileId:{type:'string'}},required:['action','importId','fileId'],additionalProperties:false}});
module.exports={extend,hash,regular,replaceOriginal,editTool};
