/* Build replayable routes to different first-pity draws. */
(function (root) {
    'use strict';
    const BEAM_WIDTH = 96;
    const WASH_CHECKS = 260000;
    const STARTS_PER_SLOT = 10;

    function nextLayer(children) {
        const byLocks = new Map();
        for (const child of children.values()) {
            const list = byLocks.get(child.singleLocks) || [];
            list.push(child);
            byLocks.set(child.singleLocks, list);
        }
        const buckets = [...byLocks].sort(([a], [b]) => a - b).map(([, list]) =>
            list.sort((a, b) => b.state.talLucky - a.state.talLucky || a.cost - b.cost));
        const result = [];
        // Keep cheap, infrequent locks as well as paths that hold a single
        // slot more often. Compare the actual states within each count.
        if (buckets.length > BEAM_WIDTH) {
            for (let i = 0; i < BEAM_WIDTH; i++)
                result.push(buckets[Math.floor(i * (buckets.length - 1) / (BEAM_WIDTH - 1))][0]);
            return result;
        }
        for (let rank = 0; result.length < BEAM_WIDTH; rank++) {
            const size = result.length;
            for (const list of buckets) {
                if (list[rank]) result.push(list[rank]);
                if (result.length === BEAM_WIDTH) break;
            }
            if (result.length === size) break;
        }
        return result;
    }

    function heldGoals(ctx, field) {
        const ids = new Set(ctx.targetIds.filter(id => field.includes(id)));
        for (const group of ctx.compatibleGroups || []) {
            const held = group.find(id => field.includes(id));
            if (held != null) ids.add(held);
        }
        return [...ids];
    }

    function coverage(ctx, state) {
        const pool = ctx.engine.at(state.zizhi);
        const allowed = pool.allowedForState(state, state.zizhi);
        const field = state.talents.slice();
        const held = heldGoals(ctx, field).length;
        let seed = state.luckSeed, draws = 0;
        for (let i = 0; i < 32 && draws < 8; i++) {
            let id;
            [id, seed] = pool.draw(seed, true);
            if (!allowed.has(id) || field.includes(id)) continue;
            draws++;
            field.push(id);
        }
        return {held, reach:heldGoals(ctx, field).length};
    }

    function pickStarts(ctx, landings) {
        const ranked = [...landings.values()].map(node => ({...node, ...coverage(ctx, node.state)}));
        const cheap = ranked.slice().sort((a, b) => a.cost - b.cost);
        ranked.sort((a, b) => b.reach - a.reach || b.held - a.held || a.cost - b.cost);
        const seeds = new Set();
        const starts = [];
        for (const node of [...cheap.slice(0, 2), ...ranked]) {
            if (seeds.has(node.state.luckSeed)) continue;
            seeds.add(node.state.luckSeed);
            starts.push({state:node.state, cost:node.cost, trace:node.trace,
                held:heldGoals(ctx, node.state.talents)});
            if (starts.length === STARTS_PER_SLOT) break;
        }
        return starts;
    }

    function* collect(ctx, cap, progress) {
        const {engine, startState, targetIds, compatibleGroups = [], options} = ctx;
        if (ctx.dlcMode || startState.luckSeed != null || options.maxZi < 153 ||
            targetIds.length + compatibleGroups.length < 3 ||
            ![...targetIds, ...compatibleGroups.flat()].every(id => engine.quality(id) === 4)) return [];
        const {actionOpen, actionWash, traceAppend} = root.PersonalWashRoutes;
        const keyOf = root.WashSourceEngine.stateKey;
        const starts = [];
        let initial = {state:startState, cost:0, trace:null, singleLocks:0};
        while (initial.state.zizhi <= options.maxZi) {
            const {zizhi} = initial.state;
            const rules = engine.at(zizhi);
            if (zizhi >= 153 && rules.pity > 0 && cap >= rules.eat) {
                let work = 0, layer = [initial];
                const landings = new Map();
                progress({construction:true, message:'正在试探 ' + (zizhi - 150) + ' 槽的保底前短锁起点。'});
                while (layer.length && work < WASH_CHECKS) {
                    const children = new Map();
                    for (const node of layer) {
                        const locks = [[], ...node.state.talents
                            .filter(id => engine.quality(id) < 4).map(id => [id])];
                        for (const keep of locks) {
                            if (work >= WASH_CHECKS) break;
                            const cost = node.cost + rules.eat + keep.length;
                            if (cost > cap) continue;
                            const result = actionWash(engine, node.state, keep, 'pity-short-lock');
                            work++;
                            const child = {state:result.state, cost:node.cost + result.action.cost,
                                trace:traceAppend(node.trace, result.action), singleLocks:node.singleLocks + keep.length};
                            const bank = child.state.luckSeed == null ? children : landings;
                            const key = keyOf(child.state);
                            if ((bank.get(key)?.cost ?? Infinity) > child.cost) bank.set(key, child);
                            if (work % 512 === 0) yield;
                        }
                        if (work >= WASH_CHECKS) break;
                    }
                    layer = nextLayer(children);
                }
                starts.push(...pickStarts(ctx, landings));
                yield;
            }
            if (zizhi >= options.maxZi) break;
            const opened = actionOpen(engine, initial.state);
            initial = {...initial, state:opened.state, trace:traceAppend(initial.trace, opened.action)};
        }
        return starts;
    }

    root.PersonalWashPity = Object.freeze({collect});
})(self);
