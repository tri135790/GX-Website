import type {SupabaseClient} from '@supabase/supabase-js';
import type {Lesson} from './types.ts';

export function sameJson(a:unknown,b:unknown):boolean {
 if(a===b)return true;
 if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false;
 return Object.keys(a).length===Object.keys(b).length&&Object.entries(a).every(([k,v])=>
  Object.hasOwn(b,k)&&sameJson(v,(b as Record<string,unknown>)[k]));
}

type Change={p_id:string;p_version:number;p_action:string;p_content:string;p_formats?:Lesson['formats']};
export async function updateWork(client:SupabaseClient,args:Change,participant?:string|null){
 const result=await client.rpc('update_my_work',args);
 if(!result.error)return;
 if(result.status!==0&&result.status!==408&&result.status<500)throw result.error;
 // A lost response does not imply rollback. Verify without replaying the write.
 try{
  const {data:row,error}=await client.rpc('work_detail',{p_id:args.p_id});
  if(!error&&row){
   if(args.p_action==='complete'&&participant){
    const check=await client.rpc('work_completion_status',{p_lesson:args.p_id});
    if(!check.error&&Array.isArray(check.data)&&check.data.includes(participant))return;
   }else if(row.version===args.p_version+1){
    if(args.p_action==='complete'&&row.status==='completed')return;
    if(args.p_action==='cancel'&&row.status==='cancelled'&&row.reason===args.p_content.trim())return;
    if(['draft','submit'].includes(args.p_action)&&row.report_status===(args.p_action==='submit'?'submitted':'draft')
      &&row.report_content===args.p_content&&sameJson(row.formats?.report_content,args.p_formats?.report_content))return;
   }
  }
 }catch{/* keep the draft if the verification read also failed */}
 throw Error('Chưa xác minh được kết quả lưu. Hãy kiểm tra lại trước khi gửi tiếp.');
}
