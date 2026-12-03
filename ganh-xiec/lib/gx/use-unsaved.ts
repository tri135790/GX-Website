import {useCallback,useEffect,useRef,useState} from 'react';
import {refreshGate} from './refresh-gate';
export function useUnsaved(){
 const [dirty,setDirty]=useState(false),release=useRef<null|(()=>void)>(null);
 const mark=useCallback(()=>{release.current??=refreshGate.acquire();setDirty(true);},[]);
 const clear=useCallback(()=>{release.current?.();release.current=null;setDirty(false);},[]);
 useEffect(()=>()=>{release.current?.();},[]);
 useEffect(()=>{if(!dirty)return;const unload=(e:BeforeUnloadEvent)=>{e.preventDefault();};window.addEventListener('beforeunload',unload);return()=>window.removeEventListener('beforeunload',unload);},[dirty]);
 return {dirty,mark,clear};
}
