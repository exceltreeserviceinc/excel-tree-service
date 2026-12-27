import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,writeFileSync} from 'node:fs';
import {makePDF} from './public/pdf.js';
import worker,{validate} from './index.mjs';
const db=new DatabaseSync(':memory:');db.exec(readFileSync(new URL('./schema.sql',import.meta.url),'utf8'));
const OFFICE_DB={prepare(sql){const stmt=db.prepare(sql);return {bind(...args){return {all:async()=>({results:stmt.all(...args)}),first:async()=>stmt.get(...args),run:async()=>stmt.run(...args)};}};}};
const issuer='https://demo.cloudflareaccess.com',email='test@example.invalid',aud='office-test-audience';
const keys=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
const jwk=await crypto.subtle.exportKey('jwk',keys.publicKey);jwk.kid='test-key';globalThis.fetch=async url=>{assert.equal(url,issuer+'/cdn-cgi/access/certs');return Response.json({keys:[jwk]});};
const enc=s=>Buffer.from(s).toString('base64url');
async function jwt(overrides={}){const a=enc(JSON.stringify({alg:'RS256',kid:'test-key'})),b=enc(JSON.stringify({iss:issuer,aud:[aud],email,exp:Date.now()/1000+300,...overrides}));const sig=await crypto.subtle.sign('RSASSA-PKCS1-v1_5',keys.privateKey,Buffer.from(a+'.'+b));return a+'.'+b+'.'+Buffer.from(sig).toString('base64url');}
const env={OFFICE_DB,OFFICE_ENABLED:'yes',ACCESS_TEAM_DOMAIN:issuer,ACCESS_AUD:aud,ACCESS_EMAILS:email,ASSETS:{fetch:async()=>new Response('private') }};
const token=await jwt(),base='https://office.example.invalid';
async function request(path,data,t=token,origin=base,customEnv=env){const headers={'Cf-Access-Jwt-Assertion':t};if(data){headers.Origin=origin;headers['Content-Type']='application/json';}return worker.fetch(new Request(base+path,{method:data?'POST':'GET',headers,body:data?JSON.stringify(data):undefined}),customEnv);}
assert.equal((await request('/',null,'')).status,401);assert.equal((await request('/api/documents',null,await jwt({email:'other@example.invalid'}))).status,401);assert.equal((await request('/',null,await jwt({aud:['other']}))).status,401);assert.equal((await request('/api/documents',null,await jwt({exp:0}))).status,401);assert.equal((await request('/',null,token,base,{...env,OFFICE_ENABLED:'no'})).status,503);assert.equal((await request('/')).status,200);
let sample={kind:'estimate',name:'Test Customer',address:'100 Example Road',date:'2026-12-27',visitDate:'2026-12-26',status:'Draft',items:[{description:'Example service',cents:500},{description:'Another service',cents:800}]};
assert.equal(validate(sample).total,1300);assert.equal(validate(sample).haulBrush,false);assert.equal(validate({...sample,haulBrush:true}).haulBrush,true);assert.equal(validate({...sample,haulBrush:true}).total,1300);assert.throws(()=>validate({...sample,haulBrush:'true'}));assert.equal(validate({...sample,kind:'invoice',haulBrush:true}).haulBrush,undefined);assert.throws(()=>validate({...sample,items:[{description:'x',cents:-1}]}));assert.throws(()=>validate({...sample,kind:'invoice',paid:2000}));
assert.equal((await request('/api/documents',sample,token,'https://wrong.invalid')).status,403);
let first=await request('/api/documents',sample);assert.equal(first.status,201);const d=(await first.json()).document;
let revised=await request('/api/documents',{...d,haulBrush:true,items:[{description:'Revised service',cents:2000}]});assert.equal(revised.status,201);
assert.equal((await request('/api/documents',d)).status,409);
let hist=(await (await request('/api/documents/'+d.id)).json()).versions;assert.equal(hist.length,2);assert.equal(hist[0].total,2000);assert.equal(hist[1].total,1300);assert.equal(hist[0].haulBrush,true);assert.equal(hist[1].haulBrush,false);
let listing=(await (await request('/api/documents?q=example')).json()).documents;assert.equal(listing.length,1);assert.equal(listing[0].revision,2);assert.equal(listing[0].total,2000);
const invoice={...sample,kind:'invoice',related:d.number,paid:200};const inv=(await (await request('/api/documents',invoice)).json()).document;assert.equal(inv.total-inv.paid,1100);
const rep=(await (await request('/api/documents',{kind:'report',name:'Test',address:'Example',date:sample.date,status:'Draft',species:'Oak',photos:[]})).json()).document;assert.equal(rep.species,'Oak');
for(const x of [...hist,inv,rep])assert.equal(Buffer.from(makePDF(x)).subarray(0,8).toString(),'%PDF-1.4');
const pdfText=x=>Buffer.from(makePDF(x)).toString('latin1');assert.match(pdfText(hist[0]),/Haul away all brush\./);assert.doesNotMatch(pdfText(hist[1]),/Haul away all brush\./);assert.doesNotMatch(pdfText({...inv,haulBrush:true}),/Haul away all brush\./);assert.equal(validate({...sample,haulBrush:true}).total,validate({...sample,haulBrush:false}).total);
console.log('PASS: brush checkbox persistence, unchanged prices, conditional estimate PDF note;  server validation, access denial and signed-token verification, disabled mode, same-origin writes, revision conflict/history, search, invoice and report, PDF headers.');
