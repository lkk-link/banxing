// Coordinates and bounds stay in Electron's device-independent screen units.
class PetMotion {
 constructor({getWindow,isExpanded,screen,onHop=()=>{},onDragStart=()=>{},random=Math.random}){Object.assign(this,{getWindow,isExpanded,screen,onHop,onDragStart,random});this.pauses=new Set();this.drag=null;this.animation=null;this.nextHop=Date.now()+this.delay();this.timer=setInterval(()=>this.tick(),1000);this.timer.unref?.();}
 delay(){return 22000+this.random()*23000;}
 window(){const w=this.getWindow();return w&&!w.isDestroyed()?w:null;}
 // The compact window includes transparent padding around the 62px pet button.
 // Keep the pet visible, not the padding. Manual placement includes the taskbar.
 footprint(bounds){return this.isExpanded()?{x:0,y:0,width:bounds.width,height:bounds.height}:{x:9,y:12,width:62,height:63};}
 area(bounds,point){const display=point?this.screen.getDisplayNearestPoint(point):this.screen.getDisplayMatching(bounds);return this.isExpanded()?display.workArea:(display.bounds||display.workArea);}
 clamp(bounds,point){if(!this.isExpanded())bounds={...bounds,width:86,height:86};const area=this.area(bounds,point),pet=this.footprint(bounds);return {...bounds,x:Math.round(Math.max(area.x-pet.x,Math.min(area.x+area.width-pet.x-pet.width,bounds.x))),y:Math.round(Math.max(area.y-pet.y,Math.min(area.y+area.height-pet.y-pet.height,bounds.y)))};}
 // setPosition round-trips the current size through Windows DPI conversion.
 // At fractional scaling this can grow the transparent window on every move.
 place(window,bounds){window.setBounds(bounds,false);}
 cancel(){clearInterval(this.animation);this.animation=null;this.nextHop=Date.now()+this.delay();}
 pause(key,on){if(on){this.pauses.add(key);this.cancel();}else{this.pauses.delete(key);this.nextHop=Date.now()+this.delay();}}
 begin(point){this.end();this.cancel();const w=this.window();if(!w)return;this.drag={point:this.point(point),bounds:w.getBounds(),at:Date.now(),moved:false};}
 // Read the OS cursor in DIP, independently of events from the moving renderer.
 beginTracking(){this.begin(this.screen.getCursorScreenPoint());this.dragTimer=setInterval(()=>{if(!this.drag||Date.now()-this.drag.at>120000){this.end();return;}this.move(this.screen.getCursorScreenPoint());},16);this.dragTimer.unref?.();}
 point(p){if(!p||!Number.isFinite(p.x)||!Number.isFinite(p.y)||Math.abs(p.x)>100000||Math.abs(p.y)>100000)throw Error('无效的拖动坐标');return {x:Math.round(p.x),y:Math.round(p.y)};}
 move(point){const w=this.window();if(!w||!this.drag)return;const p=this.point(point),d=this.drag;if(!d.moved){if(Math.hypot(p.x-d.point.x,p.y-d.point.y)<=6)return w.getBounds();d.moved=true;const before=w.getBounds();this.onDragStart();const after=w.getBounds();d.bounds={...after,x:d.bounds.x+after.x-before.x,y:d.bounds.y+after.y-before.y};}const b=this.clamp({...d.bounds,x:d.bounds.x+p.x-d.point.x,y:d.bounds.y+p.y-d.point.y},p);const current=w.getBounds();if(current.x!==b.x||current.y!==b.y)this.place(w,b);return b;}
 endTracking(cancelled=false){if(this.drag&&!cancelled)this.move(this.screen.getCursorScreenPoint());return this.end();}
 end(){const moved=!!this.drag?.moved;clearInterval(this.dragTimer);this.dragTimer=null;this.drag=null;this.nextHop=Date.now()+this.delay();return {moved};}
 keepVisible(){const w=this.window();if(w){this.cancel();const b=this.clamp(w.getBounds());this.place(w,b);}}
 tick(now=Date.now()){if(this.drag&&now-this.drag.at>120000)this.end();if(now<this.nextHop)return false;this.nextHop=now+this.delay();return this.hop();}
 hop(){const w=this.window();if(!w||!w.isVisible()||this.isExpanded()||this.drag||this.pauses.size||this.animation)return false;
  const from=w.getBounds(),area=this.area(from),pet=this.footprint(from);const to=this.clamp({...from,x:from.x+(this.random()<.5?-1:1)*(30+this.random()*55),y:from.y+(this.random()-.5)*32});const height=Math.min(18,Math.max(0,Math.min(from.y,to.y)+pet.y-area.y)),start=Date.now(),duration=720;this.onHop(duration);
  this.animation=setInterval(()=>{const target=this.window();if(!target||this.isExpanded()||this.drag||this.pauses.size){this.cancel();return;}const t=Math.min(1,(Date.now()-start)/duration),u=t*t*(3-2*t);this.place(target,{...to,x:Math.round(from.x+(to.x-from.x)*u),y:Math.round(from.y+(to.y-from.y)*u-height*Math.sin(Math.PI*t))});if(t===1)this.cancel();},16);this.animation.unref?.();return true;
 }
 close(){this.cancel();clearInterval(this.timer);this.end();}
}
module.exports={PetMotion};
