import {consultationFields} from '@/lib/gx/role-reports';
export function ConsultationReportContent({report}:{report:Partial<Record<typeof consultationFields[number][0],string>>|null}){
 return <>{consultationFields.map(([key,label])=><p className="employee-note" key={key}><strong>{label}: </strong>{report?.[key]||'Chưa cập nhật'}</p>)}</>;
}
