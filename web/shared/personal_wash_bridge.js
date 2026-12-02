/* Continue from first exchanges, same-name swaps and first-pity states. */
(function (root) {
    'use strict';
    const POINTS_PER_GROUP = 3;
    const JOBS = 18;
    const TOTAL_CHECKS = 900000;

    function create(ctx) {
        if (ctx.options.maxZi < 153) return null;
        const goals = root.PersonalWashSeedConstruction.combinations(ctx).filter(ids =>
            ids.length >= 3 && ids.length <= ctx.options.maxZi - 150 &&
            ids.every(id => ctx.engine.quality(id) === 4));
        if (!goals.length) return null;

        const {engine} = ctx;
        const keyOf = root.WashSourceEngine.stateKey;
        const pool = new Map();
        const wanted = new Set(goals.flat());
        const band = Math.max(1,Math.ceil((ctx.options.maxTotalPills+1)/8));

        function remember(node, _held, event, support) {
            if (event !== 'first-exchange' && event !== 'same-name' && event !== 'pity') return;
            const {state,cost} = node;
            if (state.luckSeed == null || cost > ctx.options.maxTotalPills || !node.trace) return;
            const count = state.talents.filter(id => wanted.has(id)).length;
            const key = [state.zizhi,event,Math.min(2,count),Math.floor(cost/band)].join('/');
            const list = pool.get(key) || [];
            if (list.length >= POINTS_PER_GROUP && list.at(-1).cost <= cost) return;
            const signature = keyOf(state);
            const same = list.findIndex(entry => entry.signature === signature);
            if (same >= 0 && list[same].cost <= cost) return;
            if (same >= 0) list.splice(same,1);
            list.push({...node,signature,event,support});
            list.sort((a,b) => a.cost - b.cost);
            if (list.length > POINTS_PER_GROUP) list.pop();
            pool.set(key,list);
        }

        function forecast(state) {
            const rules = engine.at(state.zizhi), allowed = rules.allowedForState(state);
            let seed = state.luckSeed;
            const draws = [];
            for (let i=0;i<32 && draws.length<8;i++) {
                let id;
                [id,seed] = rules.draw(seed,true);
                if (allowed.has(id) && !draws.includes(id) && !state.talents.includes(id)) draws.push(id);
            }
            return draws;
        }

        function shortlist(cap) {
            const ranked = [];
            for (const point of [...pool.values()].flat()) {
                if (point.cost >= cap) continue;
                const field = point.state.talents;
                const soon = forecast(point.state);
                const close = soon.slice(0,4);
                const plans = goals.map(ids => {
                    const held = field.filter(id => ids.includes(id));
                    const closeHits = ids.filter(id => close.includes(id)).length;
                    const laterHits = ids.filter(id => soon.includes(id)).length;
                    const turns = ids.reduce((sum,id) => {
                        if (held.includes(id)) return sum;
                        const index = soon.indexOf(id);
                        return sum + (index < 0 ? soon.length + 2 : index + 1);
                    },0);
                    return {ids,held,score:held.length*4+closeHits*3+laterHits,turns};
                }).sort((a,b) => b.score - a.score || a.turns - b.turns);

                for (const {ids,held,score,turns} of plans.slice(0,2)) {
                    const carries = point.support != null && field.includes(point.support) &&
                        !held.includes(point.support) && held.length + 1 < engine.slotCountFor(point.state.zizhi);
                    const pins = carries ? [...held,point.support] : held;
                    ranked.push({node:{...point,held:pins},ids,score,turns,carrying:carries});
                    if (carries) ranked.push({node:{...point,held},ids,score,turns,carrying:false});
                }
            }
            ranked.sort((a,b) => b.score - a.score || a.turns - b.turns || a.node.cost - b.node.cost);
            const families = new Map();
            for (const job of ranked) {
                const {node} = job;
                const family = [node.state.zizhi,node.event,job.carrying].join('/');
                const list = families.get(family) || [];
                list.push(job);
                families.set(family,list);
            }
            const selected = [];
            const seen = new Set();
            for (let rank = 0; selected.length < JOBS; rank++) {
                let any = false;
                for (const list of families.values()) {
                    const job = list[rank];
                    if (!job) continue;
                    any = true;
                    const {node,ids} = job;
                    const key = [node.signature,node.held.join(','),ids.join(',')].join('/');
                    if (seen.has(key)) continue;
                    seen.add(key);
                    selected.push(job);
                    if (selected.length === JOBS) break;
                }
                if (!any) break;
            }
            return selected;
        }

        async function search(incumbent, accept, progress, checkpoint, runSearch) {
            let cap = Math.min(ctx.options.maxTotalPills,(incumbent?.totalPills ?? Infinity)-1);
            const jobs = shortlist(cap);
            if (!jobs.length) return;
            const tactical = root.PersonalWashTactical;
            const limit = Math.floor(TOTAL_CHECKS / JOBS);
            let failed = 0;
            for (const [index,{node,ids}] of jobs.entries()) {
                const budget = cap - node.cost;
                if (budget < 1) continue;
                await checkpoint();
                const report = ({expandedNodes=0}={}) => progress({tactical:true,
                    message:'保底与置换后续搜 '+(index+1)+' / '+jobs.length+' · 已展开 '+expandedNodes.toLocaleString()+' 个状态'});
                report();
                const options = tactical.boundedOptions(budget,limit,true);
                options.runtime.reverseTailOrders = 2;
                let result;
                try {
                    result = await runSearch(tactical.rawAt(ctx,node),ids,options,report);
                } catch {
                    // Other checkpoints still have independent continuations.
                    failed++;
                    continue;
                }
                if (!result?.route || result.route.pills > budget) continue;
                const route = tactical.replay({...ctx,targetIds:ids,compatibleGroups:[]},
                    result.route,node.state.zizhi,node);
                if (!route || route.totalPills > cap) continue;
                route.strategyLabel = '保底与置换后的接续';
                accept(route);
                cap = route.totalPills - 1;
            }
            if (failed) progress({tactical:true,bridgeFailures:failed,message:'有 '+failed+' 个中间状态的续搜中断。'});
        }

        return {remember, search};
    }

    root.PersonalWashBridge = Object.freeze({create});
})(self);
