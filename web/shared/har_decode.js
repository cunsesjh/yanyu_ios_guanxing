/* Offline HAR decoder. Port of yyjh/capture/{har,envelope,decode}.py.
 * No fetch, login, upload or game-server requests. Runs in a dedicated Worker. */
(function (root) {
    'use strict';
    const LIMIT = 32 * 1024 * 1024;
    const utf8 = new TextEncoder();
    const text = bytes => new TextDecoder('utf-8', {fatal: true}).decode(bytes);
    const suffixes = ['po06ewkx', 'cgkmi4cq', 'yoqkmrtj', 'meeo0wmk', '00000000'];
    // Public game keys, not credentials. Keep in sync with yyjh/config/keytables.py.
    const passwords = ['xi9iz9h4', 'jkimeicc', 'u6cgjphe', 'n0b06b00', 'pon1dxg7',
        'njglp5lv', '15fgt27w', 'dasf34df', 'wmjhuy6d', 'u52kw6lb', 'a6vkz6vo',
        '4gyj1jy4', '2dsf45ad', 'hjo0e3q9', 'jkds85we', 'juhycd8e', '90qabeon'];
    const innerKeys = passwords.flatMap(p => suffixes.map(s => p + s));
    function b64(value) {
        try {
            const s = String(value).trim().replace(/\s/g, '').replace(/-/g, '+').replace(/_/g, '/');
            if (!s || !/^[A-Za-z0-9+/]*={0,2}$/.test(s) || s.length % 4 === 1) return null;
            const bin = atob(s);
            return Uint8Array.from(bin, c => c.charCodeAt(0));
        } catch (_) { return null; }
    }
    function words(bytes) {
        const out = new Uint32Array(Math.ceil(bytes.length / 4));
        for (let i = 0; i < bytes.length; i++) out[i >>> 2] |= bytes[i] << ((i & 3) * 8);
        return out;
    }
    function decrypt(cipher, key, raw) {
        if (!cipher || cipher.length < 8 || cipher.length % 4 || cipher.length > LIMIT) return null;
        const v = words(cipher), n = v.length, k = words(utf8.encode(key.padEnd(16, '\0').slice(0, 16)));
        let sum = (Math.floor(6 + 52 / n) * 0x9e3779b9) >>> 0, y = v[0];
        function mx(z, p, e) {
            return (((z >>> 5 ^ y << 2) + (y >>> 3 ^ z << 4)) ^
                ((sum ^ y) + (k[(p & 3) ^ e] ^ z))) >>> 0;
        }
        while (sum) {
            const e = sum >>> 2 & 3;
            for (let p = n - 1; p > 0; p--) { v[p] = (v[p] - mx(v[p - 1], p, e)) >>> 0; y = v[p]; }
            v[0] = (v[0] - mx(v[n - 1], 0, e)) >>> 0; y = v[0];
            sum = (sum - 0x9e3779b9) >>> 0;
        }
        const out = new Uint8Array(n * 4);
        const view = new DataView(out.buffer);
        v.forEach((w, i) => view.setUint32(i * 4, w, true));
        if (raw) return out;
        const len = v[n - 1];
        return len <= out.length - 4 ? out.slice(0, len) : null;
    }
    // MD5 is mandated by the game's dynamic envelope (not a security primitive here).
    function md5(value) {
        const bytes = utf8.encode(value), size = Math.ceil((bytes.length + 9) / 64) * 64;
        const buf = new Uint8Array(size); buf.set(bytes); buf[bytes.length] = 128;
        const view = new DataView(buf.buffer); view.setUint32(size - 8, bytes.length * 8, true);
        let state = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476];
        const shifts = [7,12,17,22,5,9,14,20,4,11,16,23,6,10,15,21];
        for (let off = 0; off < size; off += 64) {
            let [a,b,c,d] = state;
            for (let i = 0; i < 64; i++) {
                const round = i >>> 4;
                const f = round === 0 ? (b & c | ~b & d) : round === 1 ? (d & b | ~d & c) : round === 2 ? b ^ c ^ d : c ^ (b | ~d);
                const g = round === 0 ? i : round === 1 ? (5*i+1)%16 : round === 2 ? (3*i+5)%16 : (7*i)%16;
                const x = (a + f + Math.floor(Math.abs(Math.sin(i+1))*4294967296) + view.getUint32(off+g*4,true)) >>> 0;
                const s = shifts[round*4+i%4], next = (b + (x << s | x >>> (32-s))) >>> 0;
                a=d; d=c; c=b; b=next;
            }
            state = state.map((v,i) => (v + [a,b,c,d][i]) >>> 0);
        }
        return state.map(w => [0,8,16,24].map(s => (w >>> s & 255).toString(16).padStart(2,'0')).join('')).join('');
    }
    function headers(message) {
        return Object.fromEntries(((message || {}).headers || []).map(h => [String(h.name).toLowerCase(), String(h.value).trim()]));
    }
    function body(message, response) {
        const part = (message || {})[response ? 'content' : 'postData'] || {};
        return String(part.encoding || '').toLowerCase() === 'base64' ? b64(part.text) : utf8.encode(part.text || '');
    }
    function variants(message, response) {
        let value = body(message, response), out = [];
        for (let i=0; value && i<3; i++) {
            out.push(value);
            try { value=b64(text(value)); } catch (_) { break; }
        }
        return out;
    }
    function json(bytes) { try { return JSON.parse(text(bytes).replace(/^\uFEFF/, '')); } catch (_) { return null; } }
    function inflate(bytes) {
        if (!bytes) return null;
        for (const raw of [false,true]) {
            try {
                const stream = new root.pako.Inflate({raw, chunkSize: 65536});
                let total=0, chunks=[];
                stream.onData = chunk => { total+=chunk.length; if(total>LIMIT) throw new Error('存档解压后过大'); chunks.push(chunk); };
                stream.push(bytes, true);
                if(stream.err || !stream.ended || !chunks.length) continue;
                const out=new Uint8Array(total); let offset=0;
                for(const chunk of chunks) { out.set(chunk,offset); offset+=chunk.length; }
                const result=json(out); if(result && typeof result==='object') return result;
            } catch (_) { /* try raw deflate */ }
        }
        return null;
    }
    function platform(entry) {
        const h=headers(entry.request), channel=h.realchannel || h.channel || h.plat || '';
        return channel ? (/ios/i.test(channel) ? 'ios' : 'android') : /ios\.|\/ios/.test(entry.request.url || '') ? 'ios' : 'android';
    }
    function protocolKey(acc, middle, seed) { return (acc.slice(0,5)+middle).padEnd(10,'0') + (seed || '').slice(0,6).padEnd(6,'0'); }
    function realKeys(entries, acc) {
        const out=new Set();
        for(const e of entries) for(const middle of ['eakec','qwmyk']) {
            const bytes=decrypt(b64(headers(e.response).k || ''),protocolKey(acc,middle,''));
            if(!bytes || bytes.length<1 || bytes.length>128 || bytes.some(v=>v>127)) continue;
            const seed=text(bytes);
            for(let i=0;i<Math.max(1,seed.length-5);i++) out.add(protocolKey(acc,middle,seed.slice(i,i+6)));
        }
        return [...out];
    }
    function envelope(bytes) {
        if(!bytes) return null;
        for(let drop=0;drop<=4;drop++) {
            try {
                const env=b64(text(bytes.slice(0,bytes.length-drop)));
                if(env && env.length>8 && env.length%4===0 && /^\d{8}$/.test(text(env.slice(0,8)))) return env;
            } catch (_) { /* non ASCII */ }
        }
        return null;
    }
    function openInner(env, keys, raw) {
        if(!env) return null;
        for(const key of keys) {
            const data=inflate(decrypt(env.slice(8),key,raw));
            if(data && data.MainRole && data.globalVariable) return {data,version:Number(text(env.slice(0,8)))};
        }
        return null;
    }
    function result(hit, entry, partial) {
        const h=headers(entry.request), version=Number(hit.version || h.ver || hit.data.DBVersion || 0);
        // DBVersion is essential to the protagonist/Xiaoxue sequence rules.
        if(version>0) hit.data.DBVersion=version;
        return {data:hit.data,version:String(version || '未知'),platform:platform(entry),
            channel:h.realchannel || h.channel || '',format:partial?'har-power':'har-full',
            partial:!!partial, warning:partial?'仅提取到角色、装备及相关种子；此 HAR 不含完整世界种子，鬼市等功能可能不可用。请使用桌面版获取完整存档后导入 JSON。':''};
    }
    function decode(har) {
        const entries=har && har.log && har.log.entries;
        if(!Array.isArray(entries)) throw new Error('不是有效的 HAR 文件：缺少 log.entries');
        if(entries.length>100000) throw new Error('HAR 记录过多，请缩短抓包时间后重新导出');
        // Prefer complete saves across the whole capture before considering uploadPower.
        for(const entry of entries) {
            const h=headers(entry.request), command=(h.command || '').toLowerCase();
            if(!/^(upload|save|download|down\d|down$|getsave)/.test(command) || command==='uploadpower') continue;
            const keys=realKeys(entries,h.acc || '');
            const payloads=variants(command.startsWith('down') || command==='getsave'?entry.response:entry.request,command.startsWith('down') || command==='getsave');
            for(const payload of payloads) {
                const packet=json(payload);
                const env=packet && packet.data ? envelope(utf8.encode(packet.data)) : envelope(payload);
                let extra=[];
                if(packet && packet.extra) for(const key of keys) {
                    const psw=decrypt(b64(packet.extra),key);
                    if(psw && psw.length===8 && psw.every(v=>v<128)) extra.push(...suffixes.map(s=>text(psw)+s));
                }
                let hit=openInner(env,[...extra,...innerKeys],false);
                if(hit) return result(hit,entry,false);
                for(const key of keys) {
                    hit=openInner(envelope(decrypt(payload,key)),innerKeys,false);
                    if(hit) return result(hit,entry,false);
                }
                if(['upload3','upload_auto3','download3'].includes(command) && h.session) {
                    const anchor=Math.floor(Date.parse(entry.startedDateTime)/1000);
                    if(!Number.isFinite(anchor)) continue;
                    const cipher=packet && packet.data ? b64(packet.data) : payload;
                    for(const offset of [0,-1,1,-2,2,-3,3,-4,4,-5,5]) {
                        const key=md5(platform(entry)+'_'+h.session+'_'+(anchor+offset)).slice(0,16);
                        hit=openInner(envelope(decrypt(cipher,key,true)),[...extra,...innerKeys],true);
                        if(hit) return result(hit,entry,false);
                    }
                }
            }
        }
        // Most recent usable role snapshot, without merging different accounts/sessions.
        for(const entry of entries.slice().reverse()) {
            const h=headers(entry.request);
            if((h.command || '').toLowerCase()!=='uploadpower') continue;
            for(const key of realKeys(entries,h.acc || '')) for(const cipher of variants(entry.request)) {
                const summary=json(decrypt(cipher,key));
                if(!summary || !summary.data) continue;
                const roles=inflate(b64(summary.data));
                if(!Array.isArray(roles) || !roles.length) continue;
                const main=roles.find(r=>r.IsMaster || r.IsZhu || r.ID===1) || roles[0];
                return result({version:summary.version || h.ver,data:{MainRole:main,Roles:roles,
                    globalVariable:{repute:summary.prestige || 0},Energy:summary.energy || 0,
                    Money:summary.money || 0,SavCode:summary.saveCode || 0,Yue:summary.yue || 0}},entry,true);
            }
        }
        throw new Error('HAR 内未找到可离线解密的存档。请从登录前开始抓包并上传存档；新版随机密钥信封无法仅凭 HAR 解开时，请用桌面版获取完整存档后导入 JSON。');
    }
    root.HarDecoder={decode,md5,decrypt};
    if(typeof module!=='undefined') module.exports=root.HarDecoder;
})(typeof globalThis!=='undefined'?globalThis:self);
