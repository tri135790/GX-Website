import {sameJson} from '@/lib/gx/work-recovery';
import {RichText,RichEditor} from './rich-text';
import type {RichFormats} from '@/lib/gx/rich-text';
import {refreshGate} from '@/lib/gx/refresh-gate';
import {useUnsaved} from '@/lib/gx/use-unsaved';
import {dateText} from '@/lib/gx/domain';
import {useCallback,useEffect,useRef,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import type {Lesson} from '@/lib/gx/types';
import {consultationFields,hasConsultationContent,visibleTherapyReports,type LessonReports,type RoleReport, type ReportContent, type WeeklyReportNote} from '@/lib/gx/role-reports';
import {consultationEligible} from '@/lib/gx/student-profile';
import {Field} from './shared';
import {ConsultationReportContent} from './consultation-report';

const noNotes:WeeklyReportNote[]=[];
type Props={lesson:Lesson;client:SupabaseClient|null;employees?:{id:string;name:string}[];onDone:()=>Promise<void>;readOnly?:boolean;profileReading?:boolean};
export function WorkReport({lesson,client,employees=[],onDone,readOnly=false,profileReading=false}:Props){
 const request=useRef(0),loadedLesson=useRef(lesson.id);
 const roles=JSON.stringify(lesson.participant_roles||{});
 const [data,setData]=useState<LessonReports|null>(null),[error,setError]=useState('');
 const load=useCallback(async(force=false)=>{if(!force&&refreshGate.blocked){refreshGate.defer(load);return;}refreshGate.remove(load);const generation=refreshGate.generation;const seq=++request.current;if(!client){setData({consultation:null,can_edit_consultation:false,therapy:(lesson.work_kind==='therapy'?[lesson.employee_id]:Object.entries(JSON.parse(roles) as Record<string,string>).filter(([,role])=>role==='therapy').map(([id])=>id)).map(employee_id=>({employee_id,can_edit:false,report:null}))});return;}
 const {data:next,error:failure}=await client.rpc('lesson_reports',{p_lesson:lesson.id});if(seq!==request.current)return;if(!force&&(refreshGate.blocked||generation!==refreshGate.generation)){refreshGate.defer(load);if(!refreshGate.blocked)void load();return;}if(failure){if(failure.code==='42501')setData(null);setError(failure.message);return;}setData(next);setError('');},[client,lesson.id,lesson.employee_id,lesson.work_kind,roles]);
 useEffect(()=>{if(loadedLesson.current!==lesson.id){setData(null);loadedLesson.current=lesson.id;}setError('');void load();const refresh=()=>void load();window.addEventListener('gx-reports-changed',refresh);return()=>{++request.current;refreshGate.remove(load);window.removeEventListener('gx-reports-changed',refresh);};},[load,lesson.id]);
 const done=async()=>{await load(true);await onDone();window.dispatchEvent(new Event('gx-reports-changed'));};
 return <section className="repeat-box" aria-label="Báo cáo theo vai trò">{error&&<p className="error" role="alert">{error} <button className="btn" onClick={()=>void load()}>Tải lại</button></p>}{!data&&!error&&<p role="status">Đang tải báo cáo…</p>}{data&&<>
 {consultationEligible(lesson)&&<ReportBlock key={lesson.id+':consultation'} profileReading={profileReading} title="Báo cáo tư vấn" lesson={lesson} report={data.consultation} weeklyNotes={data.weekly_notes} lessonVersion={data.lesson_version} role="consultation" canEdit={!readOnly&&data.can_edit_consultation} client={client} onDone={done} reloadLatest={()=>load(true)}/>}
 {visibleTherapyReports(data,profileReading).map(item=><ReportBlock key={lesson.id+':'+item.employee_id} title={`Báo cáo trị liệu · ${employees.find(e=>e.id===item.employee_id)?.name||'Nhân sự'}`} lesson={lesson} report={item.report} employeeId={item.employee_id} role="therapy" canEdit={!readOnly&&item.can_edit} client={client} onDone={done} reloadLatest={()=>load(true)}/>)}</>}</section>;
}
function ReportBlock({profileReading=false,title,lesson,report,employeeId,role,canEdit,client,onDone,reloadLatest,weeklyNotes=noNotes,lessonVersion}:{profileReading?:boolean;weeklyNotes?:WeeklyReportNote[];lessonVersion?:number;title:string;lesson:Lesson;report:RoleReport|null;employeeId?:string;role:'consultation'|'therapy';canEdit:boolean;client:SupabaseClient|null;onDone:()=>Promise<void>;reloadLatest?:()=>Promise<void>}){
 const [editing,setEditing]=useState(false);
 const [formats,setFormats]=useState<RichFormats>(report?.formats||{});
 const fields=role==='consultation'?consultationFields:[['content','Nội dung báo cáo']] as const;
 const {dirty,mark,clear}=useUnsaved();
 const [expectedVersion,setExpectedVersion]=useState(report?.version||0);
 const [notes,setNotes]=useState(weeklyNotes),[expectedLesson,setExpectedLesson]=useState(lessonVersion);
 const changedNotes=useRef(new Set<string>());
 const [draft,setDraft]=useState<ReportContent>(()=>Object.fromEntries(fields.map(([key])=>[key,String(report?.[key]||'')]))),[busy,setBusy]=useState(false),[error,setError]=useState('');
 useEffect(()=>{if(!dirty){setFormats(report?.formats||{});setDraft(Object.fromEntries((role==='consultation'?consultationFields:[['content','Nội dung báo cáo']]).map(([key])=>[key,String(report?.[key as keyof RoleReport]||'')])));setExpectedVersion(report?.version||0);setNotes(weeklyNotes);setExpectedLesson(lessonVersion);changedNotes.current.clear();}},[report,role,dirty,weeklyNotes,lessonVersion]);
 const writing=useRef(false);
 async function save(action:'draft'|'submit'){
  if(!client||writing.current)return;writing.current=true;setBusy(true);setError('');
  try{
   const result=role==='consultation'?await client.rpc('save_consultation_bundle',{
    p_lesson:lesson.id,p_lesson_version:expectedLesson??lesson.version,p_version:expectedVersion,p_action:action,p_content:{...draft,formats},
    p_notes:notes.filter(n=>changedNotes.current.has(n.kind+':'+n.id)).map(({kind,id,version,content,formats})=>({kind,id,version,content,formats:formats||{}})),
   }):await client.rpc('save_role_report',{p_lesson:lesson.id,p_role:role,p_employee:employeeId||null,p_version:expectedVersion,p_action:action,p_content:{...draft,formats}});
   if(result.error){
    if(result.status===0||result.status===408||result.status>=500){
     const check=await client.rpc('lesson_reports',{p_lesson:lesson.id});
     const latest:LessonReports|null=check.error?null:check.data;
     const saved=role==='consultation'?latest?.consultation:latest?.therapy.find(t=>t.employee_id===employeeId)?.report;
     const matches=saved&&saved.version===expectedVersion+1&&saved.status===(action==='draft'?'draft':'submitted')
      &&sameJson(saved.formats||{},formats)
      &&Object.entries(draft).every(([key,value])=>(saved[key as keyof RoleReport]??'')===value)
      &&notes.filter(n=>changedNotes.current.has(n.kind+':'+n.id)).every(n=>
       latest?.weekly_notes?.some(v=>v.kind===n.kind&&v.id===n.id&&v.week_start===n.week_start
        &&v.version===n.version+1&&v.content===n.content&&sameJson(v.formats||{},n.formats||{})));
     if(!matches)throw Error('Chưa xác minh được kết quả lưu. Hãy giữ bản nháp và đối chiếu trước khi gửi tiếp.');
    }else{
     if((result.error.code==='40001'||result.error.code==='PT409')&&reloadLatest)await reloadLatest();
     throw result.error;
    }
   }
   await onDone();clear();setEditing(false);
  }catch(e){setError(e instanceof Error?e.message:(e as {message?:string}).message||'Không lưu được báo cáo.');}finally{writing.current=false;setBusy(false);}
 }

 return <article data-unsaved={dirty} data-saving={busy}><h3>{title}</h3><p>{report?.status==='submitted'?'Đã nộp báo cáo':report?'Bản nháp':'Chưa có báo cáo'}</p>{canEdit&&(!profileReading||report?.status!=='submitted'||editing)?<>{fields.map(([key,label])=><Field key={key} label={label}><RichEditor label={label} disabled={busy} value={draft[key]} doc={formats[key]} onChange={(text,doc)=>{mark();setDraft({...draft,[key]:text});setFormats({...formats,[key]:doc});}}/></Field>)}{role==='consultation'&&notes.map((note,index)=><Field key={note.kind+note.id} label={`Lưu ý trong tuần · ${note.kind==='student'?'Học sinh':'Giáo viên'} ${note.name} · ${dateText(note.week_start)}`}><RichEditor label={`Lưu ý trong tuần · ${note.name}`} disabled={busy||!note.can_edit} value={note.content} doc={note.formats?.content} onChange={(text,doc)=>{mark();changedNotes.current.add(note.kind+':'+note.id);setNotes(current=>current.map((n,i)=>i===index?{...n,content:text,formats:{content:doc}}:n));}}/>{!note.can_edit&&<small>Bạn chỉ có quyền xem lưu ý này.</small>}</Field>)}{role==='consultation'&&<p>Lưu ý đã sửa được lưu cùng báo cáo. Điền ít nhất một trong năm trường để nộp báo cáo. Lưu thành công sẽ chia sẻ ngay với phụ huynh có quyền xem hồ sơ.</p>}<div className="row"><button type="button" disabled={busy} className="btn" onClick={()=>void save('draft')}>Lưu nháp</button><button type="button" disabled={busy||(role==='consultation'?!hasConsultationContent(draft):!draft.content?.trim())} className="btn primary" onClick={()=>void save('submit')}>Nộp báo cáo</button></div></>:role==='consultation'?<><ConsultationReportContent reading={profileReading} report={report}/>{profileReading&&canEdit&&<button type="button" className="btn" onClick={()=>setEditing(true)}>Chỉnh sửa</button>}{notes.map(note=><div className="employee-note" key={note.kind+note.id}><strong>Lưu ý trong tuần · {note.name} · {dateText(note.week_start)}: </strong><RichText text={note.content} doc={note.formats?.content} empty="Chưa có lưu ý."/></div>)}</>:<RichText text={report?.content} doc={report?.formats?.content} empty="Chưa có báo cáo."/>}{dirty&&expectedVersion!==(report?.version||0)&&<div className="notice"><p>Báo cáo đã có phiên bản mới. Nội dung bạn đang nhập được giữ lại để đối chiếu.</p>{role==='therapy'&&<><strong>Nội dung đã lưu</strong><RichText text={report?.content} doc={report?.formats?.content} empty="Chưa có báo cáo."/></>}</div>}{error&&<p className="error" role="alert">{error} Nội dung đang nhập được giữ nguyên. Mở lại báo cáo để đối chiếu phiên bản mới.</p>}</article>;
}
