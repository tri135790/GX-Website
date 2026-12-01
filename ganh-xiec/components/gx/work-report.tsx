import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Lesson } from '@/lib/gx/types';
import { Field } from './shared';

export function WorkReport({lesson,client,onDone}:{lesson:Lesson;client:SupabaseClient;onDone:()=>Promise<void>}) {
 const [content,setContent]=useState(lesson.report_content||''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const consultation=lesson.work_kind==='consultation'||lesson.work_kind==='consultation_therapy';
 const fields=[['participants','Người tham gia bổ sung'],['general','Tình hình chung'],['theory','Tiến độ chương trình — Lý thuyết'],['practice','Tiến độ chương trình — Thực hành'],['gratitude','Ghi nhận biết ơn']] as const;
 const [draft,setDraft]=useState<Record<string,string>>({participants:'',general:'',theory:'',practice:'',gratitude:''});
 useEffect(()=>{if(!consultation||!lesson.student_id)return;void client.rpc('student_profile',{p_student:lesson.student_id}).then(({data,error})=>{if(error||!data?.reports)return;const report=data.reports.find((r:any)=>r.lesson_id===lesson.id);if(report)setDraft({participants:report.participants||'',general:report.general||'',theory:report.theory||'',practice:report.practice||'',gratitude:report.gratitude||''});});},[client,consultation,lesson.id,lesson.student_id]);
 async function act(action:string){setBusy(true);setError('');try{
  if(consultation&&action!=='complete'){const {error:failure}=await client.rpc('save_lesson_consultation_report',{p_id:lesson.id,p_action:action,p_participants:draft.participants,p_general:draft.general,p_theory:draft.theory,p_practice:draft.practice,p_gratitude:draft.gratitude});if(failure)throw failure;}
  else{const {error:failure}=await client.rpc('update_my_work',{p_id:lesson.id,p_version:lesson.version,p_action:action,p_content:content});if(failure)throw failure;}
  await onDone();
 }catch(e:any){setError(e.message||'Không lưu được.');}finally{setBusy(false);}
 }
 return <section className="repeat-box"><h3>Báo cáo công việc</h3>{error&&<p className="error" role="alert">{error}</p>}<p>{lesson.report_status==='submitted'?'Đã nộp báo cáo':'Chưa nộp báo cáo'}</p>
 {consultation?fields.map(([key,label])=><Field key={key} label={label}><textarea required={key==='general'} maxLength={20000} value={draft[key]} onChange={e=>setDraft({...draft,[key]:e.target.value})}/></Field>):<Field label="Nội dung báo cáo"><textarea value={content} onChange={e=>setContent(e.target.value)}/></Field>}
 <div className="row"><button disabled={busy} className="btn" onClick={()=>void act('draft')}>Lưu nháp</button><button disabled={busy||(!consultation&&!content.trim())||(consultation&&!draft.general.trim())} className="btn primary" onClick={()=>void act('submit')}>Nộp báo cáo</button>{lesson.status==='scheduled'&&!lesson.primary_pending&&<button disabled={busy} className="btn" onClick={()=>{if(confirm('Xác nhận hoàn thành và cộng giờ làm cho bạn?'))void act('complete');}}>Xác nhận hoàn thành</button>}</div></section>;
}
