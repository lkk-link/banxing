(()=>{
 const maximize=document.getElementById('window-maximize');
 function update(state){
  const expanded=state.maximized||state.fullScreen;
  maximize.setAttribute('aria-pressed',String(expanded));
  maximize.setAttribute('aria-label',expanded?'还原窗口':'最大化窗口');
  maximize.title=expanded?'还原窗口':'最大化窗口';
 }
 async function request(action,payload){
  try{const result=await window.companion.request(action,payload);if(!result.ok)throw Error(result.error);update(result.data);}
  catch(error){const toast=document.getElementById('toast');toast.textContent='窗口操作未完成：'+error.message;toast.classList.add('visible');setTimeout(()=>toast.classList.remove('visible'),4000);}
 }
 document.querySelector('.window-controls').addEventListener('click',event=>{
  const button=event.target.closest('[data-window-action]');
  if(button)request('windowControl',{action:button.dataset.windowAction});
 });
 window.companion.subscribe(({type,payload})=>{if(type==='windowState')update(payload);});
 request('windowState');
})();
