const path=require('node:path'),{createHash}=require('node:crypto');
const intervals=[1,2,4,7,15,30];
const day=(d=new Date())=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
function validDate(value){if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)||day(new Date(value+'T12:00:00'))!==value)throw Error('学习日期应为有效的 YYYY-MM-DD');return value;}
function addDays(value,n){const d=new Date(value+'T12:00:00');d.setDate(d.getDate()+n);return day(d);}
function normalize(input){
 const course=String(input.course||'').trim(),topic=String(input.topic||'').trim(),notes=String(input.notes||'').trim(),learned=validDate(input.learned);
 if(!course||!topic||course.length>100||topic.length>1000||notes.length>2000)throw Error('请提供课程、学习内容和有效的笔记位置');
 const offsets=input.intervals||intervals;if(!Array.isArray(offsets)||!offsets.length||offsets.length>12||offsets.some((n,i)=>!Number.isInteger(n)||n<1||n>730||i&&n<=offsets[i-1]))throw Error('复习间隔应为递增的正整数天数');
 const completed=input.completed||[];if(!Array.isArray(completed)||completed.some(n=>!Number.isInteger(n)||n<1||n>offsets.length))throw Error('完成轮次无效');
 return {id:createHash('sha256').update(JSON.stringify([course,learned,topic])).digest('hex').slice(0,24),course,topic,notes,learned,rounds:offsets.map((offset,i)=>({due:addDays(learned,offset),done:completed.includes(i+1),completedAt:null})),source:input.source||null};
}
function parseWorkbook(file){
 const X=require('xlsx'),b=X.readFile(file,{cellFormula:true,sheetRows:2001}),records=[];
 for(const name of b.SheetNames){const s=b.Sheets[name];if(s.A8?.v!=='学习日期'||s.B8?.v!=='学习内容'||s.J8?.v!=='第1次完成')continue;
  const offsets=['D','E','F','G','H','I'].map(c=>s[c+'5']?.v),end=X.utils.decode_range(s['!fullref']||s['!ref']).e.r+1;if(end>2000)throw Error('复习表过长，请拆分后导入');
  for(let row=9;row<=end;row++){const a=s['A'+row]?.v,topic=s['B'+row]?.v;if(!a&&!topic)continue;if(!a||!topic)throw Error(name+' 第 '+row+' 行缺少学习日期或内容');
   const d=typeof a==='number'?X.SSF.parse_date_code(a,{date1904:!!b.Workbook?.WBProps?.date1904}):null;
   const learned=d?`${d.y}-${String(d.m).padStart(2,'0')}-${String(d.d).padStart(2,'0')}`:a;
   const completed=['J','K','L','M','N','O'].flatMap((c,i)=>s[c+row]?.v==='已完成'?[i+1]:[]);
   // Only this known date-offset template is reconstructed; custom formulas need explicit review.
   for(let i=0;i<6;i++){const col='DEFGHI'[i],cell=s[col+row],expected=addDays(validDate(learned),offsets[i]);if(cell?.f&&!cell.f.includes('$A'+row+'+'+col+'$5'))throw Error(name+' 第 '+row+' 行使用了不同的复习规则，请先核对');if(!cell?.f&&typeof cell?.v==='number'){const actual=X.SSF.parse_date_code(cell.v,{date1904:!!b.Workbook?.WBProps?.date1904});if(!actual||`${actual.y}-${String(actual.m).padStart(2,'0')}-${String(actual.d).padStart(2,'0')}`!==expected)throw Error('手动复习日期与间隔不同，请先核对');}}
   records.push(normalize({course:String(s.B2?.v||name),topic:String(topic),notes:String(s['C'+row]?.v||''),learned,intervals:offsets,completed,source:{sheet:name,row}}));
  }
 }
 if(!records.length)throw Error('未识别到学习日期、学习内容及六轮完成打卡的复习表，请先读取并核对格式');return records;
}
class StudyReviews{
 constructor(store){this.store=store;}
 async sync(){
  const sources=this.store.getKV('studyReviewSourcesV1')||[],errors=[];let changed=false;
  for(const source of sources){try{await this.store.documents.refresh(source.importId);const d=this.store.documents.get(source.importId),f=d.files.find(f=>f.id===source.fileId);if(d.syncError||!f)throw Error(d.syncError||'复习原文件已移走或删除');if(source.hash===f.sourceHash)continue;
   const records=parseWorkbook(path.join(this.store.documents.dir,d.id,f.id+'.source')).map(r=>({...r,source:{...r.source,...source,hash:f.sourceHash}}));const all=this.all(),key=r=>r.source?.importId===source.importId&&r.source?.fileId===source.fileId;
   for(const r of records){const old=all.find(x=>x.id===r.id);if(old?.archived)r.archived=true;}this.save([...all.filter(r=>!key(r)),...records]);source.hash=f.sourceHash;changed=true;
  }catch(e){errors.push({importId:source.importId,error:e.message});}}
  if(changed)this.store.transaction(()=>this.store.setKV('studyReviewSourcesV1',sources));if(JSON.stringify(errors)!==JSON.stringify(this.store.getKV('studyReviewSyncErrors')||[])){this.store.transaction(()=>this.store.setKV('studyReviewSyncErrors',errors));changed=true;}return changed;
 }
 async linkedWrite(source,makeChanges,guard){
  const docs=this.store.documents;await docs.refresh(source.importId);const result=await docs.exclusive(source.importId,async()=>{const d=docs.get(source.importId),f=d.files.find(f=>f.id===source.fileId);if(d.syncError||!f?.originalPath)throw Error('无法写回复习原件，请检查关联文件');if(f.ext!=='xlsx')throw Error('写回复习表需要 XLSX 格式');const file=path.join(docs.dir,d.id,f.id+'.source'),change=makeChanges(file);const bytes=await require('./review-workbook.cjs').patch(file,change.sheet,change.changes);return require('./linked-files.cjs').replaceOriginal(this.store,f.originalPath,f.sourceHash,bytes,guard);});await this.sync();return result;
 }
 async act(p,allowed=[],guard=()=>{}){
  await this.sync();guard();
  if(p.action==='import'){if(!allowed.includes(p.importId))throw Error('当前对话无权读取这份资料');await this.store.documents.refresh(p.importId);guard();const d=this.store.documents.get(p.importId),f=d.files.find(f=>f.id===p.fileId);if(d.syncError)throw Error(d.syncError);if(!f)throw Error('文件不存在');
   if(d.originalPath){const sources=this.store.getKV('studyReviewSourcesV1')||[];if(!sources.some(x=>x.importId===d.id&&x.fileId===f.id)){sources.push({importId:d.id,fileId:f.id});this.store.transaction(()=>this.store.setKV('studyReviewSourcesV1',sources));}await this.sync();const errors=this.store.getKV('studyReviewSyncErrors')||[];if(errors.length)throw Error(errors.map(e=>e.error).join('；'));return {saved:true,linked:true,...this.snapshot()};}}
  const row=this.all().find(r=>r.id===p.id);
  if(p.action==='complete'&&row?.source?.importId&&this.store.documents.get(row.source.importId).originalPath){if(!Number.isInteger(p.round)||!row.rounds[p.round-1])throw Error('完成轮次无效');if(row.rounds[p.round-1].done)return {saved:false,alreadyCompleted:true,...this.snapshot()};if(row.rounds.findIndex(x=>!x.done)!==p.round-1)throw Error('请先核对前一轮完成情况');
   const result=await this.linkedWrite(row.source,file=>{const current=parseWorkbook(file).find(r=>r.id===row.id);if(!current||current.rounds.findIndex(x=>!x.done)!==p.round-1)throw Error('原表记录或完成轮次已改变，请重新读取');return {sheet:current.source.sheet,changes:{['JKLMNO'[p.round-1]+current.source.row]:'已完成'}};},guard);return {...result,...this.snapshot()};}
  if(p.action==='add'){const record=normalize(p.record||{}),existing=this.all().find(r=>r.id===record.id);if(existing)return {saved:false,alreadyExists:true,...this.snapshot()};const linked=this.all().find(r=>r.course===record.course&&r.source?.importId&&this.store.documents.get(r.source.importId).originalPath);if(linked){const result=await this.linkedWrite(linked.source,file=>require('./review-workbook.cjs').newRow(file,record),guard);return {...result,...this.snapshot()};}}
  guard();return this.dispatch(p,allowed);
 }
 all(){return this.store.getKV('studyReviewsV1')||[];}
 save(records){this.store.transaction(()=>this.store.setKV('studyReviewsV1',records));}
 merge(records){const all=this.all();for(const r of records){const old=all.find(x=>x.id===r.id);if(old){if(JSON.stringify(old.rounds.map(x=>x.due))!==JSON.stringify(r.rounds.map(x=>x.due)))throw Error('已有记录的复习日期不同，请先核对');r.rounds=r.rounds.map((x,i)=>old.rounds[i].done?old.rounds[i]:x);Object.assign(old,r);}else all.push(r);}if(all.length>2000)throw Error('学习记录超过 2000 条');this.save(all);return {saved:records.length,...this.snapshot()};}
 snapshot(now=new Date()){
  const date=day(now),all=this.all(),pending=all.filter(r=>!r.archived).flatMap(r=>{const round=r.rounds.findIndex(x=>!x.done);return round<0?[]:[{id:r.id,course:r.course,topic:r.topic,notes:r.notes,learned:r.learned,round:round+1,due:r.rounds[round].due}];}).sort((a,b)=>a.due.localeCompare(b.due)||a.course.localeCompare(b.course));
  return {date,total:all.filter(r=>!r.archived).length,today:pending.filter(r=>r.due===date),overdue:pending.filter(r=>r.due<date),upcomingCount:pending.filter(r=>r.due>date).length,syncErrors:this.store.getKV('studyReviewSyncErrors')||[]};
 }
 summary(now=new Date()){const s=this.snapshot(now);if(s.syncErrors.length)return '复习表同步失败，请检查原文件：'+s.syncErrors.map(e=>e.error).join('；');if(!s.total)return '';const line=r=>`${r.course}：${r.topic}${r.notes?'（'+r.notes+'）':''}，第 ${r.round} 次`;
  return ['今天要复习：'+(s.today.length?s.today.map(line).join('；'):'今天没有新到期内容。'),...(s.overdue.length?['之前未完成：'+s.overdue.map(r=>line(r)+'，原定 '+r.due).join('；')]:[])].join('\n');
 }
 dispatch(p,allowed=[]){
  if(p.action==='read')return {...this.snapshot(),records:this.all()};
  if(p.action==='import'){if(!allowed.includes(p.importId))throw Error('当前对话无权读取这份资料');const d=this.store.documents.get(p.importId),f=d.files.find(f=>f.id===p.fileId);if(!f||!['xlsx','xls'].includes(f.ext))throw Error('请选择 Excel 复习表');return this.merge(parseWorkbook(path.join(this.store.documents.dir,d.id,f.id+'.source')).map(r=>({...r,source:{...r.source,importId:d.id,fileId:f.id}})));}
  if(p.action==='add')return this.merge([normalize(p.record||{})]);
  const all=this.all(),r=all.find(r=>r.id===p.id);if(!r)throw Error('学习记录不存在');
  if(p.action==='complete'){if(!Number.isInteger(p.round)||!r.rounds[p.round-1])throw Error('请指定已完成的复习轮次');const index=p.round-1;if(r.rounds[index].done)return {saved:false,alreadyCompleted:true,...this.snapshot()};if(index!==r.rounds.findIndex(x=>!x.done))throw Error('请先核对前一轮完成情况');r.rounds[index]={...r.rounds[index],done:true,completedAt:new Date().toISOString()};}
  else if(p.action==='archive')r.archived=true;else throw Error('未知复习操作');this.save(all);return {saved:true,...this.snapshot()};
 }
}
const tool=background=>({type:'function',name:'manage_study_reviews',description:'维护滚动复习学习记录。read 返回今天、旧的未完成项和完整记录；import 从当前对话可读的 Excel 复习表提取学习记录及打卡；add 在用户明确提供新课内容后新增；complete 仅在用户明确报告已完成时记录指定轮次，每次一轮；archive 停止某条记录。学习记录不是普通待办，不能把所有条目复制为 tasks，也不能把未来轮次都建为行动。关联原 Excel 后，complete 将对应轮次打卡写回原表；add 为已有课程追加记录并保留模板公式；用户在原表保存的修改会同步更新清单。',inputSchema:{type:'object',properties:{action:{type:'string',enum:background?['read']:['read','import','add','complete','archive']},importId:{type:'string'},fileId:{type:'string'},id:{type:'string'},round:{type:'integer',minimum:1},record:{type:'object',properties:{course:{type:'string'},topic:{type:'string'},learned:{type:'string'},notes:{type:'string'},intervals:{type:'array',items:{type:'integer'}},completed:{type:'array',items:{type:'integer'}}}}},required:['action'],additionalProperties:false}});
module.exports={StudyReviews,parseWorkbook,normalize,tool};
