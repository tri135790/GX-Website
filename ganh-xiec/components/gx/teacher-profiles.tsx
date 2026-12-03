import {TeacherWeeklyNote} from './teacher-weekly-note';
import {WorkReport} from './work-report';
import {participantIds} from '@/lib/gx/domain';
import type {SupabaseClient} from '@supabase/supabase-js';
import {useState} from 'react';
import type {Data,Teacher} from '@/lib/gx/types';
import {statusNames} from '@/lib/gx/types';
import type {Change} from '@/lib/gx/client';
import {monday,addDays,inRange,dateText,timeText} from '@/lib/gx/domain';
import {Modal} from './shared';
import {RecordForm} from './forms';
import {ProfileHours} from './profile-hours';
import {WeekPicker} from './student-profile';
import {DirectoryPage} from './directory-page';

export function TeacherProfiles({client=null,data,busy,save,remove,openWork,createWork,admin=true}:{client?:SupabaseClient|null;data:Data;busy:boolean;save:(c:Change[],r?:Change[])=>Promise<void>;remove?:(kind:'student'|'teacher',record:Teacher)=>Promise<void>;openWork:(id:string)=>void;createWork?:(id:string)=>void;admin?:boolean}){
 const [id,setId]=useState(''),[tab,setTab]=useState('info'),[week,setWeek]=useState(monday()),[error,setError]=useState(''),[edit,setEdit]=useState<{record?:Teacher}|null>(null);
 const teacher=data.teachers.find(t=>t.id===id&&t.active);
 const lessons=data.lessons.filter(l=>l.teacher_ids?.includes(id)&&l.work_kind==='consultation').sort((a,b)=>b.starts_at.localeCompare(a.starts_at));
 const weekly=lessons.filter(l=>inRange(l,week,addDays(week,7)));
 return <>{error&&<p className="error" role="alert">{error}</p>}{teacher?<>
  <button className="back-button" onClick={()=>setId('')}>Danh sách giáo viên</button>
  <div className="profile-heading"><h1>{teacher.name}</h1>{admin&&<><button className="btn" onClick={()=>setEdit({record:teacher})}>Chỉnh sửa</button>{remove&&<button className="btn danger" disabled={busy} onClick={()=>void remove('teacher',teacher).catch(e=>setError(e.message))}>Xóa hồ sơ</button>}</>}</div>
  <div className="tabs" aria-label="Mục hồ sơ giáo viên">{[['info','Thông tin'],['progress','Tiến trình']].map(([k,v])=><button key={k} className={tab===k?'active':''} aria-pressed={tab===k} onClick={()=>setTab(k)}>{v}</button>)}</div>
  {tab==='info'&&<div className="detail-grid"><section className="panel panel-body"><h2>Thông tin giáo viên</h2>{[['Viết tắt',teacher.short_name],['Điện thoại',teacher.phone],['Email',teacher.email],['Địa chỉ',teacher.address],['Ngày tham gia',dateText(teacher.start_date)],['Lưu ý',teacher.notes]].map(([k,v])=><p className="employee-note" key={k}><strong>{k}: </strong>{v||'Chưa cập nhật'}</p>)}</section><section className="panel panel-body"><h2>Người phụ trách</h2><p>{data.employees.find(e=>e.id===teacher.employee_id)?.name||'Chưa phân công'}</p></section></div>}
  {tab==='progress'&&<><WeekPicker week={week} setWeek={setWeek}/><TeacherWeeklyNote key={id+week} client={client} teacherId={id} week={week}/><ProfileHours lessons={lessons} start={teacher.start_date} teacher week={week} onWeekChange={setWeek}/><section className="panel panel-body"><div className="panel-heading"><h2>Các buổi và báo cáo tư vấn trong tuần</h2>{createWork&&<button className="btn" onClick={()=>createWork(id)}>Thêm tư vấn</button>}</div>{weekly.map(l=><article className="history-item" key={l.id}><button className="task-row" onClick={()=>openWork(l.id)}><span><strong>{dateText(l.starts_at)} · {timeText(l.starts_at)}–{timeText(l.ends_at)}</strong><small>{data.employees.find(e=>e.id===l.employee_id)?.name} · {statusNames[l.status]}</small></span></button><p>{l.location}</p><p>Tư vấn viên: {participantIds(l).map(id=>data.employees.find(e=>e.id===id)?.name).join(', ')}</p><p>Người tham gia: {participantIds(l).map(id=>data.employees.find(e=>e.id===id)?.name).join(', ')}</p><WorkReport lesson={l} client={client} employees={data.employees} onDone={async()=>{}}/></article>)}{!weekly.length&&<p>Chưa có buổi tư vấn trong tuần.</p>}</section></>}
 </>:<DirectoryPage kind="teachers" data={data} add={admin?()=>setEdit({}):undefined} open={id=>{setId(id);setTab('info');setWeek(monday());}} openStudent={()=>{}}/>}
 {edit&&admin&&<Modal title="Hồ sơ giáo viên" close={()=>!busy&&setEdit(null)}><RecordForm type="teacher" record={edit.record} data={data} busy={busy} save={async(c,r)=>{await save(c,r);setEdit(null);}}/></Modal>}</>;
}
