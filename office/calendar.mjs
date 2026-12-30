const zone='America/Los_Angeles', encoder=new TextEncoder(), tokenURL='https://oauth2.googleapis.com/token';
const fmt=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
export class CalendarError extends Error{constructor(message,status=400){super(message);this.status=status;}}
const b64url=a=>btoa(String.fromCharCode(...a)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
export function localStart(date,time){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!/^\d{2}:\d{2}$/.test(time))throw new CalendarError('Choose a date and start time.');
 const matches=[7,8].map(offset=>new Date(Date.parse(date+'T'+time+':00Z')+offset*3600000)).filter(d=>{
  if(!Number.isFinite(d.getTime()))return false;
  const p=Object.fromEntries(fmt.formatToParts(d).map(x=>[x.type,x.value]));
  return p.year+'-'+p.month+'-'+p.day===date&&p.hour+':'+p.minute===time;
 });
 if(matches.length!==1)throw new CalendarError('Choose a valid, unambiguous Pacific Time.');
 return matches[0];
}
async function token(env,fetcher){
 const oauthNames=['GOOGLE_OAUTH_CLIENT_ID','GOOGLE_OAUTH_CLIENT_SECRET','GOOGLE_OAUTH_REFRESH_TOKEN'];
 if(oauthNames.some(name=>env[name]!==undefined)){
  const [client_id,client_secret,refresh_token]=oauthNames.map(name=>String(env[name]||'').trim());
  if(!client_id||!client_secret||!refresh_token)throw new CalendarError('Calendar OAuth setup is incomplete. Configure all three OAuth credentials.',503);
  let r,data;
  try{
   r=await fetcher(tokenURL,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'refresh_token',client_id,client_secret,refresh_token}),signal:AbortSignal.timeout(10000)});
   data=await r.json();
  }catch{throw new CalendarError('Google Calendar OAuth sign-in could not be completed. Try again.',503);}
  if(!r.ok||typeof data?.access_token!=='string'||!data.access_token){
   const known=['invalid_grant','invalid_client','unauthorized_client','invalid_request','unsupported_grant_type','invalid_scope','access_denied','admin_policy_enforced','temporarily_unavailable','server_error','deleted_client'];
   const reason=known.includes(data?.error)?data.error:'unrecognized_response';
   const advice=reason==='invalid_grant'?'Authorization expired, was revoked, or belongs to another OAuth client. Reconnect the business Google account.':reason==='invalid_client'||reason==='deleted_client'?'Check that the client ID and secret belong to the same active OAuth client.':reason==='unauthorized_client'?'Check that the refresh token was issued using your own OAuth client, not the default Playground client.':reason==='invalid_request'?'Check that all three credentials contain only their full values, without labels or quotes.':'Check the connection settings.';
   throw new CalendarError('Google Calendar OAuth sign-in failed (HTTP '+r.status+', '+reason+'). '+advice,503);
  }
  return {access:data.access_token,oauth:true};
 }

 let key,account,assertion;
 try{
  account=JSON.parse(env.GOOGLE_SERVICE_ACCOUNT_JSON);
  if(account.type!=='service_account'||!account.client_email||!account.private_key||!env.GOOGLE_CALENDAR_ID)throw Error();
  const bytes=Uint8Array.from(atob(account.private_key.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g,'')),x=>x.charCodeAt(0));
  key=await crypto.subtle.importKey('pkcs8',bytes,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['sign']);
  const iat=Math.floor(Date.now()/1000);
  const header={alg:'RS256',typ:'JWT',kid:account.private_key_id};
  const claims={iss:account.client_email,scope:'https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.calendarlist',aud:tokenURL,iat,exp:iat+3600};
  const unsigned=[header,claims].map(x=>b64url(encoder.encode(JSON.stringify(x)))).join('.');
  assertion=unsigned+'.'+b64url(new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key,encoder.encode(unsigned))));
 }catch{throw new CalendarError('Calendar credentials are not configured correctly.',503);}
 const r=await fetcher(tokenURL,{method:'POST',body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion}),signal:AbortSignal.timeout(10000)});
 if(!r.ok)throw new CalendarError('Google Calendar sign-in failed. Check the service account key.',503);
 const data=await r.json();if(!data.access_token)throw new CalendarError('Google Calendar sign-in failed.',503);return {access:data.access_token,serviceEmail:account.client_email};
}
const appointmentId=async(doc,kind)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(doc.id+':'+kind))),x=>x.toString(16).padStart(2,'0')).join('');
function sharedCalendarId(env){
 const id=String(env.GOOGLE_CALENDAR_ID||'').trim();
 if(!/^[^\s@]+@group\.calendar\.google\.com$/.test(id))throw new CalendarError('Calendar connection is not configured.',503);
 return id;
}
// Read the actual event, rather than treating a saved draft date as a booking.
export async function readAppointmentCalendar(env,doc,kind,fetcher=fetch){
 if(doc.kind!=='estimate'||!['visit','work'].includes(kind))throw new CalendarError('Choose an estimate.');
 const calendarId=sharedCalendarId(env),id=await appointmentId(doc,kind),{access}=await token(env,fetcher);
 const r=await fetcher('https://www.googleapis.com/calendar/v3/calendars/'+encodeURIComponent(calendarId)+'/events/'+id,{headers:{Authorization:'Bearer '+access},signal:AbortSignal.timeout(10000)});
 if(r.status===404)return {state:'not_scheduled'};
 if(r.status===410)return {state:'cancelled'};
 if(!r.ok)throw new CalendarError('Could not check the calendar appointment.',503);
 const event=await r.json();
 if(event.status==='cancelled'){
  const owner=event.extendedProperties?.private;
  if(event.recurringEventId||event.recurrence?.length||(owner?.excelDocument&&owner.excelDocument!==doc.id)||(owner?.excelAppointment&&owner.excelAppointment!==kind))throw new CalendarError('Calendar appointment ownership could not be verified.',409);
  return {state:'cancelled'};
 }
 if(event.extendedProperties?.private?.excelDocument!==doc.id||event.extendedProperties?.private?.excelAppointment!==kind)throw new CalendarError('Calendar appointment ownership could not be verified.',409);
 const start=event.start?.dateTime,end=event.end?.dateTime;
 if(!start||!end||!Number.isFinite(Date.parse(start))||!Number.isFinite(Date.parse(end))||Date.parse(end)<=Date.parse(start))throw new CalendarError('Could not read the calendar appointment time.',503);
 return {state:'scheduled',start,end};
}
export const readVisitCalendar=(env,doc,fetcher=fetch)=>readAppointmentCalendar(env,doc,'visit',fetcher);
export async function syncCalendar(env,doc,kind,fetcher=fetch){
 if(doc.kind!=='estimate'||!['visit','work'].includes(kind))throw new CalendarError('Choose an estimate appointment or work appointment.');
 const visit=kind==='visit',duration=visit?doc.visitDuration:doc.workDuration;
 if(!Number.isInteger(duration)||duration<15||duration>720||duration%15!==0)throw new CalendarError('Choose a duration from 15 minutes to 12 hours.');
 const start=localStart(visit?doc.visitDate:doc.schedule,visit?doc.visitTime:doc.time),end=new Date(start.getTime()+duration*60000);
 const id=await appointmentId(doc,kind);
 const calendarId=String(env.GOOGLE_CALENDAR_ID||'').trim();
 if(!/^[^\s@]+@group\.calendar\.google\.com$/.test(calendarId))throw new CalendarError('GOOGLE_CALENDAR_ID must be the complete shared calendar ID ending in @group.calendar.google.com, not a URL.',503);
 const {access,serviceEmail,oauth}=await token(env,fetcher),base='https://www.googleapis.com/calendar/v3/calendars/'+encodeURIComponent(calendarId)+'/events';
 const call=(suffix='',method='GET',data)=>fetcher(base+suffix,{method,headers:{Authorization:'Bearer '+access,...(data?{'Content-Type':'application/json'}:{})},...(data?{body:JSON.stringify(data)}:{}),signal:AbortSignal.timeout(10000)});
 const fail=async(r,stage)=>{
  let reasons=[];
  try{
   const d=await r.json(),error=d?.error;
   reasons=[...(Array.isArray(error?.errors)?error.errors.map(e=>e.reason):[]),...(Array.isArray(error?.details)?error.details.map(e=>e.reason):[])];
  }catch{}
  const known=['accessNotConfigured','SERVICE_DISABLED','insufficientPermissions','ACCESS_TOKEN_SCOPE_INSUFFICIENT','forbidden','notFound','authError','requiredAccessLevel','rateLimitExceeded','userRateLimitExceeded','quotaExceeded','dailyLimitExceeded','PERMISSION_DENIED','NOT_FOUND'];
  const reason=reasons.find(x=>known.includes(x));
  const advice=reasons.some(x=>['accessNotConfigured','SERVICE_DISABLED'].includes(x))?'Enable the Google Calendar API in the Google Cloud project.':r.status===404?(oauth?'Calendar not found or not accessible to the connected business Google account.':'Calendar not found or not shared with the service account.'):r.status===403?(oauth?'Check that the connected business Google account owns this calendar and granted permission to manage its events.':'Check that the service account can edit the calendar.'):r.status===401?'Google rejected the access token.':'Google Calendar could not complete the request.';
  const idHint=r.status===404?' Configured Calendar ID: '+calendarId+'.':'';
  const email=typeof serviceEmail==='string'&&/^[a-z0-9._-]+@[a-z0-9.-]+\.gserviceaccount\.com$/i.test(serviceEmail)?' Service account: '+serviceEmail+'.':'';
  throw new CalendarError('Calendar '+stage+' failed (Google HTTP '+r.status+(reason?', '+reason:'')+'). '+advice+([403,404].includes(r.status)?email:'')+idHint,503);
 };
 const query=new URLSearchParams({timeMin:start.toISOString(),timeMax:end.toISOString(),singleEvents:'true',showDeleted:'false',maxResults:'2500'});
 for(let page=0;page<5;page++){
  let r=await call('?'+query);
  if(!oauth&&page===0&&r.status===404){
   // Sharing no longer automatically adds a calendar to the service account's list.
   // Register only the configured calendar, and never change its access permissions.
   const registration=await fetcher('https://www.googleapis.com/calendar/v3/users/me/calendarList',{method:'POST',headers:{Authorization:'Bearer '+access,'Content-Type':'application/json'},body:JSON.stringify({id:calendarId}),signal:AbortSignal.timeout(10000)});
   if(!registration.ok&&registration.status!==409)await fail(registration,'registration');
   if(registration.ok){
    const entry=await registration.json();
    if(!['owner','writer'].includes(entry.accessRole))throw new CalendarError('Google Calendar is registered but the service account does not have edit permission.',503);
   }
   r=await call('?'+query);
  }
  if(!r.ok)await fail(r,'availability check');
  const data=await r.json();
  if((data.items||[]).some(e=>e.id!==id&&e.status!=='cancelled'&&e.transparency!=='transparent'))throw new CalendarError('This time overlaps another calendar appointment. Choose a different time.',409);
  if(!data.nextPageToken)break;if(page===4)throw new CalendarError('Unable to check all calendar appointments.',503);query.set('pageToken',data.nextPageToken);
 }
 const event={summary:(visit?'Estimate visit — ':'Tree work — ')+doc.name,location:doc.address,description:[doc.number,doc.phone?'Phone: '+doc.phone:''].filter(Boolean).join('\n'),start:{dateTime:start.toISOString(),timeZone:zone},end:{dateTime:end.toISOString(),timeZone:zone},colorId:visit?'9':'10',extendedProperties:{private:{excelDocument:doc.id,excelAppointment:kind}}};
 const existing=await call('/'+id);
 let response,rescheduled=false;
 if(existing.ok){
  const old=await existing.json();
  if(old.extendedProperties?.private?.excelDocument!==doc.id||old.extendedProperties?.private?.excelAppointment!==kind)throw new CalendarError('Calendar appointment ownership could not be verified.',409);
  // Undelete an Office-owned appointment by explicitly confirming it again.
  // Never restore an unrelated or unidentifiable event, even if cancelled.
  rescheduled=old.status==='cancelled'||Date.parse(old.start?.dateTime)!==start.getTime();
  response=await call('/'+id+'?sendUpdates=none','PATCH',{...event,status:'confirmed'});
 }else if(existing.status===404||existing.status===410){
  rescheduled=existing.status===410;
  response=await call('?sendUpdates=none','POST',{id,...event,status:'confirmed'});
 }
 else await fail(existing,'appointment lookup');
 if(response.status===409)throw new CalendarError('Calendar changed while saving. Try again.',409);
 if(!response.ok)await fail(response,existing.ok?'appointment update':'appointment creation');
 const saved=await response.json();
 if(saved.status==='cancelled'||Date.parse(saved.start?.dateTime)!==start.getTime()||Date.parse(saved.end?.dateTime)!==end.getTime()||saved.extendedProperties?.private?.excelDocument!==doc.id||saved.extendedProperties?.private?.excelAppointment!==kind)throw new CalendarError('Google Calendar did not confirm the requested appointment. Reopen the estimate to check the calendar.',503);
 return {start:start.toISOString(),end:end.toISOString(),rescheduled};
}


// Read-only agenda: use the real shared calendar, including manually added events.
export async function readAgenda(env,date,days=1,fetcher=fetch){
 if(!['1','7'].includes(String(days))||!/^\d{4}-\d{2}-\d{2}$/.test(date))throw new CalendarError('Choose a valid agenda date.');
 const start=localStart(date,'00:00'),next=new Date(date+'T00:00:00Z');
 next.setUTCDate(next.getUTCDate()+Number(days));
 const end=localStart(next.toISOString().slice(0,10),'00:00');
 const id=sharedCalendarId(env),{access}=await token(env,fetcher);
 const params=new URLSearchParams({timeMin:start.toISOString(),timeMax:end.toISOString(),singleEvents:'true',showDeleted:'false',orderBy:'startTime',maxResults:'250'});
 const events=[];
 for(let page=0;page<10;page++){
  const r=await fetcher('https://www.googleapis.com/calendar/v3/calendars/'+encodeURIComponent(id)+'/events?'+params,{headers:{Authorization:'Bearer '+access},signal:AbortSignal.timeout(10000)});
  if(!r.ok)throw new CalendarError('Could not load Google Calendar. Try again.',503);
  const data=await r.json();
  for(const e of data.items||[]){
   if(e.status==='cancelled')continue;
   const start=e.start?.dateTime||e.start?.date,end=e.end?.dateTime||e.end?.date;
   if(!start||!end||!Number.isFinite(Date.parse(start))||!Number.isFinite(Date.parse(end)))continue;
   const owner=e.extendedProperties?.private,kind=owner?.excelAppointment;
   const docId=typeof owner?.excelDocument==='string'&&/^[a-f0-9-]{36}$/.test(owner.excelDocument)&&['visit','work'].includes(kind)?owner.excelDocument:null;
   // Only link a document if the event ID also matches the Office ownership convention.
   const linked=docId&&e.id===await appointmentId({id:docId},kind);
   events.push({title:String(e.summary||'Busy').slice(0,300),location:String(e.location||'').slice(0,500),start,end,allDay:!e.start.dateTime,kind:linked?kind:null,docId:linked?docId:null});
  }
  if(!data.nextPageToken)return events;
  params.set('pageToken',data.nextPageToken);
 }
 throw new CalendarError('Too many events to show this agenda. Try a shorter date range.',503);
}
