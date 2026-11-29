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
    document.documentElement.classList.add('pwa-mode');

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

    addLink('stylesheet', 'pwa-theme.css');
    addLink('manifest', 'manifest.webmanifest');
    addLink('apple-touch-icon', 'assets/iosGuanxing.png');
    addMeta('theme-color', '#142c3b');
    addMeta('mobile-web-app-capable', 'yes');
    addMeta('apple-mobile-web-app-capable', 'yes');
    addMeta('apple-mobile-web-app-status-bar-style', 'black-translucent');
    addMeta('apple-mobile-web-app-title', '烟雨观星');

    var themeKey = 'iosGuanxingPwaTheme';
    var savedTheme = localStorage.getItem(themeKey);
    document.documentElement.dataset.theme = savedTheme === 'dark' ? 'dark' : 'light';
    document.documentElement.classList.add('pwa-mode');
    var themeToggleCount = 0;
    document.querySelectorAll('.sim-nav').forEach(function (nav) {
        var guishiLink = Array.from(nav.querySelectorAll('a')).find(function (link) {
            return /guishi\/index\.html(?:$|\?)/.test(link.getAttribute('href') || '')
                || link.textContent.indexOf('鬼市千宝阁') >= 0;
        });
        var hsHref = location.pathname.indexOf('/guishi/') >= 0
            ? new URL('?page=hs', location.href).href
            : new URL('guishi/index.html?page=hs', root).href;
        if (!nav.querySelector('a[href*="page=hs"]')) {
            var link = document.createElement('a');
            link.href = hsHref;
            link.textContent = '恒山游货郎';
            link.dataset.pwaHsTab = '1';
            if (location.search.indexOf('page=hs') >= 0) {
                link.classList.add('active');
                link.setAttribute('aria-current', 'page');
            }
            if (guishiLink && guishiLink.parentNode === nav) {
                var separator = document.createElement('span');
                separator.className = 'nav-sep';
                separator.textContent = '·';
                nav.insertBefore(separator, guishiLink.nextSibling);
                nav.insertBefore(link, separator.nextSibling);
            } else nav.appendChild(link);
        }
        if (location.pathname.indexOf('/guishi/') >= 0
            && location.search.indexOf('page=hs') >= 0) {
            var ghostTab = Array.from(nav.children).find(function (item) {
                return item.classList && item.classList.contains('active')
                    && item.textContent.indexOf('鬼市千宝阁') >= 0;
            });
            if (ghostTab) ghostTab.classList.remove('active');
        }
        var toggle = document.createElement('button');
        toggle.type = 'button';
        toggle.className = 'pwa-theme-toggle';
        toggle.textContent = document.documentElement.dataset.theme === 'dark' ? '浅色' : '深色';
        toggle.setAttribute('aria-label', '切换深浅色主题');
        toggle.addEventListener('click', function () {
            var next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
            document.documentElement.dataset.theme = next;
            localStorage.setItem(themeKey, next);
            toggle.textContent = next === 'dark' ? '浅色' : '深色';
        });
        nav.appendChild(toggle);
        themeToggleCount += 1;
    });
    if (!themeToggleCount) {
        var homeToggle = document.createElement('button');
        homeToggle.type = 'button';
        homeToggle.className = 'pwa-theme-toggle pwa-theme-toggle-floating';
        homeToggle.textContent = document.documentElement.dataset.theme === 'dark' ? '浅色' : '深色';
        homeToggle.setAttribute('aria-label', '切换深浅色主题');
        homeToggle.addEventListener('click', function () {
            var next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
            document.documentElement.dataset.theme = next;
            localStorage.setItem(themeKey, next);
            homeToggle.textContent = next === 'dark' ? '浅色' : '深色';
        });
        document.body.appendChild(homeToggle);
    }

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
