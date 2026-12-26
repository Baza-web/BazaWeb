# 360 view from the seller's own video

The owner's words, 26 December 2026: "Help vendors to do more good presentation and help to sell. If
possible add 360 video of the gemstone in 3D realistic view with the pics and videos we upload.
Generate automatically."

`sample/index.html` works: serve the folder and turn the stone. `../360-draft.webp` shows the seller's
screens. The stone, its details and the "phone video" are computer-made, for testing only.

## How it is made

The seller films the stone once on a turning plate, about 10 seconds, all the way round. Then:

1. `spin360.py video folder [pictures] [threads]` finds the stone, cuts it out of 45 pictures with ISNet
   (`isnet-general-use.onnx`, 170 MB, next to where you run it), compares each outline with its neighbours, cuts
   odd ones again, and writes `report.json` with `call_it`: "360 view", "Turning view" or "Video only".
2. `shape.py` holds the rules: closing the holes, the full-turn check, the odd pictures.
3. `views.py folder` puts the pictures on a background with the stone's own shadow. It leaves the stone where it
   stands when the camera was steady.

### Tested on real stones, 26 December 2026

Three turntable videos of the owner's (10 s, 1080 x 1080, white ground), one yellow-green and see-through, one
pale blue, one dark teal. All three: called "360 view", every outline clean on white and on night blue, largest colour
difference 0.62 of 255, 300 to 415 KB for 45 pictures of 640 px. The same videos cut to half and to 60% were
refused as full turns. A handheld phone video of a stone in a box was called "Video only", which is right.

Time: 2.6 s a picture on one processor thread, about 2.5 minutes a stone, in the background; about 2.5 GB of memory. So
run one at a time, in a queue.

What the real stones taught, and the first scripts got wrong:

- Paper seen through a pale stone was cut out as a hole. On white nobody notices, on a dark ground it is ugly. A loose cut
  stone has no dents in its outline, so the outline is now drawn tight. Hearts and other shapes with a dent only get
  their holes closed.
- A stone seen from the side is half as wide, so a fixed size is no test. Each picture is compared with its neighbours.
- The drawn shadow is gone: the real one is kept.

The three stones are not in this folder: this repository can be read by anyone, and nobody has checked yet that
they are still for sale. The owner has them on a private page. `sample/` still shows the drawn stone.
The viewer loads faster with 9 pictures in one tall file (5 files a stone) than with 45 files.

These are test scripts, not product code: one video, no limits on size, length or time.

## What must stay true

- The 360 view comes only from a video of that stone. From photos alone, no 360 is made: the sides that
  were not photographed would be invented, and buyers would trust them.
- With photos only, the seller gets a moving picture (slow zoom, the photos one after another), called
  "Video from photos", never "360" or "3D".
- Check that the turn is complete before calling it 360. If half is missing, call it "Turning view" and
  let it swing back and forth.
- The checklist says what buyers want to see. It promises no number of extra sales.

## Not tested yet

Handheld phone videos of a full turn, colourless stones on white, stones held in tweezers, rings and other jewellery,
hearts, blur, a lamp that flickers, a video with more than one turn. Also check the licence of the model file for
commercial use before it goes live.
