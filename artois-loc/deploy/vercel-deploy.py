#!/usr/bin/env python3
"""Envoie dist/ sur Vercel (projet artois-loc). La clé est ajoutée par le proxy de la session, ou via VERCEL_TOKEN."""
import hashlib, json, os, sys, urllib.request
TEAM = os.environ.get('VERCEL_TEAM', 'team_D1Sh3AlWG37vzoWyP236V0XC')
API = 'https://api.vercel.com'
H = {'Authorization': 'Bearer ' + os.environ.get('VERCEL_TOKEN', 'proxy-injected')}
def call(method, path, body=None, headers=None, raw=False):
    data = body if raw else (json.dumps(body).encode() if body is not None else None)
    h = dict(H, **(headers or {}))
    if not raw and body is not None: h['Content-Type'] = 'application/json'
    sep = '&' if '?' in path else '?'
    req = urllib.request.Request(API + path + sep + 'teamId=' + TEAM, data=data, method=method, headers=h)
    try:
        with urllib.request.urlopen(req) as r: return json.loads(r.read() or b'{}')
    except urllib.error.HTTPError as e:
        sys.exit(f'{method} {path} → {e.code} {e.read()[:400]!r}')
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'dist')
files = []
for d, _, fs in os.walk(root):
    for f in fs:
        p = os.path.join(d, f); b = open(p, 'rb').read(); sha = hashlib.sha1(b).hexdigest()
        call('POST', '/v2/files', b, {'Content-Type': 'application/octet-stream', 'x-vercel-digest': sha}, raw=True)
        files.append({'file': os.path.relpath(p, root).replace(os.sep, '/'), 'sha': sha, 'size': len(b)})
print(len(files), 'fichiers envoyés')
dep = call('POST', '/v13/deployments?skipAutoDetectionConfirmation=1', {
    'name': 'artois-loc', 'project': 'artois-loc', **({} if os.environ.get('PREVIEW') else {'target': 'production'}), 'files': files,
    'projectSettings': {'framework': None, 'buildCommand': None, 'installCommand': None, 'outputDirectory': None}})
print('Déploiement :', dep.get('id'), dep.get('readyState'), 'https://' + dep.get('url', ''))
