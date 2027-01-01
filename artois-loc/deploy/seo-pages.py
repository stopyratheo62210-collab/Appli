#!/usr/bin/env python3
"""Pages pour Google (31/12/2026) : une page par fiche (/location/<id>), par catégorie (/materiel/<cat>)
et par page fixe, avec leur titre, leur description et leur adresse canonique. Puis le sitemap.
Le contenu est celui du site : la page charge le même site, qui affiche la bonne fiche d'après l'adresse.
Usage (depuis build.sh) : python3 seo-pages.py <supabaseUrl> <siteUrl>
Seulement le catalogue public (aucun client, aucune valeur d'achat)."""
import sys, json, re, os, html, unicodedata, urllib.request, datetime
URL, SITE = sys.argv[1].rstrip('/'), sys.argv[2].rstrip('/')
cfg = open('config.js', encoding='utf-8').read()
KEY = re.search(r"supabaseAnonKey:\s*'([^']+)'", cfg).group(1)
req = urllib.request.Request(URL + '/rest/v1/docs?col=eq.public&id=eq.catalogue&select=data', headers={'apikey': KEY, 'Authorization': 'Bearer ' + KEY})
items = json.loads(urllib.request.urlopen(req, timeout=30).read())[0]['data']['items']
assert len(items) > 50, 'catalogue trop petit : %d' % len(items)
src = open('dist/index.html', encoding='utf-8').read()
# Le code et le style du site vont dans 2 fichiers communs (sinon chaque page pèse 380 Ko)
import hashlib
def ext(h, tag, ext_, mk):
    o, c = '<' + tag + '>', '</' + tag + '>'
    # le plus gros bloc (le code du site), pas les petits blocs de head.html
    bl = [(m.start(), h.find(c, m.start())) for m in re.finditer(re.escape(o), h)]
    i, j = max(bl, key=lambda x: x[1] - x[0])
    assert i > 0 and j > i, tag
    body = h[i + len(o):j]
    name = 'site-' + hashlib.sha1(body.encode()).hexdigest()[:10] + ext_
    open('dist/' + name, 'w', encoding='utf-8').write(body)
    return h[:i] + mk('/' + name) + h[j + len(c):]
assert src.count('<head>') == 1
assert '<base href="/">' in src  # ajoutée par build.sh (images et liens relatifs depuis /location/…)
src = ext(src, 'style', '.css', lambda u: '<link rel="stylesheet" href="' + u + '">')
src = ext(src, 'script', '.js', lambda u: '<script src="' + u + '"></script>')

def norm(s): return ''.join(c for c in unicodedata.normalize('NFD', str(s or '')) if unicodedata.category(c) != 'Mn').lower().strip()
def slug(c): return re.sub(r'^-|-$', '', re.sub(r'[^a-z0-9]+', '-', norm(c)))
def eur(n):
    n = round(float(n), 2)
    t = ('%d' % n) if n == int(n) else ('%.2f' % n).replace('.', ',')
    return re.sub(r'(\d)(?=(\d{3})+(?!\d))', '\\1 ', t) + ' €'
def nom(i):
    n = re.sub(r'\s+n°\s*\d+$', '', i.get('nom', ''), flags=re.I)
    return n[:1].lower() + n[1:] if len(n) > 1 and n[1:2].islower() else n
def minrate(i):
    v = [float(i[k]) for k in ('prixJour', 'p2', 'p5', 'p20') if float(i.get(k) or 0) > 0]
    return min(v) if v else 0
Z = ' à Avion (62) · Artois Loc'
first = {}
for i in items:
    if i.get('grp') and i['grp'] not in first: first[i['grp']] = i['id']

def page(path, title, desc, canon, extra=''):
    h = src
    h = re.sub(r'<title>[^<]*</title>', '<title>' + html.escape(title) + '</title>', h, 1)
    h = re.sub(r'<meta name="description" content="[^"]*">', '<meta name="description" content="' + html.escape(desc) + '">', h, 1)
    h = h.replace('<link rel="canonical" href="' + SITE + '/">', '<link rel="canonical" href="' + SITE + canon + '">', 1)
    h = re.sub(r'<meta property="og:title" content="[^"]*">', '<meta property="og:title" content="' + html.escape(title) + '">', h, 1)
    h = re.sub(r'<meta property="og:description" content="[^"]*">', '<meta property="og:description" content="' + html.escape(desc) + '">', h, 1)
    h = h.replace('<meta property="og:url" content="' + SITE + '/">', '<meta property="og:url" content="' + SITE + canon + '">', 1)
    if extra: h = h.replace('</head>', extra + '</head>', 1)
    f = 'dist' + path + '.html'
    os.makedirs(os.path.dirname(f), exist_ok=True)
    open(f, 'w', encoding='utf-8').write(h)

assert '<link rel="canonical" href="' + SITE + '/">' in src, 'canonique de l\'accueil introuvable'
urls = ['/']
# fiches
for i in items:
    n, m = nom(i), (float(i.get('prixJour') or 0) if i.get('vente') else minrate(i))
    usure = not i.get('vente') and float(i.get('usurePx') or 0) > 0 and not m
    if i.get('vente'):
        t = n + ' · en vente' + Z
        d = 'En vente chez Artois Loc, à Avion (Pas-de-Calais)' + (' : ' + eur(m) + ' TTC l\'unité' if m else '') + '. À récupérer au dépôt ou avec votre livraison.'
    else:
        t = 'Location ' + n + Z
        d = 'Louez ' + n + ' à Avion (Pas-de-Calais)' + (' dès ' + eur(m) + ' TTC par jour' if m else (', usure facturée au millimètre' if usure else '')) + (', caution ' + eur(i['caution']) if float(i.get('caution') or 0) else '') + '. Retrait au dépôt ou livraison dans les Hauts-de-France, particuliers et professionnels.'
    cid = first.get(i.get('grp'), i['id'])
    canon = '/location/' + cid
    ld = {'@context': 'https://schema.org', '@type': 'Product', 'name': n, 'description': d, 'url': SITE + canon, 'category': i.get('cat', ''),
          'brand': {'@type': 'Brand', 'name': 'Artois Loc'}}
    if m and not (i.get('vente') and i.get('etat') == 'En panne'):
        ld['offers'] = {'@type': 'Offer', 'price': str(m), 'priceCurrency': 'EUR', 'url': SITE + canon,
                        'availability': 'https://schema.org/InStock', 'seller': {'@type': 'LocalBusiness', 'name': 'Artois Loc'}}
        if not i.get('vente'): ld['offers']['businessFunction'] = 'http://purl.org/goodrelations/v1#LeaseOut'
    page('/location/' + i['id'], t, d, canon, '<script type="application/ld+json">' + json.dumps(ld, ensure_ascii=False).replace('</', '<\\/') + '</script>')
    if cid == i['id']: urls.append(canon)
# catégories
cats = sorted({i.get('cat') or 'Divers' for i in items})
page('/materiel', 'Tout notre matériel en location' + Z, 'Location de matériel à Avion (Pas-de-Calais) : prix par jour, disponibilités en direct, retrait au dépôt ou livraison dans les Hauts-de-France.', '/materiel')
urls.append('/materiel')
for c in cats:
    p = '/materiel/' + slug(c)
    page(p, 'Location ' + c.lower() + Z, 'Location ' + c.lower() + ' à Avion (Pas-de-Calais) : prix par jour, disponibilités en direct, retrait au dépôt ou livraison dans les Hauts-de-France.', p)
    urls.append(p)
# pages fixes
FIX = [('/comment-ca-marche', 'Comment louer'), ('/contact', 'Contact'), ('/mentions-legales', 'Mentions légales'), ('/conditions-generales', 'Conditions générales de location'),
       ('/annulation', 'Annulation et remboursement'), ('/retractation', 'Rétractation'), ('/confidentialite', 'Confidentialité (RGPD)'), ('/cookies', 'Cookies'), ('/mediation', 'Médiation')]
for p, t in FIX:
    page(p, t + ' · Artois Loc', 'Artois Loc, location de matériel à Avion (Pas-de-Calais) : ' + t.lower() + '.', p)
    urls.append(p)
# adresse inconnue (fiche ajoutée depuis) : le site s'affiche quand même, sans être indexé
h404 = src.replace('<meta name="apple-mobile-web-app-title" content="Artois Loc">', '<meta name="apple-mobile-web-app-title" content="Artois Loc">\n<meta name="robots" content="noindex">', 1)
open('dist/404.html', 'w', encoding='utf-8').write(h404)
# réécritures Vercel
v = json.load(open('dist/vercel.json', encoding='utf-8'))
v['rewrites'] = [r for r in v['rewrites'] if not r['source'].startswith(('/location', '/materiel'))] + \
    [{'source': '/location/:id', 'destination': '/location/:id.html'}, {'source': '/materiel', 'destination': '/materiel.html'},
     {'source': '/materiel/:c', 'destination': '/materiel/:c.html'}] + [{'source': p, 'destination': p + '.html'} for p, _ in FIX]
json.dump(v, open('dist/vercel.json', 'w', encoding='utf-8'), indent=2, ensure_ascii=False)
# sitemap
day = datetime.date.today().isoformat()
open('dist/sitemap.xml', 'w', encoding='utf-8').write('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    ''.join('<url><loc>' + html.escape(SITE + u) + '</loc><lastmod>' + day + '</lastmod></url>\n' for u in urls) + '</urlset>\n')
print('pages Google :', len(urls), 'dans le sitemap,', len(items), 'fiches')
