import cv2,numpy as np,sys,os
cv2.setNumThreads(1)
# key: start,x,y(src px),gem size px, crop multiple start->end, N
C=dict(crn=(60,360,664,114,2.5,2.0),pur=(130,389,661,108,2.5,2.0),champ=(64,395,508,285,2.0,1.65),mal=(147,391,643,170,2.1,1.7),pad=(300,452,690,265,2.0,1.65),mint=(108,432,605,165,2.1,1.7),rbl=(129,396,608,350,1.45,1.25),teal=(10,395,629,205,2.1,1.7),tsa=(100,404,606,165,2.1,1.7),yel=(57,451,629,240,2.0,1.65),lot=(30,305,543,400,1.3,1.15))
k=sys.argv[1];a,x,y,sz,m0,m1=C[k];N=int(sys.argv[2]);c=cv2.VideoCapture(f'v/{k}.mp4');c.set(1,a);F=[]
while len(F)<N:
  o,f=c.read()
  if not o:break
  F.append(f)
def blob(f,p):
  r=int(sz*.85);X,Y=int(p[0]),int(p[1]);x0=max(0,X-r);y0=max(0,Y-r);q=cv2.cvtColor(cv2.GaussianBlur(f[y0:Y+r,x0:X+r],(0,0),2),cv2.COLOR_BGR2LAB).astype(float)
  b=np.percentile(q.reshape(-1,3),60,axis=0);d=np.hypot(q[...,1]-b[1],q[...,2]-b[2])+.35*np.clip(b[0]-30-q[...,0],0,None)
  m=(d>9).astype('uint8');m=cv2.morphologyEx(m,cv2.MORPH_CLOSE,np.ones((15,15)));m=cv2.morphologyEx(m,cv2.MORPH_OPEN,np.ones((15,15)))
  n,l,s,ce=cv2.connectedComponentsWithStats(m)
  if n<2:return None
  i=1+int(np.argmax(s[1:,4]-3*np.hypot(ce[1:,0]+x0-X,ce[1:,1]+y0-Y)));return np.array([x0+s[i,0]+s[i,2]/2,y0+s[i,1]+s[i,3]/2]),s[i,2:4]
p=np.array([x,y],float)
P=[];g0=cv2.cvtColor(F[0],cv2.COLOR_BGR2GRAY)
b=blob(F[0],p);b=blob(F[0],b[0]) if b else b
if b:p=b[0]
print(k,len(F),'start',(x,y),'->',p,b and b[1]);P=[p]
for f in F[1:]:
  g=cv2.cvtColor(f,cv2.COLOR_BGR2GRAY);x,y=P[-1];mk=np.zeros_like(g);r=int(sz*.8);mk[max(0,int(y-r)):int(y+r),max(0,int(x-r)):int(x+r)]=1
  q=cv2.goodFeaturesToTrack(g0,300,.01,6,mask=mk);n,st,_=cv2.calcOpticalFlowPyrLK(g0,g,q,None,winSize=(31,31),maxLevel=4);p=P[-1]+np.median((n-q)[st==1],0)
  b=blob(f,p)
  if b and np.hypot(*(b[0]-p))<sz*.25:p=p+.12*(b[0]-p)
  P.append(p);g0=g
P=np.array(P);w=np.hanning(9);w/=w.sum();Q=np.stack([np.convolve(np.pad(P[:,j],4,'edge'),w,'valid') for j in(0,1)],1);T=[];O=[]
for j,f in enumerate(F):
  e=j/(N-1);W=sz*(m0+(m1-m0)*e);s=1080/W
  M=np.float32([[s,0,540-Q[j,0]*s],[0,s,640-Q[j,1]*s]]);g=cv2.warpAffine(f,M,(1080,1250),flags=cv2.INTER_CUBIC,borderMode=cv2.BORDER_REFLECT)
  g=cv2.addWeighted(g,1.45,cv2.GaussianBlur(g,(0,0),3),-.45,0);O.append(g)
  if j%14==0:T.append(cv2.resize(g,(216,250)))
np.save(f'g/{k}.npy',np.array(O));cv2.imwrite(f'g/{k}.jpg',np.hstack(T))
