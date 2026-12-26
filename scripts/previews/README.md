# Previews of systems that have no server yet

`public/preview/<system>` holds the real screens of GemLab OS, DineFlow and SLAPS, saved as plain
pages with made-up data. The ERP serves them at `/preview/<system>`. They need no database, no
JavaScript and no settings: buttons do nothing and nothing is saved. Anyone with the address can open
them, so **only ever save a copy that holds made-up data**. This repository is public too.

To save them again after a system has changed:

1. On your own computer, run the system with an empty database and fill it with sample data
   (DineFlow: `npm run demo`, then `npm run build` and `npx vite preview --port 5180` in `apps/web`; `sample-slaps.mts` and `sample-gemlab.cjs` here for the other two; the
   addresses are at the top of `screens.cjs`). Never use a laboratory with a signature uploaded.
2. `PREVIEW_PASSWORD=<the sample password> node scripts/previews/capture.cjs dineflow`
   DineFlow also needs `PREVIEW_GUEST_CODE` (a table's code); GemLab OS needs `PREVIEW_DRAFT` (a
   draft certificate's id) and `PREVIEW_QR` (an issued certificate's QR code).
   `CHROMIUM_PATH` points to a browser if Playwright has none of its own.
3. `npx playwright test tests/previews.spec.ts` (restart the ERP first: it lists these files when it starts).

`screens.cjs` says which screens are listed. Screens behind a link (a tab, one member) are saved too.
A system with `cover` there gets a front page with a picture of every screen; `node scripts/previews/cover.cjs <system>` draws just that page again from the saved ones.
