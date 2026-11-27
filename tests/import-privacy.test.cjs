const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {Store}=require('../lib/store.cjs');

async function fixture(t){
 const work=path.resolve(__dirname,'../../work');fs.mkdirSync(work,{recursive:true});
 const root=fs.mkdtempSync(path.join(work,'import-privacy-'));
 const source=path.join(root,'course');fs.mkdirSync(source);
 const store=await Store.open(path.join(root,'data'));
 t.after(()=>{store.close();assert.equal(path.dirname(path.resolve(root)),work);fs.rmSync(root,{recursive:true,force:true});});
 const write=(relative,body='fixture content')=>{const file=path.join(source,relative);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,body);return file;};
 return {store,source,write,owner:{conversationId:store.conversations.activeId()}};
}

test('folder import excludes credential trees, credential names and renamed private keys',async t=>{
 const {store,source,write,owner}=await fixture(t);
 write('lecture.md','密码学课程中的 private key 是一个概念。');
 write('examples/config.json','{"topic":"probability"}');
 write('auth.js','export const lesson = "authentication example";');write('auth-guide.md','登录模块课程笔记');
 for(const name of ['.env.json','auth.json','auth.json.bak','credentials.json','secrets.toml','service-account.json','private_key.txt','id_ed25519.txt','certificate.key.txt','.codex/runtime/session.json','.AWS/config.ini','.ssh/readme.txt'])write(name,'fake credential fixture');
 write('renamed.txt','-----BEGIN OPENSSH PRIVATE KEY-----\nnot-a-real-key\n-----END OPENSSH PRIVATE KEY-----');
 const result=await store.documents.import(source,owner),doc=store.documents.get(result.id);
 assert.deepEqual(doc.files.map(f=>f.relativePath).sort(),['auth-guide.md','auth.js','examples/config.json','lecture.md']);
 assert.equal(result.skipped,13);
 assert.equal(store.documents.read([result.id],{action:'search',query:'fake credential fixture'}).total,0);
 assert.equal(fs.readdirSync(path.join(store.documents.dir,doc.id)).length,8,'only four permitted files and their extracted text are copied');
});

test('linked folder refresh applies the same exclusion to new and changed files',async t=>{
 const {store,source,write,owner}=await fixture(t);
 write('lecture.md','课程笔记第一版');write('notes.txt','原本是普通笔记');
 const result=await store.documents.import(source,owner);
 const formerFile=store.documents.get(result.id).files.find(f=>f.name==='notes.txt');
 write('auth.json','new fake token');write('.aws/session.json','another fake token');
 write('notes.txt','-----BEGIN RSA PRIVATE KEY-----\nnot-a-real-key');
 write('lecture.md','课程笔记第二版');
 assert.equal(await store.documents.refresh(result.id),true);
 const doc=store.documents.get(result.id);
 assert.deepEqual(doc.files.map(f=>f.name),['lecture.md']);assert.equal(doc.skipped,3);
 assert.throws(()=>store.documents.read([doc.id],{action:'read',importId:doc.id,fileId:formerFile.id}),/无权读取/);
 const read=store.documents.read([doc.id],{action:'read',importId:doc.id,fileId:doc.files[0].id});
 assert.equal(read.text,'课程笔记第二版');
 assert.equal(await store.documents.refresh(result.id),false,'unchanged exclusions do not trigger endless updates');
});

test('an explicitly selected supported file stays available without scanning its siblings',async t=>{
 const {store,write,owner}=await fixture(t);
 const file=write('.codex/auth.json','{"example":"selected by user"}');
 write('.codex/other.json','must not be included');
 const result=await store.documents.import(file,owner);
 assert.equal(result.count,1);
 let doc=store.documents.get(result.id);assert.equal(doc.kind,'file');
 write('.codex/auth.json','{"example":"updated by user"}');
 assert.equal(await store.documents.refresh(doc.id),true);doc=store.documents.get(doc.id);
 assert.equal(doc.files.length,1);
 assert.equal(store.documents.read([doc.id],{action:'read',importId:doc.id,fileId:doc.files[0].id}).text,'{"example":"updated by user"}');
});

test('refresh never widens a selected file into a folder when its filesystem type changes',async t=>{
 const {store,write,owner}=await fixture(t);
 const file=write('selected.json','{"note":"original"}');
 const result=await store.documents.import(file,owner),doc=store.documents.get(result.id);
 fs.unlinkSync(file);fs.mkdirSync(file);fs.writeFileSync(path.join(file,'auth.json'),'must not be scanned');
 await store.documents.refresh(doc.id);
 const current=store.documents.get(doc.id);assert.match(current.syncError,/文件类型已改变/);
 assert.equal(current.files.length,1);
 const read=store.documents.read([doc.id],{action:'read',importId:doc.id,fileId:doc.files[0].id});
 assert.equal(read.stale,true);assert.equal(read.text,undefined);
});

test('selecting a credential directory does not turn folder selection into file consent',async t=>{
 const {store,source,write,owner}=await fixture(t);
 write('.ssh/lesson.txt','not imported as part of a sensitive directory');
 await assert.rejects(store.documents.import(path.join(source,'.ssh'),owner),/未找到支持的文件/);
 assert.equal(store.documents.all().length,0);
 assert.equal(fs.existsSync(path.join(source,'.ssh','lesson.txt')),true,'the source is never removed');
});
