// ==UserScript==
// @name         MWI-Importer-改配装导出
// @namespace    http://tampermonkey.net/
// @version      2.6.3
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
                const base=this.baseStats={...this.combatDetails.combatStats,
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
                this.rotation=attack==='magic'?['fireball','entangle','water_strike'].map(k=>new Ability('/abilities/'+k,50,[])):[];
                this.abilities=this.rotation.length?[this.rotation[0]]:[];
            }
            updateCombatDetails(){
                this.combatDetails.combatStats={...this.baseStats};
                super.updateCombatDetails();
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
                const count=minSpawnCount+Math.floor(Math.random()*(maxSpawnCount-minSpawnCount+1));
                return Array.from({length:count},(_,slot)=>new Dummy(slot));
            },
            failWave(){} // 同归于尽后引擎会调用此方法，假人没有副本波次需要回退。
        };
        return new DummySimulator(players,zone,null);
    }
    // 原配装和候选共享同一轮的随机条件。一次提前击杀或多打一次普攻，
    // 不应改变此后每一波的刷怪、其他角色的命中和暴击随机数。
    async function runePairedSimulation(sim,seconds,roundSeed){
        const originalRandom=Math.random;
        let seed=roundSeed,waveSeed=roundSeed,wave=0;
        const counts=[];
        function mix(x){
            x=Math.imul(x^(x>>>16),0x7feb352d);
            x=Math.imul(x^(x>>>15),0x846ca68b);
            return x^(x>>>16);
        }
        const start=sim.startNewEncounter;
        sim.startNewEncounter=function(){
            counts.length=0;
            seed=waveSeed=mix(roundSeed^Math.imul(++wave,0x85ebca6b));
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
                const saved=seed;
                seed=mix(waveSeed^Math.imul(channel+1,0x1b873593)^Math.imul(ordinal,0xc2b2ae35));
                try{return execute.call(this,input,ability);}
                finally{seed=saved;}
            };
        }
        pairAction('processAutoAttackEvent',false);
        pairAction('tryUseAbility',true);
        Math.random=()=>{
            seed=(seed+0x6d2b79f5)|0;
            let n=Math.imul(seed^(seed>>>15),1|seed);
            n^=n+Math.imul(n^(n>>>7),61|n);
            return ((n^(n>>>14))>>>0)/4294967296;
        };
        try{return await sim.simulate(seconds*1e9);}
        finally{Math.random=originalRandom;}
    }
    async function runeFight(config,stones,seed){
        const lab=config.labyrinth,dummy=config.dummy;
        if(lab){
            if(config.team.length!==1||!combatMonsterDetailMap[config.zone]?.isLabyrinthMonster)throw Error('无效的迷宫战斗配置');
            if(!Number.isInteger(lab.roomLevel)||lab.roomLevel<20||lab.roomLevel>400)throw Error('怪物等级需为 20～400 的整数');
            if(lab.crates.some(k=>!labyrinthCrateDetailMap[k]))throw Error('当前模拟引擎缺少迷宫补给箱数据');
        }
        const labyrinth=lab?new Labyrinth(config.zone,lab.roomLevel,lab.crates):null;
        const zone=lab||dummy?null:new Zone(config.zone,config.tier);
        const data=config.team.map((member,i)=>runePlayerDTO(member,i,lab));
        const maxLevel=Math.max(...data.map(p=>p.combatLevel));
        data[config.index].slottedTalismans=stones;
        const players=data.map(dto=>{
            dto.debuffOnLevelGap=-Math.min(0.9,3*Math.max(0,maxLevel/dto.combatLevel-1.2));
            return runeCreatePlayer(dto,zone,labyrinth);
        });
        const sim=dummy?runeDummySimulator(players,dummy,runeWeaponProfile(config.team[config.index])):new CombatSimulator(players,zone,labyrinth);
        const result=await runePairedSimulation(sim,config.seconds,seed);
        const id=players[config.index].hrid, hours=result.simulatedTime/3.6e12;
        let damage=0;
        for(const skills of Object.values(result.attacks[id]||{}))for(const hits of Object.values(skills)){
            for(const [hit,count] of Object.entries(hits))if(hit!=='miss')damage+=Number(hit)*count;
        }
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
        let config,weapon;
        self.onmessage=async({data})=>{
            try{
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
                const result=await runeFight(config,data.stones,data.seed);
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
    function runeEngineGzip(){return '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';}
    async function runeEngineURL(){
        if(typeof Worker!=='function'||typeof DecompressionStream!=='function')throw Error('请使用支持后台 Worker 和 gzip 解压的新版浏览器');
        const bytes=Uint8Array.from(atob(runeEngineGzip()),c=>c.charCodeAt(0));
        const unpacked=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
        const source=await new Response(unpacked).arrayBuffer();
        const functions=[runePlayerDTO,runePairedSimulation,runeFight,runeIncome,runeWeaponProfile,runeCreatePlayer,runeDummyProfile,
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
    async function runeAnalyze(config,layout,signal,notify){
        const {rounds,goal,grade,position}=config;
        signal.throwIfAborted();
        if(goal==='income'){
            notify('正在获取市场报价',0,1);
            config.prices=await runeMarket(AbortSignal.any([signal,AbortSignal.timeout(12000)]));
        }
        const url=await runeEngineURL();
        const pool=[],cache=new Map();
        let weapon=null;
        const cleanup=()=>{for(const w of pool)w.terminate();URL.revokeObjectURL(url);};
        signal.addEventListener('abort',cleanup,{once:true});
        try{
            signal.throwIfAborted();
            const cores=Math.max(1,Math.min(4,(navigator.hardwareConcurrency||4)-1));
            for(let i=0;i<cores;i++){
                const worker=new Worker(url);
                pool.push(worker);
                worker.postMessage({config});
            }
            // 缓存仅在本次分析内有效，队伍、地图和行情对所有方案相同。
            async function batch(label,cases,first,count){
                const jobs=[],results=cases.map(()=>[]);
                for(let j=0;j<cases.length;j++){
                    const stones=cases[j],fingerprint=JSON.stringify(stones);
                    for(let r=first;r<first+count;r++){
                        const key=r+'|'+fingerprint;
                        if(!cache.has(key)){
                            const job={stones,seed:(0x27d4eb2d+Math.imul(r,0x9e3779b9))>>>0};
                            jobs.push(job);cache.set(key,job);
                        }
                        results[j].push(cache.get(key));
                    }
                }
                let cursor=0,done=0;
                notify(label,0,jobs.length);
                async function run(worker){
                    while(cursor<jobs.length){
                        signal.throwIfAborted();
                        const job=jobs[cursor++];
                        job.result=await new Promise((resolve,reject)=>{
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
                            try{worker.postMessage({stones:job.stones,seed:job.seed});}catch(e){end(e);}
                        });
                        notify(label,++done,jobs.length);
                    }
                }
                await Promise.all(pool.map(run));
                signal.throwIfAborted();
                return results.map(list=>list.map(job=>job.result));
            }
            // 首批原配装结果会带回所选成员的武器，在生成移除方案前先筛掉无关词条。
            const [base]=await batch('模拟原配装',[layout.stones],0,rounds);
            const skipped=runeSkippedTests(weapon,goal);
            const diagnosis=layout.lines.map(line=>({...line,reason:line.reason||skipped.get(line.hrid)}));
            const tested=diagnosis.filter(line=>!line.reason);
            if(tested.length){
                const removed=await batch('诊断当前词条',tested.map(line=>runeVariant(layout,line,null)),0,rounds);
                tested.forEach((line,i)=>Object.assign(line,runeDiff(base,removed[i],goal,true)));
            }
            const auto=layout.targets.find(x=>x.blank)||diagnosis.filter(x=>x.slot<=layout.count)
                .sort((a,b)=>Number(!!b.reason)-Number(!!a.reason)||(a.delta??0)-(b.delta??0))[0];
            const target=layout.targets.find(x=>x.key===position)||auto;
            if(!target)throw Error('当前没有可用的战斗符石槽位');
            const partial={base,diagnosis,target,goal};
            notify('模拟候选词条',0,1,partial);
            const candidates=runeCandidates(layout,target,grade,weapon,goal);
            const samples=await batch('模拟候选词条',candidates.map(c=>c.stones),0,rounds);
            const ranking=candidates.map((c,i)=>({...c,...runeDiff(base,samples[i],goal)}))
                .sort((a,b)=>b.delta-a.delta||b.grade-a.grade);
            // 使用未参与初筛的独立随机种子复核前列结果，避免凭单次高值推荐。
            const best=ranking.filter(row=>row.delta>1e-9&&!row.same).slice(0,5);
            // 复测轮数只看初筛，避免根据复测结果决定是否继续抽样。所有入围方案共用一组新对照。
            const noisy=base.some(r=>r.deaths>0)||best.some(c=>!c.stable||c.samples.some(r=>r.deaths>0));
            const checkRounds=best.length?rounds*(noisy?4:2):0;
            if(checkRounds){
                const [control,...verify]=await batch('独立复测 · '+checkRounds+' 轮',[layout.stones,...best.map(c=>c.stones)],rounds,checkRounds);
                best.forEach((c,i)=>{c.check=runeDiff(control,verify[i],goal);});
            }
            // 复测提升扣除误差余量后仍为正才推荐，优先选择下限更高的候选。
            const recommendation=best.filter(c=>c.check.stable&&c.check.lower>0)
                .sort((a,b)=>b.check.lower-a.check.lower)[0];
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
<label>每个方案<select id="mode"><option value="3,600">3 轮 × 10 分钟</option><option value="5,1800" selected>5 轮 × 30 分钟</option><option value="10,3600">10 轮 × 1 小时</option></select></label>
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
<p>每轮用相同随机种子模拟原配装和各方案。诊断每次移除一条，排行每次仅替换指定位置。未装符石的开放槽按放入一颗新战斗符石计算。同石不重复同名词条，跨石同名特殊词条仅最高品级生效。各条收益不能直接相加。</p>
<p>初筛按平均改善量排序，最多复测前五个正收益候选。复测使用全新的随机种子，同时重跑原配装。通常复测轮数为初筛的 2 倍。若初筛时原配装或入围方案有死亡，或有入围方案的提升未超过误差余量，则复测 4 倍轮数。每轮按遭遇、攻击者及普攻或技能分别对齐随机数，保留真实的击杀、死亡及复活时间。</p>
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
        const owner=currentTabCharacter;
        const close=()=>{
            if(closed)return;
            closed=true;controller?.abort();clearInterval(watcher);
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
        function fit(){if(host.style.transform==='none')place(host.offsetLeft,host.offsetTop);}
        window.addEventListener('resize',fit);
        header.onpointerdown=e=>{
            if(e.button!==0||e.target.closest('button'))return;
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
            for(const x of layout.targets)option('target',lineName(x),x.key);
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
                cell.append(el('small','原配装 · '+statName(key)),el('strong',number(runeMean(result.base,key),key==='xp'||key==='income'?0:2)+(key==='winRate'?'%':'')));
                metrics.appendChild(cell);
            }
        }
        function render(){
            const ranking=view==='rank',goal=by('goal').value;
            by('rank').classList.toggle('on',ranking);by('diag').classList.toggle('on',!ranking);
            const table=el('table'),tr=el('tr'),thead=el('thead'),body=el('tbody');
            const cols=ranking?['排名','候选词条',statName(goal),'初筛变化','改善轮次',result?.checkRounds?'独立复测 · '+result.checkRounds+' 轮':'独立复测','判断']:
                ['位置','当前词条','移除后 '+statName(goal),'当前贡献','诊断','模拟位置'];
            for(const title of cols)tr.appendChild(el('th',title));
            thead.appendChild(tr);table.append(thead,body);
            const list=ranking?result?.ranking||[]:result?.diagnosis||layout?.lines||[];
            const filter=by('filter').value.trim().toLowerCase();
            const nameCell=row=>{
                const cell=el('td');
                if(RUNE_MODS.get(row.hrid))cell.appendChild(el('span','✦','star'));
                cell.append(runeName(row.hrid),el('span','G'+row.grade,'grade'));
                return cell;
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
                if(row.baseDeaths!=null&&goal!=='deaths')cell.title+='\n死亡 / 时　原配装 '+number(row.baseDeaths)+to+number(runeMean(row.samples,'deaths'));
                return cell;
            };
            let visible=0;
            list.forEach((row,i)=>{
                if(filter&&!(runeName(row.hrid)+' G'+row.grade+' '+row.hrid).toLowerCase().includes(filter))return;
                visible++;
                const t=el('tr'),tested=row.samples!=null;
                t.append(el('td',ranking?i+1:'槽 '+row.slot+' · '+(row.line+1),'muted'),nameCell(row),
                    el('td',tested?number(row.value)+(goal==='winRate'?'%':''):'—'),tested?effectCell(row,ranking?'初筛':'诊断'):el('td','—','muted'));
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
            by('legend').textContent=ranking?'✦ 特殊词条。同石已有的同名词条不参与候选。改善轮次按初筛统计。复测单独重跑原配装。± 为两倍标准误，悬停变化值可查看对照数据。':
                '每次仅移除一条。正值代表保留有利，负值代表移除更好。± 为两倍标准误。';
            by('sub').textContent=visible+' / '+list.length+' 条'+(goal==='deaths'?' · 单位为次/小时':goal==='winRate'?' · 变化为百分点':result&&runeMean(result.base,goal)<=0?' · 显示绝对变化量':'');
            fit();
        }
        function finish(){
            const target=lineName(result.target),top=result.recommendation;
            if(top){
                announce(target+'　→　推荐 '+runeName(top.hrid)+' G'+top.grade+'　·　'+statName(result.goal)+' 初筛改善 '+gain(top)+'，独立复测 '+gain(top.check)+'（'+top.check.win+'/'+top.check.n+' 轮改善）','good');
            }else if(result.goal==='deaths'&&runeMean(result.base,'deaths')===0){
                announce('原配装在本次初筛中没有死亡，无法按减少死亡进一步区分。可提高'+(selectedLab()?'怪物等级':'难度')+'或换一个目标。','warn');
            }else if(selectedLab()&&['clear','winRate'].includes(result.goal)&&!result.ranking.some(c=>c.value>0)&&!runeMean(result.base,'clear')){
                announce('本次没有方案击败该怪物。可降低怪物等级，或改用个人输出查看差异。','warn');
            }else if(result.goal==='clear'&&zoneMeta()[4]&&!result.ranking.some(c=>c.value>0)&&!runeMean(result.base,'clear')){
                announce('本次没有方案完成副本。请加长模拟时间、降低难度或导入队伍。','warn');
            }else{
                const message=result.checkRounds?'独立复测 '+result.checkRounds+' 轮，未发现提升超过误差余量的候选。':'初筛没有正收益候选，未进行复测。';
                announce(target+'　·　'+message,'warn');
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
