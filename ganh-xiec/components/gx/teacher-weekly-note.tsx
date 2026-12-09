import {RichText,RichEditor} from './rich-text';
import type {RichFormats} from '@/lib/gx/rich-text';
import {useCallback,useEffect,useRef,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {useUnsaved} from '@/lib/gx/use-unsaved';
import {refreshGate} from '@/lib/gx/refresh-gate';
import {Field,Modal} from './shared';

type Note={formats?:RichFormats;content:string;version:number;can_edit:boolean};
export function TeacherWeeklyNote({client,teacherId,week}:{client:SupabaseClient|null;teacherId:string;week:string}){
 const [note,setNote]=useState<Note|null>(null),[editing,setEditing]=useState(false),[error,setError]=useState('');
 const request=useRef(0);
 const load=useCallback(async()=>{
  if(!client)return;
  if(refreshGate.blocked){refreshGate.defer(load);return;}refreshGate.remove(load);const generation=refreshGate.generation,seq=++request.current;
  const {data,error:failure}=await client.rpc('teacher_weekly_note',{p_teacher:teacherId,p_week:week});
  if(seq!==request.current)return;
  if(refreshGate.blocked||generation!==refreshGate.generation){refreshGate.defer(load);if(!refreshGate.blocked)void load();return;}
  if(failure){setError(failure.message);return;}setNote(data);setError('');
 },[client,teacherId,week]);
 useEffect(()=>{void load();const refresh=()=>void load();window.addEventListener('gx-reports-changed',refresh);window.addEventListener('focus',refresh);return()=>{++request.current;refreshGate.remove(load);window.removeEventListener('gx-reports-changed',refresh);window.removeEventListener('focus',refresh);};},[load]);
 return <section className="panel panel-body"><h2>Lưu ý trong tuần</h2><RichText text={note?.content} doc={note?.formats?.content} empty="Chưa có lưu ý cho tuần này."/>{error&&<p className="error">{error} <button className="btn" onClick={()=>void load()}>Tải lại</button></p>}{note?.can_edit&&client&&<button className="btn" onClick={()=>setEditing(true)}>Cập nhật lưu ý</button>}{editing&&note&&client&&<NoteEditor client={client} teacherId={teacherId} week={week} note={note} close={()=>{setEditing(false);void load();}} done={load}/>}</section>;
}
function NoteEditor({client,teacherId,week,note,close,done}:{client:SupabaseClient;teacherId:string;week:string;note:Note;close:()=>void;done:()=>Promise<void>}){
 const [formats,setFormats]=useState<RichFormats>(note.formats||{});
 const [content,setContent]=useState(note.content),[busy,setBusy]=useState(false),[error,setError]=useState('');const unsaved=useUnsaved();
 return <Modal title="Lưu ý trong tuần" close={close}><form data-unsaved={unsaved.dirty} data-saving={busy} onSubmit={async e=>{e.preventDefault();setBusy(true);setError('');try{
  const {error:failure}=await client.rpc('save_teacher_weekly_note',{p_teacher:teacherId,p_week:week,p_version:note.version,p_content:content,p_formats:formats});if(failure)throw failure;
  unsaved.clear();await done();window.dispatchEvent(new Event('gx-reports-changed'));close();
 }catch(e){setError((e as Error).message);}finally{setBusy(false);}}}><Field label="Lưu ý trong tuần"><RichEditor label="Lưu ý trong tuần" disabled={busy} value={content} doc={formats.content} onChange={(text,doc)=>{unsaved.mark();setContent(text);setFormats({content:doc});}}/></Field>{error&&<p className="error">{error} Nội dung đang nhập được giữ nguyên.</p>}<button className="btn primary" disabled={busy}>Lưu lưu ý</button></form></Modal>;
}
