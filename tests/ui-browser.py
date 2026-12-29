"""Exercise the redesigned local-only UI, real crop pixels and CSS reflow."""
import io,json,os,tempfile,zipfile
from pathlib import Path
from PIL import Image,ImageDraw
from playwright.sync_api import sync_playwright,expect
ROOT=Path(__file__).resolve().parents[1]
def contrast(a,b):
 def lum(s):
  rgb=[int(s[i:i+2],16)/255 for i in (0,2,4)]
  return sum((x/12.92 if x<=.04045 else ((x+.055)/1.055)**2.4)*k for x,k in zip(rgb,(.2126,.7152,.0722)))
 la,lb=sorted((lum(a),lum(b)));return (lb+.05)/(la+.05)
# Chosen text, warning, direct-button and focus colors against actual backgrounds.
pairs=[('f1f3f4','17191b',4.5),('f1f3f4','202326',4.5),('b8c0c6','202326',4.5),('b8c0c6','333333',4.5),('a1aeb8','17191b',4.5),('ffbd67','202326',4.5),('241a0b','ffbd67',4.5),('ffd08a','202326',4.5),('ffb5a8','202326',4.5),('ffe5c7','443119',4.5),('ffdaac','292d30',3.0),('626e77','202326',3.0)]
for a,b,t in pairs:assert contrast(a,b)>=t,(a,b,contrast(a,b))
print('Contrast palette:',len(pairs),'pairs')
with tempfile.TemporaryDirectory() as temp, sync_playwright() as pw:
 tmp=Path(temp);opts={'executable_path':os.environ['CHROMIUM_PATH']} if 'CHROMIUM_PATH' in os.environ else {}
 browser=pw.chromium.launch(headless=True,**opts)
 ctx=browser.new_context(offline=True,accept_downloads=True,viewport={'width':1280,'height':850},reduced_motion='reduce')
 pg=ctx.new_page();pg.set_default_timeout(18000);pg.on('dialog',lambda d:d.accept());errors=[];requests=[]
 pg.on('pageerror',lambda e:errors.append(str(e)));pg.on('request',lambda r:requests.append(r.url) if r.url.startswith(('http://','https://')) else None)
 L=pg.locator
 def show(n):
  if os.getenv('EVIDENCE_DIR'):pg.screenshot(path=Path(os.environ['EVIDENCE_DIR'])/(n+'.png'),full_page=True)
 pg.goto((ROOT/'CropHandoff.html').as_uri());expect(L('.source')).to_have_count(2,timeout=25000);expect(L('#saved')).to_have_text('Saved on this device',timeout=25000)
 assert L('#imBox').is_visible() and not L('#frameBox').is_visible()
 assert L('#reset').bounding_box()['y']+L('#reset').bounding_box()['height']<=850
 show('desktop')
 # Navigation uses real next/previous, keyboard, selected title and focus.
 L('#nextPhoto').focus();pg.keyboard.press('Enter')
 expect(L('#photoTitle')).to_have_text('Studio plant.png');expect(L('#prevPhoto')).to_be_focused();expect(L('#nextPhoto')).to_be_disabled()
 pg.keyboard.press('Enter');expect(L('#photoTitle')).to_have_text('Ochre vessel.png');expect(L('#nextPhoto')).to_be_focused()
 L('.source').nth(1).focus();pg.keyboard.press('Enter');expect(L('.source').nth(1)).to_be_focused()
 L('.source').first.click();expect(L('#photoTitle')).to_have_text('Ochre vessel.png')
 L('#outputView').click();expect(L('#outputView')).to_have_attribute('aria-pressed','true');expect(L('#frameBox')).to_be_visible();expect(L('#imBox')).to_be_hidden();show('frame')
 L('#reviewDesk').click();expect(L('dialog')).to_be_visible();assert L('dialog').get_attribute('aria-labelledby')=='dialogTitle'
 expect(L('.review-contact canvas')).to_have_count(6);show('review');pg.keyboard.press('Escape');expect(L('dialog')).not_to_be_visible()
 # Known synthetic bands. Actual source click -> focal -> large composed preview
 # -> ZIP pixel identity, and mobile selection should not steal focus.
 image=Image.new('RGB',(300,100),'#ff0000');d=ImageDraw.Draw(image);d.rectangle((100,0,199,99),fill='#00ff00');d.rectangle((200,0,299,99),fill='#0000ff');b=io.BytesIO();image.save(b,format='PNG')
 L('#files').set_input_files({'name':'bands.png','mimeType':'image/png','buffer':b.getvalue()});expect(L('#photoTitle')).to_have_text('bands.png')
 t=dict(id='square',name='Square',w=100,h=100,format='png',fit='cover',quality=90,bg='#ffffff',noUpscale=False)
 kit={'kind':'crophandoff-kit','version':1,'kit':{'name':'Fixture', 'targets':[t,{**t,'id':'portrait','name':'Portrait','w':80,'h':100}]}}
 L('#deskMenu').click();L('#restoreInput').set_input_files({'name':'kit.json','mimeType':'application/json','buffer':json.dumps(kit).encode()});expect(L('#kitSummary')).to_have_text('Fixture')
 L('#sourceView').click();expect(L('#imBox')).to_be_visible();box=L('#imBox').bounding_box()
 L('#imBox').click(position={'x':box['width']*.85,'y':box['height']*.50})
 assert abs(float(L('#ox').inner_text().rstrip('%'))-85)<=1;assert abs(float(L('#oy').inner_text().rstrip('%'))-50)<=1
 L('#outputView').click();sample=pg.evaluate("Array.from(document.querySelector('#frameCanvas').getContext('2d').getImageData(50,50,1,1).data)")
 assert sample==[0,0,255,255],sample
 framed=pg.evaluate("Array.from(document.querySelector('#frameCanvas').getContext('2d').getImageData(0,0,100,100).data)")
 with pg.expect_download(timeout=30000) as down:L('#export').click()
 with zipfile.ZipFile(Path(down.value.path())) as z:
  manifest=json.loads(z.read('manifest.json'));im=Image.open(io.BytesIO(z.read(manifest['outputs'][0]['file']))).convert('RGBA')
  assert bytes(framed)==im.tobytes()
 # Real 320 CSS px corresponds to reflow envelope at 400% on a 1280px
 # display; 640 CSS px at 200%. Include common device widths and a tablet.
 for w in [280,320,360,390,640,768,1280,1920]:
  pg.set_viewport_size({'width':w,'height':850})
  assert pg.evaluate('document.documentElement.scrollWidth<=innerWidth'),w
  if w<=850:
   assert L('#placementSelect').is_visible()
   L('#placementSelect').focus();L('#placementSelect').select_option('portrait')
   expect(L('#placementSelect')).to_be_focused();expect(L('.card').nth(1)).to_have_attribute('aria-pressed','true')
   assert L('#placementSelect').bounding_box()['y']<L('#proofs').bounding_box()['y']
  else:assert not L('#placementSelect').is_visible()
 # Fresh sample mobile screenshot so comparison uses the identical source data.
 mobile=browser.new_page(viewport={'width':390,'height':844},offline=True)
 mobile.goto((ROOT/'CropHandoff.html').as_uri());expect(mobile.locator('.source')).to_have_count(2,timeout=25000)
 expect(mobile.locator('#saved')).to_have_text('Saved on this device',timeout=25000)
 if os.getenv('EVIDENCE_DIR'):mobile.screenshot(path=Path(os.environ['EVIDENCE_DIR'])/'mobile.png',full_page=True)
 mobile.close()
 assert not requests and not errors,(requests,errors)
 print('PASS: exact entrypoint, filmstrip keyboard/edge focus, both modes, per-source review proofs, source-click coordinate and byte-identical RGBA frame ↔ actual PNG ZIP, focus-stable mobile placement picker, 8 responsive widths, no page errors or external network requests.')
 ctx.close();browser.close()
