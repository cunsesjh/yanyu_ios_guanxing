'use strict';

function loadAWash() {
    const context = globalThis;
    if (!context.WashSourceEngine || !context.WashSearchV2
        || !context.WashFixedChain || !context.InfiniteSeedFrontier
        || !context.AWashSequence) {
        throw new Error('浏览器 AWASH 上下文加载失败');
    }
    return context;
}

module.exports = {ROOT: '', loadAWash};
