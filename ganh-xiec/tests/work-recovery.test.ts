import {test} from 'node:test';
import assert from 'node:assert/strict';
import {updateWork} from '../lib/gx/work-recovery.ts';
import {watchVisible} from '../lib/gx/visible-refresh.ts';
const change={p_id:'test',p_version:2,p_action:'complete',p_content:''};
function mock(row:unknown,ids:string[]=[],status=504){
 const calls:string[]=[];
 const client={rpc:async(name:string)=>{
  calls.push(name);
  if(name==='update_my_work')return {status,error:{code:'PT409'}};
  return {data:name==='work_detail'?row:ids};
 }} as unknown as Parameters<typeof updateWork>[0];
 return {client,calls};
}
test('lost completion response verifies once without a second write',async()=>{
 const {client,calls}=mock({version:3,status:'completed'});
 await updateWork(client,change);
 assert.deepEqual(calls,['update_my_work','work_detail']);
 await assert.rejects(updateWork(mock({version:4,status:'completed'}).client,change));
});
test('completion checks the correct participant even without a version change',async()=>{
 await updateWork(mock({version:2},['a']).client,change,'a');
 await assert.rejects(updateWork(mock({version:2},['b']).client,change,'a'));
});
test('draft must match and conflicts never replay',async()=>{
 const draft={...change,p_action:'draft',p_content:'text'};
 const row={version:3,report_content:'text',report_status:'draft'};
 await updateWork(mock(row).client,draft);
 await assert.rejects(updateWork(mock({...row,report_content:'other'}).client,draft));
 const {client,calls}=mock(row,[],409);
 await assert.rejects(updateWork(client,draft),{code:'PT409'});
 assert.equal(calls.length,1);
});
test('hidden tabs skip polling and overlapping focus events coalesce',async()=>{
 const doc=Object.assign(new EventTarget(),{hidden:true});
 Object.assign(globalThis,{window:new EventTarget(),document:doc});
 let count=0;
 const stop=watchVisible(async()=>{count++;});
 try{
  assert.equal(count,0);
  doc.hidden=false;
  doc.dispatchEvent(new Event('visibilitychange'));
  window.dispatchEvent(new Event('focus'));
  assert.equal(count,1);
 }finally{stop();Reflect.deleteProperty(globalThis,'window');Reflect.deleteProperty(globalThis,'document');}
});
