# Hungarian Rain Radar

A lightweight, mobile-friendly viewer for HungaroMet's precipitation radar.

**Live app:** https://esikaeso.pages.dev

## Why?

The official HungaroMet radar page is hard to use on a phone. This app shows the same radar images with a simpler, touch-friendly interface, and it never loads more images than the official page does.

## Features

- **Six radar views:** Nationwide, Northwest, Southwest, Northeast, Southeast and CMAX (maximum reflectivity).
- **3 hours of history:** 36 frames, one every 5 minutes.
- **HD images:** 1920×1080 for the Nationwide and CMAX views.
- **Playback:** play, pause and step frame by frame at 1×, 2×, 4× or 8× speed.
- **Time bar:** tap or drag anywhere on it to jump to a frame. The dashed part is history that hasn't been downloaded yet.
- **Zoomable map:** pinch or double-tap to zoom and drag to pan; on desktop, use the mouse wheel and drag. The page itself doesn't zoom.
- **Map overlays:** settlements, districts, motorways and county boundaries.
- **Refresh status:** the refresh button shows when the view was last updated, marks when a newer frame is probably out, and turns orange when the view is over 15 minutes old.
- **Keyboard:** arrow keys step, Space plays and pauses, Home and End jump to the first and last frame while the time bar is focused.
- **Layouts:** phone, tablet and desktop; on wide screens the controls sit next to the map.
- **Dark mode:** follows the system setting.
- **Remembers your settings:** region, HD, speed and overlays.

## Light on HungaroMet's servers

The images are served by HungaroMet for free, so the app downloads as little as possible:

- The first view loads only the newest hour (12 images). Older frames are downloaded only when you go back to them.
- Each view is downloaded once per visit. Replaying, or switching regions and back, makes no new requests.
- Nothing runs in the background. New images are checked only when you tap refresh, and then only the missing ones are downloaded.

## Data source

The radar images come from [HungaroMet](https://met.hu/idojaras/aktualis_idojaras/radar/). Your browser loads them directly from met.hu; this site doesn't store, copy or proxy them.

## Technology

No frameworks, dependencies or build step: plain HTML, CSS and JavaScript (ES modules). Settings are kept in `localStorage`.

```
index.html
style.css
assets/favicon.svg
js/
  main.js          wires everything together
  config.js        regions, overlays, speeds and timings
  frame-store.js   downloads and keeps the frames of one view
  player.js        playback
  timeline.js      the time bar
  zoom.js          map zoom and pan
  ui/              small render functions for the controls
```

## Run locally

Browsers don't load ES modules from `file://`, so opening `index.html` directly shows nothing. Serve the folder instead:

```
python3 -m http.server
```

Then open http://localhost:8000.

## Deployment

Hosted on [Cloudflare Pages](https://pages.cloudflare.com/) as a static site. There's no build step; the folder is deployed as is.

## Credits

Favicon: a CC0 (public domain) icon from [SVG Repo](https://www.svgrepo.com/).

## Disclaimer

This is an unofficial hobby project and is not affiliated with or endorsed by HungaroMet. The radar images are the property of HungaroMet Nonprofit Zrt.
