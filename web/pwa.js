(function () {
    'use strict';

    var script = document.currentScript;
    if (!script) return;
    var root = new URL('./', script.src);
    var localDesktop = location.hostname === '127.0.0.1'
        || location.hostname === 'localhost';
    var testMode = false;
    if (localDesktop) {
        testMode = new URLSearchParams(location.search).has('pwa-test')
            || sessionStorage.getItem('iosGuanxingPwaTest') === '1';
        if (testMode) sessionStorage.setItem('iosGuanxingPwaTest', '1');
    }
    if ((localDesktop && !testMode)
        || (!localDesktop && location.protocol !== 'https:')
        || !('serviceWorker' in navigator)) return;

    function addLink(rel, href, extra) {
        var link = document.createElement('link');
        link.rel = rel;
        link.href = new URL(href, root).href;
        if (extra) Object.keys(extra).forEach(function (key) {
            link.setAttribute(key, extra[key]);
        });
        document.head.appendChild(link);
    }

    function addMeta(name, content) {
        var meta = document.createElement('meta');
        meta.name = name;
        meta.content = content;
        document.head.appendChild(meta);
    }

    addLink('manifest', 'manifest.webmanifest');
    addLink('apple-touch-icon', 'assets/iosGuanxing.png');
    addMeta('theme-color', '#142c3b');
    addMeta('mobile-web-app-capable', 'yes');
    addMeta('apple-mobile-web-app-capable', 'yes');
    addMeta('apple-mobile-web-app-status-bar-style', 'black-translucent');
    addMeta('apple-mobile-web-app-title', '烟雨观星');

    function showUpdate(registration) {
        if (document.getElementById('pwaUpdatePrompt')) return;
        var prompt = document.createElement('div');
        prompt.id = 'pwaUpdatePrompt';
        prompt.setAttribute('role', 'status');
        prompt.style.cssText = [
            'position:fixed', 'z-index:2147483647', 'left:50%', 'bottom:18px',
            'transform:translateX(-50%)', 'display:flex', 'align-items:center',
            'gap:12px', 'max-width:calc(100vw - 24px)', 'padding:10px 12px',
            'border:1px solid #4a9f8c', 'border-radius:10px',
            'background:#142c3b', 'color:#eefcf8',
            'box-shadow:0 10px 30px rgba(0,0,0,.35)',
            'font:14px/1.4 system-ui,-apple-system,"Microsoft YaHei",sans-serif'
        ].join(';');
        var text = document.createElement('span');
        text.textContent = '观星已有新版本';
        var button = document.createElement('button');
        button.type = 'button';
        button.textContent = '立即更新';
        button.style.cssText = 'border:0;border-radius:7px;padding:7px 12px;'
            + 'background:#68dbc0;color:#09241e;font-weight:700;cursor:pointer';
        button.addEventListener('click', function () {
            button.disabled = true;
            if (registration.waiting) {
                registration.waiting.postMessage({type: 'SKIP_WAITING'});
            } else {
                location.reload();
            }
        });
        prompt.append(text, button);
        document.body.appendChild(prompt);
    }

    navigator.serviceWorker.addEventListener('controllerchange', function () {
        location.reload();
    });

    navigator.serviceWorker.register(
        new URL('service-worker.js', root).href,
        {scope: root.pathname}
    ).then(function (registration) {
        if (registration.waiting && navigator.serviceWorker.controller) {
            showUpdate(registration);
        }
        registration.addEventListener('updatefound', function () {
            var worker = registration.installing;
            if (!worker) return;
            worker.addEventListener('statechange', function () {
                if (worker.state === 'installed'
                    && navigator.serviceWorker.controller) {
                    showUpdate(registration);
                }
            });
        });
    }).catch(function (error) {
        console.warn('[PWA] Service Worker 注册失败：', error);
    });
})();
