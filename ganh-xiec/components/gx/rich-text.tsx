import {useEffect,useRef,useState} from 'react';
import {plainDocument,richPlain,safeLink,validDocument,type RichDocument,type RichRun} from '@/lib/gx/rich-text';
export function RichText({text='',doc,empty=''}:{text?:string;doc?:RichDocument;empty?:string}){
 if(!text)return <p className="employee-note">{empty}</p>;
 const document=validDocument(doc,text)?doc:plainDocument(text);
 return <div className="rich-text">{document.paragraphs.map((p,i)=><p key={i}>{p.length?p.map((r,j)=>{let content:React.ReactNode=r.text;if(r.bold)content=<strong>{content}</strong>;if(r.italic)content=<em>{content}</em>;if(r.underline)content=<u>{content}</u>;return r.href&&safeLink(r.href)?<a key={j} href={r.href} target="_blank" rel="noopener noreferrer">{content}</a>:<span key={j}>{content}</span>;}):<br/>}</p>)}</div>;
}
function readEditor(root:HTMLElement):RichDocument {
 const paragraphs:RichRun[][]=[[]];
 function visit(node:Node,marks:Omit<RichRun,'text'>={}){
  if(node.nodeType===Node.TEXT_NODE){paragraphs.at(-1)!.push({text:node.textContent||'',...marks});return;}
  if(!(node instanceof HTMLElement))return;
  const tag=node.tagName;
  if(tag==='BR'){paragraphs.push([]);return;}
  const block=['DIV','P'].includes(tag);
  if(block&&paragraphs.at(-1)!.length)paragraphs.push([]);
  const next={...marks};if(['B','STRONG'].includes(tag)||node.style.fontWeight==='bold')next.bold=true;
  if(['I','EM'].includes(tag)||node.style.fontStyle==='italic')next.italic=true;
  if(tag==='U'||node.style.textDecoration.includes('underline'))next.underline=true;
  if(tag==='A'&&safeLink(node.getAttribute('href')||''))next.href=node.getAttribute('href')!;
  // Browsers insert a lone BR as the placeholder for an empty paragraph.
  if(!(block&&node.childNodes.length===1&&node.firstChild instanceof HTMLBRElement))node.childNodes.forEach(n=>visit(n,next));
  if(block&&node.nextSibling)paragraphs.push([]);
 }
 root.childNodes.forEach(n=>visit(n));return {version:1,paragraphs};
}
function writeEditor(root:HTMLElement,doc:RichDocument){
 root.replaceChildren();for(const paragraph of doc.paragraphs){const p=document.createElement('div');for(const run of paragraph){let node:Node=document.createTextNode(run.text);for(const [key,tag] of [['bold','strong'],['italic','em'],['underline','u']] as const){if(run[key]){const wrapper=document.createElement(tag);wrapper.append(node);node=wrapper;}}if(run.href&&safeLink(run.href)){const a=document.createElement('a');a.href=run.href;a.append(node);node=a;}p.append(node);}if(!p.hasChildNodes())p.append(document.createElement('br'));root.append(p);}
}
export function RichEditor({value,doc,onChange,disabled=false,maxLength=20000,label='Nội dung',required=false}:{value:string;doc?:RichDocument;onChange:(text:string,doc:RichDocument)=>void;disabled?:boolean;maxLength?:number;label?:string;required?:boolean}){
 const root=useRef<HTMLDivElement>(null),last=useRef(''),composing=useRef(false),selection=useRef<Range|null>(null);
 const [linkOpen,setLinkOpen]=useState(false),[url,setUrl]=useState(''),[error,setError]=useState('');
 useEffect(()=>{const signature=JSON.stringify([value,doc]);if(root.current&&signature!==last.current&&!composing.current){writeEditor(root.current,validDocument(doc,value)?doc:plainDocument(value));last.current=signature;}},[value,doc]);
 function changed(){if(!root.current||composing.current)return;const d=readEditor(root.current),text=richPlain(d);if(text.length>maxLength){setError(`Tối đa ${maxLength} ký tự.`);writeEditor(root.current,validDocument(doc,value)?doc:plainDocument(value));return;}setError('');last.current=JSON.stringify([text,d]);onChange(text,d);}
 function command(name:string,arg?:string){root.current?.focus();document.execCommand(name,false,arg);changed();}
 return <div className="rich-editor"><div className="rich-toolbar" role="toolbar" aria-label={`Định dạng ${label}`}>{[['bold','Bôi đậm','B'],['italic','In nghiêng','I'],['underline','Gạch chân','U'],['undo','Hoàn tác','↶'],['redo','Làm lại','↷']].map(([cmd,title,text])=><button type="button" key={cmd} title={title} aria-label={title} disabled={disabled} onMouseDown={e=>e.preventDefault()} onClick={()=>command(cmd)}>{text}</button>)}<button type="button" disabled={disabled} onMouseDown={e=>e.preventDefault()} onClick={()=>{const s=window.getSelection();if(!s?.rangeCount||s.isCollapsed||!root.current?.contains(s.anchorNode)){setError('Chọn đoạn chữ cần gắn liên kết.');return;}selection.current=s.getRangeAt(0).cloneRange();setUrl('');setError('');setLinkOpen(true);}}>Chèn liên kết</button><button type="button" disabled={disabled} onMouseDown={e=>e.preventDefault()} onClick={()=>command('unlink')}>Bỏ liên kết</button></div>
 {linkOpen&&<div className="row"><input aria-label="Địa chỉ liên kết" value={url} onChange={e=>setUrl(e.target.value)} placeholder="https://…"/><button type="button" disabled={disabled} onClick={()=>{if(!safeLink(url.trim())){setError('Dùng liên kết http, https hoặc mailto hợp lệ.');return;}root.current?.focus();const s=window.getSelection();if(selection.current){s?.removeAllRanges();s?.addRange(selection.current);}if(s?.isCollapsed){setError('Chọn đoạn chữ cần gắn liên kết.');return;}command('createLink',url.trim());setLinkOpen(false);}}>Áp dụng</button><button type="button" onClick={()=>setLinkOpen(false)}>Đóng</button></div>}
 <div ref={root} role="textbox" aria-label={label} aria-multiline="true" aria-required={required} aria-disabled={disabled} contentEditable={!disabled} suppressContentEditableWarning onInput={changed} onCompositionStart={()=>{composing.current=true;onChange(value,validDocument(doc,value)?doc:plainDocument(value));}} onCompositionEnd={()=>{composing.current=false;changed();}} onPaste={e=>{e.preventDefault();command('insertText',e.clipboardData.getData('text/plain'));}} onDrop={e=>e.preventDefault()} />{error&&<p className="error" role="alert">{error}</p>}</div>;
}
