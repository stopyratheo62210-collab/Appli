#!/usr/bin/env bash
# Fabrique le dossier dist/ à mettre en ligne. Usage : bash build.sh
set -euo pipefail
cd "$(dirname "$0")"
SRC=..
[ -f config.js ] || { echo "Il manque config.js (copier config.example.js et le remplir)"; exit 1; }
URL=$(sed -n "s/.*supabaseUrl: *'\([^']*\)'.*/\1/p" config.js)
SITE=$(sed -n "s/.*siteUrl: *'\([^']*\)'.*/\1/p" config.js)
[ -n "$URL" ] && [ -n "$SITE" ] || { echo "config.js incomplet"; exit 1; }
# Conditions générales en PDF (jointes au contrat) : refaites à partir du texte de index.html
if node -e "require('playwright')" 2>/dev/null; then node cgl-pdf.js >/dev/null; fi
[ -f public/cgl-artois-loc-v2.5.pdf ] || { echo "Il manque public/cgl-artois-loc-v2.5.pdf (node cgl-pdf.js)"; exit 1; }
rm -rf dist && mkdir -p dist
cp -r "$SRC/img" dist/
for f in hdf.txt logo-mail.jpg logo.png; do [ -f "$SRC/$f" ] && cp "$SRC/$f" dist/; done
[ -d public ] && cp -r public/. dist/
cp config.js shim.js vendor/supabase.js dist/
python3 - "$SRC/index.html" dist/index.html "$SITE" <<'PY'
import sys,re
src,dst,site=sys.argv[1:4]
h=open(src,encoding='utf-8').read()
# 1) le lien de l'espace client pointe vers le vrai site
old="https://claude.ai/artifact/JmMXYiTnwtHjj2NuDK7m3g#espace-client"
assert old in h, "lien espace client introuvable"
h=h.replace(old,site.rstrip('/')+'/#espace-client')
# 2) Supabase + config + shim juste avant le script de l'appli
inj='<script src="/supabase.js"></script>\n<script src="/config.js"></script>\n<script src="/shim.js"></script>\n'
i=h.find('<script>');assert i>0, "script de l'appli introuvable"
h=h[:i]+inj+h[i:]
# 3) le reste (SEO, icônes) s'insère dans <head> s'il existe
import os
if os.path.exists('head.html'):
    extra=open('head.html',encoding='utf-8').read().replace('{{SITE}}',site.rstrip('/'))
    h=h.replace('</head>',extra+'</head>',1)
# 4) polices hébergées sur le site (pas d'appel à Google = pas de transfert d'adresse IP)
h=re.sub(r'<link rel="preconnect" href="https://fonts\.g[^>]*>\s*','',h)
h=re.sub(r'<link href="https://fonts\.googleapis\.com/[^>]*>','<link href="/fonts/fonts.css" rel="stylesheet">',h)
assert 'fonts.googleapis' not in h and 'fonts.gstatic' not in h, "police Google restante"
h=h.replace('<title>Artois Loc V3 · Gestion</title>','<title>Artois Loc · Location de matériel à Avion (62), Hauts-de-France</title>',1)
# (01/01/2027) adresses relatives (img/…) toujours depuis la racine, même après /materiel/… ou /location/…
assert h.count('<head>')==1 and '<base ' not in h
h=h.replace('<head>','<head>\n<base href="/">',1)
open(dst,'w',encoding='utf-8').write(h)
PY
# Page de gestion séparée : son propre manifeste (écran d'accueil → /gestion), pas d'indexation
python3 - "$SITE" <<'PYG'
import sys
site=sys.argv[1].rstrip('/')
h=open('dist/index.html',encoding='utf-8').read()
rep=[('<link rel="manifest" href="/manifest.webmanifest">','<link rel="manifest" href="/manifest-gestion.webmanifest">'),
     ('<meta name="apple-mobile-web-app-title" content="Artois Loc">','<meta name="apple-mobile-web-app-title" content="Gestion">\n<meta name="robots" content="noindex">'),
     ('<link rel="canonical" href="'+site+'/">',''),('<link rel="apple-touch-icon" href="/apple-touch-icon.png">','<link rel="apple-touch-icon" href="/apple-touch-icon-gestion.png">')]
for a,b in rep:
    assert a in h, a
    h=h.replace(a,b,1)
import re
h=re.sub(r'<title>[^<]*</title>','<title>Artois Loc · Gestion</title>',h,1)
open('dist/gestion.html','w',encoding='utf-8').write(h)
PYG
# Module des certificats de conformité : ajouté à /gestion seulement (jamais au site public)
python3 - <<'PYC'
import json
f='dist/gestion.html';h=open(f,encoding='utf-8').read()
for a,b in json.load(open('certificats/patch.json',encoding='utf-8')):
    assert h.count(a)==1, 'point d insertion certificats : '+a[:60]
    h=h.replace(a,b,1)
open(f,'w',encoding='utf-8').write(h)
PYC
[ ! -e dist/certificats-depart.json ] || { echo "certificats-depart.json ne doit jamais être publié"; exit 1; }
# Version du site : la gestion compare avec /version.txt et se recharge toute seule après une mise en ligne
V=$(cat dist/index.html shim.js certificats/patch.json | sha1sum | cut -c1-12)
echo "$V" > dist/version.txt
python3 - "$V" <<'PYV'
import sys
f='dist/gestion.html';h=open(f,encoding='utf-8').read()
assert '<script src="/shim.js">' in h
h=h.replace('<script src="/shim.js">','<script>window.__V="'+sys.argv[1]+'"</script>\n<script src="/shim.js">',1)
open(f,'w',encoding='utf-8').write(h)
PYV
# Images lourdes allégées (copie dans dist seulement)
python3 - <<'PY2'
import glob,os
from PIL import Image
for f in glob.glob('dist/img/*.jpg'):
    if os.path.getsize(f)>200000:
        i=Image.open(f).convert('RGB');i.thumbnail((1600,1600));i.save(f,quality=80,optimize=True,progressive=True)
PY2
# Redirections lues par Netlify (le site de gestion, et les photos stockées dans Supabase)
cat > dist/_redirects <<R
/gestion  /gestion.html  200
/_blob/*  ${URL%/}/storage/v1/object/public/photos/:splat  200
R
cat > dist/_headers <<R
/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  X-Frame-Options: SAMEORIGIN
/img/*
  Cache-Control: public, max-age=604800
R
# Réglages Vercel (mêmes redirections et en-têtes)
cat > dist/vercel.json <<R
{
  "cleanUrls": false,
  "rewrites": [
    { "source": "/gestion", "destination": "/gestion.html" },
    { "source": "/_blob/:path*", "destination": "${URL%/}/storage/v1/object/public/photos/:path*" }
  ],
  "headers": [
    { "source": "/(.*)", "headers": [
      { "key": "X-Content-Type-Options", "value": "nosniff" },
      { "key": "Referrer-Policy", "value": "strict-origin-when-cross-origin" },
      { "key": "X-Frame-Options", "value": "SAMEORIGIN" } ] },
    { "source": "/img/(.*)", "headers": [ { "key": "Cache-Control", "value": "public, max-age=604800" } ] }
  ]
}
R
cat > dist/robots.txt <<R
User-agent: *
Disallow: /gestion
Sitemap: ${SITE%/}/sitemap.xml
R
# Pages pour Google (une par fiche, catégorie et page fixe) + sitemap + réécritures Vercel
python3 seo-pages.py "$URL" "$SITE"
# Contenu réel de chaque page écrit dans le HTML (lisible par Google sans JavaScript)
node prerender.js "$SITE" || { echo "ERREUR : contenu des pages Google non écrit"; exit 1; }
echo "OK : dist/ prêt ($(du -sh dist | cut -f1))"
