"""Validate the source/portable contract without running any application code."""
import base64
import hashlib
from html.parser import HTMLParser
from pathlib import Path
import re
import subprocess
import sys

root=Path(__file__).resolve().parents[1]
class Document(HTMLParser):
    def __init__(self):
        super().__init__()
        self.policy=None
        self.script=False
        self.code=[]
        self.licenses=[]
    def handle_starttag(self,tag,attrs):
        a=dict(attrs)
        if tag=='meta' and a.get('http-equiv')=='Content-Security-Policy':
            assert self.policy is None
            self.policy=a['content']
        if tag=='script':
            assert not self.script and 'src' not in a and not self.code
            self.script=True
    def handle_endtag(self,tag):
        if tag=='script':self.script=False
    def handle_data(self,x):
        if self.script:self.code.append(x)
    def handle_comment(self,x):
        if 'MIT License' in x:self.licenses.append(x.strip())

out=root/'CropHandoff.html'
expected=out.read_bytes()
for _ in range(2):
    subprocess.run([sys.executable,str(root/'build.py')],check=True)
    assert out.read_bytes()==expected,'embedded file differs from deterministic rebuild'
doc=Document();doc.feed(expected.decode('utf-8'));doc.close()
token=base64.b64encode(hashlib.sha256(''.join(doc.code).encode('utf-8')).digest()).decode()
assert doc.code and 'script-src '+"'sha256-"+token+"'" in doc.policy.split('; ')
assert "connect-src 'none'" in doc.policy
assert doc.licenses==[(root/'LICENSE').read_text(encoding='utf-8').strip()]
print('Exact portable rebuild ×2; single embedded script matches actual parsed CSP digest; full MIT notice present.')
