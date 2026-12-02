/* Keep independent three-slot paths that temporarily drop or carry a purple. */
(function (root) {
    'use strict';
    const SOURCES = 256;
    const OPENINGS = 144;
    const PICKS_PER_GROUP = 4;
    const FREE_CHECKS = 6;
    const MAX_CHECKS = 900000;
    const WORK_PER_LAYER = 700000;
    const ANCHOR_WINDOW = 24;

    function create(ctx, observeOpening) {
        const {engine, options, startState, targetIds, compatibleGroups = []} = ctx;
        const wanted = new Set([...targetIds, ...compatibleGroups.flat()]);
        if (startState.zizhi > 153 || options.maxZi !== 154 || targetIds.length + compatibleGroups.length < 3 ||
            ![...wanted].every(id => engine.quality(id) === 4)) return null;

        const {actionWash, actionOpen, actionReplace, traceAppend, routeFromNode} = root.PersonalWashRoutes;
        const {goal, missing, exchangeLocks} = root.PersonalWashSearch;
        const keyOf = root.WashSourceEngine.stateKey;
        const bySeed = new Map(), entrances = new Map();
        const band = Math.max(1, Math.ceil(options.maxTotalPills / 10));
        let ceiling = options.maxTotalPills, checks = 0;
        const push = (node, next) => ({state:next.state, cost:node.cost + next.action.cost,
            trace:traceAppend(node.trace, next.action)});
        const quality = id => engine.quality(id);
        const forecastCache = new Map();

        function forecast(state) {
            if (state.luckSeed == null) return 10;
            const held = state.talents.filter(id => wanted.has(id)).sort((a,b) => a-b);
            const key = [state.luckSeed, ...held].join('/');
            if (forecastCache.has(key)) return forecastCache.get(key);
            const draws = [];
            const allowed = engine.allowedForState(state, 154);
            let seed = state.luckSeed;
            for (let i = 0; i < 128 && draws.length < 10; i++) {
                let id;
                [id, seed] = engine.draw(seed, true);
                if (allowed.has(id)) draws.push(id);
            }
            const distance = group => group.some(id => held.includes(id)) ? 0 :
                (draws.findIndex(id => group.includes(id)) + 1 || draws.length + 2);
            const score = targetIds.reduce((sum,id) => sum + distance([id]), 0) +
                compatibleGroups.reduce((sum,group) => sum + distance(group), 0);
            forecastCache.set(key, score);
            return score;
        }

        function remember(node, _held, event, support) {
            const {state, cost} = node;
            if (state.zizhi !== 153 || state.luckSeed == null || cost > ceiling ||
                (event !== 'first-exchange' && event !== 'pity')) return;
            const purples = state.talents.filter(id => quality(id) === 4);
            const key = [event, state.luckSeed, ...purples].join('/');
            if ((bySeed.get(key)?.cost ?? Infinity) > cost)
                bySeed.set(key,{...node,event,support,purples});
        }

        function takeGroups(items, group, rank, limit) {
            const seen = new Map();
            for (const item of items) {
                const key = group(item), list = seen.get(key) || [];
                list.push(item);
                seen.set(key,list);
            }
            const groups = [...seen.values()];
            for (const list of groups) list.sort(rank);
            groups.sort((a,b) => rank(a[0],b[0]));
            const picked = [];
            for (let offset = 0; offset < PICKS_PER_GROUP && picked.length < limit; offset++) {
                for (const list of groups) {
                    if (list[offset]) picked.push(list[offset]);
                    if (picked.length === limit) break;
                }
            }
            return picked;
        }

        function saveOpening(node, carried) {
            const {state, cost} = node;
            const held = state.talents.filter(id => wanted.has(id));
            const purples = state.talents.filter(id => quality(id) === 4);
            if (!purples.length && !carried.length) return;
            const group = [held.join(','), purples.join(','), Math.floor(cost/band), Number(!!carried.length)].join('/');
            const key = keyOf(state);
            const list = entrances.get(group) || [];
            if (list.some(point => point.key === key && point.cost <= cost)) return;
            const score = cost + 42*forecast(state) + 110*missing(ctx,state);
            list.push({...node,carried,held,purples,score,key});
            list.sort((a,b) => a.score-b.score);
            if (list.length > PICKS_PER_GROUP) list.pop();
            entrances.set(group,list);
        }

        const mode = 'delayed-open';
        function* withConflicts(node, recent, held, inspect, lookbackLimit) {
            if (held.length >= 2) return;
            for (const carrier of node.state.talents.filter(id => !held.includes(id) && quality(id) === 4)) {
                const type = engine.talentType(carrier);
                let anchors = 0;
                for (const before of recent.slice().reverse()) {
                    for (const id of before.state.talents) {
                        if (held.includes(id) || quality(id) === 4 || engine.talentType(id) !== type) continue;
                        if (++anchors > lookbackLimit) break;
                        const pinned = [...held,id];
                        let pivot = before;
                        for (let i = 0; i < ANCHOR_WINDOW && checks < MAX_CHECKS; i++) {
                            if (pivot.cost + engine.at(153).eat + 2*pinned.length - 1 > ceiling) break;
                            pivot = push(pivot,actionWash(engine,pivot.state,pinned,mode));
                            if (++checks % 128 === 0) yield;
                            const pos = pivot.state.talents.indexOf(carrier);
                            if (engine.replaceablePositions(pivot.state,pinned).includes(pos)) {
                                yield* inspect(pivot,pinned,carrier);
                                break;
                            }
                            if (pivot.state.bornRC >= node.state.bornRC + 2 * ANCHOR_WINDOW) break;
                        }
                    }
                    if (anchors >= lookbackLimit) break;
                }
            }
        }

        function* firstExchanges(initial) {
            if (initial.state.luckSeed != null) return;
            const recent = [];
            const rules = engine.at(153);
            function* tryPadding(start, held, carrier) {
                const locks = [...held,carrier];
                const price = rules.eat + 2*locks.length - 1;
                const pads = Math.min(100,Math.ceil(3*Math.sqrt((ceiling-start.cost)/price)));
                let node = start;
                for (let i = 0; i <= pads && node.state.luckSeed == null && checks < MAX_CHECKS; i++) {
                    const pos = node.state.talents.indexOf(carrier);
                    const next = push(node,actionReplace(engine,node.state,pos,mode,held));
                    remember(next,held,'first-exchange',next.trace.action.addedId);
                    if (++checks % 128 === 0) yield;
                    if (node.cost + price > ceiling || i === pads) break;
                    node = push(node,actionWash(engine,node.state,locks,mode));
                }
            }
            for (let node = initial; node.state.luckSeed == null && node.cost + rules.eat <= ceiling;) {
                recent.push(node);
                if (recent.length > ANCHOR_WINDOW) recent.shift();
                node = push(node,actionWash(engine,node.state,[],mode));
                if (++checks % 128 === 0) yield;
                if (node.state.talents.some(id => quality(id) === 4))
                    yield* withConflicts(node,recent,[],tryPadding,2*ANCHOR_WINDOW);
                remember(node,[],'pity');
            }
        }

        function* advance(source, held, accept) {
            const price = engine.at(153).eat + Math.max(0, 2*held.length - 1);
            const recent = [];
            function* tryLateConflict(node, pins, carrier) {
                saveOpening(node,pins);
                const pos = node.state.talents.indexOf(carrier);
                for (let i = 0; i < FREE_CHECKS && checks < MAX_CHECKS; i++) {
                    const position = i === 0 ? pos : node.state.talents.indexOf(carrier);
                    if (!engine.replaceablePositions(node.state,pins).includes(position)) break;
                    node = push(node,actionReplace(engine,node.state,position,mode,pins));
                    saveOpening(node,held);
                    if (++checks % 128 === 0) yield;
                    carrier = node.trace.action.addedId;
                }
            }
            for (let node = source; node.cost <= ceiling && checks < MAX_CHECKS;) {
                const targets = goal(ctx,node.state);
                if (targets) {
                    const route = routeFromNode({...ctx,targetIds:targets},node);
                    route.strategyLabel = '三槽低丹推进';
                    accept(route);
                    ceiling = node.cost - 1;
                    return;
                }
                const fresh = node.state.talents.some(id => !held.includes(id) && quality(id) === 4);
                if (node === source || fresh) {
                    if (fresh) observeOpening?.(node,recent,held);
                    saveOpening(node,held);
                    const visited = new Set([keyOf(node.state)]), queue = [node];
                    let used = 0;
                    for (const current of queue) {
                        const {state} = current;
                        for (const pos of engine.replaceablePositions(state,state.talents)) {
                            if (used >= FREE_CHECKS || checks >= MAX_CHECKS) break;
                            if (held.includes(state.talents[pos])) continue;
                            const next = push(current,actionReplace(engine,state,pos,mode,exchangeLocks(engine,state,pos,held)));
                            checks++;
                            used++;
                            const key = keyOf(next.state);
                            if (visited.has(key)) continue;
                            visited.add(key);
                            queue.push(next);
                            saveOpening(next,held);
                        }
                    }
                    if (fresh && source.state.luckSeed != null)
                        yield* withConflicts(node,recent,held,tryLateConflict,4);
                }
                if (node.cost + price > ceiling || checks >= MAX_CHECKS) break;
                recent.push(node);
                if (recent.length > ANCHOR_WINDOW) recent.shift();
                node = push(node,actionWash(engine,node.state,held,mode));
                if (++checks % 128 === 0) yield;
            }
        }

        function* search(incumbent, accept, progress) {
            ceiling = Math.min(ceiling,(incumbent?.totalPills ?? Infinity)-1);
            if (ceiling < 1) return;
            let initial = {state:startState,cost:0,trace:null};
            while (initial.state.zizhi < 153) initial = push(initial, actionOpen(engine,initial.state));
            yield* firstExchanges(initial);
            const candidates = [...bySeed.values()].filter(node => node.cost <= ceiling);
            for (const node of candidates) node.score = node.cost + 42*forecast(node.state);
            const sources = [initial,...takeGroups(candidates,node => [node.event,
                node.purples.join(','),Math.floor(node.cost/band)].join('/'),(a,b) => a.score-b.score,SOURCES)];
            const report = message => progress({tactical:true,message});
            for (const [index,node] of sources.entries()) {
                if (checks >= MAX_CHECKS) break;
                if (index % 16 === 0) report('试算延后开槽 · '+(index+1)+' / '+sources.length+' 个三槽起点');
                yield* advance(node,[],accept);
                for (const id of node.state.talents.filter(id => quality(id) === 4)) yield* advance(node,[id],accept);
                yield;
            }

            const used = new Set();
            const openings = takeGroups([...entrances.values()].flat().filter(node => node.cost <= ceiling),
                node => [node.held.join(','),Math.floor(node.cost/band),Number(!!node.carried.length),
                    node.purples.filter(id => !wanted.has(id)).join(',')].join('/'),
                (a,b) => a.score-b.score,OPENINGS);
            const starts = [];
            for (const node of openings) {
                const opened = push(node,actionOpen(engine,node.state));
                const support = node.purples.find(id => !wanted.has(id));
                const withSupport = support == null ? node.held : [...node.held,support];
                for (const held of [node.held, withSupport, node.carried]) {
                    if (held.length >= 4) continue;
                    const key = node.key + '/' + held.join(',');
                    if (used.has(key)) continue;
                    used.add(key);
                    starts.push({...opened,held});
                }
            }
            if (!starts.length) return;
            const runner = root.PersonalWashConflictWindows.iterate(ctx,ceiling,false,route => {
                route.strategyLabel = '三槽低丹推进与延迟开槽';
                accept(route);
            },info => report('延后开槽续洗 · 第 '+info.layer+' / '+info.layers+' 层 · '+starts.length+' 个起点'),
            {starts, workPerLayer:WORK_PER_LAYER, carryPurple:true});
            yield* runner;
        }

        function boundaries() { return [...bySeed.values()]; }
        return {remember, search, boundaries};
    }

    root.PersonalWashDelayedOpen = Object.freeze({create});
})(self);
