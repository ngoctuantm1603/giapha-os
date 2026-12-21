/* eslint-disable @typescript-eslint/no-require-imports -- Standalone integration test. */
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
async function entry(p,kind){const btn=p.getByRole('button',{name:kind,exact:true});await btn.click();const form=p.getByRole('region',{name:'Thêm người thân'});await form.waitFor();return form}
async function newPerson(form,name,gender,year,order){await form.getByRole('radio',{name:'Tạo hồ sơ người mới'}).check();await form.getByLabel('Họ và tên',{exact:true}).first().fill(name);await form.getByRole('combobox',{name:'Giới tính',exact:true}).selectOption(gender);if(year)await form.getByLabel('Năm sinh (tùy chọn)',{exact:true}).first().fill(year);if(order)await form.locator('input[type=number]').last().fill(order)}
async function save(form){await form.getByRole('button',{name:'Lưu',exact:true}).click();await form.waitFor({state:'detached',timeout:15000})}
async function snapshot(p,name){await p.screenshot({path:'screenshots/v2-'+name+'.png',fullPage:true})}
;(async()=>{
 await refreshTokens()
 const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--disable-dev-shm-usage']})
 let p,ctx
 try{
  const f=await create('V21 Extra Father '+suffix,'male',1960),m=await create('V21 Extra Mother '+suffix,'female',1962),anchor=await create('V21 Extra Anchor '+suffix,'female',1988),old=await create('V21 Existing Sibling '+suffix,'female',1991),orphan=await create('V21 Draft Anchor '+suffix,'male',1990)
  await rpc(body(anchor.id,'mother',m.id))
  const rr=await api('editor','POST','rpc/vippro21_add_relative',body(anchor.id,'father',f.id));assert.equal(rr.status,200);assert(rr.data.marriage_created)
  const patch=await api('admin','PATCH','persons?id=eq.'+anchor.id,{birth_order:1});assert.equal(patch.status,204)
  ;({p,ctx}=await login(browser,'editor',{width:390,height:844}))
  await open(p,anchor.id)
  await p.getByRole('button',{name:'Thêm nhiều anh/chị/em',exact:true}).click()
  const bulk=p.getByRole('region',{name:'Thêm nhiều anh/chị/em'})
  await bulk.waitFor()
  await bulk.locator('details').nth(0).locator('summary').click()
  await bulk.locator('details').nth(0).getByPlaceholder('Nhập tên để tìm...').fill('V21 Existing Sibling')
  await bulk.locator('details').nth(0).getByRole('button',{name:new RegExp(old.full_name)}).click()
  await bulk.getByLabel('Họ và tên',{exact:true}).nth(1).fill('V21 Duplicate '+suffix)
  await bulk.getByLabel('Thứ tự sinh trong gia đình',{exact:true}).fill('1')
  await bulk.getByRole('button',{name:'Lưu tất cả',exact:true}).click()
  await bulk.getByRole('alert').waitFor()
  assert.equal(await bulk.getByLabel('Họ và tên',{exact:true}).count(),1)
  assert.equal(await bulk.getByLabel('Họ và tên',{exact:true}).inputValue(),'V21 Duplicate '+suffix)
  assert(!(await personByName('V21 Duplicate '+suffix)))
  assert.deepEqual((await links(old.id)).map(x=>x.person_a).sort(),[f.id,m.id].sort())
  ok('Mobile bulk: existing profile reused, duplicate rank row retained without orphan')
  await bulk.getByRole('button',{name:/Hủy|Huỷ/}).click()
  await open(p,orphan.id);await p.getByRole('button',{name:'Thêm nhiều anh/chị/em',exact:true}).click();await bulk.waitFor()
  await bulk.getByLabel('Họ và tên',{exact:true}).nth(0).fill('V21 First Draft '+suffix)
  await bulk.getByLabel('Họ và tên',{exact:true}).nth(1).fill('V21 Second Draft '+suffix)
  await bulk.getByRole('button',{name:'Lưu nháp',exact:true}).click();await bulk.waitFor({state:'detached'})
  assert.equal((await rows('vippro_sibling_drafts?anchor_id=eq.'+orphan.id)).length,2)
  assert(!(await personByName('V21 First Draft '+suffix)))
  ok('Bulk with unknown parents saves two drafts, no false people or links')
  await ctx.close()
  fs.writeFileSync('v21-extra-report.json',JSON.stringify({passed:report,failed:[]},null,2))
 }catch(e){console.error('FAILED',e.message);if(p)await snapshot(p,'21-extra-failure').catch(()=>{});fs.writeFileSync('v21-extra-report.json',JSON.stringify({passed:report,failed:[e.message]},null,2));process.exitCode=1}finally{await browser.close()}
})()
