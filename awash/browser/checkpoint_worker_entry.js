'use strict';

globalThis.__AWASH_BROWSER_RUNTIME__ = true;

importScripts(
    './sequence_rules.js',
    './data.js',
    './born_talent_data.js',
    './battle_talent_data.js',
    './life_hedao_data.js',
    './extra_attr_data.js',
    './equip_data.js',
    './kongfu_data.js',
    '../role/role.js',
    './wash_role_context.js',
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

require('../seed_checkpoint_quality');

self.onmessage = async event => {
    const message = event.data || {};
    try {
        if (typeof globalThis.__awashRunCheckpoint !== 'function') {
            throw new Error('浏览器检查点执行器尚未初始化');
        }
        const result = await globalThis.__awashRunCheckpoint(
            message.data || {}
        );
        self.postMessage({id: message.id, result});
    } catch (error) {
        self.postMessage({
            id: message.id,
            result: {
                ok: false,
                status: 'worker-error',
                stopReason: 'checkpoint-worker-error',
                error: String(error && error.message || error),
            },
        });
    }
};
