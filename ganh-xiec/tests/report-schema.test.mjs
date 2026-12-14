import {test} from 'node:test';
import assert from 'node:assert/strict';
import {checkReportSchema} from '../scripts/check-report-schema.mjs';
test('deployment requires the canonical report migration without exposing configuration',async()=>{
 await assert.rejects(()=>checkReportSchema('', ''),/configuration/);
 for(const result of [{ok:false,json:async()=>null},{ok:true,json:async()=>23},{ok:true,json:async()=>null}])await assert.rejects(()=>checkReportSchema('https://example.test','public-test-key',async()=>result),/migration 024/);
 assert.equal(await checkReportSchema('https://example.test/','public-test-key',async(url,options)=>{assert.equal(url,'https://example.test/rest/v1/rpc/report_schema_version');assert.equal(options.headers.apikey,'public-test-key');return {ok:true,json:async()=>24};}),24);
});
