/* Carry a matching ordinary talent into an already seeded pity roll. */
(function (root) {
    'use strict';
    const PITY_MARGIN = 160;
    const PADDING = 12;
    const MAX_CHAIN = 8;
    const SOURCE_LIMIT = 32;
    const FINISH_LIMIT = 144;
    const PREFIX_CHECKS = 240000;
    const TAIL_CHECKS = 480000;
    const MODE = 'pity-carry';

    function create(ctx) {
        const {engine, options, targetIds, compatibleGroups = []} = ctx;
        if (ctx.dlcMode || ctx.startState.zizhi > 153 || options.maxZi !== 154 ||
            targetIds.length + compatibleGroups.length < 3) return null;
        const wanted = new Set([...targetIds,...compatibleGroups.flat()]);
        if ([...wanted].some(id => engine.quality(id) !== 4)) return null;

        const {actionWash,actionOpen,actionReplace,traceAppend,routeFromNode} = root.PersonalWashRoutes;
        const {goal,missing,exchangeLocks} = root.PersonalWashSearch;
        const keyOf = root.WashSourceEngine.stateKey;
        const sources = new Map();
        const three = engine.at(153), four = engine.at(154);
        const known = state => state.talents.filter(id => wanted.has(id));
        const push = (node,next) => ({state:next.state,cost:node.cost+next.action.cost,
            trace:traceAppend(node.trace,next.action)});
        function remember(node,_held,event) {
            if (event !== 'same-name' || node.state.zizhi !== 153 || node.state.luckSeed == null ||
                node.cost >= options.maxTotalPills) return;
            const key = keyOf(node.state);
            if ((sources.get(key)?.cost ?? Infinity) > node.cost) sources.set(key,node);
        }

        function* search(incumbent, accept, progress) {
            let cap = Math.min(options.maxTotalPills,(incumbent?.totalPills ?? Infinity)-1);
            const metrics = {sources:0,prefixChecks:0,anchorChoices:0,matchedPity:0,opened:0,
                endpoints:0,starts:0,improvements:0};
            const report = message => progress({tactical:true,pityCarryMetrics:{...metrics},message});
            const bank = new Map();
            const room = (node,pills) => node.cost+pills<=cap && metrics.prefixChecks<PREFIX_CHECKS;
            function record(node) {
                const targets = goal(ctx,node.state);
                if (targets && node.cost <= cap) {
                    const route = routeFromNode({...ctx,targetIds:targets},node);
                    route.strategyLabel = '保底前留冲突脉与置换接力';
                    cap = node.cost-1;
                    metrics.improvements++;
                    accept(route);
                    return;
                }
                const purple = node.state.talents.filter(id => engine.quality(id)===4);
                for (const support of purple) {
                    const held = [...new Set([...known(node.state),support])];
                    if (held.length>=node.state.zizhi-150) continue;
                    const key = [keyOf(node.state),held.join(',')].join('/');
                    if ((bank.get(key)?.cost ?? Infinity) <= node.cost) continue;
                    bank.set(key,{...node,held,support});
                    metrics.endpoints++;
                }
            }
            function wash(node,held) {
                metrics.prefixChecks++;
                return push(node,actionWash(engine,node.state,held,MODE));
            }
            function expectedPurple(state,id) {
                const felt = {...state,talents:[id]};
                let seed = state.luckSeed;
                for (let i=0;i<32;i++) {
                    let talent;
                    [talent,seed] = three.draw(seed,true);
                    if (three.allowedAtState(talent,felt) && talent !== id) return talent;
                }
                return null;
            }
            function* free(start,anchor,carrier) {
                const seen = new Set([keyOf(start.state)]), queue=[start];
                let used=0;
                for (const node of queue) {
                    const {state}=node;
                    const wanting=known(state);
                    for (const pos of engine.replaceablePositions(state,state.talents)) {
                        if (used>=MAX_CHAIN || !room(node,0) || (node===start && state.talents[pos]!==carrier)) continue;
                        const keep=exchangeLocks(engine,state,pos,[...wanting,anchor]);
                        if (!engine.replaceablePositions(state,keep).includes(pos)) continue;
                        const next=push(node,actionReplace(engine,state,pos,MODE,keep));
                        metrics.prefixChecks++;
                        used++;
                        const key=keyOf(next.state);
                        if (seen.has(key)) continue;
                        seen.add(key);
                        queue.push(next);
                        record(next);
                        if (metrics.prefixChecks%128===0) yield;
                    }
                }
            }
            function* pad(start,anchor,carrier) {
                const opened=push(start,actionOpen(engine,start.state));
                metrics.opened++;
                for (let node=opened, turn=0; turn<=PADDING && room(node,0); turn++) {
                    yield* free(node,anchor,carrier);
                    if (!room(node,four.eat+3) || turn===PADDING) break;
                    node=wash(node,[anchor,carrier]);
                    if (metrics.prefixChecks%128===0) yield;
                }
            }
            function* prepare(begin,anchor,expected) {
                if (expected==null || engine.isShenmai(expected) ||
                    engine.talentType(anchor)!==engine.talentType(expected)) return;
                metrics.anchorChoices++;
                const maxTurns = Math.ceil((three.pity-begin.state.talLucky)/2)+1;
                for (let node=begin, turn=0; turn<maxTurns && room(node,three.eat+1); turn++) {
                    const next=wash(node,[anchor]);
                    if (node.state.luckSeed!==next.state.luckSeed) {
                        const position=next.state.talents.indexOf(expected);
                        if (engine.replaceablePositions(next.state,[anchor]).includes(position)) {
                            metrics.matchedPity++;
                            yield* pad(next,anchor,expected);
                        }
                        break;
                    }
                    // A natural purple resets the pity count and invalidates
                    // this short matched-anchor path.
                    if (next.state.talLucky<node.state.talLucky) break;
                    node=next;
                    if (metrics.prefixChecks%128===0) yield;
                }
            }

            const ordered=[...sources.values()].sort((a,b)=>a.cost-b.cost);
            const used=new Set();
            const starting=ordered.filter(node => {
                if (used.has(node.state.luckSeed)) return false;
                used.add(node.state.luckSeed);
                return true;
            }).slice(0,SOURCE_LIMIT);
            for (const source of starting) {
                metrics.sources++;
                for (let node=source; room(node,three.eat);) {
                    if (node.state.talLucky>=three.pity-PITY_MARGIN && node.state.talLucky<=three.pity) {
                        for (const id of node.state.talents.filter(id=>engine.quality(id)<4)) {
                            yield* prepare(node,id,expectedPurple(node.state,id));
                        }
                    }
                    const next=wash(node,[]);
                    if (next.state.luckSeed!==node.state.luckSeed) break;
                    node=next;
                    if (metrics.prefixChecks%128===0) yield;
                }
            }

            const families = new Map();
            for (const node of bank.values()) {
                if (node.cost>=cap) continue;
                const key=[node.support,known(node.state).join(','),Math.floor(node.cost/128)].join('/');
                const group=families.get(key)||[];
                group.push(node);
                families.set(key,group);
            }
            for (const group of families.values())
                group.sort((a,b)=>a.cost-b.cost || missing(ctx,a.state)-missing(ctx,b.state));
            const groups=[...families.values()].sort((a,b)=>a[0].cost-b[0].cost);
            const starts=[];
            for (let rank=0; starts.length<FINISH_LIMIT; rank++) {
                const old=starts.length;
                for (const group of groups) {
                    if (!group[rank]) continue;
                    starts.push(group[rank]);
                    if (starts.length>=FINISH_LIMIT) break;
                }
                if (old===starts.length) break;
            }
            metrics.starts=starts.length;
            report('已试算保底前留脉，正在核对后续路线。');
            if (!starts.length) return;
            yield* root.PersonalWashConflictWindows.iterate(ctx,cap,false,route=>{
                route.strategyLabel='保底前留冲突脉与置换接力';
                metrics.improvements++;
                accept(route);
            },()=>{}, {starts,carryPurple:true,workPerLayer:TAIL_CHECKS});
            report('保底前留脉与置换接力试算结束。');
        }
        return {remember,search};
    }
    root.PersonalWashPityCarry=Object.freeze({create});
})(self);
