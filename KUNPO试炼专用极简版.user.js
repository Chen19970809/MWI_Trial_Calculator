// ==UserScript==
// @name         KUNPO试炼专用极简版
// @namespace    https://www.milkywayidle.com/
// @version      0.0.10
// @description  上传等级、成就、房屋、迷宫配装、神龛到计算器（内置功能）
// @author       MonsterFC、MusoAlpha、KUNPO成员测试
// @license      MIT
// @match        https://www.milkywayidle.com/*
// @match        https://www.milkywayidlecn.com/*
// @run-at       document-start
// @grant        GM_registerMenuCommand
// @grant        GM_xmlhttpRequest
// @grant        GM.xmlHttpRequest
// @downloadURL  https://github.com/Chen19970809/MWI_Trial_Calculator/raw/refs/heads/main/KUNPO%E8%AF%95%E7%82%BC%E4%B8%93%E7%94%A8%E6%9E%81%E7%AE%80%E7%89%88.user.js
// @updateURL    https://github.com/Chen19970809/MWI_Trial_Calculator/raw/refs/heads/main/KUNPO%E8%AF%95%E7%82%BC%E4%B8%93%E7%94%A8%E6%9E%81%E7%AE%80%E7%89%88.user.js
// @connect      1315858741-5moib0woaa.ap-shanghai.tencentscf.com
// @connect      raw.githubusercontent.com
// @connect      cdn.jsdelivr.net

// ==/UserScript==

(function () {
    'use strict';

    // BEGIN USER MAINTAINED INFO
    // ══ 手动维护区：版本号、更新内容 ══
    // 发布时请同时修改文件头 @version 和下方 SCRIPT_VERSION。
    const SCRIPT_VERSION = '0.0.10';

    // ── 更新日志：key = 版本号，value = 中文更新内容；发新版本时在顶部加一条即可 ──
    const CHANGELOG = {
        '0.0.10': '1. 在公会试炼查看本人的战斗排刀配装，核对装备、符石、技能和触发条件后手动穿戴。电脑端内嵌在左侧，手机浮窗可跨页查看、拖动、缩放和关闭。\n'
            + '2. 同步符石库存、当前镶嵌和各套配装的独立镶嵌。取消指定试炼配装后保留该选择。\n'
            + '3. 技能和光环图标优先复用游戏资源，缺图时保留技能名。',
        '0.0.9': '1. 手动上传配装与自动上传使用相同规则，已指定或唯一匹配时同步试炼配装 ID。其余情况先上传资料，再弹窗选择，多套匹配时只列匹配项。\n'
            + '2. 能从柆雨仓库完整还原的生活配装改用引用。强化或装备有差异时保留原配装，仓库未同步时仍上传完整生活配装。',
        '0.0.8': '1. 「试炼设置」可预览战斗配装、查看出战职业推荐并按改动上传。读取期间防止重复打开。\n'
            + '2. 自动上传优先同步指定配装。未指定时，名称含「试炼」「公会」「工会」且只匹配一套就自动选用。其余情况先上传资料，再弹窗选择，选中即单独上传配装 ID。\n'
            + '3. 柆雨快照新增腰带和符石，迷宫怪物共用战斗配装时按 ID 引用。\n'
            + '4. 会长可在「测试」中启用「显示排刀」和「触发自动上传」。',
        '0.0.7': '移除柆雨仓库上传开关。手动上传配装和周四自动上传时，默认将本角色的仓库数据同步到公会云端。保存设置仅在本机生效。',
        '0.0.6': '周四提醒和强制弹窗改为每周四自动上传一次',
        '0.0.5': '1.新增《允许上传仓库数据到柆雨模拟器》！！！默认关闭、按角色授权'
            + '2.仅上传本人信息，由云函数核对管理员名单并合并，不再同时处理全部成员信息'
            + '2.按角色缓存本人排刀与全员光环，比较云端版本不一致才更新，新增《删除所有缓存》菜单'
            + '3.试炼资料仅上传十种生活迷宫配装，不再附带怪物房间配装；柆雨模拟器独立数据保持不变',
        '0.0.4': '1. fix bug，非KUNPO角色误上传',
        '0.0.3': '修复周四上传提醒偶发不展开：补充数据就绪、跨日及返回页面检查；按角色核对上传记录；自动静默不再挡住上传提醒\n'
            + '2. 内嵌全部45个技能与光环图标，移除外部图标服务器依赖；图标异常时保留提示',
        '0.0.2': '1. 周四强制打开窗口提醒成员更新配装\n'
            + '2. 重新排列按钮图标\n'
            + '3. 职业管理',
        '0.0.1': '极简版本，功能说明：'
            + '1. 上传配装：在有外网环境时点击可一件上传配装等级/成就/房屋/迷宫配装/神龛到数据后台，无需额外操作 \n'
            + '2. 游戏内显示排刀高亮：打开公会试炼页面自动显示应参加的项目\n'
            + '3. 技能面板：根据职业显示推荐使用的技能',
    };

    // END USER MAINTAINED INFO
// BEGIN CHINESE FEEDBACK
// Human-readable feedback only. Protocol keys, payloads and character names are not rewritten.
const feedbackChinese = Object.assign(Object.create(null), {
  'invalid planner identity': '模拟器数据的公会、服务器或角色ID不正确',
  'unknown planner storage schema': '仓库数据格式不受支持，请更新云函数',
  'invalid planner schema/privacy flag': '仓库快照格式或隐私标记不正确',
  'invalid planner character': '仓库快照的角色资料不完整',
  'invalid observedAt': '数据采集时间不正确，请检查设备时间',
  'skills must contain all 17 skills': '必须提供全部17项技能的等级和精确经验',
  'invalid skill/experience': '技能等级或经验数据不正确',
  'invalid equipment array': '装备列表格式不正确',
  'invalid equipment entry': '装备、强化等级、位置或数量不正确',
  'invalid ownerProof': '角色归属证明格式不正确',
  'snapshot exceeds 4MB': '仓库快照超过4MB，未上传',
  'invalid/oversized snapshot': '仓库快照为空或超过4MB',
  'planner storage write failed': '仓库数据保存失败，请稍后重试',
  'planner read permission required': '没有仓库读取权限，请检查专用读取授权',
  'planner listing failed': '仓库数据目录读取失败',
  'planner character not found': '尚未找到该角色的仓库数据',
  'unexpected planner key': '仓库存储路径异常，请检查云端数据',
  'planner storage read failed': '仓库数据读取失败',
  'MWI_V2_DATA_KEY must encode exactly 32 random bytes': '数据加密密钥格式不正确：MWI_V2_DATA_KEY必须为32字节随机值的64位十六进制或标准Base64',
  'Invalid MWI_V2_DATA_KEY': '数据加密密钥格式不正确，请检查MWI_V2_DATA_KEY',
  'Data structure too large': '数据结构过大或层级过深，请减少上传内容',
  'Invalid number': '数据中存在无效数字',
  'Text too long': '文本内容过长，请精简后重试',
  'Array too large': '列表项目过多，请分批处理',
  'Invalid JSON value': '数据格式不正确，无法处理',
  'Unsafe object key': '数据包含不允许的字段名称',
  'Guild not allowed': '当前公会未获准使用此云函数',
  'Invalid real character identity': '服务器或真实角色ID不正确',
  'Invalid encrypted record': '加密数据格式不正确',
  'Storage read failed': '云端数据读取失败，请检查存储桶权限',
  'Storage write failed': '云端数据保存失败，请检查存储桶权限',
  'Storage listing failed': '云端数据目录读取失败，请检查列举权限',
  'Invalid storage prefix': '云端数据目录异常',
  'Partition history limit reached; administrator compaction required': '此部分的历史记录已达读取上限，请联系管理员整理云端数据',
  'Invalid storage pagination': '云端数据分页异常，请稍后重试',
  'Roster listing failed': '成员名单目录读取失败，请检查存储桶列举权限',
  'Administrator has not uploaded a roster': '管理员尚未上传成员名单，请先在插件中同步名单',
  'Invalid roster key': '成员名单存储路径异常',
  'Invalid credential': '读取凭证无效，请重新获取数据',
  'Expired/invalid credential': '读取凭证已过期或无效，请重新获取数据',
  'Administrator credential required': '管理员密码不正确，或未提供管理员密码',
  'Invalid shared-space ID': '共享空间ID不正确，请检查共享链接',
  'Roster must be an array of at most 1000 members': '成员名单格式不正确，最多支持1000名成员',
  'Roster CAS requires a COS bucket that has never enabled versioning; cannot safely update roster': '无法安全更新名单：请确认存储桶从未开启版本控制，并授予云函数查询版本状态的权限',
  'Roster changed; reload before replacing': '成员名单已更新，请重新读取后再提交',
  'Invalid initial roster revision': '首次上传名单的版本信息不正确',
  'Invalid roster member flags': '成员状态或名单标记不正确',
  'Duplicate identity/name or invalid member name': '名单中存在重复ID、重复名字或无效名字',
  'displayId must be unique; it is not the game ID': '展示序号必须有效且唯一，请勿与游戏角色ID混用',
  'Roster changed concurrently; reload before replacing': '其他管理操作已更新名单，请重新读取后再提交',
  'Roster write failed': '成员名单保存失败，请检查存储桶写入权限',
  'Invalid RSA public key': '读取加密公钥不正确，请刷新页面后重试',
  'RSA key must be 2048–4096 bits': '读取加密公钥长度必须为2048至4096位',
  'Invalid read scopes': '请求的数据读取范围不正确',
  'Invalid reader subjects': '指定的读取角色范围不正确',
  'Unknown credential type': '不支持此授权类型',
  'Unexpected patch key': '云端变更记录路径异常',
  'Patch integrity mismatch': '云端变更记录完整性检查失败，请联系管理员',
  'observedAt must be a millisecond timestamp, at most 60 seconds in the future': '采集时间必须为毫秒时间戳，且不能超过当前时间一分钟，请检查设备时间',
  'Invalid personal profile': '个人资料格式不正确',
  'Use explicit clear operations; null is not a personal snapshot': '不能用空值清除个人资料，请提交明确的清空操作',
  'Profile levels must have 10 valid life skill levels': '个人资料必须包含10项有效的生活技能等级',
  'Invalid loadouts': '配装列表不正确，最多支持100套配装',
  'Invalid personal professions': '个人职业数据格式不正确',
  'Invalid profession list': '个人职业列表不正确',
  'Invalid selected profession': '当前出战职业数据不正确',
  'Not an active roster member': '该角色不在当前有效公会成员名单中',
  'Only personal profile, professions and planner data may be uploaded': '个人上传只允许包含本人资料、职业和已授权的仓库快照',
  'Planner warehouse upload requires explicit consent': '仓库同步请求未通过，请更新插件后重试',
  'Cannot upload another character snapshot': '仓库快照与本次提交的角色不一致',
  'Planner and upload observedAt must match': '仓库快照与本次上传的采集时间不一致',
  'No permitted fields to upload': '没有可以上传的有效字段',
  'Invalid shared changes': '公共设置变更格式不正确',
  'Unknown shared section': '不支持此公共设置类别',
  'Invalid shared field': '公共设置字段不正确',
  'Trials must be an array': '试炼配置必须为列表',
  'Invalid profession catalog': '公共职业目录格式不正确',
  'No changes': '没有需要保存的变更',
  'Read scope denied': '没有读取所选数据的权限',
  'Read key does not match credential': '读取公钥与授权不一致，请重新获取数据',
  'Invalid request ID': '请求标识不正确，请刷新后重试',
  'Character outside allowed roster': '该角色不在允许读取的当前公会名单中',
  'Guild-wide sections require a guild-wide reader grant': '读取公会公共设置需要对应的全公会授权',
  'Invalid read pagination': '读取分页参数不正确',
  'Response too large; reduce page size': '本次返回数据超过4MB，请减少每页人数后重试',
  'Invalid trial state': '试炼总数据格式不正确',
  'V2 API has not been enabled': '新版接口尚未启用，请在云函数中设置MWI_V2_ENABLED=1',
  'Use POST for V2 API': '新版接口需要使用正确的提交方式，请更新插件或网页',
  'Missing COS credentials': '云函数缺少存储桶身份凭据，请检查执行角色或云端密钥配置',
  'Request exceeds 4MB': '上传请求超过4MB，请减少数据后重试',
  'Invalid JSON': '提交的数据无法解析，请检查数据格式',
  'Invalid request': '请求格式不正确',
  'Unknown V2 action': '不支持此操作，请更新插件、网页和云函数',
  'invalid X-Auth': '云函数访问口令不正确，请检查共享设置',
  'missing COS credential': '云函数缺少存储桶身份凭据，请检查执行角色或云端密钥配置',
  'NoSuchKey': '云端尚无对应数据，请先由管理员初始化',
  'invalid d (too small or not a string)': '旧版上传数据格式不正确，请更新插件和网页',
  'method not allowed': '请求方式不受支持，请更新插件或网页',
  'Internal server error': '云函数内部处理失败，请查看云函数日志或稍后重试',
  'server error': '云函数处理失败，请稍后重试',
});
const feedbackFields = { levels: '生活技能等级', equipment: '装备', loadouts: '配装', houseRoomLevels: '房屋等级', achievements: '成就', achievementsValue: '成就加成', shrines: '神龛', auras: '光环', skills: '技能设置', plan: '排刀', trials: '试炼配置', profs: '职业目录', list: '职业列表', selected: '出战职业', actionTypeBuffs: '行动加成', achievementActionTypeBuffsDict: '成就加成' };
const feedbackPatterns = [];
let feedbackLocalesLoaded = false;
function addFeedbackChinese(english, chinese) {
  for (const [key, source] of Object.entries(english || {})) {
    const target = chinese?.[key]; if (typeof source !== 'string' || typeof target !== 'string' || !source) continue;
    feedbackChinese[source] = target;
    const parts = source.split(/(\{[^{}]+\})/g), variables = parts.filter(part => /^\{[^{}]+\}$/.test(part));
    if (!variables.length) continue;
    const pattern = '^' + parts.map(part => /^\{[^{}]+\}$/.test(part) ? '([\\s\\S]*?)' : part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('') + '$';
    feedbackPatterns.push({ regex: new RegExp(pattern), variables, target });
  }
}
function feedbackZh(value) {
  if (value == null || value === '') return '';
  const text = String(value?.message || value).trim().replace(/^(?:Error|TypeError|RangeError|SyntaxError|DOMException):\s*/, '');
  if (!feedbackLocalesLoaded) {
    try { if (typeof I18N !== 'undefined') { addFeedbackChinese(I18N.en, I18N.zh); feedbackLocalesLoaded = true; } } catch (_) {}
  }
  if (feedbackChinese[text]) return feedbackChinese[text];
  if (/^Missing secure configuration:\s*/.test(text)) return '云函数配置缺失或长度不足32字符，请检查：' + text.replace(/^Missing secure configuration:\s*/, '');
  if (/^Invalid profile field:\s*/.test(text)) { const field = text.replace(/^Invalid profile field:\s*/, ''); return '个人资料字段格式不正确：' + (feedbackFields[field] || '未知字段'); }
  if (/^guild not allowed:/.test(text)) return '该公会未获准使用此云函数';
  if (/^payload shrank too much:/.test(text)) return '上传数据体积明显小于上次，已阻止覆盖，请检查数据是否完整';
  if (/AccessDenied|Access Denied|UnauthorizedOperation|SignatureDoesNotMatch/.test(text)) return '存储桶访问被拒绝，请检查云函数执行角色、密钥和存储桶权限';
  if (/NoSuchBucket/.test(text)) return '找不到配置的存储桶，请核对存储桶名称和地区';
  if (/Failed to fetch|fetch failed|NetworkError|Network request failed|Load failed|ECONNRESET|ENOTFOUND|ETIMEDOUT|ECONNREFUSED/i.test(text)) return '网络连接失败，请检查网络、云函数地址和跨域设置后重试';
  if (/timeout|timed out|TimeoutError/i.test(text)) return '请求超时，请稍后重试';
  if (/OperationError|operation-specific reason|unable to authenticate data|bad decrypt|Unsupported state/i.test(text)) return '加密数据处理失败，请核对访问密码和云端加密配置';
  if (/Unexpected token|Unexpected end of JSON|is not valid JSON|JSON Parse error/i.test(text)) return '返回数据无法解析，请确认云函数部署及数据格式正确';
  if (/Invalid URL|Failed to construct .*URL/i.test(text)) return '云函数地址格式不正确，请检查共享设置';
  if (/AbortError|aborted/i.test(text)) return '操作已取消或连接已中断，请重试';
  for (const item of feedbackPatterns) {
    const match = item.regex.exec(text); if (!match) continue;
    let output = item.target; item.variables.forEach((variable, index) => { output = output.split(variable).join(match[index + 1]); }); return output;
  }
  for (const [source, target] of Object.entries(feedbackChinese)) if (source.length > 12 && text.includes(source)) return text.replace(source, target);
  if (/^云端字段已变化/.test(text)) return text.replace(/：([^：]+)$/, (_, field) => '：' + (feedbackFields[field] || '对应字段'));
  if (/[\u3400-\u9fff]/.test(text)) return text;
  return '操作未能完成，请稍后重试；若仍失败，请检查云端配置';
}
function feedbackError(error) {
  const result = new Error(feedbackZh(error?.message || error));
  result.cause = error;
  if (error?.status !== undefined) result.status = error.status;
  if (error?.code !== undefined) result.code = error.code;
  return result;
}

const alert = value => window.alert(feedbackZh(value));
const confirm = value => window.confirm(feedbackZh(value));
const prompt = (message, value) => window.prompt(feedbackZh(message), value);
// END CHINESE FEEDBACK

    // ── 公会校验默认值 ──
    const GUILD_DEFAULTS = Object.freeze({ name: 'KUNPO', id: 2515 });
    const guildConfig = { name: GUILD_DEFAULTS.name, id: GUILD_DEFAULTS.id };

    // ── 手动填写参数对应的存储键 ──
    const K_GUILD_NAME = 'kunpo_guild_name';
    const K_GUILD_ID = 'kunpo_guild_id';
    const K_MANUAL_PLAN = 'kunpo_manual_plan';
    const K_TEST_AUTO_UPLOAD = 'kunpo_show_test_auto_upload';
    const K_LAST_UPLOAD = 'kunpo_last_upload';   // 上次成功上传配装的时间戳（毫秒），用于面板提示
    // 上次见过的脚本版本。全局键（所有角色共用，不按角色隔离）。
    // 游戏启动时：内置版本 > 记录版本 → 弹窗显示区间内的更新内容，并把记录更新为当前版本。
    const K_LAST_SEEN_VERSION = 'kunpo_last_seen_version';
    const K_COS_API = 'kunpo_cos_api';           // 云函数地址（COS 通道；留空则用内置默认值）
    const K_COS_TOKEN = 'kunpo_cos_token';       // 云函数访问口令 X-Auth（留空则用内置默认值）


    const CALC_URL_STORAGE_KEY = 'mwi_trial_calc_url';
    const CALC_URL_XOR_KEY = 0x5A;
    const CALC_DEFAULT_URL_ENC = Object.freeze([50,46,46,42,41,96,117,117,57,50,63,52,107,99,99,109,106,98,106,99,116,61,51,46,50,47,56,116,51,53,117,23,13,19,5,14,40,51,59,54,5,25,59,54,57,47,54,59,46,53,40,117,101,61,47,51,54,62,103,17,15,20,10,21,124,56,51,52,103,108,59,108,109,107,108,105,105,60,111,60,110,59,60,111,63,104,99,57,108,56,98,98,57,124,42,45,62,103,98,104,109,104,98,106,105,99,110]);
    function decodeXorUrl(enc) {
        let s = '';
        for (let i = 0; i < enc.length; i++) {
            s += String.fromCharCode(enc[i] ^ CALC_URL_XOR_KEY);
        }
        return s;
    }
    function decodeCalcDefaultUrl() { return decodeXorUrl(CALC_DEFAULT_URL_ENC); }
    const IMPORT_HASH_PARAM = 'mwiImport';
    // URL hash 长度上限保护（编码后字符数），超过则退回 JSON 下载
    const MAX_IMPORT_URL_PAYLOAD_LENGTH = 1800000;

    const SKILL_LABELS = Object.freeze(['Milking','Foraging','Woodcutting','Cheesesmithing','Crafting','Tailoring','Cooking','Brewing','Alchemy','Enhancing']);
    const SKILL_LABELS_CN = Object.freeze(['挤奶','采摘','伐木','奶酪锻造','制作','缝纫','烹饪','冲泡','炼金','强化']);
    // 与 index.html 的 SKILL_KEYS 一致；生活试炼卡片图标的 use href 末段即此 slug。
    const SKILL_KEYS = Object.freeze(['milking','foraging','woodcutting','cheesesmithing','crafting','tailoring','cooking','brewing','alchemy','enhancing']);

    const AURA_MAP = Object.freeze({
        revive: '/abilities/revive',
        insanity: '/abilities/insanity',
        invincible: '/abilities/invincible',
        speed: '/abilities/speed_aura',
        guardian: '/abilities/guardian_aura',
        physical: '/abilities/fierce_aura',
        critical: '/abilities/critical_aura',
        elemental: '/abilities/mystic_aura',
    });

    // ── 游戏内显示排刀（参考试炼显示在游戏内脚本）──────────────────────
    // 高亮当前角色的试炼，并显示本人只读战斗配装。
    // 云函数地址本身不是秘密：没有 X-Auth 口令连读都读不到。COS_AUTH_TOKEN 对应
    // 云函数环境变量 MWI_AUTH。公会为 KUNPO（游戏内读到且设置一致）时直接用这两个
    // 内置默认凭证（混淆存放，防君子不防小人）。
    // 优先级：本地存储 > 内置常量 > 空（空则需在「⚙ 设置」里手动填）。
    // ── 以后想让凭证彻底从代码里退役 ──
    //    等所有成员的本地都有了值之后，把下面两个数组改成空数组 [] 即可：
    //    decodeXorUrl([]) 返回 ''，于是只剩「读本地」，新装的用户需要到设置里手填。
    const COS_API_BASE_ENC = Object.freeze([50,46,46,42,41,96,117,117,107,105,107,111,98,111,98,109,110,107,119,111,55,53,51,56,106,45,53,59,59,116,59,42,119,41,50,59,52,61,50,59,51,116,46,63,52,57,63,52,46,41,57,60,116,57,53,55]);
    const COS_AUTH_TOKEN_ENC = Object.freeze([17,15,20,10,21,104,106,104,108,106,99,104,111]);
    function decodeCosApiBase() { return decodeXorUrl(COS_API_BASE_ENC); }
    function decodeCosToken() { return decodeXorUrl(COS_AUTH_TOKEN_ENC); }
    // 读取：本地存储优先，其次内置常量
    function getCosApiBase() {
        try { const v = String(readCfg(K_COS_API) || '').trim(); if (v) return v; } catch (_) {}
        return decodeCosApiBase();
    }
    function getCosToken() {
        try { const v = String(readCfg(K_COS_TOKEN) || '').trim(); if (v) return v; } catch (_) {}
        return decodeCosToken();
    }
    // 打开游戏后把内置值落盘：为「以后删掉内置常量」铺路
    function seedCosCredentials() {
        try {
            if (!readCfg(K_COS_API)) { const a = decodeCosApiBase(); if (a) writeCfg(K_COS_API, a); }
            if (!readCfg(K_COS_TOKEN)) { const t = decodeCosToken(); if (t) writeCfg(K_COS_TOKEN, t); }
        } catch (_) { /* ignore */ }
    }
    // 是否走 COS：① 游戏内读到的公会是 KUNPO 且未被门控拦截（与「内置默认地址」同口径）
    //             ② 共享地址里的 guild 也是 KUNPO（避免别的公会误写进这个桶）
    // 函数 URL 可能返回「集成响应」（原生 body）或「透传」（外层再包 statusCode/headers/body）
    const TRIAL_CARD_SELECTOR = 'div[class*="trialTile"]';
    // 注：排刀不再按时间缓存（原 ASSIGNMENT_CACHE_MS / ASSIGNMENT_POLL_MS 已移除），
    // 改为「本会话成功拉过一次就不再自动拉」，见 assignmentState.fetchedOnce。
    const BATTLE_TRIAL_SLUGS = Object.freeze(['hedgehog', 'swarm', 'chameleon', 'jellyfish', 'badger']);
    // 战斗试炼 slug → 中文名（与 index.html 的 BATTLE_TRIAL_ICONS 顺序一致）。
    const BATTLE_TRIAL_ZH = Object.freeze({
        hedgehog: '刺猬', swarm: '虫群', chameleon: '变色龙', jellyfish: '水母', badger: '獾',
    });
    // 技能 slug → 中文名（与 index.html 的 COMBAT_ABILITY_ICONS 一致）。
    const ABILITY_NAME_ZH = Object.freeze({
        insanity: '疯狂', invincible: '无敌', revive: '复活',
        guardian_aura: '守护光环', speed_aura: '速度光环', fierce_aura: '物理光环',
        critical_aura: '暴击光环', mystic_aura: '元素光环',
        elemental_affinity: '元素增幅', precision: '精确', berserk: '狂暴', frenzy: '狂速',
        pestilent_shot: '疫病射击', penetrating_shot: '贯穿射击', penetrating_strike: '贯心之刺',
        puncture: '破甲之刺', maim: '血刃斩', crippling_slash: '致残斩', fracturing_impact: '碎裂冲击',
        sweep: '重扫', stunning_blow: '重锤', quick_shot: '快速射击', steady_shot: '稳定射击',
        rain_of_arrows: '箭雨', water_strike: '流水冲击', ice_spear: '冰枪术', frost_surge: '冰霜爆裂',
        mana_spring: '法力喷泉', entangle: '缠绕', toxic_pollen: '剧毒粉尘', natures_veil: '自然菌幕',
        life_drain: '生命吸取', fireball: '火球', flame_blast: '熔岩爆裂', firestorm: '火焰风暴',
        smoke_burst: '烟爆灭影', rejuvenate: '群体治疗术', quick_aid: '快速治疗术',
        taunt: '嘲讽', provoke: '挑衅', toughness: '坚韧', elusiveness: '闪避',
        vampirism: '吸血', retribution: '惩戒', spike_shell: '尖刺防护',
    });
    const assignmentState = {
        // fetchedOnce：本会话已经成功拉过一次排刀。此后不再自动拉取
        // （进入试炼界面 / 轮询都不再触发），只有手动点「显示排刀」或改设置才强制拉。
        doc: null, fetchedAt: 0, fetchedOnce: false, inFlight: false,
        timer: 0, pollTimer: null, observer: null, rendering: false,
        forceShowExpired: false,  // 手动查看已过期排刀，手机浮窗保留到关闭或更换排刀
        // 试炼页面是否已打开（页面里有试炼卡片）：用于「刚打开页面的那一次」才提示。
        cardsPresent: false,
        lastCharacterName: '', ownerKey:'', expiryTimer:0, previewClosed:false,
    };

    // 调试桥：控制台可排查「排刀拉不到 / 过期」等问题。state 在下方声明，仅在调用时读取，安全。
    // 注意：脚本 @grant 了 GM_*，运行在隔离世界，脚本内 window 与页面主世界 window 不同；
    // 必须把桥挂到 unsafeWindow 才能在页面控制台（主世界）访问到。
    try {
        const bridge = {
            get doc() { return assignmentState.doc; },
            charName() { return String((state.character && state.character.name) || '').trim(); },
            assignmentConfig() { return assignmentConfig(); },
            guildRestricted() { return guildRestricted(); },
            async fetchPlan(force) { return fetchPlan(!!force); },
            async diag() {
                const cfg = assignmentConfig();
                console.log('【calculator URL 解析 cfg】', cfg);
                if (!cfg) { console.log('⚠ cfg 为空：设置里「计算器地址」缺少 bin/pwd 参数（guild 默认 KUNPO）'); return; }
                console.log('【当前角色】', String((state.character && state.character.name) || '').trim() || '(未识别)');
                try {
                    const plan = await fetchPlan(true);
                    console.log('【拉取成功，plan 存在，顶层字段】', plan && Object.keys(plan));
                } catch (e) {
                    console.log('【拉取失败 / 无 plan】', e && e.message ? e.message : e);
                }
            },
        };
        if (typeof unsafeWindow !== 'undefined') unsafeWindow.__KUNPO = bridge;
        window.__KUNPO = bridge;
    } catch (_) { /* ignore */ }

    // 恢复 MessageEvent 原生 getter / 移除 resize 监听时需要这两个引用。
    let originalMessageDataGetter = null;
    let uiResizeHandler = null;
    // 试炼结束后整体静默的开关（见文末「试炼结束检测」一节）。
    // holdSilenceOff：用户在设置里点过「取消静默」→ 本会话内自动结束判定不再触发静默（「打开静默」可解除）。
    const trialEndState = { ended: false, reason: '', watchTimer: 0, silenced: false, evidenceLogged: false, holdSilenceOff: false };

    const state = {
        character: null,
        skills: new Map(),
        abilities: new Map(),
        dataReady: false,
        uiRoot: null,
        iconButton: null,
        panelEl: null,
        statusText: null,
        seenEvents: new WeakSet(),
        loadoutDataSeen: false,
        loadoutCheckStartTime: 0,
        statusPollInterval: null,
        profOpening: null,
        trialChoicePrompt: null,
        manualUploadId: null,
    };

    // ── 右下角 UI：可拖动 K 图标（收起态） + 点击在当前位置展开面板 ──────────
    // 参考 TMD 公会试炼资料同步助手的 collapsed-frog 实现：pointer 拖拽 + 边界钳制 + 位置持久化。
    const UI_COLLAPSED_KEY = 'kunpo_ui_collapsed';
    const UI_POSITION_KEY = 'kunpo_ui_icon_pos';
    const STATUS_KIND_COLORS = Object.freeze({
        idle:  '#9db4d8',
        good:  '#3ddc84',
        busy:  '#ffd75e',
        error: '#ff6b6b',
    });

    function setStatus(text, kind = 'idle') {
        text = feedbackZh(text);
        if (state.statusText) {
            state.statusText.textContent = text;
            state.statusText.style.color = STATUS_KIND_COLORS[kind] || STATUS_KIND_COLORS.idle;
        }
        if (state.iconButton) {
            state.iconButton.title = `KUNPO 试炼专用：${text}\n拖动移动位置；点击展开面板`;
        }
    }

    function readUiPosition() {
        try {
            const raw = JSON.parse(localStorage.getItem(UI_POSITION_KEY) || 'null');
            if (raw && Number.isFinite(raw.x) && Number.isFinite(raw.y)) return raw;
        } catch (_) { /* ignore */ }
        return null;
    }

    function writeUiPosition(pos) {
        try { localStorage.setItem(UI_POSITION_KEY, JSON.stringify(pos)); } catch (_) { /* ignore */ }
    }

    // 把坐标钳制在视口内（margin 边距），默认按 46px 图标尺寸。
    function clampUiPosition(pos, width, height) {
        const margin = 8;
        const w = width || 46, h = height || 46;
        const maxX = Math.max(margin, window.innerWidth - w - margin);
        const maxY = Math.max(margin, window.innerHeight - h - margin);
        return {
            x: Math.round(Math.min(Math.max(Number(pos?.x) || margin, margin), maxX)),
            y: Math.round(Math.min(Math.max(Number(pos?.y) || margin, margin), maxY)),
        };
    }

    // 图标落位：优先已保存位置，否则右下角默认位。
    function placeIcon(pos) {
        if (!state.uiRoot) return null;
        const fallback = { x: window.innerWidth - 60, y: window.innerHeight - 60 };
        const p = clampUiPosition(pos || readUiPosition() || fallback);
        state.uiRoot.style.left = `${p.x}px`;
        state.uiRoot.style.top = `${p.y}px`;
        state.uiRoot.style.right = 'auto';
        state.uiRoot.style.bottom = 'auto';
        return p;
    }

    // 面板尺寸变化后重新钳制到视口内。
    // 场景：展开/收起设置表单、公会警告条插入，都会让面板变高，
    // 若不重新钳制，面板底部会伸出视口，最下面的内容看不见。
    function clampPanelToViewport() {
        if (!state.uiRoot) return;
        if (state.uiRoot.dataset.collapsed === 'true') { placeIcon(readUiPosition()); return; }
        if (!state.panelEl) return;
        const rect = state.panelEl.getBoundingClientRect();
        const p = clampUiPosition(
            { x: parseFloat(state.uiRoot.style.left), y: parseFloat(state.uiRoot.style.top) },
            rect.width,
            rect.height,
        );
        state.uiRoot.style.left = `${p.x}px`;
        state.uiRoot.style.top = `${p.y}px`;
    }

    // ── 面板 intro 提示行 ───────────────────────────────────────────────
    // 显示当前角色上次上传时间与周四自动上传成功状态；日期按北京时间判断。
    function uploadDayKey(ts) {
        const value = Number(ts);
        if (!Number.isFinite(value) || value <= 0) return '';
        const shifted = new Date(value + 8 * 3600e3);
        return Number.isFinite(shifted.getTime()) ? shifted.toISOString().slice(0, 10) : '';
    }
    function lastUploadTimestamp() {
        const name = currentCharacterName();
        if (!name) return 0;
        // 历史全局值无法确定属于哪个角色，不能用作「当前角色今天已上传」的依据。
        try { return Number(localStorage.getItem(K_LAST_UPLOAD + '::' + name)) || 0; } catch (_) { return 0; }
    }
    function uploadedToday() {
        const ts = lastUploadTimestamp();
        return ts > 0 && uploadDayKey(ts) === uploadDayKey(Date.now());
    }
    function recordSuccessfulUpload(name) {
        // 网络请求期间可能切换角色；成功记录必须属于这次实际上传的角色。
        const keyName = String(name || '').trim();
        if (!keyName) return;
        try { localStorage.setItem(K_LAST_UPLOAD + '::' + keyName, String(Date.now())); } catch (_) {}
    }
    // 北京时间周四自动上传；与面板展开、收起及试炼静默状态无关。
    const thursdayAutoState = {timer:0,listening:false,running:false,retryAt:new Map(),completed:new Set()};
    function thursdayAutoKey() {
        const id=Number(state.character?.id),server=plannerServer().replace('milkywayidlecn.com','milkywayidle.com');
        return Number.isSafeInteger(id) && id>0 && server?'kunpo_thursday_auto_v1::'+server+'::'+id:'';
    }
    function thursdayAutoCompleted(key=thursdayAutoKey(),day=uploadDayKey(Date.now())) {
        if(!key)return false;
        if(thursdayAutoState.completed.has(key+'::'+day))return true;
        try{return JSON.parse(localStorage.getItem(key) || 'null')?.day===day;}catch(_){return false;}
    }
    async function syncThursdayAutoUpload(mode) {
        // focus、pageshow 等事件会传入 Event，只有会长主动点击才跳过日期及已上传判断。
        const testing = mode === 'owner-test';
        const notify = text => { if (testing) showAssignmentToast(text, 5500); };
        if (testing && !canUseOwnerTests()) return;
        if (state.manualUploadId && state.manualUploadId === String(state.character?.id)) return notify('正在手动上传配装');
        if (thursdayAutoState.running) return notify('已有自动上传正在进行');
        const now=Date.now(),day=uploadDayKey(now),key=thursdayAutoKey();
        if (!testing && (new Date(now+8*3600e3).getUTCDay()!==4 || uploadedToday() || thursdayAutoCompleted(key,day) || (thursdayAutoState.retryAt.get(key) || 0)>now)) return;
        if (!key || !state.dataReady || !isKunpoMember()) return notify('角色或公会资料尚未就绪');
        thursdayAutoState.running=true;
        const lockKey=key+'::lease',owner=String(now)+'-'+Math.random();
        const busy='其他窗口正在上传，请稍后再试';
        let claimed=false;
        try {
            const run=async()=>{
                if(!testing && (uploadedToday() || thursdayAutoCompleted(key,day)))return;
                try{
                    const lease=JSON.parse(localStorage.getItem(lockKey) || 'null');
                    if(lease && lease.until>Date.now())return notify(busy);
                    localStorage.setItem(lockKey,JSON.stringify({owner,until:Date.now()+300000}));
                    if(JSON.parse(localStorage.getItem(lockKey) || 'null')?.owner!==owner)return notify(busy);
                    claimed=true;
                }catch(_){claimed=true;}
                const id=state.character?.id;
                guildCloudAssertCurrent(id);
                const gs=getGameState();
                const liveSkills=plannerMap(gs,'characterSkillMap','characterSkillDict');
                const liveAbilities=plannerMap(gs,'characterAbilityMap','characterAbilityDict');
                if(!liveSkills || !liveAbilities)return notify('技能数据尚未就绪');
                const skillRows=plannerRows(liveSkills).map(({key,row})=>({skillHrid:row?.skillHrid || key,level:Number(row?.level || 0)})).filter(row=>PLANNER_SKILLS.includes(row.skillHrid) && Number.isFinite(row.level) && row.level>0);
                if(new Set(skillRows.map(row=>row.skillHrid)).size!==17)return notify('尚未读取到完整的 17 项技能');
                const profiles=buildMembersPayloadForBridge(),profile=profiles?.[0];
                // 避免 WebSocket 初始化中途只有部分技能时上传不完整资料。
                if(!profile || !Array.isArray(profile.characterSkills) || profile.characterSkills.length<17 || profile.sharableCharacter?.name!==currentCharacterName())return notify('角色资料尚未就绪，请稍后重试');
                // 静默后 WebSocket 缓存可能不再更新，自动上传必须取当前游戏状态。
                profile.characterSkills=skillRows;
                const abilityLevels=new Map(plannerRows(liveAbilities).map(({key,row})=>[row?.abilityHrid || key,Number(row?.level || 0)]));
                profile.auras=Object.fromEntries(Object.entries(AURA_MAP).map(([label,hrid])=>[label,abilityLevels.get(hrid) || 0]));
                guildCloudAssertCurrent(id);
                if(key!==thursdayAutoKey() || (testing && !canUseOwnerTests(gs)))return notify('角色或公会职位已变化，请重新操作');
                if(!testing && uploadedToday())return;
                await guildV2Upload(profile,{automatic:true,ownerTest:testing});
                thursdayAutoState.completed.add(key+'::'+day);
                try{localStorage.setItem(key,JSON.stringify({day,uploadedAt:Date.now()}));}catch(_){}
                updateIntroLine();
            };
            if(typeof navigator!=='undefined' && navigator.locks?.request)await navigator.locks.request(key,{ifAvailable:true},lock=>lock?run():notify(busy));
            else await run();
        }catch(error){
            if (testing) notify('自动上传失败，' + feedbackZh(error?.message || error));
            else {
                thursdayAutoState.retryAt.set(key,Date.now()+300000);
                console.warn('[KUNPO] 周四自动上传未完成，稍后重试：',error.message || error);
            }
        }finally{
            if(claimed)try{if(JSON.parse(localStorage.getItem(lockKey) || 'null')?.owner===owner)localStorage.removeItem(lockKey);}catch(_){}
            thursdayAutoState.running=false;
        }
    }
    function startThursdayAutoUpload() {
        if(!thursdayAutoState.listening){
            window.addEventListener('focus',syncThursdayAutoUpload);
            window.addEventListener('pageshow',syncThursdayAutoUpload);
            document.addEventListener('visibilitychange',syncThursdayAutoUpload);
            thursdayAutoState.listening=true;
        }
        if(!thursdayAutoState.timer)thursdayAutoState.timer=setInterval(syncThursdayAutoUpload,30000);
        void syncThursdayAutoUpload();
    }
    function stopThursdayAutoUpload() {
        clearInterval(thursdayAutoState.timer);thursdayAutoState.timer=0;
        if(thursdayAutoState.listening){
            window.removeEventListener('focus',syncThursdayAutoUpload);
            window.removeEventListener('pageshow',syncThursdayAutoUpload);
            document.removeEventListener('visibilitychange',syncThursdayAutoUpload);
            thursdayAutoState.listening=false;
        }
    }

    function cleanupScriptTimers() {
        stopThursdayAutoUpload();
        cleanupStatusPolling();
    }
    // 一次性迁移：本地还没有上传时间时，若本会话已拉到云端数据、且缓存里「自己」这条
    // 的光环至少有一个 > 0，说明之前上传过 → 把上次上传时间定为 2026-09-25，
    // 避免老成员因为新功能上线被误判成「从未上传」而在周四被反复提醒。
    function seedLastUploadFromCache() {
        try {
            if (lastUploadTimestamp() > 0) return;      // 已有记录，不覆盖
            if (!cloudRecordCache.data) return;                  // 本会话还没拉到数据
            const myName = currentCharacterName();
            if (!myName) return;
            const list = Array.isArray(cloudRecordCache.data.members) ? cloudRecordCache.data.members : [];
            const me = list.find(function (m) { return m && String(m.name || '').trim() === myName; });
            if (!me || !me.auras || typeof me.auras !== 'object') return;
            const hasAura = Object.keys(AURA_MAP).some(function (k) { return Number(me.auras[k] || 0) > 0; });
            if (!hasAura) return;
            writeCfg(K_LAST_UPLOAD, String(new Date(2026, 8, 25).getTime()));   // 2026-09-25 本地零点
        } catch (_) { /* ignore */ }
    }
    function updateIntroLine() {
        guildCloudSyncRosterButton();
        const el = state.introEl;
        if (!el) return;
        seedLastUploadFromCache();
        const ts = lastUploadTimestamp();
        const cached = !!cloudRecordCache.data;
        let text;
        if (ts > 0) {
            const d = new Date(ts);
            const pad = (n) => String(n).padStart(2, '0');
            text = '上次上传：' + d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())
                + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
        } else if (cached) {
            // 已拉到数据还没记录 → 这时「尚未上传过配装」才是确定的结论
            text = '尚未上传过配装';
        } else {
            // 未拉取时先不下结论：等拉到数据后迁移逻辑可能补出上传时间
            text = '...';
        }
        // 行首的数据状态：本会话是否已经从云端拉到过数据
        const statusTag = '【' + (cloudRecordCache.data ? '已缓存' : '准备就绪') + '】';
        text = statusTag + text;
        if (thursdayAutoCompleted()) {
            text += '　📅 今天已自动上传';
            el.style.color = '#8fdbab';
        } else { el.style.color = '#c3d2f2'; }
        el.textContent = text;
        const reason = guildTrialReminder();
        if (reason && !state.trialChoicePrompt) {
            const notice = document.createElement('button');
            notice.type = 'button';
            notice.textContent = reason + '，请点击选择并上传 ›';
            notice.style.cssText = 'display:block;margin-top:5px;padding:0;border:0;background:none;color:#ffcf74;font:600 12px/1.5 system-ui;cursor:pointer;text-align:left';
            notice.addEventListener('click', () => showTrialChoicePrompt(reason));
            el.appendChild(notice);
        }
    }

    function applyCollapsed(collapsed) {
        const root = state.uiRoot;
        if (!root) return;
        // 静默后仍允许点击 K 图标展开面板（面板内各操作按钮已有各自的静默保护）；
        root.dataset.collapsed = collapsed ? 'true' : 'false';
        try { localStorage.setItem(UI_COLLAPSED_KEY, collapsed ? '1' : '0'); } catch (_) { /* ignore */ }
        if (collapsed) {
            state.iconButton.style.display = '';
            state.panelEl.style.display = 'none';
            placeIcon(readUiPosition());
        } else {
            state.iconButton.style.display = 'none';
            state.panelEl.style.display = '';
            state.ownerTests?.sync();
            updateIntroLine();   // 每次展开都刷新时间/自动上传状态
            // 以 K 按钮的「上边中点」为定位点展开面板：面板水平中心对齐按钮水平中心、
            // 面板顶边对齐按钮顶边（先显示再测量尺寸，再钳制进视口）。
            const iconPos = readUiPosition()
                || { x: parseFloat(root.style.left), y: parseFloat(root.style.top) };
            const rect = state.panelEl.getBoundingClientRect();
            const iconW = state.iconButton.offsetWidth || 46;
            const left = (iconPos.x + iconW / 2) - rect.width / 2;
            const maxX = Math.max(8, window.innerWidth - rect.width - 8);
            const maxY = Math.max(8, window.innerHeight - rect.height - 8);
            root.style.left = `${Math.min(Math.max(left, 8), maxX)}px`;
            root.style.top = `${Math.min(Math.max(iconPos.y, 8), maxY)}px`;
        }
    }

    // 试炼设置和上传名单有各自的权限。测试区只允许当前已入会的会长使用。
    function canUseOwnerTests(gs = getGameState()) {
        if (!state.character?.id || !currentCharacterName() || guildBlocked() || guildNameMismatch()) return false;
        if (!isKunpoGuildIdentity(currentCharacterGuild(gs))) return false;
        const info = guildRoleInfo(gs);
        return info.known && info.isOwner && info.status.toLowerCase() === 'joined';
    }

    function mountOwnerTests(panel, actions, setBtn) {
        function button(text, color) {
            const el = document.createElement('button');
            el.type = 'button';
            el.textContent = text;
            el.style.cssText = 'border:0;border-radius:7px;padding:6px 9px;color:#fff;cursor:pointer;white-space:nowrap;'
                + 'font:600 12px/1 system-ui,sans-serif;background:' + color;
            return el;
        }
        const toggle = button('测试', '#344879');
        toggle.setAttribute('aria-controls', 'kunpo-owner-tests');
        const form = document.createElement('div');
        form.id = 'kunpo-owner-tests';
        form.style.cssText = 'display:none;flex-wrap:wrap;align-items:center;gap:8px 14px;margin-top:9px;padding:9px;'
            + 'border:1px solid #6f9bd8;border-radius:8px;background:rgba(10,20,44,.45)';
        const row = document.createElement('div');
        row.style.cssText = 'display:none;gap:6px;flex-wrap:wrap';
        const plan = button('显示排刀', '#0a84ff');
        const trigger = button('触发自动上传', '#0a84ff');
        trigger.title = '立即上传当前角色的真实资料和试炼配装，不限周四或当天上传次数';
        row.append(plan, trigger);
        let owner = '';
        function checkbox(labelText, key) {
            const label = document.createElement('label');
            label.style.cssText = 'display:flex;align-items:center;gap:5px;color:#dce8ff;font:600 12px/1.5 system-ui,sans-serif;cursor:pointer';
            const input = document.createElement('input');
            input.type = 'checkbox';
            input.style.cssText = 'margin:0;accent-color:#409bff;cursor:pointer';
            label.append(input, document.createTextNode(labelText));
            form.appendChild(label);
            input.addEventListener('change', () => {
                if (!checkOwner() || form.style.display === 'none') return;
                writeCfg(key, input.checked ? '1' : '0');
                showActions();
                clampPanelToViewport();
            });
            return input;
        }
        const showPlan = checkbox('手动显示排刀', K_MANUAL_PLAN);
        const showUpload = checkbox('显示触发自动上传', K_TEST_AUTO_UPLOAD);
        function showActions() {
            plan.style.display = showPlan.checked ? '' : 'none';
            trigger.style.display = showUpload.checked ? '' : 'none';
            row.style.display = showPlan.checked || showUpload.checked ? 'flex' : 'none';
        }
        function close() {
            form.style.display = 'none';
            toggle.setAttribute('aria-expanded', 'false');
        }
        function sync(gs = getGameState()) {
            const next = canUseOwnerTests(gs) ? String(state.character.id) + ':' + currentCharacterName() : '';
            if (owner === next) return;
            close();
            owner = next;
            if (!owner) {
                toggle.remove(); form.remove(); row.remove();
                return;
            }
            showPlan.checked = readCfg(K_MANUAL_PLAN) === '1';
            showUpload.checked = readCfg(K_TEST_AUTO_UPLOAD) === '1';
            showActions();
            if (!toggle.parentNode) {
                setBtn.after(toggle);
                actions.appendChild(row);  // 第四行，在名单和其他管理按钮之后
                panel.appendChild(form);
            }
        }
        function checkOwner() {
            const previous = owner;
            sync();
            return !!owner && owner === previous;
        }
        toggle.addEventListener('click', () => {
            if (!checkOwner()) return;
            if (form.style.display === 'none') {
                state.settingsForm.style.display = 'none';
                form.style.display = 'flex';
                toggle.setAttribute('aria-expanded', 'true');
            } else close();
            clampPanelToViewport();
        });
        plan.addEventListener('click', async () => {
            if (!checkOwner() || !showPlan.checked || plan.disabled) return;
            plan.disabled = true;
            try { await refreshAssignment({force:true, manual:true}); }
            finally { plan.disabled = false; }
        });
        trigger.addEventListener('click', async () => {
            if (!checkOwner() || !showUpload.checked || trigger.disabled) return;
            trigger.disabled = true;
            trigger.textContent = '上传中…';
            try { await syncThursdayAutoUpload('owner-test'); }
            finally {
                trigger.disabled = false;
                trigger.textContent = '触发自动上传';
                sync();
            }
        });
        state.ownerTests = {sync, close};
        sync();
    }

    function mountExportUi() {
        if (state.uiRoot || !document.body) return;

        const root = document.createElement('aside');
        root.id = 'kunpo-export-ui';
        Object.assign(root.style, {
            position: 'fixed',
            left: '12px',
            top: '12px',
            right: 'auto',
            bottom: 'auto',
            zIndex: '2147483647',
        });

        // ── 收起态：蓝色大写 K 圆形图标（可拖动） ──
        const icon = document.createElement('button');
        icon.type = 'button';
        icon.textContent = 'K';
        Object.assign(icon.style, {
            width: '46px',
            height: '46px',
            padding: '0',
            borderRadius: '50%',
            border: '2px solid rgba(255,255,255,.55)',
            background: 'linear-gradient(145deg,#2f7bff,#0a4fd6)',
            color: '#fff',
            font: '700 24px/42px system-ui, -apple-system, "Segoe UI", sans-serif',
            textAlign: 'center',
            cursor: 'grab',
            boxShadow: '0 4px 14px rgba(10,79,214,.5)',
            touchAction: 'none',
            userSelect: 'none',
            webkitUserSelect: 'none',
            display: 'none',
        });

        // ── 展开态：面板 ──
        const panel = document.createElement('div');
        Object.assign(panel.style, {
            display: 'none',
            position: 'relative',
            width: 'min(320px, calc(100vw - 24px))',
            boxSizing: 'border-box',
            padding: '12px',
            borderRadius: '10px',
            border: '1px solid #6f9bd8',
            background: 'linear-gradient(145deg,#152447,#1d3566)',
            color: '#eef3ff',
            boxShadow: '0 10px 28px rgba(3,10,26,.55)',
            font: '12.5px/1.45 system-ui, -apple-system, "Segoe UI", sans-serif',
        });

        const heading = document.createElement('strong');
        // 标题带上版本号，方便一眼确认成员装的是哪一版（SCRIPT_VERSION 与脚本头部 @version 同步）
        heading.textContent = 'KUNPO试炼 ' + SCRIPT_VERSION;
        heading.style.cssText = 'display:block;font-size:14px;margin:0 0 6px 0';

        const collapseBtn = document.createElement('button');
        collapseBtn.type = 'button';
        collapseBtn.textContent = '−';
        collapseBtn.title = '收起为 K 图标';
        Object.assign(collapseBtn.style, {
            position: 'absolute',
            top: '7px',
            right: '7px',
            minWidth: '24px',
            height: '24px',
            border: '0',
            borderRadius: '7px',
            background: '#344879',
            color: '#fff',
            cursor: 'pointer',
            font: '700 16px/1 system-ui, sans-serif',
        });

        const intro = document.createElement('p');
        intro.style.cssText = 'margin:0 0 8px 0;color:#c3d2f2';

        const status = document.createElement('p');
        status.textContent = '等待人物数据';
        status.style.cssText = 'margin:0 0 9px 0;min-height:1.3em;color:#9db4d8;word-break:break-all';

        // 按钮容器改为纵向堆叠，内部按「固定行」分组（行定义见 actions.append 处）
        const actions = document.createElement('div');
        actions.style.cssText = 'display:flex;flex-direction:column;gap:6px';
        const sendBtn = document.createElement('button');
        sendBtn.type = 'button';
        sendBtn.textContent = '上传配装';
        sendBtn.title = '手动和自动上传均同步柆雨仓库及试炼配装 ID。未指定时按名称匹配，无法唯一确定时弹窗选择。职业变更请到「试炼设置」上传。';
        Object.assign(sendBtn.style, {
            border: '0',
            borderRadius: '7px',
            padding: '6px 9px',
            background: '#0a84ff',
            color: '#fff',
            cursor: 'pointer',
            font: '600 12px/1 system-ui, sans-serif',
        });
        sendBtn.addEventListener('click', () => showUploadConfirmModal(sendBtn));
        const jsonBtn = document.createElement('button');
        jsonBtn.type = 'button';
        // 呼吸光圈动画（只注入一次）：绿色高亮引导成员注意下载入口
        if (!document.getElementById('kunpo-jsonbtn-style')) {
            const glowStyle = document.createElement('style');
            glowStyle.id = 'kunpo-jsonbtn-style';
            glowStyle.textContent = '@keyframes kunpo-export-glow{0%,100%{box-shadow:0 0 0 0 rgba(31,157,85,.55)}50%{box-shadow:0 0 0 6px rgba(31,157,85,0)}}';
            document.head.appendChild(glowStyle);
        }
        jsonBtn.textContent = '↓';
        jsonBtn.title = '下载 JSON 备份：导出当前角色生活迷宫配装，静默状态下也可使用';
        Object.assign(jsonBtn.style, {
            border: '0',
            borderRadius: '7px',
            padding: '6px 11px',
            background: '#1f9d55',
            color: '#fff',
            cursor: 'pointer',
            font: '600 15px/1 system-ui, sans-serif',
            animation: 'kunpo-export-glow 2.4s ease-in-out infinite',
        });
        jsonBtn.addEventListener('click', () => exportJsonData());
        // 《试炼设置》：查看/编辑云端共享空间里本人的职业（出战切换、增删），详见 openProfManager
        const profBtn = document.createElement('button');
        profBtn.type = 'button';
        profBtn.dataset.kunpoTrialSettings = '1';
        profBtn.disabled = !!state.profOpening;
        profBtn.textContent = profBtn.disabled ? '读取中…' : '试炼设置';
        profBtn.title = '试炼设置';
        Object.assign(profBtn.style, {
            border: '0',
            borderRadius: '7px',
            padding: '6px 9px',
            background: '#344879',
            color: '#fff',
            cursor: 'pointer',
            font: '600 12px/1 system-ui, sans-serif',
        });
        profBtn.addEventListener('click', () => { void openProfManager(); });
        const setBtn = document.createElement('button');
        setBtn.type = 'button';
        setBtn.textContent = '⚙ 设置';
        setBtn.title = '设置公会名 / 公会 ID / 共享空间地址';
        Object.assign(setBtn.style, {
            border: '0',
            borderRadius: '7px',
            padding: '6px 9px',
            background: '#344879',
            color: '#fff',
            cursor: 'pointer',
            font: '600 12px/1 system-ui, sans-serif',
        });
        setBtn.addEventListener('click', () => toggleSettingsForm());
        // 《检查脚本更新》：手动触发一次远程版本检查（跳过每天一次的静默节流），结果用 toast/横幅反馈
        const updBtn = document.createElement('button');
        updBtn.type = 'button';
        updBtn.textContent = '检查脚本更新';
        updBtn.title = '对比远程最新版本，有更新时右上角弹横幅（等同脚本菜单里的「检查脚本更新」）';
        Object.assign(updBtn.style, {
            border: '0',
            borderRadius: '7px',
            padding: '6px 9px',
            background: '#344879',
            color: '#fff',
            cursor: 'pointer',
            font: '600 12px/1 system-ui, sans-serif',
        });
        updBtn.addEventListener('click', function () {
            if (updBtn.disabled) return;
            updBtn.disabled = true;
            updBtn.textContent = '检查中…';
            void checkForUpdate({ force: true }).finally(function () {
                updBtn.disabled = false;
                updBtn.textContent = '检查脚本更新';
            });
        });
        // 第二行的设置后追加会长测试入口，第三行放成员名单，第四行放测试操作。
        const rowCss = 'display:flex;gap:6px;flex-wrap:wrap';
        const actionRow1 = document.createElement('div');
        actionRow1.style.cssText = rowCss;
        const actionRow2 = document.createElement('div');
        actionRow2.style.cssText = rowCss;
        actionRow1.append(sendBtn, jsonBtn, profBtn);
        actionRow2.append(updBtn, setBtn);
        actions.append(actionRow1, actionRow2);

        panel.append(collapseBtn, heading, intro, status, actions);
        state.introEl = intro;   // 提示行：显示上次上传配装时间 / 自动上传状态
        const settingsForm = buildSettingsForm();
        settingsForm.style.display = 'none';
        panel.appendChild(settingsForm);
        root.append(icon, panel);
        state.actionButtons = [sendBtn, jsonBtn];
        state.settingsBtn = setBtn;
        state.settingsForm = settingsForm;
        const rosterBtn = document.createElement('button'); rosterBtn.type = 'button'; rosterBtn.textContent = '上传成员名单';
        const rosterReference = state.signupBtn;
        rosterBtn.style.cssText = rosterReference ? rosterReference.style.cssText : 'border:0;border-radius:7px;padding:6px 9px;background:#b8860b;color:#fff;cursor:pointer;font:600 12px/1 system-ui,sans-serif;display:none';
        rosterBtn.onclick = guildCloudOpenRosterModal; state.rosterBtn = rosterBtn;
        if (rosterReference?.parentNode) rosterReference.after(rosterBtn);
        else { const rosterRow = document.createElement('div'); rosterRow.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap'; rosterRow.appendChild(rosterBtn); actions.appendChild(rosterRow); }
        mountOwnerTests(panel, actions, setBtn);
        applyGuildActionVisibility();
        updateIntroLine();   // 面板建好就填上次上传时间 / 自动上传状态
        document.body.appendChild(root);
        state.uiRoot = root;
        state.iconButton = icon;
        state.panelEl = panel;
        state.statusText = status;

        // ── K 图标拖动（pointer capture + 位移阈值，拖动后不触发点击） ──
        let dragState = null;
        let suppressClick = false;
        icon.addEventListener('pointerdown', (ev) => {
            ev.preventDefault();
            icon.setPointerCapture?.(ev.pointerId);
            const rect = root.getBoundingClientRect();
            dragState = {
                pointerId: ev.pointerId,
                startClientX: ev.clientX,
                startClientY: ev.clientY,
                baseX: rect.left,
                baseY: rect.top,
                moved: false,
            };
            icon.style.cursor = 'grabbing';
        });
        icon.addEventListener('pointermove', (ev) => {
            if (!dragState || ev.pointerId !== dragState.pointerId) return;
            const deltaX = ev.clientX - dragState.startClientX;
            const deltaY = ev.clientY - dragState.startClientY;
            if (!dragState.moved && Math.hypot(deltaX, deltaY) < 4) return;
            dragState.moved = true;
            const p = clampUiPosition({ x: dragState.baseX + deltaX, y: dragState.baseY + deltaY });
            root.style.left = `${p.x}px`;
            root.style.top = `${p.y}px`;
        });
        const finishDrag = (ev) => {
            if (!dragState || ev.pointerId !== dragState.pointerId) return;
            if (dragState.moved) {
                writeUiPosition({ x: parseFloat(root.style.left), y: parseFloat(root.style.top) });
                suppressClick = true;
            }
            icon.releasePointerCapture?.(ev.pointerId);
            icon.style.cursor = 'grab';
            dragState = null;
        };
        icon.addEventListener('pointerup', finishDrag);
        icon.addEventListener('pointercancel', finishDrag);
        // 点击（未拖动）→ 在图标当前位置展开面板
        icon.addEventListener('click', () => {
            if (suppressClick) { suppressClick = false; return; }
            applyCollapsed(false);
        });
        collapseBtn.addEventListener('click', () => applyCollapsed(true));

        // 视口尺寸变化时保持可见：收起态重新钳制图标；展开态重新钳制面板。
        uiResizeHandler = () => { clampPanelToViewport(); };
        window.addEventListener('resize', uiResizeHandler);

        // 默认收起为 K 图标；记住用户上次的展开/收起选择。
        applyCollapsed(localStorage.getItem(UI_COLLAPSED_KEY) !== '0');
        applyGuildActionVisibility();   // 建完面板立刻按公会门控决定各按钮显隐
        seedCosCredentials();           // 保存当前云函数默认地址和访问口令，供后续继续使用
        setStatus('等待人物数据');
    }

    // ═══════════════════════════════════════════════════════════════════════
    // ▼ 基础 WebSocket 消息读取（skills / abilities / character 名字）
    //   刻意不再收集 items —— 身上当前装备完全忽略，配装从 gameState 现场读。
    // ═══════════════════════════════════════════════════════════════════════

    function mergeSkills(skills, replace = false) {
        if (!Array.isArray(skills)) return;
        if (replace) state.skills.clear();
        for (const skill of skills) {
            if (!skill?.skillHrid) continue;
            state.skills.set(skill.skillHrid, {
                level: Number(skill.level || 0),
                experience: Number(skill.experience || 0),
                experienceKnown: typeof skill.experience === 'number' && Number.isFinite(skill.experience),
            });
        }
    }

    function mergeAbilities(abilities, replace = false) {
        if (!Array.isArray(abilities)) return;
        if (replace) state.abilities.clear();
        for (const ability of abilities) {
            if (!ability?.abilityHrid) continue;
            const old = state.abilities.get(ability.abilityHrid) || {};
            state.abilities.set(ability.abilityHrid, { ...old, ...ability });
        }
    }

    function handleGameMessage(message) {
        if (trialEndState.silenced) return;
        let obj;
        try {
            obj = typeof message === 'string' ? JSON.parse(message) : message;
        } catch {
            return;
        }
        if (!obj?.type) return;
        scheduleBattleRecheck(obj);

        if (obj.type === 'init_client_data') {
            plannerClientData = { itemDetailMap: obj.itemDetailMap, abilityDetailMap: obj.abilityDetailMap, combatMonsterDetailMap: obj.combatMonsterDetailMap, talismanIconDetailMap: obj.talismanIconDetailMap };
            return;
        }
        let changed = false;
        if (obj.type === 'init_character_data') {
            if (!obj.character?.id) return;
            if (state.character && (String(state.character.id) !== String(obj.character.id) || currentCharacterName() !== String(obj.character.name || '').trim())) {
                discardAssignment();
                state.abilities.clear();
                assignmentState.cardsPresent = false;
            }
            state.character = {
                id: String(obj.character.id),
                name: String(obj.character.name || ''),
                gameMode: String(obj.character.gameMode || ''),
            };
            if (state.profOpening && !state.profOpening.sameOwner()) state.profOpening.cancel();
            if (state.trialChoicePrompt && !state.trialChoicePrompt.sameOwner()) state.trialChoicePrompt.dismiss();
            // 角色名此刻才可读（配置按角色名隔离），补刷面板提示行
            setTimeout(function () {
                // 面板提示行按「角色名::」隔离读取上次上传时间；启动时角色名尚未就绪，
                // 会在挂载时误读成全局键而显示「…」，这里名字就绪后补刷一次才能正确显示。
                updateIntroLine();
            }, 0);
            mergeSkills(obj.characterSkills, true);
            mergeAbilities(obj.characterAbilities, true);
            changed = true;
        } else if (obj.type === 'skills_updated') {
            mergeSkills(obj.endCharacterSkills || obj.characterSkills);
            changed = true;
        } else if (obj.type === 'abilities_updated') {
            mergeAbilities(obj.endCharacterAbilities || obj.characterAbilities);
            changed = true;
        } else if (obj.type === 'action_completed') {
            if (obj.endCharacterSkills) mergeSkills(obj.endCharacterSkills);
            if (obj.endCharacterAbilities) mergeAbilities(obj.endCharacterAbilities);
            changed = Boolean(obj.endCharacterSkills || obj.endCharacterAbilities);
        }

        if (changed && state.character) {
            state.dataReady = true;
            state.loadoutDataSeen = false;
            state.loadoutCheckStartTime = Date.now();
            if (!state.statusPollInterval) {
                state.statusPollInterval = setInterval(refreshLoadoutStatus, 1000);
            }
            refreshLoadoutStatus();
            updateGuildGate(getGameState());   // 读到人物数据后校验公会
            syncThursdayAutoUpload();
        }
    }

    function hookWebSocketMessages() {
        const descriptor = Object.getOwnPropertyDescriptor(MessageEvent.prototype, 'data');
        if (!descriptor?.get) {
            console.error('[MWI Export Single] MessageEvent.data getter is unavailable.');
            return;
        }
        const previousGetter = descriptor.get;
        originalMessageDataGetter = previousGetter;
        descriptor.get = function () {
            const message = previousGetter.call(this);
            if (trialEndState.silenced) return message;
            try {
                const socket = this.currentTarget;
                if (!(socket instanceof WebSocket)) return message;
                const url = String(socket.url || '');
                if (!/api(?:-test)?\.milkywayidle(?:cn)?\.com\/ws/.test(url)) return message;
                if (state.seenEvents.has(this)) return message;
                state.seenEvents.add(this);
                handleGameMessage(message);
            } catch (error) {
                console.error('[MWI Export Single] WebSocket processing failed:', error);
            }
            return message;
        };
        Object.defineProperty(MessageEvent.prototype, 'data', descriptor);
    }

    // ═══════════════════════════════════════════════════════════════════════
    // ▼ GameState / Loadout 直读
    //   参考自 MWI Trial Core (0.1.0) SECTION 2 & 3；为不引入外部依赖而内联。
    //   MWI 里每个迷宫房间可以另存一套装备，规则：
    //     settingKey = "labyrinthLoadout" + PascalCase(skillId 或 monsterTail)
    //     loadoutId  = gameState.characterSetting[settingKey]
    //     loadout    = gameState.characterLoadoutDict[loadoutId]
    //     loadout.wearableMap[slot] 是 "..::..::/items/xxx::<enh>" 字符串
    // ═══════════════════════════════════════════════════════════════════════

    function isLikelyGameState(s) {
        return Boolean(
            s && typeof s === 'object' && (
                Object.prototype.hasOwnProperty.call(s, 'characterLabyrinth') ||
                Object.prototype.hasOwnProperty.call(s, 'combatUnit') ||
                Object.prototype.hasOwnProperty.call(s, 'gameConn')
            )
        );
    }
    function findGameStateFromFiber(rootFiber) {
        if (!rootFiber || typeof rootFiber !== 'object') return null;
        const queue = [rootFiber];
        const visited = new Set();
        let steps = 0;
        while (queue.length > 0 && steps < 20000) {
            const fiber = queue.shift();
            if (!fiber || typeof fiber !== 'object' || visited.has(fiber)) continue;
            visited.add(fiber);
            steps += 1;
            const s = fiber.stateNode && fiber.stateNode.state;
            if (isLikelyGameState(s)) return s;
            if (fiber.child) queue.push(fiber.child);
            if (fiber.sibling) queue.push(fiber.sibling);
        }
        return null;
    }
    function getGameState() {
        try {
            const gamePage = document.querySelector('[class^="GamePage"]');
            if (gamePage) {
                const reactKey = Object.keys(gamePage).find(k => k.startsWith('__reactFiber$'));
                if (reactKey) {
                    const fiberNode = gamePage[reactKey];
                    const direct = fiberNode && fiberNode.return && fiberNode.return.stateNode && fiberNode.return.stateNode.state;
                    if (isLikelyGameState(direct)) return direct;
                }
            }
            const rootElement = document.getElementById('root');
            let rootContainer = (rootElement && rootElement._reactRootContainer) || null;
            if (!rootContainer) {
                const fallbackRoot = Array.from(document.querySelectorAll('div')).find(el =>
                    Object.prototype.hasOwnProperty.call(el, '_reactRootContainer'));
                rootContainer = (fallbackRoot && fallbackRoot._reactRootContainer) || null;
            }
            return findGameStateFromFiber((rootContainer && rootContainer.current) || null);
        } catch (_) { return null; }
    }

    function containerGet(container, key) {
        if (!container || key == null) return undefined;
        if (container instanceof Map) return container.get(key);
        return container[key];
    }

    function getLoadoutById(dict, loadoutId) {
        if (!dict) return null;
        let direct = containerGet(dict, loadoutId);
        if (!direct) direct = containerGet(dict, String(loadoutId));
        if (direct) return direct;
        const values = dict instanceof Map ? [...dict.values()] : Object.values(dict);
        for (const v of values) if (v && Number(v.id) === Number(loadoutId)) return v;
        return null;
    }

    function parseWearableRef(rawValue) {
        if (!rawValue) return null;
        if (typeof rawValue === 'string') {
            if (/^\/items\/[a-z0-9_]+$/.test(rawValue)) return {itemHrid:rawValue, enhancementLevel:0};
            const parts = rawValue.split('::');
            if (parts.length < 4) return null;
            const itemHrid = parts[2] || '';
            const enh = Number(parts[3]) || 0;
            return itemHrid ? { itemHrid, enhancementLevel: enh } : null;
        }
        if (typeof rawValue === 'object') {
            const itemHrid = String(rawValue.itemHrid || rawValue.hrid || '');
            if (!itemHrid) return null;
            return { itemHrid, enhancementLevel: Number(rawValue.enhancementLevel || 0) };
        }
        return null;
    }

    function extractLoadoutWearableItemMap(loadout, maxByItem) {
        const raw = loadout && loadout.wearableMap;
        if (!raw) return {};
        const entries = raw instanceof Map ? [...raw.entries()] : Object.entries(raw);
        const enhancer = (maxByItem instanceof Map) ? maxByItem : null;
        const out = {};
        for (const [slotKey, rawRef] of entries) {
            const parsed = parseWearableRef(rawRef);
            if (!parsed) continue;
            // 与迷宫计算器 resolveWearableEnhancement 默认分支（useExactEnhancement 未设时）一致：
            // 以 characterItemMap 中该 itemHrid 的实际最高强化为准，
            // 不直接信任 MWI 在配装中"设置装备"时写入的 parts[3]。
            // 这样玩家"下掉 +3 配置 +0"或"先强化成 +5 又拆掉"时，
            // 导出仍能反映该 itemHrid 在库存中的真实最高强化。
            const fromMap = enhancer ? enhancer.get(parsed.itemHrid) : undefined;
            const enhFromMap = Number.isFinite(fromMap)
                ? Math.max(0, Math.floor(Number(fromMap)))
                : null;
            const parsedEnh = Math.max(0, Math.floor(Number(parsed.enhancementLevel || 0)));
            const enhancementLevel = enhFromMap != null ? enhFromMap : parsedEnh;
            // 用 profile_shared 里 wearableItemMap 一致的字段名，方便下游解析
            out[String(slotKey)] = {
                itemHrid: parsed.itemHrid,
                enhancementLevel,
            };
        }
        return out;
    }

    // 与迷宫计算器 buildMaxEnhancementByItem 行为一致：扫一遍 characterItemMap，
    // 把每个 itemHrid 在玩家身上出现的最高强化收集成 Map<itemHrid, enhancementLevel>。
    // 用于覆盖 loadout 字符串中 parts[3]（MWI 设置配装时填入的最高强化，可能滞后于库存变化）。
    function buildMaxEnhancementByItem(gs) {
        const out = new Map();
        const map = gs && gs.characterItemMap;
        if (!map) return out;
        const values = map instanceof Map ? [...map.values()] : Object.values(map);
        for (const item of values) {
            if (!item || !item.itemHrid) continue;
            if (Number(item.count || 0) <= 0) continue;
            const enh = Math.max(0, Math.floor(Number(item.enhancementLevel || 0)));
            if (!Number.isFinite(enh)) continue;
            const existing = out.get(item.itemHrid);
            if (!Number.isFinite(existing) || enh > existing) {
                out.set(item.itemHrid, enh);
            }
        }
        return out;
    }

    // 通用容器 entries 迭代，兼容 Map / 普通对象
    function containerEntries(container) {
        if (!container) return [];
        if (container instanceof Map) return [...container.entries()];
        if (typeof container === 'object') return Object.entries(container);
        return [];
    }

    // 房屋房间等级：gameState.characterHouseRoomDict[roomHrid] = { level, ... }
    // 只输出 dict 里实际存在的房间（表明玩家至少建造/升级过一次）；
    // level 归一化为 >=0 的整数，与迷宫计算器 buildHouseRoomLevelMap 一致。
    function collectHouseRoomLevels() {
        const gs = getGameState();
        if (!gs) return {};
        const out = {};
        for (const [rawHrid, room] of containerEntries(gs.characterHouseRoomDict)) {
            const hrid = String(rawHrid || '');
            if (!hrid) continue;
            const lv = Math.max(0, Math.floor(Number(room?.level) || 0));
            out[hrid] = lv;
        }
        return out;
    }

    // 成就完成情况：gameState.characterAchievementMap[achievementHrid] 有两种形态
    //   * 简单标志：true
    //   * 详情对象：{ isCompleted: true, completedTime?: <ISO 或 ts> }
    // 遵循迷宫计算器 buildAchievementCompletionMap 的做法：只导出 completed 项，
    // value 统一成 true，减少 JSON 体积；未完成的成就直接省略。
    function collectAchievementCompletion() {
        const gs = getGameState();
        if (!gs) return {};
        const out = {};
        for (const [rawHrid, info] of containerEntries(gs.characterAchievementMap)) {
            const hrid = String(rawHrid || '');
            if (!hrid) continue;
            const completed = info === true || (info && info.isCompleted === true);
            if (completed) out[hrid] = true;
        }
        return out;
    }

    // 神龛（仅生活部分）：gameState.characterGuildBuffDict 里每个神龛分
    // 战斗（/guild_buffs/{type}_combat）与生活（/guild_buffs/{type}_skilling）
    // 两条，这里只取生活部分的「实际生效等级」；
    // guildBuildingLevelDict 里的是公会建筑等级（决定上限），不是实际 buff 等级。
    // 键统一归一化为 /shrines/{force|scholar|spirit|tempo}，等级 0~20。
    function collectShrines() {
        const gs = getGameState();
        if (!gs) return {};
        const out = {};
        for (const [rawHrid, buff] of containerEntries(gs.characterGuildBuffDict)) {
            const m = /^\/guild_buffs\/(force|scholar|spirit|tempo)_skilling$/.test(String(rawHrid || ''))
                ? String(rawHrid).match(/^\/guild_buffs\/(force|scholar|spirit|tempo)_skilling$/)
                : null;
            if (!m) continue;
            const lv = Math.max(0, Math.floor(Number(buff && buff.level) || 0));
            out['/shrines/' + m[1]] = Math.min(lv, 20);
        }
        return out;
    }

    // 仅采集十种生活技能的 labyrinthLoadout*，不采集怪物房间配装；把生活使用的
    // loadout 都拿出来。相同 loadoutId 可能被多个 settingKey 引用（比如两间
    // 房都指向同一套配装），合并归档到 usedBy[]，避免重复导出装备明细。
    function collectLabyrinthLoadouts() {
        const gs = getGameState();
        if (!gs) return [];
        const settings = gs.characterSetting;
        const dict = gs.characterLoadoutDict;
        if (!settings || !dict) return [];
        const settingEntries = settings instanceof Map
            ? [...settings.entries()]
            : Object.entries(settings);

        // 一次性构建 itemHrid → 库存最高强化；
        // 用于覆盖配装字符串里 MWI 自动填入的 parts[3]，
        // 让导出数据反映玩家实际可用的最高强化（例如把 +3 下掉换 +0 后仍显示 +3）。
        const maxByItem = buildMaxEnhancementByItem(gs);

        // loadoutId -> 聚合条目
        const byId = new Map();
        for (const [rawKey, rawId] of settingEntries) {
            const settingKey = String(rawKey || '');
            if (!/^labyrinthLoadout/.test(settingKey)) continue;
            if (!SKILL_LABELS.includes(settingKey.slice('labyrinthLoadout'.length))) continue;
            const loadoutId = Number(rawId);
            if (!Number.isFinite(loadoutId) || loadoutId <= 0) continue;
            const loadout = getLoadoutById(dict, loadoutId);
            if (!loadout) continue;
            const settingSuffix = settingKey.replace(/^labyrinthLoadout/, '');

            let entry = byId.get(loadoutId);
            if (!entry) {
                entry = {
                    loadoutId,
                    loadout: {
                        id: Number(loadout.id) || loadoutId,
                        name: loadout.name != null ? String(loadout.name) : '',
                        actionTypeHrid: loadout.actionTypeHrid ? String(loadout.actionTypeHrid) : '',
                        wearableItemMap: extractLoadoutWearableItemMap(loadout, maxByItem),
                    },
                    usedBy: [],
                };
                byId.set(loadoutId, entry);
            }
            entry.usedBy.push({ settingKey, settingSuffix });
        }

        // 稳定输出顺序：按 loadoutId 升序
        return [...byId.values()].sort((a, b) => a.loadoutId - b.loadoutId);
    }

    // ═══════════════════════════════════════════════════════════════════════
    // ▼ Payload / Export
    // ═══════════════════════════════════════════════════════════════════════

    function buildPayload() {
        if (!state.character) return null;

        const skills = {};
        for (const [hrid, value] of state.skills.entries()) {
            skills[hrid.replace('/skills/', '')] = Number(value.level || 0);
        }

        const abilities = {};
        for (const [hrid, ability] of state.abilities.entries()) {
            abilities[hrid.replace('/abilities/', '')] = {
                level: Number(ability.level || 0),
                slotNumber: Number(ability.slotNumber || 0),
            };
        }

        const auras = {};
        for (const [label, hrid] of Object.entries(AURA_MAP)) {
            auras[label] = Number(state.abilities.get(hrid)?.level || 0);
        }

        const labyrinthLoadouts = collectLabyrinthLoadouts();
        const houseRoomLevels = collectHouseRoomLevels();
        const achievements = collectAchievementCompletion();
        const shrines = collectShrines();

        return {
            schemaVersion: 3,
            scriptVersion: SCRIPT_VERSION,
            character: { ...state.character },
            skills,
            abilities,
            auras,
            labyrinthLoadouts,
            houseRoomLevels,
            achievements,
            shrines,
            capturedAt: new Date().toISOString(),
            source: location.hostname,
        };
    }

    function downloadJSON(filename, data) {
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        setTimeout(() => { document.body.removeChild(a); URL.revokeObjectURL(url); }, 200);
    }

    // 输出格式：仍是数组（一个成员一项），字段命名与公会版对齐；
    // 但用 labyrinthLoadouts 取代 wearableItemMap —— 后者是"身上当前装备"，
    // 需求明确要求忽略；前者才是迷宫真正会用的所有配装。
    // 与 buildMembersPayloadForBridge 共用同一份 profile 构造（JSON 下载 / 直送计算器只是出口不同）。
    function exportJsonData() {
        // 用户主动下载不受静默限制，也不恢复后台轮询和自动高亮。
        refreshLoadoutStatus();
        const members = buildMembersPayloadForBridge();
        if (!members) {
            setStatus('尚未读取人物', 'error');
            alert('请先进入游戏，等待人物数据加载完成后再导出。');
            return;
        }
        const payload = buildPayload();
        const loadouts = Array.isArray(payload.labyrinthLoadouts) ? payload.labyrinthLoadouts : [];
        const houseCount = Object.keys(payload.houseRoomLevels || {}).length;
        const achievementCount = Object.keys(payload.achievements || {}).length;
        const safeName = (payload.character.name || 'self').replace(/[\\/:*?"<>|]/g, '_');
        const dateStr = new Date().toISOString().slice(0, 10);
        const filename = `MWI_迷宫配装_${safeName}_${dateStr}.json`;
        downloadJSON(filename, members);
        setStatus(`已导出 ${safeName}（${loadouts.length} 套配装 / ${houseCount} 房间 / ${achievementCount} 成就）`, 'good');
    }

    // ── 直送试炼计算器 ────────────────────────────────────────────────────
    // 与迷宫胜率计算器的 simulator bridge 同款思路：
    //   members JSON → base64url 编码 → 拼成 计算器URL#mwiImport=<encoded> → window.open。
    // index.html 端在 init() 里解析 hash、走与"导入 JSON"相同的合并逻辑，并清掉 hash。
    // base64url：把 base64 的 +/ 换成 -_、去掉结尾 =，保证放进 URL 无需再转义。
    function encodeImportPayload(members) {
        const json = JSON.stringify(members);
        const bytes = new TextEncoder().encode(json);
        let binary = '';
        const CHUNK = 0x8000;
        for (let i = 0; i < bytes.length; i += CHUNK) {
            binary += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
        }
        return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }

    function getCalculatorUrl() {
        try {
            const saved = readCfg(CALC_URL_STORAGE_KEY);
            if (saved && /^https?:\/\//.test(saved)) return saved;
        } catch (_) { /* ignore */ }
        return decodeCalcDefaultUrl();
    }

    function setCalculatorUrl() {
        const current = getCalculatorUrl();
        const input = prompt(
            '试炼计算器页面地址（http(s)://，留空恢复默认 GitHub Pages 地址）：',
            current
        );
        if (input === null) return;
        const trimmed = String(input).trim();
        try {
            if (!trimmed) {
                clearCfg(CALC_URL_STORAGE_KEY);
                setStatus('已恢复默认计算器地址', 'good');
                return;
            }
            if (!/^https?:\/\//.test(trimmed)) {
                setStatus('地址必须是 http(s):// 开头', 'error');
                return;
            }
            writeCfg(CALC_URL_STORAGE_KEY, trimmed);
            setStatus('计算器地址已保存', 'good');
        } catch (_) {
            setStatus('保存失败', 'error');
        }
    }

    // 检查 SKILL_LABELS 中的每个技能是否都已配置了迷宫配装
    function findMissingSkillLoadouts(labyrinthLoadouts) {
        if (!Array.isArray(labyrinthLoadouts) || labyrinthLoadouts.length === 0) {
            return [...SKILL_LABELS_CN];
        }
        const usedSuffixes = new Set();
        for (const entry of labyrinthLoadouts) {
            if (!entry || !Array.isArray(entry.usedBy)) continue;
            for (const u of entry.usedBy) {
                if (u && u.settingSuffix) usedSuffixes.add(String(u.settingSuffix));
            }
        }
        const missing = [];
        for (let i = 0; i < SKILL_LABELS.length; i++) {
            if (!usedSuffixes.has(SKILL_LABELS[i])) missing.push(SKILL_LABELS_CN[i]);
        }
        return missing;
    }

    function formatMissingStatus(missing) {
        if (!missing || missing.length === 0) return '';
        if (missing.length === 1) return missing[0] + '配装为空';
        if (missing.length <= 4) return missing.join('、') + '配装为空';
        return missing.slice(0, 4).join('、') + '等' + missing.length + '项配装为空';
    }

    function hasEntries(value) {
        if (!value) return false;
        if (value instanceof Map) return value.size > 0;
        if (typeof value === 'object') return Object.keys(value).length > 0;
        return false;
    }

    // 检查当前 labyrinthLoadouts 并把缺失情况反映到右下角状态按钮
    function refreshLoadoutStatus() {
        if (trialEndState.silenced) return [];
        // 人物与装备照常检查，等待试炼设置时不覆盖读取进度。
        const reportStatus = state.profOpening ? () => {} : setStatus;
        if (!state.dataReady || !state.character) {
            reportStatus('等待人物数据', 'idle');
            return [];
        }
        // React 游戏状态尚未挂载完成时，不要误报所有配装为空
        const gs = getGameState();
        state.ownerTests?.sync(gs);
        if (gs == null) {
            reportStatus('等待游戏状态', 'idle');
            return [];
        }
        const loadouts = collectLabyrinthLoadouts();
        if (loadouts.length > 0) {
            state.loadoutDataSeen = true;
        }
        const allMissing = loadouts.length === 0;
        const withinGrace = !state.loadoutDataSeen && (Date.now() - state.loadoutCheckStartTime < 8000);
        if (allMissing && withinGrace) {
            reportStatus('等待配装数据', 'idle');
            return SKILL_LABELS_CN.slice();
        }
        const missing = findMissingSkillLoadouts(loadouts);
        if (missing.length > 0) {
            reportStatus(formatMissingStatus(missing), 'error');
        } else {
            const roleInfo = guildRoleInfo(gs);
            const roleText = roleInfo.known ? (roleInfo.name || roleInfo.role) : '—';
            reportStatus(`${state.character.name} 数据就绪，当前职位：${roleText}`, 'good');
        }
        return missing;
    }

    function buildMembersPayloadForBridge() {
        const payload = buildPayload();
        if (!payload) return null;
        const loadouts = Array.isArray(payload.labyrinthLoadouts) ? payload.labyrinthLoadouts : [];
        if (loadouts.length === 0) {
            console.warn('[MWI Export Single] 未在 characterSetting 里读到任何 labyrinthLoadout*，请确认已在迷宫界面为至少一间房配好过装备。');
        }
        return [{
            sharableCharacter: {
                name: payload.character.name,
                gameMode: payload.character.gameMode,
            },
            characterSkills: Object.entries(payload.skills).map(([k, v]) => ({
                skillHrid: '/skills/' + k,
                level: v,
            })),
            // 光环等级（AURA_MAP label → 等级）：与「试炼显示在游戏内」同源方法，
            // 从游戏 WebSocket 的 characterAbilities 中按 AURA_MAP hrid 提取等级。
            auras: payload.auras || {},
            // 刻意不导出 wearableItemMap（当前身上装备）
            labyrinthLoadouts: loadouts,
            houseRoomLevels: payload.houseRoomLevels || {},
            achievements: payload.achievements || {},
            // 神龛（仅生活部分实际生效等级，键 = /shrines/{type}）
            shrines: payload.shrines || {},
            _source: 'self',
            _capturedAt: payload.capturedAt,
        }];
    }

    function sendToCalculator() {
        if (trialEndState.silenced) { alert('本周试炼已结束，脚本已静默（如需恢复请在控制台执行 __KUNPO.resume()）。'); return; }
        const missing = refreshLoadoutStatus();
        const members = buildMembersPayloadForBridge();
        if (!members) {
            setStatus('尚未读取人物', 'error');
            alert('请先进入游戏，等待人物数据加载完成后再导出。');
            return;
        }
        let encoded;
        try {
            encoded = encodeImportPayload(members);
        } catch (error) {
            console.error('[MWI Export Single] 编码失败，退回 JSON 下载：', error);
            exportJsonData();
            return;
        }
        if (encoded.length > MAX_IMPORT_URL_PAYLOAD_LENGTH) {
            console.warn(`[MWI Export Single] 编码后 ${encoded.length} 字符超过 URL 上限，退回 JSON 下载。`);
            exportJsonData();
            return;
        }
        const base = getCalculatorUrl();
        const sep = base.includes('#') ? '&' : '#';
        const url = base + sep + IMPORT_HASH_PARAM + '=' + encoded;
        window.open(url, '_blank', 'noopener,noreferrer');
        setStatus('已发送到试炼计算器', 'good');
    }

    // ═══════════════════════════════════════════════════════════════════════
    // ▼ 本人资料由V2接口核对当前名单并按字段合并；不再下载或重写公会整包。
    function profileToMember(profile) {
        const name = (profile && profile.sharableCharacter && profile.sharableCharacter.name) || '';
        if (!name) return null;
        const skillMap = {};
        for (const s of (profile.characterSkills || [])) {
            if (s && s.skillHrid) skillMap[String(s.skillHrid).replace('/skills/', '')] = Number(s.level || 0);
        }
        return {
            name: name,
            levels: SKILL_KEYS.map(k => skillMap[k] || 0),
            equipment: {},
            loadouts: filterTrialLifeLoadouts(profile.labyrinthLoadouts),
            houseRoomLevels: profile.houseRoomLevels || {},
            achievements: profile.achievements || {},
            // 神龛（仅生活部分实际生效等级，键 = /shrines/{type}）：随上传一并写入云端共享空间
            shrines: (profile.shrines && typeof profile.shrines === 'object') ? profile.shrines : {},
            // 光环等级（AURA_MAP label → 等级）：随上传一并写入云端共享空间
            auras: (profile.auras && typeof profile.auras === 'object') ? profile.auras : {},
        };
    }
    // ── 上传确认弹窗：与《DIY插件分享》/《试炼设置》同款全屏遮罩+居中 ──
    // 配装上传同步仓库和试炼配装 ID，职业列表和出战职业独立提交。
    // 「试炼设置」叠加打开试炼设置弹窗（不关闭本窗口，关闭试炼设置后可继续上传）；
    // 「×」/点遮罩空白 = 取消上传并关闭。
    function showUploadConfirmModal(sendBtn) {
        const ownerId = String(state.character?.id || ''), ownerName = currentCharacterName();
        document.getElementById('kunpo-upload-modal')?.remove();
        const overlay = document.createElement('div');
        overlay.id = 'kunpo-upload-modal';
        overlay.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center';
        const box = document.createElement('div');
        box.style.cssText = 'position:relative;width:min(400px,92vw);max-height:80vh;overflow-y:auto;padding:16px;border-radius:12px;'
            + 'background:linear-gradient(145deg,#152447,#1d3566);color:#eef3ff;border:1px solid #6f9bd8;box-shadow:0 10px 28px rgba(3,10,26,.55);font:12.5px/1.5 system-ui,sans-serif';
        const title = document.createElement('div');
        title.style.cssText = 'font-weight:700;font-size:15px;margin-bottom:10px;color:#8fc3ff';
        title.textContent = '确认上传';
        const close = document.createElement('button');
        close.type = 'button'; close.textContent = '×';
        close.style.cssText = 'position:absolute;top:8px;right:12px;background:none;border:0;color:#c3d2f2;font:700 20px/1 system-ui;cursor:pointer';
        close.addEventListener('click', function () { overlay.remove(); });
        const msg = document.createElement('div');
        msg.style.cssText = 'margin-bottom:12px;white-space:pre-wrap;word-break:break-word;color:#dbe6fb';
        msg.textContent = '将上传「' + (ownerName || '当前角色') + '」的等级、成就、房屋、生活配装、神龛和光环。'
            + '\n本次将同步柆雨仓库和已指定的试炼配装 ID。'
            + '\n未指定时按名称匹配「试炼」「公会」「工会」。只有一套时自动选用，否则先上传资料，再弹窗选择。'
            + '\n职业变更请在「试炼设置」中单独上传。';
        const btnRow = document.createElement('div');
        btnRow.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap';
        const okBtn = document.createElement('button');
        okBtn.type = 'button';
        okBtn.textContent = '确认上传';
        okBtn.title = '上传配装、仓库和试炼配装 ID，不提交职业列表或出战职业';
        Object.assign(okBtn.style, {
            border: '0',
            borderRadius: '7px',
            padding: '7px 12px',
            flex: '1',
            background: '#0a84ff',
            color: '#fff',
            cursor: 'pointer',
            font: '600 12.5px/1 system-ui, sans-serif',
        });
        okBtn.addEventListener('click', async function () {
            if (okBtn.disabled) return;
            okBtn.disabled = true;
            overlay.remove();
            if (!ownerId || ownerId !== String(state.character?.id) || ownerName !== currentCharacterName()) {
                alert('角色已变化，请重新打开上传窗口');
                return;
            }
            if (state.manualUploadId === ownerId || thursdayAutoState.running) {
                showAssignmentToast('配装正在上传，请稍候', 3500);
                return;
            }
            state.manualUploadId = ownerId;
            sendBtn.disabled = true;
            sendBtn.textContent = '上传中…';
            try { await uploadLoadoutsToServer(); }
            finally {
                if (state.manualUploadId === ownerId) state.manualUploadId = null;
                sendBtn.disabled = false;
                sendBtn.textContent = '上传配装';
            }
        });
        const profBtn = document.createElement('button');
        profBtn.type = 'button';
        profBtn.dataset.kunpoTrialSettings = '1';
        profBtn.disabled = !!state.profOpening;
        profBtn.textContent = profBtn.disabled ? '读取中…' : '试炼设置';
        profBtn.title = '试炼设置';
        Object.assign(profBtn.style, {
            border: '0',
            borderRadius: '7px',
            padding: '7px 12px',
            flex: '1',
            background: '#344879',
            color: '#fff',
            cursor: 'pointer',
            font: '600 12.5px/1 system-ui, sans-serif',
        });
        profBtn.addEventListener('click', function () { void openProfManager(); });   // 不关闭本弹窗 → 叠加
        btnRow.append(okBtn, profBtn);
        box.appendChild(close);
        box.appendChild(title);
        box.appendChild(msg);
        box.appendChild(btnRow);
        overlay.appendChild(box);
        overlay.addEventListener('click', function (ev) { if (ev.target === overlay) overlay.remove(); });
        document.body.appendChild(overlay);
    }
    // 上传配装时同步当前角色的模拟器快照。
    const PLANNER_SCHEMA = 'mwi-planner-character-v1';
    const PLANNER_SKILLS = 'stamina intelligence attack melee defense ranged magic milking foraging woodcutting cheesesmithing crafting tailoring cooking brewing alchemy enhancing'.split(' ').map(key => '/skills/' + key);
    const PLANNER_SEALS = new Set('combat_drop attack_speed cast_speed damage critical_rate wisdom rare_find'.split(' ').map(key => '/items/seal_of_' + key));
    const PLANNER_SLOTS = new Set('head body legs feet hands weapon off_hand pouch neck earrings ring back charm trinket belt'.split(' '));
    let plannerClientData = null;
    function plannerServer() {
        const host = location.hostname.toLowerCase().replace(/^www\./, '');
        const servers = { 'milkywayidle.com': 'api.milkywayidle.com', 'milkywayidlecn.com': 'api.milkywayidlecn.com', 'test.milkywayidle.com': 'api.test.milkywayidle.com', 'test.milkywayidlecn.com': 'api.test.milkywayidlecn.com' };
        return servers[host] || '';
    }
    function plannerRows(value) {
        return containerEntries(value).map(([key, row]) => ({ key: String(key), row }));
    }
    function plannerMap(gs, ...names) {
        for (const name of names) if (gs && gs[name]) return gs[name];
        return null;
    }

    // LZ-String UTF16 decompressor, Copyright (c) 2013 Pieroxy.
    // Source: https://github.com/pieroxy/lz-string (1.5.0), WTFPL v2.
    // Adapted to a private function; bundled locally, no runtime dependency.
    function plannerLzDecompress (length, resetValue, getNextValue) {
    const f = String.fromCharCode;
    var dictionary = [],
        next,
        enlargeIn = 4,
        dictSize = 4,
        numBits = 3,
        entry = "",
        result = [],
        i,
        w,
        bits, resb, maxpower, power,
        c,
        data = {val:getNextValue(0), position:resetValue, index:1};

    for (i = 0; i < 3; i += 1) {
      dictionary[i] = i;
    }

    bits = 0;
    maxpower = Math.pow(2,2);
    power=1;
    while (power!=maxpower) {
      resb = data.val & data.position;
      data.position >>= 1;
      if (data.position == 0) {
        data.position = resetValue;
        data.val = getNextValue(data.index++);
      }
      bits |= (resb>0 ? 1 : 0) * power;
      power <<= 1;
    }

    switch (next = bits) {
      case 0:
          bits = 0;
          maxpower = Math.pow(2,8);
          power=1;
          while (power!=maxpower) {
            resb = data.val & data.position;
            data.position >>= 1;
            if (data.position == 0) {
              data.position = resetValue;
              data.val = getNextValue(data.index++);
            }
            bits |= (resb>0 ? 1 : 0) * power;
            power <<= 1;
          }
        c = f(bits);
        break;
      case 1:
          bits = 0;
          maxpower = Math.pow(2,16);
          power=1;
          while (power!=maxpower) {
            resb = data.val & data.position;
            data.position >>= 1;
            if (data.position == 0) {
              data.position = resetValue;
              data.val = getNextValue(data.index++);
            }
            bits |= (resb>0 ? 1 : 0) * power;
            power <<= 1;
          }
        c = f(bits);
        break;
      case 2:
        return "";
    }
    dictionary[3] = c;
    w = c;
    result.push(c);
    while (true) {
      if (data.index > length) {
        return "";
      }

      bits = 0;
      maxpower = Math.pow(2,numBits);
      power=1;
      while (power!=maxpower) {
        resb = data.val & data.position;
        data.position >>= 1;
        if (data.position == 0) {
          data.position = resetValue;
          data.val = getNextValue(data.index++);
        }
        bits |= (resb>0 ? 1 : 0) * power;
        power <<= 1;
      }

      switch (c = bits) {
        case 0:
          bits = 0;
          maxpower = Math.pow(2,8);
          power=1;
          while (power!=maxpower) {
            resb = data.val & data.position;
            data.position >>= 1;
            if (data.position == 0) {
              data.position = resetValue;
              data.val = getNextValue(data.index++);
            }
            bits |= (resb>0 ? 1 : 0) * power;
            power <<= 1;
          }

          dictionary[dictSize++] = f(bits);
          c = dictSize-1;
          enlargeIn--;
          break;
        case 1:
          bits = 0;
          maxpower = Math.pow(2,16);
          power=1;
          while (power!=maxpower) {
            resb = data.val & data.position;
            data.position >>= 1;
            if (data.position == 0) {
              data.position = resetValue;
              data.val = getNextValue(data.index++);
            }
            bits |= (resb>0 ? 1 : 0) * power;
            power <<= 1;
          }
          dictionary[dictSize++] = f(bits);
          c = dictSize-1;
          enlargeIn--;
          break;
        case 2:
          return result.join('');
      }

      if (enlargeIn == 0) {
        enlargeIn = Math.pow(2, numBits);
        numBits++;
      }

      if (dictionary[c]) {
        entry = dictionary[c];
      } else {
        if (c === dictSize) {
          entry = w + w.charAt(0);
        } else {
          return null;
        }
      }
      result.push(entry);

      // Add w+entry[0] to the dictionary.
      dictionary[dictSize++] = w + entry.charAt(0);
      enlargeIn--;

      w = entry;

      if (enlargeIn == 0) {
        enlargeIn = Math.pow(2, numBits);
        numBits++;
      }

    }
  }
    function plannerCachedCatalog() {
        if (plannerClientData && plannerClientData.itemDetailMap) return plannerClientData;
        try {
            const compressed = localStorage.getItem('initClientData');
            if (!compressed) return null;
            const data = JSON.parse(plannerLzDecompress(compressed.length, 16384, index => compressed.charCodeAt(index) - 32));
            if (data && data.itemDetailMap) plannerClientData = { itemDetailMap: data.itemDetailMap, abilityDetailMap: data.abilityDetailMap, combatMonsterDetailMap: data.combatMonsterDetailMap, talismanIconDetailMap: data.talismanIconDetailMap };
        } catch (_) { /* Corrupt or unavailable cache: reject snapshot instead of guessing catalog. */ }
        return plannerClientData;
    }

    function plannerReference(gs, name) {
        const fromState = plannerMap(gs, name.replace(/Map$/, 'Dict'), name);
        return fromState || plannerCachedCatalog()?.[name] || null;
    }
    function plannerLookup(container, key) { return container instanceof Map ? container.get(key) : container && container[key]; }
    function plannerInteger(value, min = 0, max = Number.MAX_SAFE_INTEGER) {
        const number = value == null || value === '' ? NaN : Number(value);
        return Number.isSafeInteger(number) && number >= min && number <= max ? number : null;
    }
    function plannerTriggers(...maps) {
        const out = {};
        for (const map of maps) for (const { key, row } of plannerRows(map)) {
            if (!/^\/(abilities|items)\/[a-z0-9_]+$/.test(key) || !Array.isArray(row)) continue;
            const conditions = row.slice(0, 20).filter(entry => entry
                && /^\/combat_trigger_dependencies\/[a-z0-9_]+$/.test(entry.dependencyHrid)
                && /^\/combat_trigger_conditions\/[a-z0-9_]+$/.test(entry.conditionHrid)
                && /^\/combat_trigger_comparators\/[a-z0-9_]+$/.test(entry.comparatorHrid)
                && Number.isFinite(entry.value)).map(entry => ({ dependencyHrid: entry.dependencyHrid, conditionHrid: entry.conditionHrid, comparatorHrid: entry.comparatorHrid, value: entry.value }));
            if (conditions.length) out[key] = conditions;
        }
        return out;
    }
    function plannerAbilitySlots(source, abilityLevels, details, equippedOnly = false) {
        const slots = [null, null, null, null, null];
        let normal = 1;
        for (const { key, row } of plannerRows(source)) {
            const hrid = typeof row === 'string' ? row : row && row.abilityHrid;
            const detail = plannerLookup(details, hrid);
            const level = abilityLevels.get(hrid);
            if (!detail || !Number.isInteger(level)) continue;
            const equippedSlot = plannerInteger(row && row.slotNumber, 1, 5);
            if (equippedOnly && (equippedSlot === null || (equippedSlot === 1) !== !!detail.isSpecialAbility)) continue;
            const slot = equippedOnly ? equippedSlot - 1 : detail.isSpecialAbility ? 0 : plannerInteger(row && row.slotNumber, 2, 5) !== null ? Number(row.slotNumber) - 1 : /^[2-5]$/.test(key) ? Number(key) - 1 : normal++;
            if (slot < 5 && !slots[slot]) slots[slot] = { abilityHrid: hrid, level };
        }
        return slots;
    }
    function plannerConsumableSlots(source) {
        const entries = Array.isArray(source) ? source : plannerRows(source).map(entry => entry.row);
        return [0, 1, 2].map(index => {
            const entry = entries && entries[index], hrid = typeof entry === 'string' ? entry : entry && entry.itemHrid;
            return /^\/items\/[a-z0-9_]+$/.test(hrid || '') ? hrid : null;
        });
    }
    function plannerEquipment(loadout, maxEnhancement, skill) {
        const equipment = {};
        for (const { key, row } of plannerRows(loadout && (loadout.wearableMap || loadout.wearableItemMap || loadout.equipment))) {
            const ref = parseWearableRef(row);
            if (!ref) continue;
            let slot = key.split('/').pop();
            if (slot === 'main_hand' || slot === 'two_hand') slot = 'weapon';
            const selected = loadout.useExactEnhancement === true ? ref.enhancementLevel : maxEnhancement?.get(ref.itemHrid) ?? ref.enhancementLevel;
            const level = plannerInteger(selected, 0, 20);
            if ((PLANNER_SLOTS.has(slot) || (skill && slot === skill + '_tool')) && level !== null && /^\/items\/[a-z0-9_]+$/.test(ref.itemHrid)) equipment[slot] = { itemHrid: ref.itemHrid, enhancementLevel: level };
        }
        return equipment;
    }
    // 游戏目录提供实际容量；目录暂缺时按已知腰带兜底。
    const KUNPO_BELT_SLOTS = Object.freeze({
        '/items/talisman_belt':1, '/items/dragon_belt':2,
        '/items/orions_belt':3, '/items/orions_belt_refined':3
    });
    function beltSlots(gs, belt) {
        const hrid = belt?.itemHrid || belt?.hrid;
        if (!hrid) return 0;
        const detail = belt.detail || plannerLookup(plannerReference(gs, 'itemDetailMap'), hrid);
        const count = plannerInteger(detail?.equipmentDetail?.combatStats?.talismanSlots, 1);
        return Math.min(6, count || KUNPO_BELT_SLOTS[hrid] || 0);
    }
    function talismanModifiers(stone) {
        const result = [];
        for (const mod of Array.isArray(stone?.modifiers) ? stone.modifiers : []) {
            const grade = plannerInteger(mod?.grade, 1, 6);
            if (!grade || !/^\/talisman_modifiers\/[a-z0-9_]+$/.test(mod.hrid)) continue;
            result.push({hrid:mod.hrid, grade});
            if (result.length === 8) break;
        }
        return result;
    }
    // null 表示库存尚未加载；空 Map 表示已经读取、没有符石。
    function talismanInventory(gs, ownerId = gs.character?.id) {
        const sources = [gs.characterTalismanMap, gs.characterTalismanDict, gs.characterTalismans]
            .filter(source => source && typeof source === 'object');
        if (!sources.length) return null;
        const byId = new Map();
        for (const source of sources) {
            for (const {key, row} of plannerRows(source)) {
                if (!row || (row.characterId != null && String(row.characterId) !== String(ownerId))) continue;
                const id = plannerInteger(row.id ?? (Array.isArray(source) ? null : key), 1);
                if (!id || byId.has(id) || !['/talisman_types/combat','/talisman_types/skilling'].includes(row.talismanTypeHrid)) continue;
                byId.set(id, row);
            }
        }
        return byId;
    }
    function talismanSlotRefs(map, capacity) {
        if (!map || typeof map !== 'object') return null;
        const refs = [];
        for (const {key,row} of plannerRows(map)) {
            const slotIndex = plannerInteger(key, 1, capacity);
            const id = plannerInteger(row?.talismanId ?? row?.id ?? row, 1);
            if (slotIndex && id) refs.push({slotIndex, id});
        }
        return refs.sort((a,b) => a.slotIndex - b.slotIndex);
    }
    function currentTalismanRefs(gs, inventory, capacity) {
        // 映射中的空槽优先于实体上可能尚未更新的 slotIndex。
        let explicit = false;
        for (const map of [gs.characterSlottedTalismanIdMap, gs.slottedTalismanIdMap]) {
            const refs = talismanSlotRefs(map, capacity);
            if (refs?.length) return refs;
            if (refs) explicit = true;
        }
        const typed = gs.characterTalismanIdMapByType;
        if (typed && typeof typed === 'object') {
            const refs = [];
            for (const {key, row} of plannerRows(typed)) {
                const type = key.startsWith('/') ? key : '/talisman_types/' + key;
                for (const ref of talismanSlotRefs(row, capacity) || []) {
                    const rowType = inventory?.get(ref.id)?.talismanTypeHrid;
                    if (!rowType || rowType === type) refs.push(ref);
                }
            }
            return refs.sort((a,b) => a.slotIndex - b.slotIndex);
        }
        if (explicit) return [];
        if (!inventory) return null;
        const refs = [];
        let known = !inventory.size || !capacity;
        for (const [id, row] of inventory) {
            const slot = plannerInteger(row.slotIndex ?? row.slotNumber ?? row.talismanSlot, 0, 6);
            if (slot !== null) known = true;
            if (slot && slot <= capacity) refs.push({slotIndex:slot, id});
        }
        return known ? refs.sort((a,b) => a.slotIndex - b.slotIndex) : null;
    }
    function plannerTalismanData(gs, snapshot) {
        const inventory = talismanInventory(gs, snapshot.characterId);
        const byId = new Map();
        for (const [id, row] of inventory || []) {
            byId.set(id, {id, talismanTypeHrid:row.talismanTypeHrid, slotIndex:0, modifiers:talismanModifiers(row)});
        }
        // 空映射写 []，缺失映射或尚未加载的实体不伪造空槽。
        function resolve(refs) {
            if (!refs) return {};
            const slottedTalismans = [], used = new Set(), slots = new Set();
            for (const {id,slotIndex} of refs) {
                if (used.has(id) || slots.has(slotIndex)) continue;
                const stone = byId.get(id);
                if (!stone) return {};
                slottedTalismans.push({...stone, slotIndex});
                used.add(id);
                slots.add(slotIndex);
            }
            return {slottedTalismans};
        }
        const belt = snapshot.items?.find(item => item.itemLocationHrid === '/item_locations/belt');
        const itemsLoaded = Array.isArray(snapshot.items) && plannerMap(gs, 'characterItemMap', 'characterItemDict');
        const capacity = belt ? beltSlots(gs, belt) : itemsLoaded ? 0 : 6;
        const current = resolve(currentTalismanRefs(gs, inventory, capacity));
        if (inventory) {
            for (const stone of current.slottedTalismans || []) byId.get(stone.id).slotIndex = stone.slotIndex;
            snapshot.talismans = [...byId.values()];
        }
        Object.assign(snapshot, current);
        // 预设仅使用自己的物理 ID 映射和本套腰带，绝不借用当前穿戴槽位。
        return (loadout, equipment = plannerEquipment(loadout)) =>
            resolve(talismanSlotRefs(loadout.talismanIdMap, beltSlots(gs, equipment.belt)));
    }

    function plannerLoadouts(gs, snapshot, maxEnhancement, abilityLevels, abilityDetails, trialId) {
        const talismansFor = plannerTalismanData(gs, snapshot);
        const rows = new Map();
        const source = plannerMap(gs, 'characterLoadoutDict', 'characterLoadoutMap');
        for (const { key, row } of plannerRows(source)) {
            if (!row || (row.characterId != null && Number(row.characterId) !== snapshot.characterId)) continue;
            const id = plannerInteger(row.id ?? (Array.isArray(source) ? null : key), 1);
            if (id && !rows.has(id)) rows.set(id, row);
        }
        if (source && rows.size <= 1000) snapshot.totalLoadoutCount = rows.size;
        const globalAbilities = plannerTriggers(plannerMap(gs, 'abilityCombatTriggersDict', 'abilityCombatTriggersMap'));
        const globalConsumables = plannerTriggers(plannerMap(gs, 'consumableCombatTriggersDict', 'consumableCombatTriggersMap'));
        function combatConfig(row, maze = false) {
            const equipment = plannerEquipment(row, maxEnhancement);
            const abilities = plannerAbilitySlots(row.abilityMap, abilityLevels, abilityDetails);
            const triggerMap = {};
            // 非空配装触发器中未列出的技能，表示该预设明确不设触发条件。
            const local = containerEntries(row.abilityCombatTriggersMap).length > 0;
            const triggers = local ? plannerTriggers(row.abilityCombatTriggersMap) : globalAbilities;
            for (const ability of abilities) {
                const hrid = ability?.abilityHrid;
                if (hrid && (local || triggers[hrid])) triggerMap[hrid] = triggers[hrid] || [];
            }
            const config = { name: String(row.name || '').slice(0, 100), equipment, abilities, triggerMap, ...talismansFor(row, equipment) };
            if (maze) {
                delete equipment.trinket;
                return config;
            }
            config.food = plannerConsumableSlots(row.foodItemHrids || row.foodMap);
            config.drinks = plannerConsumableSlots(row.drinkItemHrids || row.drinkMap);
            const items = containerEntries(row.consumableCombatTriggersMap).length ? plannerTriggers(row.consumableCombatTriggersMap) : globalConsumables;
            for (const hrid of [...config.food, ...config.drinks]) if (hrid && items[hrid]) triggerMap[hrid] = items[hrid];
            const ordinal = plannerInteger(row.ordinal);
            if (ordinal !== null) config.ordinal = ordinal;
            return config;
        }
        const combat = '/action_types/combat', combatIds = new Set();
        snapshot.loadouts = [];
        const combatRows = [...rows].filter(([,row]) => row.actionTypeHrid === combat);
        // 云端按同次上传的战斗预设校验 ID，达到上限时也要保留指定的那一套。
        const selected = combatRows.findIndex(([id]) => id === trialId);
        if (selected >= 100) combatRows[99] = combatRows[selected];
        for (const [id, row] of combatRows.slice(0, 100)) {
            snapshot.loadouts.push({ id, actionTypeHrid: combat, ...combatConfig(row) });
            combatIds.add(id);
        }
        const upgrades = {}, info = gs.characterInfo || {};
        const fields = {
            damage: 'labyrinthCombatDamageLevel', attack_speed: 'labyrinthAttackSpeedLevel', cast_speed: 'labyrinthCastSpeedLevel',
            critical_rate: 'labyrinthCriticalRateLevel', experience: 'labyrinthExperienceLevel', skilling_speed: 'labyrinthSkillActionSpeedLevel',
            skilling_efficiency: 'labyrinthSkillingEfficiencyLevel', skilling_success: 'labyrinthSkillingSuccessLevel', skilling_double_progress: 'labyrinthSkillingDoubleProgressLevel'
        };
        for (const [key, field] of Object.entries(fields)) {
            const level = plannerInteger(info[field], 0, 12);
            if (level !== null) upgrades[key] = level;
        }
        const setting = key => plannerLookup(gs.characterSetting, key);
        const loadoutIds = {}, inline = {}, skillingLoadouts = {}, skipThresholds = {}, crates = {};
        for (const key of 'shadow_archer pyre_hunter frost_sniper siren salamander dryad giant_scorpion giant_mantis cyclops mimic'.split(' ')) {
            const suffix = key.split('_').map(word => word[0].toUpperCase() + word.slice(1)).join('');
            const hrid = '/monsters/' + key;
            const id = plannerInteger(setting('labyrinthLoadout' + suffix), 1), row = rows.get(id);
            // 引用必须能在本次快照中解析。通用配装及超出前 100 套的战斗配装才回退内联。
            if (combatIds.has(id)) loadoutIds[hrid] = id;
            else if (row && (row.actionTypeHrid === '' || row.actionTypeHrid === combat)) {
                inline[hrid] = { loadoutId: id, ...combatConfig(row, true) };
            }
            const threshold = plannerInteger(setting('labyrinthSkip' + suffix), -999, 999);
            if (threshold !== null) skipThresholds[hrid] = threshold;
        }
        for (const skillHrid of PLANNER_SKILLS.slice(7)) {
            const skill = skillHrid.split('/').pop();
            const id = plannerInteger(setting('labyrinthLoadout' + skill[0].toUpperCase() + skill.slice(1)), 1);
            const row = rows.get(id);
            if (!row || (row.actionTypeHrid !== '' && row.actionTypeHrid !== '/action_types/' + skill)) continue;
            const equipment = plannerEquipment(row, maxEnhancement, skill);
            skillingLoadouts[skill] = {
                loadoutId: id, name: String(row.name || '').slice(0, 100),
                equipment, ...talismansFor(row, equipment)
            };
        }
        for (const key of ['coffee', 'food', 'tea']) {
            const hrid = setting('labyrinth' + key[0].toUpperCase() + key.slice(1) + 'CrateHrid');
            if (/^\/items\/[a-z0-9_]+_crate$/.test(hrid || '')) crates[key] = hrid;
        }
        const maze = { source: 'game-live', upgrades, crates, skipThresholds };
        if (Object.keys(loadoutIds).length) maze.loadoutIds = loadoutIds;
        if (Object.keys(inline).length) maze.loadouts = inline;
        if (Object.keys(skillingLoadouts).length) maze.skillingLoadouts = skillingLoadouts;
        if (maze.loadoutIds || maze.loadouts || maze.skillingLoadouts || Object.keys(upgrades).length || Object.keys(crates).length || Object.keys(skipThresholds).length) snapshot.labyrinth = maze;
    }

    async function buildPlannerSnapshot(trialId) {
        const gs = getGameState();
        const me = state.character;
        if (!gs || !me || String(gs.character && gs.character.id) !== String(me.id)) throw new Error('当前角色数据尚未就绪');
        const id = plannerInteger(me.id, 1), server = plannerServer();
        if (!id || !server) throw new Error('无法识别角色或游戏服务器');
        const skillsById = new Map();
        const rawSkills = plannerMap(gs, 'characterSkillMap', 'characterSkillDict') || state.skills;
        for (const { key, row } of plannerRows(rawSkills)) {
            if (!row || typeof row !== 'object') continue;
            const skillId = row.skillHrid || key;
            if (rawSkills === state.skills && row.experienceKnown !== true) continue;
            const xp = row.experience ?? row.xp;
            const level = plannerInteger(row.level, 1);
            if (PLANNER_SKILLS.includes(skillId) && level !== null && Number.isFinite(xp) && xp >= 0 && !(level > 1 && xp === 0)) skillsById.set(skillId, { id: skillId, level, xp });
        }
        if (skillsById.size !== 17) throw new Error('缺少17项完整技能及精确经验，请刷新游戏页后重试（不会根据等级伪造经验）');
        const itemDetails = plannerReference(gs, 'itemDetailMap');
        if (!itemDetails || !containerEntries(itemDetails).length) throw new Error('物品目录尚未就绪，不能安全筛选仓库数据');
        const equipment = new Map(), consumableStock = {};
        for (const { row: item } of plannerRows(plannerMap(gs, 'characterItemMap', 'characterItemDict'))) {
            if (!item || !/^\/items\/[a-z0-9_]+$/.test(item.itemHrid || '')) continue;
            if (item.characterId != null && String(item.characterId) !== String(me.id)) continue;
            const belt = Object.prototype.hasOwnProperty.call(KUNPO_BELT_SLOTS, item.itemHrid);
            const where = belt && item.itemLocationHrid === '/item_locations/equipped'
                ? '/item_locations/belt' : String(item.itemLocationHrid || '');
            if (where.toLowerCase().includes('market')) continue;
            const count = plannerInteger(item.count, 1), enhancementLevel = plannerInteger(item.enhancementLevel ?? 0, 0, 20);
            if (count === null || enhancementLevel === null) continue;
            const detail = plannerLookup(itemDetails, item.itemHrid);
            if (!detail && !belt) continue;
            if ((belt || detail.equipmentDetail) && /^\/item_locations\/(inventory|head|body|legs|feet|hands|main_hand|two_hand|off_hand|pouch|back|neck|earrings|ring|charm|trinket|belt|equipped)$/.test(where)) {
                const stackKey = 'eq:' + item.itemHrid + '@' + enhancementLevel;
                const previous = equipment.get(stackKey);
                if (previous) {
                    previous.count += count;
                    if (where !== '/item_locations/inventory') previous.itemLocationHrid = where;
                } else equipment.set(stackKey, { stackKey, itemHrid: item.itemHrid, itemLocationHrid: where, enhancementLevel, count });
            } else if (where === '/item_locations/inventory' && enhancementLevel === 0) {
                const usable = detail.usableInActionTypeMap || detail.consumableDetail && detail.consumableDetail.usableInActionTypeMap;
                if (PLANNER_SEALS.has(item.itemHrid) || ['/item_categories/food', '/item_categories/drink'].includes(detail.categoryHrid) && detail.consumableDetail && usable && usable['/action_types/combat']) consumableStock[item.itemHrid] = (consumableStock[item.itemHrid] || 0) + count;
            }
        }
        const snapshot = { schema: PLANNER_SCHEMA, server, characterId: id, name: String(me.name || '').trim().slice(0, 64), observedAt: Date.now(), gameMode: String(me.gameMode || gs.character.gameMode || 'standard').replace('/game_modes/', ''), privacyMinimized: true, skills: PLANNER_SKILLS.map(key => skillsById.get(key)), items: [...equipment.values()], consumableStock };
        const abilityLevels = new Map();
        snapshot.abilities = plannerRows(plannerMap(gs, 'characterAbilityMap', 'characterAbilityDict') || state.abilities).flatMap(({ key, row }) => {
            const hrid = row && row.abilityHrid || key, level = plannerInteger(row && row.level);
            if (!/^\/abilities\/[a-z0-9_]+$/.test(hrid) || level === null) return [];
            abilityLevels.set(hrid, level);
            const out = { abilityHrid: hrid, level };
            if (Number.isFinite(row.experience) && row.experience >= 0) out.experience = row.experience;
            return [out];
        });
        snapshot.rooms = plannerRows(plannerMap(gs, 'characterHouseRoomDict', 'characterHouseRoomMap')).flatMap(({ key, row }) => {
            const hrid = row && row.houseRoomHrid || key, level = plannerInteger(typeof row === 'number' ? row : row && row.level);
            return /^\/house_rooms\/[a-z0-9_]+$/.test(hrid) && level !== null ? [{ houseRoomHrid: hrid, level }] : [];
        });
        snapshot.shrines = plannerRows(plannerMap(gs, 'characterGuildBuffDict', 'characterGuildBuffMap', 'guildBuffLevelMap')).flatMap(({ key, row }) => {
            const hrid = row && row.guildBuffHrid || key, level = plannerInteger(typeof row === 'number' ? row : row && row.level);
            return /^\/guild_buffs\/[a-z0-9_]+$/.test(hrid) && level !== null ? [{ guildBuffHrid: hrid, level }] : [];
        });
        snapshot.achievements = {};
        for (const { key, row } of plannerRows(gs.characterAchievementMap)) if (/^\/achievements\/[a-z0-9_]+$/.test(key) && (row === true || row && row.isCompleted === true)) snapshot.achievements[key] = true;
        const abilityDetails = plannerReference(gs, 'abilityDetailMap');
        const maxEnhancement = new Map();
        for (const item of equipment.values()) maxEnhancement.set(item.itemHrid, Math.max(maxEnhancement.get(item.itemHrid) ?? 0, item.enhancementLevel));
        plannerLoadouts(gs, snapshot, maxEnhancement, abilityLevels, abilityDetails, trialId);
        if (abilityDetails) snapshot.currentCombat = { abilities: plannerAbilitySlots(plannerMap(gs, 'characterAbilityMap', 'characterAbilityDict'), abilityLevels, abilityDetails, true), food: plannerConsumableSlots(plannerMap(gs, 'actionTypeFoodSlotsDict', 'actionTypeFoodSlotsMap')?.['/action_types/combat']), drinks: plannerConsumableSlots(plannerMap(gs, 'actionTypeDrinkSlotsDict', 'actionTypeDrinkSlotsMap')?.['/action_types/combat']), triggerMap: plannerTriggers(plannerMap(gs, 'abilityCombatTriggersDict', 'abilityCombatTriggersMap'), plannerMap(gs, 'consumableCombatTriggersDict', 'consumableCombatTriggersMap')) };
        const info = gs.characterInfo || {};
        const passExpires = Date.parse(info.mooPassExpireTime);
        if (Array.isArray(gs.communityBuffs) || Number.isFinite(passExpires)) snapshot.communityBuffs = {
            ...(Number.isFinite(passExpires) ? { mooPass: passExpires > Date.now() } : {}),
            buffs: (gs.communityBuffs || []).filter(buff => buff && /^\/community_buff_types\/(experience|combat_drop_quantity|gathering_quantity|production_efficiency|enhancing_speed)$/.test(buff.hrid) && plannerInteger(buff.level, 0, 20) !== null).map(buff => ({ hrid: buff.hrid, level: Number(buff.level) }))
        };
        const user = gs.user;
        const accountId = plannerInteger(user && user.id, 1), characterUserId = plannerInteger(gs.character.userID, 1);
        const userId = characterUserId || accountId;
        const createdAt = user && typeof user.createdAt === 'string' ? user.createdAt.trim() : '';
        if (userId && createdAt && (!accountId || accountId === userId)) {
            const env = location.hostname.replace(/^www\./, '').startsWith('test.') ? 'test' : 'live';
            const raw = 'mwi-owner-proof-v1|' + env + '|' + id + '|' + userId + '|' + createdAt;
            const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw));
            snapshot.ownerProof = 'v1:' + [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
        }
        if (String(state.character?.id) !== String(id) || String(getGameState()?.character?.id) !== String(id)) throw new Error('角色已变化，本次未发送');
        if (new TextEncoder().encode(JSON.stringify(snapshot)).length > 4 * 1024 * 1024) throw new Error('仓库快照超过4MB，未发送');
        return snapshot;
    }
    
    // BEGIN PERSONAL V2 CLIENT
// Shared browser/userscript transport. Session credentials and private keys stay in memory.
function createGuildCloudTransport(config) {
  const sessions = new Map(), openings = new Map();
  let keyPair = null;
  const utf8 = value => new TextEncoder().encode(value);
  const bytes = value => Uint8Array.from(atob(value), char => char.charCodeAt(0));
  const base64 = value => { let out = ''; for (const byte of new Uint8Array(value)) out += String.fromCharCode(byte); return btoa(out); };
  async function request(body, extraHeaders = {}) {
    if (!config.api || !config.token) throw new Error('请配置云函数地址和口令');
    const url = new URL(config.api); url.searchParams.set('api', 'v2');
    if (url.protocol !== 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) throw new Error('云函数地址必须使用HTTPS');
    const response = await config.post(url.toString(), JSON.stringify({ guild: config.guild, ...body, apiVersion: 2 }), { 'Content-Type': 'application/json', 'X-Auth': config.token, ...extraHeaders });
    let result; try { result = JSON.parse(response.responseText || '{}'); } catch (_) {}
    let status = response.status;
    if (result && typeof result.body === 'string' && typeof result.statusCode === 'number') { status = result.statusCode; try { result = JSON.parse(result.body); } catch (_) {} }
    if (status < 200 || status >= 300 || !result?.ok) {
      const error = new Error(result?.message || '云端操作失败（HTTP ' + status + '）'); error.status = status; throw error;
    }
    return result;
  }
  async function call(body, extraHeaders = {}) { try { return await request(body, extraHeaders); } catch (error) { throw feedbackError(error); } }
  async function open(parts) {
    const signature = [...new Set(parts)].sort().join('|');
    if (openings.has(signature)) return openings.get(signature);
    const pending = (async () => {
    if (!keyPair) keyPair = crypto.subtle.generateKey({ name: 'RSA-OAEP', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['encrypt', 'decrypt']).catch(error => { keyPair = null; throw error; });
    const pair = await keyPair;
    const encoded = base64(await crypto.subtle.exportKey('spki', pair.publicKey));
    const publicKey = '-----BEGIN PUBLIC KEY-----\n' + encoded.match(/.{1,64}/g).join('\n') + '\n-----END PUBLIC KEY-----';
    const result = config.readerAdmin
      ? await call({ action: 'grant', type: 'reader', parts, publicKey }, { Authorization: 'Bearer ' + config.readerAdmin })
      : await call({ action: 'reader-open', bin: config.bin, password: config.password, parts, publicKey, ...(config.actor ? {actor:config.actor} : {}) });
    const claim = JSON.parse(new TextDecoder().decode(bytes(result.token.split('.')[0].replace(/-/g, '+').replace(/_/g, '/'))));
    const session = { ...result, pair, publicKey, jti: claim.jti, parts: [...parts] };
    sessions.set(signature, session);
    return session;
    })();
    openings.set(signature, pending);
    try { return await pending; } finally { if (openings.get(signature) === pending) openings.delete(signature); }
  }
  async function readEncrypted(parts = ['trials-all'], selection = {}) {
    const reader = [...sessions.values()].find(session => session.expiresAt > Date.now() + 30000 && parts.every(part => session.parts.includes(part))) || await open(parts);
    let offset = 0, combined = null, rosterRevision = null;
    do {
      const requestId = base64(crypto.getRandomValues(new Uint8Array(18))).replace(/[+/=]/g, '_');
      let envelope;
      try { envelope = await call({ action: 'read', parts, publicKey: reader.publicKey, requestId, offset, limit: 20, ...selection }, { Authorization: 'Bearer ' + reader.token }); }
      catch (error) { if (error.status === 401) for (const [signature, session] of sessions) if (session.token === reader.token) sessions.delete(signature); throw error; }
      const aad = 'mwi-guild-v2|' + reader.jti + '|' + requestId;
      if (envelope.algorithm !== 'RSA-OAEP-256+A256GCM' || envelope.requestId !== requestId || envelope.aad !== aad) throw new Error('云端加密响应不匹配');
      const rawKey = await crypto.subtle.decrypt({ name: 'RSA-OAEP' }, reader.pair.privateKey, bytes(envelope.wrappedKey));
      const key = await crypto.subtle.importKey('raw', rawKey, 'AES-GCM', false, ['decrypt']);
      const data = bytes(envelope.d), tag = bytes(envelope.tag), ciphertext = new Uint8Array(data.length + tag.length); ciphertext.set(data); ciphertext.set(tag, data.length);
      const page = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes(envelope.iv), additionalData: utf8(aad) }, key, ciphertext)));
      if (page.guild !== config.guild.toUpperCase()) throw new Error('返回数据不属于当前公会');
      if (rosterRevision && page.pagination?.rosterRevision !== rosterRevision) throw new Error('读取期间成员名单改变，请重新读取');
      rosterRevision = page.pagination?.rosterRevision || null;
      if (!combined) combined = page;
      else {
        for (const part of ['members', 'planner']) if (page.datasets[part]) combined.datasets[part].push(...page.datasets[part]);
        if (page.datasets.profs) { Object.assign(combined.datasets.profs.byName, page.datasets.profs.byName); Object.assign(combined.datasets.profs.sel, page.datasets.profs.sel); combined.datasets.profs._ts = Math.max(combined.datasets.profs._ts || 0, page.datasets.profs._ts || 0); }
        combined.pagination = page.pagination;
      }
      offset = page.pagination?.nextOffset ?? null;
    } while (offset !== null);
    return combined;
  }
  async function read(parts = ['trials-all'], selection = {}) {
    try { return await readEncrypted(parts, selection); }
    catch (error) {
      if(error.status===401){try{return await readEncrypted(parts,selection);}catch(retryError){throw feedbackError(retryError);}}
      throw feedbackError(error);
    }
  }
  return { call, read };
}

    let guildCloudCached = null;
    function guildCloudClient(cfg = assignmentConfig()) {
        cfg = cfg || { guild: 'KUNPO' };
        const options = { api: getCosApiBase(), token: getCosToken(), guild: String(cfg.guild || '').toUpperCase(), bin: cfg.binId, password: cfg.password, post: httpPost, actor:{server:plannerServer(),characterId:Number(state.character?.id),name:String(state.character?.name || '').trim()} };
        const signature = JSON.stringify([options.api, options.token, options.guild, options.bin, options.password,options.actor]);
        if (!guildCloudCached || guildCloudCached.signature !== signature) guildCloudCached = { signature, client: createGuildCloudTransport(options) };
        return guildCloudCached.client;
    }
    function guildCloudAssertCurrent(id) {
        const gs = getGameState();
        if (!isKunpoMember() || String(state.character?.id) !== String(id) || String(gs?.character?.id) !== String(id)) throw new Error('当前登录角色变化，或尚未验证为KUNPO成员，请重新操作');
    }
    function filterTrialLifeLoadouts(entries) {
        const allowed=new Set(SKILL_LABELS);
        return (Array.isArray(entries)?entries:[]).flatMap(entry=>{
            if(!entry||!Array.isArray(entry.usedBy))return [];
            const usedBy=entry.usedBy.flatMap(usage=>{
                const key=String(usage?.settingKey || ''),suffix=key.startsWith('labyrinthLoadout')?key.slice('labyrinthLoadout'.length):String(usage?.settingSuffix || '');
                return allowed.has(suffix)?[{settingKey:'labyrinthLoadout'+suffix,settingSuffix:suffix}]:[];
            });
            return usedBy.length?[{...entry,usedBy}]:[];
        });
    }
    async function guildCloudFetchPlan(noCache) {
        const plan=await guildPluginCachedRead('plugin-self-plan',!!noCache);
        if (!plan) throw new Error('云端无排刀');
        return plan;
    }
    async function guildCloudFetchSignupPlan() {
        if(!guildCloudCanManageRoster())throw new Error('仅会长或将军可以检查完整排刀');
        const plan=await guildPluginCachedRead('plugin-guild-plan',true);
        if(!plan)throw new Error('云端无排刀');
        return plan;
    }
    const GUILD_PLUGIN_CACHE_PREFIX='kunpo_cloud_cache_v3::';
    const GUILD_PLUGIN_CHECK_MS=30000;
    const guildPluginMemory=new Map(),guildPluginFlights=new Map();
    let guildPluginCacheGeneration=0;
    function guildPluginCacheKey(part) {
        const cfg=assignmentConfig();
        if(!cfg)throw new Error('计算器地址缺少 bin/pwd');
        if(!state.character?.id || !state.character?.name)throw new Error('请等待角色身份加载');
        return GUILD_PLUGIN_CACHE_PREFIX+JSON.stringify([getCosApiBase().replace(/\/+$/,''),String(cfg.guild).toUpperCase(),cfg.binId,plannerServer(),Number(state.character.id),String(state.character.name).trim(),part]);
    }
    function guildPluginCacheEntry(key) {
        if(guildPluginMemory.has(key))return guildPluginMemory.get(key);
        try{const entry=JSON.parse(localStorage.getItem(key)||'null');if(entry&&typeof entry.version==='string'&&typeof entry.checkedAt==='number'){guildPluginMemory.set(key,entry);return entry;}}catch(_){}
        return null;
    }
    function guildPluginCacheFresh(part) {
        try{const entry=guildPluginCacheEntry(guildPluginCacheKey(part)),age=Date.now()-Number(entry?.checkedAt);return !!entry&&entry.data!=null&&age>=0&&age<GUILD_PLUGIN_CHECK_MS;}catch(_){return false;}
    }
    async function guildPluginCachedRead(part,force=false) {
        if(!isKunpoMember())throw new Error('当前角色尚未验证为KUNPO成员');
        if(part==='plugin-guild-plan'&&!guildCloudCanManageRoster())throw new Error('仅会长或将军可读取完整排刀');
        const key=guildPluginCacheKey(part),cfg=assignmentConfig(),entry=guildPluginCacheEntry(key);
        if(!force&&guildPluginCacheFresh(part))return entry.data;
        if(guildPluginFlights.has(key))return guildPluginFlights.get(key);
        const generation=guildPluginCacheGeneration;
        const pending=(async()=>{
            const selection=entry&&entry.data!=null?{knownCache:{version:entry.version,updatedAt:entry.updatedAt}}:{};
            const response=await guildCloudClient(cfg).read([part],selection),meta=response.cache?.[part];
            if(generation!==guildPluginCacheGeneration || guildPluginFlights.get(key)!==pending)throw new Error('缓存已清除，请重新获取');
            if(!meta||typeof meta.version!=='string')throw new Error('云端缓存接口未更新，请部署新版云函数');
            if(meta.notModified&&(!entry||entry.data==null))throw new Error('本地缓存缺失，请重新获取');
            const data=meta.notModified?entry.data:response.datasets?.[part];
            if(data===undefined)throw new Error('云端缓存数据不完整');
            const saved={version:meta.version,updatedAt:Number(meta.updatedAt)||0,publishedAt:Number(meta.publishedAt)||0,checkedAt:Date.now(),data};
            guildPluginMemory.set(key,saved);try{localStorage.setItem(key,JSON.stringify(saved));}catch(_){}
            return data;
        })();
        guildPluginFlights.set(key,pending);
        try{return await pending;}finally{if(guildPluginFlights.get(key)===pending)guildPluginFlights.delete(key);}
    }
    function guildPluginClearAllCaches(broadcast=true) {
        guildPluginCacheGeneration++;
        try{for(let index=localStorage.length-1;index>=0;index--){const key=localStorage.key(index);if(key&&key.startsWith(GUILD_PLUGIN_CACHE_PREFIX))localStorage.removeItem(key);}}catch(_){}
        guildPluginMemory.clear();guildPluginFlights.clear();guildCloudCached=null;
        try{if(typeof K_PROFS_CACHE!=='undefined'){const local=readLocalProfs();if(!local._localEdited&&!Object.values(local._editedByName || {}).some(Boolean))localStorage.removeItem(K_PROFS_CACHE);}}catch(_){}
        if(typeof invalidateCloudRecordCache==='function')invalidateCloudRecordCache();
        discardAssignment();
        if(typeof resetAuraServerCache==='function')resetAuraServerCache();
        if(broadcast)try{localStorage.setItem('kunpo_cloud_cache_clear_signal',String(Date.now())+':'+String(Math.random()));}catch(_){}
        showAssignmentToast('已删除所有云端缓存；云函数地址、口令和个人设置已保留。下次使用时重新获取。',6000);
    }
    function guildPluginRegisterCacheMenu() {
        if(typeof GM_registerMenuCommand==='function')GM_registerMenuCommand('删除所有缓存数据',guildPluginClearAllCaches);
        if(typeof window!=='undefined'&&typeof window.addEventListener==='function')window.addEventListener('storage',event=>{
            if(event.key==='kunpo_cloud_cache_clear_signal')guildPluginClearAllCaches(false);
            else if(event.key?.startsWith(GUILD_PLUGIN_CACHE_PREFIX))guildPluginMemory.delete(event.key);
        });
    }
    // 云端只维护这三个字段。本机留一份编辑前的值，用于重新打开时继续按字段提交。
    const guildProfUploads = new Map();
    function guildProfValues(profs, name) {
        const id = profs.trialLoadoutId?.[name];
        return {
            list: Array.isArray(profs.byName?.[name]) ? profs.byName[name].filter(s => typeof s === 'string') : [],
            selected: typeof profs.sel?.[name] === 'string' ? profs.sel[name] : '',
            trialLoadoutId: Number.isSafeInteger(id) && id > 0 ? id : 0
        };
    }
    function guildProfChanges(base, next) {
        const changed = {};
        if (JSON.stringify(base.list) !== JSON.stringify(next.list)) changed.list = next.list.slice();
        if (base.selected !== next.selected) changed.selected = next.selected;
        if (base.trialLoadoutId !== next.trialLoadoutId) changed.trialLoadoutId = next.trialLoadoutId;
        return changed;
    }
    function guildProfDraft(profs, name, base, uploading = false) {
        profs._profBase ||= {};
        profs._localEdited = uploading || Object.keys(guildProfChanges(base, guildProfValues(profs, name))).length > 0;
        if (profs._localEdited) profs._profBase[name] = base;
        else delete profs._profBase[name];
        return saveLocalProfs(profs);
    }
    function guildPluginSaveLocalProfs(profs) {
        try {
            const previous = JSON.parse(localStorage.getItem(K_PROFS_CACHE) || '{}') || {};
            const name = String(state.character?.name || '').trim();
            if (!name) return false;
            const edited = { ...previous._editedByName, [name]: profs._localEdited === true };
            const list = Object.values(edited).some(Boolean) ? [...new Set([...(profs.list || []), ...(previous.list || [])])] : profs.list || [];
            const saved = { ...profs, list, _editedByName: edited };
            for (const key of ['byName','sel','trialLoadoutId','_profBase']) {
                saved[key] = { ...previous[key] };
                if (Object.prototype.hasOwnProperty.call(profs[key] || {}, name)) saved[key][name] = profs[key][name];
                else delete saved[key][name];
            }
            localStorage.setItem(K_PROFS_CACHE, JSON.stringify(saved));
            return true;
        } catch (_) { return false; }
    }
    function guildPluginProfsEdited(profs) {
        const edited=profs._editedByName || {},name=String(state.character?.name || '').trim();
        return Object.prototype.hasOwnProperty.call(edited,name)?edited[name]===true:Object.keys(edited).length===0&&profs._localEdited===true;
    }
    function guildMemberUploadTarget(id, name) {
        guildCloudAssertCurrent(id);
        const ownName = String(state.character?.name || '').trim();
        if (!ownName || ownName !== String(name || '').trim()) throw new Error('当前登录角色变化，请重新操作');
        const cfg = assignmentConfig() || { guild: 'KUNPO' };
        if (String(cfg.guild).toUpperCase() !== 'KUNPO') throw new Error('本人上传仅允许当前KUNPO共享空间');
        return {
            client: guildCloudClient(cfg),
            identity: { action: 'member-upload', server: plannerServer(), characterId: Number(id), name: ownName }
        };
    }
    // 设置页可预览首个匹配项，手动和自动上传均只自动采用唯一匹配项。
    function guildTrialMatches(rows) {
        return rows.filter(({row}) => /试炼|公会|工会/.test(row.name || ''));
    }
    const guildTrialEditors = new WeakMap();
    let guildTrialManualRevision = 0;
    function guildTrialReminder(reason) {
        const owner = thursdayAutoKey();
        if (!owner) return '';
        const key = owner + '::trial-choice';
        try {
            if (reason === undefined) return localStorage.getItem(key) || '';
            if (reason) localStorage.setItem(key, reason);
            else localStorage.removeItem(key);
        } catch (_) { /* 存储不可用时，仍可显示当前会话的提示 */ }
        return reason || '';
    }
    function guildTrialDraftId(local, name, rows) {
        if (!local._localEdited) return;
        const base = local._profBase?.[name];
        const id = guildProfValues(local, name).trialLoadoutId;
        if (!base || base.trialLoadoutId === id || base._trialSource === 'suggested') return;
        // 旧版自动预选也会写草稿。来源不明且可能为预选时，重新核对云端及匹配数量。
        if (!base._trialSource && !base.trialLoadoutId && guildTrialMatches(rows)[0]?.id === id) return;
        return id;
    }
    async function guildAutoTrialChoice(me) {
        const name = me.name.trim();
        const uploading = guildProfUploads.get(me.id);
        if (uploading) {
            try { await uploading; } catch (_) { /* 继续使用本地草稿 */ }
        }
        guildCloudAssertCurrent(me.id);
        let rows = trialCombatLoadouts(me.id).rows;
        let local = readLocalProfs();
        let chosen = guildTrialDraftId(local, name, rows);
        if (chosen === undefined && rows.length) {
            // 不能因新设备没有本地设置，直接用默认匹配覆盖云端指定的配装。
            let remote;
            try { remote = (await guildPluginCachedRead('plugin-profs', true))?.profs; }
            catch (_) { /* 不把读取失败当作未设置 */ }
            guildCloudAssertCurrent(me.id);
            rows = trialCombatLoadouts(me.id).rows;
            local = readLocalProfs();
            chosen = guildTrialDraftId(local, name, rows);
            if (chosen === undefined) {
                if (!remote) return {reason:'未能核实云端试炼配装'};
                // 缺字段的旧记录可以沿用已确认的本地 ID；云端显式的 0 表示已取消。
                const confirmed = local._localEdited ? local._profBase?.[name]?.trialLoadoutId : local.trialLoadoutId[name];
                const remoteId = remote.trialLoadoutId?.[name];
                if (Number.isSafeInteger(remoteId) && remoteId >= 0) chosen = remoteId;
                else if (Number.isSafeInteger(confirmed) && confirmed > 0) chosen = confirmed;
            }
        }
        const localId = guildProfValues(local, name).trialLoadoutId;
        if (chosen === 0) return {id:0, localId};
        if (chosen) {
            if (!rows.some(entry => entry.id === chosen)) return {reason:'已指定的试炼配装不可用'};
            return {id:chosen, localId};
        }
        const matches = guildTrialMatches(rows);
        if (matches.length !== 1) return {matchOnly:matches.length > 1, reason:matches.length ? '匹配到 ' + matches.length + ' 套试炼配装' : '未找到匹配的试炼配装'};
        return {id:matches[0].id, localId};
    }
    function guildForgetProfCache(key) {
        if (!key) return;
        guildPluginFlights.delete(key);
        guildPluginMemory.delete(key);
        try { localStorage.removeItem(key); } catch (_) {}
    }
    function guildFinishAutoTrial(me, choice, result) {
        const name = me.name.trim();
        const accepted = choice.id != null && result?.accepted?.professions?.includes('trialLoadoutId');
        if (accepted) guildForgetProfCache(choice.cacheKey);
        if (String(state.character?.id) !== String(me.id) || currentCharacterName() !== name ||
            guildProfUploads.has(me.id) || choice.revision !== guildTrialManualRevision) return;
        if (!accepted) {
            const reason = choice.reason || '云端未确认试炼配装';
            guildTrialReminder(reason);
            if (choice.id == null) {
                try { showTrialChoicePrompt(reason, choice.matchOnly); }
                catch (error) {
                    // 弹窗失败也不能让已成功的资料上传重试。
                    state.trialChoicePrompt?.dismiss();
                    console.warn('试炼配装选择框打开失败', error);
                }
            } else showAssignmentToast(reason, 8000);
            return;
        }
        guildAcceptTrialChoice(name, choice);
        state.trialChoicePrompt?.dismiss();
    }
    function guildAcceptTrialChoice(name, choice) {
        guildTrialReminder('');
        // 只推进配装 ID 的基准，保留正在编辑的职业、出战职业及请求期间的新选择。
        const editor = guildTrialEditors.get(document.getElementById('kunpo-prof-modal'));
        if (editor && editor(choice)) return;
        const saved = readLocalProfs();
        const current = guildProfValues(saved, name);
        if (current.trialLoadoutId === choice.localId) saved.trialLoadoutId[name] = choice.id;
        const base = saved._profBase[name] || (saved._localEdited ? {list:null, selected:null} : current);
        guildProfDraft(saved, name, {...base, trialLoadoutId:choice.id});
    }

    // 试炼设置只提交发生改变的职业字段和试炼配装 ID，不影响周四自动上传。
    async function guildUploadProfessions(id, name, professions) {
        const { client, identity } = guildMemberUploadTarget(id, name);
        let cacheKey;
        try { cacheKey = guildPluginCacheKey('plugin-profs'); } catch (_) {}
        const result = await client.call({ ...identity, observedAt: Date.now(), patch: { professions } });
        if ((result?.accepted || 'trialLoadoutId' in professions) && Object.keys(professions).some(k => !result?.accepted?.professions?.includes(k))) {
            throw new Error('云端未确认全部修改，请检查云函数版本');
        }
        guildForgetProfCache(cacheKey);
        if ('trialLoadoutId' in professions) guildTrialManualRevision++;
        invalidateCloudRecordCache();
    }
    // 生活试炼按配装 ID 合并多个技能。同一套可有多个工具，保留主手/双手的原槽位。
    function trialLifeFromPlanner(ref, snapshot) {
      const rows = snapshot?.labyrinth?.skillingLoadouts;
      if (!rows || !Number.isSafeInteger(ref?.loadoutId) || ref.loadoutId < 1 ||
          !Array.isArray(ref.skills) || !ref.skills.length || ref.skills.length > 10 ||
          new Set(ref.skills).size !== ref.skills.length || typeof ref.actionTypeHrid !== 'string') return null;
      const wearableItemMap = {}, usedBy = [];
      let name;
      for (const skill of ref.skills) {
        if (typeof skill !== 'string' || !/^[a-z]+$/.test(skill) || !Object.prototype.hasOwnProperty.call(rows, skill)) return null;
        const row = rows[skill];
        if (row?.loadoutId !== ref.loadoutId || typeof row.name !== 'string' || !row.equipment ||
            (name !== undefined && name !== row.name)) return null;
        name = row.name;
        const settingSuffix = skill[0].toUpperCase() + skill.slice(1);
        usedBy.push({ settingKey: 'labyrinthLoadout' + settingSuffix, settingSuffix });
        for (const [slot, item] of Object.entries(row.equipment)) {
          const key = '/item_locations/' + (slot === 'weapon' ? (ref.twoHand ? 'two_hand' : 'main_hand') : slot);
          const prior = wearableItemMap[key];
          if (!item || (prior && (prior.itemHrid !== item.itemHrid || prior.enhancementLevel !== item.enhancementLevel))) return null;
          wearableItemMap[key] = { itemHrid: item.itemHrid, enhancementLevel: item.enhancementLevel };
        }
      }
      return { loadoutId: ref.loadoutId, loadout: { id: ref.loadoutId, name, actionTypeHrid: ref.actionTypeHrid, wearableItemMap }, usedBy };
    }

    // 只替换能无损还原的行。精确强化、缺失工具、额外属性等差异保留原行。
    function guildCompactLifeLoadouts(original, snapshot) {
      if (!Array.isArray(original) || !original.length || !snapshot?.labyrinth?.skillingLoadouts) return original;
      const same = (a, b) => a === b || (a && b && typeof a === 'object' && typeof b === 'object'
        && Array.isArray(a) === Array.isArray(b) && Object.keys(a).length === Object.keys(b).length
        && Object.keys(a).every(key => Object.prototype.hasOwnProperty.call(b, key) && same(a[key], b[key])));
      let changed = false;
      const entries = original.map(entry => {
        if (!entry?.loadout?.wearableItemMap || !Array.isArray(entry.usedBy)) return entry;
        const ref = { loadoutId: entry.loadoutId, skills: entry.usedBy.map(u => String(u?.settingSuffix || '').toLowerCase()),
          actionTypeHrid: entry.loadout.actionTypeHrid };
        if (entry.loadout.wearableItemMap['/item_locations/two_hand']) ref.twoHand = true;
        if (!same(entry, trialLifeFromPlanner(ref, snapshot))) return entry;
        changed = true;
        return ref;
      });
      return changed ? { source: 'planner-life-v1', entries } : original;
    }
    async function guildV2Upload(profile, options = {}) {
        const me = { ...state.character };
        const { client, identity } = guildMemberUploadTarget(me.id, me.name);
        const member = profileToMember(profile); if (!member) throw new Error('本人资料未就绪');
        const { name, ...personal } = member, patch = { profile: personal };
        if (String(name).trim() !== identity.name) throw new Error('配装与当前角色不匹配，请刷新后重试');
        personal.pluginVersion = SCRIPT_VERSION;
        // 两个入口共用配装选择流程。手动上传不写入周四任务的完成标记。
        if (!options.automatic) setStatus('正在核对试炼配装…', 'idle');
        const trial = await guildAutoTrialChoice(me);
        guildCloudAssertCurrent(me.id);
        trial.revision = guildTrialManualRevision;
        try { trial.cacheKey = guildPluginCacheKey('plugin-profs'); } catch (_) {}
        let snapshot = null, warning = '';
        try { snapshot = await buildPlannerSnapshot(trial.id); }
        catch (error) { warning = error.message || '仓库尚未就绪'; }
        guildCloudAssertCurrent(me.id);
        if (String(state.character?.name || '').trim() !== identity.name ||
            (snapshot && (snapshot.characterId !== identity.characterId || snapshot.server !== identity.server))) {
            throw new Error('当前登录角色变化，请重新操作');
        }
        const originalLoadouts = personal.loadouts;
        if (snapshot) {
            patch.planner = snapshot;
            if (originalLoadouts?.length) personal.loadouts = guildCompactLifeLoadouts(originalLoadouts, snapshot);
        }
        if (trial.id != null && trial.revision === guildTrialManualRevision && !guildProfUploads.has(me.id)) {
            patch.professions = {trialLoadoutId:trial.id};
        }
        const body = { ...identity, observedAt: snapshot?.observedAt || Date.now(), patch, plannerConsent: !!snapshot };
        setStatus('正在上传本人资料…', 'idle');
        let result;
        for (;;) {
            if (options.ownerTest && !canUseOwnerTests()) throw new Error('当前角色已无会长权限');
            try { result = await client.call(body); break; }
            catch (error) {
                if (patch.professions && error.status === 400 && /Invalid personal professions|个人职业数据格式不正确/.test(error.message)) {
                    // 旧云函数尚未支持配装 ID 时，保留资料和仓库的原有上传。
                    delete patch.professions;
                    trial.reason = '云端暂不支持试炼配装 ID';
                } else if (snapshot && error.status === 400 && personal.loadouts !== originalLoadouts) {
                    // 旧云函数只接受数组，先恢复完整配装并保留仓库重试。
                    personal.loadouts = originalLoadouts;
                } else if (snapshot && [400, 413].includes(error.status)) {
                    if (personal.loadouts !== originalLoadouts) personal.loadouts = originalLoadouts;
                    warning = error.message; snapshot = null; delete patch.planner; body.plannerConsent = false;
                } else throw error;
                guildCloudAssertCurrent(me.id);
            }
        }
        invalidateCloudRecordCache(); if (typeof resetAuraServerCache === 'function') resetAuraServerCache();
        recordSuccessfulUpload(identity.name);
        if (patch.professions || trial.reason) guildFinishAutoTrial(me, trial, result);
        updateIntroLine();
        const synced = patch.professions && result?.accepted?.professions?.includes('trialLoadoutId');
        const text = (warning ? '本人资料已上传，仓库未同步，' + warning : snapshot ? '本人资料与仓库快照均已上传' : '本人资料已上传，已由云函数合并')
            + (synced ? (trial.id === 0 ? '，已取消指定试炼配装' : '，试炼配装 ID 已同步') : '');
        setStatus(text, warning ? 'error' : 'good');
        if ((!options.automatic || options.ownerTest) && String(state.character?.id) === String(me.id) && !guildTrialReminder() && !state.trialChoicePrompt) {
            showAssignmentToast(text, warning ? 8000 : 3500);
        }
    }
    function guildCloudCanManageRoster() {
        const info = guildRoleInfo(), gs = getGameState();
        const staff = info?.isOwner || String(info?.role || '').toLowerCase() === 'general';
        if (!info?.known || !staff || !isKunpoMember() || String(gs?.character?.id) !== String(state.character?.id)) return false;
        const row = myGuildCharacterRow(gs);
        return !!row && String(row.status || '').toLowerCase() === 'joined';
    }
    function guildCloudCollectRoster(gs = getGameState()) {
        if (!guildCloudCanManageRoster()) throw new Error('仅当前已验证的KUNPO会长或将军可以上传成员名单');
        const names = new Map();
        for (const [key, value] of containerEntries(gs.guildSharableCharacterDict || gs.guildSharableCharacterMap)) {
            const name = String(value?.name ?? value?.characterName ?? '').trim(); if (name) names.set(String(key), name);
        }
        const members = [], seen = new Set();
        // Match the game's getSortedMembers(): permission tier descending, joinTime ascending.
        const ranks = { owner: 4, leader: 4, general: 3, officer: 2, member: 1 };
        const details = gs.guildCharacterRoleDetailDict || gs.guildCharacterRoleDetailMap;
        const rank = row => {
            const tier = (details instanceof Map ? details.get(row?.role) : details?.[row?.role])?.permissionTier;
            return tier != null && Number.isFinite(Number(tier)) ? Number(tier) : ranks[String(row?.role || '').toLowerCase()] || 0;
        };
        const joined = row => { const value = Date.parse(row?.joinTime); return Number.isFinite(value) ? value : Infinity; };
        const entries = containerEntries(gs.guildCharacterDict || gs.guildCharacterMap).sort((a, b) => rank(b[1]) - rank(a[1]) || (joined(a[1]) > joined(b[1]) ? 1 : joined(a[1]) < joined(b[1]) ? -1 : 0));
        for (const [key, row] of entries) {
            // Official game enum: joined / invited / removed. Never admit invitees as members.
            if (!row || String(row.status || '').toLowerCase() !== 'joined') continue;
            const id = Number(row.characterID ?? row.characterId ?? key), name = names.get(String(id));
            if (!Number.isSafeInteger(id) || id <= 0 || !name || seen.has(id)) throw new Error('公会成员ID或名字尚未完整加载，请打开公会成员页后重试');
            seen.add(id); members.push({ characterId: id, name,role:String(row.role || 'member').toLowerCase() });
        }
        if (!members.length || !seen.has(Number(state.character.id))) throw new Error('名单尚未完整读取，未找到当前角色');
        // When the full visible table is present, its row order is authoritative for the preview.
        const tables = typeof document.querySelectorAll === 'function' ? document.querySelectorAll('table[class*="membersTable"]') : [];
        for (const table of tables) {
            if (table.getClientRects && !table.getClientRects().length) continue;
            const visible = new Map();
            for (const node of table.querySelectorAll('[data-name]')) { const name = String(node.getAttribute('data-name') || '').trim(); if (name && !visible.has(name)) visible.set(name, visible.size); }
            if (members.every(member => visible.has(member.name))) { members.sort((a, b) => visible.get(a.name) - visible.get(b.name)); break; }
        }
        return members;
    }
    function guildCloudSyncRosterButton() {
        const visible = guildCloudCanManageRoster();
        if (state.rosterBtn) state.rosterBtn.style.display = visible ? '' : 'none';
        if (!visible) document.getElementById('kunpo-roster-modal')?.remove();
    }
    function guildCloudOpenRosterModal() {
        let preview; try { preview = guildCloudCollectRoster(); } catch (error) { alert(error.message); return; }
        document.getElementById('kunpo-roster-modal')?.remove();
        const overlay = document.createElement('div'); overlay.id = 'kunpo-roster-modal';
        overlay.style.cssText = 'position:fixed;inset:0;background:#0009;z-index:2147483647;display:flex;align-items:center;justify-content:center;padding:16px';
        const panel = document.createElement('div'); panel.style.cssText = 'width:520px;max-width:100%;max-height:90vh;overflow:auto;box-sizing:border-box;padding:20px;background:#18263d;color:#dce6f5;border:1px solid #667e9c;border-radius:10px;font:14px/1.7 system-ui';
        const title = document.createElement('strong'); title.textContent = '上传公会成员名单 · ' + preview.length + ' 人';
        const note = document.createElement('p'); note.textContent = '仅提取已加入公会的成员，完全覆盖当前名单。离会成员的个人资料、职业和仓库记录将删除，新成员可上传。保留现有成员展示序号。管理员口令仅用于此次操作，不保存在插件本地。';
        const list = document.createElement('textarea'); list.readOnly = true; list.rows = 9; list.value = preview.map(row => row.name + ' · ID ' + row.characterId).join('\n'); list.style.cssText = 'box-sizing:border-box;width:100%;background:#101b2e;color:inherit';
        const label = document.createElement('label'); label.textContent = '管理员口令（MWI_V2_ADMIN_TOKEN）';
        const secret = document.createElement('input'); secret.type = 'password'; secret.autocomplete = 'off'; secret.style.cssText = 'box-sizing:border-box;width:100%;padding:7px;background:#101b2e;color:inherit';
        const status = document.createElement('p'), upload = document.createElement('button'), close = document.createElement('button'); upload.textContent = '上传当前完整名单'; close.textContent = '关闭';
        close.onclick = () => { secret.value = ''; overlay.remove(); };
        upload.onclick = async () => {
            const ownerId = state.character?.id, cfg = assignmentConfig();
            if (!secret.value.trim()) { status.textContent = '请填写管理员口令'; return; }
            upload.disabled = true;
            try {
                guildCloudAssertCurrent(ownerId); const current = guildCloudCollectRoster();
                if (!cfg?.binId || !cfg.password) throw new Error('请先在设置中填写带bin和pwd的共享空间地址');
                status.textContent = '正在核对并同步名单、初始化共享数据…';
                const result = await guildCloudClient(cfg).call({ action: 'roster-sync', server: plannerServer(), leaderId: Number(ownerId), members: current, bin: cfg.binId, password: cfg.password }, { Authorization: 'Bearer ' + secret.value.trim() });
                secret.value = ''; guildCloudAssertCurrent(ownerId); invalidateCloudRecordCache();
                status.textContent = '名单已同步：' + result.count + ' 人；已删除离会成员的' + (result.deletedObjects || 0) + '条云端个人记录。未加入或已离会角色不能上传。';
            } catch (error) { status.textContent = feedbackZh(error.message || '名单上传失败'); }
            finally { upload.disabled = false; }
        };
        panel.append(title, note, list, label, secret, status, upload, close); overlay.appendChild(panel); document.body.appendChild(overlay);
    }

    // END PERSONAL V2 CLIENT
    guildPluginRegisterCacheMenu();

async function uploadLoadoutsToServer() {
        refreshLoadoutStatus();
        const members = buildMembersPayloadForBridge();
        if (!members?.[0]) { setStatus('尚未读取人物', 'error'); alert('请等待当前登录角色资料加载后再上传'); return; }
        try { await guildV2Upload(members[0]); }
        catch (error) { setStatus(error.message || '本人资料上传失败', 'error'); alert(error.message || '本人资料上传失败'); }
    }















    // ═══════════════════════════════════════════════════════════════════════
    // 职业变更需手动提交。手动和自动上传配装均同步试炼配装 ID。
    // ═══════════════════════════════════════════════════════════════════════
    const K_PROFS_CACHE = 'kunpo_profs_cache';
    function normalizeProfs(raw) {
        const p = (raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : {};
        return {
            _ts: Number(p._ts) || 0,
            _editedByName: p._editedByName || {},
            _localEdited: guildPluginProfsEdited(p),
            list: Array.isArray(p.list) ? p.list.filter(s => typeof s === 'string') : [],
            byName: { ...p.byName },
            sel: { ...p.sel },
            trialLoadoutId: { ...p.trialLoadoutId },
            _profBase: { ...p._profBase },
        };
    }
    function readLocalProfs() {
        try { return normalizeProfs(JSON.parse(localStorage.getItem(K_PROFS_CACHE) || 'null')); }
        catch (_) { return normalizeProfs(null); }
    }
    function saveLocalProfs(p) {
        return guildPluginSaveLocalProfs(p);
    }
    // 云端读取不得覆盖当前角色尚未上传的编辑。
    function hydrateLocalProfsFromRecord(record) {
        try {
            const raw = record && record.profs;
            if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return;
            if (!readLocalProfs()._localEdited) saveLocalProfs(normalizeProfs(raw));
        } catch (_) { /* 补水失败不影响主流程 */ }
    }
    function setTrialSettingsBusy(busy) {
        for (const button of document.querySelectorAll('button[data-kunpo-trial-settings]')) {
            button.disabled = busy;
            button.setAttribute('aria-busy', String(busy));
            button.textContent = busy ? '读取中…' : '试炼设置';
            button.style.cursor = busy ? 'wait' : 'pointer';
            button.style.opacity = busy ? '0.65' : '';
        }
    }

    async function openProfManager() {
        // 主面板和上传确认框共用一次打开流程，锁定范围包括等上次上传、读取和渲染。
        if (state.profOpening || document.getElementById('kunpo-prof-modal')) return;
        const me = currentCharacterName();
        const ownerId = state.character?.id;
        if (!me || !ownerId) { showAssignmentToast('尚未读取到角色，请稍后再试'); return; }
        const view = createTrialSettingsView(me);
        const {overlay, box} = view;
        const message = document.createElement('div');
        message.setAttribute('role', 'status');
        message.style.cssText = 'padding:8px 0;color:#c8dbff;overflow-wrap:anywhere';
        const progress = document.createElement('progress');
        progress.style.cssText = 'display:block;width:100%;height:8px;margin:4px 0 8px;accent-color:#50a4ff';
        progress.setAttribute('aria-label', '正在读取试炼设置');
        box.append(message, progress);
        const request = {
            overlay,
            sameOwner: () => state.character?.id === ownerId && currentCharacterName() === me,
            cancel() {
                if (state.profOpening !== request) return;
                overlay.remove();
                unlock();
                setStatus('已关闭试炼设置', 'idle');
            }
        };
        function unlock() {
            if (state.profOpening !== request) return;
            state.profOpening = null;
            setTrialSettingsBusy(false);
        }
        function active() {
            return state.profOpening === request && request.sameOwner() && overlay.isConnected;
        }
        function report(text) {
            message.textContent = text;
            setStatus(text, 'busy');
        }
        state.profOpening = request;
        try {
            setTrialSettingsBusy(true);
            box.setAttribute('aria-busy', 'true');
            document.body.appendChild(overlay);
            if (guildProfUploads.has(ownerId)) {
                report('正在等待上次修改上传完成…');
                try { await guildProfUploads.get(ownerId); } catch (_) { /* 保留本地草稿 */ }
                if (!active()) return;
            }
            let profs = readLocalProfs();
            if (!profs._localEdited || !Array.isArray(profs.byName[me])) {
                const cfg = assignmentConfig();
                if (!cfg) throw new Error('请先在「⚙ 设置」中填写含 bin 与 pwd 的共享空间地址。');
                report('正在读取云端试炼设置…');
                const remote = await cloudFetchRecord(cfg, { skipProfsHydrate: true });
                if (!active()) return;
                guildCloudAssertCurrent(ownerId);
                const local = readLocalProfs();
                profs = local._localEdited ? local : normalizeProfs(remote && remote.profs);
                if (!local._localEdited) saveLocalProfs(profs);
            }
            message.remove();
            progress.remove();
            showProfManagerModal(me, profs, view);
            setStatus('试炼设置已打开', 'good');
        } catch (error) {
            if (!active()) return;
            overlay.remove();
            setStatus('试炼设置读取失败，请重试', 'error');
            alert('试炼设置打开失败，' + feedbackZh(error?.message || error));
        } finally {
            if (state.profOpening === request) {
                box.removeAttribute('aria-busy');
                if (!request.sameOwner()) request.cancel();
                else unlock();
            }
        }
    }

    // 试炼配装与柆雨快照使用相同的游戏配装 ID。预览只读实时游戏状态。
    function trialCombatLoadouts(ownerId, gs = getGameState(), allowUniversal = false) {
        if (!gs || String(gs.character?.id) !== String(ownerId)) return { gs: null, rows: [] };
        const source = plannerMap(gs, 'characterLoadoutDict', 'characterLoadoutMap');
        const unique = new Map();
        for (const {key, row} of plannerRows(source)) {
            if (row?.actionTypeHrid !== '/action_types/combat' && !(allowUniversal && row?.actionTypeHrid === '')) continue;
            const characterId = row.characterId ?? row.characterID;
            if (characterId != null && String(characterId) !== String(ownerId)) continue;
            const id = plannerInteger(row.id ?? (Array.isArray(source) ? null : key), 1);
            if (id && !unique.has(id)) unique.set(id, {id, row});
        }
        return {gs, rows:[...unique.values()].sort((a,b)=>(a.row.sortIndex || 0)-(b.row.sortIndex || 0) || a.id-b.id)};
    }

    // 两个选择器共用配装名称与 ID；同名配装补充编号。
    function fillTrialLoadoutOptions(picker, rows, trialId, allowClear = true) {
        picker.textContent = '';
        function option(id, text, disabled = false) {
            const opt = document.createElement('option');
            opt.value = String(id);
            opt.textContent = text;
            opt.disabled = disabled;
            picker.appendChild(opt);
        }
        option(0, '未指定', !allowClear);
        const names = rows.map(({row}) => String(row.name || '').trim());
        rows.forEach(({id}, i) => {
            const name = names[i];
            option(id, !name ? '配装 #' + id : names.indexOf(name) === names.lastIndexOf(name) ? name : name + ' · #' + id);
        });
        if (trialId && !rows.some(entry => entry.id === trialId)) option(trialId, '不可用的配装 #' + trialId, true);
        picker.value = String(trialId);
        picker.disabled = !rows.length && !trialId;
    }

    // 主上传已完成，不等待用户选择，也不在这里重新上传人物资料或仓库。
    function showTrialChoicePrompt(reason, matchOnly = false) {
        const ownerId = state.character?.id, name = currentCharacterName(), server = plannerServer();
        if (!ownerId || !name || !document.body) return;
        const previous = state.trialChoicePrompt;
        if (previous?.sameOwner()) { previous.focus(); return; }
        previous?.dismiss();
        const sameOwner = () => state.character?.id === ownerId && currentCharacterName() === name && plannerServer() === server;
        const dialog = document.createElement('dialog');
        dialog.id = 'kunpo-trial-choice-modal';
        dialog.setAttribute('aria-labelledby', 'kunpo-trial-choice-title');
        dialog.setAttribute('aria-describedby', 'kunpo-trial-choice-reason');
        dialog.style.cssText = 'position:fixed;inset:0;margin:auto;width:min(350px,94vw);max-height:92dvh;overflow:auto;box-sizing:border-box;'
            + 'padding:16px;border-radius:12px;border:1px solid #6f9bd8;background:linear-gradient(145deg,#152447,#1d3566);'
            + 'color:#eef3ff;box-shadow:0 10px 28px rgba(3,10,26,.55);font:13px/1.5 system-ui,sans-serif;text-align:left';
        function add(tag, text, css) {
            const el = document.createElement(tag);
            el.textContent = text;
            el.style.cssText = css;
            dialog.appendChild(el);
            return el;
        }
        add('style', '#kunpo-trial-choice-modal::backdrop{background:rgba(0,0,0,.58)}', '');
        const title = add('label', '试炼配装 · ' + name, 'display:block;font-size:15px;font-weight:700;margin-right:26px;overflow-wrap:anywhere');
        title.id = 'kunpo-trial-choice-title';
        title.htmlFor = 'kunpo-trial-choice-select';
        const close = add('button', '×', 'position:absolute;right:10px;top:10px;width:25px;height:25px;padding:0;border:0;border-radius:6px;background:#344879;color:white;cursor:pointer;font:700 16px/1 system-ui');
        close.type = 'button';
        close.title = '稍后选择';
        close.setAttribute('aria-label', close.title);
        const info = add('div', '', 'color:#ffd879;margin:10px 0 6px;font-size:12px');
        info.id = 'kunpo-trial-choice-reason';
        const picker = add('select', '', 'box-sizing:border-box;width:100%;height:auto;padding:7px 8px;border:1px solid #7398cf;border-radius:6px;background:#0e1830;color:#eef3ff;font:13px/1.5 system-ui;cursor:pointer');
        picker.id = title.htmlFor;
        const status = add('div', '', 'color:#b7c9eb;margin-top:9px;font-size:12px;overflow-wrap:anywhere');
        status.setAttribute('role', 'status');
        const retry = add('button', '', 'display:none;margin-top:10px;border:0;border-radius:6px;background:#167be6;color:#fff;padding:6px 12px;font:600 12px/1.5 system-ui;cursor:pointer');
        retry.type = 'button';
        let busy = false;
        function dismiss() {
            if (state.trialChoicePrompt !== prompt) return;
            state.trialChoicePrompt = null;
            if (dialog.open) dialog.close();
            dialog.remove();
            updateIntroLine();
        }
        const prompt = {sameOwner, dismiss, focus:() => (picker.disabled ? retry : picker).focus()};
        function candidates() {
            const rows = trialCombatLoadouts(ownerId).rows;
            const matches = guildTrialMatches(rows);
            // 弹出时匹配多套，就只允许在匹配项中选择；提交前按实时配装再次检查。
            if (matches.length > 1) matchOnly = true;
            return matchOnly ? matches : rows;
        }
        function reload() {
            if (!sameOwner()) { dismiss(); return; }
            const rows = candidates();
            fillTrialLoadoutOptions(picker, rows, 0, false);
            info.textContent = !rows.length ? '暂无可选的试炼配装。' : matchOnly ? '匹配到 ' + rows.length + ' 套试炼配装，请选择一套。' : reason + '。';
            status.style.color = '#b7c9eb';
            status.textContent = rows.length ? '角色资料已上传。选中后立即单独上传配装 ID。'
                : '角色资料已上传。请先在游戏中保存' + (matchOnly ? '名称含「试炼」「公会」或「工会」的' : '') + '战斗配装。';
            retry.textContent = '刷新配装';
            retry.style.display = rows.length ? 'none' : '';
        }
        async function submit() {
            if (busy || !picker.value || picker.value === '0') return;
            if (!sameOwner()) { dismiss(); return; }
            const id = Number(picker.value);
            if (!candidates().some(entry => entry.id === id)) {
                reload();
                info.textContent = '配装列表已变化，请重新选择。';
                return;
            }
            busy = true;
            picker.disabled = close.disabled = true;
            retry.style.display = 'none';
            status.style.color = '#b7c9eb';
            status.textContent = '正在上传试炼配装…';
            let localId;
            try {
                if (guildProfUploads.has(ownerId)) throw new Error('还有其他修改正在上传，请稍后重试');
                localId = guildProfValues(readLocalProfs(), name).trialLoadoutId;
                const pending = guildUploadProfessions(ownerId, name, {trialLoadoutId:id});
                guildProfUploads.set(ownerId, pending);
                try { await pending; }
                finally { if (guildProfUploads.get(ownerId) === pending) guildProfUploads.delete(ownerId); }
            } catch (error) {
                if (!sameOwner()) { dismiss(); return; }
                status.style.color = '#ffaaaa';
                status.textContent = '配装上传失败，' + feedbackZh(error?.message || error);
                retry.textContent = '重试上传';
                retry.style.display = '';
                return;
            } finally {
                busy = false;
                picker.disabled = close.disabled = false;
            }
            if (!sameOwner()) { dismiss(); return; }
            guildAcceptTrialChoice(name, {id, localId});
            dismiss();
            showAssignmentToast('试炼配装已上传', 3500);
        }
        picker.addEventListener('change', submit);
        retry.addEventListener('click', () => { if (picker.disabled) reload(); else void submit(); });
        close.addEventListener('click', () => { if (!busy) dismiss(); });
        dialog.addEventListener('cancel', event => { event.preventDefault(); if (!busy) dismiss(); });
        state.trialChoicePrompt = prompt;
        document.body.appendChild(dialog);
        reload();
        dialog.showModal();
        updateIntroLine();
        prompt.focus();
    }

    function trialLoadoutDetails(gs, row) {
        const items = plannerReference(gs,'itemDetailMap');
        const gear = Object.create(null);
        for (const {key,row:raw} of plannerRows(row.wearableMap || row.wearableItemMap || row.equipment)) {
            const ref = parseWearableRef(raw);
            if (!ref || !/^\/items\/[a-z0-9_]+$/.test(ref.itemHrid)) continue;
            const slot = key.split('/').pop();
            const missingKey = slot === 'two_hand' ? '/item_locations/main_hand' : key;
            const missing = row.missingItemLocationHridSet;
            const detail = plannerLookup(items,ref.itemHrid);
            gear[slot === 'two_hand' || slot === 'weapon' ? 'main_hand' : slot] = {
                hrid:ref.itemHrid, level:detail?.equipmentDetail?.levelRequirements?.[0]?.level,
                plus:row.useExactEnhancement ? ref.enhancementLevel : 0, detail,
                missing:!!(missing?.[missingKey] || missing?.[key] || missing?.has?.(missingKey) || missing?.has?.(key))
            };
        }
        const levels = new Map();
        for (const {key,row:a} of plannerRows(plannerMap(gs,'characterAbilityMap','characterAbilityDict') || state.abilities)) {
            if (a) levels.set(a.abilityHrid || key, plannerInteger(a.level ?? a, 0));
        }
        const slots = Array(5).fill(null);
        const map = row.abilityMap || row.abilities;
        for (const {key,row:a} of plannerRows(map)) {
            const hrid = typeof a === 'string' ? a : a?.abilityHrid;
            const i = Number(a?.slotNumber ?? (Array.isArray(map) && map.length <= 5 ? Number(key)+1 : key))-1;
            if (/^\/abilities\/[a-z0-9_]+$/.test(hrid || '') && Number.isInteger(i) && i>=0 && i<5) {
                slots[i] = {hrid, level:levels.get(hrid) ?? plannerInteger(a?.level)};
            }
        }
        const runes = gear.belt ? battleStones(gs, row, row, battleLabels(), gear.belt) : [];
        const runeIcons = runes.length ? plannerReference(gs, 'talismanIconDetailMap') : null;
        const pouch = gear.pouch?.detail?.equipmentDetail?.combatStats;
        function consumables(type, map, missing, extra) {
            const rows = new Map(plannerRows(map).map(({key,row}) => [Number(key),row]));
            return Array.from({length:3}, (_,i) => {
                const raw = rows.get(i);
                const id = typeof raw === 'string' ? raw : raw?.itemHrid;
                const hrid = /^\/items\/[a-z0-9_]+$/.test(id || '') ? id : '';
                return {type, hrid, locked:i > (extra || 0), missing:!!(missing?.[i] || missing?.has?.(i))};
            });
        }
        const supplies = [
            ...consumables('食物', row.foodItemHrids || row.foodMap, row.missingFoodIndexSet, pouch?.foodSlots),
            ...consumables('饮料', row.drinkItemHrids || row.drinkMap, row.missingDrinkIndexSet, pouch?.drinkSlots)
        ];
        return {gear, slots, runes, runeIcons, supplies};
    }

    function trialProfessionSuggestion(data, mine, catalog) {
        const weapon = data.gear.main_hand, id = weapon?.hrid || '';
        const equipment = weapon?.detail?.equipmentDetail, stats = equipment?.combatStats || {};
        const style = (stats.combatStyleHrids?.[0] || stats.combatStyleHrid || '').split('/').pop();
        const aid = data.slots.some(a=>/\/(quick_aid|rejuvenate)$/.test(a?.hrid || ''));
        let suffix = [], reason = '';
        if (stats.primaryTraining === '/skills/defense' || /_bulwark/.test(id)) {
            suffix=['盾','坦克']; reason='重盾';
        } else if (aid && (!id || style==='magic' || /staff|trident/.test(id))) {
            suffix=['奶','奶妈','治疗']; reason='团队治疗技能';
        } else if (style==='stab' || /spear|stabber/.test(id)) {
            suffix=['枪','枪手']; reason='刺击武器';
        } else if (style==='slash' || /sword|slasher/.test(id)) {
            suffix=['剑']; reason='斩击武器';
        } else if (style==='smash' || /bludgeon|flail|mace|smasher/.test(id)) {
            suffix=['锤']; reason='钝击武器';
        } else if (style==='ranged' || /bow|shooter/.test(id)) {
            const crossbow = id.includes('crossbow') || equipment?.type==='/equipment_types/main_hand';
            suffix=crossbow?['弩','弩手','远程']:['弓','弓手','弓箭手','远程']; reason=crossbow?'弩':'弓';
        } else if (stats.damageType==='/damage_types/water' || /frost_staff|water_staff|rippling_trident/.test(id)) {
            suffix=id.includes('trident')?['水叉','水法','冰法']:['水法','冰法','水叉']; reason='水系武器';
        } else if (stats.damageType==='/damage_types/fire' || /fire_staff|infernal_battlestaff|blazing_trident/.test(id)) {
            suffix=id.includes('trident')?['火叉','火法']:['火法','火叉']; reason='火系武器';
        } else if (stats.damageType==='/damage_types/nature' || /nature_staff|jackalope_staff|blooming_trident/.test(id)) {
            suffix=id.includes('trident')?['绿叉','自然','自然法','绿法','木法']:['自然','自然法','绿法','木法','绿叉']; reason='自然系武器';
        }
        if (!suffix.length) return {reason:'未识别到出战职业，请手动选择'};
        const tier = Number(weapon?.detail?.itemLevel) || 0;
        const suit = tier && ['body','legs'].every(k=>Number(data.gear[k]?.detail?.itemLevel)>=tier);
        // 优先个人职业，区分武器等级和穿戴要求。职业名称只用公会已有条目。
        const score = name=>{
            const lv=Number(name.match(/\d+/)?.[0]);
            return (mine.includes(name)?100:0)+(tier && lv===tier?20:!lv?10:0)
                +(!!suit===name.includes('套')?3:0)+(name.endsWith(suffix[0])?5:0)-(name.endsWith('远程')?40:0);
        };
        const options=[...new Set([...mine,...catalog])].filter(name=>suffix.some(tag=>name.endsWith(tag)));
        const best=options.sort((a,b)=>score(b)-score(a))[0];
        return {best, reason:best?reason:'推荐出战 '+suffix[0]+' · 职业目录无对应选项'};
    }

    // 懒加载本服 SVG，战斗技能用 abilities，符石中央的生活技能用 skills。
    const trialSpriteUrls = new Map();
    const trialXlink = 'http://www.w3.org/1999/xlink';
    let trialSpriteObserver = null, trialManifestRetryAt = 0;
    function bindTrialSprite(use, url) {
        const href = url + '#' + use.getAttribute('data-kunpo-icon');
        use.setAttribute('href', href);
        use.setAttributeNS(trialXlink, 'xlink:href', href);
        use.parentNode.querySelector('text')?.remove();
    }
    function registerTrialSprite(href) {
        if (typeof href !== 'string' || !href.includes('_sprite')) return;
        let url;
        try { url = new URL(href, document.baseURI); } catch { return; }
        if (url.origin !== location.origin) return;
        const type = url.pathname.match(/\/(items|abilities|misc|skills)_sprite(?:\.[\w-]+)?\.svg$/)?.[1];
        if (!type || trialSpriteUrls.has(type)) return;
        url.hash = '';
        trialSpriteUrls.set(type, url.href);
        // 只补齐 K 插件已渲染的图标，保留浮窗位置、缩放和翻页状态。
        for (const use of document.querySelectorAll('use[data-kunpo-sprite="' + type + '"]')) {
            bindTrialSprite(use, url.href);
        }
        if (trialSpriteUrls.size === 4) {
            trialSpriteObserver?.disconnect();
            trialSpriteObserver = null;
        }
    }
    function readTrialResources(entries) {
        for (const entry of entries) {
            if (entry.responseStatus >= 400) continue;
            registerTrialSprite(entry.name);
            if (trialSpriteUrls.size === 4) break;
        }
    }
    async function loadTrialManifest() {
        if (Date.now() < trialManifestRetryAt) return;
        // 同一页只读一次清单。网络异常时允许之后打开预览再试。
        trialManifestRetryAt = Infinity;
        if (typeof PerformanceObserver !== 'undefined' && !trialSpriteObserver) {
            try {
                trialSpriteObserver = new PerformanceObserver(list => readTrialResources(list.getEntries()));
                trialSpriteObserver.observe({entryTypes:['resource']});
            } catch { trialSpriteObserver = null; }
        }
        try {
            const response = await fetch('/asset-manifest.json', {mode:'same-origin', cache:'no-cache'});
            if (!response.ok) throw new Error('图标清单不可用');
            const manifest = await response.json();
            for (const path of Object.values(manifest.files)) registerTrialSprite(path);
        } catch {
            trialManifestRetryAt = Date.now() + 60000;
        }
    }
    function trialSprites() {
        if (trialSpriteUrls.size < 4) {
            for (const use of document.querySelectorAll('svg use:not([data-kunpo-sprite])')) {
                registerTrialSprite(use.getAttribute('href') || use.getAttributeNS(trialXlink, 'href') || use.getAttribute('xlink:href'));
                if (trialSpriteUrls.size === 4) break;
            }
            if (trialSpriteUrls.size < 4) readTrialResources(globalThis.performance?.getEntriesByType?.('resource') || []);
        }
        return (type, hrid) => {
            const slug = String(hrid || '').split('/').pop();
            const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
            const use = document.createElementNS(svg.namespaceURI, 'use');
            use.setAttribute('data-kunpo-sprite', type);
            use.setAttribute('data-kunpo-icon', slug);
            svg.appendChild(use);
            svg.setAttribute('aria-hidden','true');
            const url = trialSpriteUrls.get(type);
            if (url) bindTrialSprite(use, url);
            else {
                if (type === 'abilities') {
                    const text = document.createElementNS(svg.namespaceURI, 'text');
                    text.setAttribute('x','50%');
                    text.setAttribute('y','56%');
                    text.setAttribute('text-anchor','middle');
                    text.setAttribute('fill','currentColor');
                    text.setAttribute('font-size','9');
                    text.textContent = combatAbilityName(slug);
                    svg.appendChild(text);
                }
                void loadTrialManifest();
            }
            return svg;
        };
    }

    function trialPreview(panel, data) {
        panel.textContent='';
        panel.hidden=!data;
        if (!data) return;
        const sprite=trialSprites();
        function node(parent,cls,label) {
            const item=document.createElement('div');
            item.className=cls;
            if (label!=null) item.textContent=label;
            parent.appendChild(item);
            return item;
        }
        function group(label) {
            node(panel,'kt-heading',label);
            return node(panel,'kt-grid');
        }
        const signup = data.signup;
        const changes = signup?.changes || [];
        function mark(tile, group, slot) {
            if (changes.some(c => c.group === group && c.slot === slot)) tile.classList.add('kb-different');
        }
        if (signup) {
            const header = node(panel,'kb-signup');
            const selected = node(header,'kb-selected','已报名 · ' + signup.trial + (signup.name ? ' · ' + signup.name : ''));
            mark(selected,'trial',0);
            if (signup.notes.length) node(header,'kb-caption','待核对');
            else if (!changes.length) node(header,'kb-match','配装一致');
            for (const note of signup.notes) node(panel,'kb-caption',note);
        }
        const equip=group('装备');
        const positions=['back','head','trinket','','neck','main_hand','body','off_hand','','earrings',
            'hands','legs','pouch','','ring','','feet','belt','','charm'];
        positions.forEach((slot,i)=>{
            if(!slot)return;
            const item=data.gear[slot];
            const tile=node(equip,'kt-cell'+(item?.missing?' kt-missing':''));
            tile.style.gridArea=(Math.floor(i/5)+1)+' / '+(i%5+1);
            mark(tile,'gear',slot);
            if(!item)return;
            if (data.battle) {
                tile.setAttribute('aria-label', item.name + (item.missing ? '（缺少）' : ''));
                if (item.missing) node(tile,'kb-mark','缺');
            }
            tile.appendChild(sprite('items',item.hrid));
            if(item.level>0)node(tile,'kt-level',item.level);
            if(item.plus>0 || (slot==='belt' && item.plus===0))node(tile,'kt-plus','+'+item.plus);
        });
        if (data.warning) node(panel,'kb-warning',data.warning);
        if(data.runes.length) {
            const stones=group('符石');
            if (data.runes.length > 5) stones.style.gridTemplateColumns='repeat(6,minmax(0,1fr))';
            for (const [i,t] of data.runes.entries()) {
                const tile=node(stones,'kt-cell');
                mark(tile,'runes',i);
                if (!t || t.unreported || t.unchecked) {
                    node(tile,'kt-empty', !t ? '空槽' : t.unreported ? '未上报' : '待核对');
                    continue;
                }
                if (t.missing) {
                    tile.classList.add('kt-missing');
                    node(tile,'kt-missing-text','缺少符石');
                    continue;
                }
                tile.appendChild(sprite('misc','talisman_'+Math.max(1,Math.min(4,t.modifiers?.length || 1))));
                const center=node(tile,'kt-rune');
                const skill = plannerLookup(data.runeIcons, t.iconHrid)?.skillHrid;
                const fallback = String(t.iconHrid || '').split('/').pop();
                if (skill) center.appendChild(sprite('skills',skill));
                else if (!fallback || fallback === 'combat') center.appendChild(sprite('misc','combat'));
                else if (fallback === 'skilling') center.appendChild(sprite('misc','skills'));
                else center.appendChild(sprite('skills',fallback));
                if (t.groupNumber > 0) node(tile,'kt-group',t.groupNumber);
            }
        }
        for (const t of data.runes) {
            if (t?.text) node(panel, 'kt-stone-note' + (t.missing ? ' kt-missing-text' : ''), t.text);
        }
        const skills=group('技能');
        for(const [i,a] of data.slots.entries()) {
            const wrap=node(skills,'kt-skill');
            const cell=node(wrap,'kt-cell');
            mark(cell,'skills',i);
            if(!a)continue;
            cell.appendChild(sprite('abilities',a.hrid));
            if(a.level!=null) node(cell,'kt-skill-level','Lv.'+a.level);
            if (data.battle) {
                if (a.missing) cell.classList.add('kt-missing');
                const rule = node(wrap,'kb-rule');
                mark(rule,'rules',i);
                const title = document.createElement('b');
                title.textContent = combatAbilityName(a.hrid.split('/').pop());
                rule.appendChild(title);
                if (a.status) node(rule, a.missing ? 'kb-bad' : 'kb-caption', a.status);
                node(rule,'',a.text);
            } else node(wrap,'kt-gear').appendChild(sprite('misc','settings'));
        }
        if (data.battle) return;
        const supplies = group('消耗品');
        supplies.classList.add('kt-supplies');
        for (const item of data.supplies) {
            const wrap = node(supplies,'kt-supply');
            const cell = node(wrap,'kt-cell'+(item.missing?' kt-missing':''));
            if (item.hrid) {
                cell.appendChild(sprite('items',item.hrid));
                node(wrap,'kt-gear').appendChild(sprite('misc','settings'));
            } else {
                node(cell,'kt-empty',item.locked?'未解锁':item.type);
            }
        }
    }

    function trialGridStyle(scope) {
        return [
            '#kunpo-prof-modal .kt-heading{margin:12px 0 5px;font-weight:600}',
            '#kunpo-prof-modal .kt-heading:first-child{margin-top:0}',
            '#kunpo-prof-modal .kt-grid{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:4px}',
            '#kunpo-prof-modal .kt-cell{position:relative;aspect-ratio:1;width:100%;min-width:0;background:#2c2e40;border:1px solid #a5b1d2;border-radius:4px;display:grid;place-items:center;color:white}',
            '#kunpo-prof-modal .kt-cell>svg{width:84%;height:84%;position:absolute;inset:8%;display:block}',
            '#kunpo-prof-modal .kt-level,#kunpo-prof-modal .kt-plus,#kunpo-prof-modal .kt-skill-level{position:absolute;font:bold 12px/1.2 Arial,sans-serif;text-shadow:1px 1px 1px #080b13,-1px -1px 1px #080b13}',
            '#kunpo-prof-modal .kt-level{right:2px;top:2px;color:#ff9d27}',
            '#kunpo-prof-modal .kt-plus{bottom:2px;right:2px;color:#9cf39d}',
            '#kunpo-prof-modal .kt-skill-level{left:2px;top:2px;color:#d5e7ff}',
            '#kunpo-prof-modal .kt-rune{display:grid;place-items:center;position:absolute;inset:29%}',
            '#kunpo-prof-modal .kt-rune svg,#kunpo-prof-modal .kt-gear svg{width:100%;height:100%;display:block}',
            '#kunpo-prof-modal .kt-gear{width:22px;height:22px;margin:3px auto 0}',
            '#kunpo-prof-modal .kt-missing{border-color:#fb7777;background:#553041}',
            '#kunpo-prof-modal .kt-group{position:absolute;bottom:0;right:3px;color:#fff;font-weight:bold;text-shadow:1px 1px 1px #080b13}',
            '#kunpo-prof-modal .kt-supplies{grid-template-columns:repeat(6,minmax(0,1fr))}',
            '#kunpo-prof-modal .kt-empty{font-size:11px;color:#b1b6cc;text-align:center}',
            '#kunpo-prof-modal .kt-stone-note{margin-top:4px;font-size:11px;line-height:1.4;color:#c2d2ef;overflow-wrap:anywhere}',
            '#kunpo-prof-modal .kt-missing-text{color:#ffa384}',
            '#kunpo-prof-modal .kt-cell .kt-missing-text{font-size:11px;text-align:center;line-height:1.25;text-wrap:balance}',
        ].join('\n').replaceAll('#kunpo-prof-modal', scope);
    }

    function trialManagerLayout(overlay,box) {
        const style=document.createElement('style');
        style.textContent=[
            '#kunpo-prof-modal .kt-dialog{max-height:92vh;max-height:92dvh;max-width:96vw;display:flex;align-items:flex-start;overflow:auto;border-radius:12px;border:1px solid #6f9bd8;background:linear-gradient(145deg,#152447,#1d3566);box-shadow:0 10px 28px rgba(3,10,26,.55)}',
            '#kunpo-prof-modal .kt-dialog *{box-sizing:border-box}',
            '#kunpo-prof-box{flex:0 0 auto;width:min(340px,93vw);position:relative;color:#eef3ff;padding:14px;font:12.5px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif}',
            '#kunpo-prof-modal .kt-trial{border-top:1px solid #45598c;margin:12px 0 4px;padding:10px 0 4px}',
            '#kunpo-prof-modal .kt-select{display:block;margin-top:5px;width:100%;color:#eef3ff;background:#0e1830;border:1px solid #5671a4;border-radius:6px;font:13px/1.4 system-ui;padding:6px 8px;height:auto}',
            '#kunpo-prof-modal .kt-rec{display:flex;align-items:center;justify-content:space-between;gap:6px;margin-top:8px;color:#bdd3f9;font-size:12px;overflow-wrap:anywhere}',
            '#kunpo-prof-modal .kt-rec b{color:#ffd970}',
            '#kunpo-prof-modal .kt-rec button{flex:none;cursor:pointer;border:1px solid #71bffa;background:#163762;font:600 12px/1.5 system-ui;border-radius:5px;color:#ccecff;padding:3px 7px}',
            '#kunpo-prof-modal .kt-preview{flex:none;width:min(344px,93vw);padding:8px 16px 14px;background:#20222e;color:#e9f1ff;font:14px/1.4 system-ui,sans-serif;pointer-events:none;user-select:none;align-self:stretch}',
            '#kunpo-prof-modal [hidden]{display:none!important}',
            trialGridStyle('#kunpo-prof-modal'),
            '@media(max-width:735px){#kunpo-prof-modal .kt-dialog{flex-direction:column;align-items:center}#kunpo-prof-modal .kt-preview{width:min(340px,93vw)}#kunpo-prof-modal .kt-heading{margin-top:8px}}'
        ].join('\n');
        const card=document.createElement('div'), panel=document.createElement('aside');
        card.className='kt-dialog';
        card.setAttribute('role','dialog');
        card.setAttribute('aria-label','试炼设置');
        panel.className='kt-preview';
        panel.setAttribute('aria-label','试炼配装预览（只读）');
        panel.hidden=true;
        panel.inert=true;
        card.append(box,panel);
        overlay.append(style,card);
        return panel;
    }


    function createTrialSettingsView(me) {
        // 外层遮罩 + 居中弹窗：与正式版《DIY插件分享》弹窗同一位置/形态
        const overlay = document.createElement('div');
        overlay.id = 'kunpo-prof-modal';
        overlay.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center';
        const box = document.createElement('div');
        box.id = 'kunpo-prof-box';
        const panel = trialManagerLayout(overlay, box);
        const title = document.createElement('strong');
        title.textContent = '试炼设置 · ' + me;
        title.style.cssText = 'display:block;font-size:14px;margin:0 0 8px 0';
        box.appendChild(title);
        const close = document.createElement('button');
        close.type = 'button'; close.textContent = '×'; close.title = '关闭';
        close.style.cssText = 'position:absolute;top:7px;right:7px;min-width:24px;height:24px;border:0;border-radius:7px;'
            + 'background:#344879;color:#fff;cursor:pointer;font:700 16px/1 system-ui,sans-serif';
        function dismiss() {
            if (state.profOpening?.overlay === overlay) state.profOpening.cancel();
            else overlay.remove();
        }
        close.addEventListener('click', dismiss);
        // 刚打开时，原按钮上的第二次点击可能落在遮罩上。
        const openedAt = Date.now();
        overlay.addEventListener('click', ev => {
            if (ev.target === overlay && Date.now() - openedAt > 400) dismiss();
        });
        box.appendChild(close);
        return {overlay, box, panel};
    }

    function showProfManagerModal(me, profs, view = createTrialSettingsView(me)) {
        const ownerId = state.character?.id;
        const sameOwner = () => String(state.character?.id) === String(ownerId) && currentCharacterName() === me;
        const initial = guildProfValues(profs, me);
        let myList = initial.list.slice(), mySel = initial.selected, trialId = initial.trialLoadoutId;
        const values = () => ({list: myList.slice(), selected: mySel, trialLoadoutId: trialId});
        // 旧插件留下的未上传草稿只有职业字段，不能因此清空云端配装。
        let base = profs._localEdited ? profs._profBase?.[me] || {list:null, selected:null, trialLoadoutId:0} : initial;
        let trialSource = base._trialSource;
        let profsPool = profs.list.slice();          // 职业合集快照（下拉可选项来源）

        const {overlay, box, panel} = view;
        const listBox = document.createElement('div');
        box.appendChild(listBox);
        const trial = document.createElement('div');
        trial.className = 'kt-trial';
        const label = document.createElement('label');
        label.htmlFor = 'kunpo-trial-loadout';
        label.textContent = '试炼配装';
        const picker = document.createElement('select');
        picker.id = label.htmlFor;
        picker.className = 'kt-select';
        const recommendation = document.createElement('div');
        recommendation.className = 'kt-rec';
        trial.append(label, picker, recommendation);
        box.appendChild(trial);
        let detail = null;

        function renderRecommendation() {
            recommendation.textContent = '';
            if (!detail) {
                recommendation.textContent = trialId ? '此配装暂不可用，请重新选择或取消指定。'
                    : picker.disabled ? '请先在游戏中保存战斗配装。' : '';
                recommendation.hidden = !recommendation.textContent;
                return;
            }
            recommendation.hidden = false;
            const {best, reason} = trialProfessionSuggestion(detail, myList, profsPool);
            if (!best) { recommendation.textContent = reason; return; }
            const summary = document.createElement('span');
            const name = document.createElement('b');
            name.textContent = best;
            summary.append('推荐出战 ',name,' · '+reason);
            recommendation.appendChild(summary);
            if (best === mySel) {
                const current = document.createElement('span');
                current.textContent = '已出战';
                recommendation.appendChild(current);
                return;
            }
            const apply = document.createElement('button');
            apply.type = 'button';
            apply.textContent = myList.includes(best) ? '采纳' : '添加并出战';
            apply.addEventListener('click', () => {
                if (!myList.includes(best)) myList.push(best);
                switchProf(best);
            });
            recommendation.appendChild(apply);
        }
        function renderLoadout(tryDefault = false) {
            const {gs, rows} = trialCombatLoadouts(ownerId);
            // 仅首次打开时按下拉顺序预选，保留已有选择和正在编辑的取消指定操作。
            if (tryDefault && !trialId && !base.trialLoadoutId && profs.trialLoadoutId?.[me] !== 0) {
                trialId = guildTrialMatches(rows)[0]?.id || 0;
                if (trialId) {
                    // 首次预选前云端没有 ID。手动改回“未指定”时仍需上传明确的 0。
                    base = {...base, trialLoadoutId:null};
                    trialSource = 'suggested';
                }
            }
            const selected = rows.find(entry => entry.id === trialId);
            fillTrialLoadoutOptions(picker, rows, trialId);
            detail = selected ? trialLoadoutDetails(gs, selected.row) : null;
            trialPreview(panel, detail);
            renderRecommendation();
        }
        picker.addEventListener('change', () => {
            if (!sameOwner()) { overlay.remove(); alert('角色已变化，请重新打开试炼设置'); return; }
            trialId = Number(picker.value);
            trialSource = 'manual';
            renderLoadout();
            saveLocal();
        });

        const hint = document.createElement('div');
        hint.style.cssText = 'margin-top:6px;color:#a6b9db;font-size:11px;line-height:1.6';
        hint.textContent = '双击职业切换出战。预览不会换装。手动和自动上传配装都会同步已选 ID。首次上传时优先匹配唯一项，取消指定后不会自动重选。职业改动需点「上传修改」。';
        const upload = document.createElement('button');
        upload.type = 'button';
        upload.textContent = '上传修改';
        upload.title = '只上传当前角色已修改的项目';
        upload.style.cssText = 'display:block;width:100%;margin-top:8px;border:0;border-radius:7px;padding:8px 12px;background:#0a84ff;color:#fff;cursor:pointer;font:600 12.5px/1.2 system-ui,sans-serif';
        const status = document.createElement('div');
        status.setAttribute('role', 'status');
        status.style.cssText = 'font-size:11.5px;margin-top:5px;color:#ffd36a';
        function indicateChanges() {
            const fields = guildProfChanges(base, values());
            const labels = [];
            if ('list' in fields) labels.push('职业列表');
            if ('selected' in fields) labels.push('出战职业');
            if ('trialLoadoutId' in fields) labels.push('试炼配装');
            status.style.color = '#ffd36a';
            status.textContent = labels.length ? '待上传 · ' + labels.join('、') : '';
            upload.disabled = !labels.length || guildProfUploads.has(ownerId);
            upload.style.opacity = upload.disabled ? '0.55' : '1';
            upload.style.cursor = upload.disabled ? 'default' : 'pointer';
        }
        upload.addEventListener('click', async function () {
            if (upload.disabled || guildProfUploads.has(ownerId)) return;
            if (!sameOwner()) { overlay.remove(); alert('角色已变化，请重新打开试炼设置'); return; }
            const submitted = values();
            const changes = guildProfChanges(base, submitted);
            if (!Object.keys(changes).length) return;
            if (changes.trialLoadoutId && !trialCombatLoadouts(ownerId).rows.some(x => x.id === trialId)) {
                renderLoadout();
                status.style.color = '#ff8989';
                status.textContent = '配装已失效，请重新选择后再上传';
                return;
            }
            upload.disabled = true;
            upload.textContent = '正在上传…';
            status.textContent = '';
            const pending = guildUploadProfessions(ownerId, me, changes);
            guildProfUploads.set(ownerId, pending);
            let failed = '';
            try {
                await pending;
                base = submitted;
                if ('trialLoadoutId' in changes && sameOwner()) {
                    guildTrialReminder('');
                    updateIntroLine();
                }
            } catch (error) {
                failed = feedbackZh(error.message || error);
            } finally {
                guildProfUploads.delete(ownerId);
                upload.textContent = '上传修改';
            }
            if (!sameOwner()) { overlay.remove(); return; }
            // 上传过程中可以继续编辑。始终以本次实际发出的内容为新基准。
            const stored = guildProfDraft(profs, me, {...base, _trialSource:trialSource});
            indicateChanges();
            if (failed) {
                status.style.color = '#ff8989';
                status.textContent = '上传失败，' + failed;
            } else if (!profs._localEdited) {
                status.style.color = '#80e5ae';
                status.textContent = '修改已上传';
            } else {
                status.textContent = '已上传，之后的改动仍需上传';
            }
            if (!stored) status.textContent += '（本机缓存写入失败）';
        });
        box.append(hint, upload, status);
        guildTrialEditors.set(overlay, choice => {
            if (!sameOwner()) return false;
            base = {...base, trialLoadoutId:choice.id};
            if (trialId === choice.localId) {
                trialId = choice.id;
                trialSource = undefined;
                renderLoadout();
            }
            saveLocal();
            return true;
        });
        renderLoadout(true);
        if (trialId !== initial.trialLoadoutId) saveLocal();
        else indicateChanges();
        if (!overlay.isConnected) document.body.appendChild(overlay);

        function renderRows() {
            renderRecommendation();
            listBox.textContent = '';
            // 第一行：出战职业（金色高亮，不可删除）
            const selRow = document.createElement('div');
            selRow.style.cssText = 'display:flex;align-items:center;gap:6px;padding:6px 8px;margin:0 0 6px 0;'
                + 'border:1px solid #ffd60a;border-radius:7px;background:rgba(255,214,10,.08);user-select:none';
            const badge = document.createElement('span');
            badge.textContent = '出战';
            badge.style.cssText = 'flex:0 0 auto;color:#ffd60a;font:700 10.5px/1.4 system-ui,sans-serif;'
                + 'border:1px solid #ffd60a;border-radius:4px;padding:1px 4px';
            const selName = document.createElement('span');
            selName.style.cssText = 'flex:1;word-break:break-all;font-weight:600';
            selName.textContent = mySel || '（未设置出战职业）';
            selRow.append(badge, selName);
            listBox.appendChild(selRow);
            // 其余职业行：双击切换出战，「−」删除
            const rest = myList.filter(function (s) { return s !== mySel; });
            rest.forEach(function (prof) {
                const row = document.createElement('div');
                row.style.cssText = 'display:flex;align-items:center;gap:6px;padding:6px 8px;margin:0 0 6px 0;'
                    + 'border:1px solid #45598c;border-radius:7px;background:rgba(10,20,44,.5);user-select:none;cursor:pointer';
                row.title = '双击切换为出战职业';
                const name = document.createElement('span');
                name.style.cssText = 'flex:1;word-break:break-all';
                name.textContent = prof;
                const del = document.createElement('button');
                del.type = 'button'; del.textContent = '−'; del.title = '删除该职业';
                del.style.cssText = 'flex:0 0 auto;min-width:22px;height:22px;border:0;border-radius:6px;'
                    + 'background:#6e2f3a;color:#fff;cursor:pointer;font:700 13px/1 system-ui,sans-serif';
                del.addEventListener('click', function (ev) { ev.stopPropagation(); delProf(prof); });
                row.addEventListener('dblclick', function () { switchProf(prof); });
                row.append(name, del);
                listBox.appendChild(row);
            });
            if (!rest.length) {
                const empty = document.createElement('div');
                empty.style.cssText = 'margin:0 0 6px 0;color:#7f93bb;font-size:11px';
                empty.textContent = '没有其余职业，可在下方下拉框新增。';
                listBox.appendChild(empty);
            }
            // 最后一行的下一行：下拉框 + 「+」新增
            const addRow = document.createElement('div');
            addRow.style.cssText = 'display:flex;align-items:center;gap:6px;margin-top:2px';
            const select = document.createElement('select');
            select.style.cssText = 'flex:1;min-width:0;padding:4px 6px;border:1px solid #45598c;border-radius:5px;'
                + 'background:#0e1830;color:#eef3ff;font:12px/1.4 system-ui,sans-serif';
            const options = profsPool.filter(function (s) { return myList.indexOf(s) < 0; });
            if (options.length) {
                const placeholder = document.createElement('option');
                placeholder.value = ''; placeholder.textContent = '选择要新增的职业…';
                select.appendChild(placeholder);
                options.forEach(function (s) {
                    const opt = document.createElement('option');
                    opt.value = s; opt.textContent = s;
                    select.appendChild(opt);
                });
            } else {
                const opt = document.createElement('option');
                opt.value = ''; opt.textContent = '（云端职业合集为空，请会长在网页端维护）';
                select.appendChild(opt);
                select.disabled = true;
            }
            const addBtn = document.createElement('button');
            addBtn.type = 'button'; addBtn.textContent = '+'; addBtn.title = '新增该职业';
            addBtn.style.cssText = 'flex:0 0 auto;min-width:26px;height:26px;border:0;border-radius:6px;'
                + 'background:#1f9d55;color:#fff;cursor:pointer;font:700 14px/1 system-ui,sans-serif';
            addBtn.disabled = !options.length;
            addBtn.addEventListener('click', function () { addProf(select.value); });
            addRow.append(select, addBtn);
            listBox.appendChild(addRow);
        }
        // 改动只写本地缓存（profs._ts 仅本地更新），不上传云端
        function saveLocal() {
            if (!sameOwner()) { overlay.remove(); alert('角色已变化，请重新打开试炼设置'); return; }
            profs.byName[me] = myList.slice();
            profs.sel[me] = mySel;
            myList.forEach(function (s) { if (profs.list.indexOf(s) < 0) profs.list.push(s); });
            profs._ts = Date.now();
            (profs.trialLoadoutId ||= {})[me] = trialId;
            const stored = guildProfDraft(profs, me, {...base, _trialSource:trialSource}, guildProfUploads.has(ownerId));
            indicateChanges();
            if (!stored) status.textContent += '（本机缓存写入失败，请勿关闭窗口）';
            profsPool = profs.list.slice();
        }
        function switchProf(prof) {
            mySel = prof;
            saveLocal();
            renderRows();
        }
        function delProf(prof) {
            myList = myList.filter(function (s) { return s !== prof; });
            saveLocal();
            renderRows();
        }
        function addProf(prof) {
            if (!prof || myList.indexOf(prof) >= 0) return;
            myList = myList.concat([prof]);
            saveLocal();
            renderRows();
        }
        renderRows();
    }

    // GM_registerMenuCommand('设置试炼计算器页面地址（必须！！！）', setCalculatorUrl);
    // GM_registerMenuCommand('显示排刀（读取共享空间排刀）', () => { void refreshAssignment({ force: true }); });
    // GM_registerMenuCommand('检查脚本更新', () => { void checkForUpdate({ force: true }); });
    //GM_registerMenuCommand('发送到试炼计算器', sendToCalculator);
    //GM_registerMenuCommand('导出当前角色全部迷宫配装到 JSON', exportJsonData);

    hookWebSocketMessages();

    function cleanupStatusPolling() {
        if (state.statusPollInterval) {
            clearInterval(state.statusPollInterval);
            state.statusPollInterval = null;
        }
        clearTimeout(assignmentState.timer);
        if (assignmentState.pollTimer) { clearInterval(assignmentState.pollTimer); assignmentState.pollTimer = null; }
        if (assignmentState.observer) { assignmentState.observer.disconnect(); assignmentState.observer = null; }
    }

    // ── 加密上传（与 index.html 的 gzip + AES-GCM 完全一致）──────────────
    // 状态码 0 = 请求在网络层就失败（没有 HTTP 响应）。这里细分原因并打
    // console 日志，避免“静默拦截”无处排查；reason 供上层生成可读提示。
    //   'network'：连接失败（断网 / 被墙 / 拦截扩展）
    //   'fetch'  ：未走 GM_xmlhttpRequest 而回退 fetch，被浏览器跨域策略拦截
    function httpLog(method, url, res) {
        if (res.status !== 0) return res;
        console.warn('[KUNPO] ' + method + ' ' + url + ' 失败：'
            + (res.reason === 'timeout' ? '请求超时'
                : res.reason === 'fetch' ? 'fetch 回退被跨域拦截（GM_xmlhttpRequest 不可用，请确认脚本经 Tampermonkey/Violentmonkey 安装且未被禁用）'
                : '网络错误（断网 / 无法连接 / 被拦截）')
            + (res.detail ? '；detail: ' + res.detail : ''));
        return res;
    }
    // 跨域 PUT：优先 GM_xmlhttpRequest，回退 fetch。
    // 跨域 GET：优先 GM_xmlhttpRequest，回退 fetch。headers 可选（COS 通道需要 X-Auth）。
    function httpGet(url, headers) {
        return new Promise((resolve) => {
            const finish = (res) => resolve(httpLog('GET', url, res));
            const gm = typeof GM_xmlhttpRequest !== 'undefined' ? GM_xmlhttpRequest : (typeof GM !== 'undefined' && GM.xmlHttpRequest ? GM.xmlHttpRequest : null);
            if (gm) {
                gm({
                    method: 'GET',
                    url,
                    headers: headers || {},
                    timeout: 35000,
                    onload: (r) => finish({ status: r.status, responseText: r.responseText }),
                    onerror: (e) => finish({ status: 0, responseText: '', reason: 'network', detail: (e && e.error) || '' }),
                    ontimeout: () => finish({ status: 0, responseText: '', reason: 'timeout' }),
                });
            } else {
                fetch(url, { headers: headers || {} }).then(r => r.text().then(t => finish({ status: r.status, responseText: t })))
                    .catch((e) => finish({ status: 0, responseText: '', reason: 'fetch', detail: (e && e.message) || '' }));
            }
        });
    }
    // 跨域 POST：优先 GM_xmlhttpRequest，回退 fetch（COS 通道用 POST 写对象）。
    function httpPost(url, body, headers) {
        return new Promise((resolve) => {
            const finish = (res) => resolve(httpLog('POST', url, res));
            const gm = typeof GM_xmlhttpRequest !== 'undefined' ? GM_xmlhttpRequest : (typeof GM !== 'undefined' && GM.xmlHttpRequest ? GM.xmlHttpRequest : null);
            if (gm) {
                gm({
                    method: 'POST',
                    url,
                    headers: headers || {},
                    data: body,
                    timeout: 35000,
                    onload: (r) => finish({ status: r.status, responseText: r.responseText }),
                    onerror: (e) => finish({ status: 0, responseText: '', reason: 'network', detail: (e && e.error) || '' }),
                    ontimeout: () => finish({ status: 0, responseText: '', reason: 'timeout' }),
                });
            } else {
                fetch(url, { method: 'POST', headers: headers || {}, body })
                    .then(r => r.text().then(t => finish({ status: r.status, responseText: t })))
                    .catch((e) => finish({ status: 0, responseText: '', reason: 'fetch', detail: (e && e.message) || '' }));
            }
        });
    }
    // 从计算器地址解析 guild/bin/pwd（与 index.html 共享空间一致）。
    function assignmentConfig() {
        let url;
        try { url = new URL(getCalculatorUrl()); } catch { return null; }
        const guild = url.searchParams.get('guild') || 'KUNPO';
        const binId = url.searchParams.get('bin');
        const pwd = url.searchParams.get('pwd');
        if (!binId || !pwd) return null;
        return { guild, binId, password: pwd };
    }

    // ── 统一的云端读写 ─────────────────────────────────────────────────
    // 上层（上传配装 / 拉取排刀）只调 cloudFetchRecord / cloudPutRecord，
    // ── 云端记录缓存（排刀 / 光环 / 上传共用同一份）──────────────────────
    // 试炼设置与光环推荐需要成员资料，共用此完整记录缓存；排刀单独轻量读取，
    // 不必再发一次请求。上传成功后立即作废，避免读到自己写入前的旧数据。
    const cloudRecordCache = { data: null, fetchedAt: 0, sig: '', inFlight: null, inFlightSig: '' };
    function cloudRecordSig(cfg) {
        return String(cfg.guild || '') + '/' + String(cfg.binId || '');
    }
    function invalidateCloudRecordCache() {
        cloudRecordCache.data = null;
        cloudRecordCache.fetchedAt = 0;
        cloudRecordCache.sig = '';
    }
    // 读取云端 → 解密 → 返回 JSON.parse 后的对象。
    // opts.cacheTtl > 0：优先复用缓存（毫秒内）；不传则每次真拉（上传前的读取必须拿最新）。
    async function cloudFetchRecord(cfg, opts) {
        const data = await cloudFetchRecordRaw(cfg);
        cloudRecordCache.data = data; cloudRecordCache.sig = cloudRecordSig(cfg); cloudRecordCache.fetchedAt = Date.now();
        if (!opts?.skipProfsHydrate) hydrateLocalProfsFromRecord(data);
        return data;
    }
    // 真正的网络读取（不带缓存）
    async function cloudFetchRecordRaw(cfg) {
        return guildPluginCachedRead('plugin-profs');
    }
    // 写入云端（rec = { d } 密文）
        // 真正的网络写入（不带缓存处理）
        // noCache = true 时强制重新拉取（手动点「显示排刀」/ 改设置）；
    // 否则优先复用共享缓存——进入组队页面时光环那路已经拉过整份记录，这里就不必再请求一次。
    async function fetchPlan(noCache) {
        return guildCloudFetchPlan(noCache);
    }
    // 本期配装仅用于查看。每次从当前角色的实时数据核对，不修改排刀、预设或穿戴。
    function battleLabels() {
        const page = document.querySelector('[class^="GamePage"]');
        let fiber = page?.[Object.keys(page).find(k => k.startsWith('__reactFiber$'))];
        let zh;
        for (let n = 0; fiber && !zh && n < 60; n++, fiber = fiber.return) {
            const i18n = fiber.memoizedProps?.i18n || fiber.stateNode?.props?.i18n;
            zh = i18n?.options?.resources?.zh?.translation || i18n?.services?.resourceStore?.data?.zh?.translation;
        }
        const names = Object.entries(zh || {}).filter(([key]) => /Names$/.test(key)).map(([,dict]) => dict);
        const labels = {
            self:'自身', targeted_enemy:'目标敌人', targeted_ally:'目标队友', all_enemies:'所有敌人', all_allies:'全队',
            missing_hp:'缺血量', current_hp:'当前生命', current_mp:'当前法力', missing_mp:'缺少法力',
            lowest_hp_percentage:'最低生命百分比', current_hp_percentage:'生命百分比', current_mp_percentage:'法力百分比',
            number_of_active_units:'存活数量', number_of_dead_units:'死亡数量', number_of_active_enemies:'存活敌人数',
            greater_than_equal:'≥', less_than_equal:'≤', greater_than:'>', less_than:'<', equal:'=', not_equal:'≠',
            is_active:'生效中', is_inactive:'未生效', ability_haste:'技能急速', ability_damage:'技能伤害', damage_taken:'承受伤害',
            attack_speed:'攻击速度', cast_speed:'施法速度', armor:'护甲', max_hp:'生命上限', max_mp:'法力上限',
        };
        return id => {
            for (const dict of names) if (typeof dict?.[id] === 'string') return dict[id];
            const slug = String(id || '').split('/').pop();
            return labels[slug] || ABILITY_NAME_ZH[slug] || slug.replaceAll('_', ' ');
        };
    }
    function battleRuleText(rules, label) {
        if (!Array.isArray(rules)) return '游戏默认';
        if (!rules.length) return '无条件触发';
        return rules.map(rule => {
            const target = label(rule.dependencyHrid);
            const condition = label(rule.conditionHrid);
            const op = label(rule.comparatorHrid);
            const value = /\/is_(?:in)?active$/.test(rule.comparatorHrid) ? '' : ' ' + rule.value;
            return target + condition + ' ' + op + value;
        }).join('\n并且\n');
    }
    function battleStones(gs, preset, source, label, belt = preset ? plannerEquipment(preset).belt : source.equipment?.belt) {
        const capacity = beltSlots(gs, belt);
        if (!capacity) return [];
        const wanted = preset ? talismanSlotRefs(preset.talismanIdMap, capacity)
            : Array.isArray(source.slottedTalismans) ? source.slottedTalismans : null;
        // 未上报、明确空槽和库存中找不到的符石分别显示。
        if (!wanted) return Array.from({length:capacity}, () => ({unreported:true}));
        const runes = Array(capacity).fill(null);
        if (!wanted.length) return runes;
        const available = talismanInventory(gs);
        const signature = stone => JSON.stringify([stone.talismanTypeHrid,
            talismanModifiers(stone).map(m => [m.hrid, m.grade]).sort()]);
        for (const target of wanted) {
            const index = plannerInteger(target?.slotIndex, 1, capacity);
            if (!index || runes[index - 1]) continue;
            let id = preset ? target.id : null;
            if (!preset && available) {
                const key = signature(target);
                for (const [candidate, stone] of available) {
                    if (signature(stone) !== key) continue;
                    if (!id || Number(stone.slotIndex) === index) id = candidate;
                    if (Number(stone.slotIndex) === index) break;
                }
            }
            const match = available?.get(id);
            if (match) available.delete(id);
            const stone = preset && match ? match : target;
            const type = stone.talismanTypeHrid === '/talisman_types/skilling' ? '生活' : '战斗';
            const mods = talismanModifiers(stone).map(m => label(m.hrid) + ' G' + m.grade);
            runes[index - 1] = {
                key:stone.talismanTypeHrid ? signature(stone) : null,
                iconHrid:match?.iconHrid || (type === '生活' ? 'skilling' : 'combat'),
                instance:match ? id : null, groupNumber:match?.groupNumber, modifiers:mods,
                missing:!!available && !match, unchecked:!available,
                text:'槽 ' + index + ' · ' + (stone.talismanTypeHrid ? type : '#' + id) +
                    (mods.length ? ' · ' + mods.join(' / ') : '') + (!available ? '（库存未加载）' : '')
            };
        }
        return runes;
    }
    function battlePreviewData(gs, source, preset) {
        const label = battleLabels();
        const mine = row => row && (row.characterId == null || String(row.characterId) === String(gs.character.id));
        const inventory = plannerMap(gs, 'characterItemMap', 'characterItemDict');
        const held = new Map(), highest = new Map();
        for (const {key,row} of plannerRows(inventory)) {
            if (!mine(row) || !row.itemHrid || !(row.count > 0)) continue;
            if (!String(row.itemLocationHrid || '').startsWith('/item_locations/')) continue;
            const location = row.itemLocationHrid.slice('/item_locations/'.length);
            if (!PLANNER_SLOTS.has(location) && !['main_hand','two_hand','inventory','equipped'].includes(location)) continue;
            const plus = plannerInteger(row.enhancementLevel ?? 0, 0, 20);
            if (plus === null) continue;
            highest.set(row.itemHrid, Math.max(highest.get(row.itemHrid) || 0, plus));
            const k = row.itemHrid + '@' + plus;
            if (!held.has(k)) held.set(k, []);
            held.get(k).push({instance:row.id ?? key, count:row.count});
        }
        const equipment = preset ? plannerEquipment(preset, highest) : source.equipment;
        const details = plannerReference(gs, 'itemDetailMap');
        const gear = {}, warnings = [];
        for (const [slot,item] of Object.entries(equipment)) {
            if (!PLANNER_SLOTS.has(slot)) continue;
            const hrid = item.itemHrid, plus = item.enhancementLevel;
            const match = held.get(hrid + '@' + plus)?.find(stack => stack.count > 0);
            if (match) match.count--;
            const detail = plannerLookup(details, hrid);
            const name = label(hrid) + ' +' + plus;
            gear[slot === 'weapon' ? 'main_hand' : slot] = {
                hrid, plus, name, level:detail?.equipmentDetail?.levelRequirements?.[0]?.level,
                instance:match?.instance, missing:!!inventory && !match
            };
            if (inventory && !match) warnings.push(name);
        }
        const levels = new Map();
        const learned = plannerMap(gs, 'characterAbilityMap', 'characterAbilityDict', 'characterAbilities') || state.abilities;
        for (const {key,row} of plannerRows(learned)) {
            if (mine(row)) levels.set(row.abilityHrid || key, plannerInteger(row.level ?? row, 0));
        }
        const saved = preset ? trialLoadoutDetails(gs, preset) : null;
        const abilities = saved ? saved.slots : source.abilities;
        if (!Array.isArray(abilities) || abilities.length !== 5) throw new Error('技能槽位不完整');
        const local = preset?.abilityCombatTriggersMap;
        const useLocal = preset && !preset.triggerMap && containerEntries(local).length > 0;
        const triggers = preset ? preset.triggerMap || (useLocal ? local : plannerMap(gs, 'abilityCombatTriggersDict', 'abilityCombatTriggersMap')) : source.triggerMap;
        const catalog = plannerReference(gs, 'abilityDetailMap');
        const slots = abilities.map(a => {
            if (!a) return null;
            const hrid = preset ? a.hrid : a.abilityHrid;
            if (!/^\/abilities\/[a-z0-9_]+$/.test(hrid)) throw new Error('技能标识无效');
            const level = levels.get(hrid) || 0;
            const simulated = !preset && a.level;
            const status = [!level && '未学习', simulated && simulated !== level && '模拟 Lv.' + simulated].filter(Boolean).join('\n');
            // 原生预设有独立触发器时，未列技能按其保存语义为无条件。完整排刀缺键始终用游戏默认。
            const rules = plannerLookup(triggers, hrid) ?? (useLocal ? [] : undefined);
            // 展示保留“游戏默认”，核对时展开本技能的默认条件。显式 [] 仍按无条件处理。
            const defaults = rules === undefined ? plannerLookup(catalog, hrid)?.defaultCombatTriggers : undefined;
            const text = battleRuleText(rules, label) + (defaults?.length ? '\n' + battleRuleText(defaults, label) : '');
            return {hrid, level:level || null, status, missing:!level, text, ruleKey:battleRuleKey(rules ?? defaults)};
        });
        const runes = saved ? saved.runes : battleStones(gs, null, source, label);
        return {battle:true, gear, slots, runes, runeIcons:runes.length ? plannerReference(gs,'talismanIconDetailMap') : null,
            warning:!inventory ? '装备库存未就绪' : warnings.length ? '缺少装备 · ' + warnings.join('、') : ''};
    }
    // 只核对本角色本周已提交的报名。正式服每周五 UTC 00:00 重置。
    function currentBattleSignup(gs) {
        const owner = String(gs?.character?.id || '');
        if (!owner || owner !== String(state.character?.id)) return null;
        for (const source of [gs.guildCharacterDict, gs.guildCharacterMap]) {
            for (const {key, row} of plannerRows(source)) {
                if (!row || String(row.characterID ?? row.characterId ?? (Array.isArray(source) ? null : key)) !== owner) continue;
                const trial = String(row.signedUpCombatTrialHrid || '').trim();
                if (!trial) return null;
                if (row.signupWeekStartAt !== undefined) {
                    const time = new Date(row.signupWeekStartAt).getTime();
                    const week = ms => Math.floor((ms - Date.UTC(1970, 0, 2)) / (7 * 86400000));
                    if (!row.signupWeekStartAt || week(time) !== week(Date.now())) return null;
                }
                return {slug:trial.split('/').pop(), id:plannerInteger(row.signedUpCombatLoadoutID ?? row.signedUpCombatLoadoutId)};
            }
        }
        return null;
    }
    function battleRuleKey(rules) {
        if (!Array.isArray(rules)) return null; // 未读到默认条件时不能当作无条件。
        return JSON.stringify(rules.map(r => [r.dependencyHrid, r.conditionHrid, r.comparatorHrid,
            /\/is_(?:in)?active$/.test(r.comparatorHrid) ? null : String(r.value)]).sort());
    }
    // 按实际效果比对，不以配装名称、符石物理 ID 或模拟技能等级判断。
    function compareBattleSignup(gs, signup, mask, planned, preset) {
        const {id, slug} = signup;
        const result = {trial:battleTrialName(slug), name:'', changes:[], notes:[]};
        const change = (group, slot) => result.changes.push({group, slot});
        const trials = maskToSlugs(mask);
        if (trials.length && !trials.includes(slug)) change('trial', 0);
        if (!id) {
            result.notes.push(id === 0 ? '报名时未选择配装，无法核对' : '未读取到报名配装编号');
            return result;
        }
        // 游戏报名允许使用通用预设，排刀的 ID 引用仍然只允许战斗预设。
        const {rows} = trialCombatLoadouts(gs.character.id, gs, true);
        const row = rows.find(entry => entry.id === id)?.row;
        if (!row) {
            result.notes.push('报名配装 #' + id + ' 不存在或已删除');
            return result;
        }
        result.name = String(row.name || '').trim() || '#' + id;
        if (row.name && rows.some(entry => entry.id !== id && entry.row.name === row.name)) result.name += ' #' + id;
        const actual = row === preset ? planned : battlePreviewData(gs, row, row);
        for (const slot of new Set([...Object.keys(actual.gear), ...Object.keys(planned.gear)])) {
            const a = actual.gear[slot], b = planned.gear[slot];
            if (a?.hrid !== b?.hrid || a?.plus !== b?.plus) change('gear', slot);
        }
        if (planned.runes.some(t => t?.unreported)) result.notes.push('排刀符石未上报，未核对符石');
        else if (actual.runes.some(t => t?.unreported)) result.notes.push('报名配装缺少符石记录，未核对符石');
        else {
            for (let i = 0; i < Math.max(actual.runes.length, planned.runes.length); i++) {
                const a = actual.runes[i], b = planned.runes[i];
                if ((a && !a.key) || (b && !b.key)) {
                    result.notes.push('符石槽 ' + (i+1) + ' 未找到对应实体，无法核对');
                } else if (a?.key !== b?.key) {
                    change('runes', i);
                }
            }
        }
        if (row.actionTypeHrid === '' && !actual.slots.some(Boolean)) {
            result.notes.push('通用配装未指定战斗技能，未核对技能');
            return result;
        }
        planned.slots.forEach((b, i) => {
            if (actual.slots[i]?.hrid !== b?.hrid) change('skills', i);
            // 换位时按技能本身核对触发条件。
            const same = b && actual.slots.find(s => s?.hrid === b.hrid);
            if (same && same.ruleKey !== b.ruleKey) change('rules', i);
        });
        return result;
    }
    let battleSignupTimer = 0;
    function scheduleBattleRecheck(message) {
        if (!battleWindow || !assignmentState.doc?.battleLoadout) return;
        if (message.type === 'guild_trial_signup_updated') {
            if (String(message.characterId ?? message.characterID) !== String(state.character?.id)) return;
        } else if (!['loadouts_updated','talismans_updated','combat_triggers_updated','all_combat_triggers_updated',
            'abilities_updated','items_updated','init_character_data'].includes(message.type)) return;
        // 游戏先将消息写入自己的状态，再从当前预设核对；不发请求、不保留报名副本。
        if (battleSignupTimer) return;
        battleSignupTimer = setTimeout(() => {
            battleSignupTimer = 0;
            if (battleWindow && assignmentState.doc) renderAssignmentUi();
        }, 120);
    }
    function battlePreviewStyle() {
        return trialGridStyle('#kunpo-battle-loadout') + [
            '[data-kunpo-trial-columns]:not([hidden],[aria-hidden=true],[class*="_hidden"],[style*="display: none"],[style*="display:none"]){display:grid!important;grid-template-columns:minmax(min(31%,286px),1fr) minmax(0,min(68%,584px)) minmax(0,1fr);column-gap:0!important;align-items:start!important;align-content:start!important;box-sizing:border-box;width:100%!important;max-width:none!important}',
            '[data-kunpo-trial-columns]>:not(#kunpo-battle-loadout){grid-column:2;min-width:0;max-width:100%;box-sizing:border-box}',
            '[data-kunpo-trial-columns]>#kunpo-battle-loadout{grid-column:1;align-self:start;justify-self:center;width:min(346px,calc(100% - 20px));min-width:0;padding:4px 0 12px;text-align:left}',
            '#kunpo-battle-loadout{box-sizing:border-box;color:#eef3ff;font:13px/1.35 system-ui,sans-serif;overflow-wrap:anywhere}',
            '#kunpo-battle-loadout .kb-expired{font-size:11px;color:#ffc775;margin-left:10px}',
            '#kunpo-battle-loadout.kb-floating{position:fixed;z-index:2147483600;display:flex;flex-direction:column;max-height:calc(100vh - 12px);max-height:calc(100dvh - 12px);border:1px solid #526584;border-radius:8px;background:#20222e;box-shadow:0 5px 18px #0005;overflow:hidden;pointer-events:none;user-select:none}',
            '#kunpo-battle-loadout *{box-sizing:border-box}',
            '#kunpo-battle-loadout [hidden]{display:none!important}',
            '#kunpo-battle-loadout .kb-bar{display:flex;align-items:stretch;flex:none;color:#b9dbff;background:#272e43;pointer-events:auto}',
            '#kunpo-battle-loadout .kb-bar span{flex:1;display:flex;align-items:center;cursor:move;font-weight:700;padding-left:12px;touch-action:none}',
            '#kunpo-battle-loadout button{font:600 18px/1 system-ui;width:34px;height:34px;border:0;background:transparent;color:#d2e5ff;cursor:pointer;padding:0;touch-action:manipulation}',
            '#kunpo-battle-loadout button:hover{background:#404e70}',
            '#kunpo-battle-loadout .kb-content{padding:9px 14px 14px;overflow:hidden;min-height:0;overflow-wrap:anywhere;margin-bottom:14px}',
            '#kunpo-battle-loadout.kb-compact .kb-bar button{width:34px}',
            '#kunpo-battle-loadout.kb-compact .kb-bar span{padding-left:8px;font-size:12px;white-space:nowrap;overflow:hidden}',
            '#kunpo-battle-loadout .kb-resize{position:absolute;right:0;bottom:0;width:36px;height:36px;cursor:nwse-resize;touch-action:none;pointer-events:auto;-webkit-touch-callout:none}',
            '#kunpo-battle-loadout .kb-resize::after{content:"";position:absolute;inset:8px 0 0 8px;background:linear-gradient(135deg,transparent 50%,#354563 50% 62%,#abcafa 62% 67%,#354563 67% 76%,#abcafa 76% 81%,#354563 81%)}',
            '#kunpo-battle-loadout .kb-resize:active::after{filter:brightness(1.35)}',
            '#kunpo-battle-loadout .kt-skill{min-width:0}',
            '#kunpo-battle-loadout .kb-rule{margin-top:4px;background:#191b26;border:1px solid #353b54;border-radius:4px;padding:4px 1px;font:10px/1.45 system-ui;text-align:center;white-space:pre-wrap}',
            '#kunpo-battle-loadout .kb-rule b{display:block;font-size:10px;letter-spacing:-.25px;color:#adb8d4;margin-bottom:2px}',
            '#kunpo-battle-loadout .kb-signup{display:flex;align-items:center;gap:8px;border-bottom:1px solid #41495e;padding-bottom:6px;font-weight:600}',
            '#kunpo-battle-loadout .kb-selected{flex:1;min-width:0;color:#c7dbff}',
            '#kunpo-battle-loadout .kb-match{color:#80e8bb}',
            '#kunpo-battle-loadout .kb-different{outline:2px solid #ffea00;outline-offset:-1px}',
            '#kunpo-battle-loadout .kb-selected.kb-different{border-radius:4px;padding:3px 6px}',
            '#kunpo-battle-loadout .kb-bad{color:#ffada5}',
            '#kunpo-battle-loadout .kb-caption{font-size:10px;margin-top:4px;color:#c2cfe9}',
            '#kunpo-battle-loadout .kb-warning{font-size:11px;margin-top:5px;color:#ffada5}',
            '#kunpo-battle-loadout .kb-mark{position:absolute;z-index:1;left:1px;bottom:1px;padding:1px 3px;background:#822f37;border-radius:3px;font-size:10px}',
            '@media(max-width:760px){#kunpo-battle-loadout button{width:38px;height:38px}#kunpo-battle-loadout .kb-content{padding:8px 10px 10px}}'
        ].join('\n');
    }
    // 电脑在试炼正文内分栏，手机将配装独立挂到 body，切换页签不销毁。
    let battleWindow = null;
    function isBattleMobile() {
        return innerWidth < 760 || (innerWidth < 1100 && innerHeight < 600 && navigator.maxTouchPoints > 0);
    }
    function closeBattlePreview() {
        clearTimeout(battleSignupTimer);
        battleSignupTimer = 0;
        window.removeEventListener('resize', switchBattleMode);
        battleWindow?.destroy();
        battleWindow = null;
    }
    function switchBattleMode() {
        if (!battleWindow || battleWindow.mobile === isBattleMobile()) return;
        clearAssignmentUi();
        if (trialCardsPresent()) renderAssignmentUi();
    }
    function battlePreviewHost(anchor) {
        // 以生活、战斗卡片的公共容器为准，至少跨过卡片所在行。保留游戏原节点的父子关系。
        const tab = anchor.closest('[role="tabpanel"],[class*="TabPanel_tabPanel"]');
        const cards = Array.from((tab || document).querySelectorAll(TRIAL_CARD_SELECTOR)).filter(c => c.getClientRects().length);
        // 分栏后中间正文会变窄，重新核对报名时沿用原容器，避免左栏反复嵌套。
        const mounted = battleWindow?.host;
        if (mounted?.isConnected && mounted.contains(anchor) && cards.every(c => mounted.contains(c))) return mounted;
        let host = anchor.parentElement;
        if (host && host !== tab) host = host.parentElement;
        while (host && host !== tab && !cards.every(c => host.contains(c))) host = host.parentElement;
        // 有些版本在卡片外还有一层限定宽度的正文，分栏应放在这一层。
        while (host && host !== tab && host.clientWidth < 760) {
            const parent = host.parentElement;
            if (!parent || parent === document.body || parent.id === 'root' || parent === document.documentElement ||
                parent.clientWidth > 760 || parent.matches('[class*="TabsComponent"]')) break;
            host = parent;
        }
        if (!host || host === document.body || host === document.documentElement || host.id === 'root') return null;
        return host;
    }
    function mountBattleColumn(win, host) {
        host.setAttribute('data-kunpo-trial-columns', '');
        host.append(win);
        let last = '';
        function update(data) {
            // 左栏跨过原有正文各行，长触发条件也随页面滚动。
            win.style.gridRow = '1 / span ' + Math.max(1, host.children.length - 1);
            const signature = JSON.stringify([assignmentState.forceShowExpired, data.gear, data.slots, data.runes, data.warning, data.signup]);
            if (signature === last && win.firstChild) return;
            last = signature;
            win.setAttribute('aria-label', assignmentState.forceShowExpired ? '战斗配装（已过期）' : '战斗配装（只读）');
            trialPreview(win, data);
            if (assignmentState.forceShowExpired) {
                const expired = document.createElement('span');
                expired.className = 'kb-expired';
                expired.textContent = '已过期';
                win.querySelector('.kt-heading').append(expired);
            }
        }
        return {mobile:false, win, host, update, destroy() {
            win.remove();
            host.removeAttribute('data-kunpo-trial-columns');
        }};
    }
    function showBattlePreview(data, anchor, manual) {
        const mobile = isBattleMobile();
        const host = !mobile && anchor ? battlePreviewHost(anchor) : null;
        if (!data || (!mobile && !host) || (mobile && (assignmentState.previewClosed || (!anchor && !battleWindow?.mobile && !manual)))) {
            closeBattlePreview();
            return;
        }
        if (battleWindow && (!battleWindow.win.isConnected || battleWindow.mobile !== mobile || battleWindow.host !== host)) closeBattlePreview();
        if (!battleWindow) {
            const win = document.createElement('aside');
            win.id = 'kunpo-battle-loadout';
            window.addEventListener('resize', switchBattleMode);
            battleWindow = mobile ? mountBattleFloat(win) : mountBattleColumn(win, host);
        }
        battleWindow.update(data);
    }
    function mountBattleFloat(win) {
        win.className = 'kb-floating';
        win.setAttribute('aria-label','战斗配装（只读）');
        const bar = document.createElement('div'), handle = document.createElement('span');
        bar.className = 'kb-bar';
        handle.title = '拖动调整位置';
        bar.append(handle);
        function button(text, title) {
            const b = document.createElement('button');
            b.type = 'button';
            b.title = title;
            b.setAttribute('aria-label',title);
            b.textContent = text;
            bar.append(b);
            return b;
        }
        const up = button('↑','上翻'), down = button('↓','下翻'), toggle = button('−','最小化配装');
        const close = button('×','关闭战斗配装');
        const content = document.createElement('div');
        content.className = 'kb-content';
        const grip = document.createElement('div');
        grip.className = 'kb-resize';
        grip.title = '拖动调整窗口大小';
        win.append(bar, content, grip);
        document.body.append(win);
        let moved = false, drag = null, last = '', mini = true;
        // 尺寸只在本次浮窗内保留；最小化和横竖屏切换不改写用户选择。
        const baseWidth = 330;
        let width = baseWidth, height = Infinity;
        const clamp = (v, max) => Math.max(6, Math.min(v, max - 6));
        function position(x, y) {
            win.style.left = clamp(x, innerWidth - win.offsetWidth) + 'px';
            win.style.top = clamp(y, innerHeight - win.offsetHeight) + 'px';
        }
        function layout() {
            const w = Math.min(mini ? 158 : width, innerWidth - 12);
            const compact = !mini && w < 280;
            win.classList.toggle('kb-compact', compact);
            const title = assignmentState.forceShowExpired ? (mini || compact ? '过期配装' : '战斗配装 · 已过期') : '战斗配装';
            if (handle.textContent !== title) handle.textContent = title;
            win.style.width = w + 'px';
            win.style.maxHeight = mini || !Number.isFinite(height) ? '' : Math.min(height, innerHeight - 12) + 'px';
            // 只缩放配装内容，标题栏和右下角手柄保持原来的触控尺寸。
            if (!mini) content.style.zoom = String(w / baseWidth);
            up.hidden = down.hidden = mini || content.scrollHeight <= content.clientHeight + 1;
            position(moved ? win.offsetLeft : 8, moved ? win.offsetTop : Math.min(60, innerHeight * .08));
        }
        function display() {
            content.hidden = grip.hidden = mini;
            toggle.textContent = mini ? '+' : '−';
            toggle.title = mini ? '展开配装' : '最小化配装';
            toggle.setAttribute('aria-label', toggle.title);
            toggle.setAttribute('aria-expanded', String(!mini));
            layout();
        }
        for (const target of [handle, grip]) {
            // 仅拦截拖动区的原生触摸手势，避免快速松手后浏览器吞掉下一次游戏点击。
            target.addEventListener('touchstart', event => {
                if (event.cancelable) event.preventDefault();
            }, {passive:false});
            target.onpointerdown = e => {
                if (drag || e.button !== 0 || !e.isPrimary) return;
                target.setPointerCapture(e.pointerId);
                drag = {id:e.pointerId, x:e.clientX, y:e.clientY, left:win.offsetLeft, top:win.offsetTop,
                    width:win.offsetWidth, height:win.offsetHeight};
            };
            target.onpointermove = e => {
                if (drag?.id !== e.pointerId) return;
                const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
                moved = true;
                if (target === handle) {
                    position(drag.left + dx, drag.top + dy);
                    return;
                }
                // 固定左上角，限制右边和下边不超出屏幕。
                width = Math.min(Math.max(200, drag.width + dx), innerWidth - drag.left - 6);
                height = Math.min(Math.max(160, drag.height + dy), innerHeight - drag.top - 6);
                layout();
            };
            target.onlostpointercapture = target.onpointercancel = target.onpointerup = e => {
                if (drag?.id === e.pointerId) drag = null;
            };
        }
        // 拖动后的快速轻触在部分手机上不会合成 click。松手仍在按钮内才执行，并取消后续合成点击。
        bar.addEventListener('touchend', event => {
            const button = event.target.closest('button');
            const touch = event.changedTouches[0];
            if (!button || !touch || !event.cancelable) return;
            event.preventDefault();
            if (document.elementFromPoint(touch.clientX, touch.clientY) === button) button.click();
        }, {passive:false});
        win.onclick = event => event.stopPropagation();
        close.onclick = () => {
            assignmentState.previewClosed = true;
            closeBattlePreview();
        };
        toggle.onclick = () => { mini = !mini; display(); };
        up.onclick = () => { content.scrollTop -= content.clientHeight * .8; };
        down.onclick = () => { content.scrollTop += content.clientHeight * .8; };
        window.addEventListener('resize', layout);
        function update(next) {
            const signature = JSON.stringify([assignmentState.forceShowExpired, next.gear, next.slots, next.runes, next.warning, next.signup]);
            if (last !== signature) {
                last = signature;
                trialPreview(content, next);
                content.scrollTop = 0;
                display();
            } else layout();
        }
        return {mobile:true, win, host:null, update, destroy() {
            window.removeEventListener('resize', layout);
            win.remove();
        }};
    }
    function assignmentOwnerKey() {
        try { return guildPluginCacheKey('plugin-self-plan'); } catch (_) { return ''; }
    }
    function discardAssignment() {
        clearTimeout(assignmentState.timer);
        Object.assign(assignmentState, {doc:null, ownerKey:'', inFlight:false, manualPending:false,
            fetchedOnce:false, fetchedAt:0, forceShowExpired:false, previewClosed:false});
        clearAssignmentUi();
    }
    function memberEntry(expired) {
        const plan = assignmentState.doc;
        const name = currentCharacterName();
        if (!plan?.m || !name) return null;
        const entry = plan.m[name] || null;
        const me = {name, entry, loadoutText:'', battle:null};
        if (!entry?.[1]) return me;
        const prefix = expired ? '过期配装 · ' : '本期配装 · ';
        const ownerId = state.character.id;
        const source = plan.battleLoadout;
        if (source == null) {
            // 旧排刀只显示当期的名称提示，绝不用模拟来源 ID 构造实际配装。
            const id = entry[3];
            if (!Object.hasOwn(plan,'battleLoadout') && Number.isSafeInteger(id) && id > 0) {
                const row = trialCombatLoadouts(ownerId).rows.find(item => item.id === id)?.row;
                const label = String(row?.name || '').trim();
                me.loadoutText = prefix + (label ? label + ' #' + id : '#' + id + '（本地名称不可用）');
            }
            return me;
        }
        const gs = getGameState();
        if (String(gs?.character?.id) !== String(ownerId)) return me;
        let preset = null;
        try {
            if (source.equipment && Array.isArray(source.abilities)) {
                me.battle = battlePreviewData(gs, source, null);
                me.loadoutText = expired ? '战斗排刀已过期 · 配装仅供查看' : '本期战斗配装 · 按排刀手动穿戴';
            } else {
                const id = source.loadoutId;
                if (!Number.isSafeInteger(id) || id <= 0) throw new Error('无效配装');
                const {rows} = trialCombatLoadouts(ownerId, gs);
                const row = rows.find(item => item.id === id)?.row;
                if (!row) {
                    me.loadoutText = '战斗配装 #' + id + ' 不存在或已删除';
                    return me;
                }
                preset = row;
                me.battle = battlePreviewData(gs, row, row);
                me.loadoutText = prefix + String(row.name || '').trim() + ' #' + id;
            }
        } catch (_) {
            me.loadoutText = '本期战斗配装暂时无法读取，请核对游戏数据';
            return me;
        }
        const signup = currentBattleSignup(gs);
        if (signup) {
            try { me.battle.signup = compareBattleSignup(gs, signup, entry[1], me.battle, preset); }
            catch {
                me.battle.signup = {trial:battleTrialName(signup.slug), changes:[], notes:['报名配装暂时无法读取']};
            }
        }
        return me;
    }
    function maskToSlugs(mask) {
        const m = Number(mask) || 0;
        const out = [];
        for (let i = 0; i < BATTLE_TRIAL_SLUGS.length; i++) if (m & (1 << i)) out.push(BATTLE_TRIAL_SLUGS[i]);
        return out;
    }
    function combatAbilityName(slug) { return ABILITY_NAME_ZH[slug] || slug; }
    function battleTrialName(slug) { return BATTLE_TRIAL_ZH[String(slug)] || String(slug); }
    // 生活试炼：plan.k[试炼下标] = 技能下标（index.html 发布排刀时附带的 k 数组），转成中文技能名；
    // 旧排刀没有 k 时退回「生活试炼 #N」。
    function lifeTrialName(lifeIdx) {
        if (!Number.isInteger(lifeIdx) || lifeIdx < 0) return '生活未分配';
        const k = assignmentState.doc && assignmentState.doc.k;
        const skillIdx = Array.isArray(k) ? Number(k[lifeIdx]) : NaN;
        const name = (Number.isInteger(skillIdx) && skillIdx >= 0 && skillIdx < SKILL_LABELS_CN.length) ? SKILL_LABELS_CN[skillIdx] : '';
        return name || ('生活试炼 #' + (lifeIdx + 1));
    }
    // 卡片是否对应某试炼图标（游戏 SVG use 的 href/xlink:href 含 #trial_<slug>）。
    function cardMatchesSlug(card, slug) {
        if (!card) return false;
        const uses = card.querySelectorAll('use');
        for (const u of uses) {
            const href = u.getAttribute('href') || u.getAttribute('xlink:href') || u.getAttributeNS('http://www.w3.org/1999/xlink', 'href') || '';
            if (href.indexOf('trial_' + slug) >= 0) return true;
        }
        return false;
    }
    // 取本人生活试炼对应的技能 slug（如 'enhancing'）；无 plan.k 或未分配时返回 ''。
    function lifeSkillSlugOf(lifeIdx) {
        if (!Number.isInteger(lifeIdx) || lifeIdx < 0) return '';
        const k = assignmentState.doc && assignmentState.doc.k;
        const skillIdx = Array.isArray(k) ? Number(k[lifeIdx]) : NaN;
        if (!Number.isInteger(skillIdx) || skillIdx < 0 || skillIdx >= SKILL_KEYS.length) return '';
        return SKILL_KEYS[skillIdx];
    }
    // 生活试炼卡片：图标 use 的 href 末段（# 后）=== 技能 slug，或显式 data-trial-hrid 含该 slug；
    // 兜底用卡片文字包含中文技能名（如「强化」）。
    function cardMatchesSkill(card, skillSlug) {
        if (!card || !skillSlug) return false;
        const explicit = card.getAttribute('data-trial-hrid') || (card.dataset && card.dataset.trialHrid) || '';
        if (explicit && explicit.indexOf(skillSlug) >= 0) return true;
        const uses = card.querySelectorAll('use');
        for (const u of uses) {
            const href = u.getAttribute('href') || u.getAttribute('xlink:href') || u.getAttributeNS('http://www.w3.org/1999/xlink', 'href') || '';
            if (!href) continue;
            const iconKey = String(href.split('#').pop() || '').toLowerCase();
            if (iconKey === skillSlug) return true;
            if (href.toLowerCase().indexOf('/guild_skilling/' + skillSlug) >= 0) return true;
        }
        const zh = SKILL_LABELS_CN[SKILL_KEYS.indexOf(skillSlug)];
        if (zh && zh.length >= 2) {
            const text = String(card.textContent || '').toLowerCase();
            if (text.indexOf(zh.toLowerCase()) >= 0) return true;
        }
        return false;
    }
    function injectAssignmentStyle() {
        if (document.getElementById('kunpo-assignment-style')) return;
        const style = document.createElement('style');
        style.id = 'kunpo-assignment-style';
        style.textContent = battlePreviewStyle() +
            '[data-kunpo-assignment="combat"]{position:relative;z-index:2;outline:3px solid #ffd60a!important;outline-offset:-3px;box-shadow:0 0 0 2px #ffd60a,0 0 22px #ffd60a88!important}' +
            '[data-kunpo-assignment="life"]{position:relative;z-index:2;outline:3px solid #30d158!important;outline-offset:-3px;box-shadow:0 0 0 2px #30d158,0 0 22px #30d15888!important}' +
            '.kunpo-assignment-badge{position:absolute;z-index:4;right:6px;top:6px;padding:3px 7px;border-radius:999px;background:#0a84ff;color:#fff;font:700 11px/1.2 system-ui,sans-serif;box-shadow:0 2px 8px #0008;pointer-events:none;white-space:nowrap}' +
            '.kunpo-assignment-badge.life{background:#30d158}';
        document.head.appendChild(style);
    }
    function clearAssignmentUi(keepPreview = false) {
        clearTimeout(assignmentState.expiryTimer);
        if (!keepPreview) closeBattlePreview();
        clearAssignmentMarks();
    }
    function clearAssignmentMarks() {
        document.querySelectorAll('[data-kunpo-assignment="combat"],[data-kunpo-assignment="life"]').forEach(n => delete n.dataset.kunpoAssignment);
        document.querySelectorAll('.kunpo-assignment-badge').forEach(n => n.remove());
    }
    // opts.announce：true = 用户手动触发（必定提示）；false/缺省 = 自动重渲染（按节流规则静默）
    function renderAssignmentUi(opts) {
        if (!document.body) return;
        const announce = !!(opts && opts.announce);
        if (assignmentState.doc && (assignmentState.ownerKey !== assignmentOwnerKey() || !isKunpoMember())) {
            discardAssignment();
            return;
        }
        if (trialEndState.silenced && !opts?.manual) return;
        // 高亮、技能和配装共用过期判断。手动查看在本次试炼页内有效，包括游戏重绘后。
        const dl = assignmentState.doc?.t ? Date.parse(assignmentState.doc.t) : NaN;
        const expired = Number.isFinite(dl) && Date.now() > dl;
        if (expired && !assignmentState.forceShowExpired) {
            clearAssignmentUi();
            announceAssignment('排刀信息已过期，尚未发布新排刀', announce);
            return;
        }
        assignmentState.rendering = true;
        try {
            injectAssignmentStyle();
            clearAssignmentUi(true);
            const me = memberEntry(expired);
            const cards = [...document.querySelectorAll(TRIAL_CARD_SELECTOR)];
            if (!me || !me.entry) {
                closeBattlePreview();
                if (cards.length) announceAssignment('本周排刀里没有找到你的战斗试炼', announce);
                return;
            }
            const [lifeIdx, battleMask] = me.entry;
            const slugs = maskToSlugs(battleMask);
            const lifeSlug = lifeSkillSlugOf(lifeIdx); // '' = 未分配或无 plan.k
            const lifeName = lifeTrialName(lifeIdx);
            let firstCard = null;
            let lifeMatched = false;
            cards.forEach(function (card) {
                const hit = slugs.filter(function (s) { return cardMatchesSlug(card, s); });
                if (hit.length) {
                    card.dataset.kunpoAssignment = 'combat';
                    card.querySelectorAll('.kunpo-assignment-badge').forEach(n => n.remove());
                    const badge = document.createElement('span');
                    badge.className = 'kunpo-assignment-badge';
                    badge.textContent = '请参加·' + hit.map(battleTrialName).join('/');
                    card.appendChild(badge);
                    if (!firstCard) firstCard = card;
                    return;
                }
                // 战斗卡片已命中就不再误判为生活；只有未命中战斗且 plan 给了生活技能时才高亮生活试炼。
                if (lifeSlug && cardMatchesSkill(card, lifeSlug)) {
                    card.dataset.kunpoAssignment = 'life';
                    card.querySelectorAll('.kunpo-assignment-badge').forEach(n => n.remove());
                    const badge = document.createElement('span');
                    badge.className = 'kunpo-assignment-badge life';
                    badge.textContent = '请参加·' + lifeName;
                    card.appendChild(badge);
                    lifeMatched = true;
                }
            });
            showBattlePreview(me.battle, firstCard, opts?.manual);
            if ((firstCard || battleWindow?.mobile) && Number.isFinite(dl) && !assignmentState.forceShowExpired) {
                assignmentState.expiryTimer = setTimeout(() => {
                    if (Date.now() > dl) clearAssignmentUi();
                    else renderAssignmentUi();
                }, Math.min(2147483647, dl - Date.now() + 1));
            }
            announceAssignment('已高亮排刀：' + (slugs.length ? slugs.map(battleTrialName).join('、') : '无战斗') + ' / ' + lifeName + (lifeMatched ? '' : '（未匹配到生活卡片）') + (me.loadoutText ? '\n' + me.loadoutText : '') + (expired ? '（排刀已过期，仍按最近一次排刀显示）' : ''), announce);
        } finally {
            assignmentState.rendering = false;
        }
    }
    // Every entry checks the version-aware local cache; manual requests validate with the cloud immediately.
    // Automatic entry uses the session cache; an explicit manual request always refreshes it.
    async function refreshAssignment({ force = false, manual = false } = {}) {
        if (trialEndState.silenced && !manual) return;
        if (manual) force = true;
        if (guildBlocked()) { announceAssignment('当前公会不是 KUNPO，排刀高亮已停用', force || manual); return; }
        const name = String((state.character && state.character.name) || '').trim();
        if (!name) { announceAssignment('等待读取游戏角色名', force || manual); return; }
        if (assignmentState.inFlight) {
            if (manual) {
                assignmentState.manualPending = true;
                announceAssignment('正在读取排刀，完成后将重新获取并显示最新排刀', true);
            }
            return;
        }
        const ownerKey = assignmentOwnerKey();
        const request = {};
        assignmentState.inFlight = request;
        assignmentState.lastCharacterName = name;
        if (manual) announceAssignment('正在获取最新排刀…', true);
        try {
            const plan = await fetchPlan(force);
            if (assignmentState.inFlight !== request) return;
            if (!ownerKey || ownerKey !== assignmentOwnerKey() || !isKunpoMember()) {
                discardAssignment();
                if (manual) announceAssignment('登录角色已变化，请重新点击显示排刀', true);
                return;
            }
            assignmentState.fetchedOnce = true;
            const dl = plan && plan.t ? Date.parse(plan.t) : NaN;
            const expired = Number.isFinite(dl) && Date.now() > dl;
            const previous = assignmentState.doc;
            const samePlan = previous && ownerKey === assignmentState.ownerKey &&
                previous.t === plan.t && previous.publishedAt === plan.publishedAt;
            const keepExpired = samePlan && battleWindow?.mobile && assignmentState.forceShowExpired;
            if (manual || !samePlan) assignmentState.previewClosed = false;
            assignmentState.ownerKey = ownerKey;
            assignmentState.doc = plan;
            assignmentState.fetchedAt = Date.now();
            if (expired && !force && !manual && !keepExpired) {
                assignmentState.forceShowExpired = false;
                clearAssignmentUi();
                announceAssignment('排刀信息已过期，尚未发布新排刀', false);
            } else {
                assignmentState.forceShowExpired = expired;
                if (manual && !trialCardsPresent() && !isBattleMobile()) {
                    clearAssignmentUi();
                    announceAssignment('已获取最新排刀，请进入公会试炼页面查看高亮' + (expired ? '（排刀已过期）' : ''), true);
                } else renderAssignmentUi({ announce: force || manual, manual });
            }
        } catch (e) {
            const msg = (e && e.message) ? e.message : String(e);
            if (assignmentState.inFlight !== request) return;
            const noPlan = /无排刀/.test(msg);
            if (noPlan) assignmentState.fetchedOnce = true;
            assignmentState.doc = null;
            assignmentState.fetchedAt = Date.now();
            clearAssignmentUi();
            announceAssignment(noPlan ? '排刀未发布' : ('读取排刀失败：' + msg), force || manual);
        } finally {
            if (assignmentState.inFlight === request) {
                assignmentState.inFlight = false;
                if (assignmentState.manualPending) {
                    assignmentState.manualPending = false;
                    await refreshAssignment({ force: true, manual: true });
                }
            }
        }
    }

    function scheduleAssignmentRefresh(delay) {
        clearTimeout(assignmentState.timer);
        assignmentState.timer = setTimeout(() => { void refreshAssignment(); }, delay || 0);
    }
    function installAssignmentObserver() {
        if (assignmentState.observer || !document.body) return;
        let watched = null;
        const visibility = typeof ResizeObserver === 'function' ? new ResizeObserver(() => {
            if (trialCardsPresent() !== assignmentState.cardsPresent) updatePage();
        }) : null;
        function watchCard() {
            const card = document.querySelector(TRIAL_CARD_SELECTOR);
            if (card === watched) return;
            visibility?.disconnect();
            watched = card;
            if (card) visibility?.observe(card);
        }
        function updatePage() {
            if (assignmentState.rendering) return;
            watchCard();
            const present = trialCardsPresent();
            if (!present && !assignmentState.cardsPresent) return;
            const opened = present && !assignmentState.cardsPresent; // 刚进入试炼界面
            assignmentState.cardsPresent = present;
            if (!present) {
                lastAnnouncedText = '';
                clearTimeout(assignmentState.timer);
                // 离开试炼页只撤下卡片标记。移动浮窗及其截止计时不依赖原卡片。
                if (battleWindow?.mobile) clearAssignmentMarks();
                else if (battleWindow) clearAssignmentUi();
                return;
            }
            if (opened) {
                assignmentState.previewClosed = false;
                if (!battleWindow?.mobile) assignmentState.forceShowExpired = false;
                onEnterTrialPage();                                  // 进入即判定：结束→静默；否则拉取排刀
                if (trialEndState.silenced) return;
            }
            if (!assignmentState.doc) return;                        // 还没有排刀数据 → 只做进入检测，不做渲染
            // 过期排刀：界面内持续刷新/DOM 变动不再重绘高亮，仅提示一次「等待新排刀」；
            // 除非用户手动点「显示排刀」(forceShowExpired=true) 强制展示。
            const _dl = assignmentState.doc.t ? Date.parse(assignmentState.doc.t) : NaN;
            const _expired = Number.isFinite(_dl) && Date.now() > _dl;
            clearTimeout(assignmentState.timer);
            if (_expired && !assignmentState.forceShowExpired) {
                clearAssignmentUi();
                announceAssignment('排刀信息已过期，尚未发布新排刀', opened);
                return;
            }
            // 只有「刚进入界面」那一次会提示；界面内的持续刷新一律静默重渲染。
            assignmentState.timer = setTimeout(function () { renderAssignmentUi({ announce: opened }); }, 250);
        }
        const observer = new MutationObserver(records => {
            if (records.every(r => r.target.closest?.('#kunpo-battle-loadout') ||
                [...r.addedNodes, ...r.removedNodes].every(n => n.matches?.('.kunpo-assignment-badge,#kunpo-battle-loadout')))) return;
            updatePage();
        });
        observer.observe(document.body, {childList:true, subtree:true});
        watchCard();
        assignmentState.observer = {disconnect() {
            observer.disconnect();
            visibility?.disconnect();
        }};
    }
    function initAssignment() {
        installAssignmentObserver();
        // 启动/刷新网页不再拉取，只有用户真正到对应界面才拉：
        //   首次进入试炼界面（MutationObserver → onEnterTrialPage → refreshAssignment）
        // 在真正需要时才发请求，并共用 cloudRecordCache（改设置强制重拉除外）。
    }
    // 轻量 toast：不依赖面板，3 秒自动消失。
    let assignmentToastTimer = null;
    function showAssignmentToast(text, duration) {
        text = feedbackZh(text);
        let el = document.getElementById('kunpo-assignment-toast');
        if (!el) {
            el = document.createElement('div');
            el.id = 'kunpo-assignment-toast';
            el.style.cssText = 'position:fixed;left:50%;bottom:64px;transform:translateX(-50%);z-index:2147483647;padding:8px 14px;border-radius:8px;background:rgba(20,26,44,.95);color:#eef3ff;border:1px solid #6f9bd8;font:600 12px/1.4 system-ui,sans-serif;box-shadow:0 6px 18px rgba(0,0,0,.4);pointer-events:none;max-width:90vw;white-space:pre-wrap;text-align:center';
            document.body.appendChild(el);
        }
        el.textContent = text;
        clearTimeout(assignmentToastTimer);
        assignmentToastTimer = setTimeout(() => { if (el) el.remove(); }, duration || 3500);
    }
    // 提示节流：
    //   force=true（用户手动点按钮/菜单）→ 必定提示；
    //   否则只在「试炼页面已打开」且「文案与上次不同」时提示一次。
    //   lastAnnouncedText 在离开试炼页面时清空，下次打开页面会再提示一次。
    let lastAnnouncedText = '';
    function trialCardsPresent() { return !!document.querySelector(TRIAL_CARD_SELECTOR)?.getClientRects().length; }
    function announceAssignment(text, force) {
        if (force) {
            lastAnnouncedText = String(text || '');
            showAssignmentToast(text);
            return;
        }
        if (!trialCardsPresent()) return;      // 没打开试炼页面 → 不打扰
        if (String(text || '') === lastAnnouncedText) return; // 同一条内容只提示一次
        lastAnnouncedText = String(text || '');
        showAssignmentToast(text);
    }

    // ═══════════════════════════════════════════════════════════════════════
    // ══ 公会校验：非 KUNPO 公会 → K 面板顶部显示提醒，并停用排刀高亮 ══════
    // 数据来源：GameState 的 guild.name / guild.id，或 guildCharacterDict 里的 guildID
    // （实测 KUNPO 的 guildID = 2515，可用 __KUNPO.guildInfo() 核对）。
    // ═══════════════════════════════════════════════════════════════════════
    // （GUILD_DEFAULTS / guildConfig / 各存储键已集中到
    //   文件顶部「用户可配置区」，此处只保留读写逻辑。）
    // ── 按角色名隔离配置：同一台电脑上 角色1→公会1、角色2→公会2、角色3→公会3 ──
    //   存储键 = 原键 + '::角色名'；没读到角色专属值时回退到旧的全局值，再回退默认值。
    function currentCharacterName() {
        return String((state.character && state.character.name) || '').trim();
    }
    function cfgKey(base) {
        const n = currentCharacterName();
        return n ? (base + '::' + n) : base;
    }
    function readCfg(base) {
        try {
            const per = localStorage.getItem(cfgKey(base));
            if (per !== null) return per;
            return localStorage.getItem(base);          // 兼容升级前的全局配置
        } catch (_) { return null; }
    }
    function writeCfg(base, value) {
        try { localStorage.setItem(cfgKey(base), String(value)); } catch (_) {}
    }
    function clearCfg(base) {
        try {
            localStorage.removeItem(cfgKey(base));
            localStorage.removeItem(base);
        } catch (_) {}
    }
    // 公会 ID 允许为空（此时只用公会名匹配）
    function loadGuildConfig() {
        try {
            const n = readCfg(K_GUILD_NAME);
            guildConfig.name = (n && String(n).trim()) ? String(n).trim() : GUILD_DEFAULTS.name;
            const raw = readCfg(K_GUILD_ID);
            const v = Number(String(raw == null ? '' : raw).trim());
            guildConfig.id = (raw !== null && String(raw).trim() !== '' && Number.isInteger(v) && v >= 0) ? v : 0;
        } catch (_) {
            guildConfig.name = GUILD_DEFAULTS.name;
            guildConfig.id = 0;
        }
    }
    loadGuildConfig();
    const guildGate = { known: false, ok: true, name: '', id: 0, warned: false };
    function detectedGameGuild(gs) {
        let name = '', id = 0;
        try {
            const g = gs && gs.guild;
            if (g && typeof g === 'object') {
                name = String(g.name ?? g.guildName ?? '');
                id = Number(g.id ?? g.guildID ?? g.guildId ?? 0);
            }
            if (!name) name = String((gs && gs.guildName) || '');
            if (!Number.isFinite(id) || id <= 0) {
                const chars = gs && (gs.guildCharacterDict || gs.guildCharacterMap);
                const rows = chars instanceof Map ? [...chars.values()] : Object.values(chars || {});
                const myId = String(gs && gs.character && gs.character.id || '').trim();
                for (const r of rows) {
                    if (!myId || String(r && (r.characterID ?? r.characterId) || '').trim() !== myId) continue;
                    const gid = Number(r && (r.guildID ?? r.guildId));
                    if (Number.isInteger(gid) && gid > 0) { id = gid; break; }
                }
            }
        } catch (_) {}
        return { name: name, id: Number.isFinite(id) ? id : 0 };
    }
    // 周四提醒与默认空间上传使用同一严格规则，任何已知名称/ID冲突均不放行。
    function isKunpoGuildIdentity(guild) {
        if (!guild) return false;
        const name = String(guild.name || '').trim().toUpperCase();
        const id = Number(guild.id) || 0;
        if (!name && !id) return false;
        return (!name || name === String(GUILD_DEFAULTS.name).trim().toUpperCase())
            && (!id || id === Number(GUILD_DEFAULTS.id));
    }
    function currentCharacterGuild(gs) {
        const activeId = String(state.character && state.character.id || '').trim();
        const liveId = String(gs && gs.character && gs.character.id || '').trim();
        if (!activeId || activeId !== liveId) return { name: '', id: 0 };
        return detectedGameGuild(gs);
    }
    function isKunpoGuild(g) {
        if (!g) return false;
        const wantName = String(guildConfig.name || '').trim().toUpperCase();
        if (wantName && String(g.name || '').trim().toUpperCase() === wantName) return true;
        const wantId = Number(guildConfig.id) || 0;
        return wantId > 0 && Number(g.id) === wantId;
    }
    function showGuildWarning(text) {
        const panel = state.panelEl;
        if (!panel) return;
        let box = document.getElementById('kunpo-guild-warning');
        if (!box) {
            box = document.createElement('div');
            box.id = 'kunpo-guild-warning';
            box.style.cssText = 'margin:0 0 9px 0;padding:7px 9px;border:1px solid #ff5a6499;border-left:4px solid #ff453a;'
                + 'border-radius:8px;background:rgba(255,69,58,.14);color:#ffd7d9;font:600 11.5px/1.4 system-ui,sans-serif';
            panel.insertBefore(box, panel.firstChild);
        }
        box.textContent = text;
        clampPanelToViewport();     // 警告条插入会让面板变高，重新钳制避免底部被截断
    }
    function clearGuildWarning() {
        const box = document.getElementById('kunpo-guild-warning');
        if (box && box.parentNode) box.parentNode.removeChild(box);
    }
    function updateGuildGate(gs) {
        guildCloudSyncRosterButton();
        loadGuildConfig();               // 角色名此时才确定 → 重新按角色读取配置
        const g = currentCharacterGuild(gs);
        if (assignmentState.doc && !isKunpoGuildIdentity(g)) discardAssignment();
        if (!g.name && !g.id) {
            Object.assign(guildGate, { known: false, ok: false, name: '', id: 0, warned: false });
            state.ownerTests?.sync(gs);
            return;
        }
        guildGate.known = true;
        guildGate.name = g.name;
        guildGate.id = g.id;
        guildGate.ok = isKunpoGuild(g);
        if (guildGate.ok && !guildNameMismatch()) {
            clearGuildWarning(); guildGate.warned = false;
            applyGuildActionVisibility();   // 名字一致（或刚修正）→ 恢复按钮显示
            return;
        }
        showGuildWarning('当前公会不是 ' + guildConfig.name + '（' + (g.name || ('ID ' + g.id)) + '），排刀高亮已停用。可点「⚙ 设置」修改公会信息。');
        if (!guildGate.warned) guildGate.warned = true;
        applyGuildActionVisibility();
    }
    function guildBlocked() { return guildGate.known && !guildGate.ok; }
    // 设置的公会名与游戏内读到的公会名是否不一致（游戏还没读到公会信息时不算不一致）
    function guildNameMismatch() {
        if (!guildGate.known) return false;
        const want = String(guildConfig.name || '').trim().toUpperCase();
        const got = String(guildGate.name || '').trim().toUpperCase();
        return !!want && !!got && want !== got;
    }
    // 是否 KUNPO 成员：以游戏内读到的公会名/ID 为准（与设置里填什么无关）。
    // 其他公会成员即便在设置里填了自己的公会名，也不算 KUNPO 成员——
    // 周四强制提醒、向默认 KUNPO 共享空间上传等 KUNPO 专属行为都以本判定为准。
    // 公会信息未读到时返回 false（提醒类行为宁可不触发）。
    function isKunpoMember() {
        return isKunpoGuildIdentity(currentCharacterGuild(getGameState()));
    }
    // ── 公会职位：guildCharacterDict[我的characterID].role ──────────────
    // 实测值示例：'officer'（官员）。枚举按通用命名映射，未识别的原样返回，便于确认。
    const GUILD_ROLE_ZH = Object.freeze({
        owner: '会长', leader: '会长',
        general: '将军',
        officer: '官员',
        member: '成员',
    });
    function myGuildCharacterRow(gs) {
        try {
            const chars = gs && (gs.guildCharacterDict || gs.guildCharacterMap);
            const rows = chars instanceof Map ? [...chars.values()] : Object.values(chars || {});
            const myId = Number(state.character && state.character.id);
            for (const r of rows) {
                if (!r || typeof r !== 'object') continue;
                if (Number.isFinite(myId) && myId > 0 && Number(r.characterID ?? r.characterId) === myId) return r;
            }
            // 兜底：通过 guildSharableCharacterMap 把角色名对到 characterID
            const myName = String((state.character && state.character.name) || '').trim();
            if (myName) {
                const sharable = gs && (gs.guildSharableCharacterMap || gs.guildSharableCharacterDict);
                const pairs = sharable instanceof Map ? [...sharable.entries()] : Object.entries(sharable || {});
                for (const r of rows) {
                    if (!r || typeof r !== 'object') continue;
                    const key = String(r.characterID ?? r.characterId ?? '');
                    for (const [mapKey, mapVal] of pairs) {
                        const nm = String((mapVal && (mapVal.name ?? mapVal.characterName)) || '').trim();
                        if (nm === myName && key && String(mapKey) === key) return r;
                    }
                }
            }
        } catch (_) {}
        return null;
    }
    function guildRoleInfo(gs) {
        gs = gs || getGameState();
        if (!gs) return { known: false, reason: '未拿到 GameState' };
        const row = myGuildCharacterRow(gs);
        if (!row) return { known: false, reason: 'guildCharacterDict 里没有本人的行（公会数据未加载？）' };
        const raw = String(row.role ?? '').trim();
        const lower = raw.toLowerCase();
        return {
            known: !!raw,
            role: raw,
            name: GUILD_ROLE_ZH[lower] || raw,
            isOwner: lower === 'owner' || lower === 'leader',
            isStaff: ['owner', 'leader', 'general', 'officer'].indexOf(lower) >= 0,
            status: String(row.status ?? ''),
        };
    }
    // 非 KUNPO 公会，或设置的公会名与游戏内公会名不一致：只保留「⚙ 设置」，其余按钮全部隐藏
    function applyGuildActionVisibility() {
        guildCloudSyncRosterButton();
        state.ownerTests?.sync();
        const blocked = guildBlocked() || guildNameMismatch();
        (state.actionButtons || []).forEach(function (b) { if (b) b.style.display = blocked ? 'none' : ''; });
        if (state.settingsBtn) state.settingsBtn.style.display = '';
    }
    // （CHANGELOG 已集中到文件顶部「用户可配置区」）
    // 弹出更新日志（按版本号从新到旧排列，当前版本有标注）
    // 更新日志弹窗。fromVersion 传入时只显示「比它新的版本」的条目（用于版本升级提示）。
    // 弹窗贴着 K 图标自适应摆放：默认以图标为中心、顶边对齐；
    // 面板展开中（占着同一位置）则改放面板左侧，左边放不下换右边；最后钳制进视口。
    function anchorChangelogBox(box) {
        const margin = 8;
        let ax = window.innerWidth - 60, ay = window.innerHeight - 60;   // 无 UI 时退到右下角
        if (state.uiRoot) {
            const x = parseFloat(state.uiRoot.style.left), y = parseFloat(state.uiRoot.style.top);
            if (Number.isFinite(x)) ax = x;
            if (Number.isFinite(y)) ay = y;
        }
        const iconW = (state.iconButton && state.iconButton.offsetWidth) || 46;
        const rect = box.getBoundingClientRect();
        let left = ax + iconW / 2 - rect.width / 2;
        let top = ay;
        const panelOpen = state.uiRoot && state.uiRoot.dataset && state.uiRoot.dataset.collapsed !== 'true'
            && state.panelEl && state.panelEl.style.display !== 'none';
        if (panelOpen && state.panelEl) {
            const pr = state.panelEl.getBoundingClientRect();
            left = pr.left - rect.width - margin;
            if (left < margin) left = pr.right + margin;
        }
        const p = clampUiPosition({ x: left, y: top }, rect.width, rect.height);
        box.style.left = `${p.x}px`;
        box.style.top = `${p.y}px`;
        box.style.right = 'auto';
        box.style.bottom = 'auto';
    }
    function showChangelog(fromVersion) {
        document.getElementById('kunpo-changelog-box')?.remove();
        const box = document.createElement('div');
        box.id = 'kunpo-changelog-box';
        box.style.cssText = 'position:fixed;z-index:2147483647;width:min(420px,calc(100vw - 32px));max-height:70vh;overflow-y:auto;padding:14px;'
            + 'border-radius:12px;border:1px solid #6f9bd8;background:linear-gradient(145deg,#152447,#1d3566);color:#eef3ff;'
            + 'font:12.5px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;box-shadow:0 10px 28px rgba(3,10,26,.55)';
        const title = document.createElement('strong');
        title.textContent = fromVersion ? ('脚本已更新：v' + fromVersion + ' → v' + SCRIPT_VERSION) : '更新日志';
        title.style.cssText = 'display:block;font-size:14px;margin:0 0 8px 0';
        box.appendChild(title);
        const close = document.createElement('button');
        close.type = 'button'; close.textContent = '×'; close.title = '关闭';
        close.style.cssText = 'position:absolute;top:7px;right:7px;min-width:24px;height:24px;border:0;border-radius:7px;'
            + 'background:#344879;color:#fff;cursor:pointer;font:700 16px/1 system-ui,sans-serif';
        close.addEventListener('click', () => box.remove());
        box.appendChild(close);
        const versions = Object.keys(CHANGELOG).sort(compareVersions).reverse();
        let shown = 0;
        const older = [];   // 第 4 个及更旧的版本：先收起，只显示第一条作为展开入口
        versions.forEach(function (v) {
            if (fromVersion && compareVersions(v, fromVersion) <= 0) return;   // 只要比 fromVersion 新的
            shown++;
            const item = document.createElement('div');
            item.className = 'kunpo-cl-item';
            item.style.cssText = 'margin:0 0 10px 0;padding:8px 9px;border:1px solid #45598c;border-radius:8px;'
                + 'background:rgba(10,20,44,.5)';
            const ver = document.createElement('div');
            ver.textContent = 'v' + v + (v === SCRIPT_VERSION ? '（当前版本）' : '');
            ver.style.cssText = 'font-weight:700;color:#8fc3ff;margin-bottom:4px';
            const body = document.createElement('div');
            body.className = 'kunpo-cl-body';
            body.textContent = CHANGELOG[v];
            body.style.cssText = 'white-space:pre-wrap;color:#c3d2f2';
            item.append(ver, body);
            if (shown <= 3) box.appendChild(item);   // 最近 3 个版本：完整展开
            else older.push(item);                   // 其余：收起，稍后只显示第一条
        });
        // 折叠旧版本：只显示最靠前的一条（第一条），点击展开/收起全部更早版本
        if (older.length) {
            const entry = older.shift();
            const body = entry.querySelector('.kunpo-cl-body');
            if (body) body.style.display = 'none';   // 折叠入口默认隐藏自身内容，仅留版本号
            entry.style.cursor = 'pointer';
            const hint = document.createElement('div');
            hint.style.cssText = 'color:#8fc3ff;font-size:11.5px;margin-top:4px';
            const label = function () { return '点击展开 ' + (older.length + 1) + ' 个更早版本 ▸'; };
            hint.textContent = label();
            entry.appendChild(hint);
            entry.addEventListener('click', function () {
                if (entry.dataset.open === '1') {
                    older.forEach(function (it) { if (it.parentNode) it.parentNode.removeChild(it); });
                    if (body) body.style.display = 'none';   // 收起时连入口自身内容一并隐藏
                    hint.textContent = label();
                    entry.dataset.open = '0';
                } else {
                    if (body) body.style.display = '';   // 展开入口自身（第 4 个版本）的内容
                    const frag = document.createDocumentFragment();
                    older.forEach(function (it) { frag.appendChild(it); });
                    entry.parentNode.insertBefore(frag, entry.nextSibling);   // 一次性顺序插入，保持从新到旧
                    hint.textContent = '点击收起更早版本 ▾';
                    entry.dataset.open = '1';
                }
            });
            box.appendChild(entry);
        }
        if (!shown) { box.remove(); return; }   // 没有要显示的条目就不弹
        document.body.appendChild(box);
        anchorChangelogBox(box);
    }

    // ── 版本升级提示 ───────────────────────────────────────────────────
    // 游戏启动时比较「上次见过的版本」（全局键，所有角色共用）与当前版本：
    //   内置版本更高 → 弹窗显示区间内的全部更新内容（右上角 × 关闭），并把记录更新为当前版本。
    //   首次安装（没有记录）不弹窗，直接写入当前版本。
    function checkLastSeenVersion() {
        try {
            const stored = String(localStorage.getItem(K_LAST_SEEN_VERSION) || '').trim();
            if (!stored) {
                localStorage.setItem(K_LAST_SEEN_VERSION, SCRIPT_VERSION);
                return;                                  // 首次安装：不打扰
            }
            if (compareVersions(SCRIPT_VERSION, stored) <= 0) return;   // 已是最新或降级，不弹
            const hasNew = Object.keys(CHANGELOG).some(function (v) {
                return compareVersions(v, stored) > 0 && compareVersions(v, SCRIPT_VERSION) <= 0;
            });
            if (hasNew) showChangelog(stored);           // 右上角 × 关闭（showChangelog 自带）
            localStorage.setItem(K_LAST_SEEN_VERSION, SCRIPT_VERSION);
        } catch (e) { console.warn('[KUNPO] 版本提示失败：', e); }
    }

    function buildSettingsForm() {
        const form = document.createElement('div');
        form.id = 'kunpo-guild-settings';
        form.style.cssText = 'margin-top:9px;padding:9px;border:1px solid #6f9bd8;border-radius:8px;background:rgba(10,20,44,.45);'
            + 'max-height:min(800px, calc(100vh - 160px));overflow-y:auto;box-sizing:border-box';
        // 当前配置归属的角色（设置按角色名隔离保存）
        const who = document.createElement('div');
        who.id = 'kunpo-settings-owner';
        who.style.cssText = 'margin:0 0 7px 0;color:#9db4d8;font:600 11px/1.4 system-ui,sans-serif';
        who.textContent = '配置归属角色：' + (currentCharacterName() || '（未读取到角色名，将按全局保存）');
        form.appendChild(who);
        const hint = document.createElement('div');
        hint.id = 'kunpo-settings-hint';
        hint.style.cssText = 'margin:0 0 8px 0;color:#7f93bb;font:400 10.5px/1.4 system-ui,sans-serif';
        form.appendChild(hint);
        const mk = function (labelText, placeholder) {
            const row = document.createElement('label');
            row.style.cssText = 'display:block;margin:0 0 6px 0;color:#c3d2f2;font:600 11px/1.4 system-ui,sans-serif';
            row.appendChild(document.createTextNode(labelText));
            const input = document.createElement('input');
            input.type = 'text';
            input.placeholder = placeholder || '';
            input.style.cssText = 'display:block;width:100%;box-sizing:border-box;margin-top:3px;padding:4px 6px;'
                + 'border:1px solid #45598c;border-radius:5px;background:#0e1830;color:#eef3ff;font:12px/1.4 system-ui,sans-serif';
            row.appendChild(input);
            form.appendChild(row);
            return input;
        };
        const nameInput = mk('公会名', 'KUNPO');
        const idInput = mk('公会 ID（可留空，留空则只按名称匹配）', '2515');
        const urlInput = mk('共享空间地址（计算器 URL，含 bin/pwd；留空=用脚本默认地址）',
            'https://…/?guild=公会名&bin=…&pwd=…');
        // COS 通道凭证：本地存过就填上；没存过且内置常量也已移除时需要手填
        const cosApiInput = mk('云函数地址（COS 通道；留空=用内置默认值）', 'https://…tencentscf.com');
        const cosTokenInput = mk('访问口令 X-Auth（COS 通道；留空=用内置默认值）', '');
        // 各输入行（label）引用：简洁界面按「是否自定义过」动态显隐
        state.settingsRows = {
            name: nameInput.parentNode,
            id: idInput.parentNode,
            url: urlInput.parentNode,
        };
        const btns = document.createElement('div');
        btns.style.cssText = 'display:flex;gap:6px;margin-top:8px;flex-wrap:wrap';
        const save = document.createElement('button');
        save.type = 'button'; save.textContent = '保存';
        const cancel = document.createElement('button');
        cancel.type = 'button'; cancel.textContent = '取消';
        // 「取消静默」：仅脚本处于试炼结束静默状态时显示
        const resume = document.createElement('button');
        resume.type = 'button'; resume.textContent = '取消静默';
        resume.id = 'kunpo-resume-btn';
        resume.title = '试炼已结束判定后脚本整体静默；点击恢复脚本全部功能（等同控制台 __KUNPO.resume()）';
        resume.style.display = 'none';
        // 「更新日志」：弹出各版本更新内容
        const logBtn = document.createElement('button');
        logBtn.type = 'button'; logBtn.textContent = '更新日志';
        logBtn.title = '查看各版本的更新内容';
        [save, cancel, resume, logBtn].forEach(function (b) {
            Object.assign(b.style, {
                border: '0', borderRadius: '6px', padding: '5px 9px', background: '#0a84ff',
                color: '#fff', cursor: 'pointer', font: '600 12px/1 system-ui, sans-serif',
            });
        });
        cancel.style.background = '#344879';
        resume.style.background = '#1f9d55';
        logBtn.style.background = '#344879';
        logBtn.addEventListener('click', () => showChangelog());
        resume.addEventListener('click', function () {
            if (trialEndState.silenced) {
                // 取消静默：恢复全部功能，且本会话内不再被自动结束判定重新静默
                resumeFromSilence();
                trialEndState.holdSilenceOff = true;
                showAssignmentToast('已取消静默，脚本功能已恢复（本次会话不再自动静默）');
            } else if (trialEndState.holdSilenceOff) {
                // 打开静默：解除「不再自动静默」标记并立即重新静默
                trialEndState.holdSilenceOff = false;
                silenceAll('手动打开静默');
            } else {
                return;
            }
            form.style.display = 'none';
            updateResumeButton();
        });
        save.addEventListener('click', function () {
            if (!form.dataset.owner || form.dataset.owner !== String(state.character?.id) || form.dataset.ownerName !== currentCharacterName()) {
                alert('角色已变化，请重新打开设置后保存');
                return;
            }
            const source = () => [guildConfig.name, guildConfig.id, getCalculatorUrl(), getCosApiBase(), getCosToken()];
            const previous = source();
            const api = cosApiInput.value.trim(), token = cosTokenInput.value.trim();
            if (api || getCosApiBase() !== decodeCosApiBase()) writeCfg(K_COS_API, api);
            if (token || getCosToken() !== decodeCosToken()) writeCfg(K_COS_TOKEN, token);
            saveGuildSettings(nameInput.value, idInput.value, urlInput.value);
            // 普通保存不访问云端。仅在数据来源变化时清除旧排刀，等下次查看再读取。
            if (source().some((value, index) => value !== previous[index])) {
                discardAssignment();
                lastAnnouncedText = '';
            }
        });
        cancel.addEventListener('click', function () { form.style.display = 'none'; });
        btns.append(save, cancel, resume, logBtn);
        form.appendChild(btns);
        state.settingsInputs = { name: nameInput, id: idInput, url: urlInput, cosApi: cosApiInput, cosToken: cosTokenInput };
        return form;
    }
    // 只返回「用户自己存过的」地址；没存过就是空字符串（不回填脚本默认地址）。
    function savedCalcUrl() {
        try { return String(readCfg(CALC_URL_STORAGE_KEY) || '').trim(); } catch (_) { return ''; }
    }
    // 公会受限（非 KUNPO，或设置的公会名与游戏内公会名不一致）→ 与 applyGuildActionVisibility 同口径
    function guildRestricted() { return guildBlocked() || guildNameMismatch(); }
    // 「取消静默 / 打开静默」按钮的显隐与文案随状态切换：
    //   静默中 →「取消静默」；手动取消过（holdSilenceOff）→「打开静默」；其余 → 隐藏
    function updateResumeButton() {
        const btn = document.getElementById('kunpo-resume-btn');
        if (!btn) return;
        if (trialEndState.silenced) {
            btn.style.display = '';
            btn.textContent = '取消静默';
            btn.title = '试炼已结束判定后脚本整体静默；点击恢复脚本全部功能（本次会话内不再自动静默）';
        } else if (trialEndState.holdSilenceOff) {
            btn.style.display = '';
            btn.textContent = '打开静默';
            btn.title = '已手动取消静默；点击重新进入静默，自动结束判定同时恢复生效';
        } else {
            btn.style.display = 'none';
        }
    }
    function toggleSettingsForm() {
        state.ownerTests?.close();
        const form = state.settingsForm;
        if (!form) return;
        const willOpen = form.style.display === 'none';
        if (!willOpen) {
            form.style.display = 'none';
            clampPanelToViewport();     // 收起后面板变矮，重新钳制
            return;
        }
        const ins = state.settingsInputs || {};
        form.dataset.owner = String(state.character?.id || '');
        form.dataset.ownerName = currentCharacterName();
        const rows = state.settingsRows || {};
        // 打开设置前先刷新一次公会门控：确保「公会名不一致」判定用的是最新游戏内数据
        updateGuildGate(getGameState());
        const mismatch = guildNameMismatch();
        // 还没读到游戏内公会 → 无法判断是否匹配，按「需要填写」处理：全部显示并留空
        const needAll = mismatch || !guildGate.known;
        // 简洁界面：各项「自定义过（存过非空值）」才显示，仍用默认值的行隐藏。
        // 公会名不一致时无视此规则全部显示，方便逐项填入。
        const cfgCustom = function (base) {
            try { const v = readCfg(base); return !!(v && String(v).trim()); } catch (_) { return false; }
        };
        const nameCustom = cfgCustom(K_GUILD_NAME);
        const idCustom = cfgCustom(K_GUILD_ID);
        const urlCustom = !!savedCalcUrl();
        const showRow = function (row, customized) {
            if (row) row.style.display = (needAll || customized) ? '' : 'none';
        };
        // KUNPO 成员判定：游戏内公会名就是默认公会（KUNPO）才算。
        // 仅「配置与游戏内匹配」不算——其他公会的老数据角色同样会匹配，但不能隐藏他们的配置项。
        const kunpoMember = guildGate.known && !mismatch
            && String(guildGate.name || '').trim().toUpperCase() === String(GUILD_DEFAULTS.name).trim().toUpperCase();
        showRow(rows.name, !kunpoMember);
        showRow(rows.id, !kunpoMember);
        showRow(rows.url, !kunpoMember || urlCustom);
        // 回填：正常状态下显示行填当前值；需全部填写（不一致/未读到公会）或隐藏行一律置空
        //（置空可避免把全局键里别的角色存的值回填进来）
        const fill = function (input, customized, val) {
            if (input) input.value = (!needAll && customized) ? val : '';
        };
        fill(ins.name, !kunpoMember && nameCustom, guildConfig.name || '');
        fill(ins.id, !kunpoMember && idCustom, guildConfig.id ? String(guildConfig.id) : '');
        // 共享空间地址：存的值若与内置默认相同，视为「未自定义」，输入框留空（占位符已说明留空=用默认）
        const urlStored = savedCalcUrl();
        fill(ins.url, urlCustom && urlStored !== decodeCalcDefaultUrl(), urlStored);
        // COS 凭证：只有「本地存的值与内置默认不同」才回填；用默认值时留空，避免把内置值亮在输入框里
        const cosApiStored = String(readCfg(K_COS_API) || '').trim();
        const cosTokenStored = String(readCfg(K_COS_TOKEN) || '').trim();
        if (ins.cosApi) ins.cosApi.value = (cosApiStored && cosApiStored !== decodeCosApiBase()) ? cosApiStored : '';
        if (ins.cosToken) ins.cosToken.value = (cosTokenStored && cosTokenStored !== decodeCosToken()) ? cosTokenStored : '';
        const owner = document.getElementById('kunpo-settings-owner');
        if (owner) owner.textContent = '配置归属角色：' + (currentCharacterName() || '（未读取到角色名，将按全局保存）');
        const hintEl = document.getElementById('kunpo-settings-hint');
        if (hintEl) hintEl.textContent = needAll
            ? (mismatch
                ? '公会名与游戏内不一致：请逐项填入你的公会与地址，保存后生效。设置按角色名分别保存。'
                : '尚未读取到游戏内公会信息：如非 KUNPO 成员，请逐项填入公会与地址。')
            : (!kunpoMember
                ? '当前公会不是 KUNPO：全部配置项已显示，按需填写（留空项继续使用已保存的值）。'
                : '');
        // 「取消静默 / 打开静默」按钮按当前状态切换显隐与文案
        updateResumeButton();
        form.style.display = '';
        // 展开后面板会变高（尤其第一次打开、所有配置行都显示时）：
        // 下一帧再量一次真实高度并把面板拉回视口内，同时把表单滚到可见区域。
        clampPanelToViewport();
        requestAnimationFrame(function () {
            clampPanelToViewport();
            try { form.scrollIntoView({ block: 'nearest' }); } catch (_) { /* 老浏览器忽略 */ }
        });
    }
    function saveGuildSettings(name, idRaw, url) {
        try {
            writeCfg(K_GUILD_NAME, String(name || '').trim());
            writeCfg(K_GUILD_ID, String(idRaw || '').trim());
            const u = String(url || '').trim();
            if (u === '') clearCfg(CALC_URL_STORAGE_KEY);
            else if (/^https?:\/\//.test(u)) writeCfg(CALC_URL_STORAGE_KEY, u);
        } catch (_) {}
        loadGuildConfig();
        updateGuildGate(getGameState());
        applyGuildActionVisibility();
        if (state.settingsForm) state.settingsForm.style.display = 'none';
    }

    // ═══════════════════════════════════════════════════════════════════════
    // ══ 试炼结束检测（数据路线） + 结束后整体静默 ═════════════════════════
    // 触发时机：**每次进入公会试炼界面时判定一次**（不做周期轮询）。
    //   已完成 → 立即静默；未完成 → 拉取排刀并高亮。
    // 判定依据（按顺序）：
    //   ① 周期跨周：now ≥ 游戏下发的 weekStartAt + 7 天；
    //   ② DOM（实测可用）：试炼页卡片文本含「已完成」（'all' = 全部卡片都完成才算）；
    //   ③ 字段兜底：GameState 里出现「已完成/已结束/已领取」语义的真值字段。
    // 静默内容：停定时器、断开 MutationObserver、还原 MessageEvent 原生 getter
    //   （不再 hook 游戏 WS）、移除注入的 DOM 与监听。
    //
    // MilkywayIdle 的确切字段名尚未确认，这里先用「字段名模糊匹配」兜底，
    // 并在首次发现候选字段时 console 打印证据，方便后续把判定收紧到唯一字段。
    // 手动控制：localStorage.setItem('kunpo_trial_end_override','1'|'0') 或 __KUNPO.setOverride(true/false/null)
    // ═══════════════════════════════════════════════════════════════════════
    const TRIAL_END_OVERRIDE_KEY = 'kunpo_trial_end_override';
    const TRIAL_END_CHECK_MS = 30 * 1000;        // 检测间隔
    const TRIAL_END_START_DELAY_MS = 8 * 1000;   // 启动后延迟，等 GameState 就绪
    // 命中即代表"已结束"的字段名（真值才算，false/0 不算）
    const TRIAL_END_TRUE_FIELDS = Object.freeze([
        'isComplete', 'isCompleted', 'completed', 'complete', 'finished', 'isFinished', 'hasFinished',
        'ended', 'isEnded', 'hasEnded', 'resolved', 'isResolved', 'claimed', 'rewardClaimed',
        'trialComplete', 'trialCompleted', 'trialEnded', 'isTrialComplete', 'guildTrialComplete',
    ]);
    // status / state / phase 字段里代表"结束"的取值
    const TRIAL_END_STATUS_VALUES = Object.freeze([
        'complete', 'completed', 'finished', 'ended', 'resolved', 'claimed', 'done', 'closed',
    ]);
    // 试炼相关容器（含已知别名）
    const TRIAL_CONTAINER_KEYS = Object.freeze([
        'guildTrialDetailMap', 'guildTrialDetailDict', 'guildTrialMap', 'guildTrialDict',
        'guildTrialSignupLevelMap', 'guildTrialSignupLevelDict',
        'guildWeeklyTrialSet', 'weeklyGuildTrialSet',
        'guildTrialResultMap', 'guildTrialResultDict',
        'guildTrialRewardMap', 'guildTrialContributionMap',
    ]);
    // 仅记录、不用于判定的候选字段名片段
    const TRIAL_EVIDENCE_HINTS = Object.freeze(['complet', 'finish', 'ended', 'result', 'reward', 'claim']);
    // DOM 路线（已实测确认）：试炼卡片文本含「已完成」即该试炼已完成。
    // 规则：'any' = 任意 1 张卡已完成即判定结束（默认）；'all' = 页面上全部卡片都已完成才算。
    const TRIAL_END_DOM_MARKER = '已完成';
    const TRIAL_END_DOM_RULE = 'all';
    function detectTrialEndDom() {
        const cards = [...document.querySelectorAll(TRIAL_CARD_SELECTOR)];
        if (!cards.length) return { ended: false, done: 0, total: 0 };
        let done = 0;
        for (const c of cards) {
            if (String(c.textContent || '').indexOf(TRIAL_END_DOM_MARKER) >= 0) done++;
        }
        const need = (TRIAL_END_DOM_RULE === 'all') ? cards.length : 1;
        return { ended: done >= need, done: done, total: cards.length };
    }

    function shortJson(value) {
        try {
            const s = typeof value === 'string' ? value : JSON.stringify(value);
            return String(s == null ? '' : s).slice(0, 80);
        } catch (_) { return String(value).slice(0, 80); }
    }
    // 收集 GameState 里所有试炼相关对象：容器本身 + 容器中每一项
    function collectTrialObjects(gs) {
        const out = [];
        const pushContainer = (label, container) => {
            if (!container || typeof container !== 'object') return;
            if (container instanceof Map) {
                for (const [k, v] of container.entries()) if (v && typeof v === 'object') out.push([label + '[' + String(k) + ']', v]);
            } else {
                for (const [k, v] of Object.entries(container)) if (v && typeof v === 'object') out.push([label + '.' + k, v]);
                out.push([label, container]);
            }
        };
        if (!gs) return out;
        for (const key of Object.keys(gs)) {
            if (/trial/i.test(key)) pushContainer(key, gs[key]);
        }
        for (const key of TRIAL_CONTAINER_KEYS) pushContainer(key, gs[key]);
        return out;
    }
    function detectTrialEnd(gs) {
        const evidence = [];
        for (const [label, obj] of collectTrialObjects(gs)) {
            let entries;
            try { entries = Object.entries(obj); } catch (_) { continue; }
            for (const [key, raw] of entries) {
                const lower = String(key).toLowerCase();
                if (TRIAL_END_TRUE_FIELDS.indexOf(key) >= 0 || TRIAL_END_TRUE_FIELDS.some(f => f.toLowerCase() === lower)) {
                    if (raw === true || raw === 1 || raw === '1' || raw === 'true') {
                        return { ended: true, reason: label + '.' + key + ' = ' + shortJson(raw) };
                    }
                    continue;
                }
                if (/^(status|state|phase|stage)$/.test(lower) && typeof raw === 'string'
                    && TRIAL_END_STATUS_VALUES.indexOf(raw.toLowerCase()) >= 0) {
                    return { ended: true, reason: label + '.' + key + ' = ' + raw };
                }
                if (TRIAL_EVIDENCE_HINTS.some(h => lower.indexOf(h) >= 0)) {
                    evidence.push(label + '.' + key + ' = ' + shortJson(raw));
                }
            }
        }
        return { ended: false, reason: '', evidence: evidence.slice(0, 40) };
    }
    // 试炼周窗口：用游戏下发的周起点（weeklyGuildExperienceWeekStartAt / signupWeekStartAt）
    // 算出本周试炼周期 [start, start+7天(+guildTrialScheduleHourOffset)]。
    // 这是已确认存在的数据（不靠本地猜周五），跨周即代表本周试炼结束。
    function trialWeekWindow(gs) {
        try {
            const chars = gs && (gs.guildCharacterDict || gs.guildCharacterMap);
            const rows = chars instanceof Map ? [...chars.values()] : Object.values(chars || {});
            let start = NaN;
            for (const r of rows) {
                if (!r || typeof r !== 'object') continue;
                const raw = r.weeklyGuildExperienceWeekStartAt || r.signupWeekStartAt;
                if (!raw) continue;
                const t = Date.parse(raw);
                if (Number.isFinite(t)) start = Number.isFinite(start) ? Math.max(start, t) : t;
            }
            if (!Number.isFinite(start)) return null;
            const offsetHours = Number(gs && gs.guildTrialScheduleHourOffset);
            const shift = (Number.isFinite(offsetHours) && offsetHours >= -12 && offsetHours <= 12) ? offsetHours * 3600e3 : 0;
            return { start: start, end: start + 7 * 24 * 3600e3 + shift };
        } catch (_) { return null; }
    }
    function checkTrialEnd() {
        if (trialEndState.silenced || trialEndState.holdSilenceOff) return;   // 手动取消过静默 → 本会话不再自动静默
        let result = { ended: false, reason: '' };
        try {
            let override = null;
            try { override = localStorage.getItem(TRIAL_END_OVERRIDE_KEY); } catch (_) {}
            // 角色/公会未识别前不自动静默，避免提前卸载消息监听而永远等不到身份。
            if (override !== '1' && (!currentCharacterName() || !guildGate.known)) return;
            // 周四还没上传时保留可上传窗口；手动指定静默仍优先。
            if (override === '1') result = { ended: true, reason: '手动 override=1' };
            else if (override === '0') result = { ended: false, reason: '' };
            else {
                const gs = getGameState();
                if (gs) {
                    const w = trialWeekWindow(gs);
                    if (w && Date.now() >= w.end) {
                        result = {
                            ended: true,
                            reason: '试炼周期已结束（weekStart=' + new Date(w.start).toISOString()
                                + ' → end=' + new Date(w.end).toISOString() + '）',
                        };
                    } else {
                        result = detectTrialEnd(gs);
                    }
                }
                // DOM 路线（实测可用）：试炼页卡片文本含「已完成」。
                const dom = detectTrialEndDom();
                if (!result.ended && dom.ended) {
                    result = { ended: true, reason: '试炼页显示 ' + dom.done + '/' + dom.total + ' 张卡片已完成' };
                }
            }
        } catch (e) {
            return;
        }
        if (!result.ended) return;
        trialEndState.ended = true;
        trialEndState.reason = result.reason;
        silenceAll(result.reason);
    }
    // 每次「进入公会试炼界面」时执行一次（不做周期轮询）：
    //   已完成 → 立即静默；未完成 → 拉排刀并高亮（缓存新鲜则直接用），进入只提示一次。
    function onEnterTrialPage() {
        if (trialEndState.silenced) return;
        // 每次进入都清空去重标记 → 这一趟允许提示一次。
        // 以前只在「离开界面」时清空，一旦离开没被 DOM 观察器捕获，后面再进就永远不提示了。
        lastAnnouncedText = '';
        updateGuildGate(getGameState());
        if (guildBlocked()) { announceAssignment('当前公会不是 ' + guildConfig.name + '，排刀高亮已停用', true); return; }
        checkTrialEnd();
        if (trialEndState.silenced) return;
        void refreshAssignment({ force: false }).then(function () {
            if (trialEndState.silenced || !assignmentState.doc) return;
            renderAssignmentUi({ announce: true });
        });
    }
    function stopTrialEndWatch() {
        clearInterval(trialEndState.watchTimer);
        trialEndState.watchTimer = 0;
    }
    // 试炼已结束 → 停止试炼相关监听并收起面板，保留K图标入口
    function silenceAll(reason) {
        if (trialEndState.silenced) return;
        state.profOpening?.cancel();
        trialEndState.silenced = true;
        trialEndState.ended = true;
        trialEndState.reason = reason || '';
        try {
            stopTrialEndWatch();
            cleanupStatusPolling();                       // 1 秒一次的行业/配装轮询
            if (assignmentState.pollTimer) { clearInterval(assignmentState.pollTimer); assignmentState.pollTimer = null; }
            clearTimeout(assignmentState.timer); assignmentState.timer = 0;
            if (assignmentState.observer) { assignmentState.observer.disconnect(); assignmentState.observer = null; }
            // 还原 MessageEvent 原生 getter → 不再 hook 游戏 WebSocket
            if (originalMessageDataGetter) {
                const d = Object.getOwnPropertyDescriptor(MessageEvent.prototype, 'data');
                if (d && d.get && d.get !== originalMessageDataGetter) {
                    Object.defineProperty(MessageEvent.prototype, 'data', Object.assign({}, d, { get: originalMessageDataGetter }));
                }
            }
            if (uiResizeHandler) { window.removeEventListener('resize', uiResizeHandler); uiResizeHandler = null; }
            clearAssignmentUi();                          // 移除卡片高亮、角标和配装预览
            // 保留 K 图标：移除排刀样式与 toast，收起面板，点击图标仍可展开
            ['#kunpo-assignment-style', '#kunpo-assignment-toast'].forEach(function (sel) {
                const n = document.querySelector(sel);
                if (n && n.parentNode) n.parentNode.removeChild(n);
            });
            if (state.uiRoot) state.uiRoot.dataset.collapsed = 'true';
            if (state.panelEl) state.panelEl.style.display = 'none';
            if (state.iconButton) {
                state.iconButton.style.display = '';
                state.iconButton.title = '试炼已完成，脚本已静默\n拖动移动位置；点击展开面板';
            }
            if (state.statusText) state.statusText.textContent = '试炼已完成，脚本已静默';
            clearTimeout(assignmentToastTimer);
            // 清理后给出静默反馈
            showAssignmentToast('试炼已完成，关闭排刀高亮');
        } catch (e) {
            console.warn('[KUNPO] 静默过程异常：', e);
        }
    }
    function resumeFromSilence() {
        if (!trialEndState.silenced) return;
        trialEndState.silenced = false;
        trialEndState.ended = false;
        trialEndState.reason = '';
        trialEndState.evidenceLogged = false;
        assignmentState.doc = null;
        assignmentState.fetchedAt = 0;
        assignmentState.cardsPresent = false;
        lastAnnouncedText = '';
        // 图标保留场景下 boot()→mountExportUi() 会因已挂载而跳过，这里手动还原静默时改掉的 UI 状态
        if (state.iconButton) state.iconButton.title = 'KUNPO 试炼专用：等待人物数据\n拖动移动位置；点击展开面板';
        if (state.statusText) state.statusText.textContent = '等待人物数据';
        if (state.uiRoot && !uiResizeHandler) {
            uiResizeHandler = () => {
                if (!state.uiRoot) return;
                if (state.uiRoot.dataset.collapsed === 'true') {
                    placeIcon(readUiPosition());
                } else {
                    const rect = state.panelEl.getBoundingClientRect();
                    const p = clampUiPosition(
                        { x: parseFloat(state.uiRoot.style.left), y: parseFloat(state.uiRoot.style.top) },
                        rect.width,
                        rect.height,
                    );
                    state.uiRoot.style.left = `${p.x}px`;
                    state.uiRoot.style.top = `${p.y}px`;
                }
            };
            window.addEventListener('resize', uiResizeHandler);
        }
        hookWebSocketMessages();
        boot();
    }

    // ═══════════════════════════════════════════════════════════════════════
    // ══ 版本检查：拉取远程脚本头部的 @version，落后时页面内横幅提醒 ═════════
    // 脚本管理器（Tampermonkey 等）的自动更新是静默后台完成的，用户可能长期
    // 停留在旧版；这里主动对比远程版本并弹出可点击横幅，引导用户前往更新。
    // 主源 raw.githubusercontent.com 失败时回退 jsDelivr 镜像（部分地区直连
    // GitHub raw 不稳定）。自动检查每天最多一次；用户关闭横幅后，同一版本
    // 不再重复打扰，直到更新的版本发布。
    // ═══════════════════════════════════════════════════════════════════════
    const UPDATE_CHECK_KEY = 'kunpo_update_last_check';
    const UPDATE_DISMISS_KEY = 'kunpo_update_dismissed';
    const UPDATE_CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;
    // 注意：必须指向「极简版」自己的文件（与头部 @downloadURL 同路径）。
    // 之前误指向正式版 KUNPO试炼专用.user.js，导致拿正式版的 1.1.x 与极简版的 0.0.x 比较，
    // 极简版永远弹「有新版本」。
    const UPDATE_PRIMARY_URL = 'https://raw.githubusercontent.com/Chen19970809/MWI_Trial_Calculator/refs/heads/main/KUNPO%E8%AF%95%E7%82%BC%E4%B8%93%E7%94%A8%E6%9E%81%E7%AE%80%E7%89%88.user.js';
    const UPDATE_FALLBACK_URL = 'https://cdn.jsdelivr.net/gh/Chen19970809/MWI_Trial_Calculator@main/KUNPO%E8%AF%95%E7%82%BC%E4%B8%93%E7%94%A8%E6%9E%81%E7%AE%80%E7%89%88.user.js';
    // 语义化版本比较：'1.2.10' > '1.2.9'，缺段按 0 补齐，忽略非数字后缀。
    function compareVersions(a, b) {
        const pa = String(a).split('.').map(s => parseInt(s, 10) || 0);
        const pb = String(b).split('.').map(s => parseInt(s, 10) || 0);
        const len = Math.max(pa.length, pb.length);
        for (let i = 0; i < len; i++) {
            const d = (pa[i] || 0) - (pb[i] || 0);
            if (d !== 0) return d > 0 ? 1 : -1;
        }
        return 0;
    }
    // 只解析 ==UserScript== 元数据块里的 @version，避免误匹配正文。
    function remoteVersionFromMeta(text) {
        const head = String(text || '').split('// ==/UserScript==')[0] || '';
        const m = head.match(/@version\s+([^\s\r\n]+)/);
        return m ? m[1] : null;
    }
    function showUpdateBanner(remoteVersion, installUrl) {
        if (document.getElementById('kunpo-update-banner')) return;
        const el = document.createElement('div');
        el.id = 'kunpo-update-banner';
        el.style.cssText = 'position:fixed;top:12px;right:12px;z-index:2147483647;display:flex;align-items:center;gap:10px;padding:10px 14px;border-radius:10px;background:rgba(20,26,44,.97);color:#eef3ff;border:1px solid #d8a44f;font:600 12px/1.4 system-ui,sans-serif;box-shadow:0 6px 18px rgba(0,0,0,.45)';
        const info = document.createElement('span');
        info.textContent = 'KUNPO 脚本有新版本：' + remoteVersion + '（当前 ' + SCRIPT_VERSION + '）';
        const go = document.createElement('a');
        go.textContent = '前往更新';
        go.href = installUrl;
        go.target = '_blank';
        go.rel = 'noopener';
        go.style.cssText = 'color:#8fc3ff;font-weight:700;text-decoration:underline;cursor:pointer;white-space:nowrap';
        const close = document.createElement('span');
        close.textContent = '×';
        close.title = '本次忽略该版本';
        close.style.cssText = 'cursor:pointer;font:700 16px/1 system-ui;color:#c3d2f2;padding:0 2px';
        close.addEventListener('click', function () {
            try { localStorage.setItem(UPDATE_DISMISS_KEY, remoteVersion); } catch (_) {}
            el.remove();
        });
        el.appendChild(info);
        el.appendChild(go);
        el.appendChild(close);
        document.body.appendChild(el);
    }
    async function checkForUpdate(opts) {
        const force = !!(opts && opts.force);
        if (!force) {
            let last = 0;
            try { last = Number(localStorage.getItem(UPDATE_CHECK_KEY)) || 0; } catch (_) {}
            if (Date.now() - last < UPDATE_CHECK_INTERVAL_MS) return;
        }
        try { localStorage.setItem(UPDATE_CHECK_KEY, String(Date.now())); } catch (_) {}
        let remoteVersion = null;
        let installUrl = UPDATE_PRIMARY_URL;
        const r1 = await httpGet(UPDATE_PRIMARY_URL);
        if (r1.status >= 200 && r1.status < 300) {
            remoteVersion = remoteVersionFromMeta(r1.responseText || '');
        } else {
            const r2 = await httpGet(UPDATE_FALLBACK_URL);
            if (r2.status >= 200 && r2.status < 300) {
                remoteVersion = remoteVersionFromMeta(r2.responseText || '');
                installUrl = UPDATE_FALLBACK_URL;
            }
        }
        if (!remoteVersion) {
            if (force) showAssignmentToast('检查更新失败：无法获取远程版本');
            return;
        }
        if (compareVersions(remoteVersion, SCRIPT_VERSION) > 0) {
            let dismissed = '';
            try { dismissed = localStorage.getItem(UPDATE_DISMISS_KEY) || ''; } catch (_) {}
            if (!force && dismissed === remoteVersion) return;
            showUpdateBanner(remoteVersion, installUrl);
            if (force) showAssignmentToast('发现新版本：' + remoteVersion);
        } else if (force) {
            showAssignmentToast('已是最新版本：' + SCRIPT_VERSION);
        }
    }

    function boot() {
        checkLastSeenVersion();   // 版本升级弹窗（全局，所有角色共用一条记录）
        mountExportUi();
        startThursdayAutoUpload();
        initAssignment();
        void checkForUpdate();
    }

    if (window.__mwiSingleCleanup) window.__mwiSingleCleanup();
    window.__mwiSingleCleanup = cleanupScriptTimers;
    window.addEventListener('beforeunload', cleanupScriptTimers);

    function safeBoot() {
        try { boot(); } catch (e) { console.error('[KUNPO] 初始化失败：', e); }
    }
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', safeBoot, { once: true });
    } else {
        safeBoot();
    }
})();
