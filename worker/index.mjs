import {estimateIntake} from './estimate-intake.mjs';
const reply=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex'}});
const ok=()=>reply({ok:true});
const unavailable=()=>reply({error:'unavailable'},503);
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
const ownOrigin=req=>req.headers.get('Origin')===new URL(req.url).origin;
const enable=env=>env.CHIPS_ENABLED==='yes'&&env.CHIPS_DB&&env.TURNSTILE_SITE_KEY&&env.TURNSTILE_SECRET&&env.ACCESS_AUD&&env.ACCESS_TEAM_DOMAIN&&env.ACCESS_EMAILS;
async function jsonBody(req){
 if(!req.headers.get('Content-Type')?.toLowerCase().startsWith('application/json'))throw Error();
 const reader=req.body?.getReader(); if(!reader)throw Error(); let size=0, chunks=[];
 while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>8192){await reader.cancel();throw Error();}chunks.push(value);}
 const bytes=new Uint8Array(size);let i=0;for(const c of chunks){bytes.set(c,i);i+=c.length;}return JSON.parse(new TextDecoder().decode(bytes));
}
const clean=(s,max)=>typeof s==='string'?s.trim().replace(/\s+/g,' ').slice(0,max):'';
export function validate(data){
 const name=clean(data?.name,100), raw=clean(data?.phone,30), digits=raw.replace(/\D/g,''), phone=digits.length===10?'+1'+digits:digits.length===11&&digits[0]==='1'?'+'+digits:'', street=clean(data?.street,160),city=clean(data?.city,80),zip=clean(data?.zip,5),notes=clean(data?.notes,500);
 if(!name||!phone||!street||!city||!/^9\d{4}$/.test(zip)||data?.consent!==true)return null;
 return {name,phone,street,city,zip,notes};
}
export async function geocode(item){
 try{
  const url=new URL('https://geocoding.geo.census.gov/geocoder/locations/onelineaddress');
  url.search=new URLSearchParams({address:item.street+', '+item.city+', CA '+item.zip,benchmark:'Public_AR_Current',format:'json'});
  const r=await fetch(url,{signal:AbortSignal.timeout(6000)});if(!r.ok)return [null,null];
  const matches=(await r.json()).result?.addressMatches||[];
  const m=matches.find(m=>m.addressComponents?.state==='CA'&&m.addressComponents?.zip===item.zip);
  const lat=m?.coordinates?.y,lon=m?.coordinates?.x;
  return Number.isFinite(lat)&&Number.isFinite(lon)&&lat>=32&&lat<=42&&lon>=-125&&lon<=-114?[lat,lon]:[null,null];
 }catch{return [null,null];}
}
async function challenge(data,req,env){
 if(typeof data?.token!=='string'||!data.token||data.token.length>2048)return false;
 try{
  const r=await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify',{method:'POST',body:new URLSearchParams({secret:env.TURNSTILE_SECRET,response:data.token}),signal:AbortSignal.timeout(5000)});
  const v=await r.json();return r.ok&&v.success===true&&v.action==='chip_waitlist'&&v.hostname===new URL(req.url).hostname;
 }catch{return false;}
}
async function insert(db,item){
 const [lat,lon]=await geocode(item);
 await db.prepare("INSERT INTO chip_requests (id,name,phone,street,city,zip,notes,latitude,longitude) VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(phone,street,city,zip) DO UPDATE SET name=excluded.name, notes=excluded.notes, status='active', latitude=COALESCE(excluded.latitude,chip_requests.latitude), longitude=COALESCE(excluded.longitude,chip_requests.longitude)").bind(crypto.randomUUID(),item.name,item.phone,item.street,item.city,item.zip,item.notes,lat,lon).run();
}
async function admin(req,env,path){
 if(!await authorize(req,env))return reply({error:'unauthorized'},401);
 if(!env.CHIPS_DB)return unavailable();
 const db=env.CHIPS_DB;
 if(req.method==='GET'&&path==='/api/chips/admin/list'){
  const {results}=await db.prepare("SELECT * FROM chip_requests ORDER BY CASE WHEN status='active' THEN 0 ELSE 1 END, created_at DESC").all();return reply({requests:results});
 }
 if(req.method!=='POST'||!ownOrigin(req))return reply({error:'forbidden'},403);
 let data;try{data=await jsonBody(req);}catch{return reply({error:'invalid'},400);}
 if(typeof data?.id!=='string'||!/^[a-f0-9-]{36}$/.test(data.id))return reply({error:'invalid'},400);
 const commands={
  delivered:"UPDATE chip_requests SET deliveries=deliveries+1,delivered_at=CURRENT_TIMESTAMP,status=CASE WHEN permanent=1 THEN 'active' ELSE 'delivered' END WHERE id=? AND status='active'",
  archive:"UPDATE chip_requests SET status='archived' WHERE id=? AND status='active'",
  reactivate:"UPDATE chip_requests SET status='active' WHERE id=? AND status!='active'",
  permanent:"UPDATE chip_requests SET permanent=1-permanent WHERE id=?",
  delete:"DELETE FROM chip_requests WHERE id=?"
 };
 if(data.action==='geocode'){
  const row=await db.prepare("SELECT street,city,zip FROM chip_requests WHERE id=?").bind(data.id).first();if(!row)return reply({error:'not found'},404);
  const [lat,lon]=await geocode(row);if(lat===null)return reply({error:'address not located'},422);
  await db.prepare("UPDATE chip_requests SET latitude=?,longitude=? WHERE id=?").bind(lat,lon,data.id).run();return ok();
 }
 if(data.action==='pin'){
  if(!Number.isFinite(data.latitude)||!Number.isFinite(data.longitude)||data.latitude<32||data.latitude>42||data.longitude< -125||data.longitude> -114)return reply({error:'invalid coordinates'},400);
  await db.prepare("UPDATE chip_requests SET latitude=?,longitude=? WHERE id=?").bind(data.latitude,data.longitude,data.id).run();return ok();
 }
 if(!Object.hasOwn(commands,data.action))return reply({error:'invalid action'},400);
 await db.prepare(commands[data.action]).bind(data.id).run(); return ok();
}
export default {async fetch(req,env){
 const path=new URL(req.url).pathname;
 if(env.ESTIMATE_TEST_MODE==='yes'&&(/^\/api\/chips(?:\/|$)/.test(path)||path.startsWith('/chip-admin')))return reply({error:'not found'},404);
 try{
  if(path==='/api/estimates'||path.startsWith('/api/estimates/'))return await estimateIntake(req,env);
  if(path.startsWith('/chip-admin')){
   if(!await authorize(req,env))return new Response('Private dashboard. Sign in through the configured Cloudflare Access application.',{status:401,headers:{'Cache-Control':'no-store','X-Robots-Tag':'noindex'}});
   const asset=await env.ASSETS.fetch(req);const response=new Response(asset.body,asset);response.headers.set('Cache-Control','no-store');response.headers.set('X-Robots-Tag','noindex');response.headers.set('Referrer-Policy','strict-origin-when-cross-origin');response.headers.set('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' https://tile.openstreetmap.org; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");return response;
  }
  if(path.startsWith('/api/chips/admin'))return await admin(req,env,path);
  if(path==='/api/chips/config'&&req.method==='GET')return enable(env)?reply({siteKey:env.TURNSTILE_SITE_KEY}):unavailable();
  if(path==='/api/chips/request'&&req.method==='POST'){
   if(!enable(env))return unavailable();if(!ownOrigin(req))return reply({error:'forbidden'},403);
   let data;try{data=await jsonBody(req);}catch{return reply({error:'invalid'},400);}
   const item=validate(data);if(!item)return reply({error:'invalid'},400);
   if(!await challenge(data,req,env))return reply({error:'verification failed'},403);
   await insert(env.CHIPS_DB,item); return ok();
  }
  if(path.startsWith('/api/chips'))return reply({error:'not found'},404);
  const asset=await env.ASSETS.fetch(req);
  if(env.ESTIMATE_TEST_MODE!=='yes')return asset;
  const h=new Headers(asset.headers);h.set('X-Robots-Tag','noindex, nofollow');h.set('Cache-Control','no-store');return new Response(asset.body,{status:asset.status,headers:h});
 }catch{return reply({error:'unavailable'},503);}
}};
