# Listings load performance

[NFR1 (#22)](https://github.com/cmsc128-GitUpAndGo/Tinir/issues/22) requires the listings page to load within 3 seconds on mobile 4G. Measure navigation start to the first on-screen listing with its title and rent disclosure. Record Largest Contentful Paint (LCP) as a separate web metric. The page heading or loading state can paint before any listing is available.

## Reproduce the web check

1. Use a production-mode Expo web export and an HTTPS test backend. Seed listings with the local demo fixture or an equivalent hosted test dataset. Include at least two results pages, covers, a visible rent and a hidden rent. Record the actual listing count and page size.
2. In Chromium DevTools, emulate a Pixel 7 at 393×851 CSS pixels and apply a custom profile of 150 ms latency, 1.6 Mbit/s download and 0.75 Mbit/s upload. Record the browser version, network profile and any CPU throttling. Open a fresh browser context for cold runs and a new tab in the same context for warm runs. Record whether the warm run reused cached assets.
3. Record navigation and screenshots in the Performance panel. Read LCP and the time at which the first card shows a real title and rent disclosure. In Network, count signed cover requests (`POST /functions/v1/media` with operation `read`) from navigation through 1.6 seconds after cards appear, before scrolling. Check that a visible card with a cover loads it and that scrolling triggers a later cover request. Record the actual transfer size, response compression and cache headers.
4. Repeat several times as a guest and as a verified student. Check price visibility, pagination and a combined filter. Run the Android app separately on a representative device using the agreed listings-ready event and comparable network conditions.

## Local preview results

One guest run per condition on Chrome for Testing 159.0.8154.6 on Linux, with the Pixel 7 emulation profile above and no CPU throttle. Expo served production-mode web exports, backed by the local Supabase gateway through an HTTPS proxy. The database contained the 26 seeded demo listings with additional disposable integration fixtures during the run. The first page was capped at 20 results. Warm runs opened a new tab in the same context and still transferred the full JavaScript payload.

| Build | Browser context | Listings ready | LCP | Initial signed-cover requests |
| --- | --- | ---: | ---: | ---: |
| Eager cover requests | Fresh | 15.35 s | 0.57 s | 18 |
| Eager cover requests | Reused | 19.23 s | 0.36 s | 18 |
| Viewport-based cover requests | Fresh | 19.26 s | 0.38 s | 0 |
| Viewport-based cover requests | Reused | 20.24 s | 0.77 s | 1 |

Deferring offscreen covers reduced initial signing traffic. Listings-ready time exceeded 3 seconds in every run. The recorded LCP was the page shell. The preview transferred about 2.84 MB of uncompressed JavaScript on every navigation, which can dominate load time at this bandwidth. Hosted acceptance requires checking actual response compression and cache behavior, retesting both roles with a controlled dataset, and recording a separate Android result. Keep #22 open for that evidence.

A separate unthrottled mobile preview at 412×839 triggered one signing request before scrolling. Scrolling a card from below the viewport into view triggered three more requests as new cards entered the viewport. A filtered result triggered another request. The local Edge Function stalled during the live signing checks, so those runs verified request timing only. With the real listings response and a substituted synthetic image response, Chromium decoded the first in-view cover without scrolling. The later card had no image while offscreen and decoded its cover after scrolling into view.
