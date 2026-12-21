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
async function snapshot(p,name){await p.screenshot({path:'screenshots/v21-'+name+'.png',fullPage:true})}
async function marriage(a,b){
 const r=await rows('relationships?type=eq.marriage')
 return r.filter(x=>(x.person_a===a&&x.person_b===b)||(x.person_a===b&&x.person_b===a))
}
async function parentForm(p,kind,name,year){
 const form=await entry(p,kind)
 await form.getByRole('radio',{name:'Tạo hồ sơ người mới'}).check()
 await form.getByLabel('Họ và tên',{exact:true}).first().fill(name)
 if(year) await form.getByLabel('Năm sinh (tùy chọn)',{exact:true}).first().fill(year)
 return form
}
;(async()=>{
 await refreshTokens()
 const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--disable-dev-shm-usage']})
 let p,ctx
 try{
  const anchor=await create('V21 Người Gốc '+suffix,'male',1990)
  const isolated=await create('V21 Nhánh Riêng '+suffix,'female',1980)
  ;({p,ctx}=await login(browser,'editor'))
  await open(p,anchor.id)
  let form=await parentForm(p,'+ Thêm bố','V21 Ông Bố '+suffix,'1960');await save(form)
  const father=await personByName('V21 Ông Bố '+suffix)
  await open(p,anchor.id)
  form=await parentForm(p,'+ Thêm mẹ','V21 Bà Mẹ '+suffix,'1962');await snapshot(p,'01-parent');await save(form)
  const mother=await personByName('V21 Bà Mẹ '+suffix)
  assert(father&&mother);assert.equal((await marriage(father.id,mother.id)).length,1);assert.equal((await links(anchor.id)).length,2)
  ok('Editor enters father then mother once; one automatic marriage')
  await open(p,father.id)
  await p.getByRole('button',{name:'Ghi chú',exact:true}).click()
  await p.getByLabel('Ghi chú mối quan hệ',{exact:false}).fill('Vợ cả')
  await p.getByRole('button',{name:'Lưu',exact:true}).click()
  await until(async()=>(await marriage(father.id,mother.id))[0].note==='Vợ cả','wife note not saved')
  ok('Marriage note edited without unlinking children')
  const half=await create('V21 Người Con Khác '+suffix,'male',1993)
  await rpc(body(half.id,'father',father.id))
  await open(p,half.id);form=await parentForm(p,'+ Thêm mẹ','V21 Bà Hai '+suffix,'1965')
  await form.getByRole('button',{name:'Lưu',exact:true}).click()
  await form.getByRole('button',{name:'Kết nối vợ/chồng',exact:true}).waitFor()
  assert(!(await personByName('V21 Bà Hai '+suffix)))
  await snapshot(p,'02-conflict')
  await form.getByRole('button',{name:'Kết nối vợ/chồng',exact:true}).click();await form.waitFor({state:'detached'})
  const second=await personByName('V21 Bà Hai '+suffix)
  assert(second);assert.equal((await marriage(father.id,second.id)).length,1)
  assert.deepEqual((await links(half.id)).map(x=>x.person_a).sort(),[father.id,second.id].sort())
  ok('Second-wife conflict is confirmed in same form, no orphan, correct mother')
  await open(p,anchor.id)
  await p.getByRole('button',{name:'Thêm nhiều anh/chị/em',exact:true}).click()
  const bulk=p.getByRole('region',{name:'Thêm nhiều anh/chị/em'})
  await bulk.waitFor()
  assert.equal(await bulk.getByRole('checkbox',{checked:true}).count(),4)
  await bulk.getByLabel('Họ và tên',{exact:true}).nth(0).fill('V21 Em Ruột '+suffix)
  await bulk.getByLabel('Thứ tự sinh trong gia đình',{exact:true}).nth(0).fill('2')
  await bulk.getByLabel('Họ và tên',{exact:true}).nth(1).fill('V21 Em Cùng Cha '+suffix)
  await bulk.getByRole('checkbox',{name:mother.full_name,exact:true}).nth(1).uncheck()
  await bulk.locator('select').filter({has: p.locator('option[value="'+second.id+'"]')}).selectOption(second.id)
  await snapshot(p,'03-bulk')
  await bulk.getByRole('button',{name:'Lưu tất cả',exact:true}).click();await bulk.waitFor({state:'detached'})
  const sis=await personByName('V21 Em Ruột '+suffix),halfSis=await personByName('V21 Em Cùng Cha '+suffix)
  assert.deepEqual((await links(sis.id)).map(x=>x.person_a).sort(),[father.id,mother.id].sort())
  assert.deepEqual((await links(halfSis.id)).map(x=>x.person_a).sort(),[father.id,second.id].sort())
  ok('Bulk siblings default parents, per-row half-sibling alternate parent, correct links')
  await p.goto(base+'/dashboard/members?view=tree&rootId='+father.id)
  await p.getByText(mother.full_name,{exact:true}).first().waitFor()
  await p.getByText(second.full_name,{exact:true}).first().waitFor()
  assert.equal(await p.getByText(isolated.full_name,{exact:true}).count(),0)
  assert.equal(await p.locator('#export-container').first().getByText(/^Con của:/).count(),2,'must form exactly two parent groups even when edge insertion order differs')
  await snapshot(p,'04-tree')
  ok('Tree shows both spouses and grouped children in selected branch')
  await p.getByRole('button',{name:/Phạm vi hiển thị/}).first().click()
  await p.getByRole('option',{name:'Toàn bộ gia phả',exact:true}).click()
  await p.getByText(isolated.full_name,{exact:true}).first().waitFor()
  ok('Entire family scope shows disconnected branch')
  await p.goto(base+'/dashboard/members?view=mindmap&rootId='+father.id)
  await p.getByRole('button',{name:father.full_name,exact:true}).waitFor()
  await p.getByText(new RegExp(second.full_name)).first().waitFor()
  await snapshot(p,'05-mindmap')
  ok('Mindmap uses actual mother group labels')
  await p.goto(base+'/dashboard/members?view=bubble&rootId='+father.id)
  await p.locator('.bubble-node').first().waitFor({timeout:20000})
  await until(async()=> (await p.locator('.bubble-node').evaluateAll(el=>el.map(x=>x.getAttribute('aria-label')).join(' '))).includes(second.full_name),'bubble spouse missing')
  await snapshot(p,'06-bubble')
  ok('Bubble shows correct family unit')
  await ctx.close()
  ;({p,ctx}=await login(browser,'member',{width:390,height:844}))
  await p.goto(base+'/dashboard/members/'+anchor.id)
  await p.waitForTimeout(800)
  assert.equal(await p.getByRole('button',{name:'Thêm nhiều anh/chị/em',exact:true}).count(),0)
  assert.equal(await p.getByRole('button',{name:'Ghi chú',exact:true}).count(),0)
  ok('Member cannot access bulk edit or spouse-note editing')
  await ctx.close()
  fs.writeFileSync('v21-ui-report.json',JSON.stringify({passed:report,failed:[]},null,2))
 }catch(e){console.error('FAILED',e.message);if(p)await snapshot(p,'failure').catch(()=>{});fs.writeFileSync('v21-ui-report.json',JSON.stringify({passed:report,failed:[e.message]},null,2));process.exitCode=1}finally{await browser.close()}
})()
