/* eslint-disable @typescript-eslint/no-require-imports -- Standalone Node.js CommonJS browser integration test. */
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
 let ctx,p,form
 try{
  const f=await create('V2 Cha '+suffix,'male',1960),m=await create('V2 Mẹ '+suffix,'female',1962),other=await create('V2 Mẹ Khác '+suffix,'female',1965),root=await create('V2 Anh Không Cha Mẹ '+suffix,'male',1985)
  await rpc(body(f.id,'spouse',m.id));fs.writeFileSync('v2-fixture.json',JSON.stringify({f,m,other,root,suffix}))
  ;({ctx,p}=await login(browser,'admin'))
  await open(p,f.id);await snapshot(p,'01-family-actions')
  form=await entry(p,'+ Thêm con')
  await newPerson(form,'V2 Con Đầu '+suffix,'female','1993','1')
  assert(await form.getByRole('radio',{name:new RegExp(m.full_name)}).isChecked())
  await snapshot(p,'02-default-parent');await save(form)
  const c1=await personByName('V2 Con Đầu '+suffix);assert(c1);assert.equal(c1.birth_order,1);assert.equal((await links(c1.id)).length,2)
  ok('Single child defaults to one spouse; rank 1 saved with two parents')
  await p.getByRole('button',{name:'Thêm nhiều con',exact:true}).click()
  await p.locator('#bulk-spouse').waitFor()
  assert.equal(await p.locator('#bulk-spouse').inputValue(),m.id)
  await until(async()=> (await p.locator('input[id^=child-birth-order-]').first().inputValue())==='2','automatic rank loads')
  assert.equal(await p.locator('input[id^=child-birth-order-]').first().inputValue(),'2')
  await p.locator('input[id^=child-name-]').first().fill('V2 Trùng Thứ Tự '+suffix)
  await p.locator('input[id^=child-birth-order-]').first().fill('1')
  await p.getByRole('button',{name:/Thêm dòng/}).click()
  await p.locator('input[id^=child-name-]').nth(1).fill('V2 Con Thứ Hai '+suffix)
  await p.locator('input[id^=child-birth-order-]').nth(1).fill('2')
  await p.getByRole('button',{name:'Lưu tất cả',exact:true}).click()
  await until(async()=>await p.locator('input[id^=child-name-]').count()===1,'failed row not retained')
  assert.equal(await p.locator('input[id^=child-name-]').first().inputValue(),'V2 Trùng Thứ Tự '+suffix)
  assert(!(await personByName('V2 Trùng Thứ Tự '+suffix)))
  const c2=await personByName('V2 Con Thứ Hai '+suffix);assert(c2);assert.equal((await links(c2.id)).length,2)
  await snapshot(p,'03-bulk-partial');ok('Bulk preselects spouse, no default rank, duplicate row rejected and retained')
  await p.getByRole('button',{name:/Hủy|Huỷ/}).last().click()
  await open(p,f.id)
  await p.getByRole('button',{name:'Sắp xếp thứ tự sinh',exact:true}).click()
  const orderSection=p.getByRole('region',{name:'Sắp xếp thứ tự sinh'})
  await orderSection.getByRole('spinbutton',{name:new RegExp(c1.full_name)}).fill('2')
  assert(await orderSection.getByRole('button',{name:'Lưu',exact:true}).isDisabled())
  await orderSection.getByRole('spinbutton',{name:new RegExp(c2.full_name)}).fill('1')
  await snapshot(p,'04-order-editor');await save(orderSection)
  assert.equal((await personByName(c1.full_name)).birth_order,2)
  assert.equal((await personByName(c2.full_name)).birth_order,1)
  ok('Order editor rejects duplicate and atomically swaps ranks')
  const oldChild=await create('V2 Con Có Mẹ Khác '+suffix,'female',1997)
  await rpc(body(oldChild.id,'mother',other.id))
  await open(p,f.id);form=await entry(p,'+ Thêm con')
  await form.getByLabel('Tìm người thân',{exact:true}).fill('V2 Con Có Mẹ Khác')
  await form.getByRole('button',{name:new RegExp(oldChild.full_name)}).click()
  await until(async()=>await form.getByRole('radio',{name:new RegExp(other.full_name)}).isChecked().catch(()=>false),'existing other parent not preselected')
  assert(!await form.getByRole('radio',{name:new RegExp(m.full_name)}).isChecked())
  await snapshot(p,'05-existing-parent');await save(form)
  assert.deepEqual((await links(oldChild.id)).map(r=>r.person_a).sort(),[f.id,other.id].sort())
  ok('Existing child keeps actual other parent instead of spouse suggestion')
  await rpc(body(f.id,'spouse',other.id))
  await open(p,f.id);form=await entry(p,'+ Thêm con')
  await newPerson(form,'V2 Nhiều Vợ '+suffix,'male','2000')
  assert(await form.getByRole('button',{name:'Lưu',exact:true}).isDisabled())
  await form.getByRole('radio',{name:'Chưa xác định cha/mẹ còn lại',exact:true}).check()
  await save(form);const unknown=await personByName('V2 Nhiều Vợ '+suffix);assert.equal((await links(unknown.id)).length,1)
  ok('Multiple spouses force explicit choice; unknown still allowed')
  const third=await create('V2 Mẹ Không Kết Hôn '+suffix,'female',1968)
  await open(p,f.id);await p.getByRole('button',{name:'Thêm nhiều con',exact:true}).click()
  await p.locator('#bulk-spouse').selectOption('other')
  const bulk=p.locator('fieldset').filter({has:p.locator('#bulk-spouse')})
  await bulk.locator('select').nth(1).selectOption('existing')
  await bulk.getByRole('textbox',{name:'Tìm người thân'}).fill(third.full_name)
  await bulk.getByRole('button',{name:new RegExp(third.full_name)}).click()
  await p.locator('input[id^=child-name-]').first().fill('V2 Con Cha Mẹ Khác '+suffix)
  await p.getByRole('button',{name:'Lưu tất cả',exact:true}).click()
  await until(async()=>Boolean(await personByName('V2 Con Cha Mẹ Khác '+suffix)),'bulk alternate parent missing')
  const extraChild=await personByName('V2 Con Cha Mẹ Khác '+suffix)
  assert.deepEqual((await links(extraChild.id)).map(r=>r.person_a).sort(),[f.id,third.id].sort())
  ok('Bulk can select non-spouse existing parent without invented marriage')
  await ctx.close()
  ;({ctx,p}=await login(browser,'editor',{width:390,height:844}))
  await open(p,root.id);form=await entry(p,'+ Thêm anh/chị/em')
  await form.getByRole('combobox',{name:'Là anh/chị/em'}).selectOption('younger_sister')
  await newPerson(form,'V2 Em Gái Nháp '+suffix,'female','1990','2')
  assert(await form.getByRole('button',{name:'Lưu',exact:true}).isDisabled())
  await form.getByRole('button',{name:'Lưu nháp',exact:true}).click()
  await form.waitFor({state:'detached'});assert(!(await personByName('V2 Em Gái Nháp '+suffix)))
  await p.getByRole('button',{name:'Tiếp tục khai báo',exact:true}).waitFor();await snapshot(p,'06-draft')
  await p.getByRole('button',{name:'Tiếp tục khai báo',exact:true}).click()
  form=p.getByRole('region',{name:'Thêm người thân'});await form.waitFor()
  const shared=form.getByRole('group',{name:'Chọn cha mẹ chung thực tế'})
  await shared.locator('select').first().selectOption('new')
  await shared.locator('input').nth(0).fill('V2 Ông '+suffix)
  await shared.locator('input').nth(1).fill('1955')
  await shared.locator('select').last().selectOption('new')
  await shared.locator('input').nth(2).fill('V2 Bà '+suffix)
  await shared.locator('input').nth(3).fill('1958')
  await snapshot(p,'07-shared-parents');await save(form)
  const sis=await personByName('V2 Em Gái Nháp '+suffix);assert(sis)
  assert.equal((await links(sis.id)).length,2);assert.equal((await links(root.id)).length,2)
  assert.equal((await rows('vippro_sibling_drafts?anchor_id=eq.'+root.id)).length,0)
  await p.getByText(new RegExp(sis.full_name)).first().waitFor()
  ok('Editor mobile saves draft then completes sibling with two inline shared parents')
  await p.goto(base+'/dashboard/quality');await p.getByRole('heading',{name:'Kiểm tra gia phả'}).waitFor();await snapshot(p,'08-quality')
  ok('Editor quality report loads')
  await ctx.close()
  ;({ctx,p}=await login(browser,'member'))
  await p.goto(base+'/dashboard/members/'+f.id);await p.waitForTimeout(1000)
  assert.equal(await p.getByRole('button',{name:'+ Thêm con',exact:true}).count(),0)
  assert.equal(await p.getByRole('button',{name:'Sắp xếp thứ tự sinh',exact:true}).count(),0)
  await p.goto(base+'/dashboard/quality');await p.waitForURL(/\/dashboard(?:\/?$)/)
  assert.deepEqual((await api('member','GET','vippro_sibling_drafts')).data,[])
  ok('Member sees family but no add/order/draft/quality access')
  await ctx.close()
  fs.writeFileSync('v2-ui-report.json',JSON.stringify({passed:report,failed:[]},null,2))
 }catch(e){console.error('FAILED',e.message);if(p)await snapshot(p,'failure').catch(()=>{});fs.writeFileSync('v2-ui-report.json',JSON.stringify({passed:report,failed:[e.message]},null,2));process.exitCode=1}
 finally{await browser.close()}
})()
