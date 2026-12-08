# Architecture

elonmu.sh is an Express 4 app with server-rendered EJS views and no frontend
bundler. Bun runs the TypeScript directly.

## App

- `src/index.ts` starts the server and warms the jet and Starlink caches
  through `warmUpCaches()` (`src/warm-up.ts`), passing it `process.env`. It
  skips the Starlink warm-up when `SKIP_STARLINK_WARM_UP` is `1`, which
  `bun run dev` sets. `tests/index.test.ts` tests it and the two scripts.
  `src/warm-up.ts` warms both caches through one `warmUp(label, query)`.
  When a warm-up fails, it logs `<label>: warm-up failed, will retry on the
  first request` instead of throwing. `tests/warm-up.test.ts` tests it.
  `src/app.ts` exports `createApp({ jet, hype, doge, news, starlink,
  services, umamiWebsiteId })`, so tests can inject fakes and start the app
  on a random port with `startTestServer` (`tests/helpers.ts`). Only
  `src/index.ts` reads `UMAMI_WEBSITE_ID`. It passes the value to
  `createApp` as `umamiWebsiteId` and treats an empty string as unset.
- Any module a test leaves out is the real one. A test that follows nav links
  or card links must pass a fake for every page it reaches.
  `tests/setup/network-guard.ts`, preloaded from `bunfig.toml`, catches a
  missing fake. It blocks `fetch`, `node:net` and `node:tls` connects (axios's
  http adapter goes through them), `WebSocket`, `node:dns` and `Bun.connect` to
  any host that is not loopback, and records each attempt. The routes turn
  the resulting error into a 200, so a throw alone would fail nothing: a
  global `afterEach` fails the test that made the attempt, and a global
  `afterAll` fails the run for attempts after the last test. An attempt from
  an earlier file's `afterAll` or late callback fails the next test and names
  that file. ESLint bans `Bun.fetch`, which is read-only. `dns.Resolver`
  instances are not guarded.
  `tests/network-guard.test.ts` tests the guard. A second preload,
  `tests/setup/env.ts`, sets `NEWS_API_KEY` to a fake key, so no test reads
  the key in `.env` and the real news module that `createApp()` builds does
  not log the missing-key warning.
- Each module in `src/routes/` exports `register(app, ...)`. When an upstream
  (NewsAPI, Bluesky, Wikimedia, CoinGecko, CelesTrak) fails, the route
  returns **200 with `{ error }`** through `upstreamFailure()`. Only our own
  bugs return 500. The README documents this contract.
- `src/catalog.ts` (`SERVICES`) lists the public tools. Each entry has a page
  (`href`) and an endpoint (`api`); its id is also its block's anchor on
  `/docs`. The nav, the home page's service cards, and the endpoint links on
  `/docs` and each service page are rendered from it. The nav's Docs link is
  hard-coded after the services, because `/docs` is not a service.
- The topbar (`partials/topbar.ejs`) carries the GitHub "fork me" ribbon on
  every page: pure CSS, sized by the `--ribbon` `clamp()` token. Only the
  band takes clicks. The nav has `padding-inline-end` derived from
  `--ribbon` so no link runs under the band. The brand shows its icon and
  name at every width and never shrinks (`flex-shrink: 0`).
- The topbar has one `<nav>`, and it is also a `popover` opened by the Menu
  button (`popovertarget`), so the menu needs no script. From 520 px up the
  button is hidden and the nav renders inline. Below 520 px (32.49rem) the
  links collapse into a full-width panel under the topbar, one 44 px row per
  link, so a new service just adds a row. The browser closes the panel on
  Esc, on a tap outside, on the button and on navigation. The button keeps
  more room from the band than the links do, because its taller box starts
  higher, where the band reaches further left. The collapse sits inside
  `@supports selector(:popover-open)`, so a browser without popovers keeps
  the links inline. At 520 px the six inline links already fill the bar, so
  a seventh link needs that breakpoint moved up.
- Static files are served with a one-year cache. Templates link them through
  `asset('static/...')`, which appends a hash of the file's contents.
- `src/middleware/security-headers.ts` sets a strict CSP (`script-src 'self'`,
  no inline scripts or styles). The vendored globe.gl injects `<style>` tags
  at runtime, which are allowed by sha256 hash. Upgrading globe.gl means
  recomputing those hashes. `securityHeaders(umamiWebsiteId)` builds the
  headers once per app. With an ID, it adds `https://cloud.umami.is` to
  `script-src` and `https://gateway.umami.is` to `connect-src`.
  `src/views/partials/head-assets.ejs` also loads Umami's `script.js`, with
  `async`, on every page. Without an ID, the CSP has no Umami origins and no
  page loads the script.
- `bun run typecheck` checks the browser JS in `src/public/static/js/`
  against its JSDoc types (`checkJs`), with one `tsconfig.json` for the
  whole program. Its `lib` includes `DOM` and `DOM.Iterable`, so server code
  that names `document` or `window` is not a type error; it fails at
  runtime. The vendored globe.gl is excluded and has no types, so `jet.js`
  and `starlink.js` each declare a `GlobeView` typedef with only the methods
  they call, and a misspelt globe.gl method fails the typecheck. Biome's
  `noExplicitAny` sees TypeScript but not JSDoc, so `tests/no-any.test.ts`
  fails on an `any` type in either form, including JSDoc's `{*}` and `{?}`,
  under `src/`, `tests/`, `scripts/` and `.claude/hooks/`. It reads one line
  at a time. On code lines it skips strings and `//` comments; JSDoc lines
  (starting with `/**` or `*`) are matched as written. Two things get past
  it: a type split across lines, such as `Map<string,` followed by `any>`,
  and an inline JSDoc cast on a code line that comes after a stray quote
  (one inside a regex literal, for example), because that quote pairs with
  a later one and the cast is skipped as part of a string.

## Shared ports and cache

These began in `src/jet/` and moved out when the hype meter became the second
module that needed them (spec Decision 5). There was no copy per module and
no re-export shim. The jet cache's tests passed with only their imports
changed, which shows the move kept its behaviour.
- `src/ports.ts` defines the ports every module uses: `Clock`, `HttpGet` and
  `Logger`. `src/system.ts` holds the one real `Clock` (`systemClock`) and
  `Logger` (`consoleLogger`, which starts each warning with `⚠️ `). Only
  composition roots import that file. The five module roots
  (`src/jet/index.ts`, `src/hype/index.ts`, `src/doge/index.ts`,
  `src/news/index.ts`, `src/starlink/index.ts`) use the clock and logger as
  defaults that tests override, and `src/warm-up.ts` imports the logger.
  Each module root builds its own `HttpGet`.
- `src/http-config.ts` defines `HttpConfig`, the axios request config each
  composition root passes, and `GetJson`, the shape of the `get` it accepts
  (`axios.get` by default). Only composition roots and their tests import
  it; core code sees `HttpGet`. `maxRedirects` is typed as `0`, so no module
  can follow redirects without changing the shared type. `maxContentLength`
  and `headers` are optional, because jet and news set no size cap and jet
  sends no headers.
- `src/cache/cached-value.ts` is a keyed TTL cache, `CachedValue<T>`. It
  shares one in-flight load between concurrent callers. When a load fails it
  serves the last good value and logs the `stale` message, or logs the
  `empty` message and throws if there is nothing to serve. Callers pass in
  both messages. Either warning also logs the error's message and, if the
  error has a cause, the cause's message. It never logs the cause itself,
  because an axios cause holds the request headers, API key included. By
  default a value is only served stale for its own key; `staleAcrossKeys`
  lets a new key fall back to the previous key's value.
  Jet leaves it off, so last year's flights are never served for a new year.
  Hype turns it on, because its key is a day that changes at midnight UTC.
  `retryAfterMs` is opt-in: after a failed load, no new load starts for that
  long, whatever the key, and callers get the fallback (or the same error)
  without a new warning. Jet leaves it unset, so every miss while Bluesky is
  down tries again. Hype, DOGE and news set it to a minute. It can also be
  a function of the failed load's error, so the wait can depend on how the
  upstream failed: Starlink waits 2 hours after a refusal and a minute
  after anything else.
- `tests/fakes.ts` provides `FakeClock`, `FakeLogger` and `fakeHttpGet`.

## News roulette (`src/news/`)

One random news article about Elon Musk from NewsAPI, as a page (`/news`)
and as JSON (`/api/news`). Same layout as the other modules: `ports.ts`
defines `ArticleSource` and `NewsQuery`, and `createNewsModule()` in
`index.ts` is the only place that wires axios, `NEWS_API_KEY`, the clock and
`Math.random`:

```
NewsApiArticleSource → CachedArticleSource (15 min TTL, one key, 1 min retry) → NewsService → NewsQuery
```

- `createNewsModule()` gives axios a 10 s timeout and no redirects, and
  sends the key in the `X-Api-Key` header, so it never appears in a URL. It
  turns an `AxiosError` into a `NewsUpstreamError` whose `failure` is
  `error-response` (a 3xx counts as one), `no-response` or `not-sent`, so
  nothing past the composition root sees axios. When it is created with an
  empty key it logs one warning that `NEWS_API_KEY` is not set, because
  NewsAPI would refuse every request. `src/routes/news.ts` maps
  each failure to its error body through a lookup table. `/api/news`
  answers with a 200 when NewsAPI caused the failure, which is every failure
  except `not-sent`. It answers with a 500 for `not-sent` and for any error
  that is not a `NewsUpstreamError`.
- `sources/newsapi/parse.ts` turns NewsAPI's `articles` into `Article`s
  (`source`, `title`, `description`, `url`, `urlImage`, `publishDate`).
  NewsAPI field names (`urlToImage`, `publishedAt`, `source.name`) stay in
  the adapter. An article missing a required string is skipped. If the body
  has no usable article, `parseArticles` throws a `NewsUpstreamError` whose
  `failure` is `bad-response`. The error's `cause` gives the reason, either
  "no articles in the body" or "none of N articles can be shown". Because it
  throws, `CachedArticleSource` never caches an empty page. With no cached
  page to fall back on, `/api/news` sends the same 200 error body as when
  NewsAPI returns an error status.
- `CachedArticleSource` caches NewsAPI's latest page. `NewsService` picks
  one article per request with an injected `Math.random`, so responses vary
  while NewsAPI is called at most once per 15 minutes when healthy and once
  a minute while it fails.
- Every `ArticleSource` must satisfy the contract in `ports.ts`.
  `tests/news/article-source.contract.ts` (`describeArticleSource`) runs it
  on the NewsAPI source (through `fakeHttpGet`), on `InMemoryArticleSource`
  and on `CachedArticleSource`. Tests pass `createApp({ news })` a fake;
  none spies on axios.
- `format.ts` builds the `/news` page model. The image and the article link
  are kept only if they are `https:` URLs. `/news` renders the article on
  the server with no script, sends `Cache-Control: no-store`, and shows an
  unavailable note with a 200 when NewsAPI fails. Its rules live in
  `news.css` (`.news*`).

## API docs (`/docs`)

`src/routes/docs.ts` renders `src/views/docs.ejs`: one block per endpoint, in
catalog order, then `#errors` with the status rules and a cache table.
- The example responses live in `src/docs/examples.ts`, typed against each
  module's domain types, so a renamed field fails the typecheck.
  `tests/docs.test.ts` also compares every documented key path with a real
  response from the fakes. Long arrays are trimmed in the examples, and
  the page says so.
- The examples are tokenized on the server by `tokenize` from
  `src/public/static/js/console.js` and printed through
  `partials/json.ejs` with `<%= %>`. That is the same one-module-for-both
  pattern as `doge.js`, so `console.js` must not touch the DOM at module
  top level; its only top-level browser call is `start()`, behind
  `typeof document !== 'undefined'`.
- `console.js` is the only script on `/docs`. It holds `tokenize`, `trim`
  (arrays to their first 3 items plus `… N more`), and two starters with
  injected dependencies:
  - `startSend` fetches the block's `data-api` (from `SERVICES`, through
    `partials/docs-response.ejs`), swaps the static example for the
    trimmed live response, and shows "Full response ↗". Before each render
    it sets the `<pre>`'s `minHeight` to the tallest height it has had, so
    a short `{ error }` body doesn't shrink the box.
  - `startCopy` copies the static example, or after Send the full live
    response (`JSON.stringify(body, null, 2)`, kept on the `<pre>` as
    `data-full-response`), never the trimmed preview.
- `tests/docs-copy.test.ts` tests both starters with `EventTarget` fakes.
  Send and Copy are rendered `hidden` and shown by the script, so without
  JS the static examples stand alone. `tests/docs.test.ts` holds
  `console.js` to 7 KB.
- `/docs`-only rules (`.doc*`, `.code*`, `.fields`, `.illus`, `.tok-*`) live
  in `docs.css`, which the home page never loads.

## Home page

Hero, services, jet teaser, testimonials, footer. It loads `main.js` (the
scroll reveal), `hero.js` and `legacy-anchors.js`, and never `console.js`,
`docs.css`, globe.gl or `jet.js`.
- Each service card is an `<article>`. The name links to the service page,
  and that link is stretched over the card with `::after`. The footer row is
  a second link, to the service's `/docs` block, sitting above the stretched
  link.
- The API reference used to live on the home page. Fragments never reach
  the server, so `legacy-anchors.js` exports a pure `docsTarget(hash)` and
  sends `/#get-api` to `/docs#news-api` and `/#errors` to `/docs#errors`
  with `location.replace()`, so Back skips the dead URL. It is a file, not
  an inline script, so the CSP is unchanged.

## Jet tracker (`src/jet/`)

The tracker uses ports and adapters. `ports.ts` defines `FlightSource`,
`PlaceResolver` and `JetQuery`. `createJetModule()` in `index.ts` is the only
place that wires real adapters:

```
BlueskyFlightSource → CachedFlightSource (5 min TTL, serves stale on error) → JetService → JetQuery
```

- `createJetModule()` gives axios a 10 s timeout and no redirects, so a 3xx
  from Bluesky is an upstream failure like any other.
- `sources/bluesky/` reads @elonjet.net's posts. `feed-client` pages through
  the feed, `parse` turns posts into events, and `pair` joins each takeoff to
  its landing to make a flight. Fuel replies add the cost and CO₂.
- Place names resolve against a static gazetteer, `places/places.json`, so
  nothing is geocoded at request time. When the server logs
  "jet: unknown place", run `scripts/geocode-places.ts` to add the missing
  places.
- `CachedFlightSource` keeps a `CachedValue` keyed by the start of the year,
  without `staleAcrossKeys`, so last year's flights are never served for a new
  year.
- `BlueskyFlightSource` stamps its result with `readAt` from the clock.
  `CachedFlightSource` caches the whole result, stamp included, so
  `updatedAt` is when the source last read Bluesky, even on a cache hit or a
  stale serve. `JetService` takes the year from the clock, not from `readAt`.
- Every `FlightSource` must satisfy the contract documented in `ports.ts`.
  `tests/jet/flight-source.contract.ts` (`describeFlightSource`) enforces it
  for each source. `tests/jet/fakes.ts` provides `InMemoryFlightSource`, the
  `flight()` builder and `sampleJet()`.
- `format.ts` builds the `/jet` page model. `teaser.ts` and `projection.ts`
  build the home page's globe teaser, an SVG the server draws. The teaser's
  Earth image (`teaser-earth.webp`) is pre-rendered by
  `scripts/render-teaser-earth.ts` from the same `TEASER_VIEW` and
  `TEASER_SIZE`. A test checks that they match.
- On the client, `src/public/static/js/jet.js` is a vanilla ES module with
  JSDoc types, which tsc checks. It is unit-tested in
  `tests/jet/scene.test.ts`. It calls `loadGlobe` from `globe.js`, a module
  it shares with `starlink.js`. Once the Earth image in the pane has decoded,
  `loadGlobe` lazy-loads the vendored globe.gl. At the same time it runs the
  `/api/jet/flights` fetch that `jet.js` passes it. When WebGL is unavailable
  or globe.gl loads without defining `Globe`, it shows the page's fallback
  note instead. If globe.gl fails to load, or the fetch or its JSON parse
  fails, it shows neither the globe nor the note. `autoRotate` in the same
  module sets up the globe's controls.
- `tests/jet/budgets.test.ts` caps the size of the vendored script and the
  globe images.

## Hype meter (`src/hype/`)

Daily views of the English Wikipedia article "Elon Musk", from Wikimedia's
pageview API. Same layout as the jet tracker: `ports.ts` defines
`PageviewSource` and `HypeQuery`, and `createHypeModule()` in `index.ts` is
the only place that wires real adapters:

```
WikimediaPageviewSource → CachedPageviewSource (4 h TTL, stale across keys, 1 min retry) → HypeService → HypeQuery
```

- `createHypeModule()` builds its own `HttpGet` from `axios.get` with a 10 s
  timeout, a 1 MB response cap, no redirects, and the `User-Agent`
  Wikimedia's API policy asks for
  (`elonmu.sh/<version> (https://github.com/nickatnight/elonmu.sh)`). A 404
  for the range is an upstream failure like any other.
- `sources/wikimedia/parse.ts` turns the API's `items` into `DayViews`
  (`{ date: 'YYYY-MM-DD', views }`), ascending and de-duplicated. Days
  Wikimedia leaves out stay missing; nothing is zero-filled. A view count
  that is not a non-negative safe integer rejects the whole response. No
  Wikimedia field reaches `domain.ts` or the JSON.
- `CachedPageviewSource` keys its `CachedValue` by the window's last day,
  which changes at midnight UTC. `staleAcrossKeys` is on, so if Wikimedia
  fails just after midnight, yesterday's series is served instead of an
  error. After a failure it waits a minute (`retryAfterMs`) before asking
  Wikimedia again, so a client looping on `/hype` during an outage makes
  one upstream call a minute.
- `WikimediaPageviewSource` stamps its result with `readAt` from the clock.
  `CachedPageviewSource` caches the whole result, stamp included, so
  `updatedAt` is when the source last read Wikimedia, even on a cache hit or
  a stale serve.
- `HypeService` asks for the 365 days ending yesterday (UTC) and computes the
  stats (total, median, peak) and the top 5 spikes, each at least 7 days from
  any bigger one. The median is rounded to whole views, and `timesMedian` is
  measured against that rounded value. `from` and `to` come from the days
  actually returned.
- Every `PageviewSource` must satisfy the contract documented in `ports.ts`.
  `tests/hype/pageview-source.contract.ts` (`describePageviewSource`) enforces
  it for each source, the Wikimedia one through `fakeHttpGet` and the real
  capture in `tests/fixtures/wikimedia-pageviews.json`.
- `chart.ts` is a pure function from the series to seismograph geometry for a
  wide (720) and a narrow (360) frame: a log₂ scale of views over the median
  from ½× to the next power of two at or above the peak (at least 4×), one
  path per colour for the needles, month ticks and spike labels.
  `format.ts` builds the `/hype` page model from it, like jet's `format.ts`.
- Spike labels are placed highest spike first. A label that would overlap an
  earlier label, or cover another spike's dot, moves up and gets a leader
  line down to its own dot. The overlap maths assumes the chart's
  `fontSize`. The view prints that value as the SVG's `font-size` attribute,
  so `hype.css` must not set a `font-size` on chart text; a page test checks
  this.
- `/hype` is server-rendered inline SVG with no client JS. The SVG uses
  presentation attributes and classes, never `style=""`, so the CSP is
  unchanged. Its rules live in `hype.css` (`.hype*`), which the home page
  never loads; `tests/hype/page.test.ts` enforces that and a 60 KB HTML
  budget.
- Below 48rem the page swaps to the narrow chart and stacks the stats. The
  spike rows (date, views, multiplier) share columns through `subgrid`, and
  only stack below 30rem. A page test checks which rules sit in each media
  query. The stats row and the spike list share a 50rem cap; the chart
  keeps the page's full width.

## DOGE since SNL (`src/doge/`)

Dogecoin's live USD price from CoinGecko against a fixed price for the minute
SNL went on air, 8 May 2021. Same layout as the hype meter: `ports.ts` defines
`PriceSource` and `DogeQuery`, and `createDogeModule()` in `index.ts` is the
only place that wires real adapters:

```
CoinGeckoPriceSource → CachedPriceSource (5 min TTL, one key, 1 min retry) → DogeService → DogeQuery
```

- `createDogeModule()` builds its own `HttpGet` from `axios.get` with a 10 s
  timeout, a 64 KB response cap, no redirects, and the same `User-Agent` as
  the hype meter. CoinGecko's `/simple/price` needs no key, so there is no
  env var. Tests pass in `get`, `clock` and `logger`.
- `sources/coingecko/parse.ts` reads `dogecoin.usd` and
  `dogecoin.last_updated_at`. It rejects the whole response unless `usd` is a
  finite number above zero and `last_updated_at` is a positive safe integer
  of Unix seconds that makes a valid date. It returns a `PriceQuote`
  (`{ at, usd }`). No CoinGecko field reaches `domain.ts` or the JSON.
- The SNL price is a constant, `SNL_SHOWTIME` in `snl.ts`, because CoinGecko's
  public history stops at 365 days. It is the open of Binance's DOGE/USDT
  1-minute candle at 03:30 UTC on 9 May 2021 (11:30 pm EDT on the 8th), and
  its `source.url` returns that candle. Every number on the page and in the
  API is measured against it.
- `CachedPriceSource` keeps a `CachedValue` under one fixed key, with a
  5-minute TTL and `retryAfterMs` of a minute. A failure after one good load
  serves the last good price. While CoinGecko is healthy that is at most 12
  calls an hour per process. During an outage it is one call a minute.
- `DogeService` fetches the price once per comparison and takes the ratio
  now ÷ SNL. `changePercent` is rounded to one decimal and
  `thousandDollarsNow` to cents, both from the unrounded ratio.
  `src/routes/doge.ts` serves `/api/doge` with `public, max-age=300`, or
  `200 { error }` with `no-store` through `upstreamFailure()`. `/doge` renders
  its unavailable state, also with `no-store`.
- Every `PriceSource` must satisfy the contract documented in `ports.ts`.
  `tests/doge/price-source.contract.ts` (`describePriceSource`) runs it on the
  CoinGecko source (through `fakeHttpGet` and the real capture in
  `tests/fixtures/coingecko-simple-price.json`), on `InMemoryPriceSource` and
  on `CachedPriceSource`.
- `format.ts` builds the `/doge` page model:
  - the change, with a U+2212 minus for display and words for screen
    readers ("Down 88.2%")
  - the SNL time in Eastern time ("11:30 pm ET") and the live time on a
    24-hour UTC clock
  - prices to four decimals
  - the default holding, the DOGE that $1,000 bought at showtime

### One formulas module for the server and the browser

The slider's maths (`amountAt`, `positionOf`, `parseAmount`, `holding`) lives
in `src/public/static/js/doge.js`. `format.ts` imports `holding` and
`positionOf` from that file on the server. The no-JS default and the numbers
the script shows then come from the same code, and a page test checks that
they match. Two copies would have needed a test to keep them in step.

The cost: the server imports `doge.js`, so the file must not touch the DOM or
any other browser global at module top level. Its only top-level browser call
is `start()`, behind `typeof document !== 'undefined'`. Module-level
`Intl.NumberFormat` instances are fine on both sides.

### Client and page

- `doge.js` is a vanilla ES module with JSDoc types.
  - `startHeldControl({ held, field, range, outputs })` holds the DOM wiring.
    `tests/doge/held-control.test.ts` tests it with `EventTarget` fakes, as
    `tests/hero.test.ts` does for `hero.js`.
  - `start()` only looks the elements up, and has no test of its own.
  - The script reads both prices from `data-` attributes and never fetches.
  - It writes with `replaceChildren`, never `innerHTML`.
  - The control is rendered `hidden` and the script reveals it.
- The pair figures size to their cell with `clamp(0.875rem, 12.5cqi, 1.5rem)`,
  so the slider's largest value (`$6,734,300.00` at 10M DOGE) fits on one line
  from 320 px.
  - For typed amounts too long to fit, the script adds `<wbr>` after each
    comma. It does this only in elements marked `data-wrap="commas"`, which
    are the two pair figures.
  - The sentence's figures get none, because Chrome honours `<wbr>` even
    inside `white-space: nowrap`.
  - The then/now lines are built from `.doge__unit` spans with
    `white-space: nowrap`, so they break only after " · " or ", ". At
    22.5rem (360 px) and below, only the dates show.
- `@media (scripting: enabled)` keeps the hidden control's box but makes it
  invisible, so revealing it shifts nothing below. Without scripting the
  control is `display: none`.
  - Trade-off: if scripting is on but `doge.js` never runs (a failed
    download, a blocked script), an empty gap of the control's height
    (about 141 px on a phone) stays above the then/now pair.
- `/doge`-only rules live in `doge.css` (`.doge*`). The home page loads
  neither `doge.css` nor `doge.js`, and `doge.js` is only emitted in the
  loaded state. `tests/doge/page.test.ts` enforces this and two budgets:
  20 KB of HTML and 4 KB for `doge.js`.
  - `doge.js` is 3,719 bytes, which leaves about 377 bytes. Trim the
    script rather than raise the budget; CONSTRAINTS.md does not allow
    raising a budget to make a change pass.

## Starlink globe (`src/starlink/`)

Every Starlink satellite in orbit, moving on a 3D globe, with this year's
re-entries listed as obituaries. Same layout as DOGE: `ports.ts` defines
`OrbitSource`, `ReentrySource` and `StarlinkQuery`, and
`createStarlinkModule()` in `index.ts` is the only place that wires axios, the
clock and the logger:

```
CelesTrakOrbitSource   → CachedOrbitSource   (6 h TTL, one key, 1 min or 2 h retry) ┐
CelesTrakReentrySource → CachedReentrySource (12 h TTL, one key, 1 min or 2 h retry) ┴→ StarlinkService → StarlinkQuery
```

- `createStarlinkModule()` gives axios a 10 s timeout, a 16 MB response cap,
  no redirects and the shared `User-Agent`. The GP group is 4.7 MB and the
  catalogue 4.3 MB. CelesTrak asks clients not to fetch a group more than
  once every 2 hours and blocks heavy users, so the TTLs are 6 and 12 hours.
  A repeat download inside CelesTrak's window can come back as a 403.
- `createStarlinkModule()` turns an axios error with a 403 or 429 response
  into `UpstreamRefusedError` (`ports.ts`), as the news module classifies
  its errors, so no axios type gets past `index.ts`. `retry-delay.ts` gives
  both cached sources their `retryAfterMs`: 2 hours after a refusal, which
  waits out CelesTrak's window, and a minute after any other failure
  (a 500, a timeout, a body with nothing usable). Stale data is served
  while they wait, and a cold cache fails fast with the same error. Each
  failure picks its own wait, so a timeout after a refusal waits a minute.
  CelesTrak's `Retry-After` header is not read; no captured 403 shows
  whether it sends one.
- `src/index.ts` warms both caches at start, through the shared `warmUp`
  in `src/warm-up.ts`. `bun run dev` sets
  `SKIP_STARLINK_WARM_UP=1`, so a restart after a save makes no CelesTrak
  request; the first `/starlink` or `/api/starlink` request after a restart
  still downloads both catalogues, because the cache lives in the process.
  The 2-hour wait lives there too, so a restart or a crash forgets it, and
  each start inside a refusal makes one request per catalogue.
  If CelesTrak refuses the GP group at start, `/starlink` shows the
  re-entries without dots until the first request after the 2-hour wait.
- `sources/celestrak/parse-gp.ts` reads the Starlink GP group (OMM JSON).
  `EPOCH` has no zone suffix and is UTC; it is rounded to the millisecond.
  `MEAN_MOTION_DOT` is kept as CelesTrak gives it, half the rate of change of
  mean motion in rev/day², and becomes `meanMotionDot`.
  `parse-satcat.ts` reads the satellite catalogue. An empty `DECAY_DATE` means
  the satellite is still in orbit, so it is left out; a record without a valid
  `LAUNCH_DATE` is skipped. Both parsers skip a record with a missing field or
  a non-finite number, keep the first of a repeated id, and throw when nothing
  usable is left, so an empty list is never cached. No CelesTrak field name
  reaches `domain.ts` or the JSON.
- Each source stamps its result with `readAt` from the clock. The caches keep
  that stamp when they serve stale data, so `updatedAt` (the older of the two)
  says how old the data really is.
- `StarlinkService` asks both caches with `Promise.allSettled`. If one fails,
  its half of the snapshot is `null` and the route sends `no-store`. If both
  fail, it throws and `/api/starlink` answers `200 { error }`. The re-entry
  count is the decay dates in the clock's UTC year, so it rolls over at
  midnight UTC on 1 January from the cached catalogue. `recent` is that
  year's latest 12, newest first, ties by ascending id. The count includes the
  catalogue's two `STARLINK-34343 DEB` debris records.
- The cached sources return the same objects until they reload, so the service
  keeps its last snapshot and returns it while both loads and the UTC year are
  unchanged. The route keeps each snapshot's JSON string in a `WeakMap`. Per
  `/api/starlink` request that leaves the gzip (about 14 ms of the 16 ms
  median on the full catalogue) and Express's ETag hash.
- The service rounds elements to 5 decimals (`meanMotion`), 6
  (`meanMotionDot`), 4 (`eccentricity`) and 2 (angles). Unrounded, the
  2026-10-30 catalogue gzips to 469 KB; rounded, to 321 KB, under the 340 KB
  budget in `tests/starlink/budgets.test.ts`. Measured over all 11,130
  satellites at read time, the rounding moves a satellite by 0.55 km at the
  median, 1.52 km at p99 and 2.08 km at most, growing slowly with epoch age
  (2.36 km a day later). That is under a pixel on the globe. The budget test
  builds 11,130 satellites from the fixture with the capture's clustering
  (46% of epochs on 16 SpaceX epochs, one mean motion per shell, planes
  shared within a launch), which gzips to 327.6 KB, a little above the real
  321 KB.
- `format.ts` builds the `/starlink` page model: the in-orbit count, the
  obituary heading and, per re-entry, the launch year, the re-entry day and
  the lifespan in whole years and months (days under a month).
- Every source must satisfy its contract in `ports.ts`.
  `tests/starlink/orbit-source.contract.ts` and `reentry-source.contract.ts`
  run on the CelesTrak sources (through `fakeHttpGet` and the trimmed real
  captures in `tests/fixtures/celestrak-starlink-*.json`), the in-memory
  sources and the cached sources.
- `bun test` runs in UTC, where local time and UTC agree, so a test that
  only checks UTC handling can't fail. The New Year, epoch and obituary-date
  tests run inside `inTimeZone()` (`tests/fakes.ts`) under Los Angeles or
  Kiritimati time. The helper saves the zone in effect and always assigns it
  back, so later tests stay in UTC (`tests/fakes.test.ts`). The obituary
  formatter is built when `format.ts` loads, so its test re-imports the
  module fresh (`?los-angeles`) inside the zone.

### Decisions

These were settled at the spec's Gate 1, or at Gate 2 where marked, and are
recorded here as reasons, so they aren't re-decided by accident.
- The propagator is our own Kepler + J2 code in `orbits.js` (spec Decision
  1), not a vendored satellite.js (real SGP4). It adds no dependency and
  stays within 50 km of SGP4 for operational satellites; the cost is the
  missing short-period terms (up to 17 km) and more error for satellites
  that are deorbiting. The API carries `meanMotionDot` for the drag term.
- Re-entries come from CelesTrak's satellite catalogue (spec Decision 2), not
  McDowell's GCAT: GCAT is a 19 MB TSV of every catalogued object, and his
  per-satellite Starlink index had not been updated since August.
- The globe is its own page, `/starlink` (spec Decision 3), not a layer on
  `/jet`, whose panel is a flight list.
- The API serves objects with names (spec Decision 6), not positional rows,
  to match the other endpoints. The spec measured 313 KB gzipped for named
  objects against 244 KB for positional rows, before `meanMotionDot` was
  added; with it, the 340 KB budget is what forced the element rounding
  above.
- After a CelesTrak 403 or 429 the caches wait 2 hours before asking again,
  and `bun run dev` skips the Starlink warm-up (Gate 2 rework decision). For
  refusals this replaces the spec's 1-minute retry after every failure
  (acceptance criterion 4). A security review found that retry could get
  the server's IP blocked, because CelesTrak refuses repeat downloads inside
  its 2-hour window and blocks clients that keep asking. Other failures
  keep the 1-minute retry: a timeout or a 500 says nothing about the
  window. Ruled out: exponential back-off (more state, and CelesTrak
  documents a fixed window), honouring `Retry-After` (no captured refusal
  shows whether CelesTrak sends it), and keeping the wait on disk (one
  process, and a restart costs at most one request per catalogue). The skip
  is an explicit variable set by the `dev` script, not a guess at whether
  `--watch` is on, so a test can pin it.
- `/jet` and `/starlink` load their globe through one shared module,
  `globe.js` (issue #87, Gate 1). That costs each globe page one more
  request. Because `asset()` can't hash a relative import, the browser
  revalidates `globe.js` on every visit, as it does `orbits.js`. Two options
  were ruled out. An import map or a bundler could hash it, but that is more
  machinery than one small module needs. Sharing only the four helpers
  (`hasWebGL`, `showFallback`, `afterStillDecodes`, `loadScript`) and
  `autoRotate` would remove about 50 duplicated lines, by the spec's
  estimate. Sharing the start-up sequence as well removes about 70. Because
  the start-up sequence is shared, `jet.js` also preloads its globe texture
  with `new Image()`, as `starlink.js` did before. Each page passes
  `loadGlobe` a `request` function instead of a URL. That keeps the page's
  one `fetch` call in the page script, where the test that checks
  `starlink.js` fetches only its own API can find it.

### The propagator (`orbits.js`)

`src/public/static/js/orbits.js` moves the dots in the browser, and the tests
import it on the server, like `doge.js`. It must not touch the DOM at module
top level. `positionAt(sat, date)` returns `{ lat, lng, altKm }`:
- It recovers the Brouwer mean motion and semi-major axis from CelesTrak's
  Kozai mean motion, as SGP4 does (WGS72 constants).
- It adds the J2 secular drift of the node, the argument of perigee and the
  mean anomaly, and the drag term `M = M0 + n·t + meanMotionDot·t²` (rev and
  days). `tests/starlink/orbits.test.ts` shows the unit: 0.01 puts a
  satellite 3.6° ahead after one day.
- It solves Kepler's equation and rotates into Earth-fixed coordinates with
  GMST (IAU 1982), on a sphere of radius `EARTH_RADIUS_KM`.
- It leaves out SGP4's short-period terms. Against
  `tests/fixtures/sgp4-reference.json` (skyfield 1.55 / sgp4 2.27, 5
  satellites at +0, +6 and +24 h; the file holds the script that made it), the
  worst error is 17.0 km. The error is already there at epoch and does not grow
  over the day, which fits those periodic terms rather than a rate error. The
  test allows 50 km. At the default zoom in a 1280×800 window the Earth is
  about 395 px across, so a pixel is about 32 km.
- Per-satellite constants are cached in a `WeakMap` keyed by the satellite
  object. 11,130 positions take about 3 ms in Bun.

### Client and page

- `/starlink` renders on the server: the still Earth with the count over it,
  then the obituaries, then the CelesTrak credit. Without JS or WebGL the page
  is complete except for the dots.
- The still is the jet teaser render (orthographic, centred on
  `TEASER_VIEW`). The live globe opens on the same view (`HOME_VIEW` in
  `starlink.js`) with no intro animation, and `starlink.css` sizes the still
  to the live Earth's diameter: 62.01% of the pane's height, from globe.gl's
  50° camera at 3.6 Earth radii. The still is absolutely positioned because a
  percentage height on a grid item's image resolves to `auto`. A page test
  ties the percentage to `HOME_VIEW`'s altitude and its centre to
  `TEASER_VIEW`, so the hand-off doesn't jump.
- `starlink.js` is only emitted when the orbits loaded. `starlink.js` calls
  `loadGlobe` from `globe.js`. Once the still Earth has decoded, `loadGlobe`
  fetches `/api/starlink` and the vendored globe.gl together. It waits for
  the still instead of the window's `load` event. `load` doesn't fire until
  every async script has loaded, so a script whose server never responds,
  such as Umami's on a hung connection, delays it forever (#97). It also
  starts the chosen texture's download with `new Image()`, so three.js later
  finds the texture in the cache. `jet.js` loads its globe the same way.
  `starlink.js` then draws all satellites as one `particlesData` set (one
  `THREE.Points`). It reuses one array of particles, so globe.gl updates the
  same object instead of creating a new one.
- `starlink.js` imports `orbits.js`, and both `starlink.js` and `jet.js`
  import `globe.js`. These imports use relative URLs, which `asset()` can't
  hash. `src/app.ts` serves `orbits.js` and `globe.js` with
  `Cache-Control: no-cache` (a 304 on repeat visits), and a page test checks
  every relative import under `static/js`.
- At that zoom a satellite at 7.6 km/s moves about 0.24 px a second, so
  positions advance once a second. Each second's update is spread over four
  frames, a quarter of the fleet every 250 ms. In Chrome a full 11k update
  took 10-14 ms with cold caches; a quarter takes about 4.4 ms. `animate`
  runs this through `everyInterval` and `requestAnimationFrame`, so it stops
  while the tab is hidden. `tests/starlink/scene.test.ts` drives it with a
  fake frame timer.
- With `prefers-reduced-motion`, `animate` places the dots once and asks for
  no frame, and the globe does not auto-rotate.
- `/starlink`-only rules live in `starlink.css`, all under `.starlink__`.
  `tests/starlink/page.test.ts` keeps them out of `main.css`, keeps
  globe.gl, `starlink.js`, `orbits.js` and `starlink.css` off the home page and
  caps the HTML at 12 KB. `tests/starlink/budgets.test.ts` caps `starlink.js`
  at 8 KB and `orbits.js` at 4 KB.
