const response=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex'}});
const unavailable=()=>response({error:'Online estimate requests are temporarily unavailable. Please call or text Rafael.'},503);
const officeUnavailable=env=>env.ESTIMATE_TEST_MODE==='yes'?response({error:'Test Office could not save the estimate (Office connection).'},503):unavailable();
const enabled=env=>env.ESTIMATE_INTAKE_ENABLED==='yes'&&env.ESTIMATE_OFFICE&&env.ESTIMATE_TURNSTILE_SITE_KEY&&env.ESTIMATE_TURNSTILE_SECRET;
async function readBody(req){
 if(!req.headers.get('Content-Type')?.toLowerCase().startsWith('application/json'))throw Error();
 const reader=req.body?.getReader();if(!reader)throw Error();
 const chunks=[];let n=0;
 while(true){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>16000){await reader.cancel();throw Error();}chunks.push(value);}
 const all=new Uint8Array(n);let i=0;for(const c of chunks){all.set(c,i);i+=c.length;}
 return JSON.parse(new TextDecoder().decode(all));
}
export async function estimateIntake(req,env){
 const url=new URL(req.url);
 if(url.pathname==='/api/estimates/config'&&req.method==='GET'){
  return enabled(env)?response({siteKey:env.ESTIMATE_TURNSTILE_SITE_KEY,test:env.ESTIMATE_TEST_MODE==='yes'}):unavailable();
 }
 if(url.pathname!=='/api/estimates/request'||req.method!=='POST')return response({error:'Not found'},404);
 if(!enabled(env))return unavailable();
 if(req.headers.get('Origin')!==url.origin)return response({error:'Invalid origin'},403);
 let data;try{data=await readBody(req);}catch{return response({error:'Invalid request'},400);}
 if(!data||typeof data.token!=='string'||!data.token||data.token.length>2048)return response({error:'Complete the verification and try again.'},400);
 const lead={};
 for(const [key,max] of Object.entries({name:160,phone:60,email:160,address:180,city:80,zip:10,service:120,availability:300,details:2000})){
  const v=data[key]??'';if(typeof v!=='string'||v.length>max)return response({error:'Please check your contact details.'},400);lead[key]=v.trim();
 }
 if(!lead.name||!lead.address||!lead.city||!/^[0-9]{5}(-[0-9]{4})?$/.test(lead.zip)||!lead.service||!/^[+\d().\s-]{7,60}$/.test(lead.phone)||lead.phone.replace(/\D/g,'').length<7||lead.phone.replace(/\D/g,'').length>15||(lead.email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(lead.email)))return response({error:'Please check your contact details.'},400);
 let v;
 try{
  const check=await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify',{method:'POST',body:new URLSearchParams({secret:env.ESTIMATE_TURNSTILE_SECRET,response:data.token}),signal:AbortSignal.timeout(5000)});
  v=await check.json();
  if(!check.ok||v.success!==true||v.action!=='estimate_request'||v.hostname!==url.hostname)return response({error:'Verification failed. Please try again.'},403);
 }catch{return env.ESTIMATE_TEST_MODE==='yes'?response({error:'Test verification service could not be reached (verification connection).'},503):unavailable();}
 try{
  const {city,zip,...officeLead}=lead;
  officeLead.streetAddress=lead.address;officeLead.city=city;officeLead.zip=zip;
  // Preserve the existing Office address format for drafts, calendars, search and PDFs.
  officeLead.address=lead.address+", "+city+", CA "+zip;
  const result=await env.ESTIMATE_OFFICE.submit(officeLead);
  return result?.ok===true?response({ok:true}):officeUnavailable(env);
 }catch{return officeUnavailable(env);}
}
