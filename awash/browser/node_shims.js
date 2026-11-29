'use strict';

function simpleHash(value) {
    const bytes = new TextEncoder().encode(String(value));
    return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

class BrowserWorkerAdapter {
    constructor() {
        this.handlers = {message: [], error: []};
        this.cancelled = false;
        this.worker = new globalThis.Worker(new URL(
            'awash-browser-checkpoint-worker.js',
            globalThis.location.href
        ));
        this.worker.onmessage = event => {
            if (this.cancelled) return;
            const message = event.data || {};
            this.handlers.message.forEach(handler => handler(message));
        };
        this.worker.onerror = event => {
            if (this.cancelled) return;
            const error = event.error || new Error(
                event.message || '浏览器检查点 Worker 运行失败'
            );
            this.handlers.error.forEach(handler => handler(error));
        };
    }

    on(type, callback) {
        if (this.handlers[type]) this.handlers[type].push(callback);
        return this;
    }

    once(type, callback) {
        const wrapper = value => {
            this.handlers[type] = this.handlers[type]
                .filter(handler => handler !== wrapper);
            callback(value);
        };
        return this.on(type, wrapper);
    }

    postMessage(message) {
        if (!this.cancelled) this.worker.postMessage(message);
    }

    terminate() {
        this.cancelled = true;
        this.worker.terminate();
        return Promise.resolve();
    }
}

module.exports = {
    fs: {},
    crypto: {
        createHash() {
            let value = '';
            return {
                update(input) { value += String(input); return this; },
                digest() { return simpleHash(value); },
            };
        },
    },
    os: {
        availableParallelism() {
            return Math.max(1, Number(
                globalThis.navigator
                && globalThis.navigator.hardwareConcurrency
        ) || 2) * 2;
        },
        cpus() {
            return Array.from({length: this.availableParallelism()}, () => ({}));
        },
    },
    path: {
        join() {
            const parts = Array.from(arguments).map(String);
            const absolute = parts[0] && parts[0].startsWith('/');
            const normalized = [];
            for (const part of parts.join('/').split('/')) {
                if (!part || part === '.') continue;
                if (part === '..') normalized.pop();
                else normalized.push(part);
            }
            return `${absolute ? '/' : ''}${normalized.join('/')}` || '.';
        },
    },
    workerThreads: {
        Worker: BrowserWorkerAdapter,
        parentPort: null,
        workerData: null,
    },
};
