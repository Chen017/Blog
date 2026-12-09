import assert from 'node:assert/strict';
import { readFile, access, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parse } from 'node-html-parser';
import { verifyCardImages } from './lib/verify-card-images.mjs';

const output = resolve('dist');
for (const file of ['index.html', 'archive/index.html', 'friends/index.html', 'about/index.html', 'skills/index.html', 'admin/index.html', 'admin/config.yml', 'admin/editor.js', '404.html', 'sitemap-index.xml', 'pagefind/pagefind.js', 'pagefind/pagefind-entry.json', 'favicon.ico', 'favicon/favicon.svg', 'favicon/favicon.ico', 'favicon/icon.png', 'favicon/apple-touch-icon.png']) {
  await access(resolve(output, file));
}
const home = parse(await readFile(resolve(output, 'index.html'), 'utf8'));
for (const pagePath of ['index.html', 'admin/index.html']) {
  const pageDoc = pagePath === 'index.html' ? home : parse(await readFile(resolve(output, pagePath), 'utf8'));
  assert.ok(pageDoc.querySelector('link[rel="icon"][type="image/svg+xml"]'), `${pagePath}: missing vector SVG favicon`);
  assert.ok(pageDoc.querySelector('link[rel="apple-touch-icon"]'), `${pagePath}: missing apple-touch-icon`);
  for (const iconLink of pageDoc.querySelectorAll('link[rel="icon"], link[rel="apple-touch-icon"]')) {
    const href = iconLink.getAttribute('href');
    assert.ok(href && href.startsWith('/'), `${pagePath}: invalid icon href ${href}`);
    await access(resolve(output, href.slice(1)));
  }
}
assert.ok(!home.querySelector('html').classList.contains('is-loading'), 'Static HTML must remain readable without JavaScript');
assert.ok(home.querySelector('script[src="https://cloud.umami.is/script.js"]'), 'Keep the custom Umami script');
assert.ok(home.querySelectorAll('script').some(script => script.textContent.includes('github-dark')), 'Keep dark mode initialization');
const preloadedFonts = home.querySelectorAll('link[rel="preload"][as="font"]');
assert.ok(preloadedFonts.length > 0, 'Preload the essential Latin face');
for (const font of preloadedFonts) {
  const href = font.getAttribute('href');
  assert.ok(href.startsWith('/_astro/'), 'Font files must be hosted locally');
  assert.ok((await stat(resolve(output, href.slice(1)))).size < 100000, 'Do not eagerly preload the complete Chinese font');
}
assert.ok(!home.querySelector('#loading-overlay'), 'Content must not wait for a loading screen');
assert.equal(home.querySelectorAll('astro-island[component-url*="statistics"]').length, 0, 'The homepage keeps its article grid static');
assert.ok(home.querySelector('.nv-sky picture source[srcset]'), 'Use a responsive starfield image');
assert.ok(home.querySelector('.nv-sky svg circle'), 'Render sharp, resolution-independent stars');
assert.equal(home.querySelector('table-of-contents'), null, 'The home page has no article TOC');
assert.ok(!home.querySelectorAll('script').some(script => /initBannerCarousel|initFullscreenWallpaperCarousel/.test(script.textContent)), 'Single wallpapers must not ship carousel initialization');
assert.ok(!home.querySelectorAll('script[src]').some(script => /\/toc(?:\.|Button\.)/.test(script.getAttribute('src'))), 'The home page must not request TOC scripts');
await verifyCardImages(home, output);
assert.ok(home.querySelector('img.nv-avatar[srcset]'), 'Optimize the author avatar');
assert.equal(home.querySelector('nav[aria-label="Pagination"]'), null, 'All writing is available directly on the homepage');
const sourcePosts = [];
const { readdir } = await import('node:fs/promises');
const { default: yaml } = await import('js-yaml');
async function countPublicPosts(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const file = resolve(directory, entry.name);
    if (entry.isDirectory()) await countPublicPosts(file);
    else if (/^[^_].*\.mdx?$/.test(entry.name)) {
      const source = await readFile(file, 'utf8');
      const metadata = yaml.load(source.match(/^---\r?\n([\s\S]*?)\r?\n---/)[1]);
      if (!metadata.draft) sourcePosts.push(metadata);
    }
  }
}
await countPublicPosts(resolve('src/content/posts'));
assert.equal(home.querySelectorAll('.nv-entry').length, sourcePosts.length, 'Do not silently omit older posts from the homepage');
assert.equal(home.querySelector('html').getAttribute('lang'), 'en');
for (const heading of home.querySelectorAll('h1,h2,h3')) assert.ok(!/[\u3400-\u9fff]/.test(heading.textContent), 'Homepage headings must be English');
assert.ok(!home.querySelector('link[href*="fonts.googleapis.com"]'), 'Self-host the homepage fonts');
assert.ok(!home.querySelector('[data-password]'), 'Never serialize protected post credentials');
assert.ok(!home.querySelector('a[href=""]'), 'Do not output empty navigation links');
assert.ok(!home.querySelectorAll('script').some(script => script.textContent.includes('/pagefind/pagefind.js')), 'Do not initialize the search index before interaction');
for (const stylesheet of home.querySelectorAll('link[rel="stylesheet"]')) {
  assert.ok(!/fancybox|anime|markdown|twikoo/.test(stylesheet.getAttribute('href')), 'Do not load page-specific styles on the home page');
}
await access(resolve(output, 'MiSans/woff2/MiSans-Normal.woff2'));
const links = await readFile(resolve(output, 'friends/index.html'), 'utf8');
assert.match(links, /My other websites/);
assert.match(links, /Links/);
const about = await readFile(resolve(output, 'about/index.html'), 'utf8');
assert.match(about, /data-song-card/);
assert.ok(about.includes('data-song-card'), 'Keep song markup and lazy runtime');
assert.equal(parse(about).querySelector('table-of-contents'), null, 'About page has no article TOC');
const notFound = parse(await readFile(resolve(output, '404.html'), 'utf8'));
assert.equal(notFound.querySelector('.nv-nav a[aria-current="page"]'), null, '404 page must not highlight a navigation tab');
const publicDocuments = (await readdir(output, { recursive: true })).filter(file => file.endsWith('.html') && !file.startsWith('admin'));
for (const file of publicDocuments) {
  const document = parse(await readFile(resolve(output,file),'utf8'));
  assert.ok(document.querySelector('#voyage-afterhours .nv-header'), `${file}: shared Voyage navigation missing`);
  assert.ok(document.querySelector('#voyage-afterhours .nv-footer'), `${file}: shared Voyage footer missing`);
  assert.ok(document.querySelector('.nv-sky svg'), `${file}: shared starfield missing`);
  assert.equal(document.querySelector('#navbar, #banner-wrapper, .page-content-shell'), null, `${file}: legacy shell remains`);
  assert.ok(!document.querySelector('a[href=""]'), `${file}: empty navigation target`);
  if (document.querySelector('.vs-article')) {
    assert.ok(document.querySelector('main .vs-article-intro h1'), `${file}: article masthead must span the reading composition`);
    assert.equal(document.querySelector('.vs-reading .vs-article-head'), null, `${file}: headline must not compete with the outline`);
  }
}
const archive = parse(await readFile(resolve(output,'archive/index.html'),'utf8'));
assert.equal(archive.querySelectorAll('.archive-entry').length, sourcePosts.length, 'Archive must preserve all public entries');
assert.equal(archive.querySelector('.vs-activity, #statistics'), null, 'Archive must not render the removed activity charts');
for (const file of ['index.html', 'archive/index.html']) {
  const page = parse(await readFile(resolve(output, file), 'utf8'));
  for (const island of page.querySelectorAll('astro-island[props]')) {
    const props = JSON.parse(island.getAttribute('props'));
    if (props.posts || props.sortedPosts) {
      assert.ok(!JSON.stringify(props).includes('"password"'), `${file}: secret frontmatter in island props`);
    }
  }
}
console.log('Static output, search assets and personal customizations verified.');

for (const removed of ['rss.xml','atom.xml','rss/index.html','atom/index.html','albums/index.html','anime/index.html','diary/index.html','projects/index.html','timeline/index.html','exhibition/index.html','pio','assets/music','FooterConfig.html']) {
  await assert.rejects(access(resolve(output, removed)), { code: 'ENOENT' }, `Removed feature still generated: ${removed}`);
}
const admin = await readFile(resolve(output,'admin/index.html'),'utf8');
for (const file of ['admin/components.js', 'admin/editor.css', 'admin/preview.css', 'admin/mdx-editor.js', 'admin/interface.js', 'admin/preview.js']) await access(resolve(output, file));
assert.ok(admin.indexOf('/admin/components.js') < admin.indexOf('/admin/editor.js'), 'Load component serializers before the editor');
assert.match(admin, /decap-cms@3\.17\.1\//);
assert.match(admin, /decap-cms@3\.17\.1\/dist\/decap-cms\.js"[^>]*integrity="sha384-[A-Za-z0-9+/=]+"[^>]*crossorigin="anonymous"/, 'Pin Decap CMS CDN script with SRI');
assert.ok(admin.includes('type="module"') && admin.includes('/_astro/'), 'Bundle the MDX parser for the static admin page');
for (const asset of (await readdir(resolve(output, '_astro'))).filter(file => file.endsWith('.js'))) {
  const bundle = await readFile(resolve(output, '_astro', asset), 'utf8');
  assert.ok(!/cdn\.jsdelivr\.net\/npm\/mermaid|unpkg\.com\/mermaid/.test(bundle), `_astro/${asset}: Mermaid must load from the local bundle rather than a CDN`);
}
const cmsConfig = await readFile(resolve(output,'admin/config.yml'),'utf8');
assert.match(cmsConfig, /repo: Chen017\/Blog/);
assert.ok(!/local_backend:|Spr-Aachen\/Twilight/.test(cmsConfig), 'Production config must use the correct repository without a local proxy');

// Validate generated local destinations, including downloadable article attachments.
for (const file of publicDocuments) {
 const document = parse(await readFile(resolve(output,file),'utf8'));
 for (const link of document.querySelectorAll('a[href]')) {
  const href=link.getAttribute('href');
  if (!href || /^(?:[a-z][\w+.-]*:|\/\/)/i.test(href)) continue;
  const address=new URL(href, 'https://build.invalid/'+file.replaceAll('\\','/').replace(/index\.html$/, ''));
  const target=resolve(output, decodeURIComponent(address.pathname).slice(1));
  const info=await stat(target).catch(()=>null);
  assert.ok(info, file+': missing local destination '+href);
  if(info.isDirectory()) await access(resolve(target,'index.html'));
 }
}
console.log('Generated local links and attachments verified.');

const musicPage = parse(await readFile(resolve(output,'posts/full-platform-music-players-cloud-local/index.html'),'utf8'));
const musicImages = musicPage.querySelectorAll('.custom-md img');
assert.equal(musicImages.length,12);
for (const image of musicImages) for (const attribute of ['width','height','loading','srcset','data-src']) assert.ok(image.hasAttribute(attribute), 'MDX image missing '+attribute);
