'use strict';

let sharedContext = null;

// The native candidate search cannot use the save adapter's bare base points:
// the replay engine uses the full role model (equipment, aptitude, etc.). Use
// that same baseline with washable talents removed. Replay still recalculates
// talent-dependent eligibility at each draw and remains the final verifier.
function normalizeRoleStats(raw, context) {
    if (Number(raw.role_id) !== 1 || !raw.role_raw) return raw;
    const runtime = context || (sharedContext ||= require('./context').loadAWash());
    const stats = runtime.WashRoleContext.roleStats(raw.role_raw, []);
    if (!stats) throw new Error('自动洗脉无法计算主角属性，请重新导入完整存档。');
    return Object.assign({}, raw, {role_stats: stats});
}

module.exports = {normalizeRoleStats};
