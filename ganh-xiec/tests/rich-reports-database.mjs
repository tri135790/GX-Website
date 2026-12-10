import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
export async function checkRichReports({db,login,admin,staff,user,employee,student,room,save,change}){
 const doc=text=>({version:1,paragraphs:[[{text,bold:true,italic:true,underline:true,href:'https://example.com'}]]});
 await db.exec('reset role');
 await db.exec(await readFile(new URL('../supabase/migrations/022_other_hours_and_rich_reports.sql',import.meta.url),'utf8'));
 await login(admin);
 assert.equal((await db.query('select public.report_schema_version() n')).rows[0].n,22);
 const id=crypto.randomUUID(),cid=crypto.randomUUID(),tid=crypto.randomUUID();
 const row=async lid=>(await db.query('select * from public.lessons where id=$1',[lid])).rows[0];
 const base={employee_id:employee,starts_at:'2020-01-06T08:00:00+07:00',ends_at:'2020-01-06T09:00:00+07:00',mode:'offline',location:'Room',location_id:room};
 await save([change('lessons',{...base,id,work_kind:'report',note:'Ghi chú',formats:{note:doc('Ghi chú')}})]);
 const before=await row(id);
 const effectiveHours=async lid=>{await db.exec('reset role');const r=(await db.query('select public.work_status(l) status,public.work_minutes(l) minutes from public.lessons l where id=$1',[lid])).rows[0];await login(admin);return r;};
 let effective=await effectiveHours(id);
 assert.deepEqual(effective,{status:'completed',minutes:60});
 assert.equal(before.status,'scheduled');assert.equal(before.actual_minutes,0);
 assert.equal((await row(id)).version,before.version);
 await assert.rejects(()=>db.query("select public.update_my_work($1,$2,'submit','old report')",[id,before.version]),/không cần báo cáo/);
 await assert.rejects(()=>db.query("select public.delete_work($1,'one',$2::jsonb)",[id,JSON.stringify([{id,version:before.version,deletable:true}])]),e=>e.code==='40001');
 await save([change('lessons',{...before,note:'Plain client changed note'})]);
 assert.deepEqual((await row(id)).formats,{});
 await save([change('lessons',{...(await row(id)),status:'cancelled',reason:'Cancel'})]);
 assert.equal((await effectiveHours(id)).minutes,0);
 await save([change('lessons',{...base,id:cid,work_kind:'consultation',student_id:student}),change('lessons',{...base,id:tid,work_kind:'therapy',student_id:student,starts_at:'2020-01-07T08:00:00+07:00',ends_at:'2020-01-07T09:00:00+07:00'})]);
 const put=(lid,role,version,content,action='submit')=>db.query('select public.save_role_report($1,$2,$3,$4,$5,$6::jsonb)',[lid,role,role==='therapy'?employee:null,version,action,JSON.stringify(content)]);
 const reports=async lid=>(await db.query('select public.lesson_reports($1) r',[lid])).rows[0].r;
 await login(staff);
 await put(cid,'consultation',0,{general:'Tiếng Việt',practice:'Thực hành',formats:{general:doc('Tiếng Việt'),practice:doc('Thực hành')}});
 let r=(await reports(cid)).consultation;
 assert.equal(r.formats.general.paragraphs[0][0].bold,true);
 await put(cid,'consultation',r.version,{participants:'',general:'Changed plain',theory:'',practice:'Thực hành',gratitude:''});
 r=(await reports(cid)).consultation;
 assert.equal(r.formats.general,undefined);assert.ok(r.formats.practice);
 const version=r.version;
 await assert.rejects(()=>put(cid,'consultation',version,{general:'safe',formats:{general:doc('mismatch')}}),/khớp/);
 const evil=doc('safe');evil.paragraphs[0][0].href='javascript:alert(1)';
 await assert.rejects(()=>put(cid,'consultation',version,{general:'safe',formats:{general:evil}}),/Liên kết/);
 await assert.rejects(()=>put(cid,'consultation',version,{general:'',formats:{general:doc('')}}),/ít nhất/);
 assert.equal((await reports(cid)).consultation.version,version);
 await put(tid,'therapy',0,{content:'Trị liệu',formats:{content:doc('Trị liệu')}});
 assert.ok((await reports(tid)).therapy[0].report.formats.content);
 await assert.rejects(()=>put(tid,'therapy',0,{content:'Stale'}),e=>e.code==='40001');
 await db.query('select public.save_student_report($1,$2::jsonb)',['note',JSON.stringify({student_id:student,week_start:'2020-01-06',version:0,content:'Tuần',formats:{content:doc('Tuần')}})]);
 const data=(await db.query('select public.student_profile($1) p',[student])).rows[0].p;
 assert.ok(data.notes.find(n=>n.week_start==='2020-01-06').formats.content);
 // The bundle persists formatted weekly notes atomically with the five-field report.
 const lesson=await row(cid);r=(await reports(cid)).consultation;
 const n=data.notes.find(n=>n.week_start==='2020-01-06');
 const bundle=notes=>db.query('select public.save_consultation_bundle($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[cid,lesson.version,r.version,'submit',JSON.stringify({general:'Bundle',formats:{general:doc('Bundle')}}),JSON.stringify(notes)]);
 await assert.rejects(()=>bundle([{kind:'student',id:student,version:n.version,content:'Bad',formats:{content:doc('Mismatch')}}]),/khớp/);
 assert.equal((await reports(cid)).consultation.version,r.version);
 await bundle([{kind:'student',id:student,version:n.version,content:'Bundle note',formats:{content:doc('Bundle note')}}]);
 assert.ok((await reports(cid)).weekly_notes[0].formats.content);
 // Parent gets submitted rich consultation and weekly note, never internal therapy data.
 await login(user);
 const parent=(await db.query('select public.student_profile($1) p',[student])).rows[0].p;
 assert.ok(parent.reports.find(x=>x.lesson_id===cid).formats.general);assert.deepEqual(parent.work_reports,[]);
 await assert.rejects(()=>put(cid,'consultation',0,{general:'No access'}),e=>e.code==='42501');
 await login(staff);
 // Formatting is supported for teacher notes and legacy work without weakening permissions.
 await login(admin);
 const teacher=crypto.randomUUID(),legacy=crypto.randomUUID();
 await save([change('teachers',{id:teacher,name:'Rich teacher',employee_id:employee}),change('lessons',{...base,id:legacy,student_id:student,work_kind:'legacy',starts_at:'2020-01-08T08:00:00+07:00',ends_at:'2020-01-08T09:00:00+07:00',note:'Internal note',formats:{note:doc('Internal note')}})]);
 await login(staff);
 await db.query('select public.save_teacher_weekly_note($1,$2,$3,$4,$5::jsonb)',[teacher,'2020-01-06',0,'Teacher note',JSON.stringify({content:doc('Teacher note')})]);
 let teacherNote=(await db.query('select public.teacher_weekly_note($1,$2) n',[teacher,'2020-01-06'])).rows[0].n;
 assert.ok(teacherNote.formats.content);
 await db.query('select public.save_teacher_weekly_note($1,$2,$3,$4)',[teacher,'2020-01-06',teacherNote.version,'Teacher note']);
 teacherNote=(await db.query('select public.teacher_weekly_note($1,$2) n',[teacher,'2020-01-06'])).rows[0].n;
 assert.ok(teacherNote.formats.content);
 await db.query('select public.save_teacher_weekly_note($1,$2,$3,$4)',[teacher,'2020-01-06',teacherNote.version,'Changed by old client']);
 assert.deepEqual((await db.query('select public.teacher_weekly_note($1,$2) n',[teacher,'2020-01-06'])).rows[0].n.formats,{});
 await db.query('select public.update_my_work($1,$2,$3,$4,$5::jsonb)',[legacy,(await row(legacy)).version,'draft','Internal draft',JSON.stringify({report_content:doc('Internal draft')})]);
 assert.ok((await row(legacy)).formats.report_content);assert.ok((await row(legacy)).formats.note);
 await db.query('select public.employee_save($1,$2::jsonb)',['lessons',JSON.stringify({id:legacy,version:(await row(legacy)).version,note:'Staff note',formats:{note:doc('Staff note')}})]);
 assert.ok((await row(legacy)).formats.report_content);assert.equal((await row(legacy)).note,'Staff note');
 await assert.rejects(()=>db.query('select public.employee_save($1,$2::jsonb)',['lessons',JSON.stringify({id:legacy,version:(0),formats:{report_content:doc('Forged')}})]));
 await login(user);
 const parentAfter=(await db.query('select public.student_profile($1) p',[student])).rows[0].p;
 assert.ok(parentAfter.lessons.find(l=>l.id===legacy).formats.note);
 assert.equal(parentAfter.lessons.find(l=>l.id===legacy).formats.report_content,undefined);
 assert.equal(JSON.stringify(parentAfter).includes('Internal draft'),false);
 await login(staff);
 // Whitespace and unknown document structure are rejected through direct RPCs.
 r=(await reports(cid)).consultation;
 await assert.rejects(()=>put(cid,'consultation',r.version,{general:' \n\t'}),/ít nhất/);
 await assert.rejects(()=>put(cid,'consultation',r.version,{general:'x',formats:{general:{...doc('x'),html:'<script/>'}}}),/Định dạng/);
 await db.exec('reset role');
 const boundary=(await db.query(`select public.work_status(jsonb_populate_record(l,jsonb_build_object('status','scheduled','work_kind','report','ends_at',now()))) at_end,
 public.work_status(jsonb_populate_record(l,jsonb_build_object('status','scheduled','work_kind','report','ends_at',now()+interval '1 second'))) before_end,
 public.work_minutes(jsonb_populate_record(l,jsonb_build_object('status','completed','actual_minutes',35,'work_kind','report'))) recorded,
 public.work_minutes(jsonb_populate_record(l,jsonb_build_object('status','scheduled','primary_pending',true,'work_kind','report'))) pending
 from public.lessons l where id=$1`,[id])).rows[0];
 assert.deepEqual(boundary,{at_end:'completed',before_end:'scheduled',recorded:35,pending:0});
 await login(staff);
 await db.exec('reset role');
 await db.exec(await readFile(new URL('../supabase/migrations/023_lazy_work_details.sql',import.meta.url),'utf8'));
 await login(staff);
 assert.equal((await db.query('select public.report_schema_version() n')).rows[0].n,23);
 const light=(await db.query('select public.employee_workspace(false) w')).rows[0].w;
 assert.ok(light.lessons.length);assert.deepEqual(light.weekly,[]);assert.deepEqual(light.teacher_weekly,[]);
 for(const l of light.lessons)for(const key of ['note','content','formats','report_content','reason','meeting_url'])assert.equal(key in l,false);
 const detail=(await db.query('select public.work_detail($1) d',[legacy])).rows[0].d;
 assert.equal(detail.note,'Staff note');assert.ok(detail.formats.note);
 await login(user);await assert.rejects(()=>db.query('select public.work_detail($1)',[legacy]),e=>e.code==='42501');
 await login(staff);
 // Employee creation and recurrence keep notes, formats, immutable ownership and atomicity.
 const own=crypto.randomUUID(),own2=crypto.randomUUID();
 const record={...base,id:own,version:0,work_kind:'report',starts_at:'2020-02-01T08:00:00+07:00',ends_at:'2020-02-01T09:00:00+07:00',note:'Own note',formats:{note:doc('Own note')}};
 await assert.rejects(()=>db.query('select public.employee_create_work($1::jsonb)',[JSON.stringify([record,{...record,id:own2,starts_at:'2020-02-08T08:00:00+07:00',ends_at:'2020-02-08T09:00:00+07:00',formats:{note:doc('Invalid')}}])]),/khớp/);
 assert.equal(await row(own),undefined);
 await db.query('select public.employee_create_work($1::jsonb)',[JSON.stringify([record,{...record,id:own2,starts_at:'2020-02-08T08:00:00+07:00',ends_at:'2020-02-08T09:00:00+07:00'}])]);
 assert.ok((await row(own)).formats.note);assert.equal((await row(own)).created_by,staff);
 const ownRow=await row(own);
 await db.query("select public.employee_delete_work($1,'one',$2::jsonb)",[own,JSON.stringify([{id:own,version:ownRow.version,deletable:true}])]);assert.equal(await row(own),undefined);
 console.log('PASS 022: derived other hours, old-client compatibility, formatted reports/notes, atomic bundles, role permissions and employee recurrence/deletion');
}
