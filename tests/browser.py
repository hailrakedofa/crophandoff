"""Real offline desktop & narrow viewport workflow: Playwright, Chromium, Pillow."""
from pathlib import Path
import io,os,tempfile,json,zipfile
from PIL import Image,ImageDraw
from playwright.sync_api import sync_playwright,expect
ROOT=Path(__file__).resolve().parents[1]
with tempfile.TemporaryDirectory() as temp,sync_playwright() as pw:
 tmp=Path(temp);opts={'executable_path':os.environ['CHROMIUM_PATH']} if 'CHROMIUM_PATH' in os.environ else {}
 browser=pw.chromium.launch(headless=True,**opts)
 pg=browser.new_page(offline=True,accept_downloads=True,viewport={'width':1280,'height':850})
 pg.set_default_timeout(9000);err=[];req=[]
 pg.on('pageerror',lambda e:err.append(str(e)));pg.on('request',lambda r:req.append(r.url) if r.url.startswith(('http:','https:')) else None)
 pg.on('dialog',lambda d:d.accept())
 L=pg.locator
 def click(s):L(s).click()
 def btn(s):pg.get_by_role('button',name=s,exact=True).click()
 def expecttext(sel,s):expect(L(sel)).to_have_text(s)
 def upload(v):L('#restoreInput').set_input_files({'name':'test.json','mimeType':'application/json','buffer':json.dumps(v).encode()})
 def delivery(n):
  try:
   with pg.expect_download(timeout=25000) as d:click('#export')
  except Exception:
   print('Export diagnostics:',pg.locator('body').inner_text()[-900:],err);raise
  d.value.save_as(tmp/n)
 def snap(n):
  if os.getenv('EVIDENCE_DIR'):pg.screenshot(path=Path(os.environ['EVIDENCE_DIR'])/n,full_page=True)
 pg.goto((ROOT/'CropHandoff.html').as_uri());expect(L('.source')).to_have_count(2);expecttext('#saved','Saved on this device');snap('desktop.png')
 delivery('demo.zip')
 with zipfile.ZipFile(tmp/'demo.zip') as z:
  assert z.testzip() is None;m=json.loads(z.read('manifest.json'));assert len(m['outputs'])==6 and not m['skips']
  assert all(Image.open(io.BytesIO(z.read(o['file']))).size==(o['width'],o['height']) for o in m['outputs'])
 click('#reviewDesk');sec=L('.review-source').first;sec.get_by_label('Image description for the delivery').fill('Vase <on shelf>');sec.get_by_label('Photo credit (optional)').fill('A & B');sec2=L('.review-source').nth(1);sec2.get_by_label('Image description for the delivery').fill('Keep this second draft')
 sec2.get_by_label('Photo credit (optional)').fill('Second author')
 sec.get_by_role('button',name='Save notes',exact=True).click()
 expect(sec2.get_by_label('Image description for the delivery')).to_have_value('Keep this second draft')
 expect(sec2.get_by_label('Photo credit (optional)')).to_have_value('Second author')
 # Draft survives not only dialog render, but also complete app reload.
 click('#closeDialog');expecttext('#saved','Saved on this device');pg.reload();expecttext('#saved','Restored from this device');click('#reviewDesk')
 expect(sec2.get_by_label('Image description for the delivery')).to_have_value('Keep this second draft')
 sec.get_by_role('button',name='Mark reviewed').click()
 btn('Export reviewed photos only');expect(L('#dialogError')).to_contain_text('pending note draft')
 sec2.get_by_role('button',name='Discard note draft').click()
 expect(L('.review-source').first).to_contain_text('reviewed')
 with pg.expect_download(timeout=25000) as d:btn('Export reviewed photos only')
 d.value.save_as(tmp/'review.zip')
 with zipfile.ZipFile(tmp/'review.zip') as z:
  mm=json.loads(z.read('manifest.json'));assert mm['reviewedOnly'] is True and len(mm['outputs'])==3 and all(o['reviewed'] for o in mm['outputs'])
  pr=z.read('proof.html').decode();assert 'Vase &lt;on shelf&gt;' in pr and 'A &amp; B' in pr
 L('#fx').focus();pg.keyboard.press('End');expect(L('#counts')).to_contain_text('0 reviewed')
 im=Image.new('RGB',(300,100),'red');g=ImageDraw.Draw(im);g.rectangle((100,0,199,99),fill='#00ff00');g.rectangle((200,0,299,99),fill='blue');im.save(tmp/'bands.png')
 L('#files').set_input_files(tmp/'bands.png');expect(L('.source')).to_have_count(1);expecttext('#photoTitle','bands.png')
 t=dict(id='sq',name='Square',w=100,h=100,fit='cover',format='png',quality=90,bg='#ff00ff',noUpscale=False)
 kit={'kind':'crophandoff-kit','version':1,'kit':{'name':'Pixel test','targets':[t,{**t,'id':'matte','name':'Letterbox','fit':'contain'},{**t,'id':'block','name':'Blocked','w':512,'h':512,'noUpscale':True}]}}
 click('#deskMenu');upload(kit);expecttext('#kitSummary','Pixel test');L('#fx').focus();pg.keyboard.press('Home');expecttext('#ox','0%')
 L('#scope').select_option('one');L('#fx').focus();pg.keyboard.press('End');expecttext('#ox','100%');expect(L('.card').first).to_contain_text('custom focus')
 delivery('delivery.zip')
 with zipfile.ZipFile(tmp/'delivery.zip') as z:
  assert z.testzip() is None;m=json.loads(z.read('manifest.json'));assert len(m['outputs'])==2 and len(m['skips'])==1
  ims=[Image.open(io.BytesIO(z.read(o['file']))).convert('RGB') for o in m['outputs']]
  assert ims[0].getpixel((50,50))==(0,0,255) and ims[1].getpixel((50,1))==(255,0,255) and ims[1].getpixel((50,50))==(0,255,0)
  assert all(o['file'].encode() in z.read('proof.html') for o in m['outputs'])
 click('#editKit');pg.get_by_label('Kit name',exact=True).fill('Repeat daily');btn('Save as reusable kit');expecttext('#kitSummary','Repeat daily');expecttext('#saved','Saved on this device')
 pg.reload();expecttext('#photoTitle','bands.png');expecttext('#kitSummary','Repeat daily');click('#deskMenu')
 with pg.expect_download() as d:btn('Back up desk + original images')
 d.value.save_as(tmp/'backup.json');backup=json.loads((tmp/'backup.json').read_text());assert len(backup['photos'])==1 and len(backup['kits'])==1
 btn('Clear source tray');expect(L('.source')).to_have_count(0);click('#deskMenu');upload(backup);expecttext('#photoTitle','bands.png')
 click('#deskMenu');bad=json.loads(json.dumps(backup));bad['photos'][0]['data']='AAAA';upload(bad);expect(L('#dialogError')).to_contain_text('raster image');click('#closeDialog');expecttext('#photoTitle','bands.png')
 L('#files').set_input_files({'name':'not-a-photo.png','mimeType':'image/png','buffer':b'bad'});expect(L('#status')).to_contain_text('Not added');expect(L('.source')).to_have_count(1)
 pg.set_viewport_size({'width':390,'height':844});assert pg.evaluate('document.documentElement.scrollWidth<=innerWidth');snap('mobile.png')
 for fmt,suffix in [('JPEG','jpg'),('WEBP','webp')]:
     fixture=tmp/('other.'+suffix);im.save(fixture,fmt);L('#files').set_input_files(fixture);expecttext('#photoTitle','other.'+suffix)
 # Animated fixtures must be rejected rather than unpredictably flattening.
 for fmt,suffix,reason in [('PNG','png','Animated PNG'),('WEBP','webp','Animated WebP'),('GIF','gif','raster image')]:
  animated=tmp/('animated.'+suffix);im.save(animated,fmt,save_all=True,append_images=[Image.new('RGB',(300,100),'yellow')],duration=100,loop=0)
  n=L('.source').count();L('#files').set_input_files(animated);expect(L('#status')).to_contain_text(reason);expect(L('.source')).to_have_count(n)
 payload=bytearray((tmp/'bands.png').read_bytes());payload[16:20]=(100000).to_bytes(4,'big')
 L('#files').set_input_files({'name':'oversized.png','mimeType':'image/png','buffer':bytes(payload)});expect(L('#status')).to_contain_text('30 megapixels')
 # Adversarial-but-valid long titles and names. Also check focused preview
 # activation via keyboard, not just mouse.
 expecttext('#saved','Saved on this device')
 pg.locator('#files').set_input_files({'name':'X'*138+'.png','mimeType':'image/png','buffer':(tmp/'bands.png').read_bytes()})
 expecttext('#photoTitle','X'*138+'.png')
 click('#deskMenu');kit['kit']['name']='Y'*72;kit['kit']['targets'][0]['name']='Z'*72;upload(kit);expecttext('#kitSummary','Y'*72)
 for width in [280,320,360,1280]:
  pg.set_viewport_size({'width':width,'height':850});assert pg.evaluate('document.documentElement.scrollWidth<=innerWidth'),(width,pg.evaluate('Array.from(document.querySelectorAll("body *")).filter(e=>{let r=e.getBoundingClientRect();return r.width&&r.right>innerWidth+1&&!e.closest("#sources")}).map(e=>[e.tagName,e.id,e.className,e.getBoundingClientRect().right]).slice(0,25)'))
  click('#reviewDesk')
  assert pg.evaluate('(()=>{let d=document.querySelector("dialog");let r=d.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&d.scrollWidth<=d.clientWidth+1;})()'),width
  click('#closeDialog')
 L('.card').nth(1).focus();pg.keyboard.press('Enter')
 expect(L('.card').nth(1)).to_be_focused();expect(L('.card').nth(1)).to_have_attribute('aria-pressed','true')
 assert not err and not req,(err,req)
 print('Chromium',browser.version,'PASS: offline double-click entry, six sample outputs, import, keyboard focal override, direct pixel checks, no-upscale skip, sheet, saved kit/reload, source backup, restore/failed restore atomicity, bad file, mobile width, no HTTP or page errors.')
 browser.close()
