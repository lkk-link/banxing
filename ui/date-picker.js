/* A compact local calendar for the home-page date field. */
(()=>{
 const pad=n=>String(n).padStart(2,'0'),key=d=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
 const parse=s=>{const m=String(s).match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);if(!m)return null;const d=new Date(Number(m[1]),Number(m[2])-1,Number(m[3]));return d.getFullYear()===Number(m[1])&&d.getMonth()===Number(m[2])-1&&d.getDate()===Number(m[3])?d:null;};
 const arrow=direction=>`<svg viewBox="0 0 20 20" aria-hidden="true"><path d="${direction==='prev'?'m12 5-5 5 5 5':'m8 5 5 5-5 5'}"/></svg>`;
 let menu,input,trigger,shown,focused,selected,mode='days',minimum,maximum;const scrollPositions=new Map();
 const allowed=d=>key(d)>=minimum&&key(d)<=maximum;
 const clamp=d=>key(d)<minimum?parse(minimum):key(d)>maximum?parse(maximum):d;
 function close(restore=false){const old=trigger;input=null;trigger=null;scrollPositions.clear();if(old?.isConnected)old.setAttribute('aria-expanded','false');if(menu?.matches(':popover-open'))menu.hidePopover();if(restore&&old?.isConnected)old.focus({preventScroll:true});}
 function position(){if(!menu||!input?.isConnected)return;const r=input.closest('.plan-date-control').getBoundingClientRect(),width=Math.min(matchMedia('(any-pointer:coarse)').matches?350:306,innerWidth-20);menu.style.width=width+'px';menu.style.maxHeight=Math.max(80,innerHeight-20)+'px';menu.style.left=Math.max(10,Math.min(r.left,innerWidth-width-10))+'px';const height=Math.min(menu.scrollHeight,innerHeight-20),top=innerHeight-r.bottom-10>=height?r.bottom+7:r.top-height-7;menu.style.top=Math.max(10,Math.min(top,innerHeight-height-10))+'px';}
 function render(){
  const year=shown.getFullYear(),month=shown.getMonth(),today=key(new Date());
  const prior=mode==='days'?new Date(year,month,0):new Date(year-1,11,31),next=mode==='days'?new Date(year,month+1,1):new Date(year+1,0,1);
  menu.innerHTML=`<header><button type="button" class="calendar-period" data-calendar="period" aria-label="${mode==='days'?'选择年月':'返回日期'}">${year} 年 ${mode==='days'?(month+1)+' 月':''}<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 6 4 4 4-4"/></svg></button><div class="calendar-nav"><button type="button" data-calendar="prev" aria-label="上个${mode==='days'?'月':'年'}" ${key(prior)<minimum?'disabled':''}>${arrow('prev')}</button><button type="button" data-calendar="next" aria-label="下个${mode==='days'?'月':'年'}" ${key(next)>maximum?'disabled':''}>${arrow('next')}</button></div></header>`;
  if(mode==='days'){
   const start=new Date(year,month,1);start.setDate(1-(start.getDay()+6)%7);
   menu.innerHTML+='<div class="calendar-weekdays" aria-hidden="true">'+['一','二','三','四','五','六','日'].map(x=>`<span>${x}</span>`).join('')+'</div><div class="calendar-days" role="group" aria-label="选择日期">'+Array.from({length:42},(_,i)=>{const d=new Date(start);d.setDate(start.getDate()+i);const value=key(d),valid=allowed(d);return `<button type="button" data-calendar-day="${value}" class="calendar-day ${d.getMonth()!==month?'outside-month':''}" aria-label="${d.getFullYear()}年${d.getMonth()+1}月${d.getDate()}日" aria-pressed="${value===selected}" ${value===today?'aria-current="date"':''} tabindex="${value===key(focused)?0:-1}" ${valid?'':'disabled'}>${d.getDate()}</button>`;}).join('')+'</div>';
  }else{
   menu.innerHTML+=`<label class="calendar-year">年份<input type="number" inputmode="numeric" aria-label="年份" min="${minimum.slice(0,4)}" max="${maximum.slice(0,4)}" value="${year}"></label><div class="calendar-months" role="group" aria-label="选择月份">`+Array.from({length:12},(_,i)=>`<button type="button" data-calendar-month="${i}" aria-pressed="${i===month}" ${key(new Date(year,i+1,0))<minimum||key(new Date(year,i,1))>maximum?'disabled':''}>${i+1} 月</button>`).join('')+'</div>';
  }
  position();
 }
 function focusDay(){menu?.querySelector(`[data-calendar-day="${key(focused)}"]`)?.focus({preventScroll:true});}
 function moveMonth(amount){const year=shown.getFullYear(),month=shown.getMonth(),candidate=new Date(year,month+(mode==='days'?amount:amount*12),1);shown=clamp(candidate);focused=clamp(new Date(shown.getFullYear(),shown.getMonth(),Math.min(focused.getDate(),new Date(shown.getFullYear(),shown.getMonth()+1,0).getDate())));render();menu.querySelector(`[data-calendar="${amount<0?'prev':'next'}"]`)?.focus({preventScroll:true});}
 function choose(value){const d=parse(value);if(!d||!allowed(d)||!input?.isConnected)return;const target=input;target.value=value.replaceAll('-','/');close();target.dispatchEvent(new Event('input',{bubbles:true}));target.dispatchEvent(new Event('change',{bubbles:true}));document.querySelector('.plan-calendar-trigger')?.focus({preventScroll:true});}
 function open(button){if(trigger===button){close(true);return;}close();createMenu();trigger=button;input=button.previousElementSibling;minimum=input.dataset.min;maximum=input.dataset.max;focused=clamp(parse(input.value)||new Date());selected=key(focused);shown=new Date(focused.getFullYear(),focused.getMonth(),1);mode='days';
  trigger.setAttribute('aria-expanded','true');trigger.setAttribute('aria-controls','plan-calendar');render();menu.showPopover();position();focusDay();
  for(let parent=input.parentElement;parent;parent=parent.parentElement)scrollPositions.set(parent,[parent.scrollLeft,parent.scrollTop]);
 }
 function createMenu(){
  if(menu)return;
  menu=document.createElement('div');menu.id='plan-calendar';menu.className='plan-calendar';menu.setAttribute('role','dialog');menu.setAttribute('aria-label','选择计划日期');SoftPopovers.register(menu,{trigger:'.plan-calendar-trigger',close});document.body.append(menu);
  menu.addEventListener('click',e=>{const b=e.target.closest('button');if(!b||b.disabled)return;if(b.dataset.calendarDay){choose(b.dataset.calendarDay);return;}if(b.hasAttribute('data-calendar-month')){shown=new Date(shown.getFullYear(),Number(b.dataset.calendarMonth),1);focused=clamp(shown);mode='days';render();focusDay();return;}if(b.dataset.calendar==='period'){mode=mode==='days'?'months':'days';render();if(mode==='months'){const y=menu.querySelector('input');y.focus({preventScroll:true});y.select();}else focusDay();}if(b.dataset.calendar==='prev')moveMonth(-1);if(b.dataset.calendar==='next')moveMonth(1);});
  menu.addEventListener('change',e=>{if(e.target.type!=='number')return;const y=Number(e.target.value);if(!Number.isInteger(y)||y<Number(minimum.slice(0,4))||y>Number(maximum.slice(0,4))){e.target.value=shown.getFullYear();return;}shown=new Date(y,shown.getMonth(),1);focused=clamp(shown);render();menu.querySelector('input').focus({preventScroll:true});});
  menu.addEventListener('keydown',e=>{
   if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close(true);return;}
   if(e.target.type==='number'&&e.key==='Enter'){e.preventDefault();e.target.dispatchEvent(new Event('change',{bubbles:true}));menu.querySelector('[data-calendar-month]:not(:disabled)')?.focus({preventScroll:true});return;}
   if(!e.target.hasAttribute('data-calendar-day'))return;
   const delta={ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7};let next=new Date(focused);
   if(e.key in delta)next.setDate(next.getDate()+delta[e.key]);else if(e.key==='Home')next.setDate(next.getDate()-(next.getDay()+6)%7);else if(e.key==='End')next.setDate(next.getDate()+6-(next.getDay()+6)%7);else if(['PageUp','PageDown'].includes(e.key)){const amount=(e.key==='PageUp'?-1:1)*(e.shiftKey?12:1),day=next.getDate();next.setDate(1);next.setMonth(next.getMonth()+amount);next.setDate(Math.min(day,new Date(next.getFullYear(),next.getMonth()+1,0).getDate()));}else return;
   e.preventDefault();focused=clamp(next);shown=new Date(focused.getFullYear(),focused.getMonth(),1);render();focusDay();
  });
 }
 document.addEventListener('click',e=>{const b=e.target.closest('.plan-calendar-trigger');if(b)open(b);});
 document.addEventListener('keydown',e=>{if(e.target.id!=='plan-date')return;if(e.key==='Enter'){e.preventDefault();e.target.dispatchEvent(new Event('change',{bubbles:true}));document.getElementById('plan-date')?.focus({preventScroll:true});}else if(e.key==='F4'||e.altKey&&e.key==='ArrowDown'){e.preventDefault();open(e.target.nextElementSibling);}});
 document.addEventListener('wheel',e=>{if(trigger&&!menu.contains(e.target))close();},{capture:true,passive:true});
 document.addEventListener('scroll',e=>{if(!trigger||menu.contains(e.target))return;const target=e.target===document?document.scrollingElement:e.target,old=scrollPositions.get(target);if(!old||old[0]!==target.scrollLeft||old[1]!==target.scrollTop)close();},true);
 addEventListener('resize',()=>close());new MutationObserver(()=>{if(input&&!input.isConnected)close();}).observe(document.body,{childList:true,subtree:true});
})();
