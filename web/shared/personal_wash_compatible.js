/* Give each possible fourth purple a short search and deepen promising routes. */
(function (root) {
    'use strict';
    const FIRST_WORK_PER_LAYER = 150000;
    const EXTRA_TAIL_WORK = 500000;
    const LOOKAHEAD_CHECKS = 512;

    function create(ctx) {
        const groups = ctx.compatibleGroups || [];
        if (ctx.options.maxZi < 154 || ctx.targetIds.length !== 3 || groups.length !== 1) return null;
        if (groups[0].some(id=>ctx.targetIds.includes(id))) return null;
        const choices = [...new Set(groups[0])].filter(id=>ctx.engine.quality(id)===4);
        if (choices.length < 2) return null;

        const required = new Set(ctx.targetIds);
        const lanes = new Map(choices.map(id=>[id,new Map()]));
        const shared = new Map();
        const band = Math.max(1,Math.ceil((ctx.options.maxTotalPills + 1)/4));
        const keyOf = root.WashSourceEngine.stateKey;

        function retain(bucket, key, node) {
            const list = bucket.get(key) || [];
            if (list.length === 2 && list[1].cost <= node.cost) return;
            const keyOfNode = keyOf(node.state);
            const here = list.findIndex(other => keyOf(other.state) === keyOfNode);
            if (here>=0 && list[here].cost<=node.cost) return;
            if (here>=0) list.splice(here,1);
            list.push(node);
            list.sort((a,b)=>a.cost-b.cost);
            if (list.length>2) list.pop();
            bucket.set(key,list);
        }

        function observe(node) {
            const {state,cost} = node;
            if (cost > ctx.options.maxTotalPills) return;
            const field = state.talents;
            const present = field.filter(id=>required.has(id)).sort((a,b)=>a-b);
            if (present.length < 2 && !field.some(id=>lanes.has(id))) return;
            const key = [state.zizhi,present.join(','),Math.floor(cost/band)].join('/');
            for (const id of field) {
                const lane = lanes.get(id);
                if (lane) retain(lane,key,node);
            }
            if (present.length >= 2) retain(shared,key,node);
        }

        function nextTargets(state, targets) {
            if (state.luckSeed == null) return 0;
            const missing = new Set(targets.filter(id=>!state.talents.includes(id)));
            const engine = ctx.engine.at(state.zizhi);
            const allowed = engine.allowedForState(state,state.zizhi);
            let seed = state.luckSeed, drawn = 0, hits = 0;
            for (let i=0;i<32 && drawn<8 && missing.size;i++) {
                let id;
                [id,seed] = engine.draw(seed,true);
                if (!allowed.has(id) || state.talents.includes(id)) continue;
                drawn++;
                if (missing.delete(id)) hits++;
            }
            return hits;
        }

        function candidates(id, cap) {
            const selected = new Map();
            const primary = ctx.targetIds.concat(id);
            const byState = new Map();
            for (const node of [...lanes.get(id).values(),...shared.values()]
                .flat()
                .filter(node=>node.cost<=cap)) {
                const key = keyOf(node.state);
                if ((byState.get(key)?.cost ?? Infinity) > node.cost) byState.set(key,node);
            }
            const options = [...byState.values()]
                .map(node=>({...node,held:node.state.talents.filter(t=>primary.includes(t)),
                    next:nextTargets(node.state,primary)}))
                .sort((a,b)=>b.held.length-a.held.length || b.next-a.next || a.cost-b.cost);
            const pairs = options.filter(node => node.held.length === 2).sort((a,b) => a.cost - b.cost);
            const add = node => { if (node) selected.set(keyOf(node.state),node); };
            add(options.find(node => node.state.zizhi === 153 && node.held.includes(id)));
            // A cheap pair gets a turn even when the pool already has triples.
            for (const node of pairs.filter(node => node.state.zizhi === 154 && node.held.includes(id)).slice(0, 2))
                add(node);
            add(pairs.find(node => !node.held.includes(id)));
            for (const node of options.slice(0, 2)) add(node);
            const starts = [...selected.values()];
            if (!starts.length) {
                const initial = {state:ctx.startState,cost:0,trace:null,
                    held:ctx.startState.talents.filter(t=>primary.includes(t))};
                starts.push(initial);
            }
            return starts;
        }

        function* lookAhead(searchCtx, start, getCap, accept) {
            const actions = root.PersonalWashRoutes;
            const {missing, finishByExchange} = root.PersonalWashSearch;
            let bestPoint = start;
            for (let entry = start; entry.cost <= getCap();) {
                let node = entry, held = node.held, work = 0;
                while (work < LOOKAHEAD_CHECKS && node.cost <= getCap()) {
                    const needed = missing(searchCtx, node.state);
                    if (!needed) {
                        accept(actions.routeFromNode(searchCtx,node));
                        break;
                    }
                    if (needed === 1) {
                        const exit = finishByExchange(searchCtx,node,held,Math.min(16,LOOKAHEAD_CHECKS-work));
                        work += exit.checked;
                        if (exit.node) {
                            accept(actions.routeFromNode(searchCtx,exit.node));
                            break;
                        }
                    }
                    const {state} = node;
                    const price = ctx.engine.at(state.zizhi).eat + Math.max(0,2*held.length-1);
                    if (held.length >= ctx.engine.slotCountFor(state.zizhi) ||
                        node.cost + price > getCap() || work >= LOOKAHEAD_CHECKS) break;
                    const next = actions.actionWash(ctx.engine,state,held,'compatible-lookahead');
                    work++;
                    const oldHeld = held;
                    held = next.state.talents.filter(id => searchCtx.targetIds.includes(id));
                    node = {state:next.state,cost:node.cost+next.action.cost,
                        trace:actions.traceAppend(node.trace,next.action),held};
                    if (held.length > oldHeld.length) {
                        observe(node);
                        if (held.length > bestPoint.held.length ||
                            (held.length === bestPoint.held.length && node.cost < bestPoint.cost)) bestPoint = node;
                    }
                    if (work % 64 === 0) yield;
                }
                if (entry.state.zizhi >= ctx.options.maxZi) break;
                const opened = actions.actionOpen(ctx.engine,entry.state);
                entry = {...entry,state:opened.state,trace:actions.traceAppend(entry.trace,opened.action)};
            }
            return bestPoint;
        }

        async function search(best, accept, progress, checkpoint, runSearch) {
            let cap = Math.min(ctx.options.maxTotalPills,(best?.totalPills ?? Infinity)-1);
            const trials = [];

            function acceptResult(route, id) {
                if (route.totalPills > cap) return;
                route.strategyLabel = '兼容第四脉续洗 · ' + ctx.engine.name(id);
                cap = route.totalPills - 1;
                accept(route);
            }

            const probeWork = Math.floor(FIRST_WORK_PER_LAYER / choices.length);
            for (const [index,id] of choices.entries()) {
                if (cap < 0) break;
                const searchCtx = {...ctx,targetIds:ctx.targetIds.concat(id),compatibleGroups:[]};
                const starts = candidates(id,cap), progressByStart = [];
                const acceptTrial = route => acceptResult(route,id);
                progress({tactical:true, message:'正在试算 ' + ctx.engine.name(id) + ' 的低丹和近成型起点。'});
                for (const start of starts) {
                    const preview = lookAhead(searchCtx,start,()=>cap,acceptTrial);
                    let step = preview.next();
                    while (!step.done) {
                        await checkpoint();
                        step = preview.next();
                    }
                    progressByStart.push(step.value);
                }
                progressByStart.sort((a,b) => b.held.length - a.held.length || a.cost - b.cost);
                trials.push({id,points:progressByStart});
                const branchStarts = starts.concat(progressByStart.filter((point,i) =>
                    i < 2 && !starts.includes(point))).filter(node => node.cost <= cap);
                const report = ({layer=1,layers=7,washes=0}={}) => progress({tactical:true,
                    message:'兼容第四脉试搜 ' + (index+1) + ' / ' + choices.length + ' · ' + ctx.engine.name(id)
                        + ' · 第 ' + layer + ' / ' + layers + ' 层 · 已试洗 ' + washes.toLocaleString() + ' 次'});
                const runner = root.PersonalWashConflictWindows.iterate(searchCtx,cap,false,acceptTrial,report,
                    {starts:branchStarts,observe,workPerLayer:probeWork});
                for (const _ of runner) await checkpoint();
            }

            // Every option with a usable checkpoint can advance to the final
            // pass. Rank its own starts by the progress from real short runs.
            const jobs = trials.flatMap(({id,points}) => {
                const node = points.find(point => point.trace && point.held.length >= 2 && point.cost < cap);
                return node ? [{id,node}] : [];
            });
            const work = Math.floor(EXTRA_TAIL_WORK / Math.max(1,jobs.length));
            const tactical = root.PersonalWashTactical;
            for (const [index,{id,node}] of jobs.entries()) {
                const budget = cap - node.cost;
                if (budget < 1) continue;
                await checkpoint();
                const targetIds = ctx.targetIds.concat(id);
                const report = ({expandedNodes=0}={}) => progress({tactical:true,
                    message:'兼容第四脉追加 ' + (index+1) + ' / ' + jobs.length + ' · ' + ctx.engine.name(id)
                        + ' · 已展开 ' + expandedNodes.toLocaleString() + ' 个状态'});
                report();
                const result = await runSearch(tactical.rawAt(ctx,node),targetIds,
                    tactical.boundedOptions(budget,work,node.state.luckSeed!=null),report);
                if (!result?.route || result.route.pills > budget) continue;
                const route = tactical.replay({...ctx,targetIds,compatibleGroups:[]},
                    result.route,node.state.zizhi,node);
                if (route) acceptResult(route,id);
            }
        }
        return {observe,search};
    }

    root.PersonalWashCompatible = Object.freeze({create});
})(self);
