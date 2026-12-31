'use strict';
const studio=$('#studio'), story=$('#story'), chapter=$('#chapter'), message=$('#message');
const mb=1000000;
let pages=[], downloads=[], revision=0;

function resetPackage(){
  revision++;
  downloads.forEach(u=>URL.revokeObjectURL(u));
  downloads=[];
  $('#send').replaceChildren();
  message.textContent='';
}
studio.oninput=resetPackage;
story.onchange=()=>{
  const b=books[story.value];
  $('#fresh').hidden=!!b;
  $('#title').disabled=$('#cover').disabled=!!b;
  chapter.value=b?Math.max(0,...b.chapters.map(c=>c.id))+1:1;
  $('#hint').textContent=b?'Bạn đang thêm chương cho truyện của nhóm mình.':'';
};
function render(){
  resetPackage();
  $('#count').textContent=pages.length+' trang · '+(pages.reduce((n,p)=>n+p.file.size,0)/mb).toFixed(1)+' MB';
  $('#thumbs').replaceChildren(...pages.map(({file,url},i)=>{
    const fig=document.createElement('figure'), caption=document.createElement('figcaption');
    const img=new Image();img.loading='lazy';img.src=url;img.alt='Trang '+(i+1);
    caption.textContent=(i+1)+' · '+file.name;
    fig.append(img,caption);
    for(const [label,action,j] of [['←','Lùi',i-1],['→','Tiến',i+1],['×','Xóa',i]]){
      const button=document.createElement('button');
      button.type='button';button.textContent=label;
      button.setAttribute('aria-label',action+' trang '+(i+1));
      button.disabled=j<0||j>=pages.length;
      button.onclick=()=>{
        if(j===i){URL.revokeObjectURL(url);pages.splice(i,1)}
        else [pages[i],pages[j]]=[pages[j],pages[i]];
        render();
      };
      fig.append(button);
    }
    return fig;
  }));
}
function valid(f){return f&&['image/jpeg','image/png','image/webp'].includes(f.type)&&f.size>0&&f.size<=10*mb}
function add(files){
  resetPackage();
  if(!files.every(valid)||files.length+pages.length>150||
     files.concat(pages.map(p=>p.file)).reduce((s,f)=>s+f.size,0)>100*mb){
    message.textContent='Kiểm tra định dạng, kích thước và số trang.';return;
  }
  files.sort((a,b)=>a.name.localeCompare(b.name,'vi',{numeric:true}));
  pages.push(...files.map(file=>({file,url:URL.createObjectURL(file)})));render();
}
$('#files').onchange=e=>{add([...e.target.files]);e.target.value=''};
$('.drop').ondragover=e=>e.preventDefault();
$('.drop').ondrop=e=>{e.preventDefault();add([...e.dataTransfer.files])};
render();

const statusBox=$('#status'), auth=$('#auth'), mode=$('#mode');
const uploaded=new WeakMap();
let token=sessionStorage.getItem('creator-session'),signup=false,busy=false;
if(location.hash)history.replaceState(null,'',location.pathname);
async function request(path,body,session=true){
  const headers={apikey:platform.key};
  if(session)headers.Authorization='Bearer '+token;
  if(!(body instanceof File))headers['Content-Type']='application/json';
  const r=await fetch(platform.url+path,{method:'POST',headers,body:body instanceof File?body:JSON.stringify(body)});
  const data=await r.json();
  if(!r.ok){
    if(session&&r.status===401){sessionStorage.removeItem('creator-session');auth.hidden=false;studio.hidden=true}
    throw Error(typeof data==='string'?data:session?'Không kết nối được máy chủ.':'Kiểm tra email, mật khẩu và xác nhận email trước khi đăng nhập.');
  }
  return data;
}
const api=(action,body={})=>request('/functions/v1/readora?action='+action,body);
async function dashboard(){
  studio.hidden=true;$('#approvals').replaceChildren();
  const {me,mine,pending}=await api('me');
  auth.hidden=true;$('#account').hidden=false;
  statusBox.textContent=me.name+' · '+(me.role==='pending'?'Chờ quản trị viên duyệt':me.role==='blocked'?'Đã khóa':'Đã duyệt');
  if(!['creator','admin'].includes(me.role))return;
  await loadSeries();
  story.length=1;
  for(const item of mine)story.add(new Option(item.title,'studio-'+item.id));
  story.onchange();studio.hidden=false;
  for(const user of pending){
    const row=document.createElement('p'),btn=document.createElement('button');
    row.textContent=user.name+' · '+user.id+' ';
    btn.textContent='Duyệt tài khoản';
    btn.onclick=async()=>{
      btn.disabled=true;
      try{await api('approve',{id:user.id});row.remove()}
      catch(e){statusBox.textContent=e.message;btn.disabled=false}
    };
    row.append(btn);$('#approvals').append(row);
  }
}
mode.onclick=()=>{
  signup=!signup;
  $('#pen').hidden=!signup;$('#name').required=signup;
  $('#password').autocomplete=signup?'new-password':'current-password';
  $('#enter').textContent=signup?'Đăng ký':'Đăng nhập';
  mode.textContent=signup?'Đã có tài khoản? Đăng nhập':'Đăng ký tài khoản';
};
auth.onsubmit=async e=>{
  e.preventDefault();
  $('#enter').disabled=mode.disabled=true;
  try{
    const data={email:$('#email').value.trim(),password:$('#password').value};
    if(signup)data.data={name:$('#name').value.trim()};
    const login=await request('/auth/v1/'+(signup?'signup?redirect_to='+encodeURIComponent(location.origin+location.pathname):'token?grant_type=password'),data,false);
    $('#password').value='';
    if(!login.access_token){
      signup=false;$('#pen').hidden=true;$('#name').required=false;
      $('#enter').textContent='Đăng nhập';mode.textContent='Đăng ký tài khoản';$('#password').autocomplete='current-password';
      statusBox.textContent='Hãy xác nhận email rồi đăng nhập để gửi yêu cầu duyệt.';return;
    }
    token=login.access_token;sessionStorage.setItem('creator-session',token);
    await dashboard();
  }catch(err){statusBox.textContent=err.message}
  finally{$('#enter').disabled=mode.disabled=false}
};
$('#logout').onclick=async()=>{
  sessionStorage.removeItem('creator-session');
  try{await fetch(platform.url+'/auth/v1/logout?scope=local',{method:'POST',headers:{apikey:platform.key,Authorization:'Bearer '+token}})}
  finally{location.reload()}
};
$('#refresh').onclick=()=>dashboard().catch(e=>statusBox.textContent=e.message);
studio.onsubmit=async e=>{
  e.preventDefault();if(busy)return;
  const key=story.value,n=Number(chapter.value),title=key?books[key].title:$('#title').value.trim();
  const files=pages.map(p=>p.file);
  if(!title||!files.length){message.textContent='Hãy nhập tên truyện và chọn ảnh trang.';return}
  if(key&&books[key].chapters.some(c=>c.id===n)){message.textContent='Chương đã tồn tại.';return}
  if(!key)files.unshift($('#cover').files[0]);
  if(!files.every(valid)||files.reduce((s,f)=>s+f.size,0)>100*mb){message.textContent='Kiểm tra ảnh bìa và giới hạn 100 MB.';return}
  busy=true;const bar=$('progress');bar.hidden=false;bar.max=files.length;bar.value=0;
  const lock=v=>document.querySelectorAll('fieldset,#account button').forEach(x=>x.disabled=v);
  lock(true);
  try{
    for(const f of files){
      if(!uploaded.has(f)){
        message.textContent='Đang tải ảnh '+(bar.value+1)+' / '+files.length;
        const data=await api('upload',f);
        uploaded.set(f,data.id);
      }
      bar.value++;
    }
    const images=files.map(f=>uploaded.get(f));
    const cover=key?null:images.shift();
    const response=await api('publish',{story:key.slice(7),title,chapter:n,cover,pages:images});
    location.assign(url('studio-'+response.id,n));
  }catch(err){message.textContent=err.message+' Hãy thử lại.'}
  finally{busy=false;lock(false);bar.hidden=true}
};
if(!platform.url)statusBox.textContent='Khu đăng truyện đang chờ kết nối máy chủ.';
else if(token)$('#refresh').click();
else{auth.hidden=false;statusBox.textContent='Đăng nhập bằng email của nhóm dịch.'}
