/* A staged RGB picker; the original input still owns validation and saving. */
(()=>{
 let menu=null,input=null,trigger=null,h=0,s=0,v=0,scrollPositions=new Map();
 const clamp=(x,min,max)=>Math.max(min,Math.min(max,x));
 function rgb(){const f=n=>{const k=(n+h/60)%6;return Math.round(255*(v-v*s*Math.max(0,Math.min(k,4-k,1))));};return [f(5),f(3),f(1)];}
 function fromRGB(values){const [r,g,b]=values.map(x=>x/255),max=Math.max(r,g,b),min=Math.min(r,g,b),d=max-min;v=max;s=max?d/max:0;if(d)h=((max===r?(g-b)/d+(g<b?6:0):max===g?(b-r)/d+2:(r-g)/d+4)*60)%360;}
 function hex(){return '#'+rgb().map(x=>x.toString(16).padStart(2,'0')).join('');}
 function close(restore=false){const b=trigger,m=menu;menu=input=trigger=null;scrollPositions.clear();if(m){if(m.matches(':popover-open'))m.hidePopover();m.remove();}b?.setAttribute('aria-expanded','false');if(restore&&b?.isConnected)b.focus({preventScroll:true});}
 function sync(fields=true){
  const values=rgb(),plane=menu.querySelector('.color-plane');plane.style.setProperty('--hue',h);plane.querySelector('i').style.left=(s*100)+'%';plane.querySelector('i').style.top=((1-v)*100)+'%';
  plane.setAttribute('aria-valuenow',Math.round(s*100));plane.setAttribute('aria-valuetext',`RGB ${values.join(', ')}`);menu.querySelector('.color-hue').value=h;menu.querySelector('.color-preview').style.background=hex();
  if(fields)menu.querySelectorAll('[data-rgb]').forEach((e,i)=>e.value=values[i]);
  menu.querySelector('[data-color-save]').disabled=false;
 }
 function open(source,button){
  if(trigger===button){close();return;}close();input=source;trigger=button;h=0;fromRGB([1,3,5].map(i=>parseInt(input.value.slice(i,i+2),16)));
  menu=document.createElement('div');menu.id='color-picker';menu.className='color-picker';menu.setAttribute('popover','auto');menu.setAttribute('role','dialog');menu.setAttribute('aria-label','自定义主题色');
  menu.innerHTML='<div class="color-plane" tabindex="0" role="slider" aria-label="颜色区域：左右调整饱和度，上下调整明暗" aria-valuemin="0" aria-valuemax="100"><i></i></div><div class="color-spectrum"><span class="color-preview" aria-hidden="true"></span><input class="color-hue" type="range" min="0" max="359" step="1" aria-label="色相"></div><div class="color-rgb">'+['R','G','B'].map(c=>'<label><input data-rgb type="number" min="0" max="255" step="1" inputmode="numeric" aria-label="'+c+'"><span>'+c+'</span></label>').join('')+'</div><footer><button type="button" data-color-cancel>取消</button><button type="button" data-color-save>确定</button></footer>';
  document.body.append(menu);button.setAttribute('aria-expanded','true');sync();menu.showPopover();
  const r=button.getBoundingClientRect(),width=Math.min(264,innerWidth-24);menu.style.width=width+'px';const height=menu.offsetHeight;menu.style.left=clamp(r.right-width,12,Math.max(12,innerWidth-width-12))+'px';menu.style.top=clamp(innerHeight-r.bottom>height+12?r.bottom+8:r.top-height-8,12,Math.max(12,innerHeight-height-12))+'px';
  const plane=menu.querySelector('.color-plane');menu.tabIndex=-1;menu.focus({preventScroll:true});
  for(let p=button.parentElement;p;p=p.parentElement)scrollPositions.set(p,[p.scrollLeft,p.scrollTop]);
  function point(e){const r=plane.getBoundingClientRect();s=clamp((e.clientX-r.left)/r.width,0,1);v=1-clamp((e.clientY-r.top)/r.height,0,1);sync();}
  plane.addEventListener('pointerdown',e=>{if(e.button!==0)return;plane.setPointerCapture(e.pointerId);plane.focus({preventScroll:true});point(e);});
  plane.addEventListener('pointermove',e=>{if(plane.hasPointerCapture(e.pointerId))point(e);});
  plane.addEventListener('keydown',e=>{if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;e.preventDefault();const step=e.shiftKey ? .1 : .01;s=clamp(s+(e.key==='ArrowRight'?step:e.key==='ArrowLeft'?-step:0),0,1);v=clamp(v+(e.key==='ArrowUp'?step:e.key==='ArrowDown'?-step:0),0,1);sync();});
  menu.querySelector('.color-hue').addEventListener('input',e=>{h=Number(e.target.value);sync();});
  menu.addEventListener('input',e=>{if(!e.target.matches('[data-rgb]'))return;const fields=[...menu.querySelectorAll('[data-rgb]')],valid=fields.every(f=>f.value!==''&&f.checkValidity());menu.querySelector('[data-color-save]').disabled=!valid;if(valid){fromRGB(fields.map(f=>Number(f.value)));sync(false);}});
  menu.addEventListener('click',e=>{if(e.target.closest('[data-color-cancel]'))close(true);if(e.target.closest('[data-color-save]')&&!e.target.disabled){const target=input,color=hex(),changed=target.value!==color;target.value=color;trigger.style.setProperty('--swatch',color);close(true);if(changed){target.dispatchEvent(new Event('input',{bubbles:true}));target.dispatchEvent(new Event('change',{bubbles:true}));}}});
  menu.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close(true);}});
  menu.addEventListener('toggle',e=>{if(e.newState==='closed'&&menu===e.target)close();});
 }
 function enhance(){for(const source of document.querySelectorAll('input[type="color"][data-setting="accent"]')){if(source.classList.contains('color-source'))continue;source.classList.add('color-source');const button=document.createElement('button');button.type='button';button.className='color-trigger';button.setAttribute('aria-label','自定义主题色');button.setAttribute('aria-haspopup','dialog');button.setAttribute('aria-expanded','false');button.style.setProperty('--swatch',source.value);button.innerHTML='<i aria-hidden="true"></i>';source.after(button);button.addEventListener('click',()=>open(source,button));}}
 document.addEventListener('wheel',e=>{if(menu&&!menu.contains(e.target))close();},{capture:true,passive:true});
 document.addEventListener('scroll',e=>{if(!menu||menu.contains(e.target))return;const t=e.target===document?document.scrollingElement:e.target,p=scrollPositions.get(t);if(!p||p[0]!==t.scrollLeft||p[1]!==t.scrollTop)close();},true);
 addEventListener('resize',()=>close());
 new MutationObserver(()=>{if(input&&!input.isConnected)close();enhance();}).observe(document.body,{childList:true,subtree:true});enhance();
})();
