/* Історія реального перегляду: balancer/embedded player + torrent player.
   Спільний модуль для index.html (bundle.js) і окремого player.html.
   Даних хмари не стосується напряму — main-сторінка додає getCloud()/mergeCloud()
   у profiles.settings, тому історія синхронізується разом з іншими даними акаунту. */
(function () {
  'use strict';

  var KEY = 'mycinema.watchHistory.v1';
  var LEGACY_RESUME = 'mycinema.streamResume.v1';
  var MAX_SESSIONS = 300;

  function blank() { return { ts: 0, sessions: [], resume: {} }; }

  function read() {
    try {
      var d = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (!d || typeof d !== 'object' || Array.isArray(d)) return blank();
      return {
        ts: Number(d.ts) || 0,
        sessions: Array.isArray(d.sessions) ? d.sessions : [],
        resume: (d.resume && typeof d.resume === 'object' && !Array.isArray(d.resume)) ? d.resume : {}
      };
    } catch (e) { return blank(); }
  }

  function write(d) {
    d.ts = Date.now();
    try { localStorage.setItem(KEY, JSON.stringify(d)); } catch (e) {}
    return d;
  }

  /* Старі позиції з mycinema.streamResume.v1 лишаються чинними. */
  function migrateLegacy(d) {
    try {
      var old = JSON.parse(localStorage.getItem(LEGACY_RESUME) || 'null');
      if (!old || typeof old !== 'object' || Array.isArray(old)) return false;
      var changed = false;
      Object.keys(old).forEach(function (k) {
        var r = old[k];
        if (!d.resume[k] && r && Number(r.t) > 0) {
          d.resume[k] = { t: Math.floor(Number(r.t) || 0), ts: Number(r.ts) || 0 };
          changed = true;
        }
      });
      return changed;
    } catch (e) { return false; }
  }

  var initial = read();
  if (migrateLegacy(initial)) write(initial);

  /* Головна сторінка має saveNow(); окремий плеєр — ні, там достатньо
     localStorage + storage-події, яку ловить головна сторінка.
     Позиція пишеться часто — її синк затримуємо, факт перегляду — одразу. */
  var _flushTimer = null;
  function flushNow() {
    try {
      if (_flushTimer) { clearTimeout(_flushTimer); _flushTimer = null; }
      if (!window.currentUser || typeof window.saveNow !== 'function') return;
      var p = window.saveNow();
      if (p && typeof p.catch === 'function') p.catch(function () {});
    } catch (e) {}
  }
  function flush() {
    if (_flushTimer) return;
    _flushTimer = setTimeout(function () { _flushTimer = null; flushNow(); }, 12000);
  }

  if (typeof window.addEventListener === 'function') {
    window.addEventListener('storage', function (e) {
      if (!e || e.key !== KEY) return;
      var count = function (raw) {
        try {
          var v = JSON.parse(raw || 'null');
          return (v && Array.isArray(v.sessions)) ? v.sessions.length : 0;
        } catch (err) { return 0; }
      };
      if (count(e.newValue) !== count(e.oldValue)) flushNow();
      else flush();
    });
  }

  function getResume(resumeKey) {
    if (!resumeKey) return 0;
    var r = read().resume[resumeKey];
    var t = r && Number(r.t);
    return (t > 15 && isFinite(t)) ? Math.floor(t) : 0;
  }

  function setResume(resumeKey, t, duration) {
    if (!resumeKey) return;
    t = Math.max(0, Math.floor(Number(t) || 0));
    duration = Number(duration) || 0;
    var d = read();
    if (duration > 60 && (duration - t) < 25) {
      if (!d.resume[resumeKey]) return;
      delete d.resume[resumeKey];
    } else if (t > 15) {
      if (d.resume[resumeKey] && d.resume[resumeKey].t === t) return;
      d.resume[resumeKey] = { t: t, ts: Date.now() };
    } else return;
    write(d);
    flush();
  }

  function record(rec) {
    if (!rec) return;
    var title = String(rec.title || '').trim();
    if (!title) return;
    var d = read();
    var now = Date.now();
    var id = String(rec.id || (now + '-' + Math.random().toString(36).slice(2, 9)));
    d.sessions = d.sessions.filter(function (s) { return s && s.id !== id; });
    d.sessions.unshift({
      id: id,
      key: String(rec.key || ''),
      title: title,
      type: String(rec.type || ''),
      part: String(rec.part || ''),
      source: String(rec.source || ''),
      ts: Number(rec.ts) || now,
      seconds: Math.floor(Math.max(0, Number(rec.seconds) || 0)),
      position: Math.floor(Math.max(0, Number(rec.position) || 0)),
      duration: Math.floor(Math.max(0, Number(rec.duration) || 0)),
      opened: !!rec.opened
    });
    if (d.sessions.length > MAX_SESSIONS) d.sessions.length = MAX_SESSIONS;
    write(d);
    flushNow();
  }

  /* Хмара — лише джерело даних для злиття, без виклику saveToCloud (інакше цикл). */
  function mergeCloud(c) {
    if (!c || typeof c !== 'object' || Array.isArray(c)) return false;
    var d = read();
    var before = JSON.stringify(d);
    var byId = {};
    d.sessions.forEach(function (s) { if (s && s.id) byId[s.id] = s; });
    (Array.isArray(c.sessions) ? c.sessions : []).forEach(function (s) {
      if (!s || !s.id) return;
      if (!byId[s.id]) byId[s.id] = s;
    });
    d.sessions = Object.keys(byId).map(function (k) { return byId[k]; })
      .sort(function (a, b) { return (Number(b.ts) || 0) - (Number(a.ts) || 0); })
      .slice(0, MAX_SESSIONS);

    var cRes = (c.resume && typeof c.resume === 'object') ? c.resume : {};
    Object.keys(cRes).forEach(function (k) {
      var l = d.resume[k], r = cRes[k];
      if (!r) return;
      if (!l || (Number(r.ts) || 0) > (Number(l.ts) || 0)) d.resume[k] = r;
    });

    d.ts = Math.max(d.ts, Number(c.ts) || 0);
    var changed = JSON.stringify(d) !== before;
    if (changed) write(d);
    return changed;
  }

  function getCloud() {
    var d = read();
    if (!d.sessions.length && !Object.keys(d.resume).length) return null;
    return JSON.parse(JSON.stringify(d));
  }

  function clear() {
    write(blank());
    flushNow();
  }

  function fmt(sec) {
    var s = Math.max(0, Math.floor(Number(sec) || 0));
    var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
    return (h ? h + ':' + String(m).padStart(2, '0') : String(m)) + ':' + String(r).padStart(2, '0');
  }

  function mk(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = String(text);
    return e;
  }

  function closeModal() {
    document.querySelectorAll('.wh-modal-overlay').forEach(function (x) { x.remove(); });
  }

  function openModal() {
    closeModal();
    var ov = mk('div', 'wh-modal-overlay');
    var box = mk('div', 'wh-modal');
    var head = mk('div', 'wh-head');
    head.append(mk('h3', 'wh-title', 'Історія перегляду'));
    var acts = mk('div', 'wh-actions');
    var clearBtn = mk('button', 'wh-btn', 'Очистити');
    clearBtn.type = 'button';
    clearBtn.addEventListener('click', function () {
      if (confirm('Очистити історію перегляду на всіх пристроях акаунту?')) {
        clear();
        openModal();
      }
    });
    var closeBtn = mk('button', 'wh-btn wh-close', '✕');
    closeBtn.type = 'button';
    closeBtn.addEventListener('click', closeModal);
    acts.append(clearBtn, closeBtn);
    head.append(acts);

    var list = mk('div', 'wh-list');
    var d = read();
    if (!d.sessions.length) {
      list.append(mk('div', 'wh-empty', 'Історія поки порожня. Подивись щось — тут з’явиться час перегляду з таймкодом.'));
    } else {
      var groups = {};
      d.sessions.forEach(function (s) {
        var gk = s.key || s.title;
        if (!groups[gk]) groups[gk] = { key: s.key || '', title: s.title, type: s.type || '', items: [] };
        groups[gk].items.push(s);
      });
      Object.keys(groups).forEach(function (gk) {
        var g = groups[gk];
        var card = mk('section', 'wh-group');
        var top = mk('div', 'wh-group-head');
        var info = mk('div', 'wh-group-info');
        info.append(mk('div', 'wh-group-title', g.title));
        info.append(mk('div', 'wh-group-meta', g.items.length + ' перегляд(и) · останній ' + fmt(g.items[0].position)));
        top.append(info);

        var cont = mk('button', 'wh-continue', '▶ Продовжити');
        cont.type = 'button';
        cont.addEventListener('click', function () {
          var item = (typeof window.lib !== 'undefined' && window.lib) ? window.lib[g.key] : null;
          closeModal();
          /* Не відкриваємо пошук балансерів напряму: з відкритої картки/пошуку
             це ламає history-стек. Спершу картка тайтлу, там уже «Дивитись». */
          var id = (item && item.id) || '';
          var type = (item && item.type) || g.type || '';
          var m = /^(movie|tv)-(.+)$/.exec(g.key || '');
          if (m) { if (!type) type = m[1]; if (!id) id = /^\d+$/.test(m[2]) ? parseInt(m[2], 10) : m[2]; }
          if (!type) type = 'movie';
          if (typeof window.openCard !== 'function') return;
          if (!id) {
            /* Для записів без TMDB-id шукаємо картку за назвою — лише TMDB,
               без пошуку по балансерам. */
            if (typeof window.tmdbFetch === 'function' && g.title) {
              window.tmdbFetch('/search/multi?language=uk-UA&query=' +
                encodeURIComponent(g.title) + '&include_adult=false').then(function (data) {
                var hit = ((data && data.results) || []).find(function (r) {
                  return r && (r.media_type === 'movie' || r.media_type === 'tv');
                });
                if (!hit || typeof window.openCard !== 'function') return;
                window.openCard({
                  key: hit.media_type + '-' + hit.id, id: hit.id, type: hit.media_type,
                  title: hit.title || hit.name || g.title,
                  year: ((hit.release_date || hit.first_air_date || '') + '').slice(0, 4),
                  poster: hit.poster_path || null, backdrop: hit.backdrop_path || null,
                  overview: hit.overview || '', tmdbRating: hit.vote_average || 0,
                  votes: hit.vote_count || 0, popularity: hit.popularity || 0
                });
              }).catch(function () {});
            }
            return;
          }
          window.openCard({
            key: g.key || (type + '-' + id), id: id, type: type,
            title: (item && item.title) || g.title,
            year: (item && item.year) || '',
            poster: (item && item.poster) || null,
            backdrop: (item && item.backdrop) || null,
            overview: (item && item.overview) || '',
            tmdbRating: (item && item.tmdbRating) || 0,
            votes: (item && item.votes) || 0,
            popularity: (item && item.popularity) || 0
          });
        });
        top.append(cont);
        card.append(top);

        g.items.forEach(function (s) {
          var row = mk('div', 'wh-row');
          var when = mk('div', 'wh-when');
          var dt = new Date(Number(s.ts) || 0);
          when.append(mk('span', 'wh-date', isNaN(dt.getTime()) ? '' : dt.toLocaleString('uk-UA')));
          if (s.source) when.append(mk('span', 'wh-source', s.source));
          row.append(when);
          var detail = mk('div', 'wh-detail');
          detail.append(mk('span', 'wh-code', s.part || ''));
          detail.append(mk('span', 'wh-pos', s.opened ? 'відкрито плеєр' : '⏱ ' + fmt(s.position)));
          if (!s.opened && s.seconds > 0) detail.append(mk('span', 'wh-dur', 'переглянуто ' + fmt(s.seconds)));
          row.append(detail);
          card.append(row);
        });
        list.append(card);
      });
    }

    box.append(head, list);
    ov.append(box);
    ov.addEventListener('click', function (e) { if (e.target === ov) closeModal(); });
    document.body.append(ov);
  }

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && document.querySelector('.wh-modal-overlay')) {
      closeModal();
      e.stopImmediatePropagation(); // не закриваємо водночас картку/меню під модальним вікном
    }
  });

  window.MCWH = {
    KEY: KEY,
    read: read,
    record: record,
    getResume: getResume,
    setResume: setResume,
    getCloud: getCloud,
    mergeCloud: mergeCloud,
    clear: clear,
    fmt: fmt,
    openModal: openModal,
    closeModal: closeModal
  };
  window.openWatchHistoryModal = openModal;
})();
