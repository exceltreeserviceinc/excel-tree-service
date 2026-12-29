import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validate,sameDocument} from './index.mjs';
import {addressParts,fullServiceAddress} from './public/address.js';
const base={kind:'estimate',name:'Test Customer',date:'2026-12-28',status:'Draft',items:[{description:'Trimming',cents:10000}]};
test('structured California address stays complete, city and zip survive invoice preparation',()=>{
 const doc=validate({...base,address:'100 Sample St',streetAddress:'100 Sample St, Apt 2',city:'Concord',zip:'94520'});
 assert.equal(doc.address,'100 Sample St, Apt 2, Concord, CA 94520');
 assert.deepEqual(addressParts(doc),{streetAddress:'100 Sample St, Apt 2',city:'Concord',zip:'94520'});
 const invoice=validate({...doc,kind:'invoice',paid:0});assert.equal(invoice.address,doc.address);assert.equal(invoice.zip,'94520');
 assert.equal(validate({...base,address:'100 Sample St',streetAddress:'100 Sample St',city:'Concord',zip:''}).address,'100 Sample St, Concord, CA');
 assert.throws(()=>validate({...base,address:'100 Sample St',streetAddress:'100 Sample St',city:'Concord',zip:'123'}));
});
test('legacy addresses are preserved and canonical formatted ones prefill without needless revisions',()=>{
 const legacy={...base,address:'100 Sample St, Concord, CA 94520'};
 const doc=validate(legacy);assert.equal(doc.streetAddress,'100 Sample St');assert.equal(doc.city,'Concord');assert.equal(doc.zip,'94520');
 assert.equal(sameDocument(JSON.stringify(legacy),doc),true);
 const unstructured=validate({...base,address:'100 Sample Street, Test City'});assert.equal(unstructured.address,'100 Sample Street, Test City');assert.equal(unstructured.city,'');
});
