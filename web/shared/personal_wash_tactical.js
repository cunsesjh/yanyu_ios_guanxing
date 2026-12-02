/* Compare bounded candidates from the upstream route search after the seven layers. */
(function (root) {
    'use strict';
    const MAX_CHECKS = 500000;

    function replay(ctx, source, startZi, prefix) {
        const search = root.PersonalWashSearch;
        const routes = root.PersonalWashRoutes;
        const spent = prefix?.cost ?? 0;
        let state = prefix?.state ?? ctx.startState, cost = spent, washes = 0, trace = prefix?.trace ?? null;
        if (!Number.isInteger(spent) || spent < 0 || spent > ctx.options.maxTotalPills ||
            state.zizhi > ctx.options.maxZi) return null;
        function apply(move) {
            const result = search.apply(ctx, state, move);
            state = result.state;
            cost += result.action.cost;
            trace = routes.traceAppend(trace, result.action);
            if (cost > ctx.options.maxTotalPills) throw Error('候选超过丹耗上限');
            return result.action;
        }
        try {
            if (!Array.isArray(source.steps) || !Number.isInteger(source.washes) ||
                source.washes < 0 || source.washes > ctx.options.maxTotalPills) return null;
            while (state.zizhi < startZi) apply({type:'open'});
            for (const step of source.steps) {
                if (step.op === 'locks') continue;
                if (step.op === 'upgrade') {
                    if (state.zizhi !== step.fromZizhi || !Number.isInteger(step.toZizhi) ||
                        step.toZizhi <= state.zizhi || step.toZizhi > ctx.options.maxZi) return null;
                    while (state.zizhi < step.toZizhi) apply({type:'open'});
                } else if (step.op === 'wash') {
                    if (!Number.isInteger(step.count) || step.count < 1 || washes + step.count > source.washes) return null;
                    const before = cost;
                    for (let i = 0; i < step.count; i++) apply({type:'wash',keep:step.keepIds});
                    washes += step.count;
                    if (cost - before !== step.cost) return null;
                } else if (step.op === 'exchange') {
                    const pos = state.talents.indexOf(step.carrierId);
                    if (pos < 0) return null;
                    const action = apply({type:'exchange',pos,keep:step.lockIds});
                    if (action.addedId !== step.addedId) return null;
                } else return null;
            }
            const targetIds = search.goal(ctx,state);
            if (!targetIds || cost - spent !== source.pills || washes !== source.washes ||
                root.WashSourceEngine.stateKey(state) !== source.finalEngineStateKey) return null;
            return {...routes.routeFromNode({...ctx,targetIds},{state,cost,trace}),
                kind:'personal-tactical',strategyLabel:'新版开槽与置换补搜'};
        } catch {
            return null;
        }
    }

    function rawAt(ctx, prefix) {
        const {state, held} = prefix;
        return {...ctx.initialState, zizhi:state.zizhi, seed:state.bornSeed,
            born_talent_rc:state.bornRC, luck_seed:state.luckSeed ?? 0, luck_seed_inited:state.luckSeed != null,
            tal_lucky:state.talLucky, talents:state.talents.map(id=>({id,locked:held.includes(id)})),
            dlc_mode:!!ctx.dlcMode};
    }

    function boundedOptions(budget, limit, chainSearch = false) {
        return {budget,
            limits:{maxExpandedNodes:limit,maxUniqueStates:limit,maxWashSteps:limit,maxRuntimeMs:Number.MAX_SAFE_INTEGER},
            runtime:{maxPolicyWashes:limit,chainSearch}};
    }

    async function search(ctx, incumbent, accept, progress, runSearch) {
        let cap = Math.min(ctx.options.maxTotalPills,(incumbent?.totalPills ?? Infinity)-1);
        if (cap < 1) return;
        const goals = root.PersonalWashSeedConstruction.combinations(ctx).filter(ids =>
            ids.length >= 3 && ids.length <= ctx.options.maxZi-150 && ids.every(id => ctx.engine.quality(id)===4));
        if (!goals.length) return;
        const field = new Set((incumbent?.finalTalents || []).map(t=>t.id));
        const preferred = goals.find(ids=>ids.every(id=>field.has(id)));
        if (preferred) goals.unshift(...goals.splice(goals.indexOf(preferred),1));
        const fourthChoices = goals.length > 1 && goals.every(ids=>ids.length===4);
        const primary = preferred && goals.length>1 && !fourthChoices ? Math.floor(MAX_CHECKS/2) : 0;
        const shared = Math.floor((MAX_CHECKS-primary)/goals.length);

        // Seven-layer search still evaluates the lower-slot starts. The
        // shared supplement searches from three slots, then replays opening
        // those slots explicitly from the original save when it returns.
        const startZi = Math.max(153,ctx.startState.zizhi);
        const raw = {...ctx.initialState,zizhi:startZi,dlc_mode:!!ctx.dlcMode};
        for (const [index,ids] of goals.entries()) {
            if (cap<1) break;
            const limit = shared + (!index ? primary : 0);
            const show = ({expandedNodes=0}={}) => progress({tactical:true,
                message:'新版补搜 '+(index+1)+' / '+goals.length+'，已展开 '+expandedNodes.toLocaleString()+' 个状态。'});
            show();
            const result = await runSearch(raw,ids,boundedOptions(cap,limit),show);
            if (!result?.route || result.route.pills > cap) continue;
            const route = replay(ctx,result.route,startZi);
            if (!route) continue;
            accept(route);
            cap = route.totalPills - 1;
        }
    }

    root.PersonalWashTactical = Object.freeze({search,replay,rawAt,boundedOptions});
})(self);
