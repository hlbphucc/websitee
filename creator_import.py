"""Process GitHub-authenticated Readora submissions. Never extract user paths."""
import io, json, os, re, subprocess, sys, zipfile
from pathlib import Path
from urllib.request import urlopen
from PIL import Image, ImageOps

OWNER = 203931909
ROOT = Path(__file__).resolve().parent
ATTACHMENT = re.compile(r'https://github\.com/(?:user-attachments/files|hlbphucc/websitee/files)/\d+/[A-Za-z0-9_.-]+\.zip')
MB = 1_000_000

class Rejected(ValueError):
    pass

def require(condition, reason):
    if not condition:
        raise Rejected(reason)

def load(p):
    return json.loads(p.read_text(encoding='utf8'))

def save(p, data):
    p.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding='utf8')

def authorize(user, creators, slug, book):
    uid = str(user['id'])
    if user['id'] == OWNER:
        return
    require(uid in creators, 'Tài khoản chưa được chủ Readora duyệt.')
    if book:
        require(book.get('creatorId') == user['id'] or slug in creators[uid]['series'],
                'Tài khoản chưa được phân công cho bộ này.')

def fetch(url):
    with urlopen(url, timeout=40) as response:
        data = response.read(25*MB+1)
    require(len(data)<=25*MB, 'Gói ZIP vượt giới hạn.')
    return data

def decode(archives, expected):
    output = {}
    total = 0
    for data in archives:
        total += len(data)
        require(total<=101*MB, 'Tổng dung lượng quá lớn.')
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            for item in z.infolist():
                m = re.fullmatch(r'(cover|\d{3})\.(jpeg|png|webp)', item.filename)
                require(m and m[1] in expected and m[1] not in output and
                        item.compress_type==zipfile.ZIP_STORED and 0<item.file_size<=10*MB,
                        'Tên trang sai, trang trùng hoặc ZIP không do Readora tạo.')
                with Image.open(io.BytesIO(z.read(item)), formats=['JPEG','PNG','WEBP']) as img:
                    require(img.width*img.height<=24_000_000 and not getattr(img,'is_animated',False),
                            'Ảnh động hoặc kích thước quá lớn.')
                    clean = ImageOps.exif_transpose(img).convert('RGBA')
                    buf = io.BytesIO()
                    clean.save(buf, 'WEBP', quality=90)
                    output[m[1]] = buf.getvalue()
    require(set(output)==expected, 'Thiếu trang hoặc ảnh bìa.')
    require(sum(map(len,output.values()))<=100*MB, 'Ảnh sau xử lý vượt 100 MB.')
    return output

def process(event):
    issue = event['issue']
    user = issue['user']
    registry = ROOT/'creators.json'
    creators = load(registry)
    require('pull_request' not in issue and user['type']=='User', 'Chỉ nhận bài từ tài khoản cá nhân.')
    if 'comment' in event:
        require(event['comment']['user']['id']==OWNER and event['comment']['body'].strip()=='/approve'
                and issue['title']=='[Readora] Creator', 'Chỉ chủ Readora được duyệt.')
        require(issue.get('state')=='open','Yêu cầu đã đóng.')
        creators.setdefault(str(user['id']), {'login':user['login'],'series':[]})
        save(registry, creators)
        return 'Đã duyệt tài khoản @'+user['login']+'. Mở https://hlbphucc.github.io/websitee/creator.html để đăng truyện.'
    require(event['sender']['id']==user['id'], 'Sai tài khoản gửi.')
    body = issue['body'] or ''
    meta = json.loads(body.splitlines()[0])
    slug, n, count = meta['story'],meta['chapter'],meta['pages']
    require(isinstance(slug,str) and (not slug or re.fullmatch('[a-z0-9-]{1,60}',slug)), 'Mã truyện không hợp lệ.')
    require(type(n)==int and 1<=n<=999999 and type(count)==int and 1<=count<=150, 'Sai số chương hoặc số trang.')
    new = not slug
    slug = slug or 'series-'+str(issue['number'])
    path = ROOT/'chapters'/(slug+'.json')
    require(new != path.exists(), 'Bộ truyện không hợp lệ hoặc đã được tạo.')
    book = None if new else load(path)
    authorize(user, creators, slug, book)
    folder = ROOT/'uploads'/slug/str(n)
    base = folder.relative_to(ROOT).as_posix()+'/'
    if new:
        title = meta['title'].strip()
        require(0<len(title)<=100 and title.isprintable(), 'Tên không hợp lệ.')
        require(all(load(p)['title'].casefold()!=title.casefold() for p in path.parent.glob('*.json')), 'Tên truyện đã có.')
        book = dict(title=title,creator=user['login'],creatorId=user['id'],cover=base+'cover.webp',chapters=[])
    require(not folder.exists() and all(c['id']!=n for c in book['chapters']), 'Chương đã tồn tại.')
    urls = ATTACHMENT.findall(body)
    require(len(set(urls))==len(urls)==meta['parts'] and 1<=len(urls)<=8, 'Vui lòng gửi đủ gói ZIP qua GitHub.')
    keys = [f'{i:03}' for i in range(1,count+1)]
    images = decode(map(fetch,urls),set(keys)|({'cover'} if new else set()))
    folder.mkdir(parents=True)
    for key,data in images.items():
        (folder/(key+'.webp')).write_bytes(data)
    book['chapters'].append(dict(id=n,name=f'Chương {n}',images=[base+k+'.webp' for k in keys],creator=user['login']))
    book['chapters'].sort(key=lambda c:c['id'])
    book['isNew']=True
    save(path,book)
    subprocess.run([sys.executable,str(ROOT/'build.py')],check=True)
    return f'Đã nhận chương {n}. Khi Pages triển khai xong, xem tại https://hlbphucc.github.io/websitee/reader.html?story={slug}&chapter={n}'

if __name__=='__main__':
    try:
        msg = process(load(Path(os.environ['GITHUB_EVENT_PATH'])))
    except (ValueError,KeyError,IndexError,TypeError,AttributeError,OSError,zipfile.BadZipFile,Image.DecompressionBombError) as err:
        reason = str(err) if isinstance(err,Rejected) else 'Kiểm tra thông tin và đính kèm đủ ZIP do Readora tạo.'
        msg = 'Chưa đăng được. '+reason+' Sau khi sửa, hãy tạo bài gửi mới.'
        Path(os.environ['RUNNER_TEMP'],'reply.txt').write_text(msg)
        sys.exit(2)
    Path(os.environ['RUNNER_TEMP'],'reply.txt').write_text(msg)
