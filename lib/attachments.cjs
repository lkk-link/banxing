const fs=require('node:fs'),path=require('node:path'),{randomUUID}=require('node:crypto');
const MAX_IMAGES=4,MAX_BYTES=10*1024*1024;
class Attachments {
 constructor(store){this.store=store;this.dir=path.join(store.dir,'attachments');}
 get(id){if(typeof id!=='string'||!/^[\da-f-]{36}$/.test(id))throw new Error('无效的图片附件');const r=this.store.rows('SELECT data FROM attachments WHERE id=?',[id])[0];if(!r)throw new Error('图片附件不存在，请重新添加');return JSON.parse(r.data);}
 file(id){this.get(id);const file=path.join(this.dir,id+'.png');if(!fs.existsSync(file))throw new Error('本地图片已丢失，请重新添加');return file;}
 list(ids=[]){if(!Array.isArray(ids)||ids.length>MAX_IMAGES||new Set(ids).size!==ids.length)throw new Error('每条消息最多 4 张不同图片');return ids.map(id=>{const a=this.get(id);this.file(id);return a;});}
 import(dataUrl,name,nativeImage){
  if(typeof dataUrl!=='string'||dataUrl.length>Math.ceil(MAX_BYTES*4/3)+100)throw new Error('每张图片最多 10 MB');
  const m=/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl);if(!m)throw new Error('请添加 PNG、JPG 或 WebP 图片');const bytes=Buffer.from(m[2],'base64');if(bytes.length>MAX_BYTES)throw new Error('每张图片最多 10 MB');
  const image=nativeImage.createFromBuffer(bytes);if(image.isEmpty())throw new Error('图片无法读取，请换一张图片');const {width,height}=image.getSize();if(!width||!height||width*height>40e6)throw new Error('图片分辨率过大，请先缩小到 4000 万像素以内');
  const png=image.toPNG();if(png.length>25*1024*1024)throw new Error('图片展开后过大，请先缩小图片');
  const id=randomUUID(),filename=typeof name==='string'?path.basename(name).slice(0,160):'图片.png',a={id,name:filename||'图片.png',type:'image/png',width,height,size:png.length,preview:image.resize({width:Math.max(1,Math.round(width*Math.min(1,280/width,200/height))),height:Math.max(1,Math.round(height*Math.min(1,280/width,200/height))),quality:'good'}).toDataURL()};
  fs.mkdirSync(this.dir,{recursive:true});const file=path.join(this.dir,id+'.png');fs.writeFileSync(file,png,{flag:'wx'});
  try{this.store.transaction(()=>this.store.db.run('INSERT INTO attachments VALUES (?,?)',[id,JSON.stringify(a)]));}catch(e){fs.unlinkSync(file);throw e;}return a;
 }
 imageInput(id){return {type:'localImage',path:this.file(id)};}
}
module.exports={Attachments,MAX_IMAGES,MAX_BYTES};
