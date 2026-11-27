/* User-driven navigation only. No observer animates arriving data or typed text. */
window.AppMotion=(()=>{
 const reduced=matchMedia('(prefers-reduced-motion: reduce)');
 const running=new Map();let navigationSerial=0;
 const main=()=>document.getElementById('main');
 const inChat=()=>document.body.classList.contains('chat-open');
 function stop(){for(const animation of running.values())animation.cancel();running.clear();}
 function enter(node,direction=1){
  if(!node||!node.isConnected||reduced.matches||!node.animate)return;
  running.get(node)?.cancel();
  const animation=node.animate([
   {opacity:.78,transform:`translateY(${direction*8}px)`},
   {opacity:1,transform:'translateY(0)'}
  ],{duration:220,easing:'cubic-bezier(.16,1,.3,1)'});
  running.set(node,animation);
  animation.finished.catch(()=>{}).then(()=>{if(running.get(node)===animation)running.delete(node);});
 }
 function trackNavigation(){
  const wasChat=inChat(),page=main()?.dataset.page,serial=++navigationSerial;
  // A native event can run microtasks between listeners; wait for its handlers.
  setTimeout(()=>{
   if(serial!==navigationSerial)return;
   const chat=inChat();
   if(chat!==wasChat)enter(chat?document.querySelector('.chat-content'):main(),chat?1:-1);
   else if(!chat&&page!==main()?.dataset.page)enter(main());
  },0);
 }
 document.addEventListener('click',event=>{
  const target=event.target.closest?.('button');
  if(!target||target.disabled)return;
  // The actual destination change is the signal, including contextual chat actions.
  trackNavigation();
 },true);
 document.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&inChat()&&!document.querySelector('dialog[open],:popover-open'))trackNavigation();
 },true);
 reduced.addEventListener('change',stop);
 addEventListener('resize',stop);
 return {beforeRender:stop};
})();
