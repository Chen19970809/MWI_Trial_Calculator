// ==UserScript==
// @name         KUNPO试炼专用
// @namespace    https://www.milkywayidle.com/
// @version      1.2.2
// @description  上传等级、成就、房屋、迷宫配装、神龛到计算器
// @author       MonsterFC、MusoAlpha、KUNPO成员测试
// @license      MIT
// @match        https://www.milkywayidle.com/*
// @match        https://www.milkywayidlecn.com/*
// @run-at       document-start
// @grant        GM_registerMenuCommand
// @grant        GM_xmlhttpRequest
// @grant        GM.xmlHttpRequest
// @downloadURL  https://raw.githubusercontent.com/Chen19970809/MWI_Trial_Calculator/refs/heads/main/KUNPO%E8%AF%95%E7%82%BC%E4%B8%93%E7%94%A8.user.js
// @updateURL    https://raw.githubusercontent.com/Chen19970809/MWI_Trial_Calculator/refs/heads/main/KUNPO%E8%AF%95%E7%82%BC%E4%B8%93%E7%94%A8.user.js
// @homepageURL https://github.com/Chen19970809/MWI_Trial_Calculator

// @connect      1315858741-5moib0woaa.ap-shanghai.tencentscf.com
// @connect      raw.githubusercontent.com
// @connect      cdn.jsdelivr.net
// ==/UserScript==

(function () {
    'use strict';

    // BEGIN USER MAINTAINED INFO
    // ══ 手动维护区：版本号、更新内容、DIY 插件分享 ══
    // 发布时请同时修改文件头 @version 和下方 SCRIPT_VERSION。
    const SCRIPT_VERSION = '1.2.2';
    // Performance revision for the 1.1.1 release.
    const PERFORMANCE_REVISION = '2026-09-30.1';

    // ── 更新日志：key = 版本号，value = 中文更新内容；发新版本时在顶部加一条即可 ──
    const CHANGELOG = {
        '1.2.2': '1. 在公会试炼查看本人的战斗排刀配装，核对装备、符石、技能和触发条件后手动穿戴。电脑端内嵌在左侧，手机浮窗可跨页查看、拖动、缩放和关闭。\n'
            + '2. 同步符石库存、当前镶嵌和各套配装的独立镶嵌。取消指定试炼配装后保留该选择。\n'
            + '3. 技能和光环图标优先复用游戏资源，缺图时保留技能名。\n'
            + '4. 「插件分享」分为常用插件分享和 DIY 分享，共用每日缓存。',
        '1.2.1': '1. 手动上传配装与自动上传使用相同规则，已指定或唯一匹配时同步试炼配装 ID。其余情况先上传资料，再弹窗选择，多套匹配时只列匹配项。\n'
            + '2. 能从柆雨仓库完整还原的生活配装改用引用。强化或装备有差异时保留原配装，仓库未同步时仍上传完整生活配装。\n'
            + '3. 打开网页模拟器前核对会长身份，包括国内直连入口。',
        '1.2.0': '1. 「试炼设置」可预览战斗配装、查看出战职业推荐并按改动上传。读取期间防止重复打开。\n'
            + '2. 自动上传优先同步指定配装。未指定时，名称含「试炼」「公会」「工会」且只匹配一套就自动选用。其余情况先上传资料，再弹窗选择，选中即单独上传配装 ID。\n'
            + '3. 柆雨快照新增腰带和符石，迷宫怪物共用战斗配装时按 ID 引用。\n'
            + '4. 会长可在「测试」中启用「显示排刀」和「触发自动上传」。',
        '1.1.10': '动作页面显示库存新增永恒神圣奶牛、空灵光辉纤维、远古奥秘树，分别显示永恒牛奶、空灵纤维和远古原木的库存。',
        '1.1.9': '移除柆雨仓库上传开关。手动上传配装和周四自动上传时，默认将本角色的仓库数据同步到公会云端。保存设置仅在本机生效。',
        '1.1.8': 'DIY插件分享改为云端配置；按北京时间每日缓存，支持重新拉取；试炼计算器新增分享管理',
        '1.1.7': '周四提醒和强制弹窗改为每周四自动上传一次',
        '1.1.6': '1.新增《允许上传仓库数据到柆雨模拟器》！！！默认关闭、按角色授权'
            + '2.仅上传本人信息，由云函数核对管理员名单并合并，不再同时处理全部成员信息'
            + '2.按角色缓存本人排刀与全员光环，比较云端版本不一致才更新，新增《删除所有缓存》菜单'
            + '3.试炼资料仅上传十种生活迷宫配装，不再附带怪物房间配装；柆雨模拟器独立数据保持不变',
        '1.1.5': '1. fix bug，非KUNPO角色误上传',
        '1.1.4': '1. 修复周四上传提醒偶发不展开：补充数据就绪、跨日及返回页面检查；按角色核对上传记录；自动静默不再挡住上传提醒\n'
            + '2.内嵌全部45个技能与光环图标，移除外部图标服务器依赖；图标异常时保留提示',
        '1.1.3': '1. 周四强制打开窗口提醒成员更新配装\n'
            + '2. 重新排列按钮图标\n'
            + '3. 职业管理',
        '1.1.2': '1. DIY插件新增极简版，不喜欢过多功能或者游戏卡顿的伙伴可以前往下载\n'
            + '2. fix bug 过期排刀仍然高亮\n'
            + '3. 计算器预设\n'
            + '4. TODO 职业\n',
        '1.1.1': '1. 新增DIY插件分享，可以方便的下载群友DIY升级的插件\n'
            + '2. 上传神龛，后续模拟试炼使用真实神龛数据\n'
            + '3. 地牢光环推荐支持固定无敌、复活，鼠标悬停可查看角色所有光环等级\n'
            + '4. 新增显示升级时间，技能提示框显示升级所需/具体时间，默认不启用\n'
            + '5. 新增显示动作页面库存，默认不启用\n'
            + '6. 性能优化：失败请求退避、避免库存与排刀重复刷新、缓存配装与光环定位、降低监听和内存开销',
        '1.1.0': '1. 实现战斗试炼同职业不同怪物分别配置技能\n'
            + '2. 新增未参加战斗试炼的提示\n'
            + '3. fix bug 技能配置不显示 ',
        '1.0.9': '1. 修复CN网站因排行榜徽章导致的卡死\n'
            + '2. 折叠老版本更新日志\n'
            + '3. 作者栏新增成员\n'
            + '4. 删除打开计算器按钮（数据安全问题无法开放使用）',
        '1.0.8': '1. 面板显示上次上传配装时间\n'
            + '2. 每周四显示上传提醒（当天已上传则不提示）\n'
            + '3. 显示数据拉取状态\n'
            + '4. 主面板显示当前版本号\n'
            + '5. 每次更新后显示更新内容',
        '1.0.7': '1.减少数据拉取次数\n'
            + '2. 隐藏手动显示排刀按钮（改自动了）\n'
            + '3. 本地存储云函数地址和口令，下次更新后隐藏，需要手动填',
        '1.0.6': '1.数据后台迁移到腾讯COS',
        '1.0.4': '1.上传配装中新增光环数据\n'
            + '2. 会内组队光环推荐',
        '1.0.3': '1.新增日志\n'
            + '2. 适配大小\n'
            + '3. KUNPO成员简洁设置界面',
        '1.0.2': '1. 新增设置-更新日志\n'
            + '2. 面板新增《打开组队文档》《检查脚本更新》按钮\n'
            + '3. 设置新增「组队文档地址」，公会名不一致时各跳转按钮不再回退内置默认地址\n'
            + '4. 静默后 K 图标可点开面板；设置内新增「取消静默 / 打开静默」切换\n'
            + '5. 公会名与游戏内不一致时仅保留「⚙ 设置」，且设置表单不回填默认值',
        '1.0.1': '1. 新增公会校验：非 KUNPO 公会停用排刀高亮并给出提示\n'
            + '2. 设置按角色名隔离保存（一台电脑多角色互不影响）\n'
            + '4. 试炼结束后自动静默',
        '1.0.0': '1. 新增光环发布\n'
            + '2. 试炼结束后自动静默，可经控制台恢复',
        '0.0.5': '新增光环发布，特殊光环携带有trigger提醒' ,
        '0.0.3': '新增设置表单，可填写新公会name、后台数据地址' ,
        '0.0.2': '新增功德 + 1按钮，仅在会长与将军显示，点击后计数并显示功德 + 1' ,
        '0.0.1': '首个版本，功能说明：'
            + '1. 上传配装：在有外网环境时点击可一件上传配装等级/成就/房屋/迷宫配装/神龛到数据后台，无需额外操作 \n'
            + '2. 打开试炼计算器按钮可弹出计算器页面\n'
            + '3. 游戏内显示排刀高亮：打开公会试炼页面自动显示应参加的项目\n'
            + '4. 技能面板：根据职业显示推荐使用的技能',
    };

    // ═══════════════════════════════════════════════════════════════════════
    // ══ DIY插件分享：云端配置优先，下面 DIY_SHARE_ITEMS 仅作离线/未初始化兜底 ══════════════════
    // 每个条目三个变量：
    //   name    第一行名称（大字体显示，点击名称跳转到 url）
    //   url     下载链接（新标签页打开）
    //   content 第二行 DIY 内容（标准字体，支持 \n 换行）
    // 示例里是三个占位条目，直接改 name / url / content 或增删条目即可。
    // ═══════════════════════════════════════════════════════════════════════
    const DIY_SHARE_ITEMS = Object.freeze([
        {
            name: 'KUNPO试炼专用极简版',
            url: 'https://github.com/Chen19970809/MWI_Trial_Calculator/raw/refs/heads/main/KUNPO%E8%AF%95%E7%82%BC%E4%B8%93%E7%94%A8%E6%9E%81%E7%AE%80%E7%89%88.user.js',
            content: '-除了上传排刀功能外没有多余功能\n',
        },
        {
            name: '铁牛计算器',
            url: 'https://raw.githubusercontent.com/RERoger/mwi-calculator/main/dist/mwi-calculator.user.js',
            content: '-支持点击计算器缺口面板中的物品自动跳转至动作面板，并自动输入数量\n'
                + '-支持输入本地其他角色UID一键复制物品列表\n'
                + '-支持输入多个关键词以空格隔开搜索（如超级 咖啡）\n'
                + '-取消勾选物品颜色区分显示\n'
                + '-支持整个大类添加物品',
        },
        {
            name: '铁牛计算器-预设版',
            url: 'https://raw.githubusercontent.com/Chen19970809/MWI_Trial_Calculator/refs/heads/main/mwi-calculator.user.js',
            content: '-在上面版本中额外做了预设\n'
                + '-预设\n'
                + '-配装页面生成配装预设(吃喝)\n'
                + '-可以按比例监测预设，低与比例提醒\n'
                + '-配合剪切板云存储数据一键导入导出计算器缓存\n'
                + '-新增计算代币、精炼碎片所需箱子\n'
                + '-新增“开箱关键字”\n',
        },
        {
            name: 'shykai战斗模拟器导入_改',
            url: 'https://raw.githubusercontent.com/Chen19970809/MWI_Trial_Calculator/refs/heads/main/MWI-Importer-%E6%94%B9.user.js',
            content: '-原插件功能：支持导入神龛、迷宫升级\n'
                + '-不用进战斗即可导入\n'
                + '-支持导入选了配装的配装（即使他穿着生活装）\n'
                + '-配装页面支持导出、导入模拟数据\n'
                + '-支持自动查看队员数据、快捷打开柆雨模拟器\n'
                + '-支持原模拟器页面对比模拟数据并同时修改配装\n',
        },
    ]);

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
    const K_DOC_URL = 'kunpo_doc_url';           // 组队文档地址（《打开组队文档》跳转；留空=用内置默认地址）
    const K_CN_DIRECT = 'kunpo_cn_direct';       // 国内直连（勾选后《打开计算器》改跳 EdgeOne 国内镜像地址）
    const K_AURA_RECO = 'kunpo_aura_reco';       // 光环推荐（勾选后在队伍页面显示《光环优先级》按钮）
    const K_MANUAL_PLAN = 'kunpo_manual_plan';   // 手动显示排刀（'1' 才在面板上显示《显示排刀》按钮，默认不显示）
    const K_SHOW_UPGRADE_TIME = 'kunpo_show_upgrade_time'; // 显示升级时间（'1' 启用：技能提示框显示升级所需/具体时间，默认不启用）
    const K_SHOW_ACTION_STOCK = 'kunpo_show_action_stock'; // 动作页面显示库存（'1' 启用：动作按钮右下角显示对应物品库存，默认不启用）
    const K_TEST_AUTO_UPLOAD = 'kunpo_show_test_auto_upload';
    const K_LAST_UPLOAD = 'kunpo_last_upload';   // 上次成功上传配装的时间戳（毫秒），用于面板提示
    // 上次见过的脚本版本。全局键（所有角色共用，不按角色隔离）。
    // 游戏启动时：内置版本 > 记录版本 → 弹窗显示区间内的更新内容，并把记录更新为当前版本。
    const K_LAST_SEEN_VERSION = 'kunpo_last_seen_version';
    const K_COS_API = 'kunpo_cos_api';           // 云函数地址（COS 通道；留空则用内置默认值）
    const K_COS_TOKEN = 'kunpo_cos_token';       // 云函数访问口令 X-Auth（留空则用内置默认值）
    const K_AURA_PRIORITY = 'kunpo_aura_priority'; // 光环优先级（5 个槽位，元素为 AURA_MAP 键或 '' 表示不参与）
    const K_AURA_MANUAL = 'kunpo_aura_manual';     // 光环手动录入（{成员名: {AURA_MAP键: 等级}}，服务器未上传时兜底）
    const K_AURA_FIXED = 'kunpo_aura_fixed';       // 复活/无敌固定勾选（{成员名: 'revive'|'invincible'}，每人最多一个）


    const CALC_URL_STORAGE_KEY = 'mwi_trial_calc_url';
    const CALC_URL_XOR_KEY = 0x5A;
    // 国内直连镜像（EdgeOne Pages 国内边缘节点）：勾选《国内直连》后《打开计算器》跳这里
    const CALC_CN_URL = 'https://mwi-calculator-925poyd7.zh-cn.edgeone.cool/';
    const CALC_DEFAULT_URL_ENC = Object.freeze([50,46,46,42,41,96,117,117,57,50,63,52,107,99,99,109,106,98,106,99,116,61,51,46,50,47,56,116,51,53,117,23,13,19,5,14,40,51,59,54,5,25,59,54,57,47,54,59,46,53,40,117,101,61,47,51,54,62,103,17,15,20,10,21,124,56,51,52,103,108,59,108,109,107,108,105,105,60,111,60,110,59,60,111,63,104,99,57,108,56,98,98,57,124,42,45,62,103,98,104,109,104,98,106,105,99,110]);
    const TEAM_DOC_DEFAULT_URL_ENC = Object.freeze([50,46,46,42,41,96,117,117,62,53,57,41,116,43,43,116,57,53,55,117,41,50,63,63,46,117,30,8,55,62,110,12,13,42,111,15,18,0,16,0,28,8,46,101,52,53,5,42,40,53,55,53,46,51,53,52,103,107,124,51,41,5,56,54,59,52,49,5,53,40,5,46,63,55,42,54,59,46,63,103,56,54,59,52,49,124,46,59,56,103,24,24,106,98,16,104]);
    function decodeXorUrl(enc) {
        let s = '';
        for (let i = 0; i < enc.length; i++) {
            s += String.fromCharCode(enc[i] ^ CALC_URL_XOR_KEY);
        }
        return s;
    }
    function decodeCalcDefaultUrl() { return decodeXorUrl(CALC_DEFAULT_URL_ENC); }
    function decodeDocDefaultUrl() { return decodeXorUrl(TEAM_DOC_DEFAULT_URL_ENC); }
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

    // ── 光环数值表（光环推荐用，键与 AURA_MAP 一致）─────────────────────
    // base      : 光环基础数值
    // growth    : 每级成长数值
    // attr      : 影响属性（可以为空 ''，如复活/无敌这类无属性加成的光环）
    // attrGrowth: 每级影响属性成长值（attr 为空时填 null）
    // 数值待补充的光环词条保持 null/''，等后续上传数据后直接填入即可。
    const AURA_STATS = Object.freeze({
        revive:     { label: '复活', base: null, growth: null, attr: '', attrGrowth: null },
        insanity:   { label: '疯狂', base: null, growth: null, attr: '', attrGrowth: null },
        invincible: { label: '无敌', base: null, growth: null, attr: '', attrGrowth: null },
        speed:      { label: '速度光环', base: 3, growth: 0.06, attr: '攻击', attrGrowth: 0.005 },
        guardian:   { label: '守护光环', base: 5, growth: 0.1, attr: '防御', attrGrowth: 0.005 },
        physical:   { label: '物理光环', base: 4,    growth: 0.08, attr: '近战', attrGrowth: 0.005 },
        critical:   { label: '暴击光环', base: 2, growth: 0.04, attr: '远程', attrGrowth: 0.005 },
        elemental:  { label: '元素光环', base: 6, growth: 0.12, attr: '魔法', attrGrowth: 0.005 },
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

    function isKunpoNode(node) {
        const el = node && (node.nodeType === 1 ? node : node.parentElement);
        return !!(el && el.closest && el.closest('[id^="kunpo-"], [class*="kunpo-"]'));
    }
    function hasGameMutation(records) {
        return records.some(function (r) {
            if (isKunpoNode(r.target)) return false;
            if (r.type !== 'childList') return true;
            return [...r.addedNodes, ...r.removedNodes].some(n => !isKunpoNode(n));
        });
    }
    function createScopedUiObserver(selector, callback, options) {
        let roots = [];
        let stopped = false;
        const content = new MutationObserver(function (records) {
            if (!stopped && hasGameMutation(records)) callback(records);
        });
        const relevantNode = function (n) {
            return n.nodeType === 1 && !isKunpoNode(n) &&
                (n.matches(selector) || !!n.querySelector(selector));
        };
        const bind = function () {
            content.disconnect();
            roots = Array.from(document.querySelectorAll(selector));
            roots.forEach(r => content.observe(r, options || { childList: true, subtree: true }));
        };
        const lifecycle = new MutationObserver(function (records) {
            if (stopped) return;
            const changed = records.some(r => !isKunpoNode(r.target) &&
                [...r.addedNodes, ...r.removedNodes].some(relevantNode));
            if (!changed) return;
            bind();
            callback(records);
        });
        bind();
        lifecycle.observe(document.body, { childList: true, subtree: true });
        return { disconnect() { stopped = true; content.disconnect(); lifecycle.disconnect(); roots = []; } };
    }
    const jsonReadCache = new Map();
    function readJsonCached(key, fallback) {
        try {
            const raw = localStorage.getItem(key);
            const hit = jsonReadCache.get(key);
            if (hit && hit.raw === raw) return hit.value;
            const value = raw ? JSON.parse(raw) : fallback;
            if (jsonReadCache.size >= 12 && !jsonReadCache.has(key)) jsonReadCache.delete(jsonReadCache.keys().next().value);
            jsonReadCache.set(key, { raw, value });
            return value;
        } catch (_) { return fallback; }
    }
    const loadoutCache = { gs: null, settings: null, dict: null, items: null, revision: -1, at: 0, data: null };
    let inventoryRevision = 0;
    let loadoutStatusTimer = 0;
    function scheduleLoadoutStatus() {
        if (loadoutStatusTimer) return;
        loadoutStatusTimer = setTimeout(function () { loadoutStatusTimer = 0; refreshLoadoutStatus(); }, 100);
    }
    const assignmentRenderCache = { sig: '', cards: [], nodes: [], message: '' };
    function trialGameText(card) {
        const walker = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
        let node, text = '';
        while ((node = walker.nextNode())) if (!isKunpoNode(node)) text += node.textContent;
        return text;
    }
    function assignmentInputsUnchanged(cards, expired, loadoutText) {
        const sig = JSON.stringify([assignmentState.doc, currentCharacterName(), loadoutText, expired,
            cards.map(c => [c.getAttribute('data-trial-hrid'), trialGameText(c),
                Array.from(c.querySelectorAll('use')).map(u => u.getAttribute('href') || u.getAttribute('xlink:href'))])]);
        const unchanged = sig === assignmentRenderCache.sig && cards.length === assignmentRenderCache.cards.length &&
            cards.every((c, i) => c === assignmentRenderCache.cards[i]) &&
            assignmentRenderCache.nodes.every(n => n.isConnected) && !!document.getElementById('kunpo-assignment-style');
        return { sig, unchanged };
    }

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
            // 光环推荐诊断：在组队页面执行 __KUNPO.auraDiag()，打印 syncAuraRecoInfo 的每个判定条件，
            // 定位信息块被哪个静默分支拦住（开关/容器/编辑模式误判/名字数不齐/槽位根解析失败/服务器数据缺失）。
            auraDiag() {
                const c = document.querySelector('[class*="Party_page"]') || document.querySelector('[class^="Party_"]');
                console.log('【① 容器】', c ? c.className : 'NULL（找不到 Party 容器 → 必然无信息块）');
                console.log('【② 开关 auraRecoEnabled】', auraRecoEnabled());
                console.log('【③ partyEditMode()】', partyEditMode(), '（true=判定成编辑/创建页 → 信息块被移除）');
                try {
                    const ctrls = c ? Array.from(c.querySelectorAll('input,select,textarea')) : [];
                    console.log('【④ 容器内表单控件】', ctrls.length, ctrls.slice(0, 6).map(function (e) {
                        return e.tagName + (e.type ? '[' + e.type + ']' : '') + '.' + String(e.className || '').slice(0, 40);
                    }));
                } catch (_) {}
                try {
                    const names = collectPartyMemberNames();
                    const nameEls = c ? auraNameElements(c) : [];
                    console.log('【⑤ members】', names.length, names);
                    console.log('【⑥ nameEls】', nameEls.length, '（⑤⑥ 不相等或为 0 → 直接移除信息块）');
                    if (c && nameEls.length) {
                        const roots = nameEls.map(function (el) { return auraSlotRootFor(el, c, nameEls); });
                        console.log('【⑦ slotRoot 解析】', roots.map(function (r) { return r ? 'ok' : 'FAIL'; }),
                            '（有 FAIL → 对应成员不插信息块）');
                    }
                } catch (e) {
                    console.log('【⑤~⑦ 异常】', e && e.message ? e.message : e);
                }
                console.log('【⑧ 服务器光环数据 auraServer.byName】',
                    auraServer.byName ? (Object.keys(auraServer.byName).length + ' 人') : 'null（本会话还没拉到共享空间数据）');
            }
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
        partyInfo: null,    // WS init_character_data/party_updated 携带的队伍信息（partySlotMap）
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
            if (state.statusText.textContent !== text) state.statusText.textContent = text;
            const color = STATUS_KIND_COLORS[kind] || STATUS_KIND_COLORS.idle;
            if (state.statusText.dataset.kind !== kind) { state.statusText.style.color = color; state.statusText.dataset.kind = kind; }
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
        // 《插件分享》：与「⚙ 设置」同级的按钮，点击弹出分享窗口。
        // 两组条目在试炼计算器“插件分享管理”中维护，共用每日缓存。
        const diyBtn = document.createElement('button');
        diyBtn.type = 'button';
        diyBtn.textContent = '插件分享';
        diyBtn.title = '查看常用插件和 DIY 插件的下载地址与说明';
        Object.assign(diyBtn.style, {
            border: '0',
            borderRadius: '7px',
            padding: '6px 9px',
            background: '#344879',
            color: '#fff',
            cursor: 'pointer',
            font: '600 12px/1 system-ui, sans-serif',
        });
        diyBtn.addEventListener('click', () => showDiyShareModal());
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
        // 「打开计算器」：不发送数据，仅跳转；非 KUNPO 公会时仍可点（单独存放，不进 actionButtons）
        const calcBtn = document.createElement('button');
        calcBtn.type = 'button';
        calcBtn.textContent = '打开计算器';
        calcBtn.title = '在新标签页打开试炼计算器（不发送任何数据）';
        Object.assign(calcBtn.style, {
            border: '0',
            borderRadius: '7px',
            padding: '6px 9px',
            background: '#2f7bff',
            color: '#fff',
            cursor: 'pointer',
            font: '600 12px/1 system-ui, sans-serif',
        });
        calcBtn.addEventListener('click', () => openCalculator());
        // 《打开组队文档》：新标签页打开腾讯文档组队安排表（不发送任何数据，与「打开计算器」同级别，不进 actionButtons）
        const docBtn = document.createElement('button');
        docBtn.type = 'button';
        docBtn.textContent = '打开组队文档';
        docBtn.title = '在新标签页打开腾讯文档的组队安排表';
        Object.assign(docBtn.style, {
            border: '0',
            borderRadius: '7px',
            padding: '6px 9px',
            background: '#344879',
            color: '#fff',
            cursor: 'pointer',
            font: '600 12px/1 system-ui, sans-serif',
        });
        docBtn.addEventListener('click', () => openTeamDoc());
        // 《检查报名》：仅会长可见，弹出报名与排刀不一致列表
        const signupBtn = document.createElement('button');
        signupBtn.type = 'button';
        signupBtn.textContent = '检查报名';
        signupBtn.title = '对比游戏内真实报名与共享排刀，列出所有不一致的成员';
        Object.assign(signupBtn.style, {
            border: '0',
            borderRadius: '7px',
            padding: '6px 9px',
            background: '#b8860b',
            color: '#fff',
            cursor: 'pointer',
            font: '600 12px/1 system-ui, sans-serif',
            display: 'none',
        });
        signupBtn.addEventListener('click', () => runSignupCheck());
        // 第二行的设置后追加会长测试入口，第三行放管理工具，第四行放测试操作。
        const rowCss = 'display:flex;gap:6px;flex-wrap:wrap';
        const actionRow1 = document.createElement('div');
        actionRow1.style.cssText = rowCss;
        const actionRow2 = document.createElement('div');
        actionRow2.style.cssText = rowCss;
        const actionRow3 = document.createElement('div');
        actionRow3.style.cssText = rowCss;
        actionRow1.append(sendBtn, jsonBtn, profBtn, docBtn);
        actionRow2.append(diyBtn, updBtn, setBtn);
        actionRow3.append(signupBtn, calcBtn);
        actions.append(actionRow1, actionRow2, actionRow3);
        state.signupBtn = signupBtn;

        panel.append(collapseBtn, heading, intro, status, actions);
        state.introEl = intro;   // 提示行：显示上次上传配装时间 / 自动上传状态
        const settingsForm = buildSettingsForm();
        settingsForm.style.display = 'none';
        panel.appendChild(settingsForm);
        root.append(icon, panel);
        state.calcBtn = calcBtn;
        state.docBtn = docBtn;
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
        applyGuildActionVisibility();   // 建完面板立刻按开关决定各按钮显隐（含《显示排刀》）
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
            if (obj.partyInfo) state.partyInfo = obj.partyInfo;   // init_character_data 自带队伍槽位信息
            if (obj.characterHouseRoomMap) state.houseRoomMap = obj.characterHouseRoomMap;   // 自己的房屋等级
            // 角色名此刻才可读（配置按角色名隔离），刷新设置表单勾选显示并同步按钮/信息块
            setTimeout(function () {
                if (state.settingsInputs && state.settingsInputs.aura) {
                    state.settingsInputs.aura.checked = auraRecoEnabled();
                }
                syncAuraRecoButton();
                syncAuraRecoInfo();
                // 面板提示行按「角色名::」隔离读取上次上传时间；启动时角色名尚未就绪，
                // 会在挂载时误读成全局键而显示「…」，这里名字就绪后补刷一次才能正确显示。
                updateIntroLine();
            }, 0);
            mergeSkills(obj.characterSkills, true);
            mergeAbilities(obj.characterAbilities, true);
            mergeStockItems(obj.characterItems, true);   // 模块①库存显示：全量背包快照
            changed = true;
        } else if (obj.type === 'party_updated') {
            // 进出队伍/队伍变动时服务端推送（字段名兼容 partyInfo / party 两种形态）
            const pi = obj.partyInfo || obj.party || null;
            if (pi) state.partyInfo = pi;
        } else if (obj.type === 'profile_shared') {
            // 点开他人资料页时服务端推送：缓存队友 name + 五项战斗等级（光环推荐用）
            saveProfileShared(obj.profile || null);
            setTimeout(function () { syncAuraRecoInfo(); }, 50);   // 组队界面状态块刷新
        } else if (obj.type === 'skills_updated') {
            mergeSkills(obj.endCharacterSkills || obj.characterSkills);
            changed = true;
        } else if (obj.type === 'abilities_updated') {
            mergeAbilities(obj.endCharacterAbilities || obj.characterAbilities);
            changed = true;
        } else if (obj.type === 'items_updated') {
            mergeStockItems(obj.endCharacterItems || obj.characterItems);   // 模块①库存显示：物品变动
        } else if (obj.type === 'action_completed') {
            if (obj.endCharacterSkills) mergeSkills(obj.endCharacterSkills);
            if (obj.endCharacterAbilities) mergeAbilities(obj.endCharacterAbilities);
            if (obj.endCharacterItems) mergeStockItems(obj.endCharacterItems);   // 模块①库存显示
            changed = Boolean(obj.endCharacterSkills || obj.endCharacterAbilities);
        }

        if (changed && state.character) {
            state.dataReady = true;
            if (obj.type === 'init_character_data') {
                state.loadoutDataSeen = false;
                state.loadoutCheckStartTime = Date.now();
            }
            if (!state.statusPollInterval) {
                state.statusPollInterval = setInterval(refreshLoadoutStatus, 5000);
            }
            scheduleLoadoutStatus();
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
        let steps = 0, cursor = 0;
        while (cursor < queue.length && steps < 20000) {
            const fiber = queue[cursor++];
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
    function collectLabyrinthLoadouts(force = false, gameState) {
        const gs = gameState || getGameState();
        if (!gs) return [];
        const settings = gs.characterSetting;
        const dict = gs.characterLoadoutDict;
        if (!settings || !dict) return [];
        const now = Date.now();
        if (!force && loadoutCache.data && loadoutCache.gs === gs && loadoutCache.settings === settings &&
            loadoutCache.dict === dict && loadoutCache.items === gs.characterItemMap &&
            loadoutCache.revision === inventoryRevision && now - loadoutCache.at < 5000) return loadoutCache.data;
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
        const data = [...byId.values()].sort((a, b) => a.loadoutId - b.loadoutId);
        Object.assign(loadoutCache, { gs, settings, dict, items: gs.characterItemMap, revision: inventoryRevision, at: now, data });
        return data;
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

        const labyrinthLoadouts = collectLabyrinthLoadouts(true); // export/upload always takes a fresh snapshot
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
        const loadouts = collectLabyrinthLoadouts(false, gs);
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
        updateStaffButtons();   // 状态行每秒刷新，顺带修正《检查报名》/《打开计算器》显隐（WS 可能早于 UI 挂载）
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
        if (guildBlocked() || !isGuildLeader()) return setStatus('仅会长可打开网页模拟器', 'error');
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
        if(typeof clearDiyShareCacheState==='function')clearDiyShareCacheState();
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
        clearTimeout(loadoutStatusTimer); loadoutStatusTimer = 0;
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
        // 保护默认共享空间：修改 URL 中的 guild 也不能绕过对默认 bin 的检查。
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
        assignmentRenderCache.sig = ''; assignmentRenderCache.cards = []; assignmentRenderCache.nodes = [];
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
        const currentCards = [...document.querySelectorAll(TRIAL_CARD_SELECTOR)];
        const me = memberEntry(expired);
        const inputs = assignmentInputsUnchanged(currentCards, expired, [me?.loadoutText, me?.battle?.gear, me?.battle?.slots, me?.battle?.runes, me?.battle?.warning, me?.battle?.signup]);
        if (inputs.unchanged && !opts?.manual) {
            if (announce) announceAssignment(assignmentRenderCache.message, true);
            return;
        }
        assignmentState.rendering = true;
        try {
            injectAssignmentStyle();
            clearAssignmentUi(true);
            const cards = currentCards;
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
            const message = '已高亮排刀：' + (slugs.length ? slugs.map(battleTrialName).join('、') : '无战斗') + ' / ' + lifeName + (lifeMatched ? '' : '（未匹配到生活卡片）') + (me.loadoutText ? '\n' + me.loadoutText : '') + (expired ? '（排刀已过期，仍按最近一次排刀显示）' : '');
            Object.assign(assignmentRenderCache, { sig: inputs.sig, cards: cards.slice(),
                nodes: Array.from(document.querySelectorAll('.kunpo-assignment-badge,#kunpo-battle-loadout')), message });
            announceAssignment(message, announce);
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
        const observer = createScopedUiObserver(TRIAL_CARD_SELECTOR, updatePage,
            {childList:true, subtree:true, attributes:true, attributeFilter:['href','xlink:href','data-trial-hrid']});
        watchCard();
        assignmentState.observer = {disconnect() {
            observer.disconnect();
            visibility?.disconnect();
        }};
    }
    function initAssignment() {
        installAssignmentObserver();
        // 启动/刷新网页不再拉取，只有用户真正到对应界面才拉：
        //   ① 首次进入试炼界面（MutationObserver → onEnterTrialPage → refreshAssignment）
        //   ② 「光环推荐」开启时进入组队页面（syncAuraRecoInfo → refreshAuraServerData）
        // 两条路都在真正需要时才发请求，且共用 cloudRecordCache：
        // 谁先拉到，另一个就只读缓存，本会话最多一次网络请求（手动点「显示排刀」除外）。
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
    // （GUILD_DEFAULTS / guildConfig / 各存储键 / TEAM_DOC_DEFAULT_URL_ENC 已集中到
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
        updateStaffButtons();            // 会长/将军 → 显示《检查报名》（放在所有提前 return 之前）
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
            applyGuildActionVisibility(); updateStaffButtons();   // 名字一致（或刚修正）→ 恢复按钮显示
            return;
        }
        showGuildWarning('当前公会不是 ' + guildConfig.name + '（' + (g.name || ('ID ' + g.id)) + '），排刀高亮已停用。可点「⚙ 设置」修改公会信息。');
        if (!guildGate.warned) guildGate.warned = true;
        applyGuildActionVisibility();
        updateStaffButtons();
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
        // 《打开计算器》：仅会长可见（含非 KUNPO 公会 / 公会名不符的 blocked 场景一并隐藏）
        if (state.calcBtn) state.calcBtn.style.display = (blocked || !isGuildLeader()) ? 'none' : '';
        if (state.docBtn) state.docBtn.style.display = blocked ? 'none' : '';
        const showStaff = isOwnerOrGeneral();
        if (state.signupBtn) state.signupBtn.style.display = blocked ? 'none' : (showStaff ? '' : 'none');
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

    // ═══════════════════════════════════════════════════════════════════════
    // ▼ 可选功能模块（设置里勾选启用，默认全关；静默期间自动不生效）
    //   模块①：动作页面显示库存 —— 并入自「[银河奶牛]动作界面显示库存-1.3」
    //   模块②：显示升级时间   —— 并入自「[银河奶牛]显示战斗升级所需时间-1.4」
    // ═══════════════════════════════════════════════════════════════════════

    // ── 开关读写（按角色隔离，'1' = 启用）──
    function showActionStockEnabled() {
        try { return readCfg(K_SHOW_ACTION_STOCK) === '1'; } catch (_) { return false; }
    }
    function writeShowActionStockFlag(on) {
        try { localStorage.setItem(K_SHOW_ACTION_STOCK, on ? '1' : '0'); } catch (_) {}
        writeCfg(K_SHOW_ACTION_STOCK, on ? '1' : '0');
    }
    function showUpgradeTimeEnabled() {
        try { return readCfg(K_SHOW_UPGRADE_TIME) === '1'; } catch (_) { return false; }
    }
    function writeShowUpgradeTimeFlag(on) {
        try { localStorage.setItem(K_SHOW_UPGRADE_TIME, on ? '1' : '0'); } catch (_) {}
        writeCfg(K_SHOW_UPGRADE_TIME, on ? '1' : '0');
    }

    // ═══ 模块①：动作页面显示库存 ═══
    // 在动作面板每个动作按钮右下角叠加显示背包里对应物品的数量。
    const ACTION_STOCK_OVERLAY_CLASS = 'kunpo-stock-overlay';
    // 动作名与物品中文名映射（仅在动作名 ≠ 物品名时手动补充）
    const STOCK_NAME_MAP = Object.freeze({
        '奶牛': '牛奶', '翠绿奶牛': '翠绿牛奶', '蔚蓝奶牛': '蔚蓝牛奶', '深紫奶牛': '深紫牛奶',
        '绛红奶牛': '绛红牛奶', '彩虹奶牛': '彩虹牛奶', '神圣奶牛': '神圣牛奶',
        '树': '原木', '桦树': '白桦原木', '雪松树': '雪松原木', '紫心树': '紫心原木',
        '银杏树': '银杏原木', '红杉树': '红杉原木', '奥秘树': '神秘原木',
        '永恒神圣奶牛': '永恒牛奶', '空灵光辉纤维': '空灵纤维', '远古奥秘树': '远古原木',
    });
    // 物品中文名 → hrid 静态表（插件环境取不到 i18n 时的兜底；i18n 命中时优先用 i18n）。
    // 若某项 hrid 猜错，该动作只是不显示角标（需背包里确有对应物品才显示）。
    const STOCK_ITEM_HRID_ZH = Object.freeze({
        '牛奶': '/items/milk', '翠绿牛奶': '/items/green_milk', '蔚蓝牛奶': '/items/blue_milk',
        '深紫牛奶': '/items/purple_milk', '绛红牛奶': '/items/crimson_milk',
        '彩虹牛奶': '/items/rainbow_milk', '神圣牛奶': '/items/holy_milk',
        '原木': '/items/log', '白桦原木': '/items/birch_log', '雪松原木': '/items/cedar_log',
        '紫心原木': '/items/purpleheart_log', '银杏原木': '/items/ginkgo_log',
        '红杉原木': '/items/redwood_log', '神秘原木': '/items/arcane_log',
        '永恒牛奶': '/items/eternal_milk', '空灵纤维': '/items/ethereal_fiber', '远古原木': '/items/ancient_log',
    });
    let stockItemCountByHrid = {};      // hrid → 强化0数量
    let stockCountByHridEnh = {};       // hrid → { 强化等级: 数量 }（装备多强化档显示用）
    let stockItemNameByHrid = {};
    let stockDirty = true;
    let stockRefreshTimer = 0;
    let stockInitialTimer = 0;
    let stockNameRetryAt = 0;
    let stockReverseNames = { source: null, map: {} };
    function scheduleStockRefresh() {
        if (!stockObserver || stockRefreshTimer) return;
        stockRefreshTimer = setTimeout(function () {
            stockRefreshTimer = 0;
            if (!stockObserver || trialEndState.silenced) return;
            tryLoadStockNames(); renderActionStockOverlays();
        }, 150);
    }
    let stockObserver = null;   // 库存显示的 MutationObserver（未声明会导致 strict 模式下 ReferenceError）
    // 取 GamePage 的 React fiber stateNode（.state = gameState，.props 可能挂 i18n）
    function getGameRootNode() {
        const gamePageEl = document.querySelector('[class^="GamePage"]');
        if (!gamePageEl) return null;
        const key = Object.keys(gamePageEl).find(k => k.startsWith('__reactFiber$'));
        if (!key) return null;
        const fiber = gamePageEl[key];
        return (fiber && fiber.return && fiber.return.stateNode) || null;
    }
    // ── 数据来源：WebSocket 消息里的背包（不依赖 React —— 诊断证实 GamePage 上
    //    取不到 fiber 键，原「读 gameState.characterItemMap」路线在该环境不可用）。
    //    handleGameMessage 在 init_character_data / items_updated / action_completed
    //    时调用 mergeStockItems；按物品唯一键（id/hash/位置）保存原始条目，
    //    汇总时只统计强化等级 0 的物品。
    const stockRawByItem = {};   // 唯一键 → { itemHrid, count, enhancementLevel, ... }
    function stockItemKey(it) {
        if (it.id !== undefined && it.id !== null) return 'id:' + it.id;
        if (it.hash) return 'hash:' + it.hash;
        return 'loc:' + (it.itemLocationHrid || '') + ':' + it.itemHrid + ':' + Number(it.enhancementLevel || 0);
    }
    function mergeStockItems(items, replace = false) {
        if (!Array.isArray(items)) return;
        if (replace) Object.keys(stockRawByItem).forEach(k => delete stockRawByItem[k]);
        for (const it of items) {
            if (!it || !it.itemHrid) continue;
            const key = stockItemKey(it);
            if (Number(it.count || 0) > 0) stockRawByItem[key] = it; else delete stockRawByItem[key];
        }
        inventoryRevision++;
        stockDirty = true;
        scheduleStockRefresh();
    }
    function rebuildStockCounts() {
        const result = {};          // hrid → 强化0数量（兼容旧逻辑/图标兜底判断）
        const byEnh = {};           // hrid → { 强化等级: 数量 }（装备分强化显示用）
        for (const key in stockRawByItem) {
            const it = stockRawByItem[key];
            const enh = Number(it.enhancementLevel || 0);
            const hrid = it.itemHrid;
            byEnh[hrid] = byEnh[hrid] || {};
            byEnh[hrid][enh] = (byEnh[hrid][enh] || 0) + Number(it.count || 0);
            if (enh === 0) result[hrid] = (result[hrid] || 0) + Number(it.count || 0);
        }
        stockItemCountByHrid = result;
        stockCountByHridEnh = byEnh;
        stockDirty = false;
    }
    // 物品中文名表（hrid → 中文名）：从 React fiber 根做全树 BFS，找挂载 i18n 实例的
    // 组件（I18nextProvider 的 memoizedProps.i18n）。找到后 itemNames 全量可用，
    // 动作名=物品名的动作（生产类）无需任何映射即可匹配。
    // i18next 的 options.resources / services.resourceStore 两种形态都试。
    function findI18nItemNames() {
        const pick = function (i18n) {
            if (!i18n) return null;
            const a = i18n.options && i18n.options.resources && i18n.options.resources.zh
                && i18n.options.resources.zh.translation && i18n.options.resources.zh.translation.itemNames;
            if (a) return a;
            const b = i18n.services && i18n.services.resourceStore && i18n.services.resourceStore.data
                && i18n.services.resourceStore.data.zh && i18n.services.resourceStore.data.zh.translation
                && i18n.services.resourceStore.data.zh.translation.itemNames;
            return b || null;
        };
        // 收集候选 fiber 根：#root 容器键 / 任意元素的 fiber 沿 .return 爬到顶
        const roots = [];
        const rootEl = document.getElementById('root');
        if (rootEl) {
            const ck = Object.keys(rootEl).find(function (k) { return k.indexOf('__reactContainer$') === 0; });
            if (ck && rootEl[ck]) roots.push(rootEl[ck]);
            if (rootEl._reactRootContainer && rootEl._reactRootContainer.current) roots.push(rootEl._reactRootContainer.current);
        }
        const els = document.querySelectorAll('div');
        for (let i = 0; i < els.length && i < 300 && roots.length < 3; i++) {
            const k = Object.keys(els[i]).find(function (k2) { return k2.indexOf('__reactFiber$') === 0; });
            if (!k) continue;
            let f = els[i][k], guard = 0;
            while (f && f.return && guard++ < 500) f = f.return;
            if (f && roots.indexOf(f) < 0) roots.push(f);
        }
        // 全树 BFS 找 memoizedProps.i18n
        for (const root of roots) {
            const q = [root], seen = new Set();
            let n = 0, cursor = 0;
            while (cursor < q.length && n++ < 60000) {
                const f = q[cursor++];
                if (!f || typeof f !== 'object' || seen.has(f)) continue;
                seen.add(f);
                const mp = f.memoizedProps;
                const found = pick(mp && mp.i18n);
                if (found) return found;
                if (f.child) q.push(f.child);
                if (f.sibling) q.push(f.sibling);
            }
        }
        return null;
    }
    function tryLoadStockNames() {
        if (Object.keys(stockItemNameByHrid).length > 0) return true;
        if (Date.now() < stockNameRetryAt) return false;
        stockNameRetryAt = Date.now() + 5000;
        const names = findI18nItemNames();
        if (names && typeof names === 'object') {
            stockItemNameByHrid = Object.assign({}, names);
            return true;
        }
        return false;
    }
    // 格式化数量：5 字符内原样；超长缩写 K/M/B/T
    function formatStockCount(n) {
        n = Math.floor(Number(n) || 0);
        const s = String(n);
        if (s.length <= 5) return s;
        const units = [{ v: 1e3, s: 'K' }, { v: 1e6, s: 'M' }, { v: 1e9, s: 'B' }, { v: 1e12, s: 'T' }];
        for (let i = 0; i < units.length; i++) {
            const cand = String(Math.floor(n / units[i].v)) + units[i].s;
            if (cand.length <= 5) return cand;
        }
        return String(Math.floor(n / 1e12)) + 'T';
    }
    function removeAllStockOverlays() {
        document.querySelectorAll('.' + ACTION_STOCK_OVERLAY_CLASS).forEach(function (n) { n.remove(); });
    }
    // 选择器用前缀匹配（css-modules 的 hash 后缀会随版本变化）
    const SEL_ACTION_GRID = '[class^="SkillActionGrid_skillActionGrid"]';
    const SEL_ACTION_ITEM = '[class^="SkillAction_skillAction"]';
    const SEL_ACTION_NAME = '[class^="SkillAction_name"]';
    function renderActionStockOverlays() {
        if (trialEndState.silenced) return;
        if (stockDirty) rebuildStockCounts();
        const actions = document.querySelectorAll(SEL_ACTION_GRID + ' ' + SEL_ACTION_ITEM);
        if (!actions || actions.length === 0) { removeAllStockOverlays(); return; }
        const hridByName = stockReverseNames.source === stockItemNameByHrid ? stockReverseNames.map : {};
        if (stockReverseNames.source !== stockItemNameByHrid) for (const hrid in stockItemNameByHrid) {
            if (Object.prototype.hasOwnProperty.call(stockItemNameByHrid, hrid)) {
                hridByName[stockItemNameByHrid[hrid]] = hrid;
            }
        }
        stockReverseNames = { source: stockItemNameByHrid, map: hridByName };
        actions.forEach(function (skill) {
            const existing = skill.querySelector('.' + ACTION_STOCK_OVERLAY_CLASS);
            const nameElem = skill.querySelector(SEL_ACTION_NAME);
            if (!nameElem) return;
            const actionName = nameElem.textContent.trim();
            if (!actionName) return;
            let matchedHrid = hridByName[actionName] || null;
            if (!matchedHrid && STOCK_NAME_MAP[actionName]) matchedHrid = hridByName[STOCK_NAME_MAP[actionName]] || null;
            // 静态表兜底：i18n 取不到时按内置「物品中文名 → hrid」表匹配
            if (!matchedHrid && STOCK_NAME_MAP[actionName]) matchedHrid = STOCK_ITEM_HRID_ZH[STOCK_NAME_MAP[actionName]] || null;
            if (!matchedHrid) matchedHrid = STOCK_ITEM_HRID_ZH[actionName] || null;
            if (!matchedHrid) {
                // 图标兜底：动作按钮 svg use 的 href 形如 …/items/xxx（或 #items_xxx）
                // → /items/xxx，且背包里确有该物品才采用
                const use = skill.querySelector('use');
                const href = (use && (use.getAttribute('href') || use.getAttribute('xlink:href'))) || '';
                if (/items/.test(href)) {
                    const tail = String(href).split('/').pop().replace(/^#/, '');
                    const guess = '/items/' + tail;
                    if (stockItemCountByHrid[guess]) matchedHrid = guess;
                }
            }
            if (!matchedHrid) { if (existing) existing.remove(); return; }
            const enhMap = stockCountByHridEnh[matchedHrid] || null;
            if (!enhMap) { if (existing) existing.remove(); return; }
            // 强化等级从高到低；只有强化0时保持单行纯数字（消耗品原样），
            // 装备存在多个强化档时逐行显示「+N 数量」
            const levels = Object.keys(enhMap).map(Number).sort(function (a, b) { return b - a; });
            if (levels.length === 0) { if (existing) existing.remove(); return; }
            let text;
            if (levels.length === 1 && levels[0] === 0) {
                text = formatStockCount(enhMap[0]);
            } else {
                // 强化数值黄色高亮（+N 用 span 包裹），数量保持白色
                text = levels.map(function (e) {
                    const cnt = formatStockCount(enhMap[e]);
                    return e > 0 ? '<span style="color:#ffd700">+' + e + '</span> ' + cnt : cnt;
                }).join('\n');
            }
            if (existing) {
                if (existing.dataset.sig !== text) {
                    existing.innerHTML = '<span style="display:block;white-space:pre;text-align:right">' + text + '</span>';
                    existing.dataset.sig = text;
                }
                return;
            }
            skill.style.position = skill.style.position || 'relative';
            skill.style.overflow = 'visible';
            const div = document.createElement('div');
            div.className = ACTION_STOCK_OVERLAY_CLASS;
            div.dataset.sig = text;
            // 关键：外层是 display:flex，直接放多个节点会被当成多个 flex 子项横向排开；
            // 必须包一层块级元素，让多行文本作为单一子项整体渲染（\n 由 white-space:pre 保留）
            div.innerHTML = '<span style="display:block;white-space:pre;text-align:right">' + text + '</span>';
            Object.assign(div.style, {
                gridArea: '1/1', display: 'flex', alignItems: 'flex-end', justifyContent: 'flex-end',
                margin: '0 2px -1px 0', color: '#fff', fontWeight: 'bold', position: 'relative',
                zIndex: '10', pointerEvents: 'none', whiteSpace: 'pre', textAlign: 'right',
                lineHeight: '1.15',
                textShadow: '-1px 0 var(--color-background-game),0 1px var(--color-background-game),1px 0 var(--color-background-game),0 -1px var(--color-background-game)',
            });
            skill.appendChild(div);
        });
    }
    function startActionStockObserver() {
        if (stockObserver) return;
        stockObserver = createScopedUiObserver(SEL_ACTION_GRID, scheduleStockRefresh);
        scheduleStockRefresh();
        stockInitialTimer = setTimeout(function () {
            stockInitialTimer = 0; scheduleStockRefresh();
        }, 1000);
    }
    function stopActionStockObserver() {
        clearTimeout(stockRefreshTimer); stockRefreshTimer = 0;
        clearTimeout(stockInitialTimer); stockInitialTimer = 0;
        if (stockObserver) { stockObserver.disconnect(); stockObserver = null; }
        removeAllStockOverlays();
    }
    function applyActionStockFeature(on) {
        if (on) startActionStockObserver(); else stopActionStockObserver();
    }

    // ═══ 模块②：显示升级时间 ═══
    // 在技能提示框（导航栏技能悬浮）里显示「升级所需时间 / 升级具体时间」，仅战斗中有效。
    const UPGRADE_TIME_CLASS = 'kunpo-upgrade-time-display';
    // 选择器用前缀匹配（css-modules 的 hash 后缀会随版本变化）
    const UPGRADE_TIP_SEL = '[class^="NavigationBar_navigationSkillTooltip"]';
    const UPGRADE_NAME_SEL = '[class^="NavigationBar_name"]';
    const UPGRADE_INFO_SEL = '[class^="NavigationBar_info"]';
    const UPGRADE_SKILL_MAP = Object.freeze({
        '/skills/stamina': '耐力', '/skills/intelligence': '智力', '/skills/attack': '攻击',
        '/skills/defense': '防御', '/skills/melee': '近战', '/skills/ranged': '远程', '/skills/magic': '魔法',
    });
    const UPGRADE_SKILL_REVERSE = Object.freeze(Object.fromEntries(
        Object.entries(UPGRADE_SKILL_MAP).map(function (e) { return [e[1], e[0]]; })
    ));
    let processedUpgradeTooltips = new WeakSet();
    let upgradeTimeObserver = null;   // 升级时间的 MutationObserver（未声明会导致 strict 模式下 ReferenceError）
    // 专用 gameState 获取（与原升级时间脚本同款直查逻辑，不走 KUNPO 共用的
    // getGameState —— 后者直查失败会走 #root BFS 兜底，可能返回缺
    // battlePlayers/combatStartTime 的另一份 state，导致这里静默失效）
    function getBattleGameState() {
        try {
            const gamePageEl = document.querySelector('[class^="GamePage"]');
            if (!gamePageEl) return null;
            const fiberKeys = Reflect.ownKeys(gamePageEl).filter(function (k) {
                return typeof k === 'string' && k.indexOf('__reactFiber$') === 0;
            });
            for (const fiberKey of fiberKeys) {
                const stateNode = gamePageEl[fiberKey] && gamePageEl[fiberKey].return && gamePageEl[fiberKey].return.stateNode;
                if (stateNode && stateNode.state) return stateNode.state;
            }
            return null;
        } catch (error) {
            console.log('[KUNPO][升级时间] 获取游戏状态出错:', error);
            return null;
        }
    }
    function calcBattleDurationSec(combatStartTime) {
        if (!combatStartTime) return 0;
        const start = new Date(combatStartTime).getTime();
        return Math.max(1, Math.floor((Date.now() - start) / 1000));
    }
    function formatUpgradeDuration(seconds) {
        const years = Math.floor(seconds / 31536000);
        seconds %= 31536000;
        const days = Math.floor(seconds / 86400);
        seconds %= 86400;
        const hours = Math.floor(seconds / 3600);
        seconds %= 3600;
        const minutes = Math.floor(seconds / 60);
        const parts = [];
        if (years > 0) parts.push(years.toLocaleString() + ' y');
        if (days > 0) parts.push(days + ' d');
        if (hours > 0) parts.push(hours + ' h');
        if (minutes > 0 || parts.length === 0) parts.push(minutes + ' m');
        return parts.join(' ');
    }
    function formatUpgradeDateTime(seconds) {
        const now = new Date();
        const d = new Date(now.getTime() + seconds * 1000);
        const month = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        const hm = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
        if (Math.floor(seconds / 86400) >= 30 && d.getFullYear() > now.getFullYear()) {
            return d.getFullYear() + '/' + month + '/' + day + ' ' + hm;
        }
        return month + '/' + day + ' ' + hm;
    }
    function handleUpgradeTooltip(tooltipEl) {
        if (trialEndState.silenced) return;
        try {
            if (processedUpgradeTooltips.has(tooltipEl)) return;
            processedUpgradeTooltips.add(tooltipEl);
            const gs = getBattleGameState();
            const playerId = gs && gs.character && gs.character.id;
            const battlePlayers = gs && gs.battlePlayers;
            const combatStartTime = gs && gs.combatStartTime;
            if (!gs || !playerId || !battlePlayers || !combatStartTime) return;   // 未在战斗中
            const playerIndex = battlePlayers.findIndex(function (p) { return p.character && p.character.id === playerId; });
            if (playerIndex < 0) return;
            const skillNameEl = tooltipEl.querySelector(UPGRADE_NAME_SEL);
            const skillName = skillNameEl ? skillNameEl.textContent.trim() : '';
            const skillKey = skillName ? UPGRADE_SKILL_REVERSE[skillName] : null;
            if (!skillKey) return;
            const playerData = battlePlayers[playerIndex];
            const totalExp = (playerData.totalSkillExperienceMap && playerData.totalSkillExperienceMap[skillKey]) || 0;
            const needExpEl = tooltipEl.querySelector('div:nth-child(4)');
            const needExp = needExpEl ? parseFloat(needExpEl.textContent.replace(/[^0-9.-]/g, '')) : 0;
            if (totalExp <= 0 || needExp <= 0) return;
            const expPerHour = (totalExp / calcBattleDurationSec(combatStartTime)) * 3600;
            if (expPerHour <= 0) return;
            const remainingSec = Math.ceil(needExp / expPerHour * 3600);
            let timeEl = tooltipEl.querySelector('.' + UPGRADE_TIME_CLASS);
            if (!timeEl) {
                timeEl = document.createElement('div');
                timeEl.className = UPGRADE_TIME_CLASS;
                timeEl.style.cssText = 'line-height: 1.4;';
                const infoEl = tooltipEl.querySelector(UPGRADE_INFO_SEL);
                tooltipEl.insertBefore(timeEl, infoEl);   // 插在升级所需经验之后、说明信息之前
            }
            timeEl.innerHTML = '升级所需时间:  ' + formatUpgradeDuration(remainingSec)
                + '<br>升级具体时间: ' + formatUpgradeDateTime(remainingSec);
        } catch (error) {
            console.log('[KUNPO][升级时间] 处理技能提示框出错:', error);
        }
    }
    function startUpgradeTimeObserver() {
        if (upgradeTimeObserver) return;
        if (!document.body) return;   // body 未就绪时由 initOptionalFeatures 的 DOMContentLoaded 分支重试
        const tipMatch = function (el) {
            return el instanceof Element && /^NavigationBar_navigationSkillTooltip/.test(String(el.className || ''));
        };
        const scanTree = function (root) {
            if (tipMatch(root)) handleUpgradeTooltip(root);
            if (root.querySelectorAll) root.querySelectorAll(UPGRADE_TIP_SEL).forEach(handleUpgradeTooltip);
        };
        upgradeTimeObserver = createScopedUiObserver(UPGRADE_TIP_SEL, function (mutations) {
            mutations.forEach(function (mutation) {
                mutation.addedNodes.forEach(function (node) {
                    if (node.nodeType === 1 && !isKunpoNode(node)) scanTree(node);
                });
                if (mutation.type === 'attributes' && mutation.target.nodeType === 1 && !isKunpoNode(mutation.target)) scanTree(mutation.target);
            });
        }, {
            childList: true, subtree: true,
            attributes: true, attributeFilter: ['class', 'style', 'data-popper-placement'],
        });
        document.querySelectorAll(UPGRADE_TIP_SEL).forEach(handleUpgradeTooltip);
    }
    function stopUpgradeTimeObserver() {
        if (upgradeTimeObserver) { upgradeTimeObserver.disconnect(); upgradeTimeObserver = null; }
        processedUpgradeTooltips = new WeakSet();
        document.querySelectorAll('.' + UPGRADE_TIME_CLASS).forEach(function (n) { n.remove(); });
    }
    function applyUpgradeTimeFeature(on) {
        if (on) startUpgradeTimeObserver(); else stopUpgradeTimeObserver();
    }

    // ── 启动入口：按当前设置启用两个可选模块 ──
    function initOptionalFeatures() {
        applyActionStockFeature(showActionStockEnabled());
        applyUpgradeTimeFeature(showUpgradeTimeEnabled());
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
        const docInput = mk('组队文档地址（《打开组队文档》按钮跳转）', 'https://…');
        // COS 通道凭证：本地存过就填上；没存过且内置常量也已移除时需要手填
        const cosApiInput = mk('云函数地址（COS 通道；留空=用内置默认值）', 'https://…tencentscf.com');
        const cosTokenInput = mk('访问口令 X-Auth（COS 通道；留空=用内置默认值）', '');
        // 各输入行（label）引用：简洁界面按「是否自定义过」动态显隐
        state.settingsRows = {
            name: nameInput.parentNode,
            id: idInput.parentNode,
            url: urlInput.parentNode,
            doc: docInput.parentNode,
        };
        // 国内直连开关（默认不勾选）：勾选后《打开计算器》跳转 EdgeOne 国内镜像地址
        const cnRow = document.createElement('label');
        cnRow.style.cssText = 'display:flex;align-items:center;gap:6px;margin:0 0 6px 0;color:#c3d2f2;font:600 11px/1.4 system-ui,sans-serif;cursor:pointer';
        const cnInput = document.createElement('input');
        cnInput.type = 'checkbox';
        cnInput.checked = cnDirectEnabled();
        cnRow.appendChild(cnInput);
        cnRow.appendChild(document.createTextNode('国内直连（勾选后《打开计算器》打开国内镜像地址）'));
        // 暂时隐藏：EdgeOne 免费版默认域名仅 3 小时有效期（长期使用需绑定备案域名），
        // 功能逻辑保留，等有正式域名后删除下面这行即可重新显示。
        cnRow.style.display = 'none';
        form.appendChild(cnRow);
        // 光环推荐开关（默认不勾选）：勾选后在队伍页面注入《推荐光环》按钮
        const auraRow = document.createElement('label');
        auraRow.style.cssText = 'display:flex;align-items:center;gap:6px;margin:0 0 6px 0;color:#c3d2f2;font:600 11px/1.4 system-ui,sans-serif;cursor:pointer';
        const auraInput = document.createElement('input');
        auraInput.type = 'checkbox';
        auraInput.checked = auraRecoEnabled();
        // 勾选即时生效并立即持久化（不依赖「保存」按钮，避免刷新后被还原）
        auraInput.addEventListener('change', function () {
            writeAuraRecoFlag(auraInput.checked);
            syncAuraRecoButton();
            syncAuraRecoInfo();
            showAssignmentToast(auraInput.checked ? '光环推荐已启用' : '光环推荐已关闭', 3000);
        });
        auraRow.appendChild(auraInput);
        auraRow.appendChild(document.createTextNode('启用光环推荐（在队伍页面显示《推荐光环》按钮）'));
        form.appendChild(auraRow);
        // 动作页面显示库存（默认不勾选）：并入自「[银河奶牛]动作界面显示库存」插件
        const stockRow = document.createElement('label');
        stockRow.style.cssText = 'display:flex;align-items:center;gap:6px;margin:0 0 6px 0;color:#c3d2f2;font:600 11px/1.4 system-ui,sans-serif;cursor:pointer';
        const stockInput = document.createElement('input');
        stockInput.type = 'checkbox';
        stockInput.checked = showActionStockEnabled();
        stockInput.addEventListener('change', function () {
            writeShowActionStockFlag(stockInput.checked);
            applyActionStockFeature(stockInput.checked);
            if (stockInput.checked) {
                showAssignmentToast('库存显示已启用：请卸载「动作界面显示库存」插件并刷新网页，避免角标重复叠加', 5000);
            } else {
                showAssignmentToast('动作页库存显示已关闭', 3000);
            }
        });
        stockRow.appendChild(stockInput);
        stockRow.appendChild(document.createTextNode('动作页面显示库存（在动作按钮右下角显示对应物品库存）'));
        form.appendChild(stockRow);
        // 显示升级时间（默认不勾选）：并入自「[银河奶牛]显示战斗升级所需时间」插件
        const upgRow = document.createElement('label');
        upgRow.style.cssText = 'display:flex;align-items:center;gap:6px;margin:0 0 6px 0;color:#c3d2f2;font:600 11px/1.4 system-ui,sans-serif;cursor:pointer';
        const upgInput = document.createElement('input');
        upgInput.type = 'checkbox';
        upgInput.checked = showUpgradeTimeEnabled();
        upgInput.addEventListener('change', function () {
            writeShowUpgradeTimeFlag(upgInput.checked);
            applyUpgradeTimeFeature(upgInput.checked);
            if (upgInput.checked) {
                showAssignmentToast('升级时间显示已启用：请卸载「显示战斗升级所需时间」插件并刷新网页，避免重复注入', 5000);
            } else {
                showAssignmentToast('升级时间显示已关闭', 3000);
            }
        });
        upgRow.appendChild(upgInput);
        upgRow.appendChild(document.createTextNode('显示升级时间（战斗中，技能提示框显示升级所需/具体时间）'));
        form.appendChild(upgRow);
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
            saveGuildSettings(nameInput.value, idInput.value, urlInput.value, docInput.value, cnInput.checked, auraInput.checked, upgInput.checked, stockInput.checked);
            // 普通保存不访问云端。仅在数据来源变化时清除旧排刀，等下次查看再读取。
            if (source().some((value, index) => value !== previous[index])) {
                discardAssignment();
                lastAnnouncedText = '';
            }
        });
        cancel.addEventListener('click', function () { form.style.display = 'none'; });
        btns.append(save, cancel, resume, logBtn);
        form.appendChild(btns);
        state.settingsInputs = { name: nameInput, id: idInput, url: urlInput, doc: docInput, cosApi: cosApiInput, cosToken: cosTokenInput, cn: cnInput, aura: auraInput, upg: upgInput, stock: stockInput };
        return form;
    }
    // 只返回「用户自己存过的」地址；没存过就是空字符串（不回填脚本默认地址）。
    function savedCalcUrl() {
        try { return String(readCfg(CALC_URL_STORAGE_KEY) || '').trim(); } catch (_) { return ''; }
    }
    // 组队文档地址：只返回用户自己存过的；没存过为空（openTeamDoc 再回退内置默认）。
    function savedDocUrl() {
        try { return String(readCfg(K_DOC_URL) || '').trim(); } catch (_) { return ''; }
    }
    // 公会受限（非 KUNPO，或设置的公会名与游戏内公会名不一致）→ 与 applyGuildActionVisibility 同口径
    function guildRestricted() { return guildBlocked() || guildNameMismatch(); }
    // 单纯打开计算器页面（不发送任何数据）。
    // 公会受限时不回退内置默认地址：只用设置里填的，没填则提示去设置里填。
    function openCalculator() {
        if (guildBlocked() || !isGuildLeader()) return setStatus('仅会长可打开网页模拟器', 'error');
        // 勾选《国内直连》→ 直接跳 EdgeOne 国内镜像地址（与公会门控无关，仅是打开页面）
        if (cnDirectEnabled()) {
            window.open(CALC_CN_URL, '_blank', 'noopener,noreferrer');
            setStatus('已打开计算器（国内直连）', 'good');
            return;
        }
        const url = guildRestricted() ? savedCalcUrl() : getCalculatorUrl();
        if (!url) {
            setStatus('计算器地址为空，请先在「⚙ 设置」里填写', 'error');
            alert('当前公会与设置不一致，已停用内置默认地址。\n请点「⚙ 设置」在「共享空间地址」里填入你的计算器地址。');
            return;
        }
        window.open(url, '_blank', 'noopener,noreferrer');
        setStatus('已打开计算器', 'good');
    }
    // 打开组队文档（不发送任何数据）：优先用设置里填的地址；公会受限时不回退内置默认腾讯文档地址。
    function openTeamDoc() {
        const u = guildRestricted() ? savedDocUrl() : (savedDocUrl() || decodeDocDefaultUrl());
        if (!u) {
            setStatus('组队文档地址为空，请先在「⚙ 设置」里填写', 'error');
            alert('当前公会与设置不一致，已停用内置默认地址。\n请点「⚙ 设置」在「组队文档地址」里填入你的文档地址。');
            return;
        }
        window.open(u, '_blank', 'noopener,noreferrer');
    }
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
        const docCustom = !!savedDocUrl();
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
        showRow(rows.doc, !kunpoMember || docCustom);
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
        fill(ins.doc, docCustom, savedDocUrl());
        // COS 凭证：只有「本地存的值与内置默认不同」才回填；用默认值时留空，避免把内置值亮在输入框里
        const cosApiStored = String(readCfg(K_COS_API) || '').trim();
        const cosTokenStored = String(readCfg(K_COS_TOKEN) || '').trim();
        if (ins.cosApi) ins.cosApi.value = (cosApiStored && cosApiStored !== decodeCosApiBase()) ? cosApiStored : '';
        if (ins.cosToken) ins.cosToken.value = (cosTokenStored && cosTokenStored !== decodeCosToken()) ? cosTokenStored : '';
        if (ins.cn) ins.cn.checked = needAll ? false : cnDirectEnabled();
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
    function saveGuildSettings(name, idRaw, url, docRaw, cnRaw, auraRaw, upgRaw, stockRaw) {
        try {
            writeCfg(K_GUILD_NAME, String(name || '').trim());
            writeCfg(K_GUILD_ID, String(idRaw || '').trim());
            try { localStorage.setItem(K_CN_DIRECT, cnRaw ? '1' : '0'); } catch (_) {}
            writeAuraRecoFlag(!!auraRaw);
            writeShowUpgradeTimeFlag(!!upgRaw);
            writeShowActionStockFlag(!!stockRaw);
            applyUpgradeTimeFeature(!!upgRaw);      // 立刻生效：开/关技能提示框升级时间
            applyActionStockFeature(!!stockRaw);    // 立刻生效：开/关动作页库存叠加
            const u = String(url || '').trim();
            if (u === '') clearCfg(CALC_URL_STORAGE_KEY);
            else if (/^https?:\/\//.test(u)) writeCfg(CALC_URL_STORAGE_KEY, u);
            const du = String(docRaw || '').trim();
            if (du === '') clearCfg(K_DOC_URL);
            else if (/^https?:\/\//.test(du)) writeCfg(K_DOC_URL, du);
        } catch (_) {}
        loadGuildConfig();
        syncAuraRecoButton();                   // 立刻生效：开/关队伍页面的《推荐光环》按钮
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
    // 国内直连开关：默认不勾选（false）。
    function cnDirectEnabled() {
        try { return localStorage.getItem(K_CN_DIRECT) === '1'; } catch (_) { return false; }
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
            stopActionStockObserver(); stopUpgradeTimeObserver();
            cleanupStatusPolling();                       // 1 秒一次的行业/配装轮询
            if (assignmentState.pollTimer) { clearInterval(assignmentState.pollTimer); assignmentState.pollTimer = null; }
            clearTimeout(assignmentState.timer); assignmentState.timer = 0;
            if (assignmentState.observer) { assignmentState.observer.disconnect(); assignmentState.observer = null; }
            // 光环推荐的 Observer 保持运行：静默后该功能仍然可用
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
    function isOwnerOrGeneral() {
        const info = guildRoleInfo();
        if (!info.known) return false;
        return info.isOwner || String(info.role).toLowerCase() === 'general';
    }
    // 仅会长（owner/leader）为 true；职位未知或不是会长（将军/官员/成员）均视为 false
    function isGuildLeader() {
        const info = guildRoleInfo();
        return !!(info && info.known && info.isOwner);
    }
    // 会长/将军专属按钮显隐修正：《检查报名》仅会长/将军，《打开计算器》仅会长。
    // 原与本函数合一的《功德+1》按钮已整体删除，函数由 updateMeritButton 更名而来，
    // 保留原有调用时机（每秒状态刷新、公会门控各分支）不变。
    function updateStaffButtons() {
        guildCloudSyncRosterButton();
        const blocked = guildBlocked();
        const show = isOwnerOrGeneral();
        if (state.signupBtn) state.signupBtn.style.display = (blocked || !show) ? 'none' : '';
        // 《打开计算器》：仅会长可见；职位未知或不是会长（将军/官员/成员）时隐藏
        if (state.calcBtn) state.calcBtn.style.display = (blocked || !isGuildLeader()) ? 'none' : '';
    }

    // ═══════════════════════════════════════════════════════════════════════
    // ▼ 光环推荐：设置勾选《启用光环推荐》后，在队伍页面（Party）注入
    //   《推荐光环》按钮；点击后临时弹窗输出队伍成员 name + 五项战斗等级
    //   （攻/防/近战/远程/魔法；队友等级需先点开其资料页，WS profile_shared 会推送并缓存）。
    //   成员数据来自 WS init_character_data / party_updated 的 partyInfo.partySlotMap；
    //   名字解析优先级：成员自带 name 字段 → 自己用当前角色名 → 其余成员查
    //   角色名片插件的 profile_export_list 存档（同源 localStorage 共享）→ 兜底「成员(id尾号)」。
    // ═══════════════════════════════════════════════════════════════════════
    const AURA_RECO_BTN_CLASS = 'kunpo-aura-reco-wrap';
    let auraRecoObserver = null;
    // 光环推荐开关（按角色隔离，默认不勾选）
    function auraRecoEnabled() {
        try { return readCfg(K_AURA_RECO) === '1'; } catch (_) { return false; }
    }
    // 写开关：同时写全局键与角色隔离键。角色名要等 WS 数据才可读，双写保证
    // 「写入时与读取时角色名可读性不一致」的任何时序下都能读到正确状态。
    function writeAuraRecoFlag(on) {
        try { localStorage.setItem(K_AURA_RECO, on ? '1' : '0'); } catch (_) {}
        writeCfg(K_AURA_RECO, on ? '1' : '0');
    }
    // 开关打开后启动注入（boot 时调用；Observer 只挂一次，靠 sync 按需增删按钮）
    function addAuraRecoButton() {
        if (auraRecoObserver || !document.body) return;
        // 观察的是整页 document.body（subtree），游戏页面动画/聊天/计数器等任何变动都会触发回调。
        // 若每次都同步执行 syncAuraRecoInfo（含大量 querySelectorAll 与 getBoundingClientRect 强制重排），
        // 主线程会被拖垮导致 CN 站打开组队页面时卡死。这里做 200ms 节流，把一簇变动合并成一次同步。
        let auraRecoTimer = null;
        const scheduleAuraReco = function () {
            if (auraRecoTimer) return;
            auraRecoTimer = setTimeout(function () {
                auraRecoTimer = null;
                try { syncAuraRecoButton(); syncAuraRecoInfo(); } catch (_) {}
            }, 200);
        };
        auraRecoObserver = createScopedUiObserver('[class*="Party_page"], [class^="Party_"]', function () {
            auraGeometryCache = new WeakMap(); auraHover.layout = null;
            scheduleAuraReco();
        });
        syncAuraRecoButton();
        syncAuraRecoInfo();
    }
    // CN 站（milkywayidlecn.com）构建的 CSS Modules hash 与列内嵌套和 .com 不同，
    // 部分选择器与插入策略按站点分支处理；.com 路径保持原样不动
    const IS_CN_SITE = /milkywayidlecn/i.test(location.hostname);
    // 按当前设置与页面状态同步《推荐光环》按钮的注入/移除
    // （静默不影响光环推荐：试炼结束后该功能仍可用）
    function syncAuraRecoButton() {
        // 两站统一用前缀匹配：游戏重部署后 CSS Modules 的 hash 后缀会变化，
        // 写死 .Party_partyOptions__3HGXK 会在 .com 站随游戏更新失灵（CN 站此前已改前缀匹配）。
        const optionsEl = document.querySelector('[class*="Party_partyOptions"]');
        const existing = document.querySelector('.' + AURA_RECO_BTN_CLASS);
        if (!auraRecoEnabled() || !optionsEl) {
            if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
            return;
        }
        if (optionsEl.querySelector('.' + AURA_RECO_BTN_CLASS)) return;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = '光环优先级';
        btn.title = '配置光环优先级（队伍人数为 X 时，按前 X 个光环为每名成员推荐最优解）';
        btn.style.cssText = 'border-radius:2px;background-color:#8b5cf6;color:#fff;box-shadow:0 1px 3px rgba(0,0,0,.2);'
            + 'border:0;margin-left:8px;display:inline-block;padding:0 8px;cursor:pointer;vertical-align:middle;transition:background-color .2s ease';
        btn.addEventListener('mouseenter', function () { btn.style.backgroundColor = '#7c3aed'; });
        btn.addEventListener('mouseleave', function () { btn.style.backgroundColor = '#8b5cf6'; });
        btn.addEventListener('click', function () { openAuraPriorityModal(); return false; });
        // 与队伍页面其他操作按钮同级：包一层 inline-block div
        const wrap = document.createElement('div');
        wrap.className = AURA_RECO_BTN_CLASS;
        wrap.style.display = 'inline-block';
        wrap.appendChild(btn);
        optionsEl.appendChild(wrap);
    }
    // 从缓存的 partyInfo 收集队伍成员 name 列表
    function collectPartyMemberNames() {
        const myId0 = state.character ? String(state.character.id) : '';
        if (IS_CN_SITE) {
            // CN 站：WS partyInfo 可能滞后于页面（进队后不刷新则数量对不上），以页面显示为准
            const nameCache = readPartyNameCache();
            const domNames = scrapePartyMemberNamesFromDom();
            const wsList = [];
            const slotMap = (state.partyInfo && state.partyInfo.partySlotMap) || {};
            for (const member of Object.values(slotMap)) {
                if (!member || !member.characterID) continue;
                wsList.push({ id: String(member.characterID), name: String(member.name || member.characterName || '').trim() });
            }
            const cnList = domNames.length ? domNames.map(function (name, i) {
                const ws = (wsList.length === domNames.length) ? wsList[i] : null;
                let id = ws ? ws.id : '';
                if (!id && myId0 && name === currentCharacterName()) id = myId0;
                if (!id) {
                    for (const k in nameCache) {
                        if (nameCache[k] === name) { id = k; break; }
                    }
                }
                return { id: id, name: name };
            }) : wsList.map(function (w) {
                return { id: w.id, name: w.name || String(nameCache[w.id] || '').trim() };
            });
            let dirty = false;
            cnList.forEach(function (m) {
                if (m.id && m.name && nameCache[m.id] !== m.name) { nameCache[m.id] = m.name; dirty = true; }
            });
            if (dirty) writePartyNameCache(nameCache);
            cnList.forEach(function (m) { if (!m.name) m.name = '成员(' + (m.id ? m.id.slice(-4) : '?') + ')'; });
            return cnList;
        }
        const list = [];
        const slotMap = (state.partyInfo && state.partyInfo.partySlotMap) || {};
        const myId = state.character ? String(state.character.id) : '';
        let profiles = [];
        try { profiles = readJsonCached('profile_export_list', []) || []; } catch (_) {}
        const nameCache = readPartyNameCache();
        const ids = [];
        for (const member of Object.values(slotMap)) {
            if (!member || !member.characterID) continue;
            const id = String(member.characterID);
            ids.push(id);
            let name = String(member.name || member.characterName || '').trim();
            if (!name && id === myId) name = currentCharacterName();
            if (!name) {
                const p = profiles.find(function (it) { return it && String(it.characterID) === id; });
                if (p) name = String(p.characterName || (p.profile && p.profile.sharableCharacter && p.profile.sharableCharacter.name) || '').trim();
            }
            if (!name) name = String(nameCache[id] || '').trim();
            list.push({ id: id, name: name || '' });
        }
        // 队伍页面 DOM 上每个成员的名字都显示着：按显示顺序与 slotMap 顺序一一对应补齐
        if (list.some(function (m) { return !m.name; })) {
            const domNames = scrapePartyMemberNamesFromDom();
            if (domNames.length === list.length) {
                list.forEach(function (m, i) { if (!m.name) m.name = domNames[i]; });
            } else if (!list.length && domNames.length) {
                domNames.forEach(function (n) { list.push({ id: '', name: n }); });
            }
        }
        // 抓到新名字就写缓存，之后不在队伍页面也能显示
        let dirty = false;
        list.forEach(function (m) {
            if (m.id && m.name && nameCache[m.id] !== m.name) { nameCache[m.id] = m.name; dirty = true; }
        });
        if (dirty) writePartyNameCache(nameCache);
        list.forEach(function (m) { if (!m.name) m.name = '成员(' + (m.id ? m.id.slice(-4) : '?') + ')'; });
        return list;
    }
    // 队伍页面 DOM 抓成员名：游戏角色名组件类名为 CharacterName_characterName__xxx（hash 可能变，用前缀匹配）
    // 名字组件是嵌套结构（外层容器与内层文本都命中 characterName），且外层可能把徽章数字
    // （如奖杯数 75）一起算进 textContent，产生 'Se77enAlpha75' 这类幽灵名。
    // characterNameLeafEls：只保留「叶子」匹配（不含其它匹配元素的，即最内层文本节点）。
    function characterNameLeafEls(container) {
        const els = Array.from(container.querySelectorAll('[class*="characterName" i]'));
        return els.filter(function (el) {
            return !els.some(function (other) { return other !== el && el.contains(other); });
        });
    }
    function scrapePartyMemberNamesFromDom() {
        try {
            const container = document.querySelector('[class*="Party_page"]') || document.querySelector('[class^="Party_"]');
            if (!container) return [];
            const els = characterNameLeafEls(container);
            const names = [];
            els.forEach(function (el) {
                // 文本名字元素（排除只含头像/空节点的），并做相邻去重
                const t = String(el.textContent || '').trim();
                if (!t || t.length > 20) return;
                if (names.length && names[names.length - 1] === t) return;
                names.push(t);
            });
            return names;
        } catch (_) { return []; }
    }
    // 成员 id → name 本地缓存（全局共享，队伍页面抓到一次后永久可用）
    const PARTY_NAME_CACHE_KEY = 'kunpo_party_name_map';
    function readPartyNameCache() {
        try { return readJsonCached(PARTY_NAME_CACHE_KEY, {}) || {}; } catch (_) { return {}; }
    }
    function writePartyNameCache(map) {
        try { localStorage.setItem(PARTY_NAME_CACHE_KEY, JSON.stringify(map)); } catch (_) {}
    }
    // ── 队友资料缓存：点开其资料页时 WS 推送 profile_shared，存五项战斗等级 ──
    const PARTY_PROFILE_KEY = 'kunpo_profile_map';
    function readPartyProfileMap() {
        try { return readJsonCached(PARTY_PROFILE_KEY, {}) || {}; } catch (_) { return {}; }
    }
    function writePartyProfileMap(map) {
        try { localStorage.setItem(PARTY_PROFILE_KEY, JSON.stringify(map)); } catch (_) {}
    }
    function saveProfileShared(profile) {
        try {
            if (!profile) return;
            const id = String((profile.characterSkills && profile.characterSkills[0] && profile.characterSkills[0].characterID) || '');
            if (!id) return;
            const map = readPartyProfileMap();
            map[id] = {
                name: String((profile.sharableCharacter && profile.sharableCharacter.name) || '').trim(),
                lv: combatLevelsFromSkillList(profile.characterSkills || []),
                au: auraLevelsFromAbilityList(profile.characterAbilities || profile.equippedAbilities || []),
                hr: normalizeHouseRoomMap(profile.characterHouseRoomMap || null),
                ts: Date.now(),
            };
            // 上限 50 份：超出按时间淘汰最旧的
            const keys = Object.keys(map);
            if (keys.length > 50) {
                keys.sort(function (a, b) { return (map[a].ts || 0) - (map[b].ts || 0); })
                    .slice(0, keys.length - 50)
                    .forEach(function (k) { delete map[k]; });
            }
            writePartyProfileMap(map);
        } catch (_) {}
    }
    // 从 characterSkills 数组取五项战斗等级（近战兼容 power 技能，与角色名片插件口径一致）
    function combatLevelsFromSkillList(skillList) {
        const get = function (tail) {
            const hit = (skillList || []).find(function (s) {
                return s && String(s.skillHrid || '').indexOf('/skills/' + tail) >= 0;
            });
            return hit ? Number(hit.level || 0) : null;
        };
        return { atk: get('attack'), mel: get('melee') != null ? get('melee') : get('power'), def: get('defense'), rng: get('ranged'), mag: get('magic') };
    }
    // 自己的五项战斗等级：直接读 WS 缓存的技能 Map（键 = skillHrid）
    function selfCombatLevels() {
        const get = function (tail) {
            const hit = state.skills.get('/skills/' + tail);
            return hit ? Number(hit.level || 0) : null;
        };
        return { atk: get('attack'), mel: get('melee') != null ? get('melee') : get('power'), def: get('defense'), rng: get('ranged'), mag: get('magic') };
    }
    function formatCombatLevels(lv) {
        if (!lv) return '资料未获取（请先点开该队友资料页）';
        const f = function (v) { return (v === null || v === undefined) ? '-' : String(v); };
        return '攻' + f(lv.atk) + ' 防' + f(lv.def) + ' 近战' + f(lv.mel) + ' 远程' + f(lv.rng) + ' 魔法' + f(lv.mag);
    }
    // ── 光环等级与最终值 ──
    // 从能力列表（characterAbilities / equippedAbilities）提取八个光环等级（键同 AURA_MAP）
    function auraLevelsFromAbilityList(list) {
        const res = {};
        Object.keys(AURA_MAP).forEach(function (key) {
            const hrid = AURA_MAP[key];
            const hit = (list || []).find(function (a) { return a && String(a.abilityHrid || '') === hrid; });
            res[key] = hit ? Number(hit.level || 0) : 0;
        });
        return res;
    }
    // ── 房屋加成：影响属性等级 = 技能等级 + 对应房屋等级 ──
    // 对应关系与角色名片插件 houseRoomsMapping 一致
    const HOUSE_ROOM_FOR_ATTR = Object.freeze({
        '攻击': '/house_rooms/dojo',            // 道场
        '防御': '/house_rooms/armory',          // 军械库
        '近战': '/house_rooms/gym',             // 健身房
        '远程': '/house_rooms/archery_range',   // 射箭场
        '魔法': '/house_rooms/mystical_study',  // 神秘研究室
    });
    // 房屋数据归一化：兼容 {hrid: level}、{hrid: {houseRoomHrid, level}}、数组三种形态
    function normalizeHouseRoomMap(raw) {
        const res = {};
        try {
            if (Array.isArray(raw)) {
                raw.forEach(function (h) { if (h && h.houseRoomHrid) res[String(h.houseRoomHrid)] = Number(h.level || 0); });
            } else if (raw && typeof raw === 'object') {
                Object.keys(raw).forEach(function (k) {
                    const v = raw[k];
                    if (v && typeof v === 'object' && v.houseRoomHrid) res[String(v.houseRoomHrid)] = Number(v.level || 0);
                    else res[String(k)] = Number((v && typeof v === 'object' ? v.level : v) || 0);
                });
            }
        } catch (_) {}
        return res;
    }
    // 影响属性名 → 五项等级字段（与 AURA_STATS.attr 中的叫法对应），并叠加对应房屋等级
    // 返回 { skill: 技能等级, house: 房屋等级, total: 两者之和 }；属性不识别返回 null
    function attrToLevelValue(lv, attr, houseRooms) {
        if (!lv) return null;
        const map = { '攻击': lv.atk, '防御': lv.def, '近战': lv.mel, '远程': lv.rng, '魔法': lv.mag };
        if (!Object.prototype.hasOwnProperty.call(map, attr)) return null;
        const skill = map[attr];
        const house = houseRooms ? Number(houseRooms[HOUSE_ROOM_FOR_ATTR[attr]] || 0) : 0;
        return { skill: skill === null || skill === undefined ? null : skill, house: house, total: (skill || 0) + house };
    }
    // 光环最终值 =（基础值 + 每级成长×（光环等级-1））×（1 + 影响属性等级 × attrGrowth）
    // attrGrowth 取自 AURA_STATS 词条（每级影响属性成长）；光环等级 <1（未装备）返回 null
    function auraFinalValue(stats, auraLevel, attrLevel) {
        if (!stats || auraLevel < 1) return null;
        const g = (stats.attrGrowth === null || stats.attrGrowth === undefined) ? 0 : stats.attrGrowth;
        return (stats.base + stats.growth * (auraLevel - 1)) * (1 + (attrLevel || 0) * g);
    }
    // ── 光环优先级：5 个槽位可配置，队伍人数为 X 时按前 X 个光环推荐最优解 ──
    const AURA_PRIORITY_DEFAULT = ['physical', 'speed', 'critical', 'invincible', 'guardian'];
    function auraPriorityList() {
        let arr = null;
        try { arr = readJsonCached(K_AURA_PRIORITY, null); } catch (_) {}
        if (!Array.isArray(arr)) arr = AURA_PRIORITY_DEFAULT;
        return auraPriorityListFromArray(arr);
    }
    function setAuraPriority(arr) {
        try { localStorage.setItem(K_AURA_PRIORITY, JSON.stringify(auraPriorityListFromArray(arr))); } catch (_) {}
    }
    // 校验 + 去重（每种光环只允许携带一个，重复取先出现的，其余置空）
    function auraPriorityListFromArray(arr) {
        const valid = Object.keys(AURA_MAP);
        const out = [];
        const seen = {};
        for (let i = 0; i < 5; i++) {
            const v = Array.isArray(arr) && typeof arr[i] === 'string' && valid.indexOf(arr[i]) >= 0 && !seen[arr[i]] ? arr[i] : '';
            if (v) seen[v] = true;
            out.push(v);
        }
        return out;
    }
    // 队伍人数为 count 时参与推荐的光环键：取优先级列表前 count 槽位（跳过空槽）
    function auraPriorityKeys(count) {
        const list = auraPriorityList();
        const keys = [];
        for (let i = 0; i < Math.min(count || 0, list.length); i++) {
            if (list[i]) keys.push(list[i]);
        }
        return keys;
    }
    // ── 全队唯一性分配：每种光环全队只推荐给一个人，按总值最优 ──
    // membersInfo: [{ au, lv, hr }]（与 infos 一致）；keys: 参与分配的光环键
    // 枚举「每人分配一个互不相同的光环（可不分配）」的所有组合（≤5人×6选=7776，精确解），
    // 取总值最大的组合。返回 { assign: [每人的光环键或 null], options: [每人的 {键: 最终值}] }
    function assignAurasUnique(membersInfo, keys) {
        const options = membersInfo.map(function (x) {
            const vals = {};
            (keys || []).forEach(function (key) {
                const st = AURA_STATS[key];
                if (!st || st.base === null || st.base === undefined) return;   // 数值待补不参与
                const auraLv = x.au && x.au[key] ? Number(x.au[key]) : 0;
                if (auraLv < 1) return;                                        // 未装备不参与
                const attr = attrToLevelValue(x.lv, st.attr, x.hr);
                const val = auraFinalValue(st, auraLv, attr ? attr.total : null);
                if (val !== null) vals[key] = val;
            });
            return vals;
        });
        const used = {};
        let best = null;
        let bestSum = -Infinity;
        const assign = [];
        (function dfs(i, sum) {
            if (i === options.length) {
                if (sum > bestSum) { bestSum = sum; best = assign.slice(); }
                return;
            }
            for (const k in options[i]) {
                if (used[k]) continue;
                used[k] = true; assign.push(k);
                dfs(i + 1, sum + options[i][k]);
                assign.pop(); used[k] = false;
            }
            assign.push(null);          // 该成员不分配，保证任何情况都有解
            dfs(i + 1, sum);
            assign.pop();
        })(0, 0);
        return { assign: best || [], options: options };
    }
    // 解密后的记录形如 { members: [{ name, auras: {revive:…, physical:…,…} }], plan, … }
    const auraServer = { byName: null, fetchedAt: 0, inFlight: false, failures: 0,
        nextRetryAt: 0, retryTimer: 0, generation: 0 };
    // 拉取共享空间 members 并按 name 建索引。本会话只拉一次（优先复用「拉取排刀」那次
    // 已经拿到的整份记录），不再按时间反复刷新；上传成功后 resetAuraServerCache() 会让它重拉一次。
    async function refreshAuraServerData() {
        if (auraServer.inFlight) return;
        if (auraServer.byName && guildPluginCacheFresh('plugin-auras')) return;
        const cfg = assignmentConfig();
        if (!cfg) return;
        if (auraServer.failures >= 5 || Date.now() < auraServer.nextRetryAt) return;
        const generation = auraServer.generation;
        let succeeded = false;
        auraServer.inFlight = true;
        try {

            // 光环缓存与本人排刀独立，不读取完整成员配装。
            const data = await guildPluginCachedRead('plugin-auras');
            const list = data && Array.isArray(data.members) ? data.members : [];
            const byName = {};
            list.forEach(function (m) {
                if (m && m.name) byName[String(m.name).trim()] = m;
            });
            if (generation !== auraServer.generation) return;
            auraServer.byName = byName;
            auraServer.failures = 0; auraServer.nextRetryAt = 0;
            clearTimeout(auraServer.retryTimer); auraServer.retryTimer = 0;
            succeeded = true;
            auraServer.fetchedAt = Date.now();
        } catch (_) {
            if (generation !== auraServer.generation) return;
            auraServer.failures++;
            const delay = Math.min(30000, 1000 * Math.pow(2, auraServer.failures - 1));
            auraServer.nextRetryAt = auraServer.failures >= 5 ? Infinity : Date.now() + delay;
            if (auraServer.failures < 5) {
                clearTimeout(auraServer.retryTimer);
                auraServer.retryTimer = setTimeout(function () {
                    auraServer.retryTimer = 0;
                    if (auraRecoEnabled() && document.querySelector('[class*="Party_page"], [class^="Party_"]')) void refreshAuraServerData();
                }, delay);
            }
        } finally {
            auraServer.inFlight = false;
            if (succeeded) setTimeout(function () { syncAuraRecoInfo(); }, 0);
        }
    }
    // 上传成功后调用：让光环数据下次重新拉一次，避免显示上传前的旧值。
    // 函数声明会提升，uploadLoadoutsToServer 里可以直接调。
    function resetAuraServerCache() {
        clearTimeout(auraServer.retryTimer); auraServer.retryTimer = 0;
        auraServer.failures = 0; auraServer.nextRetryAt = 0; auraServer.generation++;
        auraGeometryCache = new WeakMap();
        auraServer.byName = null;
        auraServer.fetchedAt = 0;
    }
    // 服务器上该 name 的光环等级（找不到或全 0 → null，视为未上传）
    function serverAuraLevels(name) {
        if (!auraServer.byName) return null;
        const m = auraServer.byName[String(name || '').trim()];
        if (!m) return null;
        const au = {};
        let any = false;
        Object.keys(AURA_MAP).forEach(function (k) {
            const v = m.auras ? Number(m.auras[k] || 0) : 0;
            au[k] = v;
            if (v > 0) any = true;
        });
        return any ? au : null;
    }
    // ── 手动录入兜底：服务器找不到或全 0 时，在信息块里直接填八个光环等级 ──
    function readAuraManual() {
        try { return readJsonCached(K_AURA_MANUAL, {}) || {}; } catch (_) { return {}; }
    }
    function writeAuraManual(map) {
        try { localStorage.setItem(K_AURA_MANUAL, JSON.stringify(map)); } catch (_) {}
    }
    // 该成员的手动光环（有任一非 0 才算有效，否则 null）
    function manualAuraLevels(map, name) {
        const entry = map[String(name || '').trim()];
        if (!entry || typeof entry !== 'object') return null;
        const au = {};
        let any = false;
        Object.keys(AURA_MAP).forEach(function (k) {
            const v = Number(entry[k] || 0);
            au[k] = v;
            if (v > 0) any = true;
        });
        return any ? au : null;
    }
    // ── 复活/无敌固定勾选：{成员名: 'revive'|'invincible'} ────────────────
    // 复活/无敌是主动能力且无数值（AURA_STATS.base 为 null），不参与自动分配；
    // 由信息块里的勾选框手动指定携带者：每人最多勾一个（存储值是单值，天然互斥），
    // 每种能力全队最多一人（写入时清理其他成员的同键勾选）。
    function readAuraFixed() {
        try { return readJsonCached(K_AURA_FIXED, {}) || {}; } catch (_) { return {}; }
    }
    function writeAuraFixed(map) {
        try { localStorage.setItem(K_AURA_FIXED, JSON.stringify(map)); } catch (_) {}
    }
    function setAuraFixed(name, key) {
        const map = readAuraFixed();
        const n = String(name || '').trim();
        Object.keys(map).forEach(function (other) { if (other !== n && map[other] === key) delete map[other]; });
        map[n] = key;
        writeAuraFixed(map);
    }
    function clearAuraFixed(name) {
        const map = readAuraFixed();
        delete map[String(name || '').trim()];
        writeAuraFixed(map);
    }
    // 固定勾选框行：specialKeys 里每个能力一个框（勾选互斥由存储层保证）
    function auraFixedChecksHtml(fixedKey, specialKeys) {
        if (!specialKeys.length) return '';
        let cells = '';
        specialKeys.forEach(function (k) {
            const label = (AURA_STATS[k] && AURA_STATS[k].label) || k;
            cells += '<label style="display:inline-flex;align-items:center;gap:3px;margin:0 5px;cursor:pointer;font-weight:400">'
                + '<input data-fixed-key="' + k + '" type="checkbox"' + (fixedKey === k ? ' checked' : '') + ' style="margin:0;vertical-align:middle"/>'
                + '<span>' + label + '</span>'
                + '</label>';
        });
        return '<div style="display:flex;justify-content:center;margin-top:2px">' + cells + '</div>';
    }

    // 八个光环输入框（数字，0-99），data-aura-key 供事件委托写回
    function auraInputsHtml(name) {
        const manual = readAuraManual()[String(name || '').trim()] || {};
        let cells = '';
        Object.keys(AURA_MAP).forEach(function (k) {
            const label = ((AURA_STATS[k] && AURA_STATS[k].label) || k).replace(/光环$/, '');
            const v = manual[k] != null ? manual[k] : '';
            cells += '<label style="display:inline-flex;align-items:center;gap:2px;margin:1px 3px;">'
                + '<span style="font-weight:400;opacity:.85">' + label + '</span>'
                + '<input data-aura-key="' + k + '" type="number" min="0" max="99" value="' + v + '"'
                + ' style="width:34px;padding:0 2px;border:1px solid #45598c;border-radius:3px;background:#0e1830;color:#eef3ff;'
                + 'font:11px system-ui,sans-serif;text-align:center"/>'
                + '</label>';
        });
        return '<div style="display:flex;flex-wrap:wrap;justify-content:center;margin-top:3px">' + cells + '</div>';
    }

    // ── 组队界面成员位置下方的状态/推荐信息块 ──
    // 第一行：等级资料（等待资料/资料已采集）；第二行：光环数据（光环未上传/光环数据就绪）；
    // 全员就绪时显示：推荐携带 + 最终值 + 计算过程。
    const AURA_INFO_CLASS = 'kunpo-aura-member-info';
    // 队伍页面内成员名字元素（与抓名逻辑一致，连续重复去重）
    function auraNameElements(container) {
        const els = characterNameLeafEls(container);   // 只取叶子，剔除外层嵌套与徽章数字污染
        const out = [];
        els.forEach(function (el) {
            const t = String(el.textContent || '').trim();
            if (!t || t.length > 20) return;
            if (out.length) {
                const prevT = String(out[out.length - 1].textContent || '').trim();
                if (prevT === t) return;
            }
            out.push(el);
        });
        return out;
    }
    function removeAuraInfoBlocks() {
        document.querySelectorAll('.' + AURA_INFO_CLASS).forEach(function (el) {
            if (el.parentNode) el.parentNode.removeChild(el);
        });
    }
    // 找成员卡根节点：从名字元素向上爬，直到某个祖先同时包含多个成员名字元素为止，
    // 最后一个「只含本人名字元素」的祖先即成员槽根 → 信息块插到它后面（整张卡片下方）。
    // 注意：必须按已收集的名字元素身份计数（node.contains），不能用类名子串重新查询——
    // 角色名组件是嵌套结构，内层元素类名同样含 "characterName" 子串，会误判成多个成员。
    let auraGeometryCache = new WeakMap();
    function auraSlotRootFor(nameEl, container, nameEls) {
        const cached = auraGeometryCache.get(nameEl);
        if (cached && cached.container === container && cached.root.isConnected && (!cached.card || cached.card.isConnected)) {
            if (cached.card) nameEl.__cnCard = cached.card;
            return cached.root;
        }
        const root = findAuraSlotRoot(nameEl, container, nameEls);
        if (root) auraGeometryCache.set(nameEl, { container, root, card: nameEl.__cnCard || null });
        return root;
    }
    function findAuraSlotRoot(nameEl, container, nameEls) {
        if (IS_CN_SITE) {
            // CN 站：卡片是绝对定位（不在文档流），列高只到名字行，宽度估算也不可靠——
            // 直接按「X 与名字中心对齐 + 位于名字下方 + 含精灵图」找到本成员的卡片元素，
            // 列根 = 名字元素与卡片的最近公共祖先（必然同时包含名字行与卡片）
            const nRect = nameEl.getBoundingClientRect();
            const cx = nRect.left + nRect.width / 2;
            let sprite = null;
            const sprites = container.querySelectorAll('img, svg, canvas');
            for (const s of sprites) {
                const r = s.getBoundingClientRect();
                if (r.width < 30 || r.height < 30) continue;          // 跳过小图标/装饰
                if (cx < r.left || cx > r.right) continue;            // X 与名字中心对齐
                if (r.top < nRect.bottom - 4) continue;               // 位于名字下方
                if (!sprite || r.top < sprite.getBoundingClientRect().top) sprite = s;   // 取最靠上的
            }
            if (!sprite) return nameEl.parentNode;
            // 卡片框：从精灵图向上爬到宽度不再明显增长的祖先（带边框的卡片容器）
            let cardEl = sprite;
            let w = sprite.getBoundingClientRect().width;
            let p = sprite.parentElement;
            while (p && p !== container.parentNode && !p.contains(nameEl)) {
                const pw = p.getBoundingClientRect().width;
                if (pw <= w * 1.05) break;
                cardEl = p; w = pw;
                p = p.parentElement;
            }
            nameEl.__cnCard = cardEl;
            const lca = auraCommonAncestor([nameEl, cardEl]);
            return lca || nameEl.parentNode;
        }
        let root = nameEl;
        let node = nameEl.parentNode;
        while (node && node !== container && node.nodeType === 1) {
            let count = 0;
            for (let i = 0; i < nameEls.length; i++) {
                if (node.contains(nameEls[i])) count++;
                if (count > 1) break;
            }
            if (count > 1) break;
            root = node;
            node = node.parentNode;
        }
        return root;
    }
    // 最近公共祖先：候选按「离 els[0] 由近到远」排列，过滤包含其余名字元素的节点，取最近一个
    function auraCommonAncestor(els) {
        if (!els.length) return null;
        let candidates = [];
        let node = els[0].parentNode;
        while (node && node.nodeType === 1) { candidates.push(node); node = node.parentNode; }
        for (let i = 1; i < els.length; i++) {
            candidates = candidates.filter(function (c) { return c.contains(els[i]); });
            if (!candidates.length) return null;
        }
        return candidates.length ? candidates[0] : null;
    }
    // CN 站诊断日志（节流：同一原因只打一次）
    let lastCnAuraLog = '';
    function cnAuraLog(msg) {
        if (lastCnAuraLog === msg) return;
        lastCnAuraLog = msg;
        try { console.info('[KUNPO][CN] ' + msg); } catch (_) {}
    }
    // CN 站列内可见元素的最大底边：卡片是绝对定位不占列高，列自身高度只到名字行，
    // 直接用列根 bottom 会让块盖在卡片上；取列内所有可见元素（含绝对定位的卡片）的最大底边
    function cnColumnBottom(root) {
        let bottom = root.getBoundingClientRect().bottom;
        try {
            const all = root.querySelectorAll('*');
            for (let i = 0; i < all.length; i++) {
                const c = all[i];
                // 排除信息块及其所有后代：块是 fixed 且随本函数移动，
                // 若把块内元素的底边算进来，下一帧块会被自己推着无限下移
                if (c.closest && c.closest('.' + AURA_INFO_CLASS)) continue;
                const r = c.getBoundingClientRect();
                if (r.height > 1 && r.width > 1 && r.bottom > bottom) bottom = r.bottom;
            }
        } catch (_) {}
        return bottom;
    }
    // CN 站「修改队伍/创建队伍」编辑模式检测：编辑面板的槽位配置行含「最低等级/最高等级」字样。
    // 配置行可能经 React Portal 渲染在 Party_page 容器之外，容器内查不到时用全文档兜底
    // （这两个词高度专属槽位配置，误判代价只是信息块暂时隐藏，可接受）。
    function cnPartyEditMode() {
        try {
            const container = document.querySelector('[class*="Party_page"]') || document.querySelector('[class^="Party_"]');
            const has = function (t) { return t.indexOf('最低等级') >= 0 && t.indexOf('最高等级') >= 0; };
            if (container && has(container.textContent || '')) return true;
            return has(document.body ? (document.body.textContent || '') : '');
        } catch (_) { return false; }
    }
    // 跨站点「编辑/创建队伍」模式检测：CN 走文字判断；非 CN 无对应文字，改为结构判断——
    // 编辑/创建页含槽位配置表单（等级/职业等 <input>/<select>），而成员浏览页通常是只读的。
    // 扫描时排除本脚本注入的信息块（块内带录入框），避免把自己误判为编辑模式。
    // 还要排除 aria-hidden="true" 的隐藏控件：MUI 下拉框（MuiSelect-nativeInput）会在浏览页
    // 渲染一个仅供无障碍访问的隐藏 <input type="text">，游戏更新加了这个组件后，
    // 旧逻辑会把它当成表单控件 → 浏览页被误判成编辑页 → 信息块永久消失（2026-09 实测踩坑）。
    function partyEditMode() {
        if (IS_CN_SITE && cnPartyEditMode()) return true;
        try {
            const container = document.querySelector('[class*="Party_page"]') || document.querySelector('[class^="Party_"]');
            if (!container) return false;
            const ctrls = container.querySelectorAll('input,select,textarea');
            for (let i = 0; i < ctrls.length; i++) {
                const c = ctrls[i];
                if (c.closest && c.closest('.' + AURA_INFO_CLASS)) continue;   // 排除本脚本录入框
                if (c.getAttribute && c.getAttribute('aria-hidden') === 'true') continue;   // MUI 等组件库的无障碍隐藏 input
                if (!c.offsetWidth && !c.offsetHeight && !c.clientHeight) continue;         // 完全无布局的隐藏控件
                return true;
            }
        } catch (_) {}
        return false;
    }
    // CN 站信息块重定位：左/宽取列根（整列）矩形，顶部取「列内最大底边」（fixed 不受 overflow 裁剪影响）
    function repositionCnAuraBlocks() {
        const blocks = Array.from(document.querySelectorAll('.' + AURA_INFO_CLASS));
        if (cnPartyEditMode()) { blocks.forEach(b => { if (b.style.display !== 'none') b.style.display = 'none'; }); return; }
        // Read every layout before writing any position.
        const positions = blocks.map(function (block) {
            const root = block.__cnSlotRoot;
            if (!root || !root.isConnected) return { block, remove: true };
            const r = root.getBoundingClientRect();
            return { block, hidden: r.width < 10, left: Math.round(r.left) + 'px', width: Math.round(r.width) + 'px',
                top: Math.round(cnColumnBottom(root) + 4) + 'px' };
        });
        positions.forEach(function (p) {
            const b = p.block;
            if (p.remove) { b.remove(); return; }
            const display = p.hidden ? 'none' : '';
            if (b.style.display !== display) b.style.display = display;
            if (p.hidden) return;
            ['left', 'width', 'top'].forEach(k => { if (b.style[k] !== p[k]) b.style[k] = p[k]; });
        });
    }
    let cnAuraPosInstalled = false;
    let cnAuraPositionFrame = 0;
    function scheduleCnAuraPosition() {
        auraHover.layout = null;
        if (cnAuraPositionFrame) return;
        cnAuraPositionFrame = requestAnimationFrame(function () { cnAuraPositionFrame = 0; repositionCnAuraBlocks(); });
    }
    function ensureCnAuraPosListeners() {
        if (cnAuraPosInstalled) return;
        cnAuraPosInstalled = true;
        window.addEventListener('scroll', scheduleCnAuraPosition, true);   // capture：捕获内部滚动容器
        window.addEventListener('resize', function () { auraGeometryCache = new WeakMap(); scheduleCnAuraPosition(); });
    }
    // ── 成员卡片悬停提示：显示该成员全部光环等级（仅启用光环推荐时生效）──
    // 用自定义浮动 div 跟随鼠标，而不是原生 title —— title 是悬停期间动态
    // 设置时浏览器不会弹出，必须移开再悬停才有。
    const auraHover = { installed: false, el: null, raf: 0, layout: null, x: 0, y: 0 };
    // 光标所在成员：遍历成员名字元素，定位各自卡片区域，命中光标的即目标
    function auraHoverMemberAt(container, mx, my) {
        const now = Date.now();
        let layout = auraHover.layout;
        if (!layout || layout.container !== container || now - layout.at > 100 || layout.entries.some(x => !x.el.isConnected)) {
            const nameEls = auraNameElements(container);
            const entries = [];
            nameEls.forEach(function (el, index) {
                try {
                    const root = auraSlotRootFor(el, container, nameEls);
                    const rectEl = (IS_CN_SITE && el.__cnCard) ? el.__cnCard : root;
                    if (!rectEl) return;
                    entries.push({ el: rectEl, rect: rectEl.getBoundingClientRect(), index, name: String(el.textContent || '').trim() });
                } catch (_) {}
            });
            layout = auraHover.layout = { container, at: now, entries };
        }
        for (const entry of layout.entries) {
            const r = entry.rect;
            if (r.width >= 10 && r.height >= 10 && mx >= r.left && mx <= r.right && my >= r.top && my <= r.bottom)
                return { index: entry.index, name: entry.name };
        }
        return null;
    }
    // 提示文本：成员名 + 数据来源 + 八个光环等级（服务器上传 → 手动录入，与推荐同源）
    function auraHoverTipText(index, fallbackName) {
        let name = fallbackName;
        try {
            const members = collectPartyMemberNames();
            if (members[index] && members[index].name) name = members[index].name;
        } catch (_) {}
        if (!name) return '';
        const serverAu = serverAuraLevels(name);
        const au = serverAu || manualAuraLevels(readAuraManual(), name);
        const lines = [name];
        if (!au) return lines.join('\n') + '\n光环数据未上传或非本公会';
        lines.push(serverAu ? '── 服务器上传 ──' : '── 手动录入 ──');
        Object.keys(AURA_MAP).forEach(function (k) {
            const label = (AURA_STATS[k] && AURA_STATS[k].label) || k;
            lines.push(label + '：' + Number(au[k] || 0));
        });
        return lines.join('\n');
    }
    // 全局安装一次：mousemove 经 rAF 节流，仅组队页存在时检测
    function ensureAuraHoverTooltip() {
        if (auraHover.installed) return;
        auraHover.installed = true;
        const tip = document.createElement('div');
        tip.id = 'kunpo-aura-hover-tip';
        tip.style.cssText = 'position:fixed;left:0;top:0;z-index:2147483000;display:none;pointer-events:none;'
            + 'padding:6px 10px;border-radius:6px;background:rgba(10,16,34,.95);border:1px solid #45598c;'
            + 'color:#eef3ff;font:600 11px/1.7 system-ui,sans-serif;white-space:pre;box-shadow:0 6px 18px rgba(0,0,0,.45)';
        const hide = function () { if (tip.style.display !== 'none') tip.style.display = 'none'; };
        document.addEventListener('mousemove', function (e) {
            auraHover.x = e.clientX; auraHover.y = e.clientY;
            if (auraHover.raf) return;
            auraHover.raf = requestAnimationFrame(function () {
                auraHover.raf = 0;
                const mx = auraHover.x, my = auraHover.y;
                try {
                    if (!auraRecoEnabled()) { hide(); return; }   // 仅启用光环推荐时显示
                    const container = document.querySelector('[class*="Party_page"]') || document.querySelector('[class^="Party_"]');
                    if (!container) { hide(); return; }
                    void refreshAuraServerData();   // 推荐开关关闭时也补拉共享空间光环数据（有缓存直接复用）
                    const hit = auraHoverMemberAt(container, mx, my);
                    if (!hit) { hide(); return; }
                    const text = auraHoverTipText(hit.index, hit.name);
                    if (!text) { hide(); return; }
                    if (tip.textContent !== text) tip.textContent = text;
                    if (tip.style.display !== 'block') tip.style.display = 'block';
                    const r = tip.getBoundingClientRect();
                    let x = mx + 14, y = my + 14;
                    if (x + r.width > window.innerWidth - 8) x = mx - r.width - 10;
                    if (y + r.height > window.innerHeight - 8) y = my - r.height - 10;
                    tip.style.left = Math.max(4, Math.round(x)) + 'px';
                    tip.style.top = Math.max(4, Math.round(y)) + 'px';
                } catch (_) { hide(); }
            });
        }, true);
        window.addEventListener('scroll', function () { auraHover.layout = null; }, true);
        window.addEventListener('resize', function () { auraHover.layout = null; auraGeometryCache = new WeakMap(); });
        document.body.appendChild(tip);
        auraHover.el = tip;
    }
    // 按当前数据同步每个成员名字下方的信息块（内容无变化时不重写，避免触发 Observer 死循环）
    function syncAuraRecoInfo() {
        // 两站通用：scoped 容器（全文档查询会混入聊天/公会等面板的 100+ 隐藏名字组件，不可用）
        const container = document.querySelector('[class*="Party_page"]') || document.querySelector('[class^="Party_"]');
        if (!auraRecoEnabled() || !container) {
            if (IS_CN_SITE) cnAuraLog('跳过: enabled=' + auraRecoEnabled()
                + ' container=' + (container ? 'ok' : 'null'));
            removeAuraInfoBlocks(); return;
        }
        void refreshAuraServerData();   // 缓存过期时后台拉取共享空间数据，完成后会再触发一次同步
        if (partyEditMode()) {
            // 编辑/创建队伍模式：信息块会挡住槽位操作区 → 移除，退出编辑后自动恢复
            if (IS_CN_SITE) cnAuraLog('编辑模式，隐藏信息块');
            removeAuraInfoBlocks(); return;
        }
        const members = collectPartyMemberNames();
        const nameEls = auraNameElements(container);
        if (!members.length || members.length !== nameEls.length) {
            if (IS_CN_SITE) cnAuraLog('跳过: members=' + members.length + ' nameEls=' + nameEls.length);
            removeAuraInfoBlocks(); return;
        }
        const profileMap = readPartyProfileMap();
        const myId = state.character ? String(state.character.id) : '';
        const selfHr = normalizeHouseRoomMap(state.houseRoomMap || null);
        const manualMap = readAuraManual();
        const infos = members.map(function (m) {
            const isSelf = m.id && m.id === myId;
            const info = profileMap[m.id] || {};
            const lv = isSelf ? selfCombatLevels() : (info.lv || null);
            const hr = isSelf ? selfHr : (info.hr || null);
            // 光环数据源：服务器（计算器共享空间上传）→ 手动录入；都不存在 → 未上传
            const serverAu = serverAuraLevels(m.name);
            const manualAu = manualAuraLevels(manualMap, m.name);
            const au = serverAu || manualAu || null;
            return {
                name: m.name, lv: lv, au: au, hr: hr,
                ready: !!lv,
                auraSource: serverAu ? 'server' : (manualAu ? 'manual' : null),
                auraReady: !!(serverAu || manualAu),
            };
        });
        const recoKeys = auraPriorityKeys(members.length);
        // 复活/无敌参与推荐（优先级槽位序号 < 队伍人数）时，信息块出现对应勾选框，
        // 勾选后该成员固定携带该能力，并不再参与光环自动推荐（勾/取消都会整体重算）
        const specialKeys = ['revive', 'invincible'].filter(function (k) { return recoKeys.indexOf(k) >= 0; });
        const fixedMap = readAuraFixed();
        // 只对「资料+光环都就绪」的成员做唯一性分配（每种光环只给一人，总值最优）。
        // 以前要求全员就绪才开始推荐：只要一个人没采到资料/没上传光环，全队都看不到推荐。
        // 现在未就绪成员继续显示等待提示，不再拖累其他人；其数据补齐后会自动重算分配。
        // 已勾选固定携带复活/无敌的成员被排除在推荐之外：该成员不占推荐名额，
        // 其余成员在其勾选/取消后立即按新阵容重新分配。
        const readyPos = [];
        infos.forEach(function (x, i) {
            if (!x.ready || !x.auraReady) return;
            const fx = fixedMap[String(x.name || '').trim()] || '';
            if (fx && specialKeys.indexOf(fx) >= 0) return;   // 固定携带复活/无敌 → 不参与光环推荐
            readyPos.push(i);
        });
        const allocation = (readyPos.length && recoKeys.length)
            ? assignAurasUnique(readyPos.map(function (i) { return infos[i]; }), recoKeys)
            : null;
        const usedRoots = [];
        nameEls.forEach(function (el, i) {
            try {
            const x = infos[i];
            const rp = readyPos.indexOf(i);   // 该成员在「就绪成员分配结果」里的下标（未就绪为 -1）
            let html;
            const showInputs = !x.auraReady || x.auraSource === 'manual';
            const status1 = x.ready ? '资料已采集' : '点击玩家角色查看面板';
            const status2 = x.auraReady
                ? ('光环数据就绪' + (x.auraSource === 'manual' ? '（手动）' : ''))
                : '光环未上传或非本公会';
            if (allocation && rp >= 0 && allocation.assign[rp]) {
                const recKey = allocation.assign[rp];
                const st = AURA_STATS[recKey];
                const auraLv = Number(x.au[recKey] || 0);
                const a = attrToLevelValue(x.lv, st.attr, x.hr);
                const val = Math.round(allocation.options[rp][recKey] * 100) / 100;
                // 三行格式：推荐XX光环：最终值% / 光环等级：XX / 属性 等级+房屋等级
                const skillText = (a && a.skill !== null && a.skill !== undefined) ? a.skill : '-';
                const houseText = (a && a.house) ? '+' + a.house : '+0';
                // 计算过程保留在悬停提示
                const calc = '(' + st.base + '+' + st.growth + '×' + (auraLv - 1) + ')×(1+' + (a ? a.total : 0) + '×' + st.attrGrowth + ')=' + val;
                html = '<div title="' + calc + '">推荐：' + st.label + '：' + val + '%</div>'
                    + '<div>光环等级：' + auraLv + '</div>'
                    + '<div>' + (st.attr || '') + ' ' + skillText + houseText + '</div>';
            } else if (rp >= 0) {
                // 就绪但没分到光环（未装备优先级里的任一光环）
                html = '<div>资料已采集</div><div>无可推荐光环</div>';
            } else {
                html = '<div>' + status1 + '</div><div>' + status2 + '</div>';
            }
            if (showInputs) html += auraInputsHtml(x.name);
            // 复活/无敌固定勾选：勾选的成员在块首显示「固定携带」，勾选框追加在块尾
            const fixedKey = (fixedMap[String(x.name || '').trim()] || '');
            const fixedValid = fixedKey && specialKeys.indexOf(fixedKey) >= 0 ? fixedKey : '';
            if (fixedValid) {
                html = '<div style="color:#ffd60a">固定携带：' + ((AURA_STATS[fixedValid] && AURA_STATS[fixedValid].label) || fixedValid) + '</div>' + html;
            }
            html += auraFixedChecksHtml(fixedValid, specialKeys);
            // 信息块放进成员列根节点内部末尾：撑高根节点，显示在整张卡片下方（不新增网格列）
            const slotRoot = auraSlotRootFor(el, container, nameEls);
            if (!slotRoot || !slotRoot.parentNode) return;
            if (usedRoots.indexOf(slotRoot) < 0) usedRoots.push(slotRoot);
            let block = null;
            for (let i = 0; i < slotRoot.children.length; i++) {
                const c = slotRoot.children[slotRoot.children.length - 1 - i];
                if (c.classList && c.classList.contains(AURA_INFO_CLASS)) { block = c; break; }
            }
            if (!block) {
                block = document.createElement('div');
                block.className = AURA_INFO_CLASS;
                block.style.cssText = IS_CN_SITE
                    ? // CN 站：fixed 视口定位（列根可能带 overflow:hidden，absolute 会被裁剪），坐标由 reposition 计算
                      'position:fixed;z-index:60;padding:2px 8px;border-radius:4px;background:#0e1b3a;color:#fff;'
                    + 'font:700 11px/1.5 system-ui,sans-serif;text-align:center;min-height:56px;box-sizing:border-box;'
                    + 'display:flex;flex-direction:column;align-items:center;justify-content:center;overflow:hidden;'
                    : 'margin-top:4px;padding:2px 8px;border-radius:4px;background:#0e1b3a;color:#fff;'
                    + 'font:700 11px/1.5 system-ui,sans-serif;text-align:center;width:100%;min-height:56px;box-sizing:border-box;'
                    + 'display:flex;flex-direction:column;align-items:center;justify-content:center;overflow:hidden;pointer-events:none';
                // 手动录入写回：input 实时保存，change（失焦）后刷新推荐
                block.addEventListener('input', function (e) {
                    const t = e.target;
                    if (!t || !t.dataset || !t.dataset.auraKey) return;
                    const name = block.dataset.memberName || '';
                    if (!name) return;
                    const map = readAuraManual();
                    const entry = Object.assign({}, map[name] || {});
                    const v = Math.max(0, Math.min(99, Number(t.value) || 0));
                    if (v > 0) entry[t.dataset.auraKey] = v; else delete entry[t.dataset.auraKey];
                    map[name] = entry;
                    writeAuraManual(map);
                    syncAuraRecoInfo();
                });
                block.addEventListener('change', function (e) {
                    const t = e.target;
                    if (t && t.dataset && t.dataset.fixedKey) {
                        const name = block.dataset.memberName || '';
                        if (name) {
                            if (t.checked) setAuraFixed(name, t.dataset.fixedKey);
                            else clearAuraFixed(name);
                        }
                        if (t.blur) t.blur();   // 让出焦点，下一行重渲染不会被「正在输入」跳过
                    }
                    syncAuraRecoInfo();
                });
                // 阻止点击冒泡到游戏的事件委托（否则点击信息块会触发打开角色资料）
                ['click', 'mousedown', 'mouseup', 'pointerdown', 'pointerup'].forEach(function (evt) {
                    block.addEventListener(evt, function (e) { e.stopPropagation(); });
                });
                if (IS_CN_SITE) {
                    block.__cnSlotRoot = slotRoot;        // 供列内最大底边扫描
                    block.__cnCard = el.__cnCard || null; // 供左/宽定位（卡片矩形）
                    ensureCnAuraPosListeners();
                }
                slotRoot.appendChild(block);
            }
            block.dataset.memberName = x.name;
            // 有输入框或勾选框时展开高度并开放鼠标交互；否则固定 56px 且不响应指针
            const hasCtrls = showInputs || specialKeys.length > 0;
            const wantPE = hasCtrls ? 'auto' : 'none';
            const wantH = hasCtrls ? 'auto' : '56px';
            if (block.style.pointerEvents !== wantPE) block.style.pointerEvents = wantPE;
            if (block.style.height !== wantH) block.style.height = wantH;
            // 正在输入时不重写 innerHTML，避免输入框失焦
            const active = document.activeElement;
            if (!(active && block.contains(active) && hasCtrls) && block.dataset.sig !== html) {
                block.innerHTML = html;
                block.dataset.sig = html;
            }
            } catch (e) { if (IS_CN_SITE) try { console.warn('[KUNPO][CN] 渲染异常:', e); } catch (_) {} }
        });
        // 清理「孤儿块」：根节点不在本次成员列里的旧块（创建队伍页残留、离开队伍后
        // 根节点被复用/卸载的块）。两站都会出现（CN 的 fixed 块悬空在中央，非 CN 的块
        // 卡在错位的列里），必须显式移除；否则要退出队伍页重进才会消失。
        document.querySelectorAll('.' + AURA_INFO_CLASS).forEach(function (block) {
            const root = block.__cnSlotRoot || block.parentNode;
            if (!root) return;
            if (usedRoots.indexOf(root) < 0 && block.parentNode) block.parentNode.removeChild(block);
        });
        if (IS_CN_SITE) {
            repositionCnAuraBlocks();
            cnAuraLog('信息块已渲染: ' + members.length + ' 个');
        }
    }

    // ── 光环优先级弹窗：5 个槽位，每个左侧「光环N」、右侧从八个光环中单选 ──
    // 保存后，队伍人数为 X 时按前 X 个光环为每名成员推荐最终值最高的最优解
    function openAuraPriorityModal() {
        const old = document.getElementById('kunpo-aura-priority-modal');
        if (old && old.parentNode) old.parentNode.removeChild(old);
        const list = auraPriorityList();
        const overlay = document.createElement('div');
        overlay.id = 'kunpo-aura-priority-modal';
        overlay.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center';
        const box = document.createElement('div');
        box.style.cssText = 'min-width:300px;max-width:90vw;padding:16px 18px;border-radius:10px;background:rgba(15,24,48,.97);'
            + 'border:1px solid #6f9bd8;color:#eef3ff;font:600 12px/1.6 system-ui,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.5)';
        const title = document.createElement('div');
        title.textContent = '光环优先级';
        title.style.cssText = 'font-size:14px;margin-bottom:6px';
        const hint = document.createElement('div');
        hint.textContent = '队伍人数为 X 时，按前 X 个光环为每名成员推荐最终值最高的最优解；选「（不参与）」跳过该槽位';
        hint.style.cssText = 'color:#7f93bb;font-weight:400;font-size:11px;margin-bottom:10px';
        box.appendChild(title);
        box.appendChild(hint);
        const selects = [];
        for (let i = 0; i < 5; i++) {
            const row = document.createElement('div');
            row.style.cssText = 'display:flex;align-items:center;gap:8px;margin-bottom:8px';
            const lab = document.createElement('span');
            lab.textContent = '光环' + (i + 1);
            lab.style.cssText = 'width:44px;color:#c3d2f2;flex-shrink:0';
            const sel = document.createElement('select');
            sel.style.cssText = 'flex:1;padding:4px 6px;border:1px solid #45598c;border-radius:5px;background:#0e1830;color:#eef3ff;font:12px system-ui,sans-serif';
            sel.appendChild(new Option('（不参与）', ''));
            Object.keys(AURA_MAP).forEach(function (k) {
                sel.appendChild(new Option((AURA_STATS[k] && AURA_STATS[k].label) || k, k));
            });
            sel.value = list[i] || '';
            row.appendChild(lab);
            row.appendChild(sel);
            box.appendChild(row);
            selects.push(sel);
        }
        // 唯一性约束：每种光环只携带一个 → 其他槽位中已选的光环禁用（灰色不可选）
        function refreshAuraAvailability() {
            const chosen = selects.map(function (s) { return s.value; }).filter(Boolean);
            selects.forEach(function (s) {
                Array.from(s.options).forEach(function (opt) {
                    if (!opt.value) { opt.disabled = false; return; }
                    opt.disabled = chosen.indexOf(opt.value) >= 0 && s.value !== opt.value;
                });
            });
        }
        selects.forEach(function (sel) { sel.addEventListener('change', refreshAuraAvailability); });
        refreshAuraAvailability();
        const btns = document.createElement('div');
        btns.style.cssText = 'display:flex;gap:8px;margin-top:12px';
        const mkBtn = function (text, bg) {
            const b = document.createElement('button');
            b.type = 'button';
            b.textContent = text;
            b.style.cssText = 'border:0;border-radius:6px;padding:5px 10px;background:' + bg + ';color:#fff;cursor:pointer;font:600 12px/1 system-ui,sans-serif';
            return b;
        };
        const save = mkBtn('保存', '#0a84ff');
        save.addEventListener('click', function () {
            setAuraPriority(selects.map(function (s) { return s.value; }));
            overlay.parentNode.removeChild(overlay);
            syncAuraRecoInfo();   // 立即按新优先级刷新组队界面信息块
            showAssignmentToast('光环优先级已保存', 3000);
        });
        // 清除缓存：删掉本功能生成的成员信息缓存（队友资料 + 成员名映射），信息块回到「等待资料」
        const clearCache = mkBtn('清除缓存', '#b45309');
        clearCache.addEventListener('click', function () {
            resetAuraServerCache();
            [PARTY_PROFILE_KEY, PARTY_NAME_CACHE_KEY].forEach(function (k) {
                try { localStorage.removeItem(k); } catch (_) {}
            });
            syncAuraRecoInfo();
            showAssignmentToast('已清除光环推荐的成员信息缓存', 3000);
        });
        const close = mkBtn('关闭', '#344879');
        close.addEventListener('click', function () { overlay.parentNode.removeChild(overlay); });
        btns.appendChild(save);
        btns.appendChild(clearCache);
        btns.appendChild(close);
        box.appendChild(btns);
        overlay.appendChild(box);
        overlay.addEventListener('click', function (e) { if (e.target === overlay) overlay.parentNode.removeChild(overlay); });
        document.body.appendChild(overlay);
    }

    // ═══════════════════════════════════════════════════════════════════════
    // ── 报名与排刀一致性检查（仅会长可见按钮）────────────────────────────
    // 数据源：游戏 GameState 的 guildCharacterDict（真实报名：signedUpSkilling/CombatTrialHrid）
    //        + 点击时单独读取的最新共享排刀（不读取成员资料、技能和光环）。
    function signupNameMap(gs) {
        const out = {};
        try {
            const sharable = gs && (gs.guildSharableCharacterMap || gs.guildSharableCharacterDict);
            if (sharable instanceof Map) {
                for (const [k, v] of sharable.entries()) {
                    const nm = String((v && (v.name ?? v.characterName)) || '').trim();
                    if (nm) out[String(k)] = nm;
                }
            } else if (sharable && typeof sharable === 'object') {
                for (const [k, v] of Object.entries(sharable)) {
                    const nm = String((v && (v.name ?? v.characterName)) || '').trim();
                    if (nm) out[k] = nm;
                }
            }
        } catch (_) {}
        return out;
    }
    function collectSignupMismatches(gs, plan = assignmentState.doc) {
        if (!plan || !plan.m) return { error: '云端排刀没有成员分配，请先发布试炼' };
        const nameById = signupNameMap(gs);
        // characterID → 游戏内真实报名
        const signups = {};
        try {
            const chars = gs && (gs.guildCharacterDict || gs.guildCharacterMap);
            const rows = chars instanceof Map ? [...chars.entries()] : Object.entries(chars || {});
            for (const [key, row] of rows) {
                if (!row || typeof row !== 'object') continue;
                const cid = String(row.characterID ?? row.characterId ?? key);
                const nm = nameById[cid] || '';
                if (!nm) continue;
                signups[nm] = {
                    skilling: String(row.signedUpSkillingTrialHrid || '').trim(),
                    combat: String(row.signedUpCombatTrialHrid || '').trim(),
                };
            }
        } catch (_) {}
        const lines = [];
        const seen = new Set();
        const lifeSkillName = idx => {
            const k = Array.isArray(plan.k) ? Number(plan.k[idx]) : NaN;
            return (Number.isInteger(k) && k >= 0 && k < SKILL_LABELS_CN.length) ? SKILL_LABELS_CN[k] : '';
        };
        Object.keys(plan.m).forEach(function (name) {
            const entry = plan.m[name];
            if (!Array.isArray(entry) || entry.length < 2) return;
            seen.add(name);
            const lifeIdx = Number(entry[0]);
            const mask = Number(entry[1]) || 0;
            const su = signups[name];
            if (!su) return; // 公会数据里没有这个人 → 跳过
            // 生活
            if (Number.isInteger(lifeIdx) && lifeIdx >= 0) {
                const want = lifeSkillName(lifeIdx);
                const wantHrid = (function () {
                    const k = Array.isArray(plan.k) ? Number(plan.k[lifeIdx]) : NaN;
                    return (Number.isInteger(k) && k >= 0 && k < SKILL_KEYS.length) ? ('/guild_skilling/' + SKILL_KEYS[k]) : '';
                })();
                if (!su.skilling) lines.push(name + ' · 生活：未报名（应为 ' + want + '）');
                else if (wantHrid && su.skilling.toLowerCase() !== wantHrid.toLowerCase()) {
                    const got = String(su.skilling).split('/').pop();
                    const gotZh = SKILL_LABELS_CN[SKILL_KEYS.indexOf(got)] || got;
                    lines.push(name + ' · 生活：报了 ' + gotZh + '，应为 ' + want);
                }
            }
            // 战斗
            const wantSlugs = [];
            for (let i = 0; i < BATTLE_TRIAL_SLUGS.length; i++) if (mask & (1 << i)) wantSlugs.push(BATTLE_TRIAL_SLUGS[i]);
            if (wantSlugs.length) {
                const wantZh = wantSlugs.map(s => (BATTLE_TRIAL_ZH[s] || s)).join('/');
                if (!su.combat) lines.push(name + ' · 战斗：未报名（应为 ' + wantZh + '）');
                else {
                    const gotSlug = String(su.combat).split('/').pop().toLowerCase();
                    if (wantSlugs.indexOf(gotSlug) < 0) {
                        const gotZh = BATTLE_TRIAL_ZH[gotSlug] || gotSlug;
                        lines.push(name + ' · 战斗：报了 ' + gotZh + '，应为 ' + wantZh);
                    }
                }
            } else if (su.combat) {
                const gotZh = BATTLE_TRIAL_ZH[String(su.combat).split('/').pop()] || String(su.combat).split('/').pop();
                lines.push(name + ' · 战斗：排刀无战斗但报了 ' + gotZh);
            }
        });
        // 排刀里没有、但游戏里报了名的人
        Object.keys(signups).forEach(function (name) {
            if (seen.has(name)) return;
            const su = signups[name];
            const parts = [];
            if (su.skilling) { const s = String(su.skilling).split('/').pop(); parts.push('生活 ' + (SKILL_LABELS_CN[SKILL_KEYS.indexOf(s)] || s)); }
            if (su.combat) { const s = String(su.combat).split('/').pop(); parts.push('战斗 ' + (BATTLE_TRIAL_ZH[s] || s)); }
            if (parts.length) lines.push(name + ' · 不在排刀中（已报 ' + parts.join('，') + '）');
        });
        return { lines: lines };
    }
    function showSignupModal(lines) {
        const old = document.getElementById('kunpo-signup-modal');
        if (old && old.parentNode) old.parentNode.removeChild(old);
        const overlay = document.createElement('div');
        overlay.id = 'kunpo-signup-modal';
        overlay.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center';
        const box = document.createElement('div');
        box.style.cssText = 'width:min(560px,92vw);max-height:80vh;display:flex;flex-direction:column;padding:16px;border-radius:12px;'
            + 'background:linear-gradient(145deg,#152447,#1d3566);color:#eef3ff;border:1px solid #6f9bd8;box-shadow:0 10px 28px rgba(3,10,26,.55);font:12.5px/1.5 system-ui,sans-serif';
        const title = document.createElement('div');
        title.style.cssText = 'font-weight:700;font-size:15px;margin-bottom:10px;color:#ff737b';
        title.textContent = lines.length ? ('报名与排刀不一致：' + lines.length + ' 处') : '报名与排刀全部一致';
        const close = document.createElement('button');
        close.type = 'button'; close.textContent = '×';
        close.style.cssText = 'position:absolute;top:8px;right:12px;background:none;border:0;color:#c3d2f2;font:700 20px/1 system-ui;cursor:pointer';
        close.addEventListener('click', function () { overlay.remove(); });
        const list = document.createElement('div');
        list.style.cssText = 'overflow:auto;white-space:pre-wrap;padding-right:6px';
        list.textContent = lines.length ? lines.join('\n') : '所有成员的生活/战斗报名均与排刀一致。';
        box.style.position = 'relative';
        box.appendChild(close);
        box.appendChild(title);
        box.appendChild(list);
        overlay.appendChild(box);
        overlay.addEventListener('click', function (ev) { if (ev.target === overlay) overlay.remove(); });
        document.body.appendChild(overlay);
    }
    async function runSignupCheck() {
        if (!getGameState()) { showAssignmentToast('尚未读取到游戏数据'); return; }
        if (state.signupCheckBusy) { showAssignmentToast('正在检查报名，请稍候'); return; }
        state.signupCheckBusy = true;
        const button = state.signupBtn, characterId = state.character?.id;
        if (button) button.disabled = true;
        showAssignmentToast('正在获取最新排刀并检查报名…');
        try {
            const plan = await guildCloudFetchSignupPlan();
            const gs = getGameState();
            if (!gs || String(state.character?.id) !== String(characterId)) throw new Error('当前登录角色已变化，请重新检查报名');
            const res = collectSignupMismatches(gs, plan);
            if (res.error) { showAssignmentToast(res.error); return; }
            showSignupModal(res.lines || []);
        } catch (error) { showAssignmentToast('检查报名失败：' + (error.message || String(error)), 8000); }
        finally { state.signupCheckBusy = false; if (button) button.disabled = false; }
    }

    // BEGIN DIY CLOUD SHARE
    // 仅打开分享窗口时读取；北京时间当天复用缓存，手动“重新拉取”才强制更新。
    const diyShareMemory = new Map(), diyShareFlights = new Map();
    let diyShareGeneration = 0;
    function diyShareDay(now = Date.now()) {
        return new Date(now + 8 * 3600000).toISOString().slice(0, 10);
    }
    function diyShareValidateItems(items) {
        if (!Array.isArray(items) || items.length > 100) throw new Error('插件分享列表格式不正确');
        return items.map(item => {
            if (!item || typeof item.name !== 'string' || !item.name.trim() || item.name.length > 120 || typeof item.content !== 'string' || item.content.length > 10000) throw new Error('插件分享条目格式不正确');
            const url = typeof item.url === 'string' ? item.url.trim() : '';
            if (!url || url.length > 2000 || /[\u0000-\u0020\u007f]/.test(url)) throw new Error('插件下载地址格式不正确');
            const parsed = new URL(url);
            if (!['https:', 'http:'].includes(parsed.protocol) || !parsed.hostname || parsed.username || parsed.password) throw new Error('插件下载地址仅支持不含用户名、密码的 HTTP 或 HTTPS 链接');
            return { name: item.name.trim(), url, content: item.content };
        });
    }
    function diyShareValidate(value) {
        if (!value || typeof value !== 'object' || Array.isArray(value) || typeof value.title !== 'string' || !value.title.trim() || value.title.length > 80) throw new Error('插件分享配置格式不正确');
        return {
            title: value.title.trim(),
            items: diyShareValidateItems(value.items),
            commonItems: value.commonItems === undefined ? [] : diyShareValidateItems(value.commonItems),
        };
    }
    function diyShareDefaultConfig() {
        return diyShareValidate({title:'DIY插件分享',items:DIY_SHARE_ITEMS});
    }
    function clearDiyShareCacheState() {
        diyShareGeneration++;diyShareMemory.clear();diyShareFlights.clear();
    }
    function diyShareCacheKey(cfg) {
        return 'kunpo_cloud_cache_v3::diy-share::' + JSON.stringify([getCosApiBase(),String(cfg.guild || 'KUNPO').toUpperCase()]);
    }
    function diyShareReadCache(key) {
        const memory=diyShareMemory.get(key);if(memory)return memory;
        try {
            const raw=JSON.parse(localStorage.getItem(key) || 'null');
            if(raw?.version!==1 || typeof raw.day!=='string')return null;
            const config = diyShareValidate(raw.config);
            // 旧版写缓存时会丢弃 commonItems。首次升级后重新读取，失败仍可回退到原 DIY 条目。
            const day = raw.config.commonItems === undefined ? '' : raw.day;
            const cached = {version:1, day, checkedAt:Number(raw.checkedAt)||0, config, notice:String(raw.notice || ''), revision:typeof raw.revision==='string'?raw.revision:null};
            diyShareMemory.set(key,cached);return cached;
        } catch (_) { return null; }
    }
    function diyShareLoadConfig(force = false) {
        const cfg=assignmentConfig() || {guild:'KUNPO'},key=diyShareCacheKey(cfg),day=diyShareDay(),cached=diyShareReadCache(key);
        if(diyShareFlights.has(key))return diyShareFlights.get(key);
        if(!force && cached?.day===day)return Promise.resolve({...cached,fromCache:true});
        const generation=diyShareGeneration;
        const pending=(async()=>{
            let result;
            try {
                const response=await guildCloudClient(cfg).call({action:'diy-share-get'});
                const config=response.config===null?diyShareDefaultConfig():diyShareValidate(response.config);
                result={version:1,day,checkedAt:Date.now(),config,revision:response.revision || null,notice:response.config===null?'云端尚未配置，当前显示内置 DIY 条目。管理员可在试炼计算器的“插件分享管理”中保存配置。':'已从云端更新；北京时间今天再次打开将读取缓存。'};
            } catch (_) {
                result={version:1,day,checkedAt:Date.now(),config:cached?.config || diyShareDefaultConfig(),revision:cached?.revision || null,notice:cached?'拉取失败，保留上次内容；今天将读取缓存，可点击“重新拉取”重试。':'拉取失败，当前显示内置 DIY 条目。请稍后点击“重新拉取”。'};
            }
            if(generation!==diyShareGeneration)throw new Error('缓存已清除，请重新打开分享窗口');
            diyShareMemory.set(key,result);
            try{localStorage.setItem(key,JSON.stringify(result));}catch(_){}
            return {...result,fromCache:false};
        })();
        diyShareFlights.set(key,pending);
        pending.finally(()=>{if(diyShareFlights.get(key)===pending)diyShareFlights.delete(key);}).catch(()=>{});
        return pending;
    }
    function showDiyShareModal() {
        document.getElementById('kunpo-diy-share-modal')?.remove();
        const overlay=document.createElement('div');overlay.id='kunpo-diy-share-modal';
        overlay.style.cssText='position:fixed;inset:0;z-index:2147483647;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center';
        const box=document.createElement('div');
        box.style.cssText='position:relative;box-sizing:border-box;width:min(560px,92vw);max-height:80vh;display:flex;flex-direction:column;padding:12px 16px 16px;border-radius:12px;background:linear-gradient(145deg,#152447,#1d3566);color:#eef3ff;border:1px solid #6f9bd8;box-shadow:0 10px 28px rgba(3,10,26,.55);font:12.5px/1.5 system-ui,sans-serif';
        const tabs = document.createElement('div');
        tabs.setAttribute('role', 'tablist');
        tabs.setAttribute('aria-label', '插件分享');
        tabs.style.cssText = 'display:flex;flex:none;gap:8px;margin:0 32px 12px 0';
        const close = document.createElement('button');
        close.type = 'button';
        close.textContent = '×';
        close.setAttribute('aria-label', '关闭');
        close.style.cssText = 'position:absolute;top:12px;right:8px;width:32px;height:34px;padding:0;background:none;border:0;color:#dbe6fb;font-size:22px;line-height:1;cursor:pointer';
        close.onclick = () => overlay.remove();

        // 两页共享网格区域，切页时保持弹窗高度和各自的滚动位置。
        const pages = document.createElement('div');
        pages.style.cssText = 'display:grid;grid-template: minmax(0,1fr) / minmax(0,1fr);min-height:0';
        const commonPanel = document.createElement('div');
        const diyPanel = document.createElement('div');
        const sections = [
            { key: 'common', label: '常用插件分享', panel: commonPanel },
            { key: 'diy', label: 'DIY分享', panel: diyPanel },
        ];
        function selectTab(key) {
            for (const section of sections) {
                const { tab, panel } = section;
                const active = section.key === key;
                tab.setAttribute('aria-selected', String(active));
                tab.tabIndex = active ? 0 : -1;
                tab.style.background = active ? '#31568d' : 'rgba(255,255,255,.04)';
                tab.style.borderColor = active ? '#80b6ff' : '#405d8b';
                tab.style.color = active ? '#fff' : '#b8cbe9';
                panel.style.visibility = active ? 'visible' : 'hidden';
                panel.inert = !active;
            }
        }
        for (const section of sections) {
            const { key, label, panel } = section;
            const tab = document.createElement('button');
            section.tab = tab;
            tab.type = 'button';
            tab.id = 'kunpo-share-tab-' + key;
            tab.textContent = label;
            tab.style.cssText = 'flex:1;min-width:0;height:34px;padding:0 4px;border:1px solid;border-radius:7px;font:700 14px/1.3 system-ui,sans-serif;cursor:pointer';
            panel.id = 'kunpo-share-panel-' + key;
            panel.style.cssText = 'grid-area:1/1;min-height:0;overflow:auto;padding-right:4px;overflow-wrap:anywhere';
            tab.setAttribute('role', 'tab');
            tab.setAttribute('aria-controls', panel.id);
            panel.setAttribute('role', 'tabpanel');
            panel.setAttribute('aria-labelledby', tab.id);
            tab.onclick = () => selectTab(key);
            tabs.append(tab);
            pages.append(panel);
        }
        tabs.onkeydown = event => {
            if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
            event.preventDefault();
            const other = sections.find(section => section.tab !== event.target);
            selectTab(other.key);
            other.tab.focus();
        };
        selectTab('diy');

        const tools=document.createElement('div');tools.style.cssText='display:flex;flex:none;align-items:center;gap:10px;margin-bottom:10px';
        const refresh=document.createElement('button');refresh.type='button';refresh.textContent='重新拉取';refresh.style.cssText='flex:none;padding:5px 10px;background:#315180;color:white;border:1px solid #6f9bd8;border-radius:5px;cursor:pointer';
        const status = document.createElement('div');
        status.setAttribute('role', 'status');
        status.style.cssText = 'font-size:11px;color:#b8cbe9';
        tools.append(refresh, status);
        function renderList(panel, items, emptyText) {
            if (!items.length) {
                const empty = document.createElement('div');
                empty.style.cssText = 'padding:28px 0;text-align:center;color:#b8cbe9';
                empty.textContent = emptyText;
                panel.replaceChildren(empty);
                return;
            }
            const cards = items.map((item, index) => {
                const card = document.createElement('div');
                card.style.cssText = 'margin:0 0 10px;padding:10px 12px;border-radius:10px;background:rgba(255,255,255,.06);border:1px solid rgba(111,155,216,.35)';
                const head = document.createElement('div');
                head.style.cssText = 'font-size:16px;font-weight:700;line-height:1.4';
                const link = document.createElement('a');
                link.textContent = item.name;
                link.href = item.url;
                link.target = '_blank';
                link.rel = 'noopener noreferrer';
                link.title = '点击下载：' + item.url;
                link.style.cssText = 'color:#8fc3ff;text-decoration:underline;cursor:pointer';
                head.append((index + 1) + '. ', link);
                const body = document.createElement('div');
                body.textContent = item.content;
                body.style.cssText = 'margin-top:4px;white-space:pre-wrap;word-break:break-word;color:#dbe6fb';
                card.append(head, body);
                return card;
            });
            panel.replaceChildren(...cards);
        }
        function render(config) {
            renderList(commonPanel, config.commonItems, '暂无常用插件。');
            renderList(diyPanel, config.items, '暂无分享内容。');
        }
        const load=async force=>{
            refresh.disabled=true;status.textContent='正在读取插件分享配置…';
            try{
                const result=await diyShareLoadConfig(force);
                if(document.getElementById(overlay.id)!==overlay)return;
                render(result.config);status.textContent=(result.fromCache?'今日缓存 · ':'')+result.notice;
            }catch(_){if(document.getElementById(overlay.id)===overlay)status.textContent='缓存已清除，请关闭后重新打开。';}
            finally{refresh.disabled=false;}
        };
        refresh.onclick=()=>{void load(true);};
        box.append(tabs, close, tools, pages);
        overlay.append(box);overlay.onclick=event=>{if(event.target===overlay)overlay.remove();};document.body.append(overlay);
        render(diyShareDefaultConfig());void load(false);
    }
    // END DIY CLOUD SHARE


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
    const UPDATE_PRIMARY_URL = 'https://raw.githubusercontent.com/Chen19970809/MWI_Trial_Calculator/refs/heads/main/KUNPO%E8%AF%95%E7%82%BC%E4%B8%93%E7%94%A8.user.js';
    const UPDATE_FALLBACK_URL = 'https://cdn.jsdelivr.net/gh/Chen19970809/MWI_Trial_Calculator@main/KUNPO%E8%AF%95%E7%82%BC%E4%B8%93%E7%94%A8.user.js';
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
        addAuraRecoButton();
        ensureAuraHoverTooltip();   // 成员卡片悬停显示全部光环等级（仅启用光环推荐时生效）
        initOptionalFeatures();   // 可选功能模块（动作页库存 / 升级时间）：按设置勾选启动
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
