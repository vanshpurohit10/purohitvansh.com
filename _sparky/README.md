# The Sparky page

`purohitvansh.com/sparky` is built from the Claude Design canvas "Sparky website"
(https://claude.ai/artifact/UBtm3DoJZoFXhogEHHNGUw). GitHub Pages does not publish this folder.

To take in a changed design:

1. Put the canvas's `Main.dc.html` and `Standby.dc.html` in `design/` (and the picture as `beach.webp`).
2. Run `npm install` once, then `npm run build`. It rewrites `../sparky`.
3. If the build stops with "a patch matches 0 times", the design changed at a place the real page needs:
   look at `PATCHES` in `build.mjs`.

The waitlist form posts to the Cloudflare Worker `sparky-waitlist`
(source: `C:\Users\vansh\Music\Stark\sparky-waitlist-worker`), which keeps the addresses in the D1 database
`sparky-waitlist` and emails Vansh.
