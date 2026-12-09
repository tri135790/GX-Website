import {useEffect,useState} from 'react';
import type {Lesson} from './types';
// Recompute derived hours at the next ending, without overwriting unsaved forms.
export function useLessonClock(lessons:Lesson[]){
 const [now,setNow]=useState(Date.now);
 const next=Math.min(...lessons.filter(l=>l.work_kind==='report'&&l.status==='scheduled'&&Date.parse(l.ends_at)>now).map(l=>Date.parse(l.ends_at)));
 useEffect(()=>{const update=()=>setNow(Date.now());const visible=()=>{if(document.visibilityState==='visible')update();};const timer=setTimeout(update,Math.min(Math.max(next-Date.now()+20,20),60000));window.addEventListener('focus',update);document.addEventListener('visibilitychange',visible);return()=>{clearTimeout(timer);window.removeEventListener('focus',update);document.removeEventListener('visibilitychange',visible);};},[next,now]);
 return now;
}
