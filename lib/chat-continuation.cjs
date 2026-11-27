// Continuation is an explicit user action, never an automatic retry of writes.
function continueLatest(store,agent,{conversationId,messageId}){
 const conversation=store.conversations.get(conversationId);
 if(conversation.archived)throw Error('请先恢复这段对话');
 if(agent.publicStatus(conversationId).busy)throw Error('当前正在处理，请直接补充要求');
 const messages=store.messages(conversationId).filter(m=>!m.meta?.supersededBy),last=messages.at(-1);
 if(!last||last.id!==messageId||last.role!=='assistant'||!['failed','interrupted'].includes(last.status))throw Error('对话已更新，请查看最新回复');
 const request=messages.findLast(m=>m.role==='user');
 if(!request)throw Error('找不到对应请求，请直接告诉搭档需要继续的内容');
 return agent.chat('继续处理刚才未完成的请求。先核对已经保存的结果，避免重复修改。',false,{
  conversationId,preserveDraft:true,
  attachmentIds:(request.meta?.attachments||[]).map(a=>a.id),fileIds:(request.meta?.files||[]).map(f=>f.id),
  continuation:{messageId:last.id,request:request.meta?.originalRequest||request.text,partialReply:last.text.slice(-8000)}
 });
}
module.exports={continueLatest};
