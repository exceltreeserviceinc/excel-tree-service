import {test} from 'node:test';
import assert from 'node:assert/strict';
import {nextAction,appointmentMessage,confirmationLink} from './public/workflow.js';
test('dashboard advances only using saved status or confirmed booking, finds linked invoice',()=>{
 const estimate={kind:'estimate',status:'Draft',item_count:0};
 assert.equal(nextAction(estimate).label,'Schedule estimate');
 assert.equal(nextAction({...estimate,visit_date:'2027-01-04'}).label,'Check estimate visit');
 assert.equal(nextAction({...estimate,visit_state:'scheduled'}).label,'Prepare estimate');
 assert.equal(nextAction({...estimate,visit_state:'cancelled'}).label,'Reschedule estimate');
 assert.equal(nextAction({...estimate,visit_state:'cancelled',item_count:1}).label,'Reschedule estimate');
 assert.equal(nextAction({...estimate,visit_state:'cancelled',status:'Accepted',work_state:'scheduled',item_count:1}).label,'Prepare invoice');
 assert.equal(nextAction({...estimate,work_state:'cancelled',status:'Accepted'}).label,'Reschedule work');
 assert.equal(nextAction({...estimate,item_count:1}).label,'Send estimate');
 assert.equal(nextAction({...estimate,item_count:1,status:'Pending'}).label,'Schedule work');
 assert.equal(nextAction({...estimate,item_count:1,status:'Accepted',schedule:'2027-01-08'}).label,'Check work schedule');
 assert.equal(nextAction({...estimate,item_count:1,work_state:'scheduled'}).label,'Prepare invoice');
 assert.equal(nextAction({...estimate,item_count:1,work_state:'scheduled',invoice_id:'abc'}).id,'abc');
 assert.equal(nextAction({kind:'invoice',status:'Draft'}).label,'Send invoice');
 assert.equal(nextAction({kind:'invoice',status:'Unpaid'}).label,'Record payment');
 assert.equal(nextAction({kind:'invoice',status:'Paid'}).label,'View paid invoice');
});
test('optional message contains approximate start only, no duration, end, traffic, or other jobs',()=>{
 const doc={name:'Maria Sample',phone:'(925) 555-0100',workDuration:480,visitDuration:30};
 const state={state:'scheduled',start:'2027-01-04T17:30:00Z',end:'2027-01-05T01:30:00Z'};
 for(const kind of ['visit','work']){
  const msg=appointmentMessage(doc,kind,state.start);
  assert.match(msg,/Hi Maria!/);
  assert.match(msg,/Monday, January 4, 2027 around 9:30 AM/);
  assert.doesNotMatch(msg,/duration|480|30 minutes|5:30 PM|traffic|earlier jobs|meeting you/i);
  assert.match(appointmentMessage(doc,kind,state.start,true),/rescheduled/);
  assert.match(confirmationLink(doc,kind,state),/^sms:9255550100\?&body=/);
  assert.equal(confirmationLink(doc,kind,{state:'unknown'}),'');
 }
 assert.equal(confirmationLink({...doc,phone:''},'work',state),'');
});
