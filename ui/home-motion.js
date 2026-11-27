/* Calendar navigation belongs to the action that requested it, never a refresh. */
window.HomeMotion=(()=>{
 const levels={day:0,month:1,year:2};
 const reduced=matchMedia('(prefers-reduced-motion: reduce)');
 let running=null;
 function stop(){running?.cancel();running=null;}
 function switchView(change,{from,to,focus}={}){
  const main=document.getElementById('main');
  stop();change();
  if(!main)return;
  main.scrollTop=0;
  if(focus)main.querySelector(focus)?.focus({preventScroll:true});
  const content=main.querySelector('.home-calendar-content');
  if(!content||from===to||reduced.matches||!content.animate)return;
  // The level change is spatial; the calendar and its hit targets never scale.
  const direction=levels[to]<levels[from]?1:-1;
  const animation=content.animate([
   {opacity:.72,transform:`translateY(${direction*8}px)`},
   {opacity:1,transform:'translateY(0)'}
  ],{duration:240,easing:'cubic-bezier(.16,1,.3,1)'});
  running=animation;
  animation.finished.catch(()=>{}).then(()=>{if(running===animation)running=null;});
 }
 addEventListener('resize',stop);
 reduced.addEventListener('change',stop);
 return {beforeRender:stop,switchView};
})();
