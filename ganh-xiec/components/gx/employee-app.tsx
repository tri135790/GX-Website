import {LazyLesson} from './lazy-lesson';
import {useLessonClock} from '@/lib/gx/use-lesson-clock';
import {refreshGate} from '@/lib/gx/refresh-gate';
import { FamilyPage } from './family-page';
import { DirectoryPage } from './directory-page';
import { EmployeeProfile } from './employee-profile';
import { employeeCanEditStudent,employeeWorkChoices } from '@/lib/gx/employee-access';
import { StudentProfile } from './student-profile';
import { hasParticipant } from '@/lib/gx/domain';
import {ProfileHours} from './profile-hours';
import { WorkDetail } from './work-detail';
import { WorkForm } from './work-form';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Profile, Lesson } from '@/lib/gx/types';
import { addDays, monday, dateText, timeText, needsReport } from '@/lib/gx/domain';
import { loadEmployee, calendarData, saveEmployee, type Workspace, type CalendarRow } from '@/lib/gx/employee-client';
import { AppShell } from './app-shell';
import { CalendarPage } from './calendar-page';
import { Modal } from './shared';
import { EmployeeEditor, type EmployeeEdit } from './employee-editor';
const initial:Workspace={parents:[],families:[],teachers:[],teacher_goals:[],teacher_weekly:[],work_locations:[],students:[],assignments:[],goals:[],weekly:[],lessons:[],employees:[],authors:[]};
export function EmployeeApp({client,user}:{client:SupabaseClient;user:Profile}){
    const [studentTab,setStudentTab]=useState('info');
    const [employeeId,setEmployeeId]=useState<string|null>(null);
    const [creating,setCreating]=useState<Partial<Lesson>|null>(null),[workspace,setWorkspace]=useState(initial),[rows,setRows]=useState<CalendarRow[]>([]),[page,setPage]=useState('calendar'),[studentId,setStudentId]=useState<string|null>(null),[filter,setFilter]=useState(''),[help,setHelp]=useState(false),[edit,setEdit]=useState<EmployeeEdit|null>(null),[lessonId,setLessonId]=useState<string|null>(null),[error,setError]=useState(''),[notice,setNotice]=useState(''),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[range,setRange]=useState({start:monday(),end:addDays(monday(),7)});
    const sequence=useRef(0);
    const refresh=useCallback(async()=>{
        if(refreshGate.blocked){refreshGate.defer(refresh);return;}refreshGate.remove(refresh);
        const generation=refreshGate.generation;
        const seq=++sequence.current;
        try{
            const next=await loadEmployee(client,range.start,range.end);
            if(seq!==sequence.current)return;
            if(refreshGate.blocked||generation!==refreshGate.generation){refreshGate.defer(refresh);if(!refreshGate.blocked)void refresh();return;}
            setWorkspace(old=>JSON.stringify(old)===JSON.stringify(next.workspace)?old:next.workspace);setRows(old=>JSON.stringify(old)===JSON.stringify(next.calendar)?old:next.calendar);setError('');
            setStudentId(id=>id&&!next.workspace.students.some(s=>s.id===id)?null:id);
            setEdit(current=>{
                if(!current)return null;
                const sid=current.table==='students'?current.record.id:current.table==='lessons'?next.workspace.lessons.find(l=>l.id===current.record.id)?.student_id:current.record.student_id;
                return employeeCanEditStudent(next.workspace,user.employee_id,sid)?current:null;
            });
        }catch(e:any){
            if(seq!==sequence.current)return;
            if(refreshGate.blocked||generation!==refreshGate.generation){refreshGate.defer(refresh);if(!refreshGate.blocked)void refresh();return;}
            setError(e.message||'Không tải được dữ liệu.');
            throw e;
        }finally{if(seq===sequence.current)setLoading(false);}
    },[client,range.start,range.end,user.employee_id]);
    useEffect(()=>{void refresh().catch(()=>{});const focus=()=>void refresh().catch(()=>{});const visible=()=>{if(document.visibilityState==='visible')focus();};window.addEventListener('focus',focus);document.addEventListener('visibilitychange',visible);const timer=setInterval(focus,30000);return()=>{++sequence.current;refreshGate.remove(refresh);clearInterval(timer);window.removeEventListener('focus',focus);document.removeEventListener('visibilitychange',visible);};},[refresh]);
    const onRange=useCallback((start:string,end:string)=>setRange(r=>r.start===start&&r.end===end?r:{start,end}),[]);
    useLessonClock(workspace.lessons);
    const fullData={...calendarData(workspace,rows),students:workspace.students,lessons:workspace.lessons};
    const employee=workspace.employees.find(e=>e.id===employeeId);
    const student=workspace.students.find(s=>s.id===studentId);
    const lesson=workspace.lessons.find(l=>l.id===lessonId);
    const summary=rows.find(l=>l.id===lessonId);
    const studentName=(id:string)=>workspace.students.find(s=>s.id===id)?.name||rows.find(l=>l.student_id===id)?.student_name||'Học sinh';
    const projection=(table:EmployeeEdit['table'],record:any):EmployeeEdit=>{
        const keys=table==='students'?['id','version','notes']:table==='goals'?['id','version','student_id','title','status']:table==='lessons'?['id','version','content','note','formats']:['id','version','student_id','week_start','progress','challenges','next_steps','goal_snapshot'];
        return {table,record:Object.fromEntries(keys.map(k=>[k,k==='formats'?(record.formats?.note?{note:record.formats.note}:{}):record[k]]))};
    };
    return <AppShell page={page} go={p=>{setPage(p);setStudentId(null);setEmployeeId(null);}} user={user} demo={false} help={()=>setHelp(true)} setup={()=>{}} logout={()=>{void client.auth.signOut();}}>
        {error&&<div className="error" role="alert">{error}<button className="btn" onClick={()=>void refresh().catch(()=>{})}>Tải lại</button></div>}
        {notice&&<p className="notice" role="status">{notice}</p>}
        {loading?<p role="status">Đang tải dữ liệu…</p>:<>
        {page==='employees'?(employee?<EmployeeProfile employee={employee} data={fullData} back={()=>setEmployeeId(null)} openStudent={id=>{setPage('students');setStudentId(id);}} openWork={setLessonId} openCalendar={()=>{setPage('calendar');setFilter(employee.id);}}/>:<DirectoryPage kind="employees" data={fullData} open={setEmployeeId} openStudent={id=>{setPage('students');setStudentId(id);}} openWork={setLessonId}/>):page==='calendar'?<><ProfileHours employeeId={user.employee_id||undefined} lessons={workspace.lessons.filter(l=>hasParticipant(l,user.employee_id))}/><section className="panel"><div className="panel-heading"><h2>Cần xử lý · {workspace.lessons.filter(l=>hasParticipant(l,user.employee_id)&&needsReport(l)).length}</h2></div>{workspace.lessons.filter(l=>hasParticipant(l,user.employee_id)&&needsReport(l)).map(l=><button className="task-row" key={l.id} onClick={()=>setLessonId(l.id)}>{dateText(l.starts_at)} · {timeText(l.starts_at)} · {l.student_id?studentName(l.student_id):'Công việc'}</button>)}</section><CalendarPage client={client} data={calendarData(workspace,rows)} busy={busy} readOnly onCreate={selection=>setCreating(selection||{})} ownEmployeeId={user.employee_id||undefined} onRange={onRange} employeeFilter={filter} setEmployeeFilter={setFilter} openLesson={l=>{if(l?.id)setLessonId(l.id);}} openWeekly={id=>{setLessonId(null);setPage('students');setStudentTab('progress');setStudentId(id);}}/></>:student?<>
            <div className="page-heading"><h1>{student.name}</h1><button className="btn" onClick={()=>setStudentId(null)}>Danh sách học sinh</button></div>
            <StudentProfile key={student.id+studentTab} initialTab={studentTab} client={client} studentId={student.id} user={user} editStudent={employeeCanEditStudent(workspace,user.employee_id,student.id)?s=>setEdit(projection('students',s)):undefined} openLesson={l=>setLessonId(l.id)}/>
        </>:<FamilyPage client={client} data={fullData} admin={false} openStudent={id=>{setStudentTab('info');setStudentId(id);}} openWork={setLessonId} busy={busy} save={async()=>{throw Error('Không có quyền chỉnh sửa hồ sơ.');}}/>}

        </>}
        {creating&&<Modal title="Thêm giờ làm" close={()=>{if(!busy)setCreating(null);}}><WorkForm staffMode record={creating} employeeId={user.employee_id||undefined} data={employeeWorkChoices(fullData,user.employee_id)} busy={busy} save={async changes=>{setBusy(true);try{const {error}=await client.rpc('employee_create_work',{p_records:changes.map(c=>c.record)});if(error)throw Error(error.code==='23P01'?'Nhân sự hoặc học sinh đã có lịch trùng giờ.':error.message);await refresh();setCreating(null);setNotice('Đã lưu giờ làm.');}finally{setBusy(false);}}}/></Modal>}
        {help&&<Modal title="Quyền nhân sự" close={()=>setHelp(false)}><p>Bạn xem được toàn bộ lịch, hồ sơ nhân sự, học sinh, giáo viên khách hàng và thông tin phụ huynh liên quan. Quyền cập nhật vẫn giới hạn theo phân công hiện hành. Bạn cập nhật lưu ý tuần và báo cáo tư vấn để chia sẻ ngay với phụ huynh; chỉ ghi nội dung/note buổi mình dạy. Bạn chỉ được tự thêm giờ làm loại Khác cho chính mình, có thể nhập ghi chú và lặp hằng tuần; giờ Khác tự được cộng khi lịch kết thúc, không cần nộp báo cáo. Với lịch Tư vấn/Trị liệu chỉ có một nhân sự, bạn được hủy khi nhập lý do. Với lịch Tư vấn & Trị liệu nhiều người, mỗi người xác nhận phần việc; lịch hoàn thành khi tất cả xác nhận. Admin vẫn có thể điều chỉnh hoặc hoàn tất lịch theo quyền quản lý.</p></Modal>}
        {lessonId&&!edit&&<Modal title={(lesson||summary)?.student_id?studentName((lesson||summary)!.student_id):'Giờ làm'} close={()=>{setLessonId(null);void refresh().catch(()=>{});}}>
          <LazyLesson key={lessonId} id={lessonId} client={client} fallback={lesson}>{(lesson,reload)=><><WorkDetail lesson={lesson} data={fullData} client={client} user={user} onDone={async()=>{await reload();await refresh();}} onDeleted={async()=>{setLessonId(null);await refresh();}} openStudent={id=>{setLessonId(null);setPage('students');setStudentTab('progress');setStudentId(id);}}/>
          {lesson.work_kind!=='report'&&lesson.employee_id===user.employee_id&&employeeCanEditStudent(workspace,user.employee_id,lesson.student_id)&&<button className="btn" onClick={()=>setEdit(projection('lessons',lesson))}>Cập nhật nội dung và ghi chú</button>}</>}</LazyLesson>
        </Modal>}
        {edit&&<Modal title={edit.table==='lessons'?'Nội dung buổi học':'Lưu ý hỗ trợ'} close={()=>{if(!busy)setEdit(null);}}><EmployeeEditor goals={workspace.goals.filter(g=>g.student_id===edit.record.student_id)} edit={edit} latest={()=>{const list=workspace[edit.table];const current=list.find((r:any)=>r.id===edit.record.id||(edit.table==='weekly'&&r.student_id===edit.record.student_id&&r.week_start===edit.record.week_start));return current?projection(edit.table,current).record:undefined;}} save={async record=>{setBusy(true);try{await saveEmployee(client,edit.table,record);await refresh();setEdit(null);setNotice('Đã lưu.');}catch(e){await refresh().catch(()=>{});throw e;}finally{setBusy(false);}}}/></Modal>}
    </AppShell>;
}
