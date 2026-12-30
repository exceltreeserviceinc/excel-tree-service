import test from 'node:test';
import assert from 'node:assert/strict';
import {readAgenda} from './calendar.mjs';
const env={GOOGLE_CALENDAR_ID:'business@group.calendar.google.com',GOOGLE_OAUTH_CLIENT_ID:'id',GOOGLE_OAUTH_CLIENT_SECRET:'secret',GOOGLE_OAUTH_REFRESH_TOKEN:'refresh'};
test('agenda lists actual events across Pacific DST, paginates, excludes cancelled, and verifies Office ownership',async()=>{
 const docId='11111111-1111-1111-1111-111111111111';
 const id=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(docId+':visit'))),x=>x.toString(16).padStart(2,'0')).join('');
 let pages=0;
 const events=await readAgenda(env,'2027-03-14',1,async(url,options)=>{
  if(url.includes('oauth2'))return Response.json({access_token:'mock'});
  const u=new URL(url);
  assert.equal(options.method,undefined);
  assert.equal(u.searchParams.get('timeMin'),'2027-03-14T08:00:00.000Z');
  assert.equal(u.searchParams.get('timeMax'),'2027-03-15T07:00:00.000Z');
  assert.equal(u.searchParams.get('singleEvents'),'true');
  const appointment={summary:'Estimate',start:{dateTime:'2027-03-14T17:00:00Z'},end:{dateTime:'2027-03-14T18:00:00Z'},extendedProperties:{private:{excelDocument:docId,excelAppointment:'visit'}}};
  if(++pages===1)return Response.json({items:[{...appointment,id},{...appointment,id:'forged'},{...appointment,status:'cancelled'}],nextPageToken:'next'});
  assert.equal(u.searchParams.get('pageToken'),'next');
  return Response.json({items:[{summary:'Day off',start:{date:'2027-03-14'},end:{date:'2027-03-15'}}]});
 });
 assert.equal(events.length,3);assert.equal(events[0].docId,docId);assert.equal(events[1].docId,null);assert.equal(events[2].allDay,true);
});
test('agenda errors fail closed and invalid ranges never contact Google',async()=>{
 await assert.rejects(readAgenda(env,'2027-02-30',1,()=>assert.fail('invalid date')));
 await assert.rejects(readAgenda(env,'2027-02-28',31,()=>assert.fail('invalid range')));
 await assert.rejects(readAgenda(env,'2027-02-28',1,async url=>url.includes('oauth2')?Response.json({access_token:'mock'}):new Response('',{status:403})),/Could not load/);
});
