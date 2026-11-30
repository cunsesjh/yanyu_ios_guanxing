(function () {
    'use strict';

    function renderHomeState(data) {
        var shared = data ? { data: data } : (typeof loadShareStore === 'function' ? loadShareStore() : null);
        var hasSave = !!(shared && shared.data);
        var status = document.getElementById('homeSaveStatus');
        var mainRole = document.getElementById('homeMainRole');
        var partial = !!(shared && shared.meta && shared.meta.partial);
        if (status) status.textContent = hasSave ? (partial ? '已导入部分数据' : '导入成功') : '未导入';
        if (partial && shared.meta.warning) setMessage('导入成功（部分数据）：' + shared.meta.warning, false);
        if (mainRole) {
            mainRole.textContent = hasSave && typeof getArchiveMainRoleName === 'function'
                ? getArchiveMainRoleName(shared.data)
                : '—';
        }
        return hasSave;
    }

    function setMessage(message, isError) {
        var element = document.getElementById('homeImportMessage');
        if (!element) return;
        element.textContent = message;
        element.classList.toggle('is-error', !!isError);
        element.classList.toggle('is-success', !isError && message === '导入成功');
    }

    async function handleImport(file) {
        if (!file) return;
        var input = document.getElementById('saveFileInput');
        if (input) input.disabled = true;
        if (typeof _importFeedback === 'function') _importFeedback(true);
        setMessage('正在读取存档…', false);
        try {
            // JSON / HAR 均只在本机解析，不上传抓包内容。
            var result = await decryptSaveFile(file);
            if (typeof saveShareStore !== 'function' || !saveShareStore(result.data, {
                version: result.version,
                platform: result.platform || '',
                channel: result.channel || '',
                format: result.format || 'json',
                partial: !!result.partial,
                warning: result.warning || ''
            })) {
                throw new Error('浏览器无法保存存档，请检查本地存储权限或剩余空间');
            }
            renderHomeState();
            setMessage(result.warning ? '导入成功（部分数据）：' + result.warning : '导入成功', false);
        } catch (error) {
            var message = error && error.message ? String(error.message) : '';
            if (message === 'SAVE_FILE_UNSUPPORTED') setMessage('存档失败', true);
            else if (message === 'PLAIN_JSON_INVALID') setMessage('不是有效的存档文件（缺少必要字段）', true);
            else setMessage(message || '数据错误', true);
        } finally {
            if (input) input.disabled = false;
            if (typeof _importFeedback === 'function') _importFeedback(false);
        }
    }

    function initializeHome() {
        renderHomeState();

        // 自动加载通道（由 export-plain\write_last_import.ps1 生成 bin\web\last-import.js）
        //   window.__latestPlainSave（明文 JSON）
        var autoSave = (typeof window !== 'undefined' && window.__latestPlainSave) ? window.__latestPlainSave : null;
        if (autoSave && typeof saveShareStore === 'function') {
            var ok = saveShareStore(autoSave.data || autoSave, {
                version: '明文',
                platform: autoSave.platform || '',
                channel: '',
                format: 'plain-json'
            });
            if (ok) renderHomeState();
            else setMessage('浏览器无法保存存档，请允许本地存储或释放空间后重试；本地 dat.json 不受影响。', true);
        }

        var input = document.getElementById('saveFileInput');
        if (input) input.addEventListener('change', function (event) {
            var file = event.target.files && event.target.files[0];
            handleImport(file);
            event.target.value = '';
        });

        var resetButton = document.getElementById('btnResetWebsite');
        if (resetButton) resetButton.addEventListener('click', function () {
            if (typeof clearWebsiteState === 'function') clearWebsiteState();
            renderHomeState();
            setMessage('重置成功', false);
        });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initializeHome);
    } else {
        initializeHome();
    }
    setTimeout(function () {
        if (typeof prewarmSql === 'function') prewarmSql();
    }, 200);
})();
