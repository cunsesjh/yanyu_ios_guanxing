# 浏览器离线 HAR 导入

首页支持选择 JSON 或 HAR。HAR 在浏览器的独立 Worker 中解析，不上传文件，
不访问游戏服务器。仍不支持 `.yanyu`。

解析次序：完整存档优先（动态信封、download 的 data/extra、旧 upload 信封），
完整存档均无法解开时才回退到最近可解析的 uploadPower 角色快照。
保留游戏 DBVersion，供主角/于小雪版本化洗脉规则使用。

uploadPower 不等于完整存档：它包含角色、装备及相应种子，但缺少 Rnds 世界种子。
首页会显示“部分数据”及限制提示，并在重新打开页面后保留提示。
不会伪造种子或拼接不同会话的存档。新版 RSA 随机会话密钥信封无法从被动 HAR
恢复时，需用桌面版获取完整存档后导入 JSON；浏览器不能绕过这个限制。

HAR 上限 128 MB，解压数据上限 32 MB，解析超时 120 秒；失败不会覆盖此前导入的数据。
密钥表来自 `yyjh/config/keytables.py` / `keys.json`，当前浏览器模块内只包含公共游戏密钥，
更新版本密钥时需要同步 `web/shared/har_decode.js` 的 passwords/suffixes。

验证：

```sh
node tests/test_har_browser.cjs
node tests/test_har_browser.cjs /absolute/path/to/capture.har
npm run test:pwa
```

基础测试使用 Python 桌面加密器生成匿名夹具，覆盖完整/部分存档、动态上传/下载、
HAR 外层 Base64、Worker/导入接口、错误输入及 JSON 回归。
可选真实 HAR 参数会逐字段比较浏览器输出与桌面 power_save 输出（适用于 uploadPower 样本）。
