# Hungarian Rain Radar

A lightweight, mobile-friendly precipitation radar viewer for Hungary.

**Live app:** https://rain-radar-hungary.netlify.app

## Why?

The official HungaroMet radar interface isn't particularly convenient to use on mobile. This project provides a simpler, mobile-friendly alternative for viewing precipitation radar data.

## Features

- **Multiple radar regions:** Nationwide, Northwest, Southwest, Northeast, Southeast and CMAX.
- **Radar animation:** Browse up to 36 radar frames, covering approximately 3 hours of data.
- **Bandwidth-efficient loading:** Initially fetches only the most recent hour of radar imagery. Older frames are loaded on demand when requested.
- **Playback controls:** Play, pause, step through frames and adjust playback speed.
- **HD radar imagery:** High-resolution 1920×1080 imagery where available.
- **Map overlays:** Settlements, districts, motorways and county boundaries.
- **Automatic updates:** Periodically checks for new radar images.
- **Responsive layout:** Designed for mobile devices, tablets and desktop screens.
- **Touch controls:** Swipe to navigate between radar frames.
- **Keyboard shortcuts:** Use the arrow keys to navigate and Space to toggle playback.
- **Dark mode:** Automatically follows the system preference.
- **Persistent settings:** Remembers your selected region, image quality, playback speed and overlays.

## Data source

Radar imagery is retrieved directly from [HungaroMet](https://met.hu/).

The application uses publicly accessible radar images and does not operate its own weather data infrastructure.

## Technology

No frameworks. No dependencies. No build tools.

- HTML
- CSS
- Vanilla JavaScript
- Browser APIs
- LocalStorage

The application consists of separate HTML, CSS and JavaScript files and runs entirely in the browser. No backend or application server is required.

## Deployment

Hosted on [Netlify](https://www.netlify.com/).

## Disclaimer

This is an unofficial hobby project and is not affiliated with or endorsed by HungaroMet.

All radar imagery and related data remain the property of their respective owners.
