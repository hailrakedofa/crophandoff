"""Capture read-only visual evidence of first run, original imported fixtures and empty desk."""
import io, math, os, random
from pathlib import Path
from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright, expect

ROOT=Path(__file__).resolve().parents[1]
APP=Path(os.environ.get('ARTIFACT',ROOT/'CropHandoff.html')).resolve().as_uri()
OUT=Path(os.environ['EVIDENCE_DIR']);OUT.mkdir(parents=True,exist_ok=True)

def make_still(w,h,seed):
    # Original, deterministic botanical cut-paper studies; no downloaded imagery.
    scale=2
    im=Image.new('RGB',(w*scale,h*scale),'#eadfca')
    d=ImageDraw.Draw(im)
    def poly(points,color):
        d.polygon([(int(x*w*scale),int(y*h*scale)) for x,y in points],fill=color)
    def circle(x,y,r,color):
        X,Y=x*w*scale,y*h*scale;rr=r*min(w,h)*scale
        d.ellipse((int(X-rr),int(Y-rr),int(X+rr),int(Y+rr)),fill=color)
    poly([(0,.78),(1,.52),(1,1),(0,1)],'#cdc2ac')
    # Focal object deliberately off centre, to make the two portrait placements distinct.
    x=.65 if seed==1 else .36
    circle(x+.04,.64,.23,'#9b907a')
    circle(x,.59,.23,'#963829')
    circle(x-.012,.57,.217,'#edd5a0')
    circle(x-.012,.57,.20,'#dd805b')
    rng=random.Random(seed)
    for i in range(10):
        a=(i+.08)*2*math.pi/10;b=(i+.90)*2*math.pi/10
        cx=(x-.012)*w*scale;cy=.57*h*scale;r=.185*min(w,h)*scale
        pts=[(cx+math.cos((a+b)/2)*.1*r,cy+math.sin((a+b)/2)*.1*r)]
        pts += [(cx+math.cos(a+(b-a)*j/10)*r,cy+math.sin(a+(b-a)*j/10)*r) for j in range(11)]
        d.polygon(pts,fill=rng.choice(['#bb4437','#c65841','#d65f48','#be4e3b']))
    for j in range(3):
        bx=x-.09-j*.075;by=.33-j*.025
        poly([(bx,by),(bx-.11,by-.14),(bx-.07,by-.135),(bx+.008,by-.055)],['#475d40','#738165','#374c38'][j])
    f=io.BytesIO();im.resize((w,h),Image.Resampling.LANCZOS).save(f,'PNG')
    return f.getvalue()

fixtures=[{'name':n,'mimeType':'image/png','buffer':make_still(w,h,s)} for n,w,h,s in
          [('Citrus cut study.png',1000,640,1),('Citrus upright.png',580,800,2)]]
with sync_playwright() as pw:
    opts={'executable_path':os.environ['CHROMIUM_PATH']} if os.environ.get('CHROMIUM_PATH') else {}
    br=pw.chromium.launch(headless=True,**opts)
    for label,w,h in [('desktop',1280,850),('mobile',390,844)]:
        pg=br.new_page(offline=True,viewport={'width':w,'height':h},device_scale_factor=1)
        pg.on('dialog',lambda dg:dg.accept())
        pg.goto(APP);l=pg.locator;expect(l('#saved')).to_have_text('Saved on this device',timeout=15000)
        pg.screenshot(path=OUT/(label+'.png'),full_page=True)
        l('#files').set_input_files(fixtures);expect(l('.source')).to_have_count(2)
        l('.source').first.click();expect(l('#photoTitle')).to_have_text('Citrus cut study.png')
        l('.card').nth(2).click();expect(l('.card').nth(2)).to_have_attribute('aria-pressed','true')
        l('#fx').focus();pg.keyboard.press('End')
        for _ in range(35):pg.keyboard.press('ArrowLeft')
        expect(l('#ox')).to_have_text('65%');expect(l('#saved')).to_have_text('Saved on this device',timeout=15000)
        pg.evaluate('window.scrollTo(0,0)')
        pg.screenshot(path=OUT/(label+'-imported.png'),full_page=True)
        l('#deskMenu').click();pg.get_by_role('button',name='Clear source tray',exact=True).click()
        expect(l('.source')).to_have_count(0);expect(l('#saved')).to_have_text('Saved on this device',timeout=15000)
        pg.evaluate('window.scrollTo(0,0)');pg.screenshot(path=OUT/(label+'-empty.png'),full_page=True)
        pg.close()
    br.close()
print('Captured example, two imported synthetic studies, and intentional empty state at both viewports.')
