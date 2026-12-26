# 360 view from the seller's own video

The owner's words, 26 December 2026: "Help vendors to do more good presentation and help to sell. If
possible add 360 video of the gemstone in 3D realistic view with the pics and videos we upload.
Generate automatically."

`sample/index.html` works: serve the folder and turn the stone. `../360-draft.webp` shows the seller's
screens. The stone, its details and the "phone video" are computer-made, for testing only.

## How it is made

The seller films the stone once on a turning plate, about 10 seconds, all the way round. Then:

1. `1-cut-out.py` takes 60 pictures and cuts the stone out with ISNet (`isnet-general-use.onnx`, 170 MB).
2. `2-check-and-repair.py` compares each cut-out with its neighbours and cuts the odd ones again from closer.
3. `3-make-views.py` holds the stone steady, puts it on the background and writes the 60 pictures, the
   square video and the tall reel.

Measured here on 3 processor threads, no graphics card: 1.5 s a picture, so 90 s for step 1, 35 s for step 2, 16 s
for step 3; about 2 GB of memory. The 60 pictures are 720 KB together. The stone's average colour before
and after differs by at most 0.3 of 255.

Without step 2, 5 of the 60 pictures were visibly wrong (paper taken with the stone). It noticed 14
uncertain ones and repaired all of them. Do not leave it out.

These are test scripts, not product code: fixed file names, one video, no limits on size or time.

## What must stay true

- The 360 view comes only from a video of that stone. From photos alone, no 360 is made: the sides that
  were not photographed would be invented, and buyers would trust them.
- With photos only, the seller gets a moving picture (slow zoom, the photos one after another), called
  "Video from photos", never "360" or "3D".
- Check that the turn is complete before calling it 360. If half is missing, call it "Turning view" and
  let it swing back and forth.
- The checklist says what buyers want to see. It promises no number of extra sales.

## Not tested yet

Real phone videos. Above all: pale and colourless stones, stones held in tweezers, rings, blur, a lamp
that flickers. Also check the licence of the model file for commercial use before it goes live.
