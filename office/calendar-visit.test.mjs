import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readVisitCalendar,syncCalendar} from './calendar.mjs';
const env={GOOGLE_OAUTH_CLIENT_ID:'test',GOOGLE_OAUTH_CLIENT_SECRET:'test',GOOGLE_OAUTH_REFRESH_TOKEN:'test',GOOGLE_CALENDAR_ID:'example@group.calendar.google.com'};
const doc={id:'sample-document',kind:'estimate',name:'Test Customer',number:'EST-TEST',address:'Test Street',visitDate:'2027-01-04',visitTime:'09:30',visitDuration:30};
const json=(x,status=200)=>Response.json(x,{status});
const event={status:'confirmed',start:{dateTime:'2027-01-04T17:30:00Z'},end:{dateTime:'2027-01-04T18:00:00Z'},extendedProperties:{private:{excelDocument:doc.id,excelAppointment:'visit'}}};
function mock(eventResult){return async(url,opts={})=>url.includes('oauth2.googleapis.com')?json({access_token:'test'}):eventResult(url,opts);}
test('existing, missing, removed and inaccessible visits are distinguished',async()=>{
 assert.deepEqual(await readVisitCalendar(env,doc,mock(()=>json(event))),{state:'scheduled',start:event.start.dateTime,end:event.end.dateTime});
 assert.deepEqual(await readVisitCalendar(env,doc,mock(()=>json({},404))),{state:'not_scheduled'});
 assert.deepEqual(await readVisitCalendar(env,doc,mock(()=>json({status:'cancelled'}))),{state:'cancelled'});
 await assert.rejects(readVisitCalendar(env,doc,mock(()=>json({},403))),/Could not check/);
 await assert.rejects(readVisitCalendar(env,doc,mock(()=>json({...event,extendedProperties:{}}))),/ownership/);
});
test('reschedule patches the same event, never inserts a second appointment',async()=>{
 const writes=[];
 await syncCalendar(env,{...doc,visitTime:'10:15'},'visit',mock((url,opts)=>{
  if(url.includes('timeMin'))return json({items:[]});
  if(opts.method==='PATCH'){writes.push({url,body:JSON.parse(opts.body)});return json(JSON.parse(opts.body));}
  assert.equal(opts.method,'GET');return json(event);
 }));
 assert.equal(writes.length,1);
 assert.equal(writes[0].body.start.dateTime,'2027-01-04T18:15:00.000Z');
});
test('removed visit is restored with same ID and confirmed date, no duplicate or notification',async()=>{
 const writes=[];const removed={...event,status:'cancelled'};
 const result=await syncCalendar(env,{...doc,visitTime:'10:15'},'visit',mock((url,opts)=>{
  if(url.includes('timeMin'))return json({items:[{id:'deleted-other',status:'cancelled'}]});
  if(opts.method==='GET')return json(removed);
  writes.push({url,method:opts.method,body:JSON.parse(opts.body)});return json(JSON.parse(opts.body));
 }));
 assert.equal(writes.length,1);assert.equal(writes[0].method,'PATCH');
 assert.match(writes[0].url,/\/events\/[0-9a-f]{64}\?sendUpdates=none$/);
 assert.equal(writes[0].body.status,'confirmed');assert.equal(result.rescheduled,true);
 assert.equal(result.start,'2027-01-04T18:15:00.000Z');
});
test('removed appointment cannot be restored over another booking or without ownership',async()=>{
 const removed={...event,status:'cancelled'};
 await assert.rejects(syncCalendar(env,doc,'visit',mock((url,opts)=>{
  assert.equal(opts.method,'GET');return json({items:[{id:'another-booking',status:'confirmed'}]});
 })),/overlaps/);
 for(const old of [{status:'cancelled'}, {...removed,extendedProperties:{private:{excelDocument:'other',excelAppointment:'visit'}}}]){
  await assert.rejects(syncCalendar(env,doc,'visit',mock((url,opts)=>{
   assert.equal(opts.method,'GET');return url.includes('timeMin')?json({items:[]}):json(old);
  })),/ownership/);
 }
});
test('an unsuccessful restoration never reports a confirmed appointment',async()=>{
 await assert.rejects(syncCalendar(env,doc,'visit',mock((url,opts)=>{
  if(url.includes('timeMin'))return json({items:[]});
  return json({...event,status:'cancelled'});
 })),/did not confirm/);
});
test('missing or gone event can be inserted with its original deterministic ID',async()=>{
 for(const code of [404,410]){
  let id;
  const result=await syncCalendar(env,doc,'visit',mock((url,opts)=>{
   if(url.includes('timeMin'))return json({items:[]});
   if(opts.method==='GET'){id=url.split('/').pop();return json({},code);}
   assert.equal(opts.method,'POST');const value=JSON.parse(opts.body);assert.equal(value.id,id);return json(value);
  }));
  assert.equal(result.rescheduled,code===410);
 }
 assert.deepEqual(await readVisitCalendar(env,doc,mock(()=>json({},410))),{state:'cancelled'});
});
