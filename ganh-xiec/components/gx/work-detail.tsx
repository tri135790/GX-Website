import {updateWork} from '@/lib/gx/work-recovery';
import {useLessonClock} from '@/lib/gx/use-lesson-clock';
import {RichEditor,RichText} from './rich-text';
import {useUnsaved} from '@/lib/gx/use-unsaved';
import type {RichDocument} from '@/lib/gx/rich-text';
import {saveEmployee} from '@/lib/gx/employee-client';
import {EmployeeWorkDelete} from './employee-work-delete';
import {useCallback,useEffect,useState,useRef} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import type {Data,Lesson,Profile} from '@/lib/gx/types';
import {statusNames} from '@/lib/gx/types';
import {hasParticipant,participantIds,effectiveLesson,dateText,timeText,multiParticipantWork} from '@/lib/gx/domain';
import {roleReportsEnabled} from '@/lib/gx/role-reports';
import {WorkReport} from './work-report';
import {LegacyWorkReport} from './legacy-work-report';
import {Field} from './shared';

export function WorkDetail({lesson:original,data,client,user,onDone,onDeleted,openStudent,hideOtherNote=false}:{lesson:Lesson;data:Data;client:SupabaseClient|null;user:Profile|null;onDone:()=>Promise<void>;hideOtherNote?:boolean;onDeleted?:()=>Promise<void>;openStudent:(id:string)=>void}){
 const now=useLessonClock([original]);
 const lesson=effectiveLesson(original,now);
 const [error,setError]=useState(''),[busy,setBusy]=useState(false),[cancelOpen,setCancelOpen]=useState(false),[cancelReason,setCancelReason]=useState('');
 const [completionIds,setCompletionIds]=useState<string[]|null>(null);
 const own=lesson.employee_id===user?.employee_id&&!multiParticipantWork(lesson)&&!lesson.primary_pending;
 const assigned=hasParticipant(lesson,user?.employee_id)&&!lesson.primary_pending;
 const multiCompletion=lesson.work_kind==='consultation_therapy'&&multiParticipantWork(lesson);
 const participants=participantIds(lesson);
 const loadCompletionStatus=useCallback(async()=>{
  if(!client||!multiCompletion)return;
  const {data:ids,error:failure}=await client.rpc('work_completion_status',{p_lesson:lesson.id});
  if(failure)throw failure;
  setCompletionIds(ids||[]);
 },[client,lesson.id,multiCompletion]);
 useEffect(()=>{
  let active=true;
  setCompletionIds(null);setError('');
  if(!client||!multiCompletion)return()=>{active=false;};
  void Promise.resolve(client.rpc('work_completion_status',{p_lesson:lesson.id})).then(({data:ids,error:failure})=>{
   if(!active)return;
   if(failure){setError(failure.message);return;}
   setCompletionIds(ids||[]);
  }).catch((e:unknown)=>{if(active)setError(e instanceof Error?e.message:'Không tải được tiến độ xác nhận.');});
  return()=>{active=false;};
 },[client,lesson.id,multiCompletion]);
 const canComplete=roleReportsEnabled(lesson)&&!!client&&assigned&&lesson.status==='scheduled';
 const canCancel=user?.role==='employee'&&!!client&&assigned&&lesson.status==='scheduled'&&['consultation','therapy','consultation_therapy'].includes(lesson.work_kind||'')&&participants.length===1;
 const writing=useRef(false);
 async function runAction(action:'complete'|'cancel',content=''){
  if(!client)return;
  if(writing.current)return;writing.current=true;setBusy(true);setError('');
  try{
   await updateWork(client,{p_id:lesson.id,p_version:lesson.version,p_action:action,p_content:content},multiCompletion&&user?.role!=='admin'?user?.employee_id:null);
   await onDone();
   if(multiCompletion)await loadCompletionStatus();
   setCancelOpen(false);
  }catch(e){setError(e instanceof Error?e.message:(e as {message?:string})?.message||'Không cập nhật được lịch.');}
  finally{writing.current=false;setBusy(false);}
 }
 return <section><p>{lesson.student_id&&<button className="btn" onClick={()=>openStudent(lesson.student_id)}>{data.students.find(s=>s.id===lesson.student_id)?.name||'Hồ sơ học sinh'}</button>}</p><p>{dateText(lesson.starts_at)} · {timeText(lesson.starts_at)}–{timeText(lesson.ends_at)}</p><p>{lesson.location} · {statusNames[lesson.status]}</p><p>Tư vấn viên: {participantIds(lesson).filter(id=>lesson.work_kind==='consultation'||lesson.participant_roles?.[id]==='consultation').map(id=>data.employees.find(e=>e.id===id)?.name||'Nhân sự').join(', ')||'—'}</p><p>Người tham gia: {participants.map(id=>data.employees.find(e=>e.id===id)?.name||'Nhân sự').join(', ')}</p>{/^https?:\/\//i.test(lesson.meeting_url||'')&&<a href={lesson.meeting_url} target="_blank" rel="noopener noreferrer">Mở lớp học</a>}<p className="employee-note">{lesson.content}</p>{lesson.work_kind!=='report'&&<RichText text={lesson.note} doc={lesson.formats?.note}/>}
 {lesson.work_kind==='report'?null:roleReportsEnabled(lesson)?<WorkReport lesson={lesson} client={client} employees={data.employees} onDone={onDone}/>:client&&own&&lesson.status!=='cancelled'&&lesson.work_kind!=='leave'&&lesson.work_kind!=='meeting'?<LegacyWorkReport lesson={lesson} client={client} onDone={onDone}/>:<RichText text={lesson.report_content} doc={lesson.formats?.report_content}/>}
 {multiCompletion&&lesson.status!=='cancelled'&&<div className="repeat-box" aria-live="polite"><strong>Tiến độ xác nhận hoàn thành</strong>{completionIds===null?<p role="status">Đang tải tiến độ…</p>:<><p>{completionIds.length} / {participants.length} nhân sự đã xác nhận</p><p>{participants.map(id=>`${data.employees.find(e=>e.id===id)?.name||'Nhân sự'}: ${completionIds.includes(id)?'Đã xác nhận':'Chưa xác nhận'}`).join(' · ')}</p>{lesson.status==='completed'&&completionIds.length<participants.length&&<p>Lịch đã được quản lý hoàn tất.</p>}{assigned&&completionIds.includes(user?.employee_id||'')&&<p>Bạn đã xác nhận phần việc của mình.</p>}</>}</div>}
 {canComplete&&<button className="btn" disabled={busy||(multiCompletion&&completionIds?.includes(user?.employee_id||''))} onClick={()=>{const message=multiCompletion?'Xác nhận hoàn thành phần việc của bạn? Lịch chỉ chuyển thành Hoàn thành khi tất cả nhân sự đã xác nhận.':'Xác nhận hoàn thành và cộng giờ làm?';if(confirm(message))void runAction('complete');}}>{multiCompletion?'Xác nhận hoàn thành phần việc':'Xác nhận hoàn thành'}</button>}
 {canCancel&&!cancelOpen&&<button className="btn danger" disabled={busy} onClick={()=>{setCancelReason('');setCancelOpen(true);}}>Hủy lịch</button>}
 {canCancel&&cancelOpen&&<div className="repeat-box"><Field label="Lý do hủy *"><textarea required maxLength={2000} disabled={busy} value={cancelReason} onChange={e=>setCancelReason(e.target.value)}/></Field><div className="row"><button type="button" className="btn" disabled={busy} onClick={()=>setCancelOpen(false)}>Không hủy</button><button type="button" className="btn danger" disabled={busy||!cancelReason.trim()} onClick={()=>{if(confirm('Hủy lịch này? Lịch sẽ không được tính giờ làm.'))void runAction('cancel',cancelReason.trim());}}>Xác nhận hủy</button></div></div>}
 {client&&user?.role==='employee'&&<EmployeeWorkDelete lesson={lesson} lessons={data.lessons} client={client} user={user} disabled={busy} onDeleted={onDeleted||onDone}/>}
 {error&&<p className="error" role="alert">{error}</p>}{!hideOtherNote&&lesson.work_kind==='report'&&<OtherWorkNote key={lesson.id} lesson={lesson} client={client} canEdit={user?.role==='employee'&&lesson.created_by===user.id&&lesson.status!=='cancelled'} reload={onDone}/>}</section>;
}

function OtherWorkNote({lesson,client,canEdit,reload}:{lesson:Lesson;client:SupabaseClient|null;canEdit:boolean;reload:()=>Promise<void>}){
 const [draft,setDraft]=useState<{note:string;doc?:RichDocument;version:number}|null>(null);
 const [saving,setSaving]=useState(false),[error,setError]=useState('');
 const {mark,clear}=useUnsaved();
 const stale=draft!==null&&draft.version!==lesson.version;
 function closeEditor(){
  setDraft(null);
  setError('');
  clear();
 }
 async function save(){
  if(!client||!canEdit||!draft||stale)return;
  setSaving(true);
  setError('');
  try{
   await saveEmployee(client,'lessons',{id:lesson.id,version:draft.version,note:draft.note,formats:draft.doc?{note:draft.doc}:{}});
  }catch(e){
   const failure=e as {message?:string;code?:string};
   setError(failure.message||'Không lưu được ghi chú.');
   if(failure.code==='PT409'||failure.code==='40001'||failure.code==='42501')await reload().catch(()=>{});
   setSaving(false);
   return;
  }
  closeEditor();
  try{await reload();}catch{setError('Đã lưu ghi chú. Mở lại lịch để xem bản mới.');}
  finally{setSaving(false);}
 }
 return <section className="work-final-note"><h3>Ghi chú</h3>
  {draft&&canEdit?<><RichEditor label="Ghi chú" value={draft.note} doc={draft.doc} disabled={saving} onChange={(note,doc)=>{mark();setDraft({...draft,note,doc});}}/>
   {stale&&<div className="notice"><p>Lịch đã thay đổi. Đối chiếu ghi chú hiện tại trước khi sửa lại.</p><RichText text={lesson.note} doc={lesson.formats?.note} empty="Chưa có ghi chú"/></div>}
   <div className="row"><button type="button" className="btn" disabled={saving} onClick={closeEditor}>Đóng chỉnh sửa</button><button type="button" className="btn primary" disabled={saving||stale} onClick={()=>void save()}>Lưu ghi chú</button></div>
  </>:<><RichText text={lesson.note} doc={lesson.formats?.note} empty="Chưa có ghi chú"/>{canEdit&&client&&<button type="button" className="btn" disabled={saving} onClick={()=>{setError('');setDraft({note:lesson.note,doc:lesson.formats?.note,version:lesson.version});}}>Chỉnh sửa ghi chú</button>}</>}
  {error&&<p className="error" role="alert">{error}</p>}
 </section>;
}
