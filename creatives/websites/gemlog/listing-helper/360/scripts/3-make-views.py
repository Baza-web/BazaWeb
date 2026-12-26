# masks + video -> steady, clean frames; spin pictures, square video, tall reel
import cv2,numpy as np,subprocess,os
cap=cv2.VideoCapture('phone.mp4');F=[]
while True:
    ok,f=cap.read()
    if not ok:break
    F.append(f)
F=F[::2];M=np.load('masks.npz')['m'].astype('f4')/255
H=[]
for m in M:
    b=(m>.5).astype('u1');n,l,st,ce=cv2.connectedComponentsWithStats(b);k=1+st[1:,4].argmax();g=l==k;mo=cv2.moments(g.astype('u1'));H.append((mo['m10']/mo['m00'],mo['m01']/mo['m00'],mo['m00'],g))
A=np.array([h[2] for h in H]);print('area steady within',round((A.max()/A.min()-1)*100,1),'%')
k=760*.40/np.sqrt(np.median(A)/np.pi)/1.0*.92
os.makedirs('out',exist_ok=True);C=[]
bgs={'white':(255,255,255),'navy':None}
nav=cv2.resize(cv2.imread('../ai/g-navy.png'),(1080,1920))
def place(f,m,cx,cy,W,Hh,s,bg):
    T=np.float32([[s,0,W/2-s*cx],[0,s,Hh/2-s*cy]]);fi=cv2.INTER_AREA if s<1 else cv2.INTER_CUBIC
    p=cv2.warpAffine(f,T,(W,Hh),flags=cv2.INTER_CUBIC).astype('f4');a=np.clip(cv2.warpAffine(m,T,(W,Hh))*1.35-.28,0,1)[...,None]
    u=s/k;sh=cv2.GaussianBlur(cv2.warpAffine(a[...,0],np.float32([[1,0,0],[0,1,26*u]]),(W,Hh)),(0,0),20*u)[...,None]
    b=bg*(1-.38*sh) if bg.mean()>120 else bg*(1-.7*sh)
    return np.clip(b*(1-a)+p*a,0,255).astype('u1')
white=np.full((760,760,3),255,'f4')
def ff(n,w,h): return subprocess.Popen(f'ffmpeg -v error -y -f rawvideo -pix_fmt bgr24 -s {w}x{h} -r 12 -i - -vf minterpolate=fps=24:mi_mode=blend -c:v libx264 -crf 20 -pix_fmt yuv420p -movflags +faststart {n}'.split(),stdin=subprocess.PIPE)
v1=ff('spin.mp4',760,760);v2=ff('reel_raw.mp4',1080,1920)
for i,(f,h) in enumerate(zip(F,H)):
    m=M[i]*cv2.dilate(h[3].astype('u1'),np.ones((9,9),'u1'))
    a=place(f,m,h[0],h[1],760,760,k,white);cv2.imwrite(f'out/{i:02d}.webp',cv2.resize(a,(560,560),interpolation=cv2.INTER_AREA),[cv2.IMWRITE_WEBP_QUALITY,80]);v1.stdin.write(a.tobytes())
    if i%12==0: cv2.imwrite(f'c{i//12}.jpg',a)
    b=place(f,m,h[0],h[1]+0,1080,1920,k*1.32,nav.astype('f4'));v2.stdin.write(b.tobytes())
    if i==5: cv2.imwrite('reel_plate.png',b)
for v in(v1,v2):v.stdin.close();v.wait()
# colour check: the stone in the phone video against the stone in the result
d=[]
for i in range(0,len(F),6):
    f,h=F[i],H[i];e=cv2.erode(h[3].astype('u1'),np.ones((25,25),'u1'))>0;x=cv2.imread(f'out/{i:02d}.webp');T=np.float32([[k,0,380-k*h[0]],[0,k,380-k*h[1]]]);q=cv2.resize(cv2.warpAffine(e.astype('u1'),T,(760,760)),(560,560))>0;d.append(np.abs(f[e].mean(0)-x[q].mean(0)).max())
print('largest colour difference, of 255:',round(max(d),2))
