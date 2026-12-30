"""Import complete Cloudinary folders from a Search API JSON array."""
import json, re, subprocess, sys
from collections import defaultdict
from pathlib import Path
from urllib.request import urlopen, Request
from urllib.parse import urlsplit, unquote, urlencode
import os, base64

ROOT = Path(__file__).resolve().parent
CDN = 'https://res.cloudinary.com/dnc8kvt6m/image/upload/'

def additions(rows, books):
    groups = defaultdict(list)
    for r in rows:
        directory = r.get('asset_folder') or r.get('folder') or ''
        folder = re.fullmatch(r'readora/([a-z0-9-]+)/(\d{1,6})-(\d{1,4})', directory.strip('/'))
        if folder:
            slug, n, count = folder.groups()
            if slug in books and int(n) and 0 < int(count) <= 2000:
                groups[slug,int(n)].append((int(count),r))
    for (slug,n), files in sorted(groups.items()):
        if any(c['id'] == n for c in books[slug]['chapters']):
            continue
        total = files[0][0]
        pages = {}
        for count,r in files:
            if count != total or r.get('type') != 'upload' or r.get('status') != 'active':
                break
            for name in (r.get('display_name') or '', r['public_id'].split('/')[-1]):
                match = re.fullmatch(r'(?:page[-_ ]?)?(\d{1,6})(?:_[a-z0-9]{6,12})?(?:\.(?:png|jpe?g|webp|avif))?', name, re.I)
                if match:
                    break
            url = r.get('secure_url','')
            if not match or not url.startswith(CDN) or int(match[1]) in pages:
                break
            pages[int(match[1])] = url
        else:
            if set(pages) == set(range(1,total+1)) and len(set(pages.values())) == total:
                yield slug, dict(id=n, name=f'Chương {n}', images=[pages[i] for i in sorted(pages)])
                continue
        print('Incomplete or ambiguous chapter:', slug, n)

def cloud_images():
    raw = os.environ.pop('CLOUDINARY_URL').strip().strip('"\'').strip()
    raw = re.sub(r'^(?:export\s+)?CLOUDINARY_URL\s*=\s*', '', raw).strip('"\'').strip()
    config = urlsplit(raw)
    if (config.scheme != 'cloudinary' or config.hostname != 'dnc8kvt6m'
            or not config.username or not config.password):
        raise ValueError('Check CLOUDINARY_URL for the Readora account')
    login = unquote(config.username) + ':' + unquote(config.password)
    headers = {'Authorization':'Basic '+base64.b64encode(login.encode()).decode(),
               'Content-Type':'application/json'}
    yield from folder_images(headers)

def paginate(headers, path, field, **params):
    params['max_results'] = 500
    seen = set()
    while True:
        request = Request('https://api.cloudinary.com/v1_1/dnc8kvt6m/'+path+'?'+urlencode(params),
                          headers=headers)
        with urlopen(request, timeout=60) as response:
            result = json.load(response)
        yield from result[field]
        cursor = result.get('next_cursor')
        if not cursor:
            return
        if cursor in seen:
            raise RuntimeError('Repeated Cloudinary cursor')
        seen.add(cursor)
        params['next_cursor'] = cursor

def folder_images(headers):
    series = list(paginate(headers, 'folders/readora', 'folders'))
    print('Readora series:', len(series))
    if not series:
        raise RuntimeError('Cloudinary API key cannot see Readora folders')
    for book in series:
        slug = book['name']
        if not re.fullmatch('[a-z0-9-]+', slug) or not (ROOT/'chapters'/f'{slug}.json').exists():
            continue
        for chapter in paginate(headers, 'folders/readora/'+slug, 'folders'):
            if not re.fullmatch(r'\d{1,6}-\d{1,4}', chapter['name']):
                continue
            directory = 'readora/'+slug+'/'+chapter['name']
            files = list(paginate(headers, 'resources/by_asset_folder', 'resources', asset_folder=directory))
            print('Chapter folder:', directory, len(files))
            if not files:
                continue
            for row in files:
                if row.get('resource_type') == 'image':
                    row.setdefault('status','active')
                    row['asset_folder'] = directory
                    yield row

def main(filename):
    rows = list(cloud_images()) if filename == '--cloud' else json.loads(Path(filename).read_text(encoding='utf-8-sig'))
    books = {p.stem: json.loads(p.read_text(encoding='utf8')) for p in (ROOT/'chapters').glob('*.json')}
    changed = set()
    for slug, chapter in additions(rows, books):
        for url in chapter['images']:
            with urlopen(url, timeout=30) as response:
                if not response.geturl().startswith(CDN) or response.headers.get_content_maintype() != 'image' or not response.read(32):
                    raise ValueError('Unavailable page: '+url)
        book = books[slug]
        book['chapters'].append(chapter)
        book['chapters'].sort(key=lambda c:c['id'])
        book['isNew'] = True
        changed.add(slug)
        print('Added', slug, chapter['id'], len(chapter['images']))
    for slug in changed:
        (ROOT/'chapters'/f'{slug}.json').write_text(json.dumps(books[slug], ensure_ascii=False, indent=2), encoding='utf8', newline='\n')
    if changed:
        subprocess.run([sys.executable, str(ROOT/'build.py')], check=True)

if __name__ == '__main__':
    main(sys.argv[1])
