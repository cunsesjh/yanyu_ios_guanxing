(function (root) {
    'use strict';

    var script = document.currentScript;
    var base = script ? new URL('./', script.src) : null;
    var sequence = 0;

    function supported() {
        var local = location.hostname === '127.0.0.1'
            || location.hostname === 'localhost';
        var localTest = local
            && (new URLSearchParams(location.search).has('pwa-test')
                || sessionStorage.getItem('iosGuanxingPwaTest') === '1');
        return !!base && typeof Worker === 'function'
            && (localTest || (!local && location.protocol === 'https:'));
    }

    function search(request, options) {
        var o = options || {};
        if (!supported()) {
            return Promise.reject(new Error('当前浏览器不支持本地自动洗脉 Worker'));
        }
        return new Promise(function (resolve, reject) {
            var id = ++sequence;
            var worker = new Worker(
                new URL('awash-browser-worker.js', base).href
            );
            var settled = false;
            function finish(callback, value) {
                if (settled) return;
                settled = true;
                worker.terminate();
                if (o.signal) o.signal.removeEventListener('abort', abort);
                callback(value);
            }
            function abort() {
                finish(reject, new DOMException('已取消自动洗脉', 'AbortError'));
            }
            worker.onmessage = function (event) {
                var message = event.data || {};
                if (message.id !== id) return;
                if (message.type === 'result') finish(resolve, message.result);
                else if (message.type === 'error') {
                    finish(reject, new Error(message.error || '浏览器自动洗脉失败'));
                } else if (message.type === 'progress'
                    && typeof o.onProgress === 'function') {
                    o.onProgress(message.message || '正在规划路线…');
                }
            };
            worker.onerror = function (event) {
                finish(reject, new Error(event.message || '自动洗脉 Worker 加载失败'));
            };
            if (o.signal) {
                if (o.signal.aborted) return abort();
                o.signal.addEventListener('abort', abort, {once: true});
            }
            worker.postMessage({type: 'search', id: id, request: request});
        });
    }

    root.AWashBrowserClient = Object.freeze({supported, search});
})(typeof globalThis !== 'undefined' ? globalThis : window);
