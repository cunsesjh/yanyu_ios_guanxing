import path from 'node:path';
import process from 'node:process';
import {build} from 'esbuild';

const root = path.resolve(import.meta.dirname, '..');
const output = path.resolve(
    process.argv[2] || path.join(root, 'web/shared/awash-browser-worker.js')
);
const checkpointOutput = path.join(
    path.dirname(output), 'awash-browser-checkpoint-worker.js'
);
const browser = path.join(root, 'awash/browser');
const aliases = new Map([
    [path.join(root, 'awash/context.js'), path.join(browser, 'context.js')],
    [path.join(root, 'awash/initial_route_search.js'),
        path.join(browser, 'initial_route_search.js')],
    [path.join(root, 'awash/dev/unified_runner.js'),
        path.join(browser, 'node_shims.js')],
    [path.join(root, 'dev/fixed_chain_fixtures.js'),
        path.join(browser, 'fixed_chain_fixtures.js')],
]);
const shims = path.join(browser, 'node_shims.js');

const common = {
    bundle: true,
    platform: 'browser',
    format: 'iife',
    target: ['chrome100', 'safari15.4'],
    define: {
        // Some desktop-only worker paths are initialized at module load time
        // even though browser mode disables those worker_threads branches.
        // Give the browser bundle a harmless dirname without changing Node.
        __dirname: JSON.stringify(''),
    },
    minify: false,
    sourcemap: false,
    logLevel: 'info',
    plugins: [{
        name: 'awash-browser-runtime',
        setup(buildApi) {
            buildApi.onResolve({filter: /.*/}, args => {
                if (['crypto', 'fs', 'os', 'path', 'worker_threads'].includes(args.path)) {
                    return {
                        path: `${shims}?export=${args.path}`,
                        namespace: 'awash-shim',
                    };
                }
                if (!args.path.startsWith('.')) return null;
                const resolved = path.resolve(args.resolveDir, args.path);
                const withJs = path.extname(resolved) ? resolved : `${resolved}.js`;
                const alias = aliases.get(withJs);
                return alias ? {path: alias} : null;
            });
            buildApi.onLoad({filter: /.*/, namespace: 'awash-shim'}, args => {
                const name = new URL(args.path, 'file:///').searchParams.get('export');
                const field = name === 'worker_threads' ? 'workerThreads' : name;
                return {
                    contents: `module.exports = require(${JSON.stringify(shims)}).${field};`,
                    loader: 'js',
                    resolveDir: root,
                };
            });
        },
    }],
};

await build(Object.assign({}, common, {
    entryPoints: [path.join(browser, 'worker_entry.js')],
    outfile: output,
}));
await build(Object.assign({}, common, {
    entryPoints: [path.join(browser, 'checkpoint_worker_entry.js')],
    outfile: checkpointOutput,
}));
