// Compare the personal worker with a small independent enumeration of engine operations.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
global.self = global;
global.importScripts = (...files) => files.forEach(file => vm.runInThisContext(
    fs.readFileSync(path.join(__dirname, '../web/shared', file), 'utf8'), {filename:file}));
importScripts('personal_wash_worker.js');

const raw = {seed:12345, born_talent_rc:7, save_version:73576, zizhi:153, role_id:10044, salt:278440,
    role_level:100, sex:1, vip:2, role_stats:{}, global_vars:{}, talents:[], tal_lucky:100000};
function input(initialState, targetIds, compatibleGroups, budget, maxZi) {
    return {initialState,targetIds,compatibleGroups,options:{maxTotalPills:budget,maxZi}};
}
async function run(job) {
    const messages = [];
    global.postMessage = message => messages.push(message);
    await self.onmessage({data:{type:'search',input:job,requestId:1}});
    assert.ok(!messages.some(m => m.type === 'error'), JSON.stringify(messages.at(-1)));
    return messages.find(m => m.type === 'result').result;
}
// Use a FIFO worklist with repeated cost relaxation. For exchange try every
// lock/position pair, without the production graph's deduplication by position.
function enumerate(initial, budget, maxZi) {
    const engine = PersonalWashSearch.createEngine(initial);
    const queue = [], visited = new Map();
    function visit(state,cost) {
        const key = JSON.stringify(state);
        if (cost > budget || (visited.get(key) ?? Infinity) <= cost) return;
        visited.set(key,cost);
        queue.push({state,cost});
    }
    visit(engine.initialState(initial),0);
    for (let i=0;i<queue.length;i++) {
        const {state,cost} = queue[i];
        if (state.zizhi < maxZi) visit({...state,zizhi:state.zizhi+1},cost);
        for (let mask=0;mask<2**state.talents.length;mask++) {
            const positions = state.talents.map((_,index)=>index).filter(index=>(1<<index)&mask);
            if (positions.length < engine.slotCountFor(state.zizhi)) {
                const result = engine.wash(state,positions);
                visit(result.state,cost + result.cost);
            }
            const ids = positions.map(index=>state.talents[index]);
            for (const index of engine.replaceablePositions(state,ids))
                visit(engine.replace(state,index,ids).state,cost);
        }
    }
    return queue;
}
function report(route) {
    return '路线 1：' + route.totalPills + ' 丹\n' +
        route.steps.map((s,i)=>(i+1)+'. '+s.label+'：'+s.detail).join('\n');
}
async function checkStrategyWorkflow() {
    const engine = PersonalWashSearch.createEngine(raw);
    const once = engine.wash(engine.initialState(raw),[]);
    const purple = once.state.talents.find(id=>engine.quality(id)===4);
    assert.ok(purple);
    for (const cap of [once.cost - 1, once.cost]) {
        const job = input(raw,[purple],[],cap,raw.zizhi);
        const messages = [];
        global.postMessage = m => messages.push(m);
        await self.onmessage({data:{type:'search',input:job,requestId:1}});
        const last = messages.at(-1);
        assert.equal(last.type,'result',last.error);
        assert.ok(messages.some(m => m.progress?.layers === 7 && m.progress.layer === 1));
        assert.equal(last.result.routes.length, cap === once.cost ? 1 : 0);
        if (cap === once.cost) assert.equal(last.result.routes[0].totalPills,cap);
    }
}
function checkConstructionReplay() {
    const held = 271;
    const initial = {...raw, talents:[{id:held,locked:true}], luck_seed:77, luck_seed_inited:true};
    const engine = PersonalWashSearch.createEngine(initial);
    const hit = engine.wash(engine.initialState(initial), [0]);
    const purple = hit.state.talents.find(id => id !== held && engine.quality(id) === 4);
    assert.ok(purple);
    const step = {type:'lock', id:purple, locks:[held], washes:1, cost:hit.cost, field:hit.state.talents};
    const job = input(initial,[held],[[purple]],hit.cost,153);
    const ctx = PersonalWashSearch.context(job);
    function check(steps, cap) {
        const r = PersonalWashSeedConstruction.replay(ctx,{steps,cost:hit.cost,washes:1},153,cap);
        return r ? [r] : [];
    }
    const [valid] = check([step],hit.cost);
    assert.equal(valid.totalPills,hit.cost);
    assert.deepEqual(valid.finalTalents.map(t=>t.id),hit.state.talents);
    assert.equal(check([step],hit.cost-1).length,0);
    assert.equal(check([{...step,field:[]}],hit.cost).length,0);
    assert.equal(check([{type:'upgrade',toZi:154,washes:0,cost:0,field:[held]},step],hit.cost).length,0);
}
function checkSeedPlanner() {
    const initial = {...raw, tal_lucky:0};
    const ids = [271,250];
    const ctx = PersonalWashSearch.context(input(initial,ids,[],4800,154));
    const plan = PersonalWashSeedPlanner.create(ctx);
    const params = {zi0:153, lead:16, n:0, maxWash:1400, budget:4800};
    const personal = plan(ids,params);
    assert.ok(personal?.steps.some(step=>step.type==='exchange'));
    const verified = PersonalWashSeedConstruction.replay(ctx,personal,153,personal.cost);
    assert.ok(verified?.verified);
    assert.equal(verified.totalPills,personal.cost);
    assert.equal(verified.totalWashes,personal.washes);
    assert.equal(plan(ids,{...params,budget:personal.cost-1}),null);
}
function checkContinuedCheckpoints() {
    // The first step swaps a purple for the same name. It leaves no goal
    // in the field, but its new luck seed is part of the later route.
    const carrier = 264;
    const cases = [
        {seed:454,goal:262,cap:3,maxZi:153,slots:[3]},
        {seed:454,goal:262,cap:2,maxZi:153},
        {seed:1150,goal:268,cap:5,maxZi:154,slots:[3,4]},
        {seed:1150,goal:268,cap:4,maxZi:154},
        {seed:1150,goal:268,cap:5,maxZi:153},
    ];
    for (const {seed,goal,cap,maxZi,slots} of cases) {
        const initial = {...raw,seed,tal_lucky:0,luck_seed:118,luck_seed_inited:true,
            talents:[184,211,carrier].map(id=>({id}))};
        const ctx = PersonalWashSearch.context(input(initial,[goal],[],cap,maxZi));
        const next = PersonalWashRoutes.actionReplace(ctx.engine,ctx.startState,2,'test',[211]);
        assert.equal(next.action.addedId,carrier);
        assert.notEqual(next.state.luckSeed,ctx.startState.luckSeed);
        assert.equal(PersonalWashSearch.goal(ctx,next.state),null);
        const checkpoint = {state:next.state,cost:0,trace:PersonalWashRoutes.traceAppend(null,next.action)};
        const pool = PersonalWashConflictWindows.createCheckpointPool(ctx);
        pool.remember(checkpoint,[],'same-name',carrier);
        const starts = pool.starts(cap);
        assert(starts.some(node=>node.held.length===0));
        assert(starts.some(node=>node.held.includes(carrier)));
        let route;
        for (const _ of PersonalWashConflictWindows.iterate(ctx,cap,false,r=>{route=r;},()=>{},{starts})) {}
        if (slots) {
            assert.equal(route?.totalPills,cap);
            assert.deepEqual(route.slotPath,slots);
            assert.equal(route.exchangeCount,1);
            assert.equal(route.totalWashes,1);
            assert(route.verified);
        } else {
            assert.equal(route,undefined);
        }
    }
}

async function checkFourthAllocation() {
    const required = [271,272,250], choices = [264,268,269];
    const ctx = PersonalWashSearch.context(input(raw,required,[choices],80,154));
    const portfolio = PersonalWashCompatible.create(ctx);
    const add = (zizhi,talents,cost) =>
        portfolio.observe({state:{...ctx.startState,zizhi,talents},cost,trace:{}});
    add(153,[264],12);
    add(154,[271,272,268],30);
    add(154,[271,250],17);
    add(154,[271,264],21);
    add(154,[271,272,264],50);
    add(154,[271,250,269],75);
    const probes = [], tails = [], real = global.PersonalWashConflictWindows;
    const routes = global.PersonalWashRoutes;
    // Isolate the allocator from the draws. Waiting here should consume the
    // simulated price and leave each candidate's held goals unchanged.
    global.PersonalWashRoutes = {...routes, actionWash(engine,state,keep) {
        const cost = engine.at(state.zizhi).eat + Math.max(0, 2*keep.length-1);
        return {state,action:{cost}};
    }};
    global.PersonalWashConflictWindows = {
        *iterate(searchCtx,cap,_nearby,_accept,_report,settings) {
            probes.push({id:searchCtx.targetIds.at(-1),cap,starts:settings.starts,work:settings.workPerLayer});
            yield;
        },
    };
    try {
        await portfolio.search({totalPills:70},()=>assert.fail('unexpected route'),()=>{},async ()=>{},
            async (raw,ids,options)=>{tails.push({raw,ids,options});return {route:null};});
    } finally {
        global.PersonalWashConflictWindows=real;
        global.PersonalWashRoutes=routes;
    }
    assert.deepEqual(probes.map(job=>job.id),choices);
    assert(probes.every(job=>job.cap===69 && job.work===probes[0].work));
    assert(probes[0].starts.some(node=>node.state.zizhi===153 && node.held.includes(264)));
    assert(probes[0].starts.some(node=>node.cost===21 && node.held.includes(264)));
    assert(probes.every(job=>job.starts.every(node=>node.cost<=job.cap)));
    assert.deepEqual(tails.map(job=>job.ids.at(-1)),choices);
    assert.equal(tails[1].options.budget,69-30);
    assert(tails[1].raw.talents.some(t=>t.id===268 && t.locked));
    const cold = [];
    const incumbent = {totalPills:70,finalTalents:required.concat(269).map(id=>({id}))};
    await PersonalWashTactical.search(ctx,incumbent,()=>assert.fail('unexpected route'),()=>{},
        async (_raw,ids,options)=>{cold.push({ids,options});return {route:null};});
    assert.equal(cold.length,choices.length);
    assert(cold.every(job=>job.options.limits.maxWashSteps===cold[0].options.limits.maxWashSteps));
}

function checkPityStarts() {
    const initial = {...raw, seed:46, tal_lucky:0, talents:[184,211,174].map(id=>({id}))};
    const engine = PersonalWashSearch.createEngine(initial);
    initial.tal_lucky = engine.at(153).pity - 3;
    const budget = 22;
    const ctx = PersonalWashSearch.context(input(initial,[271,272,250],[],budget,153));
    const search = PersonalWashPity.collect(ctx,budget,()=>{});
    let result;
    do { result = search.next(); } while (!result.done);
    const starts = result.value;
    assert(starts.length > 1);
    const decisions = new Set();
    for (const start of starts) {
        const recorded = [];
        for (let trace = start.trace; trace; trace = trace.previous) recorded.push(trace.action);
        let state = ctx.startState, spent = 0;
        for (const action of recorded.reverse()) {
            decisions.add(action.keepIds.length);
            assert(action.keepIds.length <= 1);
            const next = PersonalWashSearch.apply(ctx,state,{type:'wash',keep:action.keepIds});
            spent += next.action.cost;
            state = next.state;
        }
        assert.equal(spent,start.cost);
        assert(spent <= budget && state.luckSeed != null);
        assert.equal(WashSourceEngine.stateKey(state),WashSourceEngine.stateKey(start.state));
    }
    assert.deepEqual(decisions,new Set([0,1]));
    assert.deepEqual(PersonalWashPity.collect(ctx,2,()=>{}).next(),{done:true,value:[]});
}

function checkPriorityFinish() {
    const initial = {...raw,zizhi:154,luck_seed:118,luck_seed_inited:true,
        talents:[211,184,171,264].map(id => ({id}))};
    const ctx = PersonalWashSearch.context(input(initial,[184,171,271],[],0,154));
    const start = {state:ctx.startState,cost:0,trace:null};
    assert.equal(PersonalWashSearch.missing(ctx,start.state),1);
    const prefix = PersonalWashSearch.finishByExchange(ctx,start,[184,171],4);
    assert.equal(prefix.checked,4);
    assert.equal(prefix.node,undefined);
    const complete = PersonalWashSearch.finishByExchange(ctx,start,[184,171],5);
    assert.equal(complete.checked,5);
    const route = PersonalWashRoutes.routeFromNode(ctx,complete.node);
    assert.ok(route.verified);
    assert.equal(route.totalPills,0);
    assert.equal(route.exchangeCount,5);
    assert.deepEqual(PersonalWashSearch.reference(ctx,report(route)).finalState,route.finalState);
}

function checkThreeTargetReverseSearch() {
    const initial = {...raw,seed:118,tal_lucky:0,luck_seed:118,luck_seed_inited:true};
    const options = PersonalWashTactical.boundedOptions(2000,12000,true);
    options.runtime.reverseTailOrders = 2;
    const result = WashSearchV2.search(initial,[271,272,250],options);
    assert(result.metrics.reverseTailOrders > 0);
}

function checkRefineCost() {
    const ordinary = 211;
    const initial = {...raw,talents:[{id:ordinary}]};
    const engine = PersonalWashSearch.createEngine(initial);
    const expensive = engine.wash(engine.initialState(initial),[0]);
    const target = expensive.state.talents.find(id => engine.quality(id) === 4);
    assert(target);
    const job = input(initial,[target],[],expensive.cost,153);
    const ctx = PersonalWashSearch.context(job);
    const incumbent = PersonalWashSearch.route(ctx,[{type:'wash',keep:[ordinary]}],'fixture');
    let improvement;
    for (const _ of PersonalWashRefine.search(ctx,incumbent,route => {improvement=route;},()=>{})) {}
    assert(improvement?.verified);
    assert.equal(improvement.totalPills,incumbent.totalPills - 1);
    assert.equal(PersonalWashSearch.reference(ctx,report(improvement)).totalPills,improvement.totalPills);
}

async function checkBridgeChoices() {
    const carrier = 264;
    const initial = {...raw,zizhi:154,luck_seed:118,luck_seed_inited:true,
        talents:[211,184,171,carrier].map(id => ({id}))};
    const ctx = PersonalWashSearch.context(input(initial,[271,272,250],[],80,154));
    const swapped = PersonalWashRoutes.actionReplace(ctx.engine,ctx.startState,3,'fixture',[211]);
    assert.equal(swapped.action.addedId,carrier);
    const point = {state:swapped.state,cost:0,trace:PersonalWashRoutes.traceAppend(null,swapped.action)};
    const bridge = PersonalWashBridge.create(ctx);
    bridge.remember({...point,cost:89},[],'same-name',carrier);
    bridge.remember(point,[],'same-name',carrier);
    const jobs = [];
    await bridge.search({totalPills:70},()=>assert.fail('unexpected improvement'),()=>{},async()=>{},
        async (start,ids,options) => {
            jobs.push({ids,options,carried:start.talents.some(t => t.id === carrier && t.locked)});
            return {route:null};
        });
    assert.equal(jobs.length,2);
    assert.deepEqual(new Set(jobs.map(job => job.carried)),new Set([true,false]));
    assert(jobs.every(job => job.options.budget === 69 && job.options.runtime.chainSearch));
}

function checkFourthWarmReplay() {
    const held = [271,250];
    const initial = {...raw,zizhi:154,talents:held.map(id=>({id}))};
    const engine = PersonalWashSearch.createEngine(initial);
    const next = PersonalWashRoutes.actionWash(engine,engine.initialState(initial),held,'test');
    const third = next.state.talents.find(id=>!held.includes(id) && engine.quality(id)===4);
    assert.ok(third);
    const ctx = PersonalWashSearch.context(input(initial,[...held,third],[],next.action.cost,154));
    const prefix = {state:next.state,held,cost:next.action.cost,trace:PersonalWashRoutes.traceAppend(null,next.action)};
    const warmRaw = PersonalWashTactical.rawAt(ctx,prefix);
    const key = WashSourceEngine.stateKey;
    assert.equal(key(engine.initialState(warmRaw)),key(next.state));
    const tail = {steps:[],washes:0,pills:0,finalEngineStateKey:key(next.state)};
    const route = PersonalWashTactical.replay(ctx,tail,154,prefix);
    assert.ok(route?.verified);
    assert.equal(route.totalPills,prefix.cost);
    assert.equal(route.totalWashes,1);
    assert.equal(PersonalWashTactical.replay(ctx,{...tail,pills:1},154,prefix),null);
    const belowBudget = {...ctx,options:{...ctx.options,maxTotalPills:prefix.cost-1}};
    assert.equal(PersonalWashTactical.replay(belowBudget,tail,154,prefix),null);
}

async function checkAdditionalBranches() {
    const initial = {...raw,talents:[{id:271}]};
    const engine = PersonalWashSearch.createEngine(initial);
    const roll = engine.wash(engine.initialState(initial),[0]);
    const other = roll.state.talents.find(id=>id!==271 && engine.quality(id)===4);
    const ctx = PersonalWashSearch.context(input(initial,[271,other],[],roll.cost,153));
    const real = global.AnchorRoutePlanner;
    const source = {key:'test-1',id:271}, second = {key:'test-2',id:other};
    const found = {verified:true,cost:roll.cost,washes:1,steps:[{type:'wash',count:1,keepIds:[271],
        after:{cost:roll.cost,zi:153,state:roll.state}}]};
    global.AnchorRoutePlanner = {scan:()=>[source,second],usableSources:()=>[source],
        search:(_raw,_anchors,_source,_pad,opts)=>opts.shouldCancel ? {sequence:{pool:[271,other],fixedLuck:true}}
            : {routes:[found]}};
    let winner;
    try {
        for (const _ of PersonalWashAnchor.search(ctx,roll.cost,r=>{winner=r;},()=>{})) {}
        assert.equal(winner.totalPills,roll.cost);
        for (const _ of PersonalWashAnchor.search(ctx,roll.cost-1,()=>assert.fail('over budget'),()=>{})) {}
    } finally {global.AnchorRoutePlanner=real;}
    const jobs=[];
    const grouped=PersonalWashSearch.context(input(raw,[271,250],[[262,264,276]],70,154));
    const incumbent={totalPills:50,finalTalents:[271,250,276].map(id=>({id}))};
    await PersonalWashTactical.search(grouped,incumbent,()=>assert.fail(),()=>{},async (_raw,ids,options)=>{
        jobs.push({ids,work:options.limits.maxExpandedNodes,cap:options.budget});
        return {route:null};
    });
    assert.deepEqual(jobs.map(j=>j.ids.at(-1)),[276,262,264]);
    assert(jobs.every(j=>j.cap===49 && j.work>0));
    assert(jobs[0].work>jobs[1].work && jobs[1].work===jobs[2].work);
}
async function checkUpstreamReplay() {
    const held = [271, 250];
    const initial = {...raw, zizhi:154, talents:held.map(id => ({id}))};
    const engine = PersonalWashSearch.createEngine(initial);
    const firstWash = engine.wash(engine.initialState(initial), [0, 1]);
    const third = firstWash.state.talents.find(id => !held.includes(id) && engine.quality(id) === 4);
    assert.ok(third);
    const goals = [...held, third];
    const ctx = PersonalWashSearch.context(input(initial, goals, [], firstWash.cost, 154));
    const {route:candidate} = WashSearchV2.search(initial,goals,{budget:firstWash.cost,stopOnFirstRoute:true});
    assert.ok(candidate,'shared search must return a candidate the personal worker can replay');
    const winners=[];
    await PersonalWashTactical.search(ctx,null,route=>winners.push(route),()=>{},async ()=>({route:candidate}));
    assert.equal(winners[0].totalPills,firstWash.cost);
    assert.deepEqual(winners[0].finalTalents.map(t=>t.id),firstWash.state.talents);
    assert.equal(PersonalWashTactical.replay(ctx,{...candidate,finalEngineStateKey:'invalid'},154),null);
    assert.equal(PersonalWashTactical.replay(ctx,{...candidate,pills:candidate.pills+1},154),null);
}
async function main() {
    checkContinuedCheckpoints();
    await checkFourthAllocation();
    checkPityStarts();
    checkPriorityFinish();
    checkThreeTargetReverseSearch();
    checkRefineCost();
    await checkBridgeChoices();
    checkFourthWarmReplay();
    // 青龙白虎 raises 54 Con above the 60 required for 五蕴皆空.
    const thresholdRole = {ID:1, Type:1, Sex:1, Level:100, ZiZhi:154, BornCon:54, Talents:[]};
    for (const [talents, eligible] of [[[],false],[[252],true]]) {
        let reply;
        global.postMessage = message => { reply = message; };
        const snapshot = {...raw, zizhi:154, role_id:1, role_raw:thresholdRole, talents};
        await self.onmessage({data:{type:'inspect', raw:snapshot, requestId:1}});
        assert.equal(reply.type, 'summary', reply.error);
        assert.equal(reply.summary.allowed.includes(239), eligible);
    }
    await checkStrategyWorkflow();
    checkConstructionReplay();
    checkSeedPlanner();
    await checkAdditionalBranches();
    await checkUpstreamReplay();
    for (const save_version of [73419,73576]) {
        const initial={...raw,save_version,tal_lucky:0};
        const engine=PersonalWashSearch.createEngine(initial);
        const state=engine.initialState(initial);
        const after=engine.wash(state,[]).state;
        assert.equal(after.bornRC>state.bornRC,save_version>=73420,'personal route must use the imported save version');
    }
    let checks = 0;
    const engine = PersonalWashSearch.createEngine(raw);
    const carrier = engine.purpleIds.find(id=>!engine.isShenmai(id) &&
        [...engine.allowed].some(low=>engine.quality(low)<4 && engine.talentType(low)===engine.talentType(id)));
    const low = [...engine.allowed].find(id=>engine.quality(id)<4 && engine.talentType(id)===engine.talentType(carrier));
    const pair = [low,carrier].map(id=>({id,locked:false}));
    for (const initial of [raw,{...raw,seed:19,zizhi:150},{...raw,seed:722,talents:pair}]) {
        for (const maxZi of [initial.zizhi,154]) {
            const budget = initial.talents.length ? 5 : 6;
            const rows = enumerate(initial,budget,maxZi);
            const blues = [...new Set(rows.flatMap(r=>r.state.talents))].filter(id=>engine.quality(id)===4);
            const sets = blues.slice(0,4).map(id=>[[id],[]]);
            sets.push([[271],[]], [[],[[271,272]]]);
            if (blues.length>1) sets.push([[blues[0]],[[blues[1],271].filter(id=>id!==blues[0])]]);
            for (const [required,groups] of sets) {
                const matches = rows.filter(({state:s})=>required.every(id=>s.talents.includes(id))
                    && groups.every(group=>group.some(id=>s.talents.includes(id))));
                const minimum = Math.min(...matches.map(r=>r.cost));
                for (const cap of new Set([budget,Math.max(0,Math.min(budget,minimum-1))])) {
                    const job = input(initial,required,groups,cap,maxZi);
                    const result = await run(job);
                    assert.equal(result.routes.length,minimum<=cap ? 1 : 0,
                        JSON.stringify({start:initial.zizhi,seed:initial.seed,required,groups,cap,maxZi,minimum}));
                    if (minimum<=cap) {
                        const route = result.routes[0];
                        assert.equal(route.totalPills,minimum);
                        assert.ok(route.verified && !route.verifiedOptimal);
                        const imported = PersonalWashSearch.reference(PersonalWashSearch.context(job),report(route));
                        assert.equal(imported.totalPills,minimum);
                    }
                    checks++;
                }
            }
        }
    }
    // A compatible non-goal purple can be exchanged twice with no paid wash.
    let chained = false;
    for (let seed=1;seed<=300 && !chained;seed++) {
        const start={...raw,seed,zizhi:154,talents:[248,249,250].map(id=>({id}))};
        const states=enumerate(start,0,154);
        const original=start.talents.map(t=>t.id);
        const goal=states.find(({state})=>state.talents.filter(id=>!original.includes(id)).length>=2);
        if (!goal) continue;
        const result=await run(input(start,goal.state.talents,[],0,154));
        assert.equal(result.routes[0].totalPills,0);
        assert.ok(result.routes[0].exchangeCount>=2);
        chained=true;
    }
    assert.ok(chained);
    // With these synthetic rolls only the last slot can be exchanged. The
    // target is the fifth draw; two same-name exchanges advance the luck RNG.
    const startChain = {...raw,zizhi:154,luck_seed:118,luck_seed_inited:true,
        talents:[211,184,171,264].map(id => ({id}))};
    const chainJob = input(startChain,[271],[],0,154);
    const [five] = (await run(chainJob)).routes;
    assert.ok(five.verified);
    assert.equal(five.totalPills,0);
    assert.equal(five.totalWashes,0);
    assert.equal(five.exchangeCount,5);
    assert.deepEqual(five.steps.filter(s => s.type === 'exchange').map(s => s.after.talents.at(-1).id),
        [264,267,264,264,271]);
    const abbreviated = report(five).replace(/锁定「[^」]+」，置换「/g,'点击置换「');
    const replayCtx = PersonalWashSearch.context(chainJob);
    const invalid = abbreviated.replace(/应得到「[^」]+」/,'应得到「错误的天赋」');
    assert.throws(() => PersonalWashSearch.reference(replayCtx,invalid),/置换结果不同/);
    const replayed = PersonalWashSearch.reference(replayCtx,invalid + '\n\n' + abbreviated.replace('路线 1','路线 2'));
    assert.equal(replayed.exchangeCount,5);
    assert.deepEqual(replayed.finalState,five.finalState);
    console.log('PASS',checks,'budget / goal comparisons, seven-layer workflow, five free exchanges and text replay');

    // Optional local replay: SAVE CHARACTER ROUTE... . No private fixture is bundled.
    const [savePath,roleName,...files] = process.argv.slice(2);
    if (!savePath) return;
    const save = JSON.parse(fs.readFileSync(savePath,'utf8'));
    const role = [save.MainRole,...Object.values(save.Roles)].find(r=>r?.Name===roleName);
    const start = AutoWash2Model.snapshot(save,role);
    for (const file of files) {
        const text = fs.readFileSync(file,'utf8');
        const ctx = PersonalWashSearch.context(input(start,[],[],20000,154));
        const route = PersonalWashSearch.reference(ctx,text);
        const ids = route.finalTalents.map(t=>t.id);
        const withTargets = PersonalWashSearch.context(input(start,ids,[],route.totalPills,154));
        const verified = PersonalWashSearch.reference(withTargets,text);
        assert.ok(verified.verified);
        assert.equal(PersonalWashSearch.reference(withTargets,report(verified)).totalPills,verified.totalPills);
        console.log(roleName,verified.totalPills,verified.totalWashes,verified.finalTalents.map(t=>t.name).join('、'));
    }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
