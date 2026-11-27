/* Keep the real inputs for typing, validation and FormData; replace only their picker. */
(()=>{
 const selector='input[type="time"]';
 const pad=n=>String(n).padStart(2,'0');
 const clock='<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="6.5"/><path d="M10 6v4l2.5 1.5"/></svg>';
 let active=null,menu=null,trigger=null,hour=0,minute=0;let pageScroll=new Map();
 function enhance(root){
  const inputs=[...(root.matches?.(selector)?[root]:[]),...root.querySelectorAll(selector)];
  for(const input of inputs){if(input.parentElement?.classList.contains('temporal-field'))continue;
   const wrapper=document.createElement('span');wrapper.className='temporal-field temporal-'+input.type;
   const button=document.createElement('button');button.type='button';button.className='temporal-trigger';button.innerHTML=clock;
   button.setAttribute('aria-label','选择时间');button.setAttribute('aria-haspopup','dialog');button.setAttribute('aria-expanded','false');
   input.before(wrapper);wrapper.append(input,button);button.disabled=input.disabled||input.readOnly;
  }
 }
 function name(input){return input.getAttribute('aria-label')||input.closest('.setting-row')?.querySelector('strong')?.textContent||input.labels?.[0]?.textContent.trim()||'选择时间';}
 function close(restore=true){pageScroll.clear();const b=trigger,m=menu;active=null;trigger=null;menu=null;if(b?.isConnected)b.setAttribute('aria-expanded','false');if(m){if(m.matches(':popover-open'))m.hidePopover();m.remove();}if(restore&&b?.isConnected)b.focus({preventScroll:true});}
 function value(){return `${pad(hour)}:${pad(minute)}`;}
 function validity(v){const probe=active.cloneNode();probe.value=v;return probe.checkValidity();}
 function sync(){
  for(const b of menu.querySelectorAll('[data-unit]')){const selected=Number(b.dataset.wheelValue)===(b.dataset.unit==='hour'?hour:minute);b.classList.toggle('is-selected',selected);b.setAttribute('aria-selected',String(selected&&b.hasAttribute('data-value')));b.tabIndex=selected&&b.hasAttribute('data-value')?0:-1;}
  const valid=validity(value());menu.querySelector('[data-temporal="confirm"]').disabled=!valid;
  menu.querySelector('.temporal-error').textContent=valid?'':'请选择允许范围内的时间';
 }
 function reveal(unit,initial=false){const column=menu.querySelector(`[data-column="${unit}"]`),selected=column?.querySelector('[aria-selected="true"]');if(!selected)return;const top=selected.offsetTop,bottom=top+selected.offsetHeight;if(initial||top<column.scrollTop)column.scrollTop=top-4;else if(bottom>column.scrollTop+column.clientHeight)column.scrollTop=bottom-column.clientHeight+4;}

 function position(){if(!menu||!active?.isConnected)return;const r=active.parentElement.getBoundingClientRect(),width=Math.min(188,innerWidth-24);menu.style.width=width+'px';menu.style.maxHeight=Math.max(40,innerHeight-24)+'px';menu.style.left=Math.max(12,Math.min(r.right-width,innerWidth-width-12))+'px';const height=Math.min(menu.scrollHeight,innerHeight-24),below=innerHeight-r.bottom-12;menu.style.top=Math.max(12,Math.min(below>=height?r.bottom+6:r.top-height-6,innerHeight-height-12))+'px';}
 function open(input,button){
  if(input.disabled||input.readOnly)return;if(active===input){close();return;}close(false);active=input;trigger=button;
  [hour,minute]=(input.value||'00:00').split(':').map(Number);
  menu=document.createElement('div');menu.id='temporal-picker';menu.className='temporal-picker';menu.setAttribute('popover','auto');menu.setAttribute('role','dialog');menu.setAttribute('aria-label',name(input));
  menu.innerHTML='<div class="temporal-time-columns">'+[['hour','小时',24],['minute','分钟',60]].map(([unit,label,count])=>'<section><div class="temporal-column" data-column="'+unit+'" role="listbox" aria-label="'+label+'">'+Array.from({length:count*5},(_,i)=>{const value=i%count,canonical=i>=count*2&&i<count*3;return '<button type="button" role="option" data-unit="'+unit+'" data-wheel-value="'+value+'" '+(canonical?'data-value="'+value+'"':'aria-hidden="true"')+'>'+pad(value)+'</button>';}).join('')+'</div></section>').join('')+'</div><p class="temporal-error" role="status"></p><footer><button type="button" data-temporal="clear">清空</button><span></span><button type="button" class="temporal-confirm" data-temporal="confirm">确定</button></footer>';
  menu.querySelector('[data-temporal="clear"]').hidden=input.required;
  // A modal dialog's descendants remain interactive when its picker is in the top layer.
  (input.closest('dialog[open]')||document.body).append(menu);trigger.setAttribute('aria-expanded','true');trigger.setAttribute('aria-controls','temporal-picker');
  sync();position();menu.showPopover();position();reveal('hour',true);reveal('minute',true);
  (menu.querySelector('[aria-selected="true"]')||menu.querySelector('[aria-pressed="true"]')||menu.querySelector('[data-temporal="confirm"]')).focus({preventScroll:true});
  // Ignore a pending scroll event from bringing the trigger into view before opening.
  for(let parent=input.parentElement;parent;parent=parent.parentElement)pageScroll.set(parent,[parent.scrollLeft,parent.scrollTop]);
  // Rebase to an identical middle cycle before the scroll range can run out.
  for(const column of menu.querySelectorAll('[data-column]'))column.addEventListener('scroll',()=>{
   if(!menu?.contains(column))return;
   const unit=column.dataset.column,count=unit==='hour'?24:60,items=column.children;
   const stride=items[1].offsetTop-items[0].offsetTop,first=items[0].offsetTop+items[0].offsetHeight/2;
   const index=Math.max(0,Math.min(items.length-1,Math.round((column.scrollTop+column.clientHeight/2-first)/stride))),selected=index%count;
   if(index<count||index>=count*4)column.scrollTop+=(count*2+selected-index)*stride;
  },{passive:true});
  menu.addEventListener('toggle',event=>{if(event.newState==='closed'&&menu===event.target)close(false);});
  menu.addEventListener('click',event=>{
   const b=event.target.closest('button');if(!b||b.disabled)return;
   if(b.dataset.unit){if(b.dataset.unit==='hour')hour=Number(b.dataset.wheelValue);else minute=Number(b.dataset.wheelValue);sync();return;}
   const action=b.dataset.temporal;
   if(action==='cancel')close();
   if(action==='confirm'||action==='clear'){
    const input=active,v=action==='clear'?'':value();if(input.disabled||input.readOnly){close();return;}if(!validity(v))return;const changed=input.value!==v;input.value=v;close(false);input.focus({preventScroll:true});if(changed){input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));}
   }
  });
  menu.addEventListener('keydown',event=>{
   if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close();return;}
   const b=event.target.closest('[data-unit]');if(b&&['ArrowUp','ArrowDown','Home','End'].includes(event.key)){
    event.preventDefault();const unit=b.dataset.unit,max=unit==='hour'?23:59,old=unit==='hour'?hour:minute,next=event.key==='Home'?0:event.key==='End'?max:(old+(event.key==='ArrowDown'?1:-1)+max+1)%(max+1);if(unit==='hour')hour=next;else minute=next;sync();menu.querySelector(`[data-unit="${unit}"][data-value="${next}"]`).focus({preventScroll:true});reveal(unit);
   }
  });
 }
 document.addEventListener('click',event=>{const button=event.target.closest('.temporal-trigger');if(button)open(button.previousElementSibling,button);});
 document.addEventListener('keydown',event=>{if(event.target.matches?.(selector)&&((event.altKey&&event.key==='ArrowDown')||event.key==='F4')){event.preventDefault();open(event.target,event.target.nextElementSibling);}});
 document.addEventListener('wheel',event=>{if(menu&&!menu.contains(event.target))close(false);},{capture:true,passive:true});
 document.addEventListener('scroll',event=>{
  if(!menu||menu.contains(event.target))return;
  const target=event.target===document?document.scrollingElement:event.target,previous=pageScroll.get(target);
  if(!previous||target.scrollLeft!==previous[0]||target.scrollTop!==previous[1])close(false);
 },true);
 addEventListener('resize',()=>close(false));
 const observer=new MutationObserver(()=>{enhance(document);if(active&&!active.isConnected)close(false);for(const b of document.querySelectorAll('.temporal-trigger')){const disabled=b.previousElementSibling.disabled||b.previousElementSibling.readOnly;if(b.disabled!==disabled)b.disabled=disabled;}});
 enhance(document);observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['disabled','readonly']});
})();
