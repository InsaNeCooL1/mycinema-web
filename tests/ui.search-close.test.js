import { describe, it, expect, beforeEach } from 'vitest';

const q = document.getElementById('q');
const container = document.createElement('div');
container.className = 'search-container';
q.parentNode.insertBefore(container, q);
container.appendChild(q);

const toggle = document.createElement('button');
toggle.id = 'desktop-search-toggle';
document.body.appendChild(toggle);

window.loadScript('src/ui.js');

describe('desktop search row', () => {
  beforeEach(() => {
    document.body.classList.remove('mc-search-open');
  });

  it('не закривається кліком всередині рядка пошуку', () => {
    window.toggleDesktopSearch();
    expect(document.body.classList.contains('mc-search-open')).toBe(true);
    q.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(document.body.classList.contains('mc-search-open')).toBe(true);
  });

  it('закривається кліком поза рядком пошуку', () => {
    window.toggleDesktopSearch();
    expect(document.body.classList.contains('mc-search-open')).toBe(true);
    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(document.body.classList.contains('mc-search-open')).toBe(false);
  });

  it('клік по лупі лишає рядок відкритим (toggle)', () => {
    window.toggleDesktopSearch();
    toggle.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(document.body.classList.contains('mc-search-open')).toBe(true);
    window.closeDesktopSearch();
    expect(document.body.classList.contains('mc-search-open')).toBe(false);
  });
});
