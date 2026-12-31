# original tunes, written for each brand. usage: tunes.py brand seconds out.wav
import sys; import os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); from inst import *
b,D,out=sys.argv[1],float(sys.argv[2]),sys.argv[3]; R=np.random.default_rng(7); mix=np.zeros((int((D+1)*SR),2),'f4'); dry=np.zeros_like(mix)
BEATS=dict(cg3=42,bb4=32,silver=24,baza=16,ceylon=24,maison=12,thai=24)[b]; END=D-dict(cg3=3.8,bb4=3.35,silver=2.7,baza=2.9,ceylon=2.9,maison=3.2,thai=2.7)[b]; q=(END-.05)/BEATS
def T(x): return .05+x*q
def n(i,m,x,d,v,pan=.5,**k): play(mix,i,m,T(x)+(R.normal(0,.005) if x else 0),d*q,float(np.clip(v*R.normal(1,.05),.05,1.2)),pan,**k)
def seq(i,bar,L,v,o=0,**k): [n(i,m+o,bar+t,d*1.02,v*(1.06 if t%1==0 else .94),**k) for t,m,d in L]
def shaker(x,v):
    f=np.random.default_rng(int(x*2)%5).integers(0,8); s=SHK[f%len(SHK)]; k=int(T(x)*SR); y=s[:len(dry)-k]*v*np.array([.8,1.1],'f4'); dry[k:k+len(y)]+=y
def kick(x,v):
    t=np.arange(int(.28*SR))/SR; y=np.sin(2*np.pi*(46*t+34*(1-np.exp(-t*34))/34*1.0))*np.exp(-t*13)*np.clip(t/.002,0,1)*v; k=int(T(x)*SR); dry[k:k+len(y)]+=y[:,None].astype('f4')
SHK=[]
if b in('silver','thai'):
    for f in sorted(glob.glob(V+"VSCO 1 Percussion/varWood/Camo's Shaker/*.wav")):
        x=rd(f); m=np.abs(x).max(1); x=x[max(0,int(np.argmax(m>.12*m.max()))-200):][:int(.16*SR)]; x=x*np.linspace(1,0,len(x))[:,None]**1.5; SHK.append(x/np.abs(x).max()*.3)
if b=='silver':      # bright and playful: plucked strings, bells, piano
    C=[[48,60,64,67,74],[47,59,62,67,74],[45,57,60,64,67],[41,57,60,65,67],[38,57,60,65,69],[43,55,60,62,67]]
    M=[[(0,76,1.4),(1.5,79,.5),(2,84,2)],[(0,83,1.4),(1.5,79,.5),(2,74,2)],[(0,76,1),(1,79,1),(2,84,1),(3,88,1)],[(0,86,1.4),(1.5,84,.5),(2,81,2)],[(0,81,1),(1,84,.5),(1.5,81,.5),(2,79,1),(3,77,1)],[(0,79,1),(1,81,1),(2,83,1),(3,86,1)]]
    for i,(c,m) in enumerate(zip(C,M)):
        s=i*4; n('bass',c[0] if c[0]>=40 else c[0]+12,s,1.3,.62); n('bass',(c[0] if c[0]>=40 else c[0]+12),s+2.5,1,.46)
        for j,k in enumerate([1,3,2,4,1,3,2,3]): n('vpizz',c[k]+(12 if c[k]<57 else 0),s+j*.5,.5,.50 if j%2==0 else .38,.28+.05*k)
        seq('piano',s,m,.56,pan=.55); 
        if i>=2: seq('glock',s,m,.17,12 if max(a[1] for a in m)<84 else 0,pan=.68)
        if i>=1: [n('violins',k,s,4,.20 if i<4 else .26,.3,atk=.35) for k in c[1:4]]
        [shaker(s+j*.5,(.16 if j%2 else .09)*(1 if i else .6)) for j in range(8)]
        if i>=2: [kick(s+j,.20) for j in(0,2)]
    F=[('piano',36,.5),('piano',48,.5),('piano',64,.42),('piano',67,.42),('piano',74,.4),('piano',84,.5),('glock',91,.16),('vpizz',72,.5),('violins',60,.22),('violins',67,.22),('violins',76,.2)]
if b=='baza':        # warm and welcoming: piano with a cello singing underneath
    C=[[38,45,50,57,62,66],[37,45,49,57,61,64],[35,42,47,54,57,62],[31,43,50,55,59,62]]
    M=[[(0,78,1.5),(1.5,76,.5),(2,74,2)],[(0,76,1.5),(1.5,73,.5),(2,69,2)],[(0,74,1),(1,78,1),(2,81,1.5),(3.5,79,.5)],[(0,79,1),(1,78,.5),(1.5,74,.5),(2,76,1),(3,73,1)]]
    V2=[[(0,57,2),(2,62,2)],[(0,61,2),(2,57,2)],[(0,54,2),(2,62,2)],[(0,59,2),(2,57,2)]]
    for i,(c,m,w) in enumerate(zip(C,M,V2)):
        s=i*4
        if i==3: P=[43,50,55,59, 45,52,57,61]
        else: P=[c[0]+12*(c[0]<36),c[2],c[3],c[4],c[5],c[4],c[3],c[4]]
        for j,k in enumerate(P): n('piano',k,s+j*.5,1.6,(.40 if j%4==0 else .30),.42)
        seq('piano',s,m,.60,pan=.58); seq('cellos',s,w,.36 if i else .26,pan=.38,atk=.18)
        for k in(c[3:6] if i<3 else [59,62,67]): n('violins',k+(12 if k<57 else 0),s,2 if i==3 else 4,.17+.03*i,.66,atk=.5)
        if i==3: [n('violins',k,s+2,2,.26,.66,atk=.3) for k in(57,61,64)]
    F=[('piano',38,.5),('piano',50,.45),('piano',57,.4),('piano',66,.4),('piano',74,.55),('cellos',50,.34),('cellos',57,.3),('violins',62,.24),('violins',66,.24),('violins',69,.22),('harp',86,.3)]
if b=='ceylon':      # clear and flowing: harp and flute, three beats to the bar
    C=[[45,52,57,60,64,71],[41,48,53,57,60,64],[48,52,55,60,64,67],[47,50,55,59,62,67],[45,52,57,60,64,69],[41,53,57,60,65,69],[43,50,55,59,62,67],[43,50,57,59,62,65]]
    M=[[(0,76,2),(2,74,1)],[(0,72,3)],[(0,79,2),(2,76,1)],[(0,74,3)],[(0,76,1),(1,79,1),(2,81,1)],[(0,84,2),(2,81,1)],[(0,83,2),(2,81,1)],[(0,79,3)]]
    for i,(c,m) in enumerate(zip(C,M)):
        s=i*3
        for j in range(6): n('harp',c[j]+(12 if i%4==3 and j>3 else 0),s+j*.5,2.2,.52 if j==0 else .40,.36+.05*j)
        if i%2==0: n('harp',c[5]+12,s+2.5,1.5,.26,.7)
        seq('flute',s,m,.34,pan=.56,atk=.07); n('cellos',c[0] if c[0]>=43 else c[0]+12,s,3,.25,.4,atk=.35)
        if i>=2: [n('violins',k+(12 if k<57 else 0),s,3,.15+.012*i,.68,atk=.45) for k in c[2:5]]
    F=[('harp',36,.5),('harp',48,.45),('harp',55,.42),('harp',60,.42),('harp',64,.42),('harp',72,.42),('harp',79,.4),('harp',84,.38),('flute',76,.28),('violins',60,.22),('violins',67,.2),('cellos',48,.28)]
if b=='maison':      # slow and rich: cellos lead, soft piano, violins rise behind
    C=[[37,49,56,61,64],[33,45,52,57,61],[42,49,54,57,64],[44,51,56,61,66]]
    M=[[(0,61,2),(2,64,1)],[(0,68,2),(2,66,.5),(2.5,64,.5)],[(0,69,1.5),(1.5,68,.5),(2,66,1)],[(0,68,2),(2,63,1)]]
    for i,(c,m) in enumerate(zip(C,M)):
        s=i*3
        for j,k in enumerate([c[0],c[2],c[3],c[4],c[3],c[2]]): n('pianosoft',k,s+j*.5,2.4,.40 if j==0 else .28,.44)
        if i==3: n('pianosoft',60,s+2,1.2,.26,.44)
        seq('cellos',s,m,.52,pan=.42,atk=.16); seq('violas',s,m,.22,pan=.55,atk=.22)
        for k in(c[3:5] if i<3 else [61]): n('violins',k+12,s,2 if i==3 else 3,.20+.035*i,.68,atk=.35 if i==0 else .6)
        if i==3: n('violins',72,s+2,1,.26,.68,atk=.2)
        n('cellos',c[0]+12*(c[0]<36),s,3,.26,.5,atk=.4)
    F=[('pianosoft',37,.5),('pianosoft',49,.42),('pianosoft',56,.38),('pianosoft',63,.34),('pianosoft',76,.4),('cellos',61,.42),('cellos',49,.32),('violas',56,.24),('violins',68,.26),('violins',76,.26),('harp',88,.24)]
if b=='thai':        # light and travelling: marimba, harp and plucked bass
    C=[[40,52,59,64,68],[37,49,56,61,68],[45,57,61,64,71],[47,54,59,63,66],[45,57,61,64,69],[47,54,59,64,66]]
    M=[[(0,83,1.5),(1.5,80,1),(2.5,83,.5),(3,85,1)],[(0,88,1.5),(1.5,85,.5),(2,83,2)],[(0,85,1.5),(1.5,83,1),(2.5,80,1.5)],[(0,78,1),(1,80,1),(2,83,2)],[(0,85,1),(1,88,1),(2,85,1),(3,83,1)],[(0,83,1.5),(1.5,85,.5),(2,90,2)]]
    for i,(c,m) in enumerate(zip(C,M)):
        s=i*4; r=c[0] if c[0]>=40 else c[0]+12; n('bass',r,s,1.3,.6); n('bass',r,s+1.5,.5,.4); n('bass',r+(7 if r<46 else -5),s+2.5,1.2,.48)
        for j,k in enumerate([1,3,4,2,3,4,3,2]): n('marimba',c[k]+(12 if c[k]<60 else 0),s+j*.5,1,.56 if j in(0,3,6) else .38,.36+.03*k)
        seq('harp',s,m,.60,pan=.58); 
        if i>=2: seq('glock',s,m,.13,pan=.72)
        if i>=1: [n('violas',k+(12 if k<55 else 0),s,4,.17+.02*i,.3,atk=.5) for k in c[2:5]]
        [shaker(s+j*.5,(.13 if j in(1,4,7) else .06)) for j in range(8)]
    F=[('harp',40,.5),('harp',52,.45),('harp',59,.42),('harp',68,.42),('harp',76,.42),('harp',83,.42),('harp',88,.5),('marimba',64,.5),('marimba',76,.45),('violas',59,.24),('violas',64,.24),('violas',68,.22),('glock',88,.14)]
if b=='cg3':        # sapphire colours: a waltz in D that opens up with every new stone; 14 bars of 3
    C=[[50,57,62,66,69,74],[50,57,62,64,69,74],[47,54,59,62,66,71],[47,54,59,62,69,71],[43,50,59,62,66,71],[43,50,59,62,67,71],[45,52,57,61,64,69],[45,52,57,62,64,69],[50,57,62,66,69,76],[49,57,61,64,69,73],[47,54,59,62,66,74],[43,50,59,62,66,74],[45,52,57,62,64,69],[45,55,57,61,64,69]]
    M=[[],[(2,81,1)],[(0,78,2),(2,74,1)],[(0,73,1),(1,74,2)],[(0,79,2),(2,78,1)],[(0,74,3)],[(0,76,2),(2,81,1)],[(0,79,1),(1,78,1),(2,76,1)],[(0,81,2),(2,86,1)],[(0,85,2),(2,81,1)],[(0,83,2),(2,81,1)],[(0,79,1),(1,78,1),(2,74,1)],[(0,81,1),(1,83,1),(2,85,1)],[(0,86,1),(1,88,1),(2,85,1)]]
    for i,(c,m) in enumerate(zip(C,M)):
        s=i*3; g=min(1,.55+.05*i)
        for j in range(6): n('harp',c[j],s+j*.5,2.2,(.54 if j==0 else .40)*(.85+.15*g),.34+.05*j)
        if i in(0,2,4,6,8,10): n('harp',c[5]+12,s,2,.38,.72); n('glock',c[4]+24 if c[4]+24>78 else c[4]+36,s,3,.15,.7)
        if m: seq('violin' if i>=6 else 'flute',s,m,.36 if i>=6 else .34,pan=.56,atk=.08)
        if i>=2: n('bass',c[0] if c[0]>=40 else c[0]+12,s,1.6,.46)
        if i>=2: [n('vpizz',k+(12 if k<57 else 0),s+j,.6,.26+.02*i*.5,.3) for j in(1,2) for k in c[2:4]]
        if i>=4: [n('violas',k+(12 if k<53 else 0),s,3,.15+.012*i,.36,atk=.4) for k in c[1:4]]
        if i>=8: [n('violins',k+12,s,3,.12+.012*i,.68,atk=.4) for k in c[3:5]]
        if i>=12: [n('piano',k,s+j,1,.42+.04*j,.5) for j in range(3) for k in(c[0],c[3]+12)]
    F=[('harp',38,.5),('harp',50,.45),('harp',57,.42),('harp',62,.42),('harp',66,.42),('harp',74,.42),('harp',78,.42),('harp',86,.46),('piano',38,.42),('piano',50,.4),('violins',62,.24),('violins',66,.24),('violins',74,.24),('violin',81,.3),('cellos',50,.3),('glock',86,.16)]
if b=='bb4':        # a flower opening: ten petals = ten rising harp notes (bars 3-4), then the whole band blooms. G major, 96 bpm
    C=[[43,55,59,62,69],[52,55,59,64,67],[48,55,60,64,67],[50,54,60,62,69],[43,55,59,62,67],[47,54,59,62,66],[48,55,60,64,71],[50,55,57,62,69]]
    M=[[(0,83,1.5),(1.5,81,.5),(2,79,2)],[(0,76,1.5),(1.5,79,.5),(2,81,2)],[],[],[(0,83,1),(1,86,1),(2,91,1.5),(3.5,90,.5)],[(0,90,1),(1,86,1),(2,83,2)],[(0,84,1),(1,83,.5),(1.5,84,.5),(2,88,2)],[(0,86,1),(1,84,1),(2,81,1),(3,78,1)]]
    for i,(c,m) in enumerate(zip(C,M)):
        s=i*4; full=i>=4
        n('bass' if full else 'cellos',c[0],s,3.6,.5 if full else .26)
        if i not in(2,3):
            for j,k in enumerate([1,3,2,4,3,2,4,3]): n('marimba' if full else 'vpizz',c[k]+(0 if c[k]>=60 else 12),s+j*.5,.6,(.34 if j%2==0 else .25),.3+.05*k)
        if m: seq('flute' if not full else 'violin',s,m,.36,pan=.56,atk=.06)
        if full:
            [n('violas',k,s,4,.2,.35,atk=.35) for k in c[1:4]]; [n('violins',k+12,s,4,.18,.66,atk=.35) for k in c[2:5]]; n('harp',c[0],s,3,.5,.4); [n('harp',c[k]+12,s+.5*k,2,.36,.45) for k in range(1,5)]
            seq('glock',s,[(t,x+(12 if x<79 else 0),d) for t,x,d in m if t in(0,2)],.13,pan=.7)
    for j,k in enumerate([67,69,71,74,76,79,81,83,86,88]): n('harp',k,8+j*.5,2.2,.56+.02*j,.34+.035*j); n('vpizz',k,8+j*.5,.4,.22,.62)
    n('harp',90,13,2,.6,.5); n('harp',91,13.5,2,.6,.55); n('glock',91,14,3,.3,.6); n('glock',98,14.02,3,.16,.4); [n('harp',k,14+.03*j,3,.5,.5) for j,k in enumerate([50,57,62,66,69,74])]; [n('violins',k,14,2.2,.24,.6,atk=.5) for k in(66,69,74)]
    F=[('harp',43,.5),('harp',55,.46),('harp',59,.42),('harp',62,.42),('harp',67,.42),('harp',71,.42),('harp',79,.44),('piano',43,.38),('violins',62,.24),('violins',67,.24),('violins',71,.24),('violin',83,.28),('cellos',43,.32),('glock',91,.18)]
for j,(i,m,v) in enumerate(F): n(i,m,BEATS+(.0 if i in SUS else .06*j if i=='harp' else .03*j),(D-END+1)/q,v,.35+.03*(j%10),**({'atk':.25} if i in SUS else {}))
wet=hall(mix,dict(cg3=2.3,bb4=2.0,silver=1.5,baza=2.0,ceylon=2.6,maison=2.9,thai=1.8)[b]); X=mix*.86+wet*dict(cg3=.34,bb4=.3,silver=.26,baza=.32,ceylon=.40,maison=.44,thai=.28)[b]+dry; X=X[:int(D*SR)]; t=np.arange(len(X))/SR
X*=np.clip(t/.02,0,1)[:,None]*np.clip((D-t)/1.6,0,1)[:,None]**1.4; X*=.5/np.abs(X).max(); X.astype('<f4').tofile(out+'.f32')
ff=['ffmpeg','-hide_banner','-y','-f','f32le','-ar',str(SR),'-ac','2','-i',out+'.f32']; EQ='highpass=f=34,equalizer=f=260:t=q:w=1:g=-1.5,equalizer=f=3200:t=q:w=1.2:g=1.2,highshelf=f=9000:g=1.5'
e=subprocess.run(ff+['-af',EQ+',ebur128=peak=true','-f','null','-'],capture_output=True,text=True).stderr; I0=float(re.findall(r'I:\s+(-?[\d.]+) LUFS',e)[-1])
subprocess.run(ff+['-v','error','-af',f'{EQ},volume={-15.5-I0}dB,alimiter=limit=0.82:attack=4:release=90:level=0','-ar','48000','-c:a','pcm_s16le',out],check=True); os.remove(out+'.f32'); print(b,'tempo',round(60/q),'raw',I0)
