/* eslint-disable @typescript-eslint/no-require-imports -- Standalone Playwright integration test. */
const {chromium}=require('playwright-core')
const fs=require('fs')
const assert=require('assert/strict')
const base='http://localhost:18472'
const a=JSON.parse(fs.readFileSync('test-accounts.json'))
const s=JSON.parse(fs.readFileSync('secrets.json'))
const suffix=Date.now().toString().slice(-6)
const report=[]
const ok=t=>{report.push(t);console.log('PASS',t)}
async function api(role,method,path,body,prefer){
 const r=await fetch(base+'/rest/v1/'+path,{method,headers:{apikey:s.anon,Authorization:'Bearer '+a[role].token,'Content-Type':'application/json',...(prefer?{Prefer:prefer}:{})},body:body===undefined?undefined:JSON.stringify(body)})
 const txt=await r.text();let data=null;try{data=JSON.parse(txt)}catch{}
 return {status:r.status,data}
}
async function refreshTokens(){assert(Object.values(a).every(x=>x.email.endsWith('@vippro.test')),'test accounts only');for(const role of ['admin','editor','member']){const r=await fetch(base+'/auth/v1/token?grant_type=password',{method:'POST',headers:{apikey:s.anon,'Content-Type':'application/json'},body:JSON.stringify({email:a[role].email,password:a[role].password})});assert.equal(r.status,200);a[role].token=(await r.json()).access_token}}
async function rows(path){const r=await api('admin','GET',path);assert.equal(r.status,200,JSON.stringify(r.data));return r.data}
async function create(name,gender,year){const r=await api('admin','POST','persons',{full_name:name,gender,birth_year:year},'return=representation');assert.equal(r.status,201,JSON.stringify(r.data));return r.data[0]}
async function rpc(body,role='admin'){const r=await api(role,'POST','rpc/vippro2_add_relative',body);assert.equal(r.status,200,JSON.stringify(r.data));return r.data}
function body(anchor,kind,target,extra={}){return {p_anchor:anchor,p_kind:kind,p_target:target,p_new:null,p_parent_ids:[],p_type:'biological_child',p_note:'',...extra}}
async function until(fn,msg){for(let n=0;n<60;n++){if(await fn())return;await new Promise(r=>setTimeout(r,250))}throw Error(msg)}
async function personByName(name){return (await rows('persons?full_name=eq.'+encodeURIComponent(name)))[0]}
async function links(child){return await rows('relationships?person_b=eq.'+child+'&type=eq.biological_child')}
async function login(browser,role,viewport={width:1400,height:900}){
 const ctx=await browser.newContext({viewport,locale:'vi-VN'});const p=await ctx.newPage();p.setDefaultTimeout(15000)
 p.on('pageerror',e=>console.log('PAGE_ERROR',role,e.message.slice(0,140)))
 await p.goto(base+'/login');await p.locator('#email-address').fill(a[role].email);await p.locator('#password').fill(a[role].password);await p.locator('button[type=submit]').click();await p.waitForURL(/\/dashboard/,{timeout:20000});return {ctx,p}
}
async function open(p,id){await p.goto(base+'/dashboard/members/'+id);await p.getByRole('button',{name:'Thêm người thân',exact:false}).first().waitFor()}
;(async()=>{
 await refreshTokens()
 const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--disable-dev-shm-usage']})
 let p,ctx
 try{
  const f=await create('V211 Father '+suffix,'male',1960),m=await create('V211 Mother '+suffix,'female',1962),second=await create('V211 Second '+suffix,'female',1965)
  await rpc(body(f.id,'spouse',m.id))
  ;({p,ctx}=await login(browser,'editor',{width:390,height:844}))
  const seq=p.locator('input[id^=child-birth-order-]')
  const names=p.locator('input[id^=child-name-]')
  const openBulk=async()=>{await open(p,f.id);await p.getByRole('button',{name:'Thêm nhiều con',exact:true}).click();await p.locator('#bulk-spouse').waitFor()}
  await openBulk()
  await until(async()=>await seq.first().inputValue()==='1','initial auto rank missing')
  await names.first().fill('V211 First '+suffix)
  await p.getByRole('button',{name:/Thêm dòng/}).click()
  await names.nth(1).fill('V211 Second Child '+suffix)
  assert.deepEqual(await seq.evaluateAll(x=>x.map(y=>y.value)),['1','2'])
  const overflow=await names.nth(1).evaluate(el=>{const box=el.closest('.rounded-xl');return el.getBoundingClientRect().right>box.getBoundingClientRect().right+1})
  assert.equal(overflow,false)
  await p.screenshot({path:'screenshots/v211-01-auto-order.png',fullPage:true})
  await p.getByRole('button',{name:'Lưu tất cả',exact:true}).click();await seq.first().waitFor({state:'detached'})
  const first=await personByName('V211 First '+suffix),child2=await personByName('V211 Second Child '+suffix)
  assert.equal(first.birth_order,1);assert.equal(child2.birth_order,2)
  assert.equal((await links(first.id)).length,2)
  ok('Mobile: automatic 1 and 2 saved to actual records; no input overflow')
  await openBulk()
  await until(async()=>await seq.first().inputValue()==='3','existing group does not append')
  await names.first().fill('V211 Third '+suffix)
  await p.getByRole('button',{name:/Thêm dòng/}).click()
  await names.nth(1).fill('V211 Unknown '+suffix)
  assert.deepEqual(await seq.evaluateAll(x=>x.map(y=>y.value)),['3','4'])
  await seq.nth(1).fill('')
  assert.equal(await seq.nth(1).inputValue(),'')
  await p.getByRole('button',{name:'Dùng số tự động',exact:true}).click()
  assert.equal(await seq.nth(1).inputValue(),'4')
  await seq.nth(1).fill('')
  await p.getByRole('button',{name:'Lưu tất cả',exact:true}).click();await seq.first().waitFor({state:'detached'})
  assert.equal((await personByName('V211 Third '+suffix)).birth_order,3)
  assert.equal((await personByName('V211 Unknown '+suffix)).birth_order,null)
  ok('Existing children append, manual clearing and automatic reset work')
  await rpc(body(f.id,'spouse',second.id))
  await openBulk()
  assert.equal(await p.locator('#bulk-spouse').inputValue(),'')
  await p.locator('#bulk-spouse').selectOption(second.id)
  await until(async()=>await seq.first().inputValue()==='1','different mother should start at 1')
  await p.locator('#bulk-spouse').selectOption(m.id)
  await until(async()=>await seq.first().inputValue()==='5','existing four children should append 5')
  await p.locator('#bulk-spouse').selectOption(second.id)
  await names.first().fill('V211 Half Child '+suffix)
  await p.getByRole('button',{name:'Lưu tất cả',exact:true}).click();await seq.first().waitFor({state:'detached'})
  const half=await personByName('V211 Half Child '+suffix)
  assert.equal(half.birth_order,1)
  assert.deepEqual((await links(half.id)).map(r=>r.person_a).sort(),[f.id,second.id].sort())
  ok('Switching mothers recomputes exact group; unknown prior rank counted; no wrong links')
  await openBulk();await p.locator('#bulk-spouse').selectOption(m.id)
  await until(async()=>await seq.first().inputValue()==='5','append rank missing')
  await names.first().fill('V211 Manual Conflict '+suffix);await seq.first().fill('1')
  await p.getByRole('button',{name:/Thêm dòng/}).click();await names.nth(1).fill('V211 Auto Good '+suffix)
  await p.getByRole('button',{name:'Lưu tất cả',exact:true}).click()
  await until(async()=>await names.count()===1,'failed row was not retained')
  assert.equal(await names.first().inputValue(),'V211 Manual Conflict '+suffix);assert.equal(await seq.first().inputValue(),'1')
  assert(!(await personByName('V211 Manual Conflict '+suffix)))
  assert.equal((await personByName('V211 Auto Good '+suffix)).birth_order,5)
  ok('Duplicate manual rank is blocked, successful auto row preserved, failed row remains')
  await p.getByRole('button',{name:'Dùng số tự động',exact:true}).click()
  await until(async()=>await seq.first().inputValue()==='6','retry rank did not reflect saved row')
  await p.getByRole('button',{name:'Lưu tất cả',exact:true}).click();await seq.first().waitFor({state:'detached'})
  assert.equal((await personByName('V211 Manual Conflict '+suffix)).birth_order,6)
  assert.equal((await personByName(first.full_name)).birth_order,1)
  ok('Retry can recompute next number without modifying old children')
  await ctx.close()
  fs.writeFileSync('v211-ui-report.json',JSON.stringify({passed:report,failed:[]},null,2))
 }catch(e){console.error('FAILED',e.message);if(p)await p.screenshot({path:'screenshots/v211-failure.png',fullPage:true}).catch(()=>{});fs.writeFileSync('v211-ui-report.json',JSON.stringify({passed:report,failed:[e.message]},null,2));process.exitCode=1}finally{await browser.close()}
})()
