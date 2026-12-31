# McGill NUS Website — Project Context

> Read this file first, every session. For deeper detail, load the file named in each section.
> Related docs: `MAINTENANCE.md`, `docs/content-inventory.md`, `docs/information-architecture.md`, `docs/content-schema.md`, `docs/design-brief.md`, `docs/migration-checklist.md`

---

## 1. What we're building

A public website for the **McGill Nursing Undergraduate Society (NUS)**, the student-run representative body for undergraduates at McGill's Ingram School of Nursing (ISoN). It replaces an aging Wix site at `nusnursing.wixsite.com/website`, and has been live on the club's domain, `mcgillnus.ca`, since December 2026.

The current site fails in three specific ways, and every design decision below traces back to one of them:

1. **It goes stale.** Sponsors content is two years old and signed by a coordinator who has left. The calendar says "2024-2025." The Note-Taking Club hosts notes from 2018. Nobody updates it because updating it is a chore.
2. **There's no reason to return.** It's a static brochure. The homepage has an empty "Events & Announcements" module and an ad-hoc "LINKS" block that is, in effect, a hand-maintained newsletter — the club is already trying to do the thing this rebuild should make easy.
3. **It's not a useful resource.** The single most-wanted piece of information — which electives to take — is a PDF behind a Google Drive link.

**The core bet:** if a non-technical nursing exec can publish an update in under five minutes, from a plain web form, with nothing to install and no technical account to manage, the site stays alive after the person who built it graduates. Everything else is secondary to that.

**Audience:** McGill undergraduate nursing students (BScN and BNI, on-campus and online, U0–U3). Secondary: prospective students, ISoN faculty, sponsors.

---

## 2. Hard constraints

- **Zero budget.** Free tiers only, and only free tiers that don't quietly expire or require a card on file.
- **Annual turnover.** The entire council changes every year. Nothing may depend on a specific person's account, knowledge, or goodwill.
- **Solo developer, October deadline.** Scope aggressively. The Wix site stays live during the build, so there is no pressure to ship half a site — but there is pressure to ship a complete small one.
- **Non-technical editors.** Editors will never see a terminal, a git commit, or a markdown file.

---

## 3. Explicitly out of scope (do not build)

- ❌ **A French version of the site.** Removed from scope. Do not add locale prefixes, a language switcher, `hreflang` tags, or an i18n integration. If French returns later it will be a deliberate decision, not something that accretes.
- ❌ **User accounts / login on the public site.** Resources stay public; publishing is controlled by who is invited as an editor in Pages CMS, not by site auth. This keeps the build fully static.
- ❌ **Comments, forums, ratings, or any user-generated content.** Deferred past MVP by explicit decision — it carries a moderation burden the council cannot sustain.
- ❌ **Self-hosted email sending / subscriber list management.** See §6. The club already has a McGill listserv; building a parallel list invites CASL compliance problems.
- ❌ **A database, backend server, or serverless functions.** The output is static files. If a feature seems to need a server, escalate rather than adding one.
- ❌ **Re-implementing Google Drive.** Minutes, textbook PDFs, and financial-aid documents stay as Drive links. Do not build a file manager.
- ❌ **The mistreatment reporting form.** Stays on McGill's Microsoft Forms. Sensitive reports must not route through student-run infrastructure. Link out only.
- ❌ **E-commerce, ticketing, merch checkout.** Link to whatever external tool the council is already using.
- ❌ **A CMS admin UI of our own.** Pages CMS *is* the admin UI. Do not build a dashboard.

---

## 4. Architecture

```
Pages CMS  (app.pagescms.org, free)    ← execs write here, via forms
  │  email-invited collaborators; no GitHub account needed
  │  every Save = one commit to main
  ▼
GitHub repo (NUS-owned)  ← this repo; THE CONTENT LIVES HERE
  ├── src/content/posts/        (news / newsletter)
  ├── src/content/council/      (roster, filtered by term)
  ├── src/content/resources/    (student services directory)
  ├── src/content/committees/   (get-involved cards + detail)
  ├── src/content/pages/        (the five informational pages, fixed set)
  ├── src/content/gallery/      (homepage event photos)
  ├── src/content/settings.json (address, office hours, socials, current term)
  └── src/assets/uploads/       (every uploaded image)
          │
          │  push to main
          ▼
  Cloudflare Pages (static host)  ← free tier
    - Astro builds the site: validates content (src/content.config.ts),
      optimises images (astro:assets), renders all routes
    - builds on every push; nothing else triggers a build
          │
          ▼
  mcgillnus.ca (GoDaddy registrar, Cloudflare DNS)
```

### Key flows

**Publishing.** An exec opens Pages CMS, edits a post, switches on **Published**, and presses **Save**. That is a commit; the commit is a build; the site updates in ~1–2 min. There is no other publishing path, no second step, and no "publish now" button.

**Build-time resilience.** The build has no external dependencies at all: no API, no token, no network fetch. Content is files in the repo, so there is nothing for the build to fail to reach. The remaining failure is bad content, and two rules contain it. First, `src/content.config.ts` is **never stricter than the CMS form**, so anything an editor can save will build. Second, softer problems (a missing image description, a bad link, a duplicate URL) drop the one bad value with a warning in `src/lib/content.ts` rather than failing. If a build does fail, Cloudflare keeps the previous deploy live: the site goes stale, never down.

**Images.** Uploaded straight into `src/assets/uploads/` and optimised by `astro:assets` at build time. The CMS writes them as **relative** paths (`../../assets/uploads/…`), which only works because every image-bearing content file sits exactly two folders below `src/`. A `/`-prefixed path in a Markdown body ships unprocessed and broken, without any build error. `npm run verify` catches it. See `MAINTENANCE.md` Landmine 4.

**English only.** The site ships in English. French is not in scope (see §3). Every entry's **filename** is its permanent key (decision 5a), so adding French later is a content and routing job, not a migration.

---

## 5. Tech stack

### MVP dependencies

| Concern | Choice | Why |
|---|---|---|
| Framework | **Astro** | Content-first, ships zero JS by default, islands available for the one interactive feature (electives table). Also has first-class i18n routing if French is ever added. |
| Content source | **Markdown / YAML / JSON in the repo**, edited through **Pages CMS** | Reverses the original Notion choice — see decision 1. Content lives in the NUS-owned repo; the editor is a free, MIT-licensed hosted form UI that commits on Save. Editors are invited by email and need no GitHub account. If Pages CMS disappears, the content does not: swap in another git-based CMS (Sveltia, Decap) by rewriting one config file. |
| Markdown → HTML | Astro's built-in Markdown pipeline | Nothing to own. Content is written by invited council members, not the public; links in structured fields are still checked to be `http(s)` in `src/lib/content.ts`. |
| Styling | **Plain CSS with tokens.** ~~Tailwind CSS~~, reversed 2026-11-05 before it was installed | `src/styles/global.css` holds the tokens (copied from Figma's 02 Foundations variables, one custom property each), the element defaults and the Markdown defaults; components keep their layout in Astro's scoped `<style>`. Fonts are committed woff2 files in `src/assets/fonts/`, loaded through Astro's Fonts API, so the build fetches nothing. **Why not Tailwind:** most of this look is custom shapes (ruled lines, tape, folder tabs, the sticky note, the window) that utilities can't express, so Tailwind would still need hand-written CSS beside it, and the site would have two ways of styling things. About half the pages are Markdown from the CMS, whose HTML has no classes, so prose CSS was needed either way. There is nothing to install or upgrade: Tailwind's v3 to v4 upgrade rewrote its config, and a maintainer in 2028 shouldn't inherit a v5 migration to change a colour. The components already used scoped `<style>`. **Cost accepted:** no spacing or type scale built into class names, so the tokens help only if code uses them, and it's less familiar to a successor who only knows Tailwind. `tests/contrast.test.mjs` checks the colour pairs against WCAG AA. Design direction comes from the `impeccable` plugin — see `docs/design-brief.md`. Do not invent a visual language here. **Direction chosen 2026-10-30: "Desk by the Window", darker palette — see decision 17.** Design work happened in Figma ([McGill NUS — Website](https://www.figma.com/design/tsObtYnYk1w6sk9HAH1bsJ)), a workbench in a personal account. **`DESIGN.md` is the record**: it describes every component, restates decision 17's rules, and names the tokens in `global.css` without copying their values. |
| Host | **Cloudflare Pages** free tier | 500 builds/month, unlimited bandwidth, and exceeding the build cap stops builds without taking the site down. See decision 3 — this reverses an earlier choice of Netlify. |
| Forms | External embeds / links | Microsoft Forms and Google Forms already in use. Cloudflare Pages has no forms product, so if an embed looks bad the fallback is a third-party form, not a host feature. |
| Package manager | npm | No reason to add a tool a successor won't recognise. |

### Deferred to later phases

- Email service provider (MailerLite or Buttondown) — only if §6 fast-follow is greenlit
- Search (Pagefind — trivially added to Astro, but not MVP)
- Analytics (Plausible free tier is not free; Cloudflare Web Analytics is)

### Standing note on versions

Verify every package against current docs at setup time; do not trust versions recalled from memory.

**As of the Pages CMS switch (2026-10-13):** Node 22, Astro 7.3.5 (content layer: `glob`/`file` loaders from `astro/loaders`, Zod from `astro/zod`). No CMS package is installed — Pages CMS is a hosted app that reads `.pages.yml`. `@notionhq/client` was removed.

---

## 6. The newsletter decision (read before building this)

The requirement was "one post publishes to the web and generates the email." Splitting that in two:

**MVP — web + a copy-pasteable email version.** A published post renders at `/news/[slug]` and also at `/news/[slug]/email`, which outputs email-safe inlined HTML the exec copies into the existing McGill listserv (`nus.nursing@mail.mcgill.ca`). Distribution stays on infrastructure McGill already runs.

**Why not a real ESP for MVP.** Running an independent mailing list means collecting consent, honouring unsubscribes, and keeping records — CASL obligations that fall on a rotating student council. The McGill listserv already reaches the entire student body, which is the actual audience. Building subscriber management would add the most compliance risk of anything in this project for the least marginal reach.

**Fast-follow, if the club wants it:** MailerLite free tier (1,000 subscribers), triggered by a build step. Revisit only after the site is live and the council has asked for it.

---

## 7. Features by phase

### MVP — must ship by October

- `[MVP]` **Homepage as newsletter:** latest post in full or as a lead card, recent posts below, featured links block, land acknowledgement.
- `[MVP]` News/post system, editable in the CMS: the homepage is the index (no separate `/news/` list until posts outgrow it: at about 10 posts the homepage shows the 6 newest and the rest move to `/news/`, agreed at sign-off 2026-11-05), detail pages, dates, author (role, not person), optional cover image.
- `[MVP]` **Council roster**, editable in the CMS, filtered to the current term. Executive and General Council sections, photo/name/program/role/fun fact/email per member. Handles a VACANT row gracefully.
- `[MVP]` **Resources directory**, editable in the CMS — the 15 existing entries, grouped by category, each with title, description, outbound link.
- `[MVP]` Get Involved: committee/club cards, editable in the CMS, with detail pages for the ones that have real content.
- `[MVP]` **Informational pages, editable in the CMS:** About, Fees, Governance (Constitution & By-Laws), Elections, Contact. Content lives in `src/content/pages/`; the CMS can edit the five but cannot add, rename or delete one. Execs edit what a page says, never where it lives. See decision 12.
- `[MVP]` **Homepage photo gallery**, editable in the CMS, so the event photo library doesn't freeze at launch.
- `[MVP]` **Site settings, editable in the CMS:** office hours, address, contact email, social links. Degrades to repo defaults (a blank social link is hidden instead), never fails a build.
- `[MVP]` Contact page: office info, address, email, link to council roster, contact form.
- `[MVP]` 301 redirects from all old Wix URLs (see `docs/information-architecture.md`).
- `[MVP]` Accessibility baseline: semantic HTML, WCAG AA contrast, keyboard nav, alt text required in the CMS form for covers and logos, and images without it dropped at build. Pictures pasted into body text can't be described in the CMS, so they're marked decorative (`alt=""`, `src/lib/image-alt.mjs`).
- `[MVP]` **Editor's guide**, in plain language, for the incoming exec — a Google Doc in the NUS-owned Drive by default.

### Fast-follow — after launch, before end of term

- `[Fast-follow]` **Electives explorer:** filterable/searchable table from an electives collection (likely Pages CMS's spreadsheet-style `datagrid`). Highest-value feature for students; deferred only because the source data needs cleanup first.
- `[Fast-follow]` Email export view (`/news/[slug]/email`).
- `[Fast-follow]` ~~Past councils (same council collection, filtered by a different term — nearly free once the roster exists).~~ **Built 2026-12-30**, see §12.
- `[Fast-follow]` Meeting minutes index (links to Drive folders by term).
- `[Fast-follow]` Events / calendar — **only if** a council member commits in writing to maintaining it. The current one died in 2024.
- `[Fast-follow]` Site search via Pagefind.

### Later

- `[Later]` ESP integration with a real subscriber list.
- `[Later]` Instagram feed. The existing embed is fragile and Meta's free options are unreliable; the CMS-managed homepage gallery may serve better.
- `[Later]` Any user-generated content: elective reviews, Q&A, comments. Requires a moderation plan first.
- `[Later]` **French translation of the site.** Out of scope now, but the likeliest thing to come back given the Quebec context and the club's own EN-FR dictionary project. Stable filenames as keys and Astro's i18n routing keep the door open; adding it later is a content and routing job, not a rebuild.
- `[Later]` Note-Taking Club archive. Content is from 2018–19; confirm it's worth migrating at all.

---

## 8. Key decisions log

| # | Decision | Rationale |
|---|---|---|
| 1 | ~~Notion as CMS, not a git-based CMS~~ → **Content in the repo, edited through Pages CMS.** Reversed 2026-10-11 | **The original rationale rested on two things that turned out not to hold.** "Notion is a tool they already use" was never verified, and nothing in the content inventory shows the club using it: they run on Google Drive, MS Forms and Instagram. And "a git-based CMS requires a GitHub account per exec" is no longer true: Pages CMS invites editors **by email, with no GitHub account**. Meanwhile Notion was the costliest part of the plan. **Four of the five Landmines** in `MAINTENANCE.md` (expiring S3 image URLs, the committed cache, the public deploy hook, the cron GitHub silently disables) existed only because content lived outside the repo. Most of the remaining work was Notion plumbing. Publishing took two steps by design ("I published it and it's not showing up" was troubleshooting row 1). The free plan caps a workspace at 1,000 blocks once a second member joins. The API had already reshaped once (decision 14). Switching cost almost nothing because no Notion workspace had been created yet. **Cost accepted:** Pages CMS is a small single-maintainer project, and its collaborator list lives in its own database. Both are bounded. The content is plain files in the repo, so losing the editor means rewriting one config file for Sveltia/Decap, not migrating content; and the collaborator list is copied into `MAINTENANCE.md`. |
| 2 | Astro, static output, no server | Free hosting, no runtime to maintain, nothing to patch. A static site left alone for two years still works. |
| 3 | ~~Netlify over Cloudflare Pages~~ → **Cloudflare Pages.** Reversed 2026-09-29 | **The original rationale was factually wrong.** It claimed apex support "via an A record with GoDaddy DNS unchanged," but `mcgillnus.ca` does not use GoDaddy DNS — its nameservers are Wix's (`ns4/ns5.wixdns.net`), and GoDaddy is only the registrar. Today's DNS therefore dies with the Wix subscription, so **a nameserver move is unavoidable on any host** and Netlify's supposed decisive advantage never existed. Two further findings settled it: Netlify's free tier is now credit-based (300 credits/mo, 15 per production deploy ≈ 20 deploys, shared with bandwidth) and **pauses the site when credits run out** — disqualifying for a project whose whole premise is surviving neglect. Cloudflare Pages gives 500 builds/mo and unlimited bandwidth, and exceeding the cap stops *builds*, leaving the site up. It also puts DNS and hosting in one NUS-owned account. **Cost accepted:** nameservers move to Cloudflare, and the live `MX` record (`mail.mcgillnus.ca`) must be recreated or club email breaks. **Done 2026-12-26:** DNS is on Cloudflare, with the `MX` and mail records in place (`MAINTENANCE.md` → The domain and its DNS). |
| 4 | ~~Committed Notion cache, build never hard-fails~~ → **Retired 2026-10-11** with decision 1 | The cache guarded against an unreachable API. With content in the repo there is no API to be unreachable. What survives is the principle: **the site goes stale, never down.** It is now carried by Cloudflare keeping the last good deploy when a build fails, by schemas that are never stricter than the CMS form, and by soft checks that drop one bad value instead of failing. See §4. |
| 5 | English only; no French for MVP | Removed from scope by the client. Cuts roughly a third of the build and all translation-commissioning work before an October deadline. |
| 5a | A stable key per entry, kept anyway → **now the filename** (updated 2026-10-11) | Without stable identifiers, adding French later means reissuing them across every collection and every URL. In Notion that needed a `Key` column on every database. In files, **the filename is the key**: set once from the title, slug or term+role when the entry is created, and locked by `operations: rename: false` in `.pages.yml`. Editors no longer type a key they could get wrong. A French entry would be `fr/<same filename>`. |
| 6 | UI strings in repo config, not the CMS | Nav labels and button text belong to the developer, and execs shouldn't be able to break navigation. **Facts about the club** — address, office hours, social handles, the current council term — are not UI strings and live in Site settings (`src/content/settings.json`, decision 12). The test: if changing it changes what a control *says*, it's a UI string; if it changes what the club *is*, it's content. |
| 7 | Newsletter email = copy-paste export, not an ESP | Avoids CASL obligations on a rotating student council; McGill's listserv already reaches the full audience. |
| 8 | Mistreatment form stays on Microsoft Forms | Sensitive disclosures must not pass through student-run infrastructure. |
| 9 | Council term as a field, not a new collection per year | Makes "Past Councils" free and makes the annual rollover a filter change instead of a migration. |
| 10 | Everything (repo, the Pages CMS install, Cloudflare, the domain) must end up NUS-owned | Personal accounts are the single most common way a club site dies. See `docs/migration-checklist.md`. **The Figma design file is the exception** (2026-11-08): it can stay in a personal account, because it is no longer the record. `DESIGN.md` and `src/styles/global.css`, both in the repo, are. Losing the Figma file would lose a workbench, not the design. |
| 11 | Sponsors, Note-Taking Club, and Calendar all archived — not migrated, not rewritten | Confirmed 2026-08-03. Each was stale in a way no rewrite fixes: Sponsors is bound to a departed coordinator and 2024 events, NTC is seven years old, the Calendar has no owner. Cutting all three removes the site's three worst staleness liabilities before launch rather than after. |
| 12 | Informational pages, the homepage gallery, and site settings are all editable in the CMS — not developer-only | Decided 2026-08-03. **Reverses the earlier "static informational pages" wording in §7.** Leaving About, Fees, Governance, ISoN, Elections, and Contact in the repo would mean the pages that change most predictably — Elections annually, Fees by referendum, ISoN whenever McGill's page moves — need a developer nobody is guaranteed to have. That is failure mode #1 from §1, rebuilt on purpose. The infrastructure cost is near zero: three more entries in `.pages.yml` and `src/content.config.ts`. **Updated 2026-10-31:** ISoN is no longer one of these pages. It was links to McGill's own site, the student handbook (already a resource), the grad students' association, and contacts for roles the council no longer has, so it became two Resources entries. Five pages remain. |
| 12a | Page routes are a fixed set in the repo; execs cannot create pages | Keeps decision 6's boundary intact. Now enforced by configuration, not code: the **Pages** collection in `.pages.yml` has `create`, `rename` and `delete` switched off. Editors change what a page *says*; they cannot change a URL, orphan a page outside the nav, or 404 their own work with a slug typo. File path still equals URL, so the `MAINTENANCE.md` repo tour stays true. Adding a seventh page is a small code change, deliberately. |
| 13 | The Land Acknowledgement and Truth & Reconciliation statement stay in `src/config/`, never exposed in the CMS | Both are verbatim texts that must not be edited, paraphrased, or "improved." Everything else on this list was made editable; these two are excluded for exactly that reason. Exposing them in `.pages.yml` would give every future exec an edit button on text that must not change. |
| 14 | ~~Notion API pinned to `2025-09-03`; the build resolves data sources itself~~ → **Retired 2026-10-11** with decision 1 | There is no Notion API in the build any more. Kept in the log because the data-source change it records (Notion reshaping its API under a pinned client) was one of the reasons for leaving. |
| 15 | ~~"Publish now" is a page with a button (`/publish`)~~ → **Retired 2026-10-11** with decision 1 | Every Save in Pages CMS is a commit, and every commit is a build, so there is nothing to press. The public deploy hook, the `/publish` page and the 6-hourly GitHub Actions rebuild (plus its keepalive hack) are all gone. So is the risk this decision accepted: a public URL anyone could use to burn the build allowance. |
| 16 | CI gates code; content bypasses it by design | Decided 2026-10-13. `.github/workflows/ci.yml` runs `npm run verify` (typecheck, build, image check, `tests/`) on every PR and every push to `main`. The "Protect main" ruleset requires a PR and a green `verify` for every change, with **Pages CMS on the bypass list**, because the CMS commits straight to `main` and has no pull-request mode. Gating content too would mean either a merge step for editors (two-step publishing again) or no CMS. Content is made safe a different way: the CMS form validates on save; `tests/cms-contract.test.mjs` guarantees the form is never looser than the build schema; soft problems drop one value rather than failing; a failed build leaves the last good deploy live. Any rule change to the ruleset must keep the bypass, or publishing stops (`MAINTENANCE.md` Landmine 3). **The bypass covers only the app's own identity** (found 2026-10-19). Pages CMS uses it for email-invited collaborators, but anyone signed in to the CMS with GitHub writes as themselves and is blocked like any direct push. That is the intended split: editors are email collaborators; maintainers change things through PRs. |
| 17 | **Visual direction: "Desk by the Window", in the darker palette.** Chosen 2026-10-30; replaces "The Desk" (accepted 2026-08-03, details since lost) | Chosen by the club after four rounds of side-by-side mobile homepages in Figma. Rejected along the way: a campus newspaper, a ward whiteboard and a registrar's ledger (August); Class Chat, Help-Desk Signs and Mixtape J-Card (October). **What it is:** the two directions the club liked, combined. From **The Desk**: index-card tab dividers are the navigation, posts sit on ruled index cards, the latest post gets one sticky note, washi tape holds photos, a lanyard badge is the site header, and handwriting appears only as margin asides. From **Mont Royal Poster**: a window across the top of the homepage looks onto a flat-ink Mont Royal scene that changes with the term (fall, winter, summer), **from the visitor's date** (January–April winter, May–August summer, September–December fall; `src/lib/season.mjs`). This replaced "driven by `currentTerm`" on 2026-11-01: `currentTerm` holds a council year ("2025-2026"), so it can't say which season it is. The page is built with the build date's season and a tiny inline script corrects it before first paint, so with JavaScript off it shows the season of the last build. `?season=winter` (or `fall`, `summer`) previews any season. **Palette** (asked for "slightly more professional"): navy cutting mat `#1C2638`; white index cards with ink `#1A1F2B` and pen `#1F3A6B`; fixed tab colours News `#8C2F39` (oxblood), About `#C99A2E` (mustard), Get involved `#2F5D50` (forest), Resources `#3D5A80` (slate). The sticky note and tape take muted seasonal colours. **Type:** Bricolage Grotesque for everything read, Gochi Hand only for asides. **Rules that come with it:** the tabs never change colour with the term; nothing that has to be read is tilted; one sticky note per screen; no "today" or "new" labels, because the site only rebuilds when someone saves, so they would go stale in a quiet month (use real dates; "latest" is always true); the changing scene never stands in for fresh posts. **Cost accepted:** the window spends the top quarter of the first screen before any news, so it stays a header and never grows into a hero; three window scenes have to be drawn well; and the darker palette leans toward the "polished" result the design brief calls a failure, so the handwriting, tape and sticky note must survive any later trimming. **Where it is recorded:** the August direction was lost because it lived only in a chat session, and the Figma file is in a personal account (decision 10). So the record is in the repo: **`DESIGN.md`**, written from the built site on 2026-11-08, describes every component and restates these rules, and `src/styles/global.css` holds the values. This row keeps the reasons. |

---

## 9. Open questions — do not invent answers

- ~~🔴 **URGENT: the domain expires `2026-11-01`.**~~ **Renewed.** The .ca registry shows it registered until `2027-11-01` (checked 2026-12-23). **Still to confirm:** who holds the GoDaddy login, whether auto-renew is on, and whether renewal is tied to a student's card. Until those have answers, this is still Landmine 1 in `MAINTENANCE.md`.
- ~~🔴 **UNCONFIRMED: the domain no longer shows the club's site.**~~ **Resolved 2026-12-26.** From October the domain showed only Wix's error page. It now serves this site from Cloudflare (§12, Status 2026-12-26). The old Wix site's text was imported on 2026-10-21. The Wix site itself still opens at `https://nusnursing.wixsite.com/website/<old-path>` (checked 2026-12-26), but it could disappear at any time, and some files exist only there: see "Extract from Wix" in `docs/migration-checklist.md`.
- **Gaps found in the Wix import (2026-10-21).** Not invented, so each is either blank or a placeholder until the council supplies it:
  - NPMP and VASC have no description on Wix (their cards show a name only), so their card text is empty.
  - Neither the 21st Century Fund page nor the EN-FR dictionary link shows a date; both posts carry 2026-10-21 as a placeholder.
  - The NUS Athletic Committee has one line and a link to a 2024 Instagram post, nothing more.
  - Seven PDFs (the Constitution, four sets of by-laws, the SSMU-NUS memorandum and the by-laws linked from Elections) and the Council Structure diagram are on Wix's servers only. The Governance page lists the documents by name, without links, until they are on the NUS Drive.
    - **Found 2026-10-30:** the club's public Drive (folder `Documents + logos`) now has `[UPDATED] 2026-2027 NUS Constitution.pdf` and `[UPDATED]2026-2027 Financial By-laws.pdf`, plus `NUS Council Structure.png`. Governance can link these. Not done yet; it's a content edit in the CMS once the council confirms they're final.
  - The homepage gallery had 14 photos with no captions, descriptions or dates. 11 were imported on 2026-10-31 with descriptions written from what each shows; their captions and terms are blank for the council to fill in. The other three (JIIQ 2019, a 2019 frosh, CUCOH) are small 2019 Facebook copies, left out on purpose, and are only on Wix.
  - No field holds the homepage mission paragraph or the Executive/General Council intro sentences. The Past Councils rosters (2017–18 to 2024–25) weren't imported. All of these die with Wix.
- **To confirm:** who uses email at `mcgillnus.ca`, and whether it works. The `MX` record and the mail server's address (`69.195.124.181`, a Bluehost server) were recreated in Cloudflare unchanged, but no test message is on record.

- ~~**To decide:** Which content gets cut.~~ **Resolved 2026-08-03:** Sponsors, Note-Taking Club, and Calendar are all archived. See §8 decision 11.
- ~~**To confirm:** Access to the original logo files and a photo asset folder.~~ **Resolved 2026-08-03:** both confirmed in hand — vector logo originals and the event photo library. Design may commit to real imagery.
- **To decide:** Whether the NUS has, or will create, an organisation-owned GitHub account. It now matters more than before: it owns the repo, which holds all the content, **and** it installs Pages CMS, which controls who can edit (`MAINTENANCE.md` Landmine 3). Build proceeds on personal accounts; transfer is a launch blocker, not a nice-to-have.
- ~~**To verify: the Pages CMS spike.**~~ **Passed 2026-10-14** on the `pages-cms` branch (PR #1).
  - **Confirmed:**
    - the app installs and reads `.pages.yml` from a branch;
    - a post saves with its cover as `../../assets/uploads/…` and builds;
    - the six pages can't be created or deleted;
    - an email-only collaborator (no GitHub account) can sign in and edit;
    - CI passed on every CMS commit.
  - **Found and fixed:** date fields auto-filled today's date (now `default: ""`, enforced by the contract test); a large cover rendered at full width (now `image.layout: 'constrained'`, enforced by the build test).
  - **Found, worked around:** no duplicate action, so the council rollover is entered by hand (runbook updated). **Since added:** Pages CMS 3.0 (2026-12-01) has **Duplicate**, and the runbook uses it.
  - **Images inside post text (2026-10-20):** the CMS uploads a pasted image to `src/assets/uploads/` and writes a correct relative path, and it builds. But it sets the alt text to the **filename** (`image.png`) with no way for editors to change it. Fixed by treating such images as decorative (`src/lib/image-alt.mjs`, enforced by the build test), and steering meaningful photos to Cover image through the field help text.
  - **Watch for in step 5:** the trial post was first saved as a draft and didn't appear. Whether the **Published** toggle is easy to miss is exactly the hesitation step 5 exists to catch.
  - The `notion-phase0` branch stays as a record of the alternative; it is no longer the fallback plan.
- **To confirm after PR #1 merges:** one save in Pages CMS on `main` lands as a commit while the "Protect main" ruleset is active (turned on 2026-10-14, with Pages CMS, GitHub App id `866529`, on the bypass list). It is the one path the trial couldn't test from a branch.
- **To decide:** Whether an exec will commit *in writing* to maintaining an events calendar. Decision 11 archives the dead 2024–25 page; it does not authorise a replacement. Still governed by §7 — if nobody owns it, don't build it.
- **To confirm:** That the council is content shipping English-only, given the Quebec context and that some BNI content and the club's own dictionary project are francophone-facing. Not a blocker — just make sure it's a decision they've made rather than one they inherit.
- **To confirm:** That the club can use the McGill listserv for newsletter distribution as described in §6.
- **To confirm:** Source and shape of the electives data before building the explorer.

---

## 10. Commit messages

Every commit follows [Conventional Commits 1.0.0](https://www.conventionalcommits.org/en/v1.0.0/), and so does every PR title, because a squash merge turns the title into the commit. The exception is the commits Pages CMS makes when someone saves. They keep the CMS's own messages, because editors never type a message. For the same reason, don't add a commit-message check to CI: it would fail every editor's save.

```
<type>(<scope>): <summary>

<body: what changed and why, wrapped at 72>

<footer: BREAKING CHANGE, Refs #12, then Co-Authored-By last>
```

**Type** (required, lowercase):

| Type | Use for |
|---|---|
| `feat` | something a visitor or editor can now see or do: a page, a section, a CMS field |
| `fix` | something that was wrong for a visitor or editor, now right |
| `docs` | `CLAUDE.md`, `MAINTENANCE.md`, `docs/`, code comments |
| `style` | code formatting only. **Not CSS:** a visual change is `feat` or `fix` |
| `refactor` | code that changes nothing a visitor or editor would notice |
| `perf` | faster pages or smaller output |
| `test` | `tests/` and fixtures only |
| `build` | `package.json`, `astro.config.*`, dependencies |
| `ci` | `.github/workflows/` |
| `chore` | anything that fits none of the above |
| `revert` | undoing an earlier commit |

**Scope** (optional): one lowercase word naming the area, e.g. `news`, `council`, `resources`, `involved`, `pages`, `gallery`, `settings`, `cms` (`.pages.yml`), `redirects`, `design`. Leave it out of a change that cuts across areas instead of inventing one.

**Summary:**
- imperative, lowercase, no full stop. It should complete "If applied, this commit will …"
- the whole first line is at most 72 characters (GitHub truncates there); aim for 50
- one logical change per commit. If the summary needs "and", it's probably two commits

**Body:** skip it when the summary says everything. Otherwise leave a blank line after the summary, wrap at 72, and say *what* and *why*. The diff already shows *how*.

**Breaking changes:** add `!` before the colon and a `BREAKING CHANGE: <what breaks, what to do>` footer. In this project that means removing or renaming a public URL without a redirect, renaming a CMS field, or tightening a schema so existing content files no longer build.

**Examples:**

```
feat(council): add roster page filtered by current term
fix(pages): keep pasted images inside the column
docs: record the Desk by the Window direction
ci: run verify on every PR and push to main
feat(cms)!: rename post field "summary" to "description"
```

```
fix(redirects): send /listserv to Contact

The listserv sign-up was a Wix form and goes with Wix, so /listserv
pointed at /submit/, which was never built. Contact now tells
students to email the club instead.
```

---

## 11. Documentation upkeep — standing rules

Two audiences, two documents, and they must not be merged:

- **Editors** (council members, non-technical, rotate annually) → the **editor's guide**, a Google Doc in the NUS-owned Drive. Never mentions git, the terminal, or a file path.
- **Maintainers** (whoever inherits the repo — likely a student, not a professional developer, possibly with no way to contact the original author) → **`MAINTENANCE.md`** at the repo root.

`MAINTENANCE.md` is the handover artifact. It is the difference between a successor who ships a fix in an afternoon and one who gives up and puts the site back on Wix. Treat it as a deliverable with the same weight as the code.

**Standing instructions — apply these without being asked:**

- When you **change the repo structure** (add, move, or rename a directory in `src/`), update the repo tour in `MAINTENANCE.md` in the same change.
- When you **add a recurring task** a maintainer will need to perform, add a runbook entry.
- When you **discover a non-obvious failure mode**, add it to the troubleshooting table or Landmines — whichever fits.
- When you **resolve a `_TODO_`** in `MAINTENANCE.md`, fill it in rather than leaving it for later. Those placeholders exist because the structure didn't exist yet at planning time; each one is a gap a future maintainer will fall into.
- When you **change or reverse a decision** in §8, update the log entry with the new reasoning. A decisions log that has quietly stopped being true is worse than no log at all.
- Bump **Last reviewed** at the top of `MAINTENANCE.md` on any edit.

Write `MAINTENANCE.md` for someone competent but unfamiliar, working alone, possibly at 11pm before a deadline. Explain *why*, not just *what* — a maintainer who doesn't know that `src/content/` *is* the website will treat it as disposable, and a maintainer who doesn't know why image paths are relative will "tidy" them and break every image without a single build error.

---

## 12. Phase 0 — build this first

**Riskiest assumption:** that a nursing exec with no technical background can publish a post from Pages CMS and see it live on the site without asking for help.

Everything else in this project is conventional static-site work. This one loop is the product. Validate it before writing a single component or making a single design decision.

The thinnest slice:

1. Define a `posts` collection in `src/content.config.ts` and mirror it in `.pages.yml`.
2. Scaffold Astro. Render a bare, unstyled index and `/news/[slug]` from the collection.
3. Deploy to Cloudflare Pages on a `.pages.dev` subdomain, building on push.
4. Install the Pages CMS GitHub App on the repo and invite a council member as an email collaborator.
5. **Hand it to a council member. Watch them publish a post. Say nothing.**

If they get stuck, the CMS choice is wrong and it's cheap to change now. If it works, the rest of the build is execution and the October deadline is realistic.

Do not skip step 5.

### Status — 2026-10-14

**Switched from Notion to Pages CMS** (decision 1). Steps 1 and 2 are **built and verified locally**: all MVP collections are defined in `src/content.config.ts` and `.pages.yml`, plus the index and `/news/[slug]`. Typecheck is clean and the build needs no environment variables. `npm run verify` passed against throwaway fixtures (since removed) covering:

- the cover and Markdown-body images were optimised to `/_astro/*.webp`;
- drafts stayed out;
- an external-link post got no page;
- the duplicate-slug, missing-description and `javascript:` link cases each dropped the bad value with a warning;
- blank optional fields parsed cleanly;
- an unprocessed `/src/…` image path made `verify` fail;
- a bad slug failed the build with a message that names the file and field.

**CI added 2026-10-13** (decision 16). `npm run verify` now also runs `tests/`: a contract test between `.pages.yml` and the schemas, and a build test against `tests/fixtures/content/`. Each was proven to catch a deliberate regression.

**Step 4 done 2026-10-14:** Pages CMS is installed, and the trial passed (§9).

**Step 3 done 2026-10-20:** the site is live at https://mcgill-nus.pages.dev, from a Cloudflare Pages project in the NUS-owned account (`nus.nursing@mail.mcgill.ca`), with the deploy-failure alert on. The whole loop (an email collaborator saves in Pages CMS → commit to `main` → Cloudflare build → live page) was tested end to end.

**Step 5: treated as done, by the user's decision on 2026-10-21.** This records a decision, not a session observed in this project: nothing here shows how a council member got on when publishing without help. The decision lifts this section's hold on building components and pages. The machine working is still not the same as the bet being validated, so record the session's findings here when there are some.
- **Where the council member hesitated:** _TODO. Note especially whether they missed the **Published** toggle (see §9, "Watch for in step 5")._

### Status — 2026-10-21

**The six informational pages are built** (branch `feature/info-pages`):

- **Routes.** One route file each: `src/pages/about/{index,fees,governance,ison,elections}.astro` and `src/pages/contact.astro`. Each only names its content file. `src/components/InfoPage.astro` renders the heading as the only `<h1>`, the search description as the meta description, and the text below. There is no catch-all route (decision 12a).
- **Nav.** Labels are in `src/config/nav.ts` and addresses in `src/config/routes.ts`. A plain nav in every header shows Home, About (Fees, Governance, ISoN, Elections) and Contact. The 404 page suggests the same top-level links.
- **Build-log notes**, never failures, from `src/lib/content.ts`:
  - a page last checked over a year ago;
  - one line listing pages never checked (all six today);
  - a filename-only alt text in a page's text, which `src/lib/image-alt.mjs` makes decorative, as in posts;
  - a page file with no route.
- **A missing page file** fails the build, naming the file.
- **Anchors.** `tests/redirects.test.mjs` checks that every `#anchor` redirect to one of the six pages matches a heading. `/nus-council-meetings` depends on Governance's *NUS Meeting Minutes* heading.
- **Found and fixed:** Astro adds its image stylesheet (the rule that keeps an image inside the column) only to pages that import `astro:assets`. A picture pasted into a page's text would have shown at full size. `src/layouts/Base.astro` now imports it for every page; the committee pages would have hit the same bug.

The page text is the Wix import, unedited. Rewording it is the council's job, in the CMS.

### Status — 2026-10-30

**The council roster, resources directory and Get Involved pages are built** (branch `feature/roster-resources-involved`). Those were the last MVP sections without pages, and they make the old Wix redirects to them land.

- **Routes.** `/about/council/`, `/resources/`, `/involved/`, and `/involved/<slug>/` for each committee without an external link (8 of 11; NPMP, VASC and Athletic link out). All four are in `src/config/routes.ts` and the nav.
- **Council term.** Site settings now says `2025-2026`, the council the club says still stands. `src/lib/settings.ts` reads Site settings and never fails the build. If the current term has no entries, `src/lib/council-term.mjs` shows the newest term that has some, and the heading always names the term shown. That was tested on the real content while the setting still said `2026-2027`.
- **Resource anchors are filenames,** so `/general-8` now redirects to `/resources/#student-mistreatment-policy`, and `tests/redirects.test.mjs` checks it.
- **Images.** 22 headshots and 10 committee logos, from the club's public Drive, shrunk (uploads went from 376K to 4.4M) with location data stripped. Each headshot was paired by the club's own Wix record, which holds the member's name and the photo's filename, then checked against the photo Wix showed. Two choices to confirm with the council:
  - the Drive has a second, different photo named after Sophie Bujold (striped shirt); the site uses the one Wix showed;
  - Wix showed a "Grad Committee 2025" logo that isn't on the Drive; the site uses the Drive's undated `Grad committee.png`.
- **Found and fixed:** Astro never enlarges an image, so a photo smaller than 400×500 kept its own shape. Rules in `CouncilMember.astro` and `CommitteeLogo.astro` now hold every photo to 4:5 and every logo to a square. Separately, a link pasted as its full address pushed two committee pages sideways on a phone; `Base.astro` now wraps long words.
- **Build-log notes**, never failures: an email that isn't an address, a resource link that isn't `https://` or a page on this site (including `//other-site`, which the CMS form allows, and `/<tab>/other-site`, which browsers read the same way), resource links never or long ago checked (all fifteen today), and committees with no short description (NPMP and VASC).

### Status — 2026-10-31

**The page structure was simplified further, rather than copied from Wix** (branch `structure/simplify`). The IA had already dropped Wix's catch-all "More" menu, merged three governance pages into one, and archived Sponsors, Calendar and the Note-Taking Club. Three more changes:

- **The homepage is the News tab.** No separate `/news/` list until posts outgrow the homepage. The nav is now News · About (Council, Fees, Governance, Elections) · Get involved · Resources · Contact. Decision 17's tabs cover the first four; Contact stays by choice.
- **No `/submit/` page.** The Wix listserv form was a Wix form, so it goes with Wix. `/listserv` redirects to Contact, which now says to email `nus.nursing@mail.mcgill.ca` instead of pointing at a form that no longer exists.
- **ISoN became two resources** (the school and the NGSA), and its old address redirects to the school's entry. The page's two "Academic Affairs Coordinator" emails were dropped: those roles aren't on the council (decision 12, updated).

Found on the way: five Wix redirects pointed at `/news/` or `/submit/`, which were never built, so they showed "Page not found". A new test in `tests/build.test.mjs` checks that every redirect to a fixed page lands on a built page.

**Still for the council:** the Elections page is titled "2026-2027 Elections" and opens with the Winter 2026 call, so it's already out of date, and the vacant-seat card links to it. The suggestion is a page that doesn't expire (how elections work, who to ask) with each year's call published as a post.

**Unrelated to code and more urgent than any of it:** `mcgillnus.ca` expires **2026-11-01**. See §9. (Since renewed, to 2027-11-01.)

### Status — 2026-10-31, the homepage

**The homepage is the newsletter** (branch `feature/homepage`), still unstyled. From the top:

- **The lead post:** the pinned post, or else the newest, with its cover and summary. It has no "Latest" label, because a pinned post may not be the newest (decision 17).
- **Featured:** the posts marked Featured, at most four, counting the lead. A fifth shows under More news, and the build log names it. Each shows its date and summary, as under More news (added 2026-11-02).
- **More news:** every other post. Each post appears on the homepage exactly once.
- **Photos:** Homepage photos from the current council term, plus any with no term. The newest term with photos stands in until this term has some. Without photos the section isn't shown.
- **The Land Acknowledgement and the Commitment to Truth & Reconciliation,** in full, last. `tests/build.test.mjs` holds its own copy of both texts, so editing either one in `src/config/` fails CI (decision 13).

**11 of the 14 Wix gallery photos are imported** (§9). Two of the Wix originals carried GPS coordinates; every photo was re-saved without metadata.

The real homepage today: the 21st Century Fund leads, and the EN-FR dictionary is Featured. Both posts carry the same placeholder date (§9), so which one leads comes from file order.

### Status — 2026-11-01, the footer

**Every page now ends with a footer** (branch `feature/footer`), still unstyled: the contact email, office address, office hours and the four social links from Site settings, then a link to the Land Acknowledgement.

- **A link, not a short form.** The IA asked for a "short form" of the Land Acknowledgement. A shortened verbatim text is a paraphrase (decision 13), so the footer links to the full text on the homepage (`/#land-acknowledgement`) instead.
- **Social links have no defaults any more.** An empty one is hidden, so the council can drop a network without a developer; a default would have brought it back every time. One that isn't `http(s)` is hidden too, with a build-log note: a `javascript:` link typed into Site settings would otherwise run on every page. The CMS help text on each field says so.
- **The contact email is checked too:** one that isn't an address falls back to the default, with a note, as a blank one already did. The link and email rules moved to `src/lib/links.ts`, shared with `src/lib/content.ts`.

**For the council:** the Contact page's text has the office address typed into it, and the footer now shows the one from Site settings. Moving the office means changing both.

### Status — 2026-11-05, design sign-off

**The club agreed to every recommendation** in the sign-off document (`NUS website design sign-off`, a Google Doc sent through the club's one contact): all ten questions in Part 1, and no objection to Part 2. The Figma screens are signed off, so styling PRs 2–4 can be built from them. The document is in a personal account (decision 10), so what it settled is written down here.

**Part 1, as agreed:**

1. On a laptop the page stays a sheet-wide column (720px sheet, 672px text), centred on the navy mat.
2. Every laptop page has the full window across the top (236px, about 30% of the first screen); it stops growing above 1280px so the view never crops. On phones, pages other than the homepage keep the short strip.
3. Homepage photos: three to a row on laptops, two on phones.
4. Council on laptops: two cards side by side, each as wide as on a phone.
5. The handwritten "Fun fact!" on council cards and "you?" in the open seat's empty photo frame stay. With the "latest!" / "pinned" sticky, they are the only handwriting on the site.
6. Jump links under the heading on Council (Executive, General) **and on Resources** (one per category).
7. Posts that are just a link: the title is the link, with the "opens somewhere else" icon right after its last word, then the summary, then the date.
8. Washi tape on Featured post cards only, not on More news.
9. No separate News page yet. At about 10 posts, the homepage shows the 6 newest and older ones move to `/news/` (§7).
10. Long email addresses in page text get reworded links ("email the Opportunities Coordinator"), with no code to break addresses after the @. The five Contact page links are a content fix for the council (Part 3).

**Part 2, going ahead:**

- The lanyard hangs left of the mountain, clear of the cross and mast.
- Contact is a white fifth tab on laptops, and stays the window button on phones, where it gets a thin white outline when current.
- The current tab is taller, joined to its page, underlined and `aria-current`: colour alone doesn't mark it.
- Tabs get a compact size below 390px, so "Get involved" fits at 320.
- On laptops, 404's white page has a thin top line so it doesn't read as Contact.
- On laptops, tabs, headings, cards and the footer share one left edge.
- News, Get involved and Resources keep their h1, visually hidden: the tab already says the name.
- Every post card keeps "Read the post →" as a cue; the title is the link.
- The date sits above the title on the lead post, and under the summary on the others. Dates are written in full everywhere.
- On phones, a council card with a long role puts the name and role under the photo; at 320 every card does.
- On committee pages the Instagram icon sits at the card's right, and a long name wraps.
- Text pages get a little more space above a heading that follows a paragraph.
- 404: more room between its links, a full stop after "sick", and the emoji hidden from screen readers.

**Still with the council:** Part 3 of the document, about 40 fixes to the site's text for whoever edits it in Pages CMS (the two posts' real dates and the EN-FR summary, the Contact page's links and duplicated address, Fees, Resources, committee links, five slips in council entries, the Elections page suggestion from 2026-10-31). None holds up the build. The document also asked for the NUS logo file, and the covering email asked who holds the domain's GoDaddy login (§9). Neither answer is recorded here yet.

### Status — 2026-11-06, the window and tabs

**Styling PR 2 is built** (branch `feat/design-window`): the window header, the tabs over the stack of sheets, the About sub-index, the footer on the mat, and the 404 page, from the signed-off Figma components.

- **The footer came forward from PR 4.** It sits on the mat this PR brings in, and unstyled it would have been ink on navy.
- **Every page stays readable before its cards arrive** (PR 3–4): text on a sheet takes the sheet's colour (`--on-sheet`, white, or ink on mustard), and headings and links inherit it.
- **The badge is text only** until the council sends the logo file, which the sign-off document asked for. The Figma badge shows an empty slot for it.
- **Found and fixed:** a component's own `box-shadow` (tab, chip, badge) replaced the white half of the two-tone focus ring, leaving an ink line that vanished on the dark tabs. The ring is now `!important` in `global.css`.
- **The scenes' source is `scripts/scenes.mjs`**, moved into the repo from a personal folder.
- **The term label follows the visitor's real date**, not `?season=`, so a winter preview in November still says "Fall term".

### Status — 2026-11-08, the homepage and post page

**Styling PR 3 is built** (branch `feat/design-news`): the homepage's post cards, sticky note, taped photos, verbatim cards and empty state, and the post page's card, from the signed-off Figma components.

- **The sticky is always true.** `getHomepagePosts` now also says whether the lead has the newest date. The sticky reads "latest!" if so, and "pinned" if a pinned post leads ahead of a newer one.
- **The whole card is the title link.** "Read the post →" is a cue hidden from screen readers, so each post is still one link (the "exactly once" test is unchanged). Titles under Featured and More news are `h3`s.
- **The lead's cover sits under the red line,** above the summary, as on the post page. The Figma component put it at the top of the card, where the sticky would cover it. No real post has a cover yet.
- **The post page shows a cover whole.** The lead card crops it to 16:9; the post page doesn't, because a flyer's text matters.
- **The sticky sits 2px left of the signed-off position,** so its tilted corner ends inside a phone screen instead of 1.5px past it. Nothing clips overflow, so a real overflow elsewhere still shows up as sideways scroll.
- **Gallery images are sized for their real column** (194px on laptops, half the screen less the margins on phones), not the 672px text column. Browsers were fetching three to four times the pixels.
- Checked in Chromium, Firefox and WebKit at 320, 390 and 1280, plus builds with no posts and with 12. At 320, "Fall by-election: U0 BScN Representative" no longer breaks mid-word.

### Status — 2026-11-08, council, Get involved, resources and info pages

**Styling PR 4 is built** (branch `feat/design-sections`): the council cards, the committee cards and pages, the resource cards, the five info pages, and the empty states of Council, Get involved and Resources, from the signed-off Figma components.

- **Jump links** ("On this page") sit under the heading on Council and Resources (sign-off 6), in the sheet's text colour. A resource category's anchor is `#category-<name>`, so it can't clash with an entry's, which is its filename. A test checks that every jump link lands on the section it names.
- **Headshots are taped to their card,** as in the Figma component, and requested at 192×240 for a 96×120 slot (they were 400×500). Committee logos keep their 240px file and show at 64px on a card, 96px on a page.
- **Emails break after the @** (sign-off 10), through `EmailLink.astro`, on council cards and committee pages. The footer's address is unchanged.
- **Contact takes the Page surface:** its text lies on the white sheet, not on a card.
- **Found and fixed:** a list of cards is a grid, and a `1fr` column never narrows past its longest word, so one long word in a Wellbeing & Safety entry widened every card in that section by 36px at 320. The column is `minmax(0, 1fr)` now (`MAINTENANCE.md` troubleshooting).
- Checked in Chromium, Firefox and WebKit at 320, 390 and 1280 on every page this PR touches, plus a build with no council, committees or resources. No sideways scroll anywhere. Every council name wraps under its photo at 320 and none do at 390, and no role breaks mid-word. `/resources/#student-mistreatment-policy`, where `/general-8` redirects, lands with its card's top edge 8px into the window.

### Status — 2026-11-08, the design record

**`DESIGN.md` is written** (branch `docs/design-record`), from the built site with the `impeccable` plugin's `document`, then checked with its `audit`. It replaces Figma as the design record (decisions 10 and 17).

- **It names tokens, never values.** `global.css` holds every value and `tests/contrast.test.mjs` reads it from there, so a copied hex code in `DESIGN.md` could only drift. For the same reason its frontmatter has no tokens, and the plugin's `.impeccable/design.json` sidecar, which would copy every colour, isn't written.
- **The audit:** axe (WCAG 2.2 AA and best practice) found nothing on 12 pages (every fixed page, one committee page, the post page and "Page not found") at 390 or 1280. No page scrolls sideways at 320, 390 or 1280 in Chromium, Firefox or WebKit. The plugin's detector flagged one thing, the mat's grid, which is decision 17's cutting mat and so kept.
- **Found and fixed:**
  - One long word in a homepage photo caption widened its column to 316px and squeezed the other to 24px at 320. The gallery's columns are `minmax(0, 1fr)` now, as `.card-list`'s are.
  - One long word in a committee's name pushed its card 185px past the screen. The name may now shrink beside the logo.
  - The lead post's cover and a post page's cover load straight away instead of lazily, since both are in the first screen. No post has a cover yet.
  - The term label's tape used its own copy of the tape pattern; it uses `--tape` now (pixel-identical).
- **Found, and fixed in the next PR:** the stationery didn't follow a larger browser text size. This was first measured by setting the page's own font size from script, which overstated it: a real browser setting also moves the rem breakpoints. See the next entry for the real numbers.

### Status — 2026-11-08, larger text

**The stationery now follows a larger browser text size** (branch `fix/large-text`, stacked on `docs/design-record`). Some visitors set a bigger default font in their browser: Chrome's "Large" is 20px and "Very large" 24px. Type here is in rem, so it grew, but the boxes around it were fixed px.

- **Measured with the real setting** (Chrome's `Page.setFontSizes`, Firefox's font preference), which also moves the rem breakpoints: the compact tabs and the laptop layout switch at wider screens. Before the fix, in both browsers:
  - **20px:** the sticky's "latest!" ran off its note at every width, and pushed the homepage 13px sideways at 390. At 320 the tabs ran 45px past the sheet (29px of sideways scroll), and the phone strip's badge ended 10px below the header.
  - **24px:** the badge ended 37–47px below the header and covered the tabs by 23–33px at every width, laptops included. The tabs ran past the sheet at 320 (98px) and 390 (28px).
- **The fixes,** all exactly the signed-off design at the default size: every box and line of text on 12 pages at 320, 390 and 1280 is identical to before, to 1/64px.
  - **The header grows to fit the badge.** The badge is in the flow, 140px down (50px on the phone strip) with 30px (20px) under it, which is the old fixed height at 16px. The window keeps its height, so a bigger badge hangs below the sill. One `--badge-top` sets both the badge's place and the lanyard's length. On the strip it is "just under Contact", so the two still touch by 1px at any size instead of overlapping by 10px.
  - **Tabs that don't fit move up to a second tier** (`flex-wrap: wrap-reverse`), instead of off the screen. A second tier was chosen over a tab row that scrolls sideways, which at 320 cut off the current page's own tab ("Resou…"). Tab heights are in rem, so labels never outgrow their tabs.
  - **The sticky note is sized in rem,** so it grows with its handwriting, and the float that keeps the title clear grows with it.
- **Checked:** at 16, 20 and 24px, at 320, 390, 1024 and 1280, in Chromium and Firefox, nothing scrolls sideways or overlaps beyond that 1px touch. All 65 tabs sit on the sheet's floor in Chromium, Firefox and WebKit at the default size. `npm run verify` passes.
- **Left at 32px** (Firefox offers it; Chrome's largest preset is 24px): on a phone homepage the term label touches the badge, and at 320 a committee name whose last word is long scrolls `/involved/` 8px sideways (the last word is held to its icon, `MAINTENANCE.md` troubleshooting).

### Status — 2026-12-26, the domain

**The site is live at https://mcgillnus.ca.** DNS moved from Wix to Cloudflare between 2026-12-23 and 2026-12-26. The domain stays registered at GoDaddy.

- **Checked on the live domain:** `http://` and `www` addresses redirect to `https://mcgillnus.ca` and keep the rest of the address. All 29 old Wix addresses in `public/_redirects` land on the right page.
- **Every page names its `mcgillnus.ca` address as canonical** (`src/layouts/Base.astro`, from `site` in `astro.config.mjs`), because `mcgill-nus.pages.dev` still serves the same pages. `tests/build.test.mjs` checks every page.
- **The DNS records and the `www` rule exist only in Cloudflare,** so `MAINTENANCE.md` → The domain and its DNS lists them.
- **Not done:** a test email to the domain, the sitemap, and the rest of the Pre-launch and Handover lists in `docs/migration-checklist.md`.

### Status — 2026-12-30, past councils

**Each past council keeps its own page** (branch `feat/past-councils`). The council asked for an archive of 2025-2026 once 2026-2027 is up, and for a way to create pages. It didn't need one: every entry already has a term (decision 9), so decision 12a stands.

- **Changing Current council term is the whole job.** The new council takes over `/about/council/`, and the previous one moves to `/about/council/2025-2026/`, linked under Past councils at the end of the council page. One route file builds both.
- **A later term stays hidden,** so next year's council can be entered over several days before the switch.
- **A past council shows no emails:** role addresses now reach someone else, and cohort reps used personal ones. An empty seat says "Vacant" and doesn't link to Elections.
- **Folders are off in Pages CMS** (`subfolders: false`). An editor made one for the new council; the site ignores anything in a folder, and the CMS can't delete one.
- **Not done:** the 2017–18 to 2024–25 rosters, which are still only on Wix (§9). Entered in **Council** with their terms, they would get pages the same way.
