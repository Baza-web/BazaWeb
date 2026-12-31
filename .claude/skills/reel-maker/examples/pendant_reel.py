import cv2,numpy as np,subprocess,sys
cv2.setNumThreads(1);W,H,V=1080,1920,1240;FP=30;D=23.4;q=(D-3.35-.05)/32;T=lambda x:.05+x*q;CX,CY=540,665
cl=lambda x:min(max(x,0.),1.);io=lambda u:(lambda u:u*u*u*(u*(6*u-15)+10))(cl(u));out=lambda u:1-(1-cl(u))**3
rd=lambda p:cv2.imread(p)
P={'leaf':(rd('leaf.jpg'),943.4,981.2),'A':(rd('A.jpg'),1150,2035.7),'B':(rd('B.jpg'),890,1269)}
cut=cv2.imread('../sm/mdcut/9388343197944_0_1400.png',-1);al=cv2.resize(cut[...,3],(1916,1916),interpolation=cv2.INTER_CUBIC).astype('f4')/255
yy,xx=np.mgrid[0:H,0:W].astype('f4')
def place(im,cx,cy,s,rot=0,flag=None,bv=None):
    M=cv2.getRotationMatrix2D((cx,cy),rot,s);M[0,2]+=CX-cx;M[1,2]+=CY-cy
    if s<.75 and bv is None:   # shrink cleanly first
        k=s/.99;im=cv2.resize(im,None,fx=k,fy=k,interpolation=cv2.INTER_AREA);return place(im,cx*k,cy*k,.99,rot,flag)
    return cv2.warpAffine(im,M,(W,V),flags=flag or(cv2.INTER_LANCZOS4 if s>1.05 else cv2.INTER_CUBIC),borderMode=cv2.BORDER_REFLECT if bv is None else cv2.BORDER_CONSTANT)
def glint(f,a,u):   # one soft band of light crossing the real metal and stone
    if not 0<u<1:return f
    d=(xx[:V]*.8+yy[:V]*.6)-( -100+u*1500);return f+(255-f)*(a*(np.exp(-(d/70)**2)*.55*np.clip(f.mean(2)/150,0,1)))[...,None]
S0=.95
def leaf(s,rot=0,u=-1):
    f=place(P['leaf'][0],943.4,981.2,s,rot).astype('f4').clip(0,255)
    if 0<u<1:f=glint(f,place(al,943.4,981.2,s,rot,cv2.INTER_LINEAR,0),u)
    return f
red=np.ones((V,W,3),'f4')*np.array([11,11,101],'f4')*(1.22-.62*np.clip(np.hypot((xx[:V]-CX)/800,(yy[:V]-CY)/800),0,1))[...,None]
cutp=place(P['leaf'][0],943.4,981.2,S0).astype('f4');cuta=place(al,943.4,981.2,S0,0,cv2.INTER_LINEAR,0).clip(0,1)[...,None]
sh=cv2.GaussianBlur(cv2.warpAffine(cuta[...,0],np.float32([[1,0,14],[0,1,22]]),(W,V)),(0,0),14)[...,None]*.5
def petals():   # the real inside shape of each wire loop, taken from the photo
    A=(al>.5).astype('u1');n,l,st,c=cv2.connectedComponentsWithStats(1-A);R=[]
    for i in range(1,n):
        d=np.hypot(c[i][0]-943.4,c[i][1]-981.2)
        if 280<d<440 and st[i,4]>6000:
            m=cv2.dilate((l==i).astype('u1'),cv2.getStructuringElement(2,(17,17)));p=max(cv2.findContours(m,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_NONE)[0],key=len)[:,0].astype('f8')
            p=cv2.convexHull(p.astype('f4'))[:,0].astype('f8') if (c[i][1]<700 and abs(c[i][0]-943)<60) else p
            _L=np.r_[0,np.cumsum(np.hypot(*np.diff(np.vstack([p,p[:1]]),axis=0).T))];_g=np.linspace(0,_L[-1],900)[:-1];p=np.stack([np.interp(_g,_L,np.r_[p[:,z],p[0,z]]) for z in(0,1)],1)
            w=np.hanning(131);w/=w.sum();q_=np.vstack([p[-65:],p,p[:65]]);p=np.stack([np.convolve(q_[:,z],w,'valid') for z in(0,1)],1)*1.0
            g_=p.mean(0);p=g_+(p-g_)*1.045
            k=np.hypot(p[:,0]-943.4,p[:,1]-981.2).argmin();p=np.roll(p,-k,0);w=np.hanning(41);w/=w.sum();q_=np.vstack([p[-20:],p,p[:20]]);p=np.stack([np.convolve(q_[:,z],w,'valid') for z in(0,1)],1);rad=np.hypot(p[:,0]-943.4,p[:,1]-981.2);p=p[rad>236]
            if cv2.contourArea(p.astype('f4'),True)<0:p=p[::-1]
            R.append((np.degrees(np.arctan2(c[i][0]-943.4,981.2-c[i][1]))%360,(p-[943.4,981.2])*S0+[CX,CY]))
    R.sort(key=lambda r:(r[0]+18)%360);print(len(R),[round(r[0]) for r in R]);assert len(R)==10;L=[r[1] for r in R];z=L[1]-[CX,CY];th=np.radians(-35.5);z=np.stack([z[:,0]*np.cos(th)-z[:,1]*np.sin(th),z[:,0]*np.sin(th)+z[:,1]*np.cos(th)],1);L[0]=z*[1.0,1.0]+[CX,CY];return L
def circ(r):t=np.linspace(-np.pi/2,1.5*np.pi,120);return np.stack([CX+r*S0*np.cos(t),CY+r*S0*np.sin(t)],1)
PT=petals()+[circ(222),circ(104)]
def trace(f,t):
    m=np.zeros((V,W),'u1')
    for j,p in enumerate(PT):
        st=T(8+j*.5) if j<10 else T(13+(j-10)*.5);u=out((t-st+.04)/.42)
        if u<=0:continue
        L=np.r_[0,np.cumsum(np.hypot(*np.diff(p,axis=0).T))];g=np.linspace(0,L[-1]*u,90);c=np.stack([np.interp(g,L,p[:,0]),np.interp(g,L,p[:,1])],1)
        cv2.polylines(m,[np.round(c*16).astype('i4').reshape(-1,1,2)],False,255,9,cv2.LINE_AA,4)
    k=1-io((t-T(14.3))/.7);a=(m.astype('f4')/255)[...,None]*k;gl=(cv2.GaussianBlur(m,(0,0),9).astype('f4')/255)[...,None]*k*.5
    f=f+(np.array([150,200,235],'f4')-f)*gl;return f*(1-a)+np.array([214,232,243],'f4')*a
def flower(t):
    f=red.copy();k=io((t-T(13.9))/.75);sq=.0
    if k>0:c=glint(cutp,cuta[...,0],(t-T(14.2))/1.3);f=f*(1-sh*k);f=f*(1-cuta*k)+c*cuta*k
    f=trace(f,t)
    b=cl(1-abs(t-T(14))/.35)**2
    return f+(255-f)*(np.exp(-(np.hypot(xx[:V]-CX,yy[:V]-CY)/170)**2)*b*.55)[...,None]
SH=[(0,lambda t:leaf(S0+(2.75-S0)*(1-io((t+.9)/4.6))+.05*max(0,5.05-t)/2,-3*(1-io((t+.9)/4.6)),(t-T(4.6))/1.5)),
    (8,flower),
    (16,lambda t:place(P['B'][0],P['B'][1],P['B'][2],1.16+.13*(t-T(16))/5,-1.2+2.4*(t-T(16))/5).astype('f4').clip(0,255)),
    (24,lambda t:place(P['A'][0],P['A'][1],P['A'][2],.52+.66*io((t-T(24)+.25)/2.7)).astype('f4').clip(0,255)),
    (28,lambda t:leaf(S0+.20*(t-T(28))/6,-1.5+3*(t-T(28))/6,(t-T(29.5))/1.6))]
B=[0]+[T(s[0]) for s in SH[1:]];PRE=.14;DU=.5
OV={n:(lambda p:(p[...,:3],p[...,3:]/255))(cv2.imread(f'ov/{n}.png',-1).astype('f4')) for n in('t1','t2','t3','t5','frame')}
def ov(f,n,k,dy=0,y0=1240,y1=1460):
    if k<=.003:return
    c,a=OV[n];c,a=c[y0:y1],a[y0:y1]
    if dy:M=np.float32([[1,0,0],[0,1,dy]]);c=cv2.warpAffine(c,M,(W,y1-y0));a=cv2.warpAffine(a,M,(W,y1-y0))[...,None]
    f[y0:y1]=f[y0:y1]*(1-a*k)+c*a*k
rr=np.hypot(xx[:V]-CX,yy[:V]-CY)
def frame(t):
    i=max(j for j in range(5) if j==0 or B[j]-PRE<=t);im=SH[i][1](t)
    if i and t<B[i]-PRE+DU:                      # the next picture opens out of the stone, like a flower
        u=io((t-B[i]+PRE)/DU);r=100+(1000)*u;o=SH[i-1][1](t);m=np.clip(r-rr+.5,0,1)[...,None]*cl((t-B[i]+PRE)/.05);rg=np.clip(3.5-np.abs(rr-r),0,1)[...,None]*cl((t-B[i]+PRE)/.05);im=o*(1-m)+im*m;im=im*(1-rg)+np.array([120,185,225],'f4')*rg
    f=np.empty((H,W,3),'f4');f[:V]=im;f[V:]=0;c,a=OV['frame'];
    f[:]=f*(1-a)+c*a
    for n,a0,b0 in(('t1',-1,B[1]),('t2',B[1],B[2]),('t3',B[2],B[4]),('t5',B[4],99)):
        k=(1 if a0<0 else io((t-a0-.06)/.25))*(1-io((t-b0+.16)/.18));ov(f,n,k,(1-out((t-a0)/.4))*18 if a0>0 else 0)
    return f
if __name__=='__main__':
    if sys.argv[1]=='s':
        o=[cv2.resize(frame(float(t)).clip(0,255).astype('u1'),(324,576),interpolation=cv2.INTER_AREA) for t in sys.argv[2].split(',')];n=len(o)//2;cv2.imwrite('st.jpg',np.vstack([np.hstack(o[:n]),np.hstack(o[n:2*n])]));cv2.imwrite('big.png',frame(float(sys.argv[3])).clip(0,255).astype('u1')) if len(sys.argv)>3 else 0;sys.exit()
    i,n=int(sys.argv[1]),int(sys.argv[2]);N=int(round(D*FP));a,b=N*i//n,N*(i+1)//n
    p=subprocess.Popen(['ffmpeg','-v','error','-y','-f','rawvideo','-pix_fmt','bgr24','-s',f'{W}x{H}','-r',str(FP),'-i','-','-c:v','libx264','-preset','medium','-threads','1','-crf','17','-pix_fmt','yuv420p','-g','30',f'p/{i}.mp4'],stdin=subprocess.PIPE)
    for j in range(a,b):p.stdin.write(frame(j/FP).clip(0,255).astype('u1').tobytes())
    p.stdin.close();p.wait()
