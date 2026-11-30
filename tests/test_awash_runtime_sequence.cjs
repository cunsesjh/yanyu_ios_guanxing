/* Run the actual desktop and generated browser runtimes, not a test-only loader. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {loadAWash} = require('../awash/context');
const shared = path.resolve(__dirname, '../web/shared');

function browserRuntime(file) {
    const sandbox = {console, TextEncoder, TextDecoder, URL, setTimeout, clearTimeout,
        performance, navigator: {hardwareConcurrency: 2}};
    sandbox.self = sandbox;
    sandbox.window = sandbox;
    const context = vm.createContext(sandbox);
    sandbox.importScripts = (...files) => files.forEach(name => {
        const filePath = name.startsWith('../awash/')
            ? path.resolve(__dirname, '..', name.slice(3)) : path.resolve(shared, name);
        vm.runInContext(fs.readFileSync(filePath, 'utf8'), context,
            {filename: name});
    });
    vm.runInContext(fs.readFileSync(path.join(shared, file), 'utf8'), context,
        {filename: file});
    return context;
}

const runtimes = [loadAWash(), browserRuntime('awash-browser-worker.js'),
    browserRuntime('awash-browser-checkpoint-worker.js')];
const role = {ID: 1, BornTalent: {ID: 285}, Level: 100, Sex: 1, ZiZhi: 154,
    BornCon: 54, Talents: [], Equips: [], Taolus: [], Neis: [], Qings: [],
    LifeSkills: [], LifeProps: [], HeDaoSkill: [], JingMais: []};
for (const context of runtimes) {
    assert.ok(context.WashRoleContext, 'every search worker must load dynamic attributes');
    const engine = new context.WashSourceEngine.Engine(context.TALENT_DATA, {
        role_id: 1, role_raw: role, role_stats: {con: 54}, zizhi: 154,
        global_vars: {talent_MuRenYinJi: 1},
    });
    assert.equal(engine.allowedForState({talents: []}).has(239), false);
    assert.equal(engine.allowedForState({talents: [252]}).has(239), true,
        '青龙白虎 must dynamically unlock 五蕴皆空 in every search runtime');
}

// Keep private saves outside the repository. Optional real-save regression:
// node tests/test_awash_runtime_sequence.cjs /path/to/潘王.json
if (process.argv[2]) {
    const save = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
    const histories = runtimes.map(context => {
        vm.runInContext(fs.readFileSync(path.join(shared, 'auto_wash2_model.js'), 'utf8'), context);
        const raw = context.AutoWash2Model.snapshot(save, save.MainRole);
        const engine = new context.WashSourceEngine.Engine(context.TALENT_DATA, raw,
            {advancePerDraw: true});
        let state = engine.initialState(raw);
        const history = [];
        for (let i = 0; i < 82; i++) {
            state = engine.wash(state, []).state;
            history.push(JSON.parse(JSON.stringify(state)));
        }
        assert.deepEqual(Array.from(state.talents, id => context.TALENT_DATA[id].name),
            ['味同鸡肋', '浑身是胆', '梅花六步', '初生牛犊']);
        return history;
    });
    assert.deepEqual(histories[1], histories[0]);
    assert.deepEqual(histories[2], histories[0]);
    console.log('Real save: all 82 wash states agree across desktop and browser workers');
}
console.log('AWASH runtime dynamic-attribute regression passed');
