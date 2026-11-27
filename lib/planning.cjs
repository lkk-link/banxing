const {randomUUID,createHash}=require('node:crypto');
const copy=x=>JSON.parse(JSON.stringify(x));
const pad=x=>String(x).padStart(2,'0');
const day=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const stamp=d=>day(d)+'T'+pad(d.getHours())+':'+pad(d.getMinutes());
function date(s,withTime=false){if(typeof s!=='string'||!(withTime?/^\d{4}-\d\d-\d\dT\d\d:\d\d$/:/^\d{4}-\d\d-\d\d$/).test(s))throw Error('日期格式不正确');const d=new Date(s+(withTime?'':'T00:00'));if(!Number.isFinite(+d)||(withTime?stamp(d):day(d))!==s)throw Error('日期不存在');return d;}
function integer(x,min,max,label){if(!Number.isInteger(x)||x<min||x>max)throw Error(label+'范围不正确');return x;}
function text(s,max=1000){if(typeof s!=='string'||s.length>max)throw Error('文本格式不正确');return s.trim();}
const overlap=(a,b)=>a.start<b.end&&b.start<a.end;
const minutes=b=>(+date(b.end,true)-date(b.start,true))/60000;
function occurrences(events,from,to){const out=[];for(const e of events){if(!e.recurring){if(date(e.start,true)<to&&date(e.end,true)>from)out.push({...e,fixed:true});continue;}const d=new Date(from);d.setHours(0,0,0,0);while(d<to){const y=day(d);if(d.getDay()===e.weekday&&(!e.startDate||y>=e.startDate)&&(!e.endDate||y<=e.endDate))out.push({...e,start:y+'T'+e.startTime,end:y+'T'+e.endTime,fixed:true});d.setDate(d.getDate()+1);}}return out;}
function initial(){return {schema:1,revision:0,phases:[],details:{},blocks:[],conditions:{weekly:[],exceptions:[],bufferMinutes:null},feedback:[],drafts:[],changes:[],versions:[]};}
class Planning{
 constructor(store){this.store=store;const old=store.getKV('planningV1');if(!old){const s=initial();for(const t of store.list('tasks'))if(t.scheduled)s.blocks.push(this.legacy(t));store.transaction(()=>store.setKV('planningV1',s));}}
 state(){return copy(this.store.getKV('planningV1'));}
 context(){const s=this.snapshot();return {conditions:s.conditions,phases:s.phases,details:s.details,blocks:s.blocks.filter(b=>b.status!=='cancelled'),feedback:s.feedback.slice(-12),health:s.health,capacity:s.capacity,changes:s.changes,drafts:s.drafts.slice(-2)};}
 legacy(t){return {id:'legacy:'+t.id,taskId:t.id,title:t.title,start:t.scheduled,end:stamp(new Date(+date(t.scheduled,true)+t.duration*60000)),location:'',locked:false,source:'legacy',status:t.status==='done'?'done':'planned'};}
 data(s){const {drafts,changes,versions,revision,...data}=s;return data;}
 fingerprint(s=this.state()){return createHash('sha256').update(JSON.stringify({data:this.data(s),goals:this.store.list('goals',true),tasks:this.store.list('tasks',true),events:this.store.list('events',true),context:this.store.getKV('planningContext')||''})).digest('hex');}
 health(now=new Date()){return require('./planning-health.cjs').health(this,now);}
 needsPlan(now=new Date()){return require('./planning-health.cjs').needsPlan(this,now);}
 eligible(t,s=this.state()){return require('./planning-health.cjs').eligible(this,t,s);}
 capture(){const s=this.state();return {blocks:copy(s.blocks),events:copy(this.store.list('events')),tasks:copy(this.store.list('tasks')),feedback:copy(s.feedback)};}
 recordVersion(label,before){const s=this.state();s.versions.push({id:randomUUID(),createdAt:new Date().toISOString(),label,...this.capture(),beforeBlocks:before?.blocks||[],beforeEvents:before?.events||[]});this.store.setKV('planningV1',s);}
 snapshot(now=new Date()){const s=this.state();return {...s,health:this.health(now),capacity:require('./planning-health.cjs').capacity(this,now,s),drafts:s.drafts.slice(-8),changes:s.changes.slice(-15).map(({before,afterFingerprint,taskBefore,taskAfter,...c})=>c),versions:s.versions.slice(-100)};}
 syncTask(t,before){const s=this.state();if(!s)return;const phaseId=s.details[t.id]?.phaseId;if(phaseId&&!t.archived&&!s.phases.some(x=>x.id===phaseId&&x.goalId===t.goalId))throw Error('行动仍关联原目标的阶段，请先调整所属阶段再更换目标');const blocks=s.blocks.filter(b=>b.taskId===t.id&&b.status!=='cancelled');const changed=!before||t.scheduled!==before.scheduled||t.duration!==before.duration;
  if(changed){if(blocks.some(b=>b.source!=='legacy')){if(t.scheduled!==before?.scheduled)throw Error('这项行动已有分段计划，请在计划工具中调整时段');}
   else{s.blocks=s.blocks.filter(b=>b.taskId!==t.id||b.source!=='legacy');if(t.scheduled)s.blocks.push(this.legacy(t));}}
  if(t.status==='done')for(const b of s.blocks.filter(b=>b.taskId===t.id&&b.status!=='cancelled'))b.status='done';
  else if(before?.status==='done')for(const b of s.blocks.filter(b=>b.taskId===t.id&&b.status==='done'))b.status='planned';
  this.store.setKV('planningV1',s);
 }
 commit(label,fn,actor='user'){return this.store.transaction(()=>{const s=this.state(),before=copy(this.data(s)),taskBefore=this.store.list('tasks',true);const result=fn(s);s.revision++;this.store.setKV('planningV1',s);const taskAfter=this.store.list('tasks',true);const changed=taskAfter.filter(t=>JSON.stringify(t)!==JSON.stringify(taskBefore.find(b=>b.id===t.id)));const id=randomUUID(),createdAt=new Date().toISOString();
   s.changes.push({id,label:text(label),actor,createdAt,before,taskBefore:taskBefore.filter(t=>changed.some(c=>c.id===t.id)),taskAfter:changed,afterFingerprint:this.fingerprint(s),undone:false});
   if(result?.draftId)s.drafts.find(d=>d.id===result.draftId).appliedChangeId=id;
s.versions.push({id,createdAt,label,blocks:copy(s.blocks),events:copy(this.store.list('events')),tasks:copy(this.store.list('tasks')),feedback:copy(s.feedback),beforeBlocks:copy(before.blocks)});this.store.setKV('planningV1',s);return {saved:true,changeId:id,...result};});}
 undo(id,actor='user'){const s=this.state(),c=s.changes.find(c=>c.id===id);if(!c||c.undone)throw Error('调整不存在或已经回退');if(this.fingerprint(s)!==c.afterFingerprint)throw Error('已有后续数据变化，不能直接覆盖；请重新读取并讨论恢复范围');
  return this.store.transaction(()=>{for(const before of c.taskBefore){const current=this.store.get('tasks',before.id);const row={...before,version:current.version+1,updatedAt:new Date().toISOString()};this.store.write('tasks',row);this.store.log('tasks',row.id,current,row,actor,'回退：'+c.label);}
   const restored={...s,...copy(c.before),revision:s.revision+1};restored.changes.find(x=>x.id===id).undone=true;restored.versions.push({id:randomUUID(),createdAt:new Date().toISOString(),label:'回退：'+c.label,blocks:copy(restored.blocks),events:copy(this.store.list('events')),tasks:copy(this.store.list('tasks')),feedback:copy(restored.feedback),beforeBlocks:copy(s.blocks)});this.store.setKV('planningV1',restored);return {saved:true,undone:id};});}
 phase(p,actor){const goal=this.store.get('goals',p.goalId);if(!goal||goal.archived)throw Error('阶段所属目标不存在');return this.commit(p.id?'调整阶段':'新增阶段',s=>{const old=p.id?s.phases.find(x=>x.id===p.id):null;if(p.id&&!old)throw Error('阶段不存在');if(old&&old.goalId!==p.goalId)throw Error('阶段不能更换所属目标');const title=text(p.title,200);if(!title)throw Error('请填写阶段名称');if(p.due)date(p.due);const row={id:old?.id||randomUUID(),goalId:p.goalId,title,success:text(p.success||''),due:p.due||'',status:p.status||'active'};if(!['active','completed','paused'].includes(row.status))throw Error('阶段状态不正确');s.phases=s.phases.filter(x=>x.id!==row.id);s.phases.push(row);return {phase:row};},actor);}
 configure(p,actor){const t=this.store.get('tasks',p.taskId);if(!t||t.archived)throw Error('行动不存在');return this.commit('更新行动工作量与依赖',s=>{const old=s.details[t.id]||{},d={...old,...p};delete d.taskId;
   d.phaseId=d.phaseId||'';if(d.phaseId&&!s.phases.some(x=>x.id===d.phaseId&&x.goalId===t.goalId))throw Error('阶段必须属于行动的目标');
   for(const k of ['estimateMinutes','remainingMinutes']){if(d[k]===undefined)d[k]=null;if(d[k]!==null)integer(d[k],0,100000,k);}
   d.chunkMinutes=integer(d.chunkMinutes??45,5,480,'每段工作时长');d.splittable=d.splittable??true;if(typeof d.splittable!=='boolean')throw Error('是否拆分必须是开关');
   d.estimateSource=d.estimateSource||'待确认';if(!['用户提供','模型估计','待确认'].includes(d.estimateSource))throw Error('工作量来源无效');
   d.location=text(d.location||'',300);d.success=text(d.success||'');if(d.dependsOn!==undefined&&!Array.isArray(d.dependsOn))throw Error('前置行动必须是列表');d.dependsOn=[...new Set(d.dependsOn||[])];if(d.dependsOn.length>50)throw Error('前置行动过多');
   for(const id of d.dependsOn){const dep=this.store.get('tasks',id);if(!dep||dep.archived||id===t.id)throw Error('前置行动不存在或指向自己');}
   d.updatedAt=new Date().toISOString();s.details[t.id]=d;const visiting=new Set(),done=new Set();const visit=id=>{if(visiting.has(id))throw Error('行动依赖形成了循环');if(done.has(id))return;visiting.add(id);for(const dep of s.details[id]?.dependsOn||[])visit(dep);visiting.delete(id);done.add(id);};for(const id of Object.keys(s.details))visit(id);
   return {detail:d};},actor);}
 conditions(p,actor){const validateWindows=rows=>{if(!Array.isArray(rows)||rows.length>100)throw Error('时间区间列表无效');return rows.map(w=>{if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(w.start)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(w.end)||w.start>=w.end)throw Error('可用区间必须在同一天且结束晚于开始');return {start:w.start,end:w.end};});};
  if(!Array.isArray(p.weekly)||!Array.isArray(p.exceptions))throw Error('请提供每周可用时间与日期例外');const weekly=p.weekly.map(w=>({...validateWindows([w])[0],weekday:integer(w.weekday,0,6,'星期')}));
  const exceptions=p.exceptions.map(x=>{date(x.date);return {date:x.date,windows:validateWindows(x.windows)};});if(new Set(exceptions.map(x=>x.date)).size!==exceptions.length)throw Error('日期例外重复');
  const bufferMinutes=integer(p.bufferMinutes,0,180,'休息与转场缓冲');for(let wd=0;wd<7;wd++){const ws=weekly.filter(x=>x.weekday===wd).sort((a,b)=>a.start.localeCompare(b.start));if(ws.some((w,i)=>i&&ws[i-1].end>w.start))throw Error('每周可用时间不能重叠');}for(const x of exceptions){const ws=[...x.windows].sort((a,b)=>a.start.localeCompare(b.start));if(ws.some((w,i)=>i&&ws[i-1].end>w.start))throw Error('日期例外时间不能重叠');}
  return this.commit('更新可安排时间与缓冲',s=>{s.conditions={weekly,exceptions,bufferMinutes};return {conditions:s.conditions};},actor);}
 windows(s,from,to,now){const out=[],d=new Date(from);while(d<to){const y=day(d),ex=s.conditions.exceptions.find(x=>x.date===y),ws=ex?ex.windows:s.conditions.weekly.filter(w=>w.weekday===d.getDay());for(const w of ws){const start=new Date(Math.max(+date(y+'T'+w.start,true),+now)),end=date(y+'T'+w.end,true);start.setSeconds(0,0);if(start<now)start.setMinutes(start.getMinutes()+1);if(start<end)out.push({start:stamp(start),end:stamp(end)});}d.setDate(d.getDate()+1);}return out.sort((a,b)=>a.start.localeCompare(b.start));}
 deadline(t,s){const g=this.store.get('goals',t.goalId),phase=s.phases.find(p=>p.id===s.details[t.id]?.phaseId);return [t.due,g?.due,phase?.due].filter(Boolean).map(d=>d.length===10?d+'T23:59':d).sort()[0]||'9999-12-31T23:59';}
 draft(p,now=new Date()){const from=date(p.from),last=date(p.to),to=new Date(last);to.setDate(to.getDate()+1);if(last<from||(to-from)/864e5>90)throw Error('一次可规划 1–90 天');if(day(last)<day(now))throw Error('不能重排过去日期');const s=this.state(),all=this.store.list('tasks'),selected=p.taskIds||all.filter(t=>this.eligible(t,s)).map(t=>t.id);if(!Array.isArray(selected)||selected.length>200)throw Error('请选择有效行动');for(const id of selected){const t=all.find(t=>t.id===id);if(!t)throw Error('行动不存在');if(!this.eligible(t,s))throw Error('行动或所属目标、阶段已暂停、完成或关联失效，请先恢复或修正');}const invalid=new Set(this.health(now).map(x=>x.blockId));
  const issues=[],blocks=[],replaceIds=s.blocks.filter(b=>selected.includes(b.taskId)&&b.status==='planned'&&!b.locked&&(!p.preserveExisting||invalid.has(b.id))&&date(b.start,true)>=now&&date(b.start,true)>=from&&date(b.start,true)<to).map(b=>b.id);
  const existing=s.blocks.filter(b=>!replaceIds.includes(b.id)&&b.status!=='cancelled'&&all.some(t=>t.id===b.taskId));const fixed=occurrences(this.store.list('events'),from,to);const occupied=[...fixed,...existing],windows=this.windows(s,from,to,now),buffer=s.conditions.bufferMinutes;
  if(buffer===null||(!s.conditions.weekly.length&&!s.conditions.exceptions.length))issues.push({type:'missing_conditions',message:'请先提供可安排工作的时间和缓冲；不能用全天空闲或零路程代替。'});
  const ordered=[],visiting=new Set(),seen=new Set(),tasks=all.filter(t=>selected.includes(t.id)&&t.status!=='done').sort((a,b)=>this.deadline(a,s).localeCompare(this.deadline(b,s))||['高','中','低'].indexOf(a.priority)-['高','中','低'].indexOf(b.priority));
  const visit=t=>{if(seen.has(t.id))return;if(visiting.has(t.id))throw Error('依赖循环');visiting.add(t.id);for(const id of s.details[t.id]?.dependsOn||[]){const dep=tasks.find(t=>t.id===id);if(dep)visit(dep);}visiting.delete(t.id);seen.add(t.id);ordered.push(t);};tasks.forEach(visit);
  const ends=new Map(),unallocated=[];for(const t of all.filter(t=>!selected.includes(t.id)&&this.eligible(t,s))){const slots=existing.filter(b=>b.taskId===t.id&&b.status==='planned'&&date(b.start,true)>=now),d=s.details[t.id];if(d?.remainingMinutes!=null&&d.estimateSource!=='待确认'&&slots.reduce((n,b)=>n+minutes(b),0)>=d.remainingMinutes&&!slots.some(b=>invalid.has(b.id)))ends.set(t.id,slots.map(b=>b.end).sort().at(-1));}for(const t of ordered){const d=s.details[t.id],remaining=d?.remainingMinutes;if(remaining==null||d?.estimateSource==='待确认'){issues.push({taskId:t.id,type:'missing_estimate',message:t.title+'：请提供剩余工作量，或明确采用模型估计。'});continue;}if(s.blocks.some(b=>b.taskId===t.id&&b.status==='planned'&&date(b.end,true)<=now&&(!d.updatedAt||Date.parse(d.updatedAt)<+date(b.end,true)))){issues.push({taskId:t.id,type:'progress_review',message:t.title+'：已有时段过去，但实际进展尚未确认；先核对剩余工作量再重排。'});continue;}if(!remaining){issues.push({taskId:t.id,type:'progress',message:t.title+'：剩余为零但未确认完成，请核对进展。'});continue;}
   const due=this.deadline(t,s),preserved=existing.filter(b=>b.taskId===t.id&&b.status==='planned'&&date(b.start,true)>=now&&b.end<=due),booked=preserved.reduce((n,b)=>n+minutes(b),0);let need=Math.max(0,remaining-booked),earliest=stamp(now);let dependencyMissing=false;
   for(const id of d.dependsOn||[]){const dep=all.find(t=>t.id===id);if(dep?.status==='done')continue;const end=ends.get(id);if(!end){dependencyMissing=true;break;}if(end>earliest)earliest=end;}
   if(dependencyMissing){issues.push({taskId:t.id,type:'dependency',message:t.title+'：前置行动尚未完成或未能完整排入本次计划。'});continue;}
   if(issues.some(i=>i.type==='missing_conditions'))continue;
   for(const w of windows){if(!need)break;let cursor=new Date(Math.max(+date(w.start,true),+new Date(earliest))),end=new Date(Math.min(+date(w.end,true),+new Date(due)));const blocked=occupied.filter(b=>date(b.start,true)<new Date(+end+buffer*60000)&&date(b.end,true)>new Date(+date(w.start,true)-buffer*60000)).map(b=>({start:+date(b.start,true)-buffer*60000,end:+date(b.end,true)+buffer*60000})).sort((a,b)=>a.start-b.start);
    while(cursor<end&&need>0){const collision=blocked.find(b=>b.end>+cursor&&b.start<=+cursor);if(collision){cursor=new Date(collision.end);continue;}const next=blocked.find(b=>b.start>+cursor),available=Math.floor((Math.min(+end,next?.start??Infinity)-cursor)/60000);const amount=d.splittable?Math.min(need,d.chunkMinutes,available):need;
     if(amount<Math.min(5,need)||amount>available){if(next){cursor=new Date(next.end);continue;}break;}
     const b={id:randomUUID(),taskId:t.id,title:t.title,start:stamp(cursor),end:stamp(new Date(+cursor+amount*60000)),location:d.location||'',locked:false,source:'planner',status:'planned'};blocks.push(b);occupied.push(b);need-=amount;cursor=new Date(+date(b.end,true)+buffer*60000);
    }}
   if(need>0)unallocated.push({taskId:t.id,title:t.title,minutes:need,reason:'在本次日期范围、截止时间和约束下，当前排程规则未找到足够时段。'});
   else ends.set(t.id,[...preserved,...blocks.filter(b=>b.taskId===t.id)].map(b=>b.end).sort().at(-1)||stamp(now));
  }
  const effectiveReplace=replaceIds.filter(id=>!issues.some(i=>i.taskId===s.blocks.find(b=>b.id===id)?.taskId)&&!issues.some(i=>i.type==='missing_conditions'));
  const result={id:randomUUID(),createdAt:new Date().toISOString(),from:p.from,to:p.to,taskIds:selected,baseFingerprint:this.fingerprint(s),blocks,replaceIds:effectiveReplace,issues,unallocated,capacity:require('./planning-health.cjs').capacity(this,now,s),appliedChangeId:null};
  this.store.transaction(()=>{s.drafts.push(result);s.drafts=s.drafts.slice(-20);this.store.setKV('planningV1',s);});return result;
 }
 validateBlocks(s,now=new Date()){const tasks=this.store.list('tasks');const active=s.blocks.filter(b=>b.status==='planned'&&tasks.some(t=>t.id===b.taskId&&t.status!=='done')&&date(b.end,true)>now);if(!active.length)return;
  for(const t of tasks){const slots=active.filter(b=>b.taskId===t.id),d=s.details[t.id];if(!slots.length)continue;if(!this.eligible(t,s))throw Error('行动所属目标或阶段已暂停、完成或关联失效');if(d?.remainingMinutes!=null&&d.estimateSource!=='待确认'&&slots.filter(b=>date(b.start,true)>=now).reduce((n,b)=>n+minutes(b),0)>d.remainingMinutes)throw Error('已安排时长超过确认的剩余工作量，请先核对工作量再调整时段');}
  const from=new Date(Math.min(...active.map(b=>+date(b.start,true)))),to=new Date(Math.max(...active.map(b=>+date(b.end,true))));const fixed=occurrences(this.store.list('events'),from,to);
  for(const b of active){if(date(b.end,true)<=date(b.start,true))throw Error('时段结束必须晚于开始');const t=tasks.find(t=>t.id===b.taskId);if(b.source!=='legacy'&&b.end>this.deadline(t,s))throw Error('工作时段超过截止日期');if(fixed.some(f=>overlap(b,f)))throw Error('计划与固定课程或约定冲突：'+b.title);}
  for(let i=0;i<active.length;i++)for(let j=i+1;j<active.length;j++)if(overlap(active[i],active[j]))throw Error('工作时段存在重叠，请先处理冲突');
  const buffer=s.conditions.bufferMinutes??0;
  for(const b of active.filter(b=>b.source!=='legacy')){
   const dateFrom=date(b.start.slice(0,10)),dateTo=new Date(dateFrom);dateTo.setDate(dateTo.getDate()+1);
   if(!this.windows(s,dateFrom,dateTo,dateFrom).some(w=>b.start>=w.start&&b.end<=w.end))throw Error('时段超出已确认的可安排时间');
   const padded={start:stamp(new Date(+date(b.start,true)-buffer*60000)),end:stamp(new Date(+date(b.end,true)+buffer*60000))};
   if([...fixed,...active.filter(x=>x.id!==b.id)].some(x=>overlap(padded,x)))throw Error('时段没有留足休息与转场缓冲');
   for(const id of s.details[b.taskId]?.dependsOn||[]){const dep=tasks.find(t=>t.id===id);if(dep?.status==='done')continue;
    const slots=active.filter(x=>x.taskId===id),need=s.details[id]?.remainingMinutes;
    if(need==null||slots.reduce((n,x)=>n+minutes(x),0)<need||slots.some(x=>x.end>b.start))throw Error('时段早于前置行动完成，或前置工作量尚未排完');
   }
  }
 }
 autoDraftAllowed(){const s=this.state(),last=s.drafts.at(-1);return !last?.discardedAt||last.discardedFingerprint!==this.fingerprint(s);}
 discard(id,actor='user'){
  return this.store.transaction(()=>{
   const s=this.state(),draft=s.drafts.find(d=>d.id===id);if(!draft)throw Error('草案不存在，请重新读取');
   if(draft.appliedChangeId)throw Error('这份草案已保存为正式安排；如需撤销，请明确回退对应的计划调整');
   if(draft.discardedAt)return {saved:true,discarded:id,repeated:true};
   draft.discardedAt=new Date().toISOString();draft.discardedBy=actor;draft.discardedFingerprint=this.fingerprint(s);
   this.store.setKV('planningV1',s);return {saved:true,discarded:id};
  });
 }
 apply(id,actor='user',now=new Date()){const s=this.state(),d=s.drafts.find(d=>d.id===id);if(!d)throw Error('草案不存在');if(d.discardedAt)throw Error('草案已移除，不能保存；需要时请重新生成');if(d.appliedChangeId){if(s.changes.find(c=>c.id===d.appliedChangeId)?.undone)throw Error('该草案已回退，请重新计算');return {saved:true,changeId:d.appliedChangeId,repeated:true};}if(d.baseFingerprint!==this.fingerprint(s))throw Error('资料已变化，请重新计算草案');if(d.issues.length)throw Error('草案还有待确认信息，请先补充再计算');if(d.blocks.some(b=>date(b.start,true)<now))throw Error('草案起始时段已过去，请重新计算');if(!d.blocks.length&&!d.replaceIds.length)throw Error('草案没有可保存的调整');
  return this.commit('保存 '+d.from+' 至 '+d.to+' 的计划',next=>{next.blocks=next.blocks.filter(b=>!d.replaceIds.includes(b.id)).concat(copy(d.blocks));this.validateBlocks(next,now);return {draftId:id,unallocated:d.unallocated};},actor);

 }
 move(p,actor='user',now=new Date()){return this.commit('调整工作时段',s=>{const b=s.blocks.find(b=>b.id===p.id);if(!b||b.status!=='planned')throw Error('时段不存在或已结束');if(date(b.start,true)<now)throw Error('已开始的时段保留原记录，请用进展反馈说明变化');if(p.cancel===true){b.status='cancelled';return {block:b,cancelled:true};}if(p.locked!==undefined){if(typeof p.locked!=='boolean')throw Error('固定状态不正确');b.locked=p.locked;}if(p.start||p.end){date(p.start,true);date(p.end,true);if(date(p.start,true)<now)throw Error('不能安排到过去');b.start=p.start;b.end=p.end;b.source='manual';}this.validateBlocks(s,now);return {block:b};},actor);}
 feedback(p,actor='user'){const t=this.store.get('tasks',p.taskId);if(!t||t.archived)throw Error('行动不存在');return this.commit('记录进展：'+t.title,s=>{const note=text(p.note||'');if(!note)throw Error('请记录实际进展');if(p.actualMinutes!=null)integer(p.actualMinutes,0,100000,'实际投入');if(p.remainingMinutes!=null)integer(p.remainingMinutes,0,100000,'剩余工作量');
   const item={id:randomUUID(),taskId:t.id,note,actualMinutes:p.actualMinutes??null,remainingMinutes:p.remainingMinutes??null,completed:p.completed===true,createdAt:new Date().toISOString()};s.feedback.push(item);
   if(p.remainingMinutes!=null){s.details[t.id]={...s.details[t.id],remainingMinutes:p.remainingMinutes,updatedAt:new Date().toISOString(),estimateSource:'用户提供',chunkMinutes:s.details[t.id]?.chunkMinutes||45,splittable:s.details[t.id]?.splittable??true,dependsOn:s.details[t.id]?.dependsOn||[]};}
   if(p.blockId){const b=s.blocks.find(b=>b.id===p.blockId&&b.taskId===t.id);if(!b)throw Error('对应时段不存在');if(p.blockCompleted===true){b.status='done';if(p.remainingMinutes==null&&!p.completed)s.details[t.id]={...s.details[t.id],estimateSource:'待确认'};}}
   if(p.completed===true){const row={...t,status:'done',version:t.version+1,updatedAt:new Date().toISOString()};this.store.write('tasks',row);this.store.log('tasks',t.id,t,row,actor,'用户明确反馈完成');for(const b of s.blocks.filter(b=>b.taskId===t.id&&b.status==='planned'))b.status='done';}
   return {feedback:item};},actor);}
 dispatch(p,actor='user',now=new Date()){switch(p.action){case 'read':return this.context();case 'phase':return this.phase(p.record,actor);case 'configure':return this.configure(p.record,actor);case 'conditions':return this.conditions(p.record,actor);case 'draft':return this.draft(p.record,now);case 'discard':return this.discard(p.id,actor);case 'apply':return this.apply(p.id,actor,now);case 'move':return this.move(p.record,actor,now);case 'feedback':return this.feedback(p.record,actor);case 'undo':return this.undo(p.id,actor);default:throw Error('未知规划操作');}}
}
module.exports={Planning,day,stamp,date,occurrences};
