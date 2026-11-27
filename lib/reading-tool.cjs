const ACTIONS=['read','news_refresh','news_translate','news_mark','source_add','source_update','news_enabled','learning_settings','learning_known','learning_learned','learning_generate','classic_generate','classic_read'];
function tool(background=false){return {type:'function',name:'manage_reading',description:'管理本地新知与阅读。read record={section:news|classics|learning,query?,id?,offset?,date?}，先读取确认具体对象，不猜 ID。news_mark record={id,field:saved|hidden|read,value:布尔}；news_translate record={id} 使用本机翻译；news_refresh 更新订阅。source_add record={name,url:HTTPS订阅地址}；source_update record={id,enabled}；news_enabled record={value}。learning_settings record={topics?,requestedTerms?}；learning_known record={text:已了解的词}；learning_learned record={date,id}；learning_generate record={date?,replaceId?}。classic_generate record={id} 生成当前论文导读；classic_read record={id} 仅在用户明确读完时调用，未读沿用、每天最多一篇。所有写操作须依据用户意图。生成与翻译会返回处理中；只有再次 read 看到结果后才能说已完成，失败后明确说明原因。',inputSchema:{type:'object',properties:{action:{type:'string',enum:background?['read']:ACTIONS},record:{type:'object',additionalProperties:true}},required:['action'],additionalProperties:false}};}
class ReadingTool{
 constructor({news,briefing,classicReading},changed=()=>{}){Object.assign(this,{news,briefing,classicReading,changed});this.jobs=new Map();this.errors=new Map();}
 overview(){return {classic:this.classicReading.snapshot().current,learning:{settings:this.briefing.settings(),available:!!this.briefing.day()},jobs:[...this.jobs.keys()],errors:Object.fromEntries(this.errors)};}
 start(key,operation){if(this.jobs.has(key))return {accepted:true,status:'processing',job:key};this.errors.delete(key);const job=Promise.resolve().then(operation).catch(error=>this.errors.set(key,error.message)).finally(()=>{this.jobs.delete(key);this.changed();});this.jobs.set(key,job);return {accepted:true,status:'processing',job:key};}
 dispatch({action,record:r={}}){
  if(!ACTIONS.includes(action))throw Error('未知阅读操作');
  if(!r||typeof r!=='object'||Array.isArray(r))throw Error('阅读参数无效');
  if(action==='read'){
   if(r.section==='classics')return this.classicReading.snapshot();
   if(r.section==='learning')return {...this.briefing.snapshot(),...(r.date?{edition:this.briefing.day(r.date)}:{})};
   if(r.section==='news'){
    const s=this.news.snapshot(),query=String(r.query||'').toLowerCase(),all=s.articles.filter(a=>(!r.id||a.id===r.id)&&(!query||(a.title+' '+a.summary+' '+(a.chinese?.title||'')).toLowerCase().includes(query)));
    const offset=Number.isInteger(r.offset)?Math.max(0,r.offset):0;
    return {enabled:s.enabled,sources:s.sources,channels:s.channels,total:all.length,offset,articles:all.slice(offset,offset+20).map(a=>({id:a.id,title:a.title,url:a.url,kind:a.kind,summary:a.summary,chinese:a.chinese,saved:!!a.saved,read:!!a.read,hidden:!!a.hidden})),jobs:[...this.jobs.keys()],errors:Object.fromEntries(this.errors)};
   }
   return this.overview();
  }
  if(action==='news_refresh')return this.start(action,()=>this.news.refresh(true));
  if(action==='news_translate')return this.start(action+':'+r.id,()=>this.news.translate(r.id));
  if(action==='news_mark'){this.news.update({id:r.id,field:r.field,value:r.value,action:'mark'});return {saved:true,id:r.id,field:r.field,value:r.value};}
  if(action==='source_add'){this.news.update({name:r.name,url:r.url,action:'add'});return {saved:true,sources:this.news.snapshot().sources};}
  if(action==='source_update'){this.news.update({id:r.id,enabled:r.enabled,action:'source'});return {saved:true,id:r.id,enabled:r.enabled};}
  if(action==='news_enabled'){this.news.update({value:r.value,action:'enabled'});return {saved:true,enabled:r.value};}
  if(action==='learning_settings')return this.briefing.saveSettings(r);
  if(action==='learning_known')return this.briefing.addKnown(r.text);
  if(action==='learning_learned')return this.briefing.markLearned(r.date,r.id);
  if(action==='learning_generate')return this.start(action,()=>this.briefing.generate({date:r.date,replaceId:r.replaceId}));
  if(action==='classic_read')return this.classicReading.markRead(r.id);
  if(action==='classic_generate')return this.start(action+':'+r.id,()=>this.classicReading.generate(r.id,{conversation:true}));
 }
}
module.exports={ReadingTool,tool};
