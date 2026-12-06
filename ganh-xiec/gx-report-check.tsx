import {createRoot} from 'react-dom/client';
import {useMemo,useState} from 'react';
import {seedData} from './lib/gx/seed';
import {WorkDetail} from './components/gx/work-detail';
import {EmployeeApp} from './components/gx/employee-app';
import {StudentProfile} from './components/gx/student-profile';
import './app/globals.css';import './app/refresh.css';import './app/calendar.css';
const data=seedData();
const lesson={...data.lessons[0],work_kind:'consultation_therapy',participant_roles:{e0:'consultation',e1:'therapy'},employee_id:'e0',support_employee_ids:['e1'],status:'completed',report_content:''};
data.lessons=[lesson];
const report={id:'r',lesson_id:lesson.id,version:1,status:'draft',participants:'Ba mẹ',general:'Tình hình chung đã lưu',theory:'Lý thuyết đã lưu',practice:'Thực hành đã lưu',gratitude:'Cảm ơn',updated_by:'admin-demo',updated_at:new Date().toISOString()};
const therapy={id:'t',lesson_id:lesson.id,employee_id:'e1',role:'therapy',version:1,status:'draft',content:'Nội dung trị liệu riêng'};
let state={consultation:report,therapy};
function App(){
 const [viewer,setViewer]=useState('admin'),[target,setTarget]=useState(''),[failure,setFailure]=useState(false),[full,setFull]=useState(false);
 const client=useMemo(()=>({rpc:(name,args)=>{const result=(async()=>{
 if(name==='lesson_reports')return failure?{data:null,error:{message:'Lỗi tải thử nghiệm'}}:{data:{consultation:state.consultation,can_edit_consultation:viewer!=='therapy',therapy:[{employee_id:'e1',can_edit:viewer!=='consultation',report:state.therapy}]},error:null};
 if(name==='save_role_report'){const key=args.p_role==='consultation'?'consultation':'therapy';if(args.p_version!==state[key].version)return {error:{message:'Dữ liệu đã thay đổi. Tải lại để đối chiếu.',code:'40001'}};state={...state,[key]:{...state[key],...args.p_content,status:args.p_action==='submit'?'submitted':'draft',version:state[key].version+1}};return {error:null};}
 if(name==='student_profile')return {data:{student:data.students[0],can_edit:true,assignments:data.assignments,families:[],parents:[],employees:data.employees,lessons:[lesson],notes:[],reports:[state.consultation],work_reports:[state.therapy],assessments:[],authors:[],legacy:{reports:[],updates:[],authors:[]}},error:null};
 if(name==='employee_workspace')return {data:{...data,authors:[]},error:null};
 if(name==='employee_calendar_v4')return {data:[{...lesson,student_name:data.students[0].name,employee_name:data.employees[0].name,color:'#008d34'}],error:null};
 throw Error(name);
 })();const builder={then:result.then.bind(result),order:()=>builder,range:()=>result};return builder;},auth:{signOut:async()=>{}}}),[viewer,failure]);
 const user={...data.profiles[0],role:viewer==='admin'?'admin':'employee',employee_id:viewer==='therapy'?'e1':'e0'};
 return <main><button onClick={()=>{setViewer('admin');setTarget('');setFull(false);}}>Admin kiểm thử</button><button onClick={()=>{setViewer('consultation');setTarget('');setFull(false);}}>Tư vấn viên kiểm thử</button><button onClick={()=>{setViewer('therapy');setTarget('');setFull(false);}}>Trị liệu viên kiểm thử</button><button onClick={()=>setFailure(!failure)}>Bật/tắt lỗi tải</button><button onClick={()=>{state={...state,consultation:{...state.consultation,version:state.consultation.version+1,general:'Thay đổi bên ngoài'}};window.dispatchEvent(new Event('gx-reports-changed'));}}>Mô phỏng cập nhật đồng thời</button><button onClick={()=>{setViewer('therapy');setFull(true);}}>Mở ứng dụng nhân sự</button>
 {full?<EmployeeApp client={client} user={user}/>:target?<StudentProfile studentId={target} client={client} user={user} initialTab="progress"/>:<WorkDetail key={viewer} lesson={lesson} data={data} client={client} user={user} onDone={async()=>{}} openStudent={setTarget}/>}</main>;
}
createRoot(document.getElementById('root')!).render(<App/>);
