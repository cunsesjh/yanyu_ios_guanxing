'use strict';

globalThis.__AWASH_BROWSER_RUNTIME__ = true;

// These files are intentionally loaded as classic worker scripts. Several of
// them expose their runtime through global variables, matching the desktop VM
// context without duplicating the large talent and embedded-WASM payloads in
// the generated bundle.
importScripts(
    './sequence_rules.js',
    './data.js',
    './wash_route_engine.js',
    './wash_source_engine.js',
    '../awash/sequence.js',
    '../awash/wash_search_core.js',
    '../awash/wash_fixed_chain.js',
    '../awash/infinite_seed_frontier.js',
    '../awash/initial_route_engine/data.js',
    '../awash/initial_route_engine/wasm_data.js',
    '../awash/initial_route_engine/core_glue.js'
);

const {solveJoint} = require('../solve');

self.onmessage = async event => {
    const message = event.data || {};
    if (message.type !== 'search') return;
    try {
        const request = message.request || {};
        const options = Object.assign({
            horizon: 2000,
            nMax: 100,
            fallbackNMax: 100,
            count: 30,
            pityQuality: true,
            seedQuality: true,
            concurrency: Math.min(2, Math.max(
                1, Number(navigator.hardwareConcurrency) || 2
            )),
            parallelPity: false,
        }, request.options || {});
        // The browser adapter runs checkpoint jobs inside this single Web
        // Worker. A larger pool would only interleave access to the shared
        // WASM state; it cannot add CPU parallelism and may corrupt a route.
        options.concurrency = 1;
        options.parallelPity = false;
        const result = await solveJoint(
            request.raw || {}, request.targets || [], options
        );
        self.postMessage({type: 'result', id: message.id, result});
    } catch (error) {
        self.postMessage({
            type: 'error',
            id: message.id,
            error: String(error && error.stack || error),
        });
    }
};
