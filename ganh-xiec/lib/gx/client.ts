import { assertSavedParticipants } from './work-persistence';
import { allowsParticipants } from './domain';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { emptyData, type Data, type Table, type Base, type Lesson } from './types';
export type Change={table:Table;record:Base & Record<string,unknown>};
export function appUrl(): string {
  return new URL(import.meta.env.BASE_URL, window.location.origin).href;
}
export async function connect(): Promise<SupabaseClient | null> {
  const url = import.meta.env.VITE_SUPABASE_URL?.trim();
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();
  if (!url && !key && import.meta.env.DEV) return null;
  if (!url || !key) throw Error('Chưa cấu hình kết nối Supabase. Kiểm tra biến môi trường và build lại website.');
  if (!key.startsWith('sb_publishable_')) throw Error('Frontend cần Supabase publishable key (sb_publishable_).');
  return createClient(url, key);
}
export async function loadData(client:SupabaseClient):Promise<Data>{const result={...emptyData};await Promise.all((Object.keys(result) as Table[]).map(async table=>{const rows:unknown[]=[];for(let start=0;;start+=1000){const {data,error}=await client.from(table).select(table==='lessons'?'id,version,created_by,student_id,employee_id,starts_at,ends_at,mode,location,location_id,status,actual_minutes,series_id,work_kind,work_group,all_day,auto_recorded,support_employee_ids,primary_pending,report_status,teacher_ids,bm,participant_roles':'*').order('id').range(start,start+999);if(error)throw error;rows.push(...data);if(data.length<1000)break;}(result[table] as unknown[])=rows;}));return result;}
export async function persist(client:SupabaseClient,changes:Change[],removed:Change[]=[]){
 // Summary rows intentionally omit formatting. Preserve fields not edited in a series update.
 const formatting=changes.filter(c=>c.table==='lessons'&&c.record.version>0&&c.record.formats);
 const stored=new Map<string,Lesson['formats']>();
 for(let start=0;start<formatting.length;start+=100){const {data,error}=await client.from('lessons').select('id,formats').in('id',formatting.slice(start,start+100).map(c=>c.record.id));if(error)throw error;for(const row of data)stored.set(row.id,row.formats);}
 changes=changes.map(c=>stored.has(c.record.id)?{...c,record:{...c.record,formats:{...stored.get(c.record.id),...(c.record.formats as Lesson['formats'])}}}:c);
 const {error}=await client.rpc('save_bundle',{changes,removed});if(error)throw Error(error.code==='23P01'?'Giáo viên hoặc học sinh đã có lịch trùng giờ.':error.message);
const expected=changes.filter(c=>c.table==='lessons'&&allowsParticipants(c.record.work_kind as Lesson['work_kind'])).map(c=>c.record as unknown as Lesson);
for(let start=0;start<expected.length;start+=100){
 const batch=expected.slice(start,start+100);
 const {data,error:readError}=await client.from('lessons').select('*').in('id',batch.map(l=>l.id));
 if(readError)throw Error('Đã gửi lịch nhưng chưa xác minh được dữ liệu lưu. Tải lại để kiểm tra.');
 assertSavedParticipants(batch,data as Lesson[]);
}
}
