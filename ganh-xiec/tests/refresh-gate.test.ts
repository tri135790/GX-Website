import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRefreshGate} from '../lib/gx/refresh-gate.ts';
test('independent drafts/gestures block refresh until the last release and coalesce jobs',async()=>{
 const gate=createRefreshGate();const generation=gate.generation;const a=gate.acquire(),b=gate.acquire();let calls=0;const job=()=>calls++;
 gate.defer(job);gate.defer(job);a();await Promise.resolve();assert.equal(calls,0);assert.equal(gate.blocked,true);assert.notEqual(gate.generation,generation);
 b();await Promise.resolve();assert.equal(calls,1);assert.equal(gate.blocked,false);b();assert.equal(calls,1);
});
test('unmounted readers remove their queued refresh',async()=>{const gate=createRefreshGate();const release=gate.acquire();let calls=0;const job=()=>calls++;gate.defer(job);gate.remove(job);release();await Promise.resolve();assert.equal(calls,0);});
