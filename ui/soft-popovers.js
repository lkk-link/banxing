/* Manual dismissal avoids the native pointer-down dismissal reopening a menu on click. */
window.SoftPopovers=(()=>{
 const menus=new Map();
 function register(menu,{trigger,close}){
  menu.setAttribute('popover','manual');menu.classList.add('soft-popover');menu.inert=true;
  menus.set(menu,{trigger,close});
  menu.addEventListener('beforetoggle',event=>{const open=event.newState==='open';menu.inert=!open;menu.setAttribute('aria-hidden',String(!open));});
 }
 document.addEventListener('beforetoggle',event=>{
  if(event.newState!=='open'||!event.target.hasAttribute?.('popover'))return;
  for(const [menu,options] of menus)if(menu!==event.target&&menu.matches(':popover-open'))options.close(false);
 },true);
 document.addEventListener('pointerdown',event=>{
  for(const [menu,options] of menus)if(menu.matches(':popover-open')&&!menu.contains(event.target)&&!event.target.closest(options.trigger))options.close(false);
 },true);
 document.addEventListener('keydown',event=>{
  if(event.key!=='Escape')return;
  for(const [menu,options] of menus)if(menu.matches(':popover-open')){event.preventDefault();event.stopPropagation();options.close(true);break;}
 },true);
 document.addEventListener('focusin',event=>{
  for(const [menu,options] of menus)if(menu.matches(':popover-open')&&!menu.contains(event.target)&&!event.target.closest(options.trigger))options.close(false);
 });
 return {register};
})();
