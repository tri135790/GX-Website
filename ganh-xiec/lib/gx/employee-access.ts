import type {Data} from './types';
export function employeeCanEditStudent(data:Pick<Data,'students'|'assignments'|'lessons'>,employeeId:string|null,studentId:string){
 return !!employeeId&&data.students.some(s=>s.id===studentId&&s.active)&&(data.assignments.some(a=>a.student_id===studentId&&a.employee_id===employeeId&&a.responsibility==='primary')||data.lessons.some(l=>l.student_id===studentId&&l.employee_id===employeeId));
}
export function employeeWorkChoices(data:Data,employeeId:string|null):Data{
 return {...data,students:data.students.filter(s=>employeeCanEditStudent(data,employeeId,s.id)),teachers:data.teachers.filter(t=>t.active&&(t.employee_id===employeeId||data.lessons.some(l=>l.employee_id===employeeId&&l.teacher_ids?.includes(t.id))))};
}
