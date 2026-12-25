import { allowsParticipants, effectiveLesson } from './domain.ts';
import type { Lesson } from './types';
export type DeleteScope = 'one' | 'future';
export type DeleteSnapshot = { id: string; version: number; deletable: boolean }[];
export function canDeleteWork(l: Lesson, now = Date.now(), allowCompletedOther = false): boolean {
 if(allowCompletedOther&&l.work_kind==='report'&&!!l.employee_id)return true;
 const current=effectiveLesson(l,now);return current.status !== 'completed' && !(current.actual_minutes > 0);
}
export function workDeleteSnapshot(list: Lesson[], anchor: Lesson, scope: DeleteScope, now = Date.now()): DeleteSnapshot {
 return list.filter(l => scope === 'future' && anchor.series_id
  ? l.series_id === anchor.series_id && (anchor.work_kind==='report'
   ? l.work_kind==='report'&&l.employee_id===anchor.employee_id
   : allowsParticipants(anchor.work_kind)||l.employee_id===anchor.employee_id) && Date.parse(l.starts_at) >= Date.parse(anchor.starts_at)
  : l.id === anchor.id).map(l => ({id:l.id, version:l.version, deletable:canDeleteWork(l,now,anchor.work_kind==='report'&&l.work_kind==='report'&&l.employee_id===anchor.employee_id)})).sort((a,b)=>a.id.localeCompare(b.id));
}

export function canEmployeeDeleteWork(l:Lesson,user:{id:string;employee_id:string|null;role:string;active:boolean}):boolean {
 return user.role==='employee'&&user.active&&!!user.employee_id&&l.created_by===user.id&&l.employee_id===user.employee_id;
}
export function employeeWorkDeleteSnapshot(list:Lesson[],anchor:Lesson,scope:DeleteScope,user:Parameters<typeof canEmployeeDeleteWork>[1]):DeleteSnapshot {
 return list.filter(l=>scope==='future'&&anchor.series_id?l.series_id===anchor.series_id&&Date.parse(l.starts_at)>=Date.parse(anchor.starts_at):l.id===anchor.id)
  .map(l=>({id:l.id,version:l.version,deletable:canEmployeeDeleteWork(l,user)})).sort((a,b)=>a.id.localeCompare(b.id));
}
