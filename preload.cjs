const {contextBridge,ipcRenderer,webUtils}=require('electron');
contextBridge.exposeInMainWorld('companion',{
 request:(action,payload)=>ipcRenderer.invoke('companion:request',action,payload),
 importDroppedFiles:(files,owner)=>{
  if(!Array.isArray(files)||!files.length||files.length>16)throw Error('每次最多拖入 16 份资料');
  const paths=files.map(file=>{const p=webUtils.getPathForFile(file);if(!p)throw Error('无法取得文件位置，请从文件资源管理器拖入');return p;});
  return ipcRenderer.invoke('companion:importDroppedFiles',paths,owner);
 },
 subscribe:fn=>{const listener=(_event,payload)=>fn(payload);ipcRenderer.on('companion:event',listener);return ()=>ipcRenderer.removeListener('companion:event',listener);}
});
