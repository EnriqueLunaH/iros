# Roni playback animation

`bar-loader.json` is the original user-supplied IconScout export, moved here
without changing its bytes. It is used only by the Roni sidebar in IROS Web.

- Source: [Free Bar Loader Animation, asset 6280588](https://iconscout.com/free-lottie-animation/free-bar-loader-animation_6280588).
- Publisher credited on the asset page: **Lemon Studio**.
- Original author retained in JSON metadata: **Sean Geoffrey Caare**.
- Verified on 2026-11-16: the asset page offers **Download Lottie JSON** for free
  and links to the **Digital License**. This is not the premium watermarked MP4 offer.
- [License terms](https://iconscout.com/licenses#iconscout) permit digital website,
  app and software use, including commercial use. They restrict redistribution
  of the asset alone, as stock, in templates, or with source files. The animation
  is third-party content; the repository's MIT license does not apply to it.
- [IconScout attribution guidance](https://help.iconscout.com/how-can-i-give-attribution-to-the-assets-i-am-using)
  asks users of free assets to credit the contributor on the page or in its footer.
  The sidebar visibly credits “Bar Loader de Lemon Studio · IconScout” with a link
  to the original asset. Both publisher and embedded author are recorded here.
- SHA-256: `aba49358f00f6ef129ca74dbc602c70f7114a8a33053a29166bedd1dfcf86692`.

The JSON is deliberately ignored by Git to respect the source redistribution
restriction. For another checkout or deployment, obtain your authorized copy
from the source page and place it at `static/animations/bar-loader.json`.
Without the file, Roni still works and shows a static fallback.

The player uses a cropped SVG viewBox to omit transparent export margins.
The original four colors, keyframes, author metadata and JSON are preserved.
The light lottie-web player renders the exported keyframes without evaluating
the After Effects expressions embedded in the JSON. Playback changes do not
read, record or upload audio. The JSON and player are served by IROS itself.

The runtime is **lottie-web 5.13.0**, MIT, pinned in `package.json` and the lockfile.
Its license is preserved in `static/vendor/LOTTIE-WEB-LICENSE.txt`.
Rebuild the checked-in browser bundle with `npm ci` and `npm run build:voice`
from `iros_web` (the existing Firebase dependencies require Node >=24.12).
