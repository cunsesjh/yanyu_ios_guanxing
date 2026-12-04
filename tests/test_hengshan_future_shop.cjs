const assert = require('assert').strict;
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const calls = [];
let currentCandidates = [];
let shopState = { seed: 1000, refreshes: 1, npc: {} };
const sandbox = {
    console,
    HENGSHAN_TALENT_DATA: {},
    HENGSHAN_SHOP_DATA: {},
    HengshanStudentEngine: {
        shopRefresh(data, shopData, state) {
            calls.push({ ...state });
            const nextSeed = state.seed + 100;
            return {
                students: [{ key: `candidate-${nextSeed}`, name: '候选', seed: nextSeed, talents: [1] }],
                nextState: { seed: nextSeed, npc: { day: calls.length } },
            };
        },
    },
    HengshanShopState: {
        getBackpackStudents() { return currentCandidates; },
        getShopState() { return shopState; },
    },
};
sandbox.window = sandbox;
const context = vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'web/hengshan/hengshan_shop_view.js'), 'utf8'), context);

const result = sandbox.HengshanShopView.predictFutureShopStudents(3);
assert.equal(result.length, 3);
assert.deepEqual(calls.map(call => call.seed), [1000, 1100, 1200]);
assert.ok(calls.every(call => call.refreshes === 0));
assert.deepEqual(Array.from(result, item => item.shopDay), [1, 2, 3]);
assert.equal(new Set(result.map(item => item.key)).size, 3);

const currentBatch = sandbox.HengshanShopView.normalizeRefreshResult([
    { key: 'current', name: '店内弟子', seed: 777, talents: [1] },
]);
assert.equal(currentBatch.students.length, 1);
assert.equal(currentBatch.state.seed, 0,
    'A student wash seed must not be reused as the shop refresh seed');

const previewWithoutNextState = sandbox.HengshanShopView.normalizeRefreshResult({
    students: [{ key: 'preview', name: '预测弟子', seed: 888, talents: [1] }],
});
assert.equal(previewWithoutNextState.students.length, 1);
assert.equal(previewWithoutNextState.state.seed, 0,
    'Missing shop state must remain unknown instead of inheriting a student seed');

currentCandidates = [{ key: 'actual-shop-1', name: '当前店内弟子', source: 'shop', seed: 500, talents: [1] }];
shopState = { seed: 1000, refreshes: 0, npc: {} };
const dailyPool = sandbox.HengshanShopView.getShopScanStudents();
assert.equal(dailyPool[0].key, 'actual-shop-1');
assert.equal(dailyPool.length, 2);
assert.equal(dailyPool[1].shopDay, undefined,
    'Same-day refresh candidates must not be mislabeled as a future day');

calls.length = 0;
const thirtyDays = sandbox.HengshanShopView.predictFutureShopStudents(30);
assert.equal(thirtyDays.length, 30);
assert.equal(calls.length, 30);
assert.deepEqual(Array.from(thirtyDays, item => item.shopDay),
    Array.from({ length: 30 }, (_, index) => index + 1));
assert.equal(new Set(thirtyDays.map(item => item.key)).size, 30);

console.log('hengshan future shop tests passed');
