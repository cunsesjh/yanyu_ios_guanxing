#!/usr/bin/env node
'use strict';

const J = require('./jump_seed_search');

function chainFromSeed(engine, seed) {
    const chain = [];
    let luck = Number(seed);
    for (let index = 0; index < 15; index++) {
        const [id, next] = engine.draw(luck, true);
        chain.push({
            id,
            allowed: engine.allowed.has(id),
            nextSeed: next,
        });
        luck = next;
    }
    return chain;
}

function replayInterval(raw, entry, seed, options, conflict) {
    const o = options || {};
    const zizhi = Number(seed.zizhi || entry.zizhi);
    const engine = J.engineFor(o.context, raw, zizhi);
    let state = Object.assign({}, entry.state, {
        talents: entry.state.talents.slice(),
        zizhi,
    });
    const actions = seed.actions || [];
    const byWash = new Map();
    for (const action of actions) {
        byWash.set(Number(action.wash), action);
    }
    const keepIds = seed.branchKeepIds || [];
    let ordinaryCount = Number(entry.ordinaryCount) || 0;
    let lastOrdinary = Number(entry.lastOrdinary) || 0;
    let pills = Number(entry.pills) || 0;
    let attempted = false;
    for (let wash = Number(entry.wash) + 1;
        wash <= Number(seed.preludeWashes); wash++) {
        const action = byWash.get(wash);
        const lockIds = keepIds.filter(id =>
            state.talents.includes(id)
        );
        if (action) {
            if (Number.isInteger(action.position)) {
                if (state.talents[action.position] != null) {
                    lockIds.push(Number(
                        state.talents[action.position]
                    ));
                }
            } else if (action.id != null) {
                lockIds.push(Number(action.id));
            }
            for (const id of action.lockIds || []) {
                lockIds.push(Number(id));
            }
        }
        if (conflict && Number(conflict.wash) === wash
            && state.talents.includes(Number(conflict.id))) {
            lockIds.push(Number(conflict.id));
            attempted = true;
        }
        const positions = Array.from(new Set(lockIds))
            .map(id => state.talents.indexOf(id))
            .filter(position => position >= 0)
            .sort((a, b) => a - b);
        if (positions.length >= state.talents.length) {
            return { ok: false, attempted };
        }
        const result = engine.wash(state, positions);
        state = result.state;
        pills += Number(result.cost) || 0;
        const events = result.generatedEvents || [];
        for (let index = 0; index < events.length; index++) {
            const event = events[index];
            if (event.fromPity) {
                let after = 0;
                for (let next = index + 1;
                    next < events.length; next++) {
                    if (!events[next].fromPity) {
                        after = Number(events[next].id);
                        break;
                    }
                }
                return {
                    ok: true,
                    attempted,
                    state,
                    seed: Number(state.luckSeed),
                    pityId: Number(event.id),
                    pills,
                    landingKey: [
                        ordinaryCount,
                        lastOrdinary,
                        after,
                        Number(event.id),
                    ].join('|'),
                };
            }
            ordinaryCount += 1;
            lastOrdinary = Number(event.id);
        }
    }
    return { ok: false, attempted };
}

function subsets(ids) {
    const result = [];
    for (let mask = 0; mask < (1 << ids.length); mask++) {
        const choice = [];
        for (let index = 0; index < ids.length; index++) {
            if (mask & (1 << index)) choice.push(ids[index]);
        }
        result.push(choice);
    }
    return result;
}

function withConflictAction(actions, wash, id) {
    const result = [];
    let found = false;
    for (const action of actions) {
        if (Number(action.wash) !== Number(wash)) {
            result.push(Object.assign({}, action));
            continue;
        }
        found = true;
        result.push(Object.assign({}, action, {
            lockIds: Array.from(new Set(
                (action.lockIds || []).map(Number).concat([id])
            )),
        }));
    }
    if (!found) {
        result.push({
            wash: Number(wash),
            type: 'conflict',
            id,
            lockIds: [id],
        });
    }
    return result.sort((a, b) => Number(a.wash) - Number(b.wash));
}

function minimizeSeedActions(raw, entry, input, options) {
    const o = options || {};
    let candidate = Object.assign({}, input, {
        preludeWashes: Number(
            input.preludeWashes
            || input.washes
            || input.pityWash
        ),
        preludePills: Number(
            input.preludePills != null
                ? input.preludePills : input.pills
        ),
        actions: (input.actions || []).map(action =>
            Object.assign({}, action)
        ),
    });
    let replay = replayInterval(raw, entry, candidate, o, null);
    if (!replay.ok) return candidate;
    const targetField = replay.state.talents
        .map(Number).sort((a, b) => a - b).join(',');
    const prefixLength = (entry.actions || []).length;
    let changed = true;
    while (changed) {
        changed = false;
        for (let index = prefixLength;
            index < candidate.actions.length; index++) {
            const actions = candidate.actions.slice(0, index)
                .concat(candidate.actions.slice(index + 1));
            const trialSeed = Object.assign({}, candidate, { actions });
            const trial = replayInterval(
                raw, entry, trialSeed, o, null
            );
            if (!trial.ok
                || Number(trial.seed) !== Number(replay.seed)
                || trial.state.talents.map(Number)
                    .sort((a, b) => a - b).join(',') !== targetField) {
                continue;
            }
            candidate.actions = actions;
            replay = trial;
            changed = true;
            break;
        }
    }
    const engine = J.engineFor(
        o.context, raw, Number(candidate.zizhi || entry.zizhi)
    );
    candidate.actions = replay.ok ? candidate.actions : input.actions;
    candidate.intervalActions = candidate.actions.slice(prefixLength);
    candidate.pills = Number(replay.pills) || 0;
    candidate.preludePills = candidate.pills;
    candidate.washes = Number(candidate.preludeWashes)
        || Number(input.washes) || Number(entry.wash);
    candidate.state = replay.state;
    candidate.checkpointRaw = J.checkpointRaw(raw, replay.state);
    candidate.landingKey = replay.landingKey;
    candidate.chain = chainFromSeed(engine, replay.seed);
    candidate.seed = replay.seed;
    candidate.pityId = replay.pityId;
    candidate.firstPityId = replay.pityId;
    candidate.prefixMinimized = true;
    return candidate;
}

function enumeratePityIntervalSeeds(raw, entry, options) {
    const o = options || {};
    const entryIds = new Set(
        (entry.state.talents || []).map(Number)
    );
    const requiredKeepIds = Array.from(new Set(
        (o.requiredKeepIds || []).map(Number)
    ));
    if (requiredKeepIds.some(id => !entryIds.has(id))) {
        return {
            complete: true,
            seeds: [],
            metrics: {
                preserveChoices: 0,
                rawSeeds: 0,
                uniqueSeeds: 0,
            },
        };
    }
    const optionalIds = Array.from(new Set(
        (o.preserveIds || []).map(Number)
    )).filter(id =>
        entryIds.has(id) && !requiredKeepIds.includes(id)
    );
    const choices = subsets(optionalIds).map(choice =>
        requiredKeepIds.concat(choice)
    );
    const seeds = new Map();
    let rawSeeds = 0;
    let complete = true;
    let minimizedSeeds = 0;
    let removedActions = 0;
    const choiceMetrics = [];
    let conflictAttempts = 0;
    let conflictAccepted = 0;
    for (const choice of choices) {
        const result = J.enumerateJumpSeeds(raw, Object.assign(
            {},
            o,
            {
                entryState: entry.state,
                entryWash: entry.wash,
                entryPills: entry.pills,
                entryOrdinaryCount: entry.ordinaryCount,
                entryLastOrdinaryId: entry.lastOrdinary,
                entryActions: entry.actions || [],
                zizhi: Number(entry.zizhi),
                initialHeldIds: choice,
                alwaysKeepIds: choice,
                allowLongLock: true,
                allowAnyShortLock: o.allowAnyShortLock === true,
                allowBoundaryShortLock:
                    o.allowBoundaryShortLock !== false,
                boundaryLockWindow: Number(o.boundaryLockWindow) || 6,
                maxPills: Number(o.upperBoundPills) > 0
                    ? Number(o.upperBoundPills) : 0,
                useTape: o.useTape !== false,
                stopAtFirstNaturalPurple: false,
            }
        ));
        complete = complete && result.complete !== false;
        rawSeeds += result.seeds.length;
        choiceMetrics.push({
            keepIds: choice.slice(),
            seeds: result.seeds.length,
            metrics: result.metrics,
        });
        for (const seed of result.seeds) {
            const keptIds = choice.filter(id =>
                seed.state.talents.includes(id)
            );
            if (keptIds.length !== choice.length) continue;
            if (requiredKeepIds.some(id =>
                !seed.state.talents.includes(id)
            )) continue;
            const key = [
                Number(seed.seed),
                Number(seed.firstPityId),
                Number(seed.preludeWashes),
            ].join('|');
            const candidate = Object.assign({}, seed, {
                keptIds,
                branchKeepIds: choice.slice(),
                keptTargetIds: choice.filter(id =>
                    (o.targetIds || []).map(Number).includes(id)
                ),
                pills: Number(seed.preludePills) || 0,
                washes: Number(seed.preludeWashes) || 0,
                pityId: Number(seed.firstPityId),
                intervalActions: seed.actions.slice(
                    (entry.actions || []).length
                ),
            });
            const previous = seeds.get(key);
            if (!previous
                || candidate.preludePills < previous.preludePills) {
                seeds.set(key, candidate);
            }
        }
    }
    if (o.minimizeSeedActions === true) {
        const bySeed = new Map();
        for (const seed of seeds.values()) {
            const value = Number(seed.seed);
            const previous = bySeed.get(value);
            if (!previous
                || Number(seed.preludePills)
                    < Number(previous.preludePills)) {
                bySeed.set(value, seed);
            }
        }
        seeds.clear();
        const maxActions = Math.max(
            0, Number(o.minimizeMaxActions) || 64
        );
        for (const seed of bySeed.values()) {
            const originalCount = (seed.actions || []).length;
            const minimized = originalCount <= maxActions
                ? minimizeSeedActions(raw, entry, seed, o)
                : seed;
            const key = [
                Number(minimized.seed),
                Number(minimized.firstPityId),
                Number(minimized.preludeWashes || minimized.washes),
            ].join('|');
            seeds.set(key, minimized);
            minimizedSeeds += 1;
            removedActions += Math.max(
                0, originalCount - minimized.actions.length
            );
        }
    }
    const conflictIds = Array.from(new Set(
        (o.conflictIds || []).map(Number)
    )).filter(id => id > 0);
    let baseSeeds;
    if (conflictIds.length) {
        const landingSeeds = new Map();
        for (const seed of seeds.values()) {
            const replay = replayInterval(raw, entry, seed, o, null);
            if (!replay.ok) continue;
            seed.landingKey = replay.landingKey;
            const key = [
                Number(seed.seed),
                replay.landingKey,
                seed.keptIds.slice().sort((a, b) => a - b).join(','),
            ].join('|');
            const previous = landingSeeds.get(key);
            if (!previous
                || Number(seed.preludePills)
                    < Number(previous.preludePills)) {
                landingSeeds.set(key, seed);
            }
        }
        baseSeeds = Array.from(landingSeeds.values());
        const conflictWashOffset = Number.isFinite(
            Number(o.conflictWashOffset)
        ) ? Number(o.conflictWashOffset) : -1;
        for (const seed of baseSeeds) {
            if (!seed.landingKey) continue;
            const conflictWash = Number(seed.preludeWashes)
                + conflictWashOffset;
            for (const conflictId of conflictIds) {
                const replayed = replayInterval(raw, entry, seed, {
                    context: o.context,
                }, {
                    wash: conflictWash,
                    id: conflictId,
                });
                if (!replayed.attempted) continue;
                conflictAttempts += 1;
                if (!replayed.ok
                    || replayed.landingKey !== seed.landingKey
                    || Number(replayed.seed) === Number(seed.seed)) {
                    continue;
                }
                const zizhi = Number(seed.zizhi || entry.zizhi);
                const engine = J.engineFor(o.context, raw, zizhi);
                const conflictSeed = Object.assign({}, seed, {
                    seed: replayed.seed,
                    pityPurpleId: replayed.pityId,
                    firstPityId: replayed.pityId,
                    preludePills: replayed.pills,
                    pills: replayed.pills,
                    washes: Number(seed.preludeWashes) || 0,
                    pityId: replayed.pityId,
                    keptTargetIds: (seed.keptIds || []).filter(id =>
                        (o.targetIds || []).map(Number).includes(id)
                    ),
                    state: replayed.state,
                    checkpointRaw: J.checkpointRaw(
                        raw, replayed.state
                    ),
                    chain: chainFromSeed(engine, replayed.seed),
                    landingKey: replayed.landingKey,
                    conflictId,
                    actions: withConflictAction(
                        seed.actions, conflictWash, conflictId
                    ),
                });
                conflictSeed.intervalActions =
                    conflictSeed.actions.slice(
                        (entry.actions || []).length
                    );
                const key = [
                    conflictSeed.seed,
                    conflictSeed.firstPityId,
                    conflictSeed.preludeWashes,
                    conflictSeed.landingKey,
                ].join('|');
                if (!seeds.has(key)) {
                    seeds.set(key, conflictSeed);
                    conflictAccepted += 1;
                }
            }
        }
    } else {
        baseSeeds = Array.from(seeds.values());
    }
    const finalSeeds = new Map();
    for (const seed of seeds.values()) {
        const key = [
            Number(seed.seed),
            seed.landingKey || '',
            (seed.keptIds || []).slice()
                .sort((a, b) => a - b).join(','),
        ].join('|');
        const previous = finalSeeds.get(key);
        if (!previous
            || Number(seed.preludePills)
                < Number(previous.preludePills)) {
            finalSeeds.set(key, seed);
        }
    }
    baseSeeds = Array.from(finalSeeds.values());
    return {
        complete,
        seeds: baseSeeds,
        metrics: {
            preserveChoices: choices.length,
            rawSeeds,
            uniqueSeeds: baseSeeds.length,
            minimizedSeeds,
            removedActions,
            conflictAttempts,
            conflictAccepted,
            choices: choiceMetrics,
        },
    };
}

module.exports = {
    enumeratePityIntervalSeeds,
    minimizeSeedActions,
};
