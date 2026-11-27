// Derived diagnostics only: never erase real constraints or silently move a plan.
const duration=b=>(new Date(b.end)-new Date(b.start))/60000;
const overlap=(a,b)=>a.start<b.end&&b.start<a.end;
function eligible(p,t,s){
 if(!t||t.archived||t.status==='done')return false;
 const goal=t.goalId?p.store.get('goals',t.goalId):null;
 if(t.goalId&&(!goal||goal.archived||goal.status!=='active'))return false;
 const phaseId=s.details[t.id]?.phaseId,phase=s.phases.find(x=>x.id===phaseId);
 return !phaseId||!!phase&&phase.goalId===t.goalId&&phase.status==='active';
}
function health(p,now=new Date(),s=p.state()){
 const tasks=p.store.list('tasks'),byId=new Map(tasks.map(t=>[t.id,t]));
 const blocks=s.blocks.filter(b=>b.status==='planned'&&byId.has(b.taskId)&&byId.get(b.taskId).status!=='done'&&new Date(b.end)>now);
 const result=[];
 const add=(b,type,message)=>{if(!result.some(x=>x.blockId===b.id&&x.type===type))result.push({blockId:b.id,taskId:b.taskId,type,message:b.title+'：'+message});};
 for(const b of blocks){
  const t=byId.get(b.taskId),d=s.details[t.id],phase=s.phases.find(x=>x.id===d?.phaseId);
  if(d?.phaseId&&(!phase||phase.goalId!==t.goalId))add(b,'association','阶段与所属目标不一致，请重新关联');
  if(!eligible(p,t,s))add(b,'inactive','目标或阶段已暂停、完成或失效，此安排待调整');
  if(b.end>p.deadline(t,s))add(b,'deadline','此时段超过新的截止时间，需要重排');
  const start=new Date(b.start),from=new Date(start);from.setHours(0,0,0,0);const to=new Date(b.end);to.setDate(to.getDate()+1);to.setHours(0,0,0,0);
  const fixed=require('./planning.cjs').occurrences(p.store.list('events'),from,to);
  if([...fixed,...blocks.filter(x=>x.id!==b.id)].some(x=>overlap(b,x)))add(b,'overlap','与其他安排重叠');
  if(b.source!=='legacy'){
   if(!p.windows(s,from,to,from).some(w=>b.start>=w.start&&b.end<=w.end))add(b,'availability','超出当前可安排时间');
   const buffer=s.conditions.bufferMinutes;
   if(buffer===null)add(b,'conditions','缓冲条件尚未确认');
   else if([...fixed,...blocks.filter(x=>x.id!==b.id)].some(x=>new Date(x.start)<new Date(b.end).getTime()+buffer*60000&&new Date(x.end)>start.getTime()-buffer*60000))add(b,'buffer','未留足当前休息与转场缓冲');
  }
  const planned=blocks.filter(x=>x.taskId===t.id&&new Date(x.start)>=now).reduce((n,x)=>n+duration(x),0);
  if(d?.remainingMinutes!=null&&d.estimateSource!=='待确认'&&planned>d.remainingMinutes)add(b,'workload','已安排时长超过确认的剩余工作量，请调整');
  for(const id of d?.dependsOn||[]){const dep=byId.get(id);if(dep?.status==='done')continue;const slots=blocks.filter(x=>x.taskId===id),need=s.details[id]?.remainingMinutes;
   if(!dep||need==null||slots.reduce((n,x)=>n+duration(x),0)<need||slots.some(x=>x.end>b.start))add(b,'dependency','前置行动未能在此时段开始前排完');
  }
 }
 return result;
}
function needsPlan(p,now=new Date()){
 const s=p.state(),tasks=p.store.list('tasks').filter(t=>eligible(p,t,s));
 if(health(p,now,s).some(x=>tasks.some(t=>t.id===x.taskId)))return true;
 return tasks.some(t=>{const d=s.details[t.id];if(d?.remainingMinutes==null||d.estimateSource==='待确认')return true;
  if(s.blocks.some(b=>b.taskId===t.id&&b.status==='planned'&&new Date(b.end)<=now&&(!d.updatedAt||Date.parse(d.updatedAt)<+new Date(b.end))))return true;
  return s.blocks.filter(b=>b.taskId===t.id&&b.status==='planned'&&new Date(b.end)>now).reduce((n,b)=>n+duration(b),0)<d.remainingMinutes;
 });
}
function capacity(p,now=new Date(),s=p.state()){
 const {day,occurrences}=require('./planning.cjs'),end=new Date(now);end.setDate(end.getDate()+90);
 const tasks=p.store.list('tasks').filter(t=>eligible(p,t,s));
 const deadlines=[...new Set(tasks.map(t=>p.deadline(t,s)).filter(x=>x<'9999'&&new Date(x)<=end))].sort();
 return deadlines.map(deadline=>{
  const due=new Date(deadline),rangeEnd=new Date(due);rangeEnd.setDate(rangeEnd.getDate()+1);rangeEnd.setHours(0,0,0,0);
  const fixed=occurrences(p.store.list('events'),now,rangeEnd),buffer=s.conditions.bufferMinutes??0;
  let capacityMinutes=0;
  for(const w of p.windows(s,now,rangeEnd,now)){
   const start=+new Date(w.start),finish=Math.min(+new Date(w.end),+due);if(start>=finish)continue;
   const occupied=fixed.map(b=>[Math.max(start,+new Date(b.start)-buffer*60000),Math.min(finish,+new Date(b.end)+buffer*60000)]).filter(([a,b])=>a<b).sort((a,b)=>a[0]-b[0]);
   let cursor=start;for(const [a,b]of occupied){if(a>cursor)capacityMinutes+=(a-cursor)/60000;cursor=Math.max(cursor,b);}capacityMinutes+=Math.max(0,finish-cursor)/60000;
  }
  const dueTasks=tasks.filter(t=>p.deadline(t,s)<=deadline),unknown=[];let demandMinutes=0;
  for(const t of dueTasks){const d=s.details[t.id],past=s.blocks.some(b=>b.taskId===t.id&&b.status==='planned'&&new Date(b.end)<=now&&(!d?.updatedAt||Date.parse(d.updatedAt)<+new Date(b.end)));
   if(d?.remainingMinutes==null||d.estimateSource==='待确认'||past)unknown.push(t.id);else demandMinutes+=d.remainingMinutes;
  }
  const knownConditions=s.conditions.bufferMinutes!==null&&(s.conditions.weekly.length>0||s.conditions.exceptions.length>0);
  const status=!knownConditions?'unknown':demandMinutes>capacityMinutes?'insufficient':unknown.length?'unknown':'not_proven_insufficient';
  return {deadline,demandMinutes,capacityMinutes:Math.floor(capacityMinutes),shortageMinutes:knownConditions?Math.max(0,Math.ceil(demandMinutes-capacityMinutes)):null,status,unknownTaskIds:unknown,taskIds:dueTasks.map(t=>t.id),from:day(now),note:'容量是扣除固定约定和缓冲后的上界，未扣任务间缓冲、地点路线与拆分限制；上界不足可证明缺口，上界足够不保证能排完。'};
 });
}
module.exports={eligible,health,needsPlan,capacity};
