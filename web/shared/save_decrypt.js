/* ============================================================================
 * 存档导入 —— 明文 JSON 与浏览器本地离线 HAR。
 *
 * ！旧的官方 v1.8 / v1.8.3 / v1.9 / v2.0 / v2.1 / v3.0 / v3.1 解析逻辑，
 *   以及配套的授权码联网校验（/api/license）已全部移除。
 *
 * 对外入口（各页面共用，勿改名）：
 *   decryptSaveFile(file)          —— 各页面「导入存档」用它
 *   decryptSaveBytes(bytes, name)
 *   saveShareStore / loadShareStore / clearShareStore / markNavTransition / consumeNavTransition
 * ========================================================================== */

/* ---------- 明文 JSON ---------- */

function readPlainJsonBytes(bytes, fileName) {
    let text = '';
    try {
        text = new TextDecoder('utf-8').decode(bytes);
    } catch (e) {
        throw new Error('PLAIN_JSON_INVALID');
    }
    if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
    let parsed;
    try {
        parsed = JSON.parse(text);
    } catch (e) {
        throw new Error('PLAIN_JSON_INVALID');
    }
    if (!parsed || typeof parsed !== 'object') throw new Error('PLAIN_JSON_INVALID');
    const data = parsed.data && typeof parsed.data === 'object' && !Array.isArray(parsed.data)
        ? parsed.data : parsed;
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('PLAIN_JSON_INVALID');
    if (!data.MainRole || !data.globalVariable) throw new Error('PLAIN_JSON_INVALID');
    return {
        data: data,
        platform: data.MainRole.Platform || '',
        channel: '',
        columns: null,
        row: null,
        format: 'plain-json',
        // Keep the display/import format separate from the game algorithm
        // version. Consumers can now use DBVersion even for plain JSON saves.
        version: Number.isFinite(Number(data.DBVersion)) && Number(data.DBVersion) > 0
            ? String(Number(data.DBVersion)) : '明文',
        file: String(fileName || '')
    };
}

/* ---------- 统一入口 ---------- */
var harWorkerUrl = typeof document !== 'undefined' && document.currentScript
    ? new URL('./har_decode_worker.js', document.currentScript.src).href : '';

function readHarBytes(bytes) {
    return new Promise(function (resolve, reject) {
        if (!harWorkerUrl || typeof Worker === 'undefined') {
            reject(new Error('当前浏览器不支持离线 HAR 解析，请升级浏览器或导入 JSON'));
            return;
        }
        var worker;
        try { worker = new Worker(harWorkerUrl); }
        catch (error) { reject(new Error('无法启动 HAR 解析器，请刷新网页后重试')); return; }
        var timer = setTimeout(function () {
            worker.terminate(); reject(new Error('HAR 解析超时，请缩短抓包时间或使用桌面版转换为 JSON'));
        }, 120000);
        function finish() { clearTimeout(timer); worker.terminate(); }
        worker.onmessage = function (event) {
            finish();
            if (event.data.error) reject(new Error(event.data.error));
            else resolve(event.data.result);
        };
        worker.onerror = function () { finish(); reject(new Error('HAR 解析器加载失败，请刷新页面后重试')); };
        worker.postMessage(bytes);
    });
}

/**
 * 读取明文 JSON 存档。
 */
async function decryptSaveBytes(bytes, fileName) {
    const name = String(fileName || '');
    if (/\.har$/i.test(name)) {
        if (bytes.length > 128 * 1024 * 1024) throw new Error('HAR 文件超过 128 MB，请缩短抓包时间后重新导出');
        return readHarBytes(bytes);
    }
    try {
        return readPlainJsonBytes(bytes, name);
    } catch (e) {
        throw new Error(/\.json$/i.test(name)
            ? 'PLAIN_JSON_INVALID' : 'SAVE_FILE_UNSUPPORTED');
    }
}

/** 各页面「导入存档」统一调用（首页 / 装备页 / 角色页 / 模拟器页都在用）。 */
async function decryptSaveFile(file) {
    if (!file) throw new Error('SAVE_FILE_UNSUPPORTED');
    if (/\.har$/i.test(file.name || '') && file.size > 128 * 1024 * 1024) {
        throw new Error('HAR 文件超过 128 MB，请缩短抓包时间后重新导出');
    }
    let bytes;
    try {
        bytes = new Uint8Array(await file.arrayBuffer());
    } catch (e) {
        throw new Error('SAVE_FILE_UNSUPPORTED');
    }
    return decryptSaveBytes(bytes, String(file.name || ''), true);
}

/* ---------- 存档共享存储（各页面共用，结构勿改） ---------- */
var SAVE_SHARE_KEY = 'yyjh_share_save_v1';
var SAVE_SHARE_META_KEY = 'yyjh_share_save_meta_v1';

function saveShareStore(data, meta) {
    let previous, previousMeta;
    try {
        if (typeof localStorage === 'undefined') return false;
        previous = localStorage.getItem(SAVE_SHARE_KEY);
        previousMeta = localStorage.getItem(SAVE_SHARE_META_KEY);
        const raw = JSON.stringify(data);
        const metaRaw = JSON.stringify(meta || {});
        function persist(value) {
            localStorage.setItem(SAVE_SHARE_META_KEY, metaRaw);
            localStorage.setItem(SAVE_SHARE_KEY, value);
            return localStorage.getItem(SAVE_SHARE_KEY) === value
                && localStorage.getItem(SAVE_SHARE_META_KEY) === metaRaw;
        }
        try { if (persist(raw)) return true; } catch (e) { }
        // 各页面共用压缩持久化，不能只在首页内存中假装导入成功。
        if (typeof pako !== 'undefined' && typeof btoa === 'function') {
            const gz = pako.deflate(raw);
            let bin = '';
            for (let i = 0; i < gz.length; i += 8192) {
                bin += String.fromCharCode.apply(null, gz.subarray(i, i + 8192));
            }
            if (persist(btoa(bin))) return true;
        }
    } catch (e) {
        // 失败时尽力保留之前那份存档，而不是展示当前页面的临时副本。
    }
    try {
        if (previous !== undefined) {
            if (previous === null) localStorage.removeItem(SAVE_SHARE_KEY);
            else localStorage.setItem(SAVE_SHARE_KEY, previous);
            if (previousMeta === null) localStorage.removeItem(SAVE_SHARE_META_KEY);
            else localStorage.setItem(SAVE_SHARE_META_KEY, previousMeta);
        }
    } catch (e) { }
    return false;
}

function loadShareStore() {
    try {
        if (typeof localStorage === 'undefined') return null;
        const raw = localStorage.getItem(SAVE_SHARE_KEY);
        if (!raw) return null;
        let data;
        if (raw.charCodeAt(0) === 123) {
            data = JSON.parse(raw);
        } else {
            if (typeof pako === 'undefined' || typeof atob !== 'function') return null;
            const bin = atob(raw);
            const bytes = new Uint8Array(bin.length);
            for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
            data = JSON.parse(new TextDecoder().decode(pako.inflate(bytes)));
        }
        let meta = {};
        try { meta = JSON.parse(localStorage.getItem(SAVE_SHARE_META_KEY) || '{}'); } catch (e) { }
        return { data, meta };
    } catch (e) {
        return null;
    }
}

function clearShareStore() {
    try {
        if (typeof localStorage !== 'undefined') {
            localStorage.removeItem(SAVE_SHARE_KEY);
            localStorage.removeItem(SAVE_SHARE_META_KEY);
        }
    } catch (e) { }
}


function markNavTransition() {
    try {
        if (typeof sessionStorage !== 'undefined') sessionStorage.setItem('yyjh_nav_transition', '1');
    } catch (e) { }
}

function consumeNavTransition() {
    try {
        if (typeof sessionStorage === 'undefined') return false;
        const v = sessionStorage.getItem('yyjh_nav_transition') === '1';
        sessionStorage.removeItem('yyjh_nav_transition');
        return v;
    } catch (e) {
        return false;
    }
}

function _importFeedback(on) {
    try {
        var input = document.getElementById('saveFileInput');
        if (!input) return;
        var label = input.closest ? input.closest('label') : null;
        if (!label) label = input.parentNode;
        if (!label) return;
        var txt = label.querySelector ? label.querySelector('.import-txt') : null;
        if (!txt) return;
        if (on) {
            if (!txt.dataset.importTxt) txt.dataset.importTxt = txt.textContent;
            txt.textContent = '解密中…';
        } else {
            if (txt.dataset.importTxt) txt.textContent = txt.dataset.importTxt;
        }
    } catch (e) { }
}
