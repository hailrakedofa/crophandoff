"""Fault injection in our local browser context only; no filesystem/preferences changed."""
import base64,io,json,os
from pathlib import Path
from PIL import Image
from playwright.sync_api import sync_playwright,expect
APP=(Path(__file__).resolve().parents[1]/'CropHandoff.html').as_uri()
FAULTS="""(() => {
 const transaction=IDBDatabase.prototype.transaction, open=IDBFactory.prototype.open, put=IDBObjectStore.prototype.put;
 const consume=(name)=>{let val=sessionStorage.getItem(name);if(val)sessionStorage.removeItem(name);return val;};
 IDBFactory.prototype.open=function(...args){if(consume('denyOpen'))throw new DOMException('Injected permission error','SecurityError');return open.apply(this,args)};
 IDBDatabase.prototype.transaction=function(stores,mode,...other){const tx=transaction.call(this,stores,mode,...other);if(mode==='readonly' && consume('abortRead')) queueMicrotask(()=>tx.abort());return tx};
 IDBObjectStore.prototype.put=function(...args){if(consume('denyPut'))throw new DOMException('Injected quota error','QuotaExceededError');return put.apply(this,args)};
})();"""
# Separate read-only cursor independent of application code.
READ="""async()=>{const db=await new Promise((yes,no)=>{const r=indexedDB.open('crophandoff-workbench-v1',1);r.onsuccess=()=>yes(r.result);r.onerror=()=>no(r.error)});
try{const desk=await new Promise((yes,no)=>{const tx=db.transaction('desk','readonly');const r=tx.objectStore('desk').get('current');tx.oncomplete=()=>yes(r.result);tx.onabort=()=>no(tx.error)});
if(!desk)return null;const copy=structuredClone(desk);for(const p of copy.photos){const a=await p.blob.arrayBuffer();p.blob={length:a.byteLength,type:p.blob.type,digest:Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',a))).map(v=>v.toString(16).padStart(2,'0')).join('')};}return copy;
}finally{db.close()}}"""
BOOT="() => document.querySelector('#desk').inert===false"
def png(color):
 f=io.BytesIO();Image.new('RGB',(300,150),color).save(f,'PNG');return f.getvalue()
def source(pg,n,color):
 pg.locator('#files').set_input_files({'name':n,'mimeType':'image/png','buffer':png(color)})
 expect(pg.locator('#photoTitle')).to_have_text(n)
def loaded(pg,title='Restored from this device'):
 expect(pg.locator('#saved')).to_have_text(title);assert pg.evaluate(BOOT)
def fault(pg,name):
 pg.evaluate("(name)=>sessionStorage.setItem(name,'1')",name)
def disk(pg):
 return pg.evaluate(READ)
def mark(pg,txt):
 expect(pg.locator('#storageMessage')).to_contain_text(txt,timeout=25000)
 assert pg.locator('#storageNotice').is_visible()
def click(pg,name):
 pg.get_by_role('button',name=name,exact=True).click()
def visit(ctx):
 pg=ctx.new_page();pg.on('dialog',lambda d:d.accept());pg.add_init_script(FAULTS);pg.goto(APP);return pg

with sync_playwright() as pw:
 opts={'executable_path':os.environ['CHROMIUM_PATH']} if 'CHROMIUM_PATH' in os.environ else {}
 b=pw.chromium.launch(headless=True,**opts)
 ctx=b.new_context(offline=True,accept_downloads=True,viewport={'width':1280,'height':850})
 a=visit(ctx); loaded(a,'Saved on this device')
 source(a,'user-proof.png','green');loaded(a,'Saved on this device')
 original=disk(a);assert [p['name'] for p in original['photos']]==['user-proof.png']
 # Real transaction abort after cursor was registered. An existing record is not
 # equivalent to an empty result, and there must be no hidden demo write.
 fault(a,'abortRead');a.reload();mark(a,'Nothing was written.')
 assert a.evaluate('document.querySelector("#desk").inert')
 assert disk(a)==original
 click(a,'Retry opening local desk');loaded(a);assert disk(a)==original
 expect(a.locator('#photoTitle')).to_have_text('user-proof.png')
 # A separate denial at factory.open() must be recoverable, too.
 fault(a,'denyOpen');a.reload();mark(a,'SecurityError')
 assert disk(a)==original
 # Reload after an untouched database, no retry click, still restores exact data.
 a.reload();loaded(a);assert disk(a)==original
 # The explicit temporary branch permits work but never changes the saved desk.
 fault(a,'denyOpen');a.reload();mark(a,'Nothing was written.')
 click(a,'Open temporary desk');mark(a,'Temporary desk')
 source(a,'temporary.png','orange')
 assert disk(a)==original
 with a.expect_download() as out:click(a,'Download desk backup')
 backup=json.loads(Path(out.value.path()).read_text());assert [p['name'] for p in backup['photos']]==['temporary.png']
 a.reload();loaded(a);assert disk(a)==original
 # Inject a write-time quota DOMException; prior file and revision survive.
 a.set_viewport_size({'width':390,'height':844});fault(a,'denyPut')
 a.locator('#fx').focus();a.keyboard.press('End')
 mark(a,'QuotaExceededError');assert disk(a)==original
 assert a.locator('#storageMessage').get_attribute('role')=='alert'
 assert a.locator('#storageMessage').is_visible()
 if os.getenv('EVIDENCE_DIR'):a.screenshot(path=Path(os.environ['EVIDENCE_DIR'])/'storage-warning.png',full_page=True)
 assert a.evaluate('document.documentElement.scrollWidth<=innerWidth')
 expect(a.locator('#ox')).to_have_text('100%')
 with a.expect_download() as out:click(a,'Download desk backup')
 assert json.loads(Path(out.value.path()).read_text())['photos'][0]['point'][0]==1
 click(a,'Retry saving');loaded(a,'Saved on this device')
 newer=disk(a);assert newer!=original and newer['photos'][0]['point'][0]==1
 # A write failure inside the modal must have an accessible in-modal warning.
 a.locator('#reviewDesk').click();fault(a,'denyPut')
 a.locator('.review-source').first.get_by_label('Image description for the delivery').fill('note after quota')
 expect(a.locator('#dialogStorageWarning')).to_contain_text('QuotaExceededError',timeout=25000)
 assert a.locator('#dialogStorageWarning').is_visible() and a.locator('#dialogStorageWarning').get_attribute('role')=='alert'
 assert disk(a)==newer
 a.locator('#closeDialog').click();click(a,'Retry saving');loaded(a,'Saved on this device')
 assert disk(a)['photos'][0]['noteDraft']['alt']=='note after quota'
 newer=disk(a)
 # Two real tabs, both start from the same revision. The second write must fail
 # closed, even if the stale tab continues editing or triggers visibility saves.
 c=visit(ctx);loaded(c);assert disk(c)==newer
 c.locator('#fy').focus();c.keyboard.press('End');loaded(c,'Saved on this device')
 newest=disk(c);assert newest!=newer
 a.locator('#fx').focus();a.keyboard.press('Home');mark(a,'Another desk changed')
 assert disk(c)==newest
 a.locator('#fy').focus();a.keyboard.press('Home')
 a.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
 assert disk(c)==newest
 assert a.get_by_role('button',name='Retry saving',exact=True).count()==0
 with a.expect_download() as out:click(a,'Download desk backup')
 assert json.loads(Path(out.value.path()).read_text())['photos'][0]['point']==[0,0]
 click(a,'Reload saved desk');loaded(a);assert disk(a)==newest
 expect(a.locator('#ox')).to_have_text('100%');expect(a.locator('#oy')).to_have_text('100%')
 # A valid, intentionally empty tray remains empty after reload; no demos appear.
 a.locator('#deskMenu').click();click(a,'Clear source tray');loaded(a,'Saved on this device')
 empty=disk(a);assert empty['photos']==[]
 a.reload();loaded(a);assert disk(a)==empty;expect(a.locator('.source')).to_have_count(0)
 # A present unversioned legacy snapshot must not be treated as absent.
 a.evaluate("""async()=>{const db=await new Promise((ok,no)=>{let r=indexedDB.open('crophandoff-workbench-v1',1);r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error);});try{await new Promise((ok,no)=>{let tx=db.transaction('desk','readwrite'),s=tx.objectStore('desk'),r=s.get('current');r.onsuccess=()=>{let v=r.result;delete v.__cropStorageRevision;s.put(v,'current')};tx.oncomplete=ok;tx.onabort=no;})}finally{db.close();}}""")
 legacy=disk(a);assert '__cropStorageRevision' not in legacy
 a.reload();loaded(a);assert disk(a)==legacy;expect(a.locator('.source')).to_have_count(0)
 source(a,'legacy-user.png','navy');loaded(a,'Saved on this device');assert '__cropStorageRevision' in disk(a)
 print('PASS: actual read abort + denied open; exact original bytes/state unchanged; retry/reload; temporary desk never writes; injected quota preserves last saved copy and permits CAS retry; two-tab stale save rejected; backup of unsaved edits; intentional empty workspace preserved.')
 ctx.close();b.close()
