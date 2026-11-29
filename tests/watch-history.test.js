import { describe, it, expect, beforeEach, vi } from 'vitest';

window.loadScript('src/watch-history.js');

describe('MCWH — історія реального перегляду', () => {
  beforeEach(() => {
    localStorage.removeItem(window.MCWH.KEY);
    localStorage.removeItem('mycinema.streamResume.v1');
  });

  it('записує сеанс із таймкодом і джерелом', () => {
    window.MCWH.record({
      key: 'movie-1', title: 'Тест', part: 'S1E02', source: 'Ashdi',
      seconds: 120, position: 925, duration: 2400
    });
    const d = window.MCWH.read();
    expect(d.sessions).toHaveLength(1);
    expect(d.sessions[0]).toMatchObject({
      key: 'movie-1', title: 'Тест', part: 'S1E02', source: 'Ashdi',
      seconds: 120, position: 925, duration: 2400
    });
    expect(d.sessions[0].id).toBeTruthy();
  });

  it('не дублює сеанс із тим самим id', () => {
    window.MCWH.record({ id: 'x1', title: 'Тест', seconds: 10, position: 60 });
    window.MCWH.record({ id: 'x1', title: 'Тест', seconds: 20, position: 120 });
    expect(window.MCWH.read().sessions).toHaveLength(1);
    expect(window.MCWH.read().sessions[0].seconds).toBe(20);
  });

  it('позиція зберігається лише після 15 секунд і зникає біля кінця', () => {
    window.MCWH.setResume('movie-1|s0|e0', 8, 1000);
    expect(window.MCWH.getResume('movie-1|s0|e0')).toBe(0);
    window.MCWH.setResume('movie-1|s0|e0', 250, 1000);
    expect(window.MCWH.getResume('movie-1|s0|e0')).toBe(250);
    window.MCWH.setResume('movie-1|s0|e0', 990, 1000);
    expect(window.MCWH.getResume('movie-1|s0|e0')).toBe(0);
  });

  it('застарі позиції mycinema.streamResume.v1 не губиться', () => {
    localStorage.setItem('mycinema.streamResume.v1', JSON.stringify({
      'movie-2|s0|e0': { t: 321, ts: 1000 }
    }));
    window.loadScript('src/watch-history.js');
    expect(window.MCWH.getResume('movie-2|s0|e0')).toBe(321);
  });

  it('хмарне злиття додає нові сеанси, але не перетирає локальні', () => {
    window.MCWH.record({ id: 'local', title: 'Локальний', seconds: 30 });
    const cloud = {
      ts: Date.now(),
      sessions: [
        { id: 'cloud', title: 'Хмарний', seconds: 40, ts: Date.now() },
        { id: 'local', title: 'Локальний', seconds: 99, ts: 1 }
      ],
      resume: { 'movie-3|s0|e0': { t: 456, ts: Date.now() } }
    };
    expect(window.MCWH.mergeCloud(cloud)).toBe(true);
    const d = window.MCWH.read();
    expect(d.sessions).toHaveLength(2);
    expect(d.sessions.find(s => s.id === 'local').seconds).toBe(30);
    expect(window.MCWH.getResume('movie-3|s0|e0')).toBe(456);
    expect(window.MCWH.mergeCloud(cloud)).toBe(false);
  });

  it('getCloud повертає копію, clear спорожняє історію', () => {
    window.MCWH.record({ title: 'Тест', seconds: 10, position: 60 });
    const cloud = window.MCWH.getCloud();
    expect(cloud.sessions).toHaveLength(1);
    cloud.sessions.length = 0;
    expect(window.MCWH.read().sessions).toHaveLength(1);
    window.MCWH.clear();
    expect(window.MCWH.getCloud()).toBeNull();
  });

  it('форматує таймкоди', () => {
    expect(window.MCWH.fmt(65)).toBe('1:05');
    expect(window.MCWH.fmt(3661)).toBe('1:01:01');
  });

  it('модалка показує таймкод і перекидає на картку, а не в пошук балансерів', () => {
    window.MCWH.record({
      key: 'movie-123', title: 'Тест', type: 'movie', source: 'Ashdi',
      seconds: 42, position: 310
    });
    const openCard = vi.fn();
    const openPicker = vi.fn();
    window.openCard = openCard;
    window.openStreamPicker = openPicker;

    window.openWatchHistoryModal();
    const ov = document.querySelector('.wh-modal-overlay');
    expect(ov).toBeTruthy();
    expect(ov.querySelector('.wh-group-title').textContent).toBe('Тест');
    expect(ov.querySelector('.wh-pos').textContent).toContain('5:10');

    ov.querySelector('.wh-continue').click();
    expect(document.querySelector('.wh-modal-overlay')).toBeNull();
    expect(openCard).toHaveBeenCalledWith(expect.objectContaining({
      key: 'movie-123', id: 123, type: 'movie', title: 'Тест'
    }));
    expect(openPicker).not.toHaveBeenCalled();
  });

  it('без TMDB-id відкриває картку через пошук TMDB, не балансерів', async () => {
    window.MCWH.record({ title: 'Без ключа', type: 'movie', seconds: 10 });
    const openCard = vi.fn();
    const openPicker = vi.fn();
    window.openCard = openCard;
    window.openStreamPicker = openPicker;
    window.tmdbFetch = vi.fn().mockResolvedValue({
      results: [{ media_type: 'movie', id: 777, title: 'Без ключа' }]
    });

    window.openWatchHistoryModal();
    document.querySelector('.wh-continue').click();
    await Promise.resolve();
    await Promise.resolve();

    expect(openCard).toHaveBeenCalledWith(expect.objectContaining({
      key: 'movie-777', id: 777, type: 'movie', title: 'Без ключа'
    }));
    expect(openPicker).not.toHaveBeenCalled();
  });
});
