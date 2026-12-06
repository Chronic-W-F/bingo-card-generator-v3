"""Generate compact, original picture marks shared by web and print."""
from PIL import Image, ImageDraw, ImageFont
from pathlib import Path
from io import BytesIO
import base64, json, re

ROOT=Path(__file__).resolve().parents[1]
directions=[row.split('|') for row in (ROOT/'tools/square-art-directions.txt').read_text().splitlines() if row]
source=(ROOT/'app/page.tsx').read_text()
labels=[x.strip() for x in re.search(r'const DEFAULT_ITEMS = `(.*?)`;',source,re.S)[1].splitlines() if x.strip()]
assert set(labels)=={r[0] for r in directions} and len(labels)==len(directions)==len(set(labels))

INK='#173937'
PAPER='#edf1d8'
WHITE='#fff8e9'
GREEN='#64b485'
BLUE='#77cadb'
ORANGE='#ee9d52'
PINK='#ea8e8d'
PURPLE='#b29bd2'
BROWN='#bf9471'

def draw(motif, label, badge):
    im=Image.new('RGBA',(96,96),(0,0,0,0))
    d=ImageDraw.Draw(im)
    yellow = motif in {'flower','sunclock','calendar','lamp','hay','seed','banana','trap'}
    aqua = motif in {'drop','tank','air','probe','pipe','pump','ring','tap','thermo'}
    ground='#fbedd0' if yellow else '#d9edf0' if aqua else PAPER
    d.ellipse((4,2,91,89),fill=ground,outline=WHITE,width=2)
    d.ellipse((8,6,87,85),outline='#a5b6a1',width=1)
    def ln(points, fill=INK, width=4): d.line(points,fill=fill,width=width,joint='curve')
    def el(bb,fill=GREEN,outline=INK,w=2): d.ellipse(bb,fill=fill,outline=outline,width=w)
    def box(bb,fill=GREEN,rd=5):d.rounded_rectangle(bb,radius=rd,fill=fill,outline=INK,width=2)
    def poly(ps,fill=GREEN,outline=INK):d.polygon(ps,fill=fill,outline=outline,width=2)
    def leaf(x,y,color=GREEN,s=1,curve=0):
        ps=[(x+int(a*s),y+int(b*s)) for a,b in [(0,24),(-17,13),(-22,-4),(-9,-18),(5,-23),(19,-20),(22,-9),(13,11)]]
        if curve:ps[3]=(ps[3][0]-7,ps[3][1]+6)
        poly(ps,color);ln([(x-4,y+30),(x+10,y-13)],width=2)
    def drop(x,y,c=BLUE,s=1):
        ps=[(x+int(a*s),y+int(b*s)) for a,b in [(0,-20),(-13,-3),(-12,8),(-6,14),(6,14),(12,8),(13,-3)]]
        poly(ps,c);ln([(x-6,y+4),(x-3,y+7)],WHITE,2)
    def stem():
        ln([(42,75),(46,48),(49,28),(53,14)])
        cc=GREEN
        if badge=='BEND':ln([(46,48),(29,37),(23,25)]);leaf(25,20,cc,0.52)
        if badge=='STAKE':ln([(62,77),(62,19)],BROWN,4);ln([(44,47),(61,47)],ORANGE,3)
        if badge=='TIE':ln([(47,53),(72,62),(72,74)],ORANGE,3)
        if badge=='UP':ln([(70,63),(70,22),(64,29)],ORANGE,3);ln([(70,22),(76,29)],ORANGE,3)
        if badge=='SHORT':ln([(70,67),(70,29),(62,29)],BROWN,3)
        leaf(37,36,cc,0.45);leaf(60,30,cc,0.48)
        if badge=='COVER':leaf(23,64,GREEN,.34);leaf(64,65,GREEN,.36)
    if motif=='leaf':
        col=('#d8c26b' if badge in {'PALE','MAG -','FE -','S -','MN -'} else '#368365' if badge in {'N !','P -'} else GREEN)
        leaf(47,42,col,1,badge in {'HOOK','CURL','FOLD'})
        if badge in {'DUST','CAL -','MN -','ZN -','MO -'}:
            for x,y in [(33,40),(46,31),(54,45),(57,35),(38,51),(52,54)]:el((x,y,x+5,y+5),WHITE if badge=='DUST' else BROWN,None)
        if badge in {'TIP','K -','CU -'}:poly([(65,22),(70,33),(58,39),(56,31)],BROWN)
        if badge in {'FOLD','HOOK','CURL'}:ln([(26,42),(42,50),(66,38)],WHITE,3)
    elif motif=='stem':stem()
    elif motif=='flower':
        col=PINK if badge=='FADE' else PURPLE if badge in {'STACK','SWELL'} else '#7eba75'
        ln([(45,73),(48,57)],width=5)
        for x,y,rx,ry in [(48,29,12,17),(38,40,11,15),(56,44,13,15),(42,57,16,11),(57,57,10,8)]:
            el((x-rx,y-ry,x+rx,y+ry),col)
        if badge=='TAIL':
            el((24,17,39,45),GREEN);el((58,12,69,42),GREEN)
        if badge=='POPC':el((22,53,38,69),GREEN);el((61,49,74,63),GREEN)
        if badge in {'ORANGE','WHITE','W3'}:
            cc=ORANGE if badge=='ORANGE' else WHITE
            for x,y in [(40,36),(52,27),(52,47),(36,52),(57,54)]:
                ln([(x,y+4),(x+3,y-2),(x+7,y-5)],cc,3)
        if badge=='ROT':el((39,38,57,55),BROWN)
        if badge=='CHECK':ln([(55,35),(60,41),(71,27)],WHITE,4)
    elif motif=='trichome':
        c={'AMBER':ORANGE,'CLOUD':WHITE,'CLEAR':'#c5e9e4'}[badge]
        for x,t in [(30,38),(49,25),(65,44)]:
            ln([(x-3,71),(x,t+8)],width=3);el((x-9,t-11,x+9,t+9),c)
            el((x-5,t-7,x-1,t-3),WHITE,None)
    elif motif=='roots':
        color={'WHITE':WHITE,'BROWN':BROWN,'ROT':'#a66a5e','SLIME':'#93c18c'}.get(badge,GREEN)
        ln([(28,27),(68,27)],BROWN,5)
        for ps in [[(47,20),(46,37),(41,53),(46,72)],[(46,39),(32,48),(26,64)],[(46,42),(58,50),(69,65)],[(42,52),(34,64),(31,73)],[(52,48),(54,60),(60,71)]]:
            ln(ps,INK,6);ln(ps,color,3)
    elif motif=='net':
        poly([(26,21),(74,21),(67,66),(20,66)],BLUE)
        for x in (34,45,56,66):ln([(x,21),(x-6,66)],width=2)
        for y in (33,44,55):ln([(24,y),(71,y)],width=2)
        if badge=='TOP':leaf(48,42,GREEN,.57)
    elif motif=='scissors':
        el((23,44,41,62),ORANGE);el((42,52,60,70),ORANGE);el((28,49,36,57),ground);el((47,57,55,65),ground)
        poly([(38,52),(49,38),(69,19),(65,34),(49,51)],BLUE)
        poly([(48,52),(44,33),(36,19),(38,38),(45,58)],BLUE)
        el((43,43,50,50),WHITE)
    elif motif in {'pot','tank','cube'}:
        shape=[(21,42),(75,42),(66,71),(30,71)] if motif=='pot' else [(24,36),(72,36),(72,70),(24,70)]
        col=BROWN if motif in {'pot','cube'} else BLUE
        poly(shape,col);box((21,34 if motif!='pot' else 38,75,43),WHITE,3)
        if motif=='pot':
            ln([(46,40),(47,24)]);leaf(52,24,GREEN,.45)
            if badge in {'DRY','LOW'}:ln([(34,53),(44,58),(38,65),(48,69)],INK,2)
            if badge=='WET':drop(63,60,BLUE,.55)
        elif motif=='cube':
            poly([(25,48),(48,58),(71,47),(71,70),(48,77),(25,68)],BROWN)
            ln([(48,58),(48,76)],width=2)
            if badge=='COLD':ln([(48,55),(48,75)],WHITE,2);ln([(40,61),(57,70)],WHITE,2);ln([(40,70),(57,61)],WHITE,2)
        else:
            ln([(31,55),(37,52),(43,55),(49,52),(56,55),(63,52),(68,54)],WHITE,2)
            if badge in {'DWC','BUB','WASH'}:
                for x,y in [(34,62),(52,61),(60,47),(43,48),(57,66)]:el((x,y,x+5,y+5),WHITE,None)
                if badge in {'DWC','WASH'}:leaf(47,30,GREEN,.46)
            if badge=='ALGAE':
                for x,y in [(30,52),(43,61),(56,49),(63,59)]:el((x,y,x+10,y+6),GREEN,None)
            if badge in {'FILL','SPILL'}:drop(67,27,BLUE,.55)
    elif motif in {'probe','thermo'}:
        if motif=='probe':
            box((29,16,63,59),'#3d8176',8);box((34,22,58,40),'#c9e58d',4)
            d.rounded_rectangle((41,58,51,75),radius=2,fill=INK)
            el((42,46,51,55),ORANGE)
            ln([(40,29),(48,29),(48,34),(53,34)],INK,2)
        else:
            box((41,14,54,60),WHITE,6);el((35,51,61,76),ORANGE)
            ln([(48,29),(48,65)],PINK,5)
            for y in (26,35,44):ln([(56,y),(63,y)],INK,2)
    elif motif in {'drop','tap'}:
        if motif=='tap':
            ln([(26,33),(58,33),(58,46),(69,46)],width=12);ln([(25,33),(57,33),(57,45),(69,45)],BLUE,7)
            ln([(41,32),(41,23),(51,23)],INK,4);drop(66,59,BLUE,.52)
        else:drop(45,45,BROWN if badge=='HUMIC' else ORANGE if badge=='FULVIC' else BLUE,1.36)
    elif motif in {'bottle','jug','jar','spray'}:
        if motif=='jar':
            box((27,26,69,71),BROWN,8);box((25,20 if badge!='OPEN' else 12,71,28 if badge!='OPEN' else 20),BLUE,3)
            ln([(34,42),(61,42)],WHITE,3)
            if badge=='OPEN': ln([(39,39),(42,33),(38,28)],WHITE,2)
        elif motif=='jug':
            box((29,26,66,70),BLUE,9);box((38,17,53,27),WHITE,2);el((50,32,63,47),ground);drop(40,49,WHITE,.47)
        elif motif=='spray':
            box((33,32,63,73),ORANGE,8);box((40,21,56,34),WHITE,3);box((34,16,67,24),GREEN,3);ln([(57,23),(61,31)])
            for x,y in [(72,20),(78,15),(79,25)]:el((x,y,x+3,y+3),BLUE,None)
        else:
            box((29,29,67,71),BROWN if badge=='NEEM' else GREEN,8);box((38,18,58,29),WHITE,3)
            box((32,42,64,61),WHITE,3);drop(48,50,ORANGE,.38)
            if badge=='BLOOM':leaf(48,51,GREEN,.38)
    elif motif=='pipe':
        pts=[(23,31),(45,31),(45,56),(70,56)]
        ln(pts,width=15);ln(pts,BLUE,10);box((17,24,30,38),BLUE,2);box((65,49,76,63),BLUE,2)
        if badge=='CLOG':el((39,41,52,55),ORANGE)
        if badge in {'DRIP','FEED'}:drop(63,70,BLUE,.5)
        if badge=='VALVE':box((38,42,53,52),ORANGE,2)
        if badge=='LOOP':d.arc((27,19,71,66),240,350,INK,3);poly([(65,33),(72,37),(72,28)],ORANGE)
    elif motif in {'pump','air','fan'}:
        if motif=='air':
            el((24,49,72,69),'#89a6a0')
            for x,y in [(29,57),(38,55),(49,58),(58,54),(63,61)]:el((x,y,x+4,y+4),INK,None)
            for x,y,k in [(39,38,9),(49,22,10),(60,34,6),(32,31,5)]:
                if badge=='CLOG' and k>6: continue
                el((x,y,x+k,y+k),BLUE)
        else:
            box((25,29,72,66),BLUE);el((34,33,62,61),WHITE)
            if motif=='fan':
                for bb in [(44,35,55,48),(42,47,54,60),(36,44,49,53),(48,43,60,53)]:el(bb,GREEN,INK,1)
                el((45,44,51,51),ORANGE)
            else:
                ln([(51,30),(51,20),(68,20)],width=7);el((43,41,54,53),ORANGE)
                if badge in {'FAIL','AIR !'}:ln([(42,41),(55,54)],PINK,4);ln([(55,41),(42,54)],PINK,4)
    elif motif in {'bug','worm','petri'}:
        if motif=='worm':
            ps=[(23,58),(31,65),(40,59),(45,43),(54,35),(64,39),(70,49)]
            ln(ps,INK,11);ln(ps,PINK,8)
            for x,y in [(32,64),(42,54),(51,38),(64,42)]:ln([(x-2,y-3),(x+2,y+3)],'#9b5255',2)
            el((65,45,69,49),INK,None)
        elif motif=='petri':
            el((20,19,76,72),WHITE);el((25,25,71,67),'#d4e7bc')
            for x,y in [(34,35),(46,31),(56,42),(40,48),(50,54),(34,57),(59,54)]:
                if badge in {'BAC','NEMA'}:ln([(x,y),(x+7,y+4)],PURPLE,4)
                else:el((x,y,x+8,y+8),GREEN)
        else:
            el((40,22,56,37),INK)
            for y in (39,48,58):ln([(33,y-4),(26,y+3),(43,y)],width=2);ln([(63,y-4),(70,y+3),(54,y)],width=2)
            if badge=='GNAT':
                el((26,29,49,49),BLUE);el((49,29,71,49),BLUE);el((42,36,55,65),INK)
            else:
                el((34,34,63,65),PINK if badge=='LADY' else GREEN);ln([(49,38),(49,63)],width=2)
                for x,y in [(42,42),(53,45),(40,52),(55,55)]:el((x,y,x+4,y+4),INK,None)
    elif motif in {'media','crystals'}:
        fill={'CHAR':'#4c6260','DUST':BROWN,'PEARL':WHITE,'PUM':'#a7aea1','RICE':'#e1ba73','PEAT':BROWN}.get(badge,'#9dbc91')
        for i,(x,y) in enumerate([(28,60),(40,63),(53,57),(63,64),(42,45),(55,39),(30,43),(48,28)]):
            if badge=='RICE':el((x-8,y-3,x+5,y+2),fill,None)
            else:poly([(x-7,y+5),(x-8,y-3),(x-1,y-8),(x+6,y-4),(x+9,y+3),(x+2,y+8)],fill)
    elif motif=='spikes':
        if badge=='KELP':
            ln([(47,74),(43,59),(49,47),(44,29),(47,16)],GREEN,6)
            for x,y in [(35,30),(57,34),(36,49),(57,57)]:leaf(x,y,'#8eaa62',.44)
        else:
            poly([(47,69),(24,30),(44,49),(45,16),(53,47),(70,26),(62,54),(51,73)],GREEN)
            if badge=='ALOE':drop(58,49,BLUE,.48)
    elif motif in {'clock','sunclock','calendar'}:
        if motif=='calendar':
            box((24,24,72,69),WHITE);box((24,24,72,38),ORANGE)
            for x in (37,59): ln([(x,19),(x,29)],INK,3)
            ln([(36,51),(57,51),(52,47)],INK,3);ln([(57,51),(52,56)],INK,3)
        else:
            if motif=='sunclock':
                for x,y in [(49,13),(23,27),(71,29),(15,47),(79,47),(29,69),(66,68)]:el((x-3,y-3,x+3,y+3),ORANGE,None)
            el((26,23,70,67),WHITE)
            ln([(48,31),(48,46),(58,50)],INK,4)
            if badge=='FAIL':ln([(35,62),(63,27)],PINK,4)
    elif motif in {'lamp','tent','trap'}:
        if motif=='lamp':
            ln([(47,13),(47,25)]);poly([(36,24),(60,24),(69,43),(28,43)],ORANGE)
            poly([(35,47),(62,47),(69,64),(26,64)],'#f5ca71','#db9c50')
        elif motif=='tent':
            poly([(22,32),(48,16),(72,32),(72,71),(22,71)],GREEN);ln([(48,18),(48,70)],width=2);ln([(51,40),(65,37),(60,45),(74,44)],ORANGE,3)
        else:
            ln([(48,14),(48,28)]);box((27,26,69,68),'#edc262',3)
            for x,y in [(37,40),(48,35),(55,50),(43,57),(59,57)]:el((x,y,x+4,y+4),INK,None)
    elif motif in {'loupe','microscope'}:
        if motif=='loupe':
            ln([(53,51),(71,72)],width=10);ln([(53,51),(71,72)],BROWN,6);el((22,21,58,57),BLUE,INK,4);el((28,27,52,51),WHITE);leaf(40,39,GREEN,.32)
        else:
            ln([(49,25),(60,34),(62,53),(57,66),(39,72)],width=8);box((22,69,73,75),GREEN,3)
            poly([(45,18),(54,24),(43,47),(34,41)],BLUE);ln([(26,56),(52,56)],width=4)
    elif motif=='shovel':
        ln([(53,20),(40,58)],BROWN,6);box((48,15,63,27),ORANGE,3)
        poly([(35,47),(50,54),(43,66),(36,71),(30,65),(30,57)],BLUE)
        if badge=='NO':ln([(29,66),(67,28)],PINK,4)
    elif motif=='lock':
        d.arc((35,19,61,52),180,360,INK,5);box((29,37,67,67),ORANGE,7)
        el((43,46,53,56),INK,None);ln([(48,54),(48,61)],width=3)
    elif motif=='dna':
        ln([(29,20),(34,30),(63,43),(65,56),(41,68)],GREEN,6)
        ln([(66,20),(60,30),(31,43),(29,56),(52,70)],PURPLE,6)
        for x,y,w in [(38,34,23),(34,48,27),(34,59,29)]:ln([(x,y),(x+w,y+3)],INK,2)
    elif motif=='fish':
        el((24,33,61,62),BLUE);poly([(58,43),(72,34),(72,61),(59,51)],GREEN);el((31,41,37,47),INK,None)
    elif motif=='ring':
        el((26,27,71,68),BROWN);el((40,40,58,54),BLUE)
        for x,y in [(35,35),(60,35),(32,52),(57,58),(43,59)]:el((x,y,x+4,y+4),WHITE,None)
    elif motif=='banana':
        poly([(26,35),(31,24),(36,24),(36,36),(45,49),(58,51),(67,45),(71,48),(69,55),(61,63),(49,64),(38,60),(30,53)],'#f4cf61')
    elif motif=='seed':
        el((30,23,66,69),BROWN);ln([(39,58),(45,41),(54,31)],INK,2)
        for x,y in [(37,40),(43,33),(55,42),(49,51),(56,55),(43,58)]:el((x,y,x+5,y+4),'#8a684f',None)
    elif motif=='bag':
        poly([(30,21),(66,21),(71,72),(25,72)],GREEN);ln([(30,29),(67,29)],WHITE,3);leaf(49,50,WHITE,.5)
    elif motif=='hay':
        for x,y in [(30,25),(38,21),(43,20),(52,16),(64,24),(69,30)]:
            ln([(x,y),(49,63)],BROWN,4);ln([(x-4,y-2),(x+4,y+7)],ORANGE,4)
        ln([(39,52),(56,54)],INK,3)
    elif motif=='free':
        poly([(28,24),(68,24),(65,58),(48,73),(30,58)],'#429b7d');leaf(48,42,WHITE,.64)
    else: raise ValueError(motif)
    if badge:
        length=len(badge)
        font=ImageFont.truetype('DejaVuSans-Bold.ttf',14 if length<5 else 12)
        d.rounded_rectangle((16,68,80,87),radius=7,fill=INK,outline=WHITE,width=1)
        d.text((48,77),badge,anchor='mm',font=font,fill=WHITE,stroke_width=0)
    # Indexed PNGs stay tiny, and the same bytes are embedded for print.
    im=im.quantize(colors=32,method=Image.Quantize.FASTOCTREE,dither=Image.Dither.NONE)
    buf=BytesIO();im.save(buf,format='PNG',optimize=True)
    return base64.b64encode(buf.getvalue()).decode('ascii'), im

parts=[{} for _ in range(9)]
sample_names=['White pistils','Neem oil','Orange pistils','Zinc Def','Copper Def','Rock dust','Clear trichomes','Pumice','Aeration','Powdery mildew','Air pump fail','Flower fade','Joe’s Grows','Manganese Def','Airstone clog','Red wigglers','Stretch week','Pump fail','EC down','Air stone','Supercrop','Drain clog','Stake support','Phosphorus Def','Carbon swap']
sample=Image.new('RGB',(750,780),'#122019')
draws=ImageDraw.Draw(sample)
for i,r in enumerate(directions+[['Joe’s Grows','free']]):
    term,motif,*rest=r
    encoded,im=draw(motif,term,rest[0] if rest else '')
    parts[i%len(parts)][term.casefold().replace('’',"'")]=encoded
    if term in sample_names:
        j=sample_names.index(term); x=16+(j%5)*145; y=22+(j//5)*148
        draws.rounded_rectangle((x,y,x+132,y+132),radius=15,fill='#25382f')
        sample.paste(im,(x+18,y+10),im.convert('RGBA').getchannel('A'))
        draws.text((x+66,y+115),term,anchor='mm',fill='#ffffff',font=ImageFont.truetype('DejaVuSans-Bold.ttf',11))
out=ROOT/'lib/square-art'
out.mkdir(exist_ok=True)
for i,part in enumerate(parts):
    (out/f'art-{i+1}.json').write_text(json.dumps(part,ensure_ascii=False,indent=2)+'\n')
sample.save('/tmp/joe-card-art-sample.jpg',quality=86)
print(f'Generated {len(directions)} square illustrations and a FREE badge.')
