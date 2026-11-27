const path=require('node:path');
class Startup {
 constructor(app,{testing=false,executable=process.execPath,source=path.resolve(__dirname,'..')}={}){this.app=app;this.testing=testing;this.options={path:executable,args:app.isPackaged?['--background']:[source,'--background']};}
 status(fresh=false){if(!fresh&&this.cached&&Date.now()-this.checkedAt<20000)return this.cached;this.checkedAt=Date.now();if(this.testing)return this.cached={registered:false,enabled:false,testing:true};try{const r=this.app.getLoginItemSettings(this.options);const item=r.launchItems?.find(i=>i.name==='cn.banxing.companion'&&path.resolve(i.path).toLowerCase()===path.resolve(this.options.path).toLowerCase());return this.cached={registered:r.openAtLogin,enabled:!!r.openAtLogin&&(item?item.enabled:!!r.executableWillLaunchAtLogin),path:this.options.path,args:this.options.args};}catch(e){return this.cached={registered:false,enabled:false,error:e.message};}}
 set(enabled){if(this.testing)throw Error('测试运行不修改 Windows 自启项');this.app.setLoginItemSettings({...this.options,name:'cn.banxing.companion',openAtLogin:enabled,enabled});const result=this.status(true);if(enabled&&!result.enabled)throw Error('Windows 尚未允许伴行自启，请检查启动应用设置');if(!enabled&&result.registered)throw Error('Windows 自启项未能关闭');return result;}
}
module.exports={Startup};
