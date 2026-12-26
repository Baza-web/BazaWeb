# One seller's video in, clean 360 out. Usage: spin360.py video outdir [pictures] [threads]
# The stone's own pixels are only moved and scaled, never repainted.
import cv2,numpy as np,onnxruntime as ort,time,os,sys,json
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)));from shape import outlines,turn,odd,overlap
src,out=sys.argv[1:3];want=int(sys.argv[3]) if len(sys.argv)>3 else 45;th=int(sys.argv[4]) if len(sys.argv)>4 else 3
os.makedirs(out,exist_ok=True);t0=time.time();R={'video':os.path.basename(src)}
cap=cv2.VideoCapture(src);F=[]
while True:
    ok,f=cap.read()
    if not ok:break
    F.append(f)
def small(f):return cv2.GaussianBlur(cv2.resize(f,(120,int(120*f.shape[0]/f.shape[1]))),(0,0),1).astype('f4')
S=[small(f) for f in F];N=len(F);diff=lambda a,b:float(np.abs(S[a]-S[b]).mean())
step=np.median([diff(i,i+1) for i in range(N-1)])
d0=np.array([diff(0,i) for i in range(N)]);far=d0.max();end=N
late=[i for i in range(N//4,N) if d0[i]<max(2.2*step,.12*far) and d0[i]==d0[max(0,i-4):i+5].min()]
if late:end=late[0]                                  # second time round starts here
R.update(frames=N,turn_frames=end)
idx=np.unique(np.round(np.arange(want)*end/want).astype(int).clip(0,N-1)) if end%want else np.arange(0,end,end//want)
F=[F[i] for i in idx];n=len(F);H,W=F[0].shape[:2]
o=ort.SessionOptions();o.intra_op_num_threads=th;net=ort.InferenceSession('isnet.onnx',o,providers=['CPUExecutionProvider']);nm=net.get_inputs()[0].name
def cut(im):
    x=cv2.resize(im[...,::-1],(1024,1024),interpolation=cv2.INTER_AREA if im.shape[0]>1024 else cv2.INTER_CUBIC).astype('f4')/255-.5
    m=net.run(None,{nm:x.transpose(2,0,1)[None]})[0][0,0];m=(m-m.min())/(m.max()-m.min()+1e-6);return (cv2.resize(m,(im.shape[1],im.shape[0]))*255).astype('u1')
def big(m):
    c,l,s,ce=cv2.connectedComponentsWithStats((m>127).astype('u1'))
    if c<2:return np.zeros_like(m),np.array([0,0,1,1,1])
    k=1+s[1:,4].argmax();return (l==k).astype('u1'),s[k]
# first look finds the stone, then every picture is cut from close by: a small stone gets the full detail
P=[big(cut(F[i]))[1] for i in range(0,n,max(1,n//6))]
x0=min(s[0] for s in P);y0=min(s[1] for s in P);x1=max(s[0]+s[2] for s in P);y1=max(s[1]+s[3] for s in P)
r=int(max(x1-x0,y1-y0)*.72);cx,cy=(x0+x1)//2,(y0+y1)//2;B=r
pad=lambda f:cv2.copyMakeBorder(f,B,B,B,B,cv2.BORDER_REPLICATE)[cy:cy+2*r,cx:cx+2*r]
C=[pad(f) for f in F];M=[];t=time.time()
for c in C:M.append(cut(c))
R['seconds_per_picture']=round((time.time()-t)/n,2)
O,tight=outlines(M);bad,a,p=odd(O);R['noticed']=[int(i) for i in bad];R['loose_stone_outline']=tight
for i in bad:
    best=(abs(a[i]/p[i]-1),M[i])
    for z in(.8,1.3):
        q=int(r*z);im=cv2.copyMakeBorder(C[i],r,r,r,r,cv2.BORDER_REPLICATE)[2*r-q:2*r+q,2*r-q:2*r+q];m=cut(im)
        fu=np.zeros((4*r,4*r),'u1');fu[2*r-q:2*r+q,2*r-q:2*r+q]=m;m=fu[r:3*r,r:3*r];e=abs((outlines([m])[0][0]>127).sum()/p[i]-1)
        if e<best[0]-.004:best=(e,m)
    M[i]=best[1]
O,_=outlines(M);R['still_uncertain']=[int(i) for i in odd(O)[0]];ok,la,nb,lo=turn(O);jump=min(overlap(O[i],O[i+1]) for i in range(n-1))
R['full_turn']=bool(ok and jump>.75);R['last_to_first'],R['least_neighbour'],R['most_different']=la,nb,lo
R['call_it']='360 view' if R['full_turn'] else ('Turning view' if lo<.85 and jump>.75 else 'Video only')
np.savez_compressed(f'{out}/cut.npz',m=O,c=np.array(C))
R['seconds']=round(time.time()-t0,1);json.dump(R,open(f'{out}/report.json','w'));print(R)
