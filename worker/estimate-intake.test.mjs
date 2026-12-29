import {test} from 'node:test';
import assert from 'node:assert/strict';
import {estimateIntake} from './estimate-intake.mjs';
test('public intake verifies Turnstile and only calls the write-only Office binding',async()=>{
 const calls=[],env={ESTIMATE_INTAKE_ENABLED:'yes',ESTIMATE_TEST_MODE:'yes',ESTIMATE_TURNSTILE_SITE_KEY:'test-site-key',ESTIMATE_TURNSTILE_SECRET:'test-secret',ESTIMATE_OFFICE:{submit:async lead=>{calls.push(lead);return {ok:true};}}};
 const orig=globalThis.fetch;
 let result={success:true,action:'estimate_request',hostname:'test.example'};
 globalThis.fetch=async()=>Response.json(result);
 const lead={name:'Test Customer',phone:'9255550100',email:'test@example.com',address:'100 Sample Street',city:'Concord',zip:'94520',service:'Tree removal',availability:'Monday',details:'Test only'};
 const request=(data=lead,origin='https://test.example')=>new Request('https://test.example/api/estimates/request',{method:'POST',headers:{'Content-Type':'application/json','Origin':origin},body:JSON.stringify({...data,token:'placeholder'})});
 try{
  let r=await estimateIntake(new Request('https://test.example/api/estimates/config'),env);
  assert.deepEqual(await r.json(),{siteKey:'test-site-key',test:true});
  r=await estimateIntake(request(),env);assert.equal(r.status,200);assert.deepEqual(await r.json(),{ok:true});const {city,zip,...expected}=lead;assert.deepEqual(calls[0],{...expected,address:'100 Sample Street, Concord, CA 94520',streetAddress:lead.address,city,zip});
  r=await estimateIntake(request(lead,'https://other.example'),env);assert.equal(r.status,403);
  r=await estimateIntake(request({...lead,phone:'bad'}),env);assert.equal(r.status,400);
  for(const invalid of [{city:''},{zip:''},{zip:'9452'},{zip:'abcde'},{address:'x'.repeat(181)}]){r=await estimateIntake(request({...lead,...invalid}),env);assert.equal(r.status,400);}
  result={...result,action:'chip_waitlist'};r=await estimateIntake(request(),env);assert.equal(r.status,403);
  result={...result,action:'estimate_request',hostname:'other.example'};r=await estimateIntake(request(),env);assert.equal(r.status,403);
  assert.equal(calls.length,1);
  r=await estimateIntake(request(),{});assert.equal(r.status,503);
  result={...result,hostname:'test.example'};env.ESTIMATE_OFFICE.submit=async()=>{throw Error('private error')};r=await estimateIntake(request(),env);assert.equal(r.status,503);const failure=await r.json();assert.doesNotMatch(JSON.stringify(failure),/private error/);assert.match(failure.error,/Office connection/);
 }finally{globalThis.fetch=orig;}
});
