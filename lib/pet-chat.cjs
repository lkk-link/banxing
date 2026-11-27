const key=id=>'petDraft:'+id;
function conversation(companion){
 const c=companion.invitations.conversation();
 if(companion.current?.conversationId!==c.id)companion.current=null;
 return c;
}
function read(store,id){store.conversations.get(id);return store.getKV(key(id))||{text:'',failed:[],pending:null};}
function save(store,id,draft){
 store.conversations.get(id);
 const valid=text=>typeof text==='string'&&text.length<=16000;
 if(!draft||!valid(draft.text)||!Array.isArray(draft.failed)||draft.failed.length>5||draft.failed.some(f=>!f||!valid(f.text)||typeof f.error!=='string'||f.error.length>500)||draft.pending!==null&&!valid(draft.pending))throw Error('宠物聊天草稿格式不正确');
 const value={text:draft.text,failed:draft.failed.map(f=>({text:f.text,error:f.error})),pending:draft.pending};
 store.transaction(()=>store.setKV(key(id),value));return value;
}
module.exports={conversation,read,save};
