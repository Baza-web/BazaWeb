# the outline of one loose stone, and whether the video goes all the way round
import cv2,numpy as np
def whole(m):
    """Close the holes: light through a pale stone looks like paper. Returns mask, and how full the outline is."""
    b=(m>127).astype('u1');c,l,s,ce=cv2.connectedComponentsWithStats(b)
    if c<2:return np.zeros_like(m),0.
    k=1+s[1:,4].argmax();cs,_=cv2.findContours((l==k).astype('u1'),cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_NONE);p=max(cs,key=cv2.contourArea);h=cv2.convexHull(p);return (m,l==k,p,h),cv2.contourArea(p)/max(cv2.contourArea(h),1)
def outlines(M):
    """A cut stone has no dents, so its outline is drawn tight. A heart or a pear with a cleft has: there only the holes are closed."""
    X=[whole(m) for m in M];tight=np.median([x[1] for x in X])>.965;out=[]
    for x,_ in X:
        if isinstance(x,np.ndarray):out.append(x);continue
        m,g,p,h=x;q=np.zeros((m.shape[0]*4,m.shape[1]*4),'u1');cv2.fillPoly(q,[(h if tight else p)*4+2],255);q=cv2.GaussianBlur(cv2.resize(q,m.shape[::-1],interpolation=cv2.INTER_AREA),(0,0),.8);out.append(q)
    return np.array(out),bool(tight)
def overlap(a,b):a,b=a>127,b>127;return (a&b).sum()/max((a|b).sum(),1)
def turn(M):
    """Full turn: the last outline follows the first as closely as neighbours follow each other, and it was very different in between."""
    n=len(M);nb=[overlap(M[i],M[i+1]) for i in range(n-1)];la=overlap(M[-1],M[0]);lo=min(overlap(M[0],m) for m in M);return bool(la>=min(nb)-.03 and lo<.85),round(float(la),3),round(float(min(nb)),3),round(float(lo),3)
def odd(M):
    a=np.array([(m>127).sum() for m in M],float);n=len(a);cl=turn(M)[0];w=(lambda i:a[i%n]) if cl else (lambda i:a[min(max(i,0),n-1)])
    p=np.array([np.median([(w(i-k)+w(i+k))/2 for k in(1,2,3)]) for i in range(n)]);return [i for i in range(n) if abs(a[i]/p[i]-1)>.04],a,p
if __name__=='__main__':
    import sys
    for d in sys.argv[1:]:
        m=np.load(f'{d}/cut.npz')['m'];o,t=outlines(m);print(d,'tight',t,'turn',turn(o),'first 60% only',turn(o[:27])[0],'half',turn(o[:23])[0],'odd',odd(o)[0])
