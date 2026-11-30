'use strict';

// ============ INDEXEDDB CACHE LAYER ============
const _idbMem = new Map();
const _IDB_NAME = 'mycinema_cache_db';
const _IDB_STORE = 'kv';
const _IDB_KEYS = [
  typeof RECS_CACHE !== 'undefined' ? RECS_CACHE : 'mycinema.recs.v8',
  'mycinema.home.general.v7',
  'mycinema.metaCache.v2',
  'mycinema.colCache.v1',
  'mycinema.companyCache.v1',
  'mycinema.releaseCache.v1',
  // FIX-IMDB-IDB: mcCacheSet() пише цей ключ в IndexedDB і чистить localStorage.
  // Без нього у списку завантаження 7-денний IMDb-кеш гине при кожному старті.
  'mycinema.imdbRatings.v1',
  'mycinema.titleLogos.v2'
];
let _idbDbPromise = null;

function _openIdb() {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (_idbDbPromise) return _idbDbPromise;
  let p, resolveOpen;
  const fail = () => {
    resolveOpen(null);
    // Помилка або blocked не має кешуватися назавжди — дозволяємо повторну спробу.
    Promise.resolve().then(() => { if (_idbDbPromise === p) _idbDbPromise = null; });
  };
  p = new Promise((resolve) => {
    resolveOpen = resolve;
    try {
      const req = indexedDB.open(_IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(_IDB_STORE)) db.createObjectStore(_IDB_STORE);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = fail;
      // Інакше mcCacheReady може висіти назавжди (наприклад, blocked upgrade),
      // і startAppWithIdbCache ніколи не викличе boot().
      req.onblocked = fail;
    } catch { fail(); }
  });
  _idbDbPromise = p;
  return _idbDbPromise;
}

function mcCacheGet(key, fallback) {
  if (typeof indexedDB === 'undefined') {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch { return fallback; }
  }
  if (_idbMem.has(key)) return _idbMem.get(key);
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw);
      _idbMem.set(key, parsed);
      return parsed;
    }
  } catch {}
  return fallback;
}

function mcCacheSet(key, val) {
  if (typeof indexedDB === 'undefined') {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch {}
    return;
  }
  _idbMem.set(key, val);
  const toLocal = () => { try { localStorage.setItem(key, JSON.stringify(val)); } catch {} };
  _openIdb().then(db => {
    if (!db) { toLocal(); return; } // IDB недоступний — лишаємо localStorage як сховище
    try {
      const tx = db.transaction(_IDB_STORE, 'readwrite');
      tx.onabort = tx.onerror = toLocal;
      // Видаляємо localStorage-копію лише після успішного запису в IDB.
      tx.oncomplete = () => { try { localStorage.removeItem(key); } catch {} };
      tx.objectStore(_IDB_STORE).put(val, key);
    } catch { toLocal(); }
  });
}

function mcCacheDel(key) {
  _idbMem.delete(key);
  try { localStorage.removeItem(key); } catch {}
  if (typeof indexedDB === 'undefined') return;
  _openIdb().then(db => {
    if (!db) return;
    try {
      const tx = db.transaction(_IDB_STORE, 'readwrite');
      tx.objectStore(_IDB_STORE).delete(key);
    } catch {}
  });
}

window.mcCacheReady = (function initIdbCache() {
  if (typeof indexedDB === 'undefined') return Promise.resolve();
  return _openIdb().then(db => {
    if (!db) return;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(_IDB_STORE, 'readwrite');
        const store = tx.objectStore(_IDB_STORE);
        _IDB_KEYS.forEach(k => {
          const req = store.get(k);
          req.onsuccess = () => {
            if (req.result !== undefined) {
              if (!_idbMem.has(k)) _idbMem.set(k, req.result);
              try { localStorage.removeItem(k); } catch {}
            } else {
              try {
                const raw = localStorage.getItem(k);
                if (raw) {
                  const parsed = JSON.parse(raw);
                  _idbMem.set(k, parsed);
                  store.put(parsed, k);
                  localStorage.removeItem(k);
                }
              } catch {}
            }
          };
        });
        /* FIX-IDB-HYDRATE: mcCacheSet() писав у IDB будь-який ключ і видаляв
           localStorage-копію, але назад читалися лише _IDB_KEYS. Через це
           mycinema.hub.* і логотипи щоразу перезавантажувалися після старту. */
        const allReq = store.getAllKeys();
        allReq.onsuccess = () => {
          (allReq.result || []).forEach(k => {
            if (_IDB_KEYS.includes(k)) return;
            const g = store.get(k);
            g.onsuccess = () => {
              if (g.result === undefined) return;
              if (!_idbMem.has(k)) _idbMem.set(k, g.result);
              try { localStorage.removeItem(k); } catch {}
            };
          });
        };
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
        tx.onabort = () => resolve();
      } catch { resolve(); }
    });
  });
})();

// ============ SETTINGS ============
const settings = {
  themeBg: localStorage.getItem('mycinema.theme.bg') || 'navy',
  themeAccent: localStorage.getItem('mycinema.theme.accent') || 'amber',
  posterBg: localStorage.getItem('mycinema.posterBg') === 'true',
  /* FIX-RELEASE-SETTINGS */
  digitalOnly: localStorage.getItem('mycinema.digitalOnly') !== 'false',       // default true
  streamingOnlyUA: localStorage.getItem('mycinema.streamingOnlyUA') === 'true', // default false
  showStatusBadges: localStorage.getItem('mycinema.showStatusBadges') !== 'false', // FIX-STATUS-TOGGLE
  enableStreams: localStorage.getItem('mycinema.enableStreams') !== 'false',
  titleLogos: localStorage.getItem('mycinema.titleLogos') === 'true' // FIX-TITLE-LOGOS
};

/* FIX-RELEASE-HELPERS — спільні для card.js і home.js */
function extractDigitalDate(d) {
  const results = (d && d.release_dates && d.release_dates.results) || [];
  const regions = ['UA', 'US', 'GB', 'PL'];
  for (let i = 0; i < regions.length; i++) {
    const reg = results.find(x => x.iso_3166_1 === regions[i]);
    const dig = reg && reg.release_dates && reg.release_dates.find(x => x.type === 4 && x.release_date);
    if (dig) return dig.release_date.slice(0, 10);
  }
  return null;
}
function extractProvidersUA(d) {
  const wp = (d && d['watch/providers'] && d['watch/providers'].results) || {};
  const ua = (wp.UA && wp.UA.flatrate) || [];
  return ua.map(p => {
    const info = typeof normalizePlatformInfo === 'function'
      ? normalizePlatformInfo({ name: p.provider_name, logo_path: p.logo_path })
      : null;
    if (typeof normalizePlatformInfo === 'function' && !info) return null;
    return {
      key: info ? info.key : p.provider_name,
      name: info ? info.name : p.provider_name,
      logo: (info && info.logo) || p.logo_path || null
    };
  }).filter(Boolean);
}

// ============ STATE ============
let lib = load();
/* FIX-HOIST */
let _dirtyItems = new Set();
let _saveTimer = null;
let actorAdjust = (() => { try { return JSON.parse(localStorage.getItem(ACTOR_ADJUST_KEY)) || {}; } catch { return {}; } })();
const VALID_TABS = new Set(['streamings', 'settings', 'home', 'watching', 'watched', 'planned', 'dropped', 'favorites', 'notes', 'top', 'calendar', 'statistics']);
let _savedTab = 'home';
try {
  const t = localStorage.getItem('mycinema.activeTab');
  if (t && VALID_TABS.has(t)) _savedTab = t;
} catch {}
let state = {
  tab: _savedTab, typeFilter: 'all', topTypeFilter: 'all',
  filter: { query: '', type: 'all', decade: 'any', genre: 'any', minRating: 0, sortBy: 'popularity.desc', streaming: null },
  home: { 
    loading: false, 
    recs: null, 
    sig: null, 
    shown: { movie: 14, tv: 14 }, /* FIX-SHOWN-14-INIT */ // <--- ДОДАНО ОСЬ ЦЕ
    tab: localStorage.getItem('mycinema.home.tab') || 'movie', /* FIX-TAB-PERSIST */ 
    general: null, 
    mood: null, 
    mode: localStorage.getItem('mycinema.home.mode') || 'balance', /* FIX-MODE-PERSIST */
    tasteExpanded: false 
  },
  stats: { tab: 'taste', actorTab: 'rating', castLoading: false, castProgress: { done: 0, total: 0 } },
  librarySearch: '', librarySort: localStorage.getItem('mycinema.librarySort') || 'updated', /* FIX-SORT-PERSIST */
  calendarMonth: null, calendarStatus: 'all'
};
let cardStack = [];
let filterPage = 1;
let filterLoading = false;

// ============ DOM REFS ============
const input = document.getElementById("q");
const box = document.getElementById("results");
const overlay = document.getElementById("overlay");
const card = document.getElementById("card");
const autocomplete = document.getElementById("autocomplete");
const typeFilterBar = document.getElementById("type-filter");
const syncIndicator = document.getElementById('sync-indicator');

// ============ UTILS ============
function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
function clampNum(v, min, max) { return Math.max(min, Math.min(max, v)); }
function fmtNum(n) { return n.toFixed(1).replace('.', ','); }
function plural(n, one, few, many) {
  const m10 = n % 10, m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20)) return few;
  return many;
}
function ratingClass(avg) { return avg >= 8 ? 'green' : (avg >= 6 ? 'yellow' : 'red'); }

// [ESCAPE-HTML] Безпечне екранування для вставок у HTML
function escapeHtml(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

// ============ RATINGS ============
function computeAverage(ratings) {
  if (!ratings) return 0;
  const vals = RATING_CRITERIA.map(c => ratings[c.key] || 0).filter(v => v > 0);
  return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
}
function computeItemRating(item) {
  if (!item) return { avg: 0, complete: false, rated: 0, total: 0 };
  if (item.type === 'tv') {
    const sr = item.seasonRatings || {};
    const ratedKeys = Object.keys(sr).filter(k => computeAverage(sr[k]) > 0);
    const total = item.totalSeasons || ratedKeys.length || 0;
    if (!ratedKeys.length) return { avg: 0, complete: false, rated: 0, total };
    const avgs = ratedKeys.map(k => computeAverage(sr[k]));
    return { avg: avgs.reduce((a, b) => a + b, 0) / avgs.length, complete: total > 0 && ratedKeys.length >= total, rated: ratedKeys.length, total };
  }
  const avg = computeAverage(item.ratings);
  return { avg, complete: avg > 0, rated: avg > 0 ? 1 : 0, total: 1 };
}
function hasWatched(item) {
  if (!item) return false;
  if (item.status === 'watched' || item.status === 'watching') return true;
  if (item.ratings && Object.values(item.ratings).some(v => v > 0)) return true;
  if (item.seasonRatings && Object.keys(item.seasonRatings).length > 0) return true;
  if (item.watchedEpisodes && item.watchedEpisodes.length > 0) return true;
  return false;
}
function isTrackedInLib(keyOrItem) {
  const item = typeof keyOrItem === 'string' ? lib[keyOrItem] : keyOrItem;
  if (!item) return false;
  if (item.status || item.favorite || hasWatched(item)) return true;
  if ((item.notes && item.notes.trim()) || (item.notesHistory && item.notesHistory.length > 0)) return true;
  return false;
}
function tasteDecay(updated, halfLifeDays) {
  const days = Math.max(0, (Date.now() - (updated || Date.now())) / (24 * 60 * 60 * 1000));
  const hl = halfLifeDays || (typeof TASTE_HALFLIFE_DAYS !== 'undefined' ? TASTE_HALFLIFE_DAYS : 180);
  return Math.pow(0.5, days / hl);
}
function averagedSeasonRatings(item) {
  const sr = item.seasonRatings || {};
  const keys = Object.keys(sr).filter(k => Object.keys(sr[k] || {}).length > 0);
  if (!keys.length) return item.ratings || {};
  const sums = {}, counts = {};
  for (const k of keys) for (const crit of RATING_CRITERIA) {
    if (sr[k][crit.key]) { sums[crit.key] = (sums[crit.key] || 0) + sr[k][crit.key]; counts[crit.key] = (counts[crit.key] || 0) + 1; }
  }
  const r = {};
  for (const crit of RATING_CRITERIA) r[crit.key] = counts[crit.key] ? sums[crit.key] / counts[crit.key] : 0;
  return r;
}
function computeTasteVector() {
  const rated = Object.values(lib).map(x => ({ item: x, r: computeItemRating(x) })).filter(x => x.r.avg > 0);
  if (!rated.length) return null;
  const sums = {}, weights = {};
  for (const crit of RATING_CRITERIA) { sums[crit.key] = 0; weights[crit.key] = 0; }
  for (const { item } of rated) {
    const w = tasteDecay(item.updated);
    const rr = item.type === 'tv' ? averagedSeasonRatings(item) : (item.ratings || {});
    for (const crit of RATING_CRITERIA) if (rr[crit.key]) { sums[crit.key] += rr[crit.key] * w; weights[crit.key] += w; }
  }
  const result = { count: rated.length, movieCount: rated.filter(x => x.item.type === 'movie').length, tvCount: rated.filter(x => x.item.type === 'tv').length };
  for (const crit of RATING_CRITERIA) result[crit.key] = weights[crit.key] > 0 ? sums[crit.key] / weights[crit.key] : 0;
  return result;
}

function getItemCastRating(item) {
  if (!item) return 0;
  if (item.type === 'tv') {
    const sr = item.seasonRatings || {};
    const vals = Object.values(sr).map(s => (s && s.cast) || 0).filter(v => v > 0);
    if (vals.length) return vals.reduce((a, b) => a + b, 0) / vals.length;
    return (item.ratings && item.ratings.cast) || 0;
  }
  return (item.ratings && item.ratings.cast) || 0;
}

function getItemFranchiseKey(item) {
  if (!item) return null;
  if (item.franchiseKey) return item.franchiseKey;
  if (item.type === 'movie' && item.collection?.id) return 'col-' + item.collection.id;
  return null;
}

function computeActorProfiles() {
  const items = Object.values(lib);

  // IMDb як джерело залишку; якщо даних немає — tmdbRating (timely fallback).
  const refOf = (item) => (typeof imdbRef === 'function')
    ? imdbRef(item).rating
    : (Number(item && item.tmdbRating) || 0);

  const ratedCastItems = items
    .map(item => ({ item, castRating: getItemCastRating(item), refRating: refOf(item) }))
    .filter(x => x.castRating > 0);

  // Історичне середнє критерію «Персонажі і каст»
  const globalCastAvg = ratedCastItems.length
    ? ratedCastItems.reduce((s, x) => s + x.castRating, 0) / ratedCastItems.length
    : 7.2;

  // gT тепер перераховується на IMDb-базі (інакше серіали з їхнім
  // завищеним IMDb викривили б recSignal).
  const refPairs = ratedCastItems.filter(x => x.refRating > 0);
  const globalRefAvg = refPairs.length
    ? refPairs.reduce((s, x) => s + x.refRating, 0) / refPairs.length
    : 6.9;

  const G = globalCastAvg;
  const hitTagDelta = Math.max(0.4, Math.min(0.8, (10 - G) * 0.55));
  const hiScale = Math.max(0.8, Math.min(1.3, 10 - G));

  const actorMap = new Map();
  items.forEach(item => {
    const castRating = getItemCastRating(item);
    const watched = hasWatched(item);
    if (castRating <= 0 && !watched) return;

    const fKey = getItemFranchiseKey(item);
    (item.cast || []).forEach((a, idx) => {
      if (!a || !a.id) return;
      if (!actorMap.has(a.id)) {
        actorMap.set(a.id, {
          id: a.id,
          name: a.name,
          profile_path: a.profile_path || null,
          watchedCount: 0,
          ratedEntries: []
        });
      }
      const entry = actorMap.get(a.id);
      if (!entry.profile_path && a.profile_path) entry.profile_path = a.profile_path;
      if (watched) entry.watchedCount++;
      if (castRating > 0) {
        entry.ratedEntries.push({ item, castRating, idx, fKey });
      }
    });
  });

  const actors = new Map();
  for (const a of actorMap.values()) {
    const rated = a.ratedEntries;
    const adj = typeof getActorAdj === 'function' ? getActorAdj(a.id) : 0;

    if (!rated.length) {
      actors.set(a.id, {
        id: a.id,
        name: a.name,
        profile_path: a.profile_path,
        watchedCount: a.watchedCount,
        ratedCount: 0,
        effCount: 0,
        rawAvg: 0,
        shrunk: 0,
        score: 0,
        leadCount: 0,
        hitCount: 0,
        missCount: 0,
        isAnti: adj < 0,
        adj,
        recSignal: adj > 0 ? adj * 0.45 : (adj < 0 ? adj * 0.85 : 0)
      });
      continue;
    }

    // Сильніша/головніша частина кожної франшизи = 1.0, далі 0.45 -> 0.25 -> 0.15
    const sorted = [...rated].sort((x, y) => {
      const lx = x.idx <= ACTOR_LEAD_MAX_INDEX ? 1 : 0;
      const ly = y.idx <= ACTOR_LEAD_MAX_INDEX ? 1 : 0;
      return (ly - lx) || (y.castRating - x.castRating) || (parseInt(x.item.year || '9999') - parseInt(y.item.year || '9999'));
    });

    const frSeen = {};
    const frEff = {};
    const frRaw = {};

    let sumW = 0;
    let sumWC = 0;
    let effCount = 0;
    let leadCount = 0;
    let leadGoodW = 0;
    let hitCount = 0;
    let hitW = 0;
    let missCount = 0;
    let penWeightedSum = 0;
    let sumRecW = 0;
    let sumRecRes = 0;

    for (const r of sorted) {
      const roleW = r.idx <= ACTOR_LEAD_MAX_INDEX ? 1.35 : (r.idx <= 6 ? 0.90 : 0.55);
      let fw = 1.0;
      if (r.fKey) {
        const k = frSeen[r.fKey] || 0;
        frSeen[r.fKey] = k + 1;
        fw = k === 0 ? 1.0 : (k === 1 ? 0.45 : (k === 2 ? 0.25 : 0.15));
        frEff[r.fKey] = (frEff[r.fKey] || 0) + fw;
        frRaw[r.fKey] = (frRaw[r.fKey] || 0) + 1;
      }

      const w = roleW * fw;
      const delta = r.castRating - G;

      sumW += w;
      sumWC += w * r.castRating;
      effCount += fw;

      if (r.idx <= ACTOR_LEAD_MAX_INDEX) {
        leadCount++;
        if (delta >= ACTOR_PENALTY_START) leadGoodW += w;
      }

      if (delta > 0.30) {
        const hitStr = clampNum((delta - 0.30) / hiScale, 0, 1);
        hitW += w * hitStr;
        if (delta >= hitTagDelta) hitCount++;
      }

      if (delta < ACTOR_PENALTY_START) {
        // Плавний % штраф: -0.85 -> 10%, -1.50 -> ~20%, кап 25%
        const projPen = Math.min(ACTOR_PENALTY_CAP, 0.10 * Math.pow((ACTOR_PENALTY_START - delta) / 0.50, 0.85));
        penWeightedSum += w * projPen;
        if (delta <= ACTOR_PENALTY_10_DELTA) missCount++;
      }

      const dec = tasteDecay(r.item.updated);
      const res = r.refRating > 0
        ? (r.castRating - G) - (r.refRating - globalRefAvg)
        : (r.castRating - G);
      sumRecW += w * dec;
      sumRecRes += w * dec * res;
    }

    const rawAvg = sumW > 0 ? sumWC / sumW : 0;
    const stabAvg = (effCount * rawAvg + 2.0 * G) / (effCount + 2.0);

    // Прогресія відносно бази 6 (тільки для Топу в Обсерваторії)
    let countMod = 0;
    if (effCount < ACTOR_REF_PROJECTS) {
      countMod = -2.20 * Math.pow((ACTOR_REF_PROJECTS - effCount) / (ACTOR_REF_PROJECTS - 1), 1.65);
    } else if (effCount > ACTOR_REF_PROJECTS) {
      const qualFactor = clampNum((rawAvg - (G - 0.6)) / 1.4, 0, 1);
      countMod = Math.min(0.40, 0.25 * Math.log(1 + (effCount - ACTOR_REF_PROJECTS) / ACTOR_REF_PROJECTS)) * qualFactor;
    }

    const leadBonusPct = 0.032 * (leadGoodW / (sumW + 2.0));
    const hitBonusPct = 0.055 * (hitW / (sumW + 2.0));
    const avgPenPct = penWeightedSum / (sumW + 0.5);

    // Посилений штраф за концентрацію в одній франшизі (> 35%, до -9%)
    let maxFrEff = 0;
    let maxFrRaw = 0;
    for (const fk of Object.keys(frEff)) {
      if (frEff[fk] > maxFrEff) {
        maxFrEff = frEff[fk];
        maxFrRaw = frRaw[fk];
      }
    }
    const frShare = effCount > 0 ? maxFrEff / effCount : 0;
    const franchisePenaltyPct = (maxFrRaw >= 2 && frShare > 0.35)
      ? Math.min(ACTOR_FRANCHISE_CAP, ((frShare - 0.35) / 0.65) * ACTOR_FRANCHISE_CAP)
      : 0;

    // Спосіб 1: відсоткові модифікатори до стабілізованої бази
    const shrunkBase = stabAvg * (1 + leadBonusPct + hitBonusPct) * (1 - avgPenPct) * (1 - franchisePenaltyPct);
    const shrunk = shrunkBase + adj * ACTOR_ADJUST_STEP;

    const avgRes = sumRecW > 0 ? sumRecRes / sumRecW : 0;
    const adjRec = adj > 0 ? adj * 0.45 : (adj < 0 ? adj * 0.85 : 0);
    const recSignal = (shrunkBase - G) * 0.75 + clampNum(avgRes, -2.5, 2.5) * 0.35 + adjRec;

    // Для Топу акторів: з countMod та стелею rawAvg + 0.5 (+ ручний 🔥)
    const rawScore = shrunk + countMod;
    const scoreCap = rawAvg + 0.5 + (adj > 0 ? adj * ACTOR_ADJUST_STEP : 0);
    const score = clampNum(Math.min(scoreCap, rawScore), 1, 10);

    const isAnti = adj < 0 || (rated.length >= 2 && (rawAvg <= G - 1.35 || (missCount >= 3 && hitCount === 0)));

    actors.set(a.id, {
      id: a.id,
      name: a.name,
      profile_path: a.profile_path,
      watchedCount: a.watchedCount,
      ratedCount: rated.length,
      effCount,
      rawAvg,
      shrunk,
      score,
      leadCount,
      hitCount,
      missCount,
      isAnti,
      adj,
      recSignal
    });
  }

  return { globalCastAvg, globalRefAvg, globalTmdbAvg: globalRefAvg, actors };
}

function computeDirectorProfiles() {
  const DIR_REF_PROJECTS = 4;
  const items = Object.values(lib);
  const ratedItems = items.map(x => ({ item: x, avg: computeItemRating(x).avg })).filter(x => x.avg > 0);
  const G = ratedItems.length ? ratedItems.reduce((s, x) => s + x.avg, 0) / ratedItems.length : 7.2;
  const hitTagDelta = Math.max(0.4, Math.min(0.8, (10 - G) * 0.55));
  const hiScale = Math.max(0.8, Math.min(1.3, 10 - G));

  const dirMap = new Map();
  items.forEach(item => {
    if (!Array.isArray(item.directors) || !item.directors.length) return;
    const watched = hasWatched(item);
    const avg = computeItemRating(item).avg;
    if (!watched && avg <= 0) return;
    const fKey = getItemFranchiseKey(item);
    item.directors.forEach(d => {
      if (!d || !d.id) return;
      if (!dirMap.has(d.id)) {
        dirMap.set(d.id, { id: d.id, name: d.name, profile_path: d.profile_path || null, watchedCount: 0, rated: [] });
      }
      const e = dirMap.get(d.id);
      if (!e.profile_path && d.profile_path) e.profile_path = d.profile_path;
      if (watched) e.watchedCount++;
      if (avg > 0) e.rated.push({ item, avg, fKey });
    });
  });

  const out = [];
  for (const d of dirMap.values()) {
    const rated = d.rated;
    const n = rated.length;
    if (!n) {
      out.push({
        id: d.id, name: d.name, profile_path: d.profile_path,
        watchedCount: d.watchedCount, ratedCount: 0, effCount: 0,
        rawAvg: 0, score: 0, hitCount: 0, missCount: 0, bestItem: null, bestAvg: 0
      });
      continue;
    }

    const sorted = [...rated].sort((x, y) => (y.avg - x.avg) || (parseInt(x.item.year || '9999') - parseInt(y.item.year || '9999')));
    const frSeen = {}, frEff = {}, frRaw = {};
    let sumW = 0, sumWR = 0, effCount = 0, hitCount = 0, hitW = 0, missCount = 0, penWeightedSum = 0;

    for (const r of sorted) {
      let fw = 1.0;
      if (r.fKey) {
        const k = frSeen[r.fKey] || 0;
        frSeen[r.fKey] = k + 1;
        fw = k === 0 ? 1.0 : (k === 1 ? 0.45 : (k === 2 ? 0.25 : 0.15));
        frEff[r.fKey] = (frEff[r.fKey] || 0) + fw;
        frRaw[r.fKey] = (frRaw[r.fKey] || 0) + 1;
      }
      const delta = r.avg - G;
      sumW += fw;
      sumWR += fw * r.avg;
      effCount += fw;

      if (delta > 0.30) {
        hitW += fw * clampNum((delta - 0.30) / hiScale, 0, 1);
        if (delta >= hitTagDelta) hitCount++;
      }
      if (delta < -0.35) {
        const projPen = Math.min(0.22, 0.09 * Math.pow((-0.35 - delta) / 0.50, 0.85));
        penWeightedSum += fw * projPen;
        if (delta <= -0.85) missCount++;
      }
    }

    const rawAvg = sumW > 0 ? sumWR / sumW : 0;
    const stabAvg = (effCount * rawAvg + 1.5 * G) / (effCount + 1.5);

    let countMod = 0;
    if (effCount < DIR_REF_PROJECTS) {
      countMod = -0.85 * Math.pow((DIR_REF_PROJECTS - effCount) / (DIR_REF_PROJECTS - 1), 1.45);
    } else if (effCount > DIR_REF_PROJECTS) {
      const qualFactor = clampNum((rawAvg - (G - 0.6)) / 1.4, 0, 1);
      countMod = Math.min(0.35, 0.22 * Math.log(1 + (effCount - DIR_REF_PROJECTS) / DIR_REF_PROJECTS)) * qualFactor;
    }

    const hitBonusPct = 0.055 * (hitW / (sumW + 1.5));
    const avgPenPct = penWeightedSum / (sumW + 0.5);

    let maxFrEff = 0, maxFrRaw = 0;
    for (const fk of Object.keys(frEff)) {
      if (frEff[fk] > maxFrEff) { maxFrEff = frEff[fk]; maxFrRaw = frRaw[fk]; }
    }
    const frShare = effCount > 0 ? maxFrEff / effCount : 0;
    const franchisePenaltyPct = (maxFrRaw >= 3 && frShare > 0.50)
      ? Math.min(0.06, ((frShare - 0.50) / 0.50) * 0.06)
      : 0;

    const shrunk = stabAvg * (1 + hitBonusPct) * (1 - avgPenPct) * (1 - franchisePenaltyPct);
    const score = clampNum(Math.min(rawAvg + 0.45, shrunk + countMod), 1, 10);
    const best = sorted[0];

    out.push({
      id: d.id, name: d.name, profile_path: d.profile_path,
      watchedCount: d.watchedCount, ratedCount: n, effCount,
      rawAvg, score, hitCount, missCount,
      bestItem: best ? best.item : null, bestAvg: best ? best.avg : 0
    });
  }
  return { globalAvg: G, directors: out };
}

// ============ THEMES ============
function hexToRgb(hex) {
  let h = hex.replace('#', '');
  if (h.length === 3) h = h.split('').map(c => c + c).join('');
  return [parseInt(h.slice(0,2), 16), parseInt(h.slice(2,4), 16), parseInt(h.slice(4,6), 16)].join(',');
}
function applyTheme(bgName, accentName) {
  if (!THEMES[bgName]) bgName = 'navy';
  if (!ACCENTS[accentName]) accentName = 'amber';
  const t = THEMES[bgName], a = ACCENTS[accentName];
  const r = document.documentElement.style;
  r.setProperty('--bg-0', t.bg0); r.setProperty('--bg-1', t.bg1); r.setProperty('--bg-2', t.bg2);
  r.setProperty('--bg-3', t.bg3); r.setProperty('--bg-4', t.bg4);
  r.setProperty('--bg-sidebar', t.sidebar); r.setProperty('--bg-query', t.query);
  r.setProperty('--text', t.text); r.setProperty('--text-secondary', t.textSecondary);
  r.setProperty('--text-muted', t.textMuted); r.setProperty('--text-dim', t.textDim);
  r.setProperty('--accent', a.accent); r.setProperty('--accent-hover', a.hover); r.setProperty('--accent-fg', a.fg);
  r.setProperty('--accent-rgb', hexToRgb(a.accent));
  settings.themeBg = bgName; settings.themeAccent = accentName;
  localStorage.setItem('mycinema.theme.bg', bgName);
  localStorage.setItem('mycinema.theme.accent', accentName);
}
applyTheme(settings.themeBg, settings.themeAccent);

// ============ ACTOR ADJUST ============
const ACTOR_ADJUST_TS_KEY = 'mycinema.actorAdjustTs';
let actorAdjustTs = (() => { try { return JSON.parse(localStorage.getItem(ACTOR_ADJUST_TS_KEY)) || {}; } catch { return {}; } })();
function saveActorAdjust() {
  try {
    localStorage.setItem(ACTOR_ADJUST_KEY, JSON.stringify(actorAdjust));
    localStorage.setItem(ACTOR_ADJUST_TS_KEY, JSON.stringify(actorAdjustTs));
  } catch {}
}
function getActorAdj(actorId) { return actorAdjust[actorId] || 0; }
function setActorAdj(actorId, val) {
  if (val === 0) delete actorAdjust[actorId];
  else actorAdjust[actorId] = val;
  actorAdjustTs[String(actorId)] = Date.now();
  saveActorAdjust();
  clearTimeout(_saveTimer);
  _saveTimer = setTimeout(saveToCloud, 800);
}

// ============ STORAGE ============
function load() {
  let data;
  try { data = JSON.parse(localStorage.getItem(LS)) || {}; } catch { data = {}; }
  const version = parseInt(localStorage.getItem(LS_VER)) || 1;
  if (version < 2) {
    Object.values(data).forEach(item => {
      if (typeof item.rating === 'number' && item.rating > 0 && !item.ratings) item.ratings = { overall: item.rating };
      delete item.rating;
    });
    try { localStorage.setItem(LS, JSON.stringify(data)); localStorage.setItem(LS_VER, "2"); } catch {}
  }
  /* [CAL-STATUS-TS] Легасі-записи зі статусом, але без statusDate, мають
     отримати фіксовану дату один раз при завантаженні. Інакше календар
     бере updated і «переїжджає» між місяцями при кожній правці тайтлу. */
  Object.values(data).forEach(item => { if (item) preserveItemTimestamps(item); });
  return data;
}
// ---- tombstones (видалені тайтли) ----
const LS_DEL = 'mycinema.deleted';
const TOMBSTONE_TTL = 90 * 24 * 60 * 60 * 1000;
let libTombstones = (() => { try { return JSON.parse(localStorage.getItem(LS_DEL)) || {}; } catch { return {}; } })();

function evictHeavyCaches() {
  const legacy = ['mycinema.recs.v4', 'mycinema.home.general.v6', 'mycinema.metaCache.v1'];
  const expendable = [RECS_CACHE, 'mycinema.home.general.v7', 'mycinema.metaCache.v2', 'mycinema.companyCache.v1', 'mycinema.colCache.v1', 'mycinema.releaseCache.v1', 'mycinema.imdbRatings.v1'];
  legacy.forEach(k => { try { localStorage.removeItem(k); } catch {} });
  expendable.forEach(k => mcCacheDel(k));
}

let _lastLocalLib = null, _lastLocalDel = null;
function _writeLocalSnapshots() {
  const a = JSON.stringify(lib);
  if (a !== _lastLocalLib || localStorage.getItem(LS) === null) { localStorage.setItem(LS, a); _lastLocalLib = a; }
  const b = JSON.stringify(libTombstones);
  if (b !== _lastLocalDel || localStorage.getItem(LS_DEL) === null) { localStorage.setItem(LS_DEL, b); _lastLocalDel = b; }
}
function saveLocalOnly() {
  try {
    _writeLocalSnapshots();
  } catch (e) {
    evictHeavyCaches();
    try {
      _writeLocalSnapshots();
    } catch (e2) {
      console.error(e2);
      showSyncToast('⚠ Сховище переповнене');
    }
  }
}

// Журнал дій видалено — виклики logActivity лишаються безпечними no-op.
function logActivity() {}

// Єдина точка видалення тайтлу з lib
function removeLibItem(key) {
  delete lib[key];
  libTombstones[key] = Date.now();
  if (typeof markCardLibDirty === 'function') markCardLibDirty();
}

/* [SYNC-FIELD-MERGE] Об'єкт бібліотеки зливаємо ПО ПОЛЯХ, а не цілим елементом.
   Інакше паралельні правки різних полів (наприклад, оцінка на одному пристрої
   і статус на іншому) затирають одна одну — звідси «зниклі» фільми й оцінки. */
function _valEq(a, b) { return JSON.stringify(a) === JSON.stringify(b); }

function _fieldTs(item, field) {
  if (!item) return 0;
  const ft = item._fieldTs && item._fieldTs[field];
  if (ft) {
    const ts = Number(ft);
    if (ts) return ts;
  }
  /* легасі-поля, які вже мають власні таймстемпи.
     statusDate/ratingUpdated теж мають порівнюватись САМІ по собі,
     інакше оновлення метаданих (updated) відкочує дату статусу. */
  if (field === 'status' || field === 'statusDate') return Number(item.statusDate) || 0;
  if (field === 'ratings' || field === 'ratingUpdated') return Number(item.ratingUpdated) || 0;
  return Number(item.updated) || 0;
}

function _mergeItem(a, b) {
  if (!a) return b ? { ...b } : null;
  if (!b) return { ...a };

  const out = {};
  for (const f of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (f === 'seasonRatings' || f === 'seasonRatingTs' || f === '_fieldTs') continue;
    const av = a[f], bv = b[f];
    /* Поле, яке є лише в одній копії, завжди лишаємо — не маємо права
       викидати дані тільки через те, що інша сторона його не знає. */
    if (!(f in a)) { out[f] = bv; continue; }
    if (!(f in b)) { out[f] = av; continue; }
    if (_valEq(av, bv)) {
      out[f] = av;
      continue;
    }
    const at = _fieldTs(a, f), bt = _fieldTs(b, f);
    const win = bt > at ? b : at > bt ? a
      : ((Number(b.updated) || 0) > (Number(a.updated) || 0) ? b : a);
    if (f in win) out[f] = win[f];
  }

  /* _fieldTs об'єднуємо за максимумом — таймстемп кожного поля монотонний. */
  const ft = {};
  for (const f of new Set([...(Object.keys(a._fieldTs || {})), ...(Object.keys(b._fieldTs || {}))])) {
    ft[f] = Math.max(Number(a._fieldTs && a._fieldTs[f]) || 0, Number(b._fieldTs && b._fieldTs[f]) || 0);
  }

  /* Супутні таймстемпи мають відповідати вибраному значенню поля.
     [CAL-STATUS-TS] Дата статусу — це не `updated`: вона не повинна
     відкочуватись через пізніше оновлення метаданих чи оцінок. Якщо
     статус однаковий на обох пристроях, беремо найпізнішу дату. */
  if (out.status) {
    const at = _fieldTs(a, 'status'), bt = _fieldTs(b, 'status');
    let sd = 0;
    if (_valEq(a.status, b.status)) {
      sd = Math.max(Number(a.statusDate) || 0, Number(b.statusDate) || 0, at, bt);
    } else {
      const win = bt > at ? b : at > bt ? a
        : ((Number(b.updated) || 0) > (Number(a.updated) || 0) ? b : a);
      sd = Number(win.statusDate) || 0;
    }
    if (!sd) sd = Number(out.createdAt) || Number(out.updated) || Date.now();
    out.statusDate = sd;
    ft.status = sd;
  }
  if ('ratings' in out && out.ratings && Object.values(out.ratings).some(v => v > 0)) {
    const src = _valEq(out.ratings, a.ratings) ? a : b;
    out.ratingUpdated = _fieldTs(src, 'ratings') || out.updated || Date.now();
    ft.ratings = out.ratingUpdated;
  }
  /* Оцінки сезонів — окремо по кожному сезону. */
  const sr = {}, srTs = {};
  for (const s of new Set([...Object.keys(a.seasonRatings || {}), ...Object.keys(b.seasonRatings || {})])) {
    const av = a.seasonRatings && a.seasonRatings[s], bv = b.seasonRatings && b.seasonRatings[s];
    if (_valEq(av, bv)) {
      if (av !== undefined) { sr[s] = av; srTs[s] = (a.seasonRatingTs && a.seasonRatingTs[s]) || (b.seasonRatingTs && b.seasonRatingTs[s]) || 0; }
      continue;
    }
    const at = Number(a.seasonRatingTs && a.seasonRatingTs[s]) || 0;
    const bt = Number(b.seasonRatingTs && b.seasonRatingTs[s]) || 0;
    const win = bt > at ? b : at > bt ? a
      : ((Number(b.updated) || 0) > (Number(a.updated) || 0) ? b : a);
    const val = win.seasonRatings && win.seasonRatings[s];
    if (val !== undefined) { sr[s] = val; srTs[s] = (win.seasonRatingTs && win.seasonRatingTs[s]) || Number(win.updated) || 0; }
  }
  if (Object.keys(sr).length) { out.seasonRatings = sr; out.seasonRatingTs = srTs; }
  if (Object.keys(ft).length) out._fieldTs = ft;

  out.updated = Math.max(Number(a.updated) || 0, Number(b.updated) || 0);
  if (!out.key) out.key = a.key || b.key;
  return out;
}

function mergeLibraries(localItems, localDel, cloudItems, cloudDel) {
  const now = Date.now();
  const del = { ...cloudDel };
  for (const [k, t] of Object.entries(localDel)) if (!(del[k] >= t)) del[k] = t;
  for (const k of Object.keys(del)) if (now - del[k] > TOMBSTONE_TTL) delete del[k];

  const items = {};
  for (const k of new Set([...Object.keys(localItems), ...Object.keys(cloudItems)])) {
    const win = _mergeItem(localItems[k], cloudItems[k]);
    if (!win) continue;
    const wUpd = Number(win.updated) || 0;
    if (del[k] && del[k] >= wUpd) continue; // видалено після останньої правки
    /* [SYNC-RESURRECT] Якщо тайтл додали/змінили після видалення —
       tombstone треба прибрати, інакше новий запис щоразу видаляється з хмари. */
    if (del[k] && wUpd > del[k]) delete del[k];
    preserveItemTimestamps(win);
    items[k] = win;
  }
  return { items, deleted: del };
}

// Читає хмару, зливає з локальним, застосовує і пише назад. true — якщо локальне змінилось.
function mergeCloudExtras(cloud) {
  let changed = false;

  // 1. Злиття схованих рекомендацій з урахуванням очищення
  const maxCleared = Math.max(dismissedClearedAt || 0, cloud.dismissedClearedAt || 0);
  const cloudDis = cloud.dismissed || {};
  const mergedDis = {};
  for (const k of new Set([...Object.keys(dismissedRecs), ...Object.keys(cloudDis)])) {
    const a = dismissedRecs[k], b = cloudDis[k];
    const win = !a ? b : !b ? a : ((b.ts || 0) > (a.ts || 0) ? b : a);
    if (win && (win.ts || 0) > maxCleared) mergedDis[k] = win;
  }
  if (JSON.stringify(mergedDis) !== JSON.stringify(dismissedRecs) || maxCleared !== dismissedClearedAt) {
    dismissedRecs = mergedDis;
    dismissedClearedAt = maxCleared;
    saveDismissed();
    changed = true;
  }

  // 2. Злиття ручних оцінок акторів (🔥 / 😞)
  const cAdj = cloud.actorAdjust || {};
  const cAdjTs = cloud.actorAdjustTs || {};
  const mergedAdj = {};
  const mergedAdjTs = {};
  for (const k of new Set([...Object.keys(actorAdjust), ...Object.keys(actorAdjustTs), ...Object.keys(cAdj), ...Object.keys(cAdjTs)])) {
    const lTs = actorAdjustTs[k] || (k in actorAdjust ? 1 : 0);
    const rTs = cAdjTs[k] || (k in cAdj ? 1 : 0);
    const val = rTs > lTs ? cAdj[k] : actorAdjust[k];
    const winTs = Math.max(lTs, rTs);
    if (winTs > 0) mergedAdjTs[k] = winTs;
    if (val) mergedAdj[k] = val;
  }
  if (JSON.stringify(mergedAdj) !== JSON.stringify(actorAdjust)) {
    actorAdjust = mergedAdj;
    actorAdjustTs = mergedAdjTs;
    saveActorAdjust();
    changed = true;
  } else {
    actorAdjustTs = mergedAdjTs;
  }

  if (cloud.appearance) applyCloudAppearance(cloud.appearance);
  if (cloud.online) { if (applyCloudOnline(cloud.online)) changed = true; }
  if (cloud.watchHistory && window.MCWH && window.MCWH.mergeCloud(cloud.watchHistory)) changed = true;

  return changed;
}

// ---- синхронізація налаштувань вигляду ----
const LS_APP_TS = 'mycinema.appearance.ts';

function getAppearanceTs() {
  const raw = parseInt(localStorage.getItem(LS_APP_TS), 10);
  if (!isNaN(raw) && raw > 0) return raw;
  const hasLocalPref =
    localStorage.getItem('mycinema.theme.bg') !== null ||
    localStorage.getItem('mycinema.theme.accent') !== null ||
    localStorage.getItem('mycinema.posterBg') !== null ||
    localStorage.getItem('mycinema.snowEnabled') !== null;
  return hasLocalPref ? 1 : 0;
}

/* THEME-SYNC-DISABLED */
function getAppearancePayload() {
  const snowRaw = localStorage.getItem('mycinema.snowEnabled');
  return {
    posterBg: !!settings.posterBg,
    snowEnabled: snowRaw === null ? (typeof SnowFeature !== 'undefined' ? SnowFeature.isEnabled() : false) : snowRaw === 'true',
    showStatusBadges: settings.showStatusBadges !== false, /* FIX-STATUS-TOGGLE */
    ts: getAppearanceTs()
  };
}

function touchAppearance() {
  try { localStorage.setItem(LS_APP_TS, String(Date.now())); } catch {}
  clearTimeout(_saveTimer);
  _saveTimer = setTimeout(saveToCloud, 800);
}

const LS_ONLINE = 'mycinema.online';
function getOnlineConfig() {
  try {
    var o = JSON.parse(localStorage.getItem(LS_ONLINE) || '{}') || {};
    if (!o.roomUrl) {
      try { var old = JSON.parse(localStorage.getItem('mycinema.room') || '{}') || {}; if (old.url) o.roomUrl = String(old.url); } catch (e2) {}
    }
    if (!o.serverUrl && typeof DEFAULT_TORR_SERVER !== 'undefined') o.serverUrl = DEFAULT_TORR_SERVER;
    return o;
  } catch (e) { return {}; }
}
function setOnlineConfig(patch, opts) {
  opts = opts || {};
  var cur = getOnlineConfig();
  var next = Object.assign({}, cur, patch || {});
  if (!opts.keepTs) next.ts = Date.now();
  try { localStorage.setItem(LS_ONLINE, JSON.stringify(next)); } catch (e) {}
  if (next.roomUrl != null) {
    try { localStorage.setItem('mycinema.room', JSON.stringify({ url: String(next.roomUrl || '') })); } catch (e) {}
  }
  if (!opts.skipSync) {
    clearTimeout(_saveTimer);
    _saveTimer = setTimeout(function(){ if (typeof saveToCloud === 'function') saveToCloud().catch(function(e){ console.warn('[saveToCloud]', e); }); }, 800);
  }
  return next;
}
function applyCloudOnline(c) {
  if (!c || typeof c !== 'object') return false;
  var local = getOnlineConfig();
  var cTs = Number(c.ts) || 0, lTs = Number(local.ts) || 0;
  if (cTs <= lTs) return false;
  var next = {
    roomUrl: String(c.roomUrl || ''),
    parserUrl: String(c.parserUrl || ''),
    parserApi: String(c.parserApi || ''),
    serverUrl: String(c.serverUrl || ''),
    ts: cTs
  };
  try { localStorage.setItem(LS_ONLINE, JSON.stringify(next)); } catch (e) {}
  try { localStorage.setItem('mycinema.room', JSON.stringify({ url: next.roomUrl })); } catch (e) {}
  return true;
}

function applyCloudAppearance(app) {
  if (!app || typeof app !== 'object') return false;
  const cTs = Number(app.ts) || 0;
  const lTs = getAppearanceTs();
  if (cTs <= lTs) return false;

  const posterBg = typeof app.posterBg === 'boolean' ? app.posterBg : settings.posterBg;
  const snowOn = typeof app.snowEnabled === 'boolean' ? app.snowEnabled : true;
  const statusBadgesOn = typeof app.showStatusBadges === 'boolean' ? app.showStatusBadges : settings.showStatusBadges; /* FIX-STATUS-TOGGLE */

  settings.posterBg = posterBg;
  try {
    localStorage.setItem('mycinema.posterBg', posterBg ? 'true' : 'false');
    localStorage.setItem('mycinema.snowEnabled', snowOn ? 'true' : 'false');
    localStorage.setItem('mycinema.showStatusBadges', statusBadgesOn ? 'true' : 'false'); /* FIX-STATUS-TOGGLE */
    settings.showStatusBadges = statusBadgesOn;
    localStorage.setItem(LS_APP_TS, String(cTs));
  } catch {}

  if (typeof SnowFeature !== 'undefined') SnowFeature.apply();

  const settingsModal = document.getElementById('settings-modal');
  if (settingsModal && settingsModal.classList.contains('open')) {
    if (typeof renderSettingsSwatches === 'function') renderSettingsSwatches();
    const pbgEl = document.getElementById('poster-bg-toggle');
    if (pbgEl) pbgEl.checked = settings.posterBg;
    const sbEl = document.getElementById('status-badge-toggle');
    if (sbEl) sbEl.checked = settings.showStatusBadges !== false;
    const snowEl = document.getElementById('snow-toggle');
    if (snowEl) snowEl.checked = snowOn;
  }
  if (typeof cardStack !== 'undefined' && cardStack.length && typeof renderCard === 'function') {
    /* FIX-APPCLOUD-SCROLL */ if (typeof saveCardScroll === 'function') saveCardScroll();
    renderCard(true);
  }
  return true;
}

// [SYNC-SUPABASE]
async function reconcileWithCloud() {
  const uid = window.currentUser.uid;
  
  // 1. Читаємо хмару
  const { data: cloudItems, error: err1 } = await window.supabase
    .from('user_library').select('*').eq('user_id', uid);
  if (err1) throw err1;

  const { data: profile, error: err2 } = await window.supabase
    .from('profiles').select('*').eq('id', uid).single();
  if (err2 && err2.code !== 'PGRST116') throw err2; // PGRST116 = no rows

  // 2. Формуємо об'єкт cloudLib
  const cloudLib = {};
  (cloudItems || []).forEach(row => { cloudLib[row.item_key] = row.user_data; });
  
  const cloudExtras = profile?.settings || {};

  // 3. Зливаємо. Поки йшли запити, користувач міг змінити бібліотеку —
  //    тому перед застосуванням результату зливаємо ще й з поточним lib.
  const beforeLib = lib;
  const beforeDel = libTombstones;
  let merged = mergeLibraries(lib, beforeDel, cloudLib, cloudExtras.deleted || {});
  /* Tombstones після воскрешення прибрати, а нові видалення, зроблені під
     час запитів, зберегти. */
  const finalDel = { ...merged.deleted };
  for (const [k, t] of Object.entries(beforeDel)) {
    if (!(k in finalDel) && !merged.items[k]) finalDel[k] = t;
  }
  merged = mergeLibraries(lib, finalDel, merged.items, finalDel);
  const libChanged = JSON.stringify(merged.items) !== JSON.stringify(beforeLib);
  
  lib = merged.items;
  libTombstones = merged.deleted;
  saveLocalOnly();

  /* FIX-SYNC-RESIDUAL: офлайн-правки переживають перезавантаження —
     порівнюємо вміст із хмарою, а не тільки `updated`. */
  for (const k of Object.keys(merged.items)) {
    const cloudRow = cloudLib[k];
    if (!cloudRow || !_valEq(merged.items[k], cloudRow)) _dirtyItems.add(k);
  }

  const extrasChanged = mergeCloudExtras(cloudExtras);

  // 4. Пишемо назад ТІЛЬКИ ЗМІНЕНІ елементи (Upsert)
  const keysToUpsert = Array.from(_dirtyItems);
  const upsertData = [];
  const sentSnapshot = {};
  keysToUpsert.forEach(key => {
    if (!lib[key]) return; // видалено
    const snapshot = JSON.parse(JSON.stringify(lib[key]));
    sentSnapshot[key] = JSON.stringify(snapshot);
    upsertData.push({ user_id: uid, item_key: key, user_data: snapshot });
  });

  if (upsertData.length > 0) {
    const { error: errUp } = await window.supabase
      .from('user_library')
      .upsert(upsertData, { onConflict: 'user_id,item_key' });
    if (errUp) throw errUp;
  }
  /* Знімаємо прапорець тільки з реально відправлених ключів. Якщо під час
     запису той самий ключ змінили знову — лишаємо його в черзі. */
  for (const k of Object.keys(sentSnapshot)) {
    if (!lib[k] || JSON.stringify(lib[k]) === sentSnapshot[k]) _dirtyItems.delete(k);
  }

  // Видаляємо з бази тільки ті ключі, яких справді немає в злитті.
  // Воскрешені тайтли (новіша правка після tombstone) лишаються в хмарі.
  const deletedKeys = Object.keys(libTombstones).filter(k => !lib[k]);
  if (deletedKeys.length > 0) {
    const { error: errDel } = await window.supabase.from('user_library').delete().eq('user_id', uid).in('item_key', deletedKeys);
    if (errDel) throw errDel;
  }

  const { error: errProf } = await window.supabase.from('profiles').upsert({
    id: uid,
    email: window.currentUser.email,
    settings: {
      dismissed: dismissedRecs,
      dismissedClearedAt,
      actorAdjust,
      actorAdjustTs,
      appearance: getAppearancePayload(),
      deleted: libTombstones,
      online: getOnlineConfig(),
      watchHistory: window.MCWH ? window.MCWH.getCloud() : null
    },
    updated_at: new Date().toISOString()
  });
  if (errProf) throw errProf;

  return libChanged || extrasChanged;
}

/* FIX-HOIST-REMOVED */
function save() { saveLocalOnly(); clearTimeout(_saveTimer); _saveTimer = setTimeout(function(){ saveToCloud().catch(function(e){ console.warn('[saveToCloud]', e); }); }, 800); } /* FIX-SAVE-CLOUD-ERR */
function saveNow() { saveLocalOnly(); clearTimeout(_saveTimer); return saveToCloud(); }

let _syncing = Promise.resolve();
function saveToCloud(isManual = false) {
  if (!window.currentUser || !window.firebaseReady) return Promise.resolve(false);
  _syncing = _syncing.then(async () => {
    try {
      setSyncStatus('saving', isManual ? 'Синхронізую...' : 'Зберігаю...');
      const changed = await reconcileWithCloud();
      window._mcLastCloudSync = Date.now();
      /* Фоновий синк не має скидати поле, в яке користувач зараз друкує */
      const tag = (document.activeElement && document.activeElement.tagName) || '';
      const onScrolledHome = typeof state !== 'undefined' && state.tab === 'home' && window.scrollY > 200;
      if (changed && !/^(INPUT|TEXTAREA|SELECT)$/.test(tag) && !(onScrolledHome && !isManual)) refresh();
      setSyncStatus('saved', isManual ? '✓ Синхронізовано' : '✓');
      return true;
    } catch (e) { 
      setSyncStatus('error', typeof navigator !== 'undefined' && navigator.onLine === false ? '📴 Офлайн' : '⚠ Помилка'); 
      console.error(e);
      return false;
    }
  });
  return _syncing;
}

/* Усі точки входу йдуть через єдиний ланцюг _syncing — інакше два
   паралельні read-modify-write затирають одне одного. */
async function pullFromCloud() {
  if (!window.currentUser || !window.firebaseReady) {
    showSyncToast('❌ Увійдіть в акаунт');
    return false;
  }
  return saveToCloud(true);
}

async function syncFromCloud() {
  if (!window.currentUser || !window.firebaseReady) return;
  await saveToCloud(); // читання + злиття + запис
  if (Object.keys(lib).length === 0 && !localStorage.getItem('onboardingDone')) startOnboarding();
}

function setSyncStatus(status, text) {
  syncIndicator.className = 'sync-indicator visible ' + status;
  syncIndicator.textContent = text;
  if (status === 'saved') setTimeout(() => syncIndicator.classList.remove('visible'), 1800);
}

function showSyncToast(text) {
  syncIndicator.className = 'sync-indicator visible saved';
  syncIndicator.textContent = text;
  clearTimeout(showSyncToast._t);
  showSyncToast._t = setTimeout(() => syncIndicator.classList.remove('visible'), 2000);
}

// ============ PLACEHOLDER ============
function rotatePlaceholder() {
  const hint = document.getElementById('search-hint');
  const current = hint ? hint.textContent : input.placeholder;
  let next, attempts = 0;
  do { next = PLACEHOLDERS[Math.floor(Math.random() * PLACEHOLDERS.length)]; attempts++; } while (next === current && attempts < 10);
  if (hint) hint.textContent = next;
  input.placeholder = next;
}
rotatePlaceholder();
input.addEventListener('blur', () => { if (!input.value.trim()) rotatePlaceholder(); });

// ============ META & PLATFORMS ============
function normalizePlatformInfo(raw) {
  if (!raw || !raw.name) return null;
  const n = raw.name.trim();
  const low = n.toLowerCase();
  if (/\b(amazon|apple tv|roku)\s+channel\b/i.test(low)) return null;
  const logo = raw.logo_path || raw.logo || null;
  if (low.includes('netflix')) return { key: 'netflix', name: 'Netflix', logo };
  if (low === 'hbo' || low === 'hbo max' || low === 'max') return { key: 'max', name: 'Max / HBO', logo };
  if (low.includes('prime video') || low === 'amazon' || low.includes('amazon prime')) return { key: 'prime', name: 'Prime Video', logo };
  if (low.includes('apple tv')) return { key: 'apple', name: 'Apple TV+', logo };
  if (low.includes('disney')) return { key: 'disney', name: 'Disney+', logo };
  if (low.includes('hulu')) return { key: 'hulu', name: 'Hulu', logo };
  if (low.includes('peacock')) return { key: 'peacock', name: 'Peacock', logo };
  if (low.includes('paramount')) return { key: 'paramount', name: 'Paramount+', logo };
  if (low.includes('skyshowtime')) return { key: 'skyshowtime', name: 'SkyShowtime', logo };
  if (low.includes('megogo')) return { key: 'megogo', name: 'MEGOGO', logo };
  if (low.includes('sweet.tv') || low === 'sweet tv') return { key: 'sweettv', name: 'SWEET.TV', logo };
  return { key: low.replace(/[^a-z0-9а-яіїєґ]+/gi, '_'), name: n, logo };
}

function extractItemMeta(d, type) {
  if (!d) return {};
  const meta = {};
  if (d.genres) meta.genres = d.genres.map(g => g.id);
  if (d.credits?.cast?.length) {
    meta.cast = d.credits.cast.slice(0, CAST_LIMIT).map(a => ({ id: a.id, name: a.name, profile_path: a.profile_path }));
  }
  const dirSeen = new Set();
  const dirs = [];
  (d.credits?.crew || []).filter(c => c.job === 'Director').forEach(c => {
    if (c.id && !dirSeen.has(c.id)) { dirSeen.add(c.id); dirs.push({ id: c.id, name: c.name, profile_path: c.profile_path || null }); }
  });
  (d.created_by || []).forEach(c => {
    if (c.id && !dirSeen.has(c.id)) { dirSeen.add(c.id); dirs.push({ id: c.id, name: c.name, profile_path: c.profile_path || null }); }
  });
  if (dirs.length) meta.directors = dirs.slice(0, 4);
  const countrySet = new Set();
  if (Array.isArray(d.production_countries)) {
    d.production_countries.forEach(c => { if (c && c.iso_3166_1) countrySet.add(c.iso_3166_1.toUpperCase()); });
  }
  if (!countrySet.size && Array.isArray(d.origin_country)) {
    d.origin_country.forEach(code => { if (typeof code === 'string' && code) countrySet.add(code.toUpperCase()); });
  }
  meta.countries = [...countrySet];

  if (type === 'movie') {
    if (d.runtime > 0) meta.runtime = d.runtime;
    meta.collection = d.belongs_to_collection
      ? {
          id: d.belongs_to_collection.id,
          name: d.belongs_to_collection.name,
          poster: d.belongs_to_collection.poster_path || null
        }
      : null;
  } else if (type === 'tv') {
    if (d.number_of_episodes > 0) meta.episode_count = d.number_of_episodes;
    if (d.seasons) meta.totalSeasons = d.seasons.filter(s => s.season_number !== 0).length;
    let epRuntime = 0;
    if (Array.isArray(d.episode_run_time) && d.episode_run_time.length) {
      const valid = d.episode_run_time.filter(x => x > 0);
      if (valid.length) epRuntime = Math.round(valid.reduce((a, b) => a + b, 0) / valid.length);
    }
    if (!epRuntime && d.last_episode_to_air?.runtime > 0) epRuntime = d.last_episode_to_air.runtime;
    if (!epRuntime && d.next_episode_to_air?.runtime > 0) epRuntime = d.next_episode_to_air.runtime;
    if (!epRuntime && Array.isArray(d.seasons)) {
      const epRuntimes = [];
      d.seasons.forEach(s => (s.episodes || []).forEach(e => { if (e.runtime > 0) epRuntimes.push(e.runtime); }));
      if (epRuntimes.length) epRuntime = Math.round(epRuntimes.reduce((a, b) => a + b, 0) / epRuntimes.length);
    }
    if (epRuntime > 0) meta.runtime = epRuntime;
  }

  const platMap = new Map();
  const addPlat = (raw) => {
    const info = normalizePlatformInfo(raw);
    if (!info) return;
    if (!platMap.has(info.key)) platMap.set(info.key, info);
    else if (!platMap.get(info.key).logo && info.logo) platMap.get(info.key).logo = info.logo;
  };

  // 1. Оригінальні мережі для серіалів (Netflix, HBO, Apple TV+, FX...)
  if (Array.isArray(d.networks)) d.networks.forEach(addPlat);

  // 2. watch/providers: UA пріоритетно, або fallback US/PL/GB (тільки підписка flatrate)
  const wp = d['watch/providers']?.results || {};
  const uaFlat = wp.UA?.flatrate || [];
  if (uaFlat.length) {
    uaFlat.forEach(p => addPlat({ name: p.provider_name, logo_path: p.logo_path }));
  } else {
    ['US', 'PL', 'GB'].forEach(reg => {
      if (platMap.size < 3 && wp[reg]?.flatrate?.length) {
        wp[reg].flatrate.slice(0, 3).forEach(p => addPlat({ name: p.provider_name, logo_path: p.logo_path }));
      }
    });
  }

  if (platMap.size > 0) meta.platforms = [...platMap.values()].slice(0, 5);

  const mcuIds = typeof MCU_COMPANY_IDS !== 'undefined' ? MCU_COMPANY_IDS : [420, 38679];
  const prodIds = Array.isArray(d.production_companies) ? d.production_companies.map(c => c.id) : [];
  if (prodIds.some(id => mcuIds.includes(id))) {
    meta.franchiseKey = 'mcu';
  } else if (type === 'movie' && d.belongs_to_collection?.id) {
    meta.franchiseKey = 'col-' + d.belongs_to_collection.id;
  } else {
    meta.franchiseKey = null;
  }

  return meta;
}

// ============ DISMISSED RECS ============
const DISMISSED_KEY = 'mycinema.dismissed';
const DISMISSED_CLEARED_KEY = 'mycinema.dismissedClearedAt';
let dismissedClearedAt = parseInt(localStorage.getItem(DISMISSED_CLEARED_KEY)) || 0;
let dismissedRecs = (() => {
  try {
    const raw = JSON.parse(localStorage.getItem(DISMISSED_KEY)) || {};
    return (raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : {};
  } catch { return {}; }
})();
function saveDismissed() {
  try {
    localStorage.setItem(DISMISSED_KEY, JSON.stringify(dismissedRecs));
    localStorage.setItem(DISMISSED_CLEARED_KEY, String(dismissedClearedAt));
  } catch {}
}
function isDismissed(key) { return !!dismissedRecs[key]; }
function dismissRec(item) {
  if (!item || !item.key) return;
  dismissedRecs[item.key] = {
    ts: Date.now(),
    genres: item.genres || [],
    title: item.title || '',
    reasonTags: (item._reasonTags || []).slice(0, 6),
    directors: (item.directors || []).map(d => d.id || d).slice(0, 4),
    cast: (item.cast || []).map(c => c.id || c).slice(0, 4)
  };
  logActivity({ cat: 'dismiss', sub: 'dismiss', icon: '🙈', text: 'Сховано з рекомендацій', item });
  saveDismissed();
  clearTimeout(_saveTimer);
  _saveTimer = setTimeout(saveToCloud, 800);
}
function clearDismissed() {
  const cnt = Object.keys(dismissedRecs || {}).length;
  dismissedRecs = {};
  dismissedClearedAt = Date.now();
  if (cnt > 0) logActivity({ cat: 'dismiss', sub: 'clear', icon: '👁️', text: `Повернуто схованих рекомендацій: ${cnt}`, title: 'Рекомендації' });
  saveDismissed();
  clearTimeout(_saveTimer);
  _saveTimer = setTimeout(saveToCloud, 800);
}

/* Одноразова міграція після видалення «Цар гори»: прибираємо мертві поля
   і фантомні записи (status:null), створені матчами. */
function migrateLegacyElo() {
  let dirty = false;
  for (const [k, x] of Object.entries(lib)) {
    if (!x) continue;
    const hadElo = ('elo' in x) || ('eloGames' in x) || ('eloUpdated' in x);
    if (hadElo) {
      delete x.elo; delete x.eloGames; delete x.eloUpdated;
      if (x._fieldTs) delete x._fieldTs.elo;
      dirty = true;
    }
    const hasRatings = !!(x.ratings && Object.values(x.ratings).some(v => v > 0));
    const hasSeasons = !!(x.seasonRatings && Object.keys(x.seasonRatings).length);
    const hasNotes = !!(x.notes && x.notes.trim()) || !!(x.notesHistory && x.notesHistory.length);
    if (hadElo && !x.status && !hasRatings && !hasSeasons && !hasNotes && !x.favorite &&
        !(x.watchedEpisodes || []).length && !(x.rewatches > 0)) {
      delete lib[k];
      libTombstones[k] = Date.now();
      try { localStorage.setItem(LS_DEL, JSON.stringify(libTombstones)); } catch {}
    }
  }
  try { localStorage.removeItem('kingOfTheHillHistory'); } catch {}
  if (dirty) { saveLocalOnly(); }
}

function preserveItemTimestamps(entry) {
  /* PRESERVE_TS_GUARD */
  if (!entry) return;
  const statusTs = Number(entry.statusDate) || Number(entry._fieldTs && entry._fieldTs.status) || 0;
  const fallbackTs = statusTs || Number(entry.createdAt) || Number(entry.updated) || 0;
  if (entry.status && !statusTs && fallbackTs > 0) {
    entry.statusDate = fallbackTs;
    if (!entry._fieldTs) entry._fieldTs = {};
    entry._fieldTs.status = fallbackTs;
  }
  if (entry.type === 'movie' && computeAverage(entry.ratings) > 0 && !entry.ratingUpdated && fallbackTs > 0) {
    entry.ratingUpdated = fallbackTs;
  }
  if (entry.type === 'tv' && entry.seasonRatings) {
    const srTs = entry.seasonRatingTs ? { ...entry.seasonRatingTs } : {};
    let tsChanged = false;
    for (const [sNum, rObj] of Object.entries(entry.seasonRatings)) {
      if (computeAverage(rObj) > 0 && !srTs[sNum] && fallbackTs > 0) {
        srTs[sNum] = fallbackTs + Number(sNum);
        tsChanged = true;
      }
    }
    if (tsChanged) entry.seasonRatingTs = srTs;
  }
}

// [SAFE-A11Y] Локальне керування клавіатурою (без синхронізації в хмару)
const KBD_NAV_KEY = 'mycinema.kbdNav';
function isKbdNavEnabled() {
  const v = localStorage.getItem(KBD_NAV_KEY);
  if (v === 'true') return true;
  if (v === 'false') return false;
  return window.matchMedia('(pointer: fine)').matches;
}
function setKbdNavEnabled(on) {
  localStorage.setItem(KBD_NAV_KEY, on ? 'true' : 'false');
  if (!on) {
    document.documentElement.classList.remove('mc-kbd');
    if (typeof window._disableSafeA11y === 'function') window._disableSafeA11y();
  } else {
    if (typeof window._enableSafeA11y === 'function') window._enableSafeA11y();
  }
}

(function initSafeA11y() {
  const selectors = [
    '.item', '.rec-card', '.light', '.actor-tile', '.episode-body',
    '.rank-row', '.actor-rank-item', '.franchise-head', '.series-prog-row',
    '.mood-pill', '.card-tab', '.top-number', '.episode-poster-wrap'
  ].join(', ');

  let active = false;
  let observer = null;
  let pendingNodes = new Set();
  let a11yFrame = 0;

  const makeFocusable = (node) => {
    if (node.nodeType === 1 && node.matches(selectors) && !node.hasAttribute('tabindex')) {
      node.setAttribute('tabindex', '0');
      node.setAttribute('role', 'button');
      node.dataset.mcA11y = '1';
    }
  };

  const activate = () => {
    if (active || !isKbdNavEnabled()) return;
    active = true;
    document.querySelectorAll(selectors).forEach(makeFocusable);
    /* Re-рендери додають сотні вузлів — обробляємо їх одним кадром,
       а не на кожну мутацію окремо. */
    const flushNodes = () => {
      a11yFrame = 0;
      const nodes = pendingNodes;
      pendingNodes = new Set();
      nodes.forEach(node => {
        if (!node.isConnected || node.nodeType !== 1 || node.classList.contains('ripple')) return;
        if (node.matches(selectors)) makeFocusable(node);
        node.querySelectorAll(selectors).forEach(makeFocusable);
      });
    };
    observer = new MutationObserver((mutations) => {
      mutations.forEach(m => m.addedNodes.forEach(n => { if (n.nodeType === 1) pendingNodes.add(n); }));
      if (!a11yFrame) a11yFrame = requestAnimationFrame(flushNodes);
    });
    observer.observe(document.body, { childList: true, subtree: true });
  };

  const deactivate = () => {
    active = false;
    if (a11yFrame) { cancelAnimationFrame(a11yFrame); a11yFrame = 0; }
    pendingNodes.clear();
    if (observer) { observer.disconnect(); observer = null; }
    document.querySelectorAll('[data-mc-a11y="1"]').forEach(el => {
      el.removeAttribute('tabindex');
      el.removeAttribute('role');
      delete el.dataset.mcA11y;
    });
  };

  window._enableSafeA11y = activate;
  window._disableSafeA11y = deactivate;

  if (isKbdNavEnabled() && window.matchMedia('(pointer: fine)').matches) {
    activate();
  }

  document.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch' || e.pointerType === 'mouse') {
      document.documentElement.classList.remove('mc-kbd');
    }
  }, { passive: true });

  document.addEventListener('keydown', (e) => {
    if (!isKbdNavEnabled() || !e || typeof e.key !== 'string') return;
    if (e.key === 'Tab' || e.key.startsWith('Arrow')) {
      document.documentElement.classList.add('mc-kbd');
      activate();
    }
    if (e.key === 'Enter' || e.key === ' ' || e.key === 'Select' || e.keyCode === 23) {
      const focused = document.activeElement;
      if (focused && focused.matches(selectors)) {
        e.preventDefault();
        focused.click();
      }
    }
  });
})();
