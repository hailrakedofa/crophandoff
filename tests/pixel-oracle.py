from pathlib import Path
import io,json,zipfile,hashlib,tempfile,shutil,os
from fractions import Fraction as F
from PIL import Image
from playwright.sync_api import sync_playwright,expect
R=Path(__file__).resolve().parents[1]
chromium={'executable_path':os.environ['CHROMIUM_PATH']} if 'CHROMIUM_PATH' in os.environ else {}
temp=tempfile.TemporaryDirectory();out=Path(temp.name)
a=out/'CropHandoff.html';shutil.copyfile(Path(os.environ.get('ARTIFACT',R/'CropHandoff.html')),a)
ngeom=nsample=nsquare=0; maxerr=0; bykind={}
def mk(sz):
 im=Image.new('RGB',sz); im.putdata([(x,y,(x+y)//2) for y in range(sz[1]) for x in range(sz[0])]); bio=io.BytesIO(); im.save(bio,'PNG'); return bio.getvalue()
long='Gallery-'+('C'*124)+'-β.png'
ims={long:((160,96),mk((160,96))),'Portrait.png':((96,160),mk((96,160)))}
def spec(i,name,w,h,fit='cover',fmt='png',no=False):
 return dict(id=i,name=name,w=w,h=h,fit=fit,format=fmt,quality=90,bg='#ec1cb5',noUpscale=no)
ts=[spec('square','Square',96,96),spec('wide','Wide',80,48),spec('vertical','Tall',48,80),spec('matte','Matte square',96,96,'contain'),spec('exact','Exact',160,96),spec('small','Mini',32,32),spec('block','Blocked',320,320,no=True)]
kit={'kind':'crophandoff-kit','version':1,'kit':{'name':'Geometry fixture','targets':ts}}
def truth(sw,sh,t,p):
 tw,th=t['w'],t['h']
 if t['fit']=='contain':
  factor=min(F(tw,sw),F(th,sh)); ow=sw*factor;oh=sh*factor
  return F(0),F(0),F(sw),F(sh),(tw-ow)/2,(th-oh)/2,ow,oh
 if sw*th>sh*tw:cw=F(sh*tw,th);ch=F(sh)
 else: cw=F(sw);ch=F(sw*th,tw)
 def start(size,c,f):return min(F(size)-c,max(F(0),F(size)*f-c/2))
 return start(sw,cw,p[0]),start(sh,ch,p[1]),cw,ch,F(0),F(0),F(tw),F(th)
def readzip(data):
 z=zipfile.ZipFile(io.BytesIO(data)); assert z.testzip() is None;return z,json.loads(z.read('manifest.json'))
with sync_playwright() as pw:
 br=pw.chromium.launch(headless=True,**chromium);cx=br.new_context(offline=True,accept_downloads=True,viewport={'width':1240,'height':860})
 p=cx.new_page();err=[];req=[];p.on('pageerror',lambda e:err.append(str(e)));p.on('request',lambda r:req.append(r.url) if r.url.startswith(('http:','https:')) else None);p.on('dialog',lambda x:x.accept())
 l=p.locator; p.set_default_timeout(6000);p.goto(a.as_uri());expect(l('#saved')).to_have_text('Saved on this device');p.screenshot(path=str(out/'desktop.png'))
 l('#files').set_input_files([dict(name=n,mimeType='image/png',buffer=x[1]) for n,x in ims.items()]);expect(l('#status')).to_contain_text('2 added')
 def load(v):
  if not l('#dialog').is_visible():l('#deskMenu').click()
  l('#restoreInput').set_input_files(dict(name='fixture.json',mimeType='application/json',buffer=json.dumps(v).encode()))
 def download(btn):
  with p.expect_download() as d:btn.click()
  return Path(d.value.path()).read_bytes()
 load(kit);expect(l('#kitSummary')).to_have_text('Geometry fixture')
 def sliders(x,y):
  for k,n in [('fx',x),('fy',y)]:
   s=l('#'+k);s.focus();p.keyboard.press('Home' if n<51 else 'End')
   for _ in range(min(n,100-n)):p.keyboard.press('ArrowRight' if n<51 else 'ArrowLeft')
  expect(l('#ox')).to_have_text(str(x)+'%');expect(l('#oy')).to_have_text(str(y)+'%')
 for idx,pt in enumerate([(0,0),(50,50),(100,100),(25,75)]):
  px,py=pt
  for j in range(2):
   l('.source').nth(j).click();sliders(px,py)
  batch=download(l('#export'));z,m=readzip(batch);assert len(m['outputs'])==12 and len(m['skips'])==2
  coords=list(map(lambda n:F(n,100),pt))
  for o in m['outputs']:
   t=next(t for t in ts if t['name']==o['output']);srcsize=ims[o['source']][0]; sw,sh=srcsize
   sx,sy,cw,ch,left,top,ow,oh=truth(sw,sh,t,coords);tw,th=t['w'],t['h']; assert max(abs(x-y) for x,y in zip(o['sourceCrop'],[sx,sy,cw,ch]))<1e-9 and all(abs(x-y)<1e-10 for x,y in zip(o['focal'],coords));ngeom+=1
   im=Image.open(io.BytesIO(z.read(o['file']))).convert('RGB');assert im.size==(tw,th)
   # For a coordinate-encoded ramp, box-resampling of a linear function should yield the mapped pixel centre, within rounding. Only sample matte well away from the transition.
   for x in range(2,tw-2, max(1,tw//9)):
    for y in range(2,th-2,max(1,th//8)):
     xx=F(2*x+1,2); yy=F(2*y+1,2)
     inside=left+2<=xx<=left+ow-2 and top+2<=yy<=top+oh-2
     matte=xx<left-2 or yy<top-2 or xx>left+ow+2 or yy>top+oh+2
     if inside:
      rx=float(sx+(xx-left)*cw/ow-F(1,2));ry=float(sy+(yy-top)*ch/oh-F(1,2));v=im.getpixel((x,y));error=max(abs(v[0]-rx),abs(v[1]-ry)); maxerr=max(maxerr,error); nsample+=1;assert error<=3.2,(o['output'],srcsize,pt,x,y,v,rx,ry)
      if ow==cw and oh==ch and sx.denominator==1 and sy.denominator==1 and left.denominator==1 and top.denominator==1:
       assert v==(int(rx),int(ry),(int(rx)+int(ry))//2);nsquare+=1
     elif matte:
      assert im.getpixel((x,y))==(236,28,181);nsample+=1
  if idx==3:
   assert download(l('#export'))==batch; print('Repeat export byte-identical',hashlib.sha256(batch).hexdigest())
 print('Geometry outputs',ngeom,'pixel samples',nsample,'all-channel exact at 1:1',nsquare,'max ramp deviation',maxerr,flush=True)
 p.set_viewport_size({'width':320,'height':680});l('.source').first.click()
 def dims(): return p.evaluate('({vw:innerWidth,sw:document.documentElement.scrollWidth,dw:document.querySelector("dialog").clientWidth,ds:document.querySelector("dialog").scrollWidth})')
 print('Mobile long source normal:',dims(),flush=True);p.screenshot(path=str(out/'mobile.png'))
 l('#reviewDesk').click(); print('Review dialog long name:',dims(),flush=True)
 sec=l('.review-source').first;sec.get_by_label('Image description for the delivery').fill('Our geometry fixture');sec.get_by_role('button',name='Save notes',exact=True).click();sec.get_by_role('button',name='Mark reviewed').click();rr,mm=readzip(download(p.get_by_role('button',name='Export reviewed photos only')));assert len(mm['outputs'])==6 and all(o['reviewed'] for o in mm['outputs'])
 l('#deskMenu').click();original=json.loads(download(p.get_by_role('button',name='Back up desk + original images')))
 import base64
 assert all(base64.b64decode(src['data'])==ims[src['name']][1] for src in original['photos']); print('all original source bytes matched backup',flush=True)
 p.get_by_role('button',name='Clear source tray').click();expect(l('.source')).to_have_count(0);load(original);expect(l('#counts')).to_contain_text('1 reviewed')
 updated=download(l('#export'));u,mu=readzip(updated);assert all(z.read(o['file'])==u.read(o['file']) for o in m['outputs']);print('Restored outputs byte-identical',flush=True)
 load({'kind':'crophandoff-desk','version':1,'kit':original['kit'],'kits':[],'photos':[original['photos'][0],{**original['photos'][1],'data':'AAAA'}]});expect(l('#dialogError')).not_to_have_text('');l('#closeDialog').click();expect(l('.source')).to_have_count(2)
 l('#files').set_input_files(dict(name='invalid.png',mimeType='image/png',buffer=b'not-a-png'));expect(l('#status')).to_contain_text('Not added');expect(l('.source')).to_have_count(2); print('invalid file and non-first invalid backup row rejected atomically')
 l('.card').nth(1).focus();p.keyboard.press('Enter');print('After selecting proof via Enter:',p.evaluate("document.activeElement.tagName+'#'+document.activeElement.id"));p.keyboard.press('Tab');print('Next Tab:',p.evaluate("document.activeElement.tagName+'#'+document.activeElement.id+' '+document.activeElement.textContent.slice(0,34)"))
 named={**kit,'kit':{**kit['kit'],'name':'M'*72}};load(named);expect(l('#kitSummary')).to_have_text('M'*72); print('320px max valid kit name:',dims());p.screenshot(path=str(out/'long-kit.png'))
 assert not err and not req; assert (ngeom,nsample,nsquare)==(48,3696,960);print('Runtime errors',err,'HTTP/S',req,'browser',br.version, flush=True);br.close()
