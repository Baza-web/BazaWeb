import cv2,numpy as np,subprocess,sys
cv2.setNumThreads(1);W,H,V=1080,1920,1250;FP=30;D=23.8;q=(D-3.8-.05)/42;T=lambda x:.05+x*q
G={k:np.load(f'g/{k}.npy',mmap_mode='r') for k in('crn','teal','mint','yel','pad','champ','pur')}
cl=lambda x:min(max(x,0.),1.);io=lambda u:(lambda u:u*u*u*(u*(6*u-15)+10))(cl(u));out=lambda u:1-(1-cl(u))**3
# shot: start beat, stone, first frame
SH=[(0,'crn',0),(6,'teal',0),(12,'mint',4),(18,'yel',0),(24,'pad',4),(30,'champ',4),(36,'crn',70),(37,'teal',72),(38,'mint',70),(39,'yel',60),(40,'pad',78),(41,'pur',72)];B=[T(s[0]) for s in SH];B[0]=0.;E=T(42)
OV={}
for n in('hook','n1','n2','n3','n4','n5','end','logo'):
    p=cv2.imread(f'ov/{n}.png',-1).astype('f4');OV[n]=(p[V:1600,:,:3],p[V:1600,:,3:]/255)
def ov(f,n,k,dy=0):
    if k<=.003:return
    c,a=OV[n]
    if dy:M=np.float32([[1,0,0],[0,1,dy]]);c=cv2.warpAffine(c,M,(W,1600-V));a=cv2.warpAffine(a,M,(W,1600-V))[...,None]
    f[V:1600]=f[V:1600]*(1-a*k)+c*a*k
def shot(i,t):
    _,k,f0=SH[i];g=G[k];x=f0+max(0,(t-B[i]+.2))*29.97;j=int(min(x,len(g)-1));im=np.asarray(g[j])
    a=t-B[i]
    if i>=6 and 0<=a<.2:      # quick shots: a small punch-in that settles on the beat, with its own blur
        z=lambda a:1+.16*(1-out(a/.2));acc=np.zeros((V,W,3),'f4')
        for s in range(6):s_=z(a+s*.004);acc+=cv2.warpAffine(im,np.float32([[s_,0,540*(1-s_)],[0,s_,640*(1-s_)]]),(W,V),borderMode=cv2.BORDER_REFLECT)
        return acc/6
    if k=='champ':im=cv2.warpAffine(im,np.float32([[1.12,0,540*-.12],[0,1.12,640*-.12]]),(W,V),flags=cv2.INTER_CUBIC,borderMode=cv2.BORDER_REFLECT)
    return im.astype('f4')
yy,xx=np.mgrid[0:H,0:W].astype('f4');nav=np.array([66,39,11],'f4')
base=np.ones((H,W,3),'f4')*nav*(1.0-.35*np.clip((yy-1250)/700,0,1))[...,None];endb=np.ones((H,W,3),'f4')*nav*(1.28-.62*np.clip(np.hypot((xx-540)/900,(yy-640)/1200),0,1))[...,None]
vig=(1-.16*np.clip(np.hypot((xx[:V]-540)/760,(yy[:V]-640)/860)-.45,0,1))[...,None];P0,P1=.21,.15
RK=['crn','teal','mint','yel','pad','champ','pur']
def frame(t):
    f=base.copy()
    if t<E+.5:
        i=max(j for j in range(len(B)) if B[j]<=t+1e-6) if t>=0 else 0
        nx=next((j for j in range(1,6+1) if B[j]-P0<=t<B[j]+P1),None)   # whip pan across a cut on the beat
        if nx:
            p=lambda t:W*io((t-B[nx]+P0)/(P0+P1));s=1 if nx%2 else -1;a,b=p(t),p(t+.55/30);L=max(1,int(round(b-a)));A=shot(nx-1,t);C=shot(nx,t);st=np.hstack([A,C] if s>0 else [C,A]);
            if L>1:st=cv2.blur(st,(L|1,1),borderType=cv2.BORDER_REPLICATE)
            m=(a+b)/2;x0=m if s>0 else W-m;im=cv2.warpAffine(st,np.float32([[1,0,-x0],[0,1,0]]),(W,V))
        else:im=shot(min(i,len(SH)-1),t)
        f[:V]=im*vig
    if t>=E:
        k=out((t-E)/.45);e=endb.copy()
        for j,n in enumerate(RK):
            z=out((t-E-.05-.075*j)/.5)
            if z<=0:continue
            th=np.radians(-90+60*(j-1)+(1-z)*40+2.2*(t-E));cx,cy=(540,650) if j==0 else (540+305*np.cos(th),650+305*np.sin(th));r=(150 if j==0 else 132)*z;g=G[n];im=np.asarray(g[min(int(40+(t-E)*15),len(g)-1)]);s=2*r/690
            X,Y=int(cx-170),int(cy-170);w=cv2.warpAffine(im,np.float32([[s,0,cx-X-540*s],[0,s,cy-Y-640*s]]),(340,340),flags=cv2.INTER_AREA,borderMode=cv2.BORDER_REFLECT).astype('f4');w=cv2.GaussianBlur(w,(0,0),.6)
            d=np.hypot(xx[Y:Y+340,X:X+340]-cx,yy[Y:Y+340,X:X+340]-cy);m=np.clip(r-d+.5,0,1)[...,None];rg=np.clip(2.2-np.abs(d-r-5),0,1)[...,None]*z;R=e[Y:Y+340,X:X+340];R[:]=(R*(1-m)+w*m)*(1-rg)+np.array([140,198,226],'f4')*rg
        f[:V]=f[:V]*(1-k)+e[:V]*k;f[V:]=e[V:]*k+f[V:]*(1-k)
    ln=1-out((t-E)/.3) if t>=E else 1
    f[V:V+3]=f[V:V+3]*(1-ln)+np.array([140,198,226],'f4')*ln
    ov(f,'hook',1-io((t-B[1]+.22)/.2))
    for j in range(1,6):
        a=t-B[j];nxt=B[j+1] if j<5 else B[6];k=io(a/.22)*(1-io((t-nxt+.2)/.18));ov(f,f'n{j}',k,(1-out(a/.35))*22 if a>0 else 0)
    if B[6]-.05<t<E+.4:ov(f,'hook',io((t-B[6])/.2)*(1-io((t-E)/.25)))
    ov(f,'end',io((t-E-.35)/.35),(1-out((t-E-.35)/.5))*22);ov(f,'logo',1)
    return f
if __name__=='__main__':
    if sys.argv[1]=='s':
        o=[cv2.resize(frame(float(t)).clip(0,255).astype('u1'),(324,576),interpolation=cv2.INTER_AREA) for t in sys.argv[2].split(',')];n=len(o)//2;cv2.imwrite('st.jpg',np.vstack([np.hstack(o[:n]),np.hstack(o[n:2*n])]));sys.exit()
    i,n=int(sys.argv[1]),int(sys.argv[2]);N=int(round(D*FP));a,b=N*i//n,N*(i+1)//n
    p=subprocess.Popen(['ffmpeg','-v','error','-y','-f','rawvideo','-pix_fmt','bgr24','-s',f'{W}x{H}','-r',str(FP),'-i','-','-c:v','libx264','-preset','medium','-threads','1','-crf','17','-pix_fmt','yuv420p','-g','30',f'p/{i}.mp4'],stdin=subprocess.PIPE);r=np.random.default_rng(i)
    for j in range(a,b):p.stdin.write(frame(j/FP).clip(0,255).astype('u1').tobytes())
    p.stdin.close();p.wait()
