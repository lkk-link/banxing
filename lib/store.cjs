const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const initSqlJs = require('sql.js');

const KINDS = ['goals', 'tasks', 'events', 'profile'];
const DEFAULT_SETTINGS = { backgroundEnabled: false, intervalMinutes: 120, quietStart: '09:00', quietEnd: '21:00', notifications: true, closeToTray: true, startup: false, model: '', reasoningEffort: '', codexPath: '', aiReview: false, theme: 'light', accent: '#315fbd', density: 'comfortable', uiScale: 100, glassEnabled: false, glowEnabled: false, chatMode: 'partner' };
function fail(message) { throw new Error(message); }
function text(v, max=4000) { if (typeof v !== 'string' || v.length > max) fail('文本格式不正确或内容过长'); return v.trim(); }
function required(v, label) { const s=text(v,200); if(!s) fail(`请填写${label}`); return s; }
function choice(v, values, fallback) { const a = v ?? fallback; if(!values.includes(a)) fail('无效的选项'); return a; }
function date(v, label) { if(v == null || v === '') return ''; if(typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/.test(v) || !Number.isFinite(new Date(v).getTime())) fail(`${label}格式不正确`); const [y,m,d]=v.slice(0,10).split('-').map(Number); const n=new Date(y,m-1,d); if(n.getFullYear()!==y||n.getMonth()!==m-1||n.getDate()!==d) fail(`${label}日期不存在`); return v; }
function clock(v) { if(typeof v !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) fail('时间应为 HH:mm'); return v; }
function day(v,label){const d=date(v,label);if(d&&d.length!==10)fail(`${label}应只包含日期`);return d;}
function datetime(v,label){const d=date(v,label);if(d&&d.length!==16)fail(`${label}需要日期和时间`);return d;}
function localDay(d = new Date()) { const pad=x=>String(x).padStart(2,'0'); return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`; }
function localTime(d = new Date()) { return `${localDay(d)}T${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`; }

class Store {
  static async open(dir) { const SQL=await initSqlJs({ locateFile:file=>require.resolve(`sql.js/dist/${file}`) }); return new Store(dir,SQL); }
  constructor(dir, SQL) {
    this.dir=dir; fs.mkdirSync(dir,{recursive:true}); this.file=path.join(dir,'companion.sqlite');
    this.db=new SQL.Database(fs.existsSync(this.file)?fs.readFileSync(this.file):undefined);
    for(const k of KINDS) this.db.run(`CREATE TABLE IF NOT EXISTS ${k} (id TEXT PRIMARY KEY,data TEXT NOT NULL,version INTEGER NOT NULL,archived INTEGER NOT NULL DEFAULT 0,updatedAt TEXT NOT NULL)`);
    this.db.run('CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY,value TEXT NOT NULL)');
    this.db.run('CREATE TABLE IF NOT EXISTS audit (id TEXT PRIMARY KEY,kind TEXT,entityId TEXT,beforeJson TEXT,afterJson TEXT,actor TEXT,reason TEXT,createdAt TEXT,undone INTEGER DEFAULT 0)');
    this.db.run('CREATE TABLE IF NOT EXISTS messages (id TEXT PRIMARY KEY,role TEXT,text TEXT,createdAt TEXT,status TEXT)');
    this.db.run('CREATE TABLE IF NOT EXISTS attachments (id TEXT PRIMARY KEY,data TEXT NOT NULL)');
    this.db.run('CREATE TABLE IF NOT EXISTS message_meta (id TEXT PRIMARY KEY,data TEXT NOT NULL)');
    this.db.run('CREATE TABLE IF NOT EXISTS notices (id TEXT PRIMARY KEY,dedupe TEXT UNIQUE,title TEXT,body TEXT,entityKind TEXT,entityId TEXT,createdAt TEXT,read INTEGER DEFAULT 0,resolved INTEGER DEFAULT 0)');
    if(!this.getKV('settings')) this.setKV('settings',DEFAULT_SETTINGS);
    this.projects=new (require('./projects.cjs').Projects)(this);
    this.documents=new (require('./documents.cjs').Documents)(this);
    this.conversations=new (require('./conversations.cjs').Conversations)(this);
    this.persist();
    this.planning=new (require('./planning.cjs').Planning)(this);this.memory=new (require('./memory.cjs').Memory)(this);this.studyReviews=new (require('./study-reviews.cjs').StudyReviews)(this);
  }
  rows(sql,params=[]) { const s=this.db.prepare(sql); try { s.bind(params); const out=[]; while(s.step()) out.push(s.getAsObject()); return out; } finally { s.free(); } }
  persist() { const tmp=this.file+'.'+randomUUID()+'.tmp'; fs.writeFileSync(tmp,this.db.export()); try { for(let attempt=0;;attempt++){try{fs.renameSync(tmp,this.file);break;}catch(error){if(process.platform!=='win32'||!['EPERM','EBUSY','EACCES'].includes(error.code)||attempt>=6)throw error;Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,25*(attempt+1));}} } finally {if(fs.existsSync(tmp)){try{fs.unlinkSync(tmp);}catch{}}} }
  transaction(fn) { const snapshot=this.db.export(); this.db.run('BEGIN'); try { const val=fn(); this.db.run('COMMIT'); this.persist(); return val; } catch(e) { try{this.db.run('ROLLBACK')}catch{}; if(snapshot) { const Db=this.db.constructor; this.db.close(); this.db=new Db(snapshot); } throw e; } }
  getKV(key) { const r=this.rows('SELECT value FROM kv WHERE key=?',[key])[0]; return r?JSON.parse(r.value):null; }
  setKV(key,value) { this.db.run('INSERT OR REPLACE INTO kv VALUES (?,?)',[key,JSON.stringify(value)]); }
  settings() { return {...DEFAULT_SETTINGS,...this.getKV('settings')}; }
  updateSettings(patch) {
    const n={...this.settings()};
    for(const [k,v] of Object.entries(patch)) {
      if(!(k in DEFAULT_SETTINGS)) fail('未知设置');
      if(['backgroundEnabled','notifications','closeToTray','startup','aiReview','glassEnabled','glowEnabled'].includes(k)) { if(typeof v!=='boolean') fail('无效开关'); n[k]=v; }
      else if(['quietStart','quietEnd'].includes(k)) n[k]=clock(v);
      else if(k==='intervalMinutes') { if(!Number.isInteger(v)||v<15||v>1440) fail('检查间隔应为 15–1440 分钟'); n[k]=v; }
      else if(k==='chatMode') n[k]=choice(v,['partner','discuss']);
      else if(k==='theme') n[k]=choice(v,['light','dark','system']);
      else if(k==='density') n[k]=choice(v,['comfortable','compact']);
      else if(k==='accent') {if(typeof v!=='string'||!/^#[0-9a-f]{6}$/i.test(v))fail('主题色应为六位十六进制颜色');n[k]=v.toLowerCase();}
      else if(k==='uiScale') {if(!Number.isInteger(v)||v<25||v>500)fail('界面缩放请输入 25–500 的整数百分比');n[k]=v;}
      else if(k==='reasoningEffort') {if(typeof v!=='string'||(v&&!/^[a-z0-9_-]{1,32}$/.test(v)))fail('无效的推理强度');n[k]=v;}
      else n[k]=text(v,600);
    }
    if(n.quietStart===n.quietEnd) fail('可提醒时段的开始和结束不能相同');
    return this.transaction(()=>{this.setKV('settings',n); return n;});
  }
  parse(r) { return r?{...JSON.parse(r.data),id:r.id,version:r.version,archived:!!r.archived,updatedAt:r.updatedAt}:null; }
  get(kind,id) { if(!KINDS.includes(kind)) fail('未知记录类型'); return this.parse(this.rows(`SELECT * FROM ${kind} WHERE id=?`,[id])[0]); }
  list(kind, archived=false) { if(!KINDS.includes(kind)) fail('未知记录类型'); return this.rows(`SELECT * FROM ${kind} ${archived?'':'WHERE archived=0'} ORDER BY updatedAt DESC`).map(x=>this.parse(x)); }
  validate(kind,input) {
    if(!input || typeof input!=='object'||Array.isArray(input)) fail('无效记录');
    const common={title:required(input.title,kind==='profile'?'档案名称':'名称')};
    if(kind==='profile') return {...common,content:text(input.content??'',10000)};
    if(kind==='goals') return {...common,category:choice(input.category,['学习','项目','生活'],'学习'),description:text(input.description??''),success:text(input.success??''),due:day(input.due,'目标日期'),priority:choice(input.priority,['高','中','低'],'中'),status:choice(input.status,['active','paused','completed'],'active')};
    if(kind==='tasks') {
      const goalId=input.goalId?text(input.goalId,80):'';
      if(goalId && (!this.get('goals',goalId)||this.get('goals',goalId).archived)) fail('关联目标不存在或已归档');
      const duration=Number(input.duration??45); if(!Number.isInteger(duration)||duration<5||duration>1440) fail('预计用时应为 5–1440 分钟');
      return {...common,goalId,category:choice(input.category,['学习','项目','生活'],'学习'),notes:text(input.notes??''),due:date(input.due,'截止时间'),scheduled:datetime(input.scheduled,'安排时间'),duration,priority:choice(input.priority,['高','中','低'],'中'),status:choice(input.status,['todo','doing','done'],'todo')};
    }
    if(kind==='events') {
      const recurring=input.recurring===true;
      if(recurring) {
        const weekday=Number(input.weekday); if(!Number.isInteger(weekday)||weekday<0||weekday>6) fail('请选择星期');
        const startTime=clock(input.startTime),endTime=clock(input.endTime);
        if(endTime<=startTime) fail('课程结束时间应晚于开始时间');
        const startDate=day(input.startDate,'开始日期'),endDate=day(input.endDate,'结束日期');
        if(startDate&&endDate&&endDate<startDate) fail('重复结束日期应在开始日期之后');
        return {...common,recurring,weekday,startTime,endTime,startDate,endDate,location:text(input.location??'',300),notes:text(input.notes??'')};
      }
      const start=required(datetime(input.start,'开始时间'),'开始时间'),end=required(datetime(input.end,'结束时间'),'结束时间');
      if(new Date(end)<=new Date(start)) fail('结束时间应晚于开始时间');
      return {...common,recurring:false,start,end,location:text(input.location??'',300),notes:text(input.notes??'')};
    }
    fail('未知记录类型');
  }
  put(kind, input, actor='user', reason='') {
    if(!KINDS.includes(kind)) fail('未知记录类型');
    const before=input.id?this.get(kind,input.id):null;
    if(input.id&&!before) fail('记录不存在');
    if(before && input.version!==before.version) fail('这项内容已发生变化，请刷新后再修改');
    if(before?.archived) fail('这项内容已归档');
    const data=this.validate(kind,input); const now=new Date().toISOString();
    const row={...data,id:before?.id??randomUUID(),version:(before?.version??0)+1,archived:false,updatedAt:now};
    return this.transaction(()=>{const planBefore=kind!=='profile'?this.planning.capture():null;this.write(kind,row);if(kind==='tasks')this.planning.syncTask(row,before);this.log(kind,row.id,before,row,actor,reason||'更新记录');if(planBefore)this.planning.recordVersion(reason||'更新'+row.title,planBefore);return row;});
  }
  write(kind,row) { const {id,version,archived,updatedAt,...data}=row; this.db.run(`INSERT OR REPLACE INTO ${kind} VALUES (?,?,?,?,?)`,[id,JSON.stringify(data),version,archived?1:0,updatedAt]); }
  log(kind,id,before,after,actor,reason) { this.db.run('INSERT INTO audit VALUES (?,?,?,?,?,?,?,?,0)',[randomUUID(),kind,id,JSON.stringify(before),JSON.stringify(after),actor,text(reason,1000),new Date().toISOString()]); }
  archive(kind,id,version,actor='user',reason='归档记录') {
    const old=this.get(kind,id); if(!old||old.archived) fail('记录不存在或已归档');
    if(old.version!==version) fail('内容已变化，请刷新后重试');
    if(kind==='goals'&&this.list('tasks').some(t=>t.goalId===id&&t.status!=='done')) fail('该目标还有未完成行动，请先处理或归档关联行动');
    return this.transaction(()=>{const planBefore=kind!=='profile'?this.planning.capture():null;const row={...old,archived:true,version:old.version+1,updatedAt:new Date().toISOString()};this.write(kind,row);this.log(kind,id,old,row,actor,reason);if(planBefore)this.planning.recordVersion(reason,planBefore);return row;});
  }
  history() { return this.rows('SELECT * FROM audit ORDER BY createdAt DESC,rowid DESC LIMIT 120').map(x=>({...x,before:JSON.parse(x.beforeJson),after:JSON.parse(x.afterJson),beforeJson:undefined,afterJson:undefined})); }
  undo(id,actor='user') {
    const log=this.rows('SELECT * FROM audit WHERE id=?',[id])[0]; if(!log||log.undone) fail('这次操作已撤销或不存在');
    const current=this.get(log.kind,log.entityId),after=JSON.parse(log.afterJson),before=JSON.parse(log.beforeJson);
    if(!current||current.version!==after.version) fail('已有后续修改，不能直接撤销覆盖；请编辑当前记录');
    if(!before&&log.kind==='goals'&&this.list('tasks').some(t=>t.goalId===current.id)) fail('目标已有相关行动，请先处理行动');
    if(before?.goalId){const goal=this.get('goals',before.goalId);if(!goal||goal.archived)fail('原目标已归档，无法恢复关联');}
    return this.transaction(()=>{const planBefore=log.kind!=='profile'?this.planning.capture():null;const row={...(before??current),archived:before?before.archived:true,version:current.version+1,updatedAt:new Date().toISOString()};this.write(log.kind,row);if(log.kind==='tasks')this.planning.syncTask(row,current);this.db.run('UPDATE audit SET undone=1 WHERE id=?',[id]);this.log(log.kind,row.id,current,row,actor,'撤销：'+log.reason);if(planBefore)this.planning.recordVersion('撤销：'+log.reason,planBefore);return row;});
  }
  messages(conversationId=this.conversations.activeId()) {return this.rows('SELECT m.rowid,m.* FROM messages m JOIN message_conversations c ON m.id=c.messageId WHERE c.conversationId=? ORDER BY m.rowid',[conversationId]).map(m=>({...m,conversationId,meta:this.messageMeta(m.id)}));}
  allMessages(){return this.rows('SELECT m.rowid,m.*,c.conversationId FROM messages m LEFT JOIN message_conversations c ON m.id=c.messageId ORDER BY m.rowid').map(m=>({...m,meta:this.messageMeta(m.id)}));}
  messageMeta(id){const r=this.rows('SELECT data FROM message_meta WHERE id=?',[id])[0];return r?JSON.parse(r.data):{};}
  setMessageMeta(id,patch){this.db.run('INSERT OR REPLACE INTO message_meta VALUES (?,?)',[id,JSON.stringify({...this.messageMeta(id),...patch})]);}
  chatHistory(beforeId,conversationId=this.conversations.activeId()){let rows=this.messages(conversationId);if(beforeId){const target=rows.find(m=>m.id===beforeId);if(!target||target.role!=='user'||target.meta.supersededBy)fail('这条消息已变化，请刷新后再编辑');rows=rows.filter(m=>m.rowid<target.rowid);}const after=this.conversations.get(conversationId).contextAfter||0;return rows.filter(m=>m.rowid>after&&!m.meta.supersededBy&&!['cancelled','expired'].includes(m.meta.proactiveStatus)&&m.status==='complete'&&['user','assistant'].includes(m.role)).slice(-16);}
  startExchange(body,meta={},editId='',conversationId=this.conversations.activeId(),{preserveDraft=false}={}){
    if(editId)this.chatHistory(editId,conversationId);
    const user={id:randomUUID(),role:'user',text:body,createdAt:new Date().toISOString(),status:'complete'};
    const assistant={id:randomUUID(),role:'assistant',text:'',createdAt:new Date().toISOString(),status:'running'};
    return this.transaction(()=>{this.conversations.touch(conversationId,body,{clearDraft:!preserveDraft});if(editId){const target=this.messages(conversationId).find(m=>m.id===editId);for(const m of this.messages(conversationId).filter(m=>m.rowid>=target.rowid&&!m.meta.supersededBy&&['user','assistant'].includes(m.role)))this.setMessageMeta(m.id,{supersededBy:user.id});}this.db.run('INSERT INTO messages VALUES (?,?,?,?,?)',Object.values(user));this.conversations.link(user.id,conversationId);this.setMessageMeta(user.id,{...meta,...(editId?{replaces:editId}:{})});this.db.run('INSERT INTO messages VALUES (?,?,?,?,?)',Object.values(assistant));this.conversations.link(assistant.id,conversationId);this.setMessageMeta(assistant.id,{...meta,attachments:[],files:[],replyTo:user.id});return {user,assistant};});
  }
  resetContext(conversationId=this.conversations.activeId()){return this.transaction(()=>{const last=this.messages(conversationId).at(-1)?.rowid||0;this.conversations.write({...this.conversations.get(conversationId),contextAfter:last});return {reset:true};});}
  contextInfo(conversationId=this.conversations.activeId()){const messages=this.chatHistory('',conversationId);return {historyCount:messages.length,historyLimit:16,historyCharacters:messages.reduce((n,m)=>n+m.text.length,0),reset:!!this.conversations.get(conversationId).contextAfter};}
  addMessage(role,body,status='complete',conversationId=this.conversations.activeId()) {const row={id:randomUUID(),role,text:body,createdAt:new Date().toISOString(),status};this.transaction(()=>{this.conversations.get(conversationId);this.db.run('INSERT INTO messages VALUES (?,?,?,?,?)',Object.values(row));this.conversations.link(row.id,conversationId);});return row;}
  updateMessage(id,body,status='complete') {this.transaction(()=>this.db.run('UPDATE messages SET text=?,status=? WHERE id=?',[body,status,id]));}
  addNotice(key,title,body,kind='',entityId='') {
    if(this.rows('SELECT id FROM notices WHERE dedupe=?',[key]).length)return null;
    const r={id:randomUUID(),dedupe:key,title,body,entityKind:kind,entityId,createdAt:new Date().toISOString()};
    this.transaction(()=>this.db.run('INSERT INTO notices (id,dedupe,title,body,entityKind,entityId,createdAt) VALUES (?,?,?,?,?,?,?)',Object.values(r)));return r;
  }
  notices() {return this.rows('SELECT * FROM notices WHERE resolved=0 ORDER BY createdAt DESC LIMIT 100');}
  readNotice(id) {this.transaction(()=>this.db.run('UPDATE notices SET read=1 WHERE id=?',[id]));}
  resolveNotices(activeKeys) {this.transaction(()=>{for(const n of this.rows('SELECT * FROM notices WHERE resolved=0')){if(/^(task:|goal:|overlap:|planning:|capacity:)/.test(n.dedupe)&&!activeKeys.has(n.dedupe))this.db.run('UPDATE notices SET resolved=1 WHERE id=?',[n.id]);}});}
  snapshot() {return {studyReviews:this.studyReviews.snapshot(),projects:this.projects.list(),projectFiles:this.documents.shared(this.conversations.get().projectId).map(d=>this.documents.summary(d)),goals:this.list('goals'),tasks:this.list('tasks'),events:this.list('events'),profile:this.list('profile'),planning:this.planning.snapshot(),memory:this.memory.all(),settings:this.settings(),history:this.history(),conversations:this.conversations.list().map(({draft,...c})=>c),conversation:this.conversations.get(),messages:this.messages(),context:this.contextInfo(),notices:this.notices(),lastCheck:this.getKV('lastCheck')};}
  close() {this.persist();this.db.close();}
}

function occurrences(events,from,to){
  const result=[];
  for(const e of events){
    if(!e.recurring){if(new Date(e.end)>from&&new Date(e.start)<to)result.push({...e,start:e.start,end:e.end});continue;}
    const d=new Date(from);d.setHours(0,0,0,0);
    while(d<to){const day=localDay(d);if(d.getDay()===e.weekday&&(!e.startDate||day>=e.startDate)&&(!e.endDate||day<=e.endDate))result.push({...e,start:day+'T'+e.startTime,end:day+'T'+e.endTime});d.setDate(d.getDate()+1);}
  }
  return result;
}
function inHours(now,start,end){const time=localTime(now).slice(11);return start<end?time>=start&&time<end:time>=start||time<end;}
function planNotices(store,now=new Date()){
  const found=[];const push=(dedupe,title,body,entityKind='',entityId='')=>found.push({dedupe,title,body,entityKind,entityId});
  const tasks=store.list('tasks').filter(t=>t.status!=='done');
  for(const t of tasks){if(!t.due)continue;const due=new Date(t.due.length===10?t.due+'T23:59':t.due);const hours=(due-now)/36e5; if(hours<=24){const overdue=hours<0;push(`task:${t.id}:${t.due}:${overdue?'overdue':'soon'}`,overdue?'这件事需要确认进度':'有一项行动即将到期',`${t.title} · 截止 ${t.due.replace('T',' ')}。${overdue?'尚未记录完成，请确认实际进度或调整安排。':'可以提前准备，或检查是否需要调整。'}`,'tasks',t.id);}}
  for(const g of store.list('goals').filter(g=>g.status==='active')){if(!store.list('tasks').some(t=>t.goalId===g.id&&t.status!=='done'))push(`goal:${g.id}:${g.version}:next`,'给目标补上下一步',`“${g.title}”还没有未完成的具体行动，可以和搭档一起拆出下一步。`,'goals',g.id);if(g.due){const h=(new Date(g.due+'T23:59')-now)/36e5;if(h<=72)push(`goal:${g.id}:${g.due}:due`,'检查目标的阶段进度',`“${g.title}”的目标日期是 ${g.due}，需要核对完成标准和剩余工作。`,'goals',g.id);}}
  const end=new Date(now);end.setDate(end.getDate()+7);
  const blocks=occurrences(store.list('events'),now,end).map(x=>({id:x.id,title:x.title,start:x.start,end:x.end,kind:'events'}));
  for(const block of store.planning.state().blocks.filter(b=>b.status==='planned'&&tasks.some(t=>t.id===b.taskId))){if(new Date(block.start)<end&&new Date(block.end)>now)blocks.push({id:block.id,title:tasks.find(t=>t.id===block.taskId).title,start:block.start,end:block.end,kind:'tasks'});}
  blocks.sort((a,b)=>a.start.localeCompare(b.start));
  for(let i=0;i<blocks.length;i++)for(let j=i+1;j<blocks.length;j++){const a=blocks[i],b=blocks[j];if(new Date(b.start)>=new Date(a.end))break;if(a.id===b.id)continue;push(`overlap:${[a.id,b.id].sort().join(':')}:${a.start}:${b.start}:${a.end}:${b.end}`,'这里有一个时间冲突',`${a.title} 与 ${b.title} 在 ${b.start.replace('T',' ')} 附近重叠。请调整其中一项。`);}
  for(const issue of store.planning.health(now).filter(x=>x.type!=='overlap'))push('planning:'+issue.blockId+':'+issue.type,'已保存计划需要调整',issue.message,'tasks',issue.taskId);
  for(const c of require('./planning-health.cjs').capacity(store.planning,now))if(c.status==='insufficient')push('capacity:'+c.deadline+':'+c.shortageMinutes,'截止前的时间不足','截至 '+c.deadline.replace('T',' ')+'，确认的工作还需 '+c.demandMinutes+' 分钟，可用时间最多 '+c.capacityMinutes+' 分钟，至少缺 '+c.shortageMinutes+' 分钟。需要取舍或调整范围。');
  return found;
}
function checkPlans(store,now=new Date()){
  const added=[],activeKeys=new Set();
  for(const item of planNotices(store,now)){activeKeys.add(item.dedupe);const n=store.addNotice(item.dedupe,item.title,item.body,item.entityKind,item.entityId);if(n)added.push(n);else store.db.run('UPDATE notices SET resolved=0,title=?,body=? WHERE dedupe=?',[item.title,item.body,item.dedupe]);}
  store.resolveNotices(activeKeys);store.transaction(()=>store.setKV('lastCheck',now.toISOString()));return added;
}
module.exports={Store,KINDS,DEFAULT_SETTINGS,localDay,localTime,occurrences,inHours,checkPlans,planNotices};

