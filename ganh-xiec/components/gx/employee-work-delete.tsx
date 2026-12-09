import {useLessonClock} from '@/lib/gx/use-lesson-clock';
import {useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import type {Lesson,Profile} from '@/lib/gx/types';
import {hours,effectiveLesson} from '@/lib/gx/domain';
import {canEmployeeDeleteWork,employeeWorkDeleteSnapshot,type DeleteScope} from '@/lib/gx/work-deletion';
import {Field} from './shared';

export function EmployeeWorkDelete({lesson,lessons,client,user,disabled,onDeleted}:{lesson:Lesson;lessons:Lesson[];client:SupabaseClient;user:Profile;disabled:boolean;onDeleted:()=>Promise<void>}){
 useLessonClock(lessons);
 const [scope,setScope]=useState<DeleteScope>('one'),[busy,setBusy]=useState(false),[error,setError]=useState('');
 if(!canEmployeeDeleteWork(lesson,user))return null;
 const snapshot=employeeWorkDeleteSnapshot(lessons,lesson,scope,user);
 const ids=new Set(snapshot.filter(l=>l.deletable).map(l=>l.id));
 const removed=lessons.filter(l=>ids.has(l.id)).map(l=>effectiveLesson(l));
 const completed=removed.filter(l=>l.status==='completed');
 const lostMinutes=completed.reduce((sum,l)=>sum+l.actual_minutes,0);
 async function remove(){
  if(!ids.size||busy||disabled)return;
  if(!confirm(`Xóa ${ids.size} lịch (${completed.length} lịch đã hoàn thành), giữ lại ${snapshot.length-ids.size} lịch không thuộc quyền xóa? Tổng giờ sẽ giảm ${hours(lostMinutes)} giờ. Báo cáo gắn trực tiếp với lịch cũng bị xóa. Thao tác này không thể hoàn tác.`))return;
  setBusy(true);setError('');
  try{
   const {error:failure}=await client.rpc('employee_delete_work',{p_anchor:lesson.id,p_scope:scope,p_snapshot:snapshot});
   if(failure)throw failure;
   await onDeleted();
  }catch(e){setError(e instanceof Error?e.message:(e as {message?:string})?.message||'Không xóa được lịch.');}
  finally{setBusy(false);}
 }
 return <section className="repeat-box"><h3>Xóa lịch tự tạo</h3>
 {lesson.series_id&&<Field label="Phạm vi xóa"><select disabled={busy||disabled} value={scope} onChange={e=>{setScope(e.target.value as DeleteScope);setError('');}}><option value="one">Chỉ lịch này</option><option value="future">Lịch này cùng các lịch tiếp theo</option></select></Field>}
 <p>Xóa {ids.size} lịch · {completed.length} lịch đã hoàn thành · Giảm {hours(lostMinutes)} giờ · Giữ lại {snapshot.length-ids.size} lịch không thuộc quyền xóa.</p>
 <p>Báo cáo gắn trực tiếp với lịch sẽ bị xóa. Lưu ý tuần và hồ sơ dùng chung được giữ lại.</p>
 <button type="button" className="btn danger" disabled={busy||disabled||!ids.size} onClick={()=>void remove()}>{busy?'Đang xóa…':'Xóa lịch'}</button>
 {error&&<p className="error" role="alert">{error}</p>}
 </section>;
}
