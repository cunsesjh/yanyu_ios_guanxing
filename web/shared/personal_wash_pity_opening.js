/* Explore inexpensive first-pity seeds and test delayed openings from each. */
(function (root) {
    'use strict';
    const PITY_MARGIN = 96;
    const PITY_EXTRA_PILLS = 32;
    const PITY_CHECKS = 60000;
    const SEED_LIMIT = 24;
    const OPEN_CHECKS = 260000;
    const OPEN_LIMIT = 120;
    const OPEN_BANDS = 8;
    const SHORT_WASHES = 3;
    const REPLACE_CHECKS = 4;
    const SEARCH_CHECKS = 520000;
    const MODE = 'pity-cost-opening';

    function* collect(ctx, ceiling, progress) {
        const {engine, startState} = ctx;
        const {actionWash, traceAppend} = root.PersonalWashRoutes;
        const keyOf = root.WashSourceEngine.stateKey;
        const three = engine.at(153);
        const wash = (node, held) => {
            const {state, action} = actionWash(engine, node.state, held, MODE);
            return {state, cost:node.cost + action.cost, trace:traceAppend(node.trace, action)};
        };

        let anchor = null;
        let plain = {state:startState, cost:0, trace:null};
        while (plain.state.luckSeed == null && plain.cost + three.eat <= ceiling) {
            if (plain.state.talLucky < three.pity - PITY_MARGIN) anchor = null;
            else anchor ??= plain;
            plain = wash(plain, []);
            yield;
        }
        if (plain.state.luckSeed == null || !anchor) return [];

        const pityCap = Math.min(ceiling, plain.cost + PITY_EXTRA_PILLS);
        const queue = new Map([[anchor.cost, [anchor]]]);
        const cheapest = new Map([[keyOf(anchor.state), anchor.cost]]);
        const seeds = new Map([[plain.state.luckSeed, plain]]);
        let checked = 0;
        progress({tactical:true,message:'试算三槽保底前的低丹短锁'});
        for (let cost = anchor.cost; cost < pityCap && checked < PITY_CHECKS; cost++) {
            for (const node of queue.get(cost) || []) {
                if (cheapest.get(keyOf(node.state)) < cost) continue;
                const supports = node.state.talents.filter(id => engine.quality(id) < 4);
                for (const held of [[], ...supports.map(id => [id])]) {
                    if (checked >= PITY_CHECKS || cost + three.eat + held.length > pityCap) break;
                    const child = wash(node, held);
                    if (++checked % 128 === 0) yield;
                    const key = keyOf(child.state);
                    if ((cheapest.get(key) ?? Infinity) <= child.cost) continue;
                    cheapest.set(key, child.cost);
                    const seed = child.state.luckSeed;
                    if (seed != null) {
                        if ((seeds.get(seed)?.cost ?? Infinity) > child.cost) seeds.set(seed, child);
                    } else {
                        const list = queue.get(child.cost) || [];
                        list.push(child);
                        queue.set(child.cost, list);
                    }
                }
            }
            queue.delete(cost);
        }

        return [...seeds.values()].sort((a,b) => a.cost - b.cost).slice(0, SEED_LIMIT);
    }

    function* search(ctx, incumbent, accept, progress, observeSeeds) {
        const {engine, startState, targetIds, compatibleGroups = [], options} = ctx;
        const wanted = new Set([...targetIds, ...compatibleGroups.flat()]);
        if (ctx.dlcMode || startState.zizhi !== 153 || options.maxZi !== 154 ||
            startState.luckSeed != null || targetIds.length + compatibleGroups.length < 3 ||
            ![...wanted].every(id => engine.quality(id) === 4)) return;
        const ceiling = Math.min(options.maxTotalPills, (incumbent?.totalPills ?? Infinity) - 1);
        const sources = yield* collect(ctx, ceiling, progress);
        if (!sources.length) return;
        observeSeeds?.(sources);
        const {actionWash, actionOpen, actionReplace, traceAppend} = root.PersonalWashRoutes;
        const {exchangeLocks, missing} = root.PersonalWashSearch;
        const three = engine.at(153), four = engine.at(154);
        const nodeAfter = (node, {state, action}) =>
            ({state, cost:node.cost + action.cost, trace:traceAppend(node.trace, action)});
        const wash = (node, held) => nodeAfter(node, actionWash(engine, node.state, held, MODE));

        const bands = Math.max(1, Math.ceil(ceiling / OPEN_BANDS));
        const openings = new Map();
        const supports = new Map();
        const types = new Map();
        const forecasts = new Map();
        const isPurple = id => engine.quality(id) === 4;
        function support(id) {
            if (!supports.has(id)) supports.set(id, four.hasOrdinaryPurpleSuccessor(id));
            return supports.get(id);
        }
        function distance(node, held) {
            const {state} = node;
            const key = [state.luckSeed, held.join(',')].join('/');
            if (forecasts.has(key)) return forecasts.get(key);
            const next = [];
            let seed = state.luckSeed;
            for (let i = 0; i < 32 && next.length < 8; i++) {
                let id;
                [id, seed] = four.draw(seed, true);
                if (!held.includes(id) && four.isAllowedAt(id, state.zizhi)) next.push(id);
            }
            const groups = [...targetIds.map(id => [id]), ...compatibleGroups];
            const sum = groups.reduce((total, ids) => {
                if (ids.some(id => held.includes(id))) return total;
                const i = next.findIndex(id => ids.includes(id));
                return total + (i < 0 ? next.length + 2 : i + 1);
            }, 0);
            forecasts.set(key, sum);
            return sum;
        }
        function save(node, origin) {
            const held = node.state.talents.filter(id => wanted.has(id));
            if (!held.length) return;
            const family = [origin, held.join(','), Math.floor(node.cost / bands)].join('/');
            const score = node.cost + 38 * distance(node, held) + 130 * missing(ctx, node.state);
            if ((openings.get(family)?.score ?? Infinity) > score)
                openings.set(family, {...node, held, score});
        }

        let work = 0;
        for (const [index, origin] of sources.entries()) {
            if (work >= OPEN_CHECKS) break;
            progress({tactical:true,message:'试算保底后延迟开槽 · '+(index+1)+' / '+sources.length});
            let node = origin;
            while (node.cost + three.eat <= ceiling && work < OPEN_CHECKS) {
                const candidates = node.state.talents.filter(id => support(id));
                if (candidates.length) {
                    const opened = nodeAfter(node, actionOpen(engine, node.state));
                    for (const anchorId of candidates) {
                        if (!types.has(anchorId)) types.set(anchorId, engine.talentType(anchorId));
                        const type = types.get(anchorId);
                        let pivot = opened;
                        for (let i = 0; i < SHORT_WASHES && pivot.cost + four.eat + 1 <= ceiling && work < OPEN_CHECKS; i++) {
                            pivot = wash(pivot, [anchorId]);
                            if (++work % 128 === 0) yield;
                            const carrier = pivot.state.talents.find(id => isPurple(id) && engine.talentType(id) === type);
                            if (carrier == null) continue;
                            const held = [anchorId, carrier];
                            let padding = pivot;
                            for (let j = 0; j < SHORT_WASHES + 1 && work < OPEN_CHECKS; j++) {
                                let result = padding;
                                for (let k = 0; k < REPLACE_CHECKS && work < OPEN_CHECKS; k++) {
                                    const active = result.state.talents.at(-1);
                                    const pos = k === 0 ? result.state.talents.indexOf(carrier) : result.state.talents.indexOf(active);
                                    const locks = exchangeLocks(engine, result.state, pos, [anchorId]);
                                    if (!engine.replaceablePositions(result.state, locks).includes(pos)) break;
                                    result = nodeAfter(result, actionReplace(engine, result.state, pos, MODE, locks));
                                    if (++work % 128 === 0) yield;
                                    save(result, origin.state.luckSeed);
                                }
                                if (padding.cost + four.eat + 3 > ceiling || j === SHORT_WASHES) break;
                                padding = wash(padding, held);
                                if (++work % 128 === 0) yield;
                            }
                            break;
                        }
                    }
                }
                node = wash(node, []);
                if (++work % 128 === 0) yield;
            }
        }

        const byLead = new Map();
        const ordered = [...openings.values()].sort((a,b) => a.score - b.score);
        for (const node of ordered) {
            const group = [node.held.join(','), Math.floor(node.cost / bands)].join('/');
            const list = byLead.get(group) || [];
            list.push(node);
            byLead.set(group, list);
        }
        const starts = [];
        for (let give = 0, added = true; added && starts.length < OPEN_LIMIT; give++) {
            added = false;
            for (const list of byLead.values()) {
                if (!list[give]) continue;
                starts.push(list[give]);
                added = true;
                if (starts.length === OPEN_LIMIT) break;
            }
        }
        if (!starts.length) return;
        const conflict = root.PersonalWashConflictWindows;
        yield* conflict.iterate(ctx,ceiling,false,route => {
            route.strategyLabel = '三槽低丹保底与延迟开槽';
            accept(route);
        },info => progress({tactical:true,message:'低丹开槽续洗 · 第 '+info.layer+' / '+info.layers+' 层'}),
        {starts, workPerLayer:SEARCH_CHECKS, carryPurple:true});
    }

    root.PersonalWashPityOpening = Object.freeze({search,collect});
})(self);
