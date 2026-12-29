"""Independent ZIP, CRC, file signatures, dimensions, crop/focal + letterbox pixel oracle."""
import io,sys,zipfile
from PIL import Image
with zipfile.ZipFile(sys.argv[1]) as z:
    assert z.testzip() is None
    assert z.namelist()==['01-bands/01-left.png','01-bands/02-middle.jpg','01-bands/03-right.webp','01-bands/04-letterbox.png','demo0.png','demo1.png']
    for i,name in enumerate(z.namelist()):
        im=Image.open(io.BytesIO(z.read(name)))
        assert im.size == ((100,100) if i<4 else [(1600,1000),(1200,1300)][i-4])
        assert im.format==['PNG','JPEG','WEBP','PNG','PNG','PNG'][i]
        im=im.convert('RGB')
        if i<3:
            color=[(255,0,0),(0,255,0),(0,0,255)][i]
            for pos in [(x,y) for x in [5,25,50,75,95] for y in [3,20,50,80,97]]:
                assert max(abs(a-b) for a,b in zip(im.getpixel(pos),color))<=5,(name,pos)
        if i==3:
            assert im.getpixel((50,1))==(204,0,204) and im.getpixel((50,96))==(204,0,204)
            for x,e in [(8,(255,0,0)),(50,(0,255,0)),(92,(0,0,255))]: assert im.getpixel((x,50))==e
print('Independent Pillow/zipfile: 6 CRCs + signatures + dimensions, 75 focal crop samples, 5 matte samples passed.')
