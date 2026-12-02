/* Follow multiple real three-slot exchanges before trying a delayed opening. */
(function (root) {
    'use strict';
    const WORK_LIMIT = 850000;
    const PITY_LIMIT = 220000;
    const PITY_EXTRA = 32;
    const PITY_SEEDS = 28;
    const OPEN_PROBES = 180000;
    const OPEN_EVENTS = 12000;
    const TARGET_CHECKS = 480000;
    const TAIL_CHECKS = 360000;
    const TARGET_WINDOW = 24;
    const SHORT_PROBE = 3;
    const SOURCE_LIMIT = 64;
    const FOLLOW_LIMIT = 56;
    const OPEN_LIMIT = 112;
    const RETAINED = 4;
    const LAYERS = 4;
    const WINDOW = 20;
    const OPEN_WINDOW = 16;
    const CHASES_PER_EVENT = 8;
    const FREE_DEPTH = 5;
    const PAD_STEPS = 6;
    const MODE = 'three-slot-exchange-lanes';

    function createOpeningCollector({engine, startState, options}) {
        if (startState.zizhi !== 153 || options.maxZi !== 154) return null;
        const purple = id => engine.quality(id) === 4;
        const keyOf = root.WashSourceEngine.stateKey;
        const records = new Map();
        function observe(node, recent, held) {
            if (records.size >= OPEN_EVENTS || held.length > 1) return;
            for (const id of node.state.talents) {
                if (!purple(id) || held.includes(id)) continue;
                const type = engine.talentType(id);
                for (const [index, previous] of recent.slice(-OPEN_WINDOW).reverse().entries()) {
                    for (const anchor of previous.state.talents) {
                        if (purple(anchor) || engine.talentType(anchor) !== type) continue;
                        const locks = [...new Set([...held,anchor])];
                        const key = keyOf(previous.state) + '/' + locks.join(',') + '/' + id;
                        const existing = records.get(key);
                        if ((existing?.node.cost ?? Infinity) <= previous.cost) continue;
                        records.set(key, {node:previous, locks, id, index});
                    }
                }
            }
        }
        return {observe, records};
    }

    function* search(ctx, incumbent, accept, progress, inputSources, collectedOpenings, {protectTargets = false} = {}) {
        const {engine, startState, targetIds, compatibleGroups = [], options} = ctx;
        const wanted = new Set([...targetIds, ...compatibleGroups.flat()]);
        if (ctx.dlcMode || startState.zizhi !== 153 || options.maxZi !== 154 ||
            targetIds.length + compatibleGroups.length < 3 ||
            ![...wanted].every(id => engine.quality(id) === 4)) return;

        const {actionWash, actionOpen, actionReplace, traceAppend, routeFromNode} = root.PersonalWashRoutes;
        const {goal, exchangeLocks, missing} = root.PersonalWashSearch;
        const keyOf = root.WashSourceEngine.stateKey;
        const purple = id => engine.quality(id) === 4;
        const groups = [...targetIds.map(id => [id]), ...compatibleGroups];
        const three = engine.at(153), four = engine.at(154);
        const next = (node, {state, action}) =>
            ({state, cost:node.cost + action.cost, trace:traceAppend(node.trace, action)});
        const wash = (node, held) => next(node, actionWash(engine, node.state, held, MODE));
        const lockedCost = (state, count) => (state.zizhi === 153 ? three : four).eat + Math.max(0, 2 * count - 1);
        let ceiling = Math.min(options.maxTotalPills, (incumbent?.totalPills ?? Infinity) - 1);
        const band = Math.max(1,Math.ceil(options.maxTotalPills / 9));
        const forecasts = new Map();
        function future(state, held = []) {
            if (state.luckSeed == null) return groups.length * 5;
            const key = state.luckSeed + '/' + held.join(',');
            if (forecasts.has(key)) return forecasts.get(key);
            let seed = state.luckSeed;
            const draws = [];
            for (let i = 0; i < 45 && draws.length < 9; i++) {
                let id;
                [id,seed] = four.draw(seed,true);
                if (!held.includes(id) && four.isAllowedAt(id,154)) draws.push(id);
            }
            const score = groups.reduce((sum, ids) => {
                if (ids.some(id => held.includes(id))) return sum;
                const position = draws.findIndex(id => ids.includes(id));
                return sum + (position < 0 ? draws.length + 1 : position + 1);
            },0);
            forecasts.set(key,score);
            return score;
        }

        function rank(map, family, node, score) {
            const list = map.get(family) || [];
            if (list.length === RETAINED && list.at(-1).score < score) return;
            const key = keyOf(node.state);
            const existing = list.findIndex(item => item.key === key);
            if (existing >= 0 && list[existing].cost <= node.cost) return;
            if (existing >= 0) list.splice(existing,1);
            list.push({...node, score, key});
            list.sort((a,b) => a.score - b.score || a.cost - b.cost);
            if (list.length > RETAINED) list.pop();
            map.set(family,list);
        }
        function take(map, maximum, splitBands = false) {
            const lists = [...map.values()].sort((a,b) => a[0].score - b[0].score);
            const result = [], used = new Set();
            if (splitBands) {
                const byPhase = new Map();
                for (const list of lists) {
                    const phase = Math.floor(list[0].cost / band);
                    const bin = byPhase.get(phase) || new Map();
                    bin.set(list[0].key + '/' + bin.size,list);
                    byPhase.set(phase,bin);
                }
                const bins = [...byPhase.values()].map(bin=>take(bin,maximum));
                for (let i = 0; bins.some(bin=>bin[i]) && result.length < maximum; i++) {
                    for (const bin of bins) {
                        const node = bin[i];
                        if (!node) continue;
                        const key = node.key + '/' + (node.held || []).join(',');
                        if (used.has(key)) continue;
                        used.add(key);
                        result.push(node);
                        if (result.length === maximum) break;
                    }
                }
                return result;
            }
            for (let index = 0; index < RETAINED && result.length < maximum; index++) {
                for (const list of lists) {
                    const node = list[index];
                    if (!node) continue;
                    const key = node.key + '/' + (node.held || []).join(',');
                    if (used.has(key)) continue;
                    used.add(key);
                    result.push(node);
                    if (result.length === maximum) break;
                }
            }
            return result;
        }
        function* earlyPitySeeds() {
            if (startState.luckSeed != null) return [];
            const start = {state:startState,cost:0,trace:null};
            let main = start;
            let work = 0;
            while (main.state.luckSeed == null && main.cost + three.eat <= ceiling) {
                main = wash(main,[]);
                if (++work % 128 === 0) yield;
            }
            if (main.state.luckSeed == null) return [];
            const maxCost = Math.min(ceiling, main.cost + PITY_EXTRA);
            const estimate = node => node.cost + three.eat *
                (1 + Math.ceil(Math.max(0,three.pity-node.state.talLucky) / engine.slotCountFor(153)));
            const first = estimate(start);
            const queue = new Map([[first,[start]]]);
            const cheapest = new Map([[keyOf(start.state),0]]);
            const bySeed = new Map([[main.state.luckSeed,main]]);
            progress({tactical:true,message:'保留不同阶段的低丹短锁'});
            for (let score = first; score <= maxCost && work < PITY_LIMIT; score++) {
                for (const node of queue.get(score) || []) {
                    if (cheapest.get(keyOf(node.state)) < node.cost) continue;
                    const masks = [[], ...node.state.talents.filter(id=>!purple(id)).map(id=>[id])];
                    for (const held of masks) {
                        if (work >= PITY_LIMIT) break;
                        const child = wash(node,held);
                        if (++work % 128 === 0) yield;
                        const {state,cost} = child, key = keyOf(state);
                        if ((cheapest.get(key) ?? Infinity) <= cost) continue;
                        if (state.luckSeed != null) {
                            if (cost <= maxCost && (bySeed.get(state.luckSeed)?.cost ?? Infinity) > cost)
                                bySeed.set(state.luckSeed,child);
                            continue;
                        }
                        const predicted = estimate(child);
                        if (predicted > maxCost) continue;
                        const items = queue.get(predicted) || [];
                        items.push(child);
                        queue.set(predicted,items);
                        cheapest.set(key,cost);
                    }
                }
                queue.delete(score);
            }
            return [...bySeed.values()].sort((a,b)=>a.cost-b.cost).slice(0,PITY_SEEDS);
        }
        const starts = new Map(), openings = new Map(), nativeOpenings = new Map(), scanned = new Map();
        const exchangedTargets = new Map();
        const openedTargets = new Map();
        let captureTargets = false;
        for (const node of inputSources) {
            if (node.state.zizhi !== 153 || node.state.luckSeed == null || node.cost > ceiling) continue;
            const found = node.state.talents.filter(purple);
            const key = [node.event || 'pity',found.join(','),Math.floor(node.cost / band)].join('/');
            rank(starts,key,node,node.cost + 28 * future(node.state));
        }
        function checkComplete(node) {
            const targets = goal(ctx,node.state);
            if (!targets || node.cost > ceiling) return false;
            const route = routeFromNode({...ctx,targetIds:targets},node);
            route.strategyLabel = '三槽多次置换与晚开槽';
            accept(route);
            ceiling = node.cost - 1;
            return true;
        }
        function rankOpening(map, node) {
            const {state, cost} = node;
            const held = state.talents.filter(id => wanted.has(id));
            if (!held.length) return;
            const key = [held.join(','),Math.floor(cost / band)].join('/');
            rank(map,key,{...node,held},cost + 30 * future(state,held) + 145 * missing(ctx,state));
        }
        function rememberClosure(node, follow) {
            if (node.cost > ceiling || checkComplete(node)) return;
            const {state,cost} = node;
            const carrier = node.trace.action.addedId;
            if (state.zizhi === 153) {
                if (!follow) return;
                const kind = engine.talentType(node.trace.action.removedId);
                const key = [kind,carrier,Math.floor(cost / band)].join('/');
                rank(follow,key,node,cost + 28 * future(state));
                if (protectTargets && wanted.has(carrier)) {
                    const held = state.talents.filter(id=>wanted.has(id));
                    const signature = keyOf(state);
                    if ((exchangedTargets.get(signature)?.cost ?? Infinity) > cost)
                        exchangedTargets.set(signature,{...node,held});
                }
            } else {
                if (captureTargets && keepGoals(state).length) {
                    const key = keyOf(state);
                    if ((openedTargets.get(key)?.cost ?? Infinity) > cost) openedTargets.set(key,node);
                }
                rankOpening(openings,node);
            }
        }
        function rememberNatural(node, held, follow) {
            const {state,cost} = node;
            const targets = state.talents.filter(id=>wanted.has(id));
            if (!targets.some(id=>!held.includes(id)) || node.cost > ceiling || checkComplete(node)) return;
            const key = ['natural',targets.join(','),Math.floor(cost / band)].join('/');
            rank(follow,key,{...node,held:targets},cost + 28 * future(state,targets));
            if (groups.length - missing(ctx,state) >= 2)
                rankOpening(nativeOpenings,next(node,actionOpen(engine,state)));
        }
        function* probeTargetContinuations() {
            const budget = 180000;
            let checked = 0, passed = 0, openedCount = 0;
            const choices = [...exchangedTargets.values()].sort((a,b) =>
                b.held.length-a.held.length || a.cost-b.cost);
            for (let point of choices) {
                if (checked >= budget) break;
                const keep = point.held;
                passed++;
                while (point.cost <= ceiling && checked < budget) {
                    if (checkComplete(point)) break;
                    if (groups.length - missing(ctx,point.state) >= 2) {
                        const opened = next(point,actionOpen(engine,point.state));
                        openedCount++;
                        rankOpening(nativeOpenings,opened);
                        break;
                    }
                    if (keep.length >= 3) break;
                    if (point.cost+lockedCost(point.state,keep.length)>ceiling) break;
                    point=wash(point,keep);
                    if (++checked%128===0) yield;
                }
                yield;
            }
            progress({tactical:true,targetContinuationMetrics:{candidates:choices.length,passed,checked,openedCount},
                message:'已比较三槽置换出目标脉后的保留与开槽。'});
        }

        let work = 0, stageLimit = 0;
        function* exchange(node, pinned, carrier, follow) {
            const locks = [...pinned,carrier];
            for (let padding = 0; padding <= PAD_STEPS && work < stageLimit && node.cost <= ceiling; padding++) {
                const visited = new Set(), queue = [{node, carrier}];
                for (let count = 0; count < queue.length && count < FREE_DEPTH && work < stageLimit; count++) {
                    const current = queue[count], {state} = current.node;
                    const pos = state.talents.indexOf(current.carrier);
                    const held = exchangeLocks(engine,state,pos,pinned);
                    if (pos < 0 || !engine.replaceablePositions(state,held).includes(pos)) continue;
                    const replaced = next(current.node,actionReplace(engine,state,pos,MODE,held));
                    if (++work % 128 === 0) yield;
                    const key = keyOf(replaced.state);
                    if (visited.has(key)) continue;
                    visited.add(key);
                    rememberClosure(replaced,follow);
                    queue.push({node:replaced,carrier:replaced.trace.action.addedId});
                }
                if (locks.length >= engine.slotCountFor(node.state.zizhi) ||
                    node.cost + lockedCost(node.state,locks.length) > ceiling || work >= stageLimit) break;
                node = wash(node,locks);
                if (++work % 128 === 0) yield;
            }
        }
        function* chase(history, off, id, held, follow) {
            const type = engine.talentType(id);
            const start = Math.max(0, history.length - (off ? OPEN_WINDOW : WINDOW));
            let candidates = 0;
            for (let index = history.length - 1; index >= start && candidates < CHASES_PER_EVENT; index--) {
                const original = history[index];
                for (const anchor of original.state.talents) {
                    if (purple(anchor) || held.includes(anchor) || engine.talentType(anchor) !== type) continue;
                    if (++candidates > CHASES_PER_EVENT) break;
                    let node = off ? next(original,actionOpen(engine,original.state)) : original;
                    const locks = [...held,anchor];
                    if (locks.length >= engine.slotCountFor(node.state.zizhi)) continue;
                    for (let i = 0; i < OPEN_WINDOW && work < stageLimit; i++) {
                        if (node.cost + lockedCost(node.state,locks.length) > ceiling) break;
                        node = wash(node,locks);
                        if (++work % 128 === 0) yield;
                        const pos = node.state.talents.indexOf(id);
                        if (!engine.replaceablePositions(node.state,locks).includes(pos)) continue;
                        yield* exchange(node,locks,id,follow);
                        break;
                    }
                }
            }
        }

        function* testOpening({node, locks, id}) {
            let opened = next(node,actionOpen(engine,node.state));
            for (let i = 0; i < OPEN_WINDOW && work < stageLimit; i++) {
                if (opened.cost + lockedCost(opened.state,locks.length) > ceiling) break;
                opened = wash(opened,locks);
                if (++work % 128 === 0) yield;
                const pos = opened.state.talents.indexOf(id);
                if (!four.replaceablePositions(opened.state,locks).includes(pos)) continue;
                yield* exchange(opened,locks,id,null);
                break;
            }
        }

        function keepGoals(state) {
            const locks = new Set(targetIds.filter(id=>state.talents.includes(id)));
            for (const group of compatibleGroups) {
                if (group.some(id=>locks.has(id))) continue;
                const id = group.find(value=>state.talents.includes(value));
                if (id != null) locks.add(id);
            }
            return [...locks];
        }

        function* continueOpenedTargets() {
            if (!openedTargets.size) return;
            progress({tactical:true,message:'验证晚开换到目标后的短续洗'});
            const exits = new Map();
            let checked = 0;
            function ready(node) {
                const targets = goal(ctx,node.state);
                if (targets && node.cost <= ceiling) {
                    const route = routeFromNode({...ctx,targetIds:targets},node);
                    route.strategyLabel = '晚开换脉后的目标续洗';
                    accept(route);
                    ceiling = node.cost - 1;
                    return true;
                }
                const held = keepGoals(node.state);
                if (held.length < 2 || node.cost > ceiling) return false;
                const key = keyOf(node.state) + '/' + held.join(',');
                if ((exits.get(key)?.cost ?? Infinity) > node.cost) exits.set(key,{...node,held});
                return true;
            }
            function* quickExchange(node, anchor, pinned, carrier) {
                for (let i = 0; i < FREE_DEPTH && checked < TARGET_CHECKS; i++) {
                    const pos = node.state.talents.indexOf(carrier);
                    const mask = exchangeLocks(engine,node.state,pos,[...pinned,anchor]);
                    if (!four.replaceablePositions(node.state,mask).includes(pos)) break;
                    node = next(node,actionReplace(engine,node.state,pos,MODE,mask));
                    if (++checked % 128 === 0) yield;
                    ready(node);
                    if (node.cost > ceiling) break;
                    carrier = node.trace.action.addedId;
                }
            }
            const sources = [...openedTargets.values()].sort((a,b)=>a.cost-b.cost);
            for (let base of sources) {
                if (checked >= TARGET_CHECKS) break;
                if (base.cost > ceiling || ready(base)) continue;
                const keep = keepGoals(base.state);
                const recent = [];
                for (let i = 0; i < TARGET_WINDOW && checked < TARGET_CHECKS; i++) {
                    if (base.cost + lockedCost(base.state,keep.length) > ceiling) break;
                    recent.push(base);
                    if (recent.length > 4) recent.shift();
                    base = wash(base,keep);
                    if (++checked % 128 === 0) yield;
                    const hasSecond = ready(base);
                    if (base.cost > ceiling) break;
                    for (const id of base.state.talents) {
                        if (!purple(id) || keep.includes(id)) continue;
                        const type = engine.talentType(id);
                        for (const earlier of recent) {
                            for (const anchor of earlier.state.talents) {
                                if (purple(anchor) || engine.talentType(anchor) !== type) continue;
                                const held = [...keep,anchor];
                                let attempt = earlier;
                                for (let j = 0; j < SHORT_PROBE && checked < TARGET_CHECKS; j++) {
                                    if (attempt.cost + lockedCost(attempt.state,held.length) > ceiling) break;
                                    attempt = wash(attempt,held);
                                    if (++checked % 128 === 0) yield;
                                    const pos = attempt.state.talents.indexOf(id);
                                    if (!four.replaceablePositions(attempt.state,held).includes(pos)) continue;
                                    yield* quickExchange(attempt,anchor,keep,id);
                                    break;
                                }
                            }
                        }
                    }
                    if (hasSecond) break;
                }
            }
            let spent = 0;
            const tails = [...exits.values()].sort((a,b)=>b.held.length-a.held.length || a.cost-b.cost);
            for (let node of tails) {
                let held = node.held;
                while (held.length < 4 && node.cost + lockedCost(node.state,held.length) <= ceiling && spent < TAIL_CHECKS) {
                    node = wash(node,held);
                    if (++spent % 128 === 0) yield;
                    held = keepGoals(node.state);
                    if (!goal(ctx,node.state)) continue;
                    ready(node);
                    break;
                }
                if (spent >= TAIL_CHECKS) break;
            }
        }

        function* sweep(node, held, follow, limit) {
            const history = [];
            const marks = new Map();
            const lowLimit = Math.min(limit,work+Math.ceil((limit-work)*0.58));
            while (node.cost + lockedCost(node.state,held.length) <= ceiling && work < lowLimit) {
                const {state} = node;
                const gained = state.talents.filter(id => purple(id) && !held.includes(id));
                if (gained.length) {
                    if (protectTargets) rememberNatural(node,held,follow);
                    const key = Math.floor(node.cost / band);
                    const list = marks.get(key) || [];
                    list.push({node, gained, history:history.slice()});
                    marks.set(key,list);
                }
                history.push(node);
                if (history.length > WINDOW) history.shift();
                node = wash(node,held);
                if (++work % 128 === 0) yield;
            }
            if (protectTargets) rememberNatural(node,held,follow);
            const timeBands = [...marks.values()];
            for (let index = 0; work < limit; index++) {
                let found = false;
                for (const list of timeBands) {
                    if (!list[index] || work >= limit) continue;
                    const {node, gained, history} = list[index];
                    found = true;
                    for (const id of gained) {
                        const pos = node.state.talents.indexOf(id);
                        if (three.replaceablePositions(node.state,node.state.talents).includes(pos)) {
                            const locks = exchangeLocks(engine,node.state,pos,held);
                            yield* exchange(node,locks,id,follow);
                        }
                        yield* chase(history,false,id,held,follow);
                        yield* chase(history,true,id,held,null);
                    }
                }
                if (!found) break;
            }
        }

        if (collectedOpenings?.size) {
            captureTargets = !protectTargets;
            stageLimit = OPEN_PROBES;
            progress({tactical:true,message:'复核低槽天然紫脉附近的晚开槽'});
            const byTail = new Map();
            for (const plan of collectedOpenings.values()) {
                const costBand = Math.floor(plan.node.cost / band);
                const list = byTail.get(costBand) || [];
                list.push(plan);
                byTail.set(costBand,list);
            }
            for (const list of byTail.values())
                list.sort((a,b)=>a.node.cost-b.node.cost || a.index-b.index);
            const buckets = [...byTail.values()];
            for (let i = 0; work < stageLimit; i++) {
                let found = false;
                for (const list of buckets) {
                    if (!list[i] || work >= stageLimit) continue;
                    found = true;
                    yield* testOpening(list[i]);
                }
                if (!found) break;
            }
            captureTargets = false;
        }
        const baseWork = work;
        const cheap = yield* earlyPitySeeds();
        let layer = [{state:startState,cost:0,trace:null}, ...cheap, ...take(starts,SOURCE_LIMIT,protectTargets)];
        for (let depth = 0; depth < LAYERS && layer.length && ceiling >= 0; depth++) {
            const follow = new Map();
            const layerLimit = baseWork + Math.floor(WORK_LIMIT * (depth+1) / LAYERS);
            const perSource = Math.ceil((layerLimit-work) / layer.length);
            progress({tactical:true,message:'保留三槽换脉分支 · 第 '+(depth+1)+' / '+LAYERS+' 层'});
            for (const node of layer) {
                const sourceLimit = Math.min(layerLimit,work+perSource);
                const carry = node.state.talents.filter(purple).slice(0,2);
                const masks = [[],...carry.map(id=>[id])];
                const targetLocks = node.state.talents.filter(id=>wanted.has(id));
                if (protectTargets && targetLocks.length === 2) masks.splice(1,0,targetLocks);
                for (const [index, held] of masks.entries()) {
                    const key = keyOf(node.state) + '/' + held.join(',');
                    if ((scanned.get(key) ?? Infinity) <= node.cost) continue;
                    scanned.set(key,node.cost);
                    stageLimit = index === 0 && masks.length > 1 ? work + Math.ceil((sourceLimit-work)*0.8) : sourceLimit;
                    yield* sweep(node,held,follow,stageLimit);
                }
                yield;
            }
            layer = take(follow,FOLLOW_LIMIT,protectTargets);
        }
        const conflict = root.PersonalWashConflictWindows;
        if (protectTargets) yield* probeTargetContinuations();
        for (const [selected,checks,minimumExchangePads] of [
            [take(nativeOpenings,48,true),240000,24],
            [take(openings,OPEN_LIMIT,protectTargets),680000,0],
        ]) {
            if (!selected.length || ceiling < 0) continue;
            yield* conflict.iterate(ctx,ceiling,false,route => {
                route.strategyLabel = '三槽多次置换与晚开槽';
                accept(route);
                ceiling = route.totalPills - 1;
            },info=>progress({tactical:true,message:'晚开槽路线续洗 · 第 '+info.layer+' / '+info.layers+' 层'}),
            {starts:selected, workPerLayer:checks, carryPurple:true,minimumExchangePads});
        }
        yield* continueOpenedTargets();
    }

    root.PersonalWashThreeSlotLanes = Object.freeze({search, createOpeningCollector});
})(self);
