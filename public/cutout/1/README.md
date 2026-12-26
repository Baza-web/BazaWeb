# What cuts a stone out of its photo

These files run in the seller's own browser (`worker.js`). The photo is not sent anywhere for it.
They were chosen on 26 December 2026 by trying four on real photos of stones, a ring, a toe ring and
a necklace. How: DEPLOY.md, "The listing helper".

| File | What it is | Licence | Where from |
| --- | --- | --- | --- |
| `find.onnx` | U2-Netp, finds the piece. Unchanged. | Apache-2.0 | huggingface.co/BritishWerewolf/U-2-Netp, `7112208dbac3a3642496c8d54e2f0f9bb3dc1dc8` |
| `cut.onnx` | IS-Net (DIS), cuts it out. Changed by us: made for 768 × 768, only its first answer kept, weights stored in 8 bits. | Apache-2.0 | huggingface.co/BritishWerewolf/IS-Net, `9783722d9f964c0286a411e7e8e6fede947d5a53` |
| `ort.wasm.min.mjs`, `ort-wasm-simd-threaded.*` | ONNX Runtime Web 1.31.1. | MIT, © Microsoft Corporation | npm `onnxruntime-web` |

The Apache licence text: https://www.apache.org/licenses/LICENSE-2.0

Browsers keep these files for a year. Never change one here: put a new version in a folder `2` and
change the folder in `src/components/photo-editor/cutter.ts`.
