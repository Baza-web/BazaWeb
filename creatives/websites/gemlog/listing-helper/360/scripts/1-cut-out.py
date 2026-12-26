# The automatic part: phone video in, clean 360 out. The stone's own pixels are only moved and scaled, never repainted.
import cv2,numpy as np,onnxruntime as ort,time,os,sys,resource,subprocess
t0=time.time();cap=cv2.VideoCapture('phone.mp4');F=[]
while True:
    ok,f=cap.read()
    if not ok:break
    F.append(f)
o=ort.SessionOptions();o.intra_op_num_threads=3;net=ort.InferenceSession('isnet.onnx',o,providers=['CPUExecutionProvider']);nm=net.get_inputs()[0].name
print(len(F),'pictures; model ready',round(time.time()-t0,1),'s')
F=F[::2];masks=[];t=time.time()
for f in F:
    x=cv2.resize(f[...,::-1],(1024,1024)).astype('f4')/255-.5;m=net.run(None,{nm:x.transpose(2,0,1)[None]})[0][0,0];m=(m-m.min())/(m.max()-m.min())
    masks.append(cv2.resize(m,(f.shape[1],f.shape[0])))
print('cut-out per picture',round((time.time()-t)/len(F),2),'s')
np.savez_compressed('masks.npz',m=np.array([(m*255).astype('u1') for m in masks]))
print('memory',resource.getrusage(resource.RUSAGE_SELF).ru_maxrss//1024,'MB')
