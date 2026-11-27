const {randomUUID}=require('node:crypto');
class Conversations {
 constructor(store){
  this.store=store;const db=store.db;
  db.run('CREATE TABLE IF NOT EXISTS conversations (id TEXT PRIMARY KEY,data TEXT NOT NULL)');
  db.run('CREATE TABLE IF NOT EXISTS message_conversations (messageId TEXT PRIMARY KEY,conversationId TEXT NOT NULL)');
  db.run('CREATE INDEX IF NOT EXISTS conversation_messages ON message_conversations(conversationId)');
  if(!store.getKV('conversationsMigrated')){
   const existing=store.rows('SELECT COUNT(*) AS n FROM messages')[0].n;
   const c=this.make(existing?'之前的对话':'新对话');c.contextAfter=store.getKV('contextAfter')||0;this.write(c);
   db.run('INSERT OR IGNORE INTO message_conversations SELECT id,? FROM messages',[c.id]);
   store.setKV('activeConversation',c.id);store.setKV('conversationsMigrated',true);
  }
 }
 make(title='新对话'){const now=new Date().toISOString();return {id:randomUUID(),title,manualTitle:false,createdAt:now,updatedAt:now,archived:false,projectId:null,contextAfter:0,draft:{text:'',attachmentIds:[],fileIds:[]}};}
 write(c){this.store.db.run('INSERT OR REPLACE INTO conversations VALUES (?,?)',[c.id,JSON.stringify(c)]);return c;}
 get(id=this.activeId()){const row=this.store.rows('SELECT data FROM conversations WHERE id=?',[id])[0];if(!row)throw Error('这段对话不存在');return JSON.parse(row.data);}
 activeId(){return this.store.getKV('activeConversation');}
 list(){return this.store.rows('SELECT data FROM conversations ORDER BY rowid DESC').map(r=>JSON.parse(r.data)).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));}
 select(id){const c=this.get(id);if(c.archived)throw Error('请先恢复这段对话');return this.store.transaction(()=>{this.store.setKV('activeConversation',id);return c;});}
 create(projectId=this.get().projectId||null){if(projectId)this.store.projects.get(projectId);const current=this.get();const hasMessages=this.store.rows('SELECT m.id FROM messages m JOIN message_conversations c ON m.id=c.messageId WHERE c.conversationId=? LIMIT 1',[current.id]).length;if(!current.archived&&!hasMessages&&(current.projectId||null)===projectId)return current;return this.store.transaction(()=>{const c=this.write({...this.make(),projectId});this.store.setKV('activeConversation',c.id);return c;});}
 rename(id,title){if(typeof title!=='string'||!title.trim()||title.trim().length>80)throw Error('对话名称请输入 1–80 个字');const c=this.get(id);return this.store.transaction(()=>this.write({...c,title:title.trim(),manualTitle:true}));}
 archive(id,archived=true){const c=this.get(id);return this.store.transaction(()=>{this.write({...c,archived});if(archived&&id===this.activeId()){const next=this.list().find(x=>!x.archived)||this.write(this.make());this.store.setKV('activeConversation',next.id);}return {archived,id};});}
 delete(id){const c=this.get(id);if(!c.archived||id===this.activeId())throw Error('只能删除已归档的对话');return this.store.transaction(()=>{
  const params=[id],messages='SELECT messageId FROM message_conversations WHERE conversationId=?';
  this.store.db.run('DELETE FROM message_meta WHERE id IN ('+messages+')',params);
  this.store.db.run('DELETE FROM messages WHERE id IN ('+messages+')',params);
  this.store.db.run('DELETE FROM message_conversations WHERE conversationId=?',params);
  this.store.db.run('DELETE FROM conversations WHERE id=?',params);
  this.store.db.run('DELETE FROM kv WHERE key=?',['petDraft:'+id]);
  return {deleted:true,id};
 });}
 saveDraft(id,draft){const c=this.get(id);if(!draft||typeof draft.text!=='string'||draft.text.length>16000||!Array.isArray(draft.attachmentIds)||draft.attachmentIds.length>4)throw Error('输入草稿格式不正确');const fileIds=draft.fileIds||[];this.store.documents.validate(fileIds,id);const ids=[...new Set(draft.attachmentIds)];for(const aid of ids)if(!this.store.rows('SELECT id FROM attachments WHERE id=?',[aid]).length)throw Error('草稿图片不存在');return this.store.transaction(()=>this.write({...c,draft:{text:draft.text,attachmentIds:ids,fileIds:[...new Set(fileIds)]}}));}
 link(messageId,id){this.store.db.run('INSERT INTO message_conversations VALUES (?,?)',[messageId,id]);}
 touch(id,body,{clearDraft=true}={}){const c=this.get(id);if(c.archived)throw Error('已归档的对话不能发送消息');const first=!this.store.rows("SELECT m.id FROM messages m JOIN message_conversations c ON m.id=c.messageId WHERE c.conversationId=? AND m.role='user' LIMIT 1",[id]).length;this.write({...c,updatedAt:new Date().toISOString(),...(first&&!c.manualTitle?{title:(body.trim().replace(/\s+/g,' ')||'资料对话').slice(0,32)}:{}),...(clearDraft?{draft:{text:'',attachmentIds:[],fileIds:[]}}:{})});}
}
module.exports={Conversations};
