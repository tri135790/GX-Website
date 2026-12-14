import type {RichFormats} from './rich-text';
import type {Lesson} from './types.ts';
export const consultationFields=[['participants','Người tham gia bổ sung'],['general','Tình hình chung'],['theory','Tiến độ chương trình — Lý thuyết'],['practice','Tiến độ chương trình — Thực hành'],['gratitude','Ghi nhận biết ơn']] as const;
export type ReportContent=Record<string,string>;
export function hasConsultationContent(content:Partial<ReportContent>|null|undefined){return consultationFields.some(([key])=>Boolean(content?.[key]?.trim()));}
export type RoleReport={formats?:RichFormats;id:string;lesson_id:string;version:number;status:'draft'|'submitted';submitted_at:string|null;submitted_by:string|null;updated_by:string|null;updated_at:string;employee_id?:string;role?:'therapy';content?:string;participants?:string;general?:string;theory?:string;practice?:string;gratitude?:string};
export type WeeklyReportNote={formats?:RichFormats;kind:'student'|'teacher';id:string;name:string;week_start:string;version:number;content:string;can_edit:boolean};
export type LessonReports={lesson_version?:number;weekly_notes?:WeeklyReportNote[];consultation:RoleReport|null;can_edit_consultation:boolean;therapy:{employee_id:string;can_edit:boolean;report:RoleReport|null}[]};
export function visibleTherapyReports(reports:LessonReports,profileReading:boolean){return profileReading?[]:reports.therapy;}
export function roleReportsEnabled(l:Pick<Lesson,'work_kind'>){return ['consultation','therapy','consultation_therapy'].includes(l.work_kind||'');}
export function weeklyTherapyReports(lessons:Lesson[],reports:RoleReport[],week:string){
 const start=Date.parse(week+'T00:00:00+07:00'),end=start+7*86400000;
 return reports.flatMap(report=>{const lesson=lessons.find(l=>l.id===report.lesson_id);return lesson&&lesson.status!=='cancelled'&&['therapy','consultation_therapy'].includes(lesson.work_kind||'')&&Date.parse(lesson.starts_at)>=start&&Date.parse(lesson.starts_at)<end&&report.content?.trim()?[{lesson,report}]:[];}).sort((a,b)=>Date.parse(b.lesson.starts_at)-Date.parse(a.lesson.starts_at)||a.lesson.id.localeCompare(b.lesson.id)||(a.report.employee_id||'').localeCompare(b.report.employee_id||''));
}
export function reportTimeRange(start:string,end:string){const time=(s:string)=>new Intl.DateTimeFormat('vi-VN',{timeZone:'Asia/Ho_Chi_Minh',hour:'2-digit',minute:'2-digit'}).format(new Date(s)).replace(/:00$/,'').replace(/^0/,'');return `${time(start)}-${time(end)}h`;}
