# GemLogOS reel kit

How the January 2027 reels and posts were made. The finished files are in the owner's Drive folder
"GemLogOS ERP", not here.

- `kit.js`: the timing helpers. Every picture is a plain function of time, `draw(t)`.
- `*.html`: one page per piece, 1080 x 1920 (reels) or 1080 x 1350 (posts).
- `shoot.js`: `node shoot.js fair.html still 0,2.5,8` makes a sheet of moments; `node shoot.js fair.html film out.mp4` makes the silent video (needs Playwright and ffmpeg). `post.js` makes the posts.
- `film*.js`, `list.js`, `q.js`: take the real screens from a private test copy with made-up data. They need that copy running, and the pictures they make (folders `a` to `e`) are not kept here, so film again before rendering.

Rules: 8 to 20 seconds, silent. "Sample" and "Computer-made picture" on every frame that shows one,
below the top 250 px. A button being pressed stays above the bottom 400 px. "Free to join" is right;
"free forever" and "no commission" are not. The 7-day trial asks for a card, so never write "no card" next to it.
