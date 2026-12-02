/* Try cheaper washes that rejoin a verified route. */
(function (root) {
    'use strict';
    const WINDOWS = 8;
    const CHECKS = 40000;
    const PASSES = 2;

    function trajectory(ctx, route) {
        const traceFor = root.PersonalWashRoutes.traceFor;
        const history = [];
        for (let trace = traceFor(route); trace; trace = trace.previous) history.push(trace);
        if (!history.length) return [];
        let cost = 0;
        return [{state:ctx.startState, cost, trace:null}, ...history.reverse().map(trace => {
            cost += trace.action.cost;
            return {state:trace.action.after, cost, trace, action:trace.action};
        })];
    }

    function windows(points) {
        const segments = [];
        for (let end = 1; end < points.length;) {
            const start = end - 1;
            const {action} = points[end++];
            if (action.kind !== 'wash') continue;
            const key = action.keepIds.join(',');
            while (points[end]?.action.kind === 'wash' && points[end].action.keepIds.join(',') === key) end++;
            const prior = points[start].action?.kind;
            const opening = prior === 'upgrade' || prior === 'openSlot';
            if (opening || action.keepIds.length) segments.push({
                start, end:end - 1, keep:action.keepIds, opening,
                weight:points[end - 1].cost - points[start].cost,
            });
        }
        return segments.sort((a,b) => b.weight - a.weight).slice(0,WINDOWS);
    }

    function rngKey(state, zizhi = state.zizhi) {
        return [zizhi, state.bornSeed, state.bornRC, state.luckSeed, state.talLucky].join('/');
    }

    function cheaperLocks(node, maxLocks, slots) {
        const choices = [[]];
        for (const id of node.state.talents) {
            for (const keep of choices.slice()) {
                if (keep.length < maxLocks && keep.length + 1 < slots)
                    choices.push([...keep, id]);
            }
        }
        return choices;
    }

    function* improve(ctx, current, points, tick) {
        const {engine, options} = ctx;
        const {goal} = root.PersonalWashSearch;
        const {actionWash, actionOpen, traceAppend, routeFromNode} = root.PersonalWashRoutes;
        const keyOf = root.WashSourceEngine.stateKey;
        const index = new Map();
        for (const [i, point] of points.entries()) {
            const key = rngKey(point.state);
            const entries = index.get(key) || [];
            entries.push(i);
            index.set(key, entries);
        }
        let winner = null, ceiling = current.totalPills - 1;
        const push = (node, next) => ({state:next.state, cost:node.cost + next.action.cost,
            trace:traceAppend(node.trace,next.action)});
        const end = points.length - 1;
        function consider(node, after) {
            if (node.cost > ceiling) return;
            if (goal(ctx,node.state)) {
                winner = {node, index:end};
                ceiling = node.cost - 1;
                return;
            }
            for (const match of index.get(rngKey(node.state)) || []) {
                if (match <= after) continue;
                const wanted = points[match];
                if (node.cost >= wanted.cost) continue;
                const total = node.cost + current.totalPills - wanted.cost;
                if (total > ceiling) continue;
                if (keyOf(node.state) === keyOf(wanted.state)) {
                    winner = {node, index:match};
                    ceiling = total - 1;
                    continue;
                }
                // A wash forgets unlocked slots. Verify that next wash joins
                // the exact old state before attaching any of its suffix.
                const next = points[match + 1];
                if (next?.action.kind !== 'wash' ||
                    !next.action.keepIds.every(id => node.state.talents.includes(id))) continue;
                const joined = push(node,actionWash(engine,node.state,next.action.keepIds,next.action.mode));
                if (joined.cost - node.cost !== next.action.cost || keyOf(joined.state) !== keyOf(next.state)) continue;
                winner = {node:joined, index:match + 1};
                ceiling = total - 1;
            }
        }

        for (const [i, point] of points.entries()) consider(point,i);
        for (const segment of windows(points)) {
            const {start, end:stop, keep, opening} = segment;
            const origins = [start];
            if (stop - start > 16) origins.push(Math.floor((start + stop)/2));
            if (opening) origins.push(start - 1);
            for (const origin of origins) {
                const node = points[origin], {zizhi} = node.state;
                const slots = engine.slotCountFor(zizhi);
                if (!slots) continue;
                const masks = cheaperLocks(node,keep.length,slots);
                const eat = engine.at(zizhi).eat;
                for (const locks of masks) {
                    if (origin >= start && locks.join(',') === keep.join(',')) continue;
                    let alternate = node;
                    const price = eat + Math.max(0,2*locks.length-1);
                    const limit = Math.min(points[stop].cost - 1,ceiling);
                    while (tick.remaining > 0 && alternate.cost + price <= Math.min(limit,ceiling)) {
                        alternate = push(alternate,actionWash(engine,alternate.state,locks,'route-refine'));
                        tick.remaining--;
                        consider(alternate,origin);
                        if (zizhi < options.maxZi && index.has(rngKey(alternate.state,zizhi+1)))
                            consider(push(alternate,actionOpen(engine,alternate.state)),origin);
                        if (tick.remaining % 256 === 0) yield;
                    }
                }
            }
        }
        if (!winner) return null;
        let node = winner.node;
        for (let i = winner.index + 1; i < points.length; i++) {
            const {action, state} = points[i];
            node = {state,cost:node.cost+action.cost,trace:traceAppend(node.trace,action)};
        }
        const targetIds = goal(ctx,node.state);
        if (!targetIds) return null;
        const route = routeFromNode({...ctx,targetIds},node);
        route.strategyLabel = '已验证路线的低丹续接';
        return route;
    }

    function* search(ctx, incumbent, accept, progress) {
        if (!incumbent || incumbent.totalPills <= 0) return;
        const work = {remaining:CHECKS};
        let best = incumbent;
        progress({construction:true,message:'正在复核已找到路线的锁脉与开槽丹耗。'});
        for (let pass = 0; pass < PASSES && work.remaining > 0; pass++) {
            const points = trajectory(ctx,best);
            if (!points.length) break;
            const route = yield* improve(ctx,best,points,work);
            if (!route || route.totalPills >= best.totalPills) break;
            best = route;
            accept(route);
            if (route.totalPills === 0) break;
        }
    }

    root.PersonalWashRefine = Object.freeze({search});
})(self);
