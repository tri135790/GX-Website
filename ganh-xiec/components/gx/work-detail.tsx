import {useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import type {Data,Lesson,Profile} from '@/lib/gx/types';
import {statusNames} from '@/lib/gx/types';
import {participantIds,dateText,timeText,multiParticipantWork} from '@/lib/gx/domain';
import {roleReportsEnabled} from '@/lib/gx/role-reports';
import {WorkReport} from './work-report';
import {LegacyWorkReport} from './legacy-work-report';
export function WorkDetail({lesson,data,client,user,onDone,openStudent}:{lesson:Lesson;data:Data;client:SupabaseClient|null;user:Profile|null;onDone:()=>Promise<void>;openStudent:(id:string)=>void}){
 const [error,setError]=useState(''),[busy,setBusy]=useState(false);
 const own=lesson.employee_id===user?.employee_id&&!multiParticipantWork(lesson)&&!lesson.primary_pending;
 return <section><p>{lesson.student_id&&<button className="btn" onClick={()=>openStudent(lesson.student_id)}>{data.students.find(s=>s.id===lesson.student_id)?.name||'Hồ sơ học sinh'}</button>}</p><p>{dateText(lesson.starts_at)} · {timeText(lesson.starts_at)}–{timeText(lesson.ends_at)}</p><p>{lesson.location} · {statusNames[lesson.status]}</p><p>Tư vấn viên: {participantIds(lesson).filter(id=>lesson.work_kind==='consultation'||lesson.participant_roles?.[id]==='consultation').map(id=>data.employees.find(e=>e.id===id)?.name||'Nhân sự').join(', ')||'—'}</p><p>Người tham gia: {participantIds(lesson).map(id=>data.employees.find(e=>e.id===id)?.name||'Nhân sự').join(', ')}</p>{/^https?:\/\//i.test(lesson.meeting_url||'')&&<a href={lesson.meeting_url} target="_blank" rel="noopener noreferrer">Mở lớp học</a>}<p className="employee-note">{lesson.content}</p><p className="employee-note">{lesson.note}</p>
 {roleReportsEnabled(lesson)?<WorkReport lesson={lesson} client={client} employees={data.employees} onDone={onDone}/>:client&&own&&lesson.status!=='cancelled'&&lesson.work_kind!=='leave'&&lesson.work_kind!=='meeting'?<LegacyWorkReport lesson={lesson} client={client} onDone={onDone}/>:<p className="employee-note">{lesson.report_content}</p>}
 {roleReportsEnabled(lesson)&&client&&own&&lesson.status==='scheduled'&&<button className="btn" disabled={busy} onClick={async()=>{if(!confirm('Xác nhận hoàn thành và cộng giờ làm?'))return;setBusy(true);setError('');try{const {error:failure}=await client.rpc('update_my_work',{p_id:lesson.id,p_version:lesson.version,p_action:'complete'});if(failure)throw failure;await onDone();}catch(e){setError((e as {message:string}).message);}finally{setBusy(false);}}}>Xác nhận hoàn thành</button>}{error&&<p className="error" role="alert">{error}</p>}</section>;
}
