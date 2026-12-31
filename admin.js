'use strict';
(() => {
  const labels={pending:'Chờ duyệt',creator:'Đã duyệt',blocked:'Đã khóa'};
  const feedback=$('#feedback'),panel=$('#panel'),results=$('#results');
  const query=$('#query'),filter=$('#filter'),preview=$('#preview');
  let data,view='pending',busy=false,expanded=new Set();
  const buttons=[...document.querySelectorAll('[data-view]')];
  const node=(tag,text='',cls='')=>{
    const el=document.createElement(tag);el.textContent=text;el.className=cls;return el;
  };
  function button(label,click,primary=false){
    const el=node('button',label,primary?'cta':'');el.onclick=click;return el;
  }
  function clear(){
    panel.hidden=true;results.replaceChildren();data=null;
    preview.close();$('#sheets').replaceChildren();
  }
  async function call(cmd,payload={}){
    const token=sessionStorage.getItem('creator-session');
    if(!token){clear();$('#signin').hidden=false;throw Error('Đăng nhập bằng tài khoản quản trị để tiếp tục.')}
    const r=await fetch(platform.url+'/functions/v1/readora?action=admin',{
      method:'POST',headers:{apikey:platform.key,Authorization:'Bearer '+token,'Content-Type':'application/json'},
      body:JSON.stringify({cmd,...payload}),signal:AbortSignal.timeout(20000)
    });
    if(r.status===401||r.status===403){
      clear();
      if(r.status===401){sessionStorage.removeItem('creator-session');$('#signin').hidden=false}
      throw Error(r.status===401?'Phiên đã hết hạn.':'Tài khoản này không có quyền quản trị. Hãy đăng xuất ở mục Tài khoản để đổi tài khoản.');
    }
    if(!r.ok)throw Error(r.status===409?'Dữ liệu đã thay đổi hoặc tên truyện bị trùng. Hãy làm mới.':'Không tải được dữ liệu. Hãy thử lại.');
    return r.json();
  }
  async function run(task){
    if(busy)return;
    busy=true;panel.inert=true;$('#reload').disabled=true;
    feedback.textContent='Đang xử lý…';
    try{await task()}catch(e){feedback.textContent=e instanceof TypeError?'Không thể kết nối. Hãy thử lại.':e.message}
    finally{busy=false;panel.inert=false;$('#reload').disabled=false}
  }
  async function load(note=''){
    data=await call('list');
    panel.hidden=false;$('#signin').hidden=true;
    feedback.textContent=note||'Chọn một danh sách để kiểm tra và xử lý.';
    draw();
  }
  function change(cmd,payload,question){
    if(!confirm(question))return;
    run(async()=>{
      await call(cmd,payload);
      try{await load('Đã lưu thay đổi.')}
      catch(e){if(data)throw Error('Đã lưu nhưng chưa tải lại được danh sách. Nhấn Làm mới.');throw e}
    });
  }
  function select(next){
    view=next;query.value='';
    const stories=view==='stories';
    query.placeholder=stories?'Tìm truyện, nhóm dịch, @tài khoản…':'Tìm nhóm dịch, @tài khoản…';
    filter.hidden=view==='pending';
    filter.replaceChildren(new Option('Tất cả trạng thái',''));
    const options=stories?{live:'Đang hiện',hidden:'Đã ẩn',partial:'Có chương ẩn'}:labels;
    for(const [id,label] of Object.entries(options))filter.add(new Option(label,id));
    if(data)draw();
  }
  const handle=u=>u?.handle?'@'+u.handle:u?.id||'';
  function person(u){
    const row=node('div','','record'),info=node('div','','info'),actions=node('div','','tools');
    const name=u.name+' · '+handle(u);
    info.append(node('strong',u.name),node('p',handle(u)+' · '+new Date(u.created_at).toLocaleDateString('vi-VN')),node('span',labels[u.role]));
    const role=(label,next,note='')=>button(label,()=>change('role',{id:u.id,before:u.role,role:next},label+' '+name+'? '+note),next==='creator');
    if(u.role!=='creator')actions.append(role(u.role==='pending'?'Duyệt':'Mở khóa và duyệt','creator'));
    if(u.role!=='blocked')actions.append(role(u.role==='pending'?'Từ chối':'Khóa','blocked','Nhóm sẽ không thể đăng chương. Truyện đã đăng giữ nguyên trạng thái.'));
    const n=data.stories.filter(s=>s.owner===u.id).length;
    if(n)actions.append(button(n+' bộ truyện',()=>{select('stories');query.value=handle(u);draw()}));
    row.append(info,actions);return row;
  }
  function inspect(s,c){
    run(async()=>{
      const pages=await call('preview',{id:s.id,number:c.number});
      if(!pages?.length)throw Error('Không tìm thấy trang truyện.');
      $('#caption').textContent=s.title+' · Chương '+c.number;
      $('#sheets').replaceChildren(...pages.map((src,i)=>{
        const img=new Image();img.alt='Trang '+(i+1);img.loading='lazy';img.src=src;return img;
      }));
      feedback.textContent='';preview.showModal();preview.scrollTop=0;
    });
  }
  const hidden=s=>s.hidden||!s.chapters?.some(c=>!c.hidden);
  function story(s,user){
    const row=node('div','','record'),info=node('div','','info'),actions=node('div','','tools');
    const img=new Image();img.alt='';img.src=s.cover;img.loading='lazy';
    const chapters=s.chapters||[],visible=chapters.filter(c=>!c.hidden).length;
    info.append(node('strong',s.title),node('p',s.creator+' '+handle(user)),node('span',s.hidden?'Đã ẩn cả bộ':!visible?'Không có chương công khai':visible+'/'+chapters.length+' chương công khai'));
    const toggle=c=>{
      const state=c?c.hidden:s.hidden,label=(state?'Hiện':'Ẩn')+(c?' chương':' cả bộ');
      return button(label,()=>change(c?'chapter':'series',{id:s.id,number:c?.number,hidden:!state},
        label+(c?' '+c.number:'')+' của “'+s.title+'”?'+(c&&s.hidden?' Cả bộ vẫn đang ẩn.':'')));
    };
    const rename=button('Đổi tên',()=>{
      const form=node('form'),input=node('input'),submit=node('button','Lưu tên','cta');
      input.setAttribute('aria-label','Tên truyện mới');
      input.required=true;input.maxLength=100;input.value=s.title;
      const cancel=button('Hủy',()=>{form.remove();actions.hidden=false;rename.focus()});
      cancel.type='button';
      input.oninput=()=>input.setCustomValidity('');
      input.onkeydown=e=>{if(e.key==='Escape')cancel.click()};
      form.onsubmit=e=>{
        e.preventDefault();
        const title=input.value.trim();
        if(!title){input.setCustomValidity('Hãy nhập tên truyện.');input.reportValidity();return}
        if(title===s.title){cancel.click();return}
        change('rename',{id:s.id,before:s.title,title},'Đổi tên “'+s.title+'” thành “'+title+'”?');
      };
      form.append(input,submit,cancel);actions.hidden=true;actions.after(form);input.select();
    });
    actions.append(rename,toggle());
    const details=node('details');details.append(node('summary',chapters.length+' chương'));
    details.open=expanded.has(s.id);
    details.ontoggle=()=>{if(details.isConnected)details.open?expanded.add(s.id):expanded.delete(s.id)};
    for(const c of chapters){
      const line=node('div','','entry'),tools=node('div','','tools');
      tools.append(button('Xem',()=>inspect(s,c)),toggle(c));
      line.append(node('div','Chương '+c.number+' · '+c.pages+' trang'+(c.hidden?' · Đã ẩn':'')),tools);details.append(line);
    }
    row.append(img,info,actions,details);return row;
  }
  function draw(){
    const pending=data.creators.filter(u=>u.role==='pending');
    const lists={pending,people:data.creators,stories:data.stories};
    for(const b of buttons){
      b.setAttribute('aria-pressed',b.dataset.view===view);
      b.querySelector('strong').textContent=lists[b.dataset.view].length;
    }
    const users=new Map(data.creators.map(u=>[u.id,u])),q=query.value.trim().toLowerCase(),f=filter.value;
    const rows=[];
    for(const item of lists[view]){
      if(view==='stories'){
        const user=users.get(item.owner);
        if(!(item.title+' '+item.creator+' '+handle(user)).toLowerCase().includes(q))continue;
        if(f==='hidden'&&!hidden(item)||f==='live'&&hidden(item)||f==='partial'&&!item.chapters?.some(c=>c.hidden))continue;
        rows.push(story(item,user));
      }else if((!f||item.role===f)&&(item.name+' '+handle(item)).toLowerCase().includes(q))rows.push(person(item));
    }
    results.replaceChildren(...(rows.length?rows:[node('p',q||f?'Không có kết quả phù hợp.':view==='pending'?'Không có nhóm nào chờ duyệt.':'Danh sách trống.','empty')]));
  }
  buttons.forEach(b=>b.onclick=()=>select(b.dataset.view));
  query.oninput=filter.onchange=draw;
  $('#close').onclick=()=>preview.close();
  preview.onclose=()=>$('#sheets').replaceChildren();
  $('#reload').onclick=()=>run(load);
  window.addEventListener('pageshow',e=>{if(e.persisted){clear();run(load)}});
  select(view);run(load);
})();
