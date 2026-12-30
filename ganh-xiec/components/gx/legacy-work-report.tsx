import {updateWork} from '@/lib/gx/work-recovery';
import {RichEditor} from './rich-text';
import type {RichFormats} from '@/lib/gx/rich-text';
import {useUnsaved} from '@/lib/gx/use-unsaved';
import { useState,useRef } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Lesson } from '@/lib/gx/types';
import { Field } from './shared';

export function LegacyWorkReport({lesson,client,onDone}:{lesson:Lesson;client:SupabaseClient;onDone:()=>Promise<void>}) {
 const unsaved=useUnsaved();
 const [formats,setFormats]=useState<RichFormats>(lesson.formats||{});
 const [content,setContent]=useState(lesson.report_content||''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const writing=useRef(false);
 async function act(action:string){if(writing.current)return;writing.current=true;setBusy(true);setError('');try{
  await updateWork(client,{p_id:lesson.id,p_version:lesson.version,p_action:action,p_content:content,p_formats:formats.report_content?{report_content:formats.report_content}:{}});
  if(action==='draft'||action==='submit')unsaved.clear();await onDone();
 }catch(e:any){setError(e.message||'Không lưu được.');}finally{writing.current=false;setBusy(false);}
 }
 return <section data-unsaved={unsaved.dirty} data-saving={busy} className="repeat-box"><h3>Báo cáo công việc</h3>{error&&<p className="error" role="alert">{error}</p>}<p>{lesson.report_status==='submitted'?'Đã nộp báo cáo':'Chưa nộp báo cáo'}</p>
 <Field label="Nội dung báo cáo"><RichEditor label="Nội dung báo cáo" value={content} doc={formats.report_content} disabled={busy} onChange={(text,doc)=>{unsaved.mark();setContent(text);setFormats({...formats,report_content:doc});}}/></Field>
 <div className="row"><button disabled={busy} className="btn" onClick={()=>void act('draft')}>Lưu nháp</button><button disabled={busy||!content.trim()} className="btn primary" onClick={()=>void act('submit')}>Nộp báo cáo</button>{lesson.status==='scheduled'&&!lesson.primary_pending&&<button disabled={busy} className="btn" onClick={()=>{if(confirm('Xác nhận hoàn thành và cộng giờ làm cho bạn?'))void act('complete');}}>Xác nhận hoàn thành</button>}</div></section>;
}
