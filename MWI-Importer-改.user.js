// ==UserScript==
// @name         MWI-Importer-改配装导出
// @namespace    http://tampermonkey.net/
// @version      2.6.0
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
            if (message.labyrinth) profile.labyrinth = message.labyrinth;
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
    function readSimulatorCharacterIdentity(data) {
        if (!data || typeof data !== 'object') return null;
        const rawName = String(data.player?.name || data.characterName || '').trim();
        const name = /^[1-5]$/.test(rawName) || /^player[1-5]$/i.test(rawName) ? '' : rawName;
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
        const {name:existingName,...player} = data.player || {};
        const name = String(identity?.name || existingName || data.characterName || position+1);
        result.player = {name,...player};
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
    function matchSelfClipboardData(text, position, current) {
        const decode = value => typeof value === 'string' ? JSON.parse(value) : value;
        const root = decode(JSON.parse(text));
        if (!root || typeof root !== 'object') throw new Error('剪贴板不是有效的模拟器数据');
        const fields = ['staminaLevel','intelligenceLevel','attackLevel','meleeLevel','defenseLevel','rangedLevel','magicLevel'];
        const matches = data => fields.every(key => {
            const a = data?.player?.[key], b = current?.player?.[key];
            return a != null && a !== '' && b != null && b !== '' && Number.isFinite(Number(a)) && Number.isFinite(Number(b))
                && Number(a) > 0 && Number(b) > 0 && Math.abs(Number(a)-Number(b)) <= 5;
        });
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
        const text = await readSimulatorClipboardText();
        const payload = JSON.parse(text);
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
    // 战斗配装页注入按钮；非战斗配装或离开页面时移除（每秒轮询同步）
    function syncLoadoutCopyButton() {
        if (GM_getValue(IMPORTER_HIDE_LOADOUT_BUTTONS_KEY, false) === true) {
            document.querySelector('.mwi-copy-combat-row')?.remove();
            return;
        }
        const panel = document.querySelector(LOADOUT_COPY_SELECTORS.selectedLoadout);
        const detailsEl = panel ? panel.querySelector(LOADOUT_COPY_SELECTORS.loadoutDetails) : null;
        const combatIcon = detailsEl?.querySelector('[class*="metadata"] svg use')?.getAttribute('href')?.split('#').pop();
        let row = document.querySelector('.mwi-copy-combat-row');
        if (!panel || combatIcon !== 'combat') {
            if (row) row.remove();
            return;
        }
        if (panel.querySelector('.mwi-copy-combat-btn')) return;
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
        row.appendChild(button);
        row.appendChild(importBtn);
    }
    function startLoadoutCopyButtonSync() {
        setInterval(() => {
            try { syncLoadoutCopyButton(); }
            catch (error) { console.error('[MWI-Importer] 配装复制按钮同步失败', error); }
        }, 1000);
    }
})();
