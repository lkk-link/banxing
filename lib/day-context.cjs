const {day,stamp}=require('./planning.cjs');
function build(companion,now=new Date()){
 const store=companion.store,date=day(now),time=stamp(now),timeline=companion.timeline(now),tasks=store.list('tasks'),planning=store.planning.state();
 const pending=tasks.filter(t=>t.status!=='done'),reviews=store.studyReviews?.snapshot(now)||{today:[],overdue:[]};
 const feedback=planning.feedback.filter(f=>day(new Date(f.createdAt))===date).map(f=>({...f,title:tasks.find(t=>t.id===f.taskId)?.title||'已归档行动'}));
 const done=tasks.filter(t=>t.status==='done'&&t.updatedAt&&day(new Date(t.updatedAt))===date);
 return {date,now:time,current:timeline.find(t=>t.start<=time&&t.end>time)||null,next:timeline.find(t=>t.start>time)||null,scheduled:timeline.length,
  dueToday:pending.filter(t=>t.due?.slice(0,10)===date),overdue:pending.filter(t=>t.due&&t.due.slice(0,10)<date).sort((a,b)=>a.due.localeCompare(b.due)),
  reviews,feedback,completed:done,lessons:[...new Set(timeline.filter(t=>t.recurring&&t.start<=time).map(t=>t.title))]};
}
function evening(context){
 const lines=['到我们约好的复盘时间了，我来找你。'];
 if(context.completed.length)lines.push('你今天确认完成了：'+context.completed.slice(0,3).map(t=>t.title).join('、')+'。');
 else if(context.feedback.length)lines.push('你今天记录了 '+context.feedback.length+' 条实际进展。');
 if(context.reviews.today.length&&!context.reviews.syncErrors?.length){const names=context.reviews.today.slice(0,2).map(t=>t.course+' · '+t.topic);lines.push('先确认一下，今天的 '+names.join('、')+'，复习得怎么样？');}
 else if(context.dueToday.length)lines.push('先聊一件事：“'+context.dueToday[0].title+'”今天进展如何？');
 else if(context.lessons.length)lines.push('今天有'+context.lessons.slice(0,3).join('、')+'。有没有新学的内容，要我接着安排复习？');
 else lines.push('今天最想记录的一件进展，或者卡住的一件事是什么？');
 return lines.join('\n\n');
}
module.exports={build,evening};
