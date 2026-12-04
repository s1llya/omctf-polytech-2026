"""Original vector stickers and small offline GIF loops. Requires Pillow only."""
from pathlib import Path
from PIL import Image, ImageDraw
import math
OUT = Path(__file__).resolve().parents[1] / 'static' / 'media'
OUT.mkdir(exist_ok=True)
colors=['#bdb2e8','#fac9ce','#b4dccc','#f0cc97','#a9ccec','#d6bfaa']
for i,color in enumerate(colors):
    eyes = '<path d="M71 90l14 5-14 5m58-10-14 5 14 5"/>' if i==3 else '<path d="M70 94q8-10 16 0m28 0q8-10 16 0"/>' if i in (1,2) else '<ellipse cx="79" cy="94" rx="4" ry="7" fill="#273344"/><ellipse cx="121" cy="94" rx="4" ry="7" fill="#273344"/>'
    extra = '<path d="M100 158C42 120 62 101 80 115l20 17 20-17c20-14 40 9-20 43Z" fill="#e87594" stroke="#fff" stroke-width="5"/>' if i==1 else '<path d="M63 61l24-13 5 20m42-7-23-13-5 20" fill="#8d7bae"/>' if i==4 else '<path d="M59 137l-16 13m95-13 17 13" stroke="#fff" stroke-width="9"/>'
    svg=f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><g stroke-linecap="round" stroke-linejoin="round"><ellipse cx="100" cy="173" rx="57" ry="8" fill="#000" opacity=".1"/><path d="M59 155q-9-27 4-43L43 39q-3-12 9-8l40 27h16l39-27q12-4 9 8l-19 73q17 18 5 44Z" fill="{color}" stroke="#fff" stroke-width="9"/><path d="M56 60l6-14 17 16m43 0 17-16 5 14" fill="none" stroke="#76677e" stroke-width="4"/><g fill="none" stroke="#273344" stroke-width="4">{eyes}<path d="M95 108h10l-5 5Zm5 5q-8 15-15 4m15-4q8 15 15 4"/><path d="M64 112l-23-4m23 12-24 4m96-12 23-4m-23 12 24 4" stroke-width="2"/></g>{extra}<ellipse cx="66" cy="106" rx="8" ry="4" fill="#ed98ac" opacity=".6"/><ellipse cx="134" cy="106" rx="8" ry="4" fill="#ed98ac" opacity=".6"/></g></svg>'''
    (OUT/f'cat-{i+1}.svg').write_text(svg)
for kind in range(4):
    frames=[]
    for f in range(16):
        im=Image.new('RGB',(256,192),['#27354b','#45344a','#29443f','#3c3655'][kind]);d=ImageDraw.Draw(im)
        t=f/16*math.tau;dy=round(math.sin(t)*7);x=128;y=105+dy
        for s in range(9):
            sx=(s*71+kind*13)%256;sy=(s*43+f*2)%192
            d.ellipse((sx,sy,sx+2,sy+2),fill='#74859e')
        c=colors[kind];outline='#f4eef6'
        d.polygon([(70,y-20),(68,y-70),(108,y-43),(148,y-43),(188,y-70),(186,y-20)],fill=c,outline=outline,width=4)
        d.ellipse((66,y-49,190,y+58),fill=c,outline=outline,width=4)
        if kind==2 or (kind==0 and f in [7,8]):
            d.arc((92,y-16,114,y),180,360,fill='#273344',width=4);d.arc((142,y-16,164,y),180,360,fill='#273344',width=4)
        else:
            d.ellipse((100,y-15,108,y-2),fill='#273344');d.ellipse((148,y-15,156,y-2),fill='#273344')
        d.polygon([(122,y+4),(134,y+4),(128,y+10)],fill='#8c5a78');d.arc((114,y+7,128,y+21),0,160,fill='#273344',width=2);d.arc((128,y+7,142,y+21),20,180,fill='#273344',width=2)
        if kind==1:
            hx=128+int(math.sin(t)*13);hy=45-int((f%8)*3)
            d.ellipse((hx-13,hy-7,hx,hy+6),fill='#fa82aa');d.ellipse((hx,hy-7,hx+13,hy+6),fill='#fa82aa');d.polygon([(hx-13,hy),(hx+13,hy),(hx,hy+18)],fill='#fa82aa')
        elif kind==3:
            py=y+22+int(math.sin(t)*15);d.ellipse((175,py,209,py+37),fill=c,outline=outline,width=3)
        elif kind==2:
            for z in range(3):
                zx=185+z*14;zy=45-z*14-(f%8)
                d.line([(zx,zy),(zx+9,zy),(zx,zy+9),(zx+9,zy+9)],fill='#e3ddfa',width=2)
        frames.append(im)
    frames[0].save(OUT/f'loop-{kind+1}.gif',save_all=True,append_images=frames[1:],duration=90,loop=0,optimize=True)
print('6 SVG stickers, 4 animated GIF loops')
