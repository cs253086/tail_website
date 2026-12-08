# TAIL OS website — v2 design

Status: implemented
Date: 2026-08-20
Supersedes: the hand-written static site (`index.html`, `docs/index.html`)

## 1. Problem

The current site is 1,665 lines of hand-written HTML. `docs/index.html` alone is 673
lines transcribed by hand from the tailos repo. The last five commits are all
re-transcriptions (`Rewrite Architecture sections from v0.9.0 design docs`,
`Replace Guide with Architecture section in docs`). Every tailos release restarts
that work, and between releases the site is silently wrong.

The site must also become the primary way a newcomer understands TAIL OS, without
a hand-curated navigation tree over 341 markdown documents.

## 2. Goals

1. Nothing about the docs is hand-maintained. The tailos repo is the only source of truth.
2. The front door is a single question box. A visitor types a question and gets an answer.
3. Every answer is grounded in real published text and cites it. A claim with no citation
   never reaches the reader.
4. Answers are free to serve. No credit card is attached to any account in this system,
   so no traffic pattern can produce a bill.
5. Nothing outside an explicit allowlist can ever become public.
6. Pages remain indexable by search engines and linkable from an issue tracker.

## 3. Non-goals

- Generated API reference from the 835 Rust source files. Deferred; docs only for now.
- Vector embeddings or a vector database. Keyword retrieval over a curated corpus is
  sufficient at this scale and costs nothing.
- User accounts, comments, analytics dashboards, versioned doc trees.

## 4. Why not AI-only

The original proposal was a search bar and nothing else — no pages. Four properties
of an OS project make that fail, and each one is why a page substrate exists:

| Property | Failure without pages |
|---|---|
| Targets ISO safety certification | A hallucinated error code or flag is worse than no doc. Grounding requires real text to ground against. |
| Unknown to a first-time visitor | You cannot ask a question about software you have never heard of. |
| Discovered through search engines and issue links | Answers that exist only when asked are unindexable and unlinkable. |
| Public endpoint | Without a fixed corpus, the endpoint is a free general-purpose chatbot for strangers. |

The resolution is AI-first, not AI-only. The visitor experiences a search bar. Beneath
it, generated pages give the answer something to cite, Google something to index, and a
issue thread something to link.

## 5. Architecture

```
  source root (default ~/src/tailos, configurable)
        │  allowlist.json names exactly which files may be published
        ▼
  tools/generate.mjs          ← runs in the publish workflow, or locally
        │
        ├──► public/docs/<slug>/index.html   static pages, one per allowlisted doc
        ├──► public/search-index.json        browser-side keyword search
        ├──► public/sitemap.xml
        └──► generated/chunks.json           retrieval corpus, bundled into the Function
        │
        │  git commit, then wrangler deploy  (every publish is a commit)
        ▼
  Cloudflare Pages
        ├── static assets, served from the edge, free and unmetered
        └── functions/api/ask.js  ← Pages Function
                  ├─ 1. normalize question, look up KV answer cache
                  ├─ 2. BM25 retrieve top-K chunks, plus the opening of
                  │     every document among them
                  ├─ 3. call Gemini Flash with those chunks only
                  ├─ 4. reject any answer carrying no citation
                  └─ 5. on quota exhaustion, rate limit, or API failure:
                        return retrieval results with no answer
```

### 5.0 TAIL OS is not a public project

The site links to no repository. Two mechanisms follow from that, because removing
the navigation link alone would not have been enough:

- A link to a repository file that is *not* published is **unlinked** — its text
  stays, the anchor goes. Sending a reader to a repository they cannot open is
  worse than plain text.
- The documents themselves were written assuming a public repository: `get_started.md`
  carries a clone URL, and both installation guides carry a
  `raw.githubusercontent.com` launcher command. `content/allowlist.json` therefore
  also carries **redaction rules**, applied to the markdown before rendering so they
  catch a URL whether it appears as a link, as bare text, or inside a fenced command.
  Rendering happens after redaction, and the build **fails** if a pattern survives
  into the output.

The allowlist decides which files may be published; redaction decides what inside
them may not be. Every redaction is printed at build time, because a redaction means
a published document still instructs the reader to fetch something they cannot
reach — a content problem in the source that a placeholder hides rather than solves.

### 5.1 The publication boundary is the allowlist

The generator reads tailos only through `content/allowlist.json`, and its output is
committed to the website repo. It runs in the publish workflow (§5.4), which checks
out nothing but the allowlisted files, or on a maintainer's machine. Cloudflare never
has credentials for the tailos repo and never sees a file that was not generated.

This is deliberate. tailos contains `kernel_design_internal.md`, `TODO.md`, `ROADMAP.md`
and per-module internal design docs. A denylist would leak anything not yet marked.
Instead, `content/allowlist.json` names every publishable file explicitly, and the
generator fails the build if it is asked to emit anything not on that list.

Every publish is a commit, so the website repo's history holds exactly what the public
could read at each point, and a bad publish is reverted like any other commit.
Publishing is automatic: a change to an allowlisted document goes live without anyone
reading its rendered diff first. The allowlist, the redaction check (§5.0) and the full
test suite stand in for that review, and each fails the publish rather than warning.

**Downloads cross the same boundary.** Files published for download — the QEMU kernel,
its data disk and the launcher script — are listed under `downloads` in
`content/allowlist.json` and read from the tailos checkout exactly as documents are.
Nothing under `/downloads/` exists unless it is listed, and a listed file that escapes
the source root or is missing fails the build. They are published verbatim or
gzip-compressed, never rendered, so the redaction check that guards rendered documents
never sees them; the generator scans each download's source bytes against the same
rules instead, which is what keeps a private URL out of a published script or a string
inside an image. Compression is deterministic, so regenerating an unchanged image
produces identical bytes and commits nothing.

**A download that is a build product is stored in R2.** The SDK installer is 289 MiB,
over Pages' 25 MiB limit, and the two QEMU images are built rather than kept in tailos,
which stopped using Git LFS. They live in the `tail-os-downloads` bucket and are listed
as `{ "storage": "r2", "name", "sha256" }` rather than by tailos path. An R2 entry may
set `"compress": true`, which means what it means for a tailos download: the object is
the gzip of the file and is served as `name.gz`, while `sha256` and the `SHA256SUMS`
line are those of the file itself, what a reader verifies after gunzip and what the
launcher's cache compares. `tools/upload-download.mjs [--compress] <file>` uploads it,
reads the object back, and records the entry only if the object hashes to what was
uploaded and, compressed, gunzips to the file, so `SHA256SUMS` never publishes a
checksum the served file would fail. It stores a content type and no content encoding:
a `.gz` sent with `Content-Encoding: gzip` would be unwrapped by the client, and the
launcher's `gzip -dc` would then fail. `functions/downloads/[name].js` serves it, but only under a name the generator
published: `public/_routes.json` sends just those names to the Function, and the Function
checks `generated/downloads.json` as well, so no other object in the bucket is reachable.
Every other download stays a static file.

The kernel and disk are built as a pair by one recipe from a tailos commit, with the
disk created from scratch — `rm -f tail_disk.img && make build-release BOARD=rpi3
IMAGE=qemu` — because deploying onto an existing disk only adds files, and a renamed
utility would survive under its old name. The pair is booted to the shell before it is
uploaded, and the banner names the commit it was built from. The build's `os_image/`
directory is shared with test runners, so the newest file there is not necessarily an
image with a shell — the one found there during this work booted a regression test and
never reached a prompt.

### 5.2 Retrieval runs server-side, never in the browser

The client sends only a question string. It cannot supply passages.

Had the browser done retrieval and posted passages to the Function, a crafted request
could inject arbitrary text as "documentation" — making citations meaningless and
turning the endpoint into a general-purpose LLM proxy. Because the Function retrieves
from its own bundled corpus, answering about anything other than TAIL OS is not
prevented by a rule; it is unreachable.

**How much is retrieved.** BM25F ranks the corpus's sections, the top eight go to the
model, and the opening of each document they come from is added.
`functions/api/retrieval.test.js` holds the questions readers have asked, most of them
from cowork tests of the live site, each with a phrase only an answering passage
contains, and asserts an answering passage reaches the model. On 2026-10-05 the 35
answerable questions measured:

| Passages, length normalisation `B` | Questions reached | Worst rank of an answer | Passages given (with openings) |
|---|---|---|---|
| 6, 0.75 (before) | 33 | 8 | 8.3 on average |
| 8, 0.75 | 35 | 8 | 10.7 |
| 6, 0.3 | 35 | 6 | 8.3 |
| 8, 0.5 | 35 | 7 | 10.7 |

The misses were long sections — the SD card layout box is 6.6 times the median length —
which textbook length normalisation (0.75) pushes down. Each change alone reaches 35
with no rank to spare; both together leave one. Asked of the live model, the same
questions went from 29 answered (1 refused for want of the passage, 6 correct but
uncited and so discarded by §5.3) to 33 (2 uncited, 1 provider error), one run each.
Passing two more passages costs about 30% more model input per question; the daily
ceiling counts calls, not tokens.

On 2026-11-14 the robotics documents took the corpus from 8 documents to 11, and "Which
Python version does TAIL OS ship?" fell to rank 12: the new pages say "Python" and
"version" too, and the one passage that answers sits in the QEMU page. Re-measured on the
36 answerable questions:

| Passages, length normalisation `B` | Questions reached | Worst rank of an answer |
|---|---|---|
| 8, 0.5 (before) | 35 | 12 |
| 8, 0.2 | 35 | 9 |
| 10, 0.5 | 35 | 12 |
| **10, 0.2 (now)** | **36** | **9** |

Neither change alone reaches all 36. Both together do, with one rank to spare, for about
25% more model input per question. Adding a document can move a rank, which is what the
retrieval test is for: re-measure this table when it fails, and do not loosen the test.

### 5.3 Citations are enforced mechanically, not requested politely

The model replies in a provider-enforced schema (§8): prose paragraphs and code blocks,
each naming the numbered passages it rests on, or a refusal when the passages do not
contain the answer. A prose paragraph cannot be returned without a source, so a correct
answer is no longer lost for want of a marker. Asked for in prose instead, the model left
the citation off 5 of 36 correct answers on 2026-10-05; in the schema, 0 of 36.

The Function then parses the answer text the reply is assembled into. An answer containing zero valid citation markers,
or a marker pointing outside the supplied passage range, is discarded and the request
degrades to retrieval results. Prompt instructions can be ignored by a model; this check
cannot. A fabricated answer cannot reach the reader while still appearing sourced.

### 5.4 Publishing

`.github/workflows/publish.yml` builds and deploys the site. It runs when the website
repo is pushed, and when tailos asks: tailos's `site-publish` workflow requests a publish
on every push to its main. One publish runs at a time; a request that arrives
mid-publish waits, then builds whatever is newest.

Most tailos pushes touch nothing the site publishes, so a publish first decides whether
it has anything to do (`tools/publish.mjs`). It compares the tailos commit it last built,
recorded in `generated/source.json`, with tailos's newest commit, and stops if no
allowlisted document or download changed, renames included. It builds whenever it
cannot be sure: no recorded build, a history that was rewritten rather than moved
forward, or a comparison at GitHub's 300-file limit. A push to the website repo always
builds. The list of published files lives only in the allowlist; neither workflow
repeats it.

A build checks out only the allowlisted tailos files, shallow and sparse, because tailos
is 1.7 GB. None of them is large: the images are in R2, so a publish reads documents
and a script, and the generator still refuses a download that turns out to be a Git LFS
pointer rather than a file. The workflow then generates, runs the full test suite, records the tailos
commit, commits `public/` and `generated/`, deploys with `wrangler pages deploy`, and
checks that tailrobotics.com serves the new build id. If the website repo's main moved during
the build, the publish started by that push deploys instead.

| Secret | Repository | Grants |
|---|---|---|
| `TAILOS_READ_TOKEN` | tail_website | Contents read on tailos |
| `CLOUDFLARE_API_TOKEN` | tail_website | Cloudflare Pages edit |
| `SITE_PUBLISH_TOKEN` | tailos | Actions write on tail_website |

Until a secret exists, the workflow that needs it skips with a warning naming it, so
neither repository's pushes fail before publishing is configured.

## 6. Content pipeline

**Chunking.** Each allowlisted markdown file is split at heading boundaries into chunks
of roughly 400–900 tokens. Each chunk retains its heading path (`Kernel Design › IPC ›
Message Passing`), its source file, and its anchor. The heading path is what a citation
displays; the anchor is what it deep-links to.

**Ranking.** BM25 with the heading path as a separately weighted field (BM25F).
A section *titled* "Run TailOS (one command)" is a far stronger signal of what it
answers than the same words appearing once in a paragraph; weighting frequency alone
would break length normalisation, so field weight applies to document length too.

Terms are reduced to a common root by the Porter stemmer, at index and query time
alike, so `install`, `installing` and `installation` are one term. Without it a
reader typing "installation" reached 2 chunks where "installing" reached 22 — the
same intent, an eleven-fold difference, decided by which inflection they happened
to pick. Only English words are stemmed: anything carrying a digit, underscore,
hyphen or dot is left exactly as written, because taking a suffix off
`qemu-system-aarch64` or `on_overrun` would leave it unfindable by its own name.

The stemmer is inline rather than a dependency. `tools/bm25.mjs` is copied verbatim
into the browser bundle with no bundler, so it cannot take one; a named algorithm was
chosen over a bespoke list of suffixes so its behaviour can be looked up, and its
output is pinned in tests against the published reference vocabulary.

The tokenizer also expands the concatenated spelling of the product name. The
documentation writes both "TAIL OS" (`get_started.md`) and "TailOS"
(`install_qemu.md`), and readers type either. Without the expansion, a question
about "TAIL OS on QEMU" scored zero against the QEMU document's own title.

**Passages.** Ranking finds fragments; answering needs to know which document a
fragment came from. An entry titled "Publisher" holding four lines of code ranks
well and defines nothing, so a question about the concept it demonstrates was
handed six such fragments and refused for want of the sentence that says what a
periodic node is. Every document with a ranked chunk therefore also contributes
its opening — the part before its first heading, which is where a document says
what it is about. Openings lead, so passage [1] is context rather than a fragment.

They are added for the model, not for the reader: the results a degraded answer
shows stay the ranked hits alone, so an opening pulled in for context never
displaces a section someone could have been sent to. An opening that ranks on its
own merits is already a hit and is not added twice.

**Index.** A BM25 index is built over the chunks. It is written twice: as
`search-index.json` for browser-side search, and as `chunks.json` bundled into the
Function for retrieval. Both come from one build, so browser search results and AI
citations can never disagree.

BM25 is implemented in `tools/bm25.mjs` (~60 lines) and imported by the generator, the
Function, and the browser bundle. One ranking implementation, three consumers.

**Cache invalidation.** The build emits a content hash. KV answer-cache keys are
`sha256(normalized_question) + buildId`. Republishing the docs changes `buildId`, which
retires every cached answer without an explicit purge step.

### 6.1 Launch corpus

The initial allowlist is three documents: `get_started.md`, `install_rpi3.md`, and
`install_qemu.md`. The site therefore launches able to answer questions about obtaining,
building, and running TAIL OS — and nothing else.

This has a consequence worth stating plainly: at launch, most questions a visitor might
think to ask ("how does IPC work?", "what are the scheduling guarantees?") will be
refused, because the corpus does not contain the answer. That refusal is correct
behaviour, not a defect — §5.3 exists precisely so the system says "not documented"
instead of inventing an answer. But it means the usefulness of the site is bounded by
the allowlist, and growing the allowlist is the single largest lever on site quality.

Two design consequences follow:

1. The suggested questions on the home page are drawn only from covered topics, so a
   first-time visitor's first interaction succeeds rather than hits a refusal.
2. The refusal path is a common case at launch, not an edge case. It must name what the
   site does cover and offer those documents, rather than being a dead end. It
   links to no repository (§5.0).

A dedicated public-documentation directory is planned in the tailos repository (or as a
separate public repository). When it exists, the generator's source root points at it
and the allowlist enumerates its contents. The allowlist is retained even then: a
directory named "public" still accumulates drafts, and the allowlist is what makes the
published set reviewable in a diff.

## 7. Cost and quota control

The free tier is metered **per model per day**, and the allowance is much smaller than
the 1,500/day the older Flash models offered — `gemini-3.7-flash` grants 20, and
`gemini-2.5-flash` is no longer issued to new accounts at all. Measured, not assumed:
the figure was read off a `RESOURCE_EXHAUSTED` response, since the API reports a quota
only once it is exceeded. Three mechanisms keep the system inside it:

| Mechanism | Storage | Behaviour |
|---|---|---|
| Answer cache | KV, 30-day TTL | Identical questions never reach Gemini once answered. A docs site repeats the same ~50 questions indefinitely. Only answers that passed the citation gate (§5.3) are stored: a refusal cannot be checked that way, and the model refuses questions its passages do answer often enough (two asks in four, for one licence question) that a cached refusal served one bad draw to every reader for the life of the build, so a refused question goes to the model again. The key names every input that determines an answer — corpus, model, system prompt, the passages retrieval assembled, and the question — so changing any of them retires the affected entries rather than serving an answer its inputs no longer support. Naming the passages is what covers retrieval: a version constant would hold only until someone changed how passages are built and forgot to bump it, which is exactly how a refusal produced before document openings were added went on being served after they were. |
| Per-IP rate limit | KV token bucket | Caps one visitor's share. Prevents a scraper draining the daily quota. |
| Global daily ceiling | KV counter, 200/day | Deliberately conservative: the lite model's exact allowance has not been read off the provider's dashboard. The gap also absorbs eventual-consistency overshoot, since KV offers no compare-and-set; see `_limits.js`. |

Every limit degrades to retrieval results rather than an error. The site is never
broken by exhaustion — it is only less clever until midnight.

Cloudflare Pages static hosting and 100,000 Function requests/day are free. No component
of this system has billing enabled.

## 8. Model interface

The Gemini call lives behind one function in `functions/api/_model.js`:

```
answer({ question, passages, apiKey, model }) -> { text }
```

The model must be a **non-thinking** one. Thinking tokens are charged against
`maxOutputTokens`, so a thinking model spends the budget on reasoning the reader never
sees and returns whatever is left — measured at 985 of 1024 consumed before the answer
began, which arrives as a sentence cut off mid-word. `gemini-flash-lite-latest` does not
think, so the whole budget reaches the page.

A generation is accepted only when the provider reports `finishReason: STOP`. Anything
else — `MAX_TOKENS`, `SAFETY`, `RECITATION` — is a fragment rather than a shorter
answer, and would otherwise satisfy §5.3 whenever a citation marker happened to fall
before the cut. It is rejected as `unavailable` and the request degrades to retrieval
results.

It returns text, assembled from a structured reply. The request carries a response
schema (`RESPONSE_SCHEMA` in `_model.js`): a `refused` flag and a list of blocks, each
`prose` or `code`, each with the passages it rests on in `sources`, which for a prose block
must hold at least one. `_model.js` turns the reply into the answer text the rest of the
site has always handled: a prose block's sources become its `[n]` marker before the final
punctuation, any marker the model also wrote into the text is dropped (found by the
renderer's own parse, so `array[1]` in inline code survives), a code block is fenced, and a
refusal becomes the refusal token. A reply that is not valid JSON or not the schema's shape
is a provider failure, like a truncated one. Citations are still not the provider's to
report: `_citations.js` derives them from the assembled text, so the guarantee in §5.3
does not depend on the provider honouring the schema. Citations are per paragraph rather
than per claim; answers are a few sentences per paragraph, so the marker moves little.
Failures are raised as `ModelError` with a `kind` of `quota`, `unavailable` or
`unconfigured`, which is all the handler needs to choose a degradation message.

Nothing else in the codebase knows which provider is in use. Moving to Claude — if
answer quality on architectural questions ever justifies the cost — is an edit to that
one file, with the grounding contract, citation check, caching, and rate limiting
unchanged.

## 9. Site surface

**What a listing must state.** Every robot's JSON names the four things it ships with
(`includes.print`, `.manual`, `.parts`, `.software`) and at least one build step, and a
listed robot also carries its safety block and review date. The home page may therefore
say every robot includes all five, because the build fails otherwise. It makes no claim
about simulation, delivered parts or a price: `price` is an optional text label, shown only when a
listing has one, and "Get this robot" scrolls to the page's contents until there is something to buy.

**What a card shows.** A listing may add `category`, `color`, `image`, `featured`, `partCount`,
`soldering` (`none` or `some`), `costUsd` and `buildMinutes`; the store shows only what a listing states and
draws a tile in `color` when it has no `image`. A listing may also give a `loop`, a short `.webm` or `.mp4`
played muted over its still `image`, only while the card is mostly in view, and never for a reader who asks for
reduced motion (`assets/js/loops.js`). A thumbnail is a short loop of the real robot working, or its still. A
listing whose picture or loop is an animation rather than footage sets `illustration: true`, and its page says
so; the store never presents an animation as a photo or a video of a built robot.

**Colour and contrast.** Text must reach 4.5:1 against its background, in both themes. A filled control
carries white text, so its fill is `--accent-fill`, a darker blue in dark mode than the `--accent` used for text
and outlines there, which would not reach 4.5:1 under white. A control that can be clicked is never dimmed with
`opacity`: a stage not reached yet is drawn in the muted text colour instead.

| Route | Content |
|---|---|
| `/` | Question box, a one-line description of TAIL OS, and links into the documents. No sidebar, and no repository link (§5.0). |
| `/` with the store on | Two choices and nothing else: "Get a robot and build it" (`/robots/`) and "Develop a robot and Publish it" (`/develop/`). Each side has its own header and navigation. The store is off, and `/` is the page above, until `store.enabled` is true in the allowlist, which is set only once a real robot is listed. |
| `/robots/` | The store: a featured robot, one scrolling row per category (Mobile, Arms, Sensors, Drones, Education; an empty one reads "Coming soon"), "How it works", then "Every robot includes". A robot with a `loop` shows it as a muted looping video over its still `image`, played only while in view and never under reduced motion. A robot flagged `illustration` says its video is an animation. |
| `/category/<name>/` | The robots of one category. |
| `/overview/` | The platform in brief: a one-sentence intro and Get Started, then the platform as nested boxes (`OVERVIEW_PLATFORM` in `tools/render.mjs`): the robot's own nodes (the tutorials' lidar, brake, drive) sit above, outside TAIL Robot Platform, which contains the framework and TAIL OS (kernel, drivers, BSP); the hardware platform sits outside, below. Reached from the Overview button on `/develop/`. Built only when the store is on. |
| `/develop/` | The developer side: six steps drawn at build time (four the developer does, two TAIL does) and a dashed seventh for payments, and a mailto to publish. Payments and payouts do not exist yet, and the page says so. It was `/sell/` until 2026-12-07; `/sell/` and `/sell` redirect to it (301, `_redirects`). |
| `/learn/` | "Where will TAIL OS run?": one card per platform (§9.4). |
| `/learn/<platform>/<page>/` | One page of that platform's path: Install is a lesson, Development a hub of big stage cards. |
| `/learn/<platform>/develop/in-order/`, `/learn/<platform>/develop/examples/` | The two paths of Development: the stage cards in order, and robot examples ("Coming soon"). |
| `/learn/<platform>/develop/<stage>/` | One lesson of Development (first node, plan the robot, build the robot). |
| `/robots/<slug>/` | One page per listed robot: what it is, its safety notes before anything else, "What's in the box" (3D-printing files, manual, parts list, software, and the build steps), what you need, then the steps. A draft is validated but never built. |
| `/404.html` | The documentation shell with a route back in. Replaces the error document the retired Apache config provided. |
| `/ask/?q=...` | Answer with inline citations, source cards linking into `/docs/`, keyword results below. Shareable URL. `noindex`, and disallowed in `robots.txt`. |
| `/docs/` | Generated index of every published document, grouped by the same hierarchy as the sidebar. |
| `/docs/<slug>/` | One generated page per allowlisted document. Plain HTML, readable with JavaScript disabled. |
| `/<alias>/` | A 301 redirect, listed in `_redirects`, to the `/docs/<slug>/` page whose allowlist entry names that `alias`. `/license-guide/` is the one in use. |
| `/downloads/` | Allowlisted files: `run_tailos_qemu.sh` as a static file; `tail_qemu.rfs.gz`, `tail_disk.img.gz`, `tail-sdk-installer-0.1.0.tar.gz` and `bsp-rpi3.zip` from R2 through `functions/downloads/[name].js`; and `SHA256SUMS` giving the checksum of each as a reader holds it after decompressing. |

The home page and the documentation shell are deliberately different layouts. `/`
is the front door — what search engines index and what a stranger lands on — and a
sidebar there is noise. Every other route carries the documentation navigation,
because once a reader is inside the documentation they want the map. Asking a
question therefore navigates to `/ask/` rather than re-skinning `/` in place, so
each route has exactly one layout.

**Navigation.** The hierarchy is data, not markup. Each allowlist entry names its place
with `nav`, a path of group labels — `["Developer Guides"]`, `["Boards"]`, or
none for a page at the top level — and allowlist order is navigation order: a group
appears where its first document does. A group exists only because a document is in it,
so an empty group cannot be built and nothing guards against one. `navTitle` names a page
within its group, so a leaf reads *Developer Guides → Rust Guide* rather than repeating its ancestors
as *Developer Guides → Periodic Framework (Rust)*.

The groups follow the reader's journey, not the repository: **Get started** (run it),
**Developer Guides** (build with it: the language guides, the service and device frameworks, the shell tools), **Boards** (put it on hardware), then the License Guide at the
top level. Each group holds one kind of page, and a group is added only when its first real
page exists, so no section is ever an empty promise. Rust and Python are separate pages in
Developer Guides; the site covers no other language. A Reference group (API lookup pages, as opposed to guides that teach) is added when the first such page exists.

Only the page being read lists its sections. With every document's sections expanded at
once the sidebar was already long at four documents; grouped, it would bury the groups
under headings from pages nobody has opened.

**Aliases.** An allowlist entry may name an `alias`, an address that something outside
the site already cites. The licence notice at the top of every TAIL OS source file points
readers to `https://tailrobotics.com/license-guide/`, and those files ship in the BSP, where
the site cannot change them. The page still has one home under `/docs/`; the alias is a
301 redirect to it, written to `_redirects` with and without the trailing slash. An alias
may not begin with a path the site serves itself (`/docs/`, `/ask/`, `/api/`,
`/downloads/`, `/assets/`), and two pages may not share one; both are refused at build
time.

`nav` written as a string is refused at build time rather than coerced. A string
iterates by character, so `"nav": "BSP"` would otherwise publish the page nested under
groups named B, S and P, and nothing downstream would object.

Answers are generated per request, so `/ask/` is excluded from indexing *and* from
crawling: a crawler walking generated answers would drain the daily model quota for
pages that are `noindex` anyway.

Suggested questions are supported but none are published. They were removed once the
search box carried a real question as its placeholder and the chips had become links
competing with the box they were meant to explain. Adding a `questions` list to an
allowlist entry restores them: they come from the allowlist rather than being hardcoded,
so they cannot advertise a topic the corpus no longer covers, and their container is
emitted only when there is something to put in it.

Front-page facts (`home.highlights`) work the same way and are also empty: the strip of
three (architecture, targets, build host) was removed at the owner's request. Listing
facts there restores it.

Documentation pages are static HTML and work without JavaScript, which is what keeps
them indexable. The question box is progressive enhancement over a plain form, and so
are the copy buttons on code blocks: `copy.js` adds one to every `<pre>` when it runs,
so without JavaScript a block is simply shown without one. The home page's command box
names its commands in `data-copy`, so the `$` prompts it displays are never pasted
into a terminal.

**Visual direction.** Light-first and theme-aware, generous whitespace, IBM Plex Sans
for text and IBM Plex Mono for code, and colour that carries meaning rather than
decoration: each hue means one thing — blue navigates, violet marks an identifier, green
marks something sourced, amber cautions. The five words of the home-page tagline are the
only decorative colours, kept to that one element and named for the word they mark. The
home page is close to empty by design.

Front-page claims live in `content/allowlist.json`, not in the generator. Anything
asserted there reaches a reader uncited, which on a site whose whole thesis is §5.3
means it must be true and checkable in the published documents — a standard three
inherited performance figures failed, one of them demonstrably.

### 9.1 Asset caching

Assets are served from `/assets/<buildId>/…` and cached immutably for a year.
The hash sits in a directory segment rather than in filenames so that relative
imports between the client modules keep resolving unchanged.

This pairing is load-bearing in both directions: the immutable header is only safe
because the path changes every build, and a build that emitted assets to a fixed
path would serve returning visitors stale CSS and JavaScript indefinitely. A test
asserts the two stay together.

Downloads are deliberately **not** immutable. They keep stable names across rebuilds,
because the launcher and Quick start name them, so a year-long immutable cache would
keep serving a superseded image. They get the default revalidation, and the launcher
does not lean on HTTP caching for correctness: it fetches `SHA256SUMS` on every run,
verifies each decompressed download against it before moving it into its cache, and
records the checksum it verified. A cached file is reused only while that checksum is
still the published one — so a new image is noticed, a download cut short is never
cached, and a disk the guest has written to is kept until an image is actually
republished.

A download served from R2 is revalidated the same way. Its etag lets a client
revalidate cheaply, and the Function answers a single byte range so an interrupted
289 MiB download resumes; a resume whose `If-Range` names an earlier build gets the
whole new file instead of a spliced one.

### 9.2 Rendering model output

Model output never reaches `innerHTML`. `answer-format.js` parses an answer into a
render tree of text, bold, inline-code and citation pieces; the renderer walks that
tree setting `textContent` only. Parsing is separated from rendering so the shape of an
answer is testable without a DOM, and so the renderer stays small enough to audit
at a glance. HTML in an answer is therefore displayed as literal text by
construction, not by escaping. The one Markdown form read as structure is
`**bold**`, because the docs use it for keys and warnings and a model quoting them
keeps the asterisks; it becomes a `<strong>` whose text is set with `textContent`. A
citation inside bold is split out as its own piece, so the citation gate (§5.3),
which counts the same pieces, sees it. The copy button `copy.js` adds to an answer's code
block is built the same way, and copies the text the renderer set.

### 9.3 Diagrams

A document may carry a ```` ```mermaid ```` block. It is drawn to SVG when the site is built
(`tools/diagram.mjs`) and inlined in a `<figure class="diagram">`, so the page needs no
script. The Content-Security-Policy forbids script and inline style, which is why the
drawing cannot happen in the reader's browser, and why mermaid's own `<style>` element and
style attributes are removed after drawing: the stylesheet styles the same class names from
the theme tokens, so a diagram follows light and dark with the page. Labels are SVG text,
never HTML, because HTML labels size themselves with inline style.

**Roles.** A box's role is a class the author puts on it, `a("lidar"):::prog`. Each role has
its own shape in the source and its own colour in the stylesheet, so a reader who cannot
tell the colours apart still reads the shape:

| Role | Shape | Colour | Means |
|---|---|---|---|
| `prog` | rounded box | blue | a periodic node, or code you write |
| `chan` | pill | green | a topic |
| `svc` | hexagon | purple | a service or server |
| `hw` | slanted box | amber | a device or driver |
| `kern` | box with side bars | grey, heavy | the kernel |
| `ext` | dashed rounded box | none | not written here |
| none | rounded box | grey | any other step or tool |

Rules for a diagram's author:

1. Mark every box with a role and use that role's shape.
2. The first line of a label is the name. Put detail after `<br/>`, at most three lines of about 50 characters.
3. Draw a topic as a `chan` pill between its publisher and its readers.
4. A dashed arrow, `-.->`, means a reply or a repeat, and nothing else.
5. Never write `classDef`, `style` or `linkStyle`: they become inline style and are removed.
6. Use eight boxes or fewer and one direction of flow. Choose `TB` when `LR` would run past about four boxes.
7. A `subgraph` is for a real boundary only, one level deep, with a short label.
8. Give every diagram `accTitle` and `accDescr`, and add no legend. Check the drawing at its natural width: the column holds 722px.

Two rules keep the figure honest. A diagram that cannot be drawn fails the build; the source
is never shown as if it were the figure. And the drawing is not the only statement of what it
shows: a diagram declares `accTitle` and `accDescr`, which become its accessible name and
description, and the document says the same in the sentence that follows it. Drawn SVGs are
cached under `node_modules/.cache/diagrams` by a hash of the source, the mermaid version and
the configuration, so a rebuild with unchanged diagrams starts no browser.

### 9.4 The learning path

A learner picks a platform, then follows its two stages: Install and Development. `content/tutorials/index.json`
lists the platforms; a ready one lists its pages (QEMU and Raspberry Pi 3 each have `install` and `develop`),
each a markdown file at `content/tutorials/<platform>/<page>.md` with the documents it cites. Booting and looking
around belong to Install, because on a board wiring and booting are part of installing. A platform with no pages
yet is `soon`: `/learn/` marks it "Coming" and builds no page for it. Development is written per platform,
because its examples are checked against what that platform shows.

**The flow.** `/learn/` is one vertical flow: Platform, Install, Development, joined by downward arrows.
Nothing is highlighted until a platform is picked. Picking one (`assets/js/learn.js`) marks it done, lights Install, and turns the stage boxes into links to
that platform's pages. Opening a stage goes to its page (`/learn/<platform>/<page>/`), which opens with that
stage's steps as a row of numbered pills, each linking to its step below. The pills are
drawn from the rendered `<h2>` headings, so they cannot list a step the page lacks. While the page scrolls, `step-spy.js` lights the pill of the step being read. They and the back line form
one bar that stays under the site header while the page scrolls, so a learner can jump between steps from
anywhere; on a phone the pills stay on one line and scroll sideways inside the bar. The page ends with back,
next and a link to the reference. The pure logic of the platform choice is in
`learn-flow.js` and tested.

**Development is a hub with two paths.** It is a whole category, so its page (`/learn/<platform>/develop/`) is a vertical
flow of two big cards in the style of `/learn/`: "Learn in order" (`.../develop/in-order/`) and "Learn from a robot
example" (`.../develop/examples/`); `DEVELOP_PATHS` in `tools/tutorials.mjs` names them, and `in-order` and `examples`
are reserved, so no stage may use them. The in-order page holds one card per stage; each opens a lesson at
`/learn/<platform>/develop/<stage>/` with its own numbered step pills. The examples page says "Coming soon" until example
lessons exist. In `index.json` the Development page lists `stages` instead of being a markdown file; each stage is
`content/tutorials/<platform>/develop/<stage>.md`. Next and Back walk the lessons in order: Install, then each stage.

**Without the script it is plain links.** Each platform choice links to its first page, and a reader without
JavaScript reaches the other stage by Next at the end of the page. A page has at least two steps, each with a code block
or a diagram, and a platform's path has a diagram somewhere.

**Every example line is checked.** Each command and output line in a code block must appear verbatim in
a document the page cites, or the build fails. A tutorial can be shorter than its source and cannot
say anything the source does not. This is why the commands still name the host the documents name.

## 10. Dependencies

The current site has none. This design adds three, two of them development-only, and diagrams (§9.3) add two more, both build-only:

| Package | Scope | Why |
|---|---|---|
| `markdown-it` | build | Markdown to HTML. Writing a CommonMark parser is not warranted. |
| `wrangler` | dev | Cloudflare's CLI. Required to run and deploy Pages Functions. |
| `vitest` | dev | Test runner for the generator and Function. |
| `@mermaid-js/mermaid-cli`, `puppeteer` | dev | Draw ```` ```mermaid ```` blocks to SVG at build time (§9.3). Chrome itself is the machine's own, found by `PUPPETEER_EXECUTABLE_PATH`; puppeteer's download is skipped. Nothing of either ships to the browser. |

BM25, chunking, front-matter parsing, and browser search are hand-written rather than
pulled in. Nothing ships to the browser except the site's own code.

## 11. Testing

| Suite | Covers |
|---|---|
| `tools/*.test.mjs` | Allowlist enforcement (a non-allowlisted path fails the build), chunk boundaries and heading paths, BM25 ranking against a fixture corpus, sitemap and slug generation, the navigation tree and which sections the sidebar lists, which files are published under `/downloads/`, that each decompresses to its source bytes, and that `SHA256SUMS` matches them. |
| `functions/api/ask.test.js` | Citation rejection (uncited and out-of-range answers are discarded), cache key derivation and build-hash invalidation, rate-limit bucket arithmetic, every degradation path returns results rather than an error. |
| `assets/js/answer-format.test.js` | Answer parsing: fenced commands kept whole, citation markers extracted, brackets inside inline code not mistaken for citations, markup treated as literal text. |
| `assets/js/copy-text.test.js` | What a copy button copies: a block as shown less the newline markdown leaves after it, blank lines kept, and `data-copy` in place of a block that shows a prompt. |
| `tools/redact.test.mjs` | Private URLs replaced wherever they appear including inside fenced commands, unrelated URLs untouched, and output that escaped redaction failing the build. |
| `tools/publish.test.mjs` | When a publish builds: every push to the website repo; a tailos move only if a published document or download changed, a rename counting; and always when it cannot compare — no recorded build, rewritten history, or a comparison at GitHub's 300-file limit. |
| `functions/downloads/[name].test.js` | Serving from R2: only published names, the rest left to the static site; HEAD without a body; single ranges (closed, open, suffix, past the end); 416 past the end; multiple or malformed ranges ignored; a stale `If-Range` answered with the whole file; `If-None-Match` answered with 304. |
| `tools/upload-download.test.mjs` | The bucket read from `wrangler.toml`; the content type an upload is given and the absence of a content encoding; the `[--compress] <file>` arguments; a compressed entry recording the file's own checksum; and a re-upload replacing its allowlist entry in place. |
| `tools/build.test.mjs` | Runs the generator and asserts on its output: a page per allowlisted document and no others, no reference to the private repository anywhere, no test file published, assets carrying the current build hash, no unpublished repository file present, `/ask/` disallowed in robots.txt. |

The model call is faked at the `answer()` boundary. No test performs network I/O.

## 12. Migration

Bluehost keeps serving the current site untouched until the last step.

1. Build v2, deploy to `tail-os.pages.dev`, verify.
2. Repoint `tail-os.com` nameservers to Cloudflare.
3. Confirm the live domain, then cancel Bluehost hosting.
4. Keep the domain registered where it is, or transfer to Cloudflare Registrar at renewal.

The `tail-os.com` registration is separate from the Bluehost hosting plan, so step 3
carries no risk to the domain.

`.htaccess` is deleted at cutover. Its clean-URL rewriting is unnecessary because
generated pages are directory-style (`/docs/kernel-design/index.html`), and its security
headers move to `public/_headers`.

## 13. Resolved decisions

| Decision | Resolution |
|---|---|
| Documentation model | AI-first over generated pages; no hand-maintained documentation. |
| Hosting | Cloudflare Pages and Pages Functions. Bluehost retired after cutover. |
| Domain | `tailrobotics.com` (registered 2026-11-21 at Cloudflare) is the site's address. `tail-os.com` (Network Solutions, auto-renew off) stays attached to the Pages project until it lapses on 2027-08-27, because shipped BSP license files and the Quick start `curl` command use it. `support@` and `hello@` tailrobotics.com forward through Cloudflare Email Routing to the account owner's inbox. |
| Model provider | Gemini Flash free tier, behind the `answer()` interface in §8. No billing enabled anywhere. |
| Quota protection | Answer cache, per-IP limit, and global daily ceiling — all degrading to retrieval results. |
| Initial allowlist | `get_started.md`, `install_rpi3.md`, `install_qemu.md`. |
| Future corpus | A dedicated public-documentation directory in tailos, or a separate public repository; adopted by repointing the source root.
