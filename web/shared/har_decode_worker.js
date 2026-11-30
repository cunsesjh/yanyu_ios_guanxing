'use strict';
importScripts('./pako.min.js', './har_decode.js');
self.onmessage = function (event) {
    try {
        const har = JSON.parse(new TextDecoder().decode(event.data).replace(/^\uFEFF/, ''));
        self.postMessage({result: HarDecoder.decode(har)});
    } catch (error) {
        self.postMessage({error: error instanceof SyntaxError ? 'HAR 文件不是有效的 JSON' : (error.message || 'HAR 解析失败')});
    }
};
