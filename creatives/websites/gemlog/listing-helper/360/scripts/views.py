# cut-outs -> 360 pictures on any background, with the stone's own shadow. Usage: views.py outdir
import cv2,numpy as np,sys,json,os
d=sys.argv[1];z=np.load(f'{d}/cut.npz');M=z['m'];C=z['c'].astype('f4');n=len(M);S=C.shape[1];R=json.load(open(f'{d}/report.json'))
def main(m):
    c,l,s,ce=cv2.connectedComponentsWithStats((m>127).astype('u1'));k=1+s[1:,4].argmax();g=cv2.dilate((l==k).astype('u1'),np.ones((9,9),'u1'));return np.where(g>0,m,0).astype('u1'),ce[k],s[k]
Z=[main(m) for m in M];A=np.array([a[0] for a in Z],'f4')/255;ce=np.array([a[1] for a in Z]);st=np.array([a[2] for a in Z])
# steady camera? then leave the stone where it stands
e=max(8,S//25);cor=np.array([[c[:e].mean(),c[:, :e].mean(),c[:, -e:].mean()] for c in C]);R['background_steady']=bool(cor.std(0).max()<2.5)
off=np.zeros((n,2)) if R['background_steady'] else ce-ce.mean(0)
# the background's own colour, picture by picture, then the shadow as a share of it
bgc=[];SH=[]
for c,a in zip(C,A):
    o=cv2.dilate(a,np.ones((7,7)))<.02;b=np.percentile(c[o],85,axis=0);bgc.append(b);g=c.mean(2)/b.mean()
    g=np.where(o,g,np.nan);w=np.isfinite(g).astype('f4');v=np.nan_to_num(g).astype('f4');blur=lambda s:cv2.GaussianBlur(v,(0,0),s)/np.maximum(cv2.GaussianBlur(w,(0,0),s),1e-3)
    SH.append(np.clip(np.where(w>0,cv2.GaussianBlur(np.where(w>0,v,blur(12)),(0,0),1.2),blur(12)),0,1))
light=np.mean(bgc)>150;R['kept_shadow']=bool(light)
x0,y0=st[:,0].min(),st[:,1].min();x1,y1=(st[:,0]+st[:,2]).max(),(st[:,1]+st[:,3]).max();cx,cy=(x0+x1)/2,(y0+y1)/2;ex=max(x1-x0,y1-y0)
def place(i,W,H,share,bg,strength=1.):
    k=share*min(W,H)/ex;T=np.float32([[k,0,W/2-k*(cx+off[i,0])],[0,k,H/2-k*(cy+off[i,1])]]);I=cv2.INTER_AREA if k<.7 else cv2.INTER_CUBIC
    al=np.clip(A[i]*1.3-.2,0,1);p=cv2.warpAffine(C[i],T,(W,H),flags=cv2.INTER_CUBIC,borderMode=cv2.BORDER_REPLICATE);a=np.clip(cv2.warpAffine(al,T,(W,H),flags=cv2.INTER_LINEAR),0,1)[...,None]
    s=cv2.warpAffine(SH[i].astype('f4'),T,(W,H),borderValue=1) if light else np.ones((H,W),'f4')
    fade=np.clip(cv2.GaussianBlur(cv2.warpAffine(np.ones((S,S),'f4')[:, :],T,(W,H)),(0,0),18)*2-1,0,1);s=1-(1-np.clip(s*1.02,0,1))*fade*strength
    return np.clip(bg*s[...,None]*(1-a)+np.clip(p,0,255)*a,0,255).astype('u1'),a[...,0]
if __name__=='__main__':
    os.makedirs(f'{d}/spin',exist_ok=True);w=np.full((640,640,3),255,'f4');df=[]
    for i in range(n):
        v,a=place(i,640,640,.62,w);cv2.imwrite(f'{d}/spin/{i:02d}.webp',v,[cv2.IMWRITE_WEBP_QUALITY,82])
        if i%6==0:
            inn=cv2.erode((A[i]>.98).astype('u1'),np.ones((9,9)))>0;df.append(np.abs(C[i][inn].mean(0)-v[cv2.erode((a>.98).astype('u1'),np.ones((7,7)))>0].mean(0)).max())
    R['colour_difference']=round(float(max(df)),2);R['kb']=sum(os.path.getsize(f'{d}/spin/{x}') for x in os.listdir(f'{d}/spin'))//1024
    json.dump(R,open(f'{d}/report.json','w'));print(R)
