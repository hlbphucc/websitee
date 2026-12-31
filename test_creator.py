import io, json, tempfile, shutil, unittest, zipfile
from pathlib import Path
from unittest.mock import patch
from PIL import Image
import creator_import as c

def package():
    stream = io.BytesIO()
    with zipfile.ZipFile(stream,'w') as z:
        for key in ['cover','001','002']:
            img=io.BytesIO()
            Image.new('RGB',(24,32),'white').save(img,'PNG')
            z.writestr(key+'.png',img.getvalue())
    return stream.getvalue()

class CreatorTests(unittest.TestCase):
    def test_publish(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(c,'ROOT',Path(tmp)):
            root=Path(tmp)
            shutil.copy(Path(__file__).with_name('build.py'),root)
            (root/'chapters').mkdir()
            c.save(root/'creators.json',{})
            user=dict(id=123,login='team',type='User')
            owner=dict(id=c.OWNER)
            issue=dict(number=54,user=user,title='[Readora] Creator',state='open')
            approval=dict(issue=issue,comment=dict(user=user,body='/approve'))
            with self.assertRaises(c.Rejected): c.process(approval)
            approval['comment']['user']=owner
            c.process(approval)
            self.assertIn('123',c.load(root/'creators.json'))
            meta=dict(story='',chapter=1,pages=2,title='Sample',parts=1)
            issue['body']=json.dumps(meta)+'\n[archive](https://github.com/user-attachments/files/123/readora-1-1.zip)'
            event=dict(issue=issue,sender=user)
            with patch.object(c,'fetch',return_value=package()):
                c.process(event)
                with self.assertRaises(c.Rejected): c.process(event)
            book=c.load(root/'chapters/series-54.json')
            self.assertEqual(book['creatorId'],123)
            self.assertEqual(len(book['chapters'][0]['images']),2)
            self.assertIn('"ready": true',(root/'catalog.js').read_text(encoding='utf8'))
            other=dict(id=456)
            with self.assertRaises(c.Rejected):c.authorize(other,{},'series-54',book)
            with self.assertRaises(c.Rejected):c.authorize(other,{'456':{'series':[]}},'series-54',book)
            c.authorize(user,c.load(root/'creators.json'),'series-54',book)
    def test_reject(self):
        for keys in [{'cover','001'},{'cover','001','002','003'}]:
            with self.assertRaises(c.Rejected):c.decode([package()],keys)
        self.assertFalse(c.ATTACHMENT.match('https://example.com/abc.zip'))
        self.assertFalse(c.ATTACHMENT.match('http://localhost/abc.zip'))
