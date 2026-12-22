// Shared by the iPad pages: where the data lives, the saved copy, the editor sheet, toasts.
// Each page paints at once from the copy kept on the iPad, then checks the saved copy. Edits are kept on the iPad
// first and sent straight away; if the saved copy can't be reached they are sent when it can.
// Since 14 Dec 2026 the saved copy is in Google Drive (apps-script-store/Code.gs) when the device holds a key,
// because the hospital network blocks Tailscale. Without a key it is the Mac (ipad_server.py), as before.
(function () {
  'use strict';
  var I = window.IPAD = {};

  // Keep a copy of the pages on this device, so they open when the Mac can't be reached (sw.js).
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(function () {});

  I.$ = function (id) { return document.getElementById(id); };
  I.h = function (tag, cls, text) {
    var el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text != null) el.textContent = text;
    for (var i = 3; i < arguments.length; i++) if (arguments[i]) el.appendChild(arguments[i]);
    return el;
  };
  I.clear = function (el) { while (el.firstChild) el.removeChild(el.firstChild); return el; };
  I.uid = function () { return Math.random().toString(36).slice(2, 10); };
  I.recall = function (k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
  I.keep = function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode or full */ } };
  I.tap = function (el, fn) { el.addEventListener('click', function (e) { e.stopPropagation(); fn(e); }); return el; };

  // ---------- where the data lives ----------
  // The key is "<Google web app id>.<secret>". It arrives once in the page address (#k=...) or is pasted into the
  // box below, and is then kept on the device. It is in no file on the public site.
  function readKey(text) { var m = /(?:^|[#&?=\s])([\w-]{30,})\.([\w-]{20,})\s*$/.exec(String(text || '').trim()); return m ? { id: m[1], key: m[2] } : null; }
  var CLOUD = (function () {
    var got = /[#&]k=/.test(location.hash || '') ? readKey(location.hash) : null;
    if (got) I.keep('ipad.cloud', got);
    var c = got || I.recall('ipad.cloud');
    return c && c.id && c.key ? c : null;
  })();
  var LOCAL = /^(localhost|127\.0\.0\.1)$|\.ts\.net$/.test(location.hostname);
  I.cloud = !!CLOUD;
  I.where = CLOUD ? 'Google' : 'the Mac';
  I.hash = CLOUD ? '#k=' + CLOUD.id + '.' + CLOUD.key : ''; // carried on the links between pages, so any page added to the Home Screen has it

  // I.api(op, body) -> Promise of { status, d }.  op: get, put, weeks, extras, ttc, import; through Google also prices.
  I.api = function (op, body) {
    body = body || {};
    if (CLOUD) {
      var send = { k: CLOUD.key, op: op };
      for (var f in body) send[f] = body[f];
      // Sent as plain text so the browser asks Google directly, without a permission round trip first.
      return fetch('https://script.google.com/macros/s/' + CLOUD.id + '/exec', { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(send), cache: 'no-store' })
        .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
        .then(function (j) { if (j.status === 403) I.askKey('That key was not accepted.'); return { status: j.status, d: j.body }; });
    }
    var json = { 'Content-Type': 'application/json' }, url, opt = { cache: 'no-store' };
    if (op === 'get') url = '/api/store/' + body.name;
    else if (op === 'put') { url = '/api/store/' + body.name; opt = { method: 'PUT', headers: json, body: JSON.stringify({ rev: body.rev, data: body.data, snapshot: body.snapshot }) }; }
    else if (op === 'weeks') url = '/api/weeks';
    else if (op === 'extras') url = '/api/extras' + (body.refresh ? '?refresh=1' : '');
    else if (op === 'ttc') url = '/api/ttc-alerts';
    else if (op === 'import') { url = '/api/import/' + body.name; opt = { method: 'POST', headers: json, body: '{}' }; }
    else return Promise.reject(new Error('No such request'));
    return fetch(url, opt).then(function (r) { return r.json().then(function (d) { return { status: r.status, d: d }; }); });
  };

  // A page that needs the data, opened on the public site on a device that has no key yet: ask for it once.
  var asking = false;
  I.askKey = function (why) {
    if (asking || !document.body) return;
    asking = true;
    var back = document.createElement('div'), box = document.createElement('div'), p = document.createElement('p'), inp = document.createElement('input'), btn = document.createElement('button');
    back.style.cssText = 'position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;padding:20px';
    box.style.cssText = 'background:#fbf9f5;color:#171614;border-radius:16px;padding:22px;max-width:440px;width:100%;font:16px -apple-system,system-ui,sans-serif';
    p.textContent = (why ? why + ' ' : '') + 'This page needs its key. Paste the key, or the set-up link, here once on this device.';
    p.style.cssText = 'margin:0 0 14px;line-height:1.4';
    inp.type = 'password'; inp.placeholder = 'Key'; inp.autocapitalize = 'off'; inp.autocomplete = 'off';
    inp.style.cssText = 'width:100%;box-sizing:border-box;font:inherit;padding:10px 12px;border:1px solid #c9c3b8;border-radius:10px;margin-bottom:12px';
    btn.textContent = 'Save'; btn.style.cssText = 'font:inherit;font-weight:600;padding:10px 18px;border:0;border-radius:10px;background:#171614;color:#fbf9f5';
    btn.addEventListener('click', function () {
      var got = readKey(inp.value);
      if (!got) { p.textContent = 'That does not look like the key. It is two long runs of letters and numbers joined by a full stop.'; return; }
      I.keep('ipad.cloud', got);
      location.replace(location.pathname + '#k=' + got.id + '.' + got.key);
      location.reload();
    });
    box.appendChild(p); box.appendChild(inp); box.appendChild(btn); back.appendChild(box); document.body.appendChild(back);
    inp.focus();
  };
  I.needKey = function () { if (!CLOUD && !LOCAL) { if (document.body) I.askKey(); else document.addEventListener('DOMContentLoaded', function () { I.askKey(); }); } };

  // ---------- toast ----------
  var toastEl = null, toastT = 0;
  I.toast = function (msg, label, fn, ms) {
    if (toastEl) toastEl.remove();
    clearTimeout(toastT);
    toastEl = I.h('div', 'toast', null, I.h('span', null, msg));
    if (label) toastEl.appendChild(I.tap(I.h('button', null, label), function () { toastEl.remove(); fn(); }));
    document.body.appendChild(toastEl);
    var el = toastEl;
    toastT = setTimeout(function () { el.remove(); }, ms || (label ? 7000 : 3500));
  };

  // ---------- saved copy ----------
  var stores = [];
  I.Store = function (name, onChange) {
    I.needKey();
    var key = 'ipad.store.' + name, self = this;
    var s = I.recall(key) || { rev: 0, data: null, dirty: false };
    var seq = 0, pushing = false, timer = 0, snap = false, undo = null;
    this.name = name;
    this.state = s.dirty ? 'saving' : 'saved';
    this.at = 0;
    this.data = function () { return s.data; };
    function state(v) { self.state = v; if (I.onStatus) I.onStatus(); }
    function later() { clearTimeout(timer); timer = setTimeout(push, 300); }

    function push() {
      if (pushing) return;
      pushing = true;
      var mine = seq, body = { rev: s.rev, data: s.data, snapshot: snap };
      snap = false;
      state('saving');
      I.api('put', { name: name, rev: body.rev, data: body.data, snapshot: body.snapshot })
        .then(function (x) {
          if (x.status === 200) {
            s.rev = x.d.rev;
            if (seq === mine) s.dirty = false;
            I.keep(key, s);
            self.at = Date.now();
            state(s.dirty ? 'saving' : 'saved');
          } else if (x.status === 409 && x.d && x.d.data) {
            // Someone else (another device, or a Claude session writing the new week) saved a newer copy.
            s = { rev: x.d.rev, data: x.d.data, dirty: false };
            I.keep(key, s);
            state('saved');
            onChange();
            I.toast('This was changed somewhere else. Showing the newer copy.');
          } else throw new Error((x.d && x.d.error) || 'HTTP ' + x.status);
        })
        .catch(function () { state('offline'); })
        .then(function () { pushing = false; if (s.dirty && self.state !== 'offline') later(); });
    }

    this.load = function () {
      if (s.dirty) { push(); return Promise.resolve(); }
      return I.api('get', { name: name })
        .then(function (x) { if (x.status !== 200) throw new Error('HTTP ' + x.status); return x.d; })
        .then(function (d) {
          if (s.dirty) return;
          self.at = Date.now();
          state('saved');
          if (d.rev !== s.rev || s.data == null) { s = { rev: d.rev, data: d.data, dirty: false }; I.keep(key, s); onChange(); }
        })
        .catch(function () { state('offline'); });
    };

    // change(function (data) { ...edit data in place... }, { snapshot: true }) -- snapshot asks the Mac to keep
    // a dated copy of what was there before (used for "New week").
    this.change = function (fn, opts) {
      if (!s.data) return;
      undo = JSON.stringify(s.data);
      fn(s.data);
      commit(opts);
    };
    // set(data): replace the whole copy, even when there is none yet (starting a week that has no plan).
    this.set = function (data, opts) {
      undo = s.data == null ? null : JSON.stringify(s.data);
      s.data = data;
      commit(opts);
    };
    // drop(): stop checking the Mac for this copy (the Week page keeps one store per week it has shown).
    this.drop = function () { var i = stores.indexOf(self); if (i >= 0) stores.splice(i, 1); };
    this.keepChecking = function () { if (stores.indexOf(self) < 0) stores.push(self); };
    this.undo = function () {
      if (!undo) return;
      s.data = JSON.parse(undo);
      undo = null;
      if (s.data == null) return;
      commit();
    };
    function commit(opts) {
      s.dirty = true; seq++;
      if (opts && opts.snapshot) snap = true;
      I.keep(key, s);
      state('saving');
      onChange();
      later();
    }
    stores.push(this);
  };

  // Check the Mac again whenever the app comes back to the front, and every 2 minutes while it is open.
  function refresh() { if (!document.hidden) stores.forEach(function (st) { st.load(); }); }
  document.addEventListener('visibilitychange', refresh);
  window.addEventListener('online', refresh);
  window.addEventListener('pageshow', function (e) { if (e.persisted) refresh(); });
  setInterval(function () {
    if (document.hidden) return;
    stores.forEach(function (st) { if (st.state === 'offline' || Date.now() - st.at > 120000) st.load(); });
  }, 20000);

  // "Saved" / "Saving…" / "Can't reach the Mac" in the top bar.
  I.syncLabel = function (el) {
    var worst = 'saved';
    stores.forEach(function (st) { if (st.state === 'offline') worst = 'offline'; else if (st.state === 'saving' && worst !== 'offline') worst = 'saving'; });
    el.className = 'sync ' + worst;
    I.clear(el);
    el.appendChild(I.h('i'));
    el.appendChild(document.createTextNode(worst === 'saved' ? 'Saved' : worst === 'saving' ? 'Saving…' : "Can't reach " + I.where + ' · kept on this iPad'));
  };

  // ---------- page switcher ----------
  I.nav = function (el, here, only) { // only: show just these pages (a device without the key)
    // Money is its own overview page since 4 Dec 2026 (money.html); the link to the Google Sheet lives on that page.
    var MONEY_URL = 'money.html';
    [['home.html', 'Home'], ['week.html', 'Week'], ['patients.html', 'Patients'], ['research.html', 'Research'], ['hep.html', 'Hep Update'], [MONEY_URL, 'Money'], ['health.html', 'Health']].forEach(function (p) {
      if (only && only.indexOf(p[0]) < 0) return;
      var a = I.h('a', p[0] === here ? 'on' : null, p[1]);
      a.href = p[0] + I.hash;
      el.appendChild(a);
    });
  };

  // ---------- small menu under a button ----------
  I.menu = function (anchor, items) {
    var old = document.querySelector('.menu');
    if (old) { old.remove(); return; }
    var m = I.h('div', 'menu'), r = anchor.getBoundingClientRect();
    items.forEach(function (it) {
      m.appendChild(I.tap(I.h('button', null, it[0]), function () { m.remove(); it[1](); }));
    });
    m.style.top = (r.bottom + 6) + 'px';
    m.style.right = Math.max(10, window.innerWidth - r.right) + 'px';
    document.body.appendChild(m);
    setTimeout(function () {
      document.addEventListener('click', function off() { m.remove(); document.removeEventListener('click', off); });
    }, 0);
  };

  // ---------- editor sheet ----------
  // I.sheet({ title, value: {...}, fields: [{ key, type: 'text'|'area'|'number'|'date'|'chips'|'multi'|'toggle', label,
  //   options: [[value, label]], placeholder }], save: function (value) {}, saveLabel, again: true (stay open to add another),
  //   actions: [{ label, danger, run: function () {} }], hint })
  I.sheet = function (o) {
    var v = JSON.parse(JSON.stringify(o.value || {}));
    var back = I.h('div', 'back'), sh = I.h('div', 'sheet'), first = null, redraw = [];
    back.appendChild(sh);
    if (o.title) sh.appendChild(I.h('h3', null, o.title));

    function close() { back.remove(); document.removeEventListener('keydown', onKey); }
    function onKey(e) { if (e.key === 'Escape') close(); }
    function save() {
      var main = o.fields.filter(function (f) { return f.required; })[0];
      if (main && !String(v[main.key] || '').trim()) { if (first) first.focus(); return; }
      var keep = o.save(JSON.parse(JSON.stringify(v)));
      if (o.again && keep !== false) {
        // Adding: clear the text and stay open, so several items can be typed one after another.
        o.fields.forEach(function (f) { if (f.type === 'text' || f.type === 'area') v[f.key] = ''; });
        redraw.forEach(function (fn) { fn(); });
        if (first) first.focus();
      } else close();
    }

    o.fields.forEach(function (f) {
      if (f.label) sh.appendChild(I.h('label', null, f.label));
      if (f.type === 'text' || f.type === 'number' || f.type === 'date' || f.type === 'area') {
        var inp = I.h(f.type === 'area' ? 'textarea' : 'input');
        if (f.type !== 'area') inp.type = f.type;
        if (f.type === 'number') inp.inputMode = 'numeric';
        if (f.placeholder) inp.placeholder = f.placeholder;
        inp.autocapitalize = f.caps || 'sentences';
        inp.value = v[f.key] == null ? '' : v[f.key];
        inp.addEventListener('input', function () { v[f.key] = f.type === 'number' ? (inp.value === '' ? 0 : +inp.value) : inp.value; });
        if (f.type !== 'area') inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); save(); } });
        redraw.push(function () { inp.value = v[f.key] == null ? '' : v[f.key]; });
        sh.appendChild(inp);
        first = first || inp;
      } else {
        var box = I.h('div', 'chips');
        var draw = function () {
          I.clear(box);
          if (f.type === 'toggle') {
            box.appendChild(I.tap(I.h('button', 'chip' + (v[f.key] ? ' on' : ''), f.text), function () { v[f.key] = !v[f.key]; draw(); }));
            return;
          }
          f.options.forEach(function (op) {
            var on = f.type === 'multi' ? (v[f.key] || []).indexOf(op[0]) >= 0 : v[f.key] === op[0];
            box.appendChild(I.tap(I.h('button', 'chip' + (on ? ' on' : ''), op[1]), function () {
              if (f.type === 'multi') {
                var a = (v[f.key] || []).slice(), i = a.indexOf(op[0]);
                if (i >= 0) a.splice(i, 1); else a.push(op[0]);
                v[f.key] = a;
              } else v[f.key] = op[0];
              draw();
            }));
          });
        };
        draw();
        sh.appendChild(box);
      }
    });
    if (o.hint) sh.appendChild(I.h('div', 'hint', o.hint));

    var foot = I.h('div', 'foot');
    (o.actions || []).forEach(function (a) {
      foot.appendChild(I.tap(I.h('button', 'btn small' + (a.danger ? ' danger' : ''), a.label), function () { close(); a.run(); }));
    });
    foot.appendChild(I.h('div', 'grow'));
    foot.appendChild(I.tap(I.h('button', 'btn', o.again ? 'Done' : 'Cancel'), close));
    foot.appendChild(I.tap(I.h('button', 'btn main', o.saveLabel || (o.again ? 'Add' : 'Save')), save));
    sh.appendChild(foot);

    back.addEventListener('click', function (e) { if (e.target === back) close(); });
    document.addEventListener('keydown', onKey);
    document.body.appendChild(back);
    // Opened from a tap, so the keyboard comes up straight away. Editing an existing item: caret at the end.
    if (first && o.focus !== false) { first.focus(); try { first.setSelectionRange(first.value.length, first.value.length); } catch (e) { /* date/number */ } }
    return close;
  };

  // ---------- keep the screen on while a page is showing (every page since 22 Dec 2026; was Home only) ----------
  // The label is the element with id "awake" if the page has one (Home: full wording); otherwise a small dot is
  // added to the top bar: green = the screen stays on, amber = it can sleep (tap it to ask again). Not on a phone.
  I.phone = Math.min(screen.width, screen.height) < 600 || /[?&]phone\b/.test(location.search);
  I.stayAwake = function () {
    var el = I.$('awake'), top = document.querySelector('.top'), full = !!el, lock = null;
    if (I.phone) { if (el) el.hidden = true; return; }
    if (!el) { if (!top) return; el = I.h('div', 'sync awake dot'); el.id = 'awake'; top.insertBefore(el, top.querySelector('.nav')); }
    function label(on, why) {
      I.clear(el);
      el.className = 'sync awake' + (full ? '' : ' dot') + (on ? '' : ' off');
      el.appendChild(I.h('i'));
      var text = on ? 'Screen stays on' : (why || 'Screen can sleep · tap');
      // Home spells it out always; the other pages show only the dot while it is on, and say so when it is not.
      if (full || !on) el.appendChild(document.createTextNode(text)); else el.title = text;
      el.style.gap = full || !on ? '' : '0';
    }
    function ask() {
      if (!('wakeLock' in navigator)) { label(false, 'Screen can sleep (set Auto-Lock to Never)'); return; }
      if (lock || document.hidden) return;
      navigator.wakeLock.request('screen').then(function (l) {
        lock = l;
        label(true);
        l.addEventListener('release', function () { lock = null; label(false); if (!document.hidden) setTimeout(ask, 1000); });
      }, function () { label(false); });
    }
    label(false);
    ask();
    document.addEventListener('visibilitychange', ask);
    window.addEventListener('pageshow', ask);
    // Safari may refuse until the page has been touched (after moving from one page to another), so any touch asks again.
    ['click', 'touchend', 'pointerup', 'keydown'].forEach(function (ev) { document.addEventListener(ev, ask, { passive: true }); });
    setInterval(ask, 15000);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', I.stayAwake); else I.stayAwake();

  // ---------- pick up a new version of the page by itself (22 Dec 2026) ----------
  // The pages stay open for days with the screen on, so they would never show a change made on the site. Every
  // 10 minutes, and when the page comes back to the front, the page's own file is checked; if it has changed the
  // page reloads, unless an editor sheet is open or an edit is still being saved (then it waits for the next check).
  (function () {
    var seen = null, at = 0;
    function check() {
      if (document.hidden || !navigator.onLine || Date.now() - at < 60000) return;
      at = Date.now();
      fetch(location.pathname + '?v=' + at, { cache: 'no-store' }).then(function (r) { return r.ok ? r.text() : null; }).then(function (t) {
        if (!t) return;
        var sig = t.length + ':' + t.split('').reduce(function (a, c) { return (a * 33 + c.charCodeAt(0)) | 0; }, 0);
        if (seen == null) { seen = sig; return; }
        if (sig === seen) return;
        var busy = document.querySelector('.back, .ph-full') || stores.some(function (st) { return st.state !== 'saved'; });
        if (!busy) location.reload();
      }).catch(function () {});
    }
    // The first look, 20 seconds after opening, records what the site holds; later looks are compared with it.
    setTimeout(check, 20000);
    setInterval(check, 10 * 60000);
    document.addEventListener('visibilitychange', check);
  })();

  // ---------- photos (22 Dec 2026) ----------
  // The photos on the public site are scrambled on the Mac (tools/photos_public.js: AES-256-GCM, the key made from
  // this device's secret). I.unseal(bytes) gives the plain bytes back; it fails on a device without the right key.
  var photoKey = null;
  I.unseal = function (buf) {
    if (!CLOUD || !window.crypto || !crypto.subtle) return Promise.reject(new Error('No key'));
    photoKey = photoKey || crypto.subtle.digest('SHA-256', new TextEncoder().encode('ipad-photos-v1|' + CLOUD.key))
      .then(function (raw) { return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']); });
    return photoKey.then(function (k) { return crypto.subtle.decrypt({ name: 'AES-GCM', iv: new Uint8Array(buf, 0, 12) }, k, new Uint8Array(buf, 12)); });
  };

  // Moves arr[i] up or down among the items that pass `same` (its visible neighbours).
  I.move = function (arr, i, dir, same) {
    for (var j = i + dir; j >= 0 && j < arr.length; j += dir) {
      if (!same || same(arr[j])) { var t = arr[i]; arr[i] = arr[j]; arr[j] = t; return; }
    }
  };
})();
