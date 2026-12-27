import test from 'node:test';
import assert from 'node:assert/strict';
import {workDeleteSnapshot,canDeleteInSeries} from '../lib/gx/work-deletion.ts';
import type {Lesson} from '../lib/gx/types.ts';
test('meeting series deletion spans technical owners and preserves completed work',()=>{
 const anchor={id:'a',version:1,work_kind:'meeting',series_id:'series',employee_id:'e1',starts_at:'2026-11-02T08:00:00+07:00',status:'scheduled',actual_minutes:0} as Lesson;
 const next={...anchor,id:'b',employee_id:'e2',starts_at:'2026-11-09T08:00:00+07:00'};
 const completed={...next,id:'c',status:'completed',actual_minutes:60} as Lesson;
 assert.deepEqual(workDeleteSnapshot([anchor,next,completed],anchor,'future'),[{id:'a',version:1,deletable:true},{id:'b',version:1,deletable:true},{id:'c',version:1,deletable:false}]);
 assert.equal(workDeleteSnapshot([anchor,next],{...anchor,work_kind:'report'},'future').length,1);
});

import {canEmployeeDeleteWork,employeeWorkDeleteSnapshot} from '../lib/gx/work-deletion.ts';
const staff={id:'user',employee_id:'e',role:'employee',active:true};
test('staff deletion uses immutable creator identity and permits completed own work',()=>{
 const own={id:'own',version:1,created_by:'user',employee_id:'e',status:'completed',actual_minutes:60,series_id:'series',starts_at:'2027-01-02T08:00:00+07:00'} as Lesson;
 assert.equal(canEmployeeDeleteWork(own,staff),true);
 for(const patch of [{created_by:null},{created_by:'admin'},{employee_id:'other'}])assert.equal(canEmployeeDeleteWork({...own,...patch},staff),false);
 for(const patch of [{employee_id:null},{active:false},{role:'parents'}])assert.equal(canEmployeeDeleteWork(own,{...staff,...patch}),false);
 const next={...own,id:'next',starts_at:'2027-01-03T08:00:00+07:00',created_by:'admin'};
 const before={...own,id:'before',starts_at:'2027-01-01T08:00:00+07:00'};
 assert.deepEqual(employeeWorkDeleteSnapshot([own,next,before],own,'future',staff),[{id:'next',version:1,deletable:false},{id:'own',version:1,deletable:true}]);
 assert.deepEqual(employeeWorkDeleteSnapshot([own,next,before],own,'one',staff),[{id:'own',version:1,deletable:true}]);
 assert.equal(canDeleteInSeries(own),false);
});

test('single admin deletion includes the minutes being confirmed, including automatically completed Other work',()=>{
 const other={id:'x',version:2,work_kind:'report',employee_id:'a',status:'scheduled',actual_minutes:0,starts_at:'2026-01-01T08:00:00Z',ends_at:'2026-01-01T09:00:00Z',series_id:'s'} as Lesson;
 const end=Date.parse(other.ends_at);
 assert.deepEqual(workDeleteSnapshot([other],other,'one',end-1),[{id:'x',version:2,deletable:true}]);
 assert.deepEqual(workDeleteSnapshot([other],other,'one',end),[{id:'x',version:2,deletable:true,minutes:60}]);
 assert.equal(workDeleteSnapshot([other],other,'future',end)[0].deletable,false);
 const done={...other,status:'completed',actual_minutes:90} as Lesson;
 assert.deepEqual(workDeleteSnapshot([done],done,'one'),[{id:'x',version:2,deletable:true,minutes:90}]);
});
