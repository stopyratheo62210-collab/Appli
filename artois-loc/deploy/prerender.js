/* Pages pour Google (31/12/2026) : écrit dans chaque page fabriquée par seo-pages.py le contenu que le site
   affiche réellement (nom, prix, caution, caractéristiques, liens), pour qu'il soit lisible sans JavaScript.
   Le contenu vient du site lui-même (rendu dans un navigateur) : rien n'est inventé ni recopié à la main.
   Il est placé dans <section id="v-cat" hidden> : invisible, et remplacé par le site dès son démarrage.
   Usage (depuis build.sh) : node prerender.js <siteUrl>                                                   */
const {chromium} = require('playwright'); const fs = require('fs'), path = require('path');
const SITE = (process.argv[2] || 'https://www.artoisloc.fr').replace(/\/$/, ''), D = path.join(__dirname, 'dist');
const V = JSON.parse(fs.readFileSync(D + '/vercel.json', 'utf8'));
const EMPTY = '<section id="v-cat" hidden></section>';
const pages = [];
for (const f of fs.readdirSync(D + '/location')) if (f.endsWith('.html')) pages.push('/location/' + f.slice(0, -5));
pages.push('/materiel'); for (const f of fs.readdirSync(D + '/materiel')) if (f.endsWith('.html')) pages.push('/materiel/' + f.slice(0, -5));
for (const r of V.rewrites) if (!r.source.includes(':') && r.destination === r.source + '.html' && r.source !== '/materiel' && r.source !== '/gestion') pages.push(r.source);
function fileFor(p) {
  for (const w of V.rewrites) { if (w.destination.startsWith('http')) continue;
    const m = p.match(new RegExp('^' + w.source.replace(/:([a-z]+)\*?/g, '([^/]+)') + '$'));
    if (m) { let k = 0; p = w.destination.replace(/:([a-z]+)\*?/g, () => m[++k]); break } }
  return path.join(D, decodeURIComponent(p === '/' ? '/index.html' : p));
}
(async () => {
  const b = await chromium.launch(), c = await b.newContext({viewport: {width: 1366, height: 900}});
  await c.route(SITE + '/**', r => { const u = new URL(r.request().url()); let f = fileFor(u.pathname);
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) return r.fulfill({status: 404, body: ''});
    if (/\/(location|materiel)\b|\/(comment-ca-marche|contact|mentions-legales|conditions-generales|annulation|retractation|confidentialite|cookies|mediation)\.html$/.test(f) && r.request().resourceType() === 'document') {
      // la page sans le contenu déjà écrit (cas d'un 2e passage)
      const h = fs.readFileSync(f, 'utf8').replace(/<section id="v-cat" hidden>[\s\S]*?<!--\/pre--><\/section>/, EMPTY);
      return r.fulfill({body: h, contentType: 'text/html'}) }
    r.fulfill({body: fs.readFileSync(f), contentType: f.endsWith('.js') ? 'application/javascript' : f.endsWith('.html') ? 'text/html' : f.endsWith('.css') ? 'text/css' : undefined}) });
  await c.route(/vercel\/insights|\/rpc\/compter_visite/, r => r.fulfill({status: 204, body: ''}));
  const bad = [], errs = []; let n = 0;
  async function one(p) {
    const pg = await c.newPage(); pg.on('pageerror', e => errs.push(p + ' : ' + e.message));
    try {
      await pg.goto(SITE + p, {waitUntil: 'domcontentloaded'});
      await pg.waitForFunction(() => document.querySelector('#v-cat .w-main') && document.querySelector('#v-cat .w-main h1,#v-cat .w-main h2') && !/Chargement du catalogue/.test(document.querySelector('#v-cat .w-main').textContent), null, {timeout: 20000});
      await pg.waitForTimeout(400);
      const html = await pg.evaluate(() => {
        const m = document.querySelector('#v-cat .w-main').cloneNode(true);
        m.querySelectorAll('script,style,svg,input,select,textarea,form,label,.w-av,.w-fav,.cal,details.w-pcal,.w-howln,.w-hb,.w-mbar,.w-cta,.w-filters,[aria-hidden="true"]').forEach(e => e.remove());
        m.querySelectorAll('details').forEach(d => d.setAttribute('open', ''));
        m.querySelectorAll('button').forEach(bt => { const sp = bt.dataset.sp, cat = bt.dataset.spcat; let u = null;
          const slug = x => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
          const PG = {home: '/', produits: '/materiel', comment: '/comment-ca-marche', contact: '/contact', mentions: '/mentions-legales', cgl: '/conditions-generales', annulation: '/annulation', retractation: '/retractation', confidentialite: '/confidentialite', cookies: '/cookies', mediation: '/mediation'};
          if (cat !== undefined) u = cat ? '/materiel/' + slug(cat) : '/materiel'; else if (sp) u = sp.startsWith('fiche-') ? '/location/' + encodeURIComponent(sp.slice(6)) : PG[sp] || null;
          const t = bt.textContent.trim();
          if (u && t) { const a = document.createElement('a'); a.href = u; a.innerHTML = bt.innerHTML; bt.replaceWith(a) }
          else if (t && bt.querySelector('h1,h2,h3,p,div')) { const d = document.createElement('div'); d.innerHTML = bt.innerHTML; bt.replaceWith(d) }
          else bt.remove() });
        m.querySelectorAll('img').forEach(i => { i.setAttribute('loading', 'lazy'); i.removeAttribute('fetchpriority') });
        m.querySelectorAll('*').forEach(e => { for (const a of [...e.attributes]) if (/^(on|data-|style$|tabindex$|id$|for$|aria-controls$)/.test(a.name)) e.removeAttribute(a.name) });
        m.querySelectorAll('div,p,section,ul,li,span').forEach(e => { if (!e.textContent.trim() && !e.querySelector('img,a')) e.remove() });
        return {h1: (m.querySelector('h1') || {}).textContent || '', text: m.textContent.replace(/\s+/g, ' ').trim(), html: m.innerHTML.replace(/\s{2,}/g, ' ')};
      });
      if (p.startsWith('/location/') && /introuvable/i.test(html.h1)) throw new Error('fiche introuvable');
      if (html.text.length < 80) throw new Error('contenu trop court (' + html.text.length + ')');
      const f = fileFor(p), src = fs.readFileSync(f, 'utf8').replace(/<section id="v-cat" hidden>[\s\S]*?<!--\/pre--><\/section>/, EMPTY);
      if (!src.includes(EMPTY)) throw new Error('section v-cat introuvable');
      fs.writeFileSync(f, src.replace(EMPTY, '<section id="v-cat" hidden><div class="w-main">' + html.html.replace(/<\/script/gi, '<\\/script') + '</div><!--/pre--></section>'));
      n++;
    } catch (e) { bad.push(p + ' : ' + e.message.split('\n')[0]) } finally { await pg.close() }
  }
  const q = [...pages]; await Promise.all(Array.from({length: 6}, async () => { while (q.length) await one(q.shift()) }));
  await b.close();
  console.log('contenu écrit dans', n, '/', pages.length, 'pages');
  if (errs.length) console.log('erreurs JS :', errs.slice(0, 5));
  if (bad.length) { console.log('ÉCHEC :', bad.slice(0, 10)); process.exit(1) }
})();
