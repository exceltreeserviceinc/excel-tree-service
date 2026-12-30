import {addressParts,fullServiceAddress} from './public/address.js';
import {syncCalendar,readAppointmentCalendar,readAgenda,CalendarError} from './calendar.mjs';
import {makePDF} from './public/pdf.js';
const b64=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
const decode=s=>JSON.parse(new TextDecoder().decode(b64(s)));
let keyCache;
export async function authorize(req,env){
 try{
  const issuer=env.ACCESS_TEAM_DOMAIN, aud=env.ACCESS_AUD, emails=(env.ACCESS_EMAILS||'').toLowerCase().split(',').map(s=>s.trim()).filter(Boolean);
  if(!/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(issuer||'')||!aud||!emails.length) return false;
  const token=req.headers.get('Cf-Access-Jwt-Assertion')||''; if(token.length>16384)return false;
  const parts=token.split('.'); if(parts.length!==3)return false;
  const [h,p,s]=parts, header=decode(h), payload=decode(p), now=Date.now()/1000;
  if(header.alg!=='RS256'||!header.kid||payload.iss!==issuer||!Array.isArray(payload.aud)||!payload.aud.includes(aud)||!Number.isFinite(payload.exp)||payload.exp<=now||(payload.nbf!==undefined&&(!Number.isFinite(payload.nbf)||payload.nbf>now))||!emails.includes(String(payload.email||'').toLowerCase()))return false;
  let keys=keyCache?.issuer===issuer&&keyCache.until>Date.now()?keyCache.keys:null;
  if(!keys||!keys.some(k=>k.kid===header.kid)){
   const res=await fetch(issuer+'/cdn-cgi/access/certs',{signal:AbortSignal.timeout(5000)}); if(!res.ok)return false;
   keys=(await res.json()).keys; if(!Array.isArray(keys))return false; keyCache={issuer,keys,until:Date.now()+300000};
  }
  const jwk=keys.find(k=>k.kid===header.kid&&k.kty==='RSA'); if(!jwk)return false;
  const key=await crypto.subtle.importKey('jwk',jwk,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);
  return await crypto.subtle.verify('RSASSA-PKCS1-v1_5',key,b64(s),new TextEncoder().encode(h+'.'+p));
 }catch{return false;}
}
const headers={'Cache-Control':'no-store, private','X-Robots-Tag':'noindex, nofollow','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
const res=(body,status=200)=>Response.json(body,{status,headers});
const clean=(v,max=500)=>typeof v==='string'?v.trim().slice(0,max):'';
const date=v=>v===''||(/^\d{4}-\d{2}-\d{2}$/.test(v)&&!Number.isNaN(Date.parse(v)))?v:'';
const money=v=>Number.isSafeInteger(v)&&v>=0&&v<=1000000000;
export function validate(input){
 if(!input||!['estimate','invoice','report'].includes(input.kind))throw Error('Choose document type.');
 const kind=input.kind, name=clean(input.name,160),parts=addressParts(input),address=fullServiceAddress(parts);
 if(parts.streetAddress.length>300||parts.city.length>80||address.length>300||(parts.zip&&!/^[0-9]{5}(-[0-9]{4})?$/.test(parts.zip))||(parts.zip&&!parts.city))throw Error('Enter a valid service address, city and ZIP code.');
 if(!name||!parts.streetAddress||!address)throw Error('Customer and service address are required.');
 const doc={kind,name,address,...parts,phone:clean(input.phone,60),email:clean(input.email,160),date:date(clean(input.date,10)),visitDate:date(clean(input.visitDate,10)),completed:date(clean(input.completed,10)),schedule:date(clean(input.schedule,10)),time:clean(input.time,20),permission:clean(input.permission,100),utility:clean(input.utility,100),notes:clean(input.notes,4000),status:clean(input.status,30),related:clean(input.related,70),actual:null};
 if(!doc.date)throw Error('Document date required.');
 if(!['Draft','Pending','Accepted','Declined','Completed','Unpaid','Partial','Paid','Final'].includes(doc.status))throw Error('Invalid status.');
 if(input.actual!==null&&input.actual!==undefined){if(!money(input.actual))throw Error('Invalid actual charge.');doc.actual=input.actual;}
 if(kind==='estimate'){
  if(input.haulBrush!==undefined&&typeof input.haulBrush!=='boolean')throw Error('Invalid brush hauling selection.');
  doc.haulBrush=input.haulBrush===true;
  doc.visitTime=clean(input.visitTime,5);
  for(const [k,defaultValue] of [['visitDuration',30],['workDuration',120]]){
   const value=input[k]===undefined||input[k]===''?defaultValue:Number(input[k]);
   if(!Number.isInteger(value)||value<15||value>720||value%15!==0)throw Error('Invalid appointment duration.');
   doc[k]=value;
  }
 }
 if(kind!=='report'){
  if(!Array.isArray(input.items)||(input.items.length<1&&!(kind==='estimate'&&doc.status==='Draft'))||input.items.length>100)throw Error('Add between 1 and 100 services.');
  doc.items=input.items.map(i=>{const description=clean(i.description,3000);if(!description||!money(i.cents))throw Error('Enter a description and valid price for each item.');return {description,cents:i.cents};});
  doc.total=doc.items.reduce((sum,i)=>sum+i.cents,0);if(!money(doc.total))throw Error('Total exceeds limit.');
  doc.paid=kind==='invoice'?input.paid??0:0;if(!money(doc.paid)||doc.paid>doc.total)throw Error('Invalid payment amount.');
  doc.paymentDate=date(clean(input.paymentDate,10));
 } else {
  for(const key of ['project','species','treeId','dbh','height','canopy','health','recommendations','conclusion'])doc[key]=clean(input[key],4000);
  if(!Array.isArray(input.photos)||input.photos.length>4)throw Error('Up to 4 photos per report.');
  doc.photos=input.photos.map(p=>{if(typeof p.data!=='string'||p.data.length>240000||!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(p.data)||!Number.isInteger(p.width)||!Number.isInteger(p.height)||p.width<1||p.height<1||p.width>1600||p.height>1600)throw Error('Photo is invalid or too large.');return {data:p.data,width:p.width,height:p.height,caption:clean(p.caption,300)};});
 }
 return doc;
}
export function sameDocument(previousPayload,doc){
 try{return JSON.stringify(validate(JSON.parse(previousPayload)))===JSON.stringify(doc);}catch{return false;}
}
// Estimate dates are server-owned: a real new revision gets the current California date.
export function prepareDocumentForSave(doc,previousPayload=null,now=new Date()){
 if(previousPayload){
  if(doc.kind==='estimate')doc.date=JSON.parse(previousPayload).date;
  if(sameDocument(previousPayload,doc))return true;
 }
 if(doc.kind==='estimate'){
  const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
  const get=type=>parts.find(p=>p.type===type).value;
  doc.date=get('year')+'-'+get('month')+'-'+get('day');
 }
 return false;
}
async function body(req){
 if(!req.headers.get('Content-Type')?.startsWith('application/json'))throw Error('Invalid request type.');
 const reader=req.body?.getReader();if(!reader)throw Error('Missing request.');
 let chunks=[],n=0;while(true){const {value,done}=await reader.read();if(done)break;n+=value.length;if(n>1250000){await reader.cancel();throw Error('Document is too large.');}chunks.push(value);}
 let a=new Uint8Array(n),i=0;for(const x of chunks){a.set(x,i);i+=x.length;}return JSON.parse(new TextDecoder().decode(a));
}
// Store only last verified calendar state, separately from immutable document revisions.
const calendarStateSchema=`CREATE TABLE IF NOT EXISTS office_calendar_state (
 id TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('visit','work')),
 state TEXT NOT NULL CHECK(state IN ('scheduled','not_scheduled','cancelled')),
 start TEXT, checked_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(id,kind))`;
async function ensureCalendarState(db){await db.prepare(calendarStateSchema).run();}
async function rememberCalendar(db,id,kind,result){
 try{await ensureCalendarState(db);await db.prepare('INSERT INTO office_calendar_state(id,kind,state,start) VALUES(?,?,?,?) ON CONFLICT(id,kind) DO UPDATE SET state=excluded.state,start=excluded.start,checked_at=CURRENT_TIMESTAMP').bind(id,kind,result.state,result.start||null).run();}catch{/* A successful Google booking remains successful if the preview cache is unavailable. */}
}
const linkedInvoiceSQL="SELECT i.id FROM office_versions i WHERE i.kind='invoice' AND json_extract(i.payload,'$.related')=v.number AND i.revision=(SELECT MAX(revision) FROM office_versions WHERE id=i.id) ORDER BY i.created_at DESC LIMIT 1";
function row(r){return {...JSON.parse(r.payload),id:r.id,revision:r.revision,number:r.number,createdAt:r.created_at};}
export default {async fetch(req,env){
 if(!await authorize(req,env))return new Response('Private Excel Tree Service office. Sign in with an authorized account.',{status:401,headers});
 if(env.OFFICE_ENABLED!=='yes'||!env.OFFICE_DB)return new Response('Office app is being configured.',{status:503,headers});
 const u=new URL(req.url),p=u.pathname,db=env.OFFICE_DB;
 try{
  if(p==='/api/agenda'&&req.method==='GET'){
   try{
    const events=await readAgenda(env,u.searchParams.get('date')||'',u.searchParams.get('days')||'1');
    // Only return contact information for events that correspond to existing Office estimates.
    const ids=[...new Set(events.map(e=>e.docId).filter(Boolean))];
    const contacts=new Map();
    for(let i=0;i<ids.length;i+=80){
     const chunk=ids.slice(i,i+80);
     const {results}=await db.prepare("SELECT id,name,address,json_extract(payload,'$.phone') AS phone FROM office_versions v WHERE kind='estimate' AND id IN ("+chunk.map(()=>'?').join(',')+") AND revision=(SELECT MAX(revision) FROM office_versions WHERE id=v.id)").bind(...chunk).all();
     for(const c of results)contacts.set(c.id,c);
    }
    return res({events:events.map(e=>({...e,contact:contacts.get(e.docId)||null,docId:contacts.has(e.docId)?e.docId:null}))});
   }catch(e){return res({error:e instanceof CalendarError?e.message:'Could not load the agenda. Try again.'},e instanceof CalendarError?e.status:503);}
  }
  if(p==='/api/documents'&&req.method==='GET'){
   const q=clean(u.searchParams.get('q'),200).toLowerCase();
   await ensureCalendarState(db);
   const {results}=await db.prepare(`SELECT v.id,v.revision,v.kind,v.number,v.name,v.address,v.visit_date,v.created_at,json_extract(v.payload,'$.date') AS date,json_extract(v.payload,'$.status') AS status,json_extract(v.payload,'$.total') AS total,json_extract(v.payload,'$.actual') AS actual,json_extract(v.payload,'$.schedule') AS schedule,coalesce(json_array_length(v.payload,'$.items'),0) AS item_count,(SELECT state FROM office_calendar_state WHERE id=v.id AND kind='visit') AS visit_state,(SELECT start FROM office_calendar_state WHERE id=v.id AND kind='visit') AS visit_start,(SELECT state FROM office_calendar_state WHERE id=v.id AND kind='work') AS work_state,(SELECT start FROM office_calendar_state WHERE id=v.id AND kind='work') AS work_start,(${linkedInvoiceSQL}) AS invoice_id FROM office_versions v WHERE v.revision=(SELECT MAX(revision) FROM office_versions WHERE id=v.id) AND (?='' OR instr(lower(v.name||' '||v.address||' '||v.number||' '||coalesce(json_extract(v.payload,'$.phone'),'')||' '||coalesce(json_extract(v.payload,'$.email'),'')),?)>0) ORDER BY v.created_at DESC LIMIT 300`).bind(q,q).all();return res({documents:results});
  }
  const pdfMatch=p.match(/^\/api\/documents\/([a-f0-9-]{36})\/revisions\/([1-9][0-9]{0,14})\/pdf$/);
  if(pdfMatch&&['GET','HEAD'].includes(req.method)){
   const record=await db.prepare('SELECT * FROM office_versions WHERE id=? AND revision=?').bind(pdfMatch[1],Number(pdfMatch[2])).first();
   if(!record)return res({error:'Document revision not found'},404);
   const doc=row(record);if(doc.kind==='estimate'&&!doc.items?.length)return res({error:'Add services before creating a PDF.'},400);const bytes=makePDF(doc);
   const filename=String(doc.number).replace(/[^A-Za-z0-9_-]/g,'_')+'-rev'+doc.revision+'.pdf';
   const disposition=u.searchParams.get('download')==='1'?'attachment':'inline';
   return new Response(req.method==='HEAD'?null:bytes,{headers:{...headers,'Content-Type':'application/pdf','Content-Disposition':disposition+'; filename="'+filename+'"','Content-Length':String(bytes.length),'X-Frame-Options':'DENY'}});
  }
  const calendarMatch=p.match(/^\/api\/documents\/([a-f0-9-]{36})\/calendar$/);
  if(calendarMatch&&req.method==='GET'){
   const record=await db.prepare('SELECT * FROM office_versions WHERE id=? ORDER BY revision DESC LIMIT 1').bind(calendarMatch[1]).first();
   if(!record)return res({error:'Not found'},404);
   const kind=u.searchParams.get('kind')||'visit';
   try{const result=await readAppointmentCalendar(env,row(record),kind);await rememberCalendar(db,record.id,kind,result);return res(result);}catch(e){return res({error:e instanceof CalendarError?e.message:'Could not check Google Calendar.'},e instanceof CalendarError?e.status:503);}
  }
  if(calendarMatch&&req.method==='POST'){
   if(req.headers.get('Origin')!==u.origin)return res({error:'Forbidden'},403);
   let data;try{data=await body(req);}catch{return res({error:'Invalid appointment request.'},400);}
   const record=await db.prepare('SELECT * FROM office_versions WHERE id=? ORDER BY revision DESC LIMIT 1').bind(calendarMatch[1]).first();
   if(!record)return res({error:'Not found'},404);
   if(record.revision!==data.revision)return res({error:'Record changed. Reopen its latest revision.'},409);
   try{const result=await syncCalendar(env,row(record),data.kind);await rememberCalendar(db,record.id,data.kind,{state:'scheduled',start:result.start});return res(result);}catch(e){return res({error:e instanceof CalendarError?e.message:'Could not connect to Google Calendar. Try again.'},e instanceof CalendarError?e.status:503);}
  }
  const match=p.match(/^\/api\/documents\/([a-f0-9-]{36})$/);
  if(match&&req.method==='GET'){
   const {results}=await db.prepare('SELECT * FROM office_versions WHERE id=? ORDER BY revision DESC').bind(match[1]).all();if(!results.length)return res({error:'Not found'},404);const linked=results[0].kind==='estimate'?await db.prepare('SELECT ('+linkedInvoiceSQL+') AS id FROM office_versions v WHERE v.id=? AND v.revision=?').bind(results[0].id,results[0].revision).first():null;return res({versions:results.map(row),invoiceId:linked?.id||null});
  }
  if(p==='/api/documents'&&req.method==='POST'){
   if(req.headers.get('Origin')!==u.origin)return res({error:'Forbidden'},403);
   let data,doc;try{data=await body(req);doc=validate(data);}catch(e){return res({error:e.message},400);}
   let id,number,revision;
   if(data.id){
    if(!/^[a-f0-9-]{36}$/.test(data.id))return res({error:'Invalid record'},400);
    const prev=await db.prepare('SELECT * FROM office_versions WHERE id=? ORDER BY revision DESC LIMIT 1').bind(data.id).first();
    if(!prev)return res({error:'Not found'},404);if(prev.revision!==data.revision||prev.kind!==doc.kind)return res({error:'Record changed. Reopen its latest revision.'},409);
    if(prepareDocumentForSave(doc,prev.payload))return res({document:row(prev),unchanged:true});
    id=data.id;number=prev.number;revision=prev.revision+1;
   }else{prepareDocumentForSave(doc);id=crypto.randomUUID();number=({estimate:'EST',invoice:'INV',report:'ARB'})[doc.kind]+'-'+doc.date.slice(0,4)+'-'+id.slice(0,8).toUpperCase();revision=1;}
   try{await db.prepare('INSERT INTO office_versions (id,revision,kind,number,name,address,visit_date,payload) VALUES (?,?,?,?,?,?,?,?)').bind(id,revision,doc.kind,number,doc.name,doc.address,doc.visitDate,JSON.stringify(doc)).run();}catch(e){if(/UNIQUE|constraint/i.test(String(e)))return res({error:'Record changed. Reopen its latest revision.'},409);throw e;}
   return res({document:{...doc,id,number,revision}},201);
  }
  if(p.startsWith('/api/'))return res({error:'Not found'},404);
  if(!['GET','HEAD'].includes(req.method))return res({error:'Forbidden'},403);
  const a=await env.ASSETS.fetch(req),h=new Headers(a.headers);for(const [k,v] of Object.entries(headers))h.set(k,v);
  h.set('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
  return new Response(a.body,{status:a.status,headers:h});
 }catch{return res({error:'Office service unavailable. Try again.'},503);}
}};

