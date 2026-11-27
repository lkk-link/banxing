/* Keep one selected surface continuous across the renderer's DOM replacement. */
window.SegmentedMotion=(()=>{
 const groups=[
  ['home','.home-view-switch','data-hub-view'],
  ['goals','.filter-row','data-filter'],
  ['news','.learning-tabs:has(> [data-news-tab])','data-news-tab'],
  ['concepts','.learning-tabs:has(> [data-learning-tab])','data-learning-tab'],
  ['news-kind','.news-kind-tabs','data-news-kind'],
  ['settings','.settings-tabs','data-settings-tab','underline']
 ];
 const reduced=matchMedia('(prefers-reduced-motion: reduce)');
 let previous=new Map(),active=new Set(),observer;
 const requested=new Set();
 const selected=group=>group.querySelector(':scope > button.selected,:scope > button[aria-pressed="true"],:scope > button[aria-selected="true"]');
 function box(node,group){const a=node.getBoundingClientRect(),b=group.getBoundingClientRect();return {x:a.left-b.left+group.scrollLeft-group.clientLeft,y:a.top-b.top+group.scrollTop-group.clientTop,width:a.width,height:a.height};}
 function stop(){for(const animation of active)animation.cancel();active.clear();}
 document.addEventListener('click',event=>{
  const button=event.target.closest?.('button');if(!button||button.disabled)return;
  if(button.matches('[data-hub-date],[data-hub-month]'))requested.add('home');
  for(const [key,selector,attribute] of groups)if(button.hasAttribute(attribute)&&button.closest(selector))requested.add(key);
  // All tab changes are synchronous. A later background refresh cannot borrow intent.
  setTimeout(()=>requested.clear(),0);
 },true);
 function beforeRender(){
  window.AppMotion?.beforeRender();
  previous=new Map();observer?.disconnect();
  for(const [key,selector,attribute] of groups){
   const group=document.querySelector('#main '+selector),button=group&&selected(group),slider=group?.querySelector(':scope > .segment-slider');
   if(button&&slider){const rect=box(slider,group);if(rect.width&&rect.height)previous.set(key,{...rect,value:button.getAttribute(attribute)});}
  }
  stop();
 }
 function place(group){
  const button=selected(group),slider=group.querySelector(':scope > .segment-slider');if(!button||!slider)return null;
  const b=box(button,group),underline=group.dataset.motionStyle==='underline';
  if(underline){b.y+=b.height-2;b.height=2;}
  Object.assign(slider.style,{left:b.x+'px',top:b.y+'px',width:b.width+'px',height:b.height+'px'});
  return b;
 }
 function afterRender(){
  observer=new ResizeObserver(entries=>{for(const {target} of entries){const group=target.closest('.sliding-segments');if(group)place(group);}});
  for(const [key,selector,attribute,style] of groups){
   const group=document.querySelector('#main '+selector),button=group&&selected(group);if(!button)continue;
   group.classList.add('sliding-segments');if(style)group.dataset.motionStyle=style;
   const slider=group.querySelector(':scope > .home-view-slider')||document.createElement('span');
   slider.classList.add('segment-slider');slider.setAttribute('aria-hidden','true');if(!slider.parentElement)group.prepend(slider);
   const next=place(group),old=previous.get(key);
   if(old&&next?.width&&requested.has(key)&&old.value!==button.getAttribute(attribute)&&!reduced.matches&&slider.animate){
    const animation=slider.animate([
     {transform:`translate(${old.x-next.x}px,${old.y-next.y}px) scale(${old.width/next.width},${old.height/next.height})`},
     {transform:'translate(0,0) scale(1)'}
    ],{duration:300,easing:'cubic-bezier(.2,.8,.25,1.08)'});
    active.add(animation);animation.finished.catch(()=>{}).then(()=>active.delete(animation));
   }
   observer.observe(group);for(const child of group.querySelectorAll(':scope > button'))observer.observe(child);
  }
  previous.clear();requested.clear();
 }
 reduced.addEventListener('change',stop);
 return {beforeRender,afterRender};
})();
