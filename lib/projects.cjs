const {randomUUID}=require('node:crypto');
class Projects {
 constructor(store){this.store=store;store.db.run('CREATE TABLE IF NOT EXISTS projects (id TEXT PRIMARY KEY,data TEXT NOT NULL)');}
 list(){return this.store.rows('SELECT data FROM projects ORDER BY rowid DESC').map(r=>JSON.parse(r.data));}
 get(id){const p=this.list().find(p=>p.id===id);if(!p)throw Error('项目不存在');return p;}
 save(name,id){if(typeof name!=='string'||!name.trim()||name.trim().length>80)throw Error('项目名称请输入 1–80 个字');const p=id?this.get(id):{id:randomUUID(),createdAt:new Date().toISOString()};return this.store.transaction(()=>{const v={...p,name:name.trim()};this.store.db.run('INSERT OR REPLACE INTO projects VALUES (?,?)',[v.id,JSON.stringify(v)]);return v;});}
 select(id=null){if(id)this.get(id);const c=this.store.conversations;const latest=c.list().find(x=>!x.archived&&(x.projectId||null)===id);return latest?c.select(latest.id):c.create(id);}
}
module.exports={Projects};
