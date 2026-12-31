# plays notes with the CC0 VSCO 2 CE recordings. Samples are read only.
import numpy as np,subprocess,glob,os,re,functools
SR=48000; V=os.environ.get('REEL_TOOLS',os.path.expanduser('~/reel-tools'))+'/vsco-2-ce/'
I=dict(piano='Keys/Upright Nr1/*_mf_*.wav',pianosoft='Keys/Upright Nr1/*_pp_*.wav',harp='Strings/Harp/*_mf.wav',violin='Strings/Solo Violin/Arco Vib/*_p.wav',violins='Strings/Violin Section/susVib/*_v1.wav',vpizz='Strings/Violin Section/Pizz/*_v1_rr1.wav',violas='Strings/Viola Section/susvib/*_v1_1.wav',cellos='Strings/Cello Section/susvib/*_v1_1.wav',cpizz='Strings/Cello Section/pizzT/*_v1_RR1.wav',bass='Strings/Solo Contrabass/Pizz/*_v1_rr1.wav',glock='Percussion/Glock/*.wav',marimba='Percussion/Marimba/*.wav',flute='Woodwinds/Flute/susvib/*_v1_1.wav')
SUS={'violin','violins','violas','cellos','flute'}
def rd(f): return np.frombuffer(subprocess.run(['ffmpeg','-v','error','-i',f,'-f','f32le','-ac','2','-ar',str(SR),'-'],capture_output=True,check=True).stdout,'<f4').reshape(-1,2).copy()
def f0(x,g):   # true pitch near the named note, in any octave
    m=x.mean(1); e=int(np.argmax(np.abs(m)>.3*np.abs(m).max())); s=m[e+4000:e+4000+32768]; s=s*np.hanning(len(s)); A=np.abs(np.fft.rfft(s,1<<18)); fr=lambda f:int(f*(1<<18)/SR); best=None
    for o in(-2,-1,0,1,2):
        for c in np.arange(-.7,.71,.05):
            f=440*2**((g+12*o+c-69)/12)
            if f<28 or f>4500: continue
            H=[A[max(0,fr(f*h)-3):fr(f*h)+4].max() for h in range(1,7) if f*h<SR/2.2]; odd=sum(H[0::2]); sc=sum(h**.6/(i+1)**.35 for i,h in enumerate(H))+.8*H[0]**.6
            if best is None or sc>best[0]: best=(sc,g+12*o+c)
    return best[1]
N=dict(C=0,D=2,E=4,F=5,G=7,A=9,B=11)
@functools.lru_cache(None)
def bank(n):
    L=[]
    for f in sorted(glob.glob(V+I[n])):
        k=re.findall(r'_([A-G])(#?)(-?\d)(?=[_.])',f)
        if not k: continue
        a,s,o=k[-1]; x=rd(f); m=np.abs(x).max(1); on=max(0,int(np.argmax(m>.06*m.max()))-90); x=x[on:]; md=x.mean(1,keepdims=True); L_=np.sqrt((x**2).mean()); x=md+(x-md)*min(1,.45*np.sqrt((md**2).mean())/(np.sqrt(((x-md)**2).mean())+1e-9)); g=12*(int(o)+1)+N[a]+(s=='#')
        w=x[int(.05*SR):int(.9*SR)] if n in SUS else x[:int(.35*SR)]; x=x/(np.sqrt((w**2).mean())+1e-6)*.12; L.append([g,x,f0(x,g)])
    if not L: raise SystemExit('no samples '+n)
    off=int(np.round(np.median([p-g for g,_,p in L])/12)*12)
    return [(g+off+np.clip(p-(g+off),-.6,.6) if abs(p-(g+off))<.7 else g+off,x) for g,x,p in L],off
def play(mix,n,midi,t,d,vel=.6,pan=.5,rel=None,atk=None):
    B,_=bank(n); p,x=min(B,key=lambda q:abs(q[0]-midi)); r=2**((midi-p)/12); sus=n in SUS; rel=rel or (.45 if sus else .5); L=int((d+rel)*SR); L=min(L,int((len(x)-2)/r)); q=np.arange(L)*r; i=q.astype(int); fr=(q-i)[:,None].astype('f4'); y=x[i]*(1-fr)+x[i+1]*fr
    e=np.ones(L,'f4'); a=int((atk if atk is not None else (.09 if sus else .002))*SR); a=max(1,min(a,L)); e[:a]=np.linspace(0,1,a)**1.3; k=min(L,int(rel*SR)); e[-k:]*=np.linspace(1,0,k)**1.8
    y=y*e[:,None]*vel**1.5*np.array([np.cos(pan*np.pi/2),np.sin(pan*np.pi/2)],'f4')*1.41; s=int(t*SR)
    if s<0: y=y[-s:]; s=0
    y=y[:len(mix)-s]; mix[s:s+len(y)]+=y
def hall(x,sec=2.2,pre=.022,seed=1,dark=5200):
    r=np.random.default_rng(seed); n=int(sec*SR); t=np.arange(n)/SR; out=np.zeros_like(x)
    M=len(x)+n+int(pre*SR); F=1<<int(np.ceil(np.log2(M))); fq=np.fft.rfftfreq(F,1/SR)
    for c in(0,1):
        h=r.normal(0,1,n)*np.exp(-6.2*t/sec)*np.clip(t/.03,0,1); H=np.fft.rfft(np.r_[np.zeros(int(pre*SR)),h],F)*(1/(1+(fq/dark)**2))*(fq/(fq+180)); H/=np.sqrt((h**2).sum()); out[:,c]=np.fft.irfft(np.fft.rfft(x[:,c],F)*H,F)[:len(x)]
    return out
