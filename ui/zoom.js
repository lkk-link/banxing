(()=>{
 const presets=[25,33,50,67,75,85,90,100,110,115,125,150,175,200,250,300,400,500];let menu=null;
 function close(restore=false){const old=menu;menu=null;if(old){if(old.matches(':popover-open'))old.hidePopover();old.remove();}document.querySelectorAll('[data-custom-zoom],[data-zoom-menu]').forEach(e=>e.setAttribute('aria-expanded','false'));if(restore)document.querySelector('[data-custom-zoom]')?.focus({preventScroll:true});}
 function open(){if(menu){close(true);return;}const input=document.querySelector('[data-custom-zoom]');if(!input)return;const current=Number(input.value),r=input.parentElement.getBoundingClientRect();
  menu=document.createElement('div');menu.id='zoom-picker';menu.className='zoom-picker';menu.setAttribute('popover','auto');menu.setAttribute('role','listbox');menu.setAttribute('aria-label','缩放比例');
  for(const value of [...new Set([...presets,current].filter(x=>Number.isInteger(x)&&x>=25&&x<=500))].sort((a,b)=>a-b)){const b=document.createElement('button');b.type='button';b.setAttribute('role','option');b.setAttribute('aria-selected',String(current===value));b.tabIndex=current===value?0:-1;b.dataset.zoomValue=value;b.textContent=value+'%';menu.append(b);}
  document.body.append(menu);const width=Math.min(156,innerWidth-24),height=Math.min(320,innerHeight-24);menu.style.width=width+'px';menu.style.maxHeight=height+'px';menu.style.left=Math.max(12,Math.min(r.right-width,innerWidth-width-12))+'px';menu.style.top=Math.max(12,Math.min(r.bottom+6,innerHeight-height-12))+'px';
  menu.showPopover();document.querySelectorAll('[data-custom-zoom],[data-zoom-menu]').forEach(e=>e.setAttribute('aria-expanded','true'));const selected=menu.querySelector('[aria-selected=true]')||menu.firstElementChild;selected.focus({preventScroll:true});menu.scrollTop=selected.offsetTop-menu.clientHeight/2+selected.offsetHeight/2;
  menu.addEventListener('toggle',e=>{if(e.newState==='closed'&&menu===e.target)close();});
  menu.addEventListener('click',async e=>{const b=e.target.closest('[data-zoom-value]');if(!b)return;const value=Number(b.dataset.zoomValue);close();try{await api('settings',{uiScale:value});await refresh();document.querySelector('[data-custom-zoom]')?.focus({preventScroll:true});}catch(error){toast(error.message);}});
  menu.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close(true);return;}if(['ArrowUp','ArrowDown','Home','End'].includes(e.key)){e.preventDefault();const items=[...menu.children],i=items.indexOf(document.activeElement),next=e.key==='Home'?0:e.key==='End'?items.length-1:(i+(e.key==='ArrowDown'?1:-1)+items.length)%items.length;items[next].focus({preventScroll:true});menu.scrollTop=items[next].offsetTop-menu.clientHeight/2+items[next].offsetHeight/2;}});
 }
 document.addEventListener('click',e=>{if(e.target.closest('[data-zoom-menu]'))open();});
 document.addEventListener('keydown',e=>{if(e.target.hasAttribute?.('data-custom-zoom')&&['ArrowDown','F4'].includes(e.key)){e.preventDefault();open();}});
 addEventListener('resize',()=>close());
})();
