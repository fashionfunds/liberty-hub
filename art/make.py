import math,re
def cut(x0,y0,x1,y1,x2,y2,w):
    # tapered crescent along a quadratic curve
    L=[];R=[]
    for i in range(13):
        t=i/12;x=(1-t)**2*x0+2*t*(1-t)*x1+t*t*x2;y=(1-t)**2*y0+2*t*(1-t)*y1+t*t*y2
        dx=2*(1-t)*(x1-x0)+2*t*(x2-x1);dy=2*(1-t)*(y1-y0)+2*t*(y2-y1);n=math.hypot(dx,dy)or 1
        h=w*math.sin(math.pi*min(1,.12+t*.88))**.8/2 if t<1 else 0
        L.append((x-dy/n*h,y+dx/n*h));R.append((x+dy/n*h,y-dx/n*h))
    return 'M'+'L'.join(f'{a:.0f} {b:.0f}' for a,b in L+R[::-1])+'z'
diag=[(194,302,184,372,140,404,6),(206,318,192,408,138,446,7),(222,312,214,424,132,492,8),(240,306,232,440,122,542,9),(262,330,246,484,112,604,11)]
low=[(262,500,214,596,150,642,10),
 (140,630,122,700,116,768,7),(166,640,150,710,144,768,9),(192,612,178,700,174,768,7),(214,588,206,690,204,768,10),(240,548,238,670,236,768,8),(262,516,268,650,268,768,11),(284,520,300,650,302,768,7)]
folds=''.join(cut(*c) for c in diag+low)
rays=''.join(f'<path d="M221 200l-8-{l}-8 {l}z" transform="rotate({a} 213 232)"/>' for a,l in [(-78,62),(-52,70),(-26,74),(0,78),(26,74),(52,70),(78,62)])

defs="""<defs>
<radialGradient id="gl"><stop offset="0" stop-color="#ffb38a" stop-opacity=".95"/><stop offset=".2" stop-color="#ff4a2b" stop-opacity=".7"/><stop offset=".5" stop-color="#ff1f1f" stop-opacity=".24"/><stop offset="1" stop-color="#ff1f1f" stop-opacity="0"/></radialGradient>
<radialGradient id="bk"><stop offset="0" stop-color="#fff" stop-opacity=".5"/><stop offset=".45" stop-color="#8fd3ff" stop-opacity=".26"/><stop offset="1" stop-color="#8fd3ff" stop-opacity="0"/></radialGradient>
<linearGradient id="fl" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#ff8a3c"/><stop offset=".45" stop-color="#ff3b24"/><stop offset="1" stop-color="#d90f1e"/></linearGradient>
<mask id="cut" maskUnits="userSpaceOnUse" x="0" y="-60" width="420" height="1010">BODY</mask>
</defs>"""
flame="""<circle class="halo" cx="112" cy="60" r="HALO" fill="url(#gl)"/>
<g class="flame"><path d="M112 8c5 19 25 27 25 51 0 16-11 27-25 27S87 75 87 59c0-12 7-18 11-27 2 7 4 10 7 11 4-10 4-22 7-35z" fill="url(#fl)"/><path d="M113 44c3 9 11 13 11 24 0 8-5 14-12 14s-12-6-12-13c0-7 4-10 6-14 1 3 2 4 4 5 2-5 2-10 3-16z" fill="#ffd9a8"/></g>"""
body=f"""<g fill="#fff">
<path d="M82 87h60l-4 8H86z"/><path d="M89 98h46l-9 16H98z"/><path d="M102 117h20l-4 26h-12z"/>
<path d="M97 143c7-6 25-7 31 0 4 7 2 16 1 24l8 60c4 26 14 46 32 65l18 22-42 42c-18-26-30-58-36-94l-13-92c-3-9-5-20 1-27z"/>
{rays}
<path d="M174 224c0-28 17-42 39-42s39 14 39 42c0 20 3 36 9 50l-22 12h-52l-22-12c6-14 9-30 9-50z"/>
<path d="M150 318c18-14 36-20 48-22l15 20 16-20c20 3 42 12 54 26 14 18 22 46 26 74l-12 62 12 90 22 220H92l20-202 22-96-6-64c2-36 8-68 22-88z"/>
</g><g fill="#000">
<path d="{folds}"/><path d="M176 219c12-17 62-17 74 0l-1 5c-14-14-58-14-72 0z"/>
<path d="M186 231c-1 24 9 47 27 52 18-5 28-28 27-52 5 26-4 50-15 58v9l-12 15-12-15v-9c-11-8-20-32-15-58z"/>
<path d="M192 238c6-6 14-6 18-1l1 21c0 4-4 6-7 5 3-1 4-3 3-6l-1-15c-4-3-9-4-14-4z"/><path d="M234 238c-6-5-12-5-16-1l2 4c5-3 9-4 14-3zM204 268c6-2 12-2 18 0-5 4-13 4-18 0z"/>
<path d="M152 330c-12 20-14 44-16 66-6-28-2-56 16-66z"/></g>
<g fill="#fff" stroke="#000" stroke-width="5" stroke-linejoin="round">
<path d="M264 318c26 8 44 38 50 76 4 30 4 54-4 66-14 14-46 12-72-2l4-18c12 4 24 4 30 0z"/><path d="M270 352l60-14 20 104-62 14z"/>
<path d="M254 446c10-8 24-10 38-8l20-6c8-1 9 8 2 11l-8 3c9 0 9 10 1 12-16 6-38 8-52 4z"/></g>
<path fill="#000" d="M284 366l38-9 1 5-38 9zM287 381l38-9 1 5-38 9zM290 396l38-9 1 5-38 9zM293 411l38-9 1 5-38 9z"/>"""
fill='<path fill="#fff" mask="url(#cut)" d="M0-60h420v1010H0z"/>'
D=defs.replace('BODY',body)
def make(box,halo,back=''):
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{box}" aria-hidden="true" class="statue">{D}{back}{flame.replace("HALO",str(halo))}{fill}</svg>'
# From the waist up, so it rises from the bottom edge.
open('art/statue.svg','w').write(make('0 -52 400 556',112))
# Top-left logo: no box, just a soft light behind it.
open('art/logo.svg','w').write(make('-20 -30 430 430',80,'<circle cx="195" cy="190" r="215" fill="url(#bk)"/>'))
