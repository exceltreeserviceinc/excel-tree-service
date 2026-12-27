const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const waitlist=fs.readFileSync('excel-tree-service/js/chip-waitlist.js','utf8');
const admin=fs.readFileSync('excel-tree-service/js/chip-admin.js','utf8');
const html=fs.readFileSync('excel-tree-service/free-wood-chips.html','utf8');
assert.match(html,/<label class="chip-consent" for="chip-consent"><input type="checkbox" required name="consent" id="chip-consent">/);
assert.match(html,/width:26px;height:26px/);
assert.match(html,/id="chip-confirmation" hidden tabindex="-1"/);
assert.match(html,/Hemos recibido su información correctamente/);
const mockElement=()=>({hidden:false,disabled:false,textContent:'',dataset:{},focus(){this.focused=true},scrollIntoView(){this.scrolled=true}});
const tick=()=>new Promise(resolve=>setImmediate(resolve));
async function testWaitlist(result){
 const elems=Object.fromEntries(['chip-waitlist','chip-fields','chip-status','chip-submit','chip-confirmation','chip-form-intro','chip-language'].map(k=>['#'+k,mockElement()]));
 const form=elems['#chip-waitlist'],confirmation=elems['#chip-confirmation'];confirmation.hidden=true;
 form.querySelectorAll=()=>[];form.addEventListener=(_,fn)=>form.handler=fn;form.reportValidity=()=>true;form.reset=()=>form.resetCalled=true;
 let options,calls=0;
 const context={document:{querySelector:k=>elems[k],createElement:()=>({}),head:{append(s){s.onload()}}},fetch:async url=>url.endsWith('config')?{ok:true,json:async()=>({siteKey:'test'})}:(calls++,result),turnstile:{render(_,o){options=o;return 1},getResponse(){return 'test'},reset(){options.callback()}},FormData:class{*[Symbol.iterator](){yield ['consent','on'];yield ['name','TEST']}}};
 vm.runInNewContext(waitlist,context);await tick();options.callback();assert.equal(elems['#chip-submit'].disabled,false);
 await Promise.all([form.handler({preventDefault(){}}),form.handler({preventDefault(){}})]);assert.equal(calls,1);
 return {elems,form,confirmation};
}
(async()=>{
 let {elems,form,confirmation}=await testWaitlist({ok:true,json:async()=>({ok:true})});assert.equal(confirmation.hidden,false);assert(confirmation.focused&&confirmation.scrolled&&form.resetCalled);assert(elems['#chip-fields'].hidden&&elems['#chip-form-intro'].hidden);assert(elems['#chip-submit'].disabled);
 ({elems,form,confirmation}=await testWaitlist({ok:true,json:async()=>{throw Error('HTML')}}));assert(confirmation.hidden);assert(!form.resetCalled);assert.match(elems['#chip-status'].textContent,/Could not save/);assert(!elems['#chip-submit'].disabled);
 ({elems,form,confirmation}=await testWaitlist({ok:true,json:async()=>({ok:false})}));assert(confirmation.hidden);assert(!form.resetCalled);
 const code=admin.slice(admin.indexOf('const appleDevice'),admin.indexOf('function renderList'));
 for(const [ua,platform,expected] of [['iPhone','iPhone',true],['Macintosh','MacIntel',true],['Windows NT','Win32',false]]){
 const x=vm.runInNewContext(code+'\n({appleDevice,apple:appleDirections("1950 Parkside Drive, Concord, CA 94519"),google:googleDirections("1950 Parkside Drive, Concord, CA 94519")})',{navigator:{userAgent:ua,platform},encodeURIComponent});assert.equal(x.appleDevice,expected);assert.equal(new URL(x.apple).searchParams.get('daddr'),'1950 Parkside Drive, Concord, CA 94519');assert.equal(new URL(x.apple).hostname,'maps.apple.com');assert.equal(new URL(x.google).hostname,'www.google.com');
 }
 console.log('PASS: consent markup and size; one successful submission; confirmation focus, reset and scrolling; HTML/negative JSON cannot confirm; Apple/Google links and platform selection.');
})().catch(err=>{console.error(err);process.exitCode=1});
