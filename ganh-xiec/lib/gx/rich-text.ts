export type RichRun={text:string;bold?:boolean;italic?:boolean;underline?:boolean;href?:string};
export type RichDocument={version:1;paragraphs:RichRun[][]};
export type RichFormats=Record<string,RichDocument>;
export function safeLink(value:string){return /^(https?:\/\/[^\s]+|mailto:[^\s]+)$/i.test(value)&&!/[\u0000-\u001f\u007f]/.test(value);}
export function richPlain(doc:RichDocument){return doc.paragraphs.map(p=>p.map(r=>r.text).join('')).join('\n');}
export function plainDocument(text:string):RichDocument{return {version:1,paragraphs:text.split('\n').map(text=>[{text}])};}
export function validDocument(doc:unknown,text:string):doc is RichDocument {
 if(!doc||typeof doc!=='object')return false;
 const d=doc as RichDocument;
 return Object.keys(d).every(k=>['version','paragraphs'].includes(k))&&d.version===1&&Array.isArray(d.paragraphs)&&d.paragraphs.length>0&&d.paragraphs.every(p=>Array.isArray(p)&&p.every(r=>r&&typeof r.text==='string'&&Object.keys(r).every(k=>['text','bold','italic','underline','href'].includes(k))&&['bold','italic','underline'].every(k=>!(k in r)||typeof r[k as 'bold']==='boolean')&&(!('href' in r)||typeof r.href==='string'&&safeLink(r.href))))&&richPlain(d)===text;
}
