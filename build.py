"""Run after adding chapter JSON or local artwork."""
from pathlib import Path
import json
root = Path(__file__).resolve().parent
books = {}
def available(url):
    return url.startswith('https://') or (root / url).is_file()
for path in sorted((root / 'chapters').glob('*.json')):
    book = json.loads(path.read_text(encoding='utf8'))
    books[path.stem] = book
    book['hasCover'] = available(book['cover'])
    ids = set()
    for chapter in book['chapters']:
        key = chapter['id']
        if type(key) != int or key < 1 or key in ids:
            raise ValueError(f'Invalid or duplicate chapter ID in {path}')
        ids.add(key)
        pages = chapter['images']
        chapter['ready'] = bool(pages) and all(map(available, pages))
    book['chapters'].sort(key=lambda c: c['id'])
(root / 'catalog.js').write_text('const books = ' + json.dumps(books, ensure_ascii=False, indent=2) + ';\n', encoding='utf8')

