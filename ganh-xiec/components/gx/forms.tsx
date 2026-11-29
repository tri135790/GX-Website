'use client';
import { DateInput } from './date-input';
import { useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { Check, Mail, BookOpen } from 'lucide-react';
import type { Change } from '@/lib/gx/client';
import { statusNames, goalNames, type Data, type Table } from '@/lib/gx/types';
import { localDate, addDays, dateText } from '@/lib/gx/domain';
import { uid, change, Field } from './shared';
export { WorkForm as LessonForm } from './work-form';
export function RecordForm({ type, record, data, save, busy }: {
    type: string;
    record?: any;
    data: Data;
    save: (c: Change[], r?: Change[]) => Promise<void>;
    busy: boolean;
}) {
    const base = { id: uid(), version: 0 };
    const defaults: Record<string, any> = {teacher:{...base,name:'',short_name:'',phone:'',email:'',address:'',start_date:localDate(),employee_id:'',notes:'',active:true},teacher_goal:{...base,teacher_id:record?.teacher_id,title:'',status:'new'},teacher_weekly:{...base,teacher_id:record?.teacher_id,week_start:record?.week_start,progress:'',challenges:'',next_steps:'',goal_snapshot:[]}, employee: { ...base, short_name: '', name: '', email: '', phone: '', specialty: '', color: '#58a68b', active: true }, student: { ...base, name: '', birth_date: '', start_date: localDate(), notes: '', father_name:'',mother_name:'',contact_phone:'',contact_email:'',address:'',diagnosis:'',short_name:'',service_modes:['offline'], active: true }, parent: { ...base, name: '', email: '', phone: '', active: true }, goal: { ...base, student_id: record?.student_id, title: '', status: 'new' }, weekly: { ...base, student_id: record?.student_id, week_start: record?.week_start, progress: '', challenges: '', next_steps: '', goal_snapshot: data.goals.filter(g => g.student_id === record?.student_id).map(g => ({ id: g.id, title: g.title, status: g.status })) }, family: { ...base, student_id: record?.student_id, parent_id: '', relationship: 'Mẹ', is_primary: false }, account: record };
    const [f, setF] = useState({ ...defaults[type], ...record }), [primary, setPrimary] = useState(data.assignments.find(a => a.student_id === record?.id && a.responsibility === 'primary')?.employee_id || ''), [support, setSupport] = useState(data.assignments.filter(a => a.student_id === record?.id && a.responsibility === 'support').map(a => a.employee_id)), [localError, setLocalError] = useState('');
    const [newParent,setNewParent]=useState(false), [parentDraft,setParentDraft]=useState({id:uid(),version:0,name:'',email:'',phone:'',active:true});
    const set = (key: string, val: any) => setF({ ...f, [key]: val });
    const text = (key: string, label: string, inputType = 'text', required = false) => <Field label={label}>{inputType==='date'?<DateInput required={required} value={f[key]||''} onChange={e=>set(key,e.target.value)}/>:<input type={inputType} required={required} value={f[key] || ''} onChange={e => set(key, e.target.value)}/>}</Field>;
    const area = (key: string, label: string) => <Field label={label}><textarea rows={4} value={f[key] || ''} onChange={e => set(key, e.target.value)}/></Field>;
    const submit = async (e: React.FormEvent) => { e.preventDefault(); setLocalError(''); try {
        const tables: Record<string, Table> = { teacher:'teachers',teacher_goal:'teacher_goals',teacher_weekly:'teacher_weekly',employee: 'employees', student: 'students', parent: 'parents', goal: 'goals', weekly: 'weekly', family: 'families', account: 'profiles' };
        const changes = [change(tables[type], type==='employee'?{...f,short_name:(f.short_name||'').trim()}:f)], removed: Change[] = [];
        if(type==='family'&&newParent){
            if(!parentDraft.name.trim())throw Error('Nhập họ tên phụ huynh.');
            changes[0]=change('families',{...f,parent_id:parentDraft.id});
            changes.unshift(change('parents',{...parentDraft,name:parentDraft.name.trim()}));
        }
        if (type === 'student') {
            if(!f.service_modes?.length)throw Error('Chọn ít nhất một nhóm ONLINE hoặc OFFLINE.');
            if (f.active && !primary)
                throw Error('Chọn người phụ trách chính.');
            removed.push(...data.assignments.filter(a => a.student_id === f.id).map(a => change('assignments', a)));
            if (primary)
                changes.push(change('assignments', { id: uid(), version: 0, student_id: f.id, employee_id: primary, responsibility: 'primary' }));
        }
        if (type === 'family' && f.is_primary) {
            data.families.filter(x => x.student_id === f.student_id && x.is_primary && x.id !== f.id).forEach(x => changes.unshift(change('families', { ...x, is_primary: false })));
        }
        await save(changes, removed);
    }
    catch (e: any) {
        setLocalError(e.message);
    } };
    return <form className="form" onSubmit={submit}>{localError && <div className="error" role="alert">{localError}</div>}{['employee', 'student', 'parent','teacher'].includes(type) && <>{text('name', 'Họ và tên *', 'text', true)}{type !== 'student' && <div className="form-grid">{text('email', 'Email', 'email')}{text('phone', 'Điện thoại', 'tel')}</div>}{type === 'employee' && <div className="form-grid">{text('short_name','Viết tắt trên lịch')}{text('address','Địa chỉ')}{text('current_role','Vai trò hiện tại')}{area('notes','Kinh nghiệm làm việc')}</div>}{type==='teacher'&&<>{text('short_name','Viết tắt')}{text('address','Địa chỉ')}{text('start_date','Ngày bắt đầu tham gia *','date',true)}<Field label="Incharge *"><select required value={f.employee_id} onChange={e=>set('employee_id',e.target.value)}><option value="">Chọn nhân sự</option>{data.employees.filter(e=>e.active||e.id===f.employee_id).map(e=><option key={e.id} value={e.id}>{e.name}</option>)}</select></Field>{area('notes','Lưu ý')}</>}{type === 'student' && <>{text('father_name','Tên ba')}{text('mother_name','Tên mẹ')}{text('contact_phone','Số điện thoại','tel')}{text('contact_email','Email','email')}{text('address','Địa chỉ')}{area('diagnosis','Chẩn đoán')}{text('short_name','Viết tắt trên lịch')}<fieldset className="profile-group"><legend>Nhóm hồ sơ</legend>{['offline','online'].map(mode=><label className="checkbox" key={mode}><input type="checkbox" checked={(f.service_modes||['offline']).includes(mode)} onChange={e=>set('service_modes',e.target.checked?[...(f.service_modes||['offline']),mode]:(f.service_modes||['offline']).filter((m:string)=>m!==mode))}/>{mode.toUpperCase()}</label>)}</fieldset><div className="form-grid">{text('birth_date', 'Ngày sinh *', 'date', true)}{text('start_date', 'Ngày bắt đầu *', 'date', true)}</div><Field label="Incharge *"><select required={f.active} value={primary} onChange={e => { setPrimary(e.target.value); setSupport(support.filter(x => x !== e.target.value)); }}><option value="">Chọn giáo viên</option>{data.employees.filter(e => e.active).map(e => <option value={e.id} key={e.id}>{e.name}</option>)}</select></Field>{area('notes', 'Lưu ý để hỗ trợ con')}</>}{!['student','teacher'].includes(type)&&<label className="checkbox"><input type="checkbox" checked={f.active} onChange={e => set('active', e.target.checked)}/> Đang hoạt động</label>}</>}{['goal','teacher_goal'].includes(type) && <>{text('title', 'Mục tiêu *', 'text', true)}<Field label="Trạng thái"><select value={f.status} onChange={e => set('status', e.target.value)}>{Object.entries(goalNames).map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></Field></>}{['weekly','teacher_weekly'].includes(type) && <><div className="notice"><BookOpen size={18}/><span>Tuần {dateText(f.week_start)} – {dateText(addDays(f.week_start, 6))}. Kết quả mục tiêu được lưu riêng cho tuần này.</span></div>{f.goal_snapshot.map((g: any, i: number) => <Field label={g.title} key={g.id}><select value={g.status} onChange={e => set('goal_snapshot', f.goal_snapshot.map((x: any, j: number) => j === i ? { ...x, status: e.target.value } : x))}>{Object.entries(goalNames).map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></Field>)}{area('progress', 'Tiến bộ & kết quả')}{area('challenges', 'Khó khăn & điều chỉnh hỗ trợ')}{area('next_steps', 'Kế hoạch tuần tiếp theo')}</>}{type === 'family' && <>{!record?.id&&<label className="checkbox"><input type="checkbox" checked={newParent} onChange={e=>setNewParent(e.target.checked)}/>Tạo phụ huynh mới và liên kết</label>}{newParent?<><Field label="Họ tên phụ huynh *"><input required value={parentDraft.name} onChange={e=>setParentDraft({...parentDraft,name:e.target.value})}/></Field><Field label="Email"><input type="email" value={parentDraft.email} onChange={e=>setParentDraft({...parentDraft,email:e.target.value})}/></Field><Field label="Điện thoại"><input type="tel" value={parentDraft.phone} onChange={e=>setParentDraft({...parentDraft,phone:e.target.value})}/></Field></>:<Field label="Phụ huynh *"><select required value={f.parent_id} onChange={e => set('parent_id', e.target.value)}><option value="">Chọn phụ huynh đã tạo</option>{data.parents.filter(p => p.active||p.id===f.parent_id).map(p => <option key={p.id} value={p.id}>{p.name} · {p.email}</option>)}</select></Field>}{text('relationship', 'Quan hệ với học sinh *', 'text', true)}<label className="checkbox"><input type="checkbox" checked={f.is_primary} onChange={e => set('is_primary', e.target.checked)}/> Người liên hệ chính</label></>}{type === 'account' && <><p>{f.email}</p><RoleFields f={f} setF={setF} data={data}/><label className="checkbox"><input type="checkbox" checked={f.active} onChange={e => set('active', e.target.checked)}/> Cho phép truy cập</label><p className="muted">Không thể khóa hoặc hạ quyền admin hoạt động cuối cùng.</p></>}<div className="form-footer">{type==='employee'&&record?.id&&record.active&&<button type="button" className="btn danger" disabled={busy} onClick={()=>{if(confirm('Ẩn nhân sự và ngừng quyền truy cập? Lịch sử được giữ lại.'))save([change('employees',{...record,active:false})]).catch(e=>setLocalError(e.message));}}>Ẩn nhân sự</button>}{type === 'family' && record?.id && <button type="button" className="btn danger" disabled={busy} onClick={() => { if (confirm('Gỡ liên kết phụ huynh với học sinh?'))
        save([], [change('families', record)]).catch(e => setLocalError(e.message)); }}>Gỡ liên kết</button>}<button className="btn primary" disabled={busy}>{busy ? 'Đang lưu…' : 'Lưu thông tin'}<Check size={16}/></button></div></form>;
}
function RoleFields({ f, setF, data }: {
    f: any;
    setF: (v: any) => void;
    data: Data;
}) { return <><Field label="Vai trò"><select value={f.role} onChange={e => setF({ ...f, role: e.target.value, employee_id: null, parent_id: null })}><option value="employee">Nhân sự</option><option value="parents">Phụ huynh</option><option value="admin">Quản trị viên</option></select></Field>{f.role !== 'admin' && <Field label="Hồ sơ liên kết *"><select required value={f.role === 'employee' ? f.employee_id || '' : f.parent_id || ''} onChange={e => setF({ ...f, [f.role === 'employee' ? 'employee_id' : 'parent_id']: e.target.value })}><option value="">Chọn hồ sơ</option>{(f.role === 'employee' ? data.employees : data.parents).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>}</>; }
export function InviteForm({ record, data, client, onDone }: {
    record?: any;
    data: Data;
    client: SupabaseClient | null;
    onDone: () => Promise<void>;
}) { const [f, setF] = useState({ email: '', role: 'employee', employee_id: null, parent_id: null, ...record }), [error, setError] = useState(''), [busy, setBusy] = useState(false); const send = async (action: string) => { if (!client) {
    setError('Cần kết nối Supabase và cấu hình email trước khi gửi lời mời thật.');
    return;
} setBusy(true); setError(''); try {
    const { error: invokeError } = await client.functions.invoke('invitations', {
        body: { action, id: record?.id, email: f.email, role: f.role, employee_id: f.employee_id, parent_id: f.parent_id },
    });
    if (invokeError) {
        const details = await invokeError.context?.json?.().catch(() => null);
        throw Error(details?.error || details?.message || invokeError.message);
    }
    await onDone();
}
catch (e: any) {
    setError(e.message);
}
finally {
    setBusy(false);
} }; return <form className="form" onSubmit={e => { e.preventDefault(); send('invite'); }}>{error && <div className="error" role="alert">{error}</div>}<Field label="Email người nhận *"><input required type="email" value={f.email} onChange={e => setF({ ...f, email: e.target.value })}/></Field><RoleFields f={f} setF={setF} data={data}/><p className="muted">Lời mời có hiệu lực 7 ngày. Người nhận cần xác minh đúng email được mời. Gửi lại sẽ vô hiệu lời mời cũ.</p><div className="form-footer">{record?.status === 'pending' && <button className="btn danger" disabled={busy} type="button" onClick={() => send('revoke')}>Thu hồi</button>}<button className="btn primary" disabled={busy}><Mail size={16}/>{busy ? 'Đang xử lý…' : record ? 'Gửi lại lời mời' : 'Gửi lời mời'}</button></div></form>; }
