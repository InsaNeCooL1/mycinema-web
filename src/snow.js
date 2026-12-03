'use strict';



(function () {
  const KEY = 'mycinema.snowEnabled';

  function isEnabled() {
    const v = localStorage.getItem(KEY);
    if (v !== null) return v === 'true';
    
    return false;
  }

  function apply() {
    const existing = document.getElementById('snow-layer');
    if (isEnabled()) {
      if (!existing) {
        const layer = document.createElement('div');
        layer.id = 'snow-layer';
        layer.className = 'mcm-snow';
        layer.setAttribute('aria-hidden', 'true');
        document.body.appendChild(layer);
      }
    } else if (existing) {
      existing.remove();
    }
  }

  function setEnabled(on) {
    localStorage.setItem(KEY, on ? 'true' : 'false');
    apply();
    if (typeof touchAppearance === 'function') touchAppearance();
  }

  window.SnowFeature = { isEnabled: isEnabled, setEnabled: setEnabled, apply: apply };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', apply);
  } else {
    apply();
  }
})();
