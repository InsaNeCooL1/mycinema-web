'use strict';









const REC_PRIOR_C = 0.65; 
const REC_PRIOR_M = 200;  
const REC_PRIORS = {
  movie: { C: 0.63, m: 2000 },
  tv:    { C: 0.72, m: 800 },
};



const REC_BASE_CENTER = { movie: 0.71, tv: 0.77 };
const REC_BASE_SLOPE = 7.5;
const REC_MODE_SHARE = 0.18; 



const REC_WEIGHTS = { base: 0.30, source: 0.28, profile: 0.28, mood: 0.14 };


const REC_CENTERS = { base: 0.70, source: 1.40, profile: 1.00 };
const REC_SLOPES  = { base: 10.0, source: 1.60, profile: 2.50 };


const REC_MOOD_FULL = 0.60;


const REC_MOOD_SOURCE_CAP = 1.2;



const REC_FALLBACK_WR_M = 200;


const REC_BALANCE_MAX = 0.2;
const REC_BALANCE_POP_SHARE = 0.25; 

function recPriors(type) {
  return REC_PRIORS[type] === REC_PRIORS.tv ? REC_PRIORS.tv : REC_PRIORS.movie;
}


function recPriorsFor(source, type) {
  const p = recPriors(type);
  return source === 'tmdb' ? { C: p.C, m: REC_FALLBACK_WR_M } : p;
}




function recBalanceBonus(ref, popularity) {
  const votes = Math.max(0, Number(ref && ref.votes) || 0);
  const lg = Math.log10(1 + votes);
  const isIMDb = !!(ref && ref.source === 'imdb');
  const lo = isIMDb ? 2 : 1;
  const hi = isIMDb ? 6 : 4;
  const byVotes = REC_BALANCE_MAX * recClamp01((lg - lo) / (hi - lo));
  const byPop = REC_BALANCE_MAX * REC_BALANCE_POP_SHARE
    * recClamp01((Number(popularity) || 0) / 250);
  return Math.min(REC_BALANCE_MAX, byVotes + byPop);
}
function recClamp01(v) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0;
}


function recModeShare(bonus) {
  return recClamp01((Number(bonus) || 0) / 0.30);
}


function recBaseScore(wr, modeBonus, type) {
  const center = (type === 'tv') ? REC_BASE_CENTER.tv : REC_BASE_CENTER.movie;
  const quality = recSigmoid(wr, center, REC_BASE_SLOPE);
  return recClamp01((1 - REC_MODE_SHARE) * quality + REC_MODE_SHARE * recModeShare(modeBonus));
}



function recGemBonus(votes, wr, type) {
  const v = Math.max(0, Number(votes) || 0);
  if ((Number(wr) || 0) < 0.68) return 0;
  const isTV = type === 'tv';
  const confGate = recClamp01((v - (isTV ? 200 : 500)) / (isTV ? 1000 : 1500));
  const gemZone = recClamp01(((isTV ? 15000 : 45000) - v) / (isTV ? 14000 : 40000));
  return 0.25 * confGate * gemZone;
}


function recSigmoid(x, center, slope) {
  const z = slope * ((Number(x) || 0) - center);
  if (z >= 0) return 1 / (1 + Math.exp(-z));
  const e = Math.exp(z);
  return e / (1 + e);
}



function recBayesRating(rating10, votes, priorC, priorM) {
  const R = Math.max(0, Math.min(10, Number(rating10) || 0)) / 10;
  const v = Math.max(0, Number(votes) || 0);
  const C = priorC == null ? REC_PRIOR_C : priorC;
  const m = priorM == null ? REC_PRIOR_M : priorM;
  return (v * R + m * C) / (v + m);
}


function recRankScore(entry, jitter) {
  
  
  const base = (typeof entry._b === 'number' && Number.isFinite(entry._b))
    ? recClamp01(entry._b)
    : recSigmoid(entry._baseRaw, REC_CENTERS.base, REC_SLOPES.base);
  const source  = recSigmoid(Math.min(entry._sourceRaw || 0, 3), REC_CENTERS.source, REC_SLOPES.source);
  const profile = recSigmoid(entry._profileRaw || 0, REC_CENTERS.profile, REC_SLOPES.profile);
  const mood    = Math.max(0, Math.min(1, (entry._moodBoost || 0) / REC_MOOD_FULL));
  const w = REC_WEIGHTS;
  const score = w.base * base + w.source * source + w.profile * profile
    + w.mood * mood - (entry._antiPenalty || 0);
  return Math.max(0, Math.min(1, score + (Number(jitter) || 0)));
}


window.REC_PRIORS = REC_PRIORS;
window.REC_MOOD_SOURCE_CAP = REC_MOOD_SOURCE_CAP;
window.REC_FALLBACK_WR_M = REC_FALLBACK_WR_M;
window.REC_BALANCE_MAX = REC_BALANCE_MAX;
window.REC_BALANCE_POP_SHARE = REC_BALANCE_POP_SHARE;
window.recPriors = recPriors;
window.recPriorsFor = recPriorsFor;
window.recBalanceBonus = recBalanceBonus;
window.recBaseScore = recBaseScore;
window.recGemBonus = recGemBonus;
