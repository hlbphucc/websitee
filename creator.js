'use strict';
const studio=$('#studio'), story=$('#story'), chapter=$('#chapter'), message=$('#message');
const mb=1000000;
let pages=[], downloads=[], revision=0;
for(const id of ids) story.add(new Option(books[id].title,id));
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
  $('#hint').textContent=b?'Chỉ nhóm được phân công hoặc chủ Readora có thể đăng cho bộ này.':'';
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

// Store compressed image files without recompressing. All entry names are generated ASCII.
const table=Uint32Array.from({length:256},(_,x)=>{
  for(let i=0;i<8;i++)x=(x>>>1)^((x&1)?0xedb88320:0);
  return x;
});
function zip(entries){
  const w=x=>[x&255,x>>>8&255],d=x=>[...w(x),...w(x>>>16)];
  const body=[],index=[];
  let offset=0;
  for(const [name,data] of entries){
    let crc=-1;
    for(const byte of data)crc=table[(crc^byte)&255]^(crc>>>8);
    const bytes=new TextEncoder().encode(name);
    const fields=[...w(20),...w(0),...w(0),...w(0),...w(33),...d(~crc),...d(data.length),...d(data.length),...w(bytes.length),...w(0)];
    const header=Uint8Array.of(...d(0x04034b50),...fields,...bytes);
    body.push(header,data);
    index.push(...d(0x02014b50),...w(20),...fields,...new Array(10).fill(0),...d(offset),...bytes);
    offset+=header.length+data.length;
  }
  const count=w(entries.length);
  return new Blob([...body,new Uint8Array(index),Uint8Array.of(...d(0x06054b50),...d(0),...count,...count,...d(index.length),...d(offset),...w(0))],{type:'application/zip'});
}
studio.onsubmit=async e=>{
  e.preventDefault();resetPackage();
  const token=revision, id=story.value, n=Number(chapter.value), title=id?books[id].title:$('#title').value.trim();
  const cover=$('#cover').files[0];
  if(!title||!pages.length||(!id&&!valid(cover))){message.textContent='Cần tên truyện, ảnh bìa hợp lệ cho truyện mới và ít nhất một trang.';return}
  if(id&&books[id].chapters.some(c=>c.id===n)){message.textContent='Chương đã tồn tại.';return}
  const files=pages.map(p=>p.file);
  if(!id)files.unshift(cover);
  if(files.reduce((s,f)=>s+f.size,0)>100*mb){message.textContent='Tổng dung lượng gồm bìa vượt 100 MB.';return}
  message.textContent='Đang kiểm tra ảnh…';
  try{
    const parts=[[]];let size=0;
    for(const [i,f] of files.entries()){
      if(token!==revision)return;
      const image=await createImageBitmap(f);
      const large=image.width*image.height>24000000;image.close();
      if(large)throw Error();
      if(size+f.size>23*mb){parts.push([]);size=0}
      const key=!id&&!i?'cover':String(id?i+1:i).padStart(3,'0');
      parts.at(-1).push([key+'.'+f.type.split('/')[1],new Uint8Array(await f.arrayBuffer())]);
      size+=f.size;
    }
    if(token!==revision)return;
    message.textContent='1. Tải tất cả các gói ZIP bên dưới.';
    const box=$('#send');
    parts.forEach((part,i)=>{
      const a=document.createElement('a');a.href=URL.createObjectURL(zip(part));downloads.push(a.href);
      a.download='readora-'+n+'-'+(i+1)+'.zip';a.textContent='Tải '+a.download;box.append(a);
    });
    const a=document.createElement('a');
    const meta={story:id,title,chapter:n,pages:pages.length,parts:parts.length};
    a.href='https://github.com/hlbphucc/websitee/issues/new?'+new URLSearchParams({title:'[Readora] Chapter '+n,body:JSON.stringify(meta)+'\n\n'});
    a.target='_blank';a.rel='noopener';a.textContent='2. Mở GitHub và đính kèm ZIP ↗';
    box.append(a,'Kéo các gói ZIP vào dưới dòng thông tin có sẵn, chờ tải xong rồi bấm Create. Readora sẽ phản hồi ngay trong bài gửi.');
  }catch{if(token===revision)message.textContent='Không đọc được ảnh hoặc ảnh lớn hơn 24 triệu điểm ảnh.'}
};
