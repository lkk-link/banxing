const {Agent}=require('./agent.cjs');
// Conversations share one authenticated transport, but each owns its turn and tools.
class ConversationAgent extends Agent {
 constructor(store){super(store);this.runners=new Map();this.wasConnected=false;}
 runner(id=this.store.conversations.activeId()){
  this.store.conversations.get(id);
  if(this.runners.has(id))return this.runners.get(id);
  const runner=new Agent(this.store);
  runner.request=(...args)=>this.request(...args);runner.send=(...args)=>this.send(...args);
  runner.connect=async()=>{await this.connect();for(const key of ['connected','loggedIn','models','account','skills','skillsError'])runner.status[key]=this.status[key];runner.availableSkills=this.availableSkills;runner.skillConfig=this.skillConfig;runner.reading=this.reading;return runner.publicStatus();};
  runner.on('status',()=>this.publish());runner.on('changed',()=>this.emit('changed'));
  runner.on('delta',d=>this.emit('delta',{...d,conversationId:id}));runner.on('review',d=>this.emit('review',d));
  this.runners.set(id,runner);return runner;
 }
 publicStatus(id=this.store.conversations.activeId()){
  const local=this.runners?.get(id)?.status;
  return {...this.status,busy:false,phase:'idle',usage:null,...(local?{busy:local.busy,phase:local.phase,activity:local.activity,progress:local.progress,usage:local.usage,error:local.error||this.status.error}:{}),conversationId:id,busyConversationIds:[...(this.runners||[])].filter(([,a])=>a.status.busy).map(([id])=>id)};
 }
 publish(){
  if(this.wasConnected&&!this.status.connected){this.wasConnected=false;for(const runner of this.runners.values())if(runner.active)runner.finish('连接已中断，请检查后重试。','failed');}
  this.wasConnected=this.status.connected;
  this.status.busy=[...this.runners.values()].some(a=>a.status.busy);this.emit('status',this.publicStatus());
 }
 async onMessage(msg){
  const id=msg.params?.threadId;
  const runner=id&&[...this.runners.values()].find(a=>a.active?.threadId===id);
  if(runner)return runner.onMessage(msg);
  return super.onMessage(msg);
 }
 chat(text,background=false,options={}){const conversationId=options.conversationId||this.store.conversations.activeId();return this.runner(conversationId).chat(text,background,{...options,conversationId});}
 stop(id=this.store.conversations.activeId()){return this.runners.get(id)?.stop()||Promise.resolve({stopped:true});}
 messages(rows){return rows.filter(m=>!['cancelled','expired'].includes(m.meta?.proactiveStatus)).map(m=>{const active=this.runners.get(m.conversationId)?.active;return active?.messageId===m.id?{...m,text:active.text}:m;});}
 close(){for(const runner of this.runners.values())if(runner.active)runner.finish('应用已退出，未完成的对话已停止。','interrupted');this.runners.clear();this.status.busy=false;super.close();}
}
module.exports={ConversationAgent};
