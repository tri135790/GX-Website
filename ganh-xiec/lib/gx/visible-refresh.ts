// Cache only the pending automatic read for this mounted view. Explicit reads
// after writes always bypass it and invalidate older results via the view sequence.
export function watchVisible(load:()=>Promise<void>, reports=false) {
 let pending=false, last=-Infinity, disposed=false;
 const refresh=async()=>{
  if(disposed||document.hidden||pending||performance.now()-last<1500)return;
  pending=true;
  try{await load();}catch{/* view owns the error message */}
  finally{pending=false;last=performance.now();}
 };
 const changed=()=>{void load().catch(()=>{});};
 const timer=setInterval(refresh,30000);
 document.addEventListener('visibilitychange',refresh);
 window.addEventListener('focus',refresh);
 if(reports)window.addEventListener('gx-reports-changed',changed);
 void refresh();
 return ()=>{
  disposed=true;
  clearInterval(timer);
  document.removeEventListener('visibilitychange',refresh);
  window.removeEventListener('focus',refresh);
  if(reports)window.removeEventListener('gx-reports-changed',changed);
 };
}
