// Cuts a piece out of its photo, in the seller's own browser. Used by
// src/components/photo-editor/cutter.ts. What the files next to this one are
// and where they come from: README.md. They are kept by browsers for a year:
// a new version goes in a new folder, never into this one.
import * as ort from "./ort.wasm.min.mjs";

ort.env.wasm.numThreads = 1; // more needs headers that would break other parts of the site
ort.env.wasm.wasmPaths = new URL("./", import.meta.url).href;

const MODELS = {
  // `find` is small and quick and knows where the piece is; `cut` is exact.
  find: { file: "find.onnx", size: 320, bytes: 4574861 },
  cut: { file: "cut.onnx", size: 768, bytes: 44243156 },
};
const ready = {};

async function download(file, bytes) {
  const url = new URL(file, import.meta.url).href;
  const store = "caches" in self ? await caches.open("cutout-1").catch(() => null) : null;
  const kept = await store?.match(url);
  if (kept) return new Uint8Array(await kept.arrayBuffer());
  const response = await fetch(url);
  if (!response.ok || !response.body) throw new Error("download");
  const all = new Uint8Array(bytes);
  let at = 0;
  for (const reader = response.body.getReader(); ; ) {
    const { done, value } = await reader.read();
    if (done) break;
    if (at + value.length > bytes) throw new Error("download");
    all.set(value, at);
    at += value.length;
    postMessage({ loading: at / bytes });
  }
  if (at !== bytes) throw new Error("download");
  await store?.put(url, new Response(all)).catch(() => {}); // no room: it is downloaded again next time
  return all;
}

function session(name) {
  ready[name] ??= download(MODELS[name].file, MODELS[name].bytes)
    .then((bytes) => ort.InferenceSession.create(bytes, { executionProviders: ["wasm"], enableCpuMemArena: false, enableMemPattern: false }))
    .catch((err) => {
      delete ready[name];
      throw err;
    });
  return ready[name];
}

/** Each of the two was trained on colours written down in its own way. */
function numbersOf(name, rgba, size) {
  const n = size * size;
  const out = new Float32Array(3 * n);
  const [mean, spread] = name === "find" ? [[0.485, 0.456, 0.406], [0.229, 0.224, 0.225]] : [[0.5, 0.5, 0.5], [1, 1, 1]];
  let top = 255;
  if (name === "find") {
    top = 1;
    for (let i = 0; i < 4 * n; i++) if (i % 4 !== 3 && rgba[i] > top) top = rgba[i];
  }
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) out[c * n + i] = (rgba[4 * i + c] / top - mean[c]) / spread[c];
  return out;
}

self.onmessage = async ({ data: { id, name, rgba } }) => {
  try {
    const { size } = MODELS[name];
    const s = await session(name);
    postMessage({ working: true });
    const answer = await s.run({ [s.inputNames[0]]: new ort.Tensor("float32", numbersOf(name, rgba, size), [1, 3, size, size]) });
    const values = answer[s.outputNames[0]].data;
    let low = Infinity;
    let high = -Infinity;
    for (const v of values) {
      if (v < low) low = v;
      if (v > high) high = v;
    }
    const mask = new Uint8Array(size * size);
    for (let i = 0; i < mask.length; i++) mask[i] = Math.round(((values[i] - low) / (high - low || 1)) * 255);
    postMessage({ id, mask, size, sure: high }, [mask.buffer]);
  } catch (err) {
    postMessage({ id, error: String(err && err.message ? err.message : err) });
  }
};
