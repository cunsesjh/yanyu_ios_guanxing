import {execFile} from 'node:child_process';
import {createReadStream} from 'node:fs';
import {cp, mkdir, mkdtemp, readFile, rm, stat, writeFile} from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import {promisify} from 'node:util';

const execFileAsync = promisify(execFile);
const root = path.resolve(import.meta.dirname, '..');
const stage = await mkdtemp(path.join(os.tmpdir(), 'ios-guanxing-pwa-'));
const port = Math.max(1, Number(process.argv[2]) || 4173);

await cp(path.join(root, 'web'), stage, {recursive: true});
await cp(path.join(root, 'awash'), path.join(stage, 'awash'), {recursive: true});
await mkdir(path.join(stage, 'assets'), {recursive: true});
await cp(
    path.join(root, 'assets/iosGuanxing.png'),
    path.join(stage, 'assets/iosGuanxing.png')
);
await execFileAsync(process.execPath, [
    path.join(root, 'dev/build_awash_browser.mjs'),
    path.join(stage, 'shared/awash-browser-worker.js'),
]);
const serviceWorker = path.join(stage, 'service-worker.js');
await writeFile(
    serviceWorker,
    (await readFile(serviceWorker, 'utf8'))
        .replaceAll('__BUILD_ID__', `local-${Date.now()}`)
);

const mimeTypes = {
    '.css': 'text/css; charset=utf-8',
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.png': 'image/png',
    '.wasm': 'application/wasm',
    '.webmanifest': 'application/manifest+json; charset=utf-8',
};

const server = http.createServer(async (request, response) => {
    try {
        const url = new URL(request.url || '/', `http://${request.headers.host}`);
        let relative = decodeURIComponent(url.pathname).replace(/^\/+/, '');
        if (!relative || relative.endsWith('/')) relative += 'index.html';
        const file = path.resolve(stage, relative);
        if (file !== stage && !file.startsWith(`${stage}${path.sep}`)) {
            response.writeHead(403).end('Forbidden');
            return;
        }
        const info = await stat(file);
        if (!info.isFile()) throw new Error('Not a file');
        response.writeHead(200, {
            'Content-Type': mimeTypes[path.extname(file)]
                || 'application/octet-stream',
            'Cache-Control': 'no-store',
        });
        createReadStream(file).pipe(response);
    } catch (error) {
        response.writeHead(404, {'Content-Type': 'text/plain; charset=utf-8'});
        response.end('Not Found');
    }
});

async function close() {
    await new Promise(resolve => server.close(resolve));
    await rm(stage, {recursive: true});
}

server.listen(port, '127.0.0.1', () => {
    console.log(`PWA 测试首页：http://127.0.0.1:${port}/?pwa-test=1`);
    console.log(`自动洗脉：http://127.0.0.1:${port}/auto/?pwa-test=1`);
});
process.once('SIGINT', () => close().then(() => process.exit(0)));
process.once('SIGTERM', () => close().then(() => process.exit(0)));
