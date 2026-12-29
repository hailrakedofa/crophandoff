"""Build the zero-install offline application from the auditable source template."""
import base64,hashlib,re
from pathlib import Path
ROOT=Path(__file__).resolve().parent
def build():
    html=(ROOT/'index.html').read_text(encoding='utf-8')
    css=(ROOT/'src/style.css').read_text(encoding='utf-8')
    html=html.replace('<link rel="stylesheet" href="src/style.css">','<style>'+css+'</style>')
    modules=re.findall(r'<script src="(src/[\w.]+)" defer></script>',html)
    assert len(modules)==7
    code='\n'.join((ROOT/p).read_text(encoding='utf-8') for p in modules)
    assert '</script' not in code.lower()
    for p in modules: html=html.replace(f'<script src="{p}" defer></script>','')
    # The application initializes after the body is parsed, not in the <head>.
    html=html.replace('</body>','<script>'+code+'</script></body>')
    digest=base64.b64encode(hashlib.sha256(code.encode()).digest()).decode()
    html=html.replace("script-src 'self'","script-src 'sha256-"+digest+"'")
    license_text=(ROOT/'LICENSE').read_text(encoding='utf-8').strip()
    assert '--' not in license_text
    start, end_tag, tail=html.rpartition('</html>')
    assert end_tag and not tail.strip()
    html=start+'<!--\n'+license_text+'\n-->\n'+end_tag+tail
    (ROOT/'CropHandoff.html').write_bytes(html.encode('utf-8'))
if __name__=='__main__': build()
