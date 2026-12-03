

const fs = require('fs');
const esbuild = require('esbuild');


const SRC_FILES = [
  'src/config.js',
  'src/watch-history.js',
  'src/core.js',
  'src/api.js',
  'src/title-logos.js',
  'src/ui.js',
  'src/player-overlay.js',
  'src/player-controls.js',
  'src/search.js',
  'src/recs-math.js',
  'src/rails.js',
  'src/imdb-ratings.js',
  'src/home.js',
  'src/library.js',
  'src/share.js',
  'src/world-map.js',
  'src/stats.js',
  'src/streams.js',
  'src/room.js',
  'src/card/engine.js',

  'src/card/tabs.js',
  'src/card/ui-kit.js',
  'src/card/desktop.js',
  'src/person.js',
  'src/company.js',
  'src/streaming-profile.js',
  'src/settings.js',
  'src/calendar.js',
  'src/spatial-nav.js',
  'src/app.js',
  'src/mobile.js',
  'src/snow.js',
];



const CSS_FILES = [
  'styles/00-foundation.css',
  'styles/01-home-intro.css',
  'styles/10-card.css',
  'styles/20-desktop-stats.css',
  'styles/30-effects-misc.css',
  'styles/40-nav.css',
  'styles/50-home-stats.css',
  'styles/60-perf-home.css',
  'styles/70-fixes-settings.css',
  'styles/80-notes-card.css',
  'styles/85-rails.css',
  'styles/90-layout-safe.css',
  'styles/95-layout-a11y.css',
  'styles/97-modals.css',
  'styles/99-final.css',
  'styles/zz-home-fonts.css',
  'styles/zz-card.css',
  'styles/zz-typography.css',
  'styles/zz-navbar.css',
  'styles/99-mobile.css',
];

let combined = '';
for (const f of SRC_FILES) {
  const code = fs.readFileSync(f, 'utf8');
  combined += `\n${code}\n`;
}

const result = esbuild.transformSync(combined, {
  minifyWhitespace: true,
  minifySyntax: true,
  
  minifyIdentifiers: true,
  target: 'es2020',
  loader: 'js',
});

fs.writeFileSync('bundle.js', result.code);
const origSize = combined.length;
const minSize = result.code.length;
const pct = ((1 - minSize / origSize) * 100).toFixed(1);
console.log(`✅ bundle.js: ${origSize} B → ${minSize} B (${pct}% saved)`);


let css = '';
for (const f of CSS_FILES) css += fs.readFileSync(f, 'utf8');
const cssResult = esbuild.transformSync(css, {
  minifyWhitespace: true,
  minifySyntax: true,
  loader: 'css',
});
css = cssResult.code;
fs.writeFileSync('styles.css', css);
console.log(`✅ styles.css: ${CSS_FILES.length} modules → ${Buffer.byteLength(css)} B`);
