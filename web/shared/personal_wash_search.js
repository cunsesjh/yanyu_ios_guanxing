(function (root) {
    'use strict';
    const actions = () => root.PersonalWashRoutes;
    const SourceEngine = root.WashSourceEngine.Engine;

    // The shared engine handles individual draws. Keep a rule set per
    // aptitude so opening a slot also switches the cost and pity threshold.
    class PersonalEngine extends SourceEngine {
        constructor(raw, options) {
            const rules = {...options, advancePerDraw:root.SequenceRules.washRC(raw)};
            super(root.TALENT_DATA, raw, {...rules, eligibleZi:154});
            this.raw = raw;
            this.rules = rules;
            this.levels = new Map();
        }
        at(zi) {
            if (!this.levels.has(zi)) {
                const config = root.ZZ_DATA[zi];
                if (!config) throw Error('无法读取该资质的洗脉规则');
                this.levels.set(zi, new SourceEngine(root.TALENT_DATA, this.raw, {
                    ...this.rules, eligibleZi:zi, slotCount:Number(config.num_talent),
                    pity:Number(config.bd_zz), eat:Number(config.eat_xisui),
                }));
            }
            return this.levels.get(zi);
        }
        isAllowedAt(id, zi, state) {
            const engine = this.at(zi);
            return state ? engine.allowedAtState(id, state) : engine.isAllowedAt(id, zi);
        }
        allowedForState(state, zi=state.zizhi) {
            return this.at(zi).allowedForState(state, zi);
        }
        wash(state, positions) {
            return this.at(state.zizhi).wash(state, positions);
        }
        replace(state, position, locks) {
            return this.at(state.zizhi).replace(state, position, locks);
        }
    }
    const createEngine = (raw, options={}) => new PersonalEngine(raw,options);

    function context(input) {
        const raw = input.initialState;
        const engine = createEngine(raw,
            {dlcMode:!!input.dlcMode, eligibleTalentIds:input.eligibleTalentIds});
        return {...input, engine, startState:engine.initialState(raw)};
    }
    function goal(ctx, state) {
        if (!ctx.targetIds.every(id => state.talents.includes(id))) return null;
        const ids = ctx.targetIds.slice();
        for (const group of ctx.compatibleGroups || []) {
            const id = group.find(value => state.talents.includes(value));
            if (id == null) return null;
            ids.push(id);
        }
        return [...new Set(ids)];
    }
    // Required talents and mutually disjoint unsatisfied groups each need a
    // different slot. This is a lower bound even for overlapping external inputs.
    function fitsSlots(ctx) {
        const used = new Set(ctx.targetIds);
        let needed = used.size;
        for (const group of ctx.compatibleGroups || []) {
            if (group.some(id => used.has(id))) continue;
            needed++;
            for (const id of group) used.add(id);
        }
        return needed <= ctx.engine.slotCountFor(ctx.options.maxZi);
    }
    function apply(ctx, state, move) {
        const {engine} = ctx;
        if (move.type === 'open') {
            if (state.zizhi >= ctx.options.maxZi) throw Error('路线需要开槽，超出所选范围');
            return actions().actionOpen(engine,state);
        }
        if (move.type === 'exchange') {
            return actions().actionReplace(engine, state, move.pos, 'window-exchange', move.keep);
        }
        if (move.keep.length >= engine.slotCountFor(state.zizhi)) throw Error('没有可洗的空槽');
        return actions().actionWash(engine, state, move.keep, 'personal-wash');
    }
    // For a fixed position, locks only enable the exchange. The result depends
    // on the state and position. Infer an enabling lock for abbreviated exports.
    function exchangeLocks(engine, state, pos, held = []) {
        const carrier = state.talents[pos];
        const keep = state.talents.filter(id => id !== carrier && held.includes(id));
        if (engine.replaceablePositions(state,keep).includes(pos)) return keep;
        const anchor = state.talents.slice(0,pos).find(id => engine.quality(id) < 4
            && engine.talentType(id) === engine.talentType(carrier));
        if (anchor != null) keep.push(anchor);
        return keep;
    }

    function missing(ctx, state) {
        const {talents} = state;
        let count = ctx.targetIds.filter(id => !talents.includes(id)).length;
        for (const group of ctx.compatibleGroups || []) {
            if (!group.some(id => talents.includes(id))) count++;
        }
        return count;
    }

    // Check the zero-pill exits first when the current field lacks one goal.
    // The same purple name can return with a different luck seed.
    function finishByExchange(ctx, start, held, limit = 16) {
        const {engine} = ctx;
        const positions = engine.replaceablePositions(start.state, start.state.talents);
        if (!positions.length || limit <= 0) return {checked:0};
        const queue = [start];
        const keyOf = root.WashSourceEngine.stateKey;
        const seen = new Set([keyOf(start.state)]);
        let checked = 0;
        for (const node of queue) {
            const {state} = node;
            const exits = node === start ? positions : engine.replaceablePositions(state, state.talents);
            for (const pos of exits) {
                if (checked >= limit) return {checked};
                const locks = exchangeLocks(engine, state, pos, held);
                const result = actions().actionReplace(engine, state, pos, 'finish-exchange', locks);
                checked++;
                const key = keyOf(result.state);
                if (seen.has(key)) continue;
                seen.add(key);
                const next = {state:result.state, cost:node.cost,
                    trace:actions().traceAppend(node.trace, result.action)};
                if (goal(ctx, next.state)) return {checked, node:next};
                queue.push(next);
            }
        }
        return {checked};
    }
    function route(ctx, moves, kind) {
        let state = ctx.startState, cost = 0, trace = null;
        for (const move of moves) {
            const next = apply(ctx, state, move);
            state = next.state;
            cost += next.action.cost;
            trace = actions().traceAppend(trace, next.action);
        }
        const targetIds = goal(ctx, state);
        if (!targetIds || cost > ctx.options.maxTotalPills) throw Error('回放未达目标或丹耗超过预算');
        return {...actions().routeFromNode({...ctx, targetIds}, {state,cost,trace,serial:0}), kind};
    }
    // Accept action text only. The selected snapshot supplies every seed,
    // price, lock position and target. Never trust totals stated in a file.
    function replayText(ctx, text) {
        const md = text.includes('## 照着操作');
        const rows = md ? text.split('## 照着操作')[1].split(/^最终槽位[：:]/m)[0]
            : text;
        let state = ctx.startState, keep = [], cost = 0;
        const path = [];
        const names = value => [...value.matchAll(/「([^」]+)」/g)].flatMap(m => m[1].split('、'));
        const ids = labels => labels.map(label => {
            const id = state.talents.find(id => ctx.engine.name(id) === label.trim());
            if (id == null) throw Error('当前槽位没有「' + label + '」');
            return id;
        });
        function advance(move) {
            const next = apply(ctx,state,move);
            state = next.state;
            cost += next.action.cost;
            if (cost > ctx.options.maxTotalPills) throw Error('参考路线超出丹预算');
            path.push(move);
        }
        for (const line of rows.split(/\r?\n/).map(s=>s.trim()).filter(Boolean)) {
            if (/^(?:\d+[.、]\s*)?\d槽起手/.test(line)) {
                if (Number(line.match(/(\d)槽起手/)[1]) !== ctx.engine.slotCountFor(state.zizhi)) throw Error('起始槽数不一致');
                continue;
            }
            if (line.includes('当前锁定') || line.includes('当前未锁定')) { keep = ids(names(line)); continue; }
            const wash = line.match(/(?:连续洗脉|本段洗髓|洗)\s*(\d+)\s*次/);
            if (wash) {
                if (!md) {
                    const plain = line.match(/(?:^|\s)锁定\s*([^「，：]+)，洗\s*\d+\s*次/);
                    const preserved = line.match(/洗髓时保留[：:]\s*([^；。（]+)/);
                    if (line.includes('本段洗髓')) keep = preserved ? ids(preserved[1].split('、')) : [];
                    else keep = ids(plain ? plain[1].split('、') : names(line.split('连续洗脉')[0].split(/[：:]/).at(-1)));
                }
                const count = Number(wash[1]);
                if (count > 20000) throw Error('单步洗数过大');
                for (let i=0;i<count;i++) advance({type:'wash',keep});
                const hit = line.match(/出现「([^」]+)」/);
                if (hit) ids([hit[1]]);
            }
            const ex = line.match(/将「([^」]+)」置换为「([^」]+)」|置换「([^」]+)」，应得到「([^」]+)」|置换\s+([^→：]+?)\s*→\s*([^：:（]+?)\s*[：:（]/);
            if (ex) {
                const [from] = ids([ex[1] || ex[3] || ex[5]]), pos = state.talents.indexOf(from);
                const plainLocks = line.match(/[：:；]锁定([^；：:]+?)(?:后置换|；置换)/);
                const explicit = names(line.split('置换「')[0]);
                let locks;
                if (plainLocks && ex[5]) locks = ids(plainLocks[1].split('、'));
                else if (ex[3] && explicit.length) locks = ids(explicit);
                else locks = exchangeLocks(ctx.engine,state,pos,md ? keep : []);
                advance({type:'exchange',pos,keep:locks});
                if (ctx.engine.name(state.talents.at(-1)) !== (ex[2] || ex[4] || ex[6]).trim()) throw Error('置换结果不同，存档可能已推进');
            }
            if (wash || ex) continue;
            const opening = line.match(/(?:开启第\s*|开)([1-4]|四)\s*(槽|脉)/);
            if (opening) {
                const n = opening[1];
                if ((n === '四' ? 4 : Number(n)) !== state.zizhi-149) throw Error('开槽步骤与起点不一致');
                advance({type:'open'}); continue;
            }
            if (/^\d+[.、]/.test(line) && !/核对最终目标|确认最终槽位/.test(line)) throw Error('无法识别步骤：' + line.slice(0,55));
        }
        return route(ctx,path,'personal-reference');
    }

    function reference(ctx, text) {
        const blocks = text.includes('## 照着操作') ? [text]
            : text.trim().split(/(?=^路线\s+\d+[：:])/m).filter(part => part.trim());
        let best = null, firstError;
        for (const block of blocks) {
            try {
                const candidate = replayText(ctx, block);
                if (!best || candidate.totalPills < best.totalPills) best = candidate;
            } catch (error) { firstError ??= error; }
        }
        if (!best) throw firstError || Error('参考路线为空');
        return best;
    }
    root.PersonalWashSearch = Object.freeze({
        createEngine, context, goal, fitsSlots, apply, exchangeLocks, missing, finishByExchange, route, reference,
    });
})(self);
