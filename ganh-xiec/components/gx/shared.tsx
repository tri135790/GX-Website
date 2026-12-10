'use client';
import { useEffect, useRef, useId } from 'react';
import { X, Leaf } from 'lucide-react';
import type { Table } from '@/lib/gx/types';
import type { Change } from '@/lib/gx/client';
import { localDate, timeText } from '@/lib/gx/domain';
export const uid = () => crypto.randomUUID();
const initials = (s: string) => s.split(' ').slice(-2).map(x => x[0]).join('');
export const change = (table: Table, record: object) => ({ table, record } as Change);
export function Avatar({ name, color = '#3d8479', small = false }: {
    name: string;
    color?: string;
    small?: boolean;
}) { return <span className={'avatar ' + (small ? 'small' : '')} style={{ background: color + '19', color }}>{initials(name)}</span>; }
export function Tag({ children, tone = 'green' }: {
    children: React.ReactNode;
    tone?: string;
}) { return <span className={'tag ' + tone}>{children}</span>; }
export function Empty({ text = 'Chưa có dữ liệu', detail = 'Thêm thông tin để bắt đầu theo dõi.' }: {
    text?: string;
    detail?: string;
}) { return <div className="empty"><Leaf size={28}/><h3>{text}</h3><p>{detail}</p></div>; }
export function Field({ label, children }: {
    label: string;
    children: React.ReactNode;
}) { return <label className="field"><span>{label}</span>{children}</label>; }
export function Modal({ title, subtitle, close, children }: {
    title: string;
    subtitle?: string;
    close: () => void;
    children: React.ReactNode;
}) { const titleId = useId(); const subtitleId = useId(); const root = useRef<HTMLDivElement>(null); const backdropDown=useRef(false); const guardedClose=()=>{if(root.current?.querySelector('[data-saving="true"]'))return;if(root.current?.querySelector('[data-unsaved="true"]')&&!confirm('Bỏ các thay đổi chưa lưu?'))return;close();}; const closeRef = useRef(guardedClose); closeRef.current = guardedClose; useEffect(() => { const old = document.activeElement as HTMLElement; const previousOverflow = document.body.style.overflow; document.body.style.overflow = 'hidden'; root.current?.focus(); const handler = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.isComposing && e.keyCode!==229)
    closeRef.current(); if (e.key === 'Tab') {
    const nodes = root.current?.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),a[href],summary,[tabindex="0"],[contenteditable="true"]');
    if (!nodes?.length)
        return;
    const visible = Array.from(nodes).filter(n => n.getClientRects().length);
    if (!visible.length)
        return;
    const first = visible[0], last = visible[visible.length - 1];
    if (e.shiftKey && (document.activeElement === first || document.activeElement === root.current)) {
        e.preventDefault();
        last.focus();
    }
    else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
    }
} }; document.addEventListener('keydown', handler); return () => { document.removeEventListener('keydown', handler); document.body.style.overflow = previousOverflow; if (old?.isConnected) old.focus(); }; }, []); return <div className="overlay" onPointerDown={e=>{backdropDown.current=e.target===e.currentTarget;}} onClick={e => { if (backdropDown.current && e.target === e.currentTarget)
    guardedClose(); }}><div ref={root} tabIndex={-1} className="modal" role="dialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={subtitle ? subtitleId : undefined}><div className="modal-head"><div><h2 id={titleId}>{title}</h2>{subtitle && <p id={subtitleId}>{subtitle}</p>}</div><button className="icon-button" onClick={guardedClose} aria-label="Đóng"><X size={20}/></button></div><div className="modal-body">{children}</div></div></div>; }
export function Brand() { return <div className="brand"><img className="brand-logo" src={import.meta.env.BASE_URL+'logo.png'} alt="Gánh Xiếc – Bênh vực tự kỉ"/></div>; }
export function inputTime(s: string) { return localDate(s) + 'T' + timeText(s); }
