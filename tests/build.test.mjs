// Builds the real site against tests/fixtures/content (content written to be
// awkward on purpose) and checks the HTML that comes out. This is the test that
// catches a change to src/lib/content.ts or a route that quietly lets a draft,
// a bad link or an unprocessed image through, none of which fail a build.
//
// Each fixture is one case; the file names in tests/fixtures/content/posts/
// say which, and each fixture page's text says what it covers. To cover a new
// rule, add a fixture and a test here.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { parse } from 'yaml';
import { headingIds } from './lib/headings.mjs';

const outDir = mkdtempSync(path.join(tmpdir(), 'nus-fixture-build-'));
let log = '';

const read = (route) => readFileSync(path.join(outDir, route, 'index.html'), 'utf8');
const pageExists = (route) => existsSync(path.join(outDir, route, 'index.html'));
const imageTags = (html) => [...html.matchAll(/<img[^>]*>/g)].map(([tag]) => tag);
const main = (html) => html.match(/<main[^>]*>([\s\S]*)<\/main>/)[1];
const hrefs = (html) => [...html.matchAll(/<a href="([^"]+)"/g)].map(([, href]) => href);
/** The text as a reader sees it: tags gone, and the entities Astro writes turned back into characters. */
const plainText = (html) =>
  html
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&#39;/g, "'")
    .trim();

/**
 * The informational pages: content file → the folder its page builds to
 * (CLAUDE.md decision 12a; the addresses are in src/config/routes.ts).
 */
const INFO_PAGES = {
  about: 'about',
  fees: 'about/fees',
  governance: 'about/governance',
  elections: 'about/elections',
  contact: 'contact',
};

const fixturePageFile = (name) => `tests/fixtures/content/pages/${name}.md`;
const fixturePage = (name) => parse(readFileSync(fixturePageFile(name), 'utf8').match(/^---\n([\s\S]*?)---/)[1]);
/** Each fixture page's text holds one of these, so the test can tell where it ended up. */
const marker = (name) => `${name.toUpperCase()}-BODY-MARKER`;

/** The CSS a page loads: its <style> blocks and its linked stylesheets. */
const pageCss = (html) =>
  [
    ...[...html.matchAll(/<style>([\s\S]*?)<\/style>/g)].map(([, css]) => css),
    ...[...html.matchAll(/<link rel="stylesheet" href="([^"]+)"/g)].map(([, href]) => readFileSync(path.join(outDir, href), 'utf8')),
  ].join('\n');

/** Every .html file in the build, as [relative path, contents]. */
function allHtml(dir = outDir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return allHtml(full);
    return entry.name.endsWith('.html') ? [[path.relative(outDir, full), readFileSync(full, 'utf8')]] : [];
  });
}

before(() => {
  const result = spawnSync(
    process.execPath,
    ['node_modules/astro/bin/astro.mjs', 'build', '--outDir', outDir],
    { env: { ...process.env, CONTENT_DIR: 'tests/fixtures/content' }, encoding: 'utf8' }
  );
  log = `${result.stdout}\n${result.stderr}`;
  assert.equal(result.status, 0, `The fixture build failed. Its output:\n${log}`);
});

after(() => rmSync(outDir, { recursive: true, force: true }));

test('drafts never appear anywhere on the site', () => {
  assert.equal(pageExists('news/draft'), false, 'a draft post got its own page');
  for (const [file, html] of allHtml()) {
    assert.ok(!html.includes('Fixture: draft post'), `draft title found in ${file}`);
    assert.ok(!html.includes('DRAFT-BODY-MARKER'), `draft body found in ${file}`);
  }
});

test('a post with an external link gets no page and the list links straight out', () => {
  assert.equal(pageExists('news/external'), false);
  assert.match(read(''), /href="https:\/\/www\.instagram\.com\/mcgillnus\/"/);
});

test('javascript: links never reach the HTML', () => {
  for (const [file, html] of allHtml()) {
    assert.ok(!/javascript:/i.test(html), `"javascript:" found in ${file}`);
  }
  assert.ok(pageExists('news/pinned-bad-link'), 'the post itself should still publish');
});

test('two posts with the same web address: the newer one wins and the build says so', () => {
  assert.ok(read('news/published').includes('Fixture: published post'));
  for (const [file, html] of allHtml()) {
    assert.ok(!html.includes('DUPLICATE-BODY-MARKER'), `the dropped duplicate appears in ${file}`);
  }
  assert.match(log, /left out: its web address "published" is already used by/);
});

test('a cover image without a description is left out, and the post still publishes', () => {
  assert.doesNotMatch(read('news/cover-no-alt'), /<img/);
  assert.match(log, /cover image left out because it has no description/);
});

test('every image is processed by Astro (no raw upload paths reach the HTML)', () => {
  const published = read('news/published');
  assert.match(published, /<img[^>]+alt="A fixture cover image"/, 'cover missing');
  assert.match(published, /<img[^>]+alt="A fixture body image"/, 'body image missing');

  for (const [file, html] of allHtml()) {
    for (const [, src] of html.matchAll(/<img[^>]*\ssrc="([^"]*)"/g)) {
      assert.ok(src.startsWith('/_astro/'), `unprocessed image "${src}" in ${file} — see MAINTENANCE.md Landmine 4`);
    }
  }
});

test('every image scales down to fit its column instead of showing at full size', () => {
  // Found in the Pages CMS trial: a 2556px cover rendered 2556px wide.
  // image.layout + responsiveStyles in astro.config.mjs fix it; this keeps it fixed.
  for (const [file, html] of allHtml()) {
    const images = [...html.matchAll(/<img[^>]*>/g)].map(([tag]) => tag);
    for (const tag of images) {
      assert.match(tag, /data-astro-image="constrained"/, `an image in ${file} isn't constrained: ${tag}`);
    }
    if (images.length) {
      assert.match(pageCss(html), /\[data-astro-image=constrained\]\)\{max-width:100%\}/, `${file} is missing the rule that keeps images inside the column`);
    }
  }
});

test('an image whose description is only a filename is treated as decoration, and the build says so', () => {
  // Pages CMS gives images pasted into post text their filename as alt text and
  // offers no way to change it (found 2026-10-20). src/lib/image-alt.mjs empties
  // it so screen readers skip the image instead of reading "IMG_5310.jpeg".
  const published = read('news/published');
  const images = [...published.matchAll(/<img[^>]*>/g)].map(([tag]) => tag);

  assert.ok(!published.includes('IMG_5310.jpeg'), 'the filename reached the page as alt text');
  assert.ok(
    images.some((tag) => /\salt=""/.test(tag)),
    `expected one image with an empty alt, got:\n${images.join('\n')}`
  );
  assert.ok(
    images.some((tag) => tag.includes('alt="A fixture body image"')),
    'a real description must be left alone'
  );
  assert.match(log, /"Fixture: published post": an image in the post text has no description \(only its filename, "IMG_5310\.jpeg"\)/);
});

test('the pinned post leads the homepage, ahead of newer posts, with its cover', () => {
  const lead = read('').match(/<article[^>]*>([\s\S]*?)<\/article>/)?.[1];
  assert.ok(lead, 'the homepage should lead with one post');
  assert.match(lead, /<h2[^>]*>\s*<a href="\/news\/pinned-bad-link\/"/);
  assert.match(lead, /<img[^>]+alt="A fixture lead cover"/);
});

test('the lead\'s sticky note says "pinned" when it isn\'t the newest post, so it never claims "latest!" falsely', () => {
  // The pinned fixture is dated June; "published" is dated October.
  const home = read('');
  assert.match(home.match(/<article[^>]*>([\s\S]*?)<\/article>/)[1], /class="sticky"[^>]*>\s*pinned\s*</);
  assert.doesNotMatch(home, /latest!/);
});

test('every published post appears on the homepage exactly once, in feed order', () => {
  // Lead, then Featured, then More news. Nothing else on the homepage is a link.
  assert.deepEqual(hrefs(main(read(''))), [
    '/news/pinned-bad-link/',
    '/news/published/',
    'https://www.instagram.com/mcgillnus/',
    '/news/cover-no-alt/',
    '/news/featured-overflow/',
  ]);
});

/** The contents of the homepage section under this <h2>, or undefined if there's none. */
const homepageSection = (heading) => read('').match(new RegExp(`<h2[^>]*>${heading}</h2>([\\s\\S]*?)</section>`))?.[1];

test('Featured holds four featured posts at most, the lead among them, and a fifth goes under More news with a note in the log', () => {
  assert.deepEqual(hrefs(homepageSection('Featured')), ['/news/published/', 'https://www.instagram.com/mcgillnus/', '/news/cover-no-alt/']);
  assert.deepEqual(hrefs(homepageSection('More news')), ['/news/featured-overflow/']);
  assert.match(log, /"Fixture: fifth featured post" is marked Featured, but only 4 posts can be featured at once, so it shows under More news instead/);
});

test('every post under Featured and More news shows its date and summary', () => {
  const sections = {
    Featured: ['Has a cover, a body image, and blank optional fields.', 'Links straight to Instagram.', 'Its cover must be dropped.'],
    'More news': ['The oldest of five featured posts, so it shows under More news instead.'],
  };
  for (const [heading, summaries] of Object.entries(sections)) {
    const section = homepageSection(heading);
    assert.equal(section.match(/<time datetime="\d{4}-\d{2}-\d{2}">/g)?.length, summaries.length, `${heading} should show one date per post`);
    for (const summary of summaries) assert.ok(section.includes(`>${summary}</p>`), `${heading} is missing the summary "${summary}"`);
  }
});

test('homepage photos are the current term\'s and those with no term, in list order', () => {
  const photos = homepageSection('Photos');
  assert.ok(photos, 'the homepage has no Photos section');
  assert.deepEqual(
    imageTags(photos).map((tag) => tag.match(/\salt="([^"]*)"/)[1]),
    ['Fixture gallery photo', 'Second fixture photo']
  );
  assert.deepEqual(
    [...photos.matchAll(/<figcaption[^>]*>([\s\S]*?)<\/figcaption>/g)].map(([, caption]) => caption),
    ['FIXTURE-CAPTION'],
    'a blank caption should leave no empty <figcaption>'
  );
  for (const [file, html] of allHtml()) {
    assert.ok(!html.includes('Old-term fixture photo'), `a photo from an older term appears in ${file}`);
  }
  assert.match(log, /2 homepage photo\(s\), 1 from other terms hidden/);
});

test('a homepage photo whose description is only spaces is left out, and the build says so', () => {
  for (const [file, html] of allHtml()) {
    assert.ok(!html.includes('BLANK-DESCRIPTION-MARKER'), `the photo with a blank description appears in ${file}`);
  }
  assert.match(log, /Homepage photo 4 \(in list order\) was left out because its description is blank/);
});

test('the Land Acknowledgement and the Commitment to Truth & Reconciliation close the homepage, word for word', () => {
  // Copied here on purpose rather than imported from src/config/indigenous-relations.ts:
  // these are verbatim texts (CLAUDE.md decision 13), so "improving" either one there
  // must fail CI. The two apostrophes differ on purpose; see that file.
  const expected = [
    [
      'Land Acknowledgement',
      'We respectfully acknowledge that McGill University resides on unceded Indigenous territory, a space historically serving as a meeting ground for many peoples, including the Haudenosaunee and Anishinaabeg, of which the Kanien’keha:ka Nation are recognized as the traditional custodians.',
    ],
    [
      'Commitment to Truth & Reconciliation',
      "Embracing the principles of truth and reconciliation, we strive to confront historical injustices. In alignment with Joyce's Principle, we recognize the urgent need to address systemic inequalities in healthcare and health outcomes for Indigenous peoples. As we gather on this land, we are committed to fostering understanding, acknowledging past wrongs, and actively working towards a more just and equitable future.",
    ],
  ];
  const sections = [...main(read('')).matchAll(/<section[^>]*>\s*<h2[^>]*>([^<]*)<\/h2>\s*<p[^>]*>([^<]*)<\/p>\s*<\/section>/g)].map(
    ([, heading, text]) => [plainText(heading), plainText(text)]
  );
  assert.deepEqual(
    sections.slice(-2),
    expected,
    'The homepage must end with both texts, word for word. They are verbatim (CLAUDE.md decision 13): never edit them.'
  );
});

test('each informational page builds at its address, with its heading as the only <h1> and its text below it', () => {
  for (const [name, route] of Object.entries(INFO_PAGES)) {
    assert.ok(pageExists(route), `/${route}/ wasn't built. Its route file in src/pages/ is missing or misnamed.`);
    const html = read(route);
    const { title, metaDescription } = fixturePage(name);

    const h1s = [...html.matchAll(/<h1[^>]*>([\s\S]*?)<\/h1>/g)].map(([, text]) => text);
    assert.deepEqual(h1s, [title], `/${route}/ should have exactly one <h1>, the Page heading of ${name}.md`);
    assert.ok(html.includes(`<title>${title} — McGill NUS</title>`), `/${route}/ has the wrong <title>`);
    assert.ok(
      html.includes(`<meta name="description" content="${metaDescription}">`),
      `/${route}/ should use the Search engine description of ${name}.md as its meta description`
    );
    assert.ok(
      html.indexOf(marker(name)) > html.indexOf('<h1>'),
      `/${route}/ should show the text of ${name}.md below its heading`
    );
  }
});

test('no other page is built from the Pages collection', () => {
  // A seventh file in src/content/pages/ isn't a page until someone adds its
  // route (decision 12a), and each page's text appears only at its own address.
  for (const [file, html] of allHtml()) {
    assert.ok(!html.includes(marker('unrouted')), `a page file with no route was built into ${file}`);
    for (const [name, route] of Object.entries(INFO_PAGES)) {
      if (html.includes(marker(name))) {
        assert.equal(file, path.join(route, 'index.html'), `the text of ${name}.md appears in ${file}`);
      }
    }
  }
  assert.match(log, /pages\/unrouted\.md has no route, so it isn't on the site/);
});

test('an image in a page\'s text whose description is only a filename is treated as decoration, and the build says so', () => {
  const fees = read('about/fees');
  const images = imageTags(fees);
  assert.equal(images.length, 1, `expected the one pasted image on /about/fees/, got:\n${images.join('\n')}`);
  assert.match(images[0], /\salt=""/, `the filename reached the page as alt text: ${images[0]}`);
  assert.match(
    log,
    /"Fixture: Fees": an image in the page text has no description \(only its filename, "image\.png"\), so screen readers skip it/
  );
});

test('the build log flags pages last checked over a year ago, and lists the never-checked ones in one line', () => {
  assert.match(log, /"Fixture: Elections" was last checked on 2024-09-01, over a year ago/);

  const lines = log.split('\n').filter((line) => line.includes('Pages never checked:'));
  assert.equal(lines.length, 1, `expected the never-checked summary exactly once, got:\n${lines.join('\n')}`);
  const listed = [...lines[0].matchAll(/"([^"]+)"/g)].map(([, title]) => title).sort();
  assert.deepEqual(
    listed,
    ['Fixture: About', 'Fixture: Contact', 'Fixture: Fees', 'Fixture: Governance'],
    'blank, null and missing Last checked all count as never checked; a dated page and a page with no route do not'
  );
});

test('page headings become the anchors redirects point at, the way tests/redirects.test.mjs expects', () => {
  // public/_redirects sends /nus-council-meetings to /about/governance/#nus-meeting-minutes.
  const html = read('about/governance');
  assert.match(html, /<h2 id="nus-meeting-minutes">NUS Meeting Minutes<\/h2>/);

  const built = [...html.matchAll(/<h[2-6] id="([^"]*)"/g)].map(([, id]) => id);
  assert.deepEqual(
    built,
    headingIds(readFileSync(fixturePageFile('governance'), 'utf8')),
    'Astro now makes heading ids differently from tests/lib/headings.mjs, so the anchor check in ' +
      'tests/redirects.test.mjs can no longer be trusted. Update tests/lib/headings.mjs to match.'
  );
});

test('every page names its mcgillnus.ca address as the canonical one, and "Page not found" names none', () => {
  for (const [file, html] of allHtml()) {
    const canonicals = [...html.matchAll(/<link rel="canonical" href="([^"]+)"/g)].map(([, href]) => href);
    const expected = file === '404.html' ? [] : [`https://mcgillnus.ca/${file.replace(/index\.html$/, '')}`];
    assert.deepEqual(canonicals, expected, file);
  }
});

test('the nav and the "Page not found" page link only to pages that were built', () => {
  const built = (href) => pageExists(href.replace(/^\/|\/$/g, ''));
  const notFound = readFileSync(path.join(outDir, '404.html'), 'utf8');
  const nav = notFound.match(/<nav aria-label="Main"[^>]*>([\s\S]*?)<\/nav>/)?.[1];
  assert.ok(nav, 'every page should have the main nav');
  const suggestions = notFound.match(/<main[^>]*>([\s\S]*)<\/main>/)[1];

  for (const [where, html] of [['the nav', nav], ['the 404 page', suggestions]]) {
    const hrefs = [...html.matchAll(/<a href="([^"]+)"/g)].map(([, href]) => href);
    assert.ok(hrefs.length > 0, `${where} has no links`);
    for (const href of hrefs) assert.ok(built(href), `${where} links to ${href}, which wasn't built`);
  }
});

/** The aria-current value on the link to href in the nav with this label, or undefined when it has none. */
function ariaCurrent(html, navLabel, href) {
  const nav = html.match(new RegExp(`<nav aria-label="${navLabel}"[^>]*>([\\s\\S]*?)</nav>`))?.[1];
  assert.ok(nav, `no "${navLabel}" nav`);
  const link = nav.match(new RegExp(`<a href="${href}"([^>]*)>`))?.[1];
  assert.notEqual(link, undefined, `the "${navLabel}" nav has no link to ${href}`);
  return link.match(/aria-current="([^"]+)"/)?.[1];
}

test('the tabs mark the page you\'re on, and the section a page belongs to', () => {
  assert.equal(ariaCurrent(read(''), 'Main', '/'), 'page');
  assert.equal(ariaCurrent(read('news/published'), 'Main', '/'), 'true', 'a post belongs to News');
  assert.equal(ariaCurrent(read('about/fees'), 'Main', '/about/'), 'true', 'Fees belongs to About');
  assert.equal(ariaCurrent(read('about/fees'), 'About', '/about/fees/'), 'page', 'the About sub-index marks Fees');
  assert.equal(ariaCurrent(read('about/fees'), 'Main', '/'), undefined);
  assert.equal(ariaCurrent(read('contact'), 'Main', '/contact/'), 'page');
  assert.match(read('contact'), /<a class="contact" href="\/contact\/" aria-current="page"/, 'the phone Contact button too');

  const notFound = readFileSync(path.join(outDir, '404.html'), 'utf8');
  assert.doesNotMatch(notFound.match(/<nav aria-label="Main"[^>]*>([\s\S]*?)<\/nav>/)[1], /aria-current/, '"Page not found" belongs to no section');
});

test('every season has its window scene', () => {
  // A misspelt url() in Header.astro is only a warning at build time, and the
  // window shows up empty.
  const css = pageCss(read(''));
  for (const season of ['fall', 'winter', 'summer']) {
    const url = css.match(new RegExp(`url\\((/_astro/${season}\\.[\\w-]+\\.svg)\\)`))?.[1];
    assert.ok(url, `the CSS has no window scene for ${season}`);
    assert.ok(existsSync(path.join(outDir, url)), `the ${season} scene ${url} wasn't built`);
  }
});

/** The footer's contents, only if it comes straight after <main>. */
const footer = (html) => html.match(/<\/main>\s*<footer[^>]*>([\s\S]*?)<\/footer>/)?.[1];

test('every page ends with the footer: Site settings\' contact details and a link to the Land Acknowledgement', () => {
  const pages = [
    ['the homepage', read('')],
    ['/about/fees/', read('about/fees')],
    ['the 404 page', readFileSync(path.join(outDir, '404.html'), 'utf8')],
  ];
  for (const [where, html] of pages) {
    const text = footer(html);
    assert.ok(text, `${where} should have the footer straight after <main>`);
    assert.match(text, /Fixture Building, Room 12<br[^>]*>Montreal, QC H0H 0H0/, `${where}: the address should keep its line break`);
    assert.match(text, /Fixture hours: Tuesdays 2 to 4<br[^>]*>Or by appointment/, `${where}: office hours`);
    assert.match(text, /<a href="https:\/\/www\.instagram\.com\/fixture-nus\/"[^>]*>NUS on Instagram<\/a>/, `${where}: Instagram`);
    assert.match(text, /<a href="\/#land-acknowledgement"[^>]*>Land Acknowledgement<\/a>/, `${where}: Land Acknowledgement link`);
  }
  assert.match(read(''), /<section id="land-acknowledgement"[^>]*>\s*<h2[^>]*>Land Acknowledgement<\/h2>/, 'the footer links to this id');
});

test('a contact email that isn\'t an address falls back to the default, and the build says so', () => {
  assert.match(footer(read('about/fees')), /<a href="mailto:nus\.nursing@mail\.mcgill\.ca"[^>]*>nus\.nursing@mail\.mcgill\.ca<\/a>/);
  assert.match(log, /contactEmail is "nus at mcgill" in Site settings, which isn't an email address/);
});

test('a blank social link is left out of the footer quietly; one that isn\'t a web link is left out with a note', () => {
  const links = [...footer(read('about/fees')).matchAll(/>NUS on ([^<]+)<\/a>/g)].map(([, network]) => network);
  assert.deepEqual(links, ['Instagram', 'TikTok'], 'Facebook is javascript: and LinkedIn is blank in the fixture');
  assert.match(log, /facebookUrl is "javascript:alert\('settings'\)" in Site settings, which isn't a web link \(https:\/\/…\), so the footer leaves it out/);
  assert.doesNotMatch(log, /linkedinUrl/, 'a blank social link is the council\'s choice, not a problem to log');
});

const headings = (html, level) =>
  [...html.matchAll(new RegExp(`<h${level}[^>]*>([\\s\\S]*?)</h${level}>`, 'g'))].map(([, text]) => plainText(text));

/** The card (an <li>) whose <h{level}> reads `heading`. No card holds a list of its own. */
const card = (html, level, heading) => {
  const match = [...html.matchAll(/<li[\s>][\s\S]*?<\/li>/g)].map(([li]) => li).find((li) => headings(li, level).includes(heading));
  assert.ok(match, `no card headed "${heading}"`);
  return match;
};

test('the council page shows the current term only, Executive Council before General Council, each in order', () => {
  const html = read('about/council');
  assert.deepEqual(headings(html, 1), ['Council 2025–26'], 'the heading must name the term shown');
  assert.deepEqual(headings(html, 2), ['Executive Council', 'General Council', 'Past councils']);
  assert.deepEqual(headings(html, 3), ['President', 'Director of Logistics', 'U3 BScN Representative', 'U0 BScN Representative']);

  for (const [file, page] of allHtml()) {
    if (file !== 'about/council/2024-2025/index.html') assert.ok(!page.includes('OLD-TERM-MARKER'), `last year's council appears in ${file}`);
    assert.ok(!page.includes('NEXT-TERM-MARKER'), `next year's council, still being entered, appears in ${file}`);
    assert.ok(!page.includes('UNPUBLISHED-COUNCIL-MARKER'), `a hidden council entry appears in ${file}`);
  }
  assert.doesNotMatch(log, /No council entries for/, 'the current term has entries, so there should be no fallback');
});

test('each earlier council gets its own page, linked newest first from the council page', () => {
  const links = hrefs(read('about/council').match(/<section id="past-councils"[^>]*>([\s\S]*?)<\/section>/)[1].replaceAll(/<a [^>]*?href/g, '<a href'));
  assert.deepEqual(links, ['/about/council/2024-2025/', '/about/council/2023-2024/']);
  assert.ok(!pageExists('about/council/2026-2027'), 'next year\'s council has a page before its term is current');

  const html = read('about/council/2024-2025');
  assert.deepEqual(headings(html, 1), ['Council 2024–25']);
  assert.deepEqual(headings(html, 2), ['Executive Council', 'General Council']);
  assert.match(html, /OLD-TERM-MARKER/);
  assert.match(main(html), /This council's term is over\.\s*<a href="\/about\/council\/"[^>]*>See the current council<\/a>/);
});

test('a past council shows no emails, and its empty seats don\'t ask anyone to run', () => {
  const html = main(read('about/council/2024-2025'));
  assert.doesNotMatch(html, /mailto:/, 'a role address reaches whoever holds the role now');
  const vacant = card(html, 3, 'U0 BScN Representative');
  assert.match(vacant, /Vacant/);
  assert.doesNotMatch(vacant, /Position open|you\?|<a /);
});

test('a vacant position says it is open and links to Elections', () => {
  const vacant = card(read('about/council'), 3, 'U0 BScN Representative');
  assert.match(vacant, /Position open/);
  assert.match(vacant, /Represents the U0 cohort\./, 'the role description should still show');
  assert.match(vacant, /<a href="\/about\/elections\/"[^>]*>/);
});

test('a council email that isn\'t an address is dropped and logged; a mailto: one is kept', () => {
  const html = read('about/council');
  assert.ok(!html.includes('example.com/mail'), 'the web link in an email field reached the page');
  assert.match(log, /U3 BScN Representative \(2025-2026\): "http:\/\/example\.com\/mail" ignored, because it isn't an email address/);
  assert.match(html, /<a href="mailto:logistics\.nus@mail\.mcgill\.ca"[^>]*>logistics\.nus@<wbr>mail\.mcgill\.ca<\/a>/, 'a long address may break after the @');
});

test('every council photo is held to the same 4:5 shape, with an empty alt because the name is beside it', () => {
  const html = read('about/council');
  const photos = imageTags(html);
  assert.equal(photos.length, 3, `expected three photos, got:\n${photos.join('\n')}`);
  for (const tag of photos) {
    assert.match(tag, /\salt(="")?[\s>]/, `a council photo has alt text: ${tag}`);
    assert.match(tag, /width="192" height="240"/, `a council photo isn't 4:5 at twice its 96×120 size: ${tag}`);
    assert.match(tag, /data-astro-image-fit="cover"/, `a council photo isn't cropped to fill: ${tag}`);
  }
  assert.match(pageCss(html), /aspect-ratio:4\/5/, 'the rule that holds small photos to 4:5 is missing');
});

test('resource categories come in a fixed order, and each resource heading\'s id is its filename', () => {
  const html = read('resources');
  assert.deepEqual(headings(html, 2), ['Academic', 'Financial', 'Wellbeing & Safety', 'Governance'], 'an empty category should be left out');
  const ids = [...html.matchAll(/<h3 id="([^"]+)"/g)].map(([, id]) => id);
  assert.deepEqual(ids, ['fixture-handbook', 'fixture-textbooks', 'fixture-protocol-relative', 'fixture-tab-link', 'the-well-office', 'fixture-site-page']);
  for (const [file, page] of allHtml()) assert.ok(!page.includes('HIDDEN-RESOURCE-MARKER'), `a hidden resource appears in ${file}`);
});

test('each "On this page" link on Council and Resources lands on the one section it names', () => {
  for (const route of ['about/council', 'about/council/2024-2025', 'resources']) {
    const html = read(route);
    const nav = html.match(/<nav aria-label="On this page"[^>]*>([\s\S]*?)<\/nav>/)?.[1];
    assert.ok(nav, `/${route}/ has no "On this page" links`);
    const links = [...nav.matchAll(/<a href="#([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)].map(([, id, label]) => ({ id, label: plainText(label) }));
    assert.deepEqual(links.map(({ label }) => label), headings(html, 2), `/${route}/ should link to every section, in order`);
    for (const { id, label } of links) {
      const count = html.match(new RegExp(`\\sid="${id}"`, 'g'))?.length ?? 0;
      assert.equal(count, 1, `/${route}/ has ${count} elements with id "${id}"`);
      const section = html.match(new RegExp(`<section id="${id}"[^>]*>\\s*<h2[^>]*>([\\s\\S]*?)</h2>`))?.[1];
      assert.equal(plainText(section ?? ''), label, `#${id} on /${route}/ isn't the "${label}" section`);
    }
  }
});

test('a blank line in a resource description starts a new paragraph', () => {
  assert.match(read('resources'), /<p[^>]*>FIRST-PARAGRAPH-MARKER<\/p>\s*<p[^>]*>SECOND-PARAGRAPH-MARKER<\/p>/);
});

test('a resource link that is neither https:// nor a page on this site is dropped, and the resource still shows', () => {
  const html = read('resources');
  assert.ok(!html.includes('evil.example'), 'a link to another site reached the page');
  assert.match(log, /"Fixture: protocol-relative": link "\/\/evil\.example\/" ignored/);
  assert.match(log, /"Fixture: tab in link": link "\/\t\/evil\.example\/" ignored/);
  assert.match(log, /"Fixture: handbook": link "javascript:alert\(1\)" ignored/);
  assert.doesNotMatch(card(html, 3, 'Fixture: handbook'), /<a /);
  assert.match(html, /<a href="\/about\/governance\/"/, 'a page on this site is a valid link');
});

test('resource links each have an accessible name that starts with the words on screen and names the resource', () => {
  const links = [...read('resources').matchAll(/<a href="[^"]*" aria-label="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g)].map(([, name, text]) => ({ name, text: plainText(text) }));
  assert.deepEqual(
    links.map(({ text }) => text),
    ['Browse the folder', 'Learn more', 'Learn more'],
    'a blank Link text should read "Learn more"'
  );
  const names = links.map(({ name }) => name);
  assert.equal(new Set(names).size, names.length, `two links share an accessible name: ${names.join(' | ')}`);
  for (const { name, text } of links) assert.ok(name.startsWith(text), `"${name}" doesn't start with the visible "${text}"`);
});

test('the build log flags resource links last checked over a year ago, and lists the never-checked ones in one line', () => {
  assert.match(log, /"Fixture: handbook": link last checked on 2024-01-01, over a year ago/);
  const lines = log.split('\n').filter((line) => line.includes('Resources whose link was never checked:'));
  assert.equal(lines.length, 1, `expected the never-checked summary exactly once, got:\n${lines.join('\n')}`);
  const listed = [...lines[0].matchAll(/"([^"]+)"/g)].map(([, title]) => title).sort();
  assert.deepEqual(listed, ['Fixture: protocol-relative', 'Fixture: site page', 'Fixture: tab in link', 'Fixture: textbooks']);
});

test('only committees without an external link get a page, and an external card links straight out', () => {
  const built = readdirSync(path.join(outDir, 'involved'), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
  assert.deepEqual(built, ['equity-committee', 'logo-no-alt'], 'external and hidden committees get no page');

  const index = read('involved');
  assert.match(card(index, 2, 'Fixture: external club'), /<a href="https:\/\/example\.com\/club"[^>]*>/);
  assert.match(card(index, 2, 'NUS Equity Committee'), /<a href="\/involved\/equity-committee\/"[^>]*>/);
  for (const [file, page] of allHtml()) {
    assert.ok(!page.includes('EXTERNAL-BODY-MARKER'), `an external committee's text appears in ${file}`);
    assert.ok(!page.includes('HIDDEN-COMMITTEE-MARKER'), `a hidden committee appears in ${file}`);
  }
});

test('two committees with the same web address: the lower Order wins and the build says so', () => {
  assert.ok(read('involved/equity-committee').includes('EQUITY-BODY-MARKER'));
  for (const [file, page] of allHtml()) {
    assert.ok(!page.includes('DUPLICATE-COMMITTEE-MARKER'), `the dropped duplicate appears in ${file}`);
    assert.ok(!page.includes('Fixture: duplicate equity'), `the dropped duplicate appears in ${file}`);
  }
  assert.match(log, /"Fixture: duplicate equity" was left out: its web address "equity-committee" is already used by "NUS Equity Committee"/);
});

test('a recruiting committee says so in words, on its card and its page', () => {
  assert.match(card(read('involved'), 2, 'NUS Equity Committee'), /Recruiting now/);
  assert.match(read('involved/equity-committee'), /Recruiting now/);
  assert.doesNotMatch(card(read('involved'), 2, 'Fixture: external club'), /Recruiting now/);
});

test('a committee logo without a description is left out, and the build says so', () => {
  const equity = card(read('involved'), 2, 'NUS Equity Committee');
  assert.match(equity, /<img[^>]+alt="NUS Equity Committee logo"[^>]+data-astro-image-fit="contain"/, 'a logo with a description should show, whole');
  for (const route of ['involved', 'involved/equity-committee']) {
    assert.match(read(route), /aspect-ratio:1[;}]/, `/${route}/ is missing the rule that keeps every logo square`);
  }
  assert.doesNotMatch(card(read('involved'), 2, 'Fixture: logo without a description'), /<img/);
  const images = imageTags(read('involved/logo-no-alt'));
  assert.equal(images.length, 1, `expected only the pasted picture, got:\n${images.join('\n')}`);
  assert.match(images[0], /\salt=""/);
  assert.match(log, /"Fixture: logo without a description": logo left out because it has no description/);
  assert.match(log, /"Fixture: logo without a description": an image in the committee page has no description \(only its filename, "image\.png"\)/);
});

test('a committee page shows its Instagram and email, and drops an email that isn\'t an address', () => {
  const equity = read('involved/equity-committee');
  assert.match(equity, /<a [^>]*href="https:\/\/www\.instagram\.com\/equitynus\/"[^>]*>NUS Equity Committee on Instagram</);
  assert.match(equity, /<a href="mailto:equity\.nus@mail\.mcgill\.ca"[^>]*>/);
  assert.ok(!read('involved/logo-no-alt').includes('not-an-email'));
  assert.match(log, /contact email "not-an-email" ignored, because it isn't an email address/);
  assert.match(log, /Committees with no short description, so their card shows only a name: "Fixture: logo without a description"\./);
});

test('the homepage, council, resources and Get Involved pages each have one <h1>, and no heading skips a level', () => {
  for (const route of ['', 'about/council', 'about/council/2024-2025', 'resources', 'involved', 'involved/equity-committee', 'involved/logo-no-alt']) {
    const levels = [...main(read(route)).matchAll(/<h([1-6])[\s>]/g)].map(([, level]) => Number(level));
    assert.equal(levels.filter((level) => level === 1).length, 1, `/${route}/ should have exactly one <h1>`);
    levels.reduce((previous, level) => {
      assert.ok(level <= previous + 1, `/${route}/ jumps from <h${previous}> to <h${level}>`);
      return level;
    });
  }
});

test('every redirect to one of the site\'s fixed pages lands on a page that was built', () => {
  // Committee and post pages depend on content, so tests/redirects.test.mjs
  // checks those against the real entries instead.
  const rules = readFileSync('public/_redirects', 'utf8')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'))
    .map((line) => line.split(/\s+/));
  for (const [source, destination] of rules) {
    const target = destination.split('#')[0];
    if (/^https?:\/\//.test(target) || /^\/(involved|news)\/[^/]+\//.test(target)) continue;
    assert.ok(pageExists(target.replace(/^\/|\/$/g, '')), `public/_redirects sends ${source} to ${target}, which wasn't built`);
  }
});
