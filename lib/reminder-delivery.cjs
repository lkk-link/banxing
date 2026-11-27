const {stamp}=require('./planning.cjs');
const {planNotices}=require('./store.cjs');
const ORDINARY_GAP_MS=90000;
function soonMessage(item,now){return {
 title:new Date(item.start)>now?'下一项安排快到了':'这项安排已经开始了',
 expiresAt:new Date(Math.min(+new Date(item.end),+new Date(item.start)+15*60000)).toISOString(),
 body:item.start.slice(11,16)+' '+item.title+(item.location?' · '+item.location:'')+'。需要准备或出发的话，留意一下时间。',
 page:'today',prompt:'我接下来的安排有些变化，帮我调整。'
};}
// Revalidate queued invitations immediately before display, without changing shown history.
function select(companion,now=new Date()){
 const store=companion.store,invitations=companion.invitations,settings=companion.settings(),time=stamp(now).slice(11);
 const updates=new Map(),eligible=new Set();let timeline,reviews,currentNotices;
 const lastShown=Math.max(0,...invitations.records().map(r=>Date.parse(r.shownAt)||0));
 for(const row of invitations.records().filter(r=>r.status==='pending')){
  let patch={};const cancel=reason=>{updates.set(row.id,{status:'cancelled',reason});};
  if(Date.parse(row.expiresAt)<=+now){updates.set(row.id,{status:'expired',reason:'已过提醒时段'});continue;}
  if(row.kind==='soon'){
   timeline??=companion.timeline(now);
   const item=timeline.find(x=>'soon:'+x.id+':'+x.start===row.id);
   if(!item||new Date(item.end)<=now){cancel('安排已完成、取消或改期');continue;}
   if(new Date(item.start)-now>15*60000)continue;
   patch=soonMessage(item,now);
   if(Date.parse(patch.expiresAt)<=+now){cancel('已过这项安排的提醒时段');continue;}
  }else if(row.kind==='hello'){
   if(settings.evening&&settings.eveningTime&&time>=settings.eveningTime){cancel('已到复盘时间，合并到晚间联系');continue;}
   if(!companion.greetingDue(now,settings))continue;
   patch=companion.greetingMessage(now,row.planNote||'');
  }else if(row.kind==='evening'){
   if(!settings.evening||!settings.eveningTime||time<settings.eveningTime)continue;
   patch={body:require('./day-context.cjs').evening(companion.dayContext(now))};
  }else if(row.kind==='study-review'){
   if(time<settings.greetingTime)continue;
   reviews??=store.studyReviews.snapshot(now);
   if(!reviews.today.length&&!reviews.overdue.length&&!reviews.syncErrors.length){cancel('本次复习清单已处理');continue;}
   patch={body:store.studyReviews.summary(now)};
  }else if(row.sourceNoticeIds?.length){
   currentNotices??=new Map(planNotices(store,now).map(n=>[n.dedupe,n]));
   const remaining=row.sourceNoticeIds.flatMap(id=>{
    const saved=store.rows('SELECT * FROM notices WHERE id=?',[id])[0];if(!saved||saved.read)return [];
    if(/^(task:|goal:|overlap:|planning:|capacity:)/.test(saved.dedupe)){const live=currentNotices.get(saved.dedupe);return live?[{...live,id}]:[];}
    return saved.resolved?[]:[saved];
   });
   if(!remaining.length){cancel('相关事项已处理或提醒条件已变化');continue;}
   patch={sourceNoticeIds:remaining.map(n=>n.id),title:remaining.length===1?remaining[0].title:'有 '+remaining.length+' 件事需要留意',body:remaining.slice(0,5).map(n=>n.body).join('\n\n')+(remaining.length>5?'\n另有 '+(remaining.length-5)+' 项，可以一起查看。':'')};
  }
  if(Object.keys(patch).some(key=>JSON.stringify(row[key])!==JSON.stringify(patch[key])))updates.set(row.id,patch);
  // Due appointments and the agreed review time remain prompt; ordinary notices are spaced out.
  if(['soon','evening'].includes(row.kind)||+now-lastShown>=ORDINARY_GAP_MS)eligible.add(row.id);
 }
 const changed=invitations.reconcile(updates);
 if(companion.current){const current=invitations.get(companion.current.id);companion.current=current&&!['cancelled','expired'].includes(current.status)?current:null;}
 return {changed,next:invitations.pending(now,row=>eligible.has(row.id))};
}
module.exports={select,soonMessage,ORDINARY_GAP_MS};
