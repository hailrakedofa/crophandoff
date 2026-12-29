"""Regression: Review re-renders must retain keyboard location and draft state."""
import io, json, os
from pathlib import Path
from PIL import Image
from playwright.sync_api import sync_playwright, expect

ROOT=Path(__file__).resolve().parents[1]
APP=Path(os.environ.get('ARTIFACT',ROOT/'CropHandoff.html')).resolve().as_uri()
opts={'executable_path':os.environ['CHROMIUM_PATH']} if 'CHROMIUM_PATH' in os.environ else {}
checks=0

def make_photo(i,n):
    f=io.BytesIO()
    Image.new('RGB',(i+20,20),(50+i,130-i,80+i)).save(f,'PNG')
    return dict(name=n,mimeType='image/png',buffer=f.getvalue())

with sync_playwright() as pw:
    browser=pw.chromium.launch(headless=True,**opts)
    for w,h in [(1280,850),(390,844)]:
        for count in [2,24]:
            pg=browser.new_page(offline=True,accept_downloads=True,viewport={'width':w,'height':h})
            pg.set_default_timeout(9000)
            pg.on('dialog',lambda d:d.accept())
            errors=[];requests=[]
            pg.on('pageerror',lambda e:errors.append(str(e)))
            pg.on('request',lambda r:requests.append(r.url) if r.url.startswith(('https:','http:')) else None)
            pg.goto(APP);L=pg.locator;dlg=L('#dialog')
            expect(L('#saved')).to_have_text('Saved on this device',timeout=30000)
            # Exact names of first and last photos deliberately match. Focus must
            # be linked to distinct immutable source identity, not the name.
            names=['Shared.png']+[f'Photo {i:02d}.png' for i in range(1,count-1)]+['Shared.png']
            L('#files').set_input_files([make_photo(i,n) for i,n in enumerate(names)])
            expect(L('.source')).to_have_count(count);expect(L('#saved')).to_have_text('Saved on this device',timeout=30000)
            L('#reviewDesk').click();expect(L('.review-source')).to_have_count(count)
            first=L('.review-source').first
            sec=L('.review-source').last
            field=sec.get_by_label('Image description for the delivery')
            credit=sec.get_by_label('Photo credit (optional)')
            def btn(name):return sec.get_by_role('button',name=name,exact=True)
            first.get_by_label('Image description for the delivery').fill('First unsaved draft')
            def activate(name,next_name,pointer=False):
                action=btn(name);action.focus()
                action.evaluate("""e=>{const d=e.closest('dialog'); const r=e.getBoundingClientRect(); const a=d.getBoundingClientRect();d.scrollTop+=r.top-(a.top+a.height*.55)}""")
                before=dlg.evaluate('d=>d.scrollTop')
                before_y=action.bounding_box()['y']
                assert before>0,(count,w,name,before)
                if count==24 and w==390:assert before>9000,(count,w,name,before)
                if pointer:action.click()
                else:pg.keyboard.press('Enter')
                expect(action).to_be_focused()
                after=dlg.evaluate('d=>d.scrollTop');after_y=action.bounding_box()['y']
                # Wrapped draft status text can change one line's height. Keep
                # the actual focused control anchored, not the old raw offset.
                assert abs(after_y-before_y)<=2 and abs(after-before)<=55,(w,count,name,before,after,before_y,after_y)
                pg.keyboard.press('Tab')
                expect(btn(next_name)).to_be_focused()
                assert dlg.evaluate('d=>d.scrollTop')>0
                first_value=first.get_by_label('Image description for the delivery').input_value()
                assert first_value=='First unsaved draft'
                expect(L('#saved')).to_have_text('Saved on this device',timeout=30000)
                if os.getenv('EVIDENCE_DIR') and count==24 and not pointer:
                    pg.screenshot(path=str(Path(os.environ['EVIDENCE_DIR'])/f'review-keyboard-{w}-{name.replace(" ","-")}.png'))
            field.fill('Final approved text');credit.fill('Photo credit')
            activate('Save notes','Discard note draft')
            expect(field).to_have_value('Final approved text')
            field.fill('Draft to discard')
            activate('Discard note draft','Mark reviewed')
            expect(field).to_have_value('Final approved text')
            activate('Mark reviewed','Inspect crop')
            expect(sec.locator('.review-heading')).to_contain_text('· reviewed')
            expect(first.locator('.review-heading')).to_contain_text('· not reviewed')
            # An amended committed note invalidates the approval. A second mark
            # and a pointer-driven discard must stay on the final source.
            field.fill('Second note')
            activate('Save notes','Discard note draft')
            expect(sec.locator('.review-heading')).to_contain_text('· not reviewed')
            credit.fill('Discard credit')
            activate('Discard note draft','Mark reviewed',pointer=True)
            expect(credit).to_have_value('Photo credit')
            activate('Mark reviewed','Inspect crop')
            expect(sec.locator('.review-heading')).to_contain_text('· reviewed')
            checks+=6
            # If a pointer-like activation does not focus its clicked button
            # (the browser's focus policy), do not steal existing header focus.
            L('#closeDialog').focus()
            btn('Save notes').evaluate('e=>e.click()')
            expect(L('#closeDialog')).to_be_focused()
            expect(L('#saved')).to_have_text('Saved on this device',timeout=30000)
            L('#closeDialog').click();pg.reload()
            expect(L('#saved')).to_have_text('Restored from this device')
            L('#reviewDesk').click()
            expect(field).to_have_value('Second note')
            expect(credit).to_have_value('Photo credit')
            expect(first.get_by_label('Image description for the delivery')).to_have_value('First unsaved draft')
            expect(sec.locator('.review-heading')).to_contain_text('· reviewed')
            # Raw keyboard tab from the last section's final action should now
            # reach the modal's export button rather than first-photo controls.
            btn('Inspect crop').focus();pg.keyboard.press('Tab')
            expect(pg.get_by_role('button',name='Export reviewed photos only')).to_be_focused()
            assert not errors and not requests,(errors,requests)
            print(f'{count} photos, {w}px: repeated note/approval actions retained last-source focus, viewport anchor, saved notes and first-source draft.',flush=True)
            pg.close()
    browser.close()
print(f'PASS: {checks} repeated activation/scroll/focus sequences, including pointer restore, actual reload and next Tab in four independent Chromium desks.')
