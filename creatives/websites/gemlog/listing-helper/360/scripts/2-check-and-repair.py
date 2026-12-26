import cv2,numpy as np,onnxruntime as ort
cap=cv2.VideoCapture('phone.mp4');F=[]
while True:
    ok,f=cap.read()
    if not ok:break
    F.append(f)
F=F[::2];M=np.load('masks.npz')['m'].copy();n=len(F)
def big(m):
    c,l,s,ce=cv2.connectedComponentsWithStats((m>127).astype('u1'));k=1+s[1:,4].argmax();return (l==k).astype('u1'),s[k]
def judge():
    a=np.array([big(m)[1][4] for m in M],float);u=np.array([((m>12)&(m<115)).sum() for m in M]);med=np.array([np.median(np.take(a,range(i-6,i+7),mode='wrap')) for i in range(n)])
    return [i for i in range(n) if abs(a[i]/med[i]-1)>.05 or u[i]>5000],a
bad,a=judge();print('noticed by itself:',bad)
o=ort.SessionOptions();o.intra_op_num_threads=3;net=ort.InferenceSession('isnet.onnx',o,providers=['CPUExecutionProvider']);nm=net.get_inputs()[0].name
good=[i for i in range(n) if i not in bad]
for i in bad:
    j=min(good,key=lambda g:abs(g-i));g,s=big(M[j]);cx,cy=s[0]+s[2]/2,s[1]+s[3]/2;best=None
    ref=(np.median(a[good]));
    for z in(1.35,1.6,1.2):
        r=int(max(s[2],s[3])*z/2);x0,y0=int(cx-r),int(cy-r);p=cv2.copyMakeBorder(F[i],400,400,400,400,cv2.BORDER_REPLICATE)[y0+400:y0+400+2*r,x0+400:x0+400+2*r]
        x=cv2.resize(p[...,::-1],(1024,1024)).astype('f4')/255-.5;m=net.run(None,{nm:x.transpose(2,0,1)[None]})[0][0,0];m=cv2.resize((m-m.min())/(m.max()-m.min()),(2*r,2*r))
        full=np.zeros((F[i].shape[0]+800,F[i].shape[1]+800),'f4');full[y0+400:y0+400+2*r,x0+400:x0+400+2*r]=m;full=(full[400:-400,400:-400]*255).astype('u1')
        e=abs(big(full)[1][4]/a[j]-1)+((full>12)&(full<115)).sum()/2e5
        if best is None or e<best[0]:best=(e,full,z)
        if e<.03:break
    M[i]=best[1];print(i,'closer view',best[2],'error',round(best[0],3))
print('still wrong:',judge()[0]);np.savez_compressed('masks.npz',m=M)
