
(function () {
  'use strict';

  function renderDesktopCard(ctx, scroll) {
    if (!window.MC) {
      scroll.innerHTML = '<div style="text-align:center; padding:40px; color:var(--danger);">Помилка: функції UI картки не завантажені.</div>';
      return;
    }

    scroll.innerHTML = '';
    const root = el('div', 'card-desktop-root');

    
    const colLeft = el('div', 'card-desktop-left');
    
    
    colLeft.append(MC.createHero(ctx));

    
    if (ctx.item) colLeft.append(ctx.item.type === 'tv' ? MC.createTvScoreBlock(ctx) : MC.createScoreBlock(ctx));

    
    const colRight = el('div', 'card-desktop-right');

    colRight.append(MC.createTitle(ctx));
    colRight.append(MC.createActions(ctx));
    colRight.append(MC.createOverview(ctx));
    colRight.append(MC.createTabs(ctx));

    
    if (typeof renderDetailsTab === 'function') {
      const info = el('div', 'card-info-block');
      info.append(el('div', 'card-info-title', 'Інформація'));
      renderDetailsTab(ctx).forEach(node => info.append(node));
      colRight.append(info);
    }

    root.append(colLeft, colRight);
    scroll.append(root);
  }

  window.renderDesktopCard = renderDesktopCard;
})();
