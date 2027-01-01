'use strict';
const $=id=>document.getElementById(id), esc=x=>String(x??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const params=new URLSearchParams(location.search);
const scanner=params.get('mode')==='scan'||location.pathname.startsWith('/DIEMDANH/'), guest=params.get('mode')==='roadmap';
const total=levels.flatMap(l=>l.tasks).length;
const norm=x=>String(x).toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replace(/đ/g,'d');
const btn=(text,act,id='',style='ghost')=>'<button type="button" class="'+style+'" data-act="'+act+'" data-id="'+esc(id)+'">'+esc(text)+'</button>';
const link=(text,url)=>/^https?:\/\/[^\s]+$/i.test(url)?'<a href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">'+esc(text)+' ↗</a>':'';
const time=at=>new Date(at).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'});
const clb='https://script.google.com/macros/s/AKfycbwEvQOyxUT1h1O4LcYwvwvSPJyipXVuSqB9RVAjScSz3iu6hiQLRHacfy0GJ7v2fYE90A/exec';
let role=scanner||params.get('mode')==='teacher'?'teacher':'student',club=params.get('club')||'',session='',data=null,page='',level=0,uid='',busy=false,cam,checking=false,expires,viewOnly=false;
let catalog=[],members=[],lookup=0,readAt=0,queue=[],generation=0;
const modal=$('modal');
const status=t=>{$('status').textContent=t};
function show(title,html){
 $('body').innerHTML='<h2>'+esc(title)+'</h2>'+html;$('error').textContent='';if(!modal.open)modal.showModal();modal.scrollTop=0;
}
$('close').onclick=()=>{if(!busy)modal.close()};
modal.oncancel=e=>{if(busy)e.preventDefault()};
modal.onclose=()=>{$('body').replaceChildren()};
async function run(job){
 if(busy)return;
 busy=true;status('Đang xử lý…');$('error').textContent='';
 const submit=modal.querySelector('button:not([type])');
 if(submit)submit.disabled=true;
 try{await job();if($('status').textContent==='Đang xử lý…')status('')}
 catch(e){
  const msg=e.name==='TypeError'||e.name==='TimeoutError'?'Không kết nối được. Kiểm tra mạng và thử lại.':e.message;
  if(/Phiên đã hết hạn/.test(msg))await leave();
  if(modal.open){$('error').textContent=msg;status('')}else status(msg);
 }finally{if($('login')){for(const el of $('login').elements)el.disabled=false;if(memberPicker&&!club)memberPicker.input.disabled=memberPicker.open.disabled=true;}busy=false;if(submit)submit.disabled=false}
}
async function request(url,body,keepalive=false){
 const r=await fetch(url,{keepalive,credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(65000),...(body?{method:'POST',body:JSON.stringify(body)}:{})});
 if(!r.ok)throw Error('Máy chủ chưa sẵn sàng.');
 let d;try{d=await r.json()}catch{throw Error('Kiểm tra URL triển khai Web App và quyền truy cập.')}
 if(!d.ok)throw Error(d.error||'Yêu cầu không thành công.');
 return d;
}
function api(action,extra={}){
 if(!endpoint)throw Error('Máy chủ chưa được triển khai. Bạn vẫn có thể xem giáo trình.');
 return request(endpoint,{club,session,action,...extra});
}
const deviceKey='pqq-training-device-v2';
let deviceStore,deadline=0;
function theme(){
 const teacher=role==='teacher'&&!viewOnly;
 document.body.dataset.role=teacher?'teacher':'student';
 document.querySelector('.brand small').textContent=viewOnly?'GIÁO TRÌNH':teacher?'GIÁO VIÊN':'VÕ SINH';
 document.querySelector('meta[name="theme-color"]').content=teacher?'#313779':'#133e36';
}
function stored(store){
 try{return JSON.parse(store.getItem(deviceKey)||'null')}catch{return null}
}
function expire(){
 clearTimeout(expires);
 if(!session)return;
 const remaining=deadline-Date.now();
 if(remaining<=0)return leave().then(()=>status('Đã hết phiên. Vui lòng đăng nhập lại.'));
 expires=setTimeout(expire,Math.min(remaining,86400000));
}
function rememberDevice(account,remember,who){
 deadline=account.until||Date.now()+89*60000;
 const record={session,club,role,until:deadline,who:who||''};
 try{
  const prev=stored(localStorage);
  if(prev&&prev.session!==session){
   if(!remember)localStorage.removeItem(deviceKey);
   request(endpoint,{action:'logout',club:prev.club,session:prev.session},true).catch(()=>{});
  }
  sessionStorage.removeItem(deviceKey);
  deviceStore=remember?localStorage:sessionStorage;
  deviceStore.setItem(deviceKey,JSON.stringify(record));
  const route=new URL(location.href);if(!scanner||role==='student')route.searchParams.set('mode',role);route.searchParams.delete('profile');route.searchParams.delete('club');history.replaceState(null,'',route.href);
 }catch{deviceStore=null;status('Trình duyệt chặn lưu phiên. Bạn sẽ cần đăng nhập lại khi tải trang.')}
}
async function enter(){
 const token=session;
 await sync();
 if(!session||token!==session||!data)return;
 role=data.teacher?'teacher':'student';uid=data.teacher?'':data.people[0].uid;
 queue=data.teacher?loadQueue():[];level=currentLevel(person(uid));
 page=data.teacher?(scanner?'scan':'inbox'):'path';
 readAt=Number(localStorage.getItem('pqq-read:'+uid)||0);
 deadline=data.until||deadline;expire();render();
}
function restore(){
 if(guest)return false;
 for(const store of [sessionStorage,localStorage]){
  const d=stored(store);
  if(!d)continue;
  if(!/^[a-f0-9]{64}$/.test(d.session)||!(d.until>Date.now())){store.removeItem(deviceKey);continue}
  if((club&&String(d.club)!==club)||(params.get('profile')&&d.who!==params.get('profile'))||
   (((scanner&&params.get('mode')!=='student')||params.get('mode')==='teacher')&&d.role!=='teacher')||(params.get('mode')==='student'&&d.role!=='student'))continue;
  deviceStore=store;role=d.role;club=d.club;session=d.session;deadline=d.until;theme();return true
 }
 return false
}
function checkDevice(){
 if(session&&deviceStore&&stored(deviceStore)?.session!==session)leave(false);
 else if(session&&Date.now()>=deadline)expire()
}
window.addEventListener('storage',e=>{if(e.key===deviceKey||e.key===null)checkDevice()});
window.addEventListener('pageshow',checkDevice);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkDevice()});
function entry(){
 viewOnly=false;theme();
 $('actions').innerHTML=btn('Xem giáo trình','preview');
 $('main').innerHTML='<div class="login"><div class="hero"><span class="eyebrow">PHẬT QUANG QUYỀN · PQQ</span><h1>'+(scanner?'Điểm danh<br>tại võ đường':'Lộ trình<br>luyện tập')+'</h1><p>'+(scanner?'Đăng nhập quản trị CLB để quét thẻ. Mỗi võ sinh được ghi một lần trong mỗi buổi.':'Theo dõi từng cấp đai, nộp bài tập và xem nhận xét của giáo viên.')+'</p><div class="line"><div class="stat"><b>19</b><small>Cấp đai</small></div><div class="stat"><b>'+total+'</b><small>Mục luyện tập</small></div></div></div><section class="panel"><nav>'+btn('Võ sinh','student','',role==='student'?'active':'')+btn('Giáo viên','teacher','',role==='teacher'?'active':'')+'</nav><h2>'+(role==='teacher'?'Quản trị CLB':'Luyện tập ngay')+'</h2><form id="login">'+field('club','Võ đường','Tìm tên, số CLB hoặc miền…')+(role==='student'?field('member','Võ sinh','Tìm tên hoặc mã võ sinh…'):'')+'<button type="button" id="syncLists" class="refreshLists">↻ Cập nhật danh sách</button><label>'+(role==='teacher'?'Mật khẩu quản trị CLB':'Mật khẩu hoặc mã giáo viên cấp')+'<input type="password" id="secret" maxlength="256" required autocomplete="off"></label><label class="remember"><input id="remember" type="checkbox" checked>Ghi nhớ đăng nhập tối đa 30 ngày</label><small>Bỏ chọn trên máy dùng chung. Phiên tạm kéo dài tối đa 90 phút trong thẻ này.</small><button>Đăng nhập</button></form><p>'+(role==='teacher'?'Dùng mật khẩu của đúng võ đường trên CLBX.':'Chưa có mã? Nhờ giáo viên chọn tên bạn trong mục Võ sinh rồi bấm Mật khẩu → Cấp mã mới.')+'</p></section></div>';
 ++lookup;rosterJob=null;
 clubPicker=picker('club',id=>{club=id;$('secret').value='';populate()});
 memberPicker=$('member')?picker('member',()=>{$('secret').value=''}):null;
 paintClubs();
 if(!catalog.length||Date.now()-lastClubCheck>=180000)directory();
 $('syncLists').onclick=async e=>{
  const button=e.currentTarget;button.disabled=true;button.textContent='Đang cập nhật…';
  try{await Promise.all([directory(true),populate(false)])}
  finally{button.disabled=false;button.textContent='↻ Cập nhật danh sách'}
 };
  $('login').onsubmit=e=>{
  e.preventDefault();
  if(!$('club').value||$('club').value!==club){clubPicker.input.focus();return}
  if(memberPicker&&!$('member').value){memberPicker.input.focus();return}
  const remember=$('remember').checked,pw=$('secret').value,who=$('member')?.value;$('secret').value='';
  run(async()=>{
   for(const el of $('login').elements)el.disabled=true;
   const account=role==='teacher'?await api('teacher',{remember,token:(await request(clb,{action:'login',id:club,password:pw})).token}):await api('student',{remember,uid:who,pin:pw});
   session=account.session;
   rememberDevice(account,remember,who);
   await enter();
   if(!account.until)status("Máy chủ cũ chỉ hỗ trợ phiên tối đa 90 phút. Đăng nhập lại sau khi nâng cấp.");
  });
 };
 populate();
}

const clean=s=>norm(s).replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const clubCache='pqq-directory-3',rosterCache=id=>'pqq-roster-3:'+id;
function cacheRead(key){
 try{
  const d=JSON.parse((key===clubCache?localStorage:sessionStorage).getItem(key));
  if(d&&Date.now()-d.at<(key===clubCache?86400000:3600000)&&Array.isArray(d.rows))return d.rows
 }catch{}
 return null
}
function cacheWrite(key,rows){
 try{(key===clubCache?localStorage:sessionStorage).setItem(key,JSON.stringify({rows,at:Date.now()}))}catch{}
}
function asClubs(rows){
 const ids=new Set();
 if(!Array.isArray(rows)||!rows.length)throw Error('Danh mục trống');
 return rows.map(c=>{
  const id=String(c.id);
  if(!/^[1-9]\d{0,2}$/.test(id)||ids.has(id)||!String(c.name||'').trim())throw Error('Danh mục chưa hợp lệ');
  ids.add(id);
  return {id,name:String(c.name).trim(),region:String(c.region||'')}
 })
}
function field(id,label,placeholder){
 return '<div class="pick"><label for="'+id+'Text">'+label+'</label><div class="searchbox"><input id="'+id+'Text" type="search" required role="combobox" autocomplete="off" autocapitalize="off" spellcheck="false" aria-expanded="false" aria-autocomplete="list" aria-controls="'+id+'List" placeholder="'+placeholder+'"><button type="button" aria-label="Mở danh sách '+label.toLowerCase()+'" id="'+id+'Open">⌄</button></div><input type="hidden" id="'+id+'"><div class="matches" role="listbox" aria-label="'+label+'" id="'+id+'List" hidden></div><small role="status" id="'+id+'Hint"></small></div>'
}
function picker(id,change){
 const input=$(id+'Text'),value=$(id),list=$(id+'List'),hint=$(id+'Hint'),open=$(id+'Open');
 let rows=[],active=-1,options=[],empty='Chưa có dữ liệu';
 function close(){list.hidden=true;input.setAttribute('aria-expanded','false');input.removeAttribute('aria-activedescendant');active=-1}
 function mark(){
  for(const [i,el] of [...list.children].entries())el.setAttribute('aria-selected',String(i===active));
  const el=list.children[active];
  if(el){input.setAttribute('aria-activedescendant',el.id);el.scrollIntoView({block:'nearest'})}
  else input.removeAttribute('aria-activedescendant')
 }
 function draw(){
  const q=value.value?'':clean(input.value);
  const words=q.split(' ');
  options=rows.filter(r=>words.every(w=>r.search.includes(w)));
  if(q)options.sort((a,b)=>Number(b.id===q)-Number(a.id===q)||Number(b.key.startsWith(q))-Number(a.key.startsWith(q)));
  list.replaceChildren(...options.map((r,i)=>{
   const el=document.createElement('div');el.id=id+'Row'+i;el.setAttribute('role','option');
   const title=document.createElement('b'),meta=document.createElement('small');
   title.textContent=r.title;meta.textContent=r.detail;el.append(title,meta);
   el.onmousedown=e=>e.preventDefault();el.onclick=()=>select(r);return el
  }));
  if(!options.length)list.textContent=rows.length?'Không có kết quả. Thử từ khóa khác.':empty;
  active=value.value?options.findIndex(r=>r.id===value.value):-1;
  input.setAttribute('aria-expanded','true');list.hidden=false;list.scrollTop=0;mark()
 }
 function select(r){
  if(busy)return;
  const prior=value.value;
  value.value=r.id;input.value=r.label;input.setCustomValidity('');close();
  if(prior!==r.id)change(r.id);input.blur()
 }
 input.onfocus=()=>{input.select();draw()};
 input.onclick=()=>{if(list.hidden)draw();if(value.value)input.select()};
 input.onblur=()=>{setTimeout(()=>{if(document.activeElement!==input)close()},140)};
 open.onmousedown=e=>e.preventDefault();
 open.onclick=()=>{if(!list.hidden)return close();input.focus();draw()};
 input.oninput=()=>{
  const old=value.value;value.value='';input.setCustomValidity('Chọn một kết quả trong danh sách.');
  if(old)change('');draw()
 };
 input.onkeydown=e=>{
  if(e.isComposing)return;
  if(e.key==='Escape'){e.preventDefault();close();return}
  if(['ArrowDown','ArrowUp'].includes(e.key)){
   e.preventDefault();if(list.hidden)draw();
   if(options.length){active=e.key==='ArrowDown'?(active+1)%options.length:active<=0?options.length-1:active-1;mark()}
  }else if(e.key==='Enter'&&!list.hidden){
   e.preventDefault();const choice=options[Math.max(0,active)];if(choice)select(choice)
  }else if(e.key==='Tab'&&!value.value&&!list.hidden&&options.length===1)select(options[0])
 };
 return {
  input,open,hint,close,
  reset(){value.value='';input.value='';input.setCustomValidity('');close()},
  update(items,wanted,message){
   empty=message;
   rows=items.map(r=>({...r,key:clean(r.title),search:clean(r.title+' '+r.detail+' '+r.id)}));
   const before=value.value;
   const match=rows.find(r=>r.id===(before||(!input.value&&wanted)));
   if(match){input.value=match.label;value.value=match.id;input.setCustomValidity('')}
   else if(before){this.reset();change('');$('secret').value=''}
   if(!list.hidden)draw()
  }
 }
}
let clubPicker,memberPicker,clubJob,rosterJob,rosterFor='',lastCheck=0,lastClubCheck=0;
function paintClubs(note){
 if(!clubPicker||!clubPicker.input.isConnected)return;
 clubPicker.update(catalog.map(c=>({id:c.id,title:c.id+'. '+c.name,detail:c.region,label:c.id+'. '+c.name})),club,'Đang tải võ đường…');
 clubPicker.hint.textContent=note||(catalog.length?catalog.length+' võ đường · Tìm theo tên, số hoặc miền':'Đang tải danh sách…')
}
function paintMembers(note){
 if(!memberPicker||!memberPicker.input.isConnected)return;
 memberPicker.update(members.map(m=>({id:m.id,title:m.n,detail:[m.belt,m.id.slice(-5)].filter(Boolean).join(' · '),label:m.n+' · '+m.id.slice(-5)})),params.get('profile'),'Đang kiểm tra danh sách…');
 memberPicker.hint.textContent=note||(members.length?members.length+' võ sinh · Tìm theo tên hoặc mã':'Chưa có hồ sơ có mã. Liên hệ giáo viên để kiểm tra.')
}
async function directory(force=false){
 if(clubJob)return clubJob;
 lastClubCheck=Date.now();

 const live=request(clb+'?action=clubs').then(d=>asClubs(d.clubs));
 let done=false;
 const fromFile=async url=>{
  const r=await fetch(url,{cache:'no-cache',credentials:'omit',signal:AbortSignal.timeout(8000)});
  if(!r.ok)throw Error('JSON');
  return asClubs(await r.json())
 };
 if(!catalog.length&&!force){
  fromFile('clubs.json').catch(()=>fromFile('https://raw.githubusercontent.com/lelevietnam99/PQQ-LUYENTAP/main/clubs.json')).then(rows=>{
   if(done||catalog.length)return;
   catalog=rows;cacheWrite(clubCache,rows);paintClubs()
  }).catch(()=>{})
 }
 clubJob=live.then(rows=>{
  done=true;catalog=rows;cacheWrite(clubCache,rows);paintClubs(force?'Đã cập nhật '+rows.length+' võ đường.':'')
 }).catch(async()=>{
  try{
   const latest=await fromFile('https://raw.githubusercontent.com/lelevietnam99/PQQ-LUYENTAP/main/clubs.json');
   done=true;catalog=latest;cacheWrite(clubCache,latest);
  }catch{}
  paintClubs(catalog.length?'Đang dùng danh sách đã lưu.':'Chưa tải được võ đường. Bấm Cập nhật danh sách.')
 }).finally(()=>{clubJob=null});
 return clubJob
}
function populate(reset=true){
 const current=memberPicker,id=club;
 if(!current)return;
 if(!reset&&rosterJob&&rosterFor===id)return rosterJob;
 const i=++lookup;
 if(reset){
  current.reset();members=id?cacheRead(rosterCache(id))||[]:[];
  current.input.disabled=current.open.disabled=!id;
  paintMembers(!id?'Chọn võ đường trước.':members.length?'Đang kiểm tra thay đổi…':'Đang tải, bạn có thể gõ tên trước…')
 }
 if(!id){rosterJob=null;return}
 lastCheck=Date.now();rosterFor=id;
 const valid=()=>i===lookup&&current===memberPicker&&current.input.isConnected&&id===club;
 rosterJob=request(clb+'?action=view&id='+encodeURIComponent(id)).then(d=>{
  if(!valid())return;
  if(String(d.club.id)!==id)throw Error('Sai võ đường');
  const key=r=>d.fields.find(f=>f.role===r)?.key;
  const name=key('name'),belt=key('belt');
  if(!name||!Array.isArray(d.rows))throw Error('Sai định dạng');
  members=d.rows.filter(r=>/^p[a-f0-9]{24}$/.test(r.profileKey)&&r.values[name]).map(r=>({id:r.profileKey,n:String(r.values[name]),belt:String(r.values[belt]||'')}));
  cacheWrite(rosterCache(id),members);paintMembers()
 }).catch(()=>{if(valid())paintMembers(members.length?'Đang dùng bản đã lưu. Bấm Cập nhật danh sách để thử lại.':'Chưa tải được võ sinh. Bấm Cập nhật danh sách để thử lại.')})
 .finally(()=>{if(i===lookup)rosterJob=null});
 return rosterJob
}
function checkLists(){
 if(document.hidden||busy||session||!$('login'))return;
 if(Date.now()-lastClubCheck>=180000)directory(true);
 if(memberPicker&&club&&Date.now()-lastCheck>=65000)populate(false)
}
setInterval(checkLists,15000);
document.addEventListener('visibilitychange',checkLists);
window.addEventListener('online',checkLists);
async function leave(revoke=true){
 clearTimeout(expires);generation++;const old=session;
 if(old&&deviceStore&&stored(deviceStore)?.session===old)deviceStore.removeItem(deviceKey);
 if(old&&revoke)request(endpoint,{action:'logout',club,session:old},true).catch(()=>{if(!session)status('Đã thoát trên máy này. Chưa xác nhận được với máy chủ.')});
 deviceStore=null;deadline=0;
 session='';data=null;uid='';page='';queue=[];modal.close();await stopCam();entry();
}
function preview(){
 viewOnly=true;page='path';level=0;uid='';
 data={people:[],tasks:[],works:[],ranks:[],visits:[],teacher:false};render();
}
async function sync(){
 const g=generation,d=await api('state');if(g===generation)data=d;
}
const currentLevel=p=>Math.min(18,Number(p?.belt?.match(/\d+/)?.[0]||0));
const person=id=>data.people.find(p=>p.uid===id);
const allTasks=()=>[...data.tasks,...levels.flatMap(l=>l.tasks)];
const work=(id,t)=>data.works.find(w=>w.uid===id&&w.task===t);
const title=id=>allTasks().find(t=>t.id===id)?.title||id;
const pending=()=>data.works.filter(w=>w.score==null).sort((a,b)=>b.at-a.at);
const dated=()=>data.works.filter(w=>w.score!=null).sort((a,b)=>b.graded-a.graded);
function render(){
 theme();
 const main=$('main');
 if(!data)return;
 const t=data.teacher,p=person(uid),count=t?pending().length:dated().filter(w=>w.graded>readAt).length+data.tasks.filter(x=>x.at>readAt).length;
 $('actions').innerHTML=viewOnly?btn('Đăng nhập','exit'):btn('🔔 Thông báo · '+count,'inbox','',count?'gold':'ghost')+btn('Đăng xuất','exit','','signout');
 const nav=t?[['inbox','Chấm điểm'],['members','Võ sinh & thẻ'],['path','Lộ trình'],['rank','Xếp hạng'],['scan','Điểm danh']]:[['path','Luyện tập'],['inbox','Nhận xét'],['rank','Xếp hạng'],['card','Thẻ của tôi'],['visits','Chuyên cần']];
 const stat=(n,label)=>'<div class="stat"><b>'+n+'</b><small>'+label+'</small></div>';
 const graded=dated().length;
 main.innerHTML='<section><div class="hero bar"><div><span class="eyebrow">'+esc(data.clubName||'PHẬT QUANG QUYỀN')+'</span><h1>'+esc(viewOnly?'Giáo trình':t?'Góc giáo viên':p.name)+'</h1><p>'+esc(viewOnly?'Chọn cấp đai để xem hướng dẫn.':t?'Theo dõi bài tập và chuyên cần':p.belt)+'</p></div><div class="line">'+(viewOnly?stat(total,'Mục luyện tập'):stat(t?data.people.length:data.works.length,t?'Võ sinh':'Đã nộp')+stat(pending().length,'Chờ chấm')+stat(graded,'Đã chấm'))+'</div></div>'+(viewOnly?'':'<nav>'+nav.map(([k,label])=>btn(label,k,'',page===k?'active':'')).join('')+btn('↻ Làm mới','refresh')+'</nav>')+'<div id="view"></div></section>';
 const view=$('view');
 if(page==='path')path(view);
 if(page==='inbox')inbox(view);
 if(page==='members')roster(view);
 if(page==='rank')ranking(view);
 if(page==='visits')visits(view);
 if(page==='scan')scannerView(view);
 if(page==='card')card(uid);
}
function path(v){
 const tasks=level===-1?data.tasks:levels[level].tasks;
 const summary=list=>list.filter(t=>work(uid,t.id)?.score!=null).length;
 const routes=[[-1,'Bài tập mới',data.tasks],...levels.map((l,i)=>[i,l.title,l.tasks])];
 const route=routes.map(([i,name,list])=>'<button data-act="level" data-id="'+i+'" class="'+(i===level?'active':'')+'"><span class="num">'+(i<0?'+':i)+'</span><span>'+esc(name.split(': ').at(-1))+'<br>'+(!uid?list.length+' mục':summary(list)+'/'+list.length)+'</span></button>').join('');
 const sel=data.teacher?'<label>Tiến độ của<select id="watch"><option value="">Xem giáo trình</option>'+data.people.map(p=>'<option value="'+p.uid+'">'+esc(p.name)+' · '+p.uid.slice(-5)+'</option>').join('')+'</select></label>'+btn('+ Thêm bài tập','add','','primary'):'';
 v.innerHTML='<div class="grid"><div class="route panel">'+route+'</div><section class="panel">'+sel+'<h2>'+esc(level===-1?'Bài tập mới':levels[level].title)+'</h2><p>'+esc(level===-1?'Bài bổ sung cho tất cả võ sinh ở mọi cấp đai.':levels[level].description)+'</p>'+(uid?'<progress max="'+(tasks.length||1)+'" value="'+summary(tasks)+'"></progress><small>'+summary(tasks)+'/'+tasks.length+' bài đã chấm · '+tasks.filter(t=>work(uid,t.id)).length+' bài đã nộp</small>':'')+'<div>'+tasks.map((t,i)=>{
  const w=work(uid,t.id);
  return '<article class="task"><div class="bar"><small>'+esc(t.group)+'</small>'+badge(w)+'</div><h3>'+(i+1)+'. '+esc(t.title)+'</h3><p>'+esc(t.description)+'</p><div class="strip">'+t.links.map(([label,url])=>link(label,url)).join('')+'</div>'+(w?'<p>'+link('Bài nộp lần '+w.attempt,w.url)+' · '+time(w.at)+'</p><p>'+esc(w.comment)+'</p>':'')+'<div>'+(viewOnly?btn('Luyện tập ngay','exit'):data.teacher?w?btn('Nhận xét & chấm điểm','review',w.rev):'':btn(w?'Sửa / nộp lại':'Nộp bài','submit',t.id,w?'ghost':'primary'))+'</div></article>'
 }).join('')+(tasks.length?'':'<p>Chưa có bài bổ sung.</p>')+'</div></section></div>';
 if($('watch')){$('watch').value=uid;$('watch').onchange=()=>{uid=$('watch').value;level=currentLevel(person(uid));path(v)}}
 v.querySelector('.route .active')?.scrollIntoView({block:'nearest',inline:'nearest'});
}
function badge(w){return '<span class="chip '+(w&&w.score==null?'wait':'')+'">'+(!w?'Chưa nộp':w.score==null?'Chờ chấm':w.score+'/10')+'</span>'}
function inbox(v){
 const t=data.teacher;
 const row=w=>'<div class="item"><div class="info"><b>'+esc(person(w.uid)?.name)+'</b><p>'+esc(title(w.task))+'</p><small>Lần '+w.attempt+' · '+time(w.graded||w.at)+'</small></div>'+badge(w)+btn(t?(w.score==null?'Chấm ngay':'Sửa điểm'):'Xem nhận xét','review',w.rev,'primary')+'</div>';
 v.innerHTML='<section class="panel"><div class="bar"><h2>'+(t?'Bài chờ chấm':'Thông báo')+'</h2>'+(t?btn('+ Thêm bài tập','add'):btn('Đánh dấu đã đọc','read'))+'</div>'+(!t?data.tasks.map(l=>'<div class="item"><div class="info"><b>Bài mới · '+esc(l.title)+'</b></div>'+btn('Luyện tập ngay','newTasks')+'</div>').join(''):'')+(pending().map(row).join('')||'<p>Không có bài chờ chấm.</p>')+'<h2>Đã chấm</h2>'+(dated().map(row).join('')||'<p>Chưa có kết quả.</p>')+'</section>';
}
function ranking(v){
 v.innerHTML='<section class="panel"><h2>Xếp hạng trong võ đường</h2><p>Tổng điểm các bài đã chấm, tính một lần cho mỗi bài theo bản nộp hiện tại. Bằng điểm thì ưu tiên số bài đã chấm. Bài đang chờ chấm chưa tính điểm.</p>'+data.ranks.map((r,i,a)=>{
 const rank=a.findIndex(x=>x.total===r.total&&x.count===r.count)+1;
 return '<div class="item"><span class="num">'+(r.count?rank:'—')+'</span><div class="info"><b>'+esc(r.name)+(r.uid===uid&&!data.teacher?' · Bạn':'')+'</b><p>'+r.count+' bài · Trung bình '+(r.count?(r.total/r.count).toFixed(1):'—')+'</p></div><b>'+r.total+' điểm</b></div>';
 }).join('')+'</section>';
}
function imageUrl(x){
 const v=String(x||'').trim();
 if(/^https:\/\/(?:[\w-]+\.)*googleusercontent\.com\//i.test(v))return v;
 const id=v.match(/(?:\/d\/|[?&]id=|^)([\w-]{20,})(?:[/?&#]|$)/)?.[1];
 return id?'https://lh3.googleusercontent.com/d/'+id+'=w640':'';
}
function roster(v){
 v.innerHTML='<section class="panel"><div class="bar"><h2>Võ sinh & thẻ điểm danh</h2>'+btn('Tải thẻ theo bộ lọc (.zip)','zip','','primary')+'</div><p>Cấp mã riêng cho từng em. Gửi mã trực tiếp cho võ sinh, không in mã truy cập trên thẻ.</p><input id="filter" type="search" placeholder="Tìm tên hoặc cấp đai" aria-label="Tìm võ sinh"><div class="list" id="members"></div></section>';
 function draw(){
  $('members').innerHTML=filtered().map(p=>{
   const img=imageUrl(p.photo),n=data.works.filter(w=>w.uid===p.uid&&w.score!=null).length;
   return '<div class="item">'+(img?'<img alt="" loading="lazy" class="photo" src="'+esc(img)+'">':'<span class="photo">—</span>')+'<div class="info"><b>'+esc(p.name)+'</b><p>'+esc(p.belt)+' · '+p.uid.slice(-5)+'</p><small>'+n+' bài đã chấm</small></div>'+btn('Tiến độ','watch',p.uid)+btn('Thẻ QR','card',p.uid)+btn('Mật khẩu','password',p.uid)+'</div>';
  }).join('')||'<p>Không tìm thấy võ sinh.</p>';
 }
 $('filter').oninput=draw;draw();
}
const filtered=()=>data.people.filter(p=>norm(p.name+' '+p.belt).includes(norm($('filter').value.trim())));

function form(titleText,html,label,save){
 show(titleText,'<form id="edit">'+html+'<button>'+esc(label)+'</button></form>');
 $('edit').onsubmit=e=>{e.preventDefault();const fields=Object.fromEntries(new FormData(e.target));run(async()=>{
  const result=await save(fields);
  if(!data)return;
  if(result.verified)return passwordPanel(result.verified);
  if(result.code)return passwordPanel(result.uid,result);
  if(result.changed){modal.close();status('Đã đổi mật khẩu và kết thúc các phiên cũ của học viên.');return}
  modal.close();status('Đã lưu. Đang tải lại…');await sync();render();status('Đã lưu thành công.');
 })};
}
function passwordPanel(id,result={}){
 const p=person(id);if(!p||!data.teacher)return;
 if(!data.until&&!result.code)return show('Mật khẩu · '+p.name,'<p>Máy chủ đang dùng bản cũ. Đăng nhập lại sau khi cập nhật để xem mã mới và đổi mật khẩu.</p>'+btn('Cấp mã mới','pin',id));
 const actions=btn('Cấp mã mới','pin',id)+btn('Đổi mật khẩu','setPin',id,'primary');
 const current=result.code?'<label>Mã truy cập hiện tại<input id="issued" readonly value="'+esc(result.code)+'"></label>'+btn('Sao chép mã','copyCode'):'<p>'+esc(result.notice||'Bạn có thể xem lại mã do hệ thống cấp từ phiên bản mới.')+'</p>'+(result.notice?'':btn('Hiển thị mật khẩu đã cấp','showPin',id));
 show('Mật khẩu · '+p.name,'<div class="stack">'+current+'<div class="line">'+actions+'</div><label>Liên kết đăng nhập<input readonly value="https://lelevietnam99.github.io/PQQ-LUYENTAP/?club='+Number(club)+'&amp;profile='+id+'"></label><small>Chỉ chia sẻ riêng với đúng võ sinh. Mật khẩu tự chọn không thể xem lại.</small></div>');
}
function submission(id){
 const w=work(uid,id);
 form(title(id),'<p>Chia sẻ quyền xem thư mục với giáo viên. Khi nộp lại, điểm cũ ngừng tính cho đến khi bài mới được chấm.</p><label>Thư mục Google Drive<input required maxlength="1000" name="url" type="url" placeholder="https://drive.google.com/drive/folders/…" value="'+esc(w?.url)+'"></label>',w?'Nộp lại':'Gửi bài',f=>api('submit',{task:id,rev:w?.rev||'',url:f.url.trim()}))
}
function review(id){
 const w=data.works.find(x=>x.rev===id);if(!w)return;
 const info='<h3>'+esc(person(w.uid)?.name)+'</h3><p>'+link('Mở thư mục bài nộp',w.url)+'</p>'+badge(w);
 if(!data.teacher)return show(title(w.task),info+'<p style="white-space:pre-wrap">'+esc(w.comment||'Chưa có nhận xét.')+'</p>'+btn('Sửa / nộp lại','submit',w.task));
 form(title(w.task),info+'<label>Điểm trên 10<input name="score" type="number" required min="0" max="10" step="0.1" value="'+esc(w.score)+'"></label><label>Nhận xét<textarea rows="5" maxlength="1500" name="comment">'+esc(w.comment)+'</textarea></label>','Lưu điểm và nhận xét',f=>api('grade',{uid:w.uid,rev:id,task:w.task,score:Number(f.score),comment:f.comment}))
}
function saveBlob(blob,name){
 const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
const png=c=>new Promise(resolve=>c.toBlob(resolve,'image/png'));
function photo(src){
 return new Promise(resolve=>{
  if(!src)return resolve(null);
  const im=new Image();im.crossOrigin='anonymous';im.referrerPolicy='no-referrer';
  const timeout=setTimeout(()=>resolve(null),9000);
  im.onload=()=>{clearTimeout(timeout);resolve(im)};im.onerror=()=>resolve(null);im.src=src;
 })
}
async function makeCard(p,src=imageUrl(p.photo)){
 const c=document.createElement('canvas'),x=c.getContext('2d'),name=data.clubName;
 c.width=960;c.height=1520;
 const green='#103e37',gold='#f1c46c',cream='#fffaf0';
 function rect(color,...a){x.fillStyle=color;x.fillRect(...a)}
 function label(s,size,y,color=green){x.font='bold '+size+'px Arial';x.fillStyle=color;x.textAlign='center';x.fillText(s,480,y,864)}
 rect(green,0,0,960,1520);
 x.strokeStyle='#285349';x.lineWidth=3;
 for(let i=0;i<28;i++){x.beginPath();x.arc(480,425,260+i*17,0,Math.PI*2);x.stroke()}
 label('PHẬT QUANG QUYỀN',52,95,gold);label('T H Ẻ   V Õ   S I N H',29,157,cream);
 rect(cream,24,484,912,1012);rect(gold,296,202,368,454);rect('#eef1e8',304,210,352,438);
 const im=await photo(src);
 if(im){const r=Math.min(352/im.width,438/im.height);x.drawImage(im,480-im.width*r/2,429-im.height*r/2,im.width*r,im.height*r)}
 else label(p.name.split(/\s+/).slice(-2).map(s=>s[0]).join(''),104,460);
 label(p.name.toUpperCase(),58,746);label(name,38,812);label(p.belt||'Võ sinh',36,871,'#90611b');
 const qr=qrcode(0,'M');qr.addData(p.qr);qr.make();
 const n=qr.getModuleCount(),m=Math.floor(490/(n+8)),offset=Math.floor(480-n*m/2);
 rect('#fff',229,916,502,502);
 for(let i=0;i<n;i++)for(let j=0;j<n;j++)if(qr.isDark(i,j))rect('#081515',offset+j*m,Math.floor(1167-n*m/2)+i*m,m,m);
 label('ĐIỂM DANH   •   '+p.uid.slice(-8).toUpperCase(),28,1465);
 return {c,hasPhoto:!!im}
}
const filename=p=>norm(p.name).replace(/\W+/g,'-')+'-'+p.uid.slice(-8)+'.png';
function card(id){
 const p=person(id);
 show('Thẻ võ sinh','<div id="print"></div><p id="note"></p><label>Thay ảnh cho bản in này<input type="file" accept="image/*" id="picture"></label><button id="download" disabled>Tải ảnh PNG</button>');
 const box=$('print'),dl=$('download');
 async function draw(src){
  dl.disabled=true;const {c,hasPhoto}=await makeCard(p,src);
  if(!box.isConnected)return;
  c.style.cssText='width:min(100%,310px);display:block;margin:auto';box.replaceChildren(c);
  $('note').textContent=hasPhoto?'Giữ nguyên phần trắng quanh mã khi in.':'Chưa đọc được ảnh. Bạn có thể chọn ảnh trên máy trước khi tải.';
  dl.disabled=false;dl.onclick=async()=>saveBlob(await png(c),filename(p))
 }
 $('picture').onchange=e=>{const file=e.target.files[0];if(file)run(async()=>{const url=URL.createObjectURL(file);try{await draw(url)}finally{URL.revokeObjectURL(url)}})};
 return draw()
}
async function zip(){
 const list=filtered();if(!list.length)throw Error('Chưa chọn võ sinh.');
 const z=new JSZip(),missing=[];
 for(let i=0;i<list.length;i++){
  if(!session)return;
  status('Đang tạo thẻ '+(i+1)+' / '+list.length);
  const p=list[i],{c,hasPhoto}=await makeCard(p);
  if(!hasPhoto)missing.push(filename(p));z.file(filename(p),await png(c));c.width=0;
 }
 if(missing.length)z.file('the-thieu-anh.txt',missing.join('\n'));
 saveBlob(await z.generateAsync({type:'blob'}),'The-CLB-'+club+'.zip');status(list.length+' thẻ · '+missing.length+' thẻ thiếu ảnh')
}

const queueKey=()=> 'pqq2-queue:'+club;
function loadQueue(){return JSON.parse(localStorage.getItem(queueKey())||'[]')}
function period(at){
 const d=new Date(at+7*3600000),h=d.getUTCHours();
 return {day:d.toISOString().slice(0,10),period:h>=5&&h<11?'Sáng':h>=11&&h<17?'Chiều':'Tối'}
}
function listVisits(){
 return queue.map(q=>({uid:q.qr.split(':')[2],at:q.at,...period(q.at),waiting:true})).concat(data.visits).sort((a,b)=>b.at-a.at)
}
function visits(v){
 v.innerHTML='<section class="panel"><h2>Chuyên cần</h2><label>Ngày điểm danh<input id="day" type="date" value="'+period(Date.now()).day+'"></label>'+btn('Tất cả các ngày','days')+'<div id="log"></div></section>';
 $('day').onchange=drawLog;drawLog()
}
function drawLog(){
 if(!$('log'))return;
 const day=$('day').value,list=listVisits().filter(r=>!day||r.day===day);
 $('log').innerHTML='<h3>'+new Set(list.map(r=>r.uid)).size+' võ sinh · '+list.length+' lượt</h3>'+list.map(r=>'<div class="item"><b class="info">'+esc(person(r.uid)?.name||r.uid.slice(-5))+'</b>'+esc(r.period)+' · '+time(r.at)+(r.waiting?' · Chờ gửi':'')+'</div>').join('')
}
function scannerView(v){
 v.innerHTML='<div class="panel"><h2>Điểm danh bằng thẻ QR</h2><div class="line">'+btn('Bật camera','start','','primary')+btn('Tắt camera','stop')+btn('Đồng bộ','send')+'</div><div id="reader" style="max-width:480px;margin:auto"></div><label>Hoặc chọn ảnh mã QR<input id="scanFile" type="file" accept="image/*"></label><h3 id="last" role="status"></h3><p id="waiting"></p><p>So khớp với người có mặt. Khi mất mạng, hãy giữ trang mở và đồng bộ trong 7 ngày.</p></div><div id="history"></div>';
 visits($('history'));queueStatus();
 $('scanFile').onchange=e=>{const file=e.target.files[0];if(file)run(async()=>{await stopCam();const code=await new Html5Qrcode('reader').scanFile(file,false).catch(()=>{throw Error('Không đọc được QR. Chọn ảnh rõ hơn.')});accept(code)})};
 if(localStorage.getItem('pqq_kiosk_records'))v.insertAdjacentHTML('beforeend',btn('Tải bản sao điểm danh phiên bản cũ','legacy'));
 if(queue.length)flush()
}
function queueStatus(){if($('waiting'))$('waiting').textContent=queue.length+' lượt chờ đồng bộ'}
let lastQR='',lastTime=0;
function accept(qr){
 if(!data?.teacher||!$('last'))return;
 const at=Date.now();if(qr===lastQR&&at-lastTime<3500)return;lastQR=qr;lastTime=at;
 const p=data.people.find(p=>p.qr===qr);
 if(!p)return $('last').textContent='Thẻ không hợp lệ hoặc khác CLB.';
 const slot=period(at);
 if(listVisits().some(v=>v.uid===p.uid&&v.day===slot.day&&v.period===slot.period))return $('last').textContent=p.name+' · Đã ghi nhận buổi này';
 try{localStorage.setItem(queueKey(),JSON.stringify([...queue,{qr,at}]))}catch{return $('last').textContent='Không lưu được. Kiểm tra dung lượng máy.'}
 queue.push({qr,at});$('last').textContent='✓ '+p.name+' · '+slot.period;
 navigator.vibrate?.(90);queueStatus();drawLog();flush()
}
async function flush(){
 if(checking||!data?.teacher||!queue.length)return;
 checking=true;const g=generation;
 try{
  while(queue.length&&g===generation){
   const items=queue.slice(0,100),{ack}=await api('scan',{items});
   if(g!==generation)return;
   queue=queue.filter(q=>!ack.includes(q.qr+'@'+q.at));localStorage.setItem(queueKey(),JSON.stringify(queue));
   for(const q of items)if(ack.includes(q.qr+'@'+q.at))data.visits.push({uid:q.qr.split(':')[2],at:q.at,...period(q.at)});
   queueStatus();drawLog();
   if(ack.length<items.length){status('Còn thẻ chưa xác nhận. Kiểm tra ngày giờ và CLB.');break}
   status('Đã đồng bộ điểm danh.');
  }
  if(g===generation){await sync();drawLog()}
 }catch(e){if(g===generation)status(e.message.includes('Phiên')?e.message:'Kiểm tra kết nối và bấm Đồng bộ để thử lại.')}
 finally{checking=false}
}
async function stopCam(){const old=cam;cam=null;if(old)try{await old.stop();old.clear()}catch{}}
window.addEventListener('online',flush);
document.addEventListener('visibilitychange',()=>{if(document.hidden)stopCam()});
document.addEventListener('click',e=>{
 const b=e.target.closest('[data-act]');if(!b||busy)return;
 const {act,id}=b.dataset;
 run(async()=>{
  if(act==='exit'){const logged=!!session;await leave();status(logged?'Đã đăng xuất.':'');return}
  if(act==='retry')return location.reload();
  if(act==='preview')return preview();
  if(['student','teacher'].includes(act)){role=act;return entry()}
  if(!data)return;
  if(act==='level'){level=Number(id);return path($('view'))}
  if(viewOnly)return;
  if(act==='card')return card(id||uid);
  if(act==='legacy'&&data.teacher)return saveBlob(new Blob([localStorage.getItem('pqq_kiosk_records')],{type:'application/json'}),'diem-danh-cu.json');
  if(act==='zip')return zip();
  if(act==='days'){$('day').value='';return drawLog()}
  if(act==='send')return flush();
  if(act==='stop')return stopCam();
  if(act==='start'){
   if(cam)return;
   cam=new Html5Qrcode('reader');
   try{await cam.start({facingMode:'environment'},{fps:8},accept)}
   catch{cam=null;throw Error('Kiểm tra quyền camera hoặc chọn ảnh mã QR.')}return
  }
  if(act==='submit')return submission(id);
  if(act==='review')return review(id);
  if(act==='password'){
   if(data.until&&Date.now()-data.until+30*86400000>=89*60000&&deviceStore===localStorage){
    return form('Xác nhận giáo viên','<p>Nhập lại mật khẩu CLB để quản lý mã học viên. Bạn vẫn ở trong danh sách hiện tại.</p><label>Mật khẩu CLB<input name="secret" type="password" required autocomplete="off"></label>','Xác nhận',async f=>{
     const old=session,token=(await request(clb,{action:'login',id:club,password:f.secret})).token;
     const account=await api('teacher',{remember:true,token});
     if(session!==old)throw Error('Phiên đã hết hạn.');
     session=account.session;rememberDevice(account,true);data.until=deadline;expire();

     return {verified:id}
    })
   }
   return passwordPanel(id)
  }
  if(act==='copyCode'){
   const input=$('issued');input.select();
   try{await navigator.clipboard.writeText(input.value);b.textContent='Đã sao chép'}
   catch{throw Error('Mã đã được chọn. Dùng lệnh Sao chép trên thiết bị.')}return
  }
  if(act==='showPin'){
   const result=await api('showPin',{uid:id});
   if(data?.teacher)passwordPanel(id,result);return
  }
  if(act==='setPin')return form('Đổi mật khẩu · '+person(id).name,'<p>Chọn mật khẩu riêng cho PQQ, từ 8 đến 128 ký tự. Các phiên cũ của võ sinh này sẽ hết hiệu lực.</p><label>Mật khẩu mới<input type="password" autocomplete="new-password" required minlength="8" maxlength="128" name="password"></label><label>Nhập lại mật khẩu<input type="password" autocomplete="new-password" required minlength="8" maxlength="128" name="confirm"></label>','Lưu mật khẩu',f=>{
   if(f.password!==f.confirm)throw Error('Hai mật khẩu chưa khớp.');
   return api('setPin',{uid:id,password:f.password})
  });
  if(act==='pin')return form('Cấp mã · '+person(id).name,'<p>Mã và phiên đăng nhập cũ của võ sinh này sẽ hết hiệu lực.</p>','Cấp mã riêng',async()=>({...await api('pin',{uid:id}),uid:id}));
  if(act==='add')return form('Bài mới cho tất cả CLB','<label>Tên bài<input name="title" maxlength="140" required></label><label>Mô tả<textarea rows="5" name="description" maxlength="1500" required></textarea></label><label>Link hướng dẫn HTTPS<input type="url" name="url" maxlength="1000" required></label>','Đăng cho mọi võ sinh',async f=>{const r=await api('add',f);level=-1;page='path';return r});
  if(act==='read'){readAt=Date.now();localStorage.setItem('pqq-read:'+uid,readAt+'')}
  if(act==='watch'){uid=id;level=currentLevel(person(id));page='path'}
  if(act==='newTasks'){level=-1;page='path'}
  if(['inbox','members','path','rank','scan','visits'].includes(act))page=act;
  await stopCam();
  if(act==='refresh')await sync();
  render();
 })
});
setInterval(async()=>{
 if(document.hidden||!session||!data||busy||modal.open||checking||page==='scan'||$('filter')?.value)return;
 const before=data,g=generation;
 try{
  const d=await api('state');
  if(!busy&&!modal.open&&g===generation&&data===before&&page!=='scan'&&!$('filter')?.value&&JSON.stringify(d)!==JSON.stringify(before)){data=d;render()}
 }catch(e){if(g===generation&&/Phiên đã hết/.test(e.message))await leave()}
},60000);
async function boot(){
 try{catalog=asClubs(cacheRead(clubCache))}catch{}
 const resume=restore();
 if(guest)preview();
 if(resume){
  $('main').innerHTML='<p>Đang khôi phục phiên…</p>';
  $('actions').innerHTML=btn('Đăng xuất','exit','','signout');
 }else if(!guest)entry();
 if(resume){
  try{await enter()}catch(e){
   if(/Phiên đã hết/.test(e.message)){await leave(false);status('Phiên đã hết hạn. Đăng nhập lại để tiếp tục.')}
   else if(session){$('main').innerHTML='<p>Chưa khôi phục được phiên. Kiểm tra mạng rồi thử lại.</p>'+btn('Thử lại','retry')}
  }
 }

}
boot();
