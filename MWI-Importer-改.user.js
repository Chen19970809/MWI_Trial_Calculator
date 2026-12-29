// ==UserScript==
// @name         MWI-Importer-改配装导出
// @namespace    http://tampermonkey.net/
// @version      2.6.4
// @description  脚本基于Mooneycalc-Importer v5.3，支持 shykai Test 版腰带、符石、组队导出及单人配装对比；队伍页可自动获取全员资料和配装。
// @match        https://www.milkywayidle.com/*
// @match        https://www.milkywayidlecn.com/*
// @match        https://shykai.github.io/MWICombatSimulatorTest/*
// @run-at       document-start
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_setClipboard
// @grant        GM_listValues
// @grant        GM_deleteValue
// @grant        GM_xmlhttpRequest
// @grant        GM_registerMenuCommand
// @grant        unsafeWindow
// @connect      api.textdb.online
// @connect      clipboard.im
// @require      https://cdnjs.cloudflare.com/ajax/libs/lz-string/1.5.0/lz-string.min.js
// @downloadURL https://raw.githubusercontent.com/Chen19970809/MWI_Trial_Calculator/refs/heads/main/MWI-Importer-%E6%94%B9.user.js
// @updateURL https://raw.githubusercontent.com/Chen19970809/MWI_Trial_Calculator/refs/heads/main/MWI-Importer-%E6%94%B9.user.js
// @homepageURL https://github.com/Chen19970809/MWI_Trial_Calculator
// ==/UserScript==


(function () {
    "use strict";
    const userLanguage = navigator.language || navigator.userLanguage;
    const isZH = userLanguage.startsWith("zh");
    let profile_arr = new Array();
    const AUTO_IMPORT_TEAM_DEFAULT = false; // 菜单可切换；默认只选中队伍，不自动覆盖模拟器配置。
    const IMPORTER_AUTO_TEAM_KEY = "mwi_importer_auto_team";
    const IMPORTER_HIDE_LOADOUT_BUTTONS_KEY = "mwi_importer_hide_loadout_buttons_v1";
    const IMPORTER_ACTIVE_CHARACTER_KEY = "mwi_importer_active_character_v1";
    const IMPORTER_GAME_CHARACTER_KEY = "mwi_importer_game_character_v1";
    const IMPORTER_SIM_CHARACTER_KEY = "mwi_importer_sim_character_v1";
    let currentTabCharacter = "";
    let simulatorImportSequence = 0;
    const simulatorCharacterIdentities = new Map();
    let nativeSimulatorExportContext = null;
    const simulatorTeamState = {character: "", manual: false, initialized: false, attempts: 0};
    function parseCachedObject(key) {
        try {
            const raw = GM_getValue(key, null);
            const value = typeof raw === "string" ? JSON.parse(raw) : raw;
            return value && typeof value === "object" ? value : null;
        } catch (_) { return null; }
    }
    function getCharacterSnapshot(name) {
        const profile = parseCachedObject("profile_" + String(name || "").trim());
        return profile && profile.character && profile.character.name === name ? profile : null;
    }
    function rememberGameCharacter(name) {
        name = String(name || "").trim();
        if (!name) return;
        try { sessionStorage.setItem(IMPORTER_GAME_CHARACTER_KEY, name); } catch (_) {}
        if (document.visibilityState === "hidden" || (typeof document.hasFocus === "function" && !document.hasFocus())) return;
        GM_setValue(IMPORTER_ACTIVE_CHARACTER_KEY, JSON.stringify({name: name, at: Date.now()}));
    }
    function resolveSimulatorCharacter() {
        try {
            const url = new URL(window.location.href);
            const explicit = url.searchParams.get("mwiCharacter") || new URLSearchParams(url.hash.slice(1)).get("mwiCharacter");
            if (explicit && explicit.trim()) return explicit.trim();
        } catch (_) {}
        try {
            const saved = sessionStorage.getItem(IMPORTER_SIM_CHARACTER_KEY);
            if (saved && saved.trim()) return saved.trim();
        } catch (_) {}
        const active = parseCachedObject(IMPORTER_ACTIVE_CHARACTER_KEY);
        if (active && typeof active.name === "string" && active.name.trim()) return active.name.trim();
        const legacy = parseCachedObject("init_character_data");
        return String(legacy && legacy.character && legacy.character.name || "").trim();
    }
    function getImportCharacterName(checkedProfile) {
        return String(checkedProfile || simulatorTeamState.character || currentTabCharacter || "").trim();
    }
    function startCharacterContextTracking() {
        const publish = () => rememberGameCharacter(currentTabCharacter);
        window.addEventListener("focus", publish);
        document.addEventListener("visibilitychange", publish);
        // 给新开的模拟器页面传递来源角色，四开时不依赖共享的最后登录记录。
        const tagLink = (ev) => {
            const link = ev.target && ev.target.closest ? ev.target.closest("a[href]") : null;
            if (!link || !currentTabCharacter) return;
            try {
                const url = new URL(link.href, window.location.href);
                if (!/^https?:$/.test(url.protocol) || !/\/MWICombatSimulatorTest(?:\/|$)/i.test(url.pathname)) return;
                url.searchParams.set("mwiCharacter", currentTabCharacter);
                link.href = url.href;
                rememberGameCharacter(currentTabCharacter);
            } catch (_) {}
        };
        document.addEventListener("pointerdown", tagLink, true);
        document.addEventListener("click", tagLink, true);
        document.addEventListener("auxclick", tagLink, true);
    }
    function registerAutoTeamImportMenu() {
        if (typeof GM_registerMenuCommand !== "function") return;
        const enabled = GM_getValue(IMPORTER_AUTO_TEAM_KEY, AUTO_IMPORT_TEAM_DEFAULT) === true;
        GM_registerMenuCommand((enabled ? "✅ " : "⬜ ") + (isZH ? "打开模拟器后自动导入队伍" : "Auto-import team when opening simulator"), function () {
            const next = GM_getValue(IMPORTER_AUTO_TEAM_KEY, AUTO_IMPORT_TEAM_DEFAULT) !== true;
            GM_setValue(IMPORTER_AUTO_TEAM_KEY, next);
            alert(isZH ? "自动导入队伍已" + (next ? "开启" : "关闭") + "，下次打开模拟器时生效。" : "Auto-import is now " + (next ? "enabled" : "disabled") + ". Applies when opening the simulator.");
        });
    }
    function cacheCurrentPartyRoster(obj) {
        if (!currentTabCharacter || !Object.prototype.hasOwnProperty.call(obj, "partyInfo")) return;
        const pi = obj.partyInfo;
        let names = [];
        if (pi && pi.partySlotMap) {
            const slots = Object.values(pi.partySlotMap).filter(slot => slot && slot.characterID);
            const owner = getCharacterSnapshot(currentTabCharacter);
            for (const slot of slots) {
                const mate = pi.sharableCharacterMap && pi.sharableCharacterMap[slot.characterID];
                const name = mate && mate.name || (String(slot.characterID) === String(owner && owner.character && owner.character.id) ? currentTabCharacter : "");
                // 队伍名单尚未加载完整时不把它误写成单人队伍。
                if (!name) return;
                names.push(name);
            }
        } else if (pi !== null) return;
        if (!names.length) names = [currentTabCharacter];
        names = Array.from(new Set(names));
        if (!names.includes(currentTabCharacter)) return;
        const at = Date.now();
        GM_setValue("party_roster_" + currentTabCharacter, JSON.stringify({
            type: "party_roster", owner: currentTabCharacter, combatStartTime: at,
            players: names.map(name => ({character: {name: name}})),
        }));
        const profile = getCharacterSnapshot(currentTabCharacter);
        if (profile) {
            profile.partyInfo = pi;
            profile._mwiRosterUpdatedAt = at;
            GM_setValue("profile_" + currentTabCharacter, JSON.stringify(profile));
        }
    }
    async function initializeSimulatorTeam(button) {
        if (simulatorTeamState.manual || simulatorTeamState.initialized) return;
        if (!simulatorTeamState.character) simulatorTeamState.character = resolveSimulatorCharacter();
        generateComboList(GM_getValue("profile_arr", []));
        const select = document.getElementById("profile-combo-container");
        const selected = select && select.value;
        const name = simulatorTeamState.character;
        if (!selected || !name || !getCharacterSnapshot(selected)) {
            if (++simulatorTeamState.attempts < 10) {
                setTimeout(() => { void initializeSimulatorTeam(button); }, 1000);
            } else reportTeamImportStatus(isZH ? "未找到登录角色的队伍，请刷新对应游戏页面，或手动选择队伍。" : "No team found for the current character. Refresh its game page or select a team manually.");
            return;
        }
        simulatorTeamState.initialized = true;
        try { sessionStorage.setItem(IMPORTER_SIM_CHARACTER_KEY, name); } catch (_) {}
        const best = findBestTeamSnapshot(selected, "");
        const members = best ? best.names : [selected];
        let text = isZH ? "已切换至角色「" + name + "」所属队伍\n队员：" + members.join("、") : "Selected " + name + "'s team\nMembers: " + members.join(", ");
        if (GM_getValue(IMPORTER_AUTO_TEAM_KEY, AUTO_IMPORT_TEAM_DEFAULT) === true) {
            try {
                const ok = await importCombatSimData(button, selected);
                text += isZH ? (ok ? "\n已自动导入模拟器。" : "\n自动导入未完成，请检查队友数据后手动导入。") : (ok ? "\nAutomatically imported." : "\nAuto-import incomplete. Check member data and import manually.");
            } catch (error) {
                text += isZH ? "\n自动导入失败，请检查队友数据后手动导入。" : "\nAuto-import failed. Check member data and import manually.";
                console.warn("[MWI-Importer] 自动导入失败", error);
            }
        } else text += isZH ? "\n自动导入已关闭，可点击“单人/组队导入”。" : "\nAuto-import is off. Click the team import button to import.";
        reportTeamImportStatus(text);
    }

    const SCRIPT_SIMULATE_TIME = "24";//模拟时长
    // 队伍页可一键获取，也保留手动查看资料和配装的数据捕获。

    if (document.URL.includes("milkywayidle.com") || document.URL.includes("milkywayidlecn.com")) {
        hookWS();
        startLoadoutCopyButtonSync();
        startAutoPartyButtonSync();
        hookWSSendCapture();
        startCharacterContextTracking();
    } else if (document.URL.includes("mooneycalc")) {
        addImportButton1();
    } else if( document.URL.includes("MWICombatSimulatorTest") || document.URL.includes("localhost")){
        startNativeSimulatorIdentityExport();
        addImportButton4();
        waitSimulationResultsLoading();
    }
    registerClearCacheMenu();
    registerAutoTeamImportMenu();
    registerLoadoutButtonsMenu();

    function registerLoadoutButtonsMenu() {
        if (typeof GM_registerMenuCommand !== 'function') return;
        GM_registerMenuCommand('隐藏配装页功能按钮', () => {
            const hidden = GM_getValue(IMPORTER_HIDE_LOADOUT_BUTTONS_KEY, false) !== true;
            GM_setValue(IMPORTER_HIDE_LOADOUT_BUTTONS_KEY, hidden);
            if (document.URL.includes('milkywayidle')) syncLoadoutCopyButton();
            showLoadoutToast(hidden ? '配装页功能按钮已隐藏，再次点击此菜单可恢复。' : '配装页功能按钮已显示。');
        });
    }

    // ── 油猴菜单：删除本脚本全部缓存数据（GM 存储，不影响游戏本体与其它脚本的存储）──
    function registerClearCacheMenu() {
        if (typeof GM_registerMenuCommand !== "function") return;
        GM_registerMenuCommand(isZH ? "删除所有缓存数据" : "Clear all cached data", function () {
            let keys = [];
            try { keys = GM_listValues() || []; } catch (e) {}
            if (!keys.length) {
                alert(isZH ? "缓存已经是空的" : "Cache is already empty");
                return;
            }
            const ok = confirm(isZH
                ? "确定删除本脚本缓存的全部 " + keys.length + " 条数据吗？\n"
                  + "（各角色登录快照、队友个人资料/配装数据、队伍战斗快照等）\n"
                  + "删除后：刷新游戏网页可自动重建当前角色的数据，\n队友数据需重新点《个人资料》/《查看配装》获取。"
                : "Delete all " + keys.length + " cached entries of this script?\n"
                  + "Refresh the game page afterwards to rebuild your own data;\n"
                  + "teammates' data must be re-captured via profile/loadout views.");
            if (!ok) return;
            let n = 0;
            keys.forEach((k) => {
                try { GM_deleteValue(k); n++; } catch (e) {}
            });
            // 必须重置内存中的角色列表：游戏页下次登录时若内存里还留着旧名单会连同新号一起写回
            profile_arr = new Array();
            try { GM_setValue("profile_arr", profile_arr); } catch (e) {}
            alert(isZH
                ? "已删除 " + n + " 条缓存。\n请刷新游戏网页（自动重建当前角色登录快照），\n再刷新模拟器网页后重新选择角色。"
                : "Deleted " + n + " entries.\nRefresh the game page to rebuild your login snapshot,\nthen refresh the simulator page.");
        });
    }
    function waitSimulationResultsLoading(){
        const waitForNavi = () => {
            if(document.querySelector(`div.row`)?.querySelectorAll(`div.col-md-5`)?.[2]?.querySelector(`div.row > div.col-md-5`))observeResults();
            else setTimeout(waitSimulationResultsLoading, 200);
        };
        waitForNavi();
    }



    function hookWS() {
        const dataProperty = Object.getOwnPropertyDescriptor(MessageEvent.prototype, "data");
        const oriGet = dataProperty.get;

        dataProperty.get = hookedGet;
        Object.defineProperty(MessageEvent.prototype, "data", dataProperty);

        function hookedGet() {
            const socket = this.currentTarget;
            if (!(socket instanceof WebSocket)) {
                return oriGet.call(this);
            }
            if (socket.url.indexOf("api.milkywayidle.com/ws") <= -1 && socket.url.indexOf("api.milkywayidlecn.com/ws") <= -1  && socket.url.indexOf("api-test.milkywayidle.com/ws") <= -1) {

                return oriGet.call(this);
            }

            const message = oriGet.call(this);
            Object.defineProperty(this, "data", { value: message }); // Anti-loop

            return handleMessage(message);
        }
    }

    // 捕获游戏 WebSocket 连接，供《导入模拟器数据》主动发送配装槽位更新使用
    let gameSocket = null;
    function hookWSSendCapture() {
        const origSend = WebSocket.prototype.send;
        WebSocket.prototype.send = function (data) {
            try {
                if (!gameSocket && this && this.url
                    && (this.url.indexOf("api.milkywayidle.com/ws") > -1
                        || this.url.indexOf("api.milkywayidlecn.com/ws") > -1
                        || this.url.indexOf("api-test.milkywayidle.com/ws") > -1)) {
                    gameSocket = this;
                }
            } catch (e) {}
            return origSend.call(this, data);
        };
    }

    let current_team_battle = "";
    // 当前标签页自己的角色名（收到 init_character_data 时记录；多开时各 tab 的名册归属各自角色）
    function handleMessage(message) {
        let obj = JSON.parse(message);
        //const keys = GM_listValues();
        //console.log('keys',keys);
        // keys.forEach(key => { GM_deleteValue(key); });
        if (obj && obj.type === "init_character_data") {
            currentTabCharacter = obj.character.name || currentTabCharacter;
            rememberGameCharacter(currentTabCharacter);

            if(GM_getValue("profile_arr"))
            {
                profile_arr = GM_getValue("profile_arr");
            }

            if(!profile_arr.includes(obj.character.name)){
                profile_arr.push(obj.character.name);
            }

            // profile_arr.reverse();
            // console.log("profileArr",profile_arr);
            GM_setValue("profile_arr", profile_arr);
            GM_setValue("profile_" + obj.character.name, message);
            GM_setValue("init_character_data",message);

            // 不进战斗也预写一份 team_battle_ 最小快照：
            // constructImportJsonObj_team 只读 players 名单，装备/等级等实际数据仍取自 profile_xxx；
            // 真实进入战斗后会被 new_battle 的完整消息覆盖
            let tb_players = [];
            if (obj.partyInfo && obj.partyInfo.partySlotMap) {
                Object.values(obj.partyInfo.partySlotMap).forEach((slot) => {
                    if (slot && slot.characterID && obj.partyInfo.sharableCharacterMap && obj.partyInfo.sharableCharacterMap[slot.characterID]) {
                        tb_players.push({ character: { name: obj.partyInfo.sharableCharacterMap[slot.characterID].name } });
                    }
                });
            }
            if (tb_players.length === 0) {
                tb_players = [{ character: { name: obj.character.name } }];
            }
            let tb_snapshot = JSON.stringify({ type: "new_battle", combatStartTime: Date.now(), players: tb_players });
            GM_setValue("team_battle_" + obj.character.name, tb_snapshot);
            if (tb_players[0].character.name !== obj.character.name) {
                GM_setValue("team_battle_" + tb_players[0].character.name, tb_snapshot);
            }
            const init_client_data = JSON.parse(LZString.decompressFromUTF16(localStorage.getItem('initClientData')));
            if(init_client_data) {
                GM_setValue("initData_levelExperienceTable", init_client_data.levelExperienceTable);
                GM_setValue("initData_abilityDetailMap", init_client_data.abilityDetailMap);
                GM_setValue("initData_itemDetailMap", init_client_data.itemDetailMap || {});
                GM_setValue("initData_equipmentTypeDetailMap", init_client_data.equipmentTypeDetailMap || {});
                GM_setValue("initData_labyrinthCrateDetailMap", init_client_data.labyrinthCrateDetailMap || {});
            }

        }else if (obj && obj.type === "new_battle"){
            let newBattleHandler = [];
            obj.players.forEach((player) => {
                newBattleHandler.push(player.name);
            });

            // console.log("new_battle",newBattleHandler);

            //以防万一 留一个旧的team battle
            current_team_battle = message;

            GM_setValue("team_battle_" + newBattleHandler[0], message);
        }else if (obj && obj.type === "profile_shared"){
            GM_setValue(obj.profile.sharableCharacter.name, message);
            // 若之前点开过配装，把缓存的 loadout 战斗字段合并回存档
            let cachedLo = GM_getValue("loadout_cache_" + obj.profile.sharableCharacter.name);
            if (cachedLo) {
                mergeLoadoutIntoProfile(obj.profile.sharableCharacter.name, JSON.parse(cachedLo));
            }
            if (!autoPartyBusy) get_sim_json(obj);
        }else if (obj && obj.type === "loadout_shared"){
            // 点开队友配装面板时收到：只处理战斗配装（避免其它动作类型的空配装覆盖战斗数据），
            // 缓存原始 loadout，并把战斗字段覆盖进队友存档
            let lo = obj.loadout;
            if (lo && lo.actionTypeHrid === "/action_types/combat" && lo.sharableCharacter && lo.sharableCharacter.name) {
                GM_setValue("loadout_cache_" + lo.sharableCharacter.name, JSON.stringify(lo));
                mergeLoadoutIntoProfile(lo.sharableCharacter.name, lo);
            }
        }
        cacheCurrentTalismanData(obj);
        cacheCurrentPartyRoster(obj);
        cacheCurrentCombatTarget(obj);
        for (const listener of autoPartyReplyListeners) listener(obj);
        return message;
    }

    function normalizeCombatTarget(action) {
        if (!action || typeof action.actionHrid !== "string" || !action.actionHrid.startsWith("/actions/combat/")) return null;
        const raw = action.difficultyTier;
        // 游戏的零值字段可能省略；战斗动作省略 difficultyTier 时就是 T0。
        const tier = raw === null || raw === undefined ? 0 : raw === "" ? null : Number(raw);
        return { actionHrid: action.actionHrid, difficultyTier: Number.isInteger(tier) && tier >= 0 ? tier : null };
    }

    function combatTargetFromProfile(profile, useCache = true) {
        if (!profile) return null;
        // 始终先读实际动作与队伍设置，旧版空缓存不能遮住有效的队伍目标。
        if (profile.labyrinth && profile.labyrinth.isActive) return null;
        const party = profile.partyInfo && profile.partyInfo.party;
        const partyTarget = normalizeCombatTarget(party);
        const actions = profile.characterActions;
        const first = Array.isArray(actions) ? actions[0] : null;
        const current = normalizeCombatTarget(first);
        if (current) return current;
        // 当前角色可在做生活技能，队伍也可处于招募/候战状态；仍需导入队伍已设置的模拟目标。
        if (partyTarget) return partyTarget;
        // 不把排在生活动作后面的战斗队列误当作当前目标。
        if (first) return null;
        const partyActions = Object.values(profile.partyInfo && profile.partyInfo.partyActionMap || {});
        const targets = partyActions.map(normalizeCombatTarget).filter(Boolean);
        const unique = new Map(targets.map(target => [target.actionHrid + "|" + target.difficultyTier, target]));
        if (unique.size === 1) return unique.values().next().value;
        // 已有明确动作/队伍快照时不复活旧目标；仅兼容缺少原始快照的新版缓存。
        if (Array.isArray(profile.characterActions) || Object.prototype.hasOwnProperty.call(profile, "partyInfo")) return null;
        return useCache && profile._mwiCombatTargetVersion === 3 ? normalizeCombatTarget(profile._mwiCombatTarget) : null;
    }

    function mergeCombatActionUpdates(actions, updates) {
        let result = Array.isArray(actions) ? actions.slice() : [];
        (updates || []).forEach(action => {
            if (!action || action.id === undefined || action.id === null) return;
            const at = result.findIndex(previous => String(previous.id) === String(action.id));
            if (action.isDone) {
                if (at >= 0) result.splice(at, 1);
            } else if (at >= 0) result[at] = action;
            else result.push(action);
        });
        // 与游戏动作队列一致：组队动作在前，其余按 ordinal 排序。
        return result.sort((a, b) => Number(!!b.partyID) - Number(!!a.partyID) || (Number(a.ordinal) || 0) - (Number(b.ordinal) || 0));
    }

    function cacheCurrentCombatTarget(message) {
        if (!currentTabCharacter) return;
        const profile = getCharacterSnapshot(currentTabCharacter);
        if (!profile) return;
        let changed = false;
        if (message.type === "init_character_data") {
            profile.characterActions = message.characterActions || [];
            profile.partyInfo = message.partyInfo || null;
            profile.labyrinth = message.labyrinth || null;
            changed = true;
        } else if (message.type === "setting_updated" && message.characterSetting) {
            const setting = message.characterSetting;
            if (setting.characterID && profile.character.id && String(setting.characterID) !== String(profile.character.id)) return;
            profile.characterSetting = setting;
            GM_setValue("profile_" + currentTabCharacter, JSON.stringify(profile));
            return;
        } else if (message.type === "actions_updated" && Array.isArray(message.endCharacterActions)) {
            profile.characterActions = mergeCombatActionUpdates(profile.characterActions, message.endCharacterActions);
            changed = true;
        } else if (Array.isArray(message.characterActions)) {
            profile.characterActions = message.characterActions;
            changed = true;
        } else if (message.startCharacterAction && message.startCharacterAction.actionHrid) {
            profile.characterActions = mergeCombatActionUpdates(profile.characterActions, [message.startCharacterAction]);
            changed = true;
        } else if (message.type === "action_completed" && message.endCharacterAction && message.endCharacterAction.actionHrid) {
            profile.characterActions = mergeCombatActionUpdates(profile.characterActions, [message.endCharacterAction]);
            changed = true;
        } else if (message.type === "labyrinth_enter" || message.type === "labyrinth_update" || message.type === "labyrinth_updated" || message.type === "labyrinth_exit") {
            if (Object.hasOwn(message, "labyrinth")) profile.labyrinth = message.labyrinth;
            else if (message.type === "labyrinth_enter") profile.labyrinth = { isActive: true };
            else if (message.type === "labyrinth_exit") profile.labyrinth = null;
            changed = true;
        } else if (Object.prototype.hasOwnProperty.call(message, "partyInfo")) {
            profile.partyInfo = message.partyInfo;
            if (!message.partyInfo || message.partyInfo.party && message.partyInfo.party.status !== "battling") {
                profile.characterActions = (profile.characterActions || []).filter(action => !action.partyID);
            }
            changed = true;
        }
        if (!changed) return;
        profile._mwiCombatTarget = combatTargetFromProfile(profile, false);
        // 队伍更新本身携带的目标比上一条动作队列更新更新；无需等待下一波战斗完成。
        const party = message.partyInfo && message.partyInfo.party;
        if (party && party.status === "battling") profile._mwiCombatTarget = normalizeCombatTarget(party) || profile._mwiCombatTarget;
        profile._mwiCombatTargetVersion = 3;
        profile._mwiCombatTargetUpdatedAt = Date.now();
        GM_setValue("profile_" + currentTabCharacter, JSON.stringify(profile));
    }

    async function waitSimulatorCondition(test, isCurrent, timeout = 4000) {
        const deadline = Date.now() + timeout;
        do {
            if (!isCurrent()) return null;
            const result = test();
            if (result) return result;
            await new Promise(resolve => setTimeout(resolve, 100));
        } while (Date.now() < deadline);
        return null;
    }

    function simulatorChange(element, value, checkbox = false) {
        const field = checkbox ? "checked" : "value";
        if (element[field] === value) return;
        element[field] = value;
        element.dispatchEvent(new Event("input", { bubbles: true }));
        element.dispatchEvent(new Event("change", { bubbles: true }));
    }

    async function applySimulatorTeamSetup(teamNames, target, isCurrent) {
        const warnings = [];
        let targetLabel = "";
        const controls = await waitSimulatorCondition(() => {
            const boxes = Array.from(document.querySelectorAll(".player-checkbox"));
            return teamNames.every((_, i) => boxes.some(box => box.id === "player" + (i + 1))) && boxes.length ? boxes : null;
        }, isCurrent);
        if (!controls) return { warnings: [isZH ? "成员选择控件尚未就绪" : "Player selection is not ready"], targetLabel };
        if (target && target.difficultyTier !== null) {
            const match = await waitSimulatorCondition(() => {
                for (const id of ["selectZone", "selectDungeon"]) {
                    const select = document.getElementById(id);
                    const option = select && Array.from(select.options).find(option => option.value === target.actionHrid && !option.disabled);
                    if (option && document.getElementById("selectDifficulty") && document.getElementById("simDungeonToggle")) return { select, option, dungeon: id === "selectDungeon" };
                }
                return null;
            }, isCurrent);
            if (!isCurrent()) return { warnings, targetLabel };
            if (match) {
                const modeIds = ["simAllZoneToggle", "simAllSoloToggle", "simAllLabyrinthsToggle", "simLabyrinthToggle", "simDungeonToggle"];
                const previousModes = modeIds.map(id => document.getElementById(id)).filter(Boolean).map(element => [element, element.checked]);
                const previousValues = ["selectZone", "selectDungeon", "selectDifficulty"].map(id => document.getElementById(id)).filter(Boolean).map(element => [element, element.value]);
                const restore = () => {
                    previousModes.forEach(([element, checked]) => simulatorChange(element, checked, true));
                    previousValues.forEach(([element, value]) => simulatorChange(element, value));
                };
                try {
                    for (const [element] of previousModes) simulatorChange(element, element.id === "simDungeonToggle" && match.dungeon, true);
                    simulatorChange(match.select, target.actionHrid);
                    const difficulty = document.getElementById("selectDifficulty");
                    const tier = String(target.difficultyTier);
                    // 不能把不支持的难度悄悄降为 T0；模式不匹配时整体还原目标设置。
                    const supported = Array.from(difficulty.options).some(option => option.value === tier && !option.disabled);
                    if (!supported) throw new Error("unsupported tier");
                    simulatorChange(difficulty, tier);
                    if (match.select.value !== target.actionHrid || difficulty.value !== tier || document.getElementById("simDungeonToggle").checked !== match.dungeon) throw new Error("selection mismatch");
                    targetLabel = match.option.textContent.trim() + " T" + tier;
                } catch (_) {
                    restore();
                    warnings.push(isZH ? "目标区域或难度不受支持，已保留原设置" : "Unsupported zone or tier; previous settings kept");
                }
            } else warnings.push(isZH ? "模拟器未找到目标区域，已保留原设置" : "Target zone unavailable; previous settings kept");
        } else warnings.push(isZH ? "缺少当前战斗区域或难度，已保留原设置" : "Current zone or tier missing; previous settings kept");
        if (!isCurrent()) return { warnings, targetLabel };
        // 最后设置成员，避免地下城模式的 change 事件把全部五人重新勾上。
        const boxes = Array.from(document.querySelectorAll(".player-checkbox"));
        boxes.forEach(box => {
            const number = Number(box.id.replace(/^player/, ""));
            simulatorChange(box, Number.isInteger(number) && number >= 1 && number <= teamNames.length, true);
        });
        teamNames.forEach((name, i) => document.querySelectorAll('label[for="player' + (i + 1) + '"]').forEach(label => { label.textContent = name; }));
        const selected = boxes.filter(box => box.checked).map(box => box.id).sort().join(",");
        const expected = teamNames.map((_, i) => "player" + (i + 1)).sort().join(",");
        if (selected !== expected) warnings.push(isZH ? "成员勾选核对失败，请手动检查" : "Player selection mismatch; please check");
        return { warnings, targetLabel };
    }

    function cacheCurrentTalismanData(message) {
        if (!currentTabCharacter || !['talismans_updated','loadouts_updated'].includes(message?.type)) return;
        const snapshot=getCharacterSnapshot(currentTabCharacter);
        if (!snapshot) return;
        if (message.type==='talismans_updated') {
            const owned=new Map(getCollectionValues(snapshot.characterTalismans).map(t=>[String(t.id),t]));
            for(const id of message.deletedTalismanIds || [])owned.delete(String(id));
            for(const t of message.endCharacterTalismans || [])owned.set(String(t.id),t);
            snapshot.characterTalismans=[...owned.values()];
        } else if (message.characterLoadoutMap) snapshot.characterLoadoutMap=message.characterLoadoutMap;
        const serialized=JSON.stringify(snapshot);
        GM_setValue('profile_'+currentTabCharacter,serialized);
        if (parseCachedObject('init_character_data')?.character?.name===currentTabCharacter) GM_setValue('init_character_data',serialized);
        invalidateImportedComparisonCache(currentTabCharacter,null);
    }
    // shykai Test 的符石 DTO；剥离游戏物品 ID、预览词缀等非模拟字段。
    function normalizeSimulatorTalismans(values) {
        return getCollectionValues(values).filter(t => t && t.talismanTypeHrid !== '/talisman_types/skilling')
            .map(t => ({talismanTypeHrid:t.talismanTypeHrid || '/talisman_types/combat',
                modifiers:(t.modifiers || []).map(m => ({hrid:m.hrid, grade:Number(m.grade ?? 1)})),
                slotIndex:Number(t.slotIndex ?? 1)})).sort((a,b) => a.slotIndex-b.slotIndex);
    }
    function readGameSlottedTalismans(source, loadout) {
        source = source || {};
        if (loadout) {
            if (Array.isArray(loadout.slottedTalismans)) return normalizeSimulatorTalismans(loadout.slottedTalismans);
            const owned = getCollectionValues(source.characterTalismanMap || source.characterTalismans);
            return normalizeSimulatorTalismans(Object.entries(loadout.talismanIdMap || {}).filter(([,id]) => id)
                .map(([slot,id]) => {
                    const found = owned.find(t => String(t.id) === String(id));
                    if (!found) throw new Error('无法读取配装符石槽 ' + slot + ' 的数据，请等待角色符石加载完成后重试');
                    return {...found,slotIndex:Number(slot)};
                }));
        }
        if (Array.isArray(source.slottedTalismans)) return normalizeSimulatorTalismans(source.slottedTalismans);
        return normalizeSimulatorTalismans(getCollectionValues(source.characterTalismanMap || source.characterTalismans)
            .filter(t => Number(t.slotIndex) > 0));
    }
    function simulatorTalismanSignature(talisman) {
        if (!talisman) return '';
        const value = normalizeSimulatorTalismans([{...talisman,slotIndex:1}])[0];
        // 不同词缀的行序无影响；同名词缀只生效首行，保留其先后顺序。
        return value ? JSON.stringify([value.talismanTypeHrid,value.modifiers.map(m => [m.hrid,m.grade]).sort((a,b) => a[0].localeCompare(b[0]))]) : '';
    }
    // 把 loadout_shared 的战斗字段合并进 profile_shared；缺少资料时补默认骨架。
    function mergeLoadoutIntoProfile(name, lo) {
        let baseProfile = null;
        let existing = GM_getValue(name);
        if (existing) {
            try { baseProfile = JSON.parse(existing).profile || null; } catch (e) { baseProfile = null; }
        }
        if (!baseProfile) {
            baseProfile = {};
        }
        // 装备槽：loadout_shared 可能用对象或序列化字符串两种格式，统一转成导入函数需要的对象格式
        let normalizedWearable = {};
        if (lo.wearableItemMap && Object.keys(lo.wearableItemMap).length > 0) {
            for (const k of Object.keys(lo.wearableItemMap)) {
                let v = lo.wearableItemMap[k];
                if (typeof v === "string") {
                    // "id::/item_locations/xxx::/items/yyy::强化等级"
                    let parts = v.split("::");
                    normalizedWearable[k] = { itemLocationHrid: k, itemHrid: parts[2], enhancementLevel: Number(parts[3]) || 0 };
                } else if (v && v.itemHrid) {
                    normalizedWearable[k] = v;
                }
            }
        }
        // 技能书槽：loadout_shared 字段名为 equipmentAbilities，导入函数读 equippedAbilities；
        // 过滤空槽位（abilityHrid 为空会让导入时 initData_abilityDetailMap 查表抛错）
        let loAbilities = (lo.equippedAbilities ?? lo.equipmentAbilities) || [];
        loAbilities = loAbilities.filter(a => a && a.abilityHrid);
        let merged = Object.assign({}, baseProfile, {
            // loadout_shared 优先覆盖的战斗字段（字段为空/空对象时不回退覆盖底档）
            wearableItemMap: Object.keys(normalizedWearable).length > 0 ? normalizedWearable : (baseProfile.wearableItemMap ?? {}),
            combatConsumables: Array.isArray(lo.combatConsumables) ? lo.combatConsumables : (baseProfile.combatConsumables ?? []),
            equippedAbilities: loAbilities.length > 0 ? loAbilities : (baseProfile.equippedAbilities ?? []),
            abilityCombatTriggersMap: (lo.abilityCombatTriggersMap && Object.keys(lo.abilityCombatTriggersMap).length > 0) ? lo.abilityCombatTriggersMap : (baseProfile.abilityCombatTriggersMap ?? {}),
            consumableCombatTriggersMap: (lo.consumableCombatTriggersMap && Object.keys(lo.consumableCombatTriggersMap).length > 0) ? lo.consumableCombatTriggersMap : (baseProfile.consumableCombatTriggersMap ?? {}),
            slottedTalismans: readGameSlottedTalismans({}, lo),
            // loadout_shared 不含这些字段，缺失时补空，避免 constructPlayerExportObjFromProfile 抛错
            characterSkills: baseProfile.characterSkills ?? [],
            characterHouseRoomMap: baseProfile.characterHouseRoomMap ?? {},
            characterAchievements: baseProfile.characterAchievements ?? [],
            guildBuffLevelMap: baseProfile.guildBuffLevelMap ?? {},
        });
        GM_setValue(name, JSON.stringify({ type: "profile_shared", profile: merged }));
    }


    function constructLoadoutDatasFromPlayerInfo(playerInfo) {
        let initData_abilityDetailMap = GM_getValue("initData_abilityDetailMap");

        let loadoutDatas = {};
        for (const loadout of Object.values(playerInfo.characterLoadoutMap)) {
            if (loadout.actionTypeHrid != "/action_types/combat") {
                continue;
            }

            const playerObj = {};
            playerObj.player = {name:playerInfo.character?.name};
            playerObj.slottedTalismans = readGameSlottedTalismans(playerInfo, loadout);

            // Levels
            for (const skill of playerInfo.characterSkills) {
                if (skill.skillHrid.includes("stamina")) {
                    playerObj.player.staminaLevel = skill.level;
                } else if (skill.skillHrid.includes("intelligence")) {
                    playerObj.player.intelligenceLevel = skill.level;
                } else if (skill.skillHrid.includes("attack")) {
                    playerObj.player.attackLevel = skill.level;
                } else if (skill.skillHrid.includes("melee")) {
                    playerObj.player.meleeLevel = skill.level;
                } else if (skill.skillHrid.includes("defense")) {
                    playerObj.player.defenseLevel = skill.level;
                } else if (skill.skillHrid.includes("ranged")) {
                    playerObj.player.rangedLevel = skill.level;
                } else if (skill.skillHrid.includes("magic")) {
                    playerObj.player.magicLevel = skill.level;
                }
            }

            // Items
            playerObj.player.equipment = [];
            for (const key in loadout.wearableMap) {
                const itemData = loadout.wearableMap[key]; // "92842::/item_locations/inventory::/items/chimerical_quiver_refined::5"
                if (itemData == "") {
                    continue;
                }
                const itemHrid = itemData.split("::")[2];

                let enhancementLevel = 0;
                for (const item of playerInfo.characterItems) {
                    if (item.itemHrid == itemHrid && item.enhancementLevel > enhancementLevel) {
                        enhancementLevel = item.enhancementLevel;
                    }
                }
                playerObj.player.equipment.push({
                    itemLocationHrid: key,
                    itemHrid: itemHrid,
                    enhancementLevel: enhancementLevel,
                });
            }

            // Food
            playerObj.food = {};
            playerObj.food["/action_types/combat"] = loadout.foodItemHrids;

            // Drinks
            playerObj.drinks = {};
            playerObj.drinks["/action_types/combat"] = loadout.drinkItemHrids;

            // Abilities
            playerObj.abilities = [
                {
                    abilityHrid: "",
                    level: "1",
                },
                {
                    abilityHrid: "",
                    level: "1",
                },
                {
                    abilityHrid: "",
                    level: "1",
                },
                {
                    abilityHrid: "",
                    level: "1",
                },
                {
                    abilityHrid: "",
                    level: "1",
                },
            ];
            let normalAbillityIndex = 1;
            for (const abilityHrid of Object.values(loadout.abilityMap)) {
                let abilityLevel = 0;
                for (const ability of playerInfo.characterAbilities) {
                    if (ability.abilityHrid === abilityHrid) {
                        abilityLevel = ability.level;
                        break;
                    }
                }

                if (!abilityHrid) continue;
                if (initData_abilityDetailMap?.[abilityHrid]?.isSpecialAbility) {
                    playerObj.abilities[0] = {
                        abilityHrid: abilityHrid,
                        level: abilityLevel,
                    };
                } else if (normalAbillityIndex <= 4) {
                    playerObj.abilities[normalAbillityIndex++] = {
                        abilityHrid: abilityHrid,
                        level: abilityLevel,
                    };
                }
            }

            // TriggerMap
            playerObj.triggerMap = { ...loadout.abilityCombatTriggersMap, ...loadout.consumableCombatTriggersMap };

            // HouseRooms
            playerObj.houseRooms = {};
            for (const house of Object.values(playerInfo.characterHouseRoomMap)) {
                playerObj.houseRooms[house.houseRoomHrid] = house.level;
            }

            // Achievements
            playerObj.achievements = {};
            for (const achievement of Object.values(playerInfo.characterAchievements)) {
                playerObj.achievements[achievement.achievementHrid] = achievement.isCompleted;
            }

            // GuildBuffs
            playerObj.guildBuffs = {};
            for (const guildBuff of Object.values(playerInfo.characterGuildBuffMap)) {
                playerObj.guildBuffs[guildBuff.guildBuffHrid] = guildBuff.level;
            }

            // Labyrinth
            playerObj.labyrinth = {};
            const labyrinthUpgradeKeys = ["labyrinthCombatDamageLevel", "labyrinthAttackSpeedLevel", "labyrinthCastSpeedLevel", "labyrinthCriticalRateLevel", "labyrinthExperienceLevel"];
            for (const labyrinthUpgrade of labyrinthUpgradeKeys) {
                let level = playerInfo.characterInfo[labyrinthUpgrade] ?? 0;
                playerObj.labyrinth[labyrinthUpgrade] = level;
            }

            const loadName = playerInfo.character.name +"-loadout-"+ loadout.name;
            loadoutDatas[loadName] = playerObj;
            console.log(loadName, playerObj);
        }
        return loadoutDatas;
    }

    function convertDataToEquipmentSetsFormat(loadoutData) {
        let equipmentSet = {
            levels: {},
            equipment: {},
            food: {},
            drinks: {},
            abilities: {},
            triggerMap: {},
            houseRooms: {},
            achievements: {},
            labyrinth: {},
            guildBuffs:{},
        };

        for (const key of Object.keys(loadoutData.player)) {
            if (!key.includes("Level")) {
                continue;
            }
            equipmentSet.levels[key.replace("Level", "")] = loadoutData.player[key];
        }

        for (const item of loadoutData.player.equipment) {
            let type = item.itemLocationHrid.replace("/item_locations/", "");
            if (type == "two_hand" || type == "main_hand") {
                type = "weapon";
            }

            equipmentSet.equipment[type] = {
                equipment: item.itemHrid,
                enhancementLevel: item.enhancementLevel,
            };
        }

        // equipmentSets 使用 hrid 字符串；单人导入/导出使用 {itemHrid}。
        for (const field of ['food','drinks']) equipmentSet[field] = Object.fromEntries(Array.from({length:3}, (_,i) => {
            const item = loadoutData[field]?.['/action_types/combat']?.[i];
            return [i, typeof item === 'string' ? item : item?.itemHrid || ''];
        }));

        for (let i = 0; i < 5; i++) {
            equipmentSet.abilities[i] = {
                ability: loadoutData.abilities?.[i]?.abilityHrid || '',
                level: Number(loadoutData.abilities?.[i]?.level ?? 1),
            };
        }

        equipmentSet.triggerMap = loadoutData.triggerMap;

        equipmentSet.houseRooms = loadoutData.houseRooms;
        equipmentSet.achievements = loadoutData.achievements;
        equipmentSet.labyrinth = loadoutData.labyrinth;
        equipmentSet.guildBuffs = loadoutData.guildBuffs;
        equipmentSet.slottedTalismans = normalizeSimulatorTalismans(loadoutData.slottedTalismans || []);

        return equipmentSet;
    }

    function saveLoadoutDatasIntoEquipmentSets(loadoutDatas) {
        let equipmentSets = JSON.parse(localStorage.getItem("equipmentSets")) ?? {};

        for (const loadName of Object.keys(loadoutDatas)) {
            equipmentSets[loadName] = convertDataToEquipmentSetsFormat(loadoutDatas[loadName]);
        }

        localStorage.setItem("equipmentSets", JSON.stringify(equipmentSets));
    }

    function constructSelfPlayerExportObjFromInitCharacterData(initObj) {
        let obj = initObj || JSON.parse(GM_getValue("init_character_data"));

        let initData_abilityDetailMap = GM_getValue("initData_abilityDetailMap");

        const playerObj = {};
        playerObj.player = {name:obj.character?.name};
        playerObj.slottedTalismans = readGameSlottedTalismans(obj);

        // Levels
        for (const skill of obj.characterSkills) {
            if (skill.skillHrid.includes("stamina")) {
                playerObj.player.staminaLevel = skill.level;
            } else if (skill.skillHrid.includes("intelligence")) {
                playerObj.player.intelligenceLevel = skill.level;
            } else if (skill.skillHrid.includes("attack")) {
                playerObj.player.attackLevel = skill.level;
            } else if (skill.skillHrid.includes("melee")) {
                playerObj.player.meleeLevel = skill.level;
            } else if (skill.skillHrid.includes("defense")) {
                playerObj.player.defenseLevel = skill.level;
            } else if (skill.skillHrid.includes("ranged")) {
                playerObj.player.rangedLevel = skill.level;
            } else if (skill.skillHrid.includes("magic")) {
                playerObj.player.magicLevel = skill.level;
            }
        }

        // Items
        playerObj.player.equipment = [];
        for (const item of obj.characterItems) {
            if (!item.itemLocationHrid.includes("/item_locations/inventory")) {
                playerObj.player.equipment.push({
                    itemLocationHrid: item.itemLocationHrid,
                    itemHrid: item.itemHrid,
                    enhancementLevel: item.enhancementLevel,
                });
            }
        }

        // Food
        playerObj.food = {};
        playerObj.food["/action_types/combat"] = [];
        for (const food of obj.actionTypeFoodSlotsMap["/action_types/combat"]) {
            if (food) {
                playerObj.food["/action_types/combat"].push({
                    itemHrid: food.itemHrid,
                });
            } else {
                playerObj.food["/action_types/combat"].push({
                    itemHrid: "",
                });
            }
        }

        // Drinks
        playerObj.drinks = {};
        playerObj.drinks["/action_types/combat"] = [];
        for (const drink of obj.actionTypeDrinkSlotsMap["/action_types/combat"]) {
            if (drink) {
                playerObj.drinks["/action_types/combat"].push({
                    itemHrid: drink.itemHrid,
                });
            } else {
                playerObj.drinks["/action_types/combat"].push({
                    itemHrid: "",
                });
            }
        }

        // Abilities
        playerObj.abilities = [
            {
                abilityHrid: "",
                level: "1",
            },
            {
                abilityHrid: "",
                level: "1",
            },
            {
                abilityHrid: "",
                level: "1",
            },
            {
                abilityHrid: "",
                level: "1",
            },
            {
                abilityHrid: "",
                level: "1",
            },
        ];
        let normalAbillityIndex = 1;
        for (const ability of obj.combatUnit.combatAbilities) {
            if (ability?.abilityHrid && initData_abilityDetailMap?.[ability.abilityHrid]?.isSpecialAbility) {
                playerObj.abilities[0] = {
                    abilityHrid: ability.abilityHrid,
                    level: ability.level,
                };
            } else if (ability?.abilityHrid && normalAbillityIndex <= 4) {
                playerObj.abilities[normalAbillityIndex++] = {
                    abilityHrid: ability.abilityHrid,
                    level: ability.level,
                };
            }
        }



        // TriggerMap
        playerObj.triggerMap = { ...obj.abilityCombatTriggersMap, ...obj.consumableCombatTriggersMap };

        // HouseRooms
        playerObj.houseRooms = {};
        for (const house of Object.values(obj.characterHouseRoomMap)) {
            playerObj.houseRooms[house.houseRoomHrid] = house.level;
        }

        // Achievements
        playerObj.achievements = {};
        for (const achievement of Object.values(obj.characterAchievements)) {
            playerObj.achievements[achievement.achievementHrid] = achievement.isCompleted;
        }

        // GuildBuffs
        playerObj.guildBuffs = {};
        for (const guildBuff of Object.values(obj.characterGuildBuffMap)) {
            playerObj.guildBuffs[guildBuff.guildBuffHrid] = guildBuff.level;
        }

        // Labyrinth
        playerObj.labyrinth = {};
        const labyrinthUpgradeKeys = ["labyrinthCombatDamageLevel", "labyrinthAttackSpeedLevel", "labyrinthCastSpeedLevel", "labyrinthCriticalRateLevel", "labyrinthExperienceLevel"];
        for (const labyrinthUpgrade of labyrinthUpgradeKeys) {
            let level = obj.characterInfo[labyrinthUpgrade] ?? 0;
            playerObj.labyrinth[labyrinthUpgrade] = level;
        }

        return playerObj;
    }

    function setupDefaultCombatConsumablesByWeapon(playerObj, weapon) {
        if (!weapon) {
            return;
        }

        if (weapon.includes("shooter") || weapon.includes("bow")) {
            // 远程
            // xp,超远,暴击
            playerObj.drinks["/action_types/combat"].push({
                itemHrid: "/items/wisdom_coffee",
            });
            playerObj.drinks["/action_types/combat"].push({
                itemHrid: "/items/super_ranged_coffee",
            });
            playerObj.drinks["/action_types/combat"].push({
                itemHrid: "/items/critical_coffee",
            });
            // 2红1蓝
            playerObj.food["/action_types/combat"].push({
                itemHrid: "/items/spaceberry_donut",
            });
            playerObj.food["/action_types/combat"].push({
                itemHrid: "/items/spaceberry_cake",
            });
            playerObj.food["/action_types/combat"].push({
                itemHrid: "/items/star_fruit_yogurt",
            });
        } else if (weapon.includes("boomstick") || weapon.includes("staff") || weapon.includes("trident")) {
            // 法师
            // xp,超魔,吟唱
            playerObj.drinks["/action_types/combat"].push({
                itemHrid: "/items/wisdom_coffee",
            });
            playerObj.drinks["/action_types/combat"].push({
                itemHrid: "/items/super_magic_coffee",
            });
            playerObj.drinks["/action_types/combat"].push({
                itemHrid: "/items/channeling_coffee",
            });
            // 1红2蓝
            playerObj.food["/action_types/combat"].push({
                itemHrid: "/items/spaceberry_cake",
            });
            playerObj.food["/action_types/combat"].push({
                itemHrid: "/items/star_fruit_gummy",
            });
            playerObj.food["/action_types/combat"].push({
                itemHrid: "/items/star_fruit_yogurt",
            });
        } else if (weapon.includes("bulwark")) {
            // 双手盾 精暮光
            // xp,超防,超耐
            playerObj.drinks["/action_types/combat"].push({
                itemHrid: "/items/wisdom_coffee",
            });
            playerObj.drinks["/action_types/combat"].push({
                itemHrid: "/items/super_defense_coffee",
            });
            playerObj.drinks["/action_types/combat"].push({
                itemHrid: "/items/super_stamina_coffee",
            });
            // 2红1蓝
            playerObj.food["/action_types/combat"].push({
                itemHrid: "/items/spaceberry_donut",
            });
            playerObj.food["/action_types/combat"].push({
                itemHrid: "/items/spaceberry_cake",
            });
            playerObj.food["/action_types/combat"].push({
                itemHrid: "/items/star_fruit_yogurt",
            });
        } else {
            // 战士
            // xp,超力,迅捷
            playerObj.drinks["/action_types/combat"].push({
                itemHrid: "/items/wisdom_coffee",
            });
            playerObj.drinks["/action_types/combat"].push({
                itemHrid: "/items/super_melee_coffee",
            });
            playerObj.drinks["/action_types/combat"].push({
                itemHrid: "/items/swiftness_coffee",
            });
            // 2红1蓝
            playerObj.food["/action_types/combat"].push({
                itemHrid: "/items/spaceberry_donut",
            });
            playerObj.food["/action_types/combat"].push({
                itemHrid: "/items/spaceberry_cake",
            });
            playerObj.food["/action_types/combat"].push({
                itemHrid: "/items/star_fruit_yogurt",
            });
        }
    }

    function constructPlayerExportObjFromProfile(profile) {
        let initData_abilityDetailMap = GM_getValue("initData_abilityDetailMap");

        const playerObj = {};
        playerObj.player = {name:profile.profile.sharableCharacter?.name};
        playerObj.slottedTalismans = readGameSlottedTalismans(profile.profile);

        // Levels
        for (const skill of profile.profile.characterSkills) {
            if (skill.skillHrid.includes("stamina")) {
                playerObj.player.staminaLevel = skill.level;
            } else if (skill.skillHrid.includes("intelligence")) {
                playerObj.player.intelligenceLevel = skill.level;
            } else if (skill.skillHrid.includes("attack")) {
                playerObj.player.attackLevel = skill.level;
            } else if (skill.skillHrid.includes("melee")) {
                playerObj.player.meleeLevel = skill.level;
            } else if (skill.skillHrid.includes("defense")) {
                playerObj.player.defenseLevel = skill.level;
            } else if (skill.skillHrid.includes("ranged")) {
                playerObj.player.rangedLevel = skill.level;
            } else if (skill.skillHrid.includes("magic")) {
                playerObj.player.magicLevel = skill.level;
            }
        }

        // Items
        playerObj.player.equipment = [];
        if (profile.profile.wearableItemMap) {
            for (const key in profile.profile.wearableItemMap) {
                const item = profile.profile.wearableItemMap[key];
                playerObj.player.equipment.push({
                    itemLocationHrid: item.itemLocationHrid,
                    itemHrid: item.itemHrid,
                    enhancementLevel: item.enhancementLevel,
                });
            }
        }

        // Food and drinks
        playerObj.food = {};
        playerObj.food["/action_types/combat"] = [];
        playerObj.drinks = {};
        playerObj.drinks["/action_types/combat"] = [];

        if (profile.profile?.combatConsumables) {
            for (const foodOrDrink of profile.profile.combatConsumables) {
                if (foodOrDrink.itemHrid.includes("coffee")) {
                    playerObj.drinks["/action_types/combat"].push({
                        itemHrid: foodOrDrink.itemHrid,
                    });
                } else {
                    playerObj.food["/action_types/combat"].push({
                        itemHrid: foodOrDrink.itemHrid,
                    });
                }
            }
        } else {
            // Assume food and drinks based on equipted weapon
            const weapon =
                profile.profile.wearableItemMap &&
                (profile.profile.wearableItemMap["/item_locations/main_hand"]?.itemHrid ||
                    profile.profile.wearableItemMap["/item_locations/two_hand"]?.itemHrid);
            setupDefaultCombatConsumablesByWeapon(playerObj, weapon);
        }

        // Abilities
        playerObj.abilities = [
            {
                abilityHrid: "",
                level: "1",
            },
            {
                abilityHrid: "",
                level: "1",
            },
            {
                abilityHrid: "",
                level: "1",
            },
            {
                abilityHrid: "",
                level: "1",
            },
            {
                abilityHrid: "",
                level: "1",
            },
        ];
        if (profile.profile.equippedAbilities) {
            let normalAbillityIndex = 1;
            for (const ability of profile.profile.equippedAbilities) {
                if (ability?.abilityHrid && initData_abilityDetailMap?.[ability.abilityHrid]?.isSpecialAbility) {
                    playerObj.abilities[0] = {
                        abilityHrid: ability.abilityHrid,
                        level: ability.level,
                    };
                } else if (ability?.abilityHrid && normalAbillityIndex <= 4) {
                    playerObj.abilities[normalAbillityIndex++] = {
                        abilityHrid: ability.abilityHrid,
                        level: ability.level,
                    };
                }
            }
        }

        // TriggerMap
        if (profile.profile.abilityCombatTriggersMap && profile.profile.consumableCombatTriggersMap) {
            playerObj.triggerMap = { ...profile.profile.abilityCombatTriggersMap, ...profile.profile.consumableCombatTriggersMap };
        }

        // HouseRooms
        playerObj.houseRooms = {};
        for (const house of Object.values(profile.profile.characterHouseRoomMap)) {
            playerObj.houseRooms[house.houseRoomHrid] = house.level;
        }

        // Achievements
        playerObj.achievements = {};
        for (const achievement of Object.values(profile.profile.characterAchievements)) {
            playerObj.achievements[achievement.achievementHrid] = achievement.isCompleted;
        }

        // GuildBuffs
        playerObj.guildBuffs = profile.profile.guildBuffLevelMap ?? {};

        return playerObj;
    }

    function get_sim_json(obj) {
        const checkElem = () => {
            const selectedElement = document.querySelector(`div.SharableProfile_overviewTab__W4dCV`);
            if (selectedElement) {
                clearInterval(timer);
                //获取模拟数据
                let exportObj = constructPlayerExportObjFromProfile(obj);

                let sim_json_value=JSON.stringify(exportObj);
                //按钮粘贴
                let button = document.createElement("button");
                selectedElement.appendChild(button);
                button.textContent = "获取模拟器导入数据";
                button.style.borderRadius = '5px';
                button.style.height = '30px';
                button.style.backgroundColor = '#4357AF';
                button.style.color = 'white';
                button.style.boxShadow = 'none';
                button.style.border = '0px';
                button.onclick = function () {
                    navigator.clipboard.writeText(sim_json_value);
                    button.textContent = "导入数据已粘贴到剪切板";
                    return false;
                };
                return false;
            };
        };
        let timer = setInterval(checkElem, 200);
    }

    function addImportButton1() {
        const checkElem = () => {
            const selectedElement = document.querySelector(`div[role="tablist"]`);
            if (selectedElement) {
                clearInterval(timer);
                console.log("Mooneycalc-Importer: Found elem");
                let button = document.createElement("button");
                selectedElement.parentNode.insertBefore(button, selectedElement.nextSibling);
                button.textContent = isZH
                    ? "导入人物数据 (左边的市场里可以改价差,设置里可启用茶)"
                : "Import character settings (Refresh game page to update character settings)";
                button.style.backgroundColor = "green";
                button.style.padding = "5px";
                button.onclick = function () {
                    console.log("Mooneycalc-Importer: Button onclick");
                    importData1(button);
                    return false;
                };
            }
        };
        let timer = setInterval(checkElem, 200);
    }

    async function importData1(button) {
        let data = GM_getValue("init_character_data");
        let obj = null;
        try { obj = JSON.parse(data); } catch (e) {
            // 数据缺失或损坏时按无数据处理，走下方按钮错误提示
        }

        if (!obj || !obj.characterSkills || !obj.currentTimestamp) {
            button.textContent = isZH ? "错误：没有人物数据" : "Error: no character settings found";
            button.textContent += "init_character_data";
            return;
        }

        let ls = constructMooneycalcLocalStorage(obj);
        localStorage.setItem("settings", ls);

        let timestamp = new Date(obj.currentTimestamp).getTime();
        let now = new Date().getTime();
        button.textContent = isZH
            ? "已导入，人物数据更新时间：" + timeReadable(now - timestamp) + " 前"
        : "Imported, updated " + timeReadable(now - timestamp) + " ago";

        await new Promise((r) => setTimeout(r, 500));
        location.reload();
    }

    function constructMooneycalcLocalStorage(obj) {
        const ls = localStorage.getItem("settings");
        let lsObj = JSON.parse(ls);

        if (!lsObj) {
            lsObj = {};
        }

        // 人物技能等级
        lsObj.state.settings.levels = {};
        for (const skill of obj.characterSkills) {
            lsObj.state.settings.levels[skill.skillHrid] = skill.level;
        }

        // 社区全局buff
        lsObj.state.settings.communityBuffs = {};
        for (const buff of obj.communityBuffs) {
            lsObj.state.settings.communityBuffs[buff.hrid] = buff.level;
        }

        // 装备 & 装备强化等级
        lsObj.state.settings.equipment = {};
        lsObj.state.settings.equipmentLevels = {};
        for (const item of obj.characterItems) {
            lsObj.state.settings.equipment[item.itemLocationHrid.replace("item_locations", "equipment_types")] = item.itemHrid;
            lsObj.state.settings.equipmentLevels[item.itemLocationHrid.replace("item_locations", "equipment_types")] = item.enhancementLevel;
        }

        // 房子
        lsObj.state.settings.houseRooms = {};
        for (const house of Object.values(obj.characterHouseRoomMap)) {
            lsObj.state.settings.houseRooms[house.houseRoomHrid] = house.level;
        }

        return JSON.stringify(lsObj);
    }

    function timeReadable(ms) {
        const d = new Date(1000 * Math.round(ms / 1000));
        function pad(i) {
            return ("0" + i).slice(-2);
        }
        let str = d.getUTCHours() + ":" + pad(d.getUTCMinutes()) + ":" + pad(d.getUTCSeconds());
        console.log("Mooneycalc-Importer: " + str);
        return str;
    }

    function addImportButton4() {
        const checkElem = () => {
            const selectedElement = document.querySelector(`button#buttonImportExport`);
            if (selectedElement && document.getElementById("profile-combo-container")) {
                clearInterval(timer);
                console.log("Mooneycalc-Importer: Found elem");
                let profileArr = GM_getValue("profile_arr", []);

                generateComboList(profileArr);

                let button = document.createElement("button");
                selectedElement.parentNode.parentElement.parentElement.insertBefore(button, selectedElement.parentElement.parentElement.nextSibling);
                button.textContent = isZH
                    ? "单人/组队导入(游戏内点《个人资料》获取队友数据，点《查看配装》获取装备)"
                : "Import character settings (Refresh game page to update character settings)";
                button.style.backgroundColor = "#14aa53ff";
                button.style.padding = "5px";
                button.onclick = function () {
                    const getPriceButton = document.querySelector(`button#buttonGetPrices`);
                    if (getPriceButton) {
                        console.log("Click getPriceButton");
                        getPriceButton.click();
                    }

                    let checkedProfile = getSelectedValue()

                    reportTeamMemberStatus(checkedProfile);

                    importCombatSimData(button,checkedProfile);
                    return false;
                };

                let button2 = document.createElement("button");
                selectedElement.parentNode.parentElement.parentElement.insertBefore(button2, selectedElement.parentElement.parentElement.nextSibling);
                button2.textContent = isZH
                    ? "配装导入至《模拟装备方案》（仅本人配装）"
                : "Import loadout settings (Refresh game page to update loadout settings)";
                button2.style.backgroundColor = "#14aa53ff";
                button2.style.padding = "5px";
                button2.onclick = function () {
                    const getPriceButton = document.querySelector(`button#buttonGetPrices`);
                    if (getPriceButton) {
                        console.log("Click getPriceButton");
                        getPriceButton.click();
                    }

                    let checkedProfile = getSelectedValue()

                    importLoadoutsData(button2,checkedProfile);
                    return false;
                };

                let button3 = document.createElement("button");
                button3.textContent = isZH ? "导出队伍中单人数据" : "Export a member's data";
                button3.style.backgroundColor = "#14aa53ff";
                button3.style.padding = "5px";
                button3.onclick = function () {
                    exportSingleTeamMemberData();
                    return false;
                };
                const button3Wrap = document.createElement("div");
                button3Wrap.style.display = "block";
                button3Wrap.style.marginTop = "5px";
                button.after(button3Wrap);
                button3Wrap.appendChild(button3);
                void initializeSimulatorTeam(button);
            }
        };
        let timer = setInterval(checkElem, 200);
    }

    function getSelectedValue() {
        let select = document.getElementById("profile-combo-container");
        let selectedValue = select.value;
        return selectedValue;
    }

    // ── 《队伍导入》点击提示：按当前数据列出各角色获取状态（自动消失，无需手动关闭）──
    // 七项战斗等级取最大值；≤1 视为未获取（与 isBlankSimPlayer 的空角色口径一致）
    function combatMaxLevelFromSkills(skills) {
        const keys = ["stamina", "intelligence", "attack", "melee", "defense", "ranged", "magic"];
        let max = 0;
        (skills || []).forEach((s) => {
            if (s && s.skillHrid && keys.some((k) => String(s.skillHrid).includes(k))) {
                max = Math.max(max, Number(s.level) || 0);
            }
        });
        return max;
    }
    function combatLoadoutLoaded(loadoutMap) {
        return Object.values(loadoutMap || {}).some((lo) => lo && lo.actionTypeHrid === "/action_types/combat");
    }
    // 单个角色数据状态：是否拿到存档、战斗等级是否非空、配装是否已加载
    function getMemberDataStatus(name, checkedProfile, currentLoginName) {
        let found = false, maxLevel = 0, hasLoadout = false;
        try {
            if (name === currentLoginName) {
                // 当前登录角色：数据来自登录快照
                let initObj = getCharacterSnapshot(name);
                if (initObj) {
                    found = true;
                    maxLevel = combatMaxLevelFromSkills(initObj.characterSkills);
                    hasLoadout = combatLoadoutLoaded(initObj.characterLoadoutMap);
                }
            } else if (name === checkedProfile) {
                // 下拉选中的角色：数据来自其登录快照（init 格式）
                let pi = JSON.parse(GM_getValue("profile_" + checkedProfile));
                if (pi) {
                    found = true;
                    maxLevel = combatMaxLevelFromSkills(pi.characterSkills);
                    hasLoadout = combatLoadoutLoaded(pi.characterLoadoutMap);
                }
            } else {
                // 队友：存档 = profile_shared 合并 loadout_shared 的结果
                let raw = GM_getValue(name);
                if (raw) {
                    let prof = JSON.parse(raw)?.profile;
                    if (prof) {
                        found = true;
                        maxLevel = combatMaxLevelFromSkills(prof.characterSkills);
                        // loadout_cache_ 仅在点开过该队友的战斗配装面板时写入
                        hasLoadout = !!GM_getValue("loadout_cache_" + name)
                            || (prof.wearableItemMap && Object.keys(prof.wearableItemMap).length > 0);
                    }
                }
            }
        } catch (e) {}
        return { found: found, maxLevel: maxLevel, hasLoadout: hasLoadout };
    }
    // 提取快照里的角色名：兼容两种玩家结构 —— 登录最小快照是 {character:{name}}，
    // 真实 new_battle 消息的玩家只有 {name}（存储键即取自它），两者都要能识别
    function listSnapshotPlayerNames(tb) {
        return ((tb && tb.players) || [])
            .map((p) => (p && p.character && p.character.name) || (p && p.name) || null)
            .filter(Boolean);
    }
    // 挑选最佳队伍名单：候选 = 所有 team_battle_ 快照 + 登录名册（profile_<选中角色> 的队伍槽位）。
    // 优先级：包含下拉角色 > 包含当前登录角色；多人快照 > 单人快照（登录时队伍信息缺失会兜底成
    // 只有自己，单人快照不可靠）；同为多人按时间新者优先，同时间人数多者优先。
    // 登录名册以模拟 obj 形式参与（constructImportJsonObj_team 只读玩家名单，可无缝使用）。
    function findBestTeamSnapshot(checkedProfile, currentLoginName) {
        const name = String(checkedProfile || currentLoginName || "").trim();
        if (!name) return null;
        // 该角色的实时名册优先，单人名册也有效，离队后不会被旧的多人战斗记录覆盖。
        const owned = parseCachedObject("party_roster_" + name);
        const ownedNames = listSnapshotPlayerNames(owned);
        if (owned && ownedNames.includes(name)) return {obj: owned, names: ownedNames, ts: new Date(owned.combatStartTime).getTime() || 0};
        let best = null;
        const consider = (tb, ts) => {
            const names = listSnapshotPlayerNames(tb);
            if (!names.includes(name)) return;
            const full = names.length > 1 ? 1 : 0;
            if (!best || full > best.full || (full === best.full && ts > best.ts)) best = {obj: tb, names: names, ts: ts, full: full};
        };
        const profile = getCharacterSnapshot(name);
        if (profile && Object.prototype.hasOwnProperty.call(profile, "partyInfo")) {
            const pi = profile.partyInfo;
            if (pi === null) return {obj: {players: [{character: {name: name}}]}, names: [name], ts: Number(profile.currentTimestamp) || 0};
            const slots = Object.values(pi && pi.partySlotMap || {}).filter(slot => slot && slot.characterID);
            const names = slots.map(slot => pi.sharableCharacterMap && pi.sharableCharacterMap[slot.characterID] && pi.sharableCharacterMap[slot.characterID].name || (String(slot.characterID) === String(profile.character.id) ? name : "")).filter(Boolean);
            if (slots.length && names.length === slots.length && names.includes(name)) {
                const tb = {players: names.map(member => ({character: {name: member}}))};
                return {obj: tb, names: names, ts: Number(profile._mwiRosterUpdatedAt || profile.currentTimestamp) || 0};
            }
        }
        try {
            (GM_listValues() || []).forEach(key => {
                if (typeof key !== "string" || !/^(team_battle_|party_roster_)/.test(key)) return;
                const tb = parseCachedObject(key);
                if (tb) consider(tb, new Date(tb.combatStartTime).getTime() || 0);
            });
        } catch (_) {}
        if (!best && profile) best = {obj: {players: [{character: {name: name}}]}, names: [name], ts: 0};
        return best;
    }
    function buildTeamMemberStatusText(checkedProfile) {
        const currentLoginName = getImportCharacterName(checkedProfile);

        // 队伍名单：与队伍导入同源（最佳快照），保证提示与实际导入一致；无快照时回退队伍槽位/自身
        let members = [];
        const bestSnap = findBestTeamSnapshot(checkedProfile, currentLoginName);
        if (bestSnap) members = bestSnap.names.slice();
        if (!members.length) {
            try {
                let pi = JSON.parse(GM_getValue("profile_" + checkedProfile));
                if (pi?.partyInfo?.partySlotMap) {
                    Object.values(pi.partyInfo.partySlotMap).forEach((slot) => {
                        if (slot?.characterID && pi.partyInfo.sharableCharacterMap?.[slot.characterID]) members.push(pi.partyInfo.sharableCharacterMap[slot.characterID].name);
                    });
                }
                if (!members.length && pi?.character?.name) members.push(pi.character.name);
            } catch (e) {}
        }
        members = members.filter((n, i) => members.indexOf(n) === i);
        // 只显示所选队伍，不能混入其他标签页最后登录的角色。
        if (!members.length) return null;

        let lines = [];
        members.forEach((name) => {
            if (name === currentLoginName) {
                lines.push(isZH ? "当前登录角色：" + name : "Current character: " + name);
                return;
            }
            let st = getMemberDataStatus(name, checkedProfile, currentLoginName);
            if (st.found && st.maxLevel > 1) {
                lines.push(isZH
                    ? name + (st.hasLoadout ? "：已获取数据（配装已加载）" : "：已获取数据（未加载配装）")
                : name + (st.hasLoadout ? ": data ready (loadout loaded)" : ": data ready (loadout not loaded)"));
            } else {
                lines.push(isZH ? name + "：未获取数据" : name + ": no data");
            }
        });
        return lines.join("\n");
    }
    // 保留队伍切换及成员状态提示；导入完成摘要仅记录到控制台。
    function reportTeamImportStatus(text, duration = 6000) {
        try {
            const el = document.createElement("div");
            el.textContent = text;
            el.style.cssText = "position:fixed;top:16px;right:16px;z-index:2147483646;padding:10px 16px;border-radius:8px;"
                + "color:#fff;font-size:14px;line-height:1.8;background:#28a745;box-shadow:0 4px 12px rgba(0,0,0,.25);"
                + "white-space:pre-wrap;max-width:420px;text-align:left;";
            document.body.appendChild(el);
            setTimeout(() => el.remove(), duration);
        } catch (e) {}
    }
    function reportTeamMemberStatus(checkedProfile) {
        let text = buildTeamMemberStatusText(checkedProfile);
        if (text) reportTeamImportStatus(text);
    }

    async function importCombatSimData(button,checkedProfile) {
        const sequence = ++simulatorImportSequence;
        const isCurrent = () => sequence === simulatorImportSequence;
        let profileRaw = GM_getValue("profile_"+ checkedProfile);
        let playerInfo = null;
        try { playerInfo = JSON.parse(profileRaw); } catch (e) {
            // 存档缺失或损坏时按无数据处理，走下方按钮错误提示
        }
        if (!playerInfo) {
            button.textContent = isZH ? "错误：没有人物数据" : "Error: no character settings found";
            button.textContent += " profile_" + checkedProfile;
            return false;
        }

        let playerArr = [];
        if ( playerInfo.partyInfo ) {
            Object.values(playerInfo.partyInfo.partySlotMap || {}).forEach(value => {
                const mate = playerInfo.partyInfo.sharableCharacterMap && playerInfo.partyInfo.sharableCharacterMap[value.characterID];
                if (mate && mate.name) playerArr.push(mate.name);
            });
        }else{
            playerArr.push(playerInfo.character.name)
        }

        const currentLoginName = getImportCharacterName(checkedProfile);

        const bestSnap = findBestTeamSnapshot(checkedProfile, currentLoginName);
        const obj = bestSnap && bestSnap.obj;

        if (!obj) {
            button.textContent = isZH ? "错误：没有人物数据" : "Error: no character settings found";
            button.textContent += " team_battle_" + playerArr[0];
            return false;
        }

        const jsonObj = constructImportJsonObj_team(obj,checkedProfile);
        if (!jsonObj || !jsonObj.players || !Number.isInteger(jsonObj.player_number) || jsonObj.player_number < 1 || jsonObj.player_number > 5) return false;
        const importButton = document.querySelector("button#buttonImportSet");
        const groupTab = document.getElementById("group-combat-tab");
        if (!importButton || !groupTab) return false;
        for (let i = 1; i <= jsonObj.player_number; i++) {
            if (!document.querySelector("input#inputSetGroupCombatplayer" + i) || !document.querySelector("a#player" + i + "-tab")) return false;
        }

        const teamNames = listSnapshotPlayerNames(obj);
        if (teamNames.length !== jsonObj.player_number) return false;
        // 始终走组队导入入口；清除残留输入，避免上一次的整队 JSON 覆盖本次人物。
        groupTab.click();
        const allInput = document.getElementById("inputSetGroupCombatAll");
        if (allInput) allInput.value = "";
        for (let i = 1; i <= 5; i++) {
            const input = document.getElementById("inputSetGroupCombatplayer" + i);
            if (input) input.value = "";
        }
        for(let i=1;i<=jsonObj.player_number;i++){
            const importInputElem = document.querySelector(`input#inputSetGroupCombatplayer`+i);
            importInputElem.value = JSON.stringify(jsonObj.players[i-1]);

            document.querySelector(`a#player${i}-tab`).textContent = teamNames[i-1] || playerArr[i-1] || "";
        }
        importButton.click();
        const setup = await applySimulatorTeamSetup(teamNames, combatTargetFromProfile(playerInfo), isCurrent);
        if (!isCurrent()) return false;

        let timestamp = new Date(obj.combatStartTime).getTime();
        let now = new Date().getTime();
        button.textContent = isZH
            ? "已导入，人物数据更新时间：" + timeReadable(now - timestamp) + " 前"
        : "Character Imported, updated " + timeReadable(now - timestamp) + " ago";
        const summary = (isZH ? "已导入队伍：" : "Imported team: ") + teamNames.join(", ")
            + (setup.warnings.length ? "；" + setup.warnings.join("；") : "");
        console.info("[MWI-Importer]", summary);
        if (setup.warnings.length) button.textContent += isZH ? "（部分设置需检查）" : " (check settings)";
        return true;
    }

    async function importLoadoutsData(button,checkedProfile) {
        let playerInfo = JSON.parse(GM_getValue("profile_"+ checkedProfile));

        let loadoutDatas = constructLoadoutDatasFromPlayerInfo(playerInfo);

        saveLoadoutDatasIntoEquipmentSets(loadoutDatas);

        if (!loadoutDatas) {
            button.textContent = isZH ? "错误：没有配装数据" : "Error: no loadout settings found";
            button.textContent += " loadout_" + playerArr[0];
            return;
        }else{
            let timestamp = new Date(playerInfo.currentTimestamp).getTime();
            let now = new Date().getTime();
            button.textContent = isZH
                ? "已导入，配装数据更新时间：" + timeReadable(now - timestamp) + " 前"
            : "Loadout Imported, updated " + timeReadable(now - timestamp) + " ago";
        }
    }

    function generateComboList(profileArr) {
        const container = document.getElementById("profile-combo-container");
        if (!container) return;
        const requested = simulatorTeamState.character || resolveSimulatorCharacter();
        const requestedTeam = getCharacterSnapshot(requested) ? findBestTeamSnapshot(requested, "") : null;
        const requestedKey = requestedTeam ? Array.from(new Set(requestedTeam.names)).sort().join("\u0000") : "";
        const groups = new Map();
        (Array.isArray(profileArr) ? profileArr : []).forEach(name => {
            const profile = getCharacterSnapshot(name);
            if (!profile) return;
            const best = findBestTeamSnapshot(name, "");
            const members = Array.from(new Set(best && best.names.length ? best.names : [name]));
            const key = members.slice().sort().join("\u0000");
            const ts = Number(profile._mwiRosterUpdatedAt || profile.currentTimestamp) || 0;
            const current = groups.get(key);
            if (!current || ts > current.ts) groups.set(key, {name: name, members: members, ts: ts});
        });
        container.replaceChildren();
        groups.forEach((group, key) => {
            const option = document.createElement("option");
            const name = key === requestedKey && getCharacterSnapshot(requested) ? requested : group.name;
            option.value = name;
            option.textContent = name + (group.members.length > 1 ? " Party: " + group.members.join(", ") : "");
            option.dataset.members = JSON.stringify(group.members);
            container.appendChild(option);
        });
        // 选不到来源角色时留空，避免悄悄使用其他角色的队伍。
        const match = Array.from(container.options).find(option => {
            try {
                const members = JSON.parse(option.dataset.members || "[]");
                return requestedKey ? members.slice().sort().join("\u0000") === requestedKey : members.includes(requested);
            } catch (_) { return false; }
        });
        if (match) container.value = match.value;
        else container.selectedIndex = -1;
        if (!container.dataset.mwiTeamSelectionBound) {
            container.dataset.mwiTeamSelectionBound = "1";
            container.addEventListener("change", () => {
                simulatorTeamState.manual = true;
                simulatorTeamState.character = container.value;
                try { sessionStorage.setItem(IMPORTER_SIM_CHARACTER_KEY, container.value); } catch (_) {}
            });
        }
    }


    function normalizeSimulatorCharacterId(value) {
        if (!/^[1-9]\d*$/.test(String(value ?? ''))) return null;
        return Number.isSafeInteger(Number(value)) ? Number(value) : String(value);
    }
    function readSimulatorCharacterName(data) {
        // 单人和整队数据中的名字可能放在 player 内或成员外层，位置占位符不算角色名。
        for (const value of [data?.player?.name, data?.name, data?.characterName]) {
            if (typeof value !== 'string' && typeof value !== 'number') continue;
            const name = String(value).trim();
            if (name && !/^(?:player\s*)?[1-5]$/i.test(name)) return name;
        }
        return '';
    }
    function readSimulatorCharacterIdentity(data) {
        if (!data || typeof data !== 'object') return null;
        const name = readSimulatorCharacterName(data);
        const id = data.characterIdSource === 'position' ? null : normalizeSimulatorCharacterId(data.characterId ?? data.characterID);
        return id == null && !name ? null : {id,name,source:id == null ? 'position' : data.characterIdSource === 'game' ? 'game' : 'data'};
    }
    function resolveSimulatorCharacterIdentity(name, snapshot) {
        const candidates = [];
        if (snapshot?.character?.name === name) candidates.push({id:snapshot.character.id,name});
        for (const [id,member] of Object.entries(snapshot?.partyInfo?.sharableCharacterMap || {})) {
            if (member?.name === name) candidates.push({id:member.id ?? member.characterID ?? id,name});
        }
        const own = getCharacterSnapshot(name);
        if (own) candidates.push({id:own.character.id,name});
        const shared = parseCachedObject(name)?.profile?.sharableCharacter;
        if (shared?.name === name) candidates.push({id:shared.id ?? shared.characterID ?? shared.characterId,name});
        const found = candidates.find(value => normalizeSimulatorCharacterId(value.id) != null);
        return found ? {...found,source:'game'} : name ? {name,source:'position'} : null;
    }
    function withSimulatorCharacterIdentity(data, identity, position) {
        const id = normalizeSimulatorCharacterId(identity?.id);
        const result = {...data,characterId:id ?? position+1,characterIdSource:id == null ? 'position' : identity.source || 'data'};
        const {name:_,...player} = data.player || {};
        const name = String(identity?.name || readSimulatorCharacterName(data) || position+1);
        result.player = {name,...player};
        delete result.name;
        delete result.characterName;
        return result;
    }
    function decorateNativeSimulatorExport(text, mode, identities, activePosition) {
        let root;
        try {root = JSON.parse(text);} catch (_) {return text;}
        if (!root || typeof root !== 'object' || Array.isArray(root)) return text;
        const decorate = (raw,position) => {
            let value;
            try {value=typeof raw === 'string' ? JSON.parse(raw) : raw;} catch (_) {return raw;}
            if (!value?.player || typeof value.player !== 'object') return raw;
            const identity = readSimulatorCharacterIdentity(value) || identities.get(position) || null;
            const result = withSimulatorCharacterIdentity(value,identity,position);
            return typeof raw === 'string' ? JSON.stringify(result) : result;
        };
        if (mode === 'solo' && root.player) return JSON.stringify(decorate(root,activePosition));
        if (mode !== 'group') return text;
        const result = {...root};
        for (let i=0;i<5;i++) if (Object.prototype.hasOwnProperty.call(root,String(i+1))) result[i+1]=decorate(root[i+1],i);
        if (root.players && typeof root.players === 'object') {
            result.players = Array.isArray(root.players) ? [...root.players] : {...root.players};
            for(let i=0;i<5;i++) if(Object.prototype.hasOwnProperty.call(root.players,String(i))) result.players[i]=decorate(root.players[i],i);
        }
        return JSON.stringify(result);
    }
    function simulatorActivePosition() {
        const tab = document.querySelector('#playerTab .nav-link.active');
        const match = /^player([1-5])-tab$/.exec(tab?.id || '');
        return match ? Number(match[1])-1 : 0;
    }
    function syncSimulatorMemberNameLabels(positions) {
        for(const position of positions) {
            const tab=document.getElementById('player'+(position+1)+'-tab');
            if(tab) tab.textContent=simulatorCharacterIdentities.get(position)?.name || 'Player '+(position+1);
        }
    }
    function simulatorMemberExportLabel(data,position,allowPage = false) {
        const name=readSimulatorCharacterIdentity(data)?.name;
        if(name) return name;
        if(allowPage) {
            const known=simulatorCharacterIdentities.get(position)?.name;
            if(known) return known;
            const tab=document.getElementById('player'+(position+1)+'-tab')?.textContent?.trim();
            if(tab && !/^player\s*[1-5]$/i.test(tab) && !/^[1-5]$/.test(tab)) return tab;
        }
        return 'Player '+(position+1);
    }
    function rememberNativeSimulatorImport(mode, activePosition) {
        const decode = raw => typeof raw === 'string' ? JSON.parse(raw) : raw;
        const changed=new Set();
        const set = (position,raw) => {
            let identity=null;
            try {
                const data=decode(raw);
                if(!data?.player || typeof data.player!=='object' || Array.isArray(data.player)) return;
                identity=readSimulatorCharacterIdentity(data);
            } catch (_) {return;}
            if(identity) simulatorCharacterIdentities.set(position,identity);
            else simulatorCharacterIdentities.delete(position);
            changed.add(position);
        };
        if(mode==='solo') {
            const value=document.getElementById('inputSetSolo')?.value?.trim();
            if(value) set(activePosition,value);
            return [...changed];
        }
        const all=document.getElementById('inputSetGroupCombatAll')?.value?.trim();
        if(all) {
            let group;
            try {group=decode(all);} catch (_) {return [];}
            if(!group || typeof group!=='object' || Array.isArray(group)) return [];
            simulatorCharacterIdentities.clear();
            for(let i=0;i<5;i++) {
                changed.add(i);
                const raw=Object.prototype.hasOwnProperty.call(group,String(i+1))?group[i+1]:group.players?.[i];
                if(raw!=null) set(i,raw);
            }
        } else for(let i=0;i<5;i++) {
            const value=document.getElementById('inputSetGroupCombatplayer'+(i+1))?.value?.trim();
            if(value) set(i,value);
        }
        return [...changed];
    }
    function startNativeSimulatorIdentityExport() {
        const page = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
        const clipboard = page.navigator?.clipboard;
        if (!clipboard || typeof clipboard.writeText !== 'function') return;
        const original = clipboard.writeText;
        if (original.__mwiCharacterIdentityExport) return;
        function writeText(text) {
            let output=text;
            const context=nativeSimulatorExportContext;
            if(context) {
                nativeSimulatorExportContext=null;
                try {output=decorateNativeSimulatorExport(text,context.mode,new Map(simulatorCharacterIdentities),context.position);}
                catch(error){console.warn('[MWI-Importer] 导出角色ID补充失败',error);}
            }
            return Reflect.apply(original,clipboard,[output]);
        }
        writeText.__mwiCharacterIdentityExport=true;
        try {clipboard.writeText=writeText;} catch(error){console.warn('[MWI-Importer] 无法接入原生导出',error);return;}
        if(clipboard.writeText!==writeText) return;
        document.addEventListener('click',event=>{
            const button=event.target?.closest?.('#buttonExportSet, #buttonImportSet');
            if(!button) return;
            const active=document.querySelector('#importTab .nav-link.active');
            const mode=active?.id==='group-combat-tab'?'group':active?.id==='solo-tab'?'solo':null;
            if(!mode) return;
            const position=simulatorActivePosition();
            if(button.id==='buttonImportSet') {
                try {
                    const changed=rememberNativeSimulatorImport(mode,position);
                    // 原生处理会读取并清空输入框，随后再同步页签名称。
                    Promise.resolve().then(()=>syncSimulatorMemberNameLabels(changed));
                } catch(error) {console.warn('[MWI-Importer] 导入角色ID读取失败',error);}
                return;
            }
            const context={mode,position};
            nativeSimulatorExportContext=context;
            // 原生导出在点击处理函数中同步调用 writeText，仅处理这一次复制。
            Promise.resolve().then(()=>{if(nativeSimulatorExportContext===context)nativeSimulatorExportContext=null;});
        },true);
    }
    function constructImportJsonObj_team(obj,checkedProfile) {
        let init_character_obj = JSON.parse(GM_getValue("profile_"+ checkedProfile));
        // 当前登录角色的名字（无合并存档时回退登录快照用）
        const loggedInName = getImportCharacterName(checkedProfile);
        let exportObj = {};

        exportObj.player_number=obj.players.length;
        exportObj.players = {};

        //看一圈所有人配置
        for(let player_num=0;player_num<obj.players.length;player_num++ ){
            // Levels
            exportObj.players[player_num]={};
            exportObj.players[player_num].player={};
            // Items
            // HouseRooms
            exportObj.players[player_num].player.equipment = [];
            exportObj.players[player_num].houseRooms = {};
            let mateName = obj.players[player_num].character?.name || obj.players[player_num].name;
            let team_mate_str = GM_getValue(mateName, "")
            let team_mate_obj = null;
            if (team_mate_str) {
                try { team_mate_obj = JSON.parse(team_mate_str); } catch (e) { team_mate_obj = null; }
            }
            let mateWearable = team_mate_obj?.profile?.wearableItemMap;
            let hasEquip = mateWearable && Object.keys(mateWearable).length > 0;
            if (team_mate_obj && hasEquip) {
                // 统一数据源：点开配装合并出的存档
                // 存档缺技能/房屋等底档字段且该角色有登录快照时，用快照补齐
                if (!(team_mate_obj.profile.characterSkills || []).length) {
                    let snap = null;
                    if (mateName == loggedInName) {
                        snap = getCharacterSnapshot(mateName);
                    } else if (mateName == init_character_obj.character.name) {
                        snap = init_character_obj;
                    }
                    if (snap) {
                        team_mate_obj.profile.characterSkills = snap.characterSkills || [];
                        if (!Object.keys(team_mate_obj.profile.characterHouseRoomMap || {}).length) team_mate_obj.profile.characterHouseRoomMap = snap.characterHouseRoomMap || {};
                        if (!(team_mate_obj.profile.characterAchievements || []).length) team_mate_obj.profile.characterAchievements = snap.characterAchievements || [];
                        if (!Object.keys(team_mate_obj.profile.guildBuffLevelMap || {}).length) team_mate_obj.profile.guildBuffLevelMap = snap.guildBuffLevelMap || {};
                    }
                }
                exportObj.players[player_num] = constructPlayerExportObjFromProfile(team_mate_obj);
            } else if (mateName == loggedInName) {
                // 还没点开过自己的配装 → 回退登录快照
                exportObj.players[player_num] = constructSelfPlayerExportObjFromInitCharacterData(getCharacterSnapshot(mateName));
            } else if (mateName == init_character_obj.character.name) {
                // 下拉选中的角色（自己的小号）无存档 → 回退它的登录快照
                exportObj.players[player_num] = constructSelfPlayerExportObjFromInitCharacterData(init_character_obj);
            } else if (!team_mate_obj) {
                alert("请手动查看一下队友装备信息，当前缺失装备信息队友：" + mateName);
                return;
            } else {
                exportObj.players[player_num] = constructPlayerExportObjFromProfile(team_mate_obj);
            }
            exportObj.players[player_num] = withSimulatorCharacterIdentity(exportObj.players[player_num], resolveSimulatorCharacterIdentity(mateName,init_character_obj), player_num);
        }
        // Zone
        const target = combatTargetFromProfile(init_character_obj);
        if (target) {
            exportObj.zone = target.actionHrid;
            if (target.difficultyTier !== null) exportObj.difficultyTier = target.difficultyTier;
        }
        // SimulationTime
        exportObj.simulationTime = SCRIPT_SIMULATE_TIME;
        return exportObj;
    }

    // ── 模拟器页《导出队伍中单人数据》：弹窗选人 → 该角色的模拟器导入 JSON 复制到剪贴板 ──
    let exportMemberDialog = null;
    // 判空：七项战斗等级都存在且都不大于 1 视为空角色；等级字段完全缺失时不算空（避免格式差异误杀）
    function isBlankSimPlayer(p) {
        if (!p) return true;
        const fields = ["staminaLevel", "intelligenceLevel", "attackLevel", "meleeLevel", "defenseLevel", "rangedLevel", "magicLevel"];
        let hasAny = false, maxLevel = 0;
        for (const f of fields) {
            if (p[f] !== undefined) hasAny = true;
            const v = Number(p[f]) || 0;
            if (v > maxLevel) maxLevel = v;
        }
        if (!hasAny) return false;
        return maxLevel <= 1;
    }
    // textdb 模式支持：《战斗模拟器导入》插件生成 ?textdb=<key> 分享链接，数据存于 api.textdb.online
    function getTextdbKey() {
        try { return new URLSearchParams(window.location.search).get("textdb") || ""; } catch (e) { return ""; }
    }
    function fetchTextdbGroup(key) {
        return new Promise((resolve, reject) => {
            const finish = (text) => {
                try { resolve(JSON.parse(text)); } catch (e) { reject(new Error("textdb 数据不是合法 JSON")); }
            };
            if (typeof GM_xmlhttpRequest === "function") {
                GM_xmlhttpRequest({
                    method: "GET",
                    url: "https://api.textdb.online/" + encodeURIComponent(key),
                    onload: (r) => (r.status === 200 && r.responseText) ? finish(r.responseText) : reject(new Error("textdb 加载失败 HTTP " + r.status)),
                    onerror: () => reject(new Error("textdb 请求失败")),
                });
            } else {
                fetch("https://api.textdb.online/" + encodeURIComponent(key))
                    .then(r => { if (!r.ok) throw new Error("HTTP " + r.status); return r.text(); })
                    .then(finish)
                    .catch(reject);
            }
        });
    }
    // 解析整队 JSON，兼容多种结构（players 映射 / playerDataMap / 顶层数字键映射 / 数组），返回 [{label, data}]
    function collectGroupEntries(group) {
        const list = [];
        if (!group || typeof group !== "object") return list;
        const pushEntry = (v,position) => {
            if (typeof v === "string") { try { v = JSON.parse(v); } catch (e) { return; } }
            if (v?.player && typeof v.player === "object") list.push({data:v,position});
        };
        const pushAll = (map,oneBased = false) => {
            Object.keys(map)
                .filter(k => /^\d+$/.test(k))
                .sort((a, b) => (Number(a) || 0) - (Number(b) || 0))
                .forEach(k => pushEntry(map[k],Number(k)-(oneBased?1:0)));
        };
        if (Array.isArray(group)) {
            group.forEach((value,index)=>pushEntry(value,index));
        } else if(Object.keys(group).some(k => /^[1-5]$/.test(k))) {
            pushAll(group,true);
        } else if (group.players) {
            pushAll(group.players);
        } else if (group.playerDataMap) {
            pushAll(group.playerDataMap,true);
        }
        // 判空过滤；若全部被判空但确实有数据，则原样保留（避免结构差异误杀）
        const nonBlank = list.filter(entry => !isBlankSimPlayer(entry.data.player));
        const picked = nonBlank.length ? nonBlank : list;
        return picked.map(({data,position}) => ({label:simulatorMemberExportLabel(data,position),data,position}));
    }
    async function exportSingleTeamMemberData() {
        // 1) 首选：模拟器自带导出（buttonExportSet）——拿到的是当前 UI 的实时状态（包含修改后的 trigger 等编辑）
        const groupTab = document.querySelector(`a#group-combat-tab`);
        const exportBtn = document.getElementById('buttonExportSet');
        if (groupTab && exportBtn) {
            let text = "";
            try {
                groupTab.click();
                exportBtn.click();
                await sleep(150);
                text = await readSimulatorClipboardText();
            } catch (e) {
                showLoadoutToast("读取剪贴板失败（需允许剪贴板权限）: " + (e?.message || e), "error");
                return;
            }
            if (text) {
                let entries = [];
                try { entries = collectGroupEntries(JSON.parse(text)); } catch (e) { entries = []; }
                // 优先使用数据中的名字，原生默认页签不能覆盖 player.name。
                entries.forEach((entry, idx) => {
                    entry.label=simulatorMemberExportLabel(entry.data,entry.position ?? idx,true);
                });
                if (entries.length) {
                    showExportMemberDialog(entries);
                    return;
                }
            }
        }
        // 2) 次选：player1~player5 输入框（导入时的快照，不含导入后的 UI 编辑）
        const entries = [];
        for (let i = 1; i <= 5; i++) {
            const input = document.querySelector(`input#inputSetGroupCombatplayer` + i);
            if (!input || !input.value) continue;
            let data = null;
            try { data = JSON.parse(input.value); } catch (e) { data = null; }
            if (!data || !data.player || isBlankSimPlayer(data.player)) continue;
            entries.push({label:simulatorMemberExportLabel(data,i-1,true),data,position:i-1});
        }
        if (entries.length) {
            showExportMemberDialog(entries);
            return;
        }
        // 2) textdb 模式：?textdb=<key> 分享链接时，直接拉取整队 JSON 并按玩家拆分
        const textdbKey = getTextdbKey();
        if (textdbKey) {
            try {
                const group = await fetchTextdbGroup(textdbKey);
                const textdbEntries = collectGroupEntries(group);
                if (textdbEntries.length) {
                    showExportMemberDialog(textdbEntries);
                    return;
                }
                showLoadoutToast("textdb 队伍数据里没有可导出的角色", "error");
                return;
            } catch (e) {
                showLoadoutToast("textdb 加载失败: " + (e?.message || e), "error");
                return;
            }
        }
        // 回退：模拟器还没加载数据时，按 GM 存档构建
        let checkedProfile, playerInfo;
        try {
            checkedProfile = getSelectedValue();
            playerInfo = JSON.parse(GM_getValue("profile_" + checkedProfile));
        } catch (e) {
            showLoadoutToast("没有可导出的队伍数据", "error");
            return;
        }
        let playerArr = [];
        if (playerInfo?.partyInfo?.partySlotMap) {
            Object.values(playerInfo.partyInfo.partySlotMap).forEach((value) => {
                if (value.characterID) playerArr.push(playerInfo.partyInfo.sharableCharacterMap[value.characterID].name);
            });
        } else if (playerInfo?.character?.name) {
            playerArr.push(playerInfo.character.name);
        }
        let battleObj = null;
        const teamData = GM_getValue("team_battle_" + playerArr[0], "");
        if (teamData) {
            try { battleObj = JSON.parse(teamData); } catch (e) { battleObj = null; }
        }
        const roster = (battleObj?.players || []).map(p => p?.character?.name).filter(Boolean);
        const gmEntries = [];
        for (const n of (roster.length ? roster : playerArr)) {
            try { gmEntries.push({ label: n, data: buildSingleMemberExport(battleObj, checkedProfile, n) }); }
            catch (e) { /* 缺存档的角色跳过 */ }
        }
        if (!gmEntries.length) { showLoadoutToast("没有可导出的队伍数据", "error"); return; }
        showExportMemberDialog(gmEntries);
    }
    function showExportMemberDialog(entries) {
        if (exportMemberDialog) exportMemberDialog.remove();
        const overlay = document.createElement('div');
        overlay.style.cssText = 'position:fixed;inset:0;z-index:2147483646;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;';
        const box = document.createElement('div');
        box.style.cssText = 'background:#fff;border-radius:10px;padding:16px 18px;min-width:280px;box-shadow:0 8px 30px rgba(0,0,0,.3);font-size:14px;color:#333;';
        const title = document.createElement('div');
        title.textContent = isZH ? '导出队伍中单人数据' : 'Export a member\'s data';
        title.style.cssText = 'font-weight:bold;margin-bottom:10px;';
        const select = document.createElement('select');
        select.style.cssText = 'width:100%;padding:6px;margin-bottom:12px;';
        entries.forEach((entry, idx) => {
            const opt = document.createElement('option');
            opt.value = String(idx);
            const name=readSimulatorCharacterIdentity(entry.data)?.name;
            opt.textContent = name || entry.label;
            select.appendChild(opt);
        });
        const btnRow = document.createElement('div');
        btnRow.style.cssText = 'display:flex;gap:8px;';
        const okBtn = document.createElement('button');
        okBtn.textContent = isZH ? '导出' : 'Export';
        okBtn.style.cssText = 'flex:1;padding:6px;border:none;border-radius:6px;background:#4357AF;color:#fff;cursor:pointer;';
        const cancelBtn = document.createElement('button');
        cancelBtn.textContent = isZH ? '取消' : 'Cancel';
        cancelBtn.style.cssText = 'flex:1;padding:6px;border:none;border-radius:6px;background:#9e9e9e;color:#fff;cursor:pointer;';
        okBtn.addEventListener('click', async () => {
            const entry = entries[Number(select.value)] || entries[0];
            try {
                const position = entry.position ?? (Number(select.value) || 0);
                const data = withSimulatorCharacterIdentity(entry.data,readSimulatorCharacterIdentity(entry.data)
                    || {name:/^player[1-5]$/i.test(entry.label || '')?'':entry.label,source:'position'},position);
                await writeClipboard(JSON.stringify(data));
                showLoadoutToast('已复制「' + entry.label + '」的数据到剪贴板');
                overlay.remove();
                exportMemberDialog = null;
            } catch (e) {
                showLoadoutToast('导出失败: ' + (e?.message || e), 'error');
            }
        });
        cancelBtn.addEventListener('click', () => { overlay.remove(); exportMemberDialog = null; });
        btnRow.appendChild(okBtn);
        btnRow.appendChild(cancelBtn);
        box.appendChild(title);
        box.appendChild(select);
        box.appendChild(btnRow);
        overlay.appendChild(box);
        document.body.appendChild(overlay);
        exportMemberDialog = overlay;
    }
    // 组装单个角色的模拟器导入 JSON（数据来源优先级与《导入人物数据》完全一致）
    function buildSingleMemberExport(battleObj, checkedProfile, memberName) {
        let init_character_obj = JSON.parse(GM_getValue("profile_" + checkedProfile));
        const loggedInName = getImportCharacterName(checkedProfile);
        const member = (battleObj?.players || []).find(p => (p?.character?.name || p?.name) === memberName);
        if (!member) throw new Error("队伍数据里没有该角色: " + memberName);
        let playerObj = null;
        let team_mate_str = GM_getValue(memberName, "");
        let team_mate_obj = null;
        if (team_mate_str) {
            try { team_mate_obj = JSON.parse(team_mate_str); } catch (e) { team_mate_obj = null; }
        }
        const mateWearable = team_mate_obj?.profile?.wearableItemMap;
        const hasEquip = mateWearable && Object.keys(mateWearable).length > 0;
        if (team_mate_obj && hasEquip) {
            // 存档缺技能/房屋等底档字段且有登录快照时补齐（与导入逻辑一致）
            if (!(team_mate_obj.profile.characterSkills || []).length) {
                let snap = null;
                if (memberName == loggedInName) {
                    snap = getCharacterSnapshot(memberName);
                } else if (memberName == init_character_obj.character.name) {
                    snap = init_character_obj;
                }
                if (snap) {
                    team_mate_obj.profile.characterSkills = snap.characterSkills || [];
                    if (!Object.keys(team_mate_obj.profile.characterHouseRoomMap || {}).length) team_mate_obj.profile.characterHouseRoomMap = snap.characterHouseRoomMap || {};
                    if (!(team_mate_obj.profile.characterAchievements || []).length) team_mate_obj.profile.characterAchievements = snap.characterAchievements || [];
                    if (!Object.keys(team_mate_obj.profile.guildBuffLevelMap || {}).length) team_mate_obj.profile.guildBuffLevelMap = snap.guildBuffLevelMap || {};
                }
            }
            playerObj = constructPlayerExportObjFromProfile(team_mate_obj);
        } else if (memberName == loggedInName) {
            playerObj = constructSelfPlayerExportObjFromInitCharacterData(getCharacterSnapshot(memberName));
        } else if (memberName == init_character_obj.character.name) {
            playerObj = constructSelfPlayerExportObjFromInitCharacterData(init_character_obj);
        } else {
            throw new Error("缺少「" + memberName + "」的存档，请先在游戏里点开该角色的配装");
        }
        // 兜底字段，保证游戏侧《导入模拟器数据》可直接消费
        playerObj.triggerMap = playerObj.triggerMap || {};
        playerObj.houseRooms = playerObj.houseRooms || {};
        playerObj.achievements = playerObj.achievements || {};
        playerObj.guildBuffs = playerObj.guildBuffs || {};
        const position = (battleObj.players || []).indexOf(member);
        return withSimulatorCharacterIdentity(playerObj,resolveSimulatorCharacterIdentity(memberName,init_character_obj),Math.max(0,position));
    }

    async function observeResults() {
        let resultDiv = document.querySelector(`div.row`)?.querySelectorAll(`div.col-md-5`)?.[2]?.querySelector(`div.row > div.col-md-5`);
        if(document.URL.includes("mwisim.github.io")||document.URL.includes("simTest")){
            resultDiv = document.querySelectorAll(`div.row`)?.[1]?.querySelectorAll(`div.col-md-5`)?.[2]?.querySelector(`div.row > div.col-md-5`);
        }
        const deathDiv = document.querySelector(`div#simulationResultPlayerDeaths`);
        const expDiv = document.querySelector(`div#simulationResultExperienceGain`);
        const consumeDiv = document.querySelector(`div#simulationResultConsumablesUsed`);
        deathDiv.style.backgroundColor = "#FFEAE9";
        deathDiv.style.color = "black";
        expDiv.style.backgroundColor = "#CDFFDD";
        expDiv.style.color = "black";
        consumeDiv.style.backgroundColor = "#F0F8FF";
        consumeDiv.style.color = "black";

        let div = document.createElement("div");
        div.id = "tillLevel";
        div.style.backgroundColor = "#FFFFE0";
        div.style.color = "black";
        div.textContent = "";
        resultDiv.append(div);

        new MutationObserver((mutationsList) => {
            mutationsList.forEach((mutation) => {
                if (mutation.addedNodes.length >= 2) {
                    handleResult(mutation.addedNodes, div);
                }
            });
        }).observe(expDiv, { childList: true, subtree: true });
    }

    function handleResult(expNodes, parentDiv) {
        let perHourGainExp = {
            stamina: 0,
            intelligence: 0,
            attack: 0,
            power: 0,
            defense: 0,
            ranged: 0,
            magic: 0,
            melee: 0,
        };
        expNodes.forEach((expNodes) => {
            if (expNodes.textContent.includes("Stamina")||expNodes.textContent.includes("耐力")) {
                perHourGainExp.stamina = Number(expNodes.children[1].textContent);
            } else if (expNodes.textContent.includes("Intelligence")||expNodes.textContent.includes("智力")) {
                perHourGainExp.intelligence = Number(expNodes.children[1].textContent);
            } else if (expNodes.textContent.includes("Attack")||expNodes.textContent.includes("攻击")) {
                perHourGainExp.attack = Number(expNodes.children[1].textContent);
            } else if (expNodes.textContent.includes("Power")||expNodes.textContent.includes("力量")) {
                perHourGainExp.power = Number(expNodes.children[1].textContent);
            } else if (expNodes.textContent.includes("Defense")||expNodes.textContent.includes("防御")) {
                perHourGainExp.defense = Number(expNodes.children[1].textContent);
            } else if (expNodes.textContent.includes("Ranged")||expNodes.textContent.includes("远程")) {
                perHourGainExp.ranged = Number(expNodes.children[1].textContent);
            } else if (expNodes.textContent.includes("Magic")||expNodes.textContent.includes("魔法")) {
                perHourGainExp.magic = Number(expNodes.children[1].textContent);
            } else if (expNodes.textContent.includes("Melee")||expNodes.textContent.includes("近战")) {
                perHourGainExp.melee = Number(expNodes.children[1].textContent);
            }
        });

        let data = GM_getValue("init_character_data");

        let obj = JSON.parse(data);
        if (!obj || !obj.characterSkills || !obj.currentTimestamp) {
            console.error("handleResult no character localstorage");
            return;
        }

        let skillLevels = {};
        for (const skill of obj.characterSkills) {
            if (skill.skillHrid.includes("stamina")) {
                skillLevels.stamina = {};
                skillLevels.stamina.skillName = "Stamina";
                skillLevels.stamina.currentLevel = skill.level;
                skillLevels.stamina.currentExp = skill.experience;
            } else if (skill.skillHrid.includes("intelligence")) {
                skillLevels.intelligence = {};
                skillLevels.intelligence.skillName = "Intelligence";
                skillLevels.intelligence.currentLevel = skill.level;
                skillLevels.intelligence.currentExp = skill.experience;
            } else if (skill.skillHrid.includes("attack")) {
                skillLevels.attack = {};
                skillLevels.attack.skillName = "Attack";
                skillLevels.attack.currentLevel = skill.level;
                skillLevels.attack.currentExp = skill.experience;
            } else if (skill.skillHrid.includes("power")) {
                skillLevels.power = {};
                skillLevels.power.skillName = "Power";
                skillLevels.power.currentLevel = skill.level;
                skillLevels.power.currentExp = skill.experience;
            } else if (skill.skillHrid.includes("defense")) {
                skillLevels.defense = {};
                skillLevels.defense.skillName = "Defense";
                skillLevels.defense.currentLevel = skill.level;
                skillLevels.defense.currentExp = skill.experience;
            } else if (skill.skillHrid.includes("ranged")) {
                skillLevels.ranged = {};
                skillLevels.ranged.skillName = "Ranged";
                skillLevels.ranged.currentLevel = skill.level;
                skillLevels.ranged.currentExp = skill.experience;
            } else if (skill.skillHrid.includes("magic")) {
                skillLevels.magic = {};
                skillLevels.magic.skillName = "Magic";
                skillLevels.magic.currentLevel = skill.level;
                skillLevels.magic.currentExp = skill.experience;
            } else if (skill.skillHrid.includes("melee")) {
                skillLevels.melee = {};
                skillLevels.melee.skillName = "Melee";
                skillLevels.melee.currentLevel = skill.level;
                skillLevels.melee.currentExp = skill.experience;
            }
        }

        const skillNamesInOrder = ["stamina", "intelligence", "attack", "power", "melee", "defense", "ranged", "magic"];
        let hTMLStr = "";
        for (const skill of skillNamesInOrder) {
            if (!skillLevels[skill]) continue;
            hTMLStr += `<div id="${"inputDiv_" + skill}" style="display: flex; justify-content: flex-end">${skillLevels[skill].skillName}${
                isZH ? "到" : " to level "
        }<input id="${"input_" + skill}" type="number" value="${skillLevels[skill].currentLevel + 1}" min="${
                skillLevels[skill].currentLevel + 1
        }" max="200">${isZH ? "级" : ""}</div>`;
        }

        hTMLStr += `<div id="script_afterDays" style="display: flex; justify-content: flex-end"><input id="script_afterDays_input" type="number" value="1" min="0" max="200">${
            isZH ? "天后" : "days after"
    }</div>`;

        hTMLStr += `<div id="needDiv"></div>`;
        hTMLStr += `<div id="needListDiv"></div>`;
        parentDiv.innerHTML = hTMLStr;

        for (const skill of skillNamesInOrder) {
            if (!skillLevels[skill]) continue;
            const skillDiv = parentDiv.querySelector(`div#${"inputDiv_" + skill}`);
            const skillInput = parentDiv.querySelector(`input#${"input_" + skill}`);
            skillInput.onchange = () => {
                calculateTill(skill, skillInput, skillLevels, parentDiv, perHourGainExp);
            };
            skillInput.addEventListener("keyup", function (evt) {
                calculateTill(skill, skillInput, skillLevels, parentDiv, perHourGainExp);
            });
            skillDiv.onclick = () => {
                calculateTill(skill, skillInput, skillLevels, parentDiv, perHourGainExp);
            };
        }

        const daysAfterDiv = parentDiv.querySelector(`div#script_afterDays`);
        const daysAfterInput = parentDiv.querySelector(`input#script_afterDays_input`);
        daysAfterInput.onchange = () => {
            calculateAfterDays(daysAfterInput, skillLevels, parentDiv, perHourGainExp, skillNamesInOrder);
        };
        daysAfterInput.addEventListener("keyup", function (evt) {
            calculateAfterDays(daysAfterInput, skillLevels, parentDiv, perHourGainExp, skillNamesInOrder);
        });
        daysAfterDiv.onclick = () => {
            calculateAfterDays(daysAfterInput, skillLevels, parentDiv, perHourGainExp, skillNamesInOrder);
        };

        // 提取成本和收益
        const expensesSpan = document.querySelector(`span#expensesSpan`);
        const revenueSpan = document.querySelector(`span#revenueSpan`);
        const profitSpan = document.querySelector(`span#profitPreview`);
        const expenseDiv = document.querySelector(`div#script_expense`);
        const revenueDiv = document.querySelector(`div#script_revenue`);
        if (expenseDiv && expenseDiv) {
            expenseDiv.textContent = expensesSpan.parentNode.textContent;
            revenueDiv.textContent = revenueSpan.parentNode.textContent;
        } else {
            profitSpan.parentNode.insertAdjacentHTML(
                "beforeend",
                `<div id="script_expense" style="background-color: #DCDCDC; color: black;">${expensesSpan.parentNode.textContent}</div><div id="script_revenue" style="background-color: #DCDCDC; color: black;">${revenueSpan.parentNode.textContent}</div>`
            );
        }
    }

    function calculateAfterDays(daysAfterInput, skillLevels, parentDiv, perHourGainExp, skillNamesInOrder) {
        const initData_levelExperienceTable = GM_getValue("initData_levelExperienceTable");
        const days = Number(daysAfterInput.value);
        parentDiv.querySelector(`div#needDiv`).textContent = `${isZH ? "" : "After"} ${days} ${isZH ? "天后：" : "days: "}`;
        const listDiv = parentDiv.querySelector(`div#needListDiv`);

        let html = "";
        let resultLevels = {};
        for (const skillName of skillNamesInOrder) {
            for (const skill of Object.values(skillLevels)) {
                if (skill.skillName.toLowerCase() === skillName.toLowerCase()) {
                    const exp = skill.currentExp + perHourGainExp[skill.skillName.toLowerCase()] * days * 24;
                    let level = 1;
                    while (initData_levelExperienceTable[level] < exp) {
                        level++;
                    }
                    level--;
                    const minExpAtLevel = initData_levelExperienceTable[level];
                    const maxExpAtLevel = initData_levelExperienceTable[level + 1] - 1;
                    const expSpanInLevel = maxExpAtLevel - minExpAtLevel;
                    const levelPercentage = Number(((exp - minExpAtLevel) / expSpanInLevel) * 100).toFixed(1);
                    resultLevels[skillName.toLowerCase()] = level;
                    html += `<div>${skill.skillName} ${isZH ? "" : "level"} ${level} ${isZH ? "级" : ""} ${levelPercentage}%</div>`;
                    break;
                }
            }
        }
        const combatLevel =
              0.1 * (resultLevels.stamina + resultLevels.intelligence + resultLevels.defense + resultLevels.attack + Math.max(resultLevels.melee, resultLevels.ranged, resultLevels.magic)) +
              0.5 * Math.max(resultLevels.attack, resultLevels.defense, resultLevels.melee, resultLevels.ranged, resultLevels.magic);
        html += `<div>${isZH ? "战斗等级：" : "Combat level: "} ${combatLevel.toFixed(1)}</div>`;
        listDiv.innerHTML = html;
    }

    function calculateTill(skillName, skillInputElem, skillLevels, parentDiv, perHourGainExp) {
        const initData_levelExperienceTable = GM_getValue("initData_levelExperienceTable");
        const targetLevel = Number(skillInputElem.value);
        parentDiv.querySelector(`div#needDiv`).textContent = `${skillLevels[skillName].skillName} ${isZH ? "到" : "to level"} ${targetLevel} ${
            isZH ? "级 还需：" : " takes: "
    }`;
        const listDiv = parentDiv.querySelector(`div#needListDiv`);

        const currentLevel = Number(skillLevels[skillName].currentLevel);
        const currentExp = Number(skillLevels[skillName].currentExp);
        if (targetLevel > currentLevel && targetLevel <= 200) {
            if (perHourGainExp[skillName] === 0) {
                listDiv.innerHTML = isZH ? "永远" : "Forever";
            } else {
                let needExp = initData_levelExperienceTable[targetLevel] - currentExp;
                let needHours = needExp / perHourGainExp[skillName];
                let html = "";
                html += `<div>[${hoursToReadableString(needHours)}]</div>`;

                const consumeDivs = document.querySelectorAll(`div#simulationResultConsumablesUsed div.row`);
                for (const elem of consumeDivs) {
                    const conName = elem.children[0].textContent;
                    const conPerHour = Number(elem.children[1].textContent);
                    html += `<div>${conName} ${Number(conPerHour * needHours).toFixed(0)}</div>`;
                }

                listDiv.innerHTML = html;
            }
        } else {
            listDiv.innerHTML = isZH ? "输入错误" : "Input error";
        }
    }

    function hoursToReadableString(hours) {
        const sec = hours * 60 * 60;
        if (sec >= 86400) {
            return Number(sec / 86400).toFixed(1) + (isZH ? " 天" : " days");
        }
        const d = new Date(Math.round(sec * 1000));
        function pad(i) {
            return ("0" + i).slice(-2);
        }
        let str = d.getUTCHours() + "h " + pad(d.getUTCMinutes()) + "m " + pad(d.getUTCSeconds()) + "s";
        return str;
    }

    // ── 队伍页：调用与规划助手相同的游戏原生查看接口，等待新响应后导出 ──
    let autoPartyBusy = false;
    const autoPartyReplyListeners = new Set();
    const AUTO_PARTY_PANEL = '[class^="Party_party__"], [class*=" Party_party__"]';
    function getAutoPartyContext() {
        const panel = document.querySelector(AUTO_PARTY_PANEL);
        if (!panel) throw new Error('请先打开当前队伍页面');
        for (const el of [panel, ...panel.querySelectorAll('[class*="Party_partySlot__"]')]) {
            const target = el.wrappedJSObject || el;
            for (const key of Reflect.ownKeys(target).filter(k => /^__react(?:Fiber|InternalInstance)\$/.test(String(k)))) {
                for (let fiber = target[key]; fiber; fiber = fiber.return) {
                    const props = fiber.stateNode?.props || fiber.memoizedProps;
                    if (props?.partyInfo && typeof props.viewProfileHandler === 'function'
                        && typeof props.viewLoadoutHandler === 'function') return {panel, props};
                }
            }
        }
        throw new Error('尚未找到游戏队伍接口，请等待队伍加载后重试');
    }
    function getAutoPartyRoster(props) {
        const pi = props.partyInfo;
        const members = Object.entries(pi.partySlotMap || {}).filter(([, slot]) => slot?.characterID || slot?.characterId).map(([slotId, slot]) => {
            const id = slot.characterID ?? slot.characterId;
            const name = pi.sharableCharacterMap?.[id]?.name
                || (String(id) === String(props.character?.id) ? props.character.name : '');
            if (!name) throw new Error('队伍成员名称尚未加载完整');
            return {slotId, id, name, loadoutId: Number(slot.characterLoadoutID ?? slot.characterLoadoutId) || 0};
        });
        if (!members.length) throw new Error('当前队伍没有可获取的成员');
        return members;
    }
    function autoPartySignature(props) {
        return JSON.stringify([currentTabCharacter, props.character?.id, props.partyInfo.party?.id, getAutoPartyRoster(props)]);
    }
    function selfComparisonCacheKey(props, member) {
        if (!currentTabCharacter || props.character?.name !== currentTabCharacter || props.character?.id == null) {
            throw new Error('当前角色归属尚未确认，请等待加载完成后重试');
        }
        return 'mwi_importer_owned_comparison_v1:' + encodeURIComponent(JSON.stringify([
            new URL(document.URL).origin, currentTabCharacter, String(props.character.id), String(member.id), member.name
        ]));
    }
    function saveSelfComparisonCache(props, member, profile) {
        const record = {type: 'profile_shared', profile, _mwiSource: 'MWI-Importer',
            _mwiOwnerName: currentTabCharacter, _mwiOwnerId: String(props.character.id),
            _mwiTargetId: String(member.id), _mwiPartyLoadoutId: member.loadoutId, _mwiCapturedAt: Date.now()};
        GM_setValue(selfComparisonCacheKey(props, member), JSON.stringify(record));
        return record;
    }
    async function requestAutoPartyView(member, field, signature) {
        // 每次原生查看调用前随机等待 500～1000 毫秒，再校验队伍并发起请求。
        await new Promise(resolve => setTimeout(resolve, 500 + Math.floor(Math.random() * 501)));
        return new Promise((resolve, reject) => {
            let timer;
            function finish(error, data) {
                clearTimeout(timer);
                autoPartyReplyListeners.delete(onReply);
                if (error) reject(error); else resolve(data);
            }
            function onReply(obj) {
                if (obj.type !== field + '_shared') return;
                const data = obj[field];
                if (data?.sharableCharacter?.name !== member.name) return;
                const replyId = data.sharableCharacter.id ?? data.sharableCharacter.characterID;
                if (replyId != null && String(replyId) !== String(member.id)) return;
                try {
                    if (autoPartySignature(getAutoPartyContext().props) !== signature) throw new Error('队伍成员或配装已变化，请重新获取');
                    if (field === 'loadout') {
                        if (data.hasLoadout !== false && data.actionTypeHrid !== '/action_types/combat') throw new Error(member.name + ' 返回的不是战斗配装');
                        const loadoutId = data.id ?? data.characterLoadoutID ?? data.characterLoadoutId;
                        if (Number(loadoutId) > 0 && Number(loadoutId) !== member.loadoutId) throw new Error(member.name + ' 返回的配装与队伍选择不一致');
                    }
                    finish(null, data);
                } catch (error) { finish(error); }
            }
            autoPartyReplyListeners.add(onReply);
            timer = setTimeout(() => finish(new Error(member.name + (field === 'profile' ? ' 的资料' : ' 的配装') + '获取超时，请检查查看权限或连接后重试')), 12000);
            try {
                const {props} = getAutoPartyContext();
                if (autoPartySignature(props) !== signature) throw new Error('队伍成员或配装已变化，请重新获取');
                if (field === 'profile') props.viewProfileHandler(member.name);
                else props.viewLoadoutHandler(member.id, 'party');
            } catch (error) { finish(error); }
        });
    }
    function makeAutoPartyProfile(profile, loadout) {
        if (!Array.isArray(profile.characterSkills) || !profile.characterSkills.length) throw new Error('角色资料缺少技能等级，请检查资料查看权限');
        const combat = loadout && loadout.hasLoadout !== false ? loadout : profile;
        const wearableItemMap = {};
        for (const [slot, value] of Object.entries(combat.wearableItemMap || {})) {
            const item = typeof value === 'string' ? getItemByHash(value) : value;
            if (item?.itemHrid) wearableItemMap[slot] = {...item, itemLocationHrid: slot};
        }
        return {...profile, wearableItemMap,
            slottedTalismans: readGameSlottedTalismans(combat),
            combatConsumables: combat.combatConsumables || [],
            equippedAbilities: (combat.equippedAbilities ?? combat.equipmentAbilities ?? []).filter(a => a?.abilityHrid),
            abilityCombatTriggersMap: combat.abilityCombatTriggersMap || {},
            consumableCombatTriggersMap: combat.consumableCombatTriggersMap || {},
            characterHouseRoomMap: profile.characterHouseRoomMap || {},
            characterAchievements: profile.characterAchievements || [],
            guildBuffLevelMap: profile.guildBuffLevelMap || {}};
    }
    function formatAutoPartyClipboard(result) {
        // 模拟器整队格式同时保留 players 和从 1 开始编号的单人 JSON 字符串。
        const output = {...result};
        for (let i = 0; i < result.player_number; i++) {
            output[i + 1] = JSON.stringify(result.players[i]);
        }
        return output;
    }
    async function autoFetchPartyData(button) {
        if (autoPartyBusy) return;
        autoPartyBusy = true;
        button.disabled = true;
        try {
            const {props} = getAutoPartyContext();
            const signature = autoPartySignature(props);
            const owner = currentTabCharacter;
            if (!owner || !getCharacterSnapshot(owner)) throw new Error('请先刷新游戏，等待角色数据加载完成');
            const members = getAutoPartyRoster(props);
            const result = {player_number: members.length, players: {}, simulationTime: SCRIPT_SIMULATE_TIME};
            const profiles = [];
            for (let i = 0; i < members.length; i++) {
                const member = members[i];
                button.textContent = '获取资料 ' + (i + 1) + '/' + members.length + '…';
                const profile = await requestAutoPartyView(member, 'profile', signature);
                let loadout = null;
                // 没有选择队伍配装时，使用本次资料响应中的当前穿戴。
                if (member.loadoutId > 0) {
                    button.textContent = '获取配装 ' + (i + 1) + '/' + members.length + '…';
                    loadout = await requestAutoPartyView(member, 'loadout', signature);
                }
                const merged = makeAutoPartyProfile(profile, loadout);
                profiles.push({member, merged});
                result.players[i] = withSimulatorCharacterIdentity(constructPlayerExportObjFromProfile({profile: merged}), {id:member.id,name:member.name,source:'game'}, i);
            }
            if (autoPartySignature(getAutoPartyContext().props) !== signature) throw new Error('队伍成员或配装已变化，请重新获取');
            const target = combatTargetFromProfile(getCharacterSnapshot(owner));
            if (target) {
                result.zone = target.actionHrid;
                if (target.difficultyTier !== null) result.difficultyTier = target.difficultyTier;
            }
            await writeClipboard(JSON.stringify(formatAutoPartyClipboard(result)));
            for (const {member, merged} of profiles) {
                const record = saveSelfComparisonCache(props, member, merged);
                GM_setValue(member.name, JSON.stringify(record));
            }
            const withoutLoadout = members.filter(member => member.loadoutId <= 0).map(member => member.name);
            const completionMessage = '已获取 ' + members.length + ' 位成员的数据，队伍数据已复制到剪贴板';
            const reminder = withoutLoadout.length ? '提醒：' + withoutLoadout.join('、') + ' 未选择队伍配装，已使用当前穿戴。' : '';
            showLoadoutToast(completionMessage, 'success', withoutLoadout.length ? 8000 : 2500, reminder);
        } catch (error) {
            console.error('[MWI-Importer] 自动获取失败', error);
            alert('自动获取失败：' + error.message);
        } finally {
            autoPartyBusy = false;
            button.disabled = false;
            button.textContent = isZH ? '自动获取数据' : 'Auto-fetch data';
        }
    }
    function startAutoPartyButtonSync() {
        setInterval(() => {
            const bar = document.querySelector(AUTO_PARTY_PANEL)?.querySelector('[class*="Party_leftButtons__"]');
            if (!bar) return;
            const buttonStyle = 'margin-left:4px;padding:6px 12px;border:1px solid #6b91f7;border-radius:4px;background:#2f57c6;color:#ffffff;font-weight:600;cursor:pointer';
            let button = bar.querySelector('[data-mwi-auto-party]');
            if (!button) {
                button = document.createElement('button');
                button.type = 'button';
                button.dataset.mwiAutoParty = '';
                button.textContent = isZH ? '自动获取数据' : 'Auto-fetch data';
                button.style.cssText = buttonStyle;
                button.title = '依次查看全员资料和队伍所选配装，复制模拟器队伍 JSON';
                button.addEventListener('click', () => autoFetchPartyData(button));
                bar.appendChild(button);
            }
            button.disabled = autoPartyBusy;
            let compareButton = bar.querySelector('[data-mwi-compare-self]');
            if (!compareButton) {
                compareButton = document.createElement('button');
                compareButton.type = 'button';
                compareButton.dataset.mwiCompareSelf = '';
                compareButton.textContent = '单人数据对比';
                compareButton.style.cssText = buttonStyle;
                compareButton.addEventListener('click', () => compareSelfSimulatorData(compareButton));
                bar.appendChild(compareButton);
            }
            compareButton.disabled = autoPartyBusy;
            if (!bar.querySelector('[data-mwi-layu-simulator]')) {
                const simulatorButton = document.createElement('button');
                simulatorButton.type = 'button';
                simulatorButton.dataset.mwiLayuSimulator = '';
                simulatorButton.textContent = '柆雨模拟器';
                simulatorButton.style.cssText = buttonStyle;
                simulatorButton.title = '打开柆雨规划助手的战斗模拟器';
                simulatorButton.addEventListener('click', () => {
                    window.open('https://layu.love/#simulator', '_blank', 'noopener,noreferrer');
                });
                bar.appendChild(simulatorButton);
            }
        }, 800);
    }

    /*
     * 中文名称参考：https://shykai.github.io/MWICombatSimulatorTest/Test/js/i18n.js
     * 项目：https://github.com/shykai/MWICombatSimulatorTest
     * MIT License
     * 
     * Copyright (c) 2024 AmVoidGuy
     * 
     * Permission is hereby granted, free of charge, to any person obtaining a copy
     * of this software and associated documentation files (the "Software"), to deal
     * in the Software without restriction, including without limitation the rights
     * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
     * copies of the Software, and to permit persons to whom the Software is
     * furnished to do so, subject to the following conditions:
     * 
     * The above copyright notice and this permission notice shall be included in all
     * copies or substantial portions of the Software.
     * 
     * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
     * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
     * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
     * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
     * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
     * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
     * SOFTWARE.
     */
    const SELF_COMPARISON_ZH_NAMES = {
        "/items/coin": "金币",
        "/items/task_token": "任务代币",
        "/items/labyrinth_token": "迷宫代币",
        "/items/chimerical_token": "奇幻代币",
        "/items/sinister_token": "阴森代币",
        "/items/enchanted_token": "秘法代币",
        "/items/pirate_token": "海盗代币",
        "/items/guild_token": "公会代币",
        "/items/green_guild_credit": "绿色公会信用点",
        "/items/brown_guild_credit": "棕色公会信用点",
        "/items/white_guild_credit": "白色公会信用点",
        "/items/blue_guild_credit": "蓝色公会信用点",
        "/items/purple_guild_credit": "紫色公会信用点",
        "/items/red_guild_credit": "红色公会信用点",
        "/items/silver_guild_credit": "银色公会信用点",
        "/items/gold_guild_credit": "金色公会信用点",
        "/items/cowbell": "牛铃",
        "/items/bag_of_10_cowbells": "牛铃袋 (10个)",
        "/items/purples_gift": "小紫牛的礼物",
        "/items/small_meteorite_cache": "小陨石舱",
        "/items/medium_meteorite_cache": "中陨石舱",
        "/items/large_meteorite_cache": "大陨石舱",
        "/items/small_artisans_crate": "小工匠匣",
        "/items/medium_artisans_crate": "中工匠匣",
        "/items/large_artisans_crate": "大工匠匣",
        "/items/small_treasure_chest": "小宝箱",
        "/items/medium_treasure_chest": "中宝箱",
        "/items/large_treasure_chest": "大宝箱",
        "/items/chimerical_chest": "奇幻宝箱",
        "/items/chimerical_refinement_chest": "奇幻精炼宝箱",
        "/items/sinister_chest": "阴森宝箱",
        "/items/sinister_refinement_chest": "阴森精炼宝箱",
        "/items/enchanted_chest": "秘法宝箱",
        "/items/enchanted_refinement_chest": "秘法精炼宝箱",
        "/items/pirate_chest": "海盗宝箱",
        "/items/pirate_refinement_chest": "海盗精炼宝箱",
        "/items/purdoras_box_skilling": "紫多拉之盒（生活）",
        "/items/purdoras_box_combat": "紫多拉之盒（战斗）",
        "/items/labyrinth_refinement_chest": "迷宫精炼宝箱",
        "/items/seal_of_gathering": "采集卷轴",
        "/items/seal_of_gourmet": "美食卷轴",
        "/items/seal_of_processing": "加工卷轴",
        "/items/seal_of_efficiency": "效率卷轴",
        "/items/seal_of_action_speed": "行动速度卷轴",
        "/items/seal_of_combat_drop": "战斗掉落卷轴",
        "/items/seal_of_attack_speed": "攻击速度卷轴",
        "/items/seal_of_cast_speed": "施法速度卷轴",
        "/items/seal_of_damage": "伤害卷轴",
        "/items/seal_of_critical_rate": "暴击率卷轴",
        "/items/seal_of_wisdom": "经验卷轴",
        "/items/seal_of_rare_find": "稀有发现卷轴",
        "/items/blue_key_fragment": "蓝色钥匙碎片",
        "/items/green_key_fragment": "绿色钥匙碎片",
        "/items/purple_key_fragment": "紫色钥匙碎片",
        "/items/white_key_fragment": "白色钥匙碎片",
        "/items/orange_key_fragment": "橙色钥匙碎片",
        "/items/brown_key_fragment": "棕色钥匙碎片",
        "/items/stone_key_fragment": "石头钥匙碎片",
        "/items/dark_key_fragment": "黑暗钥匙碎片",
        "/items/burning_key_fragment": "燃烧钥匙碎片",
        "/items/chimerical_entry_key": "奇幻钥匙",
        "/items/chimerical_chest_key": "奇幻宝箱钥匙",
        "/items/sinister_entry_key": "阴森钥匙",
        "/items/sinister_chest_key": "阴森宝箱钥匙",
        "/items/enchanted_entry_key": "秘法钥匙",
        "/items/enchanted_chest_key": "秘法宝箱钥匙",
        "/items/pirate_entry_key": "海盗钥匙",
        "/items/pirate_chest_key": "海盗宝箱钥匙",
        "/items/donut": "甜甜圈",
        "/items/blueberry_donut": "蓝莓甜甜圈",
        "/items/blackberry_donut": "黑莓甜甜圈",
        "/items/strawberry_donut": "草莓甜甜圈",
        "/items/mooberry_donut": "哞莓甜甜圈",
        "/items/marsberry_donut": "火星莓甜甜圈",
        "/items/spaceberry_donut": "太空莓甜甜圈",
        "/items/cupcake": "纸杯蛋糕",
        "/items/blueberry_cake": "蓝莓蛋糕",
        "/items/blackberry_cake": "黑莓蛋糕",
        "/items/strawberry_cake": "草莓蛋糕",
        "/items/mooberry_cake": "哞莓蛋糕",
        "/items/marsberry_cake": "火星莓蛋糕",
        "/items/spaceberry_cake": "太空莓蛋糕",
        "/items/gummy": "软糖",
        "/items/apple_gummy": "苹果软糖",
        "/items/orange_gummy": "橙子软糖",
        "/items/plum_gummy": "李子软糖",
        "/items/peach_gummy": "桃子软糖",
        "/items/dragon_fruit_gummy": "火龙果软糖",
        "/items/star_fruit_gummy": "杨桃软糖",
        "/items/yogurt": "酸奶",
        "/items/apple_yogurt": "苹果酸奶",
        "/items/orange_yogurt": "橙子酸奶",
        "/items/plum_yogurt": "李子酸奶",
        "/items/peach_yogurt": "桃子酸奶",
        "/items/dragon_fruit_yogurt": "火龙果酸奶",
        "/items/star_fruit_yogurt": "杨桃酸奶",
        "/items/milking_tea": "挤奶茶",
        "/items/foraging_tea": "采摘茶",
        "/items/woodcutting_tea": "伐木茶",
        "/items/cooking_tea": "烹饪茶",
        "/items/brewing_tea": "冲泡茶",
        "/items/alchemy_tea": "炼金茶",
        "/items/enhancing_tea": "强化茶",
        "/items/cheesesmithing_tea": "奶酪锻造茶",
        "/items/crafting_tea": "制作茶",
        "/items/tailoring_tea": "缝纫茶",
        "/items/super_milking_tea": "超级挤奶茶",
        "/items/super_foraging_tea": "超级采摘茶",
        "/items/super_woodcutting_tea": "超级伐木茶",
        "/items/super_cooking_tea": "超级烹饪茶",
        "/items/super_brewing_tea": "超级冲泡茶",
        "/items/super_alchemy_tea": "超级炼金茶",
        "/items/super_enhancing_tea": "超级强化茶",
        "/items/super_cheesesmithing_tea": "超级奶酪锻造茶",
        "/items/super_crafting_tea": "超级制作茶",
        "/items/super_tailoring_tea": "超级缝纫茶",
        "/items/ultra_milking_tea": "究极挤奶茶",
        "/items/ultra_foraging_tea": "究极采摘茶",
        "/items/ultra_woodcutting_tea": "究极伐木茶",
        "/items/ultra_cooking_tea": "究极烹饪茶",
        "/items/ultra_brewing_tea": "究极冲泡茶",
        "/items/ultra_alchemy_tea": "究极炼金茶",
        "/items/ultra_enhancing_tea": "究极强化茶",
        "/items/ultra_cheesesmithing_tea": "究极奶酪锻造茶",
        "/items/ultra_crafting_tea": "究极制作茶",
        "/items/ultra_tailoring_tea": "究极缝纫茶",
        "/items/gathering_tea": "采集茶",
        "/items/gourmet_tea": "美食茶",
        "/items/wisdom_tea": "经验茶",
        "/items/processing_tea": "加工茶",
        "/items/efficiency_tea": "效率茶",
        "/items/artisan_tea": "工匠茶",
        "/items/catalytic_tea": "催化茶",
        "/items/blessed_tea": "福气茶",
        "/items/stamina_coffee": "耐力咖啡",
        "/items/intelligence_coffee": "智力咖啡",
        "/items/defense_coffee": "防御咖啡",
        "/items/attack_coffee": "攻击咖啡",
        "/items/melee_coffee": "近战咖啡",
        "/items/ranged_coffee": "远程咖啡",
        "/items/magic_coffee": "魔法咖啡",
        "/items/super_stamina_coffee": "超级耐力咖啡",
        "/items/super_intelligence_coffee": "超级智力咖啡",
        "/items/super_defense_coffee": "超级防御咖啡",
        "/items/super_attack_coffee": "超级攻击咖啡",
        "/items/super_melee_coffee": "超级近战咖啡",
        "/items/super_ranged_coffee": "超级远程咖啡",
        "/items/super_magic_coffee": "超级魔法咖啡",
        "/items/ultra_stamina_coffee": "究极耐力咖啡",
        "/items/ultra_intelligence_coffee": "究极智力咖啡",
        "/items/ultra_defense_coffee": "究极防御咖啡",
        "/items/ultra_attack_coffee": "究极攻击咖啡",
        "/items/ultra_melee_coffee": "究极近战咖啡",
        "/items/ultra_ranged_coffee": "究极远程咖啡",
        "/items/ultra_magic_coffee": "究极魔法咖啡",
        "/items/wisdom_coffee": "经验咖啡",
        "/items/lucky_coffee": "幸运咖啡",
        "/items/swiftness_coffee": "迅捷咖啡",
        "/items/channeling_coffee": "吟唱咖啡",
        "/items/critical_coffee": "暴击咖啡",
        "/items/poke": "破胆之刺",
        "/items/impale": "透骨之刺",
        "/items/puncture": "破甲之刺",
        "/items/penetrating_strike": "贯心之刺",
        "/items/scratch": "爪影斩",
        "/items/cleave": "分裂斩",
        "/items/maim": "血刃斩",
        "/items/crippling_slash": "致残斩",
        "/items/smack": "重碾",
        "/items/sweep": "重扫",
        "/items/stunning_blow": "重锤",
        "/items/fracturing_impact": "碎裂冲击",
        "/items/shield_bash": "盾击",
        "/items/quick_shot": "快速射击",
        "/items/aqua_arrow": "流水箭",
        "/items/flame_arrow": "烈焰箭",
        "/items/rain_of_arrows": "箭雨",
        "/items/silencing_shot": "沉默之箭",
        "/items/steady_shot": "稳定射击",
        "/items/pestilent_shot": "疫病射击",
        "/items/penetrating_shot": "贯穿射击",
        "/items/water_strike": "流水冲击",
        "/items/ice_spear": "冰枪术",
        "/items/frost_surge": "冰霜爆裂",
        "/items/mana_spring": "法力喷泉",
        "/items/entangle": "缠绕",
        "/items/toxic_pollen": "剧毒粉尘",
        "/items/natures_veil": "自然菌幕",
        "/items/life_drain": "生命吸取",
        "/items/fireball": "火球",
        "/items/flame_blast": "熔岩爆裂",
        "/items/firestorm": "火焰风暴",
        "/items/smoke_burst": "烟爆灭影",
        "/items/minor_heal": "初级自愈术",
        "/items/heal": "自愈术",
        "/items/quick_aid": "快速治疗术",
        "/items/rejuvenate": "群体治疗术",
        "/items/taunt": "嘲讽",
        "/items/provoke": "挑衅",
        "/items/toughness": "坚韧",
        "/items/elusiveness": "闪避",
        "/items/precision": "精确",
        "/items/berserk": "狂暴",
        "/items/elemental_affinity": "元素增幅",
        "/items/frenzy": "狂速",
        "/items/spike_shell": "尖刺防护",
        "/items/retribution": "惩戒",
        "/items/vampirism": "吸血",
        "/items/revive": "复活",
        "/items/insanity": "疯狂",
        "/items/invincible": "无敌",
        "/items/speed_aura": "速度光环",
        "/items/guardian_aura": "守护光环",
        "/items/fierce_aura": "物理光环",
        "/items/critical_aura": "暴击光环",
        "/items/mystic_aura": "元素光环",
        "/items/gobo_stabber": "哥布林长剑",
        "/items/gobo_slasher": "哥布林关刀",
        "/items/gobo_smasher": "哥布林狼牙棒",
        "/items/spiked_bulwark": "尖刺重盾",
        "/items/werewolf_slasher": "狼人关刀",
        "/items/griffin_bulwark": "狮鹫重盾",
        "/items/griffin_bulwark_refined": "狮鹫重盾 ★",
        "/items/gobo_shooter": "哥布林弹弓",
        "/items/vampiric_bow": "吸血弓",
        "/items/cursed_bow": "咒怨之弓",
        "/items/cursed_bow_refined": "咒怨之弓 ★",
        "/items/gobo_boomstick": "哥布林火棍",
        "/items/cheese_bulwark": "奶酪重盾",
        "/items/verdant_bulwark": "翠绿重盾",
        "/items/azure_bulwark": "蔚蓝重盾",
        "/items/burble_bulwark": "深紫重盾",
        "/items/crimson_bulwark": "绛红重盾",
        "/items/rainbow_bulwark": "彩虹重盾",
        "/items/holy_bulwark": "神圣重盾",
        "/items/wooden_bow": "木弓",
        "/items/birch_bow": "桦木弓",
        "/items/cedar_bow": "雪松弓",
        "/items/purpleheart_bow": "紫心弓",
        "/items/ginkgo_bow": "银杏弓",
        "/items/redwood_bow": "红杉弓",
        "/items/arcane_bow": "神秘弓",
        "/items/stalactite_spear": "石钟长枪",
        "/items/granite_bludgeon": "花岗岩大棒",
        "/items/furious_spear": "狂怒长枪",
        "/items/furious_spear_refined": "狂怒长枪 ★",
        "/items/regal_sword": "君王之剑",
        "/items/regal_sword_refined": "君王之剑 ★",
        "/items/chaotic_flail": "混沌连枷",
        "/items/chaotic_flail_refined": "混沌连枷 ★",
        "/items/soul_hunter_crossbow": "灵魂猎手弩",
        "/items/sundering_crossbow": "裂空之弩",
        "/items/sundering_crossbow_refined": "裂空之弩 ★",
        "/items/frost_staff": "冰霜法杖",
        "/items/infernal_battlestaff": "炼狱法杖",
        "/items/jackalope_staff": "鹿角兔之杖",
        "/items/rippling_trident": "涟漪三叉戟",
        "/items/rippling_trident_refined": "涟漪三叉戟 ★",
        "/items/blooming_trident": "绽放三叉戟",
        "/items/blooming_trident_refined": "绽放三叉戟 ★",
        "/items/blazing_trident": "炽焰三叉戟",
        "/items/blazing_trident_refined": "炽焰三叉戟 ★",
        "/items/cheese_sword": "奶酪剑",
        "/items/verdant_sword": "翠绿剑",
        "/items/azure_sword": "蔚蓝剑",
        "/items/burble_sword": "深紫剑",
        "/items/crimson_sword": "绛红剑",
        "/items/rainbow_sword": "彩虹剑",
        "/items/holy_sword": "神圣剑",
        "/items/cheese_spear": "奶酪长枪",
        "/items/verdant_spear": "翠绿长枪",
        "/items/azure_spear": "蔚蓝长枪",
        "/items/burble_spear": "深紫长枪",
        "/items/crimson_spear": "绛红长枪",
        "/items/rainbow_spear": "彩虹长枪",
        "/items/holy_spear": "神圣长枪",
        "/items/cheese_mace": "奶酪钉头锤",
        "/items/verdant_mace": "翠绿钉头锤",
        "/items/azure_mace": "蔚蓝钉头锤",
        "/items/burble_mace": "深紫钉头锤",
        "/items/crimson_mace": "绛红钉头锤",
        "/items/rainbow_mace": "彩虹钉头锤",
        "/items/holy_mace": "神圣钉头锤",
        "/items/wooden_crossbow": "木弩",
        "/items/birch_crossbow": "桦木弩",
        "/items/cedar_crossbow": "雪松弩",
        "/items/purpleheart_crossbow": "紫心弩",
        "/items/ginkgo_crossbow": "银杏弩",
        "/items/redwood_crossbow": "红杉弩",
        "/items/arcane_crossbow": "神秘弩",
        "/items/wooden_water_staff": "木制水法杖",
        "/items/birch_water_staff": "桦木水法杖",
        "/items/cedar_water_staff": "雪松水法杖",
        "/items/purpleheart_water_staff": "紫心水法杖",
        "/items/ginkgo_water_staff": "银杏水法杖",
        "/items/redwood_water_staff": "红杉水法杖",
        "/items/arcane_water_staff": "神秘水法杖",
        "/items/wooden_nature_staff": "木制自然法杖",
        "/items/birch_nature_staff": "桦木自然法杖",
        "/items/cedar_nature_staff": "雪松自然法杖",
        "/items/purpleheart_nature_staff": "紫心自然法杖",
        "/items/ginkgo_nature_staff": "银杏自然法杖",
        "/items/redwood_nature_staff": "红杉自然法杖",
        "/items/arcane_nature_staff": "神秘自然法杖",
        "/items/wooden_fire_staff": "木制火法杖",
        "/items/birch_fire_staff": "桦木火法杖",
        "/items/cedar_fire_staff": "雪松火法杖",
        "/items/purpleheart_fire_staff": "紫心火法杖",
        "/items/ginkgo_fire_staff": "银杏火法杖",
        "/items/redwood_fire_staff": "红杉火法杖",
        "/items/arcane_fire_staff": "神秘火法杖",
        "/items/eye_watch": "掌上监工",
        "/items/snake_fang_dirk": "蛇牙短剑",
        "/items/vision_shield": "视觉盾",
        "/items/gobo_defender": "哥布林防御者",
        "/items/vampire_fang_dirk": "吸血鬼短剑",
        "/items/knights_aegis": "骑士盾",
        "/items/knights_aegis_refined": "骑士盾 ★",
        "/items/treant_shield": "树人盾",
        "/items/manticore_shield": "蝎狮盾",
        "/items/tome_of_healing": "治疗之书",
        "/items/tome_of_the_elements": "元素之书",
        "/items/watchful_relic": "警戒遗物",
        "/items/bishops_codex": "主教法典",
        "/items/bishops_codex_refined": "主教法典 ★",
        "/items/cheese_buckler": "奶酪圆盾",
        "/items/verdant_buckler": "翠绿圆盾",
        "/items/azure_buckler": "蔚蓝圆盾",
        "/items/burble_buckler": "深紫圆盾",
        "/items/crimson_buckler": "绛红圆盾",
        "/items/rainbow_buckler": "彩虹圆盾",
        "/items/holy_buckler": "神圣圆盾",
        "/items/wooden_shield": "木盾",
        "/items/birch_shield": "桦木盾",
        "/items/cedar_shield": "雪松盾",
        "/items/purpleheart_shield": "紫心盾",
        "/items/ginkgo_shield": "银杏盾",
        "/items/redwood_shield": "红杉盾",
        "/items/arcane_shield": "神秘盾",
        "/items/gatherer_cape": "采集者披风",
        "/items/gatherer_cape_refined": "采集者披风 ★",
        "/items/artificer_cape": "工匠披风",
        "/items/artificer_cape_refined": "工匠披风 ★",
        "/items/culinary_cape": "厨师披风",
        "/items/culinary_cape_refined": "厨师披风 ★",
        "/items/chance_cape": "机缘披风",
        "/items/chance_cape_refined": "机缘披风 ★",
        "/items/sinister_cape": "阴森披风",
        "/items/sinister_cape_refined": "阴森披风 ★",
        "/items/chimerical_quiver": "奇幻箭袋",
        "/items/chimerical_quiver_refined": "奇幻箭袋 ★",
        "/items/enchanted_cloak": "秘法披风",
        "/items/enchanted_cloak_refined": "秘法披风 ★",
        "/items/red_culinary_hat": "红色厨师帽",
        "/items/snail_shell_helmet": "蜗牛壳头盔",
        "/items/vision_helmet": "视觉头盔",
        "/items/fluffy_red_hat": "蓬松红帽子",
        "/items/corsair_helmet": "掠夺者头盔",
        "/items/corsair_helmet_refined": "掠夺者头盔 ★",
        "/items/acrobatic_hood": "杂技师兜帽",
        "/items/acrobatic_hood_refined": "杂技师兜帽 ★",
        "/items/magicians_hat": "魔术师帽",
        "/items/magicians_hat_refined": "魔术师帽 ★",
        "/items/cheese_helmet": "奶酪头盔",
        "/items/verdant_helmet": "翠绿头盔",
        "/items/azure_helmet": "蔚蓝头盔",
        "/items/burble_helmet": "深紫头盔",
        "/items/crimson_helmet": "绛红头盔",
        "/items/rainbow_helmet": "彩虹头盔",
        "/items/holy_helmet": "神圣头盔",
        "/items/rough_hood": "粗糙兜帽",
        "/items/reptile_hood": "爬行动物兜帽",
        "/items/gobo_hood": "哥布林兜帽",
        "/items/beast_hood": "野兽兜帽",
        "/items/umbral_hood": "暗影兜帽",
        "/items/cotton_hat": "棉帽",
        "/items/linen_hat": "亚麻帽",
        "/items/bamboo_hat": "竹帽",
        "/items/silk_hat": "丝帽",
        "/items/radiant_hat": "光辉帽",
        "/items/dairyhands_top": "挤奶工上衣",
        "/items/foragers_top": "采摘者上衣",
        "/items/lumberjacks_top": "伐木工上衣",
        "/items/cheesemakers_top": "奶酪师上衣",
        "/items/crafters_top": "工匠上衣",
        "/items/tailors_top": "裁缝上衣",
        "/items/chefs_top": "厨师上衣",
        "/items/brewers_top": "饮品师上衣",
        "/items/alchemists_top": "炼金师上衣",
        "/items/enhancers_top": "强化师上衣",
        "/items/gator_vest": "鳄鱼马甲",
        "/items/turtle_shell_body": "龟壳胸甲",
        "/items/colossus_plate_body": "巨像胸甲",
        "/items/demonic_plate_body": "恶魔胸甲",
        "/items/anchorbound_plate_body": "锚定胸甲",
        "/items/anchorbound_plate_body_refined": "锚定胸甲 ★",
        "/items/maelstrom_plate_body": "怒涛胸甲",
        "/items/maelstrom_plate_body_refined": "怒涛胸甲 ★",
        "/items/marine_tunic": "海洋皮衣",
        "/items/revenant_tunic": "亡灵皮衣",
        "/items/griffin_tunic": "狮鹫皮衣",
        "/items/kraken_tunic": "克拉肯皮衣",
        "/items/kraken_tunic_refined": "克拉肯皮衣 ★",
        "/items/icy_robe_top": "冰霜袍服",
        "/items/flaming_robe_top": "烈焰袍服",
        "/items/luna_robe_top": "月神袍服",
        "/items/royal_water_robe_top": "皇家水系袍服",
        "/items/royal_water_robe_top_refined": "皇家水系袍服 ★",
        "/items/royal_nature_robe_top": "皇家自然系袍服",
        "/items/royal_nature_robe_top_refined": "皇家自然系袍服 ★",
        "/items/royal_fire_robe_top": "皇家火系袍服",
        "/items/royal_fire_robe_top_refined": "皇家火系袍服 ★",
        "/items/cheese_plate_body": "奶酪胸甲",
        "/items/verdant_plate_body": "翠绿胸甲",
        "/items/azure_plate_body": "蔚蓝胸甲",
        "/items/burble_plate_body": "深紫胸甲",
        "/items/crimson_plate_body": "绛红胸甲",
        "/items/rainbow_plate_body": "彩虹胸甲",
        "/items/holy_plate_body": "神圣胸甲",
        "/items/rough_tunic": "粗糙皮衣",
        "/items/reptile_tunic": "爬行动物皮衣",
        "/items/gobo_tunic": "哥布林皮衣",
        "/items/beast_tunic": "野兽皮衣",
        "/items/umbral_tunic": "暗影皮衣",
        "/items/cotton_robe_top": "棉袍服",
        "/items/linen_robe_top": "亚麻袍服",
        "/items/bamboo_robe_top": "竹袍服",
        "/items/silk_robe_top": "丝绸袍服",
        "/items/radiant_robe_top": "光辉袍服",
        "/items/dairyhands_bottoms": "挤奶工下装",
        "/items/foragers_bottoms": "采摘者下装",
        "/items/lumberjacks_bottoms": "伐木工下装",
        "/items/cheesemakers_bottoms": "奶酪师下装",
        "/items/crafters_bottoms": "工匠下装",
        "/items/tailors_bottoms": "裁缝下装",
        "/items/chefs_bottoms": "厨师下装",
        "/items/brewers_bottoms": "饮品师下装",
        "/items/alchemists_bottoms": "炼金师下装",
        "/items/enhancers_bottoms": "强化师下装",
        "/items/turtle_shell_legs": "龟壳腿甲",
        "/items/colossus_plate_legs": "巨像腿甲",
        "/items/demonic_plate_legs": "恶魔腿甲",
        "/items/anchorbound_plate_legs": "锚定腿甲",
        "/items/anchorbound_plate_legs_refined": "锚定腿甲 ★",
        "/items/maelstrom_plate_legs": "怒涛腿甲",
        "/items/maelstrom_plate_legs_refined": "怒涛腿甲 ★",
        "/items/marine_chaps": "航海皮裤",
        "/items/revenant_chaps": "亡灵皮裤",
        "/items/griffin_chaps": "狮鹫皮裤",
        "/items/kraken_chaps": "克拉肯皮裤",
        "/items/kraken_chaps_refined": "克拉肯皮裤 ★",
        "/items/icy_robe_bottoms": "冰霜袍裙",
        "/items/flaming_robe_bottoms": "烈焰袍裙",
        "/items/luna_robe_bottoms": "月神袍裙",
        "/items/royal_water_robe_bottoms": "皇家水系袍裙",
        "/items/royal_water_robe_bottoms_refined": "皇家水系袍裙 ★",
        "/items/royal_nature_robe_bottoms": "皇家自然系袍裙",
        "/items/royal_nature_robe_bottoms_refined": "皇家自然系袍裙 ★",
        "/items/royal_fire_robe_bottoms": "皇家火系袍裙",
        "/items/royal_fire_robe_bottoms_refined": "皇家火系袍裙 ★",
        "/items/cheese_plate_legs": "奶酪腿甲",
        "/items/verdant_plate_legs": "翠绿腿甲",
        "/items/azure_plate_legs": "蔚蓝腿甲",
        "/items/burble_plate_legs": "深紫腿甲",
        "/items/crimson_plate_legs": "绛红腿甲",
        "/items/rainbow_plate_legs": "彩虹腿甲",
        "/items/holy_plate_legs": "神圣腿甲",
        "/items/rough_chaps": "粗糙皮裤",
        "/items/reptile_chaps": "爬行动物皮裤",
        "/items/gobo_chaps": "哥布林皮裤",
        "/items/beast_chaps": "野兽皮裤",
        "/items/umbral_chaps": "暗影皮裤",
        "/items/cotton_robe_bottoms": "棉袍裙",
        "/items/linen_robe_bottoms": "亚麻袍裙",
        "/items/bamboo_robe_bottoms": "竹袍裙",
        "/items/silk_robe_bottoms": "丝绸袍裙",
        "/items/radiant_robe_bottoms": "光辉袍裙",
        "/items/enchanted_gloves": "附魔手套",
        "/items/pincer_gloves": "蟹钳手套",
        "/items/panda_gloves": "熊猫手套",
        "/items/magnetic_gloves": "磁力手套",
        "/items/dodocamel_gauntlets": "渡渡驼护手",
        "/items/dodocamel_gauntlets_refined": "渡渡驼护手 ★",
        "/items/sighted_bracers": "瞄准护腕",
        "/items/marksman_bracers": "神射护腕",
        "/items/marksman_bracers_refined": "神射护腕 ★",
        "/items/chrono_gloves": "时空手套",
        "/items/cheese_gauntlets": "奶酪护手",
        "/items/verdant_gauntlets": "翠绿护手",
        "/items/azure_gauntlets": "蔚蓝护手",
        "/items/burble_gauntlets": "深紫护手",
        "/items/crimson_gauntlets": "绛红护手",
        "/items/rainbow_gauntlets": "彩虹护手",
        "/items/holy_gauntlets": "神圣护手",
        "/items/rough_bracers": "粗糙护腕",
        "/items/reptile_bracers": "爬行动物护腕",
        "/items/gobo_bracers": "哥布林护腕",
        "/items/beast_bracers": "野兽护腕",
        "/items/umbral_bracers": "暗影护腕",
        "/items/cotton_gloves": "棉手套",
        "/items/linen_gloves": "亚麻手套",
        "/items/bamboo_gloves": "竹手套",
        "/items/silk_gloves": "丝手套",
        "/items/radiant_gloves": "光辉手套",
        "/items/collectors_boots": "收藏家靴",
        "/items/shoebill_shoes": "鲸头鹳鞋",
        "/items/black_bear_shoes": "黑熊鞋",
        "/items/grizzly_bear_shoes": "棕熊鞋",
        "/items/polar_bear_shoes": "北极熊鞋",
        "/items/pathbreaker_boots": "开路者靴",
        "/items/pathbreaker_boots_refined": "开路者靴 ★",
        "/items/centaur_boots": "半人马靴",
        "/items/pathfinder_boots": "探路者靴",
        "/items/pathfinder_boots_refined": "探路者靴 ★",
        "/items/sorcerer_boots": "巫师靴",
        "/items/pathseeker_boots": "寻路者靴",
        "/items/pathseeker_boots_refined": "寻路者靴 ★",
        "/items/cheese_boots": "奶酪靴",
        "/items/verdant_boots": "翠绿靴",
        "/items/azure_boots": "蔚蓝靴",
        "/items/burble_boots": "深紫靴",
        "/items/crimson_boots": "绛红靴",
        "/items/rainbow_boots": "彩虹靴",
        "/items/holy_boots": "神圣靴",
        "/items/rough_boots": "粗糙靴",
        "/items/reptile_boots": "爬行动物靴",
        "/items/gobo_boots": "哥布林靴",
        "/items/beast_boots": "野兽靴",
        "/items/umbral_boots": "暗影靴",
        "/items/cotton_boots": "棉靴",
        "/items/linen_boots": "亚麻靴",
        "/items/bamboo_boots": "竹靴",
        "/items/silk_boots": "丝靴",
        "/items/radiant_boots": "光辉靴",
        "/items/small_pouch": "小袋子",
        "/items/medium_pouch": "中袋子",
        "/items/large_pouch": "大袋子",
        "/items/giant_pouch": "巨大袋子",
        "/items/gluttonous_pouch": "贪食之袋",
        "/items/guzzling_pouch": "暴饮之囊",
        "/items/necklace_of_efficiency": "效率项链",
        "/items/fighter_necklace": "战士项链",
        "/items/ranger_necklace": "射手项链",
        "/items/wizard_necklace": "巫师项链",
        "/items/necklace_of_wisdom": "经验项链",
        "/items/necklace_of_speed": "速度项链",
        "/items/philosophers_necklace": "贤者项链",
        "/items/earrings_of_gathering": "采集耳环",
        "/items/earrings_of_essence_find": "精华发现耳环",
        "/items/earrings_of_armor": "护甲耳环",
        "/items/earrings_of_regeneration": "恢复耳环",
        "/items/earrings_of_resistance": "抗性耳环",
        "/items/earrings_of_rare_find": "稀有发现耳环",
        "/items/earrings_of_critical_strike": "暴击耳环",
        "/items/philosophers_earrings": "贤者耳环",
        "/items/ring_of_gathering": "采集戒指",
        "/items/ring_of_essence_find": "精华发现戒指",
        "/items/ring_of_armor": "护甲戒指",
        "/items/ring_of_regeneration": "恢复戒指",
        "/items/ring_of_resistance": "抗性戒指",
        "/items/ring_of_rare_find": "稀有发现戒指",
        "/items/ring_of_critical_strike": "暴击戒指",
        "/items/philosophers_ring": "贤者戒指",
        "/items/trainee_milking_charm": "实习挤奶护符",
        "/items/basic_milking_charm": "基础挤奶护符",
        "/items/advanced_milking_charm": "高级挤奶护符",
        "/items/expert_milking_charm": "专家挤奶护符",
        "/items/master_milking_charm": "大师挤奶护符",
        "/items/grandmaster_milking_charm": "宗师挤奶护符",
        "/items/trainee_foraging_charm": "实习采摘护符",
        "/items/basic_foraging_charm": "基础采摘护符",
        "/items/advanced_foraging_charm": "高级采摘护符",
        "/items/expert_foraging_charm": "专家采摘护符",
        "/items/master_foraging_charm": "大师采摘护符",
        "/items/grandmaster_foraging_charm": "宗师采摘护符",
        "/items/trainee_woodcutting_charm": "实习伐木护符",
        "/items/basic_woodcutting_charm": "基础伐木护符",
        "/items/advanced_woodcutting_charm": "高级伐木护符",
        "/items/expert_woodcutting_charm": "专家伐木护符",
        "/items/master_woodcutting_charm": "大师伐木护符",
        "/items/grandmaster_woodcutting_charm": "宗师伐木护符",
        "/items/trainee_cheesesmithing_charm": "实习奶酪锻造护符",
        "/items/basic_cheesesmithing_charm": "基础奶酪锻造护符",
        "/items/advanced_cheesesmithing_charm": "高级奶酪锻造护符",
        "/items/expert_cheesesmithing_charm": "专家奶酪锻造护符",
        "/items/master_cheesesmithing_charm": "大师奶酪锻造护符",
        "/items/grandmaster_cheesesmithing_charm": "宗师奶酪锻造护符",
        "/items/trainee_crafting_charm": "实习制作护符",
        "/items/basic_crafting_charm": "基础制作护符",
        "/items/advanced_crafting_charm": "高级制作护符",
        "/items/expert_crafting_charm": "专家制作护符",
        "/items/master_crafting_charm": "大师制作护符",
        "/items/grandmaster_crafting_charm": "宗师制作护符",
        "/items/trainee_tailoring_charm": "实习缝纫护符",
        "/items/basic_tailoring_charm": "基础缝纫护符",
        "/items/advanced_tailoring_charm": "高级缝纫护符",
        "/items/expert_tailoring_charm": "专家缝纫护符",
        "/items/master_tailoring_charm": "大师缝纫护符",
        "/items/grandmaster_tailoring_charm": "宗师缝纫护符",
        "/items/trainee_cooking_charm": "实习烹饪护符",
        "/items/basic_cooking_charm": "基础烹饪护符",
        "/items/advanced_cooking_charm": "高级烹饪护符",
        "/items/expert_cooking_charm": "专家烹饪护符",
        "/items/master_cooking_charm": "大师烹饪护符",
        "/items/grandmaster_cooking_charm": "宗师烹饪护符",
        "/items/trainee_brewing_charm": "实习冲泡护符",
        "/items/basic_brewing_charm": "基础冲泡护符",
        "/items/advanced_brewing_charm": "高级冲泡护符",
        "/items/expert_brewing_charm": "专家冲泡护符",
        "/items/master_brewing_charm": "大师冲泡护符",
        "/items/grandmaster_brewing_charm": "宗师冲泡护符",
        "/items/trainee_alchemy_charm": "实习炼金护符",
        "/items/basic_alchemy_charm": "基础炼金护符",
        "/items/advanced_alchemy_charm": "高级炼金护符",
        "/items/expert_alchemy_charm": "专家炼金护符",
        "/items/master_alchemy_charm": "大师炼金护符",
        "/items/grandmaster_alchemy_charm": "宗师炼金护符",
        "/items/trainee_enhancing_charm": "实习强化护符",
        "/items/basic_enhancing_charm": "基础强化护符",
        "/items/advanced_enhancing_charm": "高级强化护符",
        "/items/expert_enhancing_charm": "专家强化护符",
        "/items/master_enhancing_charm": "大师强化护符",
        "/items/grandmaster_enhancing_charm": "宗师强化护符",
        "/items/trainee_stamina_charm": "实习耐力护符",
        "/items/basic_stamina_charm": "基础耐力护符",
        "/items/advanced_stamina_charm": "高级耐力护符",
        "/items/expert_stamina_charm": "专家耐力护符",
        "/items/master_stamina_charm": "大师耐力护符",
        "/items/grandmaster_stamina_charm": "宗师耐力护符",
        "/items/trainee_intelligence_charm": "实习智力护符",
        "/items/basic_intelligence_charm": "基础智力护符",
        "/items/advanced_intelligence_charm": "高级智力护符",
        "/items/expert_intelligence_charm": "专家智力护符",
        "/items/master_intelligence_charm": "大师智力护符",
        "/items/grandmaster_intelligence_charm": "宗师智力护符",
        "/items/trainee_attack_charm": "实习攻击护符",
        "/items/basic_attack_charm": "基础攻击护符",
        "/items/advanced_attack_charm": "高级攻击护符",
        "/items/expert_attack_charm": "专家攻击护符",
        "/items/master_attack_charm": "大师攻击护符",
        "/items/grandmaster_attack_charm": "宗师攻击护符",
        "/items/trainee_defense_charm": "实习防御护符",
        "/items/basic_defense_charm": "基础防御护符",
        "/items/advanced_defense_charm": "高级防御护符",
        "/items/expert_defense_charm": "专家防御护符",
        "/items/master_defense_charm": "大师防御护符",
        "/items/grandmaster_defense_charm": "宗师防御护符",
        "/items/trainee_melee_charm": "实习近战护符",
        "/items/basic_melee_charm": "基础近战护符",
        "/items/advanced_melee_charm": "高级近战护符",
        "/items/expert_melee_charm": "专家近战护符",
        "/items/master_melee_charm": "大师近战护符",
        "/items/grandmaster_melee_charm": "宗师近战护符",
        "/items/trainee_ranged_charm": "实习远程护符",
        "/items/basic_ranged_charm": "基础远程护符",
        "/items/advanced_ranged_charm": "高级远程护符",
        "/items/expert_ranged_charm": "专家远程护符",
        "/items/master_ranged_charm": "大师远程护符",
        "/items/grandmaster_ranged_charm": "宗师远程护符",
        "/items/trainee_magic_charm": "实习魔法护符",
        "/items/basic_magic_charm": "基础魔法护符",
        "/items/advanced_magic_charm": "高级魔法护符",
        "/items/expert_magic_charm": "专家魔法护符",
        "/items/master_magic_charm": "大师魔法护符",
        "/items/grandmaster_magic_charm": "宗师魔法护符",
        "/items/basic_task_badge": "基础任务徽章",
        "/items/advanced_task_badge": "高级任务徽章",
        "/items/expert_task_badge": "专家任务徽章",
        "/items/celestial_brush": "星空刷子",
        "/items/cheese_brush": "奶酪刷子",
        "/items/verdant_brush": "翠绿刷子",
        "/items/azure_brush": "蔚蓝刷子",
        "/items/burble_brush": "深紫刷子",
        "/items/crimson_brush": "绛红刷子",
        "/items/rainbow_brush": "彩虹刷子",
        "/items/holy_brush": "神圣刷子",
        "/items/celestial_shears": "星空剪刀",
        "/items/cheese_shears": "奶酪剪刀",
        "/items/verdant_shears": "翠绿剪刀",
        "/items/azure_shears": "蔚蓝剪刀",
        "/items/burble_shears": "深紫剪刀",
        "/items/crimson_shears": "绛红剪刀",
        "/items/rainbow_shears": "彩虹剪刀",
        "/items/holy_shears": "神圣剪刀",
        "/items/celestial_hatchet": "星空斧头",
        "/items/cheese_hatchet": "奶酪斧头",
        "/items/verdant_hatchet": "翠绿斧头",
        "/items/azure_hatchet": "蔚蓝斧头",
        "/items/burble_hatchet": "深紫斧头",
        "/items/crimson_hatchet": "绛红斧头",
        "/items/rainbow_hatchet": "彩虹斧头",
        "/items/holy_hatchet": "神圣斧头",
        "/items/celestial_hammer": "星空锤子",
        "/items/cheese_hammer": "奶酪锤子",
        "/items/verdant_hammer": "翠绿锤子",
        "/items/azure_hammer": "蔚蓝锤子",
        "/items/burble_hammer": "深紫锤子",
        "/items/crimson_hammer": "绛红锤子",
        "/items/rainbow_hammer": "彩虹锤子",
        "/items/holy_hammer": "神圣锤子",
        "/items/celestial_chisel": "星空凿子",
        "/items/cheese_chisel": "奶酪凿子",
        "/items/verdant_chisel": "翠绿凿子",
        "/items/azure_chisel": "蔚蓝凿子",
        "/items/burble_chisel": "深紫凿子",
        "/items/crimson_chisel": "绛红凿子",
        "/items/rainbow_chisel": "彩虹凿子",
        "/items/holy_chisel": "神圣凿子",
        "/items/celestial_needle": "星空针",
        "/items/cheese_needle": "奶酪针",
        "/items/verdant_needle": "翠绿针",
        "/items/azure_needle": "蔚蓝针",
        "/items/burble_needle": "深紫针",
        "/items/crimson_needle": "绛红针",
        "/items/rainbow_needle": "彩虹针",
        "/items/holy_needle": "神圣针",
        "/items/celestial_spatula": "星空锅铲",
        "/items/cheese_spatula": "奶酪锅铲",
        "/items/verdant_spatula": "翠绿锅铲",
        "/items/azure_spatula": "蔚蓝锅铲",
        "/items/burble_spatula": "深紫锅铲",
        "/items/crimson_spatula": "绛红锅铲",
        "/items/rainbow_spatula": "彩虹锅铲",
        "/items/holy_spatula": "神圣锅铲",
        "/items/celestial_pot": "星空壶",
        "/items/cheese_pot": "奶酪壶",
        "/items/verdant_pot": "翠绿壶",
        "/items/azure_pot": "蔚蓝壶",
        "/items/burble_pot": "深紫壶",
        "/items/crimson_pot": "绛红壶",
        "/items/rainbow_pot": "彩虹壶",
        "/items/holy_pot": "神圣壶",
        "/items/celestial_alembic": "星空蒸馏器",
        "/items/cheese_alembic": "奶酪蒸馏器",
        "/items/verdant_alembic": "翠绿蒸馏器",
        "/items/azure_alembic": "蔚蓝蒸馏器",
        "/items/burble_alembic": "深紫蒸馏器",
        "/items/crimson_alembic": "绛红蒸馏器",
        "/items/rainbow_alembic": "彩虹蒸馏器",
        "/items/holy_alembic": "神圣蒸馏器",
        "/items/celestial_enhancer": "星空强化器",
        "/items/cheese_enhancer": "奶酪强化器",
        "/items/verdant_enhancer": "翠绿强化器",
        "/items/azure_enhancer": "蔚蓝强化器",
        "/items/burble_enhancer": "深紫强化器",
        "/items/crimson_enhancer": "绛红强化器",
        "/items/rainbow_enhancer": "彩虹强化器",
        "/items/holy_enhancer": "神圣强化器",
        "/items/milk": "牛奶",
        "/items/verdant_milk": "翠绿牛奶",
        "/items/azure_milk": "蔚蓝牛奶",
        "/items/burble_milk": "深紫牛奶",
        "/items/crimson_milk": "绛红牛奶",
        "/items/rainbow_milk": "彩虹牛奶",
        "/items/holy_milk": "神圣牛奶",
        "/items/cheese": "奶酪",
        "/items/verdant_cheese": "翠绿奶酪",
        "/items/azure_cheese": "蔚蓝奶酪",
        "/items/burble_cheese": "深紫奶酪",
        "/items/crimson_cheese": "绛红奶酪",
        "/items/rainbow_cheese": "彩虹奶酪",
        "/items/holy_cheese": "神圣奶酪",
        "/items/log": "原木",
        "/items/birch_log": "白桦原木",
        "/items/cedar_log": "雪松原木",
        "/items/purpleheart_log": "紫心原木",
        "/items/ginkgo_log": "银杏原木",
        "/items/redwood_log": "红杉原木",
        "/items/arcane_log": "神秘原木",
        "/items/lumber": "木板",
        "/items/birch_lumber": "白桦木板",
        "/items/cedar_lumber": "雪松木板",
        "/items/purpleheart_lumber": "紫心木板",
        "/items/ginkgo_lumber": "银杏木板",
        "/items/redwood_lumber": "红杉木板",
        "/items/arcane_lumber": "神秘木板",
        "/items/rough_hide": "粗糙兽皮",
        "/items/reptile_hide": "爬行动物皮",
        "/items/gobo_hide": "哥布林皮",
        "/items/beast_hide": "野兽皮",
        "/items/umbral_hide": "暗影皮",
        "/items/rough_leather": "粗糙皮革",
        "/items/reptile_leather": "爬行动物皮革",
        "/items/gobo_leather": "哥布林皮革",
        "/items/beast_leather": "野兽皮革",
        "/items/umbral_leather": "暗影皮革",
        "/items/cotton": "棉花",
        "/items/flax": "亚麻",
        "/items/bamboo_branch": "竹子",
        "/items/cocoon": "蚕茧",
        "/items/radiant_fiber": "光辉纤维",
        "/items/cotton_fabric": "棉花布料",
        "/items/linen_fabric": "亚麻布料",
        "/items/bamboo_fabric": "竹子布料",
        "/items/silk_fabric": "丝绸",
        "/items/radiant_fabric": "光辉布料",
        "/items/egg": "鸡蛋",
        "/items/wheat": "小麦",
        "/items/sugar": "糖",
        "/items/blueberry": "蓝莓",
        "/items/blackberry": "黑莓",
        "/items/strawberry": "草莓",
        "/items/mooberry": "哞莓",
        "/items/marsberry": "火星莓",
        "/items/spaceberry": "太空莓",
        "/items/apple": "苹果",
        "/items/orange": "橙子",
        "/items/plum": "李子",
        "/items/peach": "桃子",
        "/items/dragon_fruit": "火龙果",
        "/items/star_fruit": "杨桃",
        "/items/arabica_coffee_bean": "低级咖啡豆",
        "/items/robusta_coffee_bean": "中级咖啡豆",
        "/items/liberica_coffee_bean": "高级咖啡豆",
        "/items/excelsa_coffee_bean": "特级咖啡豆",
        "/items/fieriosa_coffee_bean": "火山咖啡豆",
        "/items/spacia_coffee_bean": "太空咖啡豆",
        "/items/green_tea_leaf": "绿茶叶",
        "/items/black_tea_leaf": "黑茶叶",
        "/items/burble_tea_leaf": "紫茶叶",
        "/items/moolong_tea_leaf": "哞龙茶叶",
        "/items/red_tea_leaf": "红茶叶",
        "/items/emp_tea_leaf": "虚空茶叶",
        "/items/catalyst_of_coinification": "点金催化剂",
        "/items/catalyst_of_decomposition": "分解催化剂",
        "/items/catalyst_of_transmutation": "转化催化剂",
        "/items/prime_catalyst": "至高催化剂",
        "/items/snake_fang": "蛇牙",
        "/items/shoebill_feather": "鲸头鹳羽毛",
        "/items/snail_shell": "蜗牛壳",
        "/items/crab_pincer": "蟹钳",
        "/items/turtle_shell": "乌龟壳",
        "/items/marine_scale": "海洋鳞片",
        "/items/treant_bark": "树皮",
        "/items/centaur_hoof": "半人马蹄",
        "/items/luna_wing": "月神翼",
        "/items/gobo_rag": "哥布林抹布",
        "/items/goggles": "护目镜",
        "/items/magnifying_glass": "放大镜",
        "/items/eye_of_the_watcher": "观察者之眼",
        "/items/icy_cloth": "冰霜织物",
        "/items/flaming_cloth": "烈焰织物",
        "/items/sorcerers_sole": "魔法师鞋底",
        "/items/chrono_sphere": "时空球",
        "/items/frost_sphere": "冰霜球",
        "/items/panda_fluff": "熊猫绒",
        "/items/black_bear_fluff": "黑熊绒",
        "/items/grizzly_bear_fluff": "棕熊绒",
        "/items/polar_bear_fluff": "北极熊绒",
        "/items/red_panda_fluff": "小熊猫绒",
        "/items/magnet": "磁铁",
        "/items/stalactite_shard": "钟乳石碎片",
        "/items/living_granite": "花岗岩",
        "/items/colossus_core": "巨像核心",
        "/items/vampire_fang": "吸血鬼之牙",
        "/items/werewolf_claw": "狼人之爪",
        "/items/revenant_anima": "亡者之魂",
        "/items/soul_fragment": "灵魂碎片",
        "/items/infernal_ember": "地狱余烬",
        "/items/demonic_core": "恶魔核心",
        "/items/griffin_leather": "狮鹫之皮",
        "/items/manticore_sting": "蝎狮之刺",
        "/items/jackalope_antler": "鹿角兔之角",
        "/items/dodocamel_plume": "渡渡驼之翎",
        "/items/griffin_talon": "狮鹫之爪",
        "/items/chimerical_refinement_shard": "奇幻精炼碎片",
        "/items/acrobats_ribbon": "杂技师彩带",
        "/items/magicians_cloth": "魔术师织物",
        "/items/chaotic_chain": "混沌锁链",
        "/items/cursed_ball": "诅咒之球",
        "/items/sinister_refinement_shard": "阴森精炼碎片",
        "/items/royal_cloth": "皇家织物",
        "/items/knights_ingot": "骑士之锭",
        "/items/bishops_scroll": "主教卷轴",
        "/items/regal_jewel": "君王宝石",
        "/items/sundering_jewel": "裂空宝石",
        "/items/enchanted_refinement_shard": "秘法精炼碎片",
        "/items/marksman_brooch": "神射胸针",
        "/items/corsair_crest": "掠夺者徽章",
        "/items/damaged_anchor": "破损船锚",
        "/items/maelstrom_plating": "怒涛甲片",
        "/items/kraken_leather": "克拉肯皮革",
        "/items/kraken_fang": "克拉肯之牙",
        "/items/pirate_refinement_shard": "海盗精炼碎片",
        "/items/pathbreaker_lodestone": "开路者磁石",
        "/items/pathfinder_lodestone": "探路者磁石",
        "/items/pathseeker_lodestone": "寻路者磁石",
        "/items/labyrinth_refinement_shard": "迷宫精炼碎片",
        "/items/butter_of_proficiency": "精通之油",
        "/items/thread_of_expertise": "专精之线",
        "/items/branch_of_insight": "洞察之枝",
        "/items/gluttonous_energy": "贪食能量",
        "/items/guzzling_energy": "暴饮能量",
        "/items/milking_essence": "挤奶精华",
        "/items/foraging_essence": "采摘精华",
        "/items/woodcutting_essence": "伐木精华",
        "/items/cheesesmithing_essence": "奶酪锻造精华",
        "/items/crafting_essence": "制作精华",
        "/items/tailoring_essence": "缝纫精华",
        "/items/cooking_essence": "烹饪精华",
        "/items/brewing_essence": "冲泡精华",
        "/items/alchemy_essence": "炼金精华",
        "/items/enhancing_essence": "强化精华",
        "/items/swamp_essence": "沼泽精华",
        "/items/aqua_essence": "海洋精华",
        "/items/jungle_essence": "丛林精华",
        "/items/gobo_essence": "哥布林精华",
        "/items/eyessence": "眼精华",
        "/items/sorcerer_essence": "法师精华",
        "/items/bear_essence": "熊熊精华",
        "/items/golem_essence": "魔像精华",
        "/items/twilight_essence": "暮光精华",
        "/items/abyssal_essence": "地狱精华",
        "/items/chimerical_essence": "奇幻精华",
        "/items/sinister_essence": "阴森精华",
        "/items/enchanted_essence": "秘法精华",
        "/items/pirate_essence": "海盗精华",
        "/items/labyrinth_essence": "迷宫精华",
        "/items/task_crystal": "任务水晶",
        "/items/star_fragment": "星光碎片",
        "/items/pearl": "珍珠",
        "/items/amber": "琥珀",
        "/items/garnet": "石榴石",
        "/items/jade": "翡翠",
        "/items/amethyst": "紫水晶",
        "/items/moonstone": "月亮石",
        "/items/sunstone": "太阳石",
        "/items/philosophers_stone": "贤者之石",
        "/items/crushed_pearl": "珍珠碎片",
        "/items/crushed_amber": "琥珀碎片",
        "/items/crushed_garnet": "石榴石碎片",
        "/items/crushed_jade": "翡翠碎片",
        "/items/crushed_amethyst": "紫水晶碎片",
        "/items/crushed_moonstone": "月亮石碎片",
        "/items/crushed_sunstone": "太阳石碎片",
        "/items/crushed_philosophers_stone": "贤者之石碎片",
        "/items/shard_of_protection": "保护碎片",
        "/items/mirror_of_protection": "保护之镜",
        "/items/philosophers_mirror": "贤者之镜",
        "/items/basic_torch": "基础火把",
        "/items/advanced_torch": "进阶火把",
        "/items/expert_torch": "专家火把",
        "/items/basic_shroud": "基础斗篷",
        "/items/advanced_shroud": "进阶斗篷",
        "/items/expert_shroud": "专家斗篷",
        "/items/basic_beacon": "基础探照灯",
        "/items/advanced_beacon": "进阶探照灯",
        "/items/expert_beacon": "专家探照灯",
        "/items/basic_food_crate": "基础食物箱",
        "/items/advanced_food_crate": "进阶食物箱",
        "/items/expert_food_crate": "专家食物箱",
        "/items/basic_tea_crate": "基础茶叶箱",
        "/items/advanced_tea_crate": "进阶茶叶箱",
        "/items/expert_tea_crate": "专家茶叶箱",
        "/items/basic_coffee_crate": "基础咖啡箱",
        "/items/advanced_coffee_crate": "进阶咖啡箱",
        "/items/expert_coffee_crate": "专家咖啡箱",
        "/abilities/poke": "破胆之刺",
        "/abilities/impale": "透骨之刺",
        "/abilities/puncture": "破甲之刺",
        "/abilities/penetrating_strike": "贯心之刺",
        "/abilities/scratch": "爪影斩",
        "/abilities/cleave": "分裂斩",
        "/abilities/maim": "血刃斩",
        "/abilities/crippling_slash": "致残斩",
        "/abilities/smack": "重碾",
        "/abilities/sweep": "重扫",
        "/abilities/stunning_blow": "重锤",
        "/abilities/fracturing_impact": "碎裂冲击",
        "/abilities/shield_bash": "盾击",
        "/abilities/quick_shot": "快速射击",
        "/abilities/aqua_arrow": "流水箭",
        "/abilities/flame_arrow": "烈焰箭",
        "/abilities/rain_of_arrows": "箭雨",
        "/abilities/silencing_shot": "沉默之箭",
        "/abilities/steady_shot": "稳定射击",
        "/abilities/pestilent_shot": "疫病射击",
        "/abilities/penetrating_shot": "贯穿射击",
        "/abilities/water_strike": "流水冲击",
        "/abilities/ice_spear": "冰枪术",
        "/abilities/frost_surge": "冰霜爆裂",
        "/abilities/mana_spring": "法力喷泉",
        "/abilities/entangle": "缠绕",
        "/abilities/toxic_pollen": "剧毒粉尘",
        "/abilities/natures_veil": "自然菌幕",
        "/abilities/life_drain": "生命吸取",
        "/abilities/fireball": "火球",
        "/abilities/flame_blast": "熔岩爆裂",
        "/abilities/firestorm": "火焰风暴",
        "/abilities/smoke_burst": "烟爆灭影",
        "/abilities/minor_heal": "初级自愈术",
        "/abilities/heal": "自愈术",
        "/abilities/quick_aid": "快速治疗术",
        "/abilities/rejuvenate": "群体治疗术",
        "/abilities/taunt": "嘲讽",
        "/abilities/provoke": "挑衅",
        "/abilities/toughness": "坚韧",
        "/abilities/elusiveness": "闪避",
        "/abilities/precision": "精确",
        "/abilities/berserk": "狂暴",
        "/abilities/frenzy": "狂速",
        "/abilities/elemental_affinity": "元素增幅",
        "/abilities/spike_shell": "尖刺防护",
        "/abilities/retribution": "惩戒",
        "/abilities/vampirism": "吸血",
        "/abilities/revive": "复活",
        "/abilities/insanity": "疯狂",
        "/abilities/invincible": "无敌",
        "/abilities/speed_aura": "速度光环",
        "/abilities/guardian_aura": "守护光环",
        "/abilities/fierce_aura": "物理光环",
        "/abilities/critical_aura": "暴击光环",
        "/abilities/mystic_aura": "元素光环",
        "/abilities/promote": "晋升",
        "/house_rooms/dairy_barn": "奶牛棚",
        "/house_rooms/garden": "花园",
        "/house_rooms/log_shed": "木棚",
        "/house_rooms/forge": "锻造台",
        "/house_rooms/workshop": "工作间",
        "/house_rooms/sewing_parlor": "缝纫室",
        "/house_rooms/kitchen": "厨房",
        "/house_rooms/brewery": "冲泡坊",
        "/house_rooms/laboratory": "实验室",
        "/house_rooms/observatory": "天文台",
        "/house_rooms/dining_room": "餐厅",
        "/house_rooms/library": "图书馆",
        "/house_rooms/dojo": "道场",
        "/house_rooms/armory": "军械库",
        "/house_rooms/gym": "健身房",
        "/house_rooms/archery_range": "射箭场",
        "/house_rooms/mystical_study": "神秘研究室",
        "/guild_shrines/force": "力量神龛",
        "/guild_shrines/tempo": "节奏神龛",
        "/guild_shrines/spirit": "精神神龛",
        "/guild_shrines/rarity": "稀有神龛",
        "/guild_shrines/scholar": "学者神龛",
        "/combat_trigger_dependencies/all_allies": "所有队友的",
        "/combat_trigger_dependencies/all_enemies": "所有敌人的",
        "/combat_trigger_dependencies/self": "我的",
        "/combat_trigger_dependencies/targeted_enemy": "目标敌人的",
        "/combat_trigger_conditions/number_of_active_units": "存活数",
        "/combat_trigger_conditions/number_of_dead_units": "死亡数",
        "/combat_trigger_conditions/attack_coffee": "攻击咖啡",
        "/combat_trigger_conditions/berserk": "狂暴",
        "/combat_trigger_conditions/blind_status": "失明状态",
        "/combat_trigger_conditions/channeling_coffee": "吟唱咖啡",
        "/combat_trigger_conditions/crippling_slash": "致残斩减益",
        "/combat_trigger_conditions/critical_aura": "致命光环",
        "/combat_trigger_conditions/critical_coffee": "暴击咖啡",
        "/combat_trigger_conditions/current_hp": "当前HP",
        "/combat_trigger_conditions/current_mp": "当前MP",
        "/combat_trigger_conditions/curse": "诅咒",
        "/combat_trigger_conditions/defense_coffee": "防御咖啡",
        "/combat_trigger_conditions/elemental_affinity": "元素增幅",
        "/combat_trigger_conditions/elusiveness": "闪避",
        "/combat_trigger_conditions/enrage": "暴走",
        "/combat_trigger_conditions/fierce_aura": "物理光环",
        "/combat_trigger_conditions/fracturing_impact": "碎裂冲击减益",
        "/combat_trigger_conditions/frenzy": "狂速",
        "/combat_trigger_conditions/frost_surge": "冰霜爆裂减益",
        "/combat_trigger_conditions/fury": "狂怒",
        "/combat_trigger_conditions/guardian_aura": "守护光环",
        "/combat_trigger_conditions/ice_spear": "冰枪减益",
        "/combat_trigger_conditions/insanity": "疯狂",
        "/combat_trigger_conditions/intelligence_coffee": "智力咖啡",
        "/combat_trigger_conditions/invincible": "无敌光环",
        "/combat_trigger_conditions/lowest_hp_percentage": "最低HP%",
        "/combat_trigger_conditions/lucky_coffee": "幸运咖啡",
        "/combat_trigger_conditions/magic_coffee": "魔法咖啡",
        "/combat_trigger_conditions/maim": "血刃斩减益",
        "/combat_trigger_conditions/mana_spring": "法力喷泉",
        "/combat_trigger_conditions/melee_coffee": "近战咖啡",
        "/combat_trigger_conditions/missing_hp": "缺失HP",
        "/combat_trigger_conditions/missing_mp": "缺失MP",
        "/combat_trigger_conditions/mystic_aura": "元素光环",
        "/combat_trigger_conditions/pestilent_shot": "疫病射击减益",
        "/combat_trigger_conditions/precision": "精确",
        "/combat_trigger_conditions/provoke": "挑衅",
        "/combat_trigger_conditions/puncture": "破甲之刺减益",
        "/combat_trigger_conditions/ranged_coffee": "远程咖啡",
        "/combat_trigger_conditions/retribution": "惩戒",
        "/combat_trigger_conditions/silence_status": "沉默状态",
        "/combat_trigger_conditions/smoke_burst": "烟爆灭影减益",
        "/combat_trigger_conditions/speed_aura": "速度光环",
        "/combat_trigger_conditions/spike_shell": "尖刺防护",
        "/combat_trigger_conditions/stamina_coffee": "耐力咖啡",
        "/combat_trigger_conditions/stun_status": "眩晕状态",
        "/combat_trigger_conditions/swiftness_coffee": "迅捷咖啡",
        "/combat_trigger_conditions/taunt": "嘲讽",
        "/combat_trigger_conditions/toughness": "坚韧",
        "/combat_trigger_conditions/toxic_pollen": "剧毒粉尘减益",
        "/combat_trigger_conditions/vampirism": "吸血",
        "/combat_trigger_conditions/weaken": "虚弱状态",
        "/combat_trigger_conditions/wisdom_coffee": "经验咖啡",
        "/combat_trigger_comparators/less_than_equal": "<=",
        "/combat_trigger_comparators/greater_than_equal": ">=",
        "/combat_trigger_comparators/is_active": "已生效",
        "/combat_trigger_comparators/is_inactive": "未生效",
        "/achievements/gather_milk": "第一瓶奶",
        "/achievements/craft_wooden_bow": "弓箭匠",
        "/achievements/cook_apple_gummy": "甜食爱好者",
        "/achievements/complete_tutorial": "毕业生",
        "/achievements/defeat_jerry": "杰瑞杀手",
        "/achievements/total_level_100": "初级冒险家",
        "/achievements/cheesesmith_azure_tool": "蔚蓝匠人",
        "/achievements/tailor_medium_pouch": "袋子制作者",
        "/achievements/brew_gourmet_tea": "茶艺爱好者",
        "/achievements/enhance_to_3": "强化师 I",
        "/achievements/learn_ability": "觉醒者",
        "/achievements/defeat_shoebill": "鲸头鹳杀手",
        "/achievements/defeat_marine_huntress": "海洋猎手",
        "/achievements/collection_points_100": "收藏家 I",
        "/achievements/bestiary_points_20": "猎人 I",
        "/achievements/task_tokens_10": "任务达人",
        "/achievements/total_level_250": "新手冒险家",
        "/achievements/craft_jewelry": "珠宝匠",
        "/achievements/cook_peach_yogurt": "乳制品厨师",
        "/achievements/decompose_bamboo_gloves": "分解大师",
        "/achievements/enhance_to_6": "强化师 II",
        "/achievements/equip_ginkgo_weapon": "银杏战士",
        "/achievements/defeat_luna_empress": "月神征服者",
        "/achievements/defeat_gobo_chieftain": "哥布林征服者",
        "/achievements/defeat_the_watcher": "观察者克星",
        "/achievements/buy_trainee_charm": "护符加持",
        "/achievements/collection_points_200": "收藏家 II",
        "/achievements/bestiary_points_40": "猎人 II",
        "/achievements/build_room_level_1": "房主 I",
        "/achievements/total_level_500": "熟练冒险家",
        "/achievements/labyrinth_floor_2": "迷宫探险家 I",
        "/achievements/woodcut_arcane_tree": "奥秘伐木工",
        "/achievements/tailor_umbral_tunic": "暗影裁缝",
        "/achievements/cook_spaceberry_cake": "甜点师",
        "/achievements/coinify_coins_1m": "点石成金",
        "/achievements/enhance_to_10": "强化师 III",
        "/achievements/learn_special_ability": "技能大师",
        "/achievements/defeat_jerry_t5": "终极杰瑞杀手",
        "/achievements/defeat_chronofrost_sorcerer": "霜时杀手",
        "/achievements/defeat_red_panda": "小熊猫驯服者",
        "/achievements/collection_points_500": "收藏家 III",
        "/achievements/bestiary_points_100": "猎人 III",
        "/achievements/build_room_level_3": "房主 II",
        "/achievements/total_level_1000": "老练冒险家",
        "/achievements/labyrinth_floor_4": "迷宫探险家 II",
        "/achievements/collect_butter_of_proficiency": "精通之油",
        "/achievements/collect_branch_of_insight": "洞察之枝",
        "/achievements/collect_thread_of_expertise": "专精之线",
        "/achievements/brew_ultra_magic_coffee": "究极冲泡师",
        "/achievements/enhance_level_80_to_10": "强化师 IV",
        "/achievements/craft_dungeon_equipment": "地下城锻造师",
        "/achievements/defeat_crystal_colossus": "水晶破坏者",
        "/achievements/defeat_dusk_revenant": "亡灵猎手",
        "/achievements/clear_chimerical_den": "奇幻猎手",
        "/achievements/clear_sinister_circus": "马戏团团长",
        "/achievements/collection_points_1000": "收藏家 IV",
        "/achievements/bestiary_points_200": "猎人 IV",
        "/achievements/equip_expert_task_badge": "任务大师",
        "/achievements/build_room_level_6": "房主 III",
        "/achievements/total_level_1500": "精英冒险家",
        "/achievements/labyrinth_floor_6": "迷宫探险家 III",
        "/achievements/craft_celestial_tool_or_outfit": "星空工匠",
        "/achievements/tailor_gluttonous_or_guzzling_pouch": "零食专家",
        "/achievements/craft_master_charm": "大师护符匠",
        "/achievements/transmute_philosophers_stone": "贤者",
        "/achievements/refine_dungeon_equipment": "精炼师",
        "/achievements/enhance_level_90_to_10": "强化师 V",
        "/achievements/defeat_demonic_overlord_t1": "霸主之末日",
        "/achievements/defeat_stalactite_golem_t5": "石像破坏者",
        "/achievements/clear_enchanted_fortress": "要塞征服者",
        "/achievements/clear_pirate_cove": "海盗克星",
        "/achievements/clear_t1_dungeon_10_times": "地下城精英",
        "/achievements/collection_points_2000": "收藏家 V",
        "/achievements/bestiary_points_400": "猎人 V",
        "/achievements/build_room_level_8": "房主 IV",
        "/achievements/total_level_1800": "冠军冒险家",
        "/achievements/labyrinth_floor_8": "迷宫探险家 IV",
        "/item_locations/two_hand": "双手",
        "/item_locations/main_hand": "主手",
        "/item_locations/off_hand": "副手",
        "/item_locations/back": "背部",
        "/item_locations/head": "头部",
        "/item_locations/body": "身体",
        "/item_locations/legs": "腿部",
        "/item_locations/hands": "手部",
        "/item_locations/feet": "脚部",
        "/item_locations/pouch": "袋子",
        "/item_locations/neck": "项链",
        "/item_locations/earrings": "耳环",
        "/item_locations/ring": "戒指",
        "/item_locations/charm": "护符",
        "/item_locations/trinket": "饰品",
        "/item_locations/milking_tool": "挤奶工具",
        "/item_locations/foraging_tool": "采摘工具",
        "/item_locations/woodcutting_tool": "伐木工具",
        "/item_locations/cheesesmithing_tool": "奶酪锻造工具",
        "/item_locations/crafting_tool": "制作工具",
        "/item_locations/tailoring_tool": "缝纫工具",
        "/item_locations/cooking_tool": "烹饪工具",
        "/item_locations/brewing_tool": "冲泡工具",
        "/item_locations/alchemy_tool": "炼金工具",
        "/item_locations/enhancing_tool": "强化工具",
        "/guild_buffs/force_combat": "力量神龛（战斗）",
        "/guild_buffs/force_skilling": "力量神龛（生活）",
        "/guild_buffs/tempo_combat": "节奏神龛（战斗）",
        "/guild_buffs/tempo_skilling": "节奏神龛（生活）",
        "/guild_buffs/spirit_combat": "精神神龛（战斗）",
        "/guild_buffs/spirit_skilling": "精神神龛（生活）",
        "/guild_buffs/rarity_combat": "稀有神龛（战斗）",
        "/guild_buffs/rarity_skilling": "稀有神龛（生活）",
        "/guild_buffs/scholar_combat": "学者神龛（战斗）",
        "/guild_buffs/scholar_skilling": "学者神龛（生活）",
        "/items/constellation_token": "星座代币",
        "/items/constellation_chest": "星座宝箱",
        "/items/constellation_refinement_chest": "星座精炼宝箱",
        "/items/dragon_key_fragment": "巨龙钥匙碎片",
        "/items/constellation_entry_key": "星座钥匙",
        "/items/constellation_chest_key": "星座宝箱钥匙",
        "/items/dragon_scale_coffee": "龙鳞咖啡",
        "/items/taurus_slasher": "金牛关刀",
        "/items/taurus_slasher_refined": "金牛关刀 ★",
        "/items/orions_shield": "猎户盾",
        "/items/orions_shield_refined": "猎户盾 ★",
        "/items/gemini_gloves": "双子手套",
        "/items/gemini_gloves_refined": "双子手套 ★",
        "/items/talisman_belt": "符石腰带",
        "/items/dragon_belt": "巨龙腰带",
        "/items/orions_belt": "猎户腰带",
        "/items/orions_belt_refined": "猎户腰带 ★",
        "/items/eternal_milk": "永恒牛奶",
        "/items/eternal_cheese": "永恒奶酪",
        "/items/ancient_log": "远古原木",
        "/items/ancient_lumber": "远古木板",
        "/items/dragon_hide": "龙皮",
        "/items/dragon_leather": "龙皮革",
        "/items/dragon_scale": "龙鳞",
        "/items/dragon_claw": "龙爪",
        "/items/elder_eye": "巨龙之眼",
        "/items/taurus_horn": "金牛之角",
        "/items/orions_light": "猎户之光",
        "/items/gemini_sigil": "双子印记",
        "/items/dracos_eye": "天龙之眼",
        "/items/orions_star": "猎户之星",
        "/items/constellation_refinement_shard": "星座精炼碎片",
        "/items/constellation_essence": "星座精华",
        "/items/basic_talisman_core": "基础符石核心",
        "/items/advanced_talisman_core": "高级符石核心",
        "/items/expert_talisman_core": "专家符石核心",
        "/items/reshaping_orb": "重塑宝珠",
        "/items/reforging_orb": "重铸宝珠",
        "/items/focus_orb": "专注宝珠",
        "/items/exchange_orb": "置换宝珠",
        "/items/mutation_orb": "突变宝珠",
        "/items/attunement_orb": "调谐宝珠",
        "/items/binding_orb": "锁定宝珠",
        "/abilities/dragonbreath": "龙息",
        "/abilities/meteor_shower": "流星雨",
        "/combat_trigger_conditions/boss_status": "BOSS状态",
        "/combat_trigger_conditions/charging_status": "蓄力状态",
        "/combat_trigger_conditions/dragon_scale_coffee": "龙鳞咖啡",
        "/item_locations/belt": "腰带",
        "/talisman_modifiers/ability_damage": "技能伤害",
        "/talisman_modifiers/ability_haste": "技能急速",
        "/talisman_modifiers/abundance": "丰饶",
        "/talisman_modifiers/alchemy_challenge_success": "炼金挑战成功率",
        "/talisman_modifiers/alchemy_efficiency": "炼金效率",
        "/talisman_modifiers/alchemy_essence_find": "炼金精华发现",
        "/talisman_modifiers/alchemy_experience": "炼金经验",
        "/talisman_modifiers/alchemy_rare_find": "炼金稀有发现",
        "/talisman_modifiers/alchemy_speed": "炼金速度",
        "/talisman_modifiers/armor": "护甲",
        "/talisman_modifiers/armor_penetration": "护甲穿透",
        "/talisman_modifiers/attack_experience": "攻击经验",
        "/talisman_modifiers/attack_speed": "攻击速度",
        "/talisman_modifiers/auto_attack_damage": "自动攻击伤害",
        "/talisman_modifiers/brewing_challenge_success": "冲泡挑战成功率",
        "/talisman_modifiers/brewing_efficiency": "冲泡效率",
        "/talisman_modifiers/brewing_essence_find": "冲泡精华发现",
        "/talisman_modifiers/brewing_experience": "冲泡经验",
        "/talisman_modifiers/brewing_rare_find": "冲泡稀有发现",
        "/talisman_modifiers/brewing_speed": "冲泡速度",
        "/talisman_modifiers/cast_speed": "施法速度",
        "/talisman_modifiers/cheesesmithing_challenge_success": "奶酪锻造挑战成功率",
        "/talisman_modifiers/cheesesmithing_efficiency": "奶酪锻造效率",
        "/talisman_modifiers/cheesesmithing_essence_find": "奶酪锻造精华发现",
        "/talisman_modifiers/cheesesmithing_experience": "奶酪锻造经验",
        "/talisman_modifiers/cheesesmithing_rare_find": "奶酪锻造稀有发现",
        "/talisman_modifiers/cheesesmithing_speed": "奶酪锻造速度",
        "/talisman_modifiers/combat_drop_rate": "战斗掉落率",
        "/talisman_modifiers/combat_experience": "战斗经验",
        "/talisman_modifiers/combat_rare_find": "战斗稀有发现",
        "/talisman_modifiers/conservation": "节用",
        "/talisman_modifiers/consistency": "稳定",
        "/talisman_modifiers/cooking_challenge_success": "烹饪挑战成功率",
        "/talisman_modifiers/cooking_efficiency": "烹饪效率",
        "/talisman_modifiers/cooking_essence_find": "烹饪精华发现",
        "/talisman_modifiers/cooking_experience": "烹饪经验",
        "/talisman_modifiers/cooking_rare_find": "烹饪稀有发现",
        "/talisman_modifiers/cooking_speed": "烹饪速度",
        "/talisman_modifiers/crafting_challenge_success": "制作挑战成功率",
        "/talisman_modifiers/crafting_efficiency": "制作效率",
        "/talisman_modifiers/crafting_essence_find": "制作精华发现",
        "/talisman_modifiers/crafting_experience": "制作经验",
        "/talisman_modifiers/crafting_rare_find": "制作稀有发现",
        "/talisman_modifiers/crafting_speed": "制作速度",
        "/talisman_modifiers/critical_damage": "暴击伤害",
        "/talisman_modifiers/critical_rate": "暴击率",
        "/talisman_modifiers/damage_taken": "承受伤害",
        "/talisman_modifiers/defense_experience": "防御经验",
        "/talisman_modifiers/defensive_damage": "防御伤害",
        "/talisman_modifiers/echo": "回响",
        "/talisman_modifiers/elemental_amplify": "元素增幅",
        "/talisman_modifiers/elemental_penetration": "元素穿透",
        "/talisman_modifiers/elemental_resistance": "元素抗性",
        "/talisman_modifiers/enhancing_challenge_success": "强化挑战成功率",
        "/talisman_modifiers/enhancing_essence_find": "强化精华发现",
        "/talisman_modifiers/enhancing_experience": "强化经验",
        "/talisman_modifiers/enhancing_rare_find": "强化稀有发现",
        "/talisman_modifiers/enhancing_speed": "强化速度",
        "/talisman_modifiers/epiphany": "顿悟",
        "/talisman_modifiers/essence_find": "专业精华发现",
        "/talisman_modifiers/foraging_challenge_success": "采摘挑战成功率",
        "/talisman_modifiers/foraging_efficiency": "采摘效率",
        "/talisman_modifiers/foraging_essence_find": "采摘精华发现",
        "/talisman_modifiers/foraging_experience": "采摘经验",
        "/talisman_modifiers/foraging_rare_find": "采摘稀有发现",
        "/talisman_modifiers/foraging_speed": "采摘速度",
        "/talisman_modifiers/fortify": "坚守",
        "/talisman_modifiers/healing_amplify": "治疗增幅",
        "/talisman_modifiers/hp_regen": "生命恢复",
        "/talisman_modifiers/intelligence_experience": "智力经验",
        "/talisman_modifiers/invigoration": "振奋",
        "/talisman_modifiers/magic_accuracy": "魔法精准度",
        "/talisman_modifiers/magic_damage": "魔法伤害",
        "/talisman_modifiers/magic_evasion": "魔法闪避",
        "/talisman_modifiers/magic_experience": "魔法经验",
        "/talisman_modifiers/max_hitpoints": "最大HP",
        "/talisman_modifiers/max_manapoints": "最大MP",
        "/talisman_modifiers/melee_accuracy": "近战精准度",
        "/talisman_modifiers/melee_damage": "近战伤害",
        "/talisman_modifiers/melee_evasion": "近战闪避",
        "/talisman_modifiers/melee_experience": "近战经验",
        "/talisman_modifiers/milking_challenge_success": "挤奶挑战成功率",
        "/talisman_modifiers/milking_efficiency": "挤奶效率",
        "/talisman_modifiers/milking_essence_find": "挤奶精华发现",
        "/talisman_modifiers/milking_experience": "挤奶经验",
        "/talisman_modifiers/milking_rare_find": "挤奶稀有发现",
        "/talisman_modifiers/milking_speed": "挤奶速度",
        "/talisman_modifiers/mp_regen": "法力恢复",
        "/talisman_modifiers/overkill": "过量伤害",
        "/talisman_modifiers/physical_amplify": "物理增幅",
        "/talisman_modifiers/prosperity": "招财",
        "/talisman_modifiers/ranged_accuracy": "远程精准度",
        "/talisman_modifiers/ranged_damage": "远程伤害",
        "/talisman_modifiers/ranged_evasion": "远程闪避",
        "/talisman_modifiers/ranged_experience": "远程经验",
        "/talisman_modifiers/shatter": "破甲",
        "/talisman_modifiers/skilling_challenge_success": "专业挑战成功率",
        "/talisman_modifiers/skilling_efficiency": "专业效率",
        "/talisman_modifiers/skilling_experience": "专业经验",
        "/talisman_modifiers/skilling_rare_find": "专业稀有发现",
        "/talisman_modifiers/skilling_speed": "专业速度",
        "/talisman_modifiers/smite": "制裁",
        "/talisman_modifiers/stamina_experience": "耐力经验",
        "/talisman_modifiers/tailoring_challenge_success": "缝纫挑战成功率",
        "/talisman_modifiers/tailoring_efficiency": "缝纫效率",
        "/talisman_modifiers/tailoring_essence_find": "缝纫精华发现",
        "/talisman_modifiers/tailoring_experience": "缝纫经验",
        "/talisman_modifiers/tailoring_rare_find": "缝纫稀有发现",
        "/talisman_modifiers/tailoring_speed": "缝纫速度",
        "/talisman_modifiers/tenacity": "韧性",
        "/talisman_modifiers/thorns": "荆棘",
        "/talisman_modifiers/threat": "增加威胁",
        "/talisman_modifiers/woodcutting_challenge_success": "伐木挑战成功率",
        "/talisman_modifiers/woodcutting_efficiency": "伐木效率",
        "/talisman_modifiers/woodcutting_essence_find": "伐木精华发现",
        "/talisman_modifiers/woodcutting_experience": "伐木经验",
        "/talisman_modifiers/woodcutting_rare_find": "伐木稀有发现",
        "/talisman_modifiers/woodcutting_speed": "伐木速度",
        "/talisman_types/combat": "战斗符石",
        "/talisman_types/skilling": "技能符石"
    };

    function translateSelfComparisonName(value) {
        if (typeof value !== 'string') return value;
        return SELF_COMPARISON_ZH_NAMES[value] || value;
    }
    function formatSelfComparisonValue(value) {
        const fields = {itemHrid:'物品', abilityHrid:'技能', itemLocationHrid:'装备位置', enhancementLevel:'强化等级', level:'等级',
            slottedTalismans:'符石',talismanTypeHrid:'符石类型',slotIndex:'槽位',modifiers:'词缀',hrid:'词缀',grade:'品级',
            dependencyHrid:'目标', conditionHrid:'条件', comparatorHrid:'比较方式', value:'数值', combatTriggers:'触发条件'};
        if (value === undefined) return '未提供 / 无此项';
        if (value === null) return '未设置';
        if (Array.isArray(value)) return value.length ? value.map(formatSelfComparisonValue).join('\n') : '无';
        if (typeof value === 'object') return Object.entries(value).map(([key, entry]) => (fields[key] || translateSelfComparisonName(key)) + '：' + formatSelfComparisonValue(entry)).join('；');
        if (typeof value === 'boolean') return value ? '是' : '否';
        if (typeof value === 'string') return translateSelfComparisonName(value) || '空';
        return String(value);
    }
    function formatCompactCombatTriggers(value) {
        const conditions = Array.isArray(value) ? value : value?.combatTriggers || [];
        if (!conditions.length) return '冷却结束后立即使用';
        return conditions.map(condition => {
            const target = translateSelfComparisonName(condition.dependencyHrid || '');
            const name = translateSelfComparisonName(condition.conditionHrid || '');
            const comparator = translateSelfComparisonName(condition.comparatorHrid || '');
            const isState = /\/(?:is_active|is_inactive)$/.test(condition.comparatorHrid || '');
            return target + name + comparator + (isState ? '' : condition.value ?? '');
        }).join('；');
    }
    function selectSelfClipboardData(text, position) {
        const decode = value => typeof value === 'string' ? JSON.parse(value) : value;
        const root = decode(JSON.parse(text));
        if (!root || typeof root !== 'object') throw new Error('剪贴板不是有效的模拟器数据');
        let data;
        // 模拟器顶层编号保存各位置编辑后的数据，优先于 players 中的原始快照。
        if (Object.prototype.hasOwnProperty.call(root, String(position + 1))) data = decode(root[position + 1]);
        else if (root.players != null) data = decode(root.players[position]);
        else if (root.player_number != null || Object.keys(root).some(k => /^\d+$/.test(k))) throw new Error('剪贴板中缺少你所在位置的成员数据');
        else data = root;
        if (!data?.player || typeof data.player !== 'object' || Array.isArray(data.player)) throw new Error('剪贴板中缺少你所在位置的有效角色数据');
        return data;
    }
    // 单人对比和符文模拟共用七项战斗等级校验，缺项不能判定为本人。
    const SELF_COMBAT_SKILLS = ['stamina','intelligence','attack','melee','defense','ranged','magic'];
    function matchesSelfCombatLevels(player, current, tolerance = 5) {
        return SELF_COMBAT_SKILLS.every(skill => {
            const key = skill + 'Level';
            const a = Number(player?.[key]), b = Number(current?.[key]);
            return Number.isFinite(a) && Number.isFinite(b) && a > 0 && b > 0 && Math.abs(a-b) <= tolerance;
        });
    }
    function matchSelfClipboardData(text, position, current) {
        const decode = value => typeof value === 'string' ? JSON.parse(value) : value;
        const root = decode(JSON.parse(text));
        if (!root || typeof root !== 'object') throw new Error('剪贴板不是有效的模拟器数据');
        const matches = data => matchesSelfCombatLevels(data?.player, current?.player);
        const candidates = new Map();
        const isTeam = root.players != null || root.player_number != null || Object.keys(root).some(key => /^\d+$/.test(key));
        if (isTeam) {
            const positions = new Set();
            for (const key of Object.keys(root)) if (/^[1-5]$/.test(key)) positions.add(Number(key)-1);
            for (const key of Object.keys(root.players || {})) if (/^[0-4]$/.test(key)) positions.add(Number(key));
            for (const index of [...positions].sort((a,b)=>a-b)) {
                try {
                    const value = Object.prototype.hasOwnProperty.call(root,String(index+1)) ? decode(root[index+1]) : decode(root.players?.[index]);
                    if (value?.player && typeof value.player === 'object' && !Array.isArray(value.player)) candidates.set(index,value);
                } catch (_) { /* 单个位置损坏时仍可查找其他位置。 */ }
            }
        } else candidates.set(position,selectSelfClipboardData(text,position));
        const original = candidates.get(position);
        if (matches(original)) return {data:original,dataPosition:position,matched:true,relocated:false};
        for (const [index,data] of candidates) if (index !== position && matches(data)) return {data,dataPosition:index,matched:true,relocated:true};
        if (!original) throw new Error('未找到该角色对应数据，且原队伍位置也没有可用于对比的数据');
        return {data:original,dataPosition:position,matched:false,relocated:false};
    }
    function normalizeSelfComparison(data) {
        function canonical(value) {
            if (Array.isArray(value)) return value.map(canonical);
            if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map(k => [k, canonical(value[k])]));
            return value;
        }
        const normalized = JSON.parse(JSON.stringify(data));
        delete normalized.zone;
        delete normalized.difficultyTier;
        delete normalized.simulationTime;
        delete normalized.characterId;
        delete normalized.characterID;
        delete normalized.name;
        delete normalized.characterName;
        delete normalized.characterIdSource;
        delete normalized.labyrinth;
        normalized.player = {...normalized.player};
        delete normalized.player.name;
        for (const key of Object.keys(normalized.player)) {
            if (key.endsWith('Level') && normalized.player[key] !== '') normalized.player[key] = Number(normalized.player[key]);
        }
        normalized.player.equipment = Object.fromEntries((data.player.equipment || []).filter(item => item?.itemHrid && item.itemLocationHrid !== '/item_locations/trinket').map(item => [item.itemLocationHrid,
            {itemHrid: item.itemHrid, enhancementLevel: Number(item.enhancementLevel) || 0}]));
        normalized.abilities = (data.abilities || []).map(a => ({abilityHrid: a?.abilityHrid || '', level: a?.abilityHrid ? Number(a.level) || 0 : 1}));
        while (normalized.abilities.length && !normalized.abilities.at(-1).abilityHrid) normalized.abilities.pop();
        for (const field of ['food', 'drinks']) {
            const slots = (data[field]?.['/action_types/combat'] || []).map(item => item?.itemHrid || '');
            while (slots.length && !slots.at(-1)) slots.pop();
            normalized[field] = slots;
        }
        for (const field of ['houseRooms', 'guildBuffs']) {
            normalized[field] = Object.fromEntries(Object.entries(data[field] || {}).map(([k,v]) => [k, Number(v) || 0]).filter(([,v]) => v !== 0));
        }
        normalized.guildBuffs = Object.fromEntries(Object.entries(normalized.guildBuffs).filter(([key]) => !key.endsWith('skilling')));
        normalized.achievements = Object.fromEntries(Object.entries(data.achievements || {}).filter(([,v]) => v === true));
        normalized.slottedTalismans = Object.fromEntries(normalizeSimulatorTalismans(data.slottedTalismans || []).map(t =>
            [t.slotIndex,{talismanTypeHrid:t.talismanTypeHrid,modifiers:t.modifiers.slice().sort((a,b) => a.hrid.localeCompare(b.hrid))}]));
        normalized.triggerMap = Object.fromEntries(Object.entries(data.triggerMap || {}).map(([key,value]) => {
            const conditions = Array.isArray(value) ? value : value?.combatTriggers || [];
            return [key, conditions.map(t => canonical({...t, value: Number(t.value) || 0})).sort((a,b) => JSON.stringify(a).localeCompare(JSON.stringify(b)))];
        }).filter(([,v]) => v.length));
        return canonical(normalized);
    }
    function findSelfDataDifferences(simulator, current) {
        const rows = [];
        function visit(left, right, path) {
            if (JSON.stringify(left) === JSON.stringify(right)) return;
            if (left && right && typeof left === 'object' && typeof right === 'object') {
                for (const key of new Set([...Object.keys(left), ...Object.keys(right)])) visit(left[key], right[key], [...path, key]);
            } else rows.push({path: path.join(' / '), simulator: left, current: right});
        }
        visit(normalizeSelfComparison(simulator), normalizeSelfComparison(current), []);
        return rows;
    }
    function groupSelfDataDifferences(simulator, current) {
        const left = normalizeSelfComparison(simulator), right = normalizeSelfComparison(current);
        const rows = [];
        function add(path, a, b, priority, order = 0) {
            if (JSON.stringify(a) !== JSON.stringify(b)) rows.push({path, simulator:a, current:b, priority, order});
        }
        // 按槽位归并名称、等级和该槽位对应的全部触发条件。
        for (const [field, priority, offset] of [['abilities',0,0], ['food',1,0], ['drinks',1,100]]) {
            const entry = (data, i) => {
                const value = data[field][i];
                const hrid = field === 'abilities' ? value?.abilityHrid : value;
                if (!hrid) return undefined;
                return {...(field === 'abilities' ? value : {itemHrid:hrid}), combatTriggers:data.triggerMap[hrid] || []};
            };
            for (let i = 0; i < Math.max(left[field].length, right[field].length); i++) {
                add(field + ' / ' + (i + 1), entry(left,i), entry(right,i), priority, offset + i);
            }
        }
        const aEquipment = left.player.equipment, bEquipment = right.player.equipment;
        for (const slot of new Set([...Object.keys(aEquipment), ...Object.keys(bEquipment)])) {
            add('player / equipment / ' + slot, aEquipment[slot], bEquipment[slot], 2);
        }
        for (const slot of new Set([...Object.keys(left.slottedTalismans),...Object.keys(right.slottedTalismans)])) {
            add('slottedTalismans / ' + slot,left.slottedTalismans[slot],right.slottedTalismans[slot],2,100+Number(slot));
        }
        // 仅比较当前技能、食物和饮料槽对应的条件，不展示未使用项目的历史设置。
        for (const value of [left,right]) {
            delete value.abilities; delete value.food; delete value.drinks;
            delete value.player.equipment; delete value.triggerMap;
            delete value.slottedTalismans;
        }
        function visit(a,b,path) {
            if (JSON.stringify(a) === JSON.stringify(b)) return;
            if (a && b && typeof a === 'object' && typeof b === 'object') {
                for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) visit(a[key],b[key],[...path,key]);
            } else add(path.join(' / '),a,b,3);
        }
        visit(left,right,[]);
        return rows.sort((a,b) => a.priority - b.priority || a.order - b.order).map(({path,simulator,current}) => ({path,simulator,current}));
    }
    function renderSelfComparisonPage(container, simulator, current, forceAllRed = false) {
        const a = normalizeSelfComparison(simulator), b = normalizeSelfComparison(current);
        const element = (tag, text, className) => {
            const node = document.createElement(tag);
            if (text !== undefined) node.textContent = text;
            if (className) node.className = className;
            return node;
        };
        const changed = (x,y) => JSON.stringify(x) !== JSON.stringify(y);
        const root = element('div', undefined, 'mwi-comparison-page');
        const style = element('style', `.mwi-comparison-page{color:#152334;font-size:14px;line-height:1.5}.mwi-comparison-page *{box-sizing:border-box}.mwi-comparison-page .mwi-layout{display:grid;grid-template-columns:minmax(220px,1fr) minmax(400px,2fr);gap:20px}.mwi-comparison-page .mwi-bottom{display:grid;grid-template-columns:minmax(260px,1fr) minmax(360px,1.5fr);gap:24px;margin-top:20px}.mwi-comparison-page h4{margin:0 0 12px;font-size:15px;color:#152334}.mwi-comparison-page .mwi-line{display:grid;grid-template-columns:75px minmax(0,1fr);gap:10px;align-items:start;margin:7px 0}.mwi-comparison-page .mwi-equipment-line{grid-template-columns:60px minmax(0,1fr) 110px}.mwi-comparison-page .mwi-ability-line{grid-template-columns:28px minmax(0,1fr) 75px 84px}.mwi-comparison-page .mwi-consumable-line{grid-template-columns:26px minmax(0,1fr) 84px}.mwi-comparison-page .mwi-value{border:1px solid #ced4da;border-radius:5px;padding:7px 10px;min-height:36px;background:#fff;overflow-wrap:anywhere;white-space:pre-wrap}.mwi-comparison-page .mwi-changed{color:#e02020!important;border-color:#ff7777!important;background:#fff1f1!important;font-weight:700}.mwi-comparison-page .mwi-current{display:inline;color:#666;font-size:12px;font-weight:400;margin-left:6px;overflow-wrap:anywhere;white-space:pre-wrap}.mwi-comparison-page .mwi-trigger{display:contents}.mwi-comparison-page .mwi-trigger>button{cursor:pointer;background:#087dff;color:white;border:1px solid transparent;border-radius:5px;padding:7px 5px;min-height:36px;margin:0;text-align:center;font-size:12px;line-height:20px;white-space:nowrap;align-self:start}.mwi-comparison-page .mwi-trigger-text[hidden]{display:none!important}.mwi-comparison-page .mwi-extra{margin:9px 0}.mwi-comparison-page .mwi-extra>summary{background:#087dff;color:#fff;padding:7px 12px;border-radius:5px;cursor:pointer}.mwi-comparison-page .mwi-trigger-text{padding:9px;background:#f6f8fa;white-space:pre-wrap;overflow-wrap:anywhere}.mwi-comparison-page .mwi-column-head{font-weight:700;margin-bottom:10px}@media(max-width:780px){.mwi-comparison-page .mwi-layout,.mwi-comparison-page .mwi-bottom{grid-template-columns:minmax(0,1fr)}.mwi-comparison-page .mwi-equipment-line{grid-template-columns:50px minmax(0,1fr) 75px}.mwi-comparison-page .mwi-ability-line{grid-template-columns:20px minmax(0,1fr) 55px 75px}}`);
        root.appendChild(style);
        function valueCell(x,y) {
            const holder = element('div');
            const different = forceAllRed || changed(x,y);
            const box = element('div', formatSelfComparisonValue(x), 'mwi-value' + (different ? ' mwi-changed' : ''));
            if (different) box.appendChild(element('span', '（当前：' + formatSelfComparisonValue(y) + '）', 'mwi-current'));
            holder.appendChild(box);
            return holder;
        }
        function triggerCell(x,y) {
            const details = element('div', undefined, 'mwi-trigger');
            const different = forceAllRed || changed(x,y);
            const toggle = element('button', different ? '有改动' : '触发条件', different ? 'mwi-changed' : '');
            toggle.type = 'button';
            toggle.setAttribute('aria-expanded', 'false');
            details.appendChild(toggle);
            const body = element('div', undefined, 'mwi-trigger-text');
            body.hidden = true;
            body.style.cssText = 'grid-column:2/-1;justify-self:start;width:min(100%,300px);min-width:0;padding:8px 0;background:#fff;white-space:normal;font-size:12px';
            toggle.addEventListener('click', () => {
                body.hidden = !body.hidden;
                toggle.setAttribute('aria-expanded', String(!body.hidden));
            });
            const field = (value, isChanged) => {
                const node = element('div', formatSelfComparisonValue(value), 'mwi-value' + (forceAllRed || isChanged ? ' mwi-changed' : ''));
                node.style.cssText = 'font-size:12px;min-height:26px;padding:4px 7px';
                return node;
            };
            // 先匹配完全相同的条件，再匹配相同目标和条件，避免排序导致误标红。
            const used = new Set();
            const matches = x.map(condition => {
                const index = y.findIndex((other,i) => !used.has(i) && !changed(condition,other));
                if (index >= 0) used.add(index);
                return index;
            });
            for (let i=0;i<x.length;i++) {
                if (matches[i] >= 0) continue;
                let match = y.findIndex((other,j) => !used.has(j) && ['dependencyHrid','conditionHrid','comparatorHrid'].every(key=>other[key]===x[i][key]));
                if (match < 0) match = y.findIndex((other,j) => !used.has(j) && other.dependencyHrid===x[i].dependencyHrid && other.conditionHrid===x[i].conditionHrid);
                if (match < 0) match = y.findIndex((_,j) => !used.has(j));
                matches[i] = match;
                if (match >= 0) used.add(match);
            }
            if (!x.length) body.appendChild(field('无额外条件（冷却结束后立即使用）',different));
            x.forEach((condition,index) => {
                const previous = matches[index] >= 0 ? y[matches[index]] : null;
                const group = element('div', undefined, 'mwi-trigger-condition');
                group.style.cssText = 'display:grid;gap:4px;margin:0 0 8px';
                const label = element('div', '使用条件' + (x.length > 1 ? ' ' + (index + 1) : '') + '：');
                group.appendChild(label);
                group.appendChild(field(condition.dependencyHrid,!previous || changed(condition.dependencyHrid,previous.dependencyHrid)));
                group.appendChild(field(condition.conditionHrid,!previous || changed(condition.conditionHrid,previous.conditionHrid)));
                const values = element('div');
                values.style.cssText = 'display:grid;grid-template-columns:1fr 1fr;gap:5px';
                values.appendChild(field(condition.comparatorHrid,!previous || changed(condition.comparatorHrid,previous.comparatorHrid)));
                values.appendChild(field(condition.value,!previous || changed(condition.value,previous.value)));
                group.appendChild(values);
                body.appendChild(group);
            });
            if (x.length && used.size < y.length) body.appendChild(field('模拟配置已移除 ' + (y.length-used.size) + ' 条条件',true));
            details.appendChild(body);
            return details;
        }
        function section(title,parent) { const node=element('section'); node.appendChild(element('h4',title)); parent.appendChild(node); return node; }
        const top = element('div',undefined,'mwi-layout'); root.appendChild(top);
        const stats = section('专业',top);
        const statNames = {staminaLevel:'耐力',intelligenceLevel:'智力',attackLevel:'攻击',meleeLevel:'近战',defenseLevel:'防御',rangedLevel:'远程',magicLevel:'魔法'};
        const combatLevel = player => Object.keys(statNames).every(k => Number.isFinite(player[k]))
            ? (0.1*(player.staminaLevel+player.intelligenceLevel+player.defenseLevel+player.attackLevel+Math.max(player.meleeLevel,player.rangedLevel,player.magicLevel))+0.5*Math.max(player.attackLevel,player.defenseLevel,player.meleeLevel,player.rangedLevel,player.magicLevel)).toFixed(1) : undefined;
        for (const [key,label] of [['combat','战斗'],...Object.entries(statNames)]) {
            const line=element('div',undefined,'mwi-line'); line.appendChild(element('span',label));
            line.appendChild(valueCell(key==='combat'?combatLevel(a.player):a.player[key],key==='combat'?combatLevel(b.player):b.player[key])); stats.appendChild(line);
        }
        for (const [field,label] of [['houseRooms','房屋'],['guildBuffs','神龛'],['achievements','成就']]) {
            const details=element('details',undefined,'mwi-extra');
            details.appendChild(element('summary', label + (changed(a[field],b[field])?' · 有改动':''), forceAllRed || changed(a[field],b[field])?'mwi-changed':''));
            for(const key of new Set([...Object.keys(a[field]),...Object.keys(b[field])])) {
                const fallback = field === 'achievements' ? false : 0;
                if (!forceAllRed && !changed(a[field][key] ?? fallback, b[field][key] ?? fallback)) continue;
                const line=element('div',undefined,'mwi-line'); line.appendChild(element('span',translateSelfComparisonName(key)));
                line.appendChild(valueCell(a[field][key] ?? (field==='achievements'?false:0),b[field][key] ?? (field==='achievements'?false:0))); details.appendChild(line);
            }
            stats.appendChild(details);
        }
        const equipment=section('装备',top);
        const equipmentHeader=element('div',undefined,'mwi-line mwi-equipment-line mwi-column-head');
        for(const text of ['槽位','物品','强化等级'])equipmentHeader.appendChild(element('span',text));
        equipment.appendChild(equipmentHeader);
        const slots=['head','neck','earrings','body','legs','feet','hands','ring','main_hand','two_hand','off_hand','pouch','back','belt','charm'];
        const equipmentKeys=[...new Set([...slots.map(slot=>'/item_locations/'+slot),...Object.keys(a.player.equipment),...Object.keys(b.player.equipment)])];
        for(const key of equipmentKeys) {
            // 原模拟器的主手选择框同时容纳单手与双手武器。
            if(key==='/item_locations/two_hand') continue;
            const x=a.player.equipment[key] || (key==='/item_locations/main_hand'?a.player.equipment['/item_locations/two_hand']:undefined);
            const y=b.player.equipment[key] || (key==='/item_locations/main_hand'?b.player.equipment['/item_locations/two_hand']:undefined);
            if(!x&&!y) continue;
            const line=element('div',undefined,'mwi-line mwi-equipment-line'); line.appendChild(element('span',translateSelfComparisonName(key)));
            line.appendChild(valueCell(x?.itemHrid,y?.itemHrid)); line.appendChild(valueCell(x?.enhancementLevel,y?.enhancementLevel)); equipment.appendChild(line);
        }
        const talismanSlots=[...new Set([...Object.keys(a.slottedTalismans),...Object.keys(b.slottedTalismans)])].sort((x,y)=>Number(x)-Number(y));
        if(talismanSlots.length) {
            const talismans=section('符石',equipment);
            for(const slot of talismanSlots) {
                const x=a.slottedTalismans[slot],y=b.slottedTalismans[slot];
                const details=element('details',undefined,'mwi-extra');
                details.appendChild(element('summary','符石槽 '+slot+(changed(x,y)?' · 有改动':''),forceAllRed||changed(x,y)?'mwi-changed':''));
                // 同词缀优先匹配，单独标红更换的词缀或品级。
                const used=new Set(),wanted=x?.modifiers || [],previousModifiers=y?.modifiers || [];
                const matches=wanted.map(modifier=>{
                    const index=previousModifiers.findIndex((other,i)=>!used.has(i)&&other.hrid===modifier.hrid);
                    if(index>=0)used.add(index);
                    return index;
                });
                wanted.forEach((_,i)=>{if(matches[i]<0){matches[i]=previousModifiers.findIndex((_,j)=>!used.has(j));if(matches[i]>=0)used.add(matches[i]);}});
                for(const [i,modifier] of wanted.entries()) {
                    const index=matches[i];
                    const previous=index>=0?y.modifiers[index]:undefined;
                    if(!forceAllRed&&!changed(modifier,previous))continue;
                    const line=element('div',undefined,'mwi-line mwi-equipment-line');
                    line.appendChild(element('span','词缀'));
                    line.appendChild(valueCell(modifier.hrid,previous?.hrid));
                    line.appendChild(valueCell('G'+modifier.grade,previous?'G'+previous.grade:undefined));
                    details.appendChild(line);
                }
                for(let i=0;i<(y?.modifiers || []).length;i++)if(!used.has(i)) {
                    const line=element('div',undefined,'mwi-line');line.appendChild(element('span','移除词缀'));
                    line.appendChild(valueCell(undefined,translateSelfComparisonName(y.modifiers[i].hrid)+' G'+y.modifiers[i].grade));details.appendChild(line);
                }
                if(changed(x?.talismanTypeHrid,y?.talismanTypeHrid)) {
                    const line=element('div',undefined,'mwi-line');line.appendChild(element('span','类型'));line.appendChild(valueCell(x?.talismanTypeHrid,y?.talismanTypeHrid));details.appendChild(line);
                }
                talismans.appendChild(details);
            }
        }
        const bottom=element('div',undefined,'mwi-bottom');root.appendChild(bottom);
        const consumables=element('section');bottom.appendChild(consumables);
        const usedTriggers=new Set();
        for(const [field,label] of [['food','食物'],['drinks','饮料']]) {
            consumables.appendChild(element('h4',label));
            for(let i=0;i<Math.max(3,a[field].length,b[field].length);i++) {
                const x=a[field][i],y=b[field][i];if(x)usedTriggers.add(x);if(y)usedTriggers.add(y);
                const line=element('div',undefined,'mwi-line mwi-consumable-line');line.appendChild(element('span',String(i+1)));
                line.appendChild(valueCell(x,y));line.appendChild(triggerCell(a.triggerMap[x]||[],b.triggerMap[y]||[]));consumables.appendChild(line);
            }
        }
        const abilities=section('技能',bottom);
        const abilityHeader=element('div',undefined,'mwi-line mwi-ability-line mwi-column-head');
        for(const text of ['槽','技能','等级','条件'])abilityHeader.appendChild(element('span',text));
        abilities.appendChild(abilityHeader);
        for(let i=0;i<Math.max(5,a.abilities.length,b.abilities.length);i++) {
            const x=a.abilities[i],y=b.abilities[i];if(x?.abilityHrid)usedTriggers.add(x.abilityHrid);if(y?.abilityHrid)usedTriggers.add(y.abilityHrid);
            const line=element('div',undefined,'mwi-line mwi-ability-line');line.appendChild(element('span',String(i+1)));
            line.appendChild(valueCell(x?.abilityHrid||undefined,y?.abilityHrid||undefined));line.appendChild(valueCell(x?.abilityHrid?x.level:undefined,y?.abilityHrid?y.level:undefined));
            line.appendChild(triggerCell(a.triggerMap[x?.abilityHrid]||[],b.triggerMap[y?.abilityHrid]||[]));abilities.appendChild(line);
        }
        const remaining=groupSelfDataDifferences(simulator,current).filter(row=>
            row.path.startsWith('triggerMap / ') ? !usedTriggers.has(row.path.slice('triggerMap / '.length)) :
            !/^(abilities|food|drinks|houseRooms|guildBuffs|achievements|slottedTalismans) \//.test(row.path)&&!row.path.startsWith('player / equipment /')&&!Object.keys(statNames).some(key=>row.path==='player / '+key));
        if(remaining.length) {
            const extra=section('其他差异',root);
            for(const row of remaining) {const line=element('div',undefined,'mwi-line');line.appendChild(element('span',row.path.split(' / ').map(translateSelfComparisonName).join(' / ')));line.appendChild(valueCell(row.simulator,row.current));extra.appendChild(line);}
        }
        container.appendChild(root);
    }
    let closeSelfComparisonDialog = null;
    function showSelfComparisonDialog(name, position, source, rows, simulator, current, match = {matched:true,relocated:false,dataPosition:position}) {
        closeSelfComparisonDialog?.();
        const overlay = document.createElement('div');
        overlay.dataset.mwiSelfComparison = '';
        overlay.style.cssText = 'position:fixed;inset:0;z-index:2147483647;pointer-events:none';
        const panel = document.createElement('div');
        panel.setAttribute('role', 'dialog');
        panel.setAttribute('aria-modal', 'false');
        panel.setAttribute('aria-label', '单人数据对比');
        panel.style.cssText = 'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);pointer-events:auto;background:#ffffff;color:#152334;border:1px solid #6b91f7;border-radius:8px;padding:20px;width:1100px;max-width:95vw;max-height:85vh;display:flex;flex-direction:column;box-sizing:border-box';
        function close() { overlay.remove(); document.removeEventListener('keydown', onKey); closeSelfComparisonDialog = null; }
        closeSelfComparisonDialog = close;
        function onKey(event) { if (event.key === 'Escape') close(); }
        const closeButton = document.createElement('button');
        closeButton.textContent = '关闭';
        closeButton.style.cssText = 'flex-shrink:0;background:#2f57c6;color:white;border:1px solid #6b91f7;border-radius:4px;padding:5px 12px;cursor:pointer';
        closeButton.addEventListener('click', close);
        const titleBar = document.createElement('div');
        titleBar.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:12px;cursor:move;user-select:none;touch-action:none;flex-shrink:0;padding-bottom:12px';
        titleBar.title = '按住此处拖动窗口；窗口外可正常操作游戏';
        const heading = document.createElement('h3');
        heading.style.cssText = 'margin:0;font-size:16px';
        heading.textContent = '单人数据对比 · ' + name + '（队伍第 ' + (position + 1) + ' 位）';
        titleBar.appendChild(heading);
        const actions = document.createElement('div');
        actions.style.cssText = 'display:flex;gap:8px;flex-shrink:0';
        const exportButton = document.createElement('button');
        exportButton.type = 'button';
        exportButton.textContent = '导出数据';
        exportButton.title = '复制此处展示的本角色模拟配置，可用于配装页“导入模拟器数据”';
        exportButton.style.cssText = closeButton.style.cssText;
        const exportPayload = JSON.stringify(withSimulatorCharacterIdentity(simulator,readSimulatorCharacterIdentity(simulator)
            || (match.matched ? resolveSimulatorCharacterIdentity(name,getCharacterSnapshot(name)) : null),match.dataPosition));
        exportButton.addEventListener('click', async () => {
            exportButton.disabled = true;
            try {
                await writeClipboard(exportPayload);
                exportButton.textContent = '已复制';
                showLoadoutToast('已导出「' + name + '」的模拟配置，可在配装页导入');
            } catch (error) {
                showLoadoutToast('导出失败：' + error.message, 'error');
            } finally { exportButton.disabled = false; }
        });
        actions.appendChild(exportButton);
        actions.appendChild(closeButton);
        titleBar.appendChild(actions);
        panel.appendChild(titleBar);
        let drag = null;
        titleBar.addEventListener('pointerdown', event => {
            if (event.button !== 0 || event.target.closest('button')) return;
            const rect = panel.getBoundingClientRect();
            drag = {id: event.pointerId, x: event.clientX - rect.left, y: event.clientY - rect.top};
            panel.style.transform = 'none';
            panel.style.left = rect.left + 'px';
            panel.style.top = rect.top + 'px';
            titleBar.setPointerCapture(event.pointerId);
            event.preventDefault();
        });
        titleBar.addEventListener('pointermove', event => {
            if (!drag || drag.id !== event.pointerId) return;
            const rect = panel.getBoundingClientRect();
            panel.style.left = Math.max(0, Math.min(window.innerWidth - rect.width, event.clientX - drag.x)) + 'px';
            panel.style.top = Math.max(0, Math.min(window.innerHeight - rect.height, event.clientY - drag.y)) + 'px';
        });
        const stopDrag = () => { drag = null; };
        titleBar.addEventListener('pointerup', stopDrag);
        titleBar.addEventListener('pointercancel', stopDrag);
        titleBar.addEventListener('lostpointercapture', stopDrag);
        const content = document.createElement('div');
        content.style.cssText = 'overflow:auto;min-height:0';
        panel.appendChild(content);
        const status = document.createElement('p');
        status.textContent = source + '。' + (!match.matched ? '角色匹配未通过，按原位置展示对比。' : rows.length ? '发现 ' + rows.length + ' 项差异：' : '未发现角色数据差异。');
        content.appendChild(status);
        if (match.relocated || !match.matched) {
            const warning = document.createElement('p');
            warning.textContent = match.matched ? '你当前队伍位置：' + (position+1) + '，数据位置：' + (match.dataPosition+1)
                : '未找到该角色对应数据。你当前队伍位置：' + (position+1) + '，仍使用数据位置：' + (position+1) + ' 对比，模拟数据全部标红。';
            warning.style.cssText = 'color:#e02020;background:#fff1f1;padding:10px;border:1px solid #ff7777;border-radius:5px;font-weight:700';
            content.appendChild(warning);
        }
        const legend = document.createElement('p');
        legend.textContent = '以下展示剪贴板模拟配置（只读）。红色标出改动，同一行括号注明当前值；触发条件仅显示模拟值，房屋、神龛及成就可展开查看。';
        legend.style.cssText = 'font-size:12px;color:#666;margin:0 0 16px';
        content.appendChild(legend);
        renderSelfComparisonPage(content, simulator, current, !match.matched);
        overlay.appendChild(panel);
        document.addEventListener('keydown', onKey);
        document.body.appendChild(overlay);
        closeButton.focus();
    }
    async function compareSelfSimulatorData(button) {
        if (autoPartyBusy) return;
        autoPartyBusy = true;
        button.disabled = true;
        button.textContent = '正在对比…';
        try {
            // 点击时立即读取，保留浏览器授予的剪贴板读取权限。
            const text = await readSimulatorClipboardText();
            const {props} = getAutoPartyContext();
            const signature = autoPartySignature(props);
            const members = getAutoPartyRoster(props);
            const position = members.findIndex(member => member.name === currentTabCharacter);
            if (position < 0) throw new Error('无法确定自己在当前队伍中的位置，请刷新游戏后重试');
            const member = members[position];
            // 等本人缓存或实时数据就绪后，再用七项战斗等级校验剪贴板位置。
            const cached = parseCachedObject(selfComparisonCacheKey(props, member));
            let current, source;
            if (cached?.profile?.sharableCharacter?.name === member.name
                && cached._mwiSource === 'MWI-Importer' && cached._mwiOwnerName === currentTabCharacter
                && Array.isArray(cached.profile.slottedTalismans)
                && cached._mwiOwnerId === String(props.character.id) && cached._mwiTargetId === String(member.id)
                && cached._mwiPartyLoadoutId === member.loadoutId && cached._mwiCapturedAt) {
                try {
                    current = constructPlayerExportObjFromProfile({profile: makeAutoPartyProfile(cached.profile, null)});
                    source = '使用本人缓存（' + new Date(cached._mwiCapturedAt).toLocaleString() + '）';
                } catch (_) { /* 缓存字段不完整时继续获取实时数据。 */ }
            }
            if (!current) {
                try {
                    const profile = await requestAutoPartyView(member, 'profile', signature);
                    const loadout = member.loadoutId > 0 ? await requestAutoPartyView(member, 'loadout', signature) : null;
                    const merged = makeAutoPartyProfile(profile, loadout);
                    current = constructPlayerExportObjFromProfile({profile: merged});
                    if (autoPartySignature(getAutoPartyContext().props) !== signature) throw new Error('队伍成员或配装已变化，请重新对比');
                    const record = saveSelfComparisonCache(props, member, merged);
                    GM_setValue(member.name, JSON.stringify(record));
                    source = '未找到匹配缓存，使用刚获取的本人资料及' + (member.loadoutId > 0 && loadout?.hasLoadout !== false ? '队伍所选配装' : '当前穿戴');
                } catch (error) {
                    throw new Error('没有可用的匹配缓存，实时数据也未能获取：' + error.message);
                }
            }
            if (autoPartySignature(getAutoPartyContext().props) !== signature) throw new Error('队伍成员或配装已变化，请重新对比');
            const snapshot = getCharacterSnapshot(member.name);
            if (snapshot?.characterInfo) {
                current.labyrinth = Object.fromEntries(['labyrinthCombatDamageLevel','labyrinthAttackSpeedLevel','labyrinthCastSpeedLevel','labyrinthCriticalRateLevel','labyrinthExperienceLevel'].map(k => [k, snapshot.characterInfo[k] ?? 0]));
            }
            const match = matchSelfClipboardData(text, position, current);
            const simulated = match.data;
            showSelfComparisonDialog(member.name, position, source, groupSelfDataDifferences(simulated, current), simulated, current, match);
        } catch (error) {
            alert('单人数据对比失败：' + error.message);
        } finally {
            autoPartyBusy = false;
            button.disabled = false;
            button.textContent = '单人数据对比';
        }
    }

    // ── 配装页《复制战斗模拟器数据》（自 mwi-calculator.user.js 移植）─────────
    const LOADOUT_COPY_SELECTORS = {
        selectedLoadout: '[class*="LoadoutsPanel_selectedLoadout__"]',
        loadoutDetails: '[class*="LoadoutsPanel_details__"], [class*="details"]',
        buttonsContainer: '[class*="buttonsContainer"]'
    };
    function getCollectionValues(collection) {
        if (Array.isArray(collection)) return collection;
        if (collection instanceof Map) return [...collection.values()];
        if (collection && typeof collection.get === 'function' && typeof collection.values === 'function') return Array.from(collection.values());
        if (collection && typeof collection === 'object') return Object.values(collection);
        return [];
    }
    // 配装物品 hash 结构："x::y::itemHrid::enhancementLevel"
    function getItemByHash(hash) {
        const parts = String(hash || '').split('::');
        if (parts.length !== 4) return null;
        return { itemHrid: parts[2], enhancementLevel: Number(parts[3]) || 0 };
    }
    // 从配装面板的 React props 挖取 memoizedProps（游戏把配装状态挂在组件 props 上）
    function getLoadoutReactData(el) {
        try {
            const key = Reflect.ownKeys(el || {}).find(k => String(k).startsWith('__reactProps'));
            const props = key ? el[key] : null;
            return props?.children?.[0]?._owner?.memoizedProps || props?._owner?.memoizedProps || props || {};
        }
        catch (_) { return {}; }
    }
    // 读取配装标题（metadata 中 svg 图标与更新按钮之间的文本节点）
    function getLoadoutName(detailsEl) {
        const titleEl = detailsEl?.querySelector('[class*="LoadoutsPanel_metadata__"], [class*="metadata"]');
        const svgEl = titleEl?.querySelector('svg');
        const updateBtn = titleEl?.querySelector('button');
        let text = '';
        let current = svgEl?.nextSibling;
        while (current && current !== updateBtn) {
            if (current.nodeType === Node.TEXT_NODE) text += current.textContent || '';
            current = current.nextSibling;
        }
        return text.trim();
    }
    function getGameHost() {
        try {
            if (window.mwiHelper?.game) return window.mwiHelper.game;
            if (window.mwi?.game) return window.mwi.game;
            const selectors = ['[class^="GamePage"]', '[class*="GamePage_gamePage__"]', '#root'];
            for (const selector of selectors) {
                for (const el of document.querySelectorAll(selector)) {
                    const fiberKey = Reflect.ownKeys(el).find(k => String(k).startsWith('__reactFiber$'));
                    let fiber = fiberKey ? el[fiberKey] : null;
                    while (fiber) {
                        const host = fiber.stateNode;
                        if (host && typeof host === 'object'
                            && (typeof host.handleSwitchCharacter === 'function' || typeof host.handleGoToMarketplace === 'function')) {
                            return host;
                        }
                        fiber = fiber.return;
                    }
                }
            }
        }
        catch (_) { /* 忽略 */ }
        return null;
    }
    function convertCombatSimulatorData(loadout, snapshot, state) {
        snapshot = snapshot || {};
        state = state || {};
        // 数据归属校验：state 是当前 tab 实时数据，必属当前角色；init_character_data 快照
        // 多开时可能是最后登录的别人 —— 只有名字与当前角色一致才采用，
        // 否则退回当前角色自己的登录存档 profile_<角色名>；完全无法确定归属时才退回旧快照
        const owner = currentTabCharacter || loadout?.sharableCharacter?.name || "";
        let snap = {};
        if (!owner) {
            snap = snapshot;
        } else if (snapshot?.character?.name === owner) {
            snap = snapshot;
        } else {
            try {
                const own = JSON.parse(GM_getValue("profile_" + owner));
                if (own?.character?.name === owner) snap = own;
            } catch (e) {}
        }
        const player = {name:owner || snap.character?.name};
        // 战斗等级（与导入器一致：skillHrid 包含匹配）
        const levelProps = { stamina: 'staminaLevel', intelligence: 'intelligenceLevel', attack: 'attackLevel', melee: 'meleeLevel', defense: 'defenseLevel', ranged: 'rangedLevel', magic: 'magicLevel' };
        for (const skill of state.characterSkills || snap.characterSkills || []) {
            for (const [key, prop] of Object.entries(levelProps)) {
                if (String(skill.skillHrid || '').includes(key)) player[prop] = skill.level;
            }
        }
        // 装备：配装穿戴位；强化等级取配装 hash 与「同角色」物品列表中同 hrid 最高强化的较大值
        // （与导入器口径一致）。物品列表已随上方归属校验取自当前角色（state 或校验通过的登录快照）
        player.equipment = [];
        let characterItems = getCollectionValues(state.characterItems || snap.characterItems || []);
        const maxEnhByHrid = {};
        for (const it of characterItems) {
            if (!it?.itemHrid) continue;
            const lv = Number(it.enhancementLevel) || 0;
            if (lv > (maxEnhByHrid[it.itemHrid] || 0)) maxEnhByHrid[it.itemHrid] = lv;
        }
        Object.entries(loadout.wearableMap || {}).forEach(([itemLocationHrid, hash]) => {
            const item = getItemByHash(hash);
            if (!item?.itemHrid) return;
            const enhancementLevel = Math.max(Number(item.enhancementLevel) || 0, maxEnhByHrid[item.itemHrid] || 0);
            player.equipment.push({ itemLocationHrid, itemHrid: item.itemHrid, enhancementLevel });
        });
        // 食物/饮料：槽位数组，空槽输出 { itemHrid: "" }（与导入器一致）
        const food = {};
        food['/action_types/combat'] = (loadout.foodItemHrids || []).map(itemHrid => ({ itemHrid: itemHrid || '' }));
        const drinks = {};
        drinks['/action_types/combat'] = (loadout.drinkItemHrids || []).map(itemHrid => ({ itemHrid: itemHrid || '' }));
        // 技能书：5 槽，特殊技能固定第 0 位（isSpecialAbility 来自 initData_abilityDetailMap）
        const abilities = [
            { abilityHrid: '', level: 1 },
            { abilityHrid: '', level: 1 },
            { abilityHrid: '', level: 1 },
            { abilityHrid: '', level: 1 },
            { abilityHrid: '', level: 1 },
        ];
        let normalIndex = 1;
        const characterAbilities = state.characterAbilities || snap.characterAbilities || [];
        const abilityDetailMap = GM_getValue("initData_abilityDetailMap") || {};
        for (const abilityHrid of Object.values(loadout.abilityMap || {})) {
            if (!abilityHrid) continue;
            const level = characterAbilities.find(item => item.abilityHrid === abilityHrid)?.level ?? 0;
            if (abilityDetailMap[abilityHrid]?.isSpecialAbility) {
                abilities[0] = { abilityHrid, level };
            }
            else if (normalIndex <= 4) {
                abilities[normalIndex++] = { abilityHrid, level };
            }
        }
        // 房屋（houseRoomHrid → 等级）
        const houseRooms = {};
        for (const house of Object.values(state.characterHouseRoomMap || snap.characterHouseRoomMap || {})) {
            if (house?.houseRoomHrid) houseRooms[house.houseRoomHrid] = house.level;
        }
        // 成就（achievementHrid → 是否完成）
        const achievements = {};
        for (const achievement of Object.values(state.characterAchievements || snap.characterAchievements || [])) {
            achievements[achievement.achievementHrid] = achievement.isCompleted;
        }
        // 公会增益（guildBuffHrid → 等级）
        const guildBuffs = {};
        for (const guildBuff of Object.values(state.characterGuildBuffMap || snap.characterGuildBuffMap || {})) {
            guildBuffs[guildBuff.guildBuffHrid] = guildBuff.level;
        }
        // 迷宫（characterInfo 中的 5 项等级）
        const labyrinth = {};
        for (const key of ['labyrinthCombatDamageLevel', 'labyrinthAttackSpeedLevel', 'labyrinthCastSpeedLevel', 'labyrinthCriticalRateLevel', 'labyrinthExperienceLevel']) {
            labyrinth[key] = state.characterInfo?.[key] ?? snap.characterInfo?.[key] ?? 0;
        }
        return {
            player,
            slottedTalismans: readGameSlottedTalismans({characterTalismanMap:state.characterTalismanMap || state.characterTalismans || snap.characterTalismans},loadout),
            food,
            drinks,
            abilities,
            triggerMap: { ...(loadout.abilityCombatTriggersMap || {}), ...(loadout.consumableCombatTriggersMap || {}) },
            houseRooms,
            achievements,
            guildBuffs,
            labyrinth,
        };
    }
    function parseNetworkClipboardAddress(text) {
        const input = String(text || '').trim();
        if (!/^https:\/\/clipboard\.im(?:[\/:?#]|$)/i.test(input)) return null;
        let url;
        try { url = new URL(input); } catch (_) { throw new Error('网络剪贴板地址无效'); }
        if (url.origin !== 'https://clipboard.im' || url.username || url.password || url.port) throw new Error('仅支持 https://clipboard.im/ 的剪贴板链接');
        let parts;
        try { parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent); }
        catch (_) { throw new Error('网络剪贴板地址无效'); }
        if (parts.length === 2 && /^[a-z]{2}(?:-[A-Za-z]{2,4})?$/.test(parts[0])) parts.shift();
        if (parts.length !== 1 || !/^[A-Za-z0-9]{5,32}$/.test(parts[0])) throw new Error('请复制具体的网络剪贴板链接，例如 https://clipboard.im/myitems');
        return 'https://clipboard.im/api/clipboard/' + encodeURIComponent(parts[0]);
    }
    function promptNetworkClipboardPassword() {
        return new Promise((resolve, reject) => {
            const overlay = document.createElement('div');
            overlay.style.cssText = 'position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.4)';
            const box = document.createElement('form');
            box.style.cssText = 'background:#fff;color:#152334;border-radius:8px;padding:20px;width:360px;max-width:92vw';
            box.setAttribute('role','dialog'); box.setAttribute('aria-modal','true');
            const label = document.createElement('label');
            label.textContent = '网络剪贴板需要密码';
            const input = document.createElement('input');
            input.type = 'password'; input.autocomplete = 'off'; input.required = true;
            input.style.cssText = 'display:block;width:100%;box-sizing:border-box;margin:12px 0;padding:8px';
            label.appendChild(input); box.appendChild(label);
            const confirm = document.createElement('button'); confirm.type = 'submit'; confirm.textContent = '读取';
            const cancel = document.createElement('button'); cancel.type = 'button'; cancel.textContent = '取消';
            cancel.style.marginLeft = '8px';
            const finish = (error,value) => {input.value='';overlay.remove();document.removeEventListener('keydown',onKey);if(error)reject(error);else resolve(value);};
            const onKey = event => {if(event.key==='Escape'){event.preventDefault();finish(new Error('已取消读取网络剪贴板'));}};
            box.addEventListener('submit',event=>{event.preventDefault();finish(null,input.value);});
            cancel.addEventListener('click',()=>finish(new Error('已取消读取网络剪贴板')));
            box.appendChild(confirm);box.appendChild(cancel);overlay.appendChild(box);document.body.appendChild(overlay);
            document.addEventListener('keydown',onKey);input.focus();
        });
    }
    function requestNetworkClipboard(api, password = '') {
        return new Promise((resolve,reject) => {
            if (typeof GM_xmlhttpRequest !== 'function') {reject(new Error('缺少网络剪贴板访问权限，请重新安装最新版脚本'));return;}
            GM_xmlhttpRequest({method:'GET',url:api,anonymous:true,timeout:20000,redirect:'error',
                headers:{Accept:'application/json',...(password?{Authorization:'Bearer '+password}:{})},
                onload:response=>{
                    try {
                        if (response.finalUrl && new URL(response.finalUrl).origin !== 'https://clipboard.im') throw new Error('网络剪贴板发生意外跳转，已停止读取');
                        if (response.status===401 || response.status===403) {const error=new Error('网络剪贴板需要密码或密码不正确');error.needsPassword=true;throw error;}
                        if (response.status<200 || response.status>=300) throw new Error('网络剪贴板读取失败（HTTP '+response.status+'）');
                        const board=JSON.parse(response.responseText);
                        if (!board || board.redirect) throw new Error('网络剪贴板尚无数据或地址已更改，请核对链接');
                        if (board.has_password && !Array.isArray(board.files)) {const error=new Error('网络剪贴板需要密码或密码不正确');error.needsPassword=true;throw error;}
                        if (typeof board.text_content!=='string' || !board.text_content.trim()) throw new Error('网络剪贴板没有可读取的文字数据');
                        resolve(board.text_content.trim());
                    } catch(error) {reject(error);}
                },
                onerror:()=>reject(new Error('无法连接网络剪贴板，请检查网络和脚本访问权限')),
                ontimeout:()=>reject(new Error('读取网络剪贴板超时，请稍后重试')),
                onabort:()=>reject(new Error('已取消读取网络剪贴板')),
            });
        });
    }
    async function readSimulatorClipboardText() {
        const text = await navigator.clipboard.readText();
        const api = parseNetworkClipboardAddress(text);
        if (!api) return text;
        try { return await requestNetworkClipboard(api); }
        catch(error) {
            if (!error.needsPassword) throw error;
            let password = await promptNetworkClipboardPassword();
            try {return await requestNetworkClipboard(api,password);}
            finally {password='';}
        }
    }
    async function writeClipboard(text) {
        if (typeof GM_setClipboard === 'function') { GM_setClipboard(text, 'text'); return; }
        if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(text); return; }
        const textarea = document.createElement('textarea');
        textarea.value = text;
        textarea.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
        document.body.appendChild(textarea);
        textarea.select();
        try {
            if (!document.execCommand('copy')) throw new Error('复制失败，请允许剪贴板权限后重试');
        } finally { textarea.remove(); }
    }
    function showLoadoutToast(message, type = 'success', duration = 2500, reminder = '') {
        const el = document.createElement('div');
        el.textContent = message;
        if (reminder) {
            const warning = document.createElement('span');
            warning.textContent = reminder;
            warning.style.cssText = 'display:block;color:#ff3030;font-weight:700;text-shadow:0 1px 2px rgba(0,0,0,.7)';
            el.appendChild(warning);
        }
        el.style.cssText = 'position:fixed;top:16px;right:16px;z-index:2147483646;padding:10px 16px;border-radius:8px;'
            + 'color:#fff;font-size:14px;box-shadow:0 4px 12px rgba(0,0,0,.25);background:'
            + (type === 'error' ? '#d9534f' : '#28a745');
        document.body.appendChild(el);
        el.style.whiteSpace = 'pre-line';
        el.style.maxWidth = 'min(480px, calc(100vw - 32px))';
        el.style.maxHeight = '60vh';
        el.style.overflowY = 'auto';
        setTimeout(() => el.remove(), duration);
    }
    // ── 配装页《导入模拟器数据》：把剪贴板里的模拟器 JSON 逐槽位写进当前选中的配装 ──
    function sendLoadoutSlotUpdate(loadoutId, slotType, slotKey, itemIdentifier, combatTriggers, sendUpdate) {
        if (typeof sendUpdate !== 'function') throw new Error('未找到游戏原生配装保存接口，请刷新游戏后重试；未发送改动');
        const slotUpdate = {
            id: loadoutId,
            slotType: slotType,
            slotKey: slotKey,
            itemIdentifier: itemIdentifier,
        };
        if (combatTriggers) slotUpdate.combatTriggers = combatTriggers;
        // 与原生装备选择器使用同一个保存入口，交由游戏处理连接及请求字段。
        sendUpdate(slotUpdate);
    }
    // 在角色所有配装的 wearableMap 里找「同 hrid 同强化」的现成 itemIdentifier（本身就是合法引用）
    function findIdentifierFromLoadouts(allLoadouts, itemHrid, enhancementLevel) {
        for (const lo of allLoadouts) {
            for (const hash of Object.values(lo.wearableMap || {})) {
                const parts = String(hash || "").split("::");
                if (parts.length === 4 && parts[2] === itemHrid && (Number(parts[3]) || 0) === Number(enhancementLevel || 0)) {
                    return hash;
                }
            }
        }
        return null;
    }
    // 从 init_character_data.characterItems 里找道具实例（同 hrid 优先同强化，其次最高强化）
    function findIdentifierFromItems(snapshot, itemHrid, enhancementLevel) {
        const items = getCollectionValues(snapshot.characterItems).filter(it => it.itemHrid === itemHrid);
        if (!items.length) return null;
        const exact = items.find(it => Number(it.enhancementLevel || 0) === Number(enhancementLevel || 0));
        const pick = exact || items.reduce((a, b) => ((b.enhancementLevel || 0) > (a.enhancementLevel || 0) ? b : a), items[0]);
        const iid = pick.id != null ? pick.id : pick.itemId;
        if (iid == null) return null;
        return `${iid}::${pick.itemLocationHrid || "/item_locations/inventory"}::${itemHrid}::${pick.enhancementLevel || 0}`;
    }
    function findIdentifierFromLiveItemMap(snapshot, itemHrid, enhancementLevel) {
        const map=snapshot.characterItemMap;
        if (!map || typeof map.entries!=='function') return null;
        for(const [identifier,item] of map.entries()) {
            if(typeof identifier!=='string' || item?.itemHrid!==itemHrid || Number(item.enhancementLevel||0)!==Number(enhancementLevel||0)) continue;
            const parsed=getItemByHash(identifier);
            if(parsed?.itemHrid===itemHrid && Number(parsed.enhancementLevel||0)===Number(enhancementLevel||0)) return identifier;
        }
        return null;
    }
    function sleep(ms) { return new Promise(resolve => setTimeout(resolve, ms)); }
    let importSimInFlight = false;
    // 《导入模拟器数据》忽略的饰品槽位（仅指 Trinket；保持游戏配装现状，不导入也不清空）
    const IGNORED_EQUIPMENT_KEYWORDS = ["trinket"];
    function isIgnoredEquipmentSlot(slotKey) {
        const k = String(slotKey || "").toLowerCase();
        return IGNORED_EQUIPMENT_KEYWORDS.some(w => k.includes(w));
    }
    async function importSimulatorDataToLoadout() {
        if (importSimInFlight) { showLoadoutToast("正在导入中，请稍候", "error"); return; }
        importSimInFlight = true;
        try {
            await importSimulatorDataToLoadoutInner();
        } catch (error) {
            showLoadoutToast('导入失败：' + error.message, 'error', 8000);
        } finally {
            importSimInFlight = false;
        }
    }
    function readImportEquipmentMetadata() {
        let items = GM_getValue('initData_itemDetailMap', {}) || {};
        let types = GM_getValue('initData_equipmentTypeDetailMap', {}) || {};
        let abilities = GM_getValue('initData_abilityDetailMap', {}) || {};
        try {
            const data = JSON.parse(LZString.decompressFromUTF16(localStorage.getItem('initClientData')));
            if (data?.itemDetailMap) items = data.itemDetailMap;
            if (data?.equipmentTypeDetailMap) types = data.equipmentTypeDetailMap;
            if (data?.abilityDetailMap) abilities = data.abilityDetailMap;
        } catch (_) { /* 已缓存的游戏物品类型仍可用于校验。 */ }
        return {items, types, abilities};
    }
    function getDefaultImportCombatTriggers(key, slotType, metadata) {
        const detail = slotType === 'ability_trigger' ? metadata.abilities[key] : metadata.items[key]?.consumableDetail;
        const fail = () => new Error('无法获取「' + translateSelfComparisonName(key) + '」的游戏默认触发条件，请刷新游戏加载物品及技能数据后重试；本次导入未执行');
        if (!detail || typeof detail !== 'object' || Array.isArray(detail)) throw fail();
        // 游戏“重置为默认”使用 defaultCombatTriggers || []，并将 value 按整数解析。
        const defaults = detail.defaultCombatTriggers;
        if (defaults == null) return [];
        if (!Array.isArray(defaults) || defaults.some(t => !t || typeof t !== 'object'
            || !t.dependencyHrid || !t.conditionHrid || !t.comparatorHrid)) throw fail();
        return defaults.map(t => ({dependencyHrid:t.dependencyHrid,conditionHrid:t.conditionHrid,
            comparatorHrid:t.comparatorHrid,value:parseInt(t.value,10)||0}));
    }
    function resolveImportEquipmentLocation(itemHrid, allLoadouts, snapshot, metadata) {
        const detail = metadata.items[itemHrid]?.equipmentDetail;
        const type = detail?.type || detail?.typeHrid;
        const location = metadata.types[type]?.itemLocationHrid
            || (typeof type === 'string' && type.startsWith('/equipment_types/') ? type.replace('/equipment_types/','/item_locations/') : '');
        if (location) return location;
        // 老缓存没有物品类型时，只采用游戏配装或本人穿戴中唯一一致的槽位。
        const observed = new Set();
        for (const loadout of allLoadouts) for (const [slot,hash] of Object.entries(loadout.wearableMap || {})) {
            if (getItemByHash(hash)?.itemHrid === itemHrid) observed.add(slot);
        }
        for (const item of getCollectionValues(snapshot.characterItems)) {
            if (item.itemHrid === itemHrid && String(item.itemLocationHrid || '').startsWith('/item_locations/')
                && item.itemLocationHrid !== '/item_locations/inventory') observed.add(item.itemLocationHrid);
        }
        return observed.size === 1 ? [...observed][0] : '';
    }
    function buildTalismanImportPlan(target, payload, snapshot, metadata, equipmentUpdates) {
        const before=[],after=[],warnings=[];
        // 旧格式没有符石字段，保留历史设置；显式 [] 才表示清空。
        if (!Object.prototype.hasOwnProperty.call(payload,'slottedTalismans')) {
            if (Object.values(target.talismanIdMap || {}).some(Boolean)) warnings.push('旧数据未包含符石字段，已保留当前配装符石');
            return {before,after,warnings};
        }
        const raw=payload.slottedTalismans;
        const invalid=()=>new Error('符石数据格式错误：需要 1–3 号槽位及 G1–G6 词缀，本次导入未执行');
        if(!Array.isArray(raw)||raw.length>3)throw invalid();
        const slots=new Set();
        for(const t of raw) {
            const slot=Number(t?.slotIndex ?? 1);
            if(!t||typeof t!=='object'||!Number.isInteger(slot)||slot<1||slot>3||slots.has(slot)
                ||(t.talismanTypeHrid&&t.talismanTypeHrid!=='/talisman_types/combat')
                ||!Array.isArray(t.modifiers)||t.modifiers.length>4
                ||t.modifiers.some(m=>!m||typeof m.hrid!=='string'||!m.hrid.startsWith('/talisman_modifiers/')
                    ||!Number.isInteger(Number(m.grade ?? 1))||Number(m.grade ?? 1)<1||Number(m.grade ?? 1)>6))throw invalid();
            slots.add(slot);
        }
        const desired=normalizeSimulatorTalismans(raw);
        const owned=getCollectionValues(snapshot.characterTalismanMap || snapshot.characterTalismans).filter(t=>t?.id);
        const used=new Set(),identifiers={};
        // 已在正确槽位的同属性符石优先，避免无意义的替换。
        for(const t of desired) {
            const id=target.talismanIdMap?.[t.slotIndex];
            const current=owned.find(item=>String(item.id)===String(id));
            if(current&&simulatorTalismanSignature(current)===simulatorTalismanSignature(t)&&!used.has(String(id))) {
                identifiers[t.slotIndex]=String(id);used.add(String(id));
            }
        }
        for(const t of desired) {
            if(identifiers[t.slotIndex])continue;
            const found=owned.find(item=>!used.has(String(item.id))&&simulatorTalismanSignature(item)===simulatorTalismanSignature(t));
            if(!found)throw new Error('符石槽 '+t.slotIndex+' 未找到类型及完整词缀匹配的本人符石（'
                +t.modifiers.map(m=>translateSelfComparisonName(m.hrid)+' G'+m.grade).join('，')+'），本次导入未执行');
            identifiers[t.slotIndex]=String(found.id);used.add(String(found.id));
        }
        // 先释放被移动或移除的符石，再换腰带和放入目标槽位，支持两个槽位互换。
        for(const [slot,id] of Object.entries(target.talismanIdMap || {}))if(id&&String(id)!==identifiers[slot]) {
            before.push({slotType:'talisman',slotKey:String(slot),itemIdentifier:''});
        }
        for(const [slot,id] of Object.entries(identifiers))if(String(target.talismanIdMap?.[slot] || '')!==id) {
            after.push({slotType:'talisman',slotKey:String(slot),itemIdentifier:id,talisman:desired.find(t=>String(t.slotIndex)===slot)});
        }
        const beltUpdate=equipmentUpdates.find(u=>u.slotType==='equipment'&&u.slotKey==='/item_locations/belt');
        const belt=getItemByHash(beltUpdate?beltUpdate.itemIdentifier:target.wearableMap?.['/item_locations/belt']);
        const beltDetail=metadata.items[belt?.itemHrid]?.equipmentDetail;
        if(after.length&&belt&&!beltDetail)throw new Error('无法读取本次配装腰带的符石容量，请刷新游戏后重试；本次导入未执行');
        const capacity=Number(beltDetail?.combatStats?.talismanSlots)||0;
        const locked=after.find(t=>Number(t.slotKey)>capacity);
        if(locked)throw new Error('符石槽 '+locked.slotKey+' 超过本次配装腰带开放的 '+capacity+' 个槽位，请选择可用的腰带或调整符石槽位；本次导入未执行');
        return {before,after,warnings};
    }
    function buildLoadoutImportPlan(target, payload, allLoadouts, snapshot) {
        const updates = [];
        const warnings = [];
        const metadata = readImportEquipmentMetadata();
        // 3a. 装备：先清空剪贴板里没有的槽位，再写入
        const payloadSlots = {};
        for (const eq of payload.player.equipment) {
            if (!eq?.itemLocationHrid || !eq.itemHrid || isIgnoredEquipmentSlot(eq.itemLocationHrid)) continue;
            const slot = resolveImportEquipmentLocation(eq.itemHrid, allLoadouts, snapshot, metadata) || eq.itemLocationHrid;
            if (isIgnoredEquipmentSlot(slot)) continue;
            if (slot !== eq.itemLocationHrid) warnings.push(translateSelfComparisonName(eq.itemHrid) + ' 槽位已校正：'
                + translateSelfComparisonName(eq.itemLocationHrid) + ' → ' + translateSelfComparisonName(slot));
            const previous = payloadSlots[slot];
            if (previous && (previous.itemHrid !== eq.itemHrid || Number(previous.enhancementLevel || 0) !== Number(eq.enhancementLevel || 0))) throw new Error('导入数据中' + translateSelfComparisonName(slot) + '存在多个冲突装备，未执行导入');
            payloadSlots[slot] = {...eq, itemLocationHrid:slot};
        }
        if (payloadSlots['/item_locations/two_hand'] && (payloadSlots['/item_locations/main_hand'] || payloadSlots['/item_locations/off_hand'])) throw new Error('导入数据同时包含双手武器和主手或副手装备，未执行导入');
        for (const loc of Object.keys(target.wearableMap || {})) {
            if (!payloadSlots[loc] && target.wearableMap[loc] && !isIgnoredEquipmentSlot(loc)) {
                updates.push({ slotType: "equipment", slotKey: loc, itemIdentifier: "" });
            }
        }
        for (const [loc, eq] of Object.entries(payloadSlots)) {
            if (isIgnoredEquipmentSlot(loc)) continue; // 饰品槽位忽略改动
            const curItem = getItemByHash(target.wearableMap?.[loc] || "");
            if (curItem && curItem.itemHrid === eq.itemHrid && Number(curItem.enhancementLevel || 0) === Number(eq.enhancementLevel || 0)) {
                continue; // 与当前配装一致，可忽略
            }
            const identifier = findIdentifierFromLiveItemMap(snapshot, eq.itemHrid, eq.enhancementLevel)
                || findIdentifierFromLoadouts(allLoadouts, eq.itemHrid, eq.enhancementLevel)
                || findIdentifierFromItems(snapshot, eq.itemHrid, eq.enhancementLevel);
            if (identifier) {
                const picked = getItemByHash(identifier);
                if (Number(picked?.enhancementLevel || 0) !== Number(eq.enhancementLevel || 0)) warnings.push(translateSelfComparisonName(eq.itemHrid) + ' 未找到 +' + Number(eq.enhancementLevel || 0) + '，使用现有 +' + Number(picked?.enhancementLevel || 0));
                if (!curItem || curItem.itemHrid !== picked?.itemHrid || Number(curItem.enhancementLevel || 0) !== Number(picked?.enhancementLevel || 0)) updates.push({ slotType: "equipment", slotKey: loc, itemIdentifier: identifier });
            } else warnings.push(translateSelfComparisonName(loc) + ' 缺少 ' + translateSelfComparisonName(eq.itemHrid));
        }
        // 3b. 技能书：payload 第 0 位=特殊技能，其余普通；写入当前配装对应键位
        const abilityDetailMap = GM_getValue("initData_abilityDetailMap") || {};
        const abilityKeys = Object.keys(target.abilityMap || {}).sort((a, b) => Number(a) - Number(b));
        let specialKey = null;
        for (const k of abilityKeys) {
            const cur = target.abilityMap[k];
            if (cur && abilityDetailMap[cur]?.isSpecialAbility) { specialKey = k; break; }
        }
        if (specialKey == null && abilityKeys.length) specialKey = abilityKeys[0];
        const normalKeys = abilityKeys.filter(k => k !== specialKey);
        const payloadAbilities = payload.abilities || [];
        const abilityUpdates = [];
        if (specialKey != null) {
            abilityUpdates.push({ key: specialKey, identifier: payloadAbilities[0]?.abilityHrid || "" });
        }
        normalKeys.forEach((k, idx) => {
            abilityUpdates.push({ key: k, identifier: payloadAbilities[idx + 1]?.abilityHrid || "" });
        });
        for (const au of abilityUpdates) {
            if ((target.abilityMap?.[au.key] || "") === au.identifier) continue; // 与当前配装一致，可忽略
            updates.push({ slotType: "ability", slotKey: au.key, itemIdentifier: au.identifier });
        }
        // 3c. 食物/饮料：按目标配装的槽位数写入，多出的槽清空
        const payloadFood = payload.food?.["/action_types/combat"] || [];
        const foodSlots = Math.max((target.foodItemHrids || []).length, payloadFood.length);
        for (let i = 0; i < foodSlots; i++) {
            const desired = payloadFood[i]?.itemHrid || "";
            if (((target.foodItemHrids || [])[i] || "") === desired) continue; // 与当前配装一致，可忽略
            updates.push({ slotType: "food", slotKey: String(i), itemIdentifier: desired });
        }
        const payloadDrinks = payload.drinks?.["/action_types/combat"] || [];
        const drinkSlots = Math.max((target.drinkItemHrids || []).length, payloadDrinks.length);
        for (let i = 0; i < drinkSlots; i++) {
            const desired = payloadDrinks[i]?.itemHrid || "";
            if (((target.drinkItemHrids || [])[i] || "") === desired) continue; // 与当前配装一致，可忽略
            updates.push({ slotType: "drink", slotKey: String(i), itemIdentifier: desired });
        }
        // 3d. 只更新本次所选技能、食物、饮料的条件，保留未使用项目的历史设置。
        const currentTriggers = Object.assign({}, target.abilityCombatTriggersMap || {}, target.consumableCombatTriggersMap || {});
        const desiredTriggers = payload.triggerMap || {};
        const payloadAbilityHrids = new Set(abilityUpdates.map(update => update.identifier).filter(Boolean));
        const payloadFoodHrids = new Set(payloadFood.map(f => f?.itemHrid).filter(Boolean));
        const payloadDrinkHrids = new Set(payloadDrinks.map(f => f?.itemHrid).filter(Boolean));
        const classifyTriggerKey = (key) => {
            if (payloadAbilityHrids.has(key)) return "ability_trigger";
            if (payloadFoodHrids.has(key)) return "food_trigger";
            return "drink_trigger";
        };
        // 兼容两种取值形态：直接是数组，或 { combatTriggers: [...] }
        const normalizeTriggers = (value) => {
            const arr = Array.isArray(value) ? value : (value && Array.isArray(value.combatTriggers) ? value.combatTriggers : null);
            if (!arr) return [];
            return arr.filter(t => t && (t.conditionHrid || t.dependencyHrid)).map(t => ({
                dependencyHrid: t.dependencyHrid || "",
                conditionHrid: t.conditionHrid || "",
                comparatorHrid: t.comparatorHrid || "",
                value: t.value,
            }));
        };
        const triggerSignature = (list) => list
            .map(t => [t.dependencyHrid, t.conditionHrid, t.comparatorHrid, String(t.value)].join("|"))
            .sort().join(";");
        const selectedTriggerKeys = new Set([...payloadAbilityHrids, ...payloadFoodHrids, ...payloadDrinkHrids]);
        for (const key of selectedTriggerKeys) {
            const raw = desiredTriggers[key];
            const useGameDefault = !Object.prototype.hasOwnProperty.call(desiredTriggers,key) || raw == null
                || (typeof raw === 'object' && !Array.isArray(raw) && Object.prototype.hasOwnProperty.call(raw,'combatTriggers') && raw.combatTriggers == null);
            if (!useGameDefault && !Array.isArray(raw) && !Array.isArray(raw?.combatTriggers)) throw new Error('「' + translateSelfComparisonName(key) + '」的触发条件格式错误，本次导入未执行');
            const desired = useGameDefault ? getDefaultImportCombatTriggers(key,classifyTriggerKey(key),metadata) : normalizeTriggers(raw);
            const current = normalizeTriggers(currentTriggers[key]);
            if (triggerSignature(desired) === triggerSignature(current)) continue; // 与当前配装一致，可忽略
            updates.push({
                slotType: classifyTriggerKey(key),
                slotKey: key,
                itemIdentifier: "",
                combatTriggers: desired,
                usingGameDefault: useGameDefault,
            });
        }
        const talismans=buildTalismanImportPlan(target,payload,snapshot,metadata,updates);
        updates.unshift(...talismans.before);
        updates.push(...talismans.after);
        warnings.push(...talismans.warnings);
        return {updates, warnings};
    }
    function readNativeLoadoutPanelAccess(panel) {
        const result = {};
        if (!panel) return result;
        const target = panel.wrappedJSObject || panel;
        try {
            for (const key of Reflect.ownKeys(target).filter(key => /^__react(?:Fiber|InternalInstance)\$/.test(String(key)))) {
                let hops = 0;
                for (let fiber = target[key]; fiber && hops++ < 200; fiber = fiber.return) {
                    const instance = fiber.stateNode;
                    const props = instance?.props || fiber.memoizedProps;
                    if (instance?.state?.selectedCharacterLoadoutId != null && props?.characterLoadoutDict && result.selectedId == null) {
                        result.selectedId = instance.state.selectedCharacterLoadoutId;
                        result.loadouts = props.characterLoadoutDict;
                    }
                    if (!result.sendUpdate && typeof props?.updateLoadoutSlotHandler === 'function') result.sendUpdate = update => props.updateLoadoutSlotHandler(update);
                }
            }
        } catch (_) { /* 下方仍可使用当前游戏页面的公开组件方法。 */ }
        return result;
    }
    function readSelectedImportLoadout() {
        const panel = document.querySelector(LOADOUT_COPY_SELECTORS.selectedLoadout);
        const details = panel?.querySelector(LOADOUT_COPY_SELECTORS.loadoutDetails);
        const name = getLoadoutName(details);
        const react = getLoadoutReactData(details);
        const host = getGameHost();
        const access = readNativeLoadoutPanelAccess(panel);
        const fromReact = getCollectionValues(access.loadouts || react?.characterLoadoutDict);
        const loadouts = fromReact.length ? fromReact : getCollectionValues(host?.state?.characterLoadoutDict || host?.state?.characterLoadoutMap);
        const target = access.selectedId != null ? loadouts.find(item => String(item?.id ?? item?.characterLoadoutId) === String(access.selectedId)) : loadouts.find(item => item?.name === name);
        if (!target || (target.id ?? target.characterLoadoutId) == null) throw new Error('未找到当前选中的配装');
        const sendUpdate = access.sendUpdate || (typeof host?.handleUpdateLoadoutSlot === 'function' ? update => host.handleUpdateLoadoutSlot(update) : null);
        return {target, loadouts, host, sendUpdate};
    }
    async function waitForLoadoutImportUpdate(owner, loadoutId, update) {
        for (let attempt=0;attempt<40;attempt++) {
            if (currentTabCharacter !== owner) throw new Error('角色已变化，已停止后续导入');
            let selected;
            try {selected=readSelectedImportLoadout();} catch (_) { /* 原生界面更新时可能短暂重新挂载。 */ }
            if (selected) {
                if (String(selected.target.id ?? selected.target.characterLoadoutId) !== String(loadoutId)) throw new Error('所选配装已变化，已停止后续导入');
                if (!importUpdateStillNeeded(selected.target,update)) return;
            }
            await sleep(200);
        }
        throw new Error('等待游戏确认保存超时，该项未确认生效，已停止后续导入');
    }
    function importUpdateStillNeeded(target, update) {
        if (update.slotType === 'talisman') return String(target.talismanIdMap?.[update.slotKey] || '') !== String(update.itemIdentifier || '');
        if (update.slotType === 'equipment') {
            const current = getItemByHash(target.wearableMap?.[update.slotKey] || '');
            const desired = getItemByHash(update.itemIdentifier);
            return (current?.itemHrid || '') !== (desired?.itemHrid || '')
                || Number(current?.enhancementLevel || 0) !== Number(desired?.enhancementLevel || 0);
        }
        if (update.slotType === 'ability') return (target.abilityMap?.[update.slotKey] || '') !== update.itemIdentifier;
        if (update.slotType === 'food' || update.slotType === 'drink') return ((update.slotType === 'food' ? target.foodItemHrids : target.drinkItemHrids)?.[update.slotKey] || '') !== update.itemIdentifier;
        const triggers = {...target.abilityCombatTriggersMap, ...target.consumableCombatTriggersMap};
        const signature = value => (Array.isArray(value) ? value : value?.combatTriggers || []).map(t =>
            [t.dependencyHrid || '',t.conditionHrid || '',t.comparatorHrid || '',String(t.value)].join('|')).sort().join(';');
        return signature(triggers[update.slotKey]) !== signature(update.combatTriggers);
    }
    function describeLoadoutImportUpdate(target, update) {
        if (update.slotType === 'talisman') return '符石槽 ' + update.slotKey + '：'
            + (update.itemIdentifier ? (update.talisman?.modifiers || []).map(m=>translateSelfComparisonName(m.hrid)+' G'+m.grade).join('，') || '放入匹配符石' : '移除符石');
        const item = value => {
            const parsed = getItemByHash(value);
            return parsed ? translateSelfComparisonName(parsed.itemHrid) + ' +' + Number(parsed.enhancementLevel || 0) : '空';
        };
        const named = value => value ? translateSelfComparisonName(value) : '空';
        if (update.slotType === 'equipment') return translateSelfComparisonName(update.slotKey) + '：' + item(target.wearableMap?.[update.slotKey]) + ' → ' + item(update.itemIdentifier);
        if (update.slotType === 'ability') return '技能槽 ' + (Number(update.slotKey) + 1) + '：' + named(target.abilityMap?.[update.slotKey]) + ' → ' + named(update.itemIdentifier);
        if (update.slotType === 'food' || update.slotType === 'drink') {
            const values = update.slotType === 'food' ? target.foodItemHrids : target.drinkItemHrids;
            return (update.slotType === 'food' ? '食物槽 ' : '饮料槽 ') + (Number(update.slotKey) + 1) + '：' + named(values?.[update.slotKey]) + ' → ' + named(update.itemIdentifier);
        }
        return named(update.slotKey) + ' 触发条件 → ' + formatCompactCombatTriggers(update.combatTriggers)
            + (update.usingGameDefault ? '（游戏默认）' : '');
    }
    function invalidateImportedComparisonCache(owner, loadoutId) {
        if (typeof GM_listValues !== 'function') return;
        for (const key of GM_listValues()) {
            if (!String(key).startsWith('mwi_importer_owned_comparison_v1:')) continue;
            const cached = parseCachedObject(key);
            if (cached?._mwiOwnerName !== owner || cached?.profile?.sharableCharacter?.name !== owner
                || (loadoutId != null && String(cached._mwiPartyLoadoutId) !== String(loadoutId))) continue;
            if (typeof GM_deleteValue === 'function') GM_deleteValue(key);
            else GM_setValue(key, null);
        }
    }
    async function importSimulatorDataToLoadoutInner() {
        const owner = currentTabCharacter;
        if (!owner) throw new Error('当前角色尚未加载完成，请刷新游戏后重试');
        const initial = readSelectedImportLoadout();
        const targetId = initial.target.id ?? initial.target.characterLoadoutId;
        const payload = await readSimulatorClipboardJSON();
        if (!Array.isArray(payload?.player?.equipment)) throw new Error('剪贴板内容不是单人模拟器导入数据');
        // 读取剪贴板后重新读取当前配装，避免等待期间切换配装或角色。
        const selected = readSelectedImportLoadout();
        if (currentTabCharacter !== owner || String(selected.target.id ?? selected.target.characterLoadoutId) !== String(targetId)) throw new Error('当前角色或所选配装已变化，请重新导入');
        const own = getCharacterSnapshot(owner) || {};
        const state = selected.host?.state;
        const ownState = state?.character?.name === owner ? state : {};
        const snapshot = {...own, ...ownState, characterItems:getCollectionValues(ownState.characterItems || ownState.characterItemMap || own.characterItems)};
        const target = JSON.parse(JSON.stringify(selected.target));
        const {updates, warnings} = buildLoadoutImportPlan(target, payload, selected.loadouts, snapshot);
        if (!updates.length) {
            showLoadoutToast(warnings.length ? '没有可执行的配装改动。\n提醒：' + warnings.join('；') : '配装与剪贴板一致，无需改动', warnings.length ? 'error' : 'success', warnings.length ? 10000 : 2500);
            return;
        }
        const changes = [];
        let pendingChange = '';
        try {
            for (const update of updates) {
                if (changes.length) await sleep(500 + Math.floor(Math.random() * 1000));
                const latestSelection = readSelectedImportLoadout();
                const latest = latestSelection.target;
                if (currentTabCharacter !== owner || String(latest.id ?? latest.characterLoadoutId) !== String(targetId)) throw new Error('角色或所选配装已变化，已停止后续导入');
                if (!importUpdateStillNeeded(latest, update)) continue;
                const description = describeLoadoutImportUpdate(latest, update);
                sendLoadoutSlotUpdate(targetId, update.slotType, update.slotKey, update.itemIdentifier, update.combatTriggers, latestSelection.sendUpdate);
                pendingChange = description;
                invalidateImportedComparisonCache(owner, targetId);
                await waitForLoadoutImportUpdate(owner,targetId,update);
                changes.push(description);
                pendingChange = '';
            }
        } catch (error) {
            showLoadoutToast('导入中止：' + error.message + (changes.length ? '\n已确认保存的改动：\n' + changes.join('\n') : '')
                + (pendingChange ? '\n已提交但未确认：\n' + pendingChange : ''), 'error', 15000);
            return;
        }
        showLoadoutToast((changes.length ? '配装「' + target.name + '」已确认保存 ' + changes.length + ' 项改动：\n' + changes.join('\n') : '当前配装已一致，无需改动')
            + (warnings.length ? '\n提醒：' + warnings.join('；') : ''), 'success', changes.length || warnings.length ? 15000 : 2500);
    }
    async function copyCombatSimulatorData() {
        try {
            const {target:loadout,host} = readSelectedImportLoadout();
            // 优先按原生所选配装 ID 读取，避免重名配装导出错对象。
            const snapshot = getCharacterSnapshot(currentTabCharacter) || {};
            const data = convertCombatSimulatorData(loadout, snapshot, host?.state || {});
            const payload = JSON.stringify(withSimulatorCharacterIdentity(data,resolveSimulatorCharacterIdentity(data.player.name,snapshot),0));
            await writeClipboard(payload);
            showLoadoutToast('已复制战斗模拟器数据');
        }
        catch (error) {
            console.error('[MWI-Importer] 复制失败:', error);
            showLoadoutToast('复制失败: ' + (error?.message || error), 'error');
        }
    }

    // 在隔离的 Worker 中把单人/组队导出数据还原成 shykai 的战斗对象。
    function runePlayerDTO(data,index,labyrinth) {
        const p=data.player, dto={hrid:'player'+(index+1),equipment:{},houseRooms:{},guildBuffs:{},
            achievements:data.achievements||{},labyrinthUpgrades:{},slottedTalismans:data.slottedTalismans||[],debuffOnLevelGap:0};
        for(const key of ['stamina','intelligence','attack','melee','defense','ranged','magic']){
            const level=Number(p[key+'Level']);
            if(!Number.isInteger(level)||level<1||level>1000) throw Error('成员 '+(index+1)+' 的战斗等级缺失或无效，请重新读取资料');
            dto[key+'Level']=level;
        }
        const {staminaLevel:s,intelligenceLevel:i,defenseLevel:d,attackLevel:a,meleeLevel:m,rangedLevel:r,magicLevel:g}=dto;
        dto.combatLevel=0.1*(s+i+d+a+Math.max(m,r,g))+0.5*Math.max(a,d,m,r,g);
        for(const eq of p.equipment||[]){
            if(!eq?.itemHrid||eq.itemLocationHrid==='/item_locations/trinket')continue;
            const meta=itemDetailMap[eq.itemHrid]?.equipmentDetail;
            if(!meta)throw Error('当前模拟引擎缺少装备 '+eq.itemHrid);
            const lv=Number(eq.enhancementLevel??0);
            if(!Number.isInteger(lv)||lv<0||lv>20)throw Error('装备强化等级无效 '+eq.itemHrid);
            if(dto.equipment[meta.type])throw Error('同一部位存在多件装备 '+eq.itemHrid);
            dto.equipment[meta.type]={hrid:eq.itemHrid,enhancementLevel:lv};
        }
        if(dto.equipment['/equipment_types/two_hand']&&(dto.equipment['/equipment_types/off_hand']||dto.equipment['/equipment_types/main_hand']))throw Error('双手装备和主副手冲突，请检查配装');
        for(const [k,v] of Object.entries(data.houseRooms||{}))if(v>0&&houseRoomDetailMap[k])dto.houseRooms[k]=Number(v);
        for(const [k,v] of Object.entries(data.guildBuffs||{}))if(v>0&&guildBuffDetailMap[k]&&!k.endsWith('_skilling'))dto.guildBuffs[k]=Number(v);
        const conditions=(key,detail)=>{
            const raw=data.triggerMap?.[key];
            const list=(Array.isArray(raw)?raw:raw?.combatTriggers)??detail.defaultCombatTriggers??[];
            if(!Array.isArray(list))throw Error('触发条件格式错误 '+key);
            return list.map(t=>({...t,value:Number(t.value)||0}));
        };
        if(labyrinth){
            // shykai 迷宫不使用普通消耗品，五项迷宫升级只在这里生效。
            const keys={attack_speed:'AttackSpeed',cast_speed:'CastSpeed',combat_damage:'CombatDamage',
                critical_rate:'CriticalRate',experience:'Experience'};
            for(const [type,key] of Object.entries(keys)){
                const level=Number(data.labyrinth?.['labyrinth'+key+'Level']??0);
                if(!Number.isInteger(level)||level<0||level>12)throw Error('迷宫升级等级无效 '+key);
                if(level)dto.labyrinthUpgrades['/buff_uniques/labyrinth_upgrade_'+type]=level;
            }
        }
        const pouch=itemDetailMap[dto.equipment['/equipment_types/pouch']?.hrid]?.equipmentDetail?.combatStats;
        for(const field of ['food','drinks']){
            if(labyrinth){dto[field]=[];continue;}
            const count=1+Number(pouch?.[field==='food'?'foodSlots':'drinkSlots']||0);
            dto[field]=Array.from({length:3},(_,j)=>{
                const item=data[field]?.['/action_types/combat']?.[j];
                const hrid=typeof item==='string'?item:item?.itemHrid;
                if(!hrid||j>=count)return null;
                const detail=itemDetailMap[hrid]?.consumableDetail;
                if(!detail)throw Error('当前模拟引擎缺少消耗品 '+hrid);
                return {hrid,triggers:conditions(hrid,detail)};
            });
        }
        const abilities=Array.from(data.abilities||[]);
        if(abilities.length===4&&!abilityDetailMap[abilities[0]?.abilityHrid]?.isSpecialAbility)abilities.unshift(null);
        dto.abilities=Array.from({length:5},(_,j)=>{
            const ab=abilities[j],hrid=ab?.abilityHrid;
            if(!hrid||i<abilitySlotsLevelRequirementList[j+1])return null;
            const detail=abilityDetailMap[hrid];
            if(!detail)throw Error('当前模拟引擎缺少技能 '+hrid);
            if(!(Number(ab.level)>0))throw Error('未获取技能等级 '+hrid+'，请重新读取配装');
            return {hrid,level:Number(ab.level),triggers:conditions(hrid,detail)};
        });
        return dto;
    }
    function runeCreatePlayer(dto,zone,labyrinth){
        const player=Player.createFromDTO(dto);
        player.zoneBuffs=zone?.buffs||labyrinth?.buffs||[];
        player.extraBuffs=[];
        return player;
    }
    // 每次读取一份配装，只在独立的准备 Worker 中计算一次。此玩家不会再进战斗，
    // 避免重复叠加常驻增益，也不引入吃喝、队友技能、临时减益或候选词条。
    function runeDummyProfile(member,index){
        const weapon=runeWeaponProfile(member);
        const player=runeCreatePlayer(runePlayerDTO(member,index,null));
        player.generatePermanentBuffs();
        player.reset(0);
        const details=player.combatDetails,stats=details.combatStats;
        const style=stats.combatStyleHrid.split('/').pop();
        const element=stats.damageType.split('/').pop();
        const defense=['water','nature','fire'].includes(element)?element:'armor';
        const shield=!!weapon?.defensive,hammer=!!weapon&&!shield&&style==='smash';
        const hitRates=style==='ranged'?[93,85,70]:hammer?[83,75,60]:[88,80,65];
        const retentionRates=[90,75,60,45];
        const evasionName=style==='magic'?'魔法闪避':style==='ranged'?'远程闪避':'近战闪避';
        const resistanceName={armor:'护甲',fire:'火系抗性',water:'水系抗性',nature:'自然抗性'}[defense];
        const accuracyName={stab:'刺击精准',slash:'劈砍精准',smash:'敲击精准',ranged:'远程精准',magic:'魔法精准'}[style];
        // 反解核心的命中率和非暴击直伤减免公式。穿透为小数，暴击专属破甲不计入。
        const evade=(key,hit)=>details[key+'AccuracyRating']*Math.pow((100-hit)/hit,1/1.4);
        const penetration=key=>Math.max(0,stats[key+'Penetration']||0);
        const resist=(key,keep)=>100*(100-keep)/keep*(1+penetration(key));
        const evasions=hitRates.map(hit=>evade(style,hit));
        const resistances=retentionRates.map(keep=>resist(defense,keep));
        // 混合伤害的其他部位按各自精准、穿透取中档。
        const otherEvasion={},otherResistance={};
        for(const key of ['stab','slash','smash','ranged','magic']){
            if(key!==style)otherEvasion[key]=evade(key,key==='ranged'?85:80);
        }
        for(const key of ['armor','water','fire','nature']){
            if(key!==defense)otherResistance[key]=resist(key,retentionRates[1]);
        }
        if(![...evasions,...resistances,...Object.values(otherEvasion),...Object.values(otherResistance)].every(x=>Number.isFinite(x)&&x>0)){
            throw Error('成员 '+(index+1)+' 的精准或穿透数据无效，请重新读取配装');
        }
        return {style,defense,shield,hammer,evasionName,resistanceName,accuracyName,
            accuracy:details[style+'AccuracyRating'],penetration:penetration(defense),
            hitRates,retentionRates,evasions,resistances,otherEvasion,otherResistance};
    }
    // 只在准备假人时建立一次普通怪物面板，队伍成员共用。单怪地图可直接取得各难度的指定怪物。
    function runeDummyMonsterPool(){
        const pool=[];
        for(const action of Object.values(actionDetailMap)){
            const info=action.combatZoneInfo,spawn=info?.fightInfo?.randomSpawnInfo;
            if(info?.isDungeon||spawn?.maxSpawnCount!==1||spawn.spawns?.length!==1)continue;
            const meta=combatMonsterDetailMap[spawn.spawns[0].combatMonsterHrid];
            if(!meta||meta.isBoss||meta.isGuildMonster||meta.isLabyrinthMonster)continue;
            for(let tier=0;tier<=action.maxDifficulty;tier++){
                const [monster]=new Zone(action.hrid,tier).getRandomEncounter();
                monster.updateCombatDetails();
                pool.push({zone:action.hrid,name:meta.name,tier,stats:monster.combatDetails});
            }
        }
        return pool;
    }
    function runeDummyReferences(profile,pool){
        const {style,defense,accuracy,penetration}=profile;
        const resistanceKey={armor:'totalArmor',water:'totalWaterResistance',fire:'totalFireResistance',nature:'totalNatureResistance'}[defense];
        // 闪避和抗性量纲不同，换算成同一配装的命中率、非暴击伤害保留率后等权比较。
        const hit=e=>1/(1+Math.pow(e/accuracy,1.4));
        const keep=r=>r<0?1-r/100:100/(100+r/(1+penetration));
        const candidates=[];
        for(const {zone,name,tier,stats} of pool){
            const evasion=stats[style+'EvasionRating'],resistance=stats[resistanceKey],hp=stats.maxHitpoints;
            if(!Number.isFinite(evasion)||evasion<0||!Number.isFinite(resistance)||!Number.isSafeInteger(hp)||hp<=0)continue;
            candidates.push({zone,name,tier,evasion,resistance,maxHitpoints:hp,hit:hit(evasion),keep:keep(resistance)});
        }
        if(!candidates.length)throw Error('当前模拟引擎缺少可匹配的普通怪物数据');
        // 相同面板可能对应多种生命值。并列时取中间偏低的一只，确保生命值来自实际怪物。
        candidates.sort((a,b)=>a.maxHitpoints-b.maxHitpoints||a.tier-b.tier||a.zone.localeCompare(b.zone));
        return profile.evasions.map(e=>profile.resistances.map(r=>{
            const targetHit=hit(e),targetKeep=keep(r),nearest=[];
            let best=Infinity;
            for(const monster of candidates){
                const distance=(monster.hit-targetHit)**2+(monster.keep-targetKeep)**2;
                if(distance<best){best=distance;nearest.length=0;}
                if(distance===best)nearest.push(monster);
            }
            return nearest[Math.floor((nearest.length-1)/2)];
        }));
    }
    function runeDummySimulator(players,settings,weapon){
        const {evasion,resistance,maxHitpoints,maxSpawnCount}=settings;
        if(maxSpawnCount!==4&&maxSpawnCount!==5)throw Error('假人每波数量无效');
        if(!Number.isSafeInteger(maxHitpoints)||maxHitpoints<=0)throw Error('假人生命值无效');
        const attack=weapon?.defensive?settings.attack:'none';
        if(!['none','melee','ranged','magic'].includes(attack))throw Error('假人攻击设置无效');

        // 同一轮分析的目标参数固定。只复用假人模板，每波独立构造战斗单位及技能。
        const last=runeDummySimulator.last;
        if(last?.attack===attack&&(last.settings===settings||last.key===JSON.stringify(settings))){
            last.settings=settings;
            return last.spawn(players);
        }
        let panel;
        class Dummy extends CombatUnit {
            constructor(slot){
                super();
                this.hrid='/monsters/training_dummy_'+(slot+1);
                this.isPlayer=false;
                this.enrageTime=Infinity;
                this.attackLevel=this.meleeLevel=this.rangedLevel=this.magicLevel=100;
                this.defenseLevel=90;
                // 核心会加上 10 + 防御等级的基础闪避和 0.2 × 防御等级的基础护甲、抗性。
                // 取固定的假人面板还原基础属性，保留战斗内减益及到期恢复。
                if(!panel)panel=this.createPanel();
                this.rotation=attack==='magic'?['fireball','entangle','water_strike'].map(k=>new Ability('/abilities/'+k,50,[])):[];
                this.abilities=this.rotation.length?[this.rotation[0]]:[];
            }
            createPanel(){
                const base={...this.combatDetails.combatStats,
                    // 引擎会另加耐力基础生命，面板配置的是最终生命上限。
                    maxHitpoints:maxHitpoints-10*(10+this.staminaLevel),
                    maxManapoints:1e9,threat:0,hpRegenPer10:0,mpRegenPer10:0,
                    combatStyleHrid:'/combat_styles/'+(attack==='melee'?'smash':attack==='none'?'smash':attack),
                    damageType:'/damage_types/physical',attackInterval:3e9};
                for(const style of ['stab','slash','smash','ranged','magic']){
                    const rating=evasion[style];
                    if(!Number.isFinite(rating)||rating<=0)throw Error('假人闪避值无效');
                    base[style+'Evasion']=rating/(10+this.defenseLevel)-1;
                }
                for(const type of ['armor','fire','water','nature']){
                    const rating=resistance[type];
                    if(!Number.isFinite(rating)||rating<=0)throw Error('假人防御值无效');
                    base[type==='armor'?type:type+'Resistance']=rating-0.2*this.defenseLevel;
                }
                return CombatUnit.createPanel(base);
            }
            updateCombatDetails(){
                this.refreshPanel(panel);
            }
            resetCooldowns(){
                for(const spell of this.rotation)spell.lastUsed=Number.MIN_SAFE_INTEGER;
            }
        }
        class DummySimulator extends CombatSimulator {
            processEnrageTickEvent(){} // 长时间测试保持假人的基础属性不变。
            addNextAttackEvent(unit){
                if(!unit.isPlayer){
                    if(attack==='none'||unit.isStunned||!this.players.some(p=>p.combatDetails.currentHitpoints>0))return;
                    // 三个法术均无冷却。沉默时等待解除，不能回落到普通攻击。
                    if(attack==='magic'&&(unit.isSilenced||!this.canUseAbility(unit,unit.abilities[0],false)))return;
                }
                super.addNextAttackEvent(unit);
            }
            processSilenceExpirationEvent(event){
                super.processSilenceExpirationEvent(event);
                if(!event.source.isPlayer&&attack==='magic')this.addNextAttackEvent(event.source);
            }
            tryUseAbility(unit,spell){
                if(!unit.isPlayer&&attack==='magic'){
                    if(unit.isSilenced||unit.isStunned||!this.canUseAbility(unit,spell,false))return false;
                    // 原引擎在本次结算结束前安排下一次施法。只有读条成功才轮换，打断后重试原技能。
                    unit.abilities[0]=unit.rotation[(unit.rotation.indexOf(spell)+1)%unit.rotation.length];
                }
                return super.tryUseAbility(unit,spell);
            }
        }
        // 清场 3 秒后由引擎重新取怪。使用每波的配对随机数，保证同轮各方案遇到相同数量。
        const zone={hrid:'dummy',isDungeon:false,difficultyTier:0,buffs:[],
            getRandomEncounter(){
                const minSpawnCount=3;
                const count=minSpawnCount+Math.floor(runeRandom()*(maxSpawnCount-minSpawnCount+1));
                return Array.from({length:count},(_,slot)=>new Dummy(slot));
            },
            failWave(){} // 同归于尽后引擎会调用此方法，假人没有副本波次需要回退。
        };
        const spawn=group=>new DummySimulator(group,zone,null);
        runeDummySimulator.last={settings,key:JSON.stringify(settings),attack,spawn};
        return spawn(players);
    }
    // 原配装和候选共享同一轮的随机条件。一次提前击杀或多打一次普攻，
    // 不应改变此后每一波的刷怪、其他角色的命中和暴击随机数。
    async function runePairedSimulation(sim,seconds,roundSeed){
        // 内嵌引擎的 runeRandom 使用 Worker 内的 runeSeed，不覆盖全局 Math.random。
        const savedSeed=runeSeed;
        runeSeed=roundSeed;
        let waveSeed=roundSeed,wave=0;
        const counts=[];
        function mix(x){
            x=Math.imul(x^(x>>>16),0x7feb352d);
            x=Math.imul(x^(x>>>15),0x846ca68b);
            return x^(x>>>16);
        }
        const start=sim.startNewEncounter;
        sim.startNewEncounter=function(){
            counts.length=0;
            runeSeed=waveSeed=mix(roundSeed^Math.imul(++wave,0x85ebca6b));
            return start.call(this);
        };
        // 两种结算方法均同步执行。按阵营、槽位和动作种类分别计数，结算后恢复场景随机流。
        function pairAction(method,skill){
            const execute=sim[method];
            sim[method]=function(input,ability){
                const unit=skill?input:input.source;
                const index=(unit.isPlayer?this.players:this.enemies)?.indexOf(unit)??-1;
                if(index<0)return execute.call(this,input,ability);
                const channel=index*4+(unit.isPlayer?0:2)+(skill?1:0);
                const ordinal=counts[channel]=(counts[channel]||0)+1;
                const saved=runeSeed;
                runeSeed=mix(waveSeed^Math.imul(channel+1,0x1b873593)^Math.imul(ordinal,0xc2b2ae35));
                try{return execute.call(this,input,ability);}
                finally{runeSeed=saved;}
            };
        }
        pairAction('processAutoAttackEvent',false);
        pairAction('tryUseAbility',true);
        try{return await sim.simulate(seconds*1e9);}
        finally{runeSeed=savedSeed;}
    }
    function runeDamage(result,id){
        return result.attacks[id]||0;
    }
    // 只在原配装首轮采样。单独的蓄水池随机流不会占用命中、暴击或刷怪的随机数。
    async function runeSampleFight(sim,player,seconds,seed,trace){
        const outgoing={seen:0,rows:[]},incoming={seen:0,rows:[]};
        const utils=r2; // 内嵌引擎的 CombatUtilities，普攻、技能和多目标逐次经过这里。
        const original=utils.processAttack;
        let state=seed^0x19660d;
        function snapshot(unit){
            return Object.assign(Object.create(unit),{
                combatDetails:{...unit.combatDetails,combatStats:{...unit.combatDetails.combatStats}},
                combatBuffs:{...unit.combatBuffs},isWeakened:unit.isWeakened,weakenPercentage:unit.weakenPercentage
            });
        }
        utils.processAttack=function(source,target,effect,...args){
            const bucket=source===player?outgoing:target===player?incoming:null;
            if(bucket&&!effect?.isEchoHit){
                const n=++bucket.seen;
                state=(Math.imul(state,1664525)+1013904223)>>>0;
                const i=n<=64?n-1:Math.floor(state/4294967296*n);
                if(i<64){
                    const skill=effect&&source.abilities?.find(a=>a?.abilityEffects?.includes(effect));
                    bucket.rows[i]={source:snapshot(source),target:snapshot(target),effect,cooldown:skill?.cooldownDuration>0};
                }
            }
            return original.call(this,source,target,effect,...args);
        };
        try{
            const result=await runePairedSimulation(sim,seconds,seed);
            const damage=sim.players.map(p=>runeDamage(result,p.hrid));
            const total=damage.reduce((a,b)=>a+b,0);
            const share=total?damage[sim.players.indexOf(player)]/total:1/sim.players.length;
            Object.assign(trace,{outgoing,incoming,result,player:snapshot(player),share});
            return result;
        }finally{utils.processAttack=original;}
    }
    // 对实战样本按内嵌核心的命中、暴击和减伤公式求期望。仅分配模拟轮次，不替代实战结算。
    function runeExpectedHit(source,target,effect){
        const a=source.combatDetails,b=target.combatDetails,s=a.combatStats;
        const style=(effect?.combatStyleHrid||s.combatStyleHrid).split('/').pop();
        const type=(effect?.damageType||s.damageType).split('/').pop();
        const breath=style==='dragonbreath',physical=type==='physical';
        let accuracy=breath?10+a.attackLevel:a[style+'AccuracyRating'];
        const evade=breath?10+b.defenseLevel:b[style+'EvasionRating'];
        accuracy*=1+(effect?.bonusAccuracyRatio||0);
        if(!breath&&source.isWeakened)accuracy*=1-source.weakenPercentage;
        const hit=accuracy>0?1/(1+Math.pow(Math.max(0,evade)/accuracy,1.4)):0;
        const crit=Math.min(1,Math.max(0,s.criticalRate+(style==='ranged'?0.3*hit:0)));
        const resistKey={physical:'totalArmor',fire:'totalFireResistance',water:'totalWaterResistance',
            nature:'totalNatureResistance',dragonbreath:'totalOverallResistance'}[type];
        const resist=b[resistKey]||0,pen=s[(physical?'armor':type)+'Penetration']||0;
        const reduction=(r,p)=>r<0?1-r/100:100/(100+r/(1+Math.max(0,p)));
        const flat=(effect?.damageFlat||0)+(effect?.armorDamageRatio||0)*a.totalArmor+
            (effect?.overallResistanceDamageRatio||0)*a.totalOverallResistance;
        const amp=1+(s[type+'Amplify']||0);
        const max=amp*((effect?.damageRatio??1)*(breath?10+a.attackLevel:a[style+'MaxDamage'])+flat);
        const min=breath?max/2:Math.max(amp*(1+flat),effect?0:max*s.consistency);
        const scale=(1+b.totalDamageTaken)*(1+(effect?(effect.ignoreAbilityDamage?0:s.abilityDamage):s.autoAttackDamage))*
            (1+s.smite*Math.min(1,b.maxHitpoints/10000))*(b.currentHitpoints<=b.maxHitpoints/2?1+s.finisher:1);
        // 假设普通伤害在上下限间均匀分布，末击按剩余生命封顶，仅计可转移的溢出。
        function capped(lo,hi){
            const hp=b.currentHitpoints;
            const excess=hp>=hi?0:hp<=lo?(lo+hi)/2-hp:(hi-hp)**2/(2*(hi-lo));
            return (lo+hi)/2-excess*(1-Math.min(1,s.overkill));
        }
        const factor=scale*reduction(resist,pen);
        const critical=max*(1+s.criticalDamage)*scale*reduction(resist,pen+s.shatter);
        const direct=hit*((1-crit)*capped(min*factor,max*factor)+crit*capped(critical,critical));
        return {direct,hit,type,resist,resistKey};
    }
    function runeTheory(trace,config,stones){
        const {outgoing,incoming,player,result}=trace;
        const talismans=stones.map(t=>Talisman.createFromDTO(t));
        // 让 Player 按真实腰带、品级、同名特殊词条覆盖和采样时的增益重新计算面板。
        let panelCache;
        function rebuild(unit){
            const copy=Object.create(unit);
            copy.combatDetails={...unit.combatDetails,combatStats:{...unit.combatDetails.combatStats}};
            copy.slottedTalismans=talismans;
            // 只在该候选的实战样本间复用，不能继承原角色的面板。
            copy._runePanel=panelCache;
            copy.updateCombatDetails();
            panelCache=copy._runePanel;
            return copy;
        }
        const changed=rebuild(player),panel=changed.combatDetails,stats=panel.combatStats;
        const id=player.hrid;
        const average=(bucket,fn)=>bucket.rows.reduce((sum,row)=>sum+fn(row),0)/Math.max(1,bucket.rows.length);
        const damage=average(outgoing,({source,target,effect,cooldown})=>{
            const actor=rebuild(source),s=actor.combatDetails.combatStats,old=source.combatDetails.combatStats;
            const {direct}=runeExpectedHit(actor,target,effect);
            if(!effect)return direct*old.attackInterval/s.attackInterval;
            // 速度和技能循环只估算边际收益。回响没有持续伤害，急速只影响有冷却的技能。
            const speed=(1+s.castSpeed)/(1+old.castSpeed);
            const frequency=cooldown?(100+s.abilityHaste)/(100+old.abilityHaste):1;
            return direct*(1+(effect.damageOverTimeRatio||0)+s.echo*0.5)*speed*frequency;
        })*outgoing.seen;
        let reflected=0;
        const taken=average(incoming,({source,target,effect})=>{
            const defender=rebuild(target),d=defender.combatDetails,s=d.combatStats;
            const {direct,hit,type,resist,resistKey}=runeExpectedHit(source,defender,effect);
            if(type!=='dragonbreath'){
                const physical=type==='physical',thorns=physical?s.physicalThorns:s.elementalThorns;
                const counterRes=source.combatDetails[resistKey]||0;
                const pen=s[(physical?'armor':type)+'Penetration']||0;
                reflected+=hit*d.defensiveMaxDamage*thorns*(1+resist/100)*(1+s[type+'Amplify'])*
                    0.5*100/(100+Math.max(0,counterRes)/(1+pen));
            }
            return direct*(1+(effect?.damageOverTimeRatio||0));
        });
        const out=(damage+reflected*incoming.seen/Math.max(1,incoming.rows.length))/(result.simulatedTime/1e9);
        const hp=panel.maxHitpoints;
        const durability=taken>0?hp/taken:0;
        let xp=0,income=0;
        if(config.goal==='xp'){
            const test=new CombatSimulator([changed],null,null).simResult;
            test.addExperienceGain(changed,1);
            xp=Object.values(test.experienceGained[id]||{}).reduce((a,b)=>a+b,0);
        }
        if(config.goal==='income'){
            const drops={...result,dropRateMultiplier:{[id]:1+stats.combatDropRate},rareFindMultiplier:{[id]:1+stats.combatRareFind}};
            income=runeIncome(drops,id,actionDetailMap[config.zone],config.prices,combatMonsterDetailMap,itemDetailMap,openableLootDropMap)??0;
        }
        return {out,durability,xp,income,share:trace.share,
            control:incoming.rows.some(({effect:e})=>e&&(e.stunChance||e.blindChance||e.silenceChance)),underAttack:taken>0,oom:!!result.playerRanOutOfMana?.[id],
            hpRegen:stats.hpRegenPer10,mpRegen:stats.mpRegenPer10,mana:panel.maxManapoints,
            fortify:stats.fortify,healing:stats.healingAmplify,tenacity:stats.tenacity,
            healUsed:player.abilities.some(a=>a?.abilityEffects.some(e=>e.effectType==='/ability_effect_types/heal'))};
    }
    async function runeFight(config,stones,seed,trace,panels){
        const lab=config.labyrinth,dummy=config.dummy;
        if(lab){
            if(config.team.length!==1||!combatMonsterDetailMap[config.zone]?.isLabyrinthMonster)throw Error('无效的迷宫战斗配置');
            if(!Number.isInteger(lab.roomLevel)||lab.roomLevel<20||lab.roomLevel>400)throw Error('怪物等级需为 20～400 的整数');
            if(lab.crates.some(k=>!labyrinthCrateDetailMap[k]))throw Error('当前模拟引擎缺少迷宫补给箱数据');
        }
        const labyrinth=lab?new Labyrinth(config.zone,lab.roomLevel,lab.crates):null;
        const zone=lab||dummy?null:new Zone(config.zone,config.tier);
        // Worker 收到的 config 在本轮分析中固定。DTO 是只读模板，技能冷却等状态每场重新创建。
        const data=config._runeTeam??config.team.map((member,i)=>runePlayerDTO(member,i,lab));
        const maxLevel=Math.max(...data.map(p=>p.combatLevel));

        const players=data.map((member,i)=>{
            const dto={...member};
            if(i===config.index)dto.slottedTalismans=stones;
            dto.debuffOnLevelGap=-Math.min(0.9,3*Math.max(0,maxLevel/dto.combatLevel-1.2));
            const player=runeCreatePlayer(dto,zone,labyrinth);
            if(panels?.[i])player._runePanel=panels[i];
            return player;
        });
        const sim=dummy?runeDummySimulator(players,dummy,runeWeaponProfile(config.team[config.index])):new CombatSimulator(players,zone,labyrinth);
        const result=trace?await runeSampleFight(sim,players[config.index],config.seconds,seed,trace):
            await runePairedSimulation(sim,config.seconds,seed);
        if(panels)players.forEach((p,i)=>{panels[i]=p._runePanel;});
        const id=players[config.index].hrid, hours=result.simulatedTime/3.6e12;
        const damage=runeDamage(result,id);
        const rates={dps:damage/(hours*3600),xp:Object.values(result.experienceGained[id]||{}).reduce((a,b)=>a+b,0)/hours,
            deaths:(result.deaths[id]||0)/hours,clear:(zone?.isDungeon?result.dungeonsCompleted:result.encounters)/hours};
        if(dummy){
            if(!(hours>0)||!Number.isFinite(rates.dps))throw Error('假人模拟结果异常');
            return {dps:rates.dps};
        }
        if(lab){
            if(!result.labyAttemptCount)throw Error('未能启动迷宫战斗');
            rates.winRate=100*result.encounters/result.labyAttemptCount;
        }else if(config.prices&&!zone.isDungeon){
            rates.income=runeIncome(result,id,actionDetailMap[config.zone],config.prices,combatMonsterDetailMap,itemDetailMap,openableLootDropMap);
            if(rates.income==null)throw Error('当前行情缺少必要报价，请切换优化目标后重试');
        }
        if(!(hours>0)||!Object.values(rates).every(Number.isFinite))throw Error('战斗结果异常，请核对角色与地图');
        return rates;
    }
    // 只在 Worker 里查 shykai 装备表，按引擎认定的部位识别所选成员的武器。
    function runeWeaponProfile(member){
        for(const eq of member.player.equipment){
            if(!eq?.itemHrid||eq.itemLocationHrid==='/item_locations/trinket')continue;
            const detail=itemDetailMap[eq.itemHrid]?.equipmentDetail;
            if(detail?.type!=='/equipment_types/main_hand'&&detail?.type!=='/equipment_types/two_hand')continue;
            const stats=detail.combatStats;
            return {style:stats?.combatStyleHrids?.[0],damageType:stats?.damageType,
                defensive:stats?.primaryTraining==='/skills/defense'||Number(stats?.defensiveDamage)>0};
        }
        return null;
    }
    function runeWorkerMain(){
        let config,weapon,trace;
        self.onmessage=async({data})=>{
            try{
                if(data.release){
                    config=weapon=trace=null;
                    return;
                }
                if(data.dummyTeam){
                    const kinds=data.dummyTeam.map(runeDummyProfile);
                    const pool=runeDummyMonsterPool();
                    for(const kind of kinds)kind.references=runeDummyReferences(kind,pool);
                    self.postMessage({kinds});return;
                }
                if(data.config){
                    config=data.config;
                    weapon=runeWeaponProfile(config.team[config.index]);
                    return;
                }
                if(data.estimate){
                    const estimates=data.estimate.map(stones=>runeTheory(trace,config,stones));
                    self.postMessage({result:estimates});
                    return;
                }
                config._runeTeam??=config.team.map((member,i)=>runePlayerDTO(member,i,config.labyrinth));
                if(data.seeds){
                    // 一批只有一个配装。各场独立创建战斗、角色、技能和随机流。
                    const result=[],panels=[];
                    for(const seed of data.seeds)result.push(await runeFight(config,data.stones,seed,null,panels));
                    self.postMessage({result,weapon});
                    weapon=undefined;
                    return;
                }
                if(data.capture)trace={};
                const result=await runeFight(config,data.stones,data.seed,data.capture?trace:null);
                // 随首场战斗一起返回，无需额外加载装备表或单独跑一场。
                self.postMessage({result,weapon});
                weapon=undefined;
            }catch(e){self.postMessage({error:e.message||String(e)});}
        };
    }
    // WORKER END
    /* 本地战斗引擎来自 https://github.com/shykai/MWICombatSimulatorTest/tree/00be8b7e16fe918a956cf8999dc1ddba1412d8de/src/combatsimulator
    Includes labyrinth.js, combatMonsterDetailMap and labyrinthCrateDetailMap. Bundled for offline use with simulation logs disabled. Original MIT notice above.
    ISC (package.json), Copyright (c) shykai and MWICombatSimulatorTest contributors.
    Permission to use, copy, modify, and/or distribute this software for any purpose with or without fee is hereby granted, provided that the above copyright notice and this permission notice appear in all copies.
    THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.
    heap-js
    BSD 3-Clause License

Copyright (c) 2017, Ignacio Lago
All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

* Redistributions of source code must retain the above copyright notice, this
  list of conditions and the following disclaimer.

* Redistributions in binary form must reproduce the above copyright notice,
  this list of conditions and the following disclaimer in the documentation
  and/or other materials provided with the distribution.

* Neither the name of the copyright holder nor the names of its
  contributors may be used to endorse or promote products derived from
  this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
 */
    // 离线核心针对符文模拟优化了面板复用、事件堆及同步结算。各 Worker 退出后释放缓存。
    function runeEngineGzip(){return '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';}
    async function runeEngineURL(){
        if(typeof Worker!=='function'||typeof DecompressionStream!=='function')throw Error('请使用支持后台 Worker 和 gzip 解压的新版浏览器');
        const bytes=Uint8Array.fromBase64?Uint8Array.fromBase64(runeEngineGzip()):
            Uint8Array.from(atob(runeEngineGzip()),c=>c.charCodeAt(0));
        const unpacked=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
        const source=await new Response(unpacked).arrayBuffer();
        const functions=[runePlayerDTO,runePairedSimulation,runeDamage,runeSampleFight,runeExpectedHit,runeTheory,
            runeFight,runeIncome,runeWeaponProfile,runeCreatePlayer,runeDummyProfile,
            runeDummyMonsterPool,runeDummyReferences,runeDummySimulator,runeWorkerMain].map(f=>f.toString()).join('\n');
        return URL.createObjectURL(new Blob([source,'\n',functions,'\nruneWorkerMain();'],{type:'application/javascript'}));
    }

    // 普通战斗按模拟击杀量估算掉落，掉落取买价，吃喝取卖价。缺行情和副本不参与收益排名。
    function runeIncome(result, id, zone, prices, monsters, items, loot) {
        const hours = result.simulatedTime / 3.6e12;
        if (!(hours > 0) || !prices || !Object.keys(prices).length || result.isDungeon || result.isLabyrinth
            || zone?.combatZoneInfo?.isDungeon || zone?.category === '/action_categories/combat/dungeons') return null;
        const tier = Number(result.difficultyTier ?? 0);
        const dropBonus = result.dropRateMultiplier?.[id] ?? 1;
        const rareBonus = result.rareFindMultiplier?.[id] ?? 1;
        const share = (1 + (result.debuffOnLevelGap?.[id] ?? 0)) * (1 + (result.combatDropQuantity?.[id] ?? 0)) / (result.numberOfPlayers || 1);
        const mean = drop => (drop.minCount + drop.maxCount) / 2;
        function price(hrid, cost = false) {
            if (hrid === '/items/coin') return 1;
            const quote = prices[hrid]?.['0'];
            const primary = cost ? quote?.a : quote?.b;
            const fallback = cost ? quote?.b : quote?.a;
            return Number(primary > 0 ? primary : fallback > 0 ? fallback : items[hrid]?.sellPrice ?? NaN);
        }
        const chests = new Map();
        function dropPrice(hrid) {
            if (!/^\/items\/(small|medium|large)_treasure_chest$/.test(hrid)) return price(hrid);
            if (!loot?.[hrid]) return NaN;
            if (!chests.has(hrid)) chests.set(hrid, loot[hrid].reduce((sum, d) => sum + d.dropRate * mean(d) * price(d.itemHrid), 0));
            return chests.get(hrid);
        }
        let net = 0;
        for (const [enemy, kills] of Object.entries(result.deaths || {})) {
            if (!kills || /^player\d+$/.test(enemy)) continue;
            const monster = monsters[enemy];
            if (!monster) return null;
            for (const d of monster.dropTable || []) {
                if ((d.minDifficultyTier ?? 0) > tier) continue;
                const rate = Math.min(1, (1 + 0.2 * tier) * (d.dropRate + (d.dropRatePerDifficultyTier ?? 0) * tier));
                if (rate > 0) net += kills * share * mean(d) * Math.min(1, rate * dropBonus) * dropPrice(d.itemHrid);
            }
            for (const d of monster.rareDropTable || []) {
                if ((d.minDifficultyTier ?? 0) <= tier && d.dropRate > 0) net += kills * share * mean(d) * d.dropRate * rareBonus * dropPrice(d.itemHrid);
            }
        }
        for (const [hrid, count] of Object.entries(result.consumablesUsed?.[id] || {})) net -= count * price(hrid, true);
        return Number.isFinite(net / hours) ? net / hours : null;
    }

    // 清单和离线引擎来自同一版本的战斗数据。
    const RUNE_ZONES=[["/actions/combat/fly","苍蝇",5,1,0],["/actions/combat/rat","杰瑞",5,1,0],["/actions/combat/skunk","臭鼬",5,1,0],["/actions/combat/porcupine","豪猪",5,1,0],["/actions/combat/slimy","史莱姆",5,1,0],["/actions/combat/smelly_planet","臭臭星球",5,3,0],["/actions/combat/frog","青蛙",5,1,0],["/actions/combat/snake","蛇",5,1,0],["/actions/combat/swampy","沼泽虫",5,1,0],["/actions/combat/alligator","夏洛克",5,1,0],["/actions/combat/swamp_planet","沼泽星球",5,3,0],["/actions/combat/sea_snail","蜗牛",5,1,0],["/actions/combat/crab","螃蟹",5,1,0],["/actions/combat/aquahorse","水马",5,1,0],["/actions/combat/nom_nom","咬咬鱼",5,1,0],["/actions/combat/turtle","忍者龟",5,1,0],["/actions/combat/aqua_planet","海洋星球",5,3,0],["/actions/combat/jungle_sprite","丛林精灵",5,1,0],["/actions/combat/myconid","蘑菇人",5,1,0],["/actions/combat/treant","树人",5,1,0],["/actions/combat/centaur_archer","半人马弓箭手",5,1,0],["/actions/combat/jungle_planet","丛林星球",5,3,0],["/actions/combat/gobo_stabby","刺刺",5,1,0],["/actions/combat/gobo_slashy","砍砍",5,1,0],["/actions/combat/gobo_smashy","锤锤",5,1,0],["/actions/combat/gobo_shooty","咻咻",5,1,0],["/actions/combat/gobo_boomy","轰轰",5,1,0],["/actions/combat/gobo_planet","哥布林星球",5,3,0],["/actions/combat/eye","独眼",5,1,0],["/actions/combat/eyes","叠眼",5,1,0],["/actions/combat/veyes","复眼",5,1,0],["/actions/combat/planet_of_the_eyes","眼球星球",5,3,0],["/actions/combat/novice_sorcerer","新手巫师",5,1,0],["/actions/combat/ice_sorcerer","冰霜巫师",5,1,0],["/actions/combat/flame_sorcerer","火焰巫师",5,1,0],["/actions/combat/elementalist","元素法师",5,1,0],["/actions/combat/sorcerers_tower","巫师之塔",5,3,0],["/actions/combat/gummy_bear","软糖熊",5,1,0],["/actions/combat/panda","熊猫",5,1,0],["/actions/combat/black_bear","黑熊",5,1,0],["/actions/combat/grizzly_bear","棕熊",5,1,0],["/actions/combat/polar_bear","北极熊",5,1,0],["/actions/combat/bear_with_it","熊熊星球",5,3,0],["/actions/combat/magnetic_golem","磁力魔像",5,1,0],["/actions/combat/stalactite_golem","钟乳石魔像",5,1,0],["/actions/combat/granite_golem","花岗岩魔像",5,1,0],["/actions/combat/golem_cave","魔像洞穴",5,3,0],["/actions/combat/zombie","僵尸",5,1,0],["/actions/combat/vampire","吸血鬼",5,1,0],["/actions/combat/werewolf","狼人",5,1,0],["/actions/combat/twilight_zone","暮光之地",5,3,0],["/actions/combat/abyssal_imp","深渊小鬼",5,1,0],["/actions/combat/soul_hunter","灵魂猎手",5,1,0],["/actions/combat/infernal_warlock","地狱术士",5,1,0],["/actions/combat/infernal_abyss","地狱深渊",5,3,0],["/actions/combat/frostfire_dragon","冰火龙",5,1,0],["/actions/combat/evergreen_dragon","常青龙",5,1,0],["/actions/combat/sky_dragon","天空龙",5,1,0],["/actions/combat/dragon_planet","巨龙星球",5,3,0],["/actions/combat/chimerical_den","奇幻洞穴",2,5,1],["/actions/combat/sinister_circus","阴森马戏团",2,5,1],["/actions/combat/enchanted_fortress","秘法要塞",2,5,1],["/actions/combat/pirate_cove","海盗基地",2,5,1],["/actions/combat/constellation_temple","星座神殿",2,5,1]];
    const RUNE_MODS=new Map([["/talisman_modifiers/ability_damage",0],["/talisman_modifiers/ability_haste",0],["/talisman_modifiers/armor",0],["/talisman_modifiers/armor_penetration",0],["/talisman_modifiers/attack_experience",0],["/talisman_modifiers/attack_speed",0],["/talisman_modifiers/auto_attack_damage",0],["/talisman_modifiers/cast_speed",0],["/talisman_modifiers/combat_drop_rate",0],["/talisman_modifiers/combat_experience",0],["/talisman_modifiers/combat_rare_find",0],["/talisman_modifiers/consistency",1],["/talisman_modifiers/critical_damage",0],["/talisman_modifiers/critical_rate",0],["/talisman_modifiers/damage_taken",0],["/talisman_modifiers/defense_experience",0],["/talisman_modifiers/defensive_damage",0],["/talisman_modifiers/echo",1],["/talisman_modifiers/elemental_amplify",0],["/talisman_modifiers/elemental_penetration",0],["/talisman_modifiers/elemental_resistance",0],["/talisman_modifiers/fortify",1],["/talisman_modifiers/healing_amplify",0],["/talisman_modifiers/hp_regen",0],["/talisman_modifiers/intelligence_experience",0],["/talisman_modifiers/magic_accuracy",0],["/talisman_modifiers/magic_damage",0],["/talisman_modifiers/magic_evasion",0],["/talisman_modifiers/magic_experience",0],["/talisman_modifiers/max_hitpoints",0],["/talisman_modifiers/max_manapoints",0],["/talisman_modifiers/melee_accuracy",0],["/talisman_modifiers/melee_damage",0],["/talisman_modifiers/melee_evasion",0],["/talisman_modifiers/melee_experience",0],["/talisman_modifiers/mp_regen",0],["/talisman_modifiers/overkill",1],["/talisman_modifiers/physical_amplify",0],["/talisman_modifiers/ranged_accuracy",0],["/talisman_modifiers/ranged_damage",0],["/talisman_modifiers/ranged_evasion",0],["/talisman_modifiers/ranged_experience",0],["/talisman_modifiers/shatter",1],["/talisman_modifiers/smite",1],["/talisman_modifiers/stamina_experience",0],["/talisman_modifiers/tenacity",0],["/talisman_modifiers/thorns",0],["/talisman_modifiers/threat",0]]);
    const RUNE_BELTS={"/items/dragon_belt":2,"/items/orions_belt":3,"/items/orions_belt_refined":3,"/items/talisman_belt":1};
    const runeName=key=>translateSelfComparisonName(key);
    const runeStats={dps:'个人 DPS',xp:'经验 / 时',deaths:'死亡 / 时',clear:'清场 / 时',winRate:'迷宫胜率',income:'净收益 / 时'};
    // shykai 的 isLabyrinthMonster 清单，按游戏自动化面板顺序排列。
    const RUNE_LAB_MONSTERS=[
        ["/monsters/shadow_archer","暗影弓手"],
        ["/monsters/pyre_hunter","火焰猎手"],
        ["/monsters/frost_sniper","霜冻狙击手"],
        ["/monsters/siren","海妖"],
        ["/monsters/salamander","火蜥蜴"],
        ["/monsters/dryad","树精"],
        ["/monsters/giant_scorpion","巨蝎"],
        ["/monsters/giant_mantis","巨螳螂"],
        ["/monsters/cyclops","独眼巨人"],
        ["/monsters/mimic","宝箱怪"]
    ];
    // 与迷宫助手一致，基础战斗等级加战斗补给箱的等级增益。这里只计算默认怪物等级，
    // 不改传给引擎的角色属性，避免补给箱加成计算两次。
    function runeLabyrinthCombatLevel(player,crates,state,snap){
        const skills=['stamina','intelligence','attack','defense','melee','ranged','magic'];
        const combatSkill=getCollectionValues(state.characterSkillMap||state.characterSkills||snap.characterSkills)
            .find(skill=>skill?.skillHrid==='/skills/combat');
        let base=Number(combatSkill?.level);
        if(!(base>0)){
            const [s,i,a,d,m,r,g]=skills.map(k=>Number(player[k+'Level']));
            base=0.1*(s+i+a+d+Math.max(m,r,g))+0.5*Math.max(a,d,m,r,g);
        }
        if(!(base>0))base=Number(state.character?.combatLevel??state.combatUnit?.combatLevel??snap.character?.combatLevel);
        if(!Number.isFinite(base)||base<=0)return null;
        const crateMap=state.initClientData?.labyrinthCrateDetailMap||GM_getValue('initData_labyrinthCrateDetailMap',{})||{};
        // 缺少游戏配置时使用内置 shykai 数据，三档咖啡箱对七项战斗技能的加成相同。
        const coffee={'/items/basic_coffee_crate':5,'/items/advanced_coffee_crate':10,'/items/expert_coffee_crate':15};
        const skillTypes=new Set(skills.map(k=>'/buff_types/'+k+'_level'));
        let bonus=0,sum=0,count=0;
        for(const hrid of crates){
            const buffs=crateMap[hrid];
            if(!Array.isArray(buffs)){bonus+=coffee[hrid]||0;continue;}
            for(const buff of buffs){
                const amount=['flatBoost','flatBoostLevelBonus','ratioBoost','ratioBoostLevelBonus'].reduce((n,k)=>n+(Number(buff[k])||0),0);
                if(!amount)continue;
                if(skillTypes.has(buff.typeHrid)){sum+=amount;count++;}
                else if(buff.typeHrid==='/buff_types/combat_level'||buff.typeHrid==='/buff_types/action_level')bonus+=amount;
            }
        }
        return Math.floor(Math.floor(base)+Math.max(0,bonus+(count?sum/count:0)));
    }
    function runeLoadoutLabyrinths(target,state,snap,player){
        const id=target.id??target.characterLoadoutId;
        if(!(Number(id)>0))return [];
        const setting=state.characterSetting??snap.characterSetting??{};
        const lab=state.characterLabyrinth!==undefined?state.characterLabyrinth:state.labyrinth!==undefined?state.labyrinth:snap.labyrinth;
        const active=lab&&lab.isActive!==false&&(lab.isActive||lab.roomData?.length);
        const crates=['Coffee','Food'].map(type=>active?lab[type.toLowerCase()+'CrateItemHrid']:setting['labyrinth'+type+'CrateHrid']).filter(Boolean);
        const legacyCrate=active?lab.teaCrateItemHrid:setting.labyrinthTeaCrateHrid;
        if(!crates.length&&/_(coffee|food)_crate$/.test(legacyCrate))crates.push(legacyCrate);
        const combatLevel=runeLabyrinthCombatLevel(player,crates,state,snap);
        let path=active?lab.pathData:null;
        if(typeof path==='string')try{path=JSON.parse(path);}catch(_){path=null;}
        // 优先本轮正在打的房间与后续路径，其次是本层可见、未完成的房间。
        const grid=active&&Array.isArray(lab.roomData)?lab.roomData:[];
        const route=Array.isArray(path)?path.map(p=>grid[p?.y]?.[p?.x]):[];
        const visible=grid.flat().filter(room=>room?.monsterHrid);
        const rooms=[...route.filter(room=>room&&!room.isCleared),...visible.filter(room=>!room.isCleared),...visible.filter(room=>room.isCleared)];
        const matches=[];
        for(const [hrid,name] of RUNE_LAB_MONSTERS){
            const key=hrid.split('/').pop().split('_').map(s=>s[0].toUpperCase()+s.slice(1)).join('');
            if(String(setting['labyrinthLoadout'+key])!==String(id))continue;
            const at=rooms.findIndex(room=>room.monsterHrid===hrid);
            const skip=setting['labyrinthSkip'+key];
            const roomLevel=Number(rooms[at]?.recommendedLevel);
            let level=null,reason;
            const hasSkip=skip!=null&&String(skip).trim()!==''&&Number.isInteger(Number(skip));
            // 取开始跳过的等级，包含等号。如增益后战斗等级 141、阈值 74，则模拟 215 级。
            if(hasSkip&&combatLevel!=null){
                const threshold=Number(skip);
                level=combatLevel+threshold;
                reason='战斗增益等级 '+combatLevel+' + 跳过阈值 '+(threshold<0?'('+threshold+')':threshold)+' = '+level+' 级';
            }else{
                reason=hasSkip?'未读取到战斗增益等级':'未设置跳过阈值';
                if(Number.isInteger(roomLevel)&&roomLevel>0){
                    level=roomLevel;
                    reason+='，使用本层房间等级 '+level+' 级';
                }else reason+='，请手动输入模拟等级';
            }
            matches.push({hrid,name,crates,level,reason,priority:at<0?rooms.length+Number(level==null):at});
        }
        return matches.sort((a,b)=>a.priority-b.priority);
    }
    function runeReadSelected(){
        const {target,host}=readSelectedImportLoadout();
        const state=host?.state||{};
        const owner=currentTabCharacter||state.character?.name;
        if(!owner||state.character?.name&&state.character.name!==owner)throw Error('角色正在切换，请稍后重新读取配装');
        const snap=getCharacterSnapshot(owner)||{};
        const live={...state,character:state.character||snap.character};
        for(const [field,map] of Object.entries({characterSkills:'characterSkillMap',characterAbilities:'characterAbilityMap',
            characterAchievements:'characterAchievementMap',characterHouseRoomMap:'characterHouseRoomDict',
            characterGuildBuffMap:'characterGuildBuffDict',characterItems:'characterItemMap'})){
            if(state[map])live[field]=getCollectionValues(state[map]);
        }
        const data=convertCombatSimulatorData(target,snap,live);
        data.player.name=owner;
        // 游戏技能栏以 1 起算。保留中间空位，避免跨越智力解锁门槛。
        if(target.abilityMap){
            const first=Object.hasOwn(target.abilityMap,0)?0:1;
            const known=live.characterAbilities||snap.characterAbilities||[];
            data.abilities=Array.from({length:5},(_,i)=>{
                const abilityHrid=target.abilityMap[first+i]||'';
                return {abilityHrid,level:abilityHrid?known.find(a=>a.abilityHrid===abilityHrid)?.level||0:1};
            });
        }
        if(target.useExactEnhancement)for(const item of data.player.equipment){
            item.enhancementLevel=getItemByHash(target.wearableMap[item.itemLocationHrid])?.enhancementLevel??item.enhancementLevel;
        }
        const battle=combatTargetFromProfile(live,false)||combatTargetFromProfile(snap);
        const labyrinths=runeLoadoutLabyrinths(target,state,snap,data.player);
        return {team:[JSON.parse(JSON.stringify(data))],index:0,label:target.name||'当前配装',labyrinths,
            zone:labyrinths[0]?.hrid||battle?.actionHrid,tier:battle?.difficultyTier};
    }
    async function readSimulatorClipboardJSON(){
        const text=await readSimulatorClipboardText();
        try{return JSON.parse(text);}catch(_){throw Error('剪贴板里没有可用的模拟器 JSON');}
    }
    function runeFindSelfIndex(team){
        if(team.length===1)return 0;
        const state=getGameHost()?.state||{};
        const owner=currentTabCharacter||state.character?.name;
        if(!owner||state.character?.name&&state.character.name!==owner)return -1;
        const snap=getCharacterSnapshot(owner);
        const cachedId=normalizeSimulatorCharacterId(snap?.character?.id);
        const id=normalizeSimulatorCharacterId(state.character?.id)??cachedId;
        const identities=team.map(readSimulatorCharacterIdentity);
        const indices=team.map((_,i)=>i);
        const byId=indices.filter(i=>id!=null&&identities[i]?.id===id);
        if(byId.length===1)return byId[0];
        // 旧模拟器会用 1～5 作位置编号。明确属于别人的角色 ID 或姓名不能靠等级覆盖。
        const possible=byId.length?byId:indices.filter(i=>{
            const identity=identities[i];
            return id==null||identity?.id==null||(identity.source!=='game'&&identity.id<=5);
        });
        const byName=possible.filter(i=>identities[i]?.name===owner);
        if(byName.length===1)return byName[0];

        // 同角色登录快照补全缺项，游戏实时等级优先，无需打开队伍页或请求配装。
        const current={};
        const cachedSkills=(cachedId==null||cachedId===id)?snap?.characterSkills:null;
        for(const source of [cachedSkills,state.characterSkills,state.characterSkillMap]){
            if(!source)continue;
            const skills=getCollectionValues(source);
            for(const key of SELF_COMBAT_SKILLS){
                const hrid='/skills/'+key;
                const skill=source.get?.(hrid)??source[hrid]??skills.find(s=>s?.skillHrid===hrid);
                if(Number(skill?.level)>0)current[key+'Level']=skill.level;
            }
        }
        const candidates=byName.length?byName:possible.filter(i=>!identities[i]?.name);
        const matches=candidates.filter(i=>matchesSelfCombatLevels(team[i].player,current));
        if(matches.length===1)return matches[0];
        // 同时落在容差内时，只相信唯一完全相同的一组，避免默认认定首位是本人。
        const exact=matches.filter(i=>matchesSelfCombatLevels(team[i].player,current,0));
        return exact.length===1?exact[0]:-1;
    }
    function runeReadJSON(value){
        const entries=value?.player?[{data:value,position:0}]:collectGroupEntries(value);
        const team=entries.map(e=>e.data);
        if(!team.length||team.length>5||team.some(v=>!Array.isArray(v?.player?.equipment)))throw Error('请复制单人或整队模拟器数据');
        let index=runeFindSelfIndex(team);
        const unconfirmed=index<0&&team.length>1;
        if(index<0)index=0;
        return {team,index,unconfirmed,positions:entries.map(e=>e.position+1),label:'剪贴板 · '+team.length+' 人',
            zone:value.zone||team[index].zone,tier:value.difficultyTier??team[index].difficultyTier};
    }
    // 从内嵌核心的词条表、腰带属性和强化倍率表提取，未开跑也能查看。
    // 每行依次为百分比标记、G1 至 G6 基础值、效果说明。
    const RUNE_EFFECTS={
        ability_damage:[true,[0.01,0.015,0.02,0.025,0.03,0.04],"提高技能造成的直接伤害。标记为忽略技能伤害加成的效果除外。"],
        ability_haste:[false,[1,1.5,2,2.5,3,4],"缩短技能等待冷却的时间。实际冷却时间 = 基础冷却 × 100 ÷（100 ＋ 总急速）。"],
        armor:[false,[3,4.5,6,7.5,9,12],"增加护甲，降低受到的物理伤害。敌人的护甲穿透会削弱减伤效果。"],
        armor_penetration:[true,[0.02,0.03,0.04,0.05,0.06,0.08],"造成物理伤害时，目标的正护甲按原值 ÷（1 ＋ 总护甲穿透）计算。"],
        attack_experience:[true,[0.015,0.0225,0.03,0.0375,0.045,0.06],"提高战斗中分配给攻击专业的经验。其他专业的经验不受影响。"],
        attack_speed:[true,[0.01,0.015,0.02,0.025,0.03,0.04],"缩短普通攻击间隔。模拟器中的最短普攻间隔为 0.5 秒。"],
        auto_attack_damage:[true,[0.015,0.0225,0.03,0.0375,0.045,0.06],"提高普通攻击造成的伤害，对主动技能无加成。"],
        cast_speed:[true,[0.01,0.015,0.02,0.025,0.03,0.04],"缩短技能读条时间，技能冷却时间保持不变。"],
        combat_drop_rate:[true,[0.01,0.015,0.02,0.025,0.03,0.04],"提高战斗中普通掉落表内物品的掉落概率。单项概率最高为 100%。"],
        combat_experience:[true,[0.01,0.015,0.02,0.025,0.03,0.04],"提高战斗结算时分配给各项战斗专业的经验。"],
        combat_rare_find:[true,[0.03,0.045,0.06,0.075,0.09,0.12],"提高战斗中稀有掉落表内物品的掉落概率。单项概率最高为 100%。"],
        consistency:[true,[0.03,0.045,0.06,0.075,0.09,0.12],"将普攻伤害下限提高到至少为该次普攻伤害上限的 {v}。原下限更高时保留原值。"],
        critical_damage:[true,[0.015,0.0225,0.03,0.0375,0.045,0.06],"提高暴击时的伤害倍率。暴击以该次攻击的最大伤害为基础计算。"],
        critical_rate:[true,[0.006,0.009,0.012,0.015,0.018,0.024],"提高攻击发生暴击的概率。远程攻击还会根据命中率获得额外暴击率。"],
        damage_taken:[true,[-0.005,-0.0075,-0.01,-0.0125,-0.015,-0.02],"减少受到的伤害。数值越低，减伤效果越强。"],
        defense_experience:[true,[0.015,0.0225,0.03,0.0375,0.045,0.06],"提高战斗中分配给防御专业的经验。其他专业的经验不受影响。"],
        defensive_damage:[true,[0.03,0.045,0.06,0.075,0.09,0.12],"提高基于防御等级计算的伤害上限，影响荆棘、反击和双手重盾的敲击伤害。"],
        echo:[true,[0.03,0.045,0.06,0.075,0.09,0.12],"施放技能时有 {v} 的概率追加一次伤害或治疗。追加伤害的系数减半，不重复持续伤害、控制或增益。"],
        elemental_amplify:[true,[0.02,0.03,0.04,0.05,0.06,0.08],"同时提高火焰、水和自然三种元素的伤害。"],
        elemental_penetration:[true,[0.02,0.03,0.04,0.05,0.06,0.08],"造成火焰、水或自然伤害时，目标对应的正抗性按原值 ÷（1 ＋ 总穿透）计算。"],
        elemental_resistance:[false,[3,4.5,6,7.5,9,12],"同时增加火焰、水和自然抗性，降低受到的对应元素伤害。"],
        fortify:[true,[0.01,0.015,0.02,0.025,0.03,0.04],"受到攻击时，每层提高 {v} 护甲和三系元素抗性，持续 5 秒。最多 3 层，共提高 {triple}，再次触发会刷新持续时间。"],
        healing_amplify:[true,[0.01,0.015,0.02,0.025,0.03,0.04],"提高治疗技能的治疗量，以及技能汲取生命时的回血量。"],
        hp_regen:[true,[0.0003,0.00045,0.0006,0.00075,0.0009,0.0012],"每 10 秒额外恢复最大生命值的 {v}。与其他生命恢复加成合计后向下取整。"],
        intelligence_experience:[true,[0.015,0.0225,0.03,0.0375,0.045,0.06],"提高战斗中分配给智力专业的经验。其他专业的经验不受影响。"],
        magic_accuracy:[true,[0.08,0.12,0.16,0.2,0.24,0.32],"提高魔法攻击的精准度。命中率由精准度和目标对应的闪避值共同决定。"],
        magic_damage:[true,[0.03,0.045,0.06,0.075,0.09,0.12],"提高魔法攻击的基础伤害上限，同时影响使用该攻击方式的技能。"],
        magic_evasion:[true,[0.08,0.12,0.16,0.2,0.24,0.32],"提高对魔法攻击的闪避值。实际闪避概率还取决于对手的精准度。"],
        magic_experience:[true,[0.015,0.0225,0.03,0.0375,0.045,0.06],"提高战斗中分配给魔法专业的经验。其他专业的经验不受影响。"],
        max_hitpoints:[false,[20,30,40,50,60,80],"提高生命值上限，同时提高按最大生命值计算的恢复量。"],
        max_manapoints:[false,[20,30,40,50,60,80],"提高法力值上限，同时提高按最大法力值计算的恢复量。"],
        melee_accuracy:[true,[0.08,0.12,0.16,0.2,0.24,0.32],"提高近战（刺击、斩击和敲击）攻击的精准度。命中率由精准度和目标对应的闪避值共同决定。"],
        melee_damage:[true,[0.03,0.045,0.06,0.075,0.09,0.12],"提高近战（刺击、斩击和敲击）攻击的基础伤害上限，同时影响使用该攻击方式的技能。"],
        melee_evasion:[true,[0.08,0.12,0.16,0.2,0.24,0.32],"提高对近战（刺击、斩击和敲击）攻击的闪避值。实际闪避概率还取决于对手的精准度。"],
        melee_experience:[true,[0.015,0.0225,0.03,0.0375,0.045,0.06],"提高战斗中分配给近战专业的经验。其他专业的经验不受影响。"],
        mp_regen:[true,[0.0003,0.00045,0.0006,0.00075,0.0009,0.0012],"每 10 秒额外恢复最大法力值的 {v}。与其他法力恢复加成合计后向下取整。"],
        overkill:[true,[0.1,0.15,0.2,0.25,0.3,0.4],"击杀目标时储存溢出伤害的 {v}，在后续可触发的普攻或技能首目标命中时消耗。"],
        physical_amplify:[true,[0.01,0.015,0.02,0.025,0.03,0.04],"提高物理伤害，对造成物理伤害的普攻和技能都生效。"],
        ranged_accuracy:[true,[0.08,0.12,0.16,0.2,0.24,0.32],"提高远程攻击的精准度。命中率由精准度和目标对应的闪避值共同决定。"],
        ranged_damage:[true,[0.03,0.045,0.06,0.075,0.09,0.12],"提高远程攻击的基础伤害上限，同时影响使用该攻击方式的技能。"],
        ranged_evasion:[true,[0.08,0.12,0.16,0.2,0.24,0.32],"提高对远程攻击的闪避值。实际闪避概率还取决于对手的精准度。"],
        ranged_experience:[true,[0.015,0.0225,0.03,0.0375,0.045,0.06],"提高战斗中分配给远程专业的经验。其他专业的经验不受影响。"],
        shatter:[true,[0.04,0.06,0.08,0.1,0.12,0.16],"暴击时额外获得 {v} 穿透，与该次攻击的护甲穿透或对应元素穿透相加。"],
        smite:[true,[0.02,0.03,0.04,0.05,0.06,0.08],"按目标最大生命值等比例增伤。最大生命值达到 10,000 时增伤 {v}，更高时仍按此上限计算。"],
        stamina_experience:[true,[0.015,0.0225,0.03,0.0375,0.045,0.06],"提高战斗中分配给耐力专业的经验。其他专业的经验不受影响。"],
        tenacity:[false,[6,9,12,15,18,24],"降低被眩晕、致盲或沉默的概率。触发概率等于原概率 × 100 ÷（100 ＋ 总韧性）。"],
        thorns:[true,[0.005,0.0075,0.01,0.0125,0.015,0.02],"同时增加物理与元素荆棘。反伤量还受防御伤害、护甲或对应元素抗性影响。"],
        threat:[false,[4,6,8,10,12,16],"增加自身威胁值。敌人按威胁选择单体目标时，你被选中的概率随队内威胁占比提高。"]
    };
    const RUNE_BELT_POWER={"/items/dragon_belt":[0.15,0.003],"/items/orions_belt":[0.2,0.004],"/items/orions_belt_refined":[0.216,0.00432],"/items/talisman_belt":[0.1,0.002]};
    const RUNE_ENHANCEMENT=[0,1,2.1,3.3,4.6,6,7.5,9.1,10.8,12.600000000000001,14.500000000000002,16.7,19.2,22,25.1,28.5,32.2,36.2,40.50000000000001,45.1,50];
    function runeModifierInfo(row,layout,target){
        const key=row.hrid.slice('/talisman_modifiers/'.length);
        const [percent,grades,description]=RUNE_EFFECTS[key];
        const base=grades[row.grade-1],belt=layout.belt;
        const [power,bonus]=RUNE_BELT_POWER[belt?.itemHrid]||[0,0];
        const multiplier=RUNE_ENHANCEMENT[Number(belt?.enhancementLevel||0)];
        const boost=power+bonus*(multiplier??0);
        const value=base*(1+boost);
        const digits=n=>String(Number(n.toFixed(8)));
        const format=n=>(n>0?'+':'')+digits(n*(percent?100:1))+(percent?'%':'');
        const special=RUNE_MODS.get(row.hrid);
        // 诊断的 reason 也可能只是本次目标跳过。按实际槽位独立判断是否被覆盖。
        const preview=row.stones&&target;
        const lines=preview?runeLayout({player:{equipment:belt?[belt]:[]},slottedTalismans:row.stones}).lines:layout.lines;
        const line=lines.find(x=>x.key===(preview?target.key:row.key));
        const note=line?.reason?'未生效 · '+line.reason:line?.tied?'同级特殊词条重复，仅一条生效':
            special?'跨符石同名特殊词条仅最高品级生效':'';
        return {
            title:(special?'✦ ':'')+runeName(row.hrid)+' G'+row.grade,
            value:format(value),amount:value,
            description:description.replace('{v}',digits(Math.abs(value)*100)+'%').replace('{triple}',digits(value*300)+'%'),
            base:'基础值 '+format(base)+(power?'　腰带加成 +'+digits(boost*100)+'%':'　无腰带加成'),
            note,inactive:!!line?.reason
        };
    }

    function runeLayout(data){
        const belt=data.player.equipment.find(x=>RUNE_BELTS[x?.itemHrid]);
        const count=RUNE_BELTS[belt?.itemHrid]||0;
        const stones=normalizeSimulatorTalismans(data.slottedTalismans||[]);
        const slots=new Set(),lines=[],targets=[];
        for(const stone of stones){
            if(!Number.isInteger(stone.slotIndex)||stone.slotIndex<1||stone.slotIndex>3||slots.has(stone.slotIndex)||stone.modifiers.length>4)
                throw Error('符石槽位或词条数量异常，请核对模拟数据');
            slots.add(stone.slotIndex);
            for(const [line,mod] of stone.modifiers.entries()){
                if(!RUNE_MODS.has(mod.hrid)||!Number.isInteger(mod.grade)||mod.grade<1||mod.grade>6)throw Error('无法识别的战斗词条或品级 '+mod.hrid);
                const slot=stone.slotIndex,entry={slot,line,key:slot+'-'+line,...mod};
                if(slot>count)entry.reason='腰带未解锁';
                else if(stone.modifiers.slice(0,line).some(m=>m.hrid===mod.hrid))entry.reason='同石重复';
                lines.push(entry);
            }
        }
        const best=new Map();
        for(const line of lines){
            if(line.reason||!RUNE_MODS.get(line.hrid))continue;
            const old=best.get(line.hrid);
            if(!old||line.grade>old.grade)best.set(line.hrid,line);
        }
        for(const line of lines){
            const active=best.get(line.hrid);
            if(!line.reason&&active&&active!==line){
                line.reason='被槽 '+active.slot+' 的 G'+active.grade+' 覆盖';
                if(line.grade===active.grade)active.tied=true;
            }
        }
        for(let slot=1;slot<=count;slot++){
            targets.push(...lines.filter(x=>x.slot===slot));
            const mods=stones.find(s=>s.slotIndex===slot)?.modifiers||[];
            if(mods.length<4)targets.push({slot,line:mods.length,key:slot+'-'+mods.length,blank:true});
        }
        return {belt,count,stones,lines,targets};
    }
    function runeVariant(layout,target,modifier){
        const stones=layout.stones.map(t=>({...t,modifiers:[...t.modifiers]}));
        let stone=stones.find(t=>t.slotIndex===target.slot);
        if(!stone){
            stone={slotIndex:target.slot,talismanTypeHrid:'/talisman_types/combat',modifiers:[]};
            stones.push(stone);
            stones.sort((a,b)=>a.slotIndex-b.slotIndex);
        }
        if(modifier)stone.modifiers[target.line]=modifier;
        else stone.modifiers.splice(target.line,1);
        return stones;
    }
    function runeWeaponFamily(weapon){
        // 与引擎一致，空手使用敲击。未识别的新攻击方式不做类型筛选。
        const style=weapon?weapon.style:'/combat_styles/smash';
        if(['/combat_styles/stab','/combat_styles/slash','/combat_styles/smash'].includes(style))return 'melee';
        if(style==='/combat_styles/ranged')return 'ranged';
        if(style==='/combat_styles/magic')return 'magic';
        return '';
    }
    // 诊断和候选共用这些限制，原配装仍保留全部已装词条。
    function runeSkippedTests(weapon,goal){
        const reasons=new Map();
        const family=runeWeaponFamily(weapon);
        if(family)for(const kind of ['melee','ranged','magic']){
            if(kind!==family)reasons.set('/talisman_modifiers/'+kind+'_accuracy','与主手类型不符');
        }
        if(goal!=='income'){
            reasons.set('/talisman_modifiers/combat_drop_rate','仅测净收益');
            reasons.set('/talisman_modifiers/combat_rare_find','仅测净收益');
        }
        return reasons;
    }
    function runeCandidateExclusions(weapon,goal){
        const skip=new Set(runeSkippedTests(weapon,goal).keys());
        if(['dps','clear','winRate'].includes(goal)){
            for(const hrid of RUNE_MODS.keys())if(hrid.endsWith('_experience'))skip.add(hrid);
        }
        if(!weapon)return skip;
        const family=runeWeaponFamily(weapon);
        if(family){
            for(const kind of ['melee','ranged','magic']){
                if(kind!==family)skip.add('/talisman_modifiers/'+kind+'_damage');
            }
            // 重盾的敲击伤害由近战和防御两部分相加。
            if(!weapon.defensive)skip.add('/talisman_modifiers/defensive_damage');
        }
        if(weapon.damageType==='/damage_types/physical')skip.add('/talisman_modifiers/elemental_amplify');
        else if(['/damage_types/water','/damage_types/fire','/damage_types/nature'].includes(weapon.damageType)){
            skip.add('/talisman_modifiers/physical_amplify');
        }
        return skip;
    }
    function runeCandidates(layout,target,grade,weapon,goal){
        const mods=layout.stones.find(t=>t.slotIndex===target.slot)?.modifiers||[];
        const excluded=runeCandidateExclusions(weapon,goal);
        mods.forEach((m,i)=>{if(i!==target.line)excluded.add(m.hrid);});
        const candidates=[];
        for(const [hrid,special] of RUNE_MODS){
            if(excluded.has(hrid))continue;
            for(const g of grade?[grade]:[4,5,6]){
                const stones=runeVariant(layout,target,{hrid,grade:g});
                candidates.push({hrid,grade:g,stones,special,same:target.hrid===hrid&&target.grade===g});
            }
        }
        return candidates;
    }
    // 同种子成对比较。负收益、零死亡等基准不使用百分比。
    function runeMean(samples,key){return samples.reduce((sum,r)=>sum+r[key],0)/samples.length;}
    function runeDiff(base,variant,goal,removal=false){
        if(base.length!==variant.length||base.length<2)throw Error('对照与方案的模拟轮次不匹配');
        const sign=(goal==='deaths'?-1:1)*(removal?-1:1);
        const pair=base.map((r,i)=>sign*(variant[i][goal]-r[goal]));
        const delta=pair.reduce((a,b)=>a+b,0)/pair.length;
        const error=Math.sqrt(pair.reduce((a,b)=>a+(b-delta)**2,0)/(pair.length*(pair.length-1)));
        const mean=runeMean(base,goal);
        const win=pair.filter(x=>x>1e-9).length;
        const margin=2*error;
        const stable=Math.abs(delta)>Math.max(1e-9,margin);
        const absolute=goal==='deaths'||goal==='winRate'||mean<=0;
        const scale=absolute?1:100/mean;
        return {delta,stable,win,n:pair.length,absolute,effect:delta*scale,margin:margin*scale,lower:delta-margin,
            mean,baseDeaths:base[0].deaths==null?null:runeMean(base,'deaths'),
            value:runeMean(variant,goal),samples:variant};
    }
    async function runeMarket(signal){
        const response=await fetch('/game_data/marketplace.json',{signal,credentials:'omit'});
        if(!response.ok)throw Error('无法获取市场价格，请切换目标或稍后重试');
        const quotes=(await response.json()).marketData;
        if(!quotes||!Object.values(quotes).some(x=>x?.['0']?.b>0||x?.['0']?.a>0))throw Error('市场价格缺失，无法估算净收益');
        return quotes;
    }
    // 比较同一空位前后的边际贡献。与原配装的真实差额只由后续成对实战给出。
    function runePriority(empty,full,goal,pressure){
        const ratio=(a,b)=>b>0?a/b-1:0;
        const damage=ratio(full.out,empty.out);
        const defense=ratio(full.durability,empty.durability);
        const xp=ratio(full.xp,empty.xp);
        const income=(full.income-empty.income)/Math.max(1,Math.abs(empty.income));
        // 只用于分配预算的权重。阵亡时提高生存权重，普通目标保留输出贡献。
        const sustain=empty.underAttack&&(
            full.hpRegen>empty.hpRegen||full.fortify>empty.fortify||
            (empty.healUsed&&full.healing>empty.healing)||(empty.control&&full.tenacity>empty.tenacity));
        const mana=empty.oom&&(full.mpRegen>empty.mpRegen||full.mana>empty.mana);
        const survival=Math.max(defense,sustain?0.005:0);
        const offense=Math.max(damage,mana?0.005:0);
        const clear=offense*empty.share+survival*(pressure?0.5:0);
        const score=({dps:offense,clear,winRate:offense+survival,deaths:survival+offense*0.25,
            xp:clear+xp,income:clear+income})[goal];
        const priority=score>=0.01-1e-9?2:score>1e-9?1:0;
        return {priority,damage,defense,xp,income,score,sustain,mana,damagePerSecond:full.out-empty.out};
    }
    // 只在符文窗口内短暂复用已初始化的引擎。每次分析重新传入配置并重新采样。
    const runeIdleWorkers=[];
    let runeIdleTimer;
    function runeClearIdleWorkers(){
        clearTimeout(runeIdleTimer);
        for(const worker of runeIdleWorkers.splice(0))worker.terminate();
    }
    async function runeAnalyze(config,layout,signal,notify){
        const {rounds,goal,grade,position}=config;
        signal.throwIfAborted();
        if(goal==='income'){
            notify('正在获取市场报价',0,1);
            config.prices=await runeMarket(AbortSignal.any([signal,AbortSignal.timeout(12000)]));
        }
        const logical=navigator.hardwareConcurrency||4;
        // 短任务减少引擎初始化开销，长任务按逻辑处理器数的一半并行，最多 8 个。
        const cores=Math.max(1,Math.min(config.seconds*rounds<2400?4:8,Math.ceil(logical/2)));
        const url=runeIdleWorkers.length>=cores?null:await runeEngineURL();
        const pool=runeIdleWorkers.splice(0,cores),cache=new Map();
        runeClearIdleWorkers();
        let weapon=null;
        const cleanup=()=>{
            for(const w of pool.splice(0))w.terminate();
            if(url)URL.revokeObjectURL(url);
        };
        signal.addEventListener('abort',cleanup,{once:true});
        try{
            signal.throwIfAborted();
            for(let i=0;i<cores;i++){
                if(!pool[i])pool.push(new Worker(url));
                pool[i].postMessage({config});
            }
            // 让首轮所在 Worker 保留采样。战斗对象不跨线程传递。
            let sampleWorker;
            function request(worker,data){
                signal.throwIfAborted();
                return new Promise((resolve,reject)=>{
                    const end=(error,value)=>{
                        clearTimeout(timer);signal.removeEventListener('abort',stop);
                        worker.onmessage=worker.onerror=worker.onmessageerror=null;
                        if(error)reject(error);else resolve(value);
                    };
                    const stop=()=>end(signal.reason);
                    const timer=setTimeout(()=>end(Error('模拟单场耗时过长，请降低模拟时长重试')),120000);
                    signal.addEventListener('abort',stop,{once:true});
                    worker.onmessage=({data})=>{
                        if(data.weapon)weapon=data.weapon;
                        end(data.error?Error(data.error):null,data.result);
                    };
                    worker.onerror=e=>end(Error(e.message||'战斗模拟 Worker 启动失败'));
                    worker.onmessageerror=()=>end(Error('无法读取模拟结果'));
                    try{worker.postMessage(data);}catch(e){end(e);}
                });
            }
            // 同一配置同一轮只模拟一次，各词条仅取对应长度的配对样本。
            async function batch(label,cases,first){
                const jobs=[],results=cases.map(()=>[]);
                for(const [j,{stones,n}] of cases.entries()){
                    const fingerprint=JSON.stringify(stones);
                    for(let r=first;r<first+n;r++){
                        const key=r+'|'+fingerprint;
                        if(!cache.has(key)){
                            const job={stones,seed:(0x27d4eb2d+Math.imul(r,0x9e3779b9))>>>0};
                            jobs.push(job);cache.set(key,job);
                        }
                        results[j].push(cache.get(key));
                    }
                }
                // 末尾缩小批次，避免只剩一个线程在跑多场战斗。
                let cursor=0,done=0;
                notify(label,0,jobs.length);
                async function run(worker){
                    while(cursor<jobs.length){
                        const job=jobs[cursor++];
                        if(!sampleWorker){sampleWorker=worker;job.capture=true;}
                        const start=cursor-1;
                        const width=Math.min(6,Math.ceil((jobs.length-start)/(pool.length*2)));
                        if(!job.capture){
                            while(cursor<jobs.length&&cursor-start<width&&jobs[cursor].stones===job.stones)cursor++;
                        }
                        const size=cursor-start;
                        if(size===1)job.result=await request(worker,job);
                        else{
                            const seeds=jobs.slice(start,cursor).map(j=>j.seed);
                            const rows=await request(worker,{stones:job.stones,seeds});
                            for(let i=0;i<size;i++)jobs[start+i].result=rows[i];
                        }
                        done+=size;
                        notify(label,done,jobs.length);
                    }
                }
                await Promise.all(pool.map(run));
                signal.throwIfAborted();
                return results.map(list=>list.map(job=>job.result));
            }
            const multiples=[1,2,4],maxRounds=rounds*multiples[2];
            const [base]=await batch('模拟原配装',[{stones:layout.stones,n:maxRounds}],0);
            const pressure=base.some(r=>r.deaths>0);
            const estimate=sets=>request(sampleWorker,{estimate:sets});
            function allocate(row,empty,full){
                row.theory=runePriority(empty,full,goal,pressure);
                row.n=rounds*multiples[row.theory.priority];
            }
            const skipped=runeSkippedTests(weapon,goal);
            const diagnosis=layout.lines.map(line=>({...line,reason:line.reason||skipped.get(line.hrid)}));
            const tested=diagnosis.filter(line=>!line.reason);
            if(tested.length){
                const cases=tested.map(line=>({stones:runeVariant(layout,line,null)}));
                const [full,...without]=await estimate([layout.stones,...cases.map(c=>c.stones)]);
                tested.forEach((line,i)=>{allocate(line,without[i],full);cases[i].n=line.n;});
                const removed=await batch('诊断当前词条',cases,0);
                tested.forEach((line,i)=>Object.assign(line,runeDiff(base.slice(0,line.n),removed[i],goal,true)));
            }
            const auto=layout.targets.find(x=>x.blank)||diagnosis.filter(x=>x.slot<=layout.count)
                .sort((a,b)=>Number(!!b.reason)-Number(!!a.reason)||(a.delta??0)-(b.delta??0))[0];
            const target=layout.targets.find(x=>x.key===position)||auto;
            if(!target)throw Error('当前没有可用的战斗符石槽位');
            const partial={base,diagnosis,target,goal};
            notify('按战斗样本估算词条优先级',0,1,partial);
            const candidates=runeCandidates(layout,target,grade,weapon,goal);
            const [empty,...theory]=await estimate([runeVariant(layout,target,null),...candidates.map(c=>c.stones)]);
            candidates.forEach((c,i)=>{
                if(c.same)c.n=maxRounds;
                else allocate(c,empty,theory[i]);
            });
            candidates.sort((a,b)=>(b.theory?.score||0)-(a.theory?.score||0));
            const samples=await batch('按优先级模拟候选词条',candidates,0);
            const ranking=candidates.map((c,i)=>({...c,...runeDiff(base.slice(0,c.n),samples[i],goal)}))
                .sort((a,b)=>b.delta-a.delta||b.grade-a.grade);
            // 中、高优先级不受初筛正负影响。保留初筛前五的额外入口，覆盖难以估计的间接效果。
            const best=new Set(ranking.filter(c=>!c.same&&c.delta>1e-9).slice(0,5));
            const verifyRows=ranking.filter(c=>c.theory?.priority>0||best.has(c));
            const checkRounds=Math.max(0,...verifyRows.map(c=>c.n));
            if(checkRounds){
                // 从最长初筛之后取全新种子，不复用任何一轮初筛的对照或候选。
                const [control,...verify]=await batch('独立复测',[{stones:layout.stones,n:checkRounds},...verifyRows],maxRounds);
                verifyRows.forEach((c,i)=>{c.check=runeDiff(control.slice(0,c.n),verify[i],goal);});
            }
            const recommendation=verifyRows.filter(c=>c.check.stable&&c.check.lower>0)
                .sort((a,b)=>b.check.lower-a.check.lower)[0];
            signal.throwIfAborted();
            for(const w of pool)w.postMessage({release:true});
            runeClearIdleWorkers();
            runeIdleWorkers.push(...pool.splice(0));
            runeIdleTimer=setTimeout(runeClearIdleWorkers,30000);
            return {...partial,ranking,recommendation,checkRounds};
        }finally{signal.removeEventListener('abort',cleanup);cleanup();}
    }

    let runeButton=null,runeFallback=null,closeRunePanel=null;
    function clearRuneButton(){
        runeButton?.remove();runeFallback?.remove();
        runeButton=runeFallback=null;
    }
    function mountRuneButton(panel,row){
        const peer=panel.querySelector('.mwi-calculator-preset-row .mwi-calculator-preset-btn');
        const preset=peer?.parentElement;
        if(!preset&&!row)return;
        if(!preset){
            if(!runeFallback){
                runeFallback=document.createElement('div');
                runeFallback.className='mwi-rune-row';
                runeFallback.style.cssText='display:flex;justify-content:flex-end;align-items:center';
            }
            if(runeFallback.parentNode!==row.parentNode)row.insertAdjacentElement('afterend',runeFallback);
        }else if(runeFallback){
            runeFallback.remove();
            runeFallback=null;
        }
        const parent=preset||runeFallback;
        if(runeButton?.parentNode===parent)return;
        runeButton?.remove();
        // 使用同排按钮的原生外观，计算器稍后加载时也重新匹配。
        const reference=peer||panel.querySelector(LOADOUT_COPY_SELECTORS.buttonsContainer)?.querySelector('button:last-child')||row.querySelector('.mwi-copy-combat-btn');
        runeButton=reference.cloneNode(false);
        runeButton.removeAttribute('id');
        runeButton.classList.remove('mwi-calculator-preset-btn','mwi-copy-combat-btn');
        runeButton.classList.add('mwi-rune-sim-btn');
        runeButton.type='button';
        runeButton.disabled=false;
        runeButton.textContent='符文模拟';
        runeButton.style.flex='0 0 auto';
        runeButton.style.width='auto';
        runeButton.style.marginLeft='auto';
        runeButton.style.whiteSpace='nowrap';
        runeButton.addEventListener('click',openRunePanel);
        parent.appendChild(runeButton);
    }
    function runeDummyReferenceName(ref){
        const zone=RUNE_ZONES.find(z=>z[0]===ref.zone);
        return (zone?.[1]||ref.name)+' T'+ref.tier;
    }
    // 低、中闪避搭配低、中、高防御时最多 5 只。高闪避或极高防御时最多 4 只。
    function runeDummyWaveMax(ev,res){
        return ev<2&&res<3?5:4;
    }
    function runeDummyWaveLabel(ev,res){
        return '每波随机 3～'+runeDummyWaveMax(ev,res)+' 只';
    }
    function runeDummySnapshot(profile,choice){
        // 在分析开始前锁定所有数值，整轮诊断、替换、复测共用。只在界面上四舍五入。
        return Object.freeze({
            attack:profile.shield?choice.attack:'none',
            maxSpawnCount:runeDummyWaveMax(choice.ev,choice.res),
            maxHitpoints:profile.references[choice.ev][choice.res].maxHitpoints,
            evasion:Object.freeze({...profile.otherEvasion,[profile.style]:profile.evasions[choice.ev]}),
            resistance:Object.freeze({...profile.otherResistance,[profile.defense]:profile.resistances[choice.res]})
        });
    }
    // 每份导入数据首次切换到假人地图时读取所有成员的原配装面板。
    async function runeInspectDummyProfiles(team){
        const url=await runeEngineURL();
        let worker,timer;
        try{
            worker=new Worker(url);
            return await new Promise((resolve,reject)=>{
                timer=setTimeout(()=>reject(Error('读取假人属性超时，请重新选择假人')),12000);
                worker.onmessage=({data})=>data.error?reject(Error(data.error)):resolve(data.kinds);
                worker.onerror=()=>reject(Error('无法读取原配装属性，请重新选择假人'));
                worker.postMessage({dummyTeam:team});
            });
        }finally{
            clearTimeout(timer);
            worker?.terminate();URL.revokeObjectURL(url);
        }
    }
    function openRunePanel(){
        closeRunePanel?.();
        const host=document.createElement('div');
        host.dataset.mwiRuneSimulator='';
        host.style.cssText='position:fixed;z-index:2147483646;left:50%;top:50%;transform:translate(-50%,-50%);pointer-events:auto';
        const root=host.attachShadow({mode:'open'});
        root.innerHTML=`<style>
:host{all:initial;color-scheme:dark}
*{box-sizing:border-box}
main{--muted:#a5b2c9;--border:#35435b;--blue:#89b6ff;color:#ecf2ff;background:#171e2c;border:1px solid #526687;border-radius:13px;box-shadow:0 20px 70px #0009;display:flex;flex-direction:column;width:min(970px,96vw);max-height:92vh;overflow:hidden;font:14px/1.5 "Microsoft YaHei",system-ui,sans-serif;font-variant-numeric:tabular-nums}
header,.flex,.nav,.title,.actions,.controls,.runrow,.under{display:flex;align-items:center;gap:10px}
header{padding:15px 21px;background:#202a3e;cursor:move;touch-action:none;user-select:none;border-bottom:1px solid var(--border)}
.title{flex:1;min-width:0}.title>div{min-width:0}.title svg{flex:none}
h2{font-size:18px;letter-spacing:.5px;line-height:1.5;margin:0;color:#f6f9ff}
small,.note,.muted,.under{color:var(--muted);font-size:12px}.note{line-height:1.65}
#source{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:block}
button,select,input{font:inherit;color:inherit;border:1px solid #40516d;border-radius:6px;background:#27344b;min-height:34px;padding:5px 11px;transition:background .12s;cursor:pointer;max-width:100%;min-width:0}
button:hover:not(:disabled){background:#394e70}button:disabled,select:disabled{cursor:default;opacity:.53}
button:focus-visible,select:focus-visible,input:focus-visible{outline:2px solid #7cb2ff;outline-offset:2px}
#close{color:#bdd0ec;background:transparent;border-color:transparent;font-size:23px;line-height:1}
.actions button{font-size:13px}.actions{flex-wrap:wrap;gap:7px}
#body{overflow:auto;min-height:0;scrollbar-color:#576d96 #171e2c;overscroll-behavior:contain}
.controls{display:grid;grid-template-columns:1.25fr .65fr 1.25fr 1fr 1.2fr;gap:11px;align-items:end}
.controls label,.runrow label{display:grid;gap:5px;min-width:0;color:var(--muted);font-size:12px}
select,input{background:#121a29;color:#ecf4ff;font-size:14px;padding:6px 8px;width:100%}
input{cursor:text}.runrow{margin-top:11px;align-items:end}.runrow label{flex:1}
#start{background:#416ed7;border-color:#618ff6;color:white;height:36px;min-width:135px;font-weight:600}
#start:hover{background:#517de0}#start.busy{background:#763e50;border-color:#ba6774}
.setup{padding:16px 21px 13px;border-bottom:1px solid var(--border)}
#belt{font-size:13px;color:#ceddfa;flex:1;text-align:right}#hint{margin-top:9px}
#notice{margin:13px 21px 0;border:1px solid #355478;border-radius:7px;background:#202f49;padding:10px 13px;line-height:1.65;color:#d4e5ff;font-size:13px;overflow-wrap:anywhere}
#notice.good{border-color:#2c685b;background:#163732;color:#99ecd4}#notice.warn{border-color:#765143;background:#38282a;color:#ffc598}
#notice.error{border-color:#914857;background:#3c242e;color:#ffadb1}
#progress{margin:0 21px}.track{height:4px;background:#2d3b54;border-radius:4px;overflow:hidden;margin:10px 0 0}.track div{height:100%;background:#669eff}
#metrics{margin:13px 21px 2px;border:1px solid #32415a;border-radius:8px;background:#1c2638;display:flex;flex-wrap:wrap}
#metrics>div{flex:1;min-width:110px;padding:9px 15px}#metrics strong{display:block;font-weight:600;font-size:18px;color:#f3f7ff}
#metrics .picked strong,.selected{color:var(--blue)}#metrics .picked small{color:#a3c4ff}
.nav{margin:6px 21px 0;gap:18px;border-bottom:1px solid var(--border);flex-wrap:wrap}
.nav button{border:0;background:none;font-weight:600;color:var(--muted);padding:12px 0 10px;border-radius:0;border-bottom:2px solid transparent}
.nav button.on{color:var(--blue);border-bottom-color:#78aaff}
.nav button:hover:not(:disabled){color:white;background:none}
#filter{margin-left:auto;width:150px;font-size:12px;min-height:27px;padding:4px 9px}
#table{padding:0 21px;overflow-x:auto}
table{width:100%;color:inherit;border-spacing:0;text-align:right;font-size:13px;white-space:nowrap}
th,td{padding:10px 8px;border-bottom:1px solid #2a374d}
th{font-size:12px;color:var(--muted);font-weight:500;background:#1a2333}
th:first-child,td:first-child,th:nth-child(2),td:nth-child(2){text-align:left}
tbody tr:hover{background:#202c43}
.runeHelp:not(select){cursor:help}.runeHelp:focus-visible{outline:1px solid #89b6ff;outline-offset:-2px}
#notice .runeHelp{font-weight:600;text-decoration:underline dotted;text-underline-offset:3px}
#runeTip{position:absolute;z-index:2;pointer-events:none;width:min(330px,calc(100vw - 20px));padding:12px 14px;border:1px solid #506888;border-radius:9px;background:#202b40;box-shadow:0 8px 25px #0008;color:#e0e9f9;font:13px/1.6 "Microsoft YaHei",system-ui,sans-serif;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
#runeTip .tipTitle{display:flex;align-items:center;justify-content:space-between;gap:8px;color:#f4f7ff;font-size:14px}
#runeTip strong{color:#75ecd1;font-size:16px}
#runeTip .tipBase{margin:2px 0 7px;color:#b9cbee;font-size:12px}
#runeTip .tipNote,#runeTip div.tipWarn{margin-top:6px;color:#ffd58f;font-size:12px}
#runeTip .tipWarn{color:#ffacb1;font-weight:600}
#runeTip .tipTheory{border-top:1px solid #41516c;margin-top:9px;padding-top:7px;white-space:pre-line;font-size:12px;color:#adc0dd}
td .simInfo{display:block;font-size:11px;font-weight:400;line-height:1.35;margin-top:4px;color:#9fadc5}
td .simInfo.high{color:#ffc880}td .simInfo.mid{color:#93bfff}
td .uncertainty{font-size:11px;margin-left:5px;font-variant-numeric:tabular-nums}
@media(max-width:760px){td .uncertainty{display:block;margin-left:0}}
tbody td:nth-child(2){font-weight:600}.grade{color:#c9bbf9;font-size:12px;margin-left:6px}
.star{color:#ffd588;margin-right:4px}.pos{color:#68debb}.neg{color:#ff929c}.watch{color:#ffc880}
.pick{padding:3px 7px;min-height:25px;color:#a6c7ff;font-size:12px;background:#253955;border-color:#38547c}
td.empty{text-align:center!important;padding:30px 15px;color:var(--muted);white-space:normal}
.under{margin:12px 21px 15px;justify-content:space-between;align-items:start;flex-wrap:wrap}
#legend{flex:1;min-width:210px}#sub{color:#91a2bf}
details{font-size:12px;margin:0 21px 15px;color:var(--muted)}summary{cursor:pointer;color:var(--blue)}
details p{margin:6px 0}b{font-weight:600} [hidden]{display:none!important}

#dummyButton{background:#284373;border-color:#496ba7;color:#e4efff;font-size:14px;padding:5px 6px;min-height:35px;white-space:nowrap}
#dummyButton:hover:enabled,#dummyApply:hover{background:#3963a9}
#dummyDialog{box-sizing:border-box;width:min(448px,95vw);max-height:92vh;overflow:auto;overscroll-behavior:contain;border:1px solid #516787;color:#ecf2ff;background:#171f2e;border-radius:13px;padding:18px 20px 17px;box-shadow:0 18px 80px #000b;font:14px/1.45 "Microsoft YaHei",system-ui,sans-serif}
#dummyDialog::backdrop{background:#070e1d99}
#dummyDialog .flex{justify-content:space-between;gap:8px}
#dummyDismiss{min-height:26px;padding:0 5px;font-size:20px;color:#bbcde5;background:none;border:0}
#dummyWeapon{font-size:12px;color:#acc4e8;margin:4px 0 13px;overflow-wrap:anywhere}
#dummyScale{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-bottom:12px;color:#b7c9e3;font-size:12px;font-variant-numeric:tabular-nums}
#dummyScale>div{padding:9px 12px;background:#101927;border:1px solid #36465f;border-radius:7px}
#dummyScale>div>div{display:flex;align-items:center;justify-content:space-between;gap:4px;flex-wrap:wrap;margin-bottom:3px}
#dummyReference{grid-column:1/-1}
#dummyScale strong{color:#90c3ff;font-size:19px;line-height:1.3}
#dummyScale b{color:#f2f6ff;font-size:14px;margin-left:4px}
@media(max-width:390px){#dummyScale>div{padding:8px}#dummyScale strong{font-size:16px}}
#dummyGrid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:7px}
@media(max-width:390px){#dummyGrid{grid-template-columns:repeat(3,minmax(0,1fr));grid-template-rows:repeat(4,auto);grid-auto-flow:column}}
#dummyGrid button{position:relative;line-height:1.5;white-space:pre-line;padding:5px 1px;color:#c5d2e8;font-size:13px;background:#202d42;border-color:#394b67}
#dummyGrid button:hover,#dummyAttack button:hover{border-color:#7aa6ef;background:#2a3f60}
#dummyDialog button[aria-pressed=true]{color:#fff;background:#284a80;border-color:#80b5ff;box-shadow:inset 0 0 0 1px #80b5ff}
#dummyGrid button[aria-pressed=true]::after{content:"✓";position:absolute;top:1px;right:5px;color:#a4d6ff;font-size:11px}
#dummyAttackSection{margin-top:15px}
#dummyAttack{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;margin-top:7px}
#dummyAttack button{padding:5px 1px;font-size:13px}
#dummyInfo{margin-top:10px;line-height:1.65}
#dummyDialog .dummyFooter{margin-top:16px;justify-content:flex-end;padding-top:13px;border-top:1px solid #334158}
#dummyApply{background:#416ed7;border-color:#618ff6;min-width:88px}
@media(max-width:455px){#dummyDialog{padding:14px 12px}#dummyGrid button,#dummyAttack button{font-size:12px}#dummyGrid button[aria-pressed=true]::after{display:none}}
@media(max-width:730px){.controls{grid-template-columns:1fr 1fr 1fr}.runrow{flex-wrap:wrap}.runrow label{flex-basis:45%}header{flex-wrap:wrap;padding:11px 14px}.title{flex-basis:70%}.actions{order:3}.setup{padding:12px}.nav{gap:12px;margin:8px 12px 0}#table{padding:0 12px}#filter{width:110px}#belt{flex-basis:100%;text-align:left}.nav button{padding:7px 0}#notice,#metrics,.under,details{margin-left:12px;margin-right:12px}}
</style>
<main role="dialog" aria-modal="false" aria-label="符文模拟">
<header>
<div class="title"><svg width="36" height="39" viewBox="0 0 36 40" aria-hidden="true"><path d="M18 2 33 11 31 28 18 38 5 28 3 11Z" fill="#354882" stroke="#9fc0ff" stroke-width="1.5"/><path d="M3 11 18 17 33 11 18 2Z" fill="#6285e6"/><path d="M18 17 31 28 33 11Z" fill="#5264ad"/><path d="m18 8 8 11-8 13-8-13z" fill="#1c2546" stroke="#c7d9ff" stroke-width="1.4"/><path d="m18 13 4 6-4 8-4-8z" fill="#82e9fa"/></svg>
<div><h2>符文模拟</h2><small id="source">正在读取当前配装</small></div></div>
<div class="actions"><button id="live">读取当前配装</button><button id="clip">从剪贴板导入</button></div>
<button id="close" title="关闭" aria-label="关闭">×</button>
</header>
<div id="body">
<div class="setup">
<div class="controls">
<label>战斗地图<select id="zone"></select></label>
<label id="dummyField" hidden>假人参数<button id="dummyButton" type="button" aria-haspopup="dialog">假人设置</button></label>
<label id="tierField">难度<select id="tier"></select></label>
<label id="roomField" hidden>怪物等级<input id="roomLevel" type="number" min="20" max="400" step="1" required placeholder="20～400"></label>
<label>优化目标<select id="goal"><option value="dps">个人输出</option><option value="xp">个人战斗经验</option><option value="deaths">生存 · 减少死亡</option><option value="clear">通关效率</option><option value="winRate" hidden disabled>迷宫胜率</option><option value="income">预期净收益</option></select></label>
<label>候选品级<select id="grade"><option value="6">G6</option><option value="5">G5</option><option value="4">G4</option><option value="3" selected>G3</option><option value="2">G2</option><option value="1">G1</option><option value="0">G4～G6 分别测</option></select></label>
<label>基础轮次与时长<select id="mode"><option value="3,600">3 轮 × 10 分钟</option><option value="5,1800">5 轮 × 30 分钟</option><option value="10,3600" selected>10 轮 × 1 小时</option><option value="10,7200">10 轮 × 2 小时</option><option value="10,10800">10 轮 × 3 小时</option></select></label>
</div>
<div class="runrow">
<label id="who">分析成员<select id="member"></select></label>
<label>模拟替换位置<select id="target"></select></label>
<div id="belt"></div>
<button id="start">开始模拟</button>
</div>
<div id="hint" class="note"></div>
</div>
<div id="notice" role="status" aria-live="polite"></div>
<div id="progress" hidden><div class="track"><div></div></div></div>
<div id="metrics" hidden></div>
<div class="nav"><button id="rank">个人词条强度排行</button><button id="diag" class="on">当前符石诊断</button><input id="filter" type="search" placeholder="搜索词条" aria-label="搜索词条"></div>
<div id="table"></div>
<div class="under"><div id="legend"></div><div id="sub"></div></div>
<details><summary>模拟与推荐规则</summary>
<p>只在本机模拟，不修改游戏配装。使用开启窗口或上次读取时的配装，切换配装后可点“读取当前配装”更新。默认单人跑图。导入整队后保留队友，改动仅作用于所选成员。计算包含装备强化、技能、触发条件、吃喝、房屋、成就与神龛，不含临时增益。</p>
<p>读取当前配装时，按配装 ID 匹配迷宫自动化设置。优先选择当前路径上的怪物，同一配装的其他怪物可在战斗地图切换。默认怪物等级为迷宫增益后的战斗等级加上该怪物的跳过阈值。缺少数据时使用本层已知房间等级，可手动调整。迷宫用当前探索或自动化设置中的咖啡箱和食物箱，计入五项迷宫升级，禁用普通吃喝。</p>
<p>假人仅测个人输出。默认中闪避，伤害保留率 75%。按原配装常驻精准、穿透反推假人面板，其他攻击方式按中闪避计算，其他伤害类型按 75% 保留率计算。原配装、诊断、候选与复测使用同一组数值。目标命中率按主武器普攻计算，伤害保留率按非暴击直伤计算。技能、临时增益、减益及暴击可使战斗结果偏离目标。</p>
<p>按原配装计算你对各难度普通怪物的命中率和伤害保留率，对比这两项与目标值的差距，权重相同。假人取两项综合最接近的普通怪物作为血量参考，闪避和防御仍按所选档位计算。不同档位可能匹配到同一只怪物，血量也可能随换档大幅变化。</p>
<p>低或中闪避搭配低、中、高护甲或抗性时，每波随机 3～5 只假人。高闪避或极高护甲、抗性时，每波随机 3～4 只。各数量等概率，面板生命为单只生命。清场 3 秒后出现下一波同档满血假人。等待时间计入个人输出，普攻和施法另计时间。过量伤害可带到下一只，半血效果按实际剩余生命判定。假人不会激怒。重盾可选假人攻击方式，假人攻击、近战、远程和魔法等级暂定为 100，普攻基础间隔 3 秒，魔法按 50 级技能循环施放。</p>
<p>迷宫逐次挑战同一只怪物，获胜、阵亡或超时后重新开始，每场限时 120 秒。胜率按每轮击杀数除以尝试次数后取平均，最后一次未结束的尝试也计入分母。胜率变化以百分点表示。</p>
<p>原配装保留全部已装词条。诊断和候选只测试与所选成员主手或双手武器匹配的精准度，空手按近战计算。战斗掉落率和战斗稀有发现仅在预期净收益模式下测试。</p>
<p>伤害及物理、元素增幅候选按武器类型筛选，重盾保留近战和防御伤害。个人输出、通关效率、迷宫胜率不测试经验类候选。</p>
<p>同一轮用相同随机种子模拟原配装和各方案。诊断每次移除一条，排行每次仅替换指定位置。未装符石的开放槽按放入一颗新战斗符石计算。同石不重复同名词条，跨石同名特殊词条仅最高品级生效。各条收益不能直接相加。</p>
<p>首轮从原配装的实际攻击和受击中取样，按技能、伤害类型、精准、暴击、穿透和对手防御估算词条相对空位的贡献。按所选目标计入生存、团队输出占比、经验分配或掉落收益。攻速、施法、回响和冷却等效果为近似估计，只用于分配模拟次数。</p>
<p>目标评分达到 1% 为高优先级，大于 0 但不足 1% 为中，其余为低。高、中、低分别模拟基础轮次的 4、2、1 倍。诊断也按此分配。每项仅和相同轮次、相同种子的原配装比较，排行看实测平均改善量。</p>
<p>中高优先级候选即使初筛下降也会独立复测，另纳入初筛改善最多的前五个正收益方案。每项复测使用与自身初筛相同的轮次和一组全新的种子，重新模拟原配装。悬停词条名可查看效果、数值和估算依据。</p>
<p>± 为配对差值的两倍标准误，用于估计波动。复测提升扣除这项余量后仍为正才推荐，优先选择扣除后提升最大的方案。短局和稀少事件仍可能影响判断。</p>
<p>生存按每小时减少的死亡次数排序。副本效率按通关数，普通图按清场数。仅普通图可估净收益，按本次读取的市场买价计算预期掉落，扣除按卖价计算的吃喝成本。缺价时取另一侧报价或商店价，未计税费。</p>
</details></div>
<dialog id="dummyDialog" aria-labelledby="dummyTitle">
<div class="flex"><h2 id="dummyTitle">假人设置</h2><button id="dummyDismiss" aria-label="关闭假人设置">×</button></div>
<div id="dummyWeapon"></div>
<div id="dummyScale" aria-live="polite" aria-atomic="true">
<div><div>目标命中率 <strong id="dummyHit"></strong></div><span id="dummyEvLabel"></span> <b id="dummyEvValue"></b></div>
<div><div>伤害保留率 <strong id="dummyKeep"></strong></div><span id="dummyResLabel"></span> <b id="dummyResValue"></b></div>
<div id="dummyReference"><div><span>参考怪物 <b id="dummyMonster"></b></span><span>单只生命 <strong id="dummyHP"></strong></span></div><span id="dummyMonsterStats"></span></div>
</div>
<div id="dummyGrid" role="group" aria-label="闪避与防御组合"></div>
<div id="dummyAttackSection" hidden>
<b>假人攻击方式</b>
<div id="dummyAttack" role="group" aria-label="假人攻击方式">
<button data-attack="none">不攻击</button><button data-attack="melee">近战攻击</button><button data-attack="ranged">远程攻击</button><button data-attack="magic">魔法攻击</button>
</div></div>
<div id="dummyInfo" class="note"></div>
<div class="flex dummyFooter"><button id="dummyCancel">取消</button><button id="dummyApply">应用设置</button></div>
</dialog>
</main>
`;
        document.body.appendChild(host);
        const by=id=>root.getElementById(id);
        const el=(tag,text,cls)=>{
            const node=document.createElement(tag);
            if(text!=null)node.textContent=text;
            if(cls)node.className=cls;
            return node;
        };
        const option=(id,text,value)=>{const node=el('option',text);node.value=String(value);by(id).appendChild(node);return node;};
        let source=null,layout=null,view='diag',result=null,controller=null,reading=false,closed=false;
        // 提示框挂在滚动区外，定位使用视口坐标，兼容居中和拖动后的窗口。
        const tip=el('div');
        tip.id='runeTip';tip.hidden=true;tip.setAttribute('role','tooltip');
        root.appendChild(tip);
        let tipOwner=null;
        function hideTip(){
            tipOwner?.removeAttribute('aria-describedby');
            tipOwner=null;tip.hidden=true;
        }
        function showTip(node,row,theory){
            hideTip();
            if(!row?.hrid||!layout)return;
            const info=runeModifierInfo(row,layout,result?.target);
            const title=el('div',null,'tipTitle');
            title.append(el('b',info.title),el('strong',info.inactive?'未生效':info.value,info.inactive?'tipWarn':''));
            tip.replaceChildren(title,el('div',info.base+(info.inactive?'　折算 '+info.value:''),'tipBase'),el('div',info.description));
            if(!info.inactive&&row.hrid==='/talisman_modifiers/smite'&&isDummy()&&dummyKind()){
                const {ev,res}=dummySettings();
                const hp=dummyKind().references[ev][res].maxHitpoints;
                const extra=info.amount*Math.min(1,hp/10000);
                tip.appendChild(el('div','当前假人 '+number(hp)+' HP，增伤 +'+number(extra*100,6)+'%','tipNote'));
            }
            if(info.note)tip.appendChild(el('div',info.note,info.inactive?'tipWarn':'tipNote'));
            if(theory)tip.appendChild(el('div',theory,'tipTheory'));
            tipOwner=node;node.setAttribute('aria-describedby',tip.id);
            tip.hidden=false;
            const a=node.getBoundingClientRect(),h=host.getBoundingClientRect();
            const w=tip.offsetWidth,height=tip.offsetHeight,margin=10;
            let x=a.right+margin,y=a.top;
            if(x+w>innerWidth-margin){
                if(a.left>=w+2*margin)x=a.left-w-margin;
                else{
                    x=a.left;
                    y=a.bottom+margin+height<=innerHeight-margin?a.bottom+margin:a.top-height-margin;
                }
            }
            tip.style.left=(Math.max(margin,Math.min(x,innerWidth-w-margin))-h.left)+'px';
            tip.style.top=(Math.max(margin,Math.min(y,innerHeight-height-margin))-h.top)+'px';
        }
        function withRuneTip(node,row,theory){
            node.classList.add('runeHelp');
            if(node.tagName!=='SELECT')node.tabIndex=0;
            const open=()=>showTip(node,typeof row==='function'?row():row,theory);
            const leave=()=>{if(tipOwner===node)hideTip();};
            node.addEventListener('mouseenter',open);
            node.addEventListener('mouseleave',leave);
            if(node.tagName!=='SELECT')node.addEventListener('focus',open);
            node.addEventListener('blur',leave);
            return node;
        }
        root.addEventListener('scroll',hideTip,true);
        withRuneTip(by('target'),()=>layout?.targets.find(x=>x.key===by('target').value));
        by('target').addEventListener('mousedown',hideTip);
        const owner=currentTabCharacter;
        const close=()=>{
            if(closed)return;
            closed=true;controller?.abort();runeClearIdleWorkers();clearInterval(watcher);
            host.remove();document.removeEventListener('keydown',keyDown,true);
            window.removeEventListener('resize',fit);closeRunePanel=null;
        };
        function keyDown(e){
            if(e.key!=='Escape')return;
            e.stopPropagation();
            if(by('dummyDialog').open){e.preventDefault();by('dummyDialog').close();}
            else close();
        }
        const watcher=setInterval(()=>{if(!host.isConnected||currentTabCharacter!==owner)close();},1000);
        closeRunePanel=close;
        by('close').onclick=close;document.addEventListener('keydown',keyDown,true);
        const header=root.querySelector('header');
        let drag=null;
        function place(left,top){
            host.style.transform='none';
            host.style.left=Math.max(0,Math.min(left,window.innerWidth-host.offsetWidth))+'px';
            host.style.top=Math.max(0,Math.min(top,window.innerHeight-host.offsetHeight))+'px';
        }
        function fit(){hideTip();if(host.style.transform==='none')place(host.offsetLeft,host.offsetTop);}
        window.addEventListener('resize',fit);
        header.onpointerdown=e=>{
            if(e.button!==0||e.target.closest('button'))return;
            hideTip();
            const box=host.getBoundingClientRect();drag={x:e.clientX-box.left,y:e.clientY-box.top};
            header.setPointerCapture(e.pointerId);
        };
        header.onpointermove=e=>{if(drag)place(e.clientX-drag.x,e.clientY-drag.y);};
        header.onlostpointercapture=header.onpointercancel=header.onpointerup=()=>{drag=null;};
        let maps=RUNE_ZONES;
        const zoneMeta=()=>maps.find(z=>z[0]===by('zone').value);
        const selectedLab=()=>zoneMeta()?.[5];
        const isDummy=()=>by('zone').value==='dummy';
        const dummyKind=()=>source?.dummyKinds?.[source.index];
        const dummySettings=()=>source.dummySettings[source.index];
        const dummyAttackName={none:'不攻击',melee:'近战普攻',ranged:'远程普攻',magic:'魔法轮换'};
        const dummySummary=(kind,v)=>{
            const ref=kind.references[v.ev][v.res];
            return '目标命中率 '+kind.hitRates[v.ev]+'%（'+kind.evasionName+' '+number(kind.evasions[v.ev])+
                '） · 伤害保留率 '+kind.retentionRates[v.res]+'%（'+kind.resistanceName+' '+number(kind.resistances[v.res])+'） · '+
                runeDummyWaveLabel(v.ev,v.res)+' · 单只生命 '+number(ref.maxHitpoints)+'（参考 '+runeDummyReferenceName(ref)+'） · '+dummyAttackName[v.attack];
        };
        async function prepareDummy(){
            const current=source;
            if(current.dummyKinds||current.loadingDummy)return;
            current.loadingDummy=true;current.dummyError='';
            try{
                current.dummyKinds=await runeInspectDummyProfiles(current.team);
                current.dummySettings=current.dummyKinds.map(kind=>({ev:1,res:1,attack:kind.shield?'melee':'none'}));
            }catch(e){current.dummyError=e.message||String(e);}
            finally{
                current.loadingDummy=false;
                if(!closed&&source===current&&isDummy())settings();
            }
        }
        function editDummy(){
            const kind=dummyKind();
            if(!kind||controller||reading||!isDummy())return;
            const draft={...dummySettings()};
            const grid=by('dummyGrid'),dialog=by('dummyDialog');
            const role=kind.shield?'重盾 · ':kind.hammer?'锤 · ':'';
            const penName=kind.defense==='armor'?'护甲穿透':kind.resistanceName.replace('抗性','穿透');
            by('dummyWeapon').textContent=(readSimulatorCharacterName(source.team[source.index])||'成员 '+position())+
                ' · '+role+kind.accuracyName+' '+number(kind.accuracy)+' · '+penName+' '+number(kind.penetration*100)+'%';
            by('dummyEvLabel').textContent='假人'+kind.evasionName;
            by('dummyResLabel').textContent='假人'+kind.resistanceName;
            by('dummyAttackSection').hidden=!kind.shield;
            function paint(){
                by('dummyHit').textContent=kind.hitRates[draft.ev]+'%';
                by('dummyKeep').textContent=kind.retentionRates[draft.res]+'%';
                by('dummyEvValue').textContent=number(kind.evasions[draft.ev]);
                by('dummyResValue').textContent=number(kind.resistances[draft.res]);
                const ref=kind.references[draft.ev][draft.res];
                by('dummyMonster').textContent=runeDummyReferenceName(ref);
                by('dummyHP').textContent=number(ref.maxHitpoints);
                by('dummyMonsterStats').textContent='怪物'+kind.evasionName+' '+number(ref.evasion)+' · '+kind.resistanceName+' '+number(ref.resistance)+' · 仅采用生命值';
                for(const b of grid.children)b.setAttribute('aria-pressed',String(Number(b.dataset.ev)===draft.ev&&Number(b.dataset.res)===draft.res));
                for(const b of by('dummyAttack').children)b.setAttribute('aria-pressed',String(b.dataset.attack===draft.attack));
                const attackInfo=draft.attack==='magic'?'每只假人依次循环施放 50 级火球、缠绕、流水冲击，不穿插普攻。':
                    draft.attack==='none'?'假人不会攻击或反击，仅测个人输出。':'每只假人只进行'+dummyAttackName[draft.attack]+'，不释放技能。';
                by('dummyInfo').textContent=runeDummyWaveLabel(draft.ev,draft.res)+'，清场 3 秒后刷新。'+attackInfo;
            }
            grid.replaceChildren();
            const evasionLevels=['低','中','高'];
            const defenseLevels=['低','中','高','极高'];
            const defenseLabel=kind.defense==='armor'?'护甲':'抗性';
            for(const [i,ev] of evasionLevels.entries())for(const [j,keep] of kind.retentionRates.entries()){
                const ref=kind.references[i][j];
                const hp='生命 '+number(ref.maxHitpoints);
                const b=el('button',ev+kind.evasionName+'\n'+defenseLevels[j]+defenseLabel+'\n'+hp);
                b.dataset.ev=i;b.dataset.res=j;
                b.title='命中 '+kind.hitRates[i]+'% · '+kind.evasionName+' '+number(kind.evasions[i])+'\n'+
                    '保留 '+keep+'% · '+kind.resistanceName+' '+number(kind.resistances[j])+'\n'+hp+' · '+runeDummyReferenceName(ref)+'\n'+
                    runeDummyWaveLabel(i,j)+' · 清场 3 秒后出现下一波';
                b.onclick=()=>{draft.ev=i;draft.res=j;paint();};
                grid.appendChild(b);
            }
            for(const b of by('dummyAttack').children)b.onclick=()=>{if(kind.shield){draft.attack=b.dataset.attack;paint();}};
            by('dummyApply').onclick=()=>{
                const changed=Object.keys(draft).some(k=>draft[k]!==dummySettings()[k]);
                dialog.close();
                if(changed){source.dummySettings[source.index]=draft;reset();}
            };
            paint();dialog.showModal();grid.querySelector('[aria-pressed=true]').focus();
        }
        by('dummyButton').onclick=editDummy;
        by('dummyCancel').onclick=by('dummyDismiss').onclick=()=>by('dummyDialog').close();
        const validLevel=()=>{
            const level=by('roomLevel').valueAsNumber;
            return !selectedLab()||(Number.isInteger(level)&&level>=20&&level<=400);
        };
        const statName=k=>k==='clear'?(selectedLab()?'击杀 / 时':zoneMeta()?.[4]?'通关 / 时':runeStats.clear):runeStats[k];
        const lineName=line=>'槽 '+line.slot+' · '+(line.blank?'新增词条':runeName(line.hrid)+' G'+line.grade);
        const position=()=>source.positions?.[source.index]??source.index+1;
        const number=(n,places=2)=>Number(n).toLocaleString('zh-CN',{maximumFractionDigits:places});
        const gain=row=>{
            if(Math.abs(row.delta)<1e-9)return '持平';
            const v=row.effect,sign=v>0?'+':'−';
            return sign+(Math.abs(v)<0.01?'<0.01':number(Math.abs(v)))+(by('goal').value==='winRate'?' 个百分点':row.absolute?'':'%');
        };
        const tone=row=>row.delta>1e-9?'pos':row.delta< -1e-9?'neg':'muted';
        function announce(text,cls=''){by('notice').textContent=text;by('notice').className=cls;}
        function settings(){
            const zone=zoneMeta(),income=by('goal').value==='income';
            const dummy=isDummy(),kind=dummyKind();
            by('dummyButton').disabled=!!controller||reading||!dummy||!kind;
            by('start').disabled=reading||(!controller&&(!layout?.count||!zone||source.team.length>zone[3]||!validLevel()||(dummy&&!kind)));
            by('start').textContent=controller?'停止模拟':'开始模拟';
            by('start').className=controller?'busy':'';
            for(const field of root.querySelectorAll('select,#roomLevel,#live,#clip,.pick'))field.disabled=!!controller||reading||(dummy&&field.id==='goal');
            if(dummy){
                by('hint').textContent=kind?dummySummary(kind,dummySettings())+' · 仅测试个人输出':
                    source.dummyError||'正在读取原配装并匹配参考怪物…';
                return;
            }
            const lab=selectedLab();
            if(lab){
                const n=source.labyrinths.length,level=by('roomLevel').valueAsNumber;
                const custom=validLevel()&&level!==lab.level;
                const supplies=lab.crates.map(runeName).join('、')||'无战斗补给箱';
                by('hint').textContent=(n>1?'此配装关联 '+n+' 种怪物，可切换地图。':'')+
                    (custom?'手动设为 '+level+' 级':lab.reason)+' · '+supplies+' · 已计入迷宫升级，禁用普通吃喝。';
                return;
            }
            by('hint').textContent=income?'普通图预期净收益按本次市场报价估算，扣除食物与饮料。':
                by('goal').value==='deaths'?'生存改善以每小时少死几次表示。原配装零死亡时，可切换输出或经验目标。':
                (by('target').value==='auto'?'自动选位优先补空位，满槽时选择被覆盖或实测贡献最低的一条。':'只替换所选位置，其余符石和配装保持不变。')+
                (zone?.[4]?' 副本建议选择较长时长，暂不估算净收益。':'');
        }
        function zoneChanged(tier){
            const zone=zoneMeta();by('tier').replaceChildren();
            const lab=selectedLab(),goal=by('goal');
            const dummy=isDummy();
            by('tierField').hidden=!!lab||dummy;
            by('dummyField').hidden=!dummy;
            if(dummy){
                if(!goal.dataset.previous)goal.dataset.previous=goal.value;
                goal.value='dps';
                prepareDummy();
            }else if(goal.dataset.previous){goal.value=goal.dataset.previous;delete goal.dataset.previous;}
            goal.disabled=dummy;
            by('roomField').hidden=!lab;
            by('roomLevel').value=lab?.level??'';
            const winRate=goal.querySelector('[value=winRate]');
            winRate.hidden=winRate.disabled=!lab;
            goal.querySelector('[value=income]').disabled=!!lab||!!zone?.[4];
            if(goal.selectedOptions[0]?.disabled)goal.value='dps';
            if(!zone||lab||dummy)return;
            for(let i=0;i<=zone[2];i++)option('tier','T'+i,i);
            by('tier').value=String(Math.max(0,Math.min(Number(tier)||0,zone[2])));
        }
        function selection(){
            const member=source.team[source.index];
            layout=runeLayout(member);
            by('source').textContent=(readSimulatorCharacterName(member)||'成员 '+position())+'  /  '+source.label;
            by('source').title=by('source').textContent;
            by('target').replaceChildren();
            option('target','自动选择位置','auto');
            for(const x of layout.targets){
                const opt=option('target',lineName(x),x.key);
                if(!x.blank){
                    const info=runeModifierInfo(x,layout);
                    opt.title=[info.title+'  '+info.value,info.base,info.description,info.note].filter(Boolean).join('\n');
                }
            }
            by('belt').textContent=layout.count?runeName(layout.belt.itemHrid)+' +'+Number(layout.belt.enhancementLevel||0)+' · '+layout.count+' 槽':'无可用腰带';
            reset();
        }
        function reset(){
            view='diag';result=null;by('filter').value='';
            by('metrics').hidden=true;by('progress').hidden=true;
            if(!layout?.count)announce('当前配装没有可用的符石槽。请选用带战斗腰带的配装，或从剪贴板导入。','warn');
            else if(!zoneMeta())announce('没有可用的战斗地图，请检查导入人数。','warn');
            else if(!validLevel())announce('请输入 20～400 之间的整数作为怪物等级。','warn');
            else announce((source.team.length===1?'单人模拟':source.team.length+' 人组队模拟')+' · '+zoneMeta()[1]+' '+
                (isDummy()?'':selectedLab()?by('roomLevel').value+' 级':by('tier').selectedOptions[0]?.textContent)+'　'+
                (layout.lines.length?'开始后将逐条测试现有词条，再模拟替换方案。':'当前没有已装词条，将在开放槽位模拟新符石。'));
            render();settings();
        }
        async function load(clipboard=false){
            if(controller||reading)return;
            reading=true;settings();
            try{
                const next=clipboard?runeReadJSON(await readSimulatorClipboardJSON()):runeReadSelected();
                if(closed)return;
                for(const item of next.team)item.slottedTalismans=runeLayout(item).stones;
                const previous=by('zone').value;
                source=next;
                by('member').replaceChildren();by('who').hidden=source.team.length===1;
                source.team.forEach((p,j)=>option('member',(source.positions?.[j]??j+1)+' · '+(readSimulatorCharacterName(p)||'未命名'),j));
                by('member').value=String(source.index);
                by('zone').replaceChildren();
                // 迷宫仅限当前配装的单人模拟，不沿用上次读取或剪贴板里其他人的绑定。
                const matched=(source.labyrinths||[]).map(lab=>[lab.hrid,'迷宫 · '+lab.name,0,1,0,lab]);
                const dummyMap=['dummy','假人',0,5,0];
                maps=[...matched,dummyMap,...RUNE_ZONES];
                const available=maps.filter(z=>z[3]>=source.team.length);
                for(const z of available)option('zone',(z[4]?'副本 · ':'')+z[1],z[0]);
                const picked=available.find(z=>z[0]===next.zone)||available.find(z=>z[0]===previous)||available.find(z=>z!==dummyMap)||dummyMap;
                if(picked)by('zone').value=picked[0];
                zoneChanged(next.zone===picked?.[0]?next.tier:0);selection();
                if(next.unconfirmed)announce('未识别出本人，已选中数据第 '+position()+' 位。请确认分析成员和战斗地图。','warn');
                else if(next.zone&&picked?.[0]!==next.zone)announce('原地图不可用，请确认当前地图和难度后再模拟。','warn');
            }catch(e){
                if(!source)by('source').textContent='等待读取配装';
                announce((e.message||String(e))+(source?'。已保留上次读取的数据。':''),'error');
            }finally{reading=false;settings();fit();}
        }
        function metricCards(){
            const metrics=by('metrics');metrics.replaceChildren();metrics.hidden=!result;
            if(!result)return;
            for(const key of Object.keys(result.base[0])){
                const cell=el('div',null,result.goal===key?'picked':'');
                cell.title='原配装共 '+result.base.length+' 轮。表中每行按本项实际轮数匹配对照。';
                cell.append(el('small','原配装 · '+statName(key)),el('strong',number(runeMean(result.base,key),key==='xp'||key==='income'?0:2)+(key==='winRate'?'%':'')));
                metrics.appendChild(cell);
            }
        }
        function render(){
            hideTip();
            const ranking=view==='rank',goal=by('goal').value;
            by('rank').classList.toggle('on',ranking);by('diag').classList.toggle('on',!ranking);
            const table=el('table'),tr=el('tr'),thead=el('thead'),body=el('tbody');
            const cols=ranking?['排名','候选词条',statName(goal),'初筛变化','改善轮次','独立复测','判断']:
                ['位置','当前词条','移除后 '+statName(goal),'当前贡献','诊断','模拟位置'];
            for(const title of cols)tr.appendChild(el('th',title));
            thead.appendChild(tr);table.append(thead,body);
            const list=ranking?result?.ranking||[]:result?.diagnosis||layout?.lines||[];
            const filter=by('filter').value.trim().toLowerCase();
            const nameCell=row=>{
                const cell=el('td');
                let theory='';
                if(RUNE_MODS.get(row.hrid))cell.appendChild(el('span','✦','star'));
                cell.append(runeName(row.hrid),el('span','G'+row.grade,'grade'));
                if(row.theory){
                    const p=row.theory,level=['低','中','高'][p.priority];
                    const pct=v=>number(100*v,3)+'%';
                    cell.appendChild(el('small',level+'优先 · '+row.n+' 轮','simInfo '+['','mid','high'][p.priority]));
                    const note=['相对该位置留空的理论贡献','估算增伤 '+number(p.damagePerSecond,3)+' / 秒（'+pct(p.damage)+'）'];
                    if(p.defense)note.push('生存 '+pct(p.defense));
                    if(goal==='xp')note.push('经验加成 '+pct(p.xp));
                    if(goal==='income')note.push('掉落收益变化 '+pct(p.income));
                    if(p.mana)note.push('战斗中缺蓝');
                    if(p.sustain)note.push('受击与续航');
                    note.push('目标评分 '+pct(p.score)+'，仅用于分配轮次');
                    theory=note.join('\n');
                }
                return withRuneTip(cell,row,theory);
            };
            const effectCell=(row,phase)=>{
                const cell=el('td',gain(row),tone(row));
                if(row.margin>0){
                    const units=goal==='winRate'?' 个百分点':row.absolute?'':'%';
                    const margin='±'+(row.margin<0.01?'<0.01':number(row.margin))+units;
                    cell.appendChild(el('small',margin,'uncertainty'));
                }
                const unit=goal==='winRate'?'%':'',to=ranking?' → 方案 ':' → 移除后 ';
                cell.title=phase+' '+row.n+' 轮 · '+row.win+(ranking?' 轮改善':' 轮保留更好')+
                    '\n'+statName(goal)+'　原配装 '+number(row.mean)+unit+to+number(row.value)+unit;
                if(phase==='独立复测')cell.appendChild(el('small',row.win+' / '+row.n+' 轮改善','simInfo'));
                if(row.baseDeaths!=null&&goal!=='deaths')cell.title+='\n死亡 / 时　原配装 '+number(row.baseDeaths)+to+number(runeMean(row.samples,'deaths'));
                return cell;
            };
            let visible=0;
            list.forEach((row,i)=>{
                if(filter&&!(runeName(row.hrid)+' G'+row.grade+' '+row.hrid).toLowerCase().includes(filter))return;
                visible++;
                const t=el('tr'),tested=row.samples!=null;
                const unit=goal==='winRate'?'%':'';
                const valueCell=el('td',tested?number(row.value)+unit:'—');
                if(tested&&!row.same)valueCell.appendChild(el('small','对照 '+number(row.mean)+unit,'simInfo'));
                t.append(el('td',ranking?i+1:'槽 '+row.slot+' · '+(row.line+1),'muted'),nameCell(row),
                    valueCell,tested?effectCell(row,ranking?'初筛':'诊断'):el('td','—','muted'));
                if(ranking){
                    const confirmed=result.recommendation===row;
                    const tag=row.same?'当前词条':confirmed?'推荐':
                        row.check?(row.check.stable?(row.check.delta>0?'复测有提升':'复测下降'):'差异不明确'):
                        Math.abs(row.delta)<1e-9?'未见提升':row.stable?(row.delta>0?'有提升':'下降'):'波动较大';
                    t.append(el('td',row.same?'基准':row.win+' / '+row.n,'muted'),row.check?effectCell(row.check,'独立复测'):el('td','—','muted'),
                        el('td',tag,confirmed?'pos':row.check&&!row.check.stable?'watch':'muted'));
                }else{
                    const label=row.reason||(row.tied?'同级重复，留一条':!tested?'待模拟':Math.abs(row.delta)<1e-9?'实测持平':!row.stable?'建议加测':row.delta>0?'建议保留':'可优先替换');
                    t.appendChild(el('td',label,row.reason?'watch':tested&&row.stable?tone(row):'muted'));
                    const control=el('td');
                    if(row.slot<=layout.count){
                        const pick=el('button',by('target').value===row.key?'已选中':'选作替换','pick');
                        pick.disabled=!!controller||reading;
                        pick.onclick=()=>{by('target').value=row.key;reset();by('body').scrollTop=0;};
                        control.appendChild(pick);
                    }
                    t.appendChild(control);
                }
                body.appendChild(t);
            });
            if(!visible){
                const t=el('tr');
                const empty=el('td',filter?'没有匹配的词条':ranking?(controller?'正在逐一模拟候选方案…':'开始模拟后展示候选词条与原配装的差值'):
                    (layout?.count?'当前没有战斗符石词条，可直接模拟空位。':'请读取带战斗腰带的配装。'),'empty');
                empty.colSpan=cols.length;t.appendChild(empty);body.appendChild(t);
            }
            by('table').replaceChildren(table);
            by('legend').textContent=ranking?'悬停词条名查看效果与数值。✦ 特殊词条。高 / 中 / 低优先分别跑 4 / 2 / 1 倍基础轮次。每行与同轮原配装对照，按初筛实测改善量排序。± 为两倍标准误。':
                '每次仅移除一条。正值代表保留有利，负值代表移除更好。悬停词条名可查看效果、数值和轮次依据。± 为两倍标准误。';
            by('sub').textContent=visible+' / '+list.length+' 条'+(goal==='deaths'?' · 单位为次/小时':goal==='winRate'?' · 变化为百分点':result&&runeMean(result.base,goal)<=0?' · 显示绝对变化量':'');
            fit();
        }
        function finish(){
            const target=result.target,top=result.recommendation;
            const label=el('span',lineName(target));
            if(!target.blank)withRuneTip(label,target);
            if(top){
                announce('','good');
                const recommended=withRuneTip(el('span',runeName(top.hrid)+' G'+top.grade),top);
                by('notice').append(label,'　→　推荐 ',recommended,'　·　'+statName(result.goal)+' 初筛改善 '+gain(top)+
                    '，独立复测 '+gain(top.check)+'（'+top.check.win+'/'+top.check.n+' 轮改善）');
            }else if(result.goal==='deaths'&&runeMean(result.base,'deaths')===0){
                announce('原配装在本次初筛中没有死亡，无法按减少死亡进一步区分。可提高'+(selectedLab()?'怪物等级':'难度')+'或换一个目标。','warn');
            }else if(selectedLab()&&['clear','winRate'].includes(result.goal)&&!result.ranking.some(c=>c.value>0)&&!runeMean(result.base,'clear')){
                announce('本次没有方案击败该怪物。可降低怪物等级，或改用个人输出查看差异。','warn');
            }else if(result.goal==='clear'&&zoneMeta()[4]&&!result.ranking.some(c=>c.value>0)&&!runeMean(result.base,'clear')){
                announce('本次没有方案完成副本。请加长模拟时间、降低难度或导入队伍。','warn');
            }else{
                const message=result.checkRounds?'独立复测后，未发现提升超过误差余量的候选。':'初筛没有正收益候选，未进行复测。';
                announce('','warn');
                by('notice').append(label,'　·　'+message);
            }
        }
        async function simulate(){
            if(controller){controller.abort();return;}
            if(!layout?.count||!zoneMeta()||!validLevel()||(isDummy()&&!dummyKind()))return;
            const lab=selectedLab();
            const run=new AbortController();controller=run;
            const [rounds,seconds]=by('mode').value.split(',').map(Number);
            const config={team:source.team,index:source.index,zone:by('zone').value,tier:lab||isDummy()?0:Number(by('tier').value),
                dummy:isDummy()?runeDummySnapshot(dummyKind(),dummySettings()):null,
                labyrinth:lab?{roomLevel:by('roomLevel').valueAsNumber,crates:lab.crates}:null,
                goal:isDummy()?'dps':by('goal').value,grade:Number(by('grade').value),position:by('target').value,rounds,seconds};
            result=null;view='diag';by('filter').value='';metricCards();settings();render();
            by('progress').hidden=false;by('progress').firstElementChild.firstElementChild.style.width='0%';
            by('body').scrollTop=0;
            announce('正在加载本地战斗引擎…');
            try{
                const report=await runeAnalyze(config,layout,run.signal,(label,done,total,partial)=>{
                    if(run.signal.aborted||closed)return;
                    if(partial){result=partial;metricCards();render();}
                    by('progress').firstElementChild.firstElementChild.style.width=(100*done/Math.max(1,total))+'%';
                    announce(label+'　'+done+' / '+total+(result?'　·　'+lineName(result.target):''));
                });
                if(closed||run.signal.aborted)return;
                result=report;view='rank';by('filter').value='';metricCards();finish();by('body').scrollTop=0;
            }catch(e){
                if(!closed)announce(run.signal.aborted?'已停止模拟。'+(result?'已完成的词条诊断仍可查看。':''):
                    '模拟失败 · '+(e.message||String(e)),run.signal.aborted?'warn':'error');
            }finally{
                controller=null;
                if(!closed){by('progress').hidden=true;settings();render();}
            }
        }
        by('start').onclick=simulate;by('clip').onclick=()=>load(true);by('live').onclick=()=>load();
        by('rank').onclick=()=>{view='rank';render();};by('diag').onclick=()=>{view='diag';render();};
        by('filter').oninput=render;
        by('zone').onchange=()=>{zoneChanged(by('tier').value);reset();};
        by('roomLevel').oninput=reset;
        by('member').onchange=()=>{source.index=Number(by('member').value);selection();};
        for(const id of ['tier','goal','grade','target','mode'])by(id).onchange=reset;
        load();
    }

    // 战斗配装页注入按钮；非战斗配装或离开页面时移除（每秒轮询同步）
    function syncLoadoutCopyButton() {
        if (GM_getValue(IMPORTER_HIDE_LOADOUT_BUTTONS_KEY, false) === true) {
            clearRuneButton();
            document.querySelector('.mwi-copy-combat-row')?.remove();
            return;
        }
        const panel = document.querySelector(LOADOUT_COPY_SELECTORS.selectedLoadout);
        const detailsEl = panel ? panel.querySelector(LOADOUT_COPY_SELECTORS.loadoutDetails) : null;
        const combatIcon = detailsEl?.querySelector('[class*="metadata"] svg use')?.getAttribute('href')?.split('#').pop();
        let row = document.querySelector('.mwi-copy-combat-row');
        if (!panel || combatIcon !== 'combat') {
            clearRuneButton();
            if (row) row.remove();
            return;
        }
        if (panel.querySelector('.mwi-copy-combat-btn')) {
            mountRuneButton(panel,panel.querySelector('.mwi-copy-combat-row'));
            return;
        }
        const container = panel.querySelector(LOADOUT_COPY_SELECTORS.buttonsContainer) || panel;
        const reference = container.querySelector('button:last-child');
        const button = reference ? reference.cloneNode(true) : document.createElement('button');
        if (!reference) {
            button.style.cssText = 'margin:4px;padding:4px 8px;border:none;border-radius:4px;background:#1976D2;color:#fff;cursor:pointer';
        }
        button.type = 'button';
        button.classList.add('mwi-copy-combat-btn');
        button.textContent = isZH ? '复制战斗模拟器数据' : 'Copy combat sim data';
        button.addEventListener('click', () => copyCombatSimulatorData());
        const importBtn = reference ? reference.cloneNode(true) : document.createElement('button');
        if (!reference) {
            importBtn.style.cssText = 'margin:4px;padding:4px 8px;border:none;border-radius:4px;background:#1976D2;color:#fff;cursor:pointer';
        }
        importBtn.type = 'button';
        importBtn.classList.add('mwi-import-sim-btn');
        importBtn.textContent = isZH ? '导入模拟器数据' : 'Import sim data';
        importBtn.addEventListener('click', () => importSimulatorDataToLoadout());
        row = document.createElement('div');
        row.className = 'mwi-copy-combat-row';
        row.style.cssText = 'display:flex;gap:8px;align-items:stretch;margin:4px 0;';
        button.style.flex = '1 1 0';
        button.style.minWidth = '0';
        importBtn.style.flex = '1 1 0';
        importBtn.style.minWidth = '0';
        container.insertAdjacentElement('afterend', row);
        // 样式随本插件的按钮行移除，单独使用计算器时保留原布局。
        const pairStyle=document.createElement('style');
        pairStyle.textContent='.mwi-calculator-preset-row:has(> .mwi-rune-sim-btn){display:flex;flex-flow:row nowrap;align-items:center;justify-content:space-between;gap:8px;width:100%;box-sizing:border-box}';
        row.append(pairStyle,button,importBtn);
        mountRuneButton(panel,row);
    }
    function startLoadoutCopyButtonSync() {
        setInterval(() => {
            try { syncLoadoutCopyButton(); }
            catch (error) { console.error('[MWI-Importer] 配装复制按钮同步失败', error); }
        }, 1000);
    }
})();
