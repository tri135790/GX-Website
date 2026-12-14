import {weeklyConsultationLessons} from '../lib/gx/student-profile.ts';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {hasConsultationContent,visibleTherapyReports,weeklyTherapyReports,reportTimeRange,type RoleReport} from '../lib/gx/role-reports.ts';
import type {Lesson} from '../lib/gx/types.ts';
const lesson=(id:string,start:string,patch:Partial<Lesson>={}):Lesson=>({id,starts_at:start,ends_at:start,status:'completed',work_kind:'therapy',...patch} as Lesson);
const report=(lesson_id:string,employee_id:string,content='Report'):RoleReport=>({id:lesson_id+employee_id,lesson_id,employee_id,content,status:'draft'} as RoleReport);
test('consultation report can submit with any one nonblank field',()=>{
 assert.equal(hasConsultationContent({}),false);
 assert.equal(hasConsultationContent({general:'  '}),false);
 for(const field of ['participants','general','theory','practice','gratitude'])assert.equal(hasConsultationContent({[field]:'Value'}),true);
});
test('profile reading omits therapy sections from a combined lesson while calendar details show them',()=>{
 const reports={consultation:report('combined','consultant'),can_edit_consultation:true,therapy:[{employee_id:'therapist',can_edit:true,report:report('combined','therapist')}]};
 assert.deepEqual(visibleTherapyReports(reports,true),[]);
 assert.deepEqual(visibleTherapyReports(reports,false),reports.therapy);
 assert.ok(reports.consultation);
});
test('weekly therapy reports use Vietnam Monday boundaries, descending time and separate people',()=>{
 const lessons=[lesson('previous','2026-11-29T16:59:59Z'),lesson('first','2026-11-29T17:00:00Z'),lesson('late','2026-12-06T16:59:59Z',{work_kind:'consultation_therapy'}),lesson('next','2026-12-06T17:00:00Z'),lesson('cancelled','2026-12-02T10:00:00+07:00',{status:'cancelled'}),lesson('empty','2026-12-02T10:00:00+07:00')];
 const reports=[...lessons.map(l=>report(l.id,'b',l.id==='empty'?'  ':'Report')),report('late','a','Different report')];
 assert.deepEqual(weeklyTherapyReports(lessons,reports,'2026-11-30').map(r=>r.report.id),['latea','lateb','firstb']);
});
test('same-day reports sort by starts_at, not submission time, across year boundary',()=>{
 const lessons=[lesson('morning','2027-01-01T08:00:00+07:00'),lesson('afternoon','2027-01-01T13:00:00+07:00')];
 assert.deepEqual(weeklyTherapyReports(lessons,lessons.map(l=>report(l.id,'e')),'2026-12-28').map(r=>r.lesson.id),['afternoon','morning']);
});
test('report time preserves minutes and renders Vietnam wall time',()=>{
 assert.equal(reportTimeRange('2026-11-30T06:00:00Z','2026-11-30T07:00:00Z'),'13-14h');
 assert.equal(reportTimeRange('2026-11-30T06:30:00Z','2026-11-30T07:30:00Z'),'13:30-14:30h');
});

test('consultation summary is scoped to the selected Vietnam week without changing history',()=>{
 const lessons=[lesson('previous','2026-12-27T16:59:59Z',{work_kind:'consultation'}),lesson('start','2026-12-27T17:00:00Z',{work_kind:'consultation'}),lesson('late','2027-01-03T16:59:59Z',{work_kind:'consultation_therapy',participant_roles:{e:'consultation'}}),lesson('next','2027-01-03T17:00:00Z',{work_kind:'consultation'}),lesson('therapy','2026-12-30T08:00:00+07:00')];
 const original=lessons.map(l=>l.id);
 assert.deepEqual(weeklyConsultationLessons(lessons,'2026-12-28').map(l=>l.id),['late','start']);
 assert.deepEqual(lessons.map(l=>l.id),original);
 assert.deepEqual(weeklyConsultationLessons(lessons,'2026-12-21').map(l=>l.id),['previous']);
});
