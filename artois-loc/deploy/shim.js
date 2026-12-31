/* Artois Loc · remplace window.claude (base de données, photos, e-mails, utilisateur) par Supabase.
   Le fichier index.html reste identique : il appelle claude.use('db'|'assets'|'mcp'|'user') comme avant. */
(function () {
  'use strict';
  var C = window.ARTOIS_CONFIG || {};
  var sb = window.supabase.createClient(C.supabaseUrl, C.supabaseAnonKey, {
    auth: { persistSession: true, autoRefreshToken: true }
  });
  window.__sb = sb;

  var path = location.pathname.replace(/\/+$/, '');
  var gestion = path === '/gestion' || path.endsWith('/gestion.html');
  // Côté public : on ouvre directement l'espace client (catalogue + réservation)
  // (31/12/2026) seulement sur l'accueil : /location/…, /materiel/… gardent leur adresse
  if (!gestion && (path === '' || path === '/index.html') && !/^#espace-client/.test(location.hash)) {
    try { history.replaceState(null, '', location.pathname + location.search + '#espace-client'); } catch (_) { location.hash = 'espace-client'; }
  }

  // Mesure d'audience sans cookie (côté public seulement) : un total de visites par jour + Vercel Web Analytics
  if (!gestion && !navigator.webdriver) {
    setTimeout(function () { sb.rpc('compter_visite').then(function () {}, function () {}); }, 1500);
    window.va = window.va || function () { (window.vaq = window.vaq || []).push(arguments); };
    var va = document.createElement('script'); va.defer = true; va.src = '/_vercel/insights/script.js'; document.head.appendChild(va);
  }
  if (gestion) window.__visites = function (depuis) { return sb.rpc('stats_visites', { depuis: depuis }); };

  // Sur /gestion : titre et icône d'écran d'accueil propres à la gestion, pas d'indexation Google
  if (gestion) {
    document.title = 'Artois Loc · Gestion';
    document.addEventListener('DOMContentLoaded', function () {
      var m = document.querySelector('link[rel=manifest]'); if (m) m.href = '/manifest-gestion.webmanifest';
      var r = document.createElement('meta'); r.name = 'robots'; r.content = 'noindex'; document.head.appendChild(r);
    });
  }

  /* ---------- connexion ---------- */
  function loginBox() {
    return new Promise(function (resolve) {
      var d = document.createElement('div');
      d.id = 'sbLogin';
      d.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(15,23,42,.55);display:flex;align-items:center;justify-content:center;font:16px system-ui,sans-serif';
      d.innerHTML = '<form style="background:#fff;padding:24px;border-radius:14px;width:min(92vw,360px);display:grid;gap:10px">' +
        '<b style="font-size:18px">Artois Loc · Gestion</b>' +
        '<input name="e" type="email" placeholder="E-mail" required autocomplete="username" style="padding:10px;border:1px solid #ccc;border-radius:8px">' +
        '<input name="p" type="password" placeholder="Mot de passe" required autocomplete="current-password" style="padding:10px;border:1px solid #ccc;border-radius:8px">' +
        '<button style="padding:11px;border:0;border-radius:8px;background:#fe6901;color:#fff;font-weight:600">Se connecter</button>' +
        '<a href="#" class="fg" style="color:#555;font-size:14px">Mot de passe oublié ?</a>' +
        '<small class="x" style="color:#b91c1c"></small></form>';
      // L'appli écoute les clics et formulaires sur toute la page : on garde ceux de la connexion pour nous
      ['submit','click','input','change','keydown','keyup'].forEach(function (t) { d.addEventListener(t, function (e) { e.stopPropagation(); }); });
      document.body.appendChild(d);
      var f = d.querySelector('form');
      d.querySelector('.fg').addEventListener('click', async function (e) {
        e.preventDefault();
        var em = f.e.value.trim(), x = f.querySelector('.x');
        if (!em) { x.textContent = 'Indique ton e-mail au-dessus.'; return; }
        await sb.auth.resetPasswordForEmail(em, { redirectTo: location.origin + '/gestion' });
        x.style.color = '#15803d'; x.textContent = 'Si ce compte existe, un lien a été envoyé par e-mail.';
      });
      f.addEventListener('submit', async function (e) {
        e.preventDefault();
        var r = await sb.auth.signInWithPassword({ email: f.e.value.trim(), password: f.p.value });
        if (r.error) { f.querySelector('.x').textContent = 'E-mail ou mot de passe incorrect.'; return; }
        d.remove(); resolve(r.data.session);
      });
    });
  }

  // Retour depuis le lien « mot de passe oublié » : choisir le nouveau mot de passe
  sb.auth.onAuthStateChange(function (ev) {
    if (ev !== 'PASSWORD_RECOVERY') return;
    setTimeout(async function () {
      var p = prompt('Nouveau mot de passe (8 caractères minimum) :');
      if (p && p.length >= 8) {
        var r = await sb.auth.updateUser({ password: p });
        alert(r.error ? 'Échec : ' + r.error.message : 'Mot de passe changé ✓');
      }
    }, 0);
  });

  /* Gestion : rechargement automatique quand une nouvelle version est mise en ligne. */
  if (gestion && window.__V) (function () {
    var pending = false;
    function busy() {
      var a = document.activeElement, t = a && a.tagName;
      if (t === 'INPUT' || t === 'TEXTAREA' || t === 'SELECT') return true;
      try { if (typeof dirty !== 'undefined' && dirty) return true; } catch (_) {}
      return !!document.querySelector('dialog[open]');
    }
    function banner() {
      if (document.getElementById('vNew')) return;
      var d = document.createElement('div');
      d.id = 'vNew';
      d.setAttribute('role', 'status');
      d.style.cssText = 'position:fixed;left:12px;right:12px;top:12px;z-index:9999;background:#1f2329;color:#fff;border-radius:12px;padding:12px 14px;display:flex;gap:12px;align-items:center;justify-content:space-between;font:600 15px Barlow,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.25)';
      d.innerHTML = '<span>Nouvelle version de la gestion disponible.</span><button type="button" style="background:#fe6901;color:#fff;border:0;border-radius:99px;padding:8px 14px;font:700 14px Barlow,sans-serif;cursor:pointer">Recharger</button>';
      d.querySelector('button').onclick = function () { location.reload(); };
      document.body.appendChild(d);
    }
    async function check() {
      try {
        if (!pending) {
          var r = await fetch('/version.txt', { cache: 'no-store' });
          if (!r.ok) return;
          var v = (await r.text()).trim();
          if (!v || v === window.__V) return;
          pending = true;
        }
        if (busy()) banner(); else location.reload();
      } catch (_) {}
    }
    setInterval(check, 60000);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) check(); });
    window.addEventListener('focus', check);
  })();

  var ready = (async function () {
    var s = (await sb.auth.getSession()).data.session;
    var anon = s && s.user && s.user.is_anonymous;
    if (gestion) {
      if (!s || anon) {
        if (s) await sb.auth.signOut();
        if (document.readyState === 'loading') await new Promise(function (r) { document.addEventListener('DOMContentLoaded', r); });
        s = await loginBox();
      }
    } else if (!s) {
      s = await anonIn();
    }
    return s;
  })().catch(function () { return null; });

  /* Session anonyme du visiteur : si elle échoue (réseau mobile, limite du service),
     le catalogue reste lisible ; on réessaie au moment d'envoyer une demande. */
  async function anonIn() {
    for (var k = 0; k < 2; k++) {
      try {
        var r = await sb.auth.signInAnonymously();
        if (!r.error && r.data && r.data.session) return r.data.session;
      } catch (e) {}
      await new Promise(function (ok) { setTimeout(ok, 800); });
    }
    return null;
  }
  async function sess() {
    var s = await ready;
    if (!s && !gestion) { s = await anonIn(); if (s) ready = Promise.resolve(s); }
    return s;
  }

  /* ---------- base de données (même forme que l'API des artefacts) ---------- */
  function snapDoc(id, data) { return { id: id, exists: !!data, data: function () { return data || undefined; } }; }

  function collection(col) {
    return {
      doc: function (id) {
        id = String(id);
        return {
          get: async function () {
            var r = await sb.from('docs').select('data').eq('col', col).eq('id', id).maybeSingle();
            if (r.error) throw r.error;
            return snapDoc(id, r.data ? r.data.data : null);
          },
          set: async function (data) {
            var r = await sb.from('docs').upsert({ col: col, id: id, data: data });
            if (r.error) throw r.error;
            touched(col, id);
          },
          update: async function (data) {
            var g = await sb.from('docs').select('data').eq('col', col).eq('id', id).maybeSingle();
            if (g.error) throw g.error;
            if (!g.data) { var e = new Error('not-found'); e.code = 'not-found'; throw e; }
            var r = await sb.from('docs').update({ data: Object.assign({}, g.data.data, data) }).eq('col', col).eq('id', id);
            if (r.error) throw r.error;
            touched(col, id);
          },
          delete: async function () {
            var r = await sb.from('docs').delete().eq('col', col).eq('id', id);
            if (r.error) throw r.error;
          }
        };
      },
      onSnapshot: function (cb, onErr) {
        var stop = false, t = null;
        async function load() {
          var all = [], from = 0, step = 1000;
          for (;;) {
            var r = await sb.from('docs').select('id,data').eq('col', col).order('id').range(from, from + step - 1);
            if (r.error) { if (onErr) onErr({ code: r.error.code || 'unavailable', message: r.error.message }); return; }
            all = all.concat(r.data);
            if (r.data.length < step) break;
            from += step;
          }
          if (stop) return;
          cb({ metadata: { fromCache: false }, docs: all.map(function (x) { return snapDoc(x.id, x.data); }) });
        }
        function soon() { clearTimeout(t); t = setTimeout(load, 250); }
        load();
        listeners.push({ col: col, fn: soon });
        return function () { stop = true; listeners = listeners.filter(function (l) { return l.fn !== soon; }); };
      }
    };
  }

  var listeners = [];
  function fire(col) { listeners.forEach(function (l) { if (l.col === col) l.fn(); }); }
  var channel = null;
  function live() {
    if (channel) return;
    channel = sb.channel('docs-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'docs' }, function (p) {
        var col = (p.new && p.new.col) || (p.old && p.old.col);
        if (col) fire(col);
      })
      .subscribe();
    // Si l'onglet revient au premier plan, on recharge (connexion coupée sur mobile)
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) listeners.forEach(function (l) { l.fn(); });
    });
  }

  // Après qu'un visiteur a enregistré sa demande : prévenir Artois Loc par e-mail
  var notifyT = null;
  function touched(col, id) {
    fire(col);
    if (col === 'demandes' && !gestion) {
      clearTimeout(notifyT);
      notifyT = setTimeout(function () { sb.functions.invoke('notify', { body: { uid: id } }).catch(function () {}); }, 400);
    }
  }

  /* ---------- photos ---------- */
  var assets = {
    upload: async function (blob) {
      var ext = ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' })[blob.type] || 'bin';
      var rnd = (crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + Math.random().toString(36).slice(2));
      var id = rnd + '.' + ext;
      var r = await sb.storage.from('photos').upload(id, blob, { contentType: blob.type || 'application/octet-stream', upsert: false });
      if (r.error) throw r.error;
      return { id: id };
    }
  };

  /* ---------- e-mails (bon de sortie, récapitulatif de retour) ---------- */
  var mcp = {
    callTool: async function (server, tool, args) {
      if (tool !== 'send_message') throw new Error('Outil non disponible : ' + server + '/' + tool);
      var r = await sb.functions.invoke('send-mail', { body: args });
      if (r.error) throw r.error;
      return r.data;
    }
  };

  /* ---------- utilisateur ---------- */
  var user = {
    id: async function () { var s = await sess(); return s ? s.user.id : null; },
    can: async function () { var s = await sess(); return !!s; },
    signOut: async function () { await sb.auth.signOut(); location.reload(); }
  };

  window.claude = {
    use: async function (what) {
      await ready;
      if (what === 'db') { live(); return { collection: collection }; }
      if (what === 'assets') { if (!gestion) throw new Error('assets'); return assets; }
      if (what === 'mcp') { if (!gestion) throw new Error('mcp'); return mcp; }
      if (what === 'user') return user;
      throw new Error('Capacité inconnue : ' + what);
    }
  };
})();
