const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const web = path.join(root, 'web');
const manifest = JSON.parse(fs.readFileSync(
    path.join(web, 'manifest.webmanifest'), 'utf8'
));

assert.equal(manifest.start_url, './');
assert.equal(manifest.scope, './');
assert.equal(manifest.display, 'standalone');
assert.ok(manifest.icons.some(icon =>
    icon.src === './assets/iosGuanxing.png'
    && icon.sizes === '1024x1024'
));

const pages = [
    'index.html', 'auto/index.html', 'drop/index.html',
    'equip/index.html', 'guishi/index.html', 'hengshan/index.html',
    'homestead/index.html', 'planner/index.html', 'role/index.html',
    'role/status.html', 'txt-filter.html', 'wash/index.html',
];
for (const page of pages) {
    const html = fs.readFileSync(path.join(web, page), 'utf8');
    const expected = page === 'index.html' || page === 'txt-filter.html'
        ? 'src="./pwa.js"' : 'src="../pwa.js"';
    assert.ok(html.includes(expected), `${page} must load the PWA bootstrap`);
}

const bootstrap = fs.readFileSync(path.join(web, 'pwa.js'), 'utf8');
assert.match(bootstrap, /location\.hostname === '127\.0\.0\.1'/);
assert.match(bootstrap, /pwa-test/);
assert.match(bootstrap, /pwa-theme\.css/);
assert.match(bootstrap, /iosGuanxingPwaTheme/);
assert.match(bootstrap, /page=hs/);
assert.match(bootstrap, /new URL\('guishi\/index\.html\?page=hs', root\)/);
assert.match(bootstrap, /pwa-theme-toggle/);
assert.match(bootstrap, /serviceWorker\.register/);
assert.match(bootstrap, /manifest\.webmanifest/);

const worker = fs.readFileSync(path.join(web, 'service-worker.js'), 'utf8');
assert.match(worker, /__BUILD_ID__/);
assert.match(worker, /SKIP_WAITING/);
assert.match(worker, /pwa-theme\.css/);
assert.match(worker, /request\.mode === 'navigate'/);

const autoHtml = fs.readFileSync(path.join(web, 'auto/index.html'), 'utf8');
assert.ok(
    autoHtml.indexOf('awash_browser_client.js')
        < autoHtml.indexOf('auto_wash2.js'),
    'the browser AWASH client must load before the automatic-wash UI'
);
const autoWash = fs.readFileSync(
    path.join(web, 'shared/auto_wash2.js'), 'utf8'
);
assert.match(autoWash, /AWashBrowserClient\.supported\(\)/);
assert.match(autoWash, /AWashBrowserClient\.search/);
assert.match(autoWash, /api\/awash\/search/,
    'the desktop Node API path must remain available');
const browserClient = fs.readFileSync(
    path.join(web, 'shared/awash_browser_client.js'), 'utf8'
);
assert.match(browserClient, /pwa-test/);
const browserWorker = fs.readFileSync(
    path.join(root, 'awash/browser/worker_entry.js'), 'utf8'
);
assert.match(browserWorker, /options\.parallelPity = false/);
const browserShim = fs.readFileSync(
    path.join(root, 'awash/browser/node_shims.js'), 'utf8'
);
assert.match(browserShim, /awash-browser-checkpoint-worker\.js/);
assert.match(browserShim, /this\.handlers\.message\.forEach\(handler => handler\(message\)\)/);
assert.doesNotMatch(
    fs.readFileSync(path.join(root, 'awash/seed_checkpoint_quality.js'), 'utf8'),
    /__AWASH_CHECKPOINT_WORKER_FACTORY__/,
    'checkpoint workers must use the isolated browser Worker adapter'
);
assert.ok(fs.existsSync(
    path.join(root, 'awash/browser/checkpoint_worker_entry.js')
));

const workflow = fs.readFileSync(
    path.join(root, '.github/workflows/deploy-pages.yml'), 'utf8'
);
assert.match(workflow, /actions\/deploy-pages@v4/);
assert.match(workflow, /assets\/iosGuanxing\.png/);
assert.match(workflow, /node dev\/build_awash_browser\.mjs/);
assert.match(workflow, /awash\/\*\*/);
assert.match(workflow, /GITHUB_SHA/);
assert.doesNotMatch(workflow, /codex\/release-v3\.1\.0/,
    'the private test branch must not attempt a Pages deployment');

const packageJson = JSON.parse(fs.readFileSync(
    path.join(root, 'package.json'), 'utf8'
));
assert.equal(packageJson.scripts['serve:pwa'], 'node dev/serve_pwa.mjs');

console.log('PWA manifest, bootstrap, cache and deployment tests passed');
