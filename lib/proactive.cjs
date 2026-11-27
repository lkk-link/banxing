const {randomUUID}=require('node:crypto');
const {day}=require('./planning.cjs');

// A durable invitation is separate from its display attempt and the user's reply.
class Proactive {
 constructor(store){this.store=store;}
 records(){return this.store.getKV('proactiveInvitations')||[];}
 save(rows){this.store.setKV('proactiveInvitations',rows.slice(-300));}
 get(id){return this.records().find(r=>r.id===id);}
 conversation(){const id=this.store.getKV('companionConversationId');if(id){try{const c=this.store.conversations.get(id);if(!c.archived&&!c.projectId)return c;}catch{}}
  return this.store.transaction(()=>{const c=this.store.conversations.write({...this.store.conversations.make('日常跟进'),manualTitle:true});this.store.setKV('companionConversationId',c.id);return c;});
 }
 enqueue(id,message,now=new Date()){
  const existing=this.get(id);if(existing)return existing;
  const conversation=this.conversation(),createdAt=now.toISOString();
  const kind=id.split(':')[0],priority={evening:4,soon:5,hello:3,'study-review':3,notice:2,'notice-batch':2,'ai-review':2,news:1}[kind]||2;
  const expires=new Date(now);expires.setHours(23,59,59,999);
  const adopted=message.messageId?this.store.messages(conversation.id).find(m=>m.id===message.messageId&&m.role==='review'&&m.status==='complete'):null;
  const row={...message,id,kind,priority,createdAt,expiresAt:message.expiresAt||expires.toISOString(),conversationId:conversation.id,messageId:adopted?.id||randomUUID(),status:'pending',attempts:0};
  this.store.transaction(()=>{
   if(!adopted){this.store.db.run('INSERT INTO messages VALUES (?,?,?,?,?)',[row.messageId,'assistant',row.title+'\n\n'+row.body,createdAt,'complete']);this.store.conversations.link(row.messageId,conversation.id);}
   this.store.setMessageMeta(row.messageId,{proactiveId:id,proactiveKind:kind});
   this.store.conversations.write({...conversation,updatedAt:createdAt});
   this.save([...this.records(),row]);
  });
  return row;
 }
 patch(id,update){let result;this.store.transaction(()=>this.save(this.records().map(r=>{if(r.id!==id)return r;result={...r,...update};return result;})));return result;}
 reconcile(updates){
  if(!updates.size)return false;
  this.store.transaction(()=>this.save(this.records().map(row=>{
   const update=updates.get(row.id);if(!update||row.status!=='pending')return row;
   const next={...row,...update};
   this.store.setMessageMeta(row.messageId,{proactiveStatus:next.status,proactiveReason:next.reason||''});
   if(next.title!==row.title||next.body!==row.body)this.store.db.run('UPDATE messages SET text=? WHERE id=?',[next.title+'\n\n'+next.body,row.messageId]);
   return next;
  })));return true;
 }
 pending(now=new Date(),accept=()=>true){
  const valid=this.records().filter(r=>accept(r)&&r.status==='pending'&&Date.parse(r.expiresAt)>+now&&!r.respondedAt);
  return valid.filter(r=>!r.lastAttemptAt||+now-Date.parse(r.lastAttemptAt)>=Math.min(60000,15000*Math.max(1,r.attempts)))
   .sort((a,b)=>b.priority-a.priority||a.createdAt.localeCompare(b.createdAt))[0]||null;
 }
 attempt(id,channel,now=new Date()){const r=this.get(id);if(!r||r.status!=='pending')return null;return this.patch(id,{attempts:r.attempts+1,lastAttemptAt:now.toISOString(),channel,lastError:null});}
 presented(id,channel,now=new Date()){
  const r=this.get(id);if(!r||r.status!=='pending')return null;
  let result;this.store.transaction(()=>{
   result={...r,status:'presented',shownAt:now.toISOString(),channel,lastError:null};
   this.save(this.records().map(x=>x.id===id?result:x));
   const seen=this.store.getKV('companionSeen')||{};seen[id]=now.toISOString();
   this.store.setKV('companionSeen',Object.fromEntries(Object.entries(seen).slice(-500)));
  });return result;
 }
 replied(conversationId,now=new Date()){
  const rows=this.records();let dirty=false;
  // A reply is engagement with the latest displayed invitation, not proof all pending items were read.
  const latest=rows.filter(r=>r.conversationId===conversationId&&r.status==='presented'&&r.shownAt&&!r.respondedAt&&Date.parse(r.expiresAt)>+now).sort((a,b)=>b.shownAt.localeCompare(a.shownAt))[0];
  if(latest){latest.respondedAt=now.toISOString();latest.status='responded';dirty=true;}
  if(dirty)this.store.transaction(()=>this.save(rows));
 }
 context(now=new Date()){return this.records().filter(r=>day(new Date(r.createdAt))===day(now)).slice(-20).map(({id,title,body,createdAt,shownAt,respondedAt,status,reason,channel,lastError,conversationId})=>({id,title,body,createdAt,shownAt,respondedAt,status,reason,channel,lastError,conversationId}));}
}
module.exports={Proactive};
