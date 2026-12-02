/* Dedicated worker for the personal tab. */
'use strict';
self.window = self;
importScripts('data.js','born_talent_data.js','battle_talent_data.js','life_hedao_data.js',
    'extra_attr_data.js','equip_data.js','kongfu_data.js','../role/role.js','wash_role_context.js',
    'sequence_rules.js','wash_route_engine.js','wash_source_engine.js',
    'auto_wash2_model.js','personal_wash_routes.js',
    'personal_wash_search.js','personal_wash_conflict_windows.js',
    'personal_wash_seed_planner.js','personal_wash_seed_construction.js','personal_wash_pity.js','anchor_route_planner.js',
    'personal_wash_anchor.js','personal_wash_tactical.js','personal_wash_compatible.js',
    'personal_wash_bridge.js','personal_wash_delayed_open.js','personal_wash_pity_opening.js','personal_wash_refine.js',
    'personal_wash_three_slot_lanes.js','personal_wash_pity_carry.js','personal_wash_relaxed_rejoin.js');
if (typeof Worker === 'undefined') importScripts('wash_search_core.js');

let active;
self.onmessage = async ({data}) => {
    const send = (type,payload) => self.postMessage({type,requestId:data.requestId,...payload});
    if (data.type === 'inspect') {
        try {
            const engine = PersonalWashSearch.createEngine(data.raw);
            const initial = engine.initialState(data.raw);
            send('summary',{summary:{allowed:[...engine.allowedForState(initial,initial.zizhi)],purpleIds:engine.purpleIds}});
        } catch (err) { send('error',{error:err.message}); }
        return;
    }
    if (data.type !== 'search') {
        if (!active || active.id !== data.requestId) return;
        if (data.type === 'pause') {
            active.paused = true;
            active.interruptTactical?.();
        }
        if (data.type === 'resume') { active.paused = false; active.wake?.(); }
        return;
    }
    if (active) return;
    const job = active = {id:data.requestId,paused:false};
    let best = null;
    try {
        const input = data.input, opts = input.options;
        if (!Number.isInteger(opts.maxTotalPills) || opts.maxTotalPills < 0 || opts.maxTotalPills > 20000 ||
            !Number.isInteger(opts.maxZi) || opts.maxZi > 154 || opts.maxZi < input.initialState.zizhi) throw Error('预算或开槽范围无效');
        const ctx = PersonalWashSearch.context(input);
        const progress = info => send('progress',{progress:info});
        let lastYield = performance.now();
        async function checkpoint() {
            if (performance.now() - lastYield >= 20) {
                await new Promise(resolve => setTimeout(resolve,0));
                lastYield = performance.now();
            }
            if (job.paused) {
                send('paused',{});
                await new Promise(resolve => { job.wake = resolve; });
                job.wake = null;
                send('resumed',{});
            }
        }
        async function runTactical(raw, ids, options, report) {
            if (typeof Worker === 'undefined') {
                return WashSearchV2.search(raw,ids,options,{onProgress:report});
            }
            // Pausing a synchronous search stops its child worker. Resume the
            // same target group, keeping routes already verified by the parent.
            for (;;) {
                await checkpoint();
                const result = await new Promise((resolve,reject) => {
                    const child = new Worker('personal_wash_tactical_worker.js');
                    let closed = false;
                    function close() {
                        if (closed) return false;
                        closed = true;
                        child.terminate();
                        job.interruptTactical = null;
                        return true;
                    }
                    job.interruptTactical = () => { if (close()) resolve(null); };
                    child.onmessage = ({data: reply}) => {
                        if (closed) return;
                        if (reply.progress) { report(reply.progress); return; }
                        close();
                        if (reply.error) reject(Error(reply.error));
                        else resolve(reply.result);
                    };
                    child.onerror = error => {
                        if (close()) reject(Error(error.message || '新版补搜线程无法运行'));
                    };
                    child.postMessage({raw,ids,options});
                });
                if (result !== null) return result;
            }
        }
        function accept(route) {
            if (!best || route.totalPills < best.totalPills) {
                best = route;
                send('candidate',{result:{routes:[best]}});
            }
        }
        let reason = '';
        if (opts.referenceText) {
            const referenceCtx = {...ctx, options:{...opts,maxTotalPills:20000}};
            const reference = PersonalWashSearch.reference(referenceCtx,opts.referenceText);
            if (reference.totalPills <= opts.maxTotalPills) accept(reference);
            else progress({message:'参考路线超出本次耗丹上限。'});
        }
        if (PersonalWashSearch.goal(ctx,ctx.startState))
            accept(PersonalWashSearch.route(ctx,[],'personal-start'));
        if (!PersonalWashSearch.fitsSlots(ctx)) reason = '所选槽数不足以容纳目标。';
        else if (best?.totalPills !== 0) {
            send('phase',{phase:'strategy'});
            const compatible = PersonalWashCompatible.create(ctx);
            const bridge = PersonalWashBridge.create(ctx);
            const lateOpening = PersonalWashThreeSlotLanes.createOpeningCollector(ctx);
            const delayedOpen = PersonalWashDelayedOpen.create(ctx,lateOpening?.observe);
            const pityCarry = PersonalWashPityCarry.create(ctx);
            const observe = (node, held, event, support) => {
                compatible?.observe(node);
                bridge?.remember(node,held,event,support);
                delayedOpen?.remember(node,held,event,support);
                pityCarry?.remember(node,held,event);
            };
            const checkpoints = PersonalWashConflictWindows.createCheckpointPool(ctx,observe);
            const caps = [];
            if (input.hasBagPills && input.bagPills > 0 && input.bagPills < opts.maxTotalPills)
                caps.push({nearby:true,cap:input.bagPills});
            caps.push({nearby:true,cap:opts.maxTotalPills},{nearby:false,cap:opts.maxTotalPills});
            let previousCap;
            for (const [index,{nearby,cap}] of caps.entries()) {
                const searchCap = Math.min(cap,(best?.totalPills ?? Infinity) - 1);
                if (searchCap < 0) break;
                if (nearby && searchCap === previousCap) continue;
                previousCap = searchCap;
                const runner = PersonalWashConflictWindows.iterate(ctx, searchCap, nearby, accept,
                    info => progress({...info,pass:index + 1,passes:caps.length}), {checkpoints});
                for (const _ of runner) await checkpoint();
            }
            const pityCap = Math.min(opts.maxTotalPills, (best?.totalPills ?? Infinity) - 1);
            const pity = PersonalWashPity.collect(ctx, pityCap, progress);
            let landing = pity.next();
            while (!landing.done) {
                await checkpoint();
                landing = pity.next();
            }
            if (landing.value.length) {
                for (const node of landing.value) observe(node,node.held,'pity');
                const runner = PersonalWashConflictWindows.iterate(ctx, pityCap, false, route => {
                    route.strategyLabel = '保底前短锁与后续洗脉';
                    accept(route);
                }, info => progress({...info, method:'保底前短锁后的续洗'}), {
                    starts:landing.value, observe, workPerLayer:150000,
                });
                for (const _ of runner) await checkpoint();
            }
            const ceiling = Math.min(opts.maxTotalPills, (best?.totalPills ?? Infinity) - 1);
            for (const _ of PersonalWashSeedConstruction.search(ctx, ceiling, accept, progress))
                await checkpoint();
            const anchorCap = Math.min(opts.maxTotalPills, (best?.totalPills ?? Infinity) - 1);
            for (const _ of PersonalWashAnchor.search(ctx, anchorCap, accept, progress))
                await checkpoint();
            await PersonalWashTactical.search(ctx,best,accept,progress,runTactical);
            const remainingCap = Math.min(opts.maxTotalPills, (best?.totalPills ?? Infinity) - 1);
            const starts = checkpoints.starts(remainingCap);
            if (starts.length) {
                const runner = PersonalWashConflictWindows.iterate(ctx, remainingCap, false, accept, progress,
                    {starts,observe});
                for (const _ of runner) await checkpoint();
            }
            if (compatible) await compatible.search(best,accept,progress,checkpoint,runTactical);
            if (bridge) await bridge.search(best,accept,progress,checkpoint,runTactical);
            for (const _ of PersonalWashRefine.search(ctx,best,accept,progress)) await checkpoint();
            const originalBest = best;
            if (delayedOpen) for (const _ of delayedOpen.search(best,accept,progress)) await checkpoint();
            let pitySeeds = [];
            for (const _ of PersonalWashPityOpening.search(ctx,best,accept,progress,nodes=>{pitySeeds=nodes;})) await checkpoint();
            if (best !== originalBest) {
                for (const _ of PersonalWashRefine.search(ctx,best,accept,progress)) await checkpoint();
            }
            if (pityCarry) for (const _ of pityCarry.search(best,accept,progress)) await checkpoint();
            for (const _ of PersonalWashRelaxedRejoin.search(ctx,best,accept,progress)) await checkpoint();

            const laneSources = pitySeeds.concat(delayedOpen?.boundaries() || []);
            for (const protectTargets of [false,true]) {
                const before = best;
                const attempts = PersonalWashThreeSlotLanes.search(ctx,best,accept,progress,
                    laneSources,lateOpening?.records,{protectTargets});
                for (const _ of attempts) await checkpoint();
                if (best !== before) {
                    for (const _ of PersonalWashRelaxedRejoin.search(ctx,best,accept,progress)) await checkpoint();
                }
            }
            if (pitySeeds.length >= 6 && pitySeeds[0].cost < pitySeeds.at(-1).cost) {
                const range = pitySeeds.at(-1).cost - pitySeeds[0].cost;
                const laterSeeds = pitySeeds.filter(node => node.cost >= pitySeeds[0].cost + Math.ceil(2 * range / 3));
                const attempts = PersonalWashThreeSlotLanes.search(ctx,best,accept,progress,laterSeeds,undefined,
                    {protectTargets:true});
                for (const _ of attempts) await checkpoint();
            }
        }
        send('result',{result:{routes:best ? [best] : [],
            noResultReason:reason || '本次搜索在当前丹数上限内尚未找到满足目标的路线。'}});
    } catch (err) {
        send('error',{error:'搜索未完成：' + (err.message || err) + (best ? '。已保留经过回放的候选。' : '')});
    } finally {
        active = null;
    }
};
