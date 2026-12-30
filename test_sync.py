import io, json, os, unittest
from unittest.mock import patch
import sync_chapters as sync

class SyncTest(unittest.TestCase):
    def test_complete_only(self):
        books = {'komi': {'chapters': []}}
        rows = [dict(asset_folder='readora/komi/4-2', public_id=f'{i:03}_abcdef',
                     secure_url=sync.CDN+str(i), type='upload', status='active') for i in [2,1]]
        for bad in [rows[:1], rows + rows[:1], rows[:1]*2]:
            self.assertFalse(list(sync.additions(bad, books)))
        [(slug, chapter)] = sync.additions(rows, books)
        self.assertEqual(chapter['images'], [sync.CDN+'1',sync.CDN+'2'])
        books[slug]['chapters'].append(chapter)
        self.assertFalse(list(sync.additions(rows, books)))

    @patch.dict(os.environ, CLOUDINARY_URL='CLOUDINARY_URL="cloudinary://test:example@dnc8kvt6m"')
    @patch.object(sync, 'urlopen')
    def test_pages(self, fetch):
        fetch.side_effect = [io.BytesIO(b'{"resources":[{"id":1}],"next_cursor":"more"}'),
                             io.BytesIO(b'{"resources":[{"id":2}]}')]
        self.assertEqual([r['id'] for r in sync.paginate({},'resources/by_asset_folder','resources')], [1,2])
        self.assertIn('next_cursor=more',fetch.call_args.args[0].full_url)
