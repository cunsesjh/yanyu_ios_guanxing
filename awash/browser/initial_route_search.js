'use strict';

const {normalizeRoleStats} = require('../role_stats');

let initialized = null;

function toWasmState(raw) {
    raw = normalizeRoleStats(raw, globalThis);
    return {
        mode: 'seed',
        zizhi: Number(raw.zizhi) || 153,
        sex: Number(raw.sex) || 1,
        vip: Number(raw.vip) || 1,
        seed: Number(raw.seed) || 0,
        luck_seed: raw.luck_seed_inited ? Number(raw.luck_seed) || 0 : 0,
        luck_seed_inited: !!raw.luck_seed_inited,
        role_id: Number(raw.role_id) || 0,
        salt: Number(raw.salt) || 0,
        born_rc: Number(raw.born_talent_rc) || 0,
        has_born_talent: true,
        rng_variant: '73324',
        talents: (raw.talents || []).map(item => ({
            id: Number(item && item.id != null ? item.id : item),
            locked: !!(item && item.locked),
        })).filter(item => item.id > 0),
        tal_lucky: Number(raw.tal_lucky) || 0,
        total_wash: Number(raw.total_wash) || 0,
        total_talent_bars: Number(raw.total_talent_bars) || 0,
        total_pills: Number(raw.total_pills) || 0,
        bag_pills: Number(raw.bag_pills) || 0,
        has_bag_pills: !!raw.has_bag_pills,
        gold_count: Number(raw.gold_count) || 0,
        pity_count: Number(raw.pity_count) || 0,
        quality_counts: raw.quality_counts
            || {1: 0, 2: 0, 3: 0, 4: 0},
        last_purple_total_pills: raw.last_purple_total_pills,
        exchange_count: Number(raw.exchange_count) || 0,
        str_gift: Number(raw.str_gift) || 0,
        con_gift: Number(raw.con_gift) || 0,
        dex_gift: Number(raw.dex_gift) || 0,
        int_gift: Number(raw.int_gift) || 0,
        role_level: Number(raw.role_level) || 90,
        role_stats: raw.role_stats
            || {str_val: 0, dex: 0, con: 0, int_val: 0},
        global_vars: raw.global_vars || {},
    };
}

function resolveTargets(value) {
    const rows = Array.isArray(value) ? value : String(value || '')
        .split(',').map(item => item.trim()).filter(Boolean);
    return rows.map(item => {
        const numeric = Number(item);
        if (Number.isInteger(numeric) && globalThis.TALENT_DATA[numeric]) {
            return numeric;
        }
        const found = Object.values(globalThis.TALENT_DATA)
            .find(talent => talent && talent.name === String(item));
        if (!found) throw new Error(`未知目标脉：${item}`);
        return Number(found.id);
    });
}

async function getInitialRouteContext() {
    if (!initialized) {
        initialized = Promise.resolve(globalThis.initWasm()).then(ok => {
            if (!ok || !globalThis.wasmInitEngine(
                globalThis.TALENT_DATA, globalThis.ZZ_DATA
            )) {
                throw new Error('AWASH 浏览器初始路线引擎初始化失败');
            }
            return globalThis;
        }).catch(error => {
            initialized = null;
            throw error;
        });
    }
    return initialized;
}

async function searchInitialRoute(raw, targetText, options) {
    const opts = options || {};
    const context = await getInitialRouteContext();
    if (!context.wasmSetState(toWasmState(raw))) {
        throw new Error('AWASH 浏览器初始路线状态写入失败');
    }
    const targets = resolveTargets(targetText);
    const result = context.wasmSearchWashRoutes({
        desired_ids: targets,
        max_pad: Number(opts.maxPad) || 0,
        horizon: Number(opts.horizon) || 2000,
        top_n: Number(opts.topN) || 6,
        allow_open_slot: true,
        allow_pity: true,
    });
    return {context, result, targets};
}

module.exports = {
    getInitialRouteContext,
    toWasmState,
    searchInitialRoute,
};
