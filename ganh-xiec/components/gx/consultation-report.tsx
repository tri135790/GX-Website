import {consultationFields} from '@/lib/gx/role-reports';
import type {RichFormats} from '@/lib/gx/rich-text';
import {RichText} from './rich-text';
export function ConsultationReportContent({report,reading=false}:{report:(Partial<Record<typeof consultationFields[number][0],string>>&{formats?:RichFormats})|null;reading?:boolean}){
 const fields=reading?consultationFields.filter(([key])=>report?.[key]?.trim()):consultationFields;
 return <div className={reading?'report-reading':''}>{fields.map(([key,label])=><section key={key}><h4>{label}</h4><RichText text={report?.[key]} doc={report?.formats?.[key]} empty="Chưa cập nhật"/></section>)}{!fields.length&&<p>Chưa có báo cáo.</p>}</div>;
}
