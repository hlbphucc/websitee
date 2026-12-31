'use strict';
const $ = s => document.querySelector(s);
const main = $('main');
const page = location.pathname.split('/').pop().split('.')[0];
const esc = s => String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;');
const root = document.documentElement;
function read(key, fallback) {
  try { return JSON.parse(localStorage.getItem('readora.'+key)) ?? fallback } catch { return fallback }
}
function save(key,value) {
  try { localStorage.setItem('readora.'+key,JSON.stringify(value)) }
  catch { $('#notice').textContent='Không thể lưu trên trình duyệt này.' }
}
const profile = read('name','');
const stars = new Set(read('stars',[]));
const progress = read('progress',{});
const ids = Object.keys(books);
const platform={url:'https://wqzecmhskusegmhvhowg.supabase.co',key:'sb_publishable_h9C-kF2ZXtvuo3b6xxHIDQ_ScrOELYb'};
async function loadSeries(){
  if(!platform.url)return;
  const r=await fetch(platform.url+'/functions/v1/readora?action=catalog',{headers:{apikey:platform.key},signal:AbortSignal.timeout(8000)});
  if(!r.ok)throw Error();
  for(const b of await r.json()){
    const key='studio-'+b.id;
    if(!books[key])ids.push(key);
    books[key]={...b,hasCover:true,isNew:true};
  }
}
const url = (id,n) => 'reader.html?story='+encodeURIComponent(id)+(n?'&chapter='+n:'');
const ready = id => books[id].chapters.filter(c=>c.ready);
const resume = id => ready(id).find(c=>c.id===progress[id]?.chapter) || ready(id)[0];
$('header').innerHTML = `<nav><a class="logo" href="index.html">Read<span>ora</span></a>
<a href="main.html">Khám phá</a><a href="new.html">Mới</a><a href="library.html">Tủ sách</a>
<a href="creator.html">Đăng truyện</a>
<button id="theme" aria-label="Chế độ tối"></button>
<a href="loginpage.html" class="user">${esc(profile||'Hồ sơ')}</a></nav><div id="notice" role="status"></div>`;
function theme() {
  const dark = root.dataset.theme==='dark';
  $('#theme').textContent=dark?'☀':'☾';
  $('#theme').setAttribute('aria-pressed',dark);
}
theme();
$('#theme').onclick=()=>{
  root.dataset.theme=root.dataset.theme==='dark'?'light':'dark';
  theme();
  try {localStorage.theme=root.dataset.theme} catch {$('#notice').textContent='Không thể lưu giao diện.'}
};
function cover(id) {
  const b=books[id];
  return `<div class="cover"><b>${esc(b.title)}</b>${b.hasCover?`<img alt="" src="${esc(b.cover)}">`:''}</div>`;
}
document.addEventListener('error',e=>{
  if(e.target.matches?.('.cover img')) e.target.remove();
},true);
function star(id) {
  return `<button data-id="${esc(id)}" aria-label="Yêu thích ${esc(books[id].title)}" aria-pressed="${stars.has(id)}">${stars.has(id)?'♥':'♡'}</button>`;
}
document.addEventListener('click',e=>{
  const btn=e.target.closest('[data-id]');
  if(!btn)return;
  const id=btn.dataset.id;
  if(stars.has(id))stars.delete(id);else stars.add(id);
  save('stars',[...stars]);
  btn.setAttribute('aria-pressed',stars.has(id));
  btn.textContent=stars.has(id)?'♥':'♡';
  if(page==='library') library();
});
function cards(list) {
  return list.length?list.map(id=>{
    const b=books[id], n=ready(id).length;
    return `<article><a href="${url(id)}">${cover(id)}<strong>${esc(b.title)}</strong>
    <small>${n?n+' chương':b.chapters.length?'Thiếu ảnh trang':'Sắp có'}</small></a>${star(id)}</article>`;
  }).join(''):'<p>Chưa có truyện.</p>';
}
function library(){
  const history=ids.filter(i=>progress[i]).sort((a,b)=>progress[b].time-progress[a].time);
  main.innerHTML='<h1>Tủ sách</h1><h2>Đọc tiếp</h2>'+history.map(i=>
    `<p><a href="${url(i,progress[i].chapter)}">${esc(books[i].title)} · Chương ${progress[i].chapter} →</a>
    <button data-forget="${esc(i)}" aria-label="Bỏ khỏi Đọc tiếp: ${esc(books[i].title)}">Bỏ khỏi Đọc tiếp</button></p>`).join('')+
    (history.length?'':'<p>Chưa có lịch sử đọc.</p>')+'<h2>Yêu thích</h2><section>'+cards(ids.filter(i=>stars.has(i)))+'</section>';
  for(const button of main.querySelectorAll('[data-forget]')){
    button.onclick=()=>{
      const id=button.dataset.forget;
      if(!confirm('Xóa tiến độ đọc của “'+books[id].title+'” trên thiết bị này?'))return;
      const latest=read('progress',{});
      delete latest[id];delete progress[id];
      save('progress',latest);library();
    };
  }
}
function browse(){
  const home=!page||['home','index'].includes(page);
  const id=ids.filter(i=>resume(i)).sort((a,b)=>(progress[b]?.time||0)-(progress[a]?.time||0))[0];
  if(home&&id)main.innerHTML=`<div class="hero"><div><small>READORA &nbsp; / &nbsp; TUYỂN CHỌN</small>
    <h1>${esc(books[id].title)}</h1><p>${ready(id).length} chương có sẵn</p>
    <a class="cta" href="${url(id,resume(id).id)}">${progress[id]?'Đọc tiếp':'Đọc ngay'} →</a></div>${cover(id)}</div>`;
  main.insertAdjacentHTML('beforeend',`<div class="row"><h2>${page==='new'?'Truyện mới':'Khám phá'}</h2>
    <input type="search" placeholder="Tìm tên truyện…" aria-label="Tìm tên truyện">
    <label><input type="checkbox"> Có thể đọc</label></div><section></section>`);
  const normalize=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replaceAll('đ','d');
  function filter(){
    const list=page==='new'?ids.filter(i=>books[i].isNew):ids;
    $('section').innerHTML=cards(list.filter(i=>normalize(books[i].title).includes(normalize($('input').value.trim()))&&
      (!$('[type=checkbox]').checked||ready(i).length)).sort((a,b)=>ready(b).length-ready(a).length));
  }
  main.oninput=filter;
  filter();
}
function navigateReader(href){
  if(location.protocol==='file:'){location.assign(href);return}
  history.pushState(null,'',href);
  reader();
  window.scrollTo(0,0);
}
function reader(){
  document.onkeydown=null;
  const params=new URLSearchParams(location.search);
  const id=params.get('story')??'dandadan';
  if(!ids.includes(id)){main.innerHTML='<h1>Không tìm thấy truyện</h1><a href="main.html">Khám phá →</a>';return}
  const b=books[id], n=Number(params.get('chapter'));
  const list=ready(id), pos=list.findIndex(c=>c.id===n), c=list[pos];
  document.title=b.title+' · Readora';
  if(!c){
    main.innerHTML=`<div class="row"><h1>${esc(b.title)}</h1>${star(id)}</div>
    ${b.creator?'<p>Nhóm dịch · @'+esc(b.creator)+'</p>':''}
    ${params.has('chapter')?'<p>Chương này chưa có sẵn.</p>':''}
    ${resume(id)?`<a class="cta" href="${url(id,resume(id).id)}">${progress[id]?'Đọc tiếp':'Đọc ngay'} →</a>`:''}
    <h2>Danh sách chương</h2>`+(b.chapters.map(x=>x.ready?
      `<a class="line" href="${url(id,x.id)}">${esc(x.name)} · ${x.images.length} trang →</a>`:
      `<p>${esc(x.name)} · Thiếu ảnh trang</p>`).join('')||'Sắp có');
    return;
  }
  progress[id]={chapter:n,time:Date.now()};
  save('progress',progress);
  const link=(offset,text)=>list[pos+offset]?`<a href="${url(id,list[pos+offset].id)}">${text}</a>`:'';
  const controls=`${link(-1,'← Trước')}<a href="${url(id)}">Danh sách</a>${link(1,'Sau →')}`;
  main.innerHTML=`<h2>${esc(b.title)}</h2><div class="bar">${controls}
    <select aria-label="Chương">${list.map(x=>`<option value="${x.id}" ${x===c?'selected':''}>${esc(x.name)}</option>`).join('')}</select></div>
    <div class="pages"></div><div class="row">${controls}</div>`;
  document.title=b.title+' · '+c.name+' · Readora';
  $('select').onchange=e=>navigateReader(url(id,e.target.value));
  const pages=document.createDocumentFragment();
  c.images.forEach((src,i)=>{
    const img=new Image();
    img.alt='Trang '+(i+1);
    if(i>1)img.loading='lazy';
    img.onerror=()=>{
      const retry=document.createElement('button');
      retry.textContent=img.alt+' · Tải lại';
      retry.onclick=()=>{retry.replaceWith(img);img.src=src};
      img.replaceWith(retry);
    };
    pages.append(img);
    img.src=src;
  });
  $('.pages').append(pages);
  document.onkeydown=e=>{
    if(e.target!==document.body||e.altKey||e.ctrlKey||e.metaKey)return;
    const next=list[pos+({'ArrowLeft':-1,'ArrowRight':1}[e.key])];
    if(next)navigateReader(url(id,next.id));
  };
}
function showPage(){
switch(page){
  case 'creator':break;
  case 'reader':
    main.addEventListener('click',e=>{
      const link=e.target.closest('a[href^="reader.html?"]');
      if(!link || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || location.protocol==='file:')return;
      e.preventDefault();
      navigateReader(link.href);
    });
    window.addEventListener('popstate',reader);
    reader();
    break;
  case 'library':library();break;
  case 'aboutus':main.innerHTML='<h1>Readora</h1><p>Phát triển bởi Hồ Lê Bá Phúc.</p><p>Tủ sách và lịch sử đọc được lưu trên trình duyệt này.</p>';break;
  case 'loginpage':
    main.innerHTML=`<h1>Hồ sơ của bạn</h1><p>Tên hiển thị chỉ lưu trên trình duyệt này. Để trống để xoá tên.</p>
    <form><input aria-label="Tên hiển thị" maxlength="24" value="${esc(profile)}"><button>Lưu</button></form>`;
    main.insertAdjacentHTML('beforeend','<p><a class="cta" href="creator.html">Đăng nhập / Đăng ký nhóm dịch →</a></p>');
    $('form').onsubmit=e=>{e.preventDefault();save('name',$('input').value.trim());location.assign('library.html')};break;
  default:browse();
}
}
if(!['creator','admin'].includes(page))loadSeries().catch(()=>{$('#notice').textContent='Không tải được truyện mới. Vui lòng tải lại trang.'}).finally(showPage);
