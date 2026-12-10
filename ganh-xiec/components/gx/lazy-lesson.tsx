import {useCallback,useEffect,useRef,useState,type ReactNode} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import type {Lesson} from '@/lib/gx/types';
import {refreshGate} from '@/lib/gx/refresh-gate';
// A modal owns its snapshot; background calendar refreshes cannot unmount its editor.
export function LazyLesson({id,client,fallback,children}:{id?:string;client:SupabaseClient|null;fallback?:Partial<Lesson>;children:(lesson:Lesson,reload:()=>Promise<void>)=>ReactNode}){
 const [lesson,setLesson]=useState<Lesson|null>(!client||!id?fallback as Lesson:null),[error,setError]=useState('');
 const request=useRef(0);
 const reload=useCallback(async()=>{if(!client||!id)return;const seq=++request.current;const {data,error:failure}=await client.rpc('work_detail',{p_id:id});if(seq!==request.current)return;if(failure){setError(failure.message);return;}if(!data){setError('Lịch không còn tồn tại.');return;}setLesson(data);setError('');},[client,id]);
 useEffect(()=>{void reload();return()=>{++request.current;};},[reload]);
 // Refresh only after an explicit successful save, never on a timer while editing.
 return <>{error&&<p className="error" role="alert">{error} <button className="btn" onClick={()=>{if(!refreshGate.blocked)void reload();}}>Tải lại</button></p>}{lesson?children(lesson,reload):!error&&<p role="status">Đang tải chi tiết lịch…</p>}</>;
}
