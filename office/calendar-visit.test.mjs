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
  if(opts.method==='PATCH'){writes.push({url,body:JSON.parse(opts.body)});return json(event);}
  assert.equal(opts.method,'GET');return json(event);
 }));
 assert.equal(writes.length,1);
 assert.equal(writes[0].body.start.dateTime,'2027-01-04T18:15:00.000Z');
});
