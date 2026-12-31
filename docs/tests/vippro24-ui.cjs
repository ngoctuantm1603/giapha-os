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
async function login(browser,role,viewport={width:1400,height:900}){
 const ctx=await browser.newContext({viewport,locale:'vi-VN'});const p=await ctx.newPage();p.setDefaultTimeout(15000)
 p.on('pageerror',e=>console.log('PAGE_ERROR',role,e.message.slice(0,140)))
 await p.goto(base+'/login');await p.locator('#email-address').fill(a[role].email);await p.locator('#password').fill(a[role].password);await p.locator('button[type=submit]').click();await p.waitForURL(/\/dashboard/,{timeout:20000});return {ctx,p}
}

;(async()=>{
 await refreshTokens()
 const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--disable-dev-shm-usage']})
 let p,ctx
 const shot=async(name)=>p.screenshot({path:'screenshots/v24-'+name+'.png',fullPage:true})
 try {
  const f=await create('V24 Bo '+suffix,'male',1960), m=await create('V24 Me '+suffix,'female',1962), m2=await create('V24 Me hai '+suffix,'female',1965)
  await rpc(body(f.id,'spouse',m.id)); await rpc(body(f.id,'spouse',m2.id))
  async function kid(name,gender,rank,mother,year){
   const id=await rpc(body(f.id,'child',null,{p_new:{full_name:name+' '+suffix,gender,birth_year:year,birth_order:rank},p_parent_ids:[mother.id]}))
   return (await rows('persons?id=eq.'+id))[0]
  }
  const first=await kid('V24 Chi ca','female',1,m,1985), second=await kid('V24 Em trai','male',2,m,1988), other=await kid('V24 Con dau vo hai','female',1,m2,1991)
  const missing=await kid('V24 Chua ro thu tu','male',null,m2,1994)
  assert.equal(missing.birth_order,null)
  ;({ctx,p}=await login(browser,'admin'))
  async function card(person){const b=p.getByText(person.full_name,{exact:true}).first();await b.waitFor({timeout:20000});return b.locator('xpath=ancestor::div[contains(@class,"border-2")][1]')}
  async function assertRank(person,rank,highlight){
   const c=await card(person)
   assert(await c.getByText(rank,{exact:true}).isVisible(),person.full_name+' label '+rank)
   assert.equal((await c.getAttribute('class')).includes('bg-amber-100'),highlight,person.full_name+' highlight')
  }
  for(const view of ['tree','mindmap']){
   await p.goto(base+'/dashboard/members?view='+view+'&rootId='+f.id)
   await assertRank(first,'Con đầu',true)
   await assertRank(second,'Con thứ 2',false)
   await assertRank(other,'Con đầu',true)
   await assertRank(missing,'Con thứ 2',false)
   await shot(view)
   ok(view+': eldest daughter, younger son, separate spouse groups, display-only missing rank')
  }
  assert.equal((await rows('persons?id=eq.'+missing.id))[0].birth_order,null)
  ok('Opening views never writes inferred birth order')
  await ctx.close()
  ;({ctx,p}=await login(browser,'editor',{width:390,height:844}))
  await p.goto(base+'/dashboard/members/'+f.id)
  await p.getByRole('button',{name:'Thêm nhiều con',exact:true}).first().waitFor()
  await p.getByRole('button',{name:'Thêm nhiều con',exact:true}).first().click()
  await p.locator('#bulk-spouse').waitFor()
  await p.locator('#bulk-spouse').selectOption(m.id)
  await until(async()=> (await p.locator('input[id^=child-birth-order-]').first().inputValue())==='3','auto rank 3 for selected actual group')
  await shot('auto-order')
  ok('Editor mobile can open bulk children with correct next rank')
  await ctx.close()
  ;({ctx,p}=await login(browser,'member',{width:390,height:844}))
  await p.goto(base+'/dashboard/members/'+f.id)
  await p.getByText(f.full_name,{exact:true}).first().waitFor()
  assert.equal(await p.getByRole('button',{name:'Thêm nhiều con',exact:true}).count(),0)
  assert.equal(await p.getByRole('button',{name:'Sắp xếp thứ tự sinh',exact:true}).count(),0)
  await shot('member-readonly')
  ok('Member mobile reads family but cannot add or reorder children')
  await ctx.close()
  fs.writeFileSync('v24-ui-report.json',JSON.stringify({passed:report,failed:[]},null,2))
 }catch(e){console.error('FAILED',e.message);if(p)await shot('failure').catch(()=>{});fs.writeFileSync('v24-ui-report.json',JSON.stringify({passed:report,failed:[e.message]},null,2));process.exitCode=1}finally{await browser.close()}
})()
