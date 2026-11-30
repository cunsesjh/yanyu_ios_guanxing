// Browser decoder parity with Python desktop crypto, using synthetic public fixtures.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const root = path.resolve(__dirname, '..');
global.pako = require('../web/shared/pako.min.js');
const decoder = require('../web/shared/har_decode.js');
const fixtures = JSON.parse(execFileSync('python', ['-c', `
import base64,json,zlib,hashlib
from yyjh.core import xxtea
from yyjh.game.protocol import protocol_key
b64=lambda b:base64.b64encode(b).decode()
save={'MainRole':{'Name':'回归样本'},'Roles':[], 'globalVariable':{}, 'Rnds':{'Sds':{'guishishop':123}}}
blob=zlib.compress(json.dumps(save,ensure_ascii=False).encode())
acc='testaccount'; rk=protocol_key(acc,b'abcdef')
kh=b64(xxtea.encrypt(b'abcdef',protocol_key(acc,b'')))
def entry(cmd,body='',response=None,encoding=None,plat='android'):
    h={'command':cmd,'acc':acc,'session':'12345','plat':plat,'ver':'73648','area':'59'}
    return {'startedDateTime':'2026-11-29T00:00:00Z','request':{'url':'https://andr.wlfy.blue8.cn/api_command','headers':[{'name':k,'value':v} for k,v in h.items()], 'postData':{'text':body,'encoding':encoding}},'response':{'headers':[{'name':'k','value':kh}], 'content':{'text':json.dumps(response or {})}}}
env=b64(b'00073648'+xxtea.encrypt(blob,'xi9iz9h4po06ewkx'))
upload=entry('upload',b64(xxtea.encrypt(env.encode(),rk)))
double=entry('upload',b64(upload['request']['postData']['text'].encode()),encoding='base64')
download=entry('download3',response={'code':0,'data':env,'extra':b64(xxtea.encrypt(b'xi9iz9h4',rk))})
# Raw dynamic envelope: extra padding without a trailing plaintext-length word.
def raw(b,key):
    b=b+b'\\0'*(4-len(b)%4)
    return xxtea._encrypt_py(b,key)
dynenv=b64(b'00073648'+raw(blob,'xi9iz9h4po06ewkx')).encode()
transport=hashlib.md5(b'android_12345_1795910400').hexdigest()[:16]
dynamic=entry('upload3',b64(raw(dynenv,transport)))
dynamicDownload=entry('download3',response={'code':0,'data':dynamic['request']['postData']['text']})
roles=[{'ID':1,'Name':'角色数据','IsMaster':True}]
summary={'data':b64(zlib.compress(json.dumps(roles).encode())),'version':73648}
power=entry('uploadPower',b64(xxtea.encrypt(json.dumps(summary).encode(),rk)))
def har(es):return {'log':{'entries':es}}
print(json.dumps({'save':save,'upload':har([upload]),'double':har([double]),'download':har([download]),'dynamic':har([dynamic]),'dynamicDownload':har([dynamicDownload]),'power':har([power]),'preferFull':har([power,download])}))
`], {cwd: root, encoding: 'utf8'}));
assert.equal(decoder.md5(''), 'd41d8cd98f00b204e9800998ecf8427e');
assert.equal(decoder.md5('abc'), '900150983cd24fb0d6963f7d28e17f72');
for (const name of ['upload', 'double', 'download', 'dynamic', 'dynamicDownload', 'preferFull']) {
    const result = decoder.decode(fixtures[name]);
    assert.equal(result.format, 'har-full', name);
    assert.deepEqual(result.data, {...fixtures.save, DBVersion: 73648}, name);
}
const partial = decoder.decode(fixtures.power);
assert.equal(partial.partial, true);
assert.match(partial.warning, /世界种子/);
assert.equal(partial.data.DBVersion, 73648);
assert.throws(() => decoder.decode({}), /log.entries/);
assert.throws(() => decoder.decode({log:{entries:[]}}), /未找到/);
const malformed = structuredClone(fixtures.power);
malformed.log.entries[0].request.postData.text = 'not valid base64';
assert.throws(() => decoder.decode(malformed), /未找到/);

// Execute the actual worker script and shared import API with a browser-like bridge.
class WorkerBridge {
    constructor() {
        const parent = this;
        const worker = {TextDecoder,TextEncoder,Uint8Array,Uint32Array,DataView,atob, self: null};
        worker.self = worker;
        worker.importScripts = (...files) => files.forEach(f => vm.runInContext(fs.readFileSync(path.join(root,'web/shared',f),'utf8'), context));
        worker.postMessage = data => queueMicrotask(() => parent.onmessage({data}));
        const context = vm.createContext(worker);
        vm.runInContext(fs.readFileSync(path.join(root,'web/shared/har_decode_worker.js'),'utf8'),context);
        this.context = context;
    }
    postMessage(data) { this.context.self.onmessage({data}); }
    terminate() {}
}
async function main() {
    const ctx = vm.createContext({Worker:WorkerBridge,document:{currentScript:{src:'https://example.test/app/shared/save_decrypt.js'}},URL,TextDecoder,Uint8Array,setTimeout,clearTimeout});
    vm.runInContext(fs.readFileSync(path.join(root,'web/shared/save_decrypt.js'),'utf8'),ctx);
    const encode = v => new TextEncoder().encode(JSON.stringify(v));
    const r = await ctx.decryptSaveBytes(encode(fixtures.upload),'save.HAR');
    assert.equal(r.data.MainRole.Name, '回归样本');
    const plain = await ctx.decryptSaveBytes(encode(fixtures.save),'dat.json');
    assert.equal(plain.format,'plain-json');
    await assert.rejects(ctx.decryptSaveBytes(encode({}),'bad.har'), /log.entries/);
    await assert.rejects(ctx.decryptSaveBytes(encode({}),'bad.json'), /PLAIN_JSON_INVALID/);
    // Optional real capture: compare all role/equipment fields with desktop power_save.
    if (process.argv[2]) {
        const file=path.resolve(process.argv[2]);
        const actual=await ctx.decryptSaveBytes(new Uint8Array(fs.readFileSync(file)),file);
        const expected=JSON.parse(execFileSync('python',['-c',
            'import json,sys; from yyjh.capture.decode import power_data,power_save; print(json.dumps(power_save(power_data(sys.argv[1]))))',file],{cwd:root,encoding:'utf8'}));
        assert.equal(actual.format,'har-power');
        assert.deepEqual(JSON.parse(JSON.stringify(actual.data)),{...expected,DBVersion:Number(actual.version)});
        console.log('Real HAR matches desktop: '+actual.data.MainRole.Name+', DBVersion='+actual.version);
    }
    console.log('Browser HAR crypto, complete/partial fallback, worker and JSON regression tests passed');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
