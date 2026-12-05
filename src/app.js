'use strict';

function syncNavActive() {
  const t = state.tab;
  document.querySelectorAll(".nav-item").forEach(b => {
    let active = b.dataset.tab === t;
    if (t === 'home' && b.dataset.hometype) active = b.dataset.hometype === (state.home && state.home.tab);
    if (t === 'home' && b.dataset.tab === 'home') active = false;
    b.classList.toggle("active", active);
  });
  document.querySelectorAll(".nav-group").forEach(g => {
    const hasActive = !!g.querySelector('.nav-item.active');
    g.classList.toggle('has-active', hasActive);
    g.classList.remove('open');
  });
  const moreGroup = document.querySelector('.nav-more-group');
  if (moreGroup) moreGroup.classList.toggle('has-active', !!moreGroup.querySelector('.nav-item.active'));
  if (typeof syncMobNavActive === 'function') syncMobNavActive();
}


let _pendingSetTab = null;
let _cardClosingForNav = false;

function _flushPendingSetTab() {
  _cardClosingForNav = false;
  if (!_pendingSetTab) return false;
  const p = _pendingSetTab;
  _pendingSetTab = null;
  setTab(p.t, p.opts);
  return true;
}


function closeCardForTopMenu() {
  if (!cardStack.length) return;
  
  if (_pendingSetTab || _cardClosingForNav) return;
  _cardClosingForNav = true; 
  closeCard();
}


document.addEventListener('click', (e) => {
  const target = e.target instanceof Element ? e.target : null;
  if (!target || !target.closest('#sidebar button, #sidebar .sidebar-logo, #sidebar .nav-item, header button')) return;
  queueMicrotask(closeCardForTopMenu);
}, true);

function setTab(t, opts) {
  if (cardStack.length) {
    _pendingSetTab = { t, opts };
    if (!_cardClosingForNav) {
      _cardClosingForNav = true;
      history.go(-cardStack.length);
    }
    return;
  }
  _cardClosingForNav = false;
  if (t !== 'settings' && typeof restoreSettingsPageBoxes === 'function') restoreSettingsPageBoxes();
  const _prevTab = state.tab;
  // cache home DOM instead of destroying it; hide on other tabs, restore on return
  if (_prevTab === 'home' && t !== 'home' && typeof stashHomeDom === 'function') stashHomeDom();
  state.tab = t;
  
  if (t !== 'home' && typeof _clearHeroTimer === 'function') _clearHeroTimer();
  if (t !== 'home' && typeof cancelRailIdle === 'function') cancelRailIdle();
  if (t === 'home' && _prevTab !== 'home' && typeof restoreHomeDom === 'function') restoreHomeDom();
  if (typeof VALID_TABS !== 'undefined' && VALID_TABS.has(t)) {
    try { localStorage.setItem('mycinema.activeTab', t); } catch {}
  }
  closeSidebar();
   if (typeof closeNavDropdowns === 'function') closeNavDropdowns();
  if (!(opts && opts.keepFilter) && typeof hideFilterDropdown === 'function') hideFilterDropdown();
  if (typeof hideAutocomplete === 'function') hideAutocomplete();
  document.body.classList.toggle('no-search', !(t === 'home' || t === 'filter'));
  syncNavActive();
  typeFilterBar.classList.toggle("hidden", !["watching", "watched", "planned", "dropped", "favorites"].includes(t));
  box.classList.remove('tab-entering');
  void box.offsetWidth;
  box.classList.add('tab-entering');
  if (t === 'top') { renderMyTop(); return; }
  refresh();
}


function toggleObservatory() {
  if (state.tab === 'statistics') {
    const back = window._mcObsPrevTab || 'home';
    window._mcObsPrevTab = null;
    setTab(back);
  } else {
    window._mcObsPrevTab = state.tab;
    setTab('statistics');
  }
}

document.addEventListener("click", (e) => {
  const btn = e.target.closest && e.target.closest(".filter-btn[data-filter]");
  if (btn) setTypeFilter(btn.dataset.filter);
});

function setTypeFilter(f) {
  state.typeFilter = f;
  state.topTypeFilter = f;
  document.querySelectorAll(".filter-btn[data-filter]").forEach(b => b.classList.toggle("active", b.dataset.filter === f));
  if (state.tab === "filter") renderFilter();
  else if (state.tab === "top") renderMyTop();
  else if (state.tab === "notes") renderNotesList();
  else renderLibrary();
}

(function initHeaderScroll() {
  // only touch the DOM when the 40px threshold is crossed, not on every scroll event
  let lastScrolled = null;
  const update = () => {
    const scrolled = (window.scrollY || 0) >= 40;
    if (scrolled === lastScrolled) return;
    lastScrolled = scrolled;
    document.body.classList.toggle('scrolled', scrolled);
  };
  window.addEventListener('scroll', update, { passive: true });
  update();
})();

function refresh() {
  if (state.tab === "home") loadHome();
  else if (state.tab === "streamings") renderStreamings();
  else if (state.tab === "settings") renderSettingsPage();
  else if (state.tab === "filter") renderFilter();
  else if (state.tab === "statistics") renderStatistics();
  else if (state.tab === "notes") renderNotesList();
  else if (state.tab === "calendar") renderCalendar();
  else if (state.tab === "top") renderMyTop();
  else renderLibrary();
}

window.addEventListener('firebase-ready', syncFromCloud);


var _isReload = false;
try {
  var _navEntry = performance.getEntriesByType && performance.getEntriesByType('navigation')[0];
  _isReload = (_navEntry && _navEntry.type === 'reload') || (performance.navigation && performance.navigation.type === 1);
} catch (e) {}
var _initialHash = (!_isReload && /^#\/(movie|tv|person|company)\/\d+$/.test(location.hash)) ? location.hash : '';
history.replaceState({ mc: 0 }, '', location.pathname + location.search + _initialHash);
(function startAppWithIdbCache() {
  var booted = false;
  function boot() {
    if (booted) return;
    booted = true;
    
    if (typeof updateTopTasteButton === 'function') updateTopTasteButton();
    if (typeof migrateLegacyElo === 'function') migrateLegacyElo();
    refresh();
    if (_initialHash) routeFromHash();
  }
  if (window.mcCacheReady && typeof window.mcCacheReady.then === 'function') {
    
    
    
    window.mcCacheReady.then(boot, boot);
  } else {
    boot();
  }
})();


if (!window.currentUser && Object.keys(lib).length === 0 && !localStorage.getItem('onboardingDone')) {
  setTimeout(() => {
    if (typeof startOnboarding === 'function' && !window.currentUser && Object.keys(lib).length === 0 && !localStorage.getItem('onboardingDone')) {
      startOnboarding();
    }
  }, 800);
}


document.body.classList.toggle('no-search', !(state.tab === 'home' || state.tab === 'filter'));

function onFirebaseReadyUI() {
  const lb = document.getElementById('sidebar-logout-btn');
  if (lb && window.currentUser) {
    lb.title = (window.currentUser.email || 'Акаунт') + ' · Вийти з акаунту';
  }
}
window.addEventListener('firebase-ready', onFirebaseReadyUI);
if (window.firebaseReady) {
  onFirebaseReadyUI();
  syncFromCloud();
}
syncNavActive();


document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  const tag = document.activeElement && document.activeElement.tagName;
  if (tag === 'TEXTAREA' || tag === 'INPUT') return;
  if (document.getElementById('poster-zoom').classList.contains('open')) { closeImageZoom(); return; }
  if (typeof handleSettingsBack === 'function' && handleSettingsBack()) return;
  if (document.getElementById('auth-modal').style.display === 'flex') { closeAuthModal(); return; }
  if (overlay.classList.contains('open') && cardStack.length) { history.back(); return; }
});


function _flushSyncBeforeHide() {
  if (!window.currentUser) return;
  try { saveNow().catch(() => {}); } catch (e) {}
}
window.addEventListener('pagehide', _flushSyncBeforeHide);


let _lastAutoSync = 0;
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') { _flushSyncBeforeHide(); return; }
  if (document.visibilityState === 'visible' && window.currentUser && window.firebaseReady) {
    const now = Date.now();
    if (now - _lastAutoSync > 30000) { 
      _lastAutoSync = now;
      pullFromCloud();
    }
  }
});


window.addEventListener('online', () => {
  if (!window.currentUser) return;
  window.firebaseReady = true;
  syncFromCloud();
});


setInterval(() => {
  if (document.visibilityState !== 'visible' || !window.currentUser || !window.firebaseReady) return;
  const dirty = (typeof _dirtyItems !== 'undefined' && _dirtyItems && _dirtyItems.size) || 0;
  const last = window._mcLastCloudSync || 0;
  if (!dirty && Date.now() - last < 5 * 60 * 1000) return;
  syncFromCloud();
}, 60000);


document.querySelectorAll('.settings-modal').forEach((m) => {
  m.addEventListener('click', (e) => {
    if (e.target === m) closeSettings();
  });
});
document.getElementById('auth-modal')?.addEventListener('click', (e) => {
  if (e.target.id === 'auth-modal') closeAuthModal();
});



(function initFocusTrap() {
  function openModals() {
    var ids = ['settings-modal', 'settings-view-modal', 'settings-online-modal',
      'settings-extra-modal', 'settings-data-modal', 'auth-modal', 'onboarding-modal'];
    var out = [];
    for (var i = 0; i < ids.length; i++) {
      var m = document.getElementById(ids[i]);
      if (!m) continue;
      if (m.classList.contains('open') || m.style.display === 'flex') out.push(m);
    }
    return out;
  }
  document.addEventListener('keydown', function(e) {
    if (e.key !== 'Tab') return;
    var modals = openModals();
    if (!modals.length) return;
    var modal = modals[modals.length - 1];
    var f = modal.querySelectorAll('button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])');
    var vis = [];
    for (var i = 0; i < f.length; i++) {
      var el = f[i];
      if (el.offsetParent === null && el.offsetWidth === 0 && el.offsetHeight === 0) continue;
      vis.push(el);
    }
    if (!vis.length) return;
    var first = vis[0], last = vis[vis.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });
})();



(function initRadioRoles() {
  function apply() {
    var scope = document.getElementById('card') || document.body;
    var groups = scope.querySelectorAll('.score-lights');
    for (var g = 0; g < groups.length; g++) {
      var rg = groups[g];
      if (rg.getAttribute('role') !== 'radiogroup') rg.setAttribute('role', 'radiogroup');
      var lights = rg.querySelectorAll('.light');
      for (var i = 0; i < lights.length; i++) {
        var l = lights[i];
        if (l.getAttribute('role') !== 'radio') {
          l.setAttribute('role', 'radio');
          l.setAttribute('aria-label', 'Оцінка ' + (i + 1));
        }
        l.setAttribute('aria-checked', l.classList.contains('on') ? 'true' : 'false');
      }
    }
  }
  if (document.readyState !== 'loading') apply();
  else document.addEventListener('DOMContentLoaded', apply);
  var scheduled = false;
  function scheduleApply() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(function () { scheduled = false; apply(); });
  }
  var obs = new MutationObserver(function (muts) {
    for (var i = 0; i < muts.length; i++) {
      var added = muts[i].addedNodes;
      for (var j = 0; j < added.length; j++) {
        var n = added[j];
        if (n.nodeType !== 1) continue;
        if (n.matches && n.matches('.score-lights, .light')) { scheduleApply(); return; }
        if (n.querySelector && n.querySelector('.score-lights, .light')) { scheduleApply(); return; }
      }
    }
  });
  // observe only the card subtree, not the whole document (score blocks are created there)
  var obsRoot = document.getElementById('card') || document.body;
  obs.observe(obsRoot, { childList: true, subtree: true });
  document.addEventListener('click', function(e) {
    var light = e.target.closest && e.target.closest('.light');
    if (!light) return;
    var rg = light.parentElement;
    if (!rg || !rg.classList.contains('score-lights')) return;
    setTimeout(function() {
      var all = rg.querySelectorAll('.light');
      for (var i = 0; i < all.length; i++) {
        all[i].setAttribute('aria-checked', all[i].classList.contains('on') ? 'true' : 'false');
      }
    }, 0);
  });
})();




function openAccountMenu(evt) {
  
  if (evt && evt.stopPropagation) evt.stopPropagation();
  document.querySelectorAll('.account-menu').forEach(function(m) { m.remove(); });
  var btn = document.getElementById('sidebar-logout-btn');
  if (!btn) return;

  var menu = document.createElement('div');
  menu.className = 'account-menu';

  function mkItem(text, cls, handler) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'account-menu-item' + (cls ? ' ' + cls : '');
    b.textContent = text;
    b.addEventListener('click', function(e) {
      e.stopPropagation();
      e.preventDefault();
      menu.remove();
      setTimeout(handler, 0);
    });
    return b;
  }

  menu.appendChild(mkItem('Вийти', '', function() {
    if (typeof logoutUser === 'function') logoutUser();
  }));
  menu.appendChild(mkItem('Видалити акаунт', 'danger', function() {
    deleteAccount();
  }));

  document.body.appendChild(menu);

  var r = btn.getBoundingClientRect();
  var mRect = menu.getBoundingClientRect();
  var top = r.bottom + 8;
  var left = r.right - mRect.width;
  if (top + mRect.height > window.innerHeight - 10) top = r.top - mRect.height - 8;
  if (top < 10) top = 10;
  if (left < 10) left = 10;
  if (left + mRect.width > window.innerWidth - 10) left = window.innerWidth - mRect.width - 10;
  menu.style.top = top + 'px';
  menu.style.left = left + 'px';

  setTimeout(function() {
    function off(e) {
      if (!menu.contains(e.target)) {
        menu.remove();
        document.removeEventListener('click', off);
      }
    }
    document.addEventListener('click', off);
  }, 100);
}

async function deleteAccount() {
  if (!confirm('Видалити акаунт?\n\nЦе видалить усі дані з хмари (бібліотека, нотатки, оцінки) та локально. Дію не можна скасувати.')) return;
  if (!confirm('Точно видалити? Друге підтвердження.')) return;

  try {
    if (window.currentUser && window.supabase) {
      var uid = window.currentUser.uid;
      await window.supabase.from('user_library').delete().eq('user_id', uid);
      await window.supabase.from('profiles').delete().eq('id', uid);
    }
  } catch (e) {
    console.warn('[deleteAccount]', e);
  }

  try {
    var keys = (window.MC_LOCAL_KEYS || []).concat(['mycinema.lang']);
    keys.forEach(function(k) { try { localStorage.removeItem(k); } catch (e) {} });
    if (typeof evictHeavyCaches === 'function') evictHeavyCaches();
  } catch (e) {}

  
  window._isExplicitLogout = true;
  window.currentUser = null;
  window.firebaseReady = false;
  try { localStorage.removeItem('mycinema.auth.user'); } catch (e) {}
  try { if (window.supabase) await window.supabase.auth.signOut(); } catch (e) {}
  location.reload();
}



function syncFromSettings() {
  if (!window.currentUser) {
    if (typeof showSyncToast === 'function') showSyncToast('❌ Увійдіть в акаунт');
    return;
  }
  if (typeof pullFromCloud === 'function') pullFromCloud();
}


