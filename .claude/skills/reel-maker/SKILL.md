---
name: reel-maker
description: Make 15-29 second Instagram reels for Silver Boutique, Baza Boutique, Ceylon Gem Boutique, Maison D'or and ThaiLanka Gems from the owner's own photos and clips, cut to an original tune played with real instruments. Use when asked for a reel, a short video, music for a reel, or to check a finished reel.
---

# Reel maker

## Rules that never change
- 15 to 29 seconds, 1080x1920, 30 frames a second, h264 with sound.
- Only the owner's own photos and clips. Never stock, scraped or AI-made jewellery. Never recolour a stone.
- The real gem or piece, close up, in the first second. No hands or legs, no clutter, no tray edges.
- Logo centred at the BOTTOM, never at the top. Very few words. **Maison D'or: no words at all.**
- A new tune every time. Only our own music, or audio the owner gives with rights. Never songs from music apps.
- Say only what is known. No price, stock, certificate, origin, treatment, rare/best/investment claims. Count petals, stones and prongs on the photo before writing a number.
- No customer names, faces or stories without permission.
- Nothing is posted, scheduled or paid for. The owner watches it with sound and says yes first.

## Look of each brand
| Brand | Look |
|---|---|
| Silver Boutique | youthful, accessible 925 silver; emerald #064B38, ivory #F7F5F0, silver #C4C8CC |
| Baza Boutique | a warm shop: striped awning, dark red #650B0B, cream #F3EBDD, gold line; Marcellus and Jost; 24/2D Hill Street, Dehiwala; gems and jewellery only, never dresses |
| Ceylon Gem Boutique | loose stones close up over deep navy #0B2742, soft gold #E2C68C; Tenor Sans |
| Maison D'or | very rich dark burgundy #5B0D16, tight crops, the best seconds only, no words |
| ThaiLanka Gems | Bangkok, trade buyers, loose gemstones only, no jewellery |

Keep words and logo inside x 97-880, y 206-1524 on the 1080x1920 frame; Instagram covers the rest.

## How to make one
1. `scripts/setup.sh` once per workspace (free, no accounts).
2. Look at every photo or clip at full size. One idea per reel, told by the piece itself: a flower that draws its petals, a row of colours.
3. Write the tune first with `scripts/tunes.py <name> <seconds> out.wav`. Copy a block (`bb4` and `cg3` are the best models), change key, tempo, instruments and melody, and add the new name to every dictionary. `T(beat)` gives the time of a beat.
4. Put every change of picture exactly on `T(beat)`. Give key moments a note of their own.
5. Pictures: `examples/pendant_reel.py` (still photos: slow pull back, outlines traced from the real piece, next picture opening out of the stone) and `examples/gem_colours_reel.py` (clips: blurred slide between stones, quick run, ring of stones). `scripts/steady_gem.py` keeps a moving stone centred. Words are made by the matching `_words.js`. Paths in the examples are placeholders.
6. Look at 16 still frames before the full render. Render in parts at the same time, then join.
7. `scripts/check.sh reel.mp4`, then look at frames from the finished file. Fix every frozen moment: give still photos a small steady move.
8. Send it to the owner and say plainly that sound was measured, not heard.

Optional soft sounds, very quiet under the tune: `node $REEL_TOOLS/lumreels/engine/audio/sfx.mjs sparkle -o sparkle.wav` (`--list` shows all).

## Checked, not to be used
Music apps (maicong/music, Nuclear, MusicFree) give no right to use songs in business posts. Bernini and swaptube need a large graphics card. The paid voice, video and posting parts of the tools stay off. explainroo's free voice has not been tested yet.

Instrument recordings: VSCO 2 Community Edition by Versilian Studios, public domain (CC0).
