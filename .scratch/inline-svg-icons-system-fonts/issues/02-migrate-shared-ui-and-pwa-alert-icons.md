# 02: Migrate shared UI and PWA alert to SVG icon components

**What to build:** Replace all Material Symbols ligature spans in shared UI components (navigation, image uploader, model downloader) and the root PWA update alert with the new standalone SVG icon components so shared app chrome renders cleanly without icon fonts.

**Blocked by:** 01: Add SVG icon components and system font theme tokens

**Status:** done

- [x] Navigation, image uploader, model downloader, and PWA alert no longer render `.material-symbols-outlined` spans.
- [x] Icon sizing, alignment, and animations (such as rotating sync indicators) match the previous appearance.
- [x] Unit tests for the updated shared components and PWA alert pass.
