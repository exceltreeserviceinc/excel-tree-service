import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validate,prepareDocumentForSave} from './index.mjs';
const base={kind:'estimate',name:'Test Customer',address:'100 Sample Street',date:'2026-12-20',status:'Draft',items:[{description:'Tree trimming',cents:10000}]};
const now=new Date('2026-12-29T02:00:00Z');
test('created estimate and genuine revisions use California date, unchanged saves retain date',()=>{
 const previous=JSON.stringify(validate(base));
 const unchanged=validate({...base,date:'2026-12-28'});
 assert.equal(prepareDocumentForSave(unchanged,previous,now),true);
 assert.equal(unchanged.date,'2026-12-20');
 const changed=validate({...base,items:[{description:'Tree trimming',cents:12000}]});
 assert.equal(prepareDocumentForSave(changed,previous,now),false);
 assert.equal(changed.date,'2026-12-28');
 assert.equal(JSON.parse(previous).date,'2026-12-20');
 assert.equal(prepareDocumentForSave(changed,JSON.stringify(changed),new Date('2026-12-30T02:00:00Z')),true);
 const created=validate(base);
 assert.equal(prepareDocumentForSave(created,null,now),false);
 assert.equal(created.date,'2026-12-28');
});
test('invoice date remains editable',()=>{
 const previous=validate({...base,kind:'invoice',paid:0});
 const changed=validate({...previous,date:'2026-12-24'});
 assert.equal(prepareDocumentForSave(changed,JSON.stringify(previous),now),false);
 assert.equal(changed.date,'2026-12-24');
});
