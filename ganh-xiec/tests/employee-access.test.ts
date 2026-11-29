import test from 'node:test';
import assert from 'node:assert/strict';
import {employeeCanEditStudent,employeeWorkChoices} from '../lib/gx/employee-access.ts';
import {calendarData,type Workspace,type CalendarRow} from '../lib/gx/employee-client.ts';
import {emptyData,type Data,type Employee,type Student,type Teacher,type Lesson} from '../lib/gx/types.ts';
test('expanded reads cannot expand edit buttons or work form choices',()=>{
 const data={...emptyData,students:[{id:'own',active:true},{id:'other',active:true},{id:'inactive',active:false}] as Student[],assignments:[{id:'a',version:1,student_id:'own',employee_id:'e',responsibility:'primary' as const}],teachers:[{id:'t',active:true,employee_id:'e'},{id:'old',active:true,employee_id:'other'},{id:'no',active:true,employee_id:'other'}] as Teacher[],lessons:[{employee_id:'e',teacher_ids:['old']}] as Lesson[]};
 assert.equal(employeeCanEditStudent(data,'e','own'),true);assert.equal(employeeCanEditStudent(data,'e','other'),false);assert.equal(employeeCanEditStudent(data,null,'own'),false);
 const choices=employeeWorkChoices(data,'e');assert.deepEqual(choices.students.map(s=>s.id),['own']);assert.deepEqual(choices.teachers.map(t=>t.id),['t','old']);assert.equal(data.students.length,3);
});
test('calendar projection preserves full employee/student records and consultation reports',()=>{
 const employee={id:'e',name:'Full name',short_name:'FN',email:'contact',notes:'Experience',version:4} as Employee;
 const student={id:'s',name:'Student',short_name:'S'} as Student;
 const lesson={id:'l',version:3,report_content:'Report'} as Lesson;
 const ws={...emptyData,employees:[employee],students:[student],lessons:[lesson],authors:[]} as Workspace;
 const row={id:'l',employee_id:'e',employee_name:'Summary',student_id:'s',student_name:'Summary'} as CalendarRow;
 const data=calendarData(ws,[row]);assert.deepEqual(data.employees,[employee]);assert.deepEqual(data.students,[student]);assert.equal(data.lessons[0].report_content,'Report');assert.equal(data.lessons[0].version,3);
});

test('UI edit scope matches migration 008: primary assignment or an owned historical lesson',()=>{
 const data={students:[{id:'s',active:true}] as Student[],assignments:[{id:'a',version:1,student_id:'s',employee_id:'e',responsibility:'support' as const}],lessons:[] as Lesson[]};
 assert.equal(employeeCanEditStudent(data,'e','s'),false);
 data.lessons.push({id:'history',employee_id:'e',student_id:'s'} as Lesson);
 assert.equal(employeeCanEditStudent(data,'e','s'),true);
 data.students[0].active=false;assert.equal(employeeCanEditStudent(data,'e','s'),false);
});
