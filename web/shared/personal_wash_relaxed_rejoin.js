/* Replay the rest of the current route after finding a cheaper way to reach it. */
(function (root) {
    'use strict';

    const MAX_WINDOWS = 8;
    const MAX_SCAN_CHECKS = 220000;
    const MAX_REPLAY_CHECKS = 120000;
    const MAX_REPLAY_STARTS = 384;
    const OPEN_HOLD_CHECKS = 24;
    const RESUME_WASH_CHECKS = 512;
    const RELEASE_ADVANCE_CHECKS = 96;

    function naturalKey(state, zizhi = state.zizhi) {
        return [zizhi,state.bornSeed,state.bornRC].join('/');
    }

    function trajectory(ctx, route) {
        const reversed = [];
        for (let trace = root.PersonalWashRoutes.traceFor(route); trace; trace = trace.previous)
            reversed.push(trace);
        let cost = 0;
        return [{state:ctx.startState,cost,trace:null},...reversed.reverse().map(trace => {
            const {action} = trace;
            cost += action.cost;
            return {state:action.after,action,trace,cost};
        })];
    }

    function startingPoints(points) {
        const windows = [];
        const origins = new Set();
        let seenExchange = false;
        for (let i = 1; i < points.length;) {
            const {action} = points[i];
            if (action.kind === 'upgrade' || action.kind === 'openSlot' ||
                (action.kind === 'exchange' && !seenExchange)) {
                origins.add(i - 1);
                if (action.kind === 'exchange') {
                    origins.add(i);
                    seenExchange = true;
                }
            }
            if (action.kind !== 'wash') {
                i++;
                continue;
            }
            const start = i - 1;
            const keep = action.keepIds.join(',');
            do { i++; } while (points[i]?.action.kind === 'wash' && points[i].action.keepIds.join(',') === keep);
            windows.push({start,end:i - 1,weight:points[i - 1].cost - points[start].cost});
        }
        for (const {start,end} of windows.sort((a,b) => b.weight - a.weight).slice(0,MAX_WINDOWS)) {
            origins.add(start);
            if (end - start > 100) origins.add(Math.floor((start + end)/2));
        }
        return [...origins].sort((a,b) => a - b);
    }

    function* search(ctx, incumbent, accept, progress) {
        if (!incumbent || incumbent.totalPills <= 0) return;
        const points = trajectory(ctx,incumbent);
        if (points.length < 2) return;
        const {engine,options} = ctx;
        const {goal,exchangeLocks,missing,finishByExchange} = root.PersonalWashSearch;
        const {actionWash,actionOpen,actionReplace,traceAppend,routeFromNode} = root.PersonalWashRoutes;
        const keyOf = root.WashSourceEngine.stateKey;
        const wanted = new Set([...ctx.targetIds, ...(ctx.compatibleGroups || []).flat()]);
        let ceiling = incumbent.totalPills - 1;
        let best = incumbent;
        const diagnostics = {scans:0,matches:0,attempts:0,replayChecks:0,improvements:0};
        const report = () => progress({construction:true,rejoinMetrics:{...diagnostics},
            message:'正在试算更省丹的中间走法，并重新回放后半段。'});

        function push(node, next) {
            return {state:next.state,cost:node.cost+next.action.cost,
                trace:traceAppend(node.trace,next.action)};
        }
        function submit(node) {
            const targetIds = goal(ctx,node.state);
            if (!targetIds || node.cost > ceiling) return false;
            const route = routeFromNode({...ctx,targetIds},node);
            route.strategyLabel = '原路线改锁与重新续接';
            accept(route);
            best = route;
            ceiling = node.cost - 1;
            diagnostics.improvements++;
            return true;
        }

        const matching = new Map();
        points.forEach(({state},index) => {
            const key = naturalKey(state);
            const indices = matching.get(key) || [];
            indices.push(index);
            matching.set(key,indices);
        });
        const proposals = new Map();
        const openAttempts = new Set();
        function consider(node,origin,indices) {
            for (const index of indices) {
                if (index <= origin) continue;
                const {state,cost} = points[index];
                const projected = node.cost + incumbent.totalPills - cost;
                if (projected > ceiling) continue;
                const next = points[index + 1]?.action;
                if (next?.kind === 'wash' && !next.keepIds.every(id => node.state.talents.includes(id))) continue;
                if (next?.kind === 'exchange' && !node.state.talents.includes(next.removedId)) continue;
                const signature = [index,keyOf(node.state)].join('/');
                const old = proposals.get(signature);
                if (old && old.projected <= projected) continue;
                proposals.set(signature,{node,index,projected,sameLuck:node.state.luckSeed === state.luckSeed,
                    exact:keyOf(node.state) === keyOf(state)});
                diagnostics.matches++;
            }
        }
        function check(node, origin) {
            submit(node);
            consider(node,origin,matching.get(naturalKey(node.state)) || []);
        }

        function step(node, keep) {
            diagnostics.scans++;
            return push(node,actionWash(engine,node.state,keep,'route-refine'));
        }

        function* delayTarget(source, origin, id) {
            const signature = [keyOf(source.state),id].join('/');
            if (openAttempts.has(signature)) return;
            openAttempts.add(signature);
            const keep = [id];
            const threePrice = engine.at(153).eat + 1;
            const fourPrice = engine.at(154).eat + 1;
            let node = source;
            for (let lag = 0; lag <= OPEN_HOLD_CHECKS && node.cost < ceiling && diagnostics.scans < MAX_SCAN_CHECKS; lag++) {
                let opened = push(node,actionOpen(engine,node.state));
                check(opened,origin);
                for (let align = 0; align < 64 && opened.cost + fourPrice <= ceiling && diagnostics.scans < MAX_SCAN_CHECKS; align++) {
                    opened = step(opened,keep);
                    check(opened,origin);
                }
                if (node.cost + threePrice > ceiling) return;
                node = step(node,keep);
                if (lag % 8 === 0) yield;
            }
        }

        const carriers = points.filter(point=>point.action?.kind === 'exchange')
            .map(point=>point.action.removedId);
        const carrierTypes = new Set(carriers.map(id=>engine.talentType(id)));

        function* rejoinAfterExchanges(source, origin, limit) {
            const three = engine.at(153), four = engine.at(154);
            const started = new Set();
            let node = source;
            for (let lag = 0; lag < RELEASE_ADVANCE_CHECKS && node.cost + three.eat <= ceiling &&
                diagnostics.scans < limit; lag++) {
                const opened = push(node,actionOpen(engine,node.state));
                check(opened,origin);
                for (const anchor of node.state.talents) {
                    const type = engine.talentType(anchor);
                    if (!carrierTypes.has(type) || !four.hasOrdinaryPurpleSuccessor(anchor,node.state)) continue;
                    const pins = [anchor];
                    let pivot = opened;
                    for (let i = 0; i < OPEN_HOLD_CHECKS && pivot.cost + four.eat + 1 <= ceiling &&
                        diagnostics.scans < limit; i++) {
                        pivot = step(pivot,pins);
                        const carrier = pivot.state.talents.find(id=>engine.quality(id) === 4 && engine.talentType(id) === type);
                        if (carrier == null) continue;
                        let tail = pivot, current = carrier;
                        for (let turns = 0; turns < 6 && diagnostics.scans < limit; turns++) {
                            const pos = tail.state.talents.indexOf(current);
                            const keep = exchangeLocks(engine,tail.state,pos,pins);
                            if (!engine.replaceablePositions(tail.state,keep).includes(pos)) break;
                            tail = push(tail,actionReplace(engine,tail.state,pos,'route-refine',keep));
                            diagnostics.scans++;
                            check(tail,origin);
                            current = tail.trace.action.addedId;
                            if (!wanted.has(current)) continue;
                            const signature = keyOf(tail.state) + '/' + current;
                            if (started.has(signature)) continue;
                            started.add(signature);
                            let joined = tail;
                            for (let n = 0; n < RESUME_WASH_CHECKS && joined.cost + four.eat + 1 <= ceiling &&
                                diagnostics.scans < limit; n++) {
                                joined = step(joined,[current]);
                                check(joined,origin);
                                if (diagnostics.scans % 128 === 0) yield;
                            }
                        }
                        break;
                    }
                }
                node = step(node,[]);
                if (lag % 2 === 0) yield;
            }
        }
        function* rejoinFromPity(source) {
            const three = engine.at(153), four = engine.at(154);
            for (const id of source.state.talents.filter(id=>wanted.has(id))) {
                let node = source;
                for (let lag = 0; lag <= OPEN_HOLD_CHECKS && node.cost <= ceiling; lag++) {
                    const opened = push(node,actionOpen(engine,node.state));
                    check(opened,-1);
                    for (const anchor of node.state.talents) {
                        const type = engine.talentType(anchor);
                        if (!carrierTypes.has(type) || !four.hasOrdinaryPurpleSuccessor(anchor,node.state)) continue;
                        const pinned = [id,anchor];
                        let pivot = opened;
                        for (let i = 0; i < OPEN_HOLD_CHECKS && pivot.cost + four.eat + 3 <= ceiling &&
                            diagnostics.scans < MAX_SCAN_CHECKS; i++) {
                            pivot = step(pivot,pinned);
                            const carrier = pivot.state.talents.find(value=>engine.quality(value) === 4 &&
                                value !== id && engine.talentType(value) === type);
                            if (carrier == null) continue;
                            const pos = pivot.state.talents.indexOf(carrier);
                            const keep = exchangeLocks(engine,pivot.state,pos,pinned);
                            if (!engine.replaceablePositions(pivot.state,keep).includes(pos)) continue;
                            let tail = push(pivot,actionReplace(engine,pivot.state,pos,'route-refine',keep));
                            check(tail,-1);
                            for (let align = 0; align < RESUME_WASH_CHECKS && tail.cost + four.eat + 1 <= ceiling &&
                                diagnostics.scans < MAX_SCAN_CHECKS; align++) {
                                tail = step(tail,[id]);
                                check(tail,-1);
                                if (diagnostics.scans % 128 === 0) yield;
                            }
                        }
                    }
                    if (node.cost + three.eat + 1 > ceiling || diagnostics.scans >= MAX_SCAN_CHECKS) return;
                    node = step(node,[id]);
                    if (lag % 2 === 0) yield;
                }
            }
        }

        function* scan(origin, keep) {
            let node = points[origin];
            const zi = node.state.zizhi, price = engine.at(zi).eat + Math.max(0,2*keep.length-1);
            while (node.cost + price <= ceiling && diagnostics.scans < MAX_SCAN_CHECKS) {
                node = step(node,keep);
                check(node,origin);
                if (zi < options.maxZi) {
                    const matches = matching.get(naturalKey(node.state,zi+1));
                    if (matches) {
                        const opened = push(node,actionOpen(engine,node.state));
                        submit(opened);
                        consider(opened,origin,matches);
                    }
                }
                if (zi === 153 && options.maxZi === 154 && !keep.length) {
                    for (const id of node.state.talents.filter(id=>wanted.has(id)))
                        yield* delayTarget(node,origin,id);
                }
                if (diagnostics.scans % 32 === 0) yield;
            }
        }
        let jobs = [];
        for (const origin of startingPoints(points)) {
            const point = points[origin], slots = engine.slotCountFor(point.state.zizhi);
            if (!slots) continue;
            const keep = points[origin+1]?.action?.keepIds || [];
            const masks = [[]];
            for (const id of point.state.talents) {
                if (slots > 1) masks.push([id]);
            }
            if (keep.length > 1 && keep.length < slots) masks.push(keep);
            jobs.push(...masks.map(ids => scan(origin,ids)));
        }
        report();
        while (jobs.length && diagnostics.scans < MAX_SCAN_CHECKS && ceiling > 0) {
            const pending = [];
            for (const job of jobs) {
                if (!job.next().done) pending.push(job);
            }
            jobs = pending;
            yield;
        }
        if (ctx.startState.zizhi === 153 && options.maxZi === 154 && ctx.startState.luckSeed == null && !ctx.dlcMode) {
            const pity = yield* root.PersonalWashPityOpening.collect(ctx,ceiling,progress);
            for (const node of pity) yield* rejoinFromPity(node);
        }
        if (options.maxZi === 154 && !ctx.dlcMode) {
            const exchanges = points.map((point,index)=>({point,index})).filter(({point})=>
                point.state.zizhi === 153 && point.action?.kind === 'exchange');
            if (exchanges.length >= 2) for (const {point,index} of exchanges.slice(-2).reverse()) {
                const limit = Math.min(MAX_SCAN_CHECKS,diagnostics.scans + 48000);
                yield* rejoinAfterExchanges(point,index,limit);
            }
        }
        function* replay(entry) {
            let node = entry.node;
            for (let i = entry.index + 1; i < points.length && node.cost <= ceiling &&
                    diagnostics.replayChecks < MAX_REPLAY_CHECKS; i++) {
                const {action} = points[i];
                const {state} = node;
                if (action.kind === 'wash') {
                    if (!action.keepIds.every(id => state.talents.includes(id))) return;
                    node = push(node,actionWash(engine,state,action.keepIds,'route-refine'));
                } else if (action.kind === 'exchange') {
                    const pos = state.talents.indexOf(action.removedId);
                    const keep = action.keepIds.filter(id => state.talents.includes(id));
                    if (!engine.replaceablePositions(state,keep).includes(pos)) return;
                    node = push(node,actionReplace(engine,state,pos,'route-refine',keep));
                } else if (action.kind === 'upgrade' || action.kind === 'openSlot') {
                    if (state.zizhi >= options.maxZi) return;
                    node = push(node,actionOpen(engine,state));
                } else return;
                diagnostics.replayChecks++;
                if (submit(node)) return;
                if (diagnostics.replayChecks % 128 === 0) yield;
            }
        }
        const ranked = [...proposals.values()].sort((a,b) => Number(b.exact)-Number(a.exact)
            || Number(b.sameLuck)-Number(a.sameLuck) || a.projected - b.projected || b.index-a.index).slice(0,MAX_REPLAY_STARTS);
        for (const entry of ranked) {
            if (diagnostics.replayChecks >= MAX_REPLAY_CHECKS) break;
            if (entry.projected > ceiling) continue;
            diagnostics.attempts++;
            yield* replay(entry);
            if (diagnostics.attempts % 16 === 0) yield;
        }

        // At the end of a route, postponing an extra lock by a single wash
        // can reach a usable carrier for less than the current exit costs.
        const current = trajectory(ctx,best);
        for (let i = current.length - 2; i > 0; i--) {
            const base = current[i], upcoming = current[i + 1].action;
            if (base.action.kind !== 'wash' || upcoming.kind !== 'wash' ||
                upcoming.keepIds.length <= base.action.keepIds.length || missing(ctx,base.state) !== 1) continue;
            const keep = base.action.keepIds;
            const price = engine.at(base.state.zizhi).eat + Math.max(0,2*keep.length-1);
            let node = base;
            for (let later = 0; later < 4 && node.cost + price <= ceiling; later++) {
                node = step(node,keep);
                const more = upcoming.keepIds;
                if (!more.every(id=>node.state.talents.includes(id))) continue;
                let pivot = node;
                const extra = engine.at(base.state.zizhi).eat + Math.max(0,2*more.length-1);
                while (pivot.cost <= ceiling && missing(ctx,pivot.state) <= 1) {
                    if (submit(pivot)) break;
                    const end = finishByExchange(ctx,pivot,more,16);
                    if (end.node && submit(end.node)) break;
                    if (pivot.cost + extra > ceiling || diagnostics.scans >= MAX_SCAN_CHECKS) break;
                    pivot = step(pivot,more);
                    if (diagnostics.scans % 128 === 0) yield;
                }
            }
        }
        report();
    }

    root.PersonalWashRelaxedRejoin = Object.freeze({search});
})(self);
