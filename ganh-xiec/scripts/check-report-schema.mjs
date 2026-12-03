import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
// Deployment preflight: never publish a frontend whose canonical report RPCs are missing.
export async function checkReportSchema(url,key,fetcher=fetch){
 if(!url||!key)throw Error('Missing Supabase deployment configuration.');
 const response=await fetcher(`${url.replace(/\/$/,'')}/rest/v1/rpc/report_schema_version`,{
  method:'POST',headers:{apikey:key,'Content-Type':'application/json'},body:'{}',signal:AbortSignal.timeout(15000),
 });
 if(!response.ok)throw Error('Apply migration 019_weekly_notes_and_leave_conflicts.sql before deploying this frontend.');
 const version=await response.json();
 if(typeof version!=='number'||version<19)throw Error('The report database schema must be version 19 or newer.');
 return version;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 try{console.log(`Report schema ready: ${await checkReportSchema(process.env.VITE_SUPABASE_URL,process.env.VITE_SUPABASE_PUBLISHABLE_KEY)}`);}
 catch(error){console.error(error.message);process.exitCode=1;}
}
