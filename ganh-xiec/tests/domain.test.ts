import {test} from 'node:test';
import assert from 'node:assert/strict';
import {monday,localDate,addDays,totals,validateLesson,overlaps,inRange,workCapacity,effectiveLesson,workUtilization} from '../lib/gx/domain.ts';
import type {Lesson} from '../lib/gx/types.ts';
const l:Lesson={id:'1',version:1,student_id:'s1',employee_id:'e1',starts_at:'2026-11-02T08:00:00+07:00',ends_at:'2026-11-02T09:00:00+07:00',mode:'online',location:'https://example.com',status:'scheduled',actual_minutes:0,reason:'',content:'',note:'',series_id:null};
test('week and date boundaries use Vietnam time',()=>{assert.equal(monday('2026-11-08'),'2026-11-02');assert.equal(monday('2026-11-09'),'2026-11-09');assert.equal(localDate('2026-11-01T18:00:00Z'),'2026-11-02');assert.equal(addDays('2026-12-31',1),'2027-01-01');assert.equal(inRange(l,'2026-11-02','2026-11-09'),true);});
test('actual hours exclude cancellation and absence, planned excludes cancellation',()=>{const s=totals([l,{...l,id:'2',status:'completed',actual_minutes:45,reason:'Kết thúc sớm'},{...l,id:'3',status:'absent',reason:'Vắng'},{...l,id:'4',status:'cancelled',reason:'Hủy'}]);assert.deepEqual(s,{planned:180,actual:45,online:45,offline:0,consultation:0,therapy:0,other:45,unclassified:45});});
test('overlap across teachers or students, adjacent sessions allowed',()=>{assert.equal(overlaps(l,{...l,id:'2'}),true);assert.equal(overlaps(l,{...l,id:'2',employee_id:'e2'}),true);assert.equal(overlaps(l,{...l,id:'2',employee_id:'e2',student_id:'s2'}),false);assert.equal(overlaps(l,{...l,id:'2',starts_at:l.ends_at,ends_at:'2026-11-02T10:00:00+07:00'}),false);assert.equal(overlaps(l,{...l,id:'2',status:'cancelled'}),false);});
test('reason required for modified actual hours and cancelled/absent sessions',()=>{assert.throws(()=>validateLesson({...l,status:'completed',actual_minutes:30},[]));assert.throws(()=>validateLesson({...l,status:'cancelled'},[]));assert.throws(()=>validateLesson({...l,status:'absent'},[]));assert.doesNotThrow(()=>validateLesson({...l,status:'completed',actual_minutes:60},[]));assert.throws(()=>validateLesson({...l,ends_at:l.starts_at},[]));assert.throws(()=>validateLesson({...l,status:'completed',actual_minutes:1.5,reason:'x'},[]));});

test('weekday capacity and leave do not reduce six-hour norm',()=>{assert.equal(workCapacity('2026-11-16','2026-11-23'),1800);assert.equal(workCapacity('2026-11-21','2026-11-23'),0);assert.equal(workCapacity('2026-11-16','2026-11-17',3),1080);const leave={...l,work_kind:'leave' as const,status:'scheduled' as const,auto_recorded:false};assert.equal(workCapacity('2026-11-02','2026-11-03')-totals([leave]).actual,360);});
test('elapsed scheduled work requires manual completion even with a legacy auto-recorded flag',()=>{
 const work={...l,auto_recorded:true,work_kind:'consultation' as const};
 for(const now of [Date.parse(l.starts_at),Date.parse(l.ends_at),Date.parse(l.ends_at)+86400000]){
  const actual=effectiveLesson(work,now);
  assert.equal(actual.status,'scheduled');
  assert.equal(actual.actual_minutes,0);
  assert.equal(totals([actual]).actual,0);
 }
 const completed={...work,status:'completed' as const,actual_minutes:60};
 assert.equal(totals([effectiveLesson(completed,Date.parse(l.ends_at))]).actual,60);
 assert.equal(totals([{...completed,status:'scheduled',actual_minutes:0}]).actual,0);
 assert.equal(totals([{...work,status:'cancelled'}]).actual,0);
 assert.equal(totals([{...completed,work_kind:'leave'}]).actual,0);
});
test('categories reconcile and a shared meeting counts once in calendar duration',()=>{
 const items:Lesson[]=[
  {...l,work_kind:'consultation',status:'completed',actual_minutes:60},
  {...l,id:'2',work_kind:'therapy',status:'completed',actual_minutes:120},
  {...l,id:'3',student_id:'',employee_id:'e1',support_employee_ids:['e2','e3'],work_kind:'meeting',status:'completed',actual_minutes:60},
 ];
 const sum=totals(items);
 assert.equal(sum.actual,240);assert.equal(sum.consultation,60);assert.equal(sum.therapy,120);assert.equal(sum.other,60);
 assert.equal(sum.actual,sum.consultation+sum.therapy+sum.other);
 assert.equal(totals([{...items[2],primary_pending:true}]).actual,0);
 assert.equal(totals([{...items[2],primary_pending:true}]).planned,0);
});
test('all meeting participants and students are protected',()=>{
 const meeting:Lesson={...l,student_id:'',support_employee_ids:['e2'],work_kind:'meeting'};
 assert.equal(overlaps(meeting,{...l,id:'2',employee_id:'e2',student_id:'s2'}),true);
 assert.equal(overlaps(meeting,{...l,id:'2',employee_id:'e1',student_id:'s2'}),true);
 assert.equal(overlaps(l,{...l,id:'2',employee_id:'e2'}),true);
});
test('non-student work does not conflict across different people',()=>{assert.equal(overlaps({...l,student_id:''},{...l,id:'2',student_id:'',employee_id:'e2'}),false);});

test('overtime on one day cannot erase a full-day absence or another employee vacancy',()=>{const work={...l,status:'completed' as const,actual_minutes:720};const result=workUtilization([work],'2026-11-02','2026-11-04',['e1','e2']);assert.equal(result.free,1080);assert.equal(result.over,360);});

test('meeting hours accrue to every participant while calendar duration stays singular',()=>{
 const meeting:Lesson={...l,student_id:'',work_kind:'meeting',support_employee_ids:['e2'],status:'completed',actual_minutes:60};
 assert.equal(totals([meeting]).actual,60);
 assert.deepEqual(workUtilization([meeting],'2026-11-02','2026-11-03',['e1','e2']),{free:600,over:0});
 assert.equal(overlaps(meeting,{...meeting,id:'other',employee_id:'e3',support_employee_ids:['e2']}),true);
 assert.equal(overlaps(meeting,{...meeting,id:'other',employee_id:'e2',support_employee_ids:[],work_kind:'leave'}),true);
 assert.equal(overlaps(meeting,{...meeting,id:'other',starts_at:meeting.ends_at,ends_at:'2026-11-02T10:00:00+07:00'}),false);
});

test('combined roles count each employee once and student service categories without doubling total',()=>{
 const combined:Lesson={...l,work_kind:'consultation_therapy',location_id:'room',support_employee_ids:['e2'],participant_roles:{e1:'consultation',e2:'therapy'},status:'completed',actual_minutes:60};
 assert.equal(totals([combined],'e1').consultation,60);assert.equal(totals([combined],'e1').therapy,0);
 assert.equal(totals([combined],'e2').therapy,60);assert.equal(totals([combined],'e2').consultation,0);
 assert.equal(totals([combined]).actual,60);assert.equal(totals([combined]).therapy,60);assert.equal(totals([combined]).consultation,60);
 assert.equal(totals([{...combined,participant_roles:{e1:'therapy',e2:'therapy'}}]).therapy,60);
 validateLesson(combined,[]);
 for(const patch of [{participant_roles:{}},{participant_roles:{e1:'therapy'}},{participant_roles:{e1:'therapy',e3:'therapy'}},{student_id:''}])assert.throws(()=>validateLesson({...combined,...patch} as Lesson,[]));
 assert.equal(overlaps(combined,{...l,id:'other',employee_id:'e2',student_id:'other'}),true);
});

import {calendarTotals,excludesWorkHours,workforceEmployees} from '../lib/gx/domain.ts';
import type {Employee} from '../lib/gx/types.ts';
const staff=[{id:'hd',name:'HD',active:true},{id:'hoa',name:'Lê Thị Phương Hoa',active:true},{id:'dung',name:'Nguyễn Ngọc Hạnh Dung',active:true},{id:'e1',name:'Other',active:true}] as Employee[];
test('workforce exceptions preserve service minutes, single-count shared work and exact names',()=>{
 const consultation={...l,id:'c',employee_id:'hd',work_kind:'consultation' as const,status:'completed' as const,actual_minutes:60};
 const therapy={...consultation,id:'t',employee_id:'hoa',work_kind:'therapy' as const};
 const extraConsultation={...consultation,id:'d',employee_id:'dung'};
 const mixed={...consultation,id:'m',work_kind:'consultation_therapy' as const,support_employee_ids:['e1'],participant_roles:{hd:'consultation' as const,e1:'therapy' as const}};
 const excludedMeeting={...consultation,id:'h',student_id:'',work_kind:'meeting' as const,support_employee_ids:['hoa']};
 const lessons=[consultation,therapy,extraConsultation,mixed,excludedMeeting];
 const sum=calendarTotals(lessons,staff);assert.equal(sum.actual,60);assert.equal(sum.consultation,180);assert.equal(sum.therapy,120);assert.equal(sum.other,60);
 assert.equal(calendarTotals(lessons,staff,'hd').actual,0);assert.equal(calendarTotals(lessons,staff,'hd').consultation,120);
 assert.equal(calendarTotals(lessons,staff,'dung').actual,0);assert.equal(calendarTotals(lessons,staff,'dung').consultation,60);
 assert.equal(calendarTotals(lessons,staff,'e1').actual,60);assert.equal(calendarTotals(lessons,staff,'e1').consultation,0);assert.equal(calendarTotals(lessons,staff,'e1').therapy,60);
 assert.deepEqual(workforceEmployees(staff).map(e=>e.id),['e1']);assert.deepEqual(workforceEmployees(staff,'hoa'),[]);assert.deepEqual(workforceEmployees(staff,'dung'),[]);
 assert.equal(workUtilization(lessons,'2026-11-02','2026-11-03',workforceEmployees(staff).map(e=>e.id)).free,300);
 assert.equal(excludesWorkHours({name:'Nguyễn Ngọc Hạnh Dung'}),true);
 for(const name of ['hd','HD ','Lê Thị Phương Hoa khác','Nguyễn Ngọc Hạnh Dung '])assert.equal(excludesWorkHours({name}),false);
 for(const status of ['cancelled','scheduled'] as const)assert.equal(calendarTotals([{...mixed,status}],staff).actual,0);
 assert.equal(calendarTotals([{...mixed,primary_pending:true}],staff).therapy,0);
});

test('all-day leave permits online work and meetings, preserving other conflicts',()=>{
 const leave:Lesson={...l,id:'leave',student_id:'',work_kind:'leave',mode:'offline',all_day:true,starts_at:'2026-11-02T00:00:00+07:00',ends_at:'2026-11-03T00:00:00+07:00'};
 for(const work of [{...l,work_kind:'therapy' as const},{...l,work_kind:'meeting' as const,mode:'offline' as const,student_id:''}]){
  assert.equal(overlaps(leave,work),false);assert.equal(overlaps(work,leave),false);
 }
 assert.equal(overlaps(leave,{...l,mode:'offline'}),true);
 assert.equal(overlaps({...leave,all_day:false},l),true);
 assert.equal(overlaps(leave,{...leave,id:'another-leave'}),true);
 const meeting:Lesson={...l,work_kind:'meeting',student_id:'',employee_id:'e2',support_employee_ids:['e1']};
 assert.equal(overlaps(meeting,leave),false);
 assert.equal(overlaps(meeting,{...l,id:'real',student_id:''}),true);
 assert.equal(overlaps({...l,id:'other',employee_id:'e2'},l),true);
 assert.equal(overlaps({...l,id:'teacher1',student_id:'',teacher_ids:['t']},{...l,id:'teacher2',student_id:'',employee_id:'e2',teacher_ids:['t']}),true);
});

import {needsReport} from '../lib/gx/domain.ts';
test('meetings never appear in pending reports, regardless of participants or completion',()=>{
 for(const status of ['scheduled','completed','cancelled'] as const)for(const support_employee_ids of [[],['other']])assert.equal(needsReport({...l,work_kind:'meeting',status,support_employee_ids},Date.parse(l.ends_at)+1),false);
 for(const work_kind of ['therapy','consultation','consultation_therapy'] as const)assert.equal(needsReport({...l,work_kind},Date.parse(l.ends_at)+1),true);
 assert.equal(needsReport({...l,work_kind:'report'},Date.parse(l.starts_at)),false);
});

test('other work accrues exactly at its end without requiring reports, including historical work',()=>{
 const other:Lesson={...l,work_kind:'report',status:'scheduled',actual_minutes:0};
 const end=Date.parse(other.ends_at);
 assert.equal(effectiveLesson(other,end-1).actual_minutes,0);
 assert.equal(effectiveLesson(other,end).actual_minutes,60);
 assert.equal(effectiveLesson(other,end).status,'completed');
 assert.equal(other.status,'scheduled');assert.equal(other.actual_minutes,0);
 for(const patch of [{primary_pending:true},{employee_id:''},{status:'cancelled' as const}])assert.equal(effectiveLesson({...other,...patch},end).actual_minutes,0);
 assert.equal(effectiveLesson({...other,status:'completed',actual_minutes:35},end).actual_minutes,35);
 assert.equal(needsReport(other,end),false);
 assert.equal(totals([other]).actual,60);
});
