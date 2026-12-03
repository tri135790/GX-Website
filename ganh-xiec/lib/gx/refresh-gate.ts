// Shared by workspace, profile and report readers. A generation also invalidates
// requests started before an editor or calendar gesture acquired its lock.
export function createRefreshGate() {
 const locks=new Set<symbol>(),pending=new Set<()=>void>();let generation=0;
 return {
  get blocked(){return locks.size>0;},
  get generation(){return generation;},
  acquire(){const key=Symbol();locks.add(key);generation++;let released=false;return()=>{if(released)return;released=true;locks.delete(key);if(!locks.size){queueMicrotask(()=>{if(locks.size)return;for(const job of [...pending]){if(!pending.delete(job))continue;void Promise.resolve(job()).catch(()=>{});}});}};},
  defer(job:()=>void){pending.add(job);},
  remove(job:()=>void){pending.delete(job);},
 };
}
export const refreshGate=createRefreshGate();
