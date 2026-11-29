'use strict';

function simpleHash(value) {
    let hash = 2166136261;
    const text = String(value);
    for (let index = 0; index < text.length; index++) {
        hash = Math.imul(hash ^ text.charCodeAt(index), 16777619) >>> 0;
    }
    return hash.toString(16).padStart(8, '0');
}

class BrowserWorkerAdapter {
    constructor() {
        this.handlers = {message: [], error: []};
        this.cancelled = false;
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
        Promise.resolve().then(async () => {
            if (this.cancelled) return;
            if (typeof globalThis.__awashRunCheckpoint !== 'function') {
                throw new Error('浏览器检查点执行器尚未初始化');
            }
            const result = await globalThis.__awashRunCheckpoint(
                message.data || {}
            );
            if (!this.cancelled) {
                this.handlers.message.forEach(handler => handler({
                    id: message.id,
                    result,
                }));
            }
        }).catch(error => {
            if (!this.cancelled) {
                this.handlers.error.forEach(handler => handler(error));
            }
        });
    }

    terminate() {
        this.cancelled = true;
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
            ) || 2);
        },
        cpus() {
            return Array.from({length: this.availableParallelism()}, () => ({}));
        },
    },
    path: {
        join() {
            return Array.from(arguments).join('/').replace(/\/+/g, '/');
        },
    },
    workerThreads: {
        Worker: BrowserWorkerAdapter,
        parentPort: null,
        workerData: null,
    },
};
