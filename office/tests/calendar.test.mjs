import assert from 'node:assert/strict';
import {localStart,syncCalendar} from '../calendar.mjs';
assert.equal(localStart('2027-01-04','08:00').toISOString(),'2027-01-04T16:00:00.000Z');
assert.equal(localStart('2027-07-04','08:00').toISOString(),'2027-07-04T15:00:00.000Z');
assert.throws(()=>localStart('2027-03-14','02:15'));
assert.throws(()=>localStart('2027-11-07','01:15'));
assert.throws(()=>localStart('2027-02-30','08:00'));
const keys=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
const key=Buffer.from(await crypto.subtle.exportKey('pkcs8',keys.privateKey)).toString('base64');
const env={GOOGLE_SERVICE_ACCOUNT_JSON:JSON.stringify({type:'service_account',client_email:'test@example.com',private_key:'-----BEGIN PRIVATE KEY-----\n'+key+'\n-----END PRIVATE KEY-----'}),GOOGLE_CALENDAR_ID:'test@group.calendar.google.com'};
let stored={},overlap=false;
const mock=async(url,opts)=>{
 if(url.includes('oauth2.googleapis.com')){
  const jwt=opts.body.get('assertion'),[h,p,s]=jwt.split('.');
  assert(await crypto.subtle.verify('RSASSA-PKCS1-v1_5',keys.publicKey,Buffer.from(s,'base64url'),Buffer.from(h+'.'+p)));
  assert.equal(JSON.parse(Buffer.from(p,'base64url')).scope,'https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.calendarlist');
  return Response.json({access_token:'fake'});
 }
 assert.equal(opts.headers.Authorization,'Bearer fake');
 const u=new URL(url),id=u.pathname.split('/').pop();
 if(id==='events'&&opts.method==='GET')return Response.json({items:overlap?[{id:'other'}]:[]});
 if(opts.method==='GET')return stored[id]?Response.json(stored[id]):new Response(null,{status:404});
 const event=JSON.parse(opts.body);
 if(opts.method==='POST'){assert(!stored[event.id]);stored[event.id]=event;return Response.json(event);}
 if(opts.method==='PATCH'){assert(stored[id]);stored[id]={id,...event};return Response.json(stored[id]);}
 throw Error('unexpected');
};
const doc={id:'test',kind:'estimate',number:'EST-TEST',name:'Test',address:'example',phone:'555',visitDate:'2027-01-04',visitTime:'08:00',visitDuration:30,schedule:'2027-01-05',time:'09:00',workDuration:180};
await syncCalendar(env,doc,'visit',mock);
assert.equal(Object.keys(stored).length,1);
let first=Object.values(stored)[0];assert.equal(first.end.dateTime,'2027-01-04T16:30:00.000Z');
await syncCalendar(env,{...doc,visitTime:'10:00'},'visit',mock);
assert.equal(Object.keys(stored).length,1);assert.equal(Object.values(stored)[0].start.dateTime,'2027-01-04T18:00:00.000Z');
await syncCalendar(env,doc,'work',mock);
assert.equal(Object.keys(stored).length,2);
assert.equal(Object.values(stored)[1].end.dateTime,'2027-01-05T20:00:00.000Z');
overlap=true;await assert.rejects(()=>syncCalendar(env,doc,'work',mock),/overlaps/);
console.log('Calendar tests passed: signature, timezone, DST, create, reschedule, duration, conflict');

const diagEnv={...env,GOOGLE_CALENDAR_ID:'  test@group.calendar.google.com\n',GOOGLE_SERVICE_ACCOUNT_JSON:JSON.stringify({...JSON.parse(env.GOOGLE_SERVICE_ACCOUNT_JSON),client_email:'scheduler@test.iam.gserviceaccount.com'})};
await assert.rejects(()=>syncCalendar({...env,GOOGLE_CALENDAR_ID:'https://calendar.google.com/calendar/embed'},doc,'visit',mock),/complete shared calendar ID/);
const denied=(reason,status)=>async(url,opts)=>{
 if(url.startsWith('https://oauth2.googleapis.com/'))return mock(url,opts);
 assert(url.includes('test%40group.calendar.google.com')||url.endsWith('/users/me/calendarList'));
 return Response.json({error:{errors:[{reason}],message:'some private detail'}},{status});
};
await assert.rejects(()=>syncCalendar(diagEnv,doc,'visit',denied('notFound',404)),e=>e.message.includes('registration failed (Google HTTP 404, notFound)')&&e.message.includes('scheduler@test.iam.gserviceaccount.com')&&e.message.includes('Configured Calendar ID: test@group.calendar.google.com.')&&!e.message.includes('some private detail')&&!e.message.includes('fake'));
await assert.rejects(()=>syncCalendar(diagEnv,doc,'visit',denied('accessNotConfigured',403)),/Enable the Google Calendar API/);
overlap=false;
await assert.rejects(()=>syncCalendar(diagEnv,{...doc,id:'new'},'visit',async(url,opts)=>opts.method==='POST'&&!url.includes('oauth2.googleapis.com')?Response.json({error:{errors:[{reason:'forbidden'}]}},{status:403}):mock(url,opts)),/appointment creation failed \(Google HTTP 403, forbidden\)/);
console.log('Sanitized diagnostic tests passed');

let registered=false,initialChecks=0;
await syncCalendar(diagEnv,{...doc,id:'registration-test'},'visit',async(url,opts)=>{
 if(url.endsWith('/users/me/calendarList')){
  assert.equal(opts.method,'POST');assert.equal(JSON.parse(opts.body).id,'test@group.calendar.google.com');registered=true;return Response.json({accessRole:'writer'});
 }
 if(url.includes('/events?')&&opts.method==='GET'){initialChecks++;if(!registered)return Response.json({error:{errors:[{reason:'notFound'}]}},{status:404});}
 return mock(url,opts);
});
assert(registered);assert.equal(initialChecks,2);
console.log('Calendar registration fallback test passed');
