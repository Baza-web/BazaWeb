import assert from "node:assert/strict";
import { test } from "node:test";
import { LOOKS, LOOK_SIDE, SPIN_PICTURES, momentsOf, pictureAt, wholeTurn } from "../spin";

/** A drawn stone whose light and shape follow the angle, a little noise on top like a phone's camera. */
function looks(degrees: (i: number) => number, noise = 1): Uint8ClampedArray[] {
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  return Array.from({ length: LOOKS }, (_, i) => {
    const a = (degrees(i) * Math.PI) / 180;
    const p = new Uint8ClampedArray(LOOK_SIDE * LOOK_SIDE * 4);
    for (let y = 0; y < LOOK_SIDE; y++) for (let x = 0; x < LOOK_SIDE; x++) {
      const [dx, dy] = [x - LOOK_SIDE / 2 + 0.5, y - LOOK_SIDE / 2 + 0.5];
      const light = Math.hypot(dx, dy) < LOOK_SIDE / 2.4 ? 110 + 45 * Math.cos(Math.atan2(dy, dx) - a) + 30 * Math.cos(2 * Math.atan2(dy, dx) - 2 * a + 1) : 240;
      for (let c = 0; c < 3; c++) p[(y * LOOK_SIDE + x) * 4 + c] = light + (random() - 0.5) * noise;
    }
    return p;
  });
}
const step = (total: number) => (i: number) => (i * total) / LOOKS;

test("one turn that fills the video is found", () => assert.equal(wholeTurn(looks(step(360))), 1));

test("with two turns, the first one is taken", () => assert.ok(Math.abs(wholeTurn(looks(step(720)))! - 0.5) < 0.04));

test("less than a whole turn is never called one", () => {
  for (const degrees of [90, 180, 270, 320]) assert.equal(wholeTurn(looks(step(degrees))), null, `${degrees} degrees`);
});

test("a stone that lies still, or swings back the way it came, is not a turn", () => {
  assert.equal(wholeTurn(looks(() => 0)), null);
  assert.equal(wholeTurn(looks((i) => (i < LOOKS / 2 ? i : LOOKS - i) * 5)), null);
});

test("a whole turn goes round and round, the rest back and forth", () => {
  assert.deepEqual([0, 44.9, 45, -1].map((v) => pictureAt(v, SPIN_PICTURES, true)), [0, 44, 0, 44]);
  assert.deepEqual([0, 44, 45, 88, -1].map((v) => pictureAt(v, SPIN_PICTURES, false)), [0, 44, 43, 0, 1]);
});

test("the pictures come from the turn only", () => {
  const moments = momentsOf(10, 0.5);
  assert.equal(moments.length, SPIN_PICTURES);
  assert.ok(moments[0] > 0 && moments[SPIN_PICTURES - 1] < 5);
});
