import {validate} from './index.mjs';

// Only the dedicated service entrypoint calls this function, never a public HTTP route.
export function normalizeRequest(input){
 if(!input||typeof input!=='object')throw Error('Invalid request');
 const limits={name:160,phone:60,email:160,address:300,service:120,availability:300,details:2000};
 const lead={};
 for(const [key,max] of Object.entries(limits)){
  const raw=input[key]??'';
  if(typeof raw!=='string'||raw.length>max)throw Error('Invalid request');
  lead[key]=raw.trim();
 }
 if(!lead.name||!lead.address||!lead.service||!/^[+\d().\s-]{7,60}$/.test(lead.phone)||lead.phone.replace(/\D/g,'').length<7||lead.phone.replace(/\D/g,'').length>15)throw Error('Invalid request');
 if(lead.email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(lead.email))throw Error('Invalid email');
 // Optional address parts are kept separately without changing the existing request fingerprint.
 const parts={};for(const [key,max] of Object.entries({streetAddress:180,city:80,zip:10})){const v=input[key]??'';if(typeof v!=='string'||v.length>max)throw Error('Invalid address');parts[key]=v.trim();}
 if((parts.city||parts.zip)&&(!parts.streetAddress||!parts.city||!/^\d{5}(-\d{4})?$/.test(parts.zip)))throw Error('Invalid address');
 return {...lead,...parts};
}
function localDate(now){
 const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
 const get=key=>parts.find(p=>p.type===key).value;
 return get('year')+'-'+get('month')+'-'+get('day');
}
async function intakeID(lead,date){
 // A retry of identical normalized content on the same local day cannot create another revision.
 const raw=JSON.stringify([date,...Object.entries(lead).filter(([key])=>!['streetAddress','city','zip'].includes(key)).map(([,s])=>s.replace(/\s+/g,' ').trim().toLowerCase())]);
 const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(raw)));
 bytes[6]=(bytes[6]&15)|80;bytes[8]=(bytes[8]&63)|128;
 const h=Array.from(bytes.slice(0,16),b=>b.toString(16).padStart(2,'0')).join('');
 return [h.slice(0,8),h.slice(8,12),h.slice(12,16),h.slice(16,20),h.slice(20)].join('-');
}
export async function saveWebsiteEstimate(db,input,now=new Date()){
 const lead=normalizeRequest(input),date=localDate(now),id=await intakeID(lead,date);
 const notes=['Website estimate request','Requested service: '+lead.service,'Preferred availability: '+(lead.availability||'Not specified'),'Project details: '+(lead.details||'Not provided')].join('\n');
 const doc=validate({kind:'estimate',name:lead.name,address:lead.address,streetAddress:lead.streetAddress,city:lead.city,zip:lead.zip,phone:lead.phone,email:lead.email,date,notes,status:'Draft',items:[]});
 const number='EST-'+date.slice(0,4)+'-'+id.slice(0,8).toUpperCase();
 await db.prepare('INSERT INTO office_versions (id,revision,kind,number,name,address,visit_date,payload) VALUES (?,1,?,?,?,?,?,?) ON CONFLICT(id,revision) DO NOTHING').bind(id,doc.kind,number,doc.name,doc.address,doc.visitDate,JSON.stringify(doc)).run();
 // Never return an estimate ID, customer record or other Office data to the public site.
 return {ok:true};
}
