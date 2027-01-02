// ==UserScript==
// @name         [银河奶牛]生产制作计算器-预设版
// @version      0.2.8
// @namespace    http://tampermonkey.net/
// @description  银河奶牛计算器，自动计算需求缺口，一键跳转到制作、购买。Calculator for MilkyWayIdle，Automatically calculate supply-demand gaps and navigate to production or purchasing with a single click.
// @author       RERoger、MonsterFC
// @match        https://www.milkywayidle.com/*
// @match        https://test.milkywayidle.com/*
// @match        https://www.milkywayidlecn.com/*
// @match        https://test.milkywayidlecn.com/*
// @icon         https://www.google.com/s2/favicons?sz=64&domain=milkywayidle.com
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_setClipboard
// @grant        GM_xmlhttpRequest
// @connect      clipboard.im
// @connect      test.milkywayidle.com
// @connect      test.milkywayidlecn.com
// @run-at       document-body
// @license      MIT
// @require      https://cdn.jsdelivr.net/npm/lz-string@1.5.0/libs/lz-string.min.js

// @downloadURL https://raw.githubusercontent.com/Chen19970809/MWI_Trial_Calculator/refs/heads/main/mwi-calculator.user.js
// @updateURL https://raw.githubusercontent.com/Chen19970809/MWI_Trial_Calculator/refs/heads/main/mwi-calculator.user.js
// @homepageURL https://github.com/Chen19970809/MWI_Trial_Calculator
// ==/UserScript==
(function () {
    'use strict';
    //#region UI theme / state / components
    // 颜色唯一入口：布局样式、状态判断、业务数据分别管理。
    const MWI_Calculator_UITheme = Object.freeze({
        surface: '#2c2e45',          // 默认列表、已完成条目：44,46,69
        heading: '#393a5b',          // 已完成标题：57,58,91
        activeHeading: '#147147',    // 已启用、未全部完成标题：20,113,71
        pending: '#0E4F32',          // 有效且未完成条目：14,79,50
        disabledSurface: '#636363',  // 未勾选/零目标/分类禁用：99,99,99
        disabledHeading: '#969696',  // 未勾选标题：150,150,150
        danger: '#eb3f3f',
        onAction: '#FFFFFF'
    });
    const MWI_Calculator_UIStyles = Object.freeze({
        // 房屋等级与目标条目数量统一宽度，避免 flex 挤压造成不一致。
        quantityInput: Object.freeze({ width: '60px', flex: '0 0 60px' }),
        // 公用物品行：上下无外边距、无圆角，背景连续；保留左右及行内留白。
        itemRow: Object.freeze({ border: 'none', borderRadius: '0', padding: '1px',
            margin: '0 2px', display: 'flex', alignItems: 'center' }),
        category: Object.freeze({ background: MWI_Calculator_UITheme.surface,
            borderRadius: '4px', margin: '2px 0px', padding: '2px 0px' }),
        summary: Object.freeze({ background: MWI_Calculator_UITheme.heading,
            borderRadius: '4px', fontSize: '14px', padding: '2px 6px',
            textAlign: 'left', cursor: 'pointer' }),
        summaryWithAction: Object.freeze({ position: 'relative', paddingRight: '4em', minHeight: '28px' }),
        dangerButton: Object.freeze({ background: MWI_Calculator_UITheme.danger,
            border: 'none', borderRadius: '4px', padding: '4px', margin: '2px', cursor: 'pointer' }),
        // 标题专用紧凑按钮：覆盖通用按钮尺寸，不影响全局清空和单条删除。
        cornerAction: Object.freeze({ position: 'absolute', top: '50%', right: '2px', transform: 'translateY(-50%)',
            whiteSpace: 'nowrap', boxSizing: 'border-box', height: '20px',
            maxHeight: 'calc(100% - 4px)', minHeight: '0', padding: '0 5px',
            margin: '0', fontSize: '12px', lineHeight: '16px',
            display: 'inline-flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' })
    });
    class MWI_Calculator_UI {
        // 仅目标行使用此布局：名称先收缩，操作区不参与 flex 压缩。
        static attachTargetLayout(row, nameGroup, controls, owned, input, removeButton) {
            row.classList.add('mwi-target-row');
            nameGroup.classList.add('mwi-target-name');
            nameGroup.querySelector('span')?.classList.add('mwi-target-label');
            controls.classList.add('mwi-target-controls');
            owned.classList.add('mwi-target-owned');
            input.classList.add('mwi-target-input');
            removeButton.classList.add('mwi-target-remove');
            this.targetLayouts ||= new WeakMap();
            this.targetLayouts.set(row, { controls, input, checkbox: row.querySelector('input[type="checkbox"]') });
            if (!this.targetLayoutObserver && typeof ResizeObserver !== 'undefined') {
                this.targetLayoutObserver = new ResizeObserver(entries => {
                    for (const entry of entries) this.scheduleTargetLayout(entry.target);
                });
            }
            this.targetLayoutObserver?.observe(row);
            this.scheduleTargetLayout(row);
        }
        static scheduleTargetLayout(row) {
            if (!row || !this.targetLayouts?.has(row) || !MWI_Calculator_Calculator.isPanelVisible()) return;
            this.pendingTargetLayouts ||= new Set();
            this.pendingTargetLayouts.add(row);
            if (this.targetLayoutFrame) return;
            this.targetLayoutFrame = requestAnimationFrame(() => {
                this.targetLayoutFrame = null;
                const rows = [...this.pendingTargetLayouts];
                this.pendingTargetLayouts.clear();
                for (const element of rows) if (element.isConnected) this.fitTargetLayout(element);
            });
        }
        static fitTargetLayout(row) {
            const layout = this.targetLayouts?.get(row);
            if (!layout || !MWI_Calculator_Calculator.isPanelVisible() || row.clientWidth === 0) return; // 折叠状态等待 ResizeObserver 重新触发。
            const outerWidth = element => {
                if (!element) return 0;
                const style = getComputedStyle(element);
                return element.getBoundingClientRect().width + (parseFloat(style.marginLeft) || 0) + (parseFloat(style.marginRight) || 0);
            };
            const style = getComputedStyle(row);
            const signature = JSON.stringify([row.clientWidth, layout.controls.textContent, layout.input.value,
                style.fontFamily, style.fontWeight, style.letterSpacing, window.devicePixelRatio, this.fontGeneration || 0]);
            if (layout.signature === signature) return;
            const available = row.clientWidth - (parseFloat(style.paddingLeft) || 0)
                - (parseFloat(style.paddingRight) || 0) - outerWidth(layout.checkbox);
            this.targetTextCanvas ||= document.createElement('canvas');
            const context = this.targetTextCanvas.getContext('2d');
            const fits = () => {
                const inputStyle = getComputedStyle(layout.input);
                if (context) context.font = inputStyle.font;
                const textWidth = context ? context.measureText(layout.input.value || layout.input.placeholder).width : 0;
                const inputSpace = layout.input.clientWidth - (parseFloat(inputStyle.paddingLeft) || 0) - (parseFloat(inputStyle.paddingRight) || 0);
                return outerWidth(layout.controls) <= available + 0.5 && textWidth <= inputSpace + 0.5;
            };
            // 先允许名称缩至零，再缩字号；不会缩小60px输入框和26px删除按钮。
            for (let size = 14; size >= 8; size--) {
                row.style.setProperty('--mwi-target-font-size', size + 'px');
                if (fits()) break;
            }
            // 极端窄屏保留横向访问，不以隐藏数量/按钮换取表面上的“适配”。
            const overflow = outerWidth(layout.controls) > available + 0.5;
            if (row.style.overflowX !== (overflow ? 'auto' : '')) row.style.overflowX = overflow ? 'auto' : '';
            layout.signature = signature;
        }
        static detachTargetLayout(row) {
            if (!row) return;
            this.targetLayoutObserver?.unobserve(row);
            this.targetLayouts?.delete(row);
            this.pendingTargetLayouts?.delete(row);
        }
        // 状态函数只读取数据，不修改勾选值、库存、目标数量或 DOM。
        static getTargetState(item, categoryEnabled = true) {
            if (!item.needCalc || !categoryEnabled || item.count <= 0) return 'inactive';
            return item.getOwnedCount() < item.count ? 'pending' : 'completed';
        }
        static getCategoryState(category, items) {
            if (!category.needCalc) return 'inactive';
            let hasActiveTarget = false;
            for (const item of items) {
                if (item.categoryHrid !== category.categoryHrid || !item.needCalc || !(item.count > 0)) continue;
                hasActiveTarget = true;
                if (!(item.getOwnedCount() >= item.count)) return 'pending';
            }
            // 空分类、全未勾选或全零目标均不判定为“全部完成”。
            return hasActiveTarget ? 'completed' : 'pending';
        }
        static renderTargetState(element, state) {
            this.paintedStates ||= new WeakMap();
            if (this.paintedStates.get(element) === state) return;
            this.paintedStates.set(element, state);
            const colors = MWI_Calculator_UITheme;
            element.style.background = state === 'inactive' ? colors.disabledSurface
                : state === 'pending' ? colors.pending : colors.surface;
        }
        static renderCategoryState(details, summary, state) {
            this.paintedStates ||= new WeakMap();
            if (this.paintedStates.get(summary) === state) return;
            this.paintedStates.set(summary, state);
            const colors = MWI_Calculator_UITheme;
            details.style.background = state === 'inactive' ? colors.disabledSurface : colors.surface;
            summary.style.background = state === 'inactive' ? colors.disabledHeading
                : state === 'pending' ? colors.activeHeading : colors.heading;
        }
        static styleDangerButton(button, hasText = false) {
            button.type = 'button';
            Object.assign(button.style, MWI_Calculator_UIStyles.dangerButton);
            if (hasText) button.style.color = MWI_Calculator_UITheme.onAction;
        }
        // 分类组件负责 DOM、布局和交互隔离，调用方只传标题与业务回调。
        static createCategory(name, onToggle, onClear = null, onMax = null) {
            const details = document.createElement('details');
            Object.assign(details.style, MWI_Calculator_UIStyles.category);
            details.open = true;
            details.addEventListener('toggle', onToggle);
            const summary = document.createElement('summary');
            summary.textContent = name;
            Object.assign(summary.style, MWI_Calculator_UIStyles.summary);
            if (onClear) {
                Object.assign(summary.style, MWI_Calculator_UIStyles.summaryWithAction);
                // MAX：将本分类所有目标数量填入当前最大已有数量（位于清空按钮左侧）
                if (onMax) {
                    const maxButton = document.createElement('button');
                    maxButton.className = 'mwi-calculator-max-category';
                    maxButton.textContent = 'MAX';
                    maxButton.title = '将本分类所有目标数量填入当前最大已有数量';
                    maxButton.setAttribute('aria-label', maxButton.title);
                    maxButton.style.background = '#1976D2';
                    maxButton.style.color = MWI_Calculator_UITheme.onAction;
                    maxButton.style.border = 'none';
                    maxButton.style.borderRadius = '4px';
                    maxButton.style.cursor = 'pointer';
                    Object.assign(maxButton.style, MWI_Calculator_UIStyles.cornerAction);
                    maxButton.style.right = '44px';
                    maxButton.addEventListener('click', event => {
                        event.preventDefault();
                        event.stopPropagation();
                        onMax();
                    });
                    summary.appendChild(maxButton);
                }
                const button = document.createElement('button');
                button.className = 'mwi-calculator-remove-category';
                button.textContent = '清空';
                button.title = `清空“${name}”中的所有目标（含未勾选项）`;
                button.setAttribute('aria-label', button.title);
                this.styleDangerButton(button, true);
                Object.assign(button.style, MWI_Calculator_UIStyles.cornerAction);
                button.addEventListener('click', event => {
                    event.preventDefault();
                    event.stopPropagation();
                    onClear();
                });
                summary.appendChild(button);
            }
            details.appendChild(summary);
            return { details, summary };
        }
    }
    //#endregion
    //#region Calculator
    class TargetItemCategory {
        constructor(categoryHrid, needCalc = true) {
            this.needCalc = true;
            this.categoryDetailsElement = null;
            this.categorySummaryElement = null;
            this.needCalcCheckbox = null;
            this.categoryHrid = categoryHrid;
            this.needCalc = needCalc;
        }
        updateDisplayElement(items = MWI_Calculator_Calculator.targetItemsMap.values()) {
            if (!MWI_Calculator_Calculator.isPanelVisible()) return;
            const state = MWI_Calculator_UI.getCategoryState(this, items);
            MWI_Calculator_UI.renderCategoryState(this.categoryDetailsElement, this.categorySummaryElement, state);
            this.needCalcCheckbox.checked = this.needCalc;
        }
    }
    class DisplayItem {
        // 符石仅包含三种核心和七种灵珠，避免把其他以 _orb 结尾的物品归入此类。
        static talismanItems = new Set([
            '/items/basic_talisman_core',
            '/items/reshaping_orb',
            '/items/reforging_orb',
            '/items/focus_orb',
            '/items/advanced_talisman_core',
            '/items/mutation_orb',
            '/items/exchange_orb',
            '/items/expert_talisman_core',
            '/items/attunement_orb',
            '/items/binding_orb',
        ]);
        // 目标、缺口和详情共用同一套分类规则。
        static getCategoryHrid(itemHrid) {
            if (DisplayItem.talismanItems.has(itemHrid)) return '/item_categories/talisman';
            if (itemHrid.endsWith('_refinement_shard')) return '/item_categories/refinement';
            if ([...MWI_Calculator_ActionDetailPlus.processableItemMap.values()].includes(itemHrid)) return '/item_categories/materials';
            if (itemHrid.endsWith('_tea')) return '/item_categories/tea';
            if (itemHrid.endsWith('_coffee')) return '/item_categories/coffee';
            return MWI_Calculator.initClientData?.itemDetailMap?.[itemHrid].categoryHrid;
        }
        constructor(itemHrid, count) {
            this.itemHrid = itemHrid;
            this.count = count;
            this.initDisplayProperties();
        }
        initDisplayProperties() {
            this.categoryHrid = DisplayItem.getCategoryHrid(this.itemHrid);
            this.displayName = MWI_Calculator_I18n.getItemName(this.itemHrid);
            this.iconHref = MWI_Calculator_Utils.getIconHrefByItemHrid(this.itemHrid);
            this.sortIndex = MWI_Calculator_Utils.getSortIndexByItemHrid(this.itemHrid);
        }
        getOwnedCount() {
            return MWI_Calculator_ItemsMap.getCount(this.itemHrid);
        }
    }
    class TargetItem extends DisplayItem {
        constructor(itemHrid, count, needCalc = true) {
            super(itemHrid, count);
            this.needCalc = true;
            this.displayElement = null;
            this.needCalcCheckbox = null;
            this.ownedSpan = null;
            this.targetInput = null;
            this.needCalc = needCalc;
        }
        updateDisplayElement() {
            if (!MWI_Calculator_Calculator.isPanelVisible()) return;
            if (this.needCalcCheckbox) {
                if (this.needCalcCheckbox.checked !== this.needCalc) this.needCalcCheckbox.checked = this.needCalc;
                const categoryEnabled = MWI_Calculator_Calculator.targetItemCategoryMap.get(this.categoryHrid)?.needCalc !== false;
                const state = MWI_Calculator_UI.getTargetState(this, categoryEnabled);
                MWI_Calculator_UI.renderTargetState(this.displayElement, state);
            }
            if (this.ownedSpan) {
                let newText = MWI_Calculator_Utils.formatNumber(this.getOwnedCount());
                const detail = this.getEnhancedOwnedDetail();
                if (detail) newText += `(${detail})`;
                if (this.ownedSpan.textContent !== newText) {
                    this.ownedSpan.textContent = newText;
                }
            }
            if (this.targetInput) {
                const newText = this.count.toString();
                if (this.targetInput.value.trim() != newText) {
                    this.targetInput.value = newText;
                }
            }
            MWI_Calculator_UI.scheduleTargetLayout(this.displayElement);
        }
        // 目标拥有数含强化库存：+N 版本同样计入拥有，仅当需求数量超出总拥有时才产生制作缺口。
        getOwnedCount() {
            let owned = MWI_Calculator_ItemsMap.getCount(this.itemHrid);
            const levels = MWI_Calculator_ItemsMap.map.get(this.itemHrid);
            if (levels) {
                for (const [level, count] of levels) {
                    if (level > 0 && count > 0) owned += count;
                }
            }
            return owned;
        }
        // 强化明细与预设共用格式，无强化库存时返回空串。
        getEnhancedOwnedDetail() {
            return MWI_Calculator_ItemsMap.getEnhancedOwnedDetail(this.itemHrid);
        }
        removeDisplayElement() {
            MWI_Calculator_UI.detachTargetLayout(this.displayElement);
            this.displayElement?.remove();
        }
    }
    class TargetHouseRoom extends TargetItem {
        constructor(houseRoomHrid, level, needCalc = true) {
            super(houseRoomHrid, level, needCalc);
        }
        initDisplayProperties() {
            this.categoryHrid = '/item_categories/house_rooms';
            this.displayName = MWI_Calculator_I18n.getName(this.itemHrid, 'houseRoomNames');
            this.iconHref = MWI_Calculator_Utils.getIconHrefByHouseRoomHrid(this.itemHrid);
            this.sortIndex = MWI_Calculator_Utils.getSortIndexByHouseRoomHrid(this.itemHrid);
        }
        getOwnedCount() {
            return MWI_Calculator.gameObject?.state?.characterHouseRoomDict?.[this.itemHrid]?.level || 0;
        }
    }
    // 虚拟目标：开箱-X宝箱（hrid 形如 /open_chests/chimerical_chest）。
    // 名称/图标沿用不带「开箱-」前缀的原宝箱；拥有数自动监测对应宝箱的实时数量。
    // 缺口逻辑：把现有宝箱全部开掉需要每箱一把钥匙（缺口=缺少的钥匙），钥匙缺口再由通用流程展开钥匙配方（钥匙碎片）。
    class TargetChestOpen extends TargetItem {
        // 宝箱→钥匙手动映射（自动推导 chest hrid+'_key' 失败时在此补，键为宝箱 hrid 尾段）：
        // 例：{ chimerical_chest: '/items/chimerical_chest_key' }
        static CHEST_KEY_HRID_OVERRIDES = {};
        constructor(itemHrid, count, needCalc = true) {
            super(itemHrid, count, needCalc);
        }
        get chestHrid() {
            return '/items/' + this.itemHrid.split('/').pop();
        }
        initDisplayProperties() {
            const chestHrid = this.chestHrid;
            this.categoryHrid = MWI_Calculator.initClientData?.itemDetailMap?.[chestHrid]?.categoryHrid || '/item_categories/chest';
            const chestName = MWI_Calculator_I18n.getItemName(chestHrid);
            const baseName = chestName && chestName !== chestHrid ? chestName : chestHrid.split('/').pop();
            this.displayName = baseName + (MWI_Calculator_I18n.isChinese() ? '-开箱' : '-Open');
            this.iconHref = MWI_Calculator_Utils.getIconHrefByItemHrid(chestHrid);
            this.sortIndex = MWI_Calculator_Utils.getSortIndexByItemHrid(chestHrid);
        }
        getOwnedCount() {
            return MWI_Calculator_ItemsMap.getTotalOwnedCount(this.chestHrid);
        }
        getEnhancedOwnedDetail() {
            return '';
        }
        // 对应钥匙 hrid：优先手动映射；精炼宝箱与同名代币宝箱共用同一把钥匙（无独立精炼钥匙），
        // 先按「去掉 _refinement 的宝箱 hrid+'_key'」推导，失败再试原 hrid+'_key'。
        // 所有推导结果须真实存在于物品数据，否则返回 null（可在 CHEST_KEY_HRID_OVERRIDES 手动补）。
        resolveKeyHrid() {
            const tail = this.itemHrid.split('/').pop();
            const override = TargetChestOpen.CHEST_KEY_HRID_OVERRIDES[tail];
            if (override) return override;
            const detailMap = MWI_Calculator.initClientData?.itemDetailMap;
            const baseTail = tail.replace('_refinement', '');
            const candidates = [];
            if (baseTail !== tail) candidates.push(baseTail + '_key');
            candidates.push(tail + '_key');
            for (const candidate of candidates) {
                const keyHrid = '/items/' + candidate;
                if (detailMap?.[keyHrid]) return keyHrid;
            }
            return null;
        }
    }
    class RequiredItem extends DisplayItem {
        constructor(itemHrid, count, shortageCount, overflowCount) {
            super(itemHrid, count);
            this.shortageCount = 0;
            this.overflowCount = 0;
            this.shortageDisplayElement = null;
            this.requiredDisplayElement = null;
            this.shortageSpan = null;
            this.overflowSpan = null;
            this.requiredSpan = null;
            this.displayNameSpan = null;
            // 货币代币缺口下方折算的宝箱行（仅代币缺口存在时显示）
            this.chestRowElement = null;
            this.chestRowSpan = null;
            this.shortageCount = shortageCount;
            this.overflowCount = overflowCount;
        }
        updateDisplayElement() {
            if (!MWI_Calculator_Calculator.isPanelVisible()) return;
            const netCount = this.shortageCount > 0 ? -this.shortageCount : this.overflowCount;
            if (this.shortageSpan) {
                const newText = MWI_Calculator_Utils.formatNumber(this.shortageCount);
                if (this.shortageSpan.textContent !== newText) {
                    this.shortageSpan.textContent = newText;
                }
                if (this.shortageCount > 0) {
                    let inputShortageCount = 0;
                    MWI_Calculator_ActionDetailPlus.tryGetRecipe(this.itemHrid)?.inputs?.forEach(input => {
                        inputShortageCount += MWI_Calculator_Calculator.requiredItemsMap.get(input.itemHrid)?.shortageCount || 0;
                    });
                    this.shortageDisplayElement.style.background = (inputShortageCount === 0 ? MWI_Calculator_UITheme.activeHeading : '');
                    this.shortageDisplayElement.style.display = 'flex';
                }
                else {
                    this.shortageDisplayElement.style.display = 'none';
                }
            }
            if (this.overflowSpan) {
                const newText = MWI_Calculator_Utils.formatNumber(netCount);
                if (this.overflowSpan.textContent !== newText) {
                    this.overflowSpan.textContent = newText;
                }
                this.overflowSpan.style.color = this.shortageCount > 0 ? MWI_Calculator_UITheme.danger : '';
            }
            if (this.requiredSpan) {
                const newText = MWI_Calculator_Utils.formatNumber(this.count);
                if (this.requiredSpan.textContent !== newText) {
                    this.requiredSpan.textContent = newText;
                }
            }
            if (this.displayNameSpan) {
                const percentage = Math.floor(netCount / this.count * 100) + '%';
                if (this.displayNameSpan.textContent !== percentage) this.displayNameSpan.textContent = percentage;
                if (netCount < 0) {
                    this.displayNameSpan.style.color = MWI_Calculator_UITheme.danger;
                }
                else if (netCount < this.count) {
                    this.displayNameSpan.style.color = '#faa21e';
                }
                else if (netCount < 2 * this.count) {
                    this.displayNameSpan.style.color = '';
                }
                else if (netCount < 4 * this.count) {
                    this.displayNameSpan.style.color = '#59d0b9';
                }
                else {
                    this.displayNameSpan.style.color = '#4aa3e6';
                }
            }
        }
        removeDisplayElement() {
            this.shortageDisplayElement?.remove();
            this.requiredDisplayElement?.remove();
            this.chestRowElement?.remove();
            this.chestRowElement = null;
            this.chestRowSpan = null;
        }
    }
    // 开关按角色保存在本地，时长和排名仅缓存在当前面板。
    class MWI_Calculator_ShortageClock {
        static categories = new Set([
            '/item_categories/labyrinth', '/item_categories/food', '/item_categories/tea',
            '/item_categories/coffee', '/item_categories/drink', '/item_categories/equipment',
            '/item_categories/talisman', '/item_categories/materials', '/item_categories/resource',
        ]);
        static rankSymbols = '①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳㉑㉒㉓㉔㉕㉖㉗㉘㉙㉚㉛㉜㉝㉞㉟㊱㊲㊳㊴㊵㊶㊷㊸㊹㊺㊻㊼㊽㊾㊿';
        // 同一物品作为独立行或多个配方的原料时，共用按实际缺口估算的单步时长。
        static steps = new WeakMap();
        static taskBonuses = new Map();
        constructor(details, summary, categoryName) {
            this.details = details;
            this.summary = summary;
            this.items = [];
            this.count = 0;
            this.cache = null;
            this.ordered = [];
            this.zh = MWI_Calculator_I18n.isChinese();
            summary.style.position = 'relative';
            summary.style.paddingRight = '29px';
            const button = this.button = document.createElement('button');
            button.type = 'button';
            button.className = 'mwi-shortage-clock';
            button.setAttribute('aria-pressed', 'false');
            button.title = this.zh ? '时长排列' : 'Sort by duration';
            button.setAttribute('aria-label', categoryName + (this.zh ? '时长排列' : ' time sorting'));
            button.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
                + '<circle cx="12" cy="12" r="9.25"/><path d="M12 6.5V12l4 2.5"/></svg>';
            button.addEventListener('click', event => {
                event.preventDefault();
                event.stopPropagation();
                if (!MWI_Calculator_Calculator.isPanelVisible()) return;
                if (this.cache) {
                    this.disable();
                } else {
                    this.enable();
                    details.open = true;
                }
                MWI_Calculator_Calculator.saveShortageClocks();
                MWI_Calculator_ShortageClock.refreshAll();
            });
            summary.appendChild(button);
            details.addEventListener('toggle', () => {
                if (this.cache && details.open) MWI_Calculator_ShortageClock.refreshAll();
            });
        }
        enable() {
            this.cache ??= new Map();
            this.button.setAttribute('aria-pressed', 'true');
        }
        disable() {
            if (!this.cache) return;
            for (const entry of this.cache.values()) this.removeEntry(entry);
            this.cache = null;
            this.ordered = [];
            this.queuedKeys = null;
            MWI_Calculator_ShortageClock.ranksDirty = true;
            if (![...MWI_Calculator_Calculator.shortageClocks.values()].some(clock => clock.cache)) {
                MWI_Calculator_ShortageClock.steps = new WeakMap();
                MWI_Calculator_ShortageClock.taskBonuses.clear();
            }
            this.button.setAttribute('aria-pressed', 'false');
            // 包括暂时没有缺口的行，避免它们再次出现时位置错乱。
            this.placeRows(this.items);
        }
        placeRows(items) {
            let previous = this.summary;
            const place = node => {
                if (previous.nextElementSibling !== node) previous.after(node);
                previous = node;
            };
            for (const item of items) {
                place(item.shortageDisplayElement);
                if (item.chestRowElement) place(item.chestRowElement);
            }
        }
        get expanded() {
            return this.cache && this.details.open && this.details.parentElement?.open;
        }
        static isGathering(actionHrid) {
            return /^\/actions\/(milking|foraging|woodcutting)\//.test(actionHrid);
        }
        // /actions/ 记录直接行动，/items/ 记录三采的常规产物。暂停、无限次数的未完成行动也算已添加。
        static readQueue() {
            const actions = MWI_Calculator.gameObject?.state?.characterActions;
            const queued = new Set();
            if (Array.isArray(actions)) {
                for (const action of actions) {
                    const hrid = action?.actionHrid;
                    if (!hrid || action.isDone || queued.has(hrid)) continue;
                    queued.add(hrid);
                    if (!this.isGathering(hrid)) continue;
                    // 混采同时标记多种资源，不扩展稀有掉落、加工茶产物或下游配方。
                    const drops = MWI_Calculator_ActionDetailPlus.getActionDetail(hrid)?.dropTable;
                    for (const drop of drops || []) {
                        if (drop?.itemHrid && drop.dropRate > 0) queued.add(drop.itemHrid);
                    }
                }
            }
            return queued;
        }
        // 游戏已把当前装备的任务增益分发到具体行动，两个来源不能叠加。
        static readTaskSpeed(state, actionHrid) {
            const buffs = state.skillingActionHridBuffsDict?.[actionHrid] ?? state.equipmentTaskActionBuffs;
            if (Array.isArray(buffs)) {
                let speed = 0;
                for (const buff of buffs) {
                    if (buff?.typeHrid === '/buff_types/task_action_speed' && Number.isFinite(buff.flatBoost)) speed += buff.flatBoost;
                }
                return speed;
            }
            // 旧客户端没有增益列表时只查实际佩戴的饰品，不取背包里最高强化的徽章。
            const worn = state.characterItemByLocationMap?.get?.('/item_locations/trinket');
            const data = MWI_Calculator.initClientData;
            const detail = data?.itemDetailMap?.[worn?.itemHrid]?.equipmentDetail;
            if (!detail || worn.count === 0) return 0;
            const multiplier = data.enhancementLevelTotalBonusMultiplierTable?.[worn.enhancementLevel] || 0;
            return (detail.noncombatStats?.taskSpeed || 0) + (detail.noncombatEnhancementBonuses?.taskSpeed || 0) * multiplier;
        }
        // 任务由游戏在登录和进度消息时更新，不依赖任务栏。保留未变化任务的引用以复用单步缓存。
        static syncTaskBonuses() {
            const state = MWI_Calculator.gameObject?.state;
            const next = new Map();
            for (const quest of state?.characterQuestMap?.values?.() || []) {
                if (quest?.category !== '/quest_category/random_task' || quest.type !== '/quest_type/action'
                    || quest.status !== '/quest_status/in_progress' || !quest.actionHrid) continue;
                const { actionHrid, goalCount, currentCount } = quest;
                const remaining = goalCount - (currentCount ?? 0);
                if (!Number.isFinite(remaining) || remaining <= (next.get(actionHrid)?.remaining || 0)) continue;
                const speed = this.readTaskSpeed(state, actionHrid);
                if (!Number.isFinite(speed) || speed <= 0) continue;
                const previous = this.taskBonuses.get(actionHrid);
                next.set(actionHrid, previous?.remaining === remaining && previous.speed === speed
                    ? previous : { remaining, speed });
            }
            if (next.size === this.taskBonuses.size && [...next].every(([id, task]) => task === this.taskBonuses.get(id))) return false;
            this.taskBonuses = next;
            return true;
        }
        // 先收齐本轮所有分类，再统一估时、编号。只折叠某个分类不改变它的开关和排名。
        sync(items, count) {
            this.items = items;
            this.count = count;
        }
        static refreshAll({ queueOnly = false } = {}) {
            const calculator = MWI_Calculator_Calculator;
            const clocks = [...calculator.shortageClocks.values()].filter(clock => clock.cache);
            if (!clocks.some(clock => clock.expanded) || !calculator.isPanelVisible()) return;
            const tasksChanged = this.syncTaskBonuses();
            if (!queueOnly || tasksChanged) {
                for (const clock of clocks) {
                    if (clock.updateTimes()) this.ranksDirty = true;
                }
            }
            const cap = Number(MWI_Calculator.gameObject?.state?.characterInfo?.actionQueueCap);
            const limit = Number.isInteger(cap) && cap > 0 ? cap : 0;
            const rerank = this.ranksDirty || limit !== this.rankLimit;
            if (rerank) {
                this.rankAll(clocks, limit);
                this.rankLimit = limit;
                this.ranksDirty = false;
            }
            const queued = this.readQueue();
            for (const clock of clocks) clock.syncQueue(queued, rerank);
        }
        static rankAll(clocks, limit) {
            const entries = [];
            let width = 8;
            for (const clock of clocks) {
                clock.ordered = [];
                for (const entry of clock.cache.values()) {
                    entries.push(entry);
                    width = Math.max(width, entry.time.textContent.length);
                }
            }
            // 只按备齐缺料再完成本步的时间排序。相同时保留原顺序，无法估时的条目排在最后。
            entries.sort((a, b) => (a.sortSeconds ?? Infinity) - (b.sortSeconds ?? Infinity));
            const sample = '0'.repeat(width - 6) + ':00:00';
            const container = clocks[0].details.parentElement;
            container.style.setProperty('--mwi-time-sample', '"' + sample + '"');
            entries.forEach((entry, index) => {
                entry.clock.ordered.push(entry);
                const number = entry.seconds != null && index < limit ? index + 1 : 0;
                if (entry.number === number) return;
                entry.number = number;
                const symbol = this.rankSymbols[index];
                if (number && !symbol) entry.rank.dataset.rank = String(number);
                else entry.rank.removeAttribute('data-rank');
                entry.rank.textContent = number ? (symbol || '') + '：' : '';
            });
        }
        syncQueue(queued, rerank) {
            if (!rerank && this.queuedKeys?.size === queued.size && [...queued].every(hrid => this.queuedKeys.has(hrid))) return;
            this.queuedKeys = queued;
            // 已入队只在自己的分类中置顶。两个分组内部均保持时长顺序，保留全局名次。
            const first = [], rest = [];
            let moved = rerank;
            for (const entry of this.ordered) {
                const inQueue = queued.has(entry.actionHrid) || queued.has(entry.item.itemHrid);
                if (entry.queued !== inQueue) {
                    entry.queued = inQueue;
                    entry.overlay.toggleAttribute('data-queued', inQueue);
                    moved = true;
                }
                (inQueue ? first : rest).push(entry.item);
            }
            if (moved) this.placeRows(first.concat(rest));
        }
        static stepFor(item) {
            if (!(item?.shortageCount > 0)) {
                if (item) this.steps.delete(item);
                return null;
            }
            const mode = MWI_Calculator_Calculator.materialPlanningMode;
            const cached = this.steps.get(item);
            if (cached && cached.quantity === item.shortageCount && (!cached.buffered || cached.mode === mode)
                && cached.task === this.taskBonuses.get(cached.actionHrid)) return cached;
            const step = { quantity: item.shortageCount, mode, buffered: false };
            try {
                step.seconds = this.estimateSeconds(item, step);
            } catch (error) {
                step.seconds = null;
                console.debug('[MWI_Calculator] 暂无动作时长', item.itemHrid, error);
            }
            this.steps.set(item, step);
            return step;
        }
        static inputsChanged(entry) {
            if (!entry.materials) return false;
            const required = MWI_Calculator_Calculator.requiredItemsMap;
            for (const [hrid, previous] of entry.materials) {
                if (this.stepFor(required.get(hrid)) !== previous) return true;
            }
            return false;
        }
        static getSortSeconds(entry) {
            entry.materials?.clear();
            const { seconds, inputs } = entry.step;
            if (seconds == null || !inputs?.length) return seconds;
            const required = MWI_Calculator_Calculator.requiredItemsMap;
            const materials = entry.materials ??= new Map();
            // 不同物品可能共用同一个采集动作。每个成品的整条备料路径只分配一次剩余加速周期。
            let availableCycles;
            const cost = step => {
                if (!step.savedSeconds) return step.seconds ?? 0;
                availableCycles ??= new Map();
                const left = availableCycles.get(step.actionHrid) ?? step.taskCycles;
                const used = Math.min(left, step.fastCycles);
                availableCycles.set(step.actionHrid, left - used);
                return step.seconds + (step.fastCycles - used) * step.savingPerCycle;
            };
            let total = cost(entry.step);
            // 使用整张清单扣除库存后的缺口。同一成品的多个分支共用材料时只加一次。
            const include = list => {
                for (const { itemHrid, count } of list) {
                    if (!(count > 0) || itemHrid === entry.item.itemHrid || materials.has(itemHrid)) continue;
                    const step = this.stepFor(required.get(itemHrid));
                    // 记住已满足的输入，库存不足时才能更新排序；材料分类无需开启时钟。
                    materials.set(itemHrid, step);
                    if (!step) continue;
                    total += cost(step);
                    if (step.inputs?.length) include(step.inputs);
                }
            };
            include(inputs);
            return total;
        }
        // 时长层不捕获鼠标事件，提示挂在现有物品行和跳转按钮上。
        setTaskHint(entry, step) {
            const { item } = entry;
            let hint = '';
            if (step?.savedSeconds > 0) {
                const percent = Math.round(step.task.speed * 10000) / 100;
                const saved = MWI_Calculator_ShortageClock.format(step.savedSeconds);
                hint = this.zh
                    ? `任务速度 +${percent}% · 剩余 ${step.task.remaining} 次\n本步加速 ${step.covered}/${step.actions} 次，节省 ${saved}`
                    : `Task speed +${percent}% · ${step.task.remaining} remaining\n${step.covered}/${step.actions} actions boosted, saving ${saved}`;
            }
            if (hint === (entry.taskHint || '')) return;
            entry.taskHint = hint;
            item.shortageDisplayElement.title = hint;
            item.itemJumpButton.title = hint ? hint + '\n' + entry.jumpTitle : entry.jumpTitle;
        }
        removeEntry(entry) {
            this.setTaskHint(entry, null);
            entry.overlay.remove();
        }
        updateTimes() {
            const Clock = MWI_Calculator_ShortageClock;
            const changed = item => {
                const entry = this.cache.get(item);
                return !entry || entry.step !== Clock.stepFor(item) || Clock.inputsChanged(entry);
            };
            if (this.count === this.cache.size && !this.items.some(item => item.shortageCount > 0 && changed(item))) return;
            let needsRanking = this.count !== this.cache.size;
            const active = this.items.filter(item => item.shortageCount > 0);
            const next = new Map();
            for (const item of active) {
                let entry = this.cache.get(item);
                if (changed(item)) {
                    const previousSeconds = entry?.seconds;
                    if (!entry) {
                        const overlay = document.createElement('div');
                        overlay.className = 'mwi-shortage-duration';
                        const rank = document.createElement('b');
                        const time = document.createElement('time');
                        overlay.append(rank, time);
                        item.shortageDisplayElement.appendChild(overlay);
                        entry = { overlay, rank, time, item, clock: this, jumpTitle: item.itemJumpButton.title };
                    }
                    entry.step = Clock.stepFor(item);
                    entry.seconds = entry.step.seconds;
                    entry.actionHrid = entry.step.actionHrid;
                    this.setTaskHint(entry, entry.step);
                    const sortSeconds = Clock.getSortSeconds(entry);
                    if (entry.sortSeconds !== sortSeconds) needsRanking = true;
                    entry.sortSeconds = sortSeconds;
                    // 材料变化只影响排序，不改动成品的单步时间或提示。
                    if (entry.seconds !== previousSeconds) {
                        needsRanking = true;
                        entry.time.textContent = entry.seconds == null ? '--:--:--' : Clock.format(entry.seconds);
                        entry.overlay.title = entry.seconds == null
                            ? (this.zh ? '没有可估算的直接生产或采集动作' : 'No timed production or gathering action')
                            : (this.zh ? '补齐当前缺口的预计时长，不含前置材料' : 'Time for this step, excluding ingredients');
                    }
                }
                next.set(item, entry);
            }
            if (!needsRanking) return;
            for (const [item, entry] of this.cache) {
                if (!next.has(item)) {
                    this.removeEntry(entry);
                    Clock.steps.delete(item);
                }
            }
            this.cache = next;
            return true;
        }
        static format(seconds) {
            const total = Math.ceil(seconds);
            const fields = [Math.floor(total / 3600), Math.floor(total / 60) % 60, total % 60];
            return fields.slice(total >= 3600 ? 0 : total >= 60 ? 1 : 2)
                .map(value => String(value).padStart(2, '0')).join(':');
        }
        // 部分采集点与产物不同名。仅在需要时为该份客户端数据建立产物索引。
        static findDirectAction(itemHrid) {
            const actions = MWI_Calculator.initClientData?.actionDetailMap;
            if (!actions) return null;
            const known = MWI_Calculator_ActionDetailPlus.processableActionMap.get(itemHrid);
            if (known && actions[known]) return known;
            if (this.actionSource !== actions) {
                const outputs = new Map();
                for (const [hrid, action] of Object.entries(actions)) {
                    if (!action?.baseTimeCost) continue;
                    const gathering = this.isGathering(hrid);
                    if (!gathering && !/^\/actions\/(cheesesmithing|crafting|tailoring|cooking|brewing)\//.test(hrid)) continue;
                    // 单步估时优先同名单采，避免混采在行动表里排在前面时用错产量和任务加速。
                    const directItemHrid = gathering ? '/items/' + hrid.slice(hrid.lastIndexOf('/') + 1) : null;
                    const products = gathering ? action.dropTable : action.outputItems;
                    for (const output of products || []) {
                        if (!gathering || output.itemHrid === directItemHrid || !outputs.has(output.itemHrid)) outputs.set(output.itemHrid, hrid);
                    }
                }
                this.actionSource = actions;
                this.actionByOutput = outputs;
            }
            return this.actionByOutput.get(itemHrid);
        }
        static estimateSeconds(item, entry) {
            const plus = MWI_Calculator_ActionDetailPlus;
            const calculator = MWI_Calculator_Calculator;
            const { itemHrid, shortageCount } = item;
            // 使用已经扣除库存的缺口，只取直接动作的产量，不递归展开 inputs。
            const recipe = plus.tryGetRecipe(itemHrid);
            entry.inputs = recipe?.inputs;
            const actionHrid = recipe?.actionHrid || this.findDirectAction(itemHrid);
            entry.actionHrid = actionHrid; // 本步估时和任务加速使用直接行动，混采入队由产物单独匹配。
            entry.task = this.taskBonuses.get(actionHrid);
            const action = actionHrid && plus.getActionDetail(actionHrid);
            const baseSeconds = action?.baseTimeCost / 1e9;
            if (!Number.isFinite(baseSeconds) || baseSeconds <= 0) return null;
            let actions;
            if (recipe?.actionHrid) {
                entry.buffered = recipe.outputStdDev > 0;
                actions = calculator.getProductionActionCount(recipe, shortageCount);
            } else {
                const outputs = plus.calculateActionDetail(actionHrid).outputItems;
                const amount = outputs.find(output => output.itemHrid === itemHrid)?.count;
                if (!(amount > 0)) return null;
                if (this.isGathering(actionHrid)) {
                    actions = calculator.getRequiredTrials999(amount, shortageCount);
                } else {
                    const stats = plus.getProductionOutputStats(actionHrid, itemHrid, amount);
                    entry.buffered = stats.outputStdDev > 0;
                    actions = calculator.getProductionActionCount(stats, shortageCount);
                }
            }
            const ratios = new Map();
            const boosts = plus.getActionBoosts(actionHrid, action.type, ratios);
            const speed = (boosts.get('/buff_types/action_speed') || 0) + (ratios.get('/buff_types/action_speed') || 0);
            let efficiency = 1 + (boosts.get('/buff_types/efficiency') || 0);
            const requirement = action.levelRequirement;
            if (requirement?.skillHrid && Number.isFinite(requirement.level)) {
                const skill = requirement.skillHrid;
                const level = MWI_Calculator.gameObject?.state?.characterSkillMap?.get?.(skill)?.level
                    ?? plus.getCharacterSkillLevel(skill);
                if (Number.isFinite(level)) {
                    const buff = '/buff_types/' + skill.split('/').pop() + '_level';
                    const effective = level * (1 + (ratios.get(buff) || 0)) + (boosts.get(buff) || 0);
                    efficiency += Math.max(0, effective - requirement.level - (boosts.get('/buff_types/action_level') || 0)) / 100;
                }
            }
            if (!(speed > -1 && efficiency > 0 && actions > 0)) return null;
            // 先按任务剩余行动数划分加速额度，再换算为周期。总周期只取整一次，尾段不重复进位。
            const rawCycle = baseSeconds / (1 + speed);
            const cycle = Math.max(3, rawCycle);
            const cycles = Math.ceil(actions / efficiency);
            const seconds = cycles * cycle;
            if (!Number.isFinite(seconds)) return null;
            if (!entry.task) return seconds;
            const taskCycle = Math.max(3, rawCycle / (1 + entry.task.speed));
            entry.actions = actions;
            entry.covered = Math.min(actions, entry.task.remaining);
            entry.taskCycles = Math.ceil(entry.task.remaining / efficiency);
            entry.fastCycles = Math.min(cycles, entry.taskCycles);
            entry.savingPerCycle = cycle - taskCycle;
            entry.savedSeconds = entry.fastCycles * entry.savingPerCycle;
            return seconds - entry.savedSeconds;
        }
    }
    // 网络剪切板只传计算器配置，不传游戏登录信息、背包或请求凭据。
    class MWI_Calculator_Clipboard {
        static fields = ['TargetItems', 'TargetItemCategories', 'DetailsOpenState', 'Presets', 'AppliedPresets'];
        static connectionKey(characterID) {
            const id = MWI_Calculator_Calculator.normalizeCharacterID(characterID);
            if (!id) throw new Error('角色ID无效，不能保存剪切板连接信息');
            const server = location.hostname.toLowerCase().replace(/^www\./, '');
            return 'MWI_Calculator_ClipboardConnection_' + server + '_' + id;
        }
        static loadConnection(characterID) {
            try {
                const raw = GM_getValue(this.connectionKey(characterID), '{}');
                const saved = typeof raw === 'string' ? JSON.parse(raw) : raw;
                return { address: typeof saved?.address === 'string' ? saved.address : '', password: typeof saved?.password === 'string' ? saved.password : '' };
            } catch (_) { return { address: '', password: '' }; }
        }
        static saveConnection(characterID, address, password) {
            try {
                const key = this.connectionKey(characterID), value = JSON.stringify({ address, password });
                GM_setValue(key, value);
                if (GM_getValue(key) !== value) throw new Error('write mismatch');
            } catch (_) { throw new Error('当前角色的剪切板地址和密码保存失败，请检查本地存储'); }
        }
        static parseAddress(input) {
            let url;
            try { url = new URL(/^https?:\/\//i.test(input.trim()) ? input.trim() : 'https://' + input.trim()); }
            catch (_) { throw new Error('请输入完整的 clipboard.im 剪切板地址'); }
            if (url.protocol !== 'https:' || url.hostname !== 'clipboard.im' || url.port || url.username || url.password) throw new Error('只支持 https://clipboard.im/ 下的剪切板地址');
            let parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
            if (parts.length === 2 && /^[a-z]{2}(?:-[A-Za-z]{2,4})?$/.test(parts[0])) parts.shift();
            if (parts.length !== 1 || !/^[A-Za-z0-9]{5,32}$/.test(parts[0])) throw new Error('请填写具体剪切板地址，例如 https://clipboard.im/myitems；名称为5到32位字母或数字');
            return { url: 'https://clipboard.im/' + encodeURIComponent(parts[0]), api: 'https://clipboard.im/api/clipboard/' + encodeURIComponent(parts[0]) };
        }
        static request(method, url, password, body, signal) {
            return new Promise((resolve, reject) => {
                if (signal?.aborted) { reject(new Error('操作已取消')); return; }
                let handle, settled = false;
                const finish = (fn, value) => { if (settled) return; settled = true; signal?.removeEventListener('abort', abort); fn(value); };
                const abort = () => { handle?.abort(); finish(reject, new Error('操作已取消')); };
                signal?.addEventListener('abort', abort, { once: true });
                try {
                    handle = GM_xmlhttpRequest({
                        method, url, anonymous: true, timeout: 20000, redirect: 'error',
                        headers: { Accept: 'application/json', ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(password ? { Authorization: 'Bearer ' + password } : {}) },
                        ...(body === undefined ? {} : { data: JSON.stringify(body) }),
                        onload: response => {
                            const error = message => { const err = new Error(message); err.status = response.status; return err; };
                            if (response.finalUrl && new URL(response.finalUrl).origin !== 'https://clipboard.im') return finish(reject, error('剪切板请求发生意外跳转，已停止'));
                            if (response.status === 401 || response.status === 403) return finish(reject, error('剪切板密码错误或没有访问权限'));
                            if (response.status < 200 || response.status >= 300) return finish(reject, error('剪切板请求失败（HTTP ' + response.status + '）'));
                            try { finish(resolve, response.responseText ? JSON.parse(response.responseText) : {}); }
                            catch (_) { finish(reject, error('剪切板服务返回的数据格式异常')); }
                        },
                        onerror: () => finish(reject, new Error('无法连接 clipboard.im，请检查网络及脚本访问权限')),
                        ontimeout: () => finish(reject, new Error('连接 clipboard.im 超时，请稍后重试')),
                        onabort: () => finish(reject, new Error('操作已取消')),
                    });
                } catch (_) { finish(reject, new Error('无法发起剪切板请求，请检查脚本权限或密码字符')); }
            });
        }
        static async read(address, password, signal, allowMissing = false) {
            let board;
            try { board = await this.request('GET', address.api, password, undefined, signal); }
            catch (error) { if (allowMissing && error.status === 404) return { missing: true, has_password: false, text_content: '' }; throw error; }
            // 未创建的地址会返回随机地址；不能跟随跳转，把数据存到用户没填过的地方。
            if (board.redirect) {
                if (allowMissing) return { missing: true, has_password: false, text_content: '' };
                throw new Error('这个剪切板尚无数据或地址已更改，请核对地址');
            }
            if (board.has_password && !Array.isArray(board.files)) throw new Error(password ? '剪切板密码错误' : '这个剪切板需要密码');
            if (board.text_content == null && Array.isArray(board.files)) board.text_content = '';
            if (typeof board.text_content !== 'string') throw new Error('无法读取剪切板文字，请核对地址和密码');
            return board;
        }
        static async upload(address, password, text, guard, signal) {
            const board = await this.read(address, password, signal, true);
            guard();
            if (!board.has_password && password) {
                // 先保护地址，再写入配置；不得先把配置明文存入无密码的剪切板。
                try { await this.request('POST', address.api + '/set-password', '', { password }, signal); }
                catch (error) {
                    if (!board.missing || error.status !== 404) throw error;
                    guard();
                    await this.request('PUT', address.api, '', { text_content: '', create_if_missing: true }, signal);
                    guard();
                    await this.request('POST', address.api + '/set-password', '', { password }, signal);
                }
                guard();
            }
            await this.request('PUT', address.api, password, { text_content: text, create_if_missing: true }, signal);
            const saved = await this.read(address, password, signal);
            if (saved.text_content !== text) throw new Error('保存后读取校验不一致，请重新导出；本地配置未更改');
        }
        static capture() {
            const c = MWI_Calculator_Calculator, details = {};
            for (const [prefix, map] of [['target', c.targetItemDetailsMap], ['shortage', c.shortageItemDetailsMap], ['required', c.requiredItemDetailsMap]]) map.forEach((element, key) => { details[prefix + '_' + key] = element.open; });
            return {
                TargetItems: [...c.targetItemsMap.values()].map(({ itemHrid, count, needCalc }) => ({ itemHrid, count, needCalc })),
                TargetItemCategories: [...c.targetItemCategoryMap.values()].map(({ categoryHrid, needCalc }) => ({ categoryHrid, needCalc })),
                DetailsOpenState: details,
                Presets: [...c.presetMap].map(([name, preset]) => ({ name, items: preset.items.map(c.copyPresetItem), alertRatio: c.normalizeAlertRatio(preset.alertRatio) })),
                AppliedPresets: c.serializeAppliedPresets(),
            };
        }
        static validate(data) {
            const invalid = () => { throw new Error('剪切板配置格式无效，当前数据未更改'); };
            if (!data || typeof data !== 'object' || this.fields.some(field => !Object.prototype.hasOwnProperty.call(data, field))) invalid();
            const array = (value, key, mapper) => {
                if (!Array.isArray(value) || value.length > 20000) invalid();
                const seen = new Set();
                return value.map(item => {
                    if (!item || typeof item !== 'object' || typeof item[key] !== 'string' || !item[key] || item[key].length > 300 || seen.has(item[key])) invalid();
                    seen.add(item[key]); return mapper(item);
                });
            };
            const count = value => { if (!Number.isFinite(value) || value < 0) invalid(); return value; };
            const hrid = value => { if (typeof value !== 'string' || !/^\/(?:items|house_rooms|open_chests)\/[A-Za-z0-9_/-]+$/.test(value)) invalid(); return value; };
            const bool = (value, fallback = true) => { if (value !== undefined && typeof value !== 'boolean') invalid(); return value ?? fallback; };
            const targetItems = array(data.TargetItems, 'itemHrid', item => ({ itemHrid: hrid(item.itemHrid), count: count(item.count), needCalc: bool(item.needCalc) }));
            const categories = array(data.TargetItemCategories, 'categoryHrid', item => ({ categoryHrid: item.categoryHrid, needCalc: bool(item.needCalc) }));
            if (!data.DetailsOpenState || typeof data.DetailsOpenState !== 'object' || Array.isArray(data.DetailsOpenState)) invalid();
            const details = {};
            for (const [key, value] of Object.entries(data.DetailsOpenState)) { if (!/^(target|shortage|required)_/.test(key) || typeof value !== 'boolean') invalid(); details[key] = value; }
            const presetItem = item => MWI_Calculator_Calculator.copyPresetItem({
                itemHrid: hrid(item.itemHrid), count: count(item.count), enabled: bool(item.enabled),
            });
            const presets = array(data.Presets, 'name', preset => {
                const ratio = preset.alertRatio ?? 0;
                if (!Number.isFinite(ratio) || ratio < 0 || ratio > 1) invalid();
                return { name: preset.name, alertRatio: ratio, items: array(preset.items, 'itemHrid', presetItem) };
            });
            const presetNames = new Set(presets.map(preset => preset.name));
            const applied = array(data.AppliedPresets, 'name', preset => {
                if (!presetNames.has(preset.name) || preset.checkedItems !== undefined && (!Array.isArray(preset.checkedItems) || preset.checkedItems.some(item => typeof item !== 'string'))) invalid();
                const manualFull = bool(preset.manualFull, false);
                const minimumOnly = bool(preset.minimumOnly, false);
                if (manualFull && minimumOnly) invalid();
                return { name: preset.name, manualFull, minimumOnly, open: bool(preset.open),
                    checkedItems: [...new Set(preset.checkedItems || [])].map(hrid),
                    items: array(preset.items, 'itemHrid', item => ({ ...presetItem(item), checked: bool(item.checked) })) };
            });
            return { TargetItems: targetItems, TargetItemCategories: categories, DetailsOpenState: details, Presets: presets, AppliedPresets: applied };
        }
        static async digest(data) {
            const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(data)));
            return [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, '0')).join('');
        }
        // 新版网络剪切板压缩传输；旧版 JSON 配置仍可直接导入。
        static maxConfigChars = 16 * 1024 * 1024;
        static maxPackedChars = 2 * 1024 * 1024;
        static getCompressionCodec() {
            if (typeof LZString === 'undefined' || typeof LZString.compressToBase64 !== 'function'
                || typeof LZString.decompressFromBase64 !== 'function') {
                throw new Error('压缩组件未加载，请刷新游戏或检查脚本依赖后重试');
            }
            return LZString;
        }
        static async pack(data, characterID) {
            const clean = this.validate(data);
            const text = JSON.stringify({ format: 'MWI_CALCULATOR_CONFIG', version: 1, source: { characterID, server: location.hostname, exportedAt: new Date().toISOString() }, data: clean, sha256: await this.digest(clean) });
            if (text.length > this.maxConfigChars) throw new Error('配置原文过大，请减少预设或物品后再导出（上限 ' + this.maxConfigChars + ' 字符）');
            const packed = JSON.stringify({ format: 'MWI_CALCULATOR_CONFIG_COMPRESSED', version: 1,
                encoding: 'lz-string-base64', originalLength: text.length,
                content: this.getCompressionCodec().compressToBase64(text) });
            if (packed.length > this.maxPackedChars) throw new Error('压缩后的配置仍过大，请减少预设或物品后再导出（上限 ' + this.maxPackedChars + ' 字符）');
            return packed;
        }
        static async unpack(text) {
            if (typeof text !== 'string') throw new Error('剪切板文字格式异常，请核对地址和导出内容');
            if (!text.trim()) throw new Error('读取到的剪切板文字为空，请核对地址、密码并重新导出');
            if (text.length > this.maxConfigChars) throw new Error('剪切板原文超过导入上限，请在来源设备更新脚本后重新压缩导出（上限 ' + this.maxConfigChars + ' 字符）');
            let payload;
            try { payload = JSON.parse(text.trim()); } catch (_) { throw new Error('剪切板文字不是有效配置，请确认已从计算器导出'); }
            const compressed = payload?.format === 'MWI_CALCULATOR_CONFIG_COMPRESSED';
            if (compressed) {
                if (payload.version !== 1 || payload.encoding !== 'lz-string-base64') throw new Error('压缩配置版本不兼容，请更新计算器脚本');
                if (text.length > this.maxPackedChars) throw new Error('压缩配置超过导入上限，请精简后重新导出');
                if (!Number.isSafeInteger(payload.originalLength) || payload.originalLength <= 0
                    || payload.originalLength > this.maxConfigChars) throw new Error('压缩配置的原文长度无效或过大');
                if (typeof payload.content !== 'string' || !payload.content.length || payload.content.length % 4 !== 0
                    || !/^[A-Za-z0-9+/]+={0,3}$/.test(payload.content)) throw new Error('压缩配置不完整或已损坏，请重新导出');
                const codec = this.getCompressionCodec();
                let decoded;
                try { decoded = codec.decompressFromBase64(payload.content); }
                catch (_) { throw new Error('压缩配置解压失败，请重新导出'); }
                if (typeof decoded !== 'string' || decoded.length !== payload.originalLength)
                    throw new Error('压缩配置解压后长度不一致，内容可能已被截断，请重新导出');
                try { payload = JSON.parse(decoded); }
                catch (_) { throw new Error('解压后的配置格式无效，请重新导出'); }
            }
            if (payload?.format !== 'MWI_CALCULATOR_CONFIG' || payload.version !== 1 || !MWI_Calculator_Calculator.normalizeCharacterID(payload.source?.characterID)) throw new Error('不是此计算器支持的完整配置或版本不兼容');
            if (typeof payload.sha256 !== 'string' || payload.sha256 !== await this.digest(payload.data)) throw new Error('配置完整性校验失败，当前数据未更改');
            return { source: payload.source, data: this.validate(payload.data),
                compressed, transferBytes: new TextEncoder().encode(text).length };
        }
        static merge(local, incoming) {
            const union = (a, b, key) => {
                const entries = new Map(a.map(item => [item[key], item]));
                b.forEach(item => { if (!entries.has(item[key])) entries.set(item[key], item); });
                return [...entries.values()];
            };
            const localNames = new Set(local.Presets.map(preset => preset.name));
            return {
                TargetItems: union(local.TargetItems, incoming.TargetItems, 'itemHrid'),
                TargetItemCategories: union(local.TargetItemCategories, incoming.TargetItemCategories, 'categoryHrid'),
                DetailsOpenState: { ...incoming.DetailsOpenState, ...local.DetailsOpenState },
                Presets: union(local.Presets, incoming.Presets, 'name'),
                AppliedPresets: [...local.AppliedPresets, ...incoming.AppliedPresets.filter(preset => !localNames.has(preset.name))],
            };
        }
        static write(key, data) {
            for (const field of this.fields) {
                const storageKey = key.replace('TargetItems', field), value = JSON.stringify(data[field]);
                GM_setValue(storageKey, value);
                if (GM_getValue(storageKey) !== value) throw new Error('本地配置写入校验失败');
            }
        }
        static reload() {
            const c = MWI_Calculator_Calculator;
            c.resetCharacterView();
            c.presetMap.clear();
            if (!c.loadCalculatorData()) throw new Error('配置无法加载，可能包含此游戏版本不支持的物品');
            if (c.renderTimeout) { clearTimeout(c.renderTimeout); c.renderTimeout = null; }
        }
        static apply(incoming, mode, guard) {
            guard();
            if (mode !== 'overwrite' && mode !== 'merge') throw new Error('未知导入方式');
            const c = MWI_Calculator_Calculator, key = c.getStorageKey(), before = this.validate(this.capture());
            const next = mode === 'overwrite' ? incoming : this.merge(before, incoming);
            try {
                this.write(key, next);
                this.reload();
                this.write(key, this.validate(this.capture()));
            } catch (error) {
                try { this.write(key, before); this.reload(); this.write(key, before); }
                catch (_) { c.characterDataLoaded = false; throw new Error('导入失败且本地存储异常，已暂停自动保存；请保留页面并检查存储空间'); }
                throw new Error('导入失败，已恢复导入前配置：' + error.message);
            }
        }
        static createButtons() {
            const row = document.createElement('div');
            row.className = 'mwi-clipboard-buttons';
            row.style.cssText = 'display:flex;padding:4px;margin:2px;border-radius:4px;background:#2c2e45;gap:4px';
            for (const [mode, label] of [['export', '导出'], ['import', '导入']]) {
                const button = document.createElement('button');
                button.type = 'button'; button.textContent = label;
                button.title = label + '完整配置（网络剪切板）';
                button.style.cssText = 'flex:1;min-width:0;padding:4px 2px;border:0;border-radius:4px;background:#1976D2;color:white;cursor:pointer';
                button.addEventListener('click', () => this.openDialog(mode));
                row.appendChild(button);
            }
            return row;
        }
        static openDialog(mode) {
            const c = MWI_Calculator_Calculator;
            if (this.dialogOpen) return;
            if (!c.canUseCharacterData()) { alert('请等待当前角色数据加载完成'); return; }
            this.dialogOpen = true;
            const id = c.activeCharacterID, generation = c.characterGeneration;
            const connection = this.loadConnection(id);
            const controller = new AbortController();
            const guard = () => { if (controller.signal.aborted) throw new Error('操作已取消'); if (!c.canUseCharacterData() || c.activeCharacterID !== id || c.characterGeneration !== generation) throw new Error('当前角色已变化，请关闭窗口后重新操作'); };
            const overlay = document.createElement('div');
            overlay.style.cssText = 'position:fixed;inset:0;z-index:2147483646;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center';
            const box = c.createImportDialogBox();
            box.style.width = 'min(440px,90vw)'; box.style.maxHeight = '85vh'; box.style.overflow = 'auto';
            box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true');
            const title = document.createElement('h3');
            title.textContent = (mode === 'export' ? '导出到网络剪切板' : '从网络剪切板导入') + ' · 角色 ' + id;
            title.style.cssText = 'margin:0 0 12px;font-size:16px';
            const addressLabel = document.createElement('label'); addressLabel.textContent = '剪切板地址';
            const address = document.createElement('input'); address.type = 'text'; address.inputMode = 'url'; address.placeholder = 'https://clipboard.im/'; address.value = connection.address || 'https://clipboard.im/'; address.autocomplete = 'off'; address.spellcheck = false;
            const passwordLabel = document.createElement('label'); passwordLabel.textContent = '密码';
            const password = document.createElement('input'); password.type = 'password'; password.autocomplete = 'off'; password.value = connection.password; password.placeholder = '无密码可留空；确定后按当前角色保存在本机';
            for (const [label, input] of [[addressLabel, address], [passwordLabel, password]]) {
                label.style.cssText = 'display:block;margin:10px 0 4px';
                input.style.cssText = 'display:block;width:100%;box-sizing:border-box;padding:8px;border:1px solid #7084aa;border-radius:5px;color:#eef3ff;background:#101d38;font:inherit';
                label.appendChild(input);
            }
            const note = document.createElement('div');
            note.textContent = mode === 'export' ? '保存目标清单、分类、展开状态、自定义预设和已应用预设。确定后覆盖该剪切板的文字，保留文件。未设密码时会使用所填密码保护地址。' : '自动识别压缩配置和旧版配置，无需复制全文。读取后可选择合并、覆盖或取消。合并保留本地同名项，覆盖还原整份配置。';
            note.style.cssText = 'margin:12px 0;color:#bac9e6;font-size:12px';
            const status = document.createElement('div'); status.setAttribute('role', 'status'); status.style.cssText = 'white-space:pre-wrap;overflow-wrap:anywhere;margin:10px 0;color:#f5d18c';
            const actions = document.createElement('div'); actions.style.cssText = 'display:flex;gap:8px;justify-content:flex-end';
            const openClipboard = document.createElement('button'); openClipboard.type = 'button'; openClipboard.textContent = '打开剪切板';
            const cancel = document.createElement('button'); cancel.type = 'button'; cancel.textContent = '取消';
            const confirm = document.createElement('button'); confirm.type = 'button'; confirm.textContent = '确定';
            for (const button of [openClipboard, cancel, confirm]) button.style.cssText = 'border:0;border-radius:5px;padding:7px 15px;background:#344879;color:white;cursor:pointer';
            openClipboard.style.marginRight = 'auto';
            openClipboard.addEventListener('click', () => {
                try {
                    const input = address.value.trim();
                    const destination = input === 'https://clipboard.im/' || input === 'https://clipboard.im'
                        ? 'https://clipboard.im/' : this.parseAddress(input).url;
                    window.open(destination, '_blank', 'noopener,noreferrer');
                    status.textContent = '';
                } catch (error) { status.textContent = error.message || '剪切板地址无效'; }
            });
            confirm.style.background = '#1976D2';
            const close = () => { controller.abort(); password.value = ''; overlay.remove(); this.dialogOpen = false; };
            cancel.addEventListener('click', close);
            overlay.addEventListener('keydown', event => { if (event.key === 'Escape') { event.stopPropagation(); close(); } });
            confirm.addEventListener('click', async () => {
                if (confirm.disabled) return;
                confirm.disabled = true; address.disabled = true; password.disabled = true;
                try {
                    guard();
                    const destination = this.parseAddress(address.value), secret = password.value;
                    this.saveConnection(id, destination.url, secret);
                    status.textContent = mode === 'export' ? '正在保存并校验…' : '正在读取并校验…';
                    if (mode === 'export') {
                        const text = await this.pack(this.capture(), id);
                        guard();
                        await this.upload(destination, secret, text, guard, controller.signal);
                        const packedBytes = new TextEncoder().encode(text).length;
                        const packedSize = packedBytes < 1024 ? packedBytes + ' B' : (packedBytes / 1024).toFixed(2) + ' KB';
                        status.textContent = '导出成功。压缩后数据大小：' + packedSize + '。请在另一台设备更新计算器脚本，再使用相同地址和密码导入。';
                    } else {
                        const board = await this.read(destination, secret, controller.signal);
                        const payload = await this.unpack(board.text_content);
                        guard();
                        const size = payload.transferBytes < 1024
                            ? payload.transferBytes + ' B'
                            : (payload.transferBytes / 1024).toFixed(2) + ' KB';
                        const sizeNote = (payload.compressed ? '压缩数据大小：' : '旧版未压缩数据大小：') + size;
                        status.textContent = sizeNote + '，校验通过，请选择导入方式。';
                        const choice = await c.showImportModeDialog(payload.source.characterID, sizeNote);
                        if (!choice) { status.textContent = sizeNote + '。已取消导入，当前配置未更改。'; return; }
                        guard();
                        this.apply(payload.data, choice, guard);
                        status.textContent = sizeNote + '。' + (choice === 'overwrite' ? '覆盖导入成功，已还原剪切板配置。' : '合并导入成功，已保留本地同名项并新增缺少项。');
                    }
                    cancel.textContent = '关闭';
                } catch (error) { if (!controller.signal.aborted) status.textContent = error.message || '操作失败，当前配置未更改'; }
                finally { confirm.disabled = false; address.disabled = false; password.disabled = false; }
            });
            for (const input of [address, password]) input.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); confirm.click(); } });
            actions.append(openClipboard, cancel, confirm); box.append(title, addressLabel, passwordLabel, note, status, actions); overlay.appendChild(box); document.body.appendChild(overlay); address.focus(); address.setSelectionRange(address.value.length, address.value.length);
        }
    }
    class MWI_Calculator_Calculator {
        static shortageClocks = new Map();
        // 清单与已加载角色绑定；禁止使用 undefined/null 存储键。
        static normalizeCharacterID(id) {
            if (typeof id !== 'string' && typeof id !== 'number') return null;
            const value = String(id).trim();
            return /^[1-9]\d*$/.test(value) ? value : null;
        }
        static getLiveCharacterID() {
            return this.normalizeCharacterID(MWI_Calculator.gameObject?.state?.character?.id);
        }
        static getSessionCharacterID() {
            return MWI_Calculator.hasCharacterSession
                ? this.normalizeCharacterID(MWI_Calculator.characterID) : this.getLiveCharacterID();
        }
        static canUseCharacterData() {
            return !this.loadingCharacterData && this.characterDataLoaded === true
                && this.activeCharacterID != null
                && this.activeCharacterID === this.getSessionCharacterID()
                && this.activeCharacterID === this.getLiveCharacterID();
        }
        static getStorageKey(characterID = null) {
            const id = this.normalizeCharacterID(characterID ?? this.activeCharacterID ?? this.getSessionCharacterID());
            return id == null ? null : `${this.resolveStorageKeyPrefix(id)}${id}`;
        }
        // 只清理内存与 DOM，绝不在角色切换/加载过程中保存空清单。
        static resetCharacterView() {
            clearTimeout(this.renderTimeout);
            this.renderTimeout = null;
            clearTimeout(this.queueDisplayTimer);
            clearInterval(this.marketAutoFillTimer);
            this.marketAutoFillTimer = null;
            this.marketAutoFillTarget = null;
            for (const clock of this.shortageClocks.values()) {
                clock.items = [];
                clock.count = 0;
                clock.disable();
            }
            this.targetItemsMap.forEach(item => item.removeDisplayElement());
            this.requiredItemsMap.forEach(item => item.removeDisplayElement());
            this.targetItemsMap.clear();
            this.requiredItemsMap.clear();
            for (const sectionKey of ['downgrade', 'inherit']) {
                this[`${sectionKey}Rows`]?.forEach(row => row.element.remove());
                this[`${sectionKey}Rows`]?.clear();
                if (this[`${sectionKey}Details`]) this[`${sectionKey}Details`].hidden = true;
            }
            this.targetItemCategoryMap.forEach(category => { category.needCalc = true; });
            for (const map of [this.targetItemDetailsMap, this.shortageItemDetailsMap, this.requiredItemDetailsMap]) {
                map.forEach(details => { details.open = true; details.hidden = true; });
            }
            // 已应用预设的类随角色切换一并移除（新角色的 targetItemsMap 会整体替换，无需恢复勾选）
            this.presetAppliedMap?.forEach(applied => applied.details.remove());
            this.presetAppliedMap?.clear();
        }
        static prepareCharacterSession(characterID) {
            const id = this.normalizeCharacterID(characterID);
            if (id != null && this.pendingCharacterID === id) return;
            this.characterGeneration = (this.characterGeneration || 0) + 1;
            this.pendingCharacterID = id;
            this.activeCharacterID = null;
            this.characterDataLoaded = false;
            this.resetCharacterView();
        }
        static tryLoadActiveCharacter() {
            if (this.loadingCharacterData || !this.tabPanel || this.pendingCharacterID == null) return false;
            if (this.canUseCharacterData()) return true;
            const game = MWI_Calculator.getGameObject();
            if (game) MWI_Calculator.gameObject = game;
            if (this.pendingCharacterID !== this.getLiveCharacterID()
                || this.pendingCharacterID !== this.getSessionCharacterID()) return false;
            return this.loadCalculatorData(this.pendingCharacterID);
        }
        /**
         * 始终使用本脚本前缀。自己的任一关联键有数据时不覆盖；
         * 否则将当前角色的 Toolkit 目标、分类、折叠状态复制到本脚本存储。
         * 保留 Toolkit 原数据；成功后按角色缓存，避免重复导入。
         */
        static resolveStorageKeyPrefix(characterID) {
            const ownPrefix = 'MWI_Calculator_Calculator_TargetItems_';
            const toolkitPrefix = 'MWI_Toolkit_Calculator_TargetItems_';
            if (characterID == null) return ownPrefix;
            const cacheID = String(characterID);
            this.storagePrefixCache ||= new Map();
            if (this.storagePrefixCache.has(cacheID)) return ownPrefix;
            try {
                // 空字符串、空数组、空对象和 null 不视为已有数据。
                // 非空但损坏的自身数据也保留，避免静默覆盖。
                const hasData = raw => {
                    if (raw == null) return false;
                    let value = raw;
                    if (typeof raw === 'string') {
                        if (!raw.trim()) return false;
                        try { value = JSON.parse(raw); }
                        catch { return true; }
                    }
                    if (value == null || value === '') return false;
                    if (typeof value === 'object') return Object.keys(value).length > 0;
                    return true;
                };
                const fields = [
                    ['DetailsOpenState', '{}'],
                    ['TargetItemCategories', '[]'],
                    ['TargetItems', '[]']
                ];
                const records = fields.map(([field, empty]) => {
                    const ownKey = ownPrefix.replace('TargetItems', field) + cacheID;
                    const toolkitKey = toolkitPrefix.replace('TargetItems', field) + cacheID;
                    return { ownKey, toolkitKey, empty, own: GM_getValue(ownKey, empty) };
                });
                if (!records.some(record => hasData(record.own))) {
                    records.forEach(record => {
                        record.source = GM_getValue(record.toolkitKey, record.empty);
                    });
                    if (records.some(record => hasData(record.source))) {
                        const written = [];
                        try {
                            for (const record of records) {
                                // 记录后再写，以便写入过程中抛错时也尝试恢复。
                                written.push(record);
                                GM_setValue(record.ownKey, record.source);
                                if (JSON.stringify(GM_getValue(record.ownKey)) !== JSON.stringify(record.source)) {
                                    throw new Error('存储写入校验失败: ' + record.ownKey);
                                }
                            }
                        }
                        catch (error) {
                            for (const record of written.reverse()) {
                                try { GM_setValue(record.ownKey, record.own); }
                                catch (restoreError) {
                                    console.error('[MWI_Calculator] 恢复存储失败', restoreError);
                                }
                            }
                            throw error;
                        }
                        console.log(`[MWI_Calculator] 已复制 Toolkit 数据到自身前缀（角色ID: ${cacheID}）`);
                    }
                }
                this.storagePrefixCache.set(cacheID, ownPrefix);
            }
            catch (error) {
                // 失败时不缓存；保持自身前缀，后续调用可重试。
                console.warn('[MWI_Calculator] 旧键名兼容处理失败', error);
            }
            return ownPrefix;
        }
        // 仅在手动切换时保存分类 ID。与折叠状态、清单导入和云端配置分开。
        static saveShortageClocks() {
            if (!this.canUseCharacterData()) return;
            try {
                const key = this.getStorageKey().replace('TargetItems', 'ShortageClocks');
                const enabled = [];
                for (const [category, clock] of this.shortageClocks) {
                    if (clock.cache) enabled.push(category);
                }
                GM_setValue(key, JSON.stringify(enabled));
            } catch (error) {
                console.warn('[MWI_Calculator] 保存时钟开关失败', error);
            }
        }
        static restoreShortageClocks() {
            try {
                const key = this.getStorageKey().replace('TargetItems', 'ShortageClocks');
                const enabled = JSON.parse(GM_getValue(key, '[]'));
                if (!Array.isArray(enabled)) return;
                // 角色重置后所有时钟默认关闭，仅恢复开关，保留折叠状态，等面板可见再估时。
                for (const category of enabled) this.shortageClocks.get(category)?.enable();
            } catch (error) {
                console.warn('[MWI_Calculator] 恢复时钟开关失败', error);
            }
        }
        // 保存所有 details 元素的 open 状态
        static saveDetailsOpenState() {
            if (!this.canUseCharacterData()) return false;
            const storageKey = MWI_Calculator_Calculator.getStorageKey();
            const storageKey_Details = storageKey.replace('TargetItems', 'DetailsOpenState');
            const detailsState = {};
            // 保存 targetItemDetailsMap
            MWI_Calculator_Calculator.targetItemDetailsMap.forEach((details, key) => {
                detailsState[`target_${key}`] = details.open;
            });
            // 保存 shortageItemDetailsMap
            MWI_Calculator_Calculator.shortageItemDetailsMap.forEach((details, key) => {
                detailsState[`shortage_${key}`] = details.open;
            });
            // 保存 requiredItemDetailsMap
            MWI_Calculator_Calculator.requiredItemDetailsMap.forEach((details, key) => {
                detailsState[`required_${key}`] = details.open;
            });
            try {
                GM_setValue(storageKey_Details, JSON.stringify(detailsState));
            }
            catch (error) {
                console.error('[MWI_Calculator] 保存Details open状态失败', error);
            }
        }
        // 恢复所有 details 元素的 open 状态
        static restoreDetailsOpenState(storageKey_Details) {
            try {
                const saved = GM_getValue(storageKey_Details, '{}');
                const detailsState = JSON.parse(saved);
                // 恢复 targetItemDetailsMap
                MWI_Calculator_Calculator.targetItemDetailsMap.forEach((details, key) => {
                    if (typeof detailsState[`target_${key}`] === 'boolean') {
                        details.open = detailsState[`target_${key}`];
                    }
                });
                // 恢复 shortageItemDetailsMap
                MWI_Calculator_Calculator.shortageItemDetailsMap.forEach((details, key) => {
                    if (typeof detailsState[`shortage_${key}`] === 'boolean') {
                        details.open = detailsState[`shortage_${key}`];
                    }
                });
                // 恢复 requiredItemDetailsMap
                MWI_Calculator_Calculator.requiredItemDetailsMap.forEach((details, key) => {
                    if (typeof detailsState[`required_${key}`] === 'boolean') {
                        details.open = detailsState[`required_${key}`];
                    }
                });
            }
            catch (error) {
                console.error('[MWI_Calculator] 恢复Details open状态失败', error);
            }
        }
        // 保存数据
        static saveCalculatorData() {
            if (!this.canUseCharacterData()) return false;
            const storageKey = MWI_Calculator_Calculator.getStorageKey();
            const storageKey_Category = storageKey.replace('TargetItems', 'TargetItemCategories');
            const storageKey_Details = storageKey.replace('TargetItems', 'DetailsOpenState');
            MWI_Calculator_Calculator.saveDetailsOpenState();
            const dataToSave = [...MWI_Calculator_Calculator.targetItemsMap.values()].map(item => ({
                itemHrid: item.itemHrid,
                count: item.count,
                needCalc: item.needCalc
            }));
            const dataToSave_Category = [...MWI_Calculator_Calculator.targetItemCategoryMap.values()].map(category => ({
                categoryHrid: category.categoryHrid,
                needCalc: category.needCalc
            }));
            try {
                GM_setValue(storageKey, JSON.stringify(dataToSave));
                GM_setValue(storageKey_Category, JSON.stringify(dataToSave_Category));
                return true;
            }
            catch (error) {
                console.error('[MWI_Calculator]' + error);
                return false;
            }
        }
        // 读取与渲染分离，不调用 clearAllTargetItems，不在加载后自动回写。
        static loadCalculatorData(characterID = null, { importToCurrent = false } = {}) {
            const destinationID = this.getSessionCharacterID();
            const sourceID = this.normalizeCharacterID(characterID ?? destinationID);
            if (destinationID == null || sourceID == null || destinationID !== this.getLiveCharacterID()) return false;
            if (sourceID !== destinationID && !importToCurrent) return false;
            const storageKey = this.getStorageKey(sourceID);
            this.loadingCharacterData = true;
            this.characterDataLoaded = false;
            try {
                const loadedItems = JSON.parse(GM_getValue(storageKey, '[]'));
                const loadedCategories = JSON.parse(GM_getValue(storageKey.replace('TargetItems', 'TargetItemCategories'), '[]'));
                if (!Array.isArray(loadedItems) || !Array.isArray(loadedCategories)) throw new Error('清单格式无效');
                const validItemsMap = new Map();
                for (const item of loadedItems) {
                    if (!item || typeof item.itemHrid !== 'string' || !Number.isFinite(item.count)) throw new Error('目标格式无效');
                    const enabled = typeof item.needCalc === 'boolean' ? item.needCalc : true;
                    let target;
                    if (item.itemHrid.startsWith('/items/')) target = new TargetItem(item.itemHrid, item.count, enabled);
                    else if (item.itemHrid.startsWith('/house_rooms/')) target = new TargetHouseRoom(item.itemHrid, item.count, enabled);
                    else if (item.itemHrid.startsWith('/open_chests/')) target = new TargetChestOpen(item.itemHrid, item.count, enabled);
                    else throw new Error('未知目标类型');
                    validItemsMap.set(item.itemHrid, target);
                }
                for (const category of loadedCategories) {
                    if (!category || typeof category.categoryHrid !== 'string') throw new Error('分类格式无效');
                }
                this.resetCharacterView();
                this.activeCharacterID = destinationID;
                this.targetItemsMap = validItemsMap; // 空清单也必须替换，避免旧角色残留。
                for (const category of loadedCategories) {
                    const enabled = typeof category.needCalc === 'boolean' ? category.needCalc : true;
                    if (this.targetItemCategoryMap.has(category.categoryHrid)) this.targetItemCategoryMap.get(category.categoryHrid).needCalc = enabled;
                    else this.targetItemCategoryMap.set(category.categoryHrid, new TargetItemCategory(category.categoryHrid, enabled));
                }
                this.restoreDetailsOpenState(storageKey.replace('TargetItems', 'DetailsOpenState'));
                this.restoreShortageClocks();
                this.loadPresets();
                this.loadAppliedPresets();
                this.refreshPresetOptions();
                // 渲染放在预设恢复之后，缺口计算才能包含已应用的预设物品
                this.renderItemsDisplay();
                this.characterDataLoaded = true;
                return true;
            }
            catch (error) {
                console.error('[MWI_Calculator] 加载失败，保留原存储并暂停写入', error);
                return false;
            }
            finally { this.loadingCharacterData = false; }
        }
        static importCalculatorData(characterID) {
            if (!this.canUseCharacterData()) return false;
            const sourceID = this.normalizeCharacterID(characterID);
            if (sourceID == null) return false;
            if (sourceID === this.activeCharacterID) return this.loadCalculatorData();
            // 三选一弹窗：合并导入 / 覆盖替换 / 取消（原为 confirm 二选一）
            void this.chooseImportMode(sourceID);
            return true;
        }

         static createImportDialogBox() {
             const box = document.createElement('div');
             box.style.cssText = 'position:relative;width:min(380px,90vw);padding:16px;border-radius:12px;'
                 + 'background:linear-gradient(145deg,#152447,#1d3566);color:#eef3ff;border:1px solid #6f9bd8;'
                 + 'box-shadow:0 10px 28px rgba(3,10,26,.55);font:13px/1.6 system-ui,sans-serif';
             return box;
         }
         // 导入结果非阻塞提示：复用选择框外观，重复提示替换旧提示。
         static showImportResult(message) {
             clearTimeout(this.importResultTimer);
             this.dismissImportResult?.();
             const box = this.createImportDialogBox();
             box.id = 'mwi-calculator-import-result';
             box.setAttribute('role', 'status');
             box.setAttribute('aria-live', 'polite');
             Object.assign(box.style, {
                 position: 'fixed', top: '50%', left: '50%', transform: 'translate(-50%, -50%)',
                 zIndex: '2147483647', boxSizing: 'border-box',
             });
             const text = document.createElement('div');
             text.textContent = message;
             const outsideClick = event => {
                 if (!box.contains(event.target)) dismiss();
             };
             const dismiss = () => {
                 document.removeEventListener('click', outsideClick, true);
                 box.remove();
                 if (this.importResultNotice === box) {
                     clearTimeout(this.importResultTimer);
                     this.importResultTimer = null;
                     this.importResultNotice = null;
                     this.dismissImportResult = null;
                 }
             };
             box.append(text);
             document.addEventListener('click', outsideClick, true);
             this.dismissImportResult = dismiss;
             document.body.appendChild(box);
             this.importResultNotice = box;
             this.importResultTimer = setTimeout(dismiss, 3000);
         }

        // 导入方式选择弹窗，resolve('merge' | 'overwrite' | null)
        static showImportModeDialog(sourceID, sizeNote = '') {
            return new Promise(resolve => {
                const finish = value => { overlay.remove(); resolve(value); };
                const overlay = document.createElement('div');
                overlay.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center';
                const box = this.createImportDialogBox();
                const text = document.createElement('div');
                text.style.cssText = 'margin-bottom:12px;white-space:pre-line';
                text.textContent = (sizeNote ? sizeNote + '\n' : '') + `将角色 ${sourceID} 的清单导入到当前角色 ${this.activeCharacterID}：`;
                const btnRow = document.createElement('div');
                btnRow.style.cssText = 'display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap';
                const mkBtn = (label, bg, title, value) => {
                    const btn = document.createElement('button');
                    btn.type = 'button';
                    btn.textContent = label;
                    btn.title = title;
                    btn.style.cssText = `border:0;border-radius:7px;padding:6px 10px;background:${bg};color:#fff;cursor:pointer;font:600 12px/1.4 system-ui,sans-serif`;
                    btn.addEventListener('click', () => finish(value));
                    return btn;
                };
                btnRow.append(
                    mkBtn('合并导入', '#2e7d32', '只新增当前清单缺少的物品，已有的物品保持不变', 'merge'),
                    mkBtn('覆盖替换', '#c05621', '用源角色清单整体替换当前清单（原有物品会被清除）', 'overwrite'),
                    mkBtn('取消', '#344879', '不做任何改动', null),
                );
                box.append(text, btnRow);
                overlay.appendChild(box);
                overlay.addEventListener('click', ev => { if (ev.target === overlay) finish(null); });
                document.body.appendChild(overlay);
            });
        }
        // 导入前备份当前清单三件套（TargetItems/TargetItemCategories/DetailsOpenState），失败返回 false
        static backupCurrentListBeforeImport() {
            const destinationKey = this.getStorageKey(this.activeCharacterID);
            try {
                const backup = {};
                for (const field of ['TargetItems', 'TargetItemCategories', 'DetailsOpenState']) {
                    const key = destinationKey.replace('TargetItems', field);
                    backup[key] = GM_getValue(key, field === 'DetailsOpenState' ? '{}' : '[]');
                }
                GM_setValue(destinationKey + '_BackupBeforeImport', JSON.stringify(backup));
                return true;
            }
            catch (error) {
                console.error('[MWI_Calculator] 导入备份失败，已取消导入', error);
                return false;
            }
        }
        // 导入事务：保存失败时恢复三组存储及原内存清单，不报告成功。
        static runImportTransaction(apply) {
            if (!this.canUseCharacterData()) return null;
            const destinationKey = this.getStorageKey(this.activeCharacterID);
            const records = [];
            const items = new Map(this.targetItemsMap);
            const categories = new Map(this.targetItemCategoryMap);
            const categoryStates = [...categories.values()].map(category => [category, category.needCalc]);
            const details = [this.targetItemDetailsMap, this.shortageItemDetailsMap, this.requiredItemDetailsMap]
                .flatMap(map => [...map.values()].map(element => [element, element.open, element.hidden]));
            try {
                for (const field of ['TargetItems', 'TargetItemCategories', 'DetailsOpenState']) {
                    const key = destinationKey.replace('TargetItems', field);
                    records.push([key, GM_getValue(key, field === 'DetailsOpenState' ? '{}' : '[]')]);
                }
                const result = apply();
                if (!result) throw new Error('导入加载失败');
                this.renderItemsDisplay();
                if (!this.saveCalculatorData()) throw new Error('导入保存失败');
                // 同时验证三组数据，捕获底层写入失败或静默丢写。
                const expectedDetails = {};
                for (const [prefix, map] of [['target', this.targetItemDetailsMap], ['shortage', this.shortageItemDetailsMap], ['required', this.requiredItemDetailsMap]]) {
                    map.forEach((element, key) => { expectedDetails[`${prefix}_${key}`] = element.open; });
                }
                const expected = [
                    [...this.targetItemsMap.values()].map(({ itemHrid, count, needCalc }) => ({ itemHrid, count, needCalc })),
                    [...this.targetItemCategoryMap.values()].map(({ categoryHrid, needCalc }) => ({ categoryHrid, needCalc })),
                    expectedDetails
                ];
                records.forEach(([key], index) => {
                    if (GM_getValue(key) !== JSON.stringify(expected[index])) throw new Error('导入写入校验失败');
                });
                return result;
            }
            catch (error) {
                let restored = true;
                for (const [key, value] of records) {
                    try {
                        if (GM_getValue(key) !== value) GM_setValue(key, value);
                        if (GM_getValue(key) !== value) throw new Error('恢复校验失败');
                    }
                    catch (restoreError) { restored = false; console.error('[MWI_Calculator] 导入恢复失败', restoreError); }
                }
                this.targetItemsMap = items;
                this.targetItemCategoryMap = categories;
                categoryStates.forEach(([category, enabled]) => { category.needCalc = enabled; });
                details.forEach(([element, open, hidden]) => { element.open = open; element.hidden = hidden; });
                this.characterDataLoaded = restored;
                try { this.renderItemsDisplay(); }
                catch (renderError) { this.characterDataLoaded = false; console.error('[MWI_Calculator] 恢复显示失败', renderError); }
                console.error('[MWI_Calculator] 导入未完成', error);
                return null;
            }
        }
        // 合并导入：先在副本中构建，只新增缺少的物品，保留已有数量和勾选状态。
        static mergeItemsFromCharacter(sourceID) {
            return this.runImportTransaction(() => {
                const loadedItems = JSON.parse(GM_getValue(this.getStorageKey(sourceID), '[]'));
                if (!Array.isArray(loadedItems)) throw new Error('清单格式无效');
                const merged = new Map(this.targetItemsMap);
                let added = 0, kept = 0;
                for (const item of loadedItems) {
                    if (!item || typeof item.itemHrid !== 'string' || !Number.isFinite(item.count)) throw new Error('目标格式无效');
                    if (merged.has(item.itemHrid)) { kept++; continue; }
                    const enabled = typeof item.needCalc === 'boolean' ? item.needCalc : true;
                    if (item.itemHrid.startsWith('/items/')) merged.set(item.itemHrid, new TargetItem(item.itemHrid, item.count, enabled));
                    else if (item.itemHrid.startsWith('/house_rooms/')) merged.set(item.itemHrid, new TargetHouseRoom(item.itemHrid, item.count, enabled));
                    else if (item.itemHrid.startsWith('/open_chests/')) merged.set(item.itemHrid, new TargetChestOpen(item.itemHrid, item.count, enabled));
                    else throw new Error('未知目标类型');
                    added++;
                }
                this.targetItemsMap = merged;
                return { added, kept };
            });
        }
        // UID 拷贝时同步导入源角色的预设：
        // overwrite = 用源角色预设整体替换；merge = 只新增当前缺少的预设（按名称）。
        static importPresetsFromCharacter(sourceID, mode) {
            const sourceKey = this.getStorageKey(sourceID);
            if (!sourceKey) return { added: 0, kept: 0, total: 0 };
            let loaded;
            try {
                loaded = JSON.parse(GM_getValue(sourceKey.replace('TargetItems', 'Presets'), '[]'));
            }
            catch (error) {
                console.error('[MWI_Calculator] 源角色预设读取失败', error);
                loaded = [];
            }
            if (!Array.isArray(loaded)) loaded = [];
            const valid = [];
            for (const preset of loaded) {
                if (!preset || typeof preset.name !== 'string' || !preset.name) continue;
                if (!Array.isArray(preset.items)) continue;
                const items = [];
                for (const item of preset.items) {
                    if (!item || typeof item.itemHrid !== 'string' || !Number.isFinite(item.count)) continue;
                    items.push(this.copyPresetItem(item));
                }
                valid.push({ name: preset.name, items, alertRatio: preset.alertRatio });
            }
            let added = 0, kept = 0;
            if (mode === 'overwrite') {
                this.presetMap.clear();
                for (const preset of valid) this.presetMap.set(preset.name, { items: preset.items, alertRatio: this.normalizeAlertRatio(preset.alertRatio) });
                added = valid.length;
            }
            else {
                for (const preset of valid) {
                    if (this.presetMap.has(preset.name)) { kept++; continue; }
                    this.presetMap.set(preset.name, { items: preset.items, alertRatio: this.normalizeAlertRatio(preset.alertRatio) });
                    added++;
                }
            }
            this.savePresets();
            this.refreshPresetOptions();
            return { added, kept, total: valid.length };
        }
        static async chooseImportMode(sourceID) {
            if (!this.canUseCharacterData() || this.importDialogPending) return false;
            const destinationID = this.activeCharacterID;
            const generation = this.characterGeneration;
            this.importDialogPending = true;
            try {
                const mode = await this.showImportModeDialog(sourceID);
                if (mode !== 'merge' && mode !== 'overwrite') return false;
                // 包括 A -> B -> A：旧弹窗同样失效，绝不导入到新会话。
                if (!this.canUseCharacterData() || this.activeCharacterID !== destinationID
                    || this.characterGeneration !== generation) return false;
                if (!this.backupCurrentListBeforeImport()) return false;
                // 覆盖导入前先整体取消已应用的预设，避免应用状态与导入后的清单错位
                if (mode === 'overwrite') {
                    [...this.presetAppliedMap.keys()].forEach(appliedName => this.removeAppliedPreset(appliedName));
                }
                const result = mode === 'overwrite'
                    ? this.runImportTransaction(() => this.loadCalculatorData(sourceID, { importToCurrent: true }))
                    : this.mergeItemsFromCharacter(sourceID);
                if (!result) { alert('导入失败，未完成保存；请检查控制台，确认原清单后重试。'); return false; }
                // 同步导入源角色的预设：覆盖 = 整体替换，合并 = 只新增缺少的预设
                const presetResult = this.importPresetsFromCharacter(sourceID, mode);
                alert(mode === 'overwrite'
                    ? `已用角色 ${sourceID} 的清单覆盖当前清单；预设已同步覆盖（源角色共 ${presetResult.total} 个）`
                    : `合并导入完成：新增 ${result.added} 项，已存在 ${result.kept} 项保持不变；预设新增 ${presetResult.added} 个，已存在 ${presetResult.kept} 个保持不变`);
                return true;
            }
            catch (error) { console.error('[MWI_Calculator] 导入失败', error); return false; }
            finally { this.importDialogPending = false; }
        }
        // 更新目标物品
        static updateTargetItem(itemHrid, count = 1) {
            if (!this.canUseCharacterData()) return;
            if (!itemHrid)
                return;
            const item = MWI_Calculator_Calculator.targetItemsMap.get(itemHrid);
            if (item) {
                item.count = count;
                item.updateDisplayElement();
            }
            else {
                // 添加新物品
                if (itemHrid.includes('/items/')) {
                    MWI_Calculator_Calculator.targetItemsMap.set(itemHrid, new TargetItem(itemHrid, count));
                }
                if (itemHrid.includes('/house_rooms/')) {
                    MWI_Calculator_Calculator.targetItemsMap.set(itemHrid, new TargetHouseRoom(itemHrid, count));
                }
            }
            MWI_Calculator_Calculator.saveAndScheduleRender();
        }
        // 添加目标物品
        static addTargetItem(itemHrid, count = 1) {
            if (!this.canUseCharacterData()) return;
            if (!itemHrid)
                return;
            const item = MWI_Calculator_Calculator.targetItemsMap.get(itemHrid);
            if (item) {
                item.count += count;
                item.updateDisplayElement();
            }
            else {
                // 添加新物品
                if (itemHrid.includes('/items/')) {
                    MWI_Calculator_Calculator.targetItemsMap.set(itemHrid, new TargetItem(itemHrid, count));
                }
                if (itemHrid.includes('/house_rooms/')) {
                    MWI_Calculator_Calculator.targetItemsMap.set(itemHrid, new TargetHouseRoom(itemHrid, count));
                }
            }
            MWI_Calculator_Calculator.saveAndScheduleRender();
        }
        // 删除目标物品
        static removeTargetItem(itemHrid) {
            if (!this.canUseCharacterData()) return;
            if (!itemHrid)
                return;
            MWI_Calculator_Calculator.targetItemsMap.get(itemHrid)?.removeDisplayElement();
            MWI_Calculator_Calculator.targetItemsMap.delete(itemHrid);
            MWI_Calculator_Calculator.saveAndScheduleRender();
        }
        // 分类 MAX：把该分类下所有目标的需求数量填入当前拥有数
        // （开箱虚拟目标即当前宝箱数；普通目标即当前库存数）。
        static fillTargetItemsMaxByCategory(categoryHrid) {
            if (!this.canUseCharacterData()) return;
            for (const item of this.targetItemsMap.values()) {
                if (item.categoryHrid !== categoryHrid) continue;
                item.count = item.getOwnedCount();
                item.updateDisplayElement();
            }
            this.saveAndScheduleRender();
        }
        // 清空指定大类中的所有目标（包括未勾选目标），只保存和刷新一次。
        static removeTargetItemsByCategory(categoryHrid) {
            if (!this.canUseCharacterData()) return;
            let removed = false;
            for (const [itemHrid, item] of this.targetItemsMap) {
                if (item.categoryHrid !== categoryHrid) continue;
                item.removeDisplayElement();
                this.targetItemsMap.delete(itemHrid);
                removed = true;
            }
            if (removed) this.saveAndScheduleRender();
        }
        // 清空目标物品
        static clearAllTargetItems() {
            if (!this.canUseCharacterData()) return;
            MWI_Calculator_Calculator.targetItemsMap.forEach(item => item.removeDisplayElement());
            MWI_Calculator_Calculator.targetItemsMap.clear();
            MWI_Calculator_Calculator.saveAndScheduleRender();
        }
        static isPanelVisible() {
            if (this.renderingVisible) return true; // 同步刷新批次仅检查一次布局可见性。
            return !!(this.calculatorActive && this.tabPanel?.isConnected && !this.tabPanel.hidden
                && !document.hidden && this.tabPanel.getClientRects().length
                && getComputedStyle(this.tabPanel).visibility !== 'hidden');
        }
        static scheduleQueueDisplay() {
            if (![...this.shortageClocks.values()].some(clock => clock.expanded && clock.count)) return;
            // 等游戏写入新队列、任务和装备加成。单纯的队列变化不重新估时。
            clearTimeout(this.queueDisplayTimer);
            this.queueDisplayTimer = setTimeout(() => {
                MWI_Calculator_ShortageClock.refreshAll({ queueOnly: true });
            }, 40);
        }
        static suspendPanelWork() {
            this.renderDirty = true;
            clearTimeout(this.renderTimeout);
            this.renderTimeout = null;
            clearTimeout(this.queueDisplayTimer);
            clearInterval(this.marketAutoFillTimer);
            this.marketAutoFillTimer = null;
            this.marketAutoFillObserver?.disconnect();
            this.marketAutoFillObserver = null;
            this.marketAutoFillTarget = null;
            if (this.marketFillFrame) cancelAnimationFrame(this.marketFillFrame);
            this.marketFillFrame = null;
            if (MWI_Calculator_UI.targetLayoutFrame) cancelAnimationFrame(MWI_Calculator_UI.targetLayoutFrame);
            MWI_Calculator_UI.targetLayoutFrame = null;
            MWI_Calculator_UI.pendingTargetLayouts?.clear();
        }
        static refreshPanelVisibility() {
            if (!this.isPanelVisible()) { this.suspendPanelWork(); return; }
            MWI_Calculator.resyncItemsFromGameState();
            if (this.renderDirty && this.canUseCharacterData()) this.renderItemsDisplay();
            if (this.marketAutoFillEnabled && !this.marketAutoFillObserver) this.ensureMarketAutoFillObserver();
        }
        static groupItems(items) {
            const groups = new Map();
            for (const item of [...items].sort((a, b) => a.sortIndex - b.sortIndex)) {
                if (!groups.has(item.categoryHrid)) groups.set(item.categoryHrid, []);
                groups.get(item.categoryHrid).push(item);
            }
            return groups;
        }
        // 保存数据并计划渲染
        static saveAndScheduleRender() {
            // 保存数据到存储
            MWI_Calculator_Calculator.saveCalculatorData();
            MWI_Calculator_Calculator.scheduleRender();
        }
        // 定时任务绑定角色和会话代数，切角色后旧回调不会刷新新清单。
        static scheduleRender() {
            clearTimeout(this.renderTimeout);
            this.renderTimeout = null;
            this.renderDirty = true;
            if (!this.canUseCharacterData() || !this.isPanelVisible()) return;
            const id = this.activeCharacterID;
            const generation = this.characterGeneration;
            this.renderTimeout = setTimeout(() => {
                if (!this.canUseCharacterData() || id !== this.activeCharacterID || generation !== this.characterGeneration) return;
                this.renderTimeout = null;
                this.renderItemsDisplay();
            }, 300);
        }
        // 计算所有所需材料
        static calculateAllRequiredItems(inventoryMap, { enhancedInventory = null, downgradeItems = null, inheritItems = null } = {}) {
            const result = new Map();
            const queueMap = new Map();
            // 用途：target=目标本体；material=直接材料（必须+0）；chain=目标链升级基底（强化可继承到成品）；
            // upgrade=材料链升级基底（产出+N最终仍需降级）。同一物品仍合并展开配方，避免重复取整。
            const enqueue = (itemHrid, count, purpose = 'material') => {
                if (!(count > 0)) return;
                if (!queueMap.has(itemHrid)) queueMap.set(itemHrid, { target: 0, material: 0, upgrade: 0, chain: 0 });
                queueMap.get(itemHrid)[purpose] += count;
            };
            // 使用副本共享扣减，A/B及不同配方之间不会重复占用同一件强化装备。
            const enhanced = new Map([...(enhancedInventory || new Map())].map(([hrid, levels]) =>
                [hrid, new Map([...levels].filter(([level, count]) => Number.isInteger(level) && level > 0 && Number.isFinite(count) && count > 0)
                    .sort(([a], [b]) => a - b))]));
            const useEnhanced = (itemHrid, need, recordType) => {
                let remaining = need;
                for (const [level, available] of enhanced.get(itemHrid) || []) {
                    if (!(remaining > 0)) break;
                    const used = Math.min(Math.floor(available), Math.ceil(remaining));
                    if (!(used > 0)) continue;
                    enhanced.get(itemHrid).set(level, available - used);
                    remaining = Math.max(0, remaining - used);
                    // recordType：'downgrade'=需降级（材料链），'inherit'=强化被继承（目标链基底），
                    // 'own'=计为目标已拥有（不产生任何提示记录）。
                    if (recordType === 'downgrade' || recordType === 'inherit') {
                        const record = recordType === 'inherit' ? inheritItems : downgradeItems;
                        if (record) {
                            const key = `${itemHrid}:${level}`;
                            const previous = record.get(key);
                            record.set(key, { itemHrid, enhancementLevel: level, count: (previous?.count || 0) + used });
                        }
                    }
                }
                return remaining;
            };
            this.targetItemsMap.forEach(targetItem => {
                if (!targetItem.needCalc || !this.targetItemCategoryMap.get(targetItem.categoryHrid)?.needCalc) return;
                // 开箱目标：把现有宝箱全部开掉需要每箱一把钥匙；钥匙已有库存自动扣减，
                // 缺口再由通用流程展开钥匙配方（钥匙碎片）。虚拟 hrid 本身不进配方队列。
                if (targetItem.itemHrid.startsWith('/open_chests/')) {
                    // 输入的期望数量=要开的箱数（默认 0，不产生缺口）；钥匙已有库存自动扣减，
                    // 缺口再由通用流程展开钥匙配方（钥匙碎片）
                    const keyHrid = targetItem.resolveKeyHrid();
                    if (targetItem.count > 0 && keyHrid) enqueue(keyHrid, targetItem.count, 'target');
                    return;
                }
                if (targetItem.itemHrid.includes('/house_rooms/')) {
                    const currentLevel = MWI_Calculator.gameObject.state.characterHouseRoomDict?.[targetItem.itemHrid]?.level || 0;
                    const costs = MWI_Calculator.initClientData?.houseRoomDetailMap?.[targetItem.itemHrid]?.upgradeCostsMap;
                    for (let i = currentLevel + 1; i <= targetItem.count && i <= 8; i++) {
                        costs[i].forEach(item => enqueue(item.itemHrid, item.count));
                    }
                } else if (targetItem.count < 0) {
                    inventoryMap.set(targetItem.itemHrid, (inventoryMap.get(targetItem.itemHrid) || 0) - targetItem.count);
                } else enqueue(targetItem.itemHrid, targetItem.count, 'target');
            });
            // 已应用的预设物品并入缺口计算：本地数量低于需求数量时同样产生缺口；
            // 同一物品在原目标/多个预设间重合时，仅保留需求数量最高者的缺口。
            if (this.presetAppliedMap?.size > 0) {
                const presetMax = new Map();
                this.presetAppliedMap.forEach(applied => {
                    for (const row of applied.rows || []) {
                        const item = row.item;
                        if (!row.active) continue;
                        if (!item?.itemHrid) continue;
                        // 总需求和扣库存后的缺口共用同一临时目标，原预设数量不变。
                        const count = applied.minimumOnly ? row.minimumCount : item.count;
                        if (count > (presetMax.get(item.itemHrid) || 0)) presetMax.set(item.itemHrid, count);
                    }
                });
                presetMax.forEach((count, itemHrid) => {
                    const target = this.targetItemsMap.get(itemHrid);
                    const targetActive = Boolean(target && target.needCalc
                        && this.targetItemCategoryMap.get(target.categoryHrid)?.needCalc
                        && !target.itemHrid.includes('/house_rooms/'));
                    if (targetActive && target.count >= count) return;
                    enqueue(itemHrid, targetActive ? count - target.count : count, 'target');
                });
            }
            while (queueMap.size > 0) {
                const [itemHrid, needs] = queueMap.entries().next().value;
                queueMap.delete(itemHrid);
                // 0级库存先满足目标与必须+0的材料；强化库存优先留给目标链基底（继承不损失），其次材料链基底/材料（需降级）。
                let available = Math.max(0, inventoryMap.get(itemHrid) || 0);
                for (const purpose of ['target', 'material', 'chain', 'upgrade']) {
                    const used = Math.min(available, needs[purpose]);
                    available -= used;
                    needs[purpose] -= used;
                }
                inventoryMap.set(itemHrid, available);
                // 目标缺口优先用强化库存计为已拥有：已有 +N 版本时不再展开配方制造缺口，
                // 且该件强化物品不会被后续基底/材料用途重复占用。
                needs.target = useEnhanced(itemHrid, needs.target, 'own');
                needs.chain = useEnhanced(itemHrid, needs.chain, 'inherit');
                needs.upgrade = useEnhanced(itemHrid, needs.upgrade, 'downgrade');
                needs.material = useEnhanced(itemHrid, needs.material, 'downgrade');
                const remain = needs.target + needs.material + needs.chain + needs.upgrade;
                if (!(remain > 0)) continue;
                result.set(itemHrid, (result.get(itemHrid) || 0) + remain);
                const recipe = MWI_Calculator_ActionDetailPlus.tryGetRecipe(itemHrid);
                if (!recipe) continue;
                const redundant = this.materialPlanningMode === 'redundant';
                const times = this.getProductionActionCount(recipe, remain);
                // 目标链缺口（target/chain，强化可继承）与材料链缺口（material/upgrade，产出必须+0需再降级）分配基底去向；
                // 两者并存时按缺口比例拆分，降级侧向上取整以保证降级提示不遗漏。
                const inheritable = needs.target + needs.chain;
                const downgradable = needs.material + needs.upgrade;
                for (const input of recipe.inputs) {
                    const amount = redundant ? this.getMaterialBudget(input.count, times, input.consumptionVariance || 0) : input.count * times;
                    if (!input.isUpgradeBase) {
                        enqueue(input.itemHrid, amount, 'material');
                        continue;
                    }
                    if (inheritable > 0 && downgradable > 0) {
                        const downShare = Math.min(amount, Math.ceil(amount * downgradable / remain));
                        enqueue(input.itemHrid, amount - downShare, 'chain');
                        if (downShare > 0) enqueue(input.itemHrid, downShare, 'upgrade');
                    } else {
                        enqueue(input.itemHrid, amount, downgradable > 0 ? 'upgrade' : 'chain');
                    }
                }
            }
            return result;
        }
        // 初始化计算器逻辑
        static initialize() {
            MWI_Calculator_ItemsMap.itemsUpdatedCallbacks.push((enditemsMap) => {
                MWI_Calculator_Calculator.scheduleRender();
            });
            // 制作页护符卡片制作缺口角标：页面 DOM 变化与库存变化均触发刷新（内部 200ms 节流）。
            MWI_Calculator_ItemsMap.itemsUpdatedCallbacks.push(() => {
                MWI_Calculator_Calculator.scheduleCharmShortageUpdate();
            });
            this.initCraftCharmShortageObserver();
        }
        // 单实例面板随可见角色页签栏迁移，覆盖桌面右栏和窄屏“我的物品”。
        static initializeCalculatorUI() {
            if (this.mountObserver) return;
            this.installCalculatorStyles();
            const schedule = () => {
                if (this.mountFrame) return;
                this.mountFrame = requestAnimationFrame(() => {
                    this.mountFrame = null;
                    this.createCalculatorUI();
                    this.refreshPanelVisibility();
                });
            };
            this.mountObserver = new MutationObserver(records => {
                // 兜底：游戏通过键盘/程序化方式切换了页签（不触发 click 捕获）时主动交还控制权，
                // 避免游戏面板被我们写过的 inline display 压住 → 该显示的面板空白。
                // ⚠️ 只认 class 里"出现" Mui-selected 的记录：
                //    ① 不看 aria-selected——我们激活时不清游戏按钮的 aria-selected，残留的
                //       "true" 会在自己激活的同一批 records 里误触发 → 刚点开就被交还（点了没反应）。
                //    ② 必须是 record 后仍有 Mui-selected——我们激活时移除游戏按钮的
                //       Mui-selected 也会产生 class 记录，此时已不含该类，不应触发。
                if (this.calculatorActive && records.some(record =>
                    record.type === 'attributes'
                    && record.attributeName === 'class'
                    && record.target instanceof Element
                    && record.target !== this.tabButton
                    && this.calculatorMount?.navigation?.contains(record.target)
                    && record.target.classList.contains('Mui-selected')
                )) {
                    this.setCalculatorActive(false);
                    return;
                }
                const relevant = records.some(record => {
                    // 监测面板本身被外部页签隐藏/清空；内部数据更新仍忽略。
                    if (record.target === this.tabPanel || record.target === this.calculatorContent) return true;
                    if (record.type === 'childList' && this.calculatorContent
                        && [...record.removedNodes].some(node => node === this.calculatorContent || node.contains?.(this.calculatorContent))) return true;
                    if (record.target.closest?.('#mwi-calculator-panel, #mwi-calculator-tab')) return false;
                    const navigation = this.calculatorMount?.navigation;
                    if (!navigation?.isConnected || !this.tabPanel?.isConnected) return true;
                    if (record.target === this.calculatorMount?.shell || record.target === navigation) return true;
                    if (record.type === 'attributes') {
                        return record.target.contains?.(navigation) || navigation.contains(record.target)
                            || record.target.contains?.(this.tabPanel);
                    }
                    const selector = '[class*="CharacterManagement_"], [class*="TabsComponent_"], [role="tablist"], [role="tab"]';
                    return [...record.addedNodes, ...record.removedNodes].some(node => node.nodeType === 1
                        && (node.contains(navigation) || node.contains(this.tabPanel) || node.matches(selector) || node.querySelector(selector)));
                });
                if (relevant) schedule();
            });
            this.mountObserver.observe(document.body, {
                childList: true, subtree: true, attributes: true,
                attributeFilter: ['class', 'hidden', 'aria-selected', 'style']
            });
            document.addEventListener('visibilitychange', () => this.refreshPanelVisibility());
            document.fonts?.addEventListener('loadingdone', () => {
                MWI_Calculator_UI.fontGeneration = (MWI_Calculator_UI.fontGeneration || 0) + 1;
                this.scheduleRender();
            });
            window.addEventListener('resize', schedule);
            if (typeof ResizeObserver !== 'undefined') {
                this.calculatorSizeObserver = new ResizeObserver(schedule);
            }
            window.visualViewport?.addEventListener('resize', schedule);
            window.visualViewport?.addEventListener('scroll', schedule);
            document.addEventListener('click', event => {
                const mount = this.calculatorMount;
                const button = event.target.closest?.('button, [role="tab"]');
                if (mount && button && button !== this.tabButton && mount.navigation.contains(button)) {
                    this.setCalculatorActive(false);
                }
            }, true);
            this.createCalculatorUI();
        }
        static installCalculatorStyles() {
            if (document.getElementById('mwi-calculator-responsive-style')) return;
            const style = document.createElement('style');
            style.id = 'mwi-calculator-responsive-style';
            style.textContent = `
                :has(> #mwi-calculator-tab) { overflow-x:auto; max-width:100%; min-width:0; }
                #mwi-calculator-tab { flex-shrink:0; white-space:nowrap; }
                #mwi-calculator-tab[aria-selected="true"] { color:#00c6ff; font-weight:bold; }
                #mwi-calculator-panel { width:100%; min-width:0; box-sizing:border-box;
                    overflow:auto; overscroll-behavior:contain; container-type:inline-size;
                    min-height:0; flex-shrink:0; padding-bottom:env(safe-area-inset-bottom, 0px); -webkit-overflow-scrolling:touch; }
                #mwi-calculator-panel[hidden] { display:none !important; }
                #mwi-calculator-panel .mwi-calculator-layout { min-width:0; }
                #mwi-calculator-panel .mwi-calculator-layout > div { min-width:0; box-sizing:border-box; }
                #mwi-calculator-panel input, #mwi-calculator-panel select { min-width:0; max-width:100%; box-sizing:border-box; }
                /* 时钟只作用于右侧缺口分类。 */
                #mwi-calculator-panel .mwi-shortage-clock {
                    position:absolute; right:2px; top:50%; transform:translateY(-50%);
                    display:inline-flex; align-items:center; justify-content:center;
                    box-sizing:border-box; width:23px; height:20px; border:0; border-radius:4px;
                    margin:0; padding:0; background:transparent; color:#d6defb; cursor:pointer;
                }
                #mwi-calculator-panel .mwi-shortage-clock svg { width:16px; height:16px; pointer-events:none; }
                #mwi-calculator-panel .mwi-shortage-clock:hover { background:#545c84; color:#fff; }
                #mwi-calculator-panel .mwi-shortage-clock[aria-pressed="true"] { background:transparent; color:#30ED4C; }
                #mwi-calculator-panel .mwi-shortage-clock[aria-pressed="true"] svg { stroke-width:2.25; }
                #mwi-calculator-panel .mwi-shortage-clock[aria-pressed="true"] circle { fill:currentColor; fill-opacity:0.16; }
                /* 时间贴在原行背景右下方，不参与排版。只上移文字，图标和跳转按钮的点击区域保持原位。 */
                #mwi-calculator-panel .Toolkit_Calculator_Container:has(> .mwi-shortage-duration) {
                    position:relative; isolation:isolate;
                }
                #mwi-calculator-panel .Toolkit_Calculator_Container:has(> .mwi-shortage-duration) > button > div > span,
                #mwi-calculator-panel .Toolkit_Calculator_Container:has(> .mwi-shortage-duration) > div > span {
                    position:relative; bottom:5px;
                }
                #mwi-calculator-panel .mwi-shortage-duration {
                    position:absolute; z-index:-1; right:3px; bottom:0; pointer-events:none; user-select:none;
                    display:grid; align-items:center; white-space:nowrap; font:700 12px/12px Arial,sans-serif;
                    font-variant-numeric:tabular-nums; color:#FFEC99; text-shadow:none;
                }
                #mwi-calculator-panel .mwi-shortage-duration[data-queued] {
                    color:#75F989;
                }
                /* 隐形的完整时间撑住第二列。缩短的时间靠右，圈号与冒号保持对齐。 */
                #mwi-calculator-panel .mwi-shortage-duration::after {
                    grid-area:1/2; visibility:hidden; content:var(--mwi-time-sample, "00:00:00");
                }
                #mwi-calculator-panel .mwi-shortage-duration > time {
                    grid-area:1/2; justify-self:end; font:inherit; color:inherit;
                }
                #mwi-calculator-panel .mwi-shortage-duration > b {
                    grid-area:1/1; display:flex; align-items:center; font:inherit; color:inherit;
                }
                #mwi-calculator-panel .mwi-shortage-duration > b[data-rank]::before {
                    content:attr(data-rank); text-align:center; font:700 9px/10px Arial,sans-serif;
                    min-width:10px; padding:0 1px; border:1px solid currentColor; border-radius:50%;
                }
                /* 使用浏览器的顶层选择器。只在展开选项时延迟显示说明，移开即隐藏。 */
                #mwi-calculator-panel .mwi-preset-mode,
                #mwi-calculator-panel .mwi-preset-mode::picker(select) { appearance:base-select !important; }
                #mwi-calculator-panel .mwi-preset-mode::picker-icon,
                #mwi-calculator-panel .mwi-preset-mode option::checkmark { display:none; }
                #mwi-calculator-panel .mwi-preset-mode::picker(select) {
                    min-width:64px; overflow:visible; background:#2c2e45; color:#fff; padding:3px;
                    border:1px solid #68729a; border-radius:5px; font:13px/18px system-ui,sans-serif;
                    box-shadow:0 3px 10px #0005;
                }
                #mwi-calculator-panel .mwi-preset-mode option {
                    display:flex; align-items:center; justify-content:center; gap:0; position:relative;
                    box-sizing:border-box; min-block-size:32px; line-height:18px; text-align:center;
                    cursor:pointer; border-radius:3px; padding:0 8px;
                }
                #mwi-calculator-panel .mwi-preset-mode option:checked { background:#1976d2; }
                #mwi-calculator-panel .mwi-preset-mode option:hover { background:#4c5275; }
                #mwi-calculator-panel .mwi-preset-mode option::after {
                    content:attr(data-tip); visibility:hidden; pointer-events:none; position:absolute;
                    left:calc(100% + 8px); top:var(--tip-y,50%); transform:translateY(calc(-1 * var(--tip-y,50%)));
                    width:max-content; max-width:min(300px, var(--tip-width, 45vw)); box-sizing:border-box;
                    background:#151c32; color:white; border:1px solid #7583aa; border-radius:5px;
                    padding:6px 9px; line-height:1.4; white-space:normal; overflow-wrap:anywhere; text-align:left;
                }
                #mwi-calculator-panel .mwi-preset-mode option.tip-left::after { left:auto; right:calc(100% + 8px); }
                #mwi-calculator-panel .mwi-preset-mode option:hover::after {
                    visibility:visible; transition:visibility 0s 100ms;
                }
                /* 窄屏仍保留60/40双列，允许控件收缩，文本省略而非撑宽列。 */
                #mwi-calculator-panel .mwi-calculator-layout { flex-direction:row; flex-wrap:nowrap; }
                #mwi-calculator-panel .mwi-calculator-layout > div { flex-shrink:1; }
                @container (max-width:560px) {
                    #mwi-calculator-panel .mwi-calculator-layout div { min-width:0 !important; max-width:100%; box-sizing:border-box; }
                    #mwi-calculator-panel .mwi-calculator-layout button,
                    #mwi-calculator-panel .mwi-calculator-layout summary,
                    #mwi-calculator-panel .mwi-calculator-layout span {
                        min-width:0 !important; max-width:100%; overflow:hidden;
                        text-overflow:ellipsis; white-space:nowrap; box-sizing:border-box;
                    }
                    #mwi-calculator-panel .mwi-calculator-layout button { font-size:12px; }
                    #mwi-calculator-panel .mwi-planning-label { flex:0 1 auto !important; max-width:40% !important; margin-right:2px !important; }
                    #mwi-calculator-panel .mwi-planning-selector { padding:2px !important; }
                    #mwi-calculator-panel .mwi-planning-selector button { padding:3px 1px !important; margin:1px !important; }
                }
                /* 炼金预测独立于计算器页签，限制列表高度，保留原生配装和操作区。 */
                [class^="SkillActionDetail_maxActionCountInput"]:has(> .mwi-alchemy-time) { flex-wrap:wrap; }
                .mwi-alchemy-time { margin-left:7px; font-size:11px; font-weight:600; color:#ffb443;
                    line-height:22px; white-space:nowrap; font-variant-numeric:tabular-nums; }
                .mwi-alchemy-outputs { align-self:stretch; min-width:0; flex:none; max-height:108px;
                    overflow:auto; overscroll-behavior:contain; scrollbar-width:thin; }
                .mwi-alchemy-output { display:flex; align-items:center; gap:4px; min-height:27px; }
                .mwi-alchemy-output label { flex:0 0 31px; display:flex; align-items:center;
                    justify-content:space-between; font-size:12px; color:#a9bbe8; cursor:text; }
                .mwi-alchemy-output input { flex:0 1 68px; min-width:52px; width:68px; height:23px; padding:2px 4px;
                    box-sizing:border-box; border:0; border-radius:3px; background:#dce3f7; color:#111521;
                    font:13px/19px system-ui,sans-serif; font-variant-numeric:tabular-nums; }
                .mwi-alchemy-output input[aria-invalid=true] { outline:2px solid #f47965; }
                .mwi-alchemy-output button { background:#405ba8; color:white; cursor:pointer; border:0;
                    border-radius:3px; height:23px; padding:0 4px; min-width:25px; font:bold 13px/23px Arial,sans-serif; }
                .mwi-alchemy-output button:hover { background:#5877ce; }
                .mwi-alchemy-output span { flex:1 1 0; min-width:0; overflow:hidden; white-space:nowrap;
                    text-overflow:ellipsis; color:#bdc9e9; font-size:12px; }
                #mwi-calculator-panel .mwi-labyrinth-loadout {
                    display:flex; align-items:center; justify-content:space-between; gap:6px; align-self:stretch;
                    margin:2px; padding:7px 9px; border:0; border-radius:4px; min-width:0; cursor:pointer;
                    background:${MWI_Calculator_UITheme.surface}; color:#fff; font:inherit; text-align:left;
                }
                #mwi-calculator-panel .mwi-labyrinth-loadout::after {
                    content:""; flex:0 0 32px; height:18px; border-radius:9px;
                    background:radial-gradient(circle at 9px center,#fff 6px,transparent 7px) #636c86;
                }
                #mwi-calculator-panel .mwi-labyrinth-loadout[aria-checked=true]::after {
                    background:radial-gradient(circle at 23px center,#fff 6px,transparent 7px) #27965b;
                }
                #mwi-calculator-panel .mwi-labyrinth-loadout:hover { background:#394360; }
                #mwi-calculator-panel .mwi-downgrade-section {
                    background:rgb(207,149,62); border-radius:4px; padding:2px;
                }
                #mwi-calculator-panel .mwi-downgrade-section > summary {
                    background:rgb(251,181,75); color:#2c2e45; border-radius:4px; padding:2px 6px; font-size:14px; text-align:left; cursor:pointer;
                }
                #mwi-calculator-panel .mwi-downgrade-item {
                    background:${MWI_Calculator_UITheme.surface}; color:#e7e7e7;
                    font:inherit; white-space:nowrap;
                }
                #mwi-calculator-panel .mwi-downgrade-item .mwi-downgrade-level {
                    color:rgb(251,181,75);
                }
                /* 目标清单行：数量完整，操作区固定，只有名称占用剩余空间。 */
                #mwi-calculator-panel .mwi-target-row {
                    flex-wrap:nowrap; align-items:center !important; min-width:0; box-sizing:border-box;
                }
                #mwi-calculator-panel .mwi-target-row > input[type="checkbox"] {
                    flex:0 0 auto; align-self:center; margin-top:0; margin-bottom:0;
                }
                #mwi-calculator-panel .mwi-target-row .mwi-target-name {
                    flex:1 1 0; min-width:0 !important; overflow:hidden; align-self:center;
                    justify-content:flex-start; align-items:center !important; text-align:left;
                }
                #mwi-calculator-panel .mwi-target-name > div { flex:0 0 auto; display:flex; align-items:center; }
                #mwi-calculator-panel .mwi-target-name > div > svg { display:block; }
                #mwi-calculator-panel .mwi-target-row .mwi-target-label {
                    flex:1 1 0; min-width:0 !important; overflow:hidden; text-overflow:ellipsis;
                    white-space:nowrap; font-size:var(--mwi-target-font-size,14px); line-height:18px;
                    text-align:left; align-self:center;
                }
                #mwi-calculator-panel .mwi-target-row .mwi-target-controls {
                    flex:0 0 auto; width:max-content; max-width:none !important; min-width:max-content !important;
                    margin-left:auto; align-self:center; align-items:center; white-space:nowrap;
                }
                #mwi-calculator-panel .mwi-target-controls > span {
                    flex:0 0 auto; max-width:none !important; overflow:visible !important; text-overflow:clip !important;
                    white-space:nowrap; font-size:var(--mwi-target-font-size,14px); line-height:18px;
                    font-variant-numeric:tabular-nums;
                }
                /* 窄屏把最低目标放在库存下方，给物品名和需求输入框留出空间。 */
                @container (max-width:480px) {
                    #mwi-calculator-panel .mwi-target-controls > .mwi-preset-owned { text-align:right; line-height:14px; }
                    #mwi-calculator-panel .mwi-preset-owned > span:not(:empty) { display:block; font-size:.8em; line-height:12px; }
                }
                #mwi-calculator-panel .mwi-target-controls .mwi-target-input {
                    box-sizing:border-box; width:60px !important; min-width:60px !important; max-width:60px !important;
                    flex:0 0 60px !important; font-size:var(--mwi-target-font-size,14px); line-height:18px;
                }
                #mwi-calculator-panel .mwi-target-controls .mwi-target-remove {
                    box-sizing:border-box; width:26px !important; min-width:26px !important; max-width:26px !important;
                    height:26px; flex:0 0 26px; display:flex; align-items:center; justify-content:center;
                }
            `;
            document.head.appendChild(style);
        }
        static findCalculatorMount() {
            const groups = new Set();
            document.querySelectorAll('[class*="CharacterManagement_"] [class*="TabsComponent_tabsContainer"] button, button[role="tab"]')
                .forEach(button => { if (button.id !== 'mwi-calculator-tab') groups.add(button.parentElement); });
            const candidates = [];
            for (const navigation of groups) {
                const buttons = [...navigation.children].filter(el => el.matches('button') && el.id !== 'mwi-calculator-tab');
                const native = buttons.filter(el => !el.dataset.mwitoolsCharacterTab && !el.id.startsWith('mwi-'));
                const labels = buttons.map(el => el.textContent.trim().toLowerCase());
                const character = navigation.closest('[class*="CharacterManagement_"]');
                const semantic = labels.some(s => /^(库存|物品|inventory)$/.test(s))
                    && labels.filter(s => /^(装备|技能|房屋|配装|equipment|skills?|abilities|house|loadouts?)$/.test(s)).length >= 2;
                if (!(character && native.length >= 3) && !semantic) continue;
                const rect = navigation.getBoundingClientRect();
                if (!navigation.isConnected || rect.width <= 0 || rect.height <= 0 || getComputedStyle(navigation).visibility === 'hidden') continue;
                let branch = navigation, found = null;
                for (let depth = 0; branch.parentElement && depth < 7; depth++) {
                    const shell = branch.parentElement;
                    const siblings = [...shell.children].filter(el => el !== branch && el.id !== 'mwi-calculator-panel');
                    const content = siblings.find(el => el.matches('[class*="TabsComponent_tabPanelsContainer"]'));
                    // 独立挂载到原生内容容器旁，避免随原生子页签一起隐藏或清空。
                    if (content) { found = { shell, navigation, branch, buttons }; break; }
                    if (siblings.some(el => el.matches('[class*="TabPanel_"], [class*="Inventory_"], [class*="Equipment_"], [class*="CharacterManagement_content"]')
                        || el.querySelector('[class*="Inventory_"], [class*="TabPanel_"], [class*="Equipment_"]'))) {
                        found = { shell, navigation, branch, buttons }; break;
                    }
                    branch = shell;
                }
                if (found) candidates.push(found);
            }
            // 保持当前可见挂载点，避免同时存在多个可见容器时来回迁移。
            return candidates.find(candidate => candidate.navigation === this.calculatorMount?.navigation) || candidates[0];
        }
        static createCalculatorUI() {
            const found = this.findCalculatorMount();
            if (!found) return;
            if (this.tabPanel) this.tryLoadActiveCharacter();
            if (!this.tabPanel) {
                this.tabPanel = document.createElement('section');
                this.tabPanel.id = 'mwi-calculator-panel';
                this.tabPanel.setAttribute('role', 'tabpanel');
                this.tabPanel.setAttribute('aria-labelledby', 'mwi-calculator-tab');
                this.tabPanel.hidden = true;
                this.calculatorContent = this.createCalculatorPanel();
                this.tabPanel.appendChild(this.calculatorContent);
                this.tryLoadActiveCharacter();
                this.ensureMarketAutoFillObserver();
            }
            const same = this.calculatorMount?.navigation === found.navigation
                && this.tabButton?.parentElement === found.navigation && this.tabPanel.parentElement === found.shell;
            if (!same) {
                const active = !!this.calculatorActive;
                this.setCalculatorActive(false);
                this.tabButton?.remove();
                this.calculatorMount = found;
                this.tabButton = (found.buttons[1] || found.buttons[0]).cloneNode(true);
                this.tabButton.id = 'mwi-calculator-tab';
                this.tabButton.textContent = MWI_Calculator_I18n.isChinese() ? 'MWI计算器' : 'MWI_Calculator';
                this.tabButton.type = 'button';
                this.tabButton.setAttribute('role', 'tab');
                this.tabButton.setAttribute('aria-controls', 'mwi-calculator-panel');
                this.tabButton.dataset.mwitoolsCharacterTab = 'true'; // 与MWITools自定义页签识别兼容
                this.tabButton.classList.remove('Mui-selected');
                this.tabButton.setAttribute('aria-selected', 'false');
                this.tabButton.tabIndex = 0;
                this.tabButton.addEventListener('click', event => {
                    event.preventDefault();
                    event.stopPropagation();
                    this.setCalculatorActive(true);
                });
                found.navigation.appendChild(this.tabButton);
                found.shell.appendChild(this.tabPanel);
                this.calculatorSizeObserver?.disconnect();
                this.calculatorSizeObserver?.observe(found.navigation);
                this.calculatorSizeObserver?.observe(found.shell);
                this.calculatorSizeObserver?.observe(this.tabPanel);
                this.calculatorSizeObserver?.observe(this.calculatorContent);
                this.setCalculatorActive(active);
            }
            this.repairCalculatorPanel();
            if (this.calculatorActive) {
                this.hideCalculatorSiblings();
                this.syncCalculatorViewport();
            }
        }
        // 窄屏空列表也占满剩余可视高度，避免下拉框被内容自适应的小面板裁剪。
        static setCalculatorSizingStyle(node, property, value) {
            if (!node) return;
            this.calculatorSizingStyles ||= new Map();
            if (!this.calculatorSizingStyles.has(node)) this.calculatorSizingStyles.set(node, new Map());
            const saved = this.calculatorSizingStyles.get(node);
            if (!saved.has(property)) saved.set(property, {
                value: node.style.getPropertyValue(property), priority: node.style.getPropertyPriority(property)
            });
            if (node.style.getPropertyValue(property) !== value || node.style.getPropertyPriority(property) !== 'important') {
                node.style.setProperty(property, value, 'important');
            }
        }
        static restoreCalculatorSizing() {
            this.calculatorSizingStyles?.forEach((properties, node) => properties.forEach((saved, property) => {
                if (saved.value) node.style.setProperty(property, saved.value, saved.priority);
                else node.style.removeProperty(property);
            }));
            this.calculatorSizingStyles?.clear();
        }
        static syncCalculatorViewport() {
            const panel = this.tabPanel;
            if (!panel || !this.calculatorActive || !panel.isConnected) return;
            const viewport = window.visualViewport;
            const bottom = viewport ? viewport.offsetTop + viewport.height : window.innerHeight;
            const rect = panel.getBoundingClientRect();
            // 所有布局都占满可视区域，不因桌面模式、缩放或宽度跨断点而撤销高度。
            const available = Math.max(0, Math.floor(bottom - rect.top));
            const height = available + 'px';
            for (const property of ['height', 'min-height', 'max-height']) this.setCalculatorSizingStyle(panel, property, height);
            this.setCalculatorSizingStyle(panel, 'flex', '0 0 auto');
            this.setCalculatorSizingStyle(panel, 'box-sizing', 'border-box');
            const padding = parseFloat(getComputedStyle(panel).paddingBottom) || 0;
            this.setCalculatorSizingStyle(this.calculatorContent, 'min-height', Math.max(0, available - padding) + 'px');
            this.setCalculatorSizingStyle(this.calculatorContent, 'height', 'auto');
            this.setCalculatorSizingStyle(this.calculatorContent, 'max-height', 'none');
            this.setCalculatorSizingStyle(this.calculatorContent, 'flex', '0 0 auto');
            // 只解除当前角色面板链上的约束；离开计算器时原样恢复。
            const root = panel.closest('[class*="CharacterManagement_characterManagement"]') || this.calculatorMount?.shell;
            if (root) {
                for (let node = panel.parentElement; node && root.contains(node); node = node.parentElement) {
                    const nodeHeight = Math.max(0, Math.ceil(bottom - node.getBoundingClientRect().top));
                    this.setCalculatorSizingStyle(node, 'min-height', nodeHeight + 'px');
                    this.setCalculatorSizingStyle(node, 'max-height', 'none');
                    this.setCalculatorSizingStyle(node, 'height', 'auto');
                    this.setCalculatorSizingStyle(node, 'flex-shrink', '0');
                    if (node === root) break;
                }
            }
        }
        static repairCalculatorPanel() {
            const panel = this.tabPanel;
            if (!panel) return;
            // 保留原DOM实例及输入/事件/计算引用，不重建、不重新加载数据。
            if (this.calculatorContent && this.calculatorContent.parentElement !== panel) {
                panel.appendChild(this.calculatorContent);
            }
            const hidden = !this.calculatorActive;
            if (panel.hidden !== hidden) panel.hidden = hidden;
            if (this.calculatorActive) {
                // 其他扩展可能留下display:none；仅修复本脚本节点。
                if (panel.style.getPropertyValue('display') !== 'block'
                    || panel.style.getPropertyPriority('display') !== 'important') {
                    panel.style.setProperty('display', 'block', 'important');
                }
                if (panel.style.getPropertyValue('visibility') !== 'visible') panel.style.visibility = 'visible';
            } else if (panel.style.getPropertyValue('display') !== 'none'
                || panel.style.getPropertyPriority('display') !== 'important') {
                // 与激活时的内联!important对称，避免覆盖[hidden]规则。
                panel.style.setProperty('display', 'none', 'important');
            }
        }
        static hideCalculatorSiblings() {
            const mount = this.calculatorMount;
            if (!mount) return;
            this.hiddenCalculatorSiblings ||= new Map();
            for (const element of mount.shell.children) {
                if (element === this.tabPanel || element === mount.branch || element.contains(mount.navigation)) continue;
                if (!this.hiddenCalculatorSiblings.has(element)) this.hiddenCalculatorSiblings.set(element, {
                    display: element.style.getPropertyValue('display'), priority: element.style.getPropertyPriority('display')
                });
                if (element.style.getPropertyValue('display') !== 'none') element.style.setProperty('display', 'none', 'important');
            }
        }
        static setCalculatorActive(active) {
            this.calculatorActive = active;
            if (!active) this.suspendPanelWork();
            if (!active) {
                this.closeCalculatorDropdowns();
                this.restoreCalculatorSizing();
            }
            if (!this.tabPanel || !this.tabButton) return;
            this.repairCalculatorPanel();
            // ⚠️ 游戏页签是 React 管理的"全渲染 + hidden 类"结构：
            //    手改游戏按钮的 class/aria-selected，React 只跟自己的上一次 vDOM 比，
            //    改动不会回写 → 永久残留 → 多个面板同时显示 / 该显示的空白。
            //    所以：aria-selected 只写自己的按钮；游戏按钮仅移除 Mui-selected 做视觉让位，
            //    不做任何"保存/恢复"——切回游戏页签时由 React 自己的点击处理回写状态。
            this.tabButton.setAttribute('aria-selected', String(active));
            this.tabButton.classList.toggle('Mui-selected', active);
            this.calculatorMount?.navigation.querySelectorAll('button').forEach(button => {
                if (button !== this.tabButton) button.classList.remove('Mui-selected');
            });
            if (active) {
                this.hideCalculatorSiblings();
                this.syncCalculatorViewport();
            } else {
                this.hiddenCalculatorSiblings?.forEach((saved, element) => {
                    if (saved.display) element.style.setProperty('display', saved.display, saved.priority);
                    else element.style.removeProperty('display');
                });
                this.hiddenCalculatorSiblings?.clear();
            }
            this.refreshPanelVisibility();
        }
        // 创建计算器面板
        static createCalculatorPanel() {
            const calculatorPanel = document.createElement('div');
            calculatorPanel.className = 'Toolkit_Calculator_Container mwi-calculator-layout';
            calculatorPanel.style.display = 'flex';
            calculatorPanel.style.alignItems = 'flex-start';
            calculatorPanel.style.width = '100%';
            // 左列：建筑、物品、物品清单
            const leftDiv = document.createElement('div');
            leftDiv.style.display = 'flex';
            leftDiv.style.flexDirection = 'column';
            leftDiv.style.width = '60%';
            leftDiv.style.padding = '0px 2px';
            leftDiv.appendChild(MWI_Calculator_Calculator.createHouseRoomSelectionComponent());
            leftDiv.appendChild(MWI_Calculator_LabyrinthLoadout.createButton());
            leftDiv.appendChild(MWI_Calculator_Calculator.createPresetSelectionComponent());
            leftDiv.appendChild(MWI_Calculator_Calculator.createItemSearchComponent());
            MWI_Calculator_Calculator.createItemDetailsMap(leftDiv, MWI_Calculator_Calculator.targetItemDetailsMap);
            // 预设应用容器：已应用的预设类建立在此（与原大类 details 同层级）
            MWI_Calculator_Calculator.presetDetailsHost = leftDiv;
            calculatorPanel.appendChild(leftDiv);
            MWI_Calculator_Calculator.targetItemDetailsMap.forEach((details, categoryHrid) => {
                const summary = details.querySelector('summary');
                const checkbox = document.createElement('input');
                checkbox.type = 'checkbox';
                checkbox.style.verticalAlign = 'middle';
                if (!MWI_Calculator_Calculator.targetItemCategoryMap.has(categoryHrid)) {
                    MWI_Calculator_Calculator.targetItemCategoryMap.set(categoryHrid, new TargetItemCategory(categoryHrid));
                }
                MWI_Calculator_Calculator.targetItemCategoryMap.get(categoryHrid).categoryDetailsElement = details;
                MWI_Calculator_Calculator.targetItemCategoryMap.get(categoryHrid).categorySummaryElement = summary;
                MWI_Calculator_Calculator.targetItemCategoryMap.get(categoryHrid).needCalcCheckbox = checkbox;
                checkbox.checked = MWI_Calculator_Calculator.targetItemCategoryMap.get(categoryHrid).needCalc;
                checkbox.addEventListener('change', () => {
                    MWI_Calculator_Calculator.targetItemCategoryMap.get(categoryHrid).needCalc = checkbox.checked;
                    MWI_Calculator_Calculator.saveAndScheduleRender();
                });
                summary.prepend(checkbox);
            });
            // 右列：制作/购买枚举、缺口、详情
            const rightDiv = document.createElement('div');
            rightDiv.style.display = 'flex';
            rightDiv.style.flexDirection = 'column';
            rightDiv.style.width = '40%';
            rightDiv.style.padding = '0px 2px';
            rightDiv.appendChild(MWI_Calculator_Calculator.createMaterialPlanningModeSelector());
            rightDiv.appendChild(MWI_Calculator_Calculator.createHouseAcquisitionModeSelector());
            rightDiv.appendChild(MWI_Calculator_Clipboard.createButtons());
            rightDiv.appendChild(this.createDowngradeSection('downgrade',
                MWI_Calculator_I18n.isChinese() ? '强化降级' : 'Enhancement downgrade'));
            rightDiv.appendChild(this.createDowngradeSection('inherit',
                MWI_Calculator_I18n.isChinese() ? '强化继承' : 'Enhancement inherit'));
            const shortageItemDetails = document.createElement('details');
            shortageItemDetails.style.background = '#902f10';
            shortageItemDetails.style.borderRadius = '4px';
            shortageItemDetails.style.padding = '2px';
            shortageItemDetails.open = true;
            const shortageSummary = document.createElement('summary');
            shortageSummary.textContent = MWI_Calculator_I18n.isChinese() ? '缺口' : 'Shortages';
            shortageSummary.style.background = '#af3914';
            shortageSummary.style.borderRadius = '4px';
            shortageSummary.style.fontSize = '14px';
            shortageSummary.style.padding = '2px 6px';
            shortageSummary.style.textAlign = 'left';
            shortageSummary.style.cursor = 'pointer';
            shortageItemDetails.appendChild(shortageSummary);
            MWI_Calculator_Calculator.createItemDetailsMap(shortageItemDetails, MWI_Calculator_Calculator.shortageItemDetailsMap);
            rightDiv.appendChild(shortageItemDetails);
            const requiredItemDetails = document.createElement('details');
            requiredItemDetails.style.background = '#0c385a';
            requiredItemDetails.style.borderRadius = '4px';
            requiredItemDetails.style.padding = '2px';
            const requiredSummary = document.createElement('summary');
            requiredSummary.textContent = MWI_Calculator_I18n.isChinese() ? '详情（余量/需求）' : 'Status(Remaining/Required)';
            requiredSummary.style.background = '#1770b3';
            requiredSummary.style.borderRadius = '4px';
            requiredSummary.style.fontSize = '14px';
            requiredSummary.style.padding = '2px 6px';
            requiredSummary.style.textAlign = 'left';
            requiredSummary.style.cursor = 'pointer';
            requiredItemDetails.appendChild(requiredSummary);
            MWI_Calculator_Calculator.createItemDetailsMap(requiredItemDetails, MWI_Calculator_Calculator.requiredItemDetailsMap);
            rightDiv.appendChild(requiredItemDetails);
            calculatorPanel.appendChild(rightDiv);
            return calculatorPanel;
        }
        // 创建物品分类区域
        static createItemDetailsMap(container, ItemDetailsMap) {
            const shortages = ItemDetailsMap === this.shortageItemDetailsMap;
            if (shortages) {
                this.shortageClocks.clear();
                container.addEventListener('toggle', () => {
                    if (container.open) MWI_Calculator_ShortageClock.refreshAll();
                });
            }
            MWI_Calculator_Calculator.itemCategoryList.forEach(categoryHrid => {
                const categoryName = MWI_Calculator_I18n.getName(categoryHrid, 'itemCategoryNames');
                const onClear = ItemDetailsMap === this.targetItemDetailsMap
                    ? () => this.removeTargetItemsByCategory(categoryHrid) : null;
                // MAX 仅出现在开箱虚拟物品所属的分类（如战利品）；按分类归属判断，不依赖清单加载时机
                const onMax = (onClear && categoryHrid === this.getChestOpenCategoryHrid())
                    ? () => this.fillTargetItemsMaxByCategory(categoryHrid) : null;
                const { details, summary } = MWI_Calculator_UI.createCategory(
                    categoryName, () => this.saveDetailsOpenState(), onClear, onMax
                );
                if (shortages && MWI_Calculator_ShortageClock.categories.has(categoryHrid)) {
                    this.shortageClocks.set(categoryHrid, new MWI_Calculator_ShortageClock(details, summary, categoryName));
                }
                container.appendChild(details);
                ItemDetailsMap.set(categoryHrid, details);
            });
        }
        // 创建添加物品区域
        static createAddItemSection() {
            const addItemSection = document.createElement('div');
            addItemSection.style.display = 'flex';
            addItemSection.style.flexDirection = 'column';
            addItemSection.style.width = '100%';
            // 建筑添加区域置于物品搜索区域上方
            const houseSection = document.createElement('div');
            houseSection.style.width = '100%';
            houseSection.appendChild(MWI_Calculator_Calculator.createHouseRoomSelectionComponent());
            addItemSection.appendChild(houseSection);
            addItemSection.appendChild(MWI_Calculator_LabyrinthLoadout.createButton());
            addItemSection.appendChild(MWI_Calculator_Calculator.createPresetSelectionComponent());
            // 物品搜索区域
            const itemSection = document.createElement('div');
            itemSection.style.width = '100%';
            const searchContainer = MWI_Calculator_Calculator.createItemSearchComponent();
            itemSection.appendChild(searchContainer);
            addItemSection.appendChild(itemSection);
            return addItemSection;
        }
        // 创建预设选择组件。
        // 保留原「选择预设」折叠/展开交互（无管理模式切换）：展开后列表顶部即
        // 「新增/退出」按钮；行点击 = 启用预设（已启用的行点击无效），行尾红色垃圾桶 = 删除预设。
        static createPresetSelectionComponent() {
            const section = document.createElement('div');
            section.style.background = MWI_Calculator_UITheme.surface;
            section.style.border = 'none';
            section.style.borderRadius = '4px';
            section.style.padding = '4px';
            section.style.margin = '2px';
            section.style.display = 'flex';
            section.style.flexDirection = 'column';
            const dropdown = document.createElement('div');
            dropdown.style.display = 'flex';
            dropdown.style.minWidth = '20px';
            dropdown.style.flex = '1';
            dropdown.style.position = 'relative';
            const selected = document.createElement('div');
            selected.style.background = MWI_Calculator_UITheme.heading;
            selected.style.color = MWI_Calculator_UITheme.onAction;
            selected.style.borderRadius = '4px';
            selected.style.paddingLeft = '4px';
            selected.style.margin = '2px';
            selected.style.minWidth = '40px';
            selected.style.flex = '1';
            selected.style.cursor = 'pointer';
            selected.style.display = 'flex';
            selected.style.alignItems = 'center';
            selected.style.whiteSpace = 'nowrap';
            selected.textContent = MWI_Calculator_I18n.isChinese() ? '选择预设' : 'Select preset';
            const list = document.createElement('div');
            list.style.background = MWI_Calculator_UITheme.surface;
            list.style.borderRadius = '4px';
            list.style.padding = '4px';
            list.style.margin = '2px';
            list.style.width = '100%';
            list.style.maxHeight = '335px';
            list.style.overflowY = 'auto';
            list.style.zIndex = '1000';
            list.style.display = 'none';
            list.style.position = 'absolute';
            list.style.left = '0px';
            list.style.top = '32px';
            // 列表顶部按钮区：新增（打开编辑弹窗新建）
            const buttonRow = document.createElement('div');
            buttonRow.style.display = 'flex';
            buttonRow.style.marginBottom = '2px';
            const newPresetButton = document.createElement('button');
            newPresetButton.type = 'button';
            newPresetButton.textContent = MWI_Calculator_I18n.isChinese() ? '新增' : 'New';
            newPresetButton.style.cssText = 'flex:1;color:#fff;border:none;border-radius:4px;padding:4px;margin:2px;cursor:pointer';
            newPresetButton.style.background = '#4CAF50';
            newPresetButton.addEventListener('click', (event) => {
                event.stopPropagation();
                MWI_Calculator_Calculator.closeCalculatorDropdowns();
                MWI_Calculator_Calculator.showPresetEditorDialog();
            });
            buttonRow.appendChild(newPresetButton);
            // 预设行列表
            const presetOptions = document.createElement('div');
            MWI_Calculator_Calculator.presetOptionsContainer = presetOptions;
            MWI_Calculator_Calculator.refreshPresetOptions();
            list.appendChild(buttonRow);
            list.appendChild(presetOptions);
            selected.addEventListener('click', (event) => {
                event.stopPropagation();
                MWI_Calculator_Calculator.toggleCalculatorDropdown(list);
            });
            MWI_Calculator_Calculator.registerCalculatorDropdown(dropdown, list);
            dropdown.appendChild(selected);
            dropdown.appendChild(list);
            section.appendChild(dropdown);
            return section;
        }
        // ── 预设（Presets）────────────────────────────────────────
        // 预设只记录手动取消的物品。旧预设没有 enabled 字段，默认全部启用。
        static copyPresetItem({ itemHrid, count, enabled }) {
            return enabled === false ? { itemHrid, count, enabled: false } : { itemHrid, count };
        }
        // 预设存储键：与 TargetItems 同前缀、按角色 ID 区分
        static getPresetsStorageKey() {
            const key = this.getStorageKey();
            return key ? key.replace('TargetItems', 'Presets') : null;
        }
        // 预警比例规范化：0~1 的小数，非法/缺失按 0 处理
        static normalizeAlertRatio(value) {
            const num = Number(value);
            if (!Number.isFinite(num) || num <= 0) return 0;
            return Math.min(num, 1);
        }
        // 仅编辑框接受百分数和小数两种写法。预设、存储和剪切板始终使用 0~1 的比例。
        static parseAlertRatioInput(text) {
            const value = Number(text.replace(/%$/, ''));
            return this.normalizeAlertRatio(value >= 1 || text.endsWith('%') ? value / 100 : value);
        }
        static percentValue(ratio) {
            return Number((ratio * 100).toPrecision(12));
        }
        // 从 GM 存储读取预设；无角色 ID 时清空内存预设
        static loadPresets() {
            this.presetMap ||= new Map();
            this.presetMap.clear();
            const key = this.getPresetsStorageKey();
            if (!key) return false;
            try {
                const saved = GM_getValue(key, null);
                const loaded = saved == null ? [] : JSON.parse(saved);
                if (!Array.isArray(loaded)) return false;
                for (const preset of loaded) {
                    if (!preset || typeof preset.name !== 'string' || !preset.name) continue;
                    if (!Array.isArray(preset.items)) continue;
                    const items = [];
                    for (const item of preset.items) {
                        if (!item || typeof item.itemHrid !== 'string' || !Number.isFinite(item.count)) continue;
                        items.push(this.copyPresetItem(item));
                    }
                    this.presetMap.set(preset.name, { items, alertRatio: this.normalizeAlertRatio(preset.alertRatio) });
                }
                // 旧模板只在首次使用时写入。带 seedId 的新模板按角色补一次，
                // 等当前服务器具备所需物品后再添加，保留同名预设及后续删除操作。
                const seedKey = key + '_BuiltinPresetIds';
                const installed = new Set(GM_getValue(seedKey, []));
                const previousSize = installed.size;
                const itemMap = MWI_Calculator.initClientData?.itemDetailMap;
                for (const preset of this.BUILTIN_PRESETS || []) {
                    if (preset.seedId) {
                        if (installed.has(preset.seedId) || !preset.items.every(item => itemMap?.[item.itemHrid])) continue;
                        installed.add(preset.seedId);
                    } else if (saved != null) continue;
                    if (this.presetMap.has(preset.name)) continue;
                    const items = preset.items.map(item => ({ ...item }));
                    this.presetMap.set(preset.name, { items, alertRatio: this.normalizeAlertRatio(preset.alertRatio) });
                }
                if (saved == null || installed.size !== previousSize) {
                    if (!this.savePresets()) return false;
                    if (installed.size !== previousSize) GM_setValue(seedKey, [...installed]);
                }
                return true;
            }
            catch (error) {
                console.error('[MWI_Calculator] 预设加载失败', error);
                return false;
            }
        }
        // 预设写入 GM 存储；无角色 ID 时仅保留内存数据并提示
        static savePresets() {
            const key = this.getPresetsStorageKey();
            if (!key) {
                console.warn('[MWI_Calculator] 角色数据未就绪，预设暂存于内存，请稍后重新保存');
                return false;
            }
            try {
                const data = [...this.presetMap.entries()].map(([name, preset]) => ({ name, items: preset.items, alertRatio: this.normalizeAlertRatio(preset.alertRatio) }));
                GM_setValue(key, JSON.stringify(data));
                return true;
            }
            catch (error) {
                console.error('[MWI_Calculator] 预设保存失败', error);
                return false;
            }
        }
        // 重建常驻预设列表：行点击 = 启用预设（已启用的行点击无效，取消启用走
        // 已应用预设区域的「−」按钮）；行尾垃圾桶 = 删除预设。
        // BUILTIN_PRESETS 中同名条目视为内置预设，固定垫底显示。
        static refreshPresetOptions() {
            const container = this.presetOptionsContainer;
            if (!container) return;
            const zh = MWI_Calculator_I18n.isChinese();
            const builtinPresets = this.BUILTIN_PRESETS || [];
            const builtinNames = new Set(builtinPresets.map(preset => preset?.name).filter(Boolean));
            container.innerHTML = '';
            // 用户预设在上（按存储顺序），内置预设固定垫底（按模板顺序）
            const userNames = [];
            const builtinOrder = [];
            for (const name of this.presetMap.keys()) {
                if (builtinNames.has(name)) builtinOrder.push(name);
                else userNames.push(name);
            }
            builtinOrder.sort((a, b) =>
                builtinPresets.findIndex(preset => preset?.name === a)
                - builtinPresets.findIndex(preset => preset?.name === b));
            const renderEntry = (name, isBuiltin) => {
                const option = document.createElement('div');
                option.style.borderBottom = '1px solid #98a7e9';
                option.style.borderRadius = '4px';
                option.style.padding = '4px';
                option.style.alignItems = 'center';
                option.style.display = 'flex';
                const applied = this.presetAppliedMap.has(name);
                const nameLabel = document.createElement('span');
                nameLabel.textContent = isBuiltin ? `${name}（内置）` : name;
                nameLabel.title = isBuiltin ? (zh ? '内置预设' : 'Built-in preset') : '';
                nameLabel.style.cssText = 'flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis';
                if (applied) {
                    // 已启用：绿色标记，点击无效
                    nameLabel.style.color = '#4CAF50';
                    nameLabel.title = (nameLabel.title ? `${nameLabel.title}；` : '') + (zh ? '已启用' : 'Applied');
                }
                else {
                    nameLabel.style.cursor = 'pointer';
                }
                nameLabel.addEventListener('click', (event) => {
                    event.stopPropagation();
                    MWI_Calculator_Calculator.applyPreset(name);
                });
                // 齿轮：直接打开该预设的编辑弹窗；垃圾桶：删除预设
                const editButton = document.createElement('button');
                editButton.type = 'button';
                editButton.textContent = '⚙';
                editButton.title = zh ? '编辑该预设（物品与预警比例）' : 'Edit preset';
                editButton.style.cssText = 'flex:0 0 auto;margin-left:4px;border:none;border-radius:4px;background:#6B7280;cursor:pointer;font-size:12px;line-height:1;padding:2px 3px;color:#fff';
                editButton.addEventListener('click', (event) => {
                    event.stopPropagation();
                    MWI_Calculator_Calculator.showPresetEditorDialog(name);
                });
                const deleteButton = document.createElement('button');
                deleteButton.type = 'button';
                deleteButton.title = zh ? '删除预设' : 'Delete preset';
                deleteButton.style.cssText = 'flex:0 0 auto;margin-left:4px;border:none;border-radius:4px;padding:2px;cursor:pointer;background:#eb3f3f;line-height:0';
                deleteButton.appendChild(MWI_Calculator_Utils.createIconSvg(MWI_Calculator_Utils.getIconHrefByMiscHrid('remove')));
                deleteButton.addEventListener('click', (event) => {
                    event.stopPropagation();
                    if (!confirm(zh ? `确定删除预设「${name}」？` : `Delete preset "${name}"?`)) return;
                    // 若该预设已应用，先移除其同层级类（会恢复此前被自动取消勾选的物品）
                    this.removeAppliedPreset(name);
                    this.presetMap.delete(name);
                    this.savePresets();
                    this.refreshPresetOptions();
                });
                option.addEventListener('mouseenter', () => { option.style.background = '#4a4c6a'; });
                option.addEventListener('mouseleave', () => { option.style.background = 'transparent'; });
                option.append(nameLabel, editButton, deleteButton);
                container.appendChild(option);
            };
            for (const name of [...userNames, ...builtinOrder]) renderEntry(name, builtinNames.has(name));
        }
        // 点击预设行：在原大类（食物/茶/咖啡等）同层级建立以预设命名的 details 类，
        // 展示预设内全部物品与数量；与原大类重合的物品自动取消勾选（不再参与计算）。
        // 再次点击已启用的预设 = 取消生效（行名恢复白色；也可用已应用区域的「−」按钮）。
        static applyPreset(name) {
            if (this.presetAppliedMap.has(name)) {
                this.removeAppliedPreset(name);
                return;
            }
            const source = this.presetMap.get(name);
            if (!source || !Array.isArray(source.items) || source.items.length === 0) return;
            // 行内修改只作用于已应用的副本，保存后才覆盖原预设。
            this.applyPresetItems(name, source.items.map(this.copyPresetItem));
        }
        // 以给定物品列表建立应用视图（正常应用与刷新后恢复共用）
        static applyPresetItems(name, items, manualFull = false, minimumOnly = false) {
            if (this.presetAppliedMap.has(name)) return;
            if (!Array.isArray(items)) return;
            const host = this.presetDetailsHost;
            if (!host) return;
            const checkedItems = [];
            for (const item of items) {
                const target = this.targetItemsMap.get(item.itemHrid);
                if (target && target.needCalc) {
                    target.needCalc = false;
                    target.updateDisplayElement();
                    checkedItems.push(item.itemHrid);
                }
            }
            const zh = MWI_Calculator_I18n.isChinese();
            const { details, summary } = MWI_Calculator_UI.createCategory(name, null, null);
            // 标题只放名称、比例和模式。编辑按钮在内容区首行，随预设展开和收起。
            const heading = document.createElement('span');
            heading.style.cssText = 'display:inline-flex;align-items:center;vertical-align:top;max-width:calc(100% - 1.2em)';
            const nameLabel = document.createElement('span');
            nameLabel.textContent = nameLabel.title = name;
            nameLabel.style.cssText = 'min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap';
            const editActions = document.createElement('div');
            editActions.style.cssText = 'display:flex;justify-content:flex-start;align-items:center;gap:4px;margin:0 2px;line-height:normal';
            const saveButton = document.createElement('button');
            saveButton.type = 'button';
            saveButton.textContent = zh ? '保存' : 'Save';
            saveButton.title = zh ? '将当前物品、勾选和需求数量保存回预设' : 'Save items, selections and target counts to this preset';
            saveButton.style.cssText = 'margin:2px 0;color:#fff;border:none;border-radius:4px;padding:1px 7px;cursor:pointer;background:#2e7d32;display:none';
            const cancelButton = saveButton.cloneNode(false);
            cancelButton.textContent = zh ? '取消' : 'Cancel';
            cancelButton.title = zh ? '撤销本预设所有未保存的修改，恢复上次保存的物品、勾选和需求数量' : 'Discard all unsaved changes to this preset';
            cancelButton.style.background = '#6B7280';
            editActions.append(saveButton, cancelButton);
            // 预警状态和模式选择器。使用原生下拉框，避免选项被折叠栏和滚动容器裁切。
            const alertRatio = this.normalizeAlertRatio(this.presetMap.get(name)?.alertRatio);
            Object.assign(summary.style, MWI_Calculator_UIStyles.summaryWithAction);
            const modeWidth = zh ? 34 : 58;
            summary.style.paddingRight = (modeWidth + 30) + 'px';
            Object.assign(summary.style, { whiteSpace: 'nowrap', lineHeight: '24px', boxSizing: 'border-box' });
            const statusSpan = document.createElement('span');
            statusSpan.style.cssText = 'flex:none;margin-left:4px;font-weight:bold;white-space:nowrap';
            heading.append(nameLabel, statusSpan);
            summary.replaceChildren(heading);
            details.appendChild(editActions);
            const modeSelect = document.createElement('select');
            modeSelect.className = 'mwi-preset-mode';
            modeSelect.setAttribute('aria-label', zh ? '预设模式' : 'Preset mode');
            modeSelect.style.cssText = 'color:#fff;border:none;border-radius:4px;cursor:pointer;background:#1976D2;-webkit-appearance:none;appearance:none';
            Object.assign(modeSelect.style, MWI_Calculator_UIStyles.cornerAction, {
                top: '14px', width: modeWidth + 'px', padding: '0', gap: '0', lineHeight: '20px', textAlign: 'center', textAlignLast: 'center',
            });
            const modes = zh ? [
                ['monitor', '监测', '低于监测比例强制展开并添加缺口'],
                ['fill', '补满', '按当前需求添加补满所需缺口'],
                ['minimum', '最低', '按最低比例添加补满所需缺口'],
            ] : [
                ['monitor', 'Monitor', 'Expand and add shortages when stock falls below the alert ratio'],
                ['fill', 'Fill', 'Add shortages up to the current targets'],
                ['minimum', 'Min', 'Add shortages up to the minimum stock level'],
            ];
            const customPicker = CSS.supports('appearance', 'base-select') && CSS.supports('selector(select::picker(select))');
            for (const [value, label, description] of modes) {
                const option = document.createElement('option');
                option.value = value;
                option.textContent = label;
                option.dataset.tip = label + (zh ? '：' : ': ') + description;
                option.setAttribute('aria-description', description);
                // 自定义选项不继承按钮的原生 title，以免重复弹出提示。
                option.title = customPicker ? '' : option.dataset.tip;
                if (customPicker) option.addEventListener('mouseenter', () => {
                    const rect = option.getBoundingClientRect();
                    const right = document.documentElement.clientWidth - rect.right;
                    option.classList.toggle('tip-left', rect.left > right);
                    option.style.setProperty('--tip-width', (Math.max(rect.left, right) - 16) + 'px');
                    const y = rect.top < 64 ? 0 : rect.bottom > window.innerHeight - 64 ? 100 : 50;
                    option.style.setProperty('--tip-y', y + '%');
                });
                modeSelect.appendChild(option);
            }
            modeSelect.value = manualFull ? 'fill' : minimumOnly ? 'minimum' : 'monitor';
            modeSelect.title = modeSelect.selectedOptions[0].dataset.tip;
            summary.appendChild(modeSelect);
            // 模式左侧的「−」取消启用该预设。
            const unapplyButton = document.createElement('button');
            unapplyButton.type = 'button';
            unapplyButton.textContent = '−';
            unapplyButton.title = zh ? '取消启用该预设：移除预设类并恢复被自动取消勾选的物品' : 'Unapply preset';
            unapplyButton.style.cssText = 'color:#fff;border:none;border-radius:4px;cursor:pointer;background:#6B7280';
            Object.assign(unapplyButton.style, MWI_Calculator_UIStyles.cornerAction);
            unapplyButton.style.top = modeSelect.style.top;
            unapplyButton.style.right = (modeWidth + 6) + 'px';
            unapplyButton.addEventListener('click', event => {
                event.preventDefault();
                event.stopPropagation();
                this.removeAppliedPreset(applied.name);
            });
            summary.appendChild(unapplyButton);
            // 物品行与原大类目标行同布局，需求数量自动填入预设值，可修改
            const applied = { name, nameLabel, details, checkedItems, rows: [], saveButton, cancelButton, alertRatio, statusSpan,
                manualFull: manualFull === true, minimumOnly: !manualFull && minimumOnly === true };
            for (const item of items) {
                const row = this.createPresetItemDisplayElement(item, applied);
                applied.rows.push(row);
                details.appendChild(row.container);
            }
            modeSelect.addEventListener('click', event => event.stopPropagation());
            modeSelect.addEventListener('change', event => {
                event.stopPropagation();
                modeSelect.title = modeSelect.selectedOptions[0].dataset.tip;
                applied.manualFull = modeSelect.value === 'fill';
                applied.minimumOnly = modeSelect.value === 'minimum';
                applied.wasCritical = undefined;
                if (applied.manualFull || applied.minimumOnly || !applied.alertRatio) details.open = true;
                this.updateAppliedPresetRows();
                this.saveAppliedPresets();
                this.scheduleRender();
            });
            saveButton.addEventListener('click', event => {
                event.preventDefault();
                event.stopPropagation();
                const previousPreset = this.presetMap.get(applied.name);
                if (!previousPreset || !applied.dirty) return;
                this.presetMap.set(applied.name, {
                    items: applied.rows.map(row => this.copyPresetItem(row.item)),
                    alertRatio: previousPreset.alertRatio,
                });
                if (!this.savePresets()) {
                    this.presetMap.set(applied.name, previousPreset);
                    alert(zh ? '预设保存失败，已保留本次修改，请重试。' : 'Could not save the preset. Your edits are still available. Please retry.');
                    return;
                }
                this.updatePresetEditButtons(applied);
                this.refreshPresetOptions();
                this.saveAppliedPresets();
            });
            cancelButton.addEventListener('click', event => {
                event.preventDefault();
                event.stopPropagation();
                const saved = this.presetMap.get(applied.name);
                if (!saved || !applied.dirty) return;
                this.syncAppliedPreset(applied.name, saved.items, saved.alertRatio, { discardEdits: true });
            });
            host.appendChild(details);
            this.presetAppliedMap.set(name, applied);
            // 刷新后恢复草稿时也允许保存或取消。
            this.updatePresetEditButtons(applied);
            this.updateAppliedPresetRows();
            // 预设物品并入缺口计算，无论是否与原清单重合都需要重算
            this.saveAndScheduleRender();
            this.saveAppliedPresets();
            // 同步预设列表的启用标记（未启用白色 → 已启用绿色）
            this.refreshPresetOptions();
        }
        static updatePresetEditButtons(applied) {
            const saved = this.presetMap.get(applied.name)?.items || [];
            applied.dirty = saved.length !== applied.rows.length || applied.rows.some(({ item }, i) =>
                item.itemHrid !== saved[i].itemHrid || item.count !== saved[i].count
                || (item.enabled !== false) !== (saved[i].enabled !== false));
            const display = applied.dirty ? '' : 'none';
            applied.saveButton.style.display = display;
            applied.cancelButton.style.display = display;
        }
        static onPresetRowChange(applied) {
            this.updatePresetEditButtons(applied);
            this.updateAppliedPresetRows();
            this.saveAppliedPresets();
            this.scheduleRender();
        }
        // 取消已应用的预设：移除同层级类，恢复此前被自动取消勾选的物品
        static removeAppliedPreset(name) {
            const applied = this.presetAppliedMap.get(name);
            if (!applied) return;
            for (const itemHrid of applied.checkedItems) {
                const target = this.targetItemsMap.get(itemHrid);
                if (target && !target.needCalc) {
                    target.needCalc = true;
                    target.updateDisplayElement();
                }
            }
            applied.details.remove();
            this.presetAppliedMap.delete(name);
            this.saveAndScheduleRender();
            this.saveAppliedPresets();
            // 同步预设列表的启用标记（已启用绿色 → 恢复白色）
            this.refreshPresetOptions();
        }
        // 编辑窗保存或行内取消后，同步已启用的预设。
        // 与目标清单的 needCalc 转移同 applyPresetItems/removeAppliedPreset 规则：
        // 新增物品占位取消目标勾选（记录于 checkedItems），移除物品恢复目标勾选。
        // 保持当前模式。取消时完整恢复上次保存的勾选和数量，包含旧预设的零需求行。
        static syncAppliedPreset(presetName, items, alertRatio, { discardEdits = false } = {}) {
            const applied = this.presetAppliedMap.get(presetName);
            if (!applied) return;
            const normalizedItems = (Array.isArray(items) ? items : [])
                .filter(item => item && typeof item.itemHrid === 'string' && Number.isFinite(item.count) && (discardEdits || item.count > 0))
                .map(this.copyPresetItem);
            applied.alertRatio = this.normalizeAlertRatio(alertRatio);
            // 按模板顺序复用已有行，重复物品逐行匹配。
            const existingByHrid = new Map();
            for (const row of applied.rows) {
                const id = row.item.itemHrid;
                if (!existingByHrid.has(id)) existingByHrid.set(id, []);
                existingByHrid.get(id).push(row);
            }
            applied.rows = normalizedItems.map(item => {
                const existing = existingByHrid.get(item.itemHrid)?.shift();
                if (existing) {
                    existing.item.count = item.count;
                    existing.countInput.value = String(item.count);
                    if (discardEdits || !applied.dirty) {
                        existing.item.enabled = item.enabled !== false;
                        existing.checkbox.checked = existing.item.enabled;
                    }
                    return existing;
                }
                const target = this.targetItemsMap.get(item.itemHrid);
                if (target && target.needCalc) {
                    target.needCalc = false;
                    target.updateDisplayElement();
                    if (!applied.checkedItems.includes(item.itemHrid)) applied.checkedItems.push(item.itemHrid);
                }
                return this.createPresetItemDisplayElement(item, applied);
            });
            // 只有该物品的最后一行被移除，才恢复原清单的勾选。
            const retained = new Set(normalizedItems.map(item => item.itemHrid));
            for (const [id, unused] of existingByHrid) {
                for (const row of unused) row.container.remove();
                if (retained.has(id)) continue;
                const index = applied.checkedItems.indexOf(id);
                if (index === -1) continue;
                applied.checkedItems.splice(index, 1);
                const target = this.targetItemsMap.get(id);
                if (target && !target.needCalc) {
                    target.needCalc = true;
                    target.updateDisplayElement();
                }
            }
            for (const row of applied.rows) applied.details.appendChild(row.container);
            this.updatePresetEditButtons(applied);
            this.updateAppliedPresetRows();
            this.saveAppliedPresets();
            this.saveAndScheduleRender();
        }
        // 已应用预设的存储键：与 TargetItems 同前缀、按角色 ID 区分
        static getAppliedPresetsStorageKey() {
            const key = this.getStorageKey();
            return key ? key.replace('TargetItems', 'AppliedPresets') : null;
        }
        // enabled 是手动选择，checked 兼容旧版的实际参与状态，最低临时目标不入库。
        static serializeAppliedPresets() {
            return [...this.presetAppliedMap].map(([name, applied]) => ({
                name, manualFull: applied.manualFull === true, minimumOnly: applied.minimumOnly === true,
                checkedItems: [...(applied.checkedItems || [])], open: applied.details.open,
                items: applied.rows.map(row => ({ ...this.copyPresetItem(row.item), checked: row.active })),
            }));
        }
        static saveAppliedPresets() {
            const key = this.getAppliedPresetsStorageKey();
            if (!key) return false;
            try {
                GM_setValue(key, JSON.stringify(this.serializeAppliedPresets()));
                return true;
            }
            catch (error) {
                console.error('[MWI_Calculator] 已应用预设保存失败', error);
                return false;
            }
        }
        // 刷新/重开页面后恢复上次的预设应用状态（含行内改过的数量）
        static loadAppliedPresets() {
            const key = this.getAppliedPresetsStorageKey();
            if (!key) return false;
            try {
                const loaded = JSON.parse(GM_getValue(key, '[]'));
                if (!Array.isArray(loaded)) return false;
                for (const entry of loaded) {
                    if (!entry || typeof entry.name !== 'string' || !entry.name) continue;
                    if (!Array.isArray(entry.items)) continue;
                    if (this.presetAppliedMap.has(entry.name)) continue;
                    // 预设本体已被删除时不再恢复其应用状态
                    if (!this.presetMap.has(entry.name)) continue;
                    const items = [];
                    for (const item of entry.items) {
                        if (!item || typeof item.itemHrid !== 'string' || !Number.isFinite(item.count)) continue;
                        // 旧版监测和最低的 checked 由库存自动决定，只有补满允许手动取消。
                        const enabled = item.enabled !== false && !(entry.manualFull === true && item.checked === false);
                        items.push({ itemHrid: item.itemHrid, count: item.count, enabled });
                    }
                    // 删光物品但尚未保存时，保留标题栏，刷新后仍可取消。
                    if (items.length > 0 || (entry.items.length === 0 && this.presetMap.get(entry.name).items.length > 0)) {
                        this.applyPresetItems(entry.name, items, entry.manualFull === true, entry.minimumOnly === true);
                        const applied = this.presetAppliedMap.get(entry.name);
                        if (applied && Array.isArray(entry.checkedItems)) applied.checkedItems = [...new Set(entry.checkedItems.filter(hrid => this.targetItemsMap.has(hrid)))];
                        if (applied && !applied.wasCritical && typeof entry.open === 'boolean') applied.details.open = entry.open;
                    }
                }
                // applyPresetItems 会即时保存；补存还原后的占位记录与展开状态，避免下次刷新丢失。
                if (loaded.length > 0 && !this.saveAppliedPresets()) return false;
                return true;
            }
            catch (error) {
                console.error('[MWI_Calculator] 已应用预设恢复失败', error);
                return false;
            }
        }
        // 预设行与普通目标行使用相同的拥有数和强化明细。
        static formatPresetOwnedText(itemHrid, owned = MWI_Calculator_ItemsMap.getTotalOwnedCount(itemHrid)) {
            const detail = MWI_Calculator_ItemsMap.getEnhancedOwnedDetail(itemHrid);
            return detail ? `${owned}(${detail})` : String(owned);
        }
        // 行内始终编辑完整需求。最低目标按库存和比例另算，不改动输入框。
        static createPresetItemDisplayElement(presetItem, applied) {
            const row = { item: presetItem };
            const displayItem = {
                itemHrid: presetItem.itemHrid,
                count: presetItem.count,
                iconHref: MWI_Calculator_Utils.getIconHrefByItemHrid(presetItem.itemHrid),
                displayName: MWI_Calculator_I18n.getItemName(presetItem.itemHrid),
            };
            const { container, itemContainer, leftDiv, rightDiv } = this.createBaseItemDisplayItem(displayItem);
            const needCalcCheckbox = document.createElement('input');
            needCalcCheckbox.type = 'checkbox';
            needCalcCheckbox.checked = presetItem.enabled !== false;
            needCalcCheckbox.title = MWI_Calculator_I18n.isChinese() ? '勾选后按当前模式参与监测和缺口计算' : 'Include this item in monitoring and shortage calculations';
            needCalcCheckbox.addEventListener('change', () => {
                presetItem.enabled = needCalcCheckbox.checked;
                this.onPresetRowChange(applied);
            });
            container.prepend(needCalcCheckbox);
            // 拥有数量
            const ownedSpan = document.createElement('span');
            ownedSpan.style.padding = '4px 1px';
            ownedSpan.style.marginLeft = '4px';
            ownedSpan.className = 'mwi-preset-owned';
            const ownedText = document.createTextNode('');
            const minimumSpan = document.createElement('span');
            ownedSpan.append(ownedText, minimumSpan);
            // 斜杠分隔符
            const slash = document.createElement('span');
            slash.textContent = '/';
            slash.style.padding = '4px 1px';
            // 需求数量输入框：自动填入预设值，可修改；保存后覆盖预设
            const targetInput = document.createElement('input');
            targetInput.type = 'text';
            targetInput.value = String(presetItem.count);
            targetInput.placeholder = '需求';
            targetInput.title = MWI_Calculator_I18n.isChinese() ? '编辑需求数量，点击保存后覆盖预设' : 'Edit the target count. Click Save to update the preset.';
            targetInput.style.background = '#dde2f8';
            targetInput.style.color = '#000000';
            targetInput.style.border = 'none';
            targetInput.style.borderRadius = '4px';
            targetInput.style.padding = '4px';
            targetInput.style.margin = '2px';
            Object.assign(targetInput.style, MWI_Calculator_UIStyles.quantityInput);
            // 仅允许数字
            targetInput.addEventListener('input', function () {
                this.value = this.value.replace(/(?!^)-|[^\d-]/g, '');
            });
            // 输入框获得焦点时全选内容
            targetInput.addEventListener('focus', () => {
                setTimeout(() => { targetInput.select(); }, 0);
            });
            // 修改后更新行状态，显示保存按钮，并重算缺口
            targetInput.addEventListener('change', () => {
                const value = Math.max(1, parseInt(targetInput.value, 10) || 1);
                targetInput.value = String(value);
                if (value === presetItem.count) return;
                presetItem.count = value;
                this.onPresetRowChange(applied);
            });
            targetInput.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') targetInput.blur();
            });
            rightDiv.appendChild(ownedSpan);
            rightDiv.appendChild(slash);
            rightDiv.appendChild(targetInput);
            // 齿轮打开预设编辑窗。移除行也要点击保存才同步回预设。
            const editPresetButton = document.createElement('button');
            editPresetButton.type = 'button';
            editPresetButton.textContent = '⚙';
            editPresetButton.title = MWI_Calculator_I18n.isChinese() ? '编辑该预设（物品与预警比例）' : 'Edit preset';
            editPresetButton.style.cssText = 'flex:0 0 auto;margin-left:2px;border:none;background:transparent;cursor:pointer;font-size:14px;line-height:1;padding:0 2px';
            editPresetButton.addEventListener('click', (event) => {
                event.stopPropagation();
                MWI_Calculator_Calculator.showPresetEditorDialog(applied.name);
            });
            const removeRowButton = document.createElement('button');
            removeRowButton.type = 'button';
            removeRowButton.title = MWI_Calculator_I18n.isChinese() ? '从已应用预设中移除该物品（点保存后同步回预设）' : 'Remove item (save to sync)';
            removeRowButton.style.cssText = 'flex:0 0 auto;margin-left:2px;border:none;border-radius:4px;padding:2px;cursor:pointer;background:#eb3f3f;line-height:0';
            removeRowButton.appendChild(MWI_Calculator_Utils.createIconSvg(MWI_Calculator_Utils.getIconHrefByMiscHrid('remove')));
            removeRowButton.addEventListener('click', (event) => {
                event.stopPropagation();
                container.remove();
                applied.rows = applied.rows.filter(entry => entry !== row);
                this.onPresetRowChange(applied);
            });
            rightDiv.append(editPresetButton, removeRowButton);
            leftDiv.remove();
            // 与目标行使用相同的自适应布局。
            MWI_Calculator_UI.attachTargetLayout(container, itemContainer, rightDiv, ownedSpan, targetInput, document.createElement('button'));
            return Object.assign(row, { container, ownedSpan, ownedText, minimumSpan, checkbox: needCalcCheckbox, countInput: targetInput });
        }
        // 严格超过预警线的最小整数，避免 100 × 0.29 得到 28.999999999999996。
        static minimumPresetCount(count, alertRatio) {
            const threshold = count * alertRatio;
            return Math.floor(threshold + Number.EPSILON * threshold) + 1;
        }
        // 勾选表示愿意参与的物品，active 表示当前模式和库存下实际计入的物品。
        static updateAppliedPresetRows() {
            this.presetAppliedMap?.forEach(applied => {
                const { manualFull, minimumOnly, alertRatio, statusSpan } = applied;
                const zh = MWI_Calculator_I18n.isChinese();
                const rows = applied.rows || [];
                const alertActive = alertRatio > 0;
                let minRatio = Number.POSITIVE_INFINITY;
                for (const row of rows) {
                    const { itemHrid, count, enabled } = row.item;
                    const owned = MWI_Calculator_ItemsMap.getTotalOwnedCount(itemHrid);
                    const ratio = count > 0 ? owned / count : Number.POSITIVE_INFINITY;
                    if (enabled !== false) minRatio = Math.min(minRatio, ratio);
                    const belowAlert = enabled !== false && alertActive && ratio < alertRatio;
                    row.minimumCount = minimumOnly && belowAlert ? this.minimumPresetCount(count, alertRatio) : null;
                    row.ownedText.data = this.formatPresetOwnedText(itemHrid, owned);
                    row.minimumSpan.textContent = row.minimumCount == null ? '' : ` → ${row.minimumCount}`;
                    row.ownedSpan.title = row.minimumCount == null ? '' : (zh
                        ? `现有 ${owned}，最低目标 ${row.minimumCount}，需求 ${count}`
                        : `Owned ${owned}, minimum target ${row.minimumCount}, full target ${count}`);
                    row.ownedSpan.style.color = !manualFull && belowAlert ? '#e0533d' : '';
                    const target = row.minimumCount ?? count;
                    const state = enabled === false ? 'inactive' : owned >= target ? 'completed' : 'pending';
                    MWI_Calculator_UI.renderTargetState(row.container, state);
                }
                const critical = alertActive && minRatio < alertRatio;
                // 监测触发时整组补足，比例为 0 时沿用全组计入。最低只补低于线的物品。
                for (const row of rows) {
                    row.active = row.item.enabled !== false && (minimumOnly
                        ? row.minimumCount != null
                        : manualFull || !alertActive || critical);
                }
                if (statusSpan) {
                    statusSpan.style.display = manualFull || (!minimumOnly && !alertActive) ? 'none' : '';
                    statusSpan.style.color = critical ? '#e0533d' : '#4CAF50';
                    const threshold = this.percentValue(alertRatio);
                    if (minimumOnly) {
                        statusSpan.textContent = (zh ? '最低' : 'Min ') + threshold + '%';
                        statusSpan.title = zh ? '仅将低于预警线的物品补至预警线以上' : 'Only restock items below their threshold';
                    } else if (!manualFull && alertActive) {
                        const op = critical ? '<' : (minRatio > alertRatio ? '>' : '=');
                        statusSpan.title = zh ? '当前最低现有比例与预警比例的比较' : 'Lowest stock ratio compared with the alert ratio';
                        // 通常显示整数百分比，临近预警线时保留小数，避免出现 15%<15%。
                        const current = this.percentValue(minRatio);
                        let shown = Math.round(current);
                        if (Math.sign(shown - threshold) !== Math.sign(current - threshold)) {
                            shown = Number(current.toFixed(3));
                            if (shown === threshold) shown = current;
                        }
                        statusSpan.textContent = Number.isFinite(minRatio)
                            ? `${shown}%${op}${threshold}%` : `--%/${threshold}%`;
                        // 预警时强制展开。安全时仅在初次评估或预警解除时折叠，编辑中保留展开。
                        if (critical || (!applied.dirty && applied.wasCritical !== critical)) {
                            applied.details.open = critical;
                        }
                        applied.wasCritical = critical;
                    }
                    const compact = statusSpan.textContent.length >= 8;
                    statusSpan.style.fontSize = compact ? '12px' : '';
                    statusSpan.style.letterSpacing = compact ? '-0.6px' : '';
                }
            });
        }
        // 指针由不移动的列表捕获。拖动时只预览行位置，松手才更新编辑副本。
        static bindPresetItemSorting(list, items) {
            let drag = null;
            const indexOf = row => Array.prototype.indexOf.call(list.children, row);
            const place = (row, from, to) => {
                if (from === to) return;
                const target = list.children[to];
                list.insertBefore(row, from < to ? target.nextSibling : target);
            };
            const commit = (from, to) => {
                if (from !== to) items.splice(to, 0, items.splice(from, 1)[0]);
            };
            const preview = () => {
                if (!drag || !list.isConnected) return;
                const { row, y, offset } = drag;
                drag.frame = 0;
                const bounds = list.getBoundingClientRect();
                const edge = Math.min(36, bounds.height / 4);
                const speed = Math.max(0, y - bounds.bottom + edge) - Math.max(0, bounds.top + edge - y);
                const lastScroll = list.scrollTop;
                if (speed) list.scrollTop += Math.max(-10, Math.min(10, speed / 4));
                if (lastScroll !== list.scrollTop) drag.frame = requestAnimationFrame(preview);
                const top = Math.max(0, Math.min(list.scrollHeight - row.offsetHeight,
                    y - bounds.top + list.scrollTop - offset));
                const center = top + row.offsetHeight / 2;
                let to = drag.to;
                while (to > 0 && center < list.children[to - 1].offsetTop + list.children[to - 1].offsetHeight) to--;
                while (to + 1 < list.children.length && center >= list.children[to + 1].offsetTop) to++;
                place(row, drag.to, to);
                drag.to = to;
                row.style.transform = `translateY(${top - row.offsetTop}px)`;
            };
            const finish = (save = false) => {
                if (!drag) return;
                const { row, from, to, pointerId, frame, style } = drag;
                drag = null;
                cancelAnimationFrame(frame);
                if (save) commit(from, to);
                else place(row, to, from);
                row.style.cssText = style;
                list.style.cursor = '';
                if (list.hasPointerCapture(pointerId)) list.releasePointerCapture(pointerId);
            };
            list.addEventListener('pointerdown', event => {
                const handle = event.target.closest('.mwi-preset-grip');
                if (!handle || drag || event.button !== 0 || !event.isPrimary || items.length < 2) return;
                event.preventDefault();
                const from = indexOf(handle.parentElement);
                // 先提交仍在编辑的数量，天数输入失焦也可能触发列表重绘。
                list.focus({ preventScroll: true });
                const row = list.children[from];
                list.setPointerCapture(event.pointerId);
                drag = { row, from, to: from, pointerId: event.pointerId, frame: 0,
                    y: event.clientY, offset: event.clientY - row.getBoundingClientRect().top, style: row.style.cssText };
                list.style.cursor = 'grabbing';
                Object.assign(row.style, { position: 'relative', zIndex: '1', pointerEvents: 'none',
                    background: '#2b4a7b', boxShadow: '0 2px 6px #050d2180, inset 3px 0 #88c3ff' });
            });
            list.addEventListener('pointermove', event => {
                if (drag?.pointerId !== event.pointerId) return;
                drag.y = event.clientY;
                if (!drag.frame) drag.frame = requestAnimationFrame(preview);
            });
            list.addEventListener('pointerup', event => {
                if (drag?.pointerId !== event.pointerId) return;
                if (drag.frame || event.clientY !== drag.y) {
                    cancelAnimationFrame(drag.frame);
                    drag.y = event.clientY;
                    preview();
                }
                finish(true);
            });
            for (const type of ['pointercancel', 'lostpointercapture']) {
                list.addEventListener(type, event => {
                    if (drag?.pointerId === event.pointerId) finish();
                });
            }
            list.addEventListener('keydown', event => {
                if (drag && event.key === 'Escape') {
                    event.preventDefault();
                    event.stopPropagation();
                    finish();
                    return;
                }
                const handle = event.target.closest('.mwi-preset-grip');
                if (drag || !handle || !['ArrowUp', 'ArrowDown'].includes(event.key)) return;
                event.preventDefault();
                event.stopPropagation();
                const row = handle.parentElement;
                const from = indexOf(row);
                const to = from + (event.key === 'ArrowUp' ? -1 : 1);
                if (to < 0 || to >= items.length) return;
                place(row, from, to);
                commit(from, to);
                handle.focus({ preventScroll: true });
                if (row.offsetTop < list.scrollTop) list.scrollTop = row.offsetTop;
                else if (row.offsetTop + row.offsetHeight > list.scrollTop + list.clientHeight)
                    list.scrollTop = row.offsetTop + row.offsetHeight - list.clientHeight;
            });
            return () => finish();
        }
        // 预设编辑弹窗：第一条为预设名称输入，第二条为物品搜索框（搜索选中后
        // 连同数量加入该名称对应的预设，可反复添加）；保存后写入存储并刷新下拉。
        // initialItems：新建时预填的物品列表（配装页《创建消耗预设》使用）。
        // initialName：新建时预填的预设名称（配装页默认填入当前配装名）。
        static showPresetEditorDialog(existingName = null, initialItems = null, initialName = null) {
            const zh = MWI_Calculator_I18n.isChinese();
            const sourcePreset = existingName != null ? this.presetMap.get(existingName) : null;
            let alertRatio = this.normalizeAlertRatio(sourcePreset?.alertRatio);
            const items = existingName != null
                ? (sourcePreset?.items || []).map(entry => ({ ...entry }))
                : (Array.isArray(initialItems)
                    ? initialItems
                        .filter(entry => entry && typeof entry.itemHrid === 'string' && Number.isFinite(entry.count) && entry.count > 0)
                        .map(entry => ({ itemHrid: entry.itemHrid, count: entry.count }))
                    : []);
            const overlay = document.createElement('div');
            overlay.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center';
            const box = document.createElement('div');
            box.style.cssText = 'position:relative;width:min(420px,92vw);max-height:88vh;overflow-y:auto;padding:16px;border-radius:12px;'
                + 'background:linear-gradient(145deg,#152447,#1d3566);color:#eef3ff;border:1px solid #6f9bd8;'
                + 'box-shadow:0 10px 28px rgba(3,10,26,.55);font:13px/1.6 system-ui,sans-serif';
            // 第一条：预设名称
            const nameRow = document.createElement('div');
            nameRow.style.cssText = 'display:flex;align-items:center;margin-bottom:8px';
            const nameLabel = document.createElement('span');
            nameLabel.textContent = zh ? '预设名称' : 'Preset name';
            nameLabel.style.cssText = 'flex:0 0 auto;margin-right:8px;white-space:nowrap';
            const nameInput = document.createElement('input');
            nameInput.type = 'text';
            nameInput.value = existingName || initialName || '';
            nameInput.placeholder = zh ? '输入预设名称' : 'Enter preset name';
            nameInput.style.cssText = 'flex:1;min-width:0;padding:4px;border:none;border-radius:4px;background:#dde2f8;color:#000';
            nameRow.append(nameLabel, nameInput);
            // 第二行：暴饮（读取玩家是否持有暴饮之囊，有则显示其最高强化等级，无则显示「无」）
            const guzzlingRow = document.createElement('div');
            guzzlingRow.style.cssText = 'display:flex;align-items:center;margin-bottom:8px';
            const guzzlingLabel = document.createElement('span');
            guzzlingLabel.textContent = zh ? '暴饮' : 'Guzzling';
            guzzlingLabel.style.cssText = 'flex:0 0 auto;margin-right:8px;white-space:nowrap';
            let guzzlingLevel = -1;
            try { guzzlingLevel = MWI_Calculator_ItemsMap.getMaxEnhancementLevel('/items/guzzling_pouch'); }
            catch (_) { /* 库存数据未就绪时按未持有处理 */ }
            const guzzlingValue = document.createElement('span');
            guzzlingValue.textContent = guzzlingLevel >= 0 ? String(guzzlingLevel) : (zh ? '无' : 'None');
            guzzlingValue.style.cssText = 'flex:0 0 auto;color:#ffd76e;margin-right:12px';
            // 天数输入框（紧凑排列）：变更时按规则填入食物/咖啡数量
            const daysLabel = document.createElement('span');
            daysLabel.textContent = zh ? '天数' : 'Days';
            daysLabel.style.cssText = 'flex:0 0 auto;margin-right:8px;white-space:nowrap';
            const daysInput = document.createElement('input');
            daysInput.type = 'text';
            daysInput.value = '1';
            daysInput.title = zh
                ? '食物 1440/天；咖啡 288/天（有暴饮之囊时按强化等级加成并向上取整）'
                : 'Food 1440/day; coffee 288/day (guzzling bonus, rounded up)';
            daysInput.style.cssText = 'flex:0 0 56px;min-width:0;width:56px;padding:4px;border:none;border-radius:4px;background:#dde2f8;color:#000;text-align:right';
            // 暴饮强化加成表（+0~+20，百分比）；比例为 0.1×(1+加成)
            const GUZZLING_BONUS_TABLE = [0, 2.0, 4.2, 6.6, 9.2, 12.0, 15.0, 18.2, 21.6, 25.2, 29.0, 33.4, 38.4, 44.0, 50.2, 57.0, 64.4, 72.4, 81.0, 90.2, 100];
            // 当前天数（搜索添加物品的规则数量基准）
            let currentDays = 1;
            // 数量输入框是否被手动修改过（未修改时食物/咖啡按规则数量添加）
            let countEdited = false;
            // 食物/咖啡的规则数量：食物 1440/天；咖啡 ceil(288×(1+暴饮比例))/天；其余返回 null
            const ruleCountForItem = (itemHrid, days) => {
                const bonus = guzzlingLevel >= 0 ? (GUZZLING_BONUS_TABLE[Math.min(guzzlingLevel, GUZZLING_BONUS_TABLE.length - 1)] || 0) / 100 : 0;
                const ratio = guzzlingLevel >= 0 ? 0.1 * (1 + bonus) : 0;
                const coffeePerDay = Math.ceil(288 * (1 + ratio));
                let categoryHrid = '';
                if (itemHrid.endsWith('_coffee')) categoryHrid = '/item_categories/coffee';
                else if (itemHrid.endsWith('_tea')) categoryHrid = '/item_categories/tea';
                else categoryHrid = MWI_Calculator.initClientData?.itemDetailMap?.[itemHrid]?.categoryHrid || '';
                if (categoryHrid === '/item_categories/food') return 1440 * days;
                if (categoryHrid === '/item_categories/coffee') return coffeePerDay * days;
                return null;
            };
            const applyDaysToItems = (days) => {
                for (const entry of items) {
                    const rule = ruleCountForItem(entry.itemHrid, days);
                    if (rule != null) entry.count = rule;
                }
                renderPresetItems();
            };
            // 创建消耗预设预填的物品同样按 当前暴饮×天数 规则填充数量
            if (existingName == null && Array.isArray(initialItems) && initialItems.length > 0) {
                for (const entry of items) {
                    const rule = ruleCountForItem(entry.itemHrid, currentDays);
                    if (rule != null) entry.count = rule;
                }
            }
            daysInput.addEventListener('input', function () {
                this.value = this.value.replace(/[^\d]/g, '');
            });
            daysInput.addEventListener('change', () => {
                const days = Math.max(1, parseInt(daysInput.value, 10) || 1);
                daysInput.value = String(days);
                currentDays = days;
                countEdited = false;
                countInput.value = '1';
                applyDaysToItems(days);
            });
            daysInput.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') daysInput.blur();
            });
            // 输入时允许逐字键入小数，失焦或按回车后统一显示为百分数。
            const ratioSpacer = document.createElement('div');
            ratioSpacer.style.cssText = 'flex:1';
            const ratioLabel = document.createElement('span');
            ratioLabel.textContent = zh ? '预警比例' : 'Alert ratio';
            ratioLabel.style.cssText = 'flex:0 0 auto;margin-left:12px;margin-right:8px;white-space:nowrap';
            ratioLabel.title = zh ? '输入 10 表示 10%，输入 0.15 表示 15%' : 'Enter 10 for 10% or 0.15 for 15%';
            const ratioInput = document.createElement('input');
            ratioInput.type = 'text';
            ratioInput.inputMode = 'decimal';
            ratioInput.title = ratioLabel.title;
            ratioInput.setAttribute('aria-label', zh ? '预警比例（%）' : 'Alert ratio (%)');
            ratioInput.style.cssText = 'flex:0 0 56px;min-width:0;width:56px;padding:4px;border:none;border-radius:4px;background:#dde2f8;color:#000;text-align:right';
            const ratioUnit = document.createElement('span');
            ratioUnit.textContent = '%';
            ratioUnit.style.cssText = 'flex:none;margin-left:4px';
            const showAlertPercent = () => {
                ratioInput.value = String(this.percentValue(alertRatio));
                ratioUnit.style.visibility = '';
            };
            showAlertPercent();
            ratioInput.addEventListener('input', () => {
                const text = ratioInput.value.replace(/％/g, '%').replace(/[^\d.%]/g, '')
                    .replace(/(\..*?)\./g, '$1').replace(/%(?!$)/g, '');
                if (text !== ratioInput.value) ratioInput.value = text;
                ratioUnit.style.visibility = text.endsWith('%') ? 'hidden' : '';
                alertRatio = this.parseAlertRatioInput(text);
            });
            ratioInput.addEventListener('blur', showAlertPercent);
            ratioInput.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') ratioInput.blur();
            });
            guzzlingRow.append(guzzlingLabel, guzzlingValue, daysLabel, daysInput, ratioSpacer, ratioLabel, ratioInput, ratioUnit);
            // 已加入预设的物品列表
            const itemsList = document.createElement('div');
            itemsList.tabIndex = -1;
            itemsList.style.cssText = 'position:relative;overflow-anchor:none;overscroll-behavior:contain;overflow-y:auto;'
                + 'margin-bottom:12px;border-radius:4px;background:rgba(0,0,0,.25)';
            const cancelSort = this.bindPresetItemSorting(itemsList, items);
            const renderPresetItems = () => {
                cancelSort();
                itemsList.innerHTML = '';
                if (items.length === 0) {
                    const emptyTip = document.createElement('div');
                    emptyTip.textContent = zh ? '尚未添加物品' : 'No items added';
                    emptyTip.style.cssText = 'padding:6px 4px;opacity:.6';
                    itemsList.appendChild(emptyTip);
                    return;
                }
                items.forEach(entry => {
                    const row = document.createElement('div');
                    row.style.cssText = 'display:flex;align-items:center;padding:4px;border-bottom:1px solid #98a7e9';
                    const itemIcon = document.createElement('div');
                    const iconHref = MWI_Calculator_Utils.getIconHrefByItemHrid(entry.itemHrid);
                    itemIcon.appendChild(MWI_Calculator_Utils.createIconSvg(iconHref));
                    const itemName = document.createElement('span');
                    itemName.textContent = MWI_Calculator_I18n.getItemName(entry.itemHrid);
                    itemName.title = itemName.textContent;
                    itemName.style.cssText = 'flex:1;min-width:0;margin-left:4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis';
                    const grip = document.createElement('button');
                    grip.type = 'button';
                    grip.className = 'mwi-preset-grip';
                    grip.title = zh ? '拖动排序，也可用上下方向键移动' : 'Drag to reorder or use the up and down arrows';
                    grip.setAttribute('aria-label', (zh ? '移动 ' : 'Move ') + itemName.textContent);
                    grip.disabled = items.length < 2;
                    grip.style.cssText = 'display:grid;place-items:center;align-self:stretch;flex:0 0 24px;'
                        + 'margin:-4px 2px -4px -4px;padding:0;border:0;background:transparent;color:#a8b6ce;'
                        + 'cursor:grab;touch-action:none;user-select:none;-webkit-touch-callout:none';
                    const dots = document.createElement('span');
                    dots.style.cssText = 'width:12px;height:12px;pointer-events:none;'
                        + 'background:radial-gradient(circle,currentColor 1.6px,transparent 2px) 0 0 / 6px 6px';
                    grip.appendChild(dots);
                    const countEdit = document.createElement('input');
                    countEdit.type = 'text';
                    countEdit.value = String(entry.count);
                    countEdit.title = zh ? '数量（可直接修改）' : 'Count (editable)';
                    countEdit.style.cssText = 'flex:0 0 auto;min-width:0;max-width:40%;margin-right:6px;padding:2px 4px;border:none;border-radius:4px;background:#dde2f8;color:#000;text-align:right';
                    countEdit.addEventListener('input', () => {
                        countEdit.value = countEdit.value.replace(/[^\d]/g, '');
                    });
                    countEdit.addEventListener('change', () => {
                        entry.count = Math.max(1, parseInt(countEdit.value, 10) || 1);
                        countEdit.value = String(entry.count);
                    });
                    countEdit.addEventListener('keydown', (e) => {
                        if (e.key === 'Enter') countEdit.blur();
                    });
                    const removeButton = document.createElement('button');
                    removeButton.type = 'button';
                    removeButton.textContent = zh ? '删除' : 'Remove';
                    removeButton.style.cssText = 'flex:0 0 auto;color:#fff;border:none;border-radius:4px;padding:2px 6px;cursor:pointer;background:#c05621';
                    removeButton.addEventListener('click', () => {
                        const index = items.indexOf(entry);
                        if (index !== -1) items.splice(index, 1);
                        renderPresetItems();
                    });
                    row.append(grip, itemIcon, itemName, countEdit, removeButton);
                    itemsList.appendChild(row);
                });
            };
            // 第二条：物品搜索框 + 数量 + 添加
            const searchRow = document.createElement('div');
            searchRow.style.cssText = 'display:flex;align-items:stretch;position:relative;margin-bottom:8px';
            const searchInput = document.createElement('input');
            searchInput.type = 'text';
            searchInput.placeholder = zh ? '搜索物品名称...' : 'Search item name...';
            searchInput.style.cssText = 'flex:1;min-width:0;padding:4px;margin-right:6px;border:none;border-radius:4px;background:#dde2f8;color:#000';
            const countInput = document.createElement('input');
            countInput.type = 'text';
            countInput.value = '1';
            countInput.placeholder = zh ? '数量' : 'Count';
            countInput.style.cssText = 'flex:0 0 52px;padding:4px;margin-right:6px;border:none;border-radius:4px;background:#dde2f8;color:#000';
            countInput.addEventListener('input', function () {
                this.value = this.value.replace(/[^\d]/g, '');
                countEdited = true;
            });
            const addEntryButton = document.createElement('button');
            addEntryButton.type = 'button';
            addEntryButton.textContent = zh ? '添加' : 'Add';
            addEntryButton.style.cssText = 'flex:0 0 auto;color:#fff;border:none;border-radius:4px;padding:4px 10px;cursor:pointer;background:#4CAF50';
            const searchResults = document.createElement('div');
            searchResults.style.cssText = 'position:absolute;left:0;top:32px;width:220px;max-height:260px;overflow-y:auto;'
                + 'z-index:1000;display:none;padding:4px;border-radius:4px;background:' + MWI_Calculator_UITheme.surface;
            this.registerCalculatorDropdown(searchRow, searchResults);
            const close = () => {
                cancelSort();
                this.calculatorDropdowns?.delete(searchResults);
                overlay.remove();
            };
            const addEntry = () => {
                const itemHrid = MWI_Calculator_I18n.getItemHridByName(searchInput.value.trim());
                if (!itemHrid) return;
                let count = Math.max(1, parseInt(countInput.value, 10) || 1);
                // 数量未被手动修改时，食物/咖啡按 当前暴饮×天数 的规则数量添加
                if (!countEdited) {
                    const rule = ruleCountForItem(itemHrid, currentDays);
                    if (rule != null) count = rule;
                }
                const existing = items.find(entry => entry.itemHrid === itemHrid);
                if (existing) existing.count += count;
                else items.push({ itemHrid, count });
                searchInput.value = '';
                countInput.value = '1';
                countEdited = false;
                searchResults.style.display = 'none';
                renderPresetItems();
            };
            searchInput.addEventListener('input', () => {
                // 多关键词 AND 搜索，与主搜索框同逻辑
                const searchTerms = searchInput.value.toLowerCase().trim().split(/\s+/).filter(Boolean);
                if (searchTerms.length < 1) { searchResults.style.display = 'none'; return; }
                const itemDetailMap = MWI_Calculator?.initClientData?.itemDetailMap;
                if (!itemDetailMap) return;
                const filteredItems = Object.keys(itemDetailMap)
                    .filter(itemHrid => {
                        const name = MWI_Calculator_I18n.getItemName(itemHrid).toLowerCase();
                        return searchTerms.every(term => name.includes(term));
                    })
                    .sort((a, b) => MWI_Calculator_Utils.getSortIndexByItemHrid(a) - MWI_Calculator_Utils.getSortIndexByItemHrid(b));
                if (filteredItems.length === 0) { searchResults.style.display = 'none'; return; }
                this.populateSearchResults(searchResults, filteredItems, (itemHrid) => {
                    searchInput.value = MWI_Calculator_I18n.getItemName(itemHrid);
                    // 选中物品后，数量默认按 当前暴饮×天数 规则填入（食物/咖啡）
                    const rule = ruleCountForItem(itemHrid, currentDays);
                    countInput.value = String(rule != null ? rule : 1);
                    countEdited = false;
                    searchResults.style.display = 'none';
                });
                this.openCalculatorDropdown(searchResults);
            });
            searchInput.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') { e.preventDefault(); addEntry(); }
            });
            countInput.addEventListener('input', () => {
                countInput.value = countInput.value.replace(/(?!^)-|[^\d-]/g, '');
            });
            countInput.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') { e.preventDefault(); addEntry(); }
            });
            addEntryButton.addEventListener('click', addEntry);
            searchRow.append(searchInput, countInput, addEntryButton, searchResults);
            renderPresetItems();
            // 底部按钮：导入 / 导出（最左）…… 保存 / 取消（右）
            const buttonRow = document.createElement('div');
            buttonRow.style.cssText = 'display:flex;gap:8px;align-items:center';
            // 剪贴板写入：GM_setClipboard → navigator.clipboard → execCommand 兜底
            const copyTextToClipboard = async (text) => {
                try {
                    if (typeof GM_setClipboard === 'function') { GM_setClipboard(text, 'text'); return true; }
                }
                catch (_) { /* 退化到浏览器剪贴板 */ }
                try {
                    if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(text); return true; }
                }
                catch (_) { /* 退化到 execCommand */ }
                try {
                    const textarea = document.createElement('textarea');
                    textarea.value = text;
                    textarea.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
                    document.body.appendChild(textarea);
                    textarea.select();
                    const ok = document.execCommand('copy');
                    textarea.remove();
                    return ok;
                }
                catch (_) { return false; }
            };
            // 解析并导入 BUILTIN_PRESETS 条目格式（也兼容条目数组，取第一个有效项）
            const importPresetPayload = (text) => {
                let data;
                try { data = JSON.parse(text); }
                catch (_) { alert(zh ? '导入内容不是有效的 JSON' : 'Invalid JSON'); return; }
                const entry = Array.isArray(data) ? data.find(item => item && typeof item === 'object') : data;
                if (!entry || typeof entry !== 'object' || typeof entry.name !== 'string' || !entry.name.trim() || !Array.isArray(entry.items)) {
                    alert(zh ? '导入格式无效：需要 { name, items: [{ itemHrid, count }] }' : 'Expected { name, items: [{ itemHrid, count }] }');
                    return;
                }
                const validItems = [];
                for (const item of entry.items) {
                    if (!item || typeof item.itemHrid !== 'string' || !Number.isFinite(item.count) || item.count <= 0) continue;
                    validItems.push(this.copyPresetItem(item));
                }
                if (validItems.length === 0) {
                    alert(zh ? '导入内容中没有有效物品' : 'No valid items in imported content');
                    return;
                }
                // 导入覆盖当前编辑中的名称与物品列表
                items.length = 0;
                items.push(...validItems);
                nameInput.value = entry.name.trim();
                alertRatio = MWI_Calculator_Calculator.normalizeAlertRatio(entry.alertRatio);
                showAlertPercent();
                renderPresetItems();
            };
            const importButton = document.createElement('button');
            importButton.type = 'button';
            importButton.textContent = zh ? '导入' : 'Import';
            importButton.title = zh ? '从剪贴板导入预设（格式同 BUILTIN_PRESETS 条目，覆盖当前编辑内容）' : 'Import preset from clipboard (BUILTIN_PRESETS entry format)';
            importButton.style.cssText = 'color:#fff;border:none;border-radius:7px;padding:6px 14px;cursor:pointer;background:#1976D2';
            importButton.addEventListener('click', async () => {
                let text = '';
                try {
                    if (navigator.clipboard?.readText) text = await navigator.clipboard.readText();
                }
                catch (_) { text = ''; }
                if (text && text.trim()) { importPresetPayload(text); return; }
                // 剪贴板不可读（无权限/不支持）时退化为手动粘贴
                const pasteOverlay = document.createElement('div');
                pasteOverlay.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center';
                const pasteBox = document.createElement('div');
                pasteBox.style.cssText = 'width:min(460px,92vw);padding:16px;border-radius:12px;background:linear-gradient(145deg,#152447,#1d3566);color:#eef3ff;border:1px solid #6f9bd8;font:13px/1.6 system-ui,sans-serif';
                const pasteTip = document.createElement('div');
                pasteTip.textContent = zh ? '无法直接读取剪贴板，请手动粘贴预设 JSON 后点击确定：' : 'Cannot read clipboard; paste the preset JSON below:';
                pasteTip.style.cssText = 'margin-bottom:8px';
                const pasteTextarea = document.createElement('textarea');
                pasteTextarea.style.cssText = 'width:100%;height:120px;box-sizing:border-box;padding:6px;border:none;border-radius:4px;background:#dde2f8;color:#000;resize:vertical;font:12px/1.5 monospace';
                const pasteRow = document.createElement('div');
                pasteRow.style.cssText = 'display:flex;gap:8px;justify-content:flex-end;margin-top:8px';
                const pasteOk = document.createElement('button');
                pasteOk.type = 'button';
                pasteOk.textContent = zh ? '确定' : 'OK';
                pasteOk.style.cssText = 'color:#fff;border:none;border-radius:7px;padding:6px 14px;cursor:pointer;background:#2e7d32';
                pasteOk.addEventListener('click', () => {
                    const value = pasteTextarea.value.trim();
                    pasteOverlay.remove();
                    if (value) importPresetPayload(value);
                });
                const pasteCancel = document.createElement('button');
                pasteCancel.type = 'button';
                pasteCancel.textContent = zh ? '取消' : 'Cancel';
                pasteCancel.style.cssText = 'color:#fff;border:none;border-radius:7px;padding:6px 14px;cursor:pointer;background:#344879';
                pasteCancel.addEventListener('click', () => pasteOverlay.remove());
                pasteRow.append(pasteOk, pasteCancel);
                pasteBox.append(pasteTip, pasteTextarea, pasteRow);
                pasteOverlay.appendChild(pasteBox);
                document.body.appendChild(pasteOverlay);
                pasteTextarea.focus();
            });
            const exportButton = document.createElement('button');
            exportButton.type = 'button';
            exportButton.textContent = zh ? '导出' : 'Export';
            exportButton.title = zh ? '将当前预设（名称+物品+数量）按 BUILTIN_PRESETS 条目格式复制到剪贴板' : 'Copy current preset as BUILTIN_PRESETS entry';
            exportButton.style.cssText = 'color:#fff;border:none;border-radius:7px;padding:6px 14px;cursor:pointer;background:#1976D2';
            exportButton.addEventListener('click', async () => {
                const payload = JSON.stringify({
                    name: nameInput.value.trim(),
                    items: items.map(this.copyPresetItem),
                    alertRatio,
                });
                const ok = await copyTextToClipboard(payload);
                if (ok) alert(zh ? '已将当前预设导出到剪贴板' : 'Preset copied to clipboard');
                else {
                    console.log('[MWI_Calculator] 预设导出 JSON:', payload);
                    alert(zh ? '复制失败，JSON 已输出到控制台，请手动复制' : 'Copy failed; JSON printed to console');
                }
            });
            const saveButton = document.createElement('button');
            saveButton.type = 'button';
            saveButton.textContent = zh ? '保存' : 'Save';
            saveButton.style.cssText = 'color:#fff;border:none;border-radius:7px;padding:6px 14px;cursor:pointer;background:#2e7d32';
            saveButton.addEventListener('click', () => {
                const presetName = nameInput.value.trim();
                if (!presetName) {
                    alert(zh ? '请先输入预设名称' : 'Please enter a preset name first');
                    nameInput.focus();
                    return;
                }
                if (items.length === 0) {
                    alert(zh ? '请至少添加一个物品' : 'Please add at least one item');
                    return;
                }
                if (this.presetMap.has(presetName) && presetName !== existingName
                    && !confirm(zh ? `预设「${presetName}」已存在，是否覆盖？` : `Preset "${presetName}" already exists. Overwrite?`)) {
                    return;
                }
                // 先移除被覆盖的同名应用，再转移改名中的应用，保留其模式和行内控件。
                if (presetName !== existingName && this.presetAppliedMap.has(presetName)) {
                    this.removeAppliedPreset(presetName);
                }
                this.presetMap.set(presetName, { items, alertRatio });
                // 从已有预设改名保存时视为重命名，移除旧名称条目；
                // 若旧名已应用则同步转移应用记录并更新类标题
                if (existingName != null && existingName !== presetName) {
                    this.presetMap.delete(existingName);
                    const applied = this.presetAppliedMap.get(existingName);
                    if (applied) {
                        this.presetAppliedMap.delete(existingName);
                        this.presetAppliedMap.set(presetName, applied);
                        applied.name = presetName;
                        applied.nameLabel.textContent = applied.nameLabel.title = presetName;
                    }
                }
                // 若该预设正在启用（含改名转移的应用状态），把编辑内容同步到启用视图
                this.syncAppliedPreset(presetName, items, alertRatio);
                this.savePresets();
                this.refreshPresetOptions();
                close();
            });
            const cancelButton = document.createElement('button');
            cancelButton.type = 'button';
            cancelButton.textContent = zh ? '取消' : 'Cancel';
            cancelButton.style.cssText = 'color:#fff;border:none;border-radius:7px;padding:6px 14px;cursor:pointer;background:#344879';
            cancelButton.addEventListener('click', close);
            const buttonSpacer = document.createElement('div');
            buttonSpacer.style.cssText = 'flex:1';
            buttonRow.append(importButton, exportButton, buttonSpacer, saveButton, cancelButton);
            box.append(nameRow, guzzlingRow, searchRow, itemsList, buttonRow);
            overlay.appendChild(box);
            document.body.appendChild(overlay);
            // 使用固定的初始窗口高度，编辑已有预设时也不按物品数量放大。
            const boxStyle = getComputedStyle(box);
            const verticalInsets = ['paddingTop', 'paddingBottom', 'borderTopWidth', 'borderBottomWidth']
                .reduce((sum, property) => sum + (parseFloat(boxStyle[property]) || 0), 0);
            box.style.height = `max(0px, calc(min(550px, 88vh) - ${verticalInsets}px))`;
            box.style.minHeight = '0';
            box.style.maxHeight = `max(0px, calc(88vh - ${verticalInsets}px))`;
            box.style.flex = '0 0 auto';
            box.style.overflowY = 'hidden';
            box.style.display = 'flex';
            box.style.flexDirection = 'column';
            for (const row of [nameRow, guzzlingRow, searchRow, buttonRow]) row.style.flexShrink = '0';
            Object.assign(itemsList.style, { flex: '1 1 0', minHeight: '0', maxHeight: 'none', overflowY: 'auto' });
            buttonRow.style.marginTop = 'auto';
            nameInput.focus();
        }
        // 与物品添加栏使用相同的自然行高、4px 内边距和 2px 外边距。
        static compactSelectionControls(controls) {
            Object.assign(controls.style, {
                alignItems: 'stretch', flexWrap: 'nowrap', minWidth: '0'
            });
            const [dropdown, input, button] = controls.children;
            Object.assign(dropdown.style, {
                flex: '1 1 0', minWidth: '0', height: 'auto'
            });
            Object.assign(dropdown.firstElementChild.style, {
                minWidth: '0', whiteSpace: 'nowrap', overflow: 'hidden'
            });
            Object.assign(input.style, MWI_Calculator_UIStyles.quantityInput, {
                height: 'auto',
                padding: '4px', margin: '2px'
            });
            Object.assign(button.style, {
                height: 'auto', width: 'auto', flex: '0 0 auto',
                whiteSpace: 'nowrap', padding: '4px', margin: '2px'
            });
        }
        // 「开箱-X宝箱」虚拟物品检索候选（缓存，语言切换时重建）。
        // 返回 [{hrid, chestHrid, name}]；仅列出当前服务器已有的宝箱。
        static getChestOpenCandidates() {
            const lang = MWI_Calculator_I18n.getGameLanguage();
            if (this.chestOpenCandidates?.lang === lang) return this.chestOpenCandidates.list;
            const items = MWI_Calculator.initClientData?.itemDetailMap;
            if (!items) return [];
            const zh = MWI_Calculator_I18n.isChinese();
            const list = [];
            for (const def of this.getTokenChestDefs()) {
                const chestHrid = items[def.chestHrid] ? def.chestHrid
                    : MWI_Calculator_I18n.getHridByName(def.chest[0], 'itemNames')
                        || MWI_Calculator_I18n.getHridByName(def.chest[1], 'itemNames');
                if (!chestHrid || !items[chestHrid]) continue;
                const chestName = MWI_Calculator_I18n.getItemName(chestHrid);
                const baseName = chestName && chestName !== chestHrid ? chestName : def.chest[zh ? 0 : 1];
                list.push({
                    hrid: '/open_chests/' + chestHrid.split('/').pop(),
                    chestHrid,
                    name: baseName + (zh ? '-开箱' : '-Open'),
                });
            }
            this.chestOpenCandidates = { lang, list };
            return list;
        }
        // 添加单个「开箱-X宝箱」虚拟目标；已存在时更新期望数量。
        // 未显式指定数量时默认填当前宝箱数（最多可开数，即"默认最大"）。
        static addTargetChestOpenItem(targetHrid, count = null) {
            if (!this.canUseCharacterData()) return;
            const existing = this.targetItemsMap.get(targetHrid);
            if (existing) {
                if (count != null) existing.count = count;
                existing.updateDisplayElement();
            }
            else {
                const target = new TargetChestOpen(targetHrid, 0, true);
                target.count = count != null ? count : target.getOwnedCount();
                this.targetItemsMap.set(targetHrid, target);
            }
            this.saveAndScheduleRender();
        }
        // 开箱虚拟物品所属分类（取第一个候选宝箱的物品分类，缓存）
        static getChestOpenCategoryHrid() {
            const candidate = this.getChestOpenCandidates()[0];
            return candidate
                ? (MWI_Calculator.initClientData?.itemDetailMap?.[candidate.chestHrid]?.categoryHrid || null)
                : null;
        }
        // 三个下拉框共享互斥管理；捕获阶段处理，不受选项stopPropagation影响。
        static registerCalculatorDropdown(root, menu) {
            this.calculatorDropdowns ||= new Map();
            this.calculatorDropdowns.set(menu, root);
            menu.dataset.calculatorDropdown = 'true';
            if (this.dropdownEventsBound) return;
            this.dropdownEventsBound = true;
            const closeOutside = event => {
                let inside = null;
                this.calculatorDropdowns.forEach((owner, list) => {
                    if (owner.contains(event.target)) inside = list;
                });
                this.closeCalculatorDropdowns(inside);
            };
            document.addEventListener('pointerdown', closeOutside, true);
            document.addEventListener('click', closeOutside, true);
            document.addEventListener('focusin', closeOutside, true);
            document.addEventListener('keydown', event => {
                if (event.key === 'Escape') this.closeCalculatorDropdowns();
            }, true);
        }
        static closeCalculatorDropdowns(except = null) {
            this.calculatorDropdowns?.forEach((root, menu) => {
                if (menu !== except) menu.style.display = 'none';
            });
        }
        static openCalculatorDropdown(menu) {
            this.closeCalculatorDropdowns(menu);
            menu.style.display = 'block';
        }
        static toggleCalculatorDropdown(menu) {
            if (menu.style.display === 'block') menu.style.display = 'none';
            else this.openCalculatorDropdown(menu);
        }
        // 创建物品搜索组件
        static createItemSearchComponent() {
            const itemSearchComponent = document.createElement('div');
            itemSearchComponent.style.background = MWI_Calculator_UITheme.surface;
            itemSearchComponent.style.border = 'none';
            itemSearchComponent.style.borderRadius = '4px';
            itemSearchComponent.style.padding = '4px';
            itemSearchComponent.style.margin = '2px';
            itemSearchComponent.style.display = 'flex';
            itemSearchComponent.style.position = 'relative';
            // 物品搜索输入框
            const itemSearchInput = document.createElement('input');
            itemSearchInput.type = 'text';
            itemSearchInput.placeholder = (MWI_Calculator_I18n.isChinese()) ? '搜索物品名称...' : 'Search item name...';
            itemSearchInput.style.background = '#dde2f8';
            itemSearchInput.style.color = '#000000';
            itemSearchInput.style.border = 'none';
            itemSearchInput.style.borderRadius = '4px';
            itemSearchInput.style.padding = '4px';
            itemSearchInput.style.margin = '2px';
            itemSearchInput.style.minWidth = '40px';
            itemSearchInput.style.flex = '1';
            // 搜索结果下拉列表
            const searchResults = document.createElement('div');
            searchResults.style.background = MWI_Calculator_UITheme.surface;
            searchResults.style.border = 'none';
            searchResults.style.borderRadius = '4px';
            searchResults.style.padding = '4px';
            searchResults.style.margin = '2px';
            searchResults.style.width = '200px';
            searchResults.style.maxHeight = '335px';
            searchResults.style.overflowY = 'auto';
            searchResults.style.zIndex = '1000';
            searchResults.style.display = 'none';
            searchResults.style.position = 'absolute';
            searchResults.style.left = '4px';
            searchResults.style.top = '32px';
            // 数量输入框
            const countInput = document.createElement('input');
            countInput.type = 'text';
            countInput.value = '1';
            countInput.placeholder = (MWI_Calculator_I18n.isChinese()) ? '数量' : 'Count';
            countInput.style.background = '#dde2f8';
            countInput.style.color = '#000000';
            countInput.style.border = 'none';
            countInput.style.borderRadius = '4px';
            countInput.style.padding = '4px';
            countInput.style.margin = '2px';
            countInput.style.width = '60px';
            // 添加按钮
            const addButton = document.createElement('button');
            addButton.textContent = (MWI_Calculator_I18n.isChinese()) ? '添加' : 'Add';
            addButton.style.background = '#4CAF50';
            addButton.style.color = MWI_Calculator_UITheme.onAction;
            addButton.style.border = 'none';
            addButton.style.borderRadius = '4px';
            addButton.style.padding = '4px';
            addButton.style.margin = '2px';
            addButton.style.cursor = 'pointer';
            // 清空按钮
            const clearAllButton = document.createElement('button');
            clearAllButton.textContent = (MWI_Calculator_I18n.isChinese()) ? '清空' : 'Clear';
            MWI_Calculator_UI.styleDangerButton(clearAllButton, true);
            MWI_Calculator_Calculator.registerCalculatorDropdown(itemSearchComponent, searchResults);
            // 绑定搜索事件
            MWI_Calculator_Calculator.bindItemSearchComponentEvents(itemSearchInput, countInput, searchResults, addButton, clearAllButton);
            itemSearchComponent.appendChild(itemSearchInput);
            itemSearchComponent.appendChild(countInput);
            itemSearchComponent.appendChild(addButton);
            itemSearchComponent.appendChild(clearAllButton);
            itemSearchComponent.appendChild(searchResults);
            return itemSearchComponent;
        }
        // 绑定搜索相关事件
        static bindItemSearchComponentEvents(itemSearchInput, countInput, searchResults, addButton, clearAllButton) {
            // 输入框获得焦点时全选内容
            itemSearchInput.addEventListener('focus', () => {
                setTimeout(() => {
                    itemSearchInput.select();
                }, 0);
            });
            // 搜索功能
            itemSearchInput.addEventListener('input', () => {
                // 支持多关键词（空格隔开）：物品名称需同时包含全部关键词（AND 语义）
                const searchTerms = itemSearchInput.value.toLowerCase().trim().split(/\s+/).filter(Boolean);
                if (searchTerms.length < 1) {
                    searchResults.style.display = 'none';
                    return;
                }
                // 获取并过滤物品
                const itemDetailMap = MWI_Calculator?.initClientData?.itemDetailMap;
                if (!itemDetailMap)
                    return;
                // 「开箱-X宝箱」虚拟物品一并参与检索（名称含"开箱-"前缀与原宝箱名，多关键词 AND 同规则）
                const sortKey = hrid => hrid.startsWith('/open_chests/')
                    ? MWI_Calculator_Utils.getSortIndexByItemHrid('/items/' + hrid.split('/').pop())
                    : MWI_Calculator_Utils.getSortIndexByItemHrid(hrid);
                const chestOpenMatches = this.getChestOpenCandidates()
                    .filter(candidate => searchTerms.every(term => candidate.name.toLowerCase().includes(term)))
                    .map(candidate => candidate.hrid);
                const filteredItems = [
                    ...chestOpenMatches,
                    ...Object.keys(itemDetailMap).filter(itemHrid => {
                        const name = MWI_Calculator_I18n.getItemName(itemHrid).toLowerCase();
                        return searchTerms.every(term => name.includes(term));
                    }),
                ].sort((a, b) => sortKey(a) - sortKey(b));
                if (filteredItems.length === 0) {
                    searchResults.style.display = 'none';
                    return;
                }
                MWI_Calculator_Calculator.populateSearchResults(searchResults, filteredItems, (itemHrid) => {
                    // 「开箱-X宝箱」虚拟物品回填定制显示名（名称不在 itemNames 字典）
                    itemSearchInput.value = itemHrid.startsWith('/open_chests/')
                        ? (this.getChestOpenCandidates().find(candidate => candidate.hrid === itemHrid)?.name || itemHrid)
                        : MWI_Calculator_I18n.getItemName(itemHrid);
                    searchResults.style.display = 'none';
                });
                MWI_Calculator_Calculator.openCalculatorDropdown(searchResults);
            });
            // 键盘操作
            itemSearchInput.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    MWI_Calculator_Calculator.addItemAndResetItemSearchComponent(itemSearchInput, countInput, searchResults);
                }
                else if (e.key === 'Escape') {
                    searchResults.style.display = 'none';
                }
            });
            // 输入框获得焦点时全选内容
            countInput.addEventListener('focus', () => {
                setTimeout(() => {
                    countInput.select();
                }, 0);
            });
            // 仅允许输入数字
            countInput.addEventListener('input', () => {
                // 只允许负号在首位，其余为数字
                countInput.value = countInput.value.replace(/(?!^)-|[^\d-]/g, '');
            });
            // 键盘操作
            countInput.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    MWI_Calculator_Calculator.addItemAndResetItemSearchComponent(itemSearchInput, countInput, searchResults);
                }
                else if (e.key === 'Escape') {
                    searchResults.style.display = 'none';
                }
            });
            // 添加按钮事件
            addButton.addEventListener('click', () => {
                MWI_Calculator_Calculator.addItemAndResetItemSearchComponent(itemSearchInput, countInput, searchResults);
            });
            // 清空按钮事件
            clearAllButton.addEventListener('click', () => {
                if (confirm((MWI_Calculator_I18n.isChinese()) ? '确定要清空所有目标物品吗？' : 'Are you sure you want to clear all target items?')) {
                    // 通过事件处理器清空
                    MWI_Calculator_Calculator.clearAllTargetItems();
                }
            });
            // 保留搜索词，再次点击输入框时重新显示匹配结果。
            itemSearchInput.addEventListener('click', () => {
                itemSearchInput.dispatchEvent(new Event('input', { bubbles: true }));
            });
        }
        // 填充搜索结果
        static populateSearchResults(searchResults, filteredItems, onItemSelect) {
            searchResults.innerHTML = '';
            filteredItems.forEach((itemHrid, index) => {
                const resultItem = document.createElement('div');
                resultItem.style.borderBottom = '1px solid #98a7e9';
                resultItem.style.borderRadius = '4px';
                resultItem.style.padding = '4px';
                resultItem.style.alignItems = 'center';
                resultItem.style.display = 'flex';
                resultItem.style.cursor = 'pointer';
                if (index === 0) {
                    resultItem.style.background = '#4a4c6a';
                }
                // 物品图标/名称：「开箱-X宝箱」虚拟物品沿用原宝箱图标与定制显示名
                const chestCandidate = itemHrid.startsWith('/open_chests/')
                    ? this.getChestOpenCandidates().find(candidate => candidate.hrid === itemHrid)
                    : null;
                const itemIcon = document.createElement('div');
                const iconHref = chestCandidate
                    ? MWI_Calculator_Utils.getIconHrefByItemHrid(chestCandidate.chestHrid)
                    : MWI_Calculator_Utils.getIconHrefByItemHrid(itemHrid);
                const svg = MWI_Calculator_Utils.createIconSvg(iconHref);
                itemIcon.appendChild(svg);
                // 物品名称
                const itemName = document.createElement('span');
                itemName.textContent = chestCandidate ? chestCandidate.name : MWI_Calculator_I18n.getItemName(itemHrid);
                itemName.style.marginLeft = '2px';
                resultItem.appendChild(itemIcon);
                resultItem.appendChild(itemName);
                // 悬停高亮
                resultItem.addEventListener('mouseenter', () => {
                    resultItem.style.background = '#4a4c6a';
                });
                resultItem.addEventListener('mouseleave', () => {
                    resultItem.style.background = 'transparent';
                });
                resultItem.addEventListener('click', () => onItemSelect(itemHrid));
                searchResults.appendChild(resultItem);
            });
        }
        // 添加物品并重置搜索组件（包含itemHrid获取和判空）
        static addItemAndResetItemSearchComponent(itemSearchInput, countInput, searchResults) {
            const InputValue = itemSearchInput.value.trim();
            // 如果InputValue是纯数字，则视为从特定角色加载数据
            if (/^\d+$/.test(InputValue)) {
                const characterID = parseInt(InputValue, 10);
                MWI_Calculator_Calculator.importCalculatorData(characterID);
                return;
            }
            let itemHrid = MWI_Calculator_I18n.getItemHridByName(InputValue);
            if (!itemHrid) {
                // 「开箱-X宝箱」虚拟物品：显示名不在 itemNames 字典，按候选名匹配后添加虚拟目标
                const chestCandidate = this.getChestOpenCandidates()
                    .find(candidate => candidate.name === InputValue);
                if (!chestCandidate) return;
                this.addTargetChestOpenItem(chestCandidate.hrid);
            }
            else {
                this.addTargetItem(itemHrid, parseInt(countInput.value, 10) || 1);
            }
            itemSearchInput.value = '';
            countInput.value = '1';
            searchResults.style.display = 'none';
        }
        // 相邻整数随机取整模型：整数消耗无随机余量，非整数按单侧99.9%上界备料。
        static getMaterialBudget(mean, times, variance = 0) {
            if (times <= 0 || mean <= 0) return 0;
            const expected = mean * times;
            if (variance <= 0) return expected;
            return Math.min(times * Math.ceil(mean),
                Math.ceil(expected + 3.090232306167813 * Math.sqrt(times * variance)));
        }
        static setMaterialPlanningMode(mode) {
            if (!['redundant', 'limit'].includes(mode) || mode === this.materialPlanningMode) return;
            this.materialPlanningMode = mode;
            // 丢弃旧模式购买跳转缓存，后续按新缺口填入。
            this.marketAutoFillTarget = null;
            if (this.renderTimeout) {
                clearTimeout(this.renderTimeout);
                this.renderTimeout = null;
            }
            this.renderItemsDisplay();
        }
        static createMaterialPlanningModeSelector() {
            const selector = document.createElement('div');
            selector.style.cssText = 'display:flex;align-items:center;background:#2c2e45;border-radius:4px;padding:4px;margin:2px';
            const label = document.createElement('span');
            selector.className = 'mwi-planning-selector';
            label.className = 'mwi-planning-label';
            label.textContent = MWI_Calculator_I18n.isChinese() ? '备料计算' : 'Material planning';
            label.title = label.textContent;
            label.style.cssText = 'flex:0 0 auto;white-space:nowrap;color:#fff;margin:0 6px 0 2px';
            selector.appendChild(label);
            const buttons = {};
            const update = () => Object.entries(buttons).forEach(([mode, button]) => {
                const selected = this.materialPlanningMode === mode;
                button.style.background = selected ? '#1976D2' : '#6B7280';
                button.setAttribute('aria-pressed', String(selected));
            });
            [['redundant', '冗余', 'Buffered'], ['limit', '极限', 'Lean']].forEach(([mode, zh, en]) => {
                const button = document.createElement('button');
                button.type = 'button';
                button.textContent = MWI_Calculator_I18n.isChinese() ? zh : en;
                button.style.cssText = 'flex:1;color:#fff;border:none;border-radius:4px;padding:4px;margin:2px;cursor:pointer';
                button.addEventListener('click', () => {
                    this.setMaterialPlanningMode(mode);
                    update();
                });
                buttons[mode] = button;
                selector.appendChild(button);
            });
            update();
            return selector;
        }
        // 创建建筑获取方式枚举（独立于建筑添加控件）
        static createHouseAcquisitionModeSelector() {
            const modeSelector = document.createElement('div');
            modeSelector.style.background = MWI_Calculator_UITheme.surface;
            modeSelector.style.borderRadius = '4px';
            modeSelector.style.padding = '4px';
            modeSelector.style.margin = '2px';
            modeSelector.style.display = 'flex';
            const modeButtons = {};
            const updateModeButtons = () => Object.entries(modeButtons).forEach(([mode, button]) => {
                const selected = MWI_Calculator_Calculator.houseAcquisitionMode === mode;
                button.style.background = selected ? (mode === 'craft' ? '#1976D2' : '#F2B01E') : '#6B7280';
            });
            [['craft', '制作', 'Craft'], ['buy', '购买', 'Buy']].forEach(([mode, zh, en]) => {
                const button = document.createElement('button');
                button.type = 'button';
                button.textContent = MWI_Calculator_I18n.isChinese() ? zh : en;
                button.style.flex = '1';
                button.style.background = '#6B7280';
                button.style.color = MWI_Calculator_UITheme.onAction;
                button.style.border = 'none';
                button.style.borderRadius = '4px';
                button.style.padding = '4px';
                button.style.margin = '2px';
                button.style.cursor = 'pointer';
                button.addEventListener('click', () => {
                    MWI_Calculator_Calculator.houseAcquisitionMode = mode;
                    updateModeButtons();
                });
                modeButtons[mode] = button;
                modeSelector.appendChild(button);
            });
            updateModeButtons();
            return modeSelector;
        }
        static isIronCowMode() {
            const gameObject = MWI_Calculator.gameObject;
            const gameMode = String(
                gameObject?.state?.character?.gameMode ??
                gameObject?.props?.character?.gameMode ??
                MWI_Calculator.initClientData?.character?.gameMode ??
                MWI_Calculator.characterGameMode ?? ''
            ).toLowerCase();
            return gameMode === 'ironcow' || gameMode === 'legacy_ironcow';
        }
        // 创建房屋选择区域
        static createHouseRoomSelectionComponent() {
            const HouseRoomSelectionComponent = document.createElement('div');
            HouseRoomSelectionComponent.style.background = MWI_Calculator_UITheme.surface;
            HouseRoomSelectionComponent.style.border = 'none';
            HouseRoomSelectionComponent.style.borderRadius = '4px';
            HouseRoomSelectionComponent.style.padding = '4px';
            HouseRoomSelectionComponent.style.margin = '2px';
            HouseRoomSelectionComponent.style.display = 'flex';
            HouseRoomSelectionComponent.style.flexDirection = 'column';
            const controls = document.createElement('div');
            controls.style.display = 'flex';
            controls.style.width = '100%';
            // 下拉菜单
            const dropdown = MWI_Calculator_Calculator.createHouseRoomTypeDropdown();
            // 等级输入框
            const levelInput = document.createElement('input');
            levelInput.type = 'number';
            levelInput.min = '1';
            levelInput.max = '8';
            levelInput.step = '1';
            levelInput.value = '1';
            levelInput.placeholder = (MWI_Calculator_I18n.isChinese()) ? '等级' : 'Level';
            levelInput.style.background = '#dde2f8';
            levelInput.style.color = '#000000';
            levelInput.style.border = 'none';
            levelInput.style.borderRadius = '4px';
            levelInput.style.padding = '4px';
            levelInput.style.margin = '2px';
            Object.assign(levelInput.style, MWI_Calculator_UIStyles.quantityInput);
            // 添加按钮
            const addListButton = document.createElement('button');
            addListButton.textContent = (MWI_Calculator_I18n.isChinese()) ? '添加' : 'Add';
            addListButton.style.background = '#4CAF50';
            addListButton.style.color = MWI_Calculator_UITheme.onAction;
            addListButton.style.border = 'none';
            addListButton.style.borderRadius = '4px';
            addListButton.style.padding = '4px';
            addListButton.style.margin = '2px';
            addListButton.style.width = '35px';
            addListButton.style.cursor = 'pointer';
            // 绑定事件
            MWI_Calculator_Calculator.bindHouseRoomSelectionComponentEvents(dropdown, levelInput, addListButton);
            controls.appendChild(dropdown);
            controls.appendChild(levelInput);
            controls.appendChild(addListButton);
            MWI_Calculator_Calculator.compactSelectionControls(controls);
            HouseRoomSelectionComponent.appendChild(controls);
            return HouseRoomSelectionComponent;
        }
        static addAllHouseRooms(level = 1) {
            if (!this.canUseCharacterData()) return;
            const houseRoomDetailMap = MWI_Calculator.initClientData?.houseRoomDetailMap;
            if (!houseRoomDetailMap) return;
            const normalizedLevel = Math.min(8, Math.max(1, parseInt(level, 10) || 1));
            let addedCount = 0;
            Object.values(houseRoomDetailMap).forEach(houseRoom => {
                if (!houseRoom?.hrid) return;
                const existing = MWI_Calculator_Calculator.targetItemsMap.get(houseRoom.hrid);
                if (existing) {
                    existing.count = normalizedLevel;
                    existing.updateDisplayElement();
                }
                else {
                    MWI_Calculator_Calculator.targetItemsMap.set(houseRoom.hrid, new TargetHouseRoom(houseRoom.hrid, normalizedLevel));
                }
                addedCount++;
            });
            if (addedCount > 0) MWI_Calculator_Calculator.saveAndScheduleRender();
        }
        // 创建房屋类型下拉菜单
        static createHouseRoomTypeDropdown() {
            // 创建容器
            const dropdown = document.createElement('div');
            dropdown.style.display = 'flex';
            dropdown.style.minWidth = '20px';
            dropdown.style.flex = '1';
            dropdown.style.position = 'relative';
            // 选中项显示区
            const selected = document.createElement('div');
            selected.style.background = MWI_Calculator_UITheme.heading;
            selected.style.color = MWI_Calculator_UITheme.onAction;
            selected.style.border = 'none';
            selected.style.borderRadius = '4px';
            selected.style.paddingLeft = '4px';
            selected.style.margin = '2px';
            selected.style.minWidth = '40px';
            selected.style.flex = '1';
            selected.style.cursor = 'pointer';
            selected.style.display = 'flex';
            selected.style.alignItems = 'center';
            // 下拉菜单列表
            const list = document.createElement('div');
            list.style.background = MWI_Calculator_UITheme.surface;
            list.style.border = 'none';
            list.style.borderRadius = '4px';
            list.style.padding = '4px';
            list.style.margin = '2px';
            list.style.width = '150px';
            list.style.maxHeight = '335px';
            list.style.overflowY = 'auto';
            list.style.zIndex = '1000';
            list.style.display = 'none';
            list.style.position = 'absolute';
            list.style.left = '0px';
            list.style.top = '32px';
            const HouseRoomTypeOptions = MWI_Calculator_Calculator.createHouseRoomTypeOptions(selected, dropdown);
            HouseRoomTypeOptions.forEach(optionItem => { list.appendChild(optionItem); });
            selected.textContent = MWI_Calculator_I18n.isChinese() ? '选择房屋' : 'Select house';
            dropdown.appendChild(selected);
            dropdown.appendChild(list);
            // 点击展开/收起
            selected.addEventListener('click', (e) => {
                e.stopPropagation();
                MWI_Calculator_Calculator.toggleCalculatorDropdown(list);
            });
            MWI_Calculator_Calculator.registerCalculatorDropdown(dropdown, list);
            return dropdown;
        }
        // 创建房屋类型选项
        static createHouseRoomTypeOptions(selected, dropdown) {
            const houseRoomDetailMap = MWI_Calculator.initClientData?.houseRoomDetailMap;
            if (!houseRoomDetailMap) {
                return [];
            }
            const allOption = document.createElement('div');
            allOption.style.borderBottom = '1px solid #98a7e9';
            allOption.style.borderRadius = '4px';
            allOption.style.padding = '4px';
            allOption.style.alignItems = 'center';
            allOption.style.display = 'flex';
            allOption.style.cursor = 'pointer';
            allOption.textContent = MWI_Calculator_I18n.isChinese() ? '所有房屋' : 'All houses';
            allOption.dataset.houseRoomHrid = '__all_house_rooms__';
            allOption.addEventListener('mouseenter', () => { allOption.style.background = '#4a4c6a'; });
            allOption.addEventListener('mouseleave', () => { allOption.style.background = 'transparent'; });
            allOption.addEventListener('click', (event) => {
                event.stopPropagation();
                selected.textContent = allOption.textContent;
                dropdown.dataset.houseRoomHrid = '__all_house_rooms__';
                allOption.parentElement.style.display = 'none';
            });
            const roomOptions = Object.values(houseRoomDetailMap)
                .sort((a, b) => (a.sortIndex ?? 9999) - (b.sortIndex ?? 9999))
                .map(houseRoomDetail => {
                const optionItem = document.createElement('div');
                optionItem.style.borderBottom = '1px solid #98a7e9';
                optionItem.style.borderRadius = '4px';
                optionItem.style.padding = '4px';
                optionItem.style.alignItems = 'center';
                optionItem.style.display = 'flex';
                optionItem.style.cursor = 'pointer';
                // 房屋房间图标
                const houseRoomIcon = document.createElement('div');
                const iconHref = MWI_Calculator_Utils.getIconHrefBySkillHrid(houseRoomDetail.skillHrid);
                const svg = MWI_Calculator_Utils.createIconSvg(iconHref);
                houseRoomIcon.appendChild(svg);
                // 房屋房间名称
                const houseRoomName = document.createElement('span');
                houseRoomName.textContent = MWI_Calculator_I18n?.getName(houseRoomDetail.hrid, "houseRoomNames") || houseRoomDetail.hrid;
                houseRoomName.style.marginLeft = '2px';
                houseRoomName.style.whiteSpace = 'nowrap';
                houseRoomName.style.overflow = 'hidden';
                optionItem.appendChild(houseRoomIcon);
                optionItem.appendChild(houseRoomName);
                optionItem.addEventListener('click', () => {
                    selected.innerHTML = '';
                    const selectedIcon = houseRoomIcon.cloneNode(true);
                    selected.appendChild(selectedIcon);
                    const selectedName = houseRoomName.cloneNode(true);
                    selectedName.style.color = MWI_Calculator_UITheme.onAction;
                    selected.appendChild(selectedName);
                    dropdown.dataset.houseRoomHrid = houseRoomDetail.hrid;
                    optionItem.parentElement.style.display = 'none';
                });
                // 悬停高亮
                optionItem.addEventListener('mouseenter', () => {
                    optionItem.style.background = '#4a4c6a';
                });
                optionItem.addEventListener('mouseleave', () => {
                    optionItem.style.background = 'transparent';
                });
                optionItem.dataset.houseRoomHrid = houseRoomDetail.hrid;
                return optionItem;
            });
            return [allOption, ...roomOptions];
        }
        // 绑定房屋选择相关事件
        static bindHouseRoomSelectionComponentEvents(dropdown, levelInput, addListButton) {
            // 输入框获得焦点时全选内容
            levelInput.addEventListener('focus', function () {
                setTimeout(() => {
                    levelInput.select();
                }, 0);
            });
            // 添加按钮事件
            addListButton.addEventListener('click', () => {
                const houseRoomHrid = dropdown.dataset.houseRoomHrid;
                const level = parseInt(levelInput.value) || 1;
                if (houseRoomHrid === '__all_house_rooms__') {
                    MWI_Calculator_Calculator.addAllHouseRooms(level);
                    return;
                }
                if (!houseRoomHrid) return;
                MWI_Calculator_Calculator.updateTargetItem(houseRoomHrid, level);
            });
        }
        // 渲染物品列表
        static renderItemsDisplay() {
            if (!this.isPanelVisible()) { this.renderDirty = true; return; }
            MWI_Calculator.resyncItemsFromGameState();
            const previous = MWI_Calculator_ActionDetailPlus.renderRecipeCache;
            MWI_Calculator_ActionDetailPlus.renderRecipeCache = new Map();
            this.renderingVisible = true;
            try { this.renderVisibleItems(); this.renderDirty = false; }
            finally {
                this.renderingVisible = false;
                MWI_Calculator_ActionDetailPlus.renderRecipeCache = previous;
            }
        }
        static renderVisibleItems() {
            const targetGroups = this.groupItems(this.targetItemsMap.values());
            MWI_Calculator_Calculator.targetItemCategoryMap.forEach((category) => {
                category.updateDisplayElement(targetGroups.get(category.categoryHrid) || []);
            });
            // 这里只需要新增或更新，删除在targetItems变动时进行处理
            MWI_Calculator_Calculator.itemCategoryList.forEach(categoryHrid => {
                const details = MWI_Calculator_Calculator.targetItemDetailsMap.get(categoryHrid);
                let lastElement = details.querySelector('summary');
                let itemCount = 0;
                (targetGroups.get(categoryHrid) || []).forEach(targetItem => {
                    if (!targetItem.displayElement) {
                        MWI_Calculator_Calculator.createTargetItemDisplayElement(targetItem);
                        lastElement.insertAdjacentElement('afterend', targetItem.displayElement);
                    }
                    targetItem.updateDisplayElement();
                    lastElement = targetItem.displayElement;
                    itemCount++;
                });
                if (details.hidden !== (itemCount === 0)) details.hidden = itemCount === 0;
            });
            // 先同步拥有数量并评估预警勾选，缺口计算才能使用最新参与状态
            this.updateAppliedPresetRows();
            const inventoryMap = MWI_Calculator_ItemsMap.getInventoryMap();
            const totalNeeds = MWI_Calculator_Calculator.calculateAllRequiredItems(new Map());
            const downgradeItems = new Map();
            const inheritItems = new Map();
            const remainNeeds = this.calculateAllRequiredItems(inventoryMap, {
                enhancedInventory: MWI_Calculator_ItemsMap.getEnhancedInventoryMap(), downgradeItems, inheritItems
            });
            this.renderDowngradeItems(downgradeItems);
            this.renderDowngradeItems(inheritItems, 'inherit');
            // 移除不存在的物品
            [...MWI_Calculator_Calculator.requiredItemsMap.keys()].forEach(itemHrid => {
                if (!totalNeeds.has(itemHrid)) {
                    MWI_Calculator_Calculator.requiredItemsMap.get(itemHrid)?.removeDisplayElement();
                    MWI_Calculator_Calculator.requiredItemsMap.delete(itemHrid);
                }
            });
            [...totalNeeds.keys()].forEach(itemHrid => {
                const item = MWI_Calculator_Calculator.requiredItemsMap.get(itemHrid);
                if (item) {
                    item.count = totalNeeds.get(itemHrid) || 0;
                    item.shortageCount = remainNeeds.get(itemHrid) || 0;
                    item.overflowCount = inventoryMap.get(itemHrid) || 0;
                }
                else {
                    MWI_Calculator_Calculator.requiredItemsMap.set(itemHrid, new RequiredItem(itemHrid, totalNeeds.get(itemHrid) || 0, remainNeeds.get(itemHrid) || 0, inventoryMap.get(itemHrid) || 0));
                }
            });
            const requiredGroups = this.groupItems(this.requiredItemsMap.values());
            MWI_Calculator_Calculator.itemCategoryList.forEach(categoryHrid => {
                const shortageDetails = MWI_Calculator_Calculator.shortageItemDetailsMap.get(categoryHrid);
                const requiredDetails = MWI_Calculator_Calculator.requiredItemDetailsMap.get(categoryHrid);
                let lastShortageElement = shortageDetails.querySelector('summary');
                let lastRequiredElement = requiredDetails.querySelector('summary');
                let shortageItemCount = 0;
                let requiredItemCount = 0;
                const categoryItems = requiredGroups.get(categoryHrid) || [];
                categoryItems.forEach(requiredItem => {
                    if (!requiredItem.shortageDisplayElement) {
                        MWI_Calculator_Calculator.createShortageItemDisplayElement(requiredItem);
                        lastShortageElement.insertAdjacentElement('afterend', requiredItem.shortageDisplayElement);
                    }
                    if (!requiredItem.requiredDisplayElement) {
                        MWI_Calculator_Calculator.createRequiredItemDisplayElement(requiredItem);
                        lastRequiredElement.insertAdjacentElement('afterend', requiredItem.requiredDisplayElement);
                    }
                    requiredItem.updateDisplayElement();
                    lastShortageElement = requiredItem.shortageDisplayElement;
                    // 货币代币缺口下方折算显示对应宝箱还需数量
                    lastShortageElement = this.updateTokenChestRow(requiredItem, lastShortageElement);
                    lastRequiredElement = requiredItem.requiredDisplayElement;
                    shortageItemCount += requiredItem.shortageCount > 0 ? 1 : 0;
                    requiredItemCount++;
                });
                this.shortageClocks.get(categoryHrid)?.sync(categoryItems, shortageItemCount);
                if (shortageDetails.hidden !== (shortageItemCount === 0)) shortageDetails.hidden = shortageItemCount === 0;
                if (requiredDetails.hidden !== (requiredItemCount === 0)) requiredDetails.hidden = requiredItemCount === 0;
            });
            MWI_Calculator_ShortageClock.refreshAll();
        }
        // 代币缺口下方显示待开箱和缺少的宝箱数量。
        // 返回缺口清单中新的尾行元素（宝箱行或原代币行），保证后续缺口行插在其后。
        static updateTokenChestRow(requiredItem, lastElement) {
            const { pair, shortage, perChest, total, owned, toOpen, need } = this.getTokenChestPlan(requiredItem);
            if (!(total > 0)) {
                requiredItem.chestRowElement?.remove();
                requiredItem.chestRowElement = null;
                requiredItem.chestRowSpan = null;
                return lastElement;
            }
            // 宝箱仍有缺口时，代币尚不能通过现有库存补齐，不标记为绿色。
            if (need > 0) requiredItem.shortageDisplayElement.style.background = '';
            const zh = MWI_Calculator_I18n.isChinese();
            const chestName = MWI_Calculator_I18n.getItemName(pair.chestHrid);
            const labels = zh ? ['待开箱', '缺少'] : ['To open', 'Missing'];
            if (!requiredItem.chestRowElement) {
                const element = document.createElement('div');
                element.classList.add('mwi-token-chest-row');
                element.style.marginLeft = '16px';
                element.style.opacity = '0.85';
                requiredItem.chestRowSpan = labels.map((label, index) => {
                    const displayItem = {
                        itemHrid: pair.chestHrid,
                        iconHref: MWI_Calculator_Utils.getIconHrefByItemHrid(pair.chestHrid),
                        displayName: chestName,
                        navigationKind: index === 0 ? 'pending-chest' : 'missing-chest',
                        sourceItemHrid: requiredItem.itemHrid,
                    };
                    this.createShortageItemDisplayElement(displayItem, null);
                    const name = displayItem.itemJumpButton.querySelector('span');
                    const itemContainer = displayItem.itemJumpButton.firstElementChild;
                    // 紧凑排列：└待开箱/└缺少 → 宝箱图标 → 数量。
                    itemContainer.insertBefore(name, itemContainer.firstChild);
                    Object.assign(name.style, { flex: '0 0 auto', marginLeft: '0',
                        whiteSpace: 'nowrap', overflow: 'visible', textOverflow: 'clip' });
                    // 左侧文字保持原位，图标相对整行居中，数量贴齐右边缘。
                    const row = displayItem.shortageDisplayElement;
                    row.style.position = 'relative';
                    itemContainer.style.width = '100%';
                    itemContainer.style.position = 'static';
                    displayItem.itemJumpButton.style.flex = '1 1 auto';
                    displayItem.itemJumpButton.style.position = 'static';
                    const icon = name.nextElementSibling;
                    Object.assign(icon.style, { position: 'absolute', left: '50%', top: '50%',
                        transform: 'translate(-50%, -50%)', marginLeft: '0' });
                    displayItem.shortageSpan.parentElement.style.marginLeft = 'auto';
                    displayItem.shortageSpan.style.textAlign = 'right';
                    displayItem.itemJumpButton.title = index === 0
                        ? (zh ? '添加' + chestName + '-开箱到战利品' : 'Add ' + chestName + '-Open to Loot')
                        : chestName;
                    const cursor = index === 0 ? 'pointer' : 'default';
                    row.style.cursor = cursor;
                    displayItem.itemJumpButton.style.cursor = cursor;
                    itemContainer.style.cursor = cursor;
                    // 数字区域也使用同一规则，按钮内的点击由原处理器处理，避免重复添加。
                    row.addEventListener('click', event => {
                        if (!displayItem.itemJumpButton.contains(event.target)) this.navigateShortageItem(displayItem);
                    });
                    element.appendChild(displayItem.shortageDisplayElement);
                    return { count: displayItem.shortageSpan, name,
                        element: displayItem.shortageDisplayElement };
                });
                requiredItem.chestRowElement = element;
            }
            [toOpen, need].forEach((count, index) => {
                const row = requiredItem.chestRowSpan[index];
                const text = index === 0
                    ? MWI_Calculator_Utils.formatNumber(toOpen) + '/' + MWI_Calculator_Utils.formatNumber(owned)
                    : MWI_Calculator_Utils.formatNumber(count);
                const name = `└${labels[index]}`;
                if (row.count.textContent !== text) row.count.textContent = text;
                if (row.name.textContent !== name) row.name.textContent = name;
                row.element.style.display = index === 1 && count === 0 ? 'none' : 'flex';
                row.element.style.background = index === 0 ? MWI_Calculator_UITheme.activeHeading : '';
            });
            const title = `缺口 ${MWI_Calculator_Utils.formatNumber(shortage)} ÷ ${perChest}/箱 - 现有宝箱，向上取整`;
            if (requiredItem.chestRowElement.title !== title) requiredItem.chestRowElement.title = title;
            lastElement.insertAdjacentElement('afterend', requiredItem.chestRowElement);
            return requiredItem.chestRowElement;
        }
        //#region 制作页护符卡片制作缺口角标（仅战斗类护符）
        // 战斗类护符判定：5 种战斗风格各级护符（基础/高级/专家/大师/大师品级）。
        static isCombatCharmItemHrid(itemHrid) {
            return /\/items\/[a-z0-9_]*_(stamina|intelligence|attack|defense|magic|melee|ranged)_charm$/.test(itemHrid || '');
        }
        // 制作 1 个战斗护符所需上一级护符数量：inputs 数量已含工匠茶减免（calculateActionDetail
        // 对 crafting 统一处理），升级基底固定 1 个；总需求向上取整（如材料 7.1 + 基底 1 = 8.1 → 9）。
        // 拥有数为上一级护符全强化档位总数。返回 { owned, need, title } 或 null（无配方/无护符材料）。
        static getCharmCraftShortage(itemHrid) {
            if (!this.isCombatCharmItemHrid(itemHrid)) return null;
            const recipe = MWI_Calculator_ActionDetailPlus.tryGetRecipe(itemHrid);
            if (!recipe) return null;
            let materialHrid = null;
            let materialCount = 0;
            let hasBase = false;
            for (const input of recipe.inputs) {
                if (input.isUpgradeBase) { hasBase = true; materialHrid = input.itemHrid; continue; }
                if (this.isCombatCharmItemHrid(input.itemHrid)) {
                    materialCount += input.count || 0;
                    materialHrid = input.itemHrid;
                }
            }
            if (!materialHrid || !(materialCount > 0)) return null;
            const exact = materialCount + (hasBase ? 1 : 0);
            const need = Math.ceil(exact);
            const owned = MWI_Calculator_ItemsMap.getTotalOwnedCount(materialHrid);
            const title = `制作 1 个需 ${need} 个${MWI_Calculator_I18n.getItemName(materialHrid)}`
                + `（材料 ${Math.round(materialCount * 100) / 100}${hasBase ? ' + 升级基底 1' : ''} = ${Math.round(exact * 100) / 100}，向上取整），拥有 ${owned}`;
            return { owned, need, title };
        }
        // 制作页会同时保留各分类网格。仅从当前护符页签的可见网格取直接子卡片。
        static getCraftCharmCards() {
            if (MWI_Calculator.gameObject?.state?.navTarget !== 'crafting') return [];
            const host = document.querySelector('[class*="GatheringProductionSkillPanel_tabsComponentContainer"]');
            if (!host) return [];
            // 切换分类可能只改变 TabPanel_hidden，在制作页签内部监听属性即可。
            this.charmShortageObserver?.observe(host, {
                subtree: true, attributes: true, attributeFilter: ['class', 'hidden', 'aria-hidden']
            });
            const key = Object.keys(host).find(k => k.startsWith('__reactProps$'));
            const tabKey = key && host[key]?.children?.props?.tabKey;
            if (tabKey && tabKey !== '/action_categories/crafting/charm') return [];
            const grid = host.querySelector('[class*="TabPanel_tabPanel"]:not([class*="TabPanel_hidden"]) > [class*="SkillActionGrid_skillActionGrid"]');
            if (!grid || grid.closest('[hidden], [aria-hidden="true"], [class*="TabsComponent_hidden"], [class*="TabPanel_hidden"]')
                || !grid.getClientRects().length) return [];
            return grid.querySelectorAll(':scope > [class*="SkillAction_skillAction"]');
        }
        static ensureCharmShortageBadge(card, itemHrid) {
            let badge = card.querySelector(':scope > [data-mwi-craft-shortage]');
            if (!badge || badge.dataset.mwiCraftShortage !== itemHrid) {
                badge?.remove();
                badge = document.createElement('div');
                badge.dataset.mwiCraftShortage = itemHrid;
                badge.style.cssText = 'position:absolute;left:4px;bottom:4px;z-index:5;padding:1px 5px;'
                    + 'border-radius:4px;font-size:12px;font-weight:700;line-height:16px;color:#fff;background:#eb3f3f;pointer-events:none';
                if (getComputedStyle(card).position === 'static') card.style.position = 'relative';
                card.appendChild(badge);
            }
            return badge;
        }
        // 扫描制作页护符卡片并维护左下角制作缺口角标；离开护符页签时残留角标一并清理。
        static updateCraftCharmShortageOverlays() {
            const seen = new Set();
            for (const card of this.getCraftCharmCards()) {
                // 仅匹配卡片产物图标，按游戏配方分类复核，不依赖界面语言或附近的物品文字。
                const use = card.querySelector(':scope > [class*="SkillAction_iconContainer"] [class*="SkillAction_icon_"] svg use');
                if (!use) continue;
                const href = use.getAttribute('href') || use.getAttributeNS('http://www.w3.org/1999/xlink', 'href')
                    || use.getAttribute('xlink:href') || '';
                const id = href.split(/[#/]/).pop();
                const itemHrid = '/items/' + id;
                if (!this.isCombatCharmItemHrid(itemHrid)) continue;
                const action = MWI_Calculator.initClientData?.actionDetailMap?.['/actions/crafting/' + id];
                if (action?.category !== '/action_categories/crafting/charm') continue;
                const shortage = this.getCharmCraftShortage(itemHrid);
                if (!shortage) continue;
                const badge = this.ensureCharmShortageBadge(card, itemHrid);
                const text = `${shortage.owned}/${shortage.need}`;
                if (badge.textContent !== text) badge.textContent = text;
                const color = shortage.owned >= shortage.need ? MWI_Calculator_UITheme.activeHeading : MWI_Calculator_UITheme.danger;
                if (badge.style.background !== color) badge.style.background = color;
                if (badge.title !== shortage.title) badge.title = shortage.title;
                seen.add(badge);
            }
            for (const badge of document.querySelectorAll('[data-mwi-craft-shortage]')) {
                if (!seen.has(badge)) badge.remove();
            }
        }
        static scheduleCharmShortageUpdate() {
            if (this.charmShortageTimer) return;
            this.charmShortageTimer = setTimeout(() => {
                this.charmShortageTimer = 0;
                try {
                    // 计算器页签未激活期间物品增量只标 dirty 不入库；刷新角标前先从游戏实时背包重建，
                    // 避免制作消耗/产出后角标数量陈旧
                    MWI_Calculator.resyncItemsFromGameState();
                    this.updateCraftCharmShortageOverlays();
                }
                catch (error) { console.warn('[MWI_Calculator] 护符制作缺口角标更新失败', error); }
            }, 200);
        }
        static initCraftCharmShortageObserver() {
            if (this.charmShortageObserver) return;
            this.charmShortageObserver = new MutationObserver(() => this.scheduleCharmShortageUpdate());
            this.charmShortageObserver.observe(document.body, { childList: true, subtree: true });
            this.scheduleCharmShortageUpdate();
        }
        //#endregion
        // 创建目标物品元素
        static createTargetItemDisplayElement(targetItem) {
            const { container, itemContainer, leftDiv, rightDiv } = MWI_Calculator_Calculator.createBaseItemDisplayItem(targetItem);
            const needCalcCheckbox = document.createElement('input');
            needCalcCheckbox.type = 'checkbox';
            container.prepend(needCalcCheckbox);
            needCalcCheckbox.addEventListener('change', () => {
                targetItem.needCalc = needCalcCheckbox.checked;
                MWI_Calculator_Calculator.saveAndScheduleRender();
            });
            // 拥有数量
            const ownedSpan = document.createElement('span');
            ownedSpan.style.padding = '4px 1px';
            ownedSpan.style.marginLeft = '4px';
            // 斜杠分隔符
            const slash = document.createElement('span');
            slash.textContent = "/";
            slash.style.padding = '4px 1px';
            // 可编辑的需求数量输入框
            const targetInput = document.createElement('input');
            targetInput.type = 'text';
            targetInput.placeholder = targetItem.itemHrid?.startsWith('/open_chests/') ? '开箱数' : '需求';
            if (targetItem.itemHrid?.startsWith('/open_chests/')) targetInput.style.textAlign = 'right';
            targetInput.style.background = '#dde2f8';
            targetInput.style.color = '#000000';
            targetInput.style.border = 'none';
            targetInput.style.borderRadius = '4px';
            targetInput.style.padding = '4px';
            targetInput.style.margin = '2px';
            Object.assign(targetInput.style, MWI_Calculator_UIStyles.quantityInput);
            // 绑定输入事件
            targetInput.addEventListener('input', function () {
                // 清理非数字字符
                this.value = this.value.replace(/(?!^)-|[^\d-]/g, '');
                const newCount = parseInt(this.value) || 0;
                MWI_Calculator_Calculator.updateTargetItem(targetItem.itemHrid, newCount);
            });
            // 输入框获得焦点时全选内容
            targetInput.addEventListener('focus', function () {
                setTimeout(() => {
                    targetInput.select();
                }, 0);
            });
            // 删除按钮
            const removeButton = document.createElement('button');
            MWI_Calculator_UI.styleDangerButton(removeButton);
            const iconHref = MWI_Calculator_Utils.getIconHrefByMiscHrid('remove');
            const removeSvg = MWI_Calculator_Utils.createIconSvg(iconHref);
            removeButton.appendChild(removeSvg);
            removeButton.addEventListener('click', () => {
                MWI_Calculator_Calculator.removeTargetItem(targetItem.itemHrid);
            });
            if (targetItem.itemHrid?.startsWith('/open_chests/')) {
                // 开箱行布局：要开的数量（输入框）在前，当前宝箱数（拥有）在后
                rightDiv.appendChild(targetInput);
                rightDiv.appendChild(slash);
                rightDiv.appendChild(ownedSpan);
            }
            else {
                rightDiv.appendChild(ownedSpan);
                rightDiv.appendChild(slash);
                rightDiv.appendChild(targetInput);
            }
            rightDiv.appendChild(removeButton);
            targetItem.displayElement = container;
            targetItem.needCalcCheckbox = needCalcCheckbox;
            targetItem.ownedSpan = ownedSpan;
            targetItem.targetInput = targetInput;
            leftDiv.remove();
            MWI_Calculator_UI.attachTargetLayout(container, itemContainer, rightDiv, ownedSpan, targetInput, removeButton);
            targetInput.addEventListener('input', () => MWI_Calculator_UI.scheduleTargetLayout(container));
        }
        static createDowngradeSection(sectionKey, titleText) {
            const details = document.createElement('details');
            details.className = 'mwi-downgrade-section';
            details.hidden = true;
            details.open = true;
            const summary = document.createElement('summary');
            summary.textContent = titleText;
            details.appendChild(summary);
            // 虚拟分类仅承载圆角底框，不增加分类标题或折叠操作。
            const itemsContainer = document.createElement('div');
            itemsContainer.className = 'mwi-downgrade-items';
            Object.assign(itemsContainer.style, MWI_Calculator_UIStyles.category);
            details.appendChild(itemsContainer);
            this[`${sectionKey}ItemsContainer`] = itemsContainer;
            this[`${sectionKey}Details`] = details;
            this[`${sectionKey}Rows`] = new Map();
            return details;
        }
        static renderDowngradeItems(items, sectionKey = 'downgrade') {
            const rows = this[`${sectionKey}Rows`];
            const details = this[`${sectionKey}Details`];
            const itemsContainer = this[`${sectionKey}ItemsContainer`];
            if (!details) return;
            // 继承行无需降级跳转，仅展示"强化将被继承"的信息。
            const isInherit = sectionKey === 'inherit';
            for (const [key, row] of rows) {
                if (!items.has(key)) { row.element.remove(); rows.delete(key); }
            }
            const sorted = [...items.entries()].sort(([, a], [, b]) =>
                MWI_Calculator_Utils.getSortIndexByItemHrid(a.itemHrid) - MWI_Calculator_Utils.getSortIndexByItemHrid(b.itemHrid)
                || a.itemHrid.localeCompare(b.itemHrid) || a.enhancementLevel - b.enhancementLevel);
            let previous = null;
            for (const [key, item] of sorted) {
                let row = rows.get(key);
                if (!row) {
                    // 复用缺口物品行，保持图标、名称、数量框及间距一致。
                    const displayItem = {
                        iconHref: MWI_Calculator_Utils.getIconHrefByItemHrid(item.itemHrid),
                        displayName: MWI_Calculator_I18n.getItemName(item.itemHrid),
                    };
                    // 显式交给集中规则处理降级跳转和继承行不响应。
                    displayItem.navigationKind = isInherit ? 'inherit' : 'downgrade';
                    displayItem.navigationItem = item;
                    this.createShortageItemDisplayElement(displayItem);
                    if (isInherit) {
                        displayItem.itemJumpButton.title = MWI_Calculator_I18n.isChinese()
                            ? '作为升级基底使用，强化等级将被继承' : 'Used as upgrade base; enhancement is inherited';
                    }
                    const element = displayItem.shortageDisplayElement;
                    element.classList.add('mwi-downgrade-item');
                    const label = displayItem.itemJumpButton.querySelector('span');
                    label.classList.add('mwi-downgrade-name');
                    const level = document.createElement('span');
                    level.className = 'mwi-downgrade-level';
                    level.textContent = `+${item.enhancementLevel}`;
                    const itemContainer = displayItem.itemJumpButton.firstElementChild;
                    // 图标固定、名称可收缩、等级按内容宽度保留；短名称不占满余宽。
                    itemContainer.style.display = 'flex';
                    itemContainer.style.justifyContent = 'flex-start';
                    itemContainer.style.textAlign = 'left';
                    itemContainer.firstElementChild.style.flex = '0 0 22px';
                    label.style.flex = '0 1 auto';
                    label.style.textAlign = 'left';
                    displayItem.itemJumpButton.style.justifyContent = 'flex-start';
                    displayItem.itemJumpButton.style.flex = '1 1 0';
                    level.style.flex = '0 0 auto';
                    level.style.maxWidth = 'none';
                    level.style.marginLeft = '2px';
                    level.style.whiteSpace = 'nowrap';
                    level.style.overflow = 'visible';
                    level.style.textOverflow = 'clip';
                    level.style.textAlign = 'left';
                    itemContainer.appendChild(level);
                    const quantity = displayItem.shortageSpan;
                    quantity.classList.add('mwi-downgrade-count');
                    row = { element, quantity };
                    rows.set(key, row);
                }
                const equippedNeeded = Math.max(0, item.count - MWI_Calculator_ItemsMap.getInventoryOnlyCount(item.itemHrid, item.enhancementLevel));
                const title = `${MWI_Calculator_I18n.getItemName(item.itemHrid)} +${item.enhancementLevel}`
                    + (isInherit ? '（作为升级基底，强化将被继承）' : '')
                    + (equippedNeeded > 0 ? `（其中 ${equippedNeeded} 件已装备，请先手动卸下）` : '');
                if (row.element.title !== title) row.element.title = title;
                const text = MWI_Calculator_Utils.formatNumber(item.count);
                if (row.quantity.textContent !== text) row.quantity.textContent = text;
                if (previous) {
                    if (previous.nextElementSibling !== row.element) previous.insertAdjacentElement('afterend', row.element);
                } else if (itemsContainer.firstElementChild !== row.element) {
                    itemsContainer.prepend(row.element);
                }
                previous = row.element;
            }
            details.hidden = sorted.length === 0;
        }
        //#region 特殊物品跳转规则（代币/精炼碎片、降级/继承、龙皮→巨龙星球、糖→熊）
        // 代币和精炼碎片的宝箱映射，供开箱搜索、跳转和数量折算共用。
        static getTokenChestDefs() {
            this.tokenChestDefs ||= [
                { token: ['奇幻代币', 'Chimerical Token'], chest: ['奇幻宝箱', 'Chimerical Chest'], perChest: 462, perChestMax: 726 },
                { token: ['阴森代币', 'Sinister Token'], chest: ['阴森宝箱', 'Sinister Chest'], perChest: 487.5, perChestMax: 767  },
                { token: ['秘法代币', 'Enchanted Token'], chest: ['秘法宝箱', 'Enchanted Chest'], perChest: 487.5, perChestMax: 847  },
                { token: ['海盗代币', 'Pirate Token'], chest: ['海盗宝箱', 'Pirate Chest'], perChest: 487.5, perChestMax: 877  },
                { token: ['星座代币', 'Constellation Token'], chest: ['星座宝箱', 'Constellation Chest'], perChest: 487.5, useDropTable: true },
                { token: ['阴森精炼碎片', 'Sinister Refinement Shard'], chest: ['阴森精炼宝箱', 'Sinister Refinement Chest'], perChest: 1.875, perChestMax: 1.875  },
                { token: ['奇幻精炼碎片', 'Chimerical Refinement Shard'], chest: ['奇幻精炼宝箱', 'Chimerical Refinement Chest'], perChest: 1.875, perChestMax: 1.875  },
                { token: ['秘法精炼碎片', 'Enchanted Refinement Shard'], chest: ['秘法精炼宝箱', 'Enchanted Refinement Chest'], perChest: 1.875, perChestMax: 1.875  },
                { token: ['海盗精炼碎片', 'Pirate Refinement Shard'], chest: ['海盗精炼宝箱', 'Pirate Refinement Chest'], perChest: 1.875, perChestMax: 1.875  },
                { token: ['星座精炼碎片', 'Constellation Refinement Shard'], chest: ['星座精炼宝箱', 'Constellation Refinement Chest'], perChest: 1.875, useDropTable: true },
            ].map(def => ({ ...def,
                tokenHrid: '/items/' + def.token[1].toLowerCase().replaceAll(' ', '_'),
                chestHrid: '/items/' + def.chest[1].toLowerCase().replaceAll(' ', '_')
            }));
            return this.tokenChestDefs;
        }
        // 同一物品可同时出现在必掉和额外掉落中，按各条概率累加期望产量。
        static getChestAverageYield(def) {
            const drops = MWI_Calculator.initClientData?.openableLootDropMap?.[def.chestHrid];
            if (!Array.isArray(drops)) return def.perChest;
            let average = 0;
            for (const drop of drops) {
                if (drop.itemHrid !== def.tokenHrid) continue;
                average += drop.dropRate * (Number(drop.minCount) + Number(drop.maxCount)) / 2;
            }
            return Number.isFinite(average) && average > 0 ? average : def.perChest;
        }
        // 代币/精炼碎片 → 宝箱映射（含每箱折合数量），非映射物品返回 null。
        static getTokenChestPair(itemHrid) {
            this.tokenChestCache ||= new Map();
            if (this.tokenChestCache.has(itemHrid)) return this.tokenChestCache.get(itemHrid);
            // 优先匹配稳定 ID，不依赖当前语言。
            const defs = this.getTokenChestDefs();
            const def = defs.find(d => d.tokenHrid === itemHrid)
                || defs.find(d => d.token.includes(MWI_Calculator_I18n.getItemName(itemHrid)));
            const pair = def ? { chestHrid: def.chestHrid,
                perChest: def.useDropTable ? this.getChestAverageYield(def) : def.perChest,
                perChestMax: def.perChestMax } : null;
            this.tokenChestCache.set(itemHrid, pair);
            return pair;
        }
        // 展示与点击共用一套折算：需开箱数向上取整，本次最多开现有库存。
        static getTokenChestPlan(requiredItem) {
            const pair = this.getTokenChestPair(requiredItem?.itemHrid);
            const shortage = Math.max(0, requiredItem?.shortageCount || 0);
            const perChest = pair
                ? (this.materialPlanningMode === 'limit' ? (pair.perChestMax ?? pair.perChest) : pair.perChest)
                : 0;
            const total = perChest > 0 ? Math.ceil(shortage / perChest) : 0;
            const owned = pair ? Math.max(0, MWI_Calculator_ItemsMap.getCount(pair.chestHrid)) : 0;
            return { pair, shortage, perChest, total, owned,
                toOpen: Math.min(total, owned), need: Math.max(0, total - owned) };
        }
        // 特殊规则命中后即结束；没有宝箱也不回退到市场或制作。
        static navigateShortageItem(item, onNavigate = null) {
            clearTimeout(this.shortageNavTimer);
            if (onNavigate) return onNavigate();
            if (item.navigationKind === 'inherit' || item.navigationKind === 'missing-chest') return false;
            if (item.navigationKind === 'pending-chest') return this.addPendingChestOpenTarget(item.itemHrid, item.sourceItemHrid);
            if (item.navigationKind === 'downgrade') return this.gotoDowngradeEnhancing(item.navigationItem);
            if (this.getTokenChestPair(item.itemHrid)) return this.gotoTokenChestInventory(item.itemHrid);
            if (this.houseAcquisitionMode === 'buy') return this.TryGotoMarketplaceByRequiredItem(item);
            const shopHrid = this.dungeonShopItemHrid(item.itemHrid);
            if (shopHrid) return this.gotoDungeonShop(shopHrid, item.shortageCount);
            // 平衡符文、无限符文等地下城商品按商店处理，其他符文仍不跳转。
            if (/^\/items\/[a-z0-9_]+_rune$/.test(item.itemHrid)) return false;
            if (item.itemHrid === '/items/explorers_compass') return this.gotoLabyrinthShop();
            if (item.itemHrid === '/items/dragon_hide') return this.gotoDragonPlanet();
            return this.TryGotoActionDetailByRequiredItem(item);
        }
        // 待开箱行：按当前缺口和实时库存添加本次需开的数量，重复点击更新，不累加。
        static addPendingChestOpenTarget(chestHrid, sourceItemHrid) {
            if (!this.canUseCharacterData()) return false;
            const requiredItem = this.requiredItemsMap.get(sourceItemHrid);
            const plan = this.getTokenChestPlan(requiredItem);
            if (plan.pair?.chestHrid !== chestHrid || !(plan.toOpen > 0)) return false;
            const count = plan.toOpen;
            const targetHrid = '/open_chests/' + chestHrid.split('/').pop();
            this.addTargetChestOpenItem(targetHrid, count);
            const category = this.targetItemsMap.get(targetHrid)?.categoryHrid;
            const details = this.targetItemDetailsMap.get(category);
            if (details) details.open = true;
            return true;
        }
        // 特殊附加按钮：糖→软糖熊，两种卷轴状态分别计算战斗次数。
        static getSpecialNavigationActions(item) {
            if (item.itemHrid !== '/items/sugar'
                && MWI_Calculator_I18n.getItemName(item.itemHrid) !== '糖') return [];
            return [
                { label: '熊', title: '无卷轴，77.7糖/软糖熊', perBear: 77.7, background: '#4CAF50' },
                { label: '熊', title: '战斗卷轴，86.7糖/软糖熊', perBear: 86.7, background: '#8d6e63' },
            ].map(option => ({ ...option, navigate: () => {
                const count = Math.ceil((item.shortageCount || 0) / option.perBear);
                this.gotoGummyBearCombat(count > 0 ? count : null);
            } }));
        }
        static gotoDowngradeEnhancing(item) {
            if (!this.canUseCharacterData()) return false;
            const game = MWI_Calculator.getGameObject() || MWI_Calculator.gameObject;
            if (this.normalizeCharacterID(game?.state?.character?.id) !== this.activeCharacterID) return false;
            // 使用游戏真实库存hash（含角色、库存位置、物品及强化等级），不猜测参数。
            for (const [hash, owned] of game?.state?.characterItemMap || []) {
                if (owned.itemHrid === item.itemHrid && owned.enhancementLevel === item.enhancementLevel
                    && owned.itemLocationHrid === '/item_locations/inventory' && owned.count > 0
                    && typeof game.handleEnhanceItem === 'function') {
                    game.handleEnhanceItem(hash);
                    return true;
                }
            }
            const equipped = [...(game?.state?.characterItemMap?.values() || [])].some(owned =>
                owned.itemHrid === item.itemHrid && owned.enhancementLevel === item.enhancementLevel && owned.count > 0
                && owned.itemLocationHrid !== '/item_locations/inventory' && MWI_Calculator_ItemsMap.isMaterialLocation(owned.itemLocationHrid));
            if (equipped) alert('该材料当前已装备，请先手动卸下，再点击进入强化界面。');
            else console.warn('[MWI_Calculator] 强化跳转目标已不在库存或游戏接口未就绪');
            return false;
        }
        // 只调整库存内部的滚动条，禁止 scrollIntoView 连带滚动游戏外层和整页。
        static revealInventoryItem(element) {
            const inventory = element?.closest('[class*="Inventory_inventory__"]');
            if (!inventory) return;
            for (let parent = element.parentElement; parent && inventory.contains(parent); parent = parent.parentElement) {
                if (parent.scrollHeight > parent.clientHeight
                    && /^(auto|scroll|overlay)$/.test(getComputedStyle(parent).overflowY)) {
                    const itemRect = element.getBoundingClientRect();
                    const parentRect = parent.getBoundingClientRect();
                    const top = parentRect.top + parent.clientTop;
                    const bottom = top + parent.clientHeight;
                    let delta = 0;
                    if (itemRect.top < top) delta = itemRect.top - top;
                    else if (itemRect.bottom > bottom) delta = itemRect.bottom - bottom;
                    if (delta) parent.scrollTop += delta;
                    return;
                }
                if (parent === inventory) break;
            }
        }
        // 代币跳转到现有宝箱的原生操作菜单，只展示菜单，不执行开箱。
        static gotoTokenChestInventory(itemHrid) {
            if (!this.canUseCharacterData()) return false;
            const pair = this.getTokenChestPair(itemHrid);
            if (!pair) return false;
            const game = MWI_Calculator.getGameObject() || MWI_Calculator.gameObject;
            if (this.normalizeCharacterID(game?.state?.character?.id) !== this.activeCharacterID) return false;
            const entry = [...(game?.state?.characterItemMap || [])].find(([, item]) =>
                item.itemHrid === pair.chestHrid && item.count > 0
                && item.itemLocationHrid === '/item_locations/inventory');
            if (!entry) return false;
            const [hash] = entry;
            const getInventoryFiber = () => {
                const element = document.querySelector('[class*="Inventory_inventory__"]');
                const key = Reflect.ownKeys(element || {}).find(key =>
                    typeof key === 'string' && key.startsWith('__reactFiber$'));
                let fiber = key ? element[key] : null;
                while (fiber) {
                    if (typeof fiber.stateNode?.inventoryTabChanged === 'function') return fiber;
                    fiber = fiber.return;
                }
                return null;
            };
            const inventory = getInventoryFiber()?.stateNode;
            const inventoryButton = this.calculatorMount?.buttons.find(button =>
                /^(库存|物品|inventory)$/i.test(button.textContent.trim()));
            if (!inventory || !inventoryButton) return false;
            inventoryButton.click();
            // 清除搜索、切回全部物品并展开分类，保证目标宝箱可见。
            inventory.setState({ itemFilterValue: '', itemFilter: null,
                inventoryTabKey: 'all', collapsedCategoryDict: {} }, () => {
                if (!this.canUseCharacterData()
                    || this.normalizeCharacterID(game.state?.character?.id) !== this.activeCharacterID
                    || !(game.state.characterItemMap.get(hash)?.count > 0)) return;
                const root = getInventoryFiber();
                const pending = root?.child ? [root.child] : [];
                const seen = new Set();
                while (pending.length && seen.size < 50000) {
                    const fiber = pending.pop();
                    if (!fiber || seen.has(fiber)) continue;
                    seen.add(fiber);
                    const host = fiber.stateNode;
                    if (host?.props?.hash === hash && typeof host.handleItemClicked === 'function') {
                        host.setState({ isActionMenuOpen: true, actionAmount: 1, isConfirmingSell: false }, () => {
                            const nodes = fiber.child ? [fiber.child] : [];
                            while (nodes.length) {
                                const node = nodes.pop();
                                if (node.stateNode?.nodeType === 1) {
                                    this.revealInventoryItem(node.stateNode);
                                    break;
                                }
                                if (node.child) nodes.push(node.child);
                                if (node.sibling) nodes.push(node.sibling);
                            }
                        });
                        return;
                    }
                    if (fiber.child) pending.push(fiber.child);
                    if (fiber.sibling) pending.push(fiber.sibling);
                }
            });
            return true;
        }
        static findPanelComponent(element, method) {
            if (!element) return null;
            const key = Reflect.ownKeys(element).find(k => typeof k === 'string' && k.startsWith('__reactFiber$'));
            for (let fiber = key && element[key]; fiber; fiber = fiber.return) {
                if (typeof fiber.stateNode?.[method] === 'function') return fiber.stateNode;
            }
            return null;
        }
        // 以游戏商店目录为准。精华仍走原跳转，商品 ID 与产物 ID 允许不同。
        static dungeonShopItemHrid(itemHrid) {
            if (!itemHrid?.startsWith('/items/') || itemHrid.endsWith('_essence')) return null;
            const shop = MWI_Calculator.initClientData?.shopItemDetailMap;
            if (!shop) return null;
            for (const hrid in shop) {
                const product = shop[hrid];
                if (product?.category !== '/shop_categories/dungeon') continue;
                if ((product.itemHrid || hrid.replace('/shop_items/', '/items/')) === itemHrid) return hrid;
            }
            return null;
        }
        static gotoDungeonShop(shopHrid, shortageCount) {
            const game = MWI_Calculator.gameObject;
            const quantity = Math.ceil(Number(shortageCount));
            if (!Number.isSafeInteger(quantity) || quantity < 1 || typeof game?.handleChangeNavTarget !== 'function') return false;
            const generation = this.characterGeneration;
            const previousPage = game.state?.navTarget;
            const deadline = Date.now() + 2500;
            let arrived = false, switched = false, opened = false;
            const retry = () => { this.shortageNavTimer = setTimeout(advance, 50); };
            const advance = () => {
                if (game !== MWI_Calculator.gameObject || generation !== this.characterGeneration
                    || this.houseAcquisitionMode !== 'craft' || document.hidden || Date.now() > deadline) return;
                const page = game.state?.navTarget;
                if (page !== 'shop') {
                    if (!arrived && page === previousPage) retry();
                    return;
                }
                arrived = true;
                const host = document.querySelector('[class*="ShopPanel_tabsComponentContainer"]');
                if (!host) return retry();
                // 商店内的选中项由页签组件自己维护，直接调用商店的切页回调只会清空搜索框。
                const key = Object.keys(host).find(k => k.startsWith('__reactProps$'));
                const data = key && host[key]?.children?.props?.tabsData;
                const index = data?.findIndex(tab => tab.key === '/shop_categories/dungeon');
                const tabs = [...host.querySelectorAll('[role="tab"]')];
                const tab = index >= 0 ? tabs[index] : tabs.find(el => /^(地下城|Dungeons?)$/i.test(el.textContent.trim()));
                if (!tab) return retry();
                if (tab.getAttribute('aria-selected') !== 'true' && !tab.classList.contains('Mui-selected')) {
                    if (opened) return;
                    if (!switched) {
                        switched = true;
                        tab.click();
                    }
                    return retry();
                }
                const panel = this.findPanelComponent(host, 'handleCheckoutItem');
                if (typeof panel?.handleShopItemQuantityChanged !== 'function') return retry();
                // 仅调用商品卡片的开窗动作及数量变更逻辑。价格、代币校验和最终确认均由游戏处理。
                if (!opened) {
                    opened = true;
                    panel.handleCheckoutItem(shopHrid);
                }
                if (panel.state?.shopItemHrid !== shopHrid) return retry();
                panel.handleShopItemQuantityChanged({ target: { value: String(quantity) } });
            };
            this.marketAutoFillTarget = null;
            game.handleChangeNavTarget('shop');
            this.shortageNavTimer = setTimeout(advance, 0);
            return true;
        }
        // 探索家罗盘只打开迷宫商店，不点击商品或购买按钮。
        static gotoLabyrinthShop() {
            const game = MWI_Calculator.gameObject;
            if (typeof game?.handleChangeNavTarget !== 'function') return false;
            const generation = this.characterGeneration;
            const previousPage = game.state?.navTarget;
            const deadline = Date.now() + 2500;
            const selectShop = () => {
                if (game !== MWI_Calculator.gameObject || generation !== this.characterGeneration || Date.now() > deadline) return;
                const page = game.state?.navTarget;
                if (page !== 'labyrinth' && page !== previousPage) return;
                const host = document.querySelector('[class*="LabyrinthPanel_tabsComponentContainer"]');
                if (host) {
                    const key = Object.keys(host).find(k => k.startsWith('__reactProps$'));
                    const tabs = key && host[key]?.children?.props;
                    const shop = 'labyrinth shop';
                    if (tabs?.tabKey === shop) return;
                    if (typeof tabs?.tabChangeHandler === 'function' && tabs.tabsData?.some(tab => tab.key === shop)) {
                        tabs.tabChangeHandler(shop);
                        return;
                    }
                    // 无法读取组件属性时，只匹配迷宫面板内的商店页签。
                    const button = [...host.querySelectorAll('[role="tab"]')].find(tab =>
                        /^(迷宫商店|迷宮商店|Labyrinth Shop)$/i.test(tab.textContent.trim()));
                    if (button) {
                        if (button.getAttribute('aria-selected') !== 'true') button.click();
                        return;
                    }
                }
                this.shortageNavTimer = setTimeout(selectShop, 50);
            };
            game.handleChangeNavTarget('labyrinth');
            this.shortageNavTimer = setTimeout(selectShop, 0);
            return true;
        }
        // 龙皮只定位战斗分区。选怪会打开战斗弹窗，因此不调用 handleGoToMonster。
        static gotoDragonPlanet() {
            const game = MWI_Calculator.gameObject;
            const action = '/actions/combat/dragon_planet';
            const category = MWI_Calculator.initClientData?.actionDetailMap?.[action]?.category;
            if (!category || typeof game?.handleGoToAction !== 'function') return false;
            // 战斗中进入面板时默认停在交战页，先切到战斗区域，再等区域列表挂载。
            const characterID = this.activeCharacterID;
            const deadline = Date.now() + 2500;
            let switchedTab = false;
            const selectZone = () => {
                if (characterID !== this.activeCharacterID || game !== MWI_Calculator.gameObject || Date.now() > deadline) return;
                const root = document.querySelector('[class*="CombatPanel_combatPanel__"]');
                const panel = this.findPanelComponent(root, 'handleTabChanged');
                if (panel && panel.state?.tabKey !== 'combat zones') {
                    if (!switchedTab) {
                        switchedTab = true;
                        panel.handleTabChanged('combat zones');
                    }
                } else {
                    const zones = this.findPanelComponent(root?.querySelector('[class*="CombatZones_combatZones__"]'), 'actionTabChanged');
                    if (zones) {
                        if (zones.state?.selectedActionDetail) zones.closeActionModal?.();
                        zones.actionTabChanged(category);
                        return;
                    }
                }
                this.shortageNavTimer = setTimeout(selectZone, 50);
            };
            game.handleGoToAction(action);
            this.shortageNavTimer = setTimeout(selectZone, 0);
            return true;
        }
        // 熊按钮：跳转到 战斗-熊熊星球-软糖熊
        // 定位策略：本地化名称反查战斗动作（/actions/combat/...），尽力校验所属区域名；
        // 名称直查失败时扫描 actionDetailMap 兜底。
        static gotoGummyBearCombat(count = null) {
            const game = MWI_Calculator.gameObject;
            if (!game || typeof game.handleGoToAction !== 'function') return;
            const zh = MWI_Calculator_I18n.isChinese();
            const monsterName = zh ? '软糖熊' : 'Gummy Bear';
            const zoneName = zh ? '熊熊星球' : 'Bear Planet';
            let target = null;
            // 主路径：按怪物名称反查动作 hrid，并校验其为战斗动作
            const hridFromName = MWI_Calculator_I18n.getHridByName(monsterName, 'actionNames');
            if (typeof hridFromName === 'string' && hridFromName.startsWith('/actions/combat/')) {
                const detail = MWI_Calculator.initClientData?.actionDetailMap?.[hridFromName];
                const zoneHrid = detail?.zoneHrid || detail?.combatZoneHrid || '';
                const zoneNameText = zoneHrid ? MWI_Calculator_I18n.getName(zoneHrid, 'combatZoneNames') : '';
                if (!zoneNameText || zoneNameText === zoneName || String(zoneHrid).includes('bear')) {
                    target = hridFromName;
                }
            }
            // 兜底：扫描战斗动作找同名怪物
            if (!target) {
                const actionDetailMap = MWI_Calculator.initClientData?.actionDetailMap;
                for (const actionHrid of Object.keys(actionDetailMap || {})) {
                    if (!actionHrid.startsWith('/actions/combat/')) continue;
                    if (MWI_Calculator_I18n.getName(actionHrid, 'actionNames') !== monsterName) continue;
                    target = actionHrid;
                    break;
                }
            }
            if (!target) {
                console.warn('[MWI_Calculator] 未找到 软糖熊 对应的战斗动作');
                return;
            }
            game.handleGoToAction(target, 1);
            // handleGoToAction 只切换到战斗区域界面，打开怪物动作窗口还需要：
            // 尝试 1：运行时自探测游戏内部「前往怪物」调用（实例/原型链）
            const monsterHrid = target.replace('/actions/combat/', '/monsters/');
            let internalCalled = false;
            try {
                for (const obj of [game, Object.getPrototypeOf(game)].filter(Boolean)) {
                    for (const key of Object.getOwnPropertyNames(obj)) {
                        if (!/monster/i.test(key) || !/go|select|set|open|show/i.test(key)) continue;
                        const fn = obj[key];
                        if (typeof fn !== 'function') continue;
                        for (const arg of [monsterHrid, target]) {
                            try { fn.call(game, arg); internalCalled = true; break; }
                            catch (_) { /* 尝试下一个 */ }
                        }
                        if (internalCalled) break;
                    }
                    if (internalCalled) break;
                }
            }
            catch (_) { /* 自探测失败，走 DOM 点击 */ }
            if (internalCalled) { this.scheduleFillActionCount(count); return; }
            // 尝试 2：轮询点击战斗面板里的怪物条目（React 渲染需要时间，重试约 2 秒）
            let attempts = 0;
            const clickMonster = () => {
                attempts++;
                try {
                    const nodes = [...document.querySelectorAll('button, [role="button"]')]
                        .filter(el => el.textContent?.includes(monsterName) && el.getClientRects().length > 0);
                    // 取文本最短（最内层/最精确）的匹配元素点击
                    nodes.sort((a, b) => a.textContent.length - b.textContent.length);
                    if (nodes[0]) {
                        nodes[0].click();
                        this.scheduleFillActionCount(count);
                        return;
                    }
                }
                catch (_) { /* 忽略 */ }
                if (attempts < 6) setTimeout(clickMonster, 350);
            };
            setTimeout(clickMonster, 300);
        }
        // 轮询等待动作窗口出现并自动填入战斗次数（React 受控输入需原生 setter + 事件）
        static scheduleFillActionCount(count) {
            if (count == null || count <= 0) return;
            let attempts = 0;
            const fill = () => {
                attempts++;
                const input = document.querySelector('[class^="SkillActionDetail_maxActionCountInput"] input');
                if (input) {
                    const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
                    nativeSetter.call(input, String(count));
                    input.dispatchEvent(new Event('input', { bubbles: true }));
                    input.dispatchEvent(new Event('change', { bubbles: true }));
                    return;
                }
                if (attempts < 15) setTimeout(fill, 200);
            };
            setTimeout(fill, 300);
        }
        //#endregion
        // 创建缺口物品元素
        static createShortageItemDisplayElement(requiredItem, onNavigate = null) {
            const { container, itemContainer, leftDiv, rightDiv } = MWI_Calculator_Calculator.createBaseItemDisplayItem(requiredItem);
            // 将图标和名称包裹在可点击按钮中，按“制作/购买”枚举跳转
            const itemJumpButton = document.createElement('button');
            itemJumpButton.type = 'button';
            itemJumpButton.style.display = 'flex';
            itemJumpButton.style.alignItems = 'center';
            // 占据数量区域之前的全部剩余宽度，同时保留图标和名称的最小可见宽度
            itemJumpButton.style.flex = '1 1 auto';
            itemJumpButton.style.minWidth = '0';
            itemJumpButton.style.maxWidth = 'none';
            itemJumpButton.style.width = 'auto';
            itemJumpButton.style.padding = '0';
            itemJumpButton.style.margin = '0';
            itemJumpButton.style.border = 'none';
            itemJumpButton.style.background = 'transparent';
            itemJumpButton.style.color = 'inherit';
            itemJumpButton.style.font = 'inherit';
            itemJumpButton.style.textAlign = 'left';
            itemJumpButton.style.cursor = 'pointer';
            itemJumpButton.title = MWI_Calculator_I18n.isChinese() ? '点击跳转' : 'Click to navigate';
            itemContainer.style.cursor = 'pointer';
            itemContainer.style.width = '100%';
            itemContainer.style.minWidth = '0';
            const displayNameSpan = itemContainer.querySelector('span');
            if (displayNameSpan) {
                displayNameSpan.style.flex = '1 1 auto';
                displayNameSpan.style.minWidth = '0';
                displayNameSpan.style.overflow = 'hidden';
                displayNameSpan.style.textOverflow = 'ellipsis';
            }
            // 基础项中的空白占位仅用于非按钮项；缺口项由跳转按钮直接填充
            leftDiv?.remove();
            itemJumpButton.appendChild(itemContainer);
            container.insertBefore(itemJumpButton, container.firstChild);
            itemJumpButton.addEventListener('click', () => {
                MWI_Calculator_Calculator.navigateShortageItem(requiredItem, onNavigate);
            });
            const shortageSpan = document.createElement('span');
            // 缺口数量显示为纯数字（不再使用背景色块）
            shortageSpan.style.marginLeft = '4px';
            // 数量区域保持自身宽度，跳转按钮仅占据其左侧剩余空间
            rightDiv.style.flex = '0 0 auto';
            rightDiv.appendChild(shortageSpan);
            // 显示层只渲染按钮，匹配条件、参数和跳转行为集中管理。
            for (const option of this.getSpecialNavigationActions(requiredItem)) {
                const button = document.createElement('button');
                button.type = 'button';
                button.textContent = option.label;
                button.title = option.title;
                Object.assign(button.style, { color: '#fff', border: 'none', borderRadius: '4px',
                    padding: '2px 6px', marginLeft: '4px', cursor: 'pointer', background: option.background });
                button.addEventListener('click', event => {
                    event.preventDefault();
                    event.stopPropagation();
                    option.navigate();
                });
                rightDiv.insertBefore(button, shortageSpan);
            }
            requiredItem.shortageDisplayElement = container;
            requiredItem.shortageSpan = shortageSpan;
            requiredItem.itemJumpButton = itemJumpButton;
        }
        // 创建需求物品元素
        static createRequiredItemDisplayElement(requiredItem) {
            const { container, itemContainer, rightDiv } = MWI_Calculator_Calculator.createBaseItemDisplayItem(requiredItem);
            const RequiredCountDiv = document.createElement('div');
            RequiredCountDiv.style.padding = '4px 1px';
            RequiredCountDiv.style.marginLeft = '4px';
            const overflowSpan = document.createElement('span');
            const requiredSpan = document.createElement('span');
            requiredSpan.style.display = 'inline-block';
            requiredSpan.style.textAlign = 'right';
            requiredSpan.style.width = '45px';
            const slash = document.createElement('span');
            slash.textContent = '/';
            slash.style.margin = '0px 2px';
            rightDiv.appendChild(overflowSpan);
            rightDiv.appendChild(slash);
            rightDiv.appendChild(requiredSpan);
            requiredItem.requiredDisplayElement = container;
            requiredItem.overflowSpan = overflowSpan;
            requiredItem.requiredSpan = requiredSpan;
            requiredItem.displayNameSpan = itemContainer.querySelector('span');
            rightDiv.appendChild(RequiredCountDiv);
        }
        // 创建基础物品显示项（包含图标+名称+右侧区域）
        static createBaseItemDisplayItem(displayItem) {
            const container = document.createElement('div');
            container.className = 'Toolkit_Calculator_Container';
            Object.assign(container.style, MWI_Calculator_UIStyles.itemRow);
            const itemContainer = MWI_Calculator_Calculator.createItemContainer(displayItem);
            container.appendChild(itemContainer);
            const leftDiv = document.createElement('div');
            leftDiv.style.flex = '1';
            container.appendChild(leftDiv);
            // 右侧内容
            const rightDiv = document.createElement('div');
            rightDiv.style.display = 'flex';
            container.appendChild(rightDiv);
            return { container, itemContainer, leftDiv, rightDiv };
        }
        // 创建物品容器（图标+名称）
        static createItemContainer(displayItem) {
            const container = document.createElement('div');
            container.style.minWidth = '40px';
            container.style.alignItems = 'center';
            container.style.display = 'flex';
            // 物品图标
            const iconContainer = document.createElement('div');
            iconContainer.style.marginLeft = '2px';
            const svg = MWI_Calculator_Utils.createIconSvg(displayItem.iconHref);
            iconContainer.appendChild(svg);
            // 物品名称
            const displayNameSpan = document.createElement('span');
            displayNameSpan.textContent = displayItem.displayName;
            displayNameSpan.style.padding = "4px 1px";
            displayNameSpan.style.marginLeft = '2px';
            displayNameSpan.style.whiteSpace = 'nowrap';
            displayNameSpan.style.overflow = 'hidden';
            container.appendChild(iconContainer);
            container.appendChild(displayNameSpan);
            return container;
        }
        // 尝试打开动作面板
        static TryGotoActionDetailByRequiredItem(requiredItem) {
            // 采集点可同时产出普通和稀有原料，按物品 ID 定位，不依赖界面语言或缩写。
            const actionHrid = MWI_Calculator_ActionDetailPlus.processableActionMap.get(requiredItem.itemHrid)
                ?? MWI_Calculator_ActionDetailPlus.getActionHrid(requiredItem.displayName);
            if (!actionHrid) {
                // 无制作渠道时沿用购买跳转，不切换全局制作/购买模式。
                return this.TryGotoMarketplaceByRequiredItem(requiredItem);
            }
            const { upgradeItemHrid, inputItems, outputItems } = MWI_Calculator_ActionDetailPlus.calculateActionDetail(actionHrid);
            const outputCount = outputItems.find(oi => oi.itemHrid === requiredItem.itemHrid)?.count;
            if (!outputCount) {
                // 动作缺失、不支持或未产出该物品时同样进入购买界面。
                return this.TryGotoMarketplaceByRequiredItem(requiredItem);
            }
            if (!actionHrid.includes('/milking/') && !actionHrid.includes('/foraging/') && !actionHrid.includes('/woodcutting/')) {
                // 与备料展开共用产出参数、模式和保底上限。
                const production = MWI_Calculator_ActionDetailPlus.getProductionOutputStats(
                    actionHrid, requiredItem.itemHrid, outputCount);
                const actionCount = MWI_Calculator_Calculator.getProductionActionCount(production, requiredItem.shortageCount);
                MWI_Calculator.gameObject.handleGoToAction(actionHrid, actionCount);
            }
            else {
                // 三采使用单侧99.9%正态近似增加随机产出余量
                const processedItemHrid = MWI_Calculator_ActionDetailPlus.processableItemMap.get(requiredItem.itemHrid);
                if (processedItemHrid) {
                    // 对于可加工物品，检查加工茶和工匠茶的影响
                    const processedItemOutputCount = outputItems.find(oi => oi.itemHrid === processedItemHrid)?.count || 0;
                    const processedItemShortageCount = MWI_Calculator_Calculator.requiredItemsMap.get(processedItemHrid)?.shortageCount || 0;
                    if (processedItemOutputCount !== 0 && processedItemShortageCount !== 0) {
                        const processedItemInputCount = MWI_Calculator_ActionDetailPlus.tryGetRecipe(processedItemHrid)
                            ?.inputs.find(ii => ii.itemHrid === requiredItem.itemHrid)?.count || 2;
                        if (requiredItem.shortageCount < (processedItemShortageCount / processedItemOutputCount * outputCount)) {
                            // 加工茶效果产物不能完全覆盖需求，按比例计算
                            const actionCount = MWI_Calculator_Calculator.getRequiredTrials999(outputCount, requiredItem.shortageCount / (outputCount + processedItemOutputCount * processedItemInputCount) * outputCount);
                            MWI_Calculator.gameObject.handleGoToAction(actionHrid, actionCount);
                        }
                        else {
                            // 加工茶效果产物可以完全覆盖需求，从原材料中扣除总数对应原料
                            const actionCount = MWI_Calculator_Calculator.getRequiredTrials999(outputCount, requiredItem.shortageCount - processedItemShortageCount * processedItemInputCount);
                            MWI_Calculator.gameObject.handleGoToAction(actionHrid, actionCount);
                        }
                        return;
                    }
                }
                // 使用单侧99.9%正态近似计算所需次数
                const actionCount = MWI_Calculator_Calculator.getRequiredTrials999(outputCount, requiredItem.shortageCount);
                MWI_Calculator.gameObject.handleGoToAction(actionHrid, actionCount);
            }
        }
        // 购买模式进入游戏市场并预选物品（独立实现）
        static TryGotoMarketplaceByRequiredItem(requiredItem) {
            const itemHrid = String(requiredItem?.itemHrid || '');
            if (!itemHrid) return false;
            const level = Number(requiredItem?.enhancementLevel) || 0;
            const resolved = MWI_Calculator_Calculator.resolveMarketplaceHandler();
            if (!resolved) return false;
            const target = itemHrid.startsWith('/items/') ? itemHrid : `/items/${itemHrid}`;
            const bareItemId = target.replace(/^\/items\//, '');
            MWI_Calculator_Calculator.marketAutoFillTarget = {
                itemHrid: target,
                quantity: Math.max(1, Math.ceil(Number(requiredItem?.shortageCount) || 1)),
                // 市场组件切换和购买弹窗渲染可能跨越多个 React 更新周期，保留目标一段时间
                expiresAt: Date.now() + 30000
            };
            MWI_Calculator_Calculator.ensureMarketAutoFillObserver();
            try {
                if (resolved.floating && typeof resolved.host.setState === 'function') {
                    resolved.host.setState({
                        showMarketplaceModal: true,
                        marketViewOverrideData: { itemHrid: target, enhancementLevel: level }
                    });
                    return true;
                }
                const argumentSets = [[target, level], [target], [bareItemId, level], [bareItemId]];
                for (const args of argumentSets) {
                    try {
                        resolved.fn.call(resolved.host, ...args);
                        return true;
                    }
                    catch { /* 尝试下一个兼容参数签名 */ }
                }
            }
            catch (error) {
                console.warn('[MWI_Calculator] 市场跳转失败', error);
            }
            return false;
        }
        // 从 React Fiber 树中查找游戏市场导航组件
        static resolveMarketplaceHandler() {
            const root = document.getElementById('root');
            const fibers = [];
            const pushFiber = value => {
                const fiber = value?.current ?? value;
                if (fiber && typeof fiber === 'object' && !fibers.includes(fiber)) fibers.push(fiber);
            };
            pushFiber(root?._reactRootContainer?.current);
            pushFiber(root?._reactRootContainer?._internalRoot?.current);
            for (const element of [root, document.body]) {
                for (const key of Object.getOwnPropertyNames(element || {})) {
                    if (key.startsWith('__reactContainer') || key.startsWith('__reactFiber') || key.startsWith('__reactInternalInstance')) pushFiber(element[key]);
                }
            }
            const seen = new Set();
            let fallback = null;
            while (fibers.length && seen.size < 50000) {
                const fiber = fibers.pop();
                if (!fiber || seen.has(fiber)) continue;
                seen.add(fiber);
                const host = fiber.stateNode;
                if (typeof host?.handleGoToMarketplace === 'function' && typeof host?.handleCloseMarketplaceModal === 'function' && typeof host?.setState === 'function') return { host, fn: host.handleGoToMarketplace, floating: true };
                const fn = host?.handleGoToMarketplace ?? host?.goToMarketplace ?? host?.openMarketplace;
                if (!fallback && typeof fn === 'function') fallback = { host, fn, floating: false };
                if (fiber.child) fibers.push(fiber.child);
                if (fiber.sibling) fibers.push(fiber.sibling);
            }
            return fallback;
        }
        // 监听市场购买弹窗并自动填入当前缺口数量。市场按钮点击后，弹窗
        // 是异步渲染的，因此不能只给按钮绑定 click 事件。
        static ensureMarketAutoFillObserver() {
            this.marketAutoFillEnabled = true;
            if (!this.isPanelVisible()) { this.suspendPanelWork(); return; }
            if (MWI_Calculator_Calculator.marketAutoFillObserver || typeof MutationObserver === 'undefined') {
                MWI_Calculator_Calculator.prefillMarketplacePurchaseModal();
            }
            else {
                MWI_Calculator_Calculator.marketAutoFillObserver = new MutationObserver(() => {
                    if (!this.isPanelVisible()) { this.suspendPanelWork(); return; }
                    if (this.marketFillFrame) return;
                    this.marketFillFrame = requestAnimationFrame(() => {
                        this.marketFillFrame = null;
                        this.prefillMarketplacePurchaseModal();
                    });
                });
                const root = document.body || document.documentElement;
                if (root) {
                    MWI_Calculator_Calculator.marketAutoFillObserver.observe(root, {
                        childList: true,
                        subtree: true,
                        attributes: true,
                        attributeFilter: ['class', 'style', 'aria-hidden']
                    });
                }
            }
            MWI_Calculator_Calculator.prefillMarketplacePurchaseModal();
            // 某些版本的市场弹窗只切换既有节点的可见状态，不会产生 childList
            // 变更；短时轮询可覆盖这类 React 渲染路径。
            if (!MWI_Calculator_Calculator.marketAutoFillTimer) {
                MWI_Calculator_Calculator.marketAutoFillTimer = setInterval(() => {
                    const active = MWI_Calculator_Calculator.marketAutoFillTarget;
                    if (!active || Date.now() > active.expiresAt) {
                        clearInterval(MWI_Calculator_Calculator.marketAutoFillTimer);
                        MWI_Calculator_Calculator.marketAutoFillTimer = null;
                        return;
                    }
                    MWI_Calculator_Calculator.prefillMarketplacePurchaseModal();
                }, 100);
            }
        }
        static prefillMarketplacePurchaseModal() {
            if (!this.isPanelVisible()) { this.suspendPanelWork(); return false; }
            let target = MWI_Calculator_Calculator.marketAutoFillTarget;
            if (target && Date.now() > target.expiresAt) {
                MWI_Calculator_Calculator.marketAutoFillTarget = null;
                target = null;
            }
            const visible = element => element && element.getClientRects && element.getClientRects().length > 0;
            const modals = document.querySelectorAll('[class*="MarketplacePanel_modalContent"]');
            for (const modal of modals) {
                if (!visible(modal)) continue;
                const header = modal.querySelector('[class*="MarketplacePanel_header"]')?.textContent || '';
                if (!/立即购买|购买挂牌|购买订单|buy|purchase/i.test(header)) continue;
                const use = modal.querySelector('svg use');
                const href = use?.getAttribute('href') || use?.getAttribute('xlink:href') || '';
                const rawId = String(href).split('#').pop()?.replace(/^\/items\//, '') || '';
                if (!rawId) continue;
                const modalItemHrid = `/items/${rawId}`;
                const targetItemHrid = target ? String(target.itemHrid).replace(/^([^/])/, '/$1') : '';
                if (target && modalItemHrid !== targetItemHrid) continue;
                // 未通过缺口按钮跳转时，直接从当前缺口清单匹配物品和数量
                const shortage = MWI_Calculator_Calculator.requiredItemsMap?.get(modalItemHrid);
                const quantity = target ? target.quantity : Number(shortage?.shortageCount) || 0;
                if (!quantity || (!target && !shortage)) continue;
                if (modal.dataset.mwiCalculatorPrefilled === modalItemHrid) continue;
                // 仅接受数量专属区域；数字框可能是强化等级或价格，禁止按位置兜底。
                const quantityInputs = [...modal.querySelectorAll('[class*="MarketplacePanel_quantityInputs"] input')]
                     .filter(input => visible(input) && !input.disabled && !input.readOnly
                         && ['text', 'number', 'tel'].includes(input.type));
                 if (quantityInputs.length !== 1) continue;
                const input = quantityInputs[0];
                const value = String(quantity);
                try {
                    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
                    if (setter) setter.call(input, value);
                    else input.value = value;
                    input.dispatchEvent(new Event('input', { bubbles: true }));
                    input.dispatchEvent(new Event('change', { bubbles: true }));
                    modal.dataset.mwiCalculatorPrefilled = modalItemHrid;
                    MWI_Calculator_Calculator.marketAutoFillTarget = null;
                    return true;
                }
                catch (error) {
                    console.debug('[MWI_Calculator] 市场数量填充失败', error);
                }
            }
            return false;
        }
        // 制作备料与跳转共用：冗余取概率次数，极限取平均次数；均不超过保底次数。
        static getProductionActionCount(recipe, target) {
            const count = this.getRequiredTrials999(recipe.outputCount, target,
                this.materialPlanningMode === 'redundant' ? (recipe.outputStdDev || 0) : 0);
            const minimum = recipe.minimumOutputCount;
            return Number.isFinite(minimum) && minimum > 0
                ? Math.min(count, Math.max(0, Math.ceil(target / minimum))) : count;
        }
        // 单侧99.9%正态近似；默认标准差沿用0.3mu估算，并非实际掉落分布保证。
        static getRequiredTrials999(mu, target, stdDev = 0.3 * mu) {
            if (!Number.isFinite(target)) throw new RangeError('Invalid target');
            if (target <= 0) return 0;
            if (!Number.isFinite(mu) || mu <= 0 || !Number.isFinite(stdDev) || stdDev < 0) {
                throw new RangeError('Invalid output distribution');
            }
            if (stdDev === 0) return Math.ceil(target / mu);
            const margin = 3.090232306167813 * stdDev;
            // 解 n*mu - z*stdDev*sqrt(n) >= target，向上取整。
            const x = (margin + Math.sqrt(margin * margin + 4 * mu * target)) / (2 * mu);
            return Math.ceil(x * x);
        }
    }
    MWI_Calculator_Calculator.targetItemCategoryMap = new Map();
    MWI_Calculator_Calculator.targetItemsMap = new Map();
    MWI_Calculator_Calculator.requiredItemsMap = new Map();
    MWI_Calculator_Calculator.presetMap = new Map();
    MWI_Calculator_Calculator.presetOptionsContainer = null;
    MWI_Calculator_Calculator.presetAppliedMap = new Map();
    MWI_Calculator_Calculator.presetDetailsHost = null;
    // ── 内置预设模板（按需增删）────────────────────────────────
    // 格式：{ name: 预设名, items: [{ itemHrid: '/items/xxx', count: 数量 }],
    //        alertRatio: 预警比例（0~1 小数，可选，缺省按 0 处理） }
    // 默认只给新角色写入。填写唯一且固定的 seedId 可给已有角色也补一次。

    MWI_Calculator_Calculator.BUILTIN_PRESETS = [
        {
            name: '生活咖啡',
            alertRatio: 0.1,
            items: [
                { itemHrid: '/items/gathering_tea', count: 1000 },
                { itemHrid: '/items/processing_tea', count: 1000 },
                { itemHrid: '/items/efficiency_tea', count: 1000 },
                { itemHrid: '/items/foraging_tea', count: 1000 },
                { itemHrid: '/items/artisan_tea', count: 1000 },
                { itemHrid: '/items/wisdom_tea', count: 1000 },
                { itemHrid: '/items/gourmet_tea', count: 1000 },
                { itemHrid: '/items/alchemy_tea', count: 100 },
                { itemHrid: '/items/catalytic_tea', count: 100 },
                { itemHrid: '/items/enhancing_tea', count: 100 },
                { itemHrid: '/items/blessed_tea', count: 100 },
            ],
        },
        {
            name: 'D1坦克吃喝',
            alertRatio: 1,
            items: [
                { itemHrid: '/items/super_defense_coffee', count: 1 },
                { itemHrid: '/items/super_stamina_coffee', count: 1 },
                { itemHrid: '/items/super_intelligence_coffee', count: 1 },
                { itemHrid: '/items/spaceberry_donut', count: 1 },
                { itemHrid: '/items/spaceberry_cake', count: 1 },
                { itemHrid: '/items/star_fruit_yogurt', count: 1 },
            ],
        },
        {
            name: 'D1搬空',
            alertRatio: 1,
            items: [
                { itemHrid: '/items/jackalope_staff', count: 1 },
                { itemHrid: '/items/griffin_bulwark', count: 1 },
                { itemHrid: '/items/manticore_shield', count: 1 },
                { itemHrid: '/items/dodocamel_gauntlets', count: 1 },
                { itemHrid: '/items/griffin_tunic', count: 1 },
                { itemHrid: '/items/griffin_chaps', count: 1 },
            ],
        },
        {
            seedId: 'talisman-belt',
            name: '新版本腰带预设',
            alertRatio: 0,
            items: [
                { itemHrid: '/items/talisman_belt', count: 1 },
                { itemHrid: '/items/basic_talisman_core', count: 6 },
            ],
        },
        {
            seedId: 'dragon-belt',
            name: '腰带进阶',
            alertRatio: 0,
            items: [
                { itemHrid: '/items/dragon_belt', count: 1 },
                { itemHrid: '/items/advanced_talisman_core', count: 1 },
            ],
        },
        {
            seedId: 'two-mod-talisman',
            name: '两词条符石x1',
            alertRatio: 0,
            items: [
                { itemHrid: '/items/basic_talisman_core', count: 6 },
            ],
        },
    ];
    MWI_Calculator_Calculator.houseAcquisitionMode = 'craft';
    MWI_Calculator_Calculator.materialPlanningMode = 'redundant';
    MWI_Calculator_Calculator.tabButton = null;
    MWI_Calculator_Calculator.tabPanel = null;
    MWI_Calculator_Calculator.targetItemDetailsMap = new Map();
    MWI_Calculator_Calculator.shortageItemDetailsMap = new Map();
    MWI_Calculator_Calculator.requiredItemDetailsMap = new Map();
    MWI_Calculator_Calculator.itemCategoryList = [
        '/item_categories/house_rooms',
        '/item_categories/dungeon_key',
        '/item_categories/currency',
        '/item_categories/refinement',
        '/item_categories/loot',
        '/item_categories/key',
        '/item_categories/labyrinth',
        '/item_categories/food',
        '/item_categories/tea',
        '/item_categories/coffee',
        '/item_categories/drink',
        '/item_categories/ability_book',
        '/item_categories/equipment',
        '/item_categories/talisman',
        '/item_categories/materials',
        '/item_categories/resource'
    ];
    MWI_Calculator_Calculator.renderTimeout = null;
    MWI_Calculator_Calculator.marketAutoFillTarget = null;
    MWI_Calculator_Calculator.marketAutoFillObserver = null;
    MWI_Calculator_Calculator.marketAutoFillTimer = null;
    //#endregion
    // 只预选生活行动的配装，不修改默认配装、迷宫设置或行动队列。
    class MWI_Calculator_LabyrinthLoadout {
        static skills = new Set([
            'milking', 'foraging', 'woodcutting', 'cheesesmithing', 'crafting',
            'tailoring', 'cooking', 'brewing', 'alchemy', 'enhancing'
        ]);
        static handled = new WeakMap();
        static enabled = false;
        static bindCharacter(id) {
            this.characterID = id;
            this.storageKey = 'MWI_Calculator_Calculator_LabyrinthLoadout_' + id;
            this.enabled = false;
            try { this.enabled = GM_getValue(this.storageKey, false) === true; }
            catch (error) { console.warn('[MWI_Calculator] 读取迷宫配装开关失败', error); }
            this.paint();
            this.sync();
        }
        static paint() {
            this.button?.setAttribute('aria-checked', String(this.enabled));
        }
        static createButton() {
            const zh = MWI_Calculator_I18n.isChinese();
            const button = this.button = document.createElement('button');
            button.type = 'button';
            button.className = 'mwi-labyrinth-loadout';
            button.setAttribute('role', 'switch');
            button.textContent = zh ? '迷宫默认配装' : 'Labyrinth loadout';
            button.title = zh ? '生活行动没有默认配装时，预选迷宫自动化中对应的配装。可手动改选。'
                : 'Use the Labyrinth automation loadout for a skilling action with no default. You can still change it.';
            this.paint();
            button.addEventListener('click', () => {
                const c = MWI_Calculator_Calculator;
                if (!c.canUseCharacterData() || this.characterID !== c.activeCharacterID) return;
                const next = !this.enabled;
                try { GM_setValue(this.storageKey, next); }
                catch (error) { console.warn('[MWI_Calculator] 保存迷宫配装开关失败', error); return; }
                this.enabled = next;
                this.paint();
                this.sync();
            });
            return button;
        }
        static sync() {
            if (!this.enabled || document.hidden) return;
            const c = MWI_Calculator_Calculator;
            if (this.characterID !== c.getSessionCharacterID() || this.characterID !== c.getLiveCharacterID()) return;
            for (const node of document.querySelectorAll('[class^="SkillActionDetail_loadoutDropdown"]')) {
                const key = Reflect.ownKeys(node).find(k => typeof k === 'string' && k.startsWith('__reactFiber$'));
                for (let fiber = key && node[key]; fiber; fiber = fiber.return) {
                    const panel = fiber.stateNode;
                    if (typeof panel?.loadoutSelected !== 'function' || !panel.props?.actionDetail) continue;
                    this.select(panel);
                    break;
                }
            }
        }
        static select(panel) {
            const { props, state } = panel;
            const action = props.actionDetail;
            if (props.showCurrentAction || !action.hrid || state?.actionDetail?.hrid !== action.hrid
                || String(props.characterInfo?.characterID) !== this.characterID) return;
            const skill = action.type?.split('/').pop();
            if (!this.skills.has(skill) || action.type !== '/action_types/' + skill) return;
            // 同一面板可能复用于多个行动。手动切回「无配装」后，本次不再替用户选择。
            const identity = this.characterID + ':' + action.hrid;
            if (this.handled.get(panel) === identity || !Array.isArray(state.loadoutOptions) || !state.loadoutOptions.length) return;
            if (Number(state.selectedCharacterLoadoutId) !== 0) {
                this.handled.set(panel, identity);
                return;
            }
            const field = 'labyrinthLoadout' + skill[0].toUpperCase() + skill.slice(1);
            const id = Number(props.characterSetting?.[field]);
            if (!Number.isSafeInteger(id) || id <= 0) return;
            const option = state.loadoutOptions.find(o => Number(o?.value) === id);
            if (!option) return;
            const compatible = loadout => loadout?.actionTypeHrid === '' || loadout?.actionTypeHrid === action.type;
            const loadouts = props.characterLoadoutDict;
            if (!compatible(loadouts?.[id])) return;
            this.handled.set(panel, identity);
            if (Object.values(loadouts).some(l => compatible(l) && l.isDefault)) return;
            try { panel.loadoutSelected({ target: { value: option.value } }); }
            catch (error) { console.warn('[MWI_Calculator] 预选迷宫配装失败', error); }
        }
    }
    // 炼金的「重复」是尝试次数。成功率影响期望产量，效率只缩短所需周期。
    class MWI_Calculator_AlchemyForecast {
        static outputs(hrid, item) {
            const detail = MWI_Calculator.initClientData?.itemDetailMap?.[item?.itemHrid];
            const recipe = detail?.alchemyDetail;
            if (!recipe) return null;
            const bulk = recipe.bulkMultiplier ?? 1;
            const amounts = new Map();
            const add = (id, count) => {
                const amount = count * bulk;
                if (id && amount > 0 && Number.isFinite(amount)) amounts.set(id, (amounts.get(id) || 0) + amount);
            };
            let baseRate;
            switch (hrid) {
                case '/actions/alchemy/coinify':
                    baseRate = 0.7;
                    if (recipe.isCoinifiable) add('/items/coin', 5 * detail.sellPrice);
                    break;
                case '/actions/alchemy/decompose': {
                    if (!recipe.decomposeItems?.length) return null;
                    baseRate = 0.6;
                    for (const part of recipe.decomposeItems) add(part.itemHrid, part.count);
                    const level = item.enhancementLevel || 0;
                    if (level > 0) {
                        const essence = Math.round(2 * (0.5 + 0.1 * 1.05 ** (detail.itemLevel || 0)) * 2 ** level);
                        add('/items/enhancing_essence', essence);
                    }
                    break;
                }
                case '/actions/alchemy/transmute': {
                    baseRate = recipe.transmuteSuccessRate;
                    const drops = recipe.transmuteDropTable || [];
                    const weight = drops.reduce((sum, d) => sum + d.dropRate, 0);
                    if (!(weight > 0)) return null;
                    for (const d of drops) add(d.itemHrid, (d.minCount + d.maxCount) / 2 * d.dropRate / weight);
                    break;
                }
                default: return null;
            }
            return amounts.size && baseRate > 0 ? { amounts, baseRate } : null;
        }
        // 消除权重归一化后的浮点误差，例如 3 / 0.15 不应多算一次。
        static ceil(value) {
            return Math.ceil(value - Math.abs(value) * Number.EPSILON * 8);
        }
        static quantity(value) {
            if (value === 0) return '0';
            return String(Number(value < 0.1 ? value.toPrecision(2) : value.toFixed(2)));
        }
        static stats(panel, baseRate) {
            // 原生 getBuffs 已算入技能等级、物品等级和当前催化剂。
            let success = 1, efficiency = 1, speed = 1, taskSpeed = 1;
            for (const buff of panel.getBuffs() || []) {
                switch (buff?.typeHrid) {
                    case '/buff_types/alchemy_success': success += buff.ratioBoost || 0; break;
                    case '/buff_types/efficiency': efficiency += buff.flatBoost || 0; break;
                    case '/buff_types/action_speed': speed += buff.flatBoost || 0; break;
                    case '/buff_types/task_action_speed': taskSpeed += buff.flatBoost || 0; break;
                }
            }
            const cycle = Math.max(3, panel.props.actionDetail.baseTimeCost / 1e9 / speed / taskSpeed);
            return { chance: Math.max(0, Math.min(1, baseRate * success)), efficiency, cycle };
        }
        static duration(attempts, stats) {
            if (attempts === Infinity) return '∞';
            if (!(attempts > 0 && stats.efficiency > 0 && Number.isFinite(stats.cycle))) return '—';
            const seconds = this.ceil(this.ceil(attempts / stats.efficiency) * stats.cycle);
            return Math.floor(seconds / 3600) + 'h ' + Math.floor(seconds / 60) % 60 + 'm ' + seconds % 60 + 's';
        }
        static owner(node) {
            const key = Reflect.ownKeys(node).find(k => typeof k === 'string' && k.startsWith('__reactFiber$'));
            for (let fiber = key && node[key]; fiber; fiber = fiber.return) {
                const panel = fiber.stateNode;
                if (typeof panel?.maxActionCountChanged === 'function' && typeof panel.getBuffs === 'function') return panel;
            }
            return null;
        }
        static identity(panel) {
            const action = panel?.props?.actionDetail;
            const item = panel?.state?.primaryItem;
            if (!item || !action?.hrid || panel.props.showCurrentAction || action.hrid !== panel.state.actionDetail?.hrid) return null;
            return [panel.props.characterInfo?.characterID, action.hrid, item.itemHrid, item.enhancementLevel].join('|');
        }
        static schedule() {
            if (this.frame || document.hidden) return;
            this.frame = requestAnimationFrame(() => {
                this.frame = null;
                this.sync();
            });
        }
        static sync() {
            if (document.hidden) return;
            const nav = MWI_Calculator.gameObject?.state?.navTarget;
            if (!this.view && nav && nav !== 'alchemy') return;
            try {
                const root = document.querySelector('[class^="SkillActionDetail_alchemyComponent"]');
                const repeat = root?.querySelector('[class^="SkillActionDetail_maxActionCountInput"]');
                const panel = repeat && this.owner(repeat);
                const key = this.identity(panel);
                const current = this.view;
                if (current && (current.repeat !== repeat || current.panel !== panel || current.key !== key
                    || !current.list.isConnected || !current.time.isConnected)) {
                    current.destroy();
                    this.view = null;
                }
                if (!key) return;
                if (!this.view) {
                    const model = this.outputs(panel.props.actionDetail.hrid, panel.state.primaryItem);
                    if (!model) return;
                    this.view = new MWI_Calculator_AlchemyForecast(root, repeat, panel, key, model);
                }
                this.view.refresh();
            } catch (error) {
                console.warn('[MWI_Calculator] 炼金产量预测暂不可用', error);
            }
        }
        constructor(root, repeat, panel, key, model) {
            this.repeat = repeat;
            this.panel = panel;
            this.key = key;
            this.baseRate = model.baseRate;
            this.zh = MWI_Calculator_I18n.isChinese();
            this.time = document.createElement('span');
            this.time.className = 'mwi-alchemy-time';
            this.list = document.createElement('div');
            this.list.className = 'mwi-alchemy-outputs';
            this.rows = Array.from(model.amounts, ([id, amount]) => this.createRow(id, amount));
            repeat.appendChild(this.time);
            repeat.after(this.list);
            // 原生 1、∞ 只改 React 状态，切换催化剂还可能仅改变文本节点。
            this.schedule = () => MWI_Calculator_AlchemyForecast.schedule();
            for (const event of ['input', 'change', 'click']) repeat.addEventListener(event, this.schedule, true);
            this.observer = new MutationObserver(this.schedule);
            this.observer.observe(root, { characterData: true, subtree: true });
        }
        destroy() {
            this.observer.disconnect();
            for (const event of ['input', 'change', 'click']) this.repeat.removeEventListener(event, this.schedule, true);
            this.list.remove();
            this.time.remove();
        }
        createRow(id, amount) {
            const utils = MWI_Calculator_Utils;
            const name = MWI_Calculator_I18n.getItemName(id);
            const row = document.createElement('div');
            row.className = 'mwi-alchemy-output';
            const label = document.createElement('label');
            label.append(utils.createIconSvg(utils.getIconHrefByItemHrid(id)), '≈');
            const input = document.createElement('input');
            input.type = 'text';
            input.inputMode = 'decimal';
            input.autocomplete = 'off';
            input.setAttribute('aria-label', name + (this.zh ? '预计产量' : ' expected output'));
            label.addEventListener('click', () => input.focus());
            input.addEventListener('focus', () => input.select());
            input.addEventListener('input', () => this.setTarget(input, amount));
            input.addEventListener('blur', () => {
                input.removeAttribute('aria-invalid');
                this.schedule();
            });
            input.addEventListener('keydown', event => {
                event.stopPropagation();
                if (event.key === 'Enter' && !event.isComposing) {
                    event.preventDefault();
                    input.blur();
                }
            });
            row.append(label, input);
            for (const k of [1, 2, 5]) {
                const button = document.createElement('button');
                button.type = 'button';
                button.textContent = k + 'k';
                button.addEventListener('click', () => {
                    input.value = String(k * 1000);
                    this.setTarget(input, amount);
                });
                row.appendChild(button);
            }
            const text = document.createElement('span');
            text.textContent = name;
            row.appendChild(text);
            this.list.appendChild(row);
            return { row, input, name, amount };
        }
        setTarget(input, amount) {
            const forecast = MWI_Calculator_AlchemyForecast;
            if (forecast.view !== this || !this.repeat.isConnected || this.key !== forecast.identity(this.panel)) return;
            const text = input.value.trim();
            input.removeAttribute('aria-invalid');
            if (!text) return;
            const target = Number(text);
            const stats = forecast.stats(this.panel, this.baseRate);
            const count = forecast.ceil(target / (amount * stats.chance));
            if (!Number.isFinite(count) || count < 1 || count > 9999999999) {
                input.setAttribute('aria-invalid', 'true');
                return;
            }
            // 只更新原生重复次数，不触发开始、入队或切换配装。
            this.panel.maxActionCountChanged({ target: { value: String(count) } });
            this.schedule();
        }
        refresh() {
            const forecast = MWI_Calculator_AlchemyForecast;
            const state = this.panel.state;
            const count = state.hasMaxCount ? state.maxActionCount : Infinity;
            const stats = forecast.stats(this.panel, this.baseRate);
            const time = (this.zh ? '耗时 ' : 'Time ') + forecast.duration(count, stats);
            if (this.time.textContent !== time) this.time.textContent = time;
            for (const { row, input, name, amount } of this.rows) {
                const rate = amount * stats.chance;
                const title = name + (this.zh ? ' · 每次预计 ' : ' · Expected per attempt ') + forecast.quantity(rate)
                    + (this.zh ? '，输入目标产量反推重复次数。实际产量会有波动。' : '. Edit to estimate attempts. Actual results vary.');
                if (row.title !== title) row.title = title;
                if (document.activeElement === input) continue;
                const value = count === Infinity ? '∞' : count > 0 ? forecast.quantity(rate * count) : '';
                if (input.value !== value) input.value = value;
            }
        }
    }
    //#region ActionDetailPlus
    class UpgradeItemComponent {
    }
    class InputItemComponent {
    }
    class OutputItemComponent {
    }
    class ProcessingTeaComponent {
    }
    class MWI_Calculator_ActionDetailPlus {
        // 初始化监听器
        static initialize() {
            let lastPanel = null;
            let frame = null;
            const observer = new MutationObserver(records => {
                if (document.hidden || records.every(record => record.target.closest?.('#mwi-calculator-panel'))) return;
                if (frame) return;
                frame = requestAnimationFrame(() => {
                frame = null;
                MWI_Calculator_LabyrinthLoadout.sync();
                MWI_Calculator_AlchemyForecast.sync();
                const panel = document.querySelector('[class^="SkillActionDetail_regularComponent"]');
                if (panel && panel !== lastPanel) {
                    lastPanel = panel;
                    setTimeout(() => {
                        if (panel.isConnected && !document.hidden) MWI_Calculator_ActionDetailPlus.enhanceSkillActionDetail();
                    }, 50);
                }
                });
            });
            observer.observe(document.body, { childList: true, subtree: true });
            document.addEventListener('visibilitychange', () => {
                MWI_Calculator_LabyrinthLoadout.sync();
                MWI_Calculator_AlchemyForecast.schedule();
            });
            MWI_Calculator_AlchemyForecast.schedule();
        }
        // 增强技能动作详情面板
        static enhanceSkillActionDetail() {
            const actionName = MWI_Calculator_ActionDetailPlus.getActionName();
            const actionHrid = MWI_Calculator_ActionDetailPlus.getActionHrid(actionName);
            const { upgradeItemHrid, inputItems, outputItems } = MWI_Calculator_ActionDetailPlus.calculateActionDetail(actionHrid);
            const skillActionTimeInput = document.querySelector('[class^="SkillActionDetail_maxActionCountInput"]').querySelector('input');
            const skillActionTimeButtons = document.querySelector('[class^="SkillActionDetail_maxActionCountInput"]').querySelectorAll('button');
            MWI_Calculator_ActionDetailPlus.createUpgradeItemComponent(upgradeItemHrid);
            MWI_Calculator_ActionDetailPlus.createInputItemComponents(inputItems);
            MWI_Calculator_ActionDetailPlus.createOutputItemComponents(outputItems);
            // 联动
            let linking = false;
            let editingOutput = null;
            function updateSkillActionDetail(e) {
                if (linking)
                    return;
                linking = true;
                const target = e.target;
                const index = MWI_Calculator_ActionDetailPlus.outputItemComponents.findIndex(component => component.outputItemInput === target);
                const targetValue = parseInt(target.value, 10);
                if (index !== -1) {
                    skillActionTimeInput.value = (isNaN(targetValue)) ? '∞' : Math.ceil(targetValue / MWI_Calculator_ActionDetailPlus.outputItemComponents[index].count).toString();
                    MWI_Calculator_Utils.reactInputTriggerHack(skillActionTimeInput);
                }
                const skillActionTimes = parseInt(skillActionTimeInput.value, 10);
                MWI_Calculator_ActionDetailPlus.outputItemComponents.forEach(component => {
                    if (component.outputItemInput !== target && component.outputItemInput !== editingOutput) {
                        component.outputItemInput.value = (isNaN(skillActionTimes)) ? '∞' : Math.ceil(skillActionTimes * component.count).toString();
                    }
                });
                MWI_Calculator_ActionDetailPlus.inputItemComponents.forEach(component => {
                    const inventoryCount = MWI_Calculator_ItemsMap.getCount(component.itemHrid);
                    const requiredCount = component.count * skillActionTimes;
                    if (isNaN(skillActionTimes)) {
                        component.shortageCountSpan.textContent = '';
                        component.inventoryCountSpan.style.color = '';
                    }
                    else {
                        if (requiredCount > inventoryCount) {
                            component.shortageCountSpan.textContent = MWI_Calculator_Utils.formatNumber(requiredCount - inventoryCount);
                            component.inventoryCountSpan.style.color = MWI_Calculator_UITheme.danger;
                        }
                        else {
                            component.shortageCountSpan.textContent = ' ';
                            component.inventoryCountSpan.style.color = '#E7E7E7';
                        }
                    }
                    component.inputCountSpan.textContent = '\u00A0/ ' + MWI_Calculator_Utils.formatNumber(component.count * ((isNaN(skillActionTimes) ? 1 : skillActionTimes))) + '\u00A0';
                });
                if (MWI_Calculator_ActionDetailPlus.upgradeItemComponent) {
                    if (isNaN(skillActionTimes)) {
                        MWI_Calculator_ActionDetailPlus.upgradeItemComponent.shortageCountSpan.textContent = '';
                    }
                    else {
                        const requiredCount = MWI_Calculator_ActionDetailPlus.upgradeItemComponent.count * skillActionTimes;
                        const inventoryCount = MWI_Calculator_ItemsMap.getCount(MWI_Calculator_ActionDetailPlus.upgradeItemComponent.itemHrid);
                        if (requiredCount > inventoryCount) {
                            MWI_Calculator_ActionDetailPlus.upgradeItemComponent.shortageCountSpan.textContent = MWI_Calculator_Utils.formatNumber(requiredCount - inventoryCount);
                        }
                        else {
                            MWI_Calculator_ActionDetailPlus.upgradeItemComponent.shortageCountSpan.textContent = ' ';
                        }
                    }
                }
                for (const component of MWI_Calculator_ActionDetailPlus.processingTeaComponents) {
                    component.CountSpan.textContent = isNaN(skillActionTimes) ? '∞' : Math.ceil(skillActionTimes * component.count).toString();
                }
                linking = false;
            }
            // React 受控输入会在当前事件结束后才提交状态；使用下一帧统一刷新，避免预期产物滞后一拍
            let refreshFramePending = false;
            let pendingTarget = skillActionTimeInput;
            const scheduleSkillActionDetailRefresh = (target = skillActionTimeInput) => {
                // 程序更新次数所派发的 React input/change 不再反向排队覆盖产出输入。
                if (linking) return;
                pendingTarget = editingOutput || target || skillActionTimeInput;
                if (refreshFramePending)
                    return;
                refreshFramePending = true;
                const refresh = () => {
                    refreshFramePending = false;
                    const targetToRefresh = pendingTarget;
                    pendingTarget = skillActionTimeInput;
                    updateSkillActionDetail({ target: targetToRefresh, deferred: true });
                };
                if (typeof requestAnimationFrame === 'function')
                    requestAnimationFrame(refresh);
                else
                    setTimeout(refresh, 0);
            };
            skillActionTimeInput.addEventListener('input', event => scheduleSkillActionDetailRefresh(event.target));
            skillActionTimeInput.addEventListener('change', event => scheduleSkillActionDetailRefresh(event.target));
            MWI_Calculator_ActionDetailPlus.outputItemComponents.forEach(component => {
                const input = component.outputItemInput;
                input.addEventListener('focus', () => { editingOutput = input; });
                input.addEventListener('input', event => scheduleSkillActionDetailRefresh(event.target));
                input.addEventListener('change', event => scheduleSkillActionDetailRefresh(event.target));
                input.addEventListener('blur', () => {
                    // 先消化最后一次输入（可能尚未执行到下一帧），再允许自身取整回写。
                    updateSkillActionDetail({ target: input });
                    if (editingOutput === input) editingOutput = null;
                    scheduleSkillActionDetailRefresh(skillActionTimeInput);
                });
            });
            skillActionTimeButtons.forEach(btn => {
                btn.addEventListener('click', () => {
                    scheduleSkillActionDetailRefresh(skillActionTimeInput);
                });
            });
            MWI_Calculator_ItemsMap.itemsUpdatedCallbacks.push(() => {
                scheduleSkillActionDetailRefresh(skillActionTimeInput);
            });
            // 初次填充
            scheduleSkillActionDetailRefresh(skillActionTimeInput);
            // 产出的装备物品名后追加「当前等级/装备要求等级 技能名」提示
            MWI_Calculator_ActionDetailPlus.ensureEquipmentLevelHints(outputItems);
        }
        // 获取角色当前技能等级：优先用 init_character_data 登录快照（游戏 state 无技能等级字段），
        // state.characterSkills / characterSkillLevelMap 保留作兜底
        static getCharacterSkillLevel(skillHrid) {
            if (!skillHrid) return null;
            const snapshot = MWI_Calculator.characterSkillLevelMap;
            if (snapshot instanceof Map) {
                const level = snapshot.get(skillHrid);
                if (level != null) return level;
            }
            const state = MWI_Calculator.gameObject?.state;
            const skills = state?.characterSkills;
            if (Array.isArray(skills)) {
                const found = skills.find(skill => skill?.skillHrid === skillHrid);
                if (found && found.level != null) return Number(found.level) || 0;
            }
            const levelMap = state?.characterSkillLevelMap;
            if (levelMap) {
                const value = typeof levelMap.get === 'function' ? levelMap.get(skillHrid) : levelMap[skillHrid];
                if (value != null) return Number(value) || 0;
            }
            return null;
        }
        // 产出装备等级提示：定位「产出」区块中的物品图标，装备物品名后追加「当前/要求 技能名」（幂等，React 重渲染后自动补挂）
        static equipHintObserver = null;
        static ensureEquipmentLevelHints(outputItems) {
            const panel = document.querySelector('[class^="SkillActionDetail_regularComponent"]');
            if (!panel) return;
            this.applyEquipmentLevelHints(panel, outputItems);
            this.setupEquipHintClickGuard(panel);
            if (this.equipHintObserver) this.equipHintObserver.disconnect();
            let frame = null;
            const observer = new MutationObserver(() => {
                if (frame) return;
                frame = requestAnimationFrame(() => {
                    frame = null;
                    if (!panel.isConnected) { observer.disconnect(); return; }
                    MWI_Calculator_ActionDetailPlus.applyEquipmentLevelHints(panel, outputItems);
                });
            });
            observer.observe(panel, { childList: true, subtree: true });
            this.equipHintObserver = observer;
        }
        static applyEquipmentLevelHints(panel, outputItems) {
            const zh = MWI_Calculator_I18n.isChinese();
            // 收集当前面板产出的等级不足状态，供「添加到队列/立即开始」拦截确认使用
            this.equipHintState = { unmet: false, entries: [] };
            const equipHintState = this.equipHintState;
            // 仅处理本次动作的固定产出物品，避免误伤升级基底、材料与掉落物
            const outputHrids = new Set((outputItems || []).map(item => item.itemHrid));
            const isOutputText = text => zh ? text === '产出' : /^outputs?$/i.test(text);
            // ① 定位「产出」标签
            let outputLabel = [...panel.querySelectorAll('[class*="SkillActionDetail_label"]')]
                .find(el => isOutputText((el.textContent || '').trim()));
            if (!outputLabel) {
                outputLabel = [...panel.querySelectorAll('div,span')]
                    .find(el => el.children.length === 0 && isOutputText((el.textContent || '').trim()));
            }
            if (!outputLabel) return;
            // ② 自标签向上找包含物品图标（svg use href 含 #）的最小行容器
            let scope = null;
            let node = outputLabel.parentElement;
            for (let depth = 0; node && panel.contains(node) && depth < 5; depth++, node = node.parentElement) {
                if (node.querySelector('svg use[href*="#"]')) { scope = node; break; }
            }
            // 兜底：取产出标签之后（DOM 顺序）的全部物品图标，配合产出 hrid 白名单双重过滤
            const uses = scope
                ? [...scope.querySelectorAll('svg use[href*="#"]')]
                : [...panel.querySelectorAll('svg use[href*="#"]')]
                    .filter(use => outputLabel.compareDocumentPosition(use) & Node.DOCUMENT_POSITION_FOLLOWING);
            // ③ 逐个产出物品：有装备等级要求才注入提示
            for (const use of uses) {
                const href = use.getAttribute('href') || '';
                if (!href.includes('#')) continue;
                const itemHrid = '/items/' + href.split('#').pop();
                if (!outputHrids.has(itemHrid)) continue;
                const requirements = MWI_Calculator.initClientData?.itemDetailMap?.[itemHrid]?.equipmentDetail?.levelRequirements;
                if (!Array.isArray(requirements) || requirements.length === 0) continue;
                const itemContainer = use.closest('[class*="Item_itemContainer"]');
                if (!itemContainer) continue;
                const parts = [];
                const details = [];
                let unmet = false;
                let unknown = false;
                for (const requirement of requirements) {
                    const skillHrid = requirement?.skillHrid || requirement?.skill || '';
                    const requiredLevel = Number(requirement?.level) || 0;
                    const currentLevel = this.getCharacterSkillLevel(skillHrid);
                    if (currentLevel == null) unknown = true;
                    else if (currentLevel < requiredLevel) unmet = true;
                    const skillName = MWI_Calculator_I18n.getName(skillHrid, 'skillNames');
                    const displaySkill = skillName && !String(skillName).startsWith('/')
                        ? skillName
                        : String(skillHrid).split('/').pop();
                    parts.push(`${currentLevel == null ? '?' : currentLevel}/${requiredLevel} ${displaySkill}`);
                    details.push(zh
                        ? `当前${displaySkill}等级：${currentLevel == null ? '未知' : currentLevel}，装备要求：${requiredLevel}`
                        : `${displaySkill}: ${currentLevel == null ? '?' : currentLevel}/${requiredLevel}`);
                }
                equipHintState.entries.push({
                    itemName: MWI_Calculator_I18n.getItemName(itemHrid) || itemHrid,
                    parts: parts.slice(),
                    canEquip: !unmet && !unknown,
                });
                if (unmet) equipHintState.unmet = true;
                const text = parts.join('  ');
                const color = unknown ? '#9aa4b2' : (unmet ? '#faa21e' : '#7bd88f');
                const title = `${MWI_Calculator_I18n.getItemName(itemHrid)}\n` + details.join('\n');
                // 独立成行：插在物品行容器（itemContainer 的父级，含数量+图标+名称的 flex 行）之后，
                // 落入外层纵向流中自然另起一行；不插进行容器内部——nowrap flex 会把 flex-basis:100% 压缩在名称右侧
                const rowEl = itemContainer.parentElement || itemContainer;
                let hint = rowEl.nextElementSibling;
                if (!(hint && hint.classList && hint.classList.contains('mwi-equip-level-hint'))) hint = null;
                if (!hint) {
                    hint = document.createElement('div');
                    hint.className = 'mwi-equip-level-hint';
                    hint.style.cssText = 'display:block;width:100%;margin-top:2px;font-size:12px;font-weight:600;white-space:nowrap;';
                    rowEl.insertAdjacentElement('afterend', hint);
                }
                // 仅在值变化时写入：textContent 赋值会替换文本节点产生 childList mutation，
                // 无条件写入会让面板 observer 每帧空转
                if (hint.textContent !== text) hint.textContent = text;
                if (hint.style.color !== color) hint.style.color = color;
                if (hint.title !== title) hint.title = title;
            }
        }
        // 当前面板产出装备的等级不足状态（applyEquipmentLevelHints 维护）
        static equipHintState = null;
        // 「继续」放行标志：确认弹框后放行一次按钮点击，避免拦截器二次拦截
        static equipHintClickBypass = false;
        // 拦截「添加到队列/立即开始」：产出装备等级不足时先弹确认框（捕获阶段，先于 React 合成事件）
        static setupEquipHintClickGuard(panel) {
            if (!panel || panel.dataset.mwiEquipGuard === '1') return;
            panel.dataset.mwiEquipGuard = '1';
            panel.addEventListener('click', event => {
                if (MWI_Calculator_ActionDetailPlus.equipHintClickBypass) {
                    MWI_Calculator_ActionDetailPlus.equipHintClickBypass = false;
                    return;
                }
                const button = event.target?.closest?.('button, [role="button"]');
                if (!button || !panel.contains(button)) return;
                const text = (button.textContent || '').replace(/\s+/g, '');
                // 模糊匹配：中文实际文案可能为「添加到队列/添加至队列/加入队列」等变体
                const isQueueOrStart = MWI_Calculator_I18n.isChinese()
                    ? (text.includes('队列') || text.includes('立即开始'))
                    : /queue|start/i.test(text);
                if (!isQueueOrStart) return;
                const state = MWI_Calculator_ActionDetailPlus.equipHintState;
                // 仅产出装备等级不足时弹确认框；可装备/等级未知/材料类动作直接放行
                if (!state?.unmet || state.entries.length === 0) return;
                event.preventDefault();
                event.stopImmediatePropagation();
                MWI_Calculator_ActionDetailPlus.showEquipLevelConfirmDialog(state, () => {
                    MWI_Calculator_ActionDetailPlus.equipHintClickBypass = true;
                    button.click();
                });
            }, true);
        }
        // 等级提醒确认框：当前等级/装备等级 + 制作后不可装备结论，《取消》《继续》
        static showEquipLevelConfirmDialog(state, onContinue) {
            const zh = MWI_Calculator_I18n.isChinese();
            const overlay = document.createElement('div');
            overlay.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center';
            const card = document.createElement('div');
            card.style.cssText = 'background:#2c2e45;color:#E7E7E7;border:1px solid #4a4c6a;border-radius:8px;'
                + 'padding:16px 20px;max-width:380px;box-shadow:0 8px 24px rgba(0,0,0,.5);font-size:13px;';
            const title = document.createElement('div');
            title.textContent = zh ? '等级提醒' : 'Level Reminder';
            title.style.cssText = 'font-size:15px;font-weight:700;margin-bottom:10px;color:#faa21e;text-align:center';
            card.appendChild(title);
            const body = document.createElement('div');
            // 仅展示不足的装备（等级未知不计入 unmet，不会进入弹框）
            const unmetEntries = state.entries.filter(entry => !entry.canEquip);
            for (const entry of unmetEntries) {
                const line = document.createElement('div');
                line.style.cssText = 'margin:4px 0;line-height:1.6;white-space:nowrap;';
                const nameSpan = document.createElement('span');
                nameSpan.style.fontWeight = '700';
                nameSpan.textContent = entry.itemName;
                const infoSpan = document.createElement('span');
                infoSpan.style.color = entry.canEquip ? '#7bd88f' : '#faa21e';
                infoSpan.textContent = entry.canEquip
                    ? (zh ? `：${entry.parts.join('，')}，制作后可装备` : `: ${entry.parts.join(', ')}, can be equipped after crafting`)
                    : (zh ? `：${entry.parts.join('，')}，制作后不可装备` : `: ${entry.parts.join(', ')}, cannot be equipped after crafting`);
                line.appendChild(nameSpan);
                line.appendChild(infoSpan);
                body.appendChild(line);
            }
            card.appendChild(body);
            const tip = document.createElement('div');
            tip.textContent = state.unmet
                ? (zh ? '当前等级不足，制作完成后暂时无法装备，确认继续？' : 'Insufficient level: the item cannot be equipped when finished. Continue?')
                : (zh ? '当前等级满足装备要求，确认继续？' : 'Level requirements are met. Continue?');
            tip.style.cssText = 'margin-top:8px;color:' + (state.unmet ? '#9aa4b2' : '#7bd88f');
            const buttonRow = document.createElement('div');
            buttonRow.style.cssText = 'display:flex;justify-content:space-between;gap:8px;margin-top:14px;';
            const cancelButton = document.createElement('button');
            cancelButton.type = 'button';
            cancelButton.textContent = zh ? '取消' : 'Cancel';
            cancelButton.style.cssText = 'color:#fff;border:none;border-radius:4px;padding:6px 16px;cursor:pointer;background:#6B7280';
            const continueButton = document.createElement('button');
            continueButton.type = 'button';
            continueButton.textContent = zh ? '继续' : 'Continue';
            continueButton.style.cssText = 'color:#fff;border:none;border-radius:4px;padding:6px 16px;cursor:pointer;background:#1976D2';
            buttonRow.appendChild(cancelButton);
            buttonRow.appendChild(continueButton);
            card.appendChild(buttonRow);
            overlay.appendChild(card);
            document.body.appendChild(overlay);
            const close = () => overlay.remove();
            cancelButton.addEventListener('click', close);
            overlay.addEventListener('click', event => { if (event.target === overlay) close(); });
            continueButton.addEventListener('click', () => { close(); onContinue(); });
        }
        // 创建升级物品组件
        static createUpgradeItemComponent(upgradeItemHrid) {
            MWI_Calculator_ActionDetailPlus.upgradeItemComponent = null;
            if (!upgradeItemHrid) {
                return;
            }
            const shortageCountContainer = document.querySelector('[class^="SkillActionDetail_upgradeItemSelectorInput"]')?.parentElement?.previousElementSibling;
            if (!shortageCountContainer) {
                return;
            }
            const newTextSpan = document.createElement('span');
            newTextSpan.textContent = shortageCountContainer.textContent;
            newTextSpan.style.height = window.getComputedStyle(document.querySelector('[class*="SkillActionDetail_levelRequirement"]')).height;
            shortageCountContainer.innerHTML = '';
            shortageCountContainer.appendChild(newTextSpan);
            const shortageCountDiv = document.createElement('div');
            shortageCountDiv.style.display = 'flex';
            shortageCountDiv.style.alignItems = 'flex-end';
            shortageCountDiv.style.flexDirection = 'column';
            const shortageCountSpan = document.createElement('span');
            shortageCountSpan.style.display = 'flex';
            shortageCountSpan.style.alignItems = 'center';
            shortageCountSpan.style.color = '#faa21e';
            shortageCountDiv.appendChild(shortageCountSpan);
            shortageCountContainer.appendChild(shortageCountDiv);
            MWI_Calculator_ActionDetailPlus.upgradeItemComponent = new UpgradeItemComponent();
            MWI_Calculator_ActionDetailPlus.upgradeItemComponent.itemHrid = upgradeItemHrid;
            MWI_Calculator_ActionDetailPlus.upgradeItemComponent.count = 1; // 升级物品固定需求1个
            MWI_Calculator_ActionDetailPlus.upgradeItemComponent.shortageCountSpan = shortageCountSpan;
        }
        // 创建所有输入物品组件
        static createInputItemComponents(inputItems) {
            MWI_Calculator_ActionDetailPlus.inputItemComponents = new Array();
            if (!inputItems || inputItems.length === 0) {
                return;
            }
            const inputItemComponentContainer = document.querySelector('[class^="SkillActionDetail_itemRequirements"]');
            const shortageCountContainer = inputItemComponentContainer?.parentElement?.previousElementSibling;
            if (shortageCountContainer) {
                const newTextSpan = document.createElement('span');
                newTextSpan.textContent = shortageCountContainer.textContent;
                newTextSpan.style.height = window.getComputedStyle(document.querySelector('[class*="SkillActionDetail_levelRequirement"]')).height;
                const shortageCountComponent = document.createElement('div');
                shortageCountComponent.style.display = 'flex';
                shortageCountComponent.style.alignItems = 'flex-end';
                shortageCountComponent.style.flexDirection = 'column';
                shortageCountContainer.innerHTML = '';
                shortageCountContainer.appendChild(newTextSpan);
                shortageCountContainer.appendChild(shortageCountComponent);
                const inventoryCountSpans = inputItemComponentContainer?.querySelectorAll('[class*="SkillActionDetail_inventoryCount"]');
                const inputCountSpans = inputItemComponentContainer?.querySelectorAll('[class*="SkillActionDetail_inputCount"]');
                const itemContainers = inputItemComponentContainer?.querySelectorAll('[class*="Item_itemContainer"]');
                for (let i = 0; i < itemContainers.length; i++) {
                    inputCountSpans[i].style.color = '#E7E7E7';
                    const inputItemHrid = '/items/' + itemContainers[i].querySelector('svg use').getAttribute('href').split('#').pop();
                    const inputItemCount = inputItems.find(item => item.itemHrid === inputItemHrid)?.count || 0;
                    const shortageCountSpan = document.createElement('span');
                    shortageCountSpan.style.height = window.getComputedStyle(itemContainers[i]).height;
                    shortageCountSpan.style.display = 'flex';
                    shortageCountSpan.style.alignItems = 'center';
                    shortageCountSpan.style.color = '#faa21e';
                    shortageCountComponent.appendChild(shortageCountSpan);
                    const inputItemComponent = new InputItemComponent();
                    inputItemComponent.itemHrid = inputItemHrid;
                    inputItemComponent.count = inputItemCount;
                    inputItemComponent.shortageCountSpan = shortageCountSpan;
                    inputItemComponent.inventoryCountSpan = inventoryCountSpans[i];
                    inputItemComponent.inputCountSpan = inputCountSpans[i];
                    MWI_Calculator_ActionDetailPlus.inputItemComponents.push(inputItemComponent);
                }
            }
        }
        // 创建所有输出物品组件
        static createOutputItemComponents(outputItems) {
            MWI_Calculator_ActionDetailPlus.outputItemComponents = Array();
            // 高级采集点会同时产出两种可加工原料，分别维护两行折算结果。
            MWI_Calculator_ActionDetailPlus.processingTeaComponents = [];
            let lastOutputItemComponent = document.querySelector('[class^="SkillActionDetail_maxActionCountInput"]');
            for (const outputItem of outputItems) {
                if (outputItem.count === 1 && outputItems.length === 1)
                    break; // 仅有一个产出且数量为1时不创建额外输入框
                const rawItem = outputItems.find(item =>
                    this.processableItemMap.get(item.itemHrid) === outputItem.itemHrid);
                const inputCount = rawItem && this.tryGetRecipe(outputItem.itemHrid)
                    ?.inputs.find(input => input.itemHrid === rawItem.itemHrid)?.count;
                if (inputCount > 0) {
                    // 加工茶产物
                    const processedItemComponent = this.createProcessingTeaComponent(outputItem, rawItem.count / inputCount);
                    lastOutputItemComponent.insertAdjacentElement('afterend', processedItemComponent);
                    lastOutputItemComponent = processedItemComponent;
                }
                else {
                    // 直接采集产物
                    const outputItemComponent = MWI_Calculator_ActionDetailPlus.createOutputItemComponent(outputItem);
                    lastOutputItemComponent.insertAdjacentElement('afterend', outputItemComponent);
                    lastOutputItemComponent = outputItemComponent;
                }
            }
        }
        // 创建输出物品组件
        static createOutputItemComponent(outputItem) {
            const origComponent = document.querySelector('[class^="SkillActionDetail_maxActionCountInput"]');
            if (!origComponent)
                return null;
            // 克隆外层div（不带子内容）
            const component = origComponent.cloneNode(false);
            const originalActionLabel = document.querySelector('[class^="SkillActionDetail_actionContainer"] [class^="SkillActionDetail_label"]');
            // 物品图标
            const itemIcon = document.createElement('div');
            itemIcon.style.width = window.getComputedStyle(originalActionLabel).width;
            itemIcon.style.marginRight = '2px';
            itemIcon.style.display = 'flex';
            itemIcon.style.alignItems = 'center';
            itemIcon.style.justifyContent = 'center';
            const iconHref = MWI_Calculator_Utils.getIconHrefByItemHrid(outputItem.itemHrid);
            const svg = MWI_Calculator_Utils.createIconSvg(iconHref);
            itemIcon.appendChild(svg);
            component.appendChild(itemIcon);
            // 输入框
            const origInputWrap = origComponent.querySelector('[class^="SkillActionDetail_input"]');
            const inputWrap = origInputWrap.cloneNode(true);
            const origInput = origInputWrap.querySelector('input');
            const input = inputWrap.querySelector('input');
            input.addEventListener('focus', () => { input.select(); });
            input.addEventListener('keydown', (event) => {
                if (event.key === 'Enter' && origInput) {
                    origInput.dispatchEvent(event);
                }
            });
            component.appendChild(inputWrap);
            // 快捷填充按钮
            const btns = [
                { val: 1000, txt: '1k' },
                { val: 2000, txt: '2k' },
                { val: 5000, txt: '5k' }
            ];
            const origButtons = origComponent.querySelectorAll('button');
            const buttonClass = origButtons.length > 0 ? origButtons[0].className : '';
            btns.forEach(({ val, txt }) => {
                const btn = document.createElement('button');
                btn.className = buttonClass;
                btn.textContent = txt;
                btn.addEventListener('click', () => {
                    input.value = val.toString();
                    input.dispatchEvent(new Event('input', { bubbles: true }));
                });
                component.appendChild(btn);
            });
            const outputItemComponent = new OutputItemComponent();
            outputItemComponent.count = outputItem.count;
            outputItemComponent.outputItemInput = input;
            MWI_Calculator_ActionDetailPlus.outputItemComponents.push(outputItemComponent);
            return component;
        }
        // 创建加工茶产出组件
        static createProcessingTeaComponent(processedItem, convertedCount) {
            const origComponent = document.querySelector('[class^="SkillActionDetail_maxActionCountInput"]');
            if (!origComponent)
                return null;
            // 克隆外层div（不带子内容）
            const component = origComponent.cloneNode(false);
            // 制表符
            const originalActionLabel = document.querySelector('[class^="SkillActionDetail_actionContainer"] [class^="SkillActionDetail_label"]');
            const tab = originalActionLabel.cloneNode(false);
            tab.textContent = '┗';
            tab.style.width = '24px';
            component.appendChild(tab);
            // 物品图标
            const itemIcon = document.createElement('div');
            itemIcon.style.width = '24px';
            itemIcon.style.marginRight = '2px';
            itemIcon.style.display = 'flex';
            itemIcon.style.alignItems = 'center';
            itemIcon.style.justifyContent = 'center';
            const iconHref = MWI_Calculator_Utils.getIconHrefByItemHrid(processedItem.itemHrid);
            const svg = MWI_Calculator_Utils.createIconSvg(iconHref);
            itemIcon.appendChild(svg);
            component.appendChild(itemIcon);
            // 输入框
            const origInputWrap = origComponent.querySelector('[class^="SkillActionDetail_input"]');
            const origInput = origInputWrap.querySelector('input');
            const inputWrap = origInputWrap.cloneNode(true);
            const input = inputWrap.querySelector('input');
            input.disabled = (processedItem.count === 0);
            input.addEventListener('focus', () => { input.select(); });
            input.addEventListener('keydown', (event) => {
                if (event.key === 'Enter' && origInput) {
                    origInput.dispatchEvent(event);
                }
            });
            component.appendChild(inputWrap);
            const outputItemComponent = new OutputItemComponent();
            outputItemComponent.count = processedItem.count;
            outputItemComponent.outputItemInput = input;
            MWI_Calculator_ActionDetailPlus.outputItemComponents.push(outputItemComponent);
            const slash1 = document.createElement('span');
            slash1.textContent = '+';
            slash1.style.margin = '0px 2px';
            const processingTeaSpan = document.createElement('span');
            const slash2 = document.createElement('span');
            slash2.textContent = '=';
            slash2.style.margin = '0px 2px';
            component.appendChild(slash1);
            component.appendChild(processingTeaSpan);
            component.appendChild(slash2);
            const processingTeaComponent = new ProcessingTeaComponent();
            processingTeaComponent.count = convertedCount;
            processingTeaComponent.CountSpan = processingTeaSpan;
            this.processingTeaComponents.push(processingTeaComponent);
            const totalInputWrap = origInputWrap.cloneNode(true);
            const totalInput = totalInputWrap.querySelector('input');
            totalInput.addEventListener('focus', () => { totalInput.select(); });
            totalInput.addEventListener('keydown', (event) => {
                if (event.key === 'Enter' && origInput) {
                    origInput.dispatchEvent(event);
                }
            });
            component.appendChild(totalInputWrap);
            const totalItemComponent = new OutputItemComponent();
            totalItemComponent.count = processedItem.count + convertedCount;
            totalItemComponent.outputItemInput = totalInput;
            MWI_Calculator_ActionDetailPlus.outputItemComponents.push(totalItemComponent);
            return component;
        }
        // 获取物品配方
        static tryGetRecipe(itemHrid) {
            const cache = this.renderRecipeCache;
            if (!cache) return this.buildRecipe(itemHrid);
            if (!cache.has(itemHrid)) cache.set(itemHrid, this.buildRecipe(itemHrid));
            return cache.get(itemHrid);
        }
        static buildRecipe(itemHrid) {
            const itemName = itemHrid.split('/').pop() || '';
            // 检查商店兑换
            const shopHrid = `/shop_items/${itemName}`;
            if (MWI_Calculator.initClientData?.shopItemDetailMap?.hasOwnProperty(shopHrid)) {
                const shopItemDetail = MWI_Calculator.initClientData?.shopItemDetailMap[shopHrid];
                if (shopItemDetail.category === "/shop_categories/dungeon") {
                    const recipe = { inputs: new Array, outputCount: 1 };
                    shopItemDetail.costs.forEach(cost => {
                        recipe.inputs.push({ itemHrid: cost.itemHrid, count: cost.count });
                    });
                    return recipe;
                }
            }
            // 检查制造配方
            const actionTypes = ["cheesesmithing", "crafting", "tailoring", "cooking", "brewing"];
            for (const actionType of actionTypes) {
                const actionHrid = `/actions/${actionType}/${itemName}`;
                if (MWI_Calculator.initClientData?.actionDetailMap?.hasOwnProperty(actionHrid)) {
                    // 复用 MWI_Calculator_ActionDetailPlus 的计算逻辑以获得输入/输出（考虑茶水等加成在 calculateRequiredItems 中已处理）
                    const { upgradeItemHrid, inputItems, outputItems } = MWI_Calculator_ActionDetailPlus.calculateActionDetail(actionHrid);
                    if (upgradeItemHrid) {
                        inputItems.push({ itemHrid: upgradeItemHrid, count: 1, isUpgradeBase: true });
                    } // 升级物品固定需求数量1，添加到输入中
                    let outputCount = 1;
                    if (outputItems && outputItems.length > 0) {
                        const matching = outputItems.find(o => o.itemHrid === itemHrid);
                        if (matching)
                            outputCount = matching.count || 1;
                    }
                    return { actionHrid, inputs: inputItems,
                        ...MWI_Calculator_ActionDetailPlus.getProductionOutputStats(actionHrid, itemHrid, outputCount) };
                }
            }
            return null;
        }
        // 保底只读取制造配方的固定outputItems，不将三采平均掉落当成保底。
        static getProductionOutputStats(actionHrid, itemHrid, outputCount) {
            const actionType = actionHrid.split('/')[2];
            const production = ['cheesesmithing', 'crafting', 'tailoring', 'cooking', 'brewing'].includes(actionType);
            const baseOutput = production
                ? MWI_Calculator_ActionDetailPlus.getActionDetail(actionHrid)?.outputItems?.find(item => item.itemHrid === itemHrid)?.count
                : 0;
            const randomOutput = ['cooking', 'brewing'].includes(actionType)
                && MWI_Calculator_ActionDetailPlus.getActionTypeDrinkSlots(actionType).includes('/items/gourmet_tea');
            return { outputCount, outputStdDev: randomOutput ? 0.3 * outputCount : 0,
                minimumOutputCount: Number.isFinite(baseOutput) && baseOutput > 0 ? baseOutput : 0 };
        }
        // 与游戏动作面板一致，合并技能和具体动作的加成。缺少该项时才使用旧版估算。
        static getActionBoosts(actionHrid, actionTypeHrid, ratios = null) {
            const state = MWI_Calculator.gameObject?.state;
            const boosts = new Map();
            for (const buffs of [state?.skillingActionTypeBuffsDict?.[actionTypeHrid],
                                 state?.skillingActionHridBuffsDict?.[actionHrid]]) {
                if (!Array.isArray(buffs)) continue;
                for (const buff of buffs) {
                    if (!buff?.typeHrid) continue;
                    if (ratios && Number.isFinite(buff.ratioBoost)) {
                        ratios.set(buff.typeHrid, (ratios.get(buff.typeHrid) || 0) + buff.ratioBoost);
                    }
                    if (!Number.isFinite(buff.flatBoost)) continue;
                    boosts.set(buff.typeHrid, (boosts.get(buff.typeHrid) || 0) + buff.flatBoost);
                }
            }
            return boosts;
        }
        static getGatheringOutputs(action, boosts, drinkSlots, drinkConcentration) {
            const gathering = boosts.get('/buff_types/gathering') ?? (
                (drinkSlots.includes('/items/gathering_tea') ? 0.15 * drinkConcentration : 0)
                + this.getEquipmentGatheringBuff() + this.getCommunityGatheringBuff());
            const processingTea = MWI_Calculator.initClientData?.itemDetailMap?.['/items/processing_tea']
                ?.consumableDetail?.buffs?.find(buff => buff.typeHrid === '/buff_types/processing');
            const processing = boosts.get('/buff_types/processing') ??
                (drinkSlots.includes('/items/processing_tea') ? (processingTea?.flatBoost ?? 0.15) * drinkConcentration : 0);
            const rareFind = boosts.get('/buff_types/rare_find') ?? 0;
            const totals = new Map();
            const add = (id, count) => totals.set(id, (totals.get(id) || 0) + count);
            const mean = drop => (drop.minCount + drop.maxCount) / 2;
            for (const drop of action.dropTable || []) {
                const amount = mean(drop) * drop.dropRate * (1 + gathering);
                const processed = this.processableItemMap.get(drop.itemHrid);
                add(drop.itemHrid, processed ? amount * (1 - processing) : amount);
                if (processed) add(processed, amount * processing / 2);
            }
            // 稀有原料单独掷骰，只加成掉率。与普通产出合并，不给油、陨石箱等副产物额外建行。
            for (const drop of action.rareDropTable || []) {
                if (!totals.has(drop.itemHrid) && !this.processableItemMap.has(drop.itemHrid)) continue;
                const rate = Math.min(1, drop.dropRate * (1 + rareFind));
                if (rate > 0) add(drop.itemHrid, mean(drop) * rate);
            }
            return Array.from(totals, ([itemHrid, count]) => ({ itemHrid, count }));
        }
        // 计算动作详情
        static calculateActionDetail(actionHrid) {
            const actionDetail = MWI_Calculator_ActionDetailPlus.getActionDetail(actionHrid);
            const actionType = actionDetail?.type?.split('/').pop() || '';
            // 仅支持八种常规类型
            if (!actionDetail || !actionType || !['milking', 'foraging', 'woodcutting', 'cheesesmithing', 'crafting', 'tailoring', 'cooking', 'brewing'].includes(actionType)) {
                console.warn('[MWI_Calculator] 无法获取动作详情' + actionHrid);
                return { upgradeItemHrid: null, inputItems: [], outputItems: [] };
            }
            // console.log('MWI_Calculator_ActionDetailPlus: 获取到动作详情', actionDetail);
            const upgradeItemHrid = actionDetail.upgradeItemHrid;
            const inputItems = actionDetail.inputItems ? JSON.parse(JSON.stringify(actionDetail.inputItems)) : Array();
            const outputItems = actionDetail.outputItems ? JSON.parse(JSON.stringify(actionDetail.outputItems)) : Array();
            const drinkSlots = MWI_Calculator_ActionDetailPlus.getActionTypeDrinkSlots(actionType);
            const drinkConcentration = MWI_Calculator_ActionDetailPlus.getDrinkConcentration();
            // console.log('MWI_Calculator_ActionDetailPlus: 获取到茶列表', drinkSlots, drinkConcentration);
            const boosts = this.getActionBoosts(actionHrid, actionDetail.type);
            // 检查美食茶加成
            const gourmetBuff = (drinkSlots?.some(itemHrid => itemHrid === '/items/gourmet_tea') ? 0.12 * drinkConcentration : 0);
            // 检查工匠茶加成
            const artisanBuff = boosts.get('/buff_types/artisan') ??
                (drinkSlots.includes('/items/artisan_tea') ? 0.1 * drinkConcentration : 0);
            if (['milking', 'foraging', 'woodcutting'].includes(actionType)) {
                outputItems.push(...this.getGatheringOutputs(actionDetail, boosts, drinkSlots, drinkConcentration));
            }
            if ([/*'milking', 'foraging', 'woodcutting', 'cheesesmithing', 'crafting', 'tailoring',*/ 'cooking', 'brewing'].includes(actionType)) {
                for (const outputItem of outputItems) {
                    outputItem.count = outputItem.count * (1 + gourmetBuff);
                }
            }
            if ([/*'milking', 'foraging', 'woodcutting',*/ 'cheesesmithing', 'crafting', 'tailoring', 'cooking', 'brewing'].includes(actionType)) {
                for (const inputItem of inputItems) {
                    inputItem.count = inputItem.count * (1 - artisanBuff);
                    // 仅工匠茶的非整数消耗有随机取整方差；过滤浮点误差。
                    const nearest = Math.round(inputItem.count);
                    const fractional = Math.abs(inputItem.count - nearest) < 1e-9
                        ? 0 : inputItem.count - Math.floor(inputItem.count);
                    inputItem.consumptionVariance = artisanBuff > 0 ? fractional * (1 - fractional) : 0;
                }
            }
            return { upgradeItemHrid, inputItems, outputItems };
        }
        // 获取当前动作名称
        static getActionName() {
            const actionNameDiv = document.querySelector('[class^="SkillActionDetail_name"]');
            return actionNameDiv ? actionNameDiv.textContent : '';
        }
        // 获取动作HRID
        static getActionHrid(actionName) {
            return MWI_Calculator_I18n.getHridByName(actionName, 'actionNames');
        }
        // 获取动作详情
        static getActionDetail(actionHrid) {
            return MWI_Calculator.initClientData?.actionDetailMap?.[`${actionHrid}`];
        }
        // 获取动作类型对应的饮品栏物品列表
        static getActionTypeDrinkSlots(actionType) {
            if (!actionType) {
                return [];
            }
            const drinkSlots = [];
            MWI_Calculator.gameObject?.state?.actionTypeDrinkSlotsDict?.[`/action_types/${actionType}`]?.forEach(drink => {
                if (drink && drink.itemHrid) {
                    drinkSlots.push(drink.itemHrid);
                }
            });
            // 对三采添加对应的工匠茶数据用于计算加工数量
            const processActionType = { milking: 'cheesesmithing', foraging: 'tailoring', woodcutting: 'crafting' }[actionType] || null;
            if (processActionType) {
                const processDrinkSlots = MWI_Calculator.gameObject?.state?.actionTypeDrinkSlotsDict?.[`/action_types/${processActionType}`];
                processDrinkSlots?.forEach(drink => {
                    if (drink && drink.itemHrid == '/items/artisan_tea') {
                        drinkSlots.push(drink.itemHrid);
                    }
                });
            }
            return drinkSlots;
        }
        // 获取饮品浓缩倍率
        static getDrinkConcentration() {
            const enhancementLevel = MWI_Calculator_ItemsMap.getMaxEnhancementLevel("/items/guzzling_pouch");
            if (enhancementLevel != -1) {
                return 1
                    + MWI_Calculator.initClientData?.itemDetailMap?.[`/items/guzzling_pouch`].equipmentDetail.noncombatStats.drinkConcentration
                    + MWI_Calculator.initClientData?.itemDetailMap?.[`/items/guzzling_pouch`].equipmentDetail.noncombatEnhancementBonuses.drinkConcentration
                        * MWI_Calculator.initClientData?.enhancementLevelTotalBonusMultiplierTable[enhancementLevel];
            }
            return 1;
        }
        // 获取装备采集数量加成
        static getEquipmentGatheringBuff() {
            let equipmentGatheringBuff = 0;
            const philosophers_earrings_enhancementLevel = MWI_Calculator_ItemsMap.getMaxEnhancementLevel("/items/philosophers_earrings");
            const earrings_of_gathering_enhancementLevel = MWI_Calculator_ItemsMap.getMaxEnhancementLevel("/items/earrings_of_gathering");
            const philosophers_ring_enhancementLevel = MWI_Calculator_ItemsMap.getMaxEnhancementLevel("/items/philosophers_ring");
            const ring_of_gathering_enhancementLevel = MWI_Calculator_ItemsMap.getMaxEnhancementLevel("/items/ring_of_gathering");
            if (philosophers_earrings_enhancementLevel != -1) {
                equipmentGatheringBuff = equipmentGatheringBuff
                    + MWI_Calculator.initClientData?.itemDetailMap?.[`/items/philosophers_earrings`].equipmentDetail.noncombatStats.gatheringQuantity
                    + MWI_Calculator.initClientData?.itemDetailMap?.[`/items/philosophers_earrings`].equipmentDetail.noncombatEnhancementBonuses.gatheringQuantity
                        * MWI_Calculator.initClientData?.enhancementLevelTotalBonusMultiplierTable[philosophers_earrings_enhancementLevel];
            }
            else if (earrings_of_gathering_enhancementLevel != -1) {
                equipmentGatheringBuff = equipmentGatheringBuff
                    + MWI_Calculator.initClientData?.itemDetailMap?.[`/items/earrings_of_gathering`].equipmentDetail.noncombatStats.gatheringQuantity
                    + MWI_Calculator.initClientData?.itemDetailMap?.[`/items/earrings_of_gathering`].equipmentDetail.noncombatEnhancementBonuses.gatheringQuantity
                        * MWI_Calculator.initClientData?.enhancementLevelTotalBonusMultiplierTable[earrings_of_gathering_enhancementLevel];
            }
            if (philosophers_ring_enhancementLevel != -1) {
                equipmentGatheringBuff = equipmentGatheringBuff
                    + MWI_Calculator.initClientData?.itemDetailMap?.[`/items/philosophers_ring`].equipmentDetail.noncombatStats.gatheringQuantity
                    + MWI_Calculator.initClientData?.itemDetailMap?.[`/items/philosophers_ring`].equipmentDetail.noncombatEnhancementBonuses.gatheringQuantity
                        * MWI_Calculator.initClientData?.enhancementLevelTotalBonusMultiplierTable[philosophers_ring_enhancementLevel];
            }
            else if (ring_of_gathering_enhancementLevel != -1) {
                equipmentGatheringBuff = equipmentGatheringBuff
                    + MWI_Calculator.initClientData?.itemDetailMap?.[`/items/ring_of_gathering`].equipmentDetail.noncombatStats.gatheringQuantity
                    + MWI_Calculator.initClientData?.itemDetailMap?.[`/items/ring_of_gathering`].equipmentDetail.noncombatEnhancementBonuses.gatheringQuantity
                        * MWI_Calculator.initClientData?.enhancementLevelTotalBonusMultiplierTable[ring_of_gathering_enhancementLevel];
            }
            return equipmentGatheringBuff;
        }
        // 获取社区采集数量加成
        static getCommunityGatheringBuff() {
            const communityBuffs = MWI_Calculator.gameObject?.state?.communityBuffs || [];
            for (const buff of communityBuffs) {
                if (buff.hrid === "/community_buff_types/gathering_quantity" && !buff.isDone) {
                    return buff.level * 0.005 + 0.195;
                }
            }
            return 0;
        }
    }
    MWI_Calculator_ActionDetailPlus.processableActionMap = new Map([
        ["/items/milk", "/actions/milking/cow"],
        ["/items/verdant_milk", "/actions/milking/verdant_cow"],
        ["/items/azure_milk", "/actions/milking/azure_cow"],
        ["/items/burble_milk", "/actions/milking/burble_cow"],
        ["/items/crimson_milk", "/actions/milking/crimson_cow"],
        ["/items/rainbow_milk", "/actions/milking/unicow"],
        ["/items/holy_milk", "/actions/milking/holy_cow"],
        ["/items/eternal_milk", "/actions/milking/eternal_holy_cow"],
        ["/items/log", "/actions/woodcutting/tree"],
        ["/items/birch_log", "/actions/woodcutting/birch_tree"],
        ["/items/cedar_log", "/actions/woodcutting/cedar_tree"],
        ["/items/purpleheart_log", "/actions/woodcutting/purpleheart_tree"],
        ["/items/ginkgo_log", "/actions/woodcutting/ginkgo_tree"],
        ["/items/redwood_log", "/actions/woodcutting/redwood_tree"],
        ["/items/arcane_log", "/actions/woodcutting/arcane_tree"],
        ["/items/ancient_log", "/actions/woodcutting/ancient_arcane_tree"],
        ["/items/cotton", "/actions/foraging/cotton"],
        ["/items/flax", "/actions/foraging/flax"],
        ["/items/bamboo_branch", "/actions/foraging/bamboo_branch"],
        ["/items/cocoon", "/actions/foraging/cocoon"],
        ["/items/radiant_fiber", "/actions/foraging/radiant_fiber"],
        ["/items/ethereal_fiber", "/actions/foraging/ethereal_radiant_fiber"],
        ["/items/eternal_cheese", "/actions/cheesesmithing/eternal_cheese"],
        ["/items/ancient_lumber", "/actions/crafting/ancient_lumber"],
        ["/items/dragon_leather", "/actions/tailoring/dragon_leather"],
        ["/items/ethereal_fabric", "/actions/tailoring/ethereal_fabric"]
    ]);
    MWI_Calculator_ActionDetailPlus.processableItemMap = new Map([
        ["/items/milk", "/items/cheese"],
        ["/items/verdant_milk", "/items/verdant_cheese"],
        ["/items/azure_milk", "/items/azure_cheese"],
        ["/items/burble_milk", "/items/burble_cheese"],
        ["/items/crimson_milk", "/items/crimson_cheese"],
        ["/items/rainbow_milk", "/items/rainbow_cheese"],
        ["/items/holy_milk", "/items/holy_cheese"],
        ["/items/eternal_milk", "/items/eternal_cheese"],
        ["/items/log", "/items/lumber"],
        ["/items/birch_log", "/items/birch_lumber"],
        ["/items/cedar_log", "/items/cedar_lumber"],
        ["/items/purpleheart_log", "/items/purpleheart_lumber"],
        ["/items/ginkgo_log", "/items/ginkgo_lumber"],
        ["/items/redwood_log", "/items/redwood_lumber"],
        ["/items/arcane_log", "/items/arcane_lumber"],
        ["/items/ancient_log", "/items/ancient_lumber"],
        ["/items/cotton", "/items/cotton_fabric"],
        ["/items/flax", "/items/linen_fabric"],
        ["/items/bamboo_branch", "/items/bamboo_fabric"],
        ["/items/cocoon", "/items/silk_fabric"],
        ["/items/radiant_fiber", "/items/radiant_fabric"],
        ["/items/ethereal_fiber", "/items/ethereal_fabric"],
        ["/items/rough_hide", "/items/rough_leather"],
        ["/items/reptile_hide", "/items/reptile_leather"],
        ["/items/gobo_hide", "/items/gobo_leather"],
        ["/items/beast_hide", "/items/beast_leather"],
        ["/items/umbral_hide", "/items/umbral_leather"],
        ["/items/dragon_hide", "/items/dragon_leather"]
    ]);
    //#endregion
    //#region Utils
    class MWI_Calculator_Utils {
        // 格式化数字
        static formatNumber(num) {
            // 类型和有效性检查
            if (!Number.isFinite(num)) {
                return '0';
            }
            // // 确保非负数
            // const normalizedNum = Math.max(0, num);
            const normalizedNum = num;
            // 小于1000：保留1位小数，但如果小数为0则只显示整数
            if (normalizedNum <= 999) {
                const fixed = normalizedNum.toFixed(1);
                return fixed.endsWith('.0') ? Math.round(normalizedNum).toString() : fixed;
            }
            // 小于100,000：向上取整
            if (normalizedNum <= 99999) {
                return Math.ceil(normalizedNum).toString();
            }
            // 小于10,000,000：显示xxxK (100K~9999K)
            if (normalizedNum <= 9999999) {
                return `${Math.floor(normalizedNum / 1000)}K`;
            }
            // 小于10,000,000,000：显示xxxM (100M~9999M)
            if (normalizedNum <= 9999999999) {
                return `${Math.floor(normalizedNum / 1000000)}M`;
            }
            // 小于10,000,000,000,000：显示xxxB (100B~9999B)
            if (normalizedNum <= 9999999999999) {
                return `${Math.floor(normalizedNum / 1000000000)}B`;
            }
            // 更大的数值显示NaN
            return 'NaN';
        }
        // 获取物品排序索引
        static getSortIndexByItemHrid(hrid) {
            return (MWI_Calculator.initClientData?.itemDetailMap?.[hrid]?.sortIndex || 9999);
        }
        // 获取技能排序索引
        static getSortIndexByHouseRoomHrid(hrid) {
            return (MWI_Calculator.initClientData?.houseRoomDetailMap?.[hrid]?.sortIndex || 0) - 9999;
        }
        // 普通图标直接复用游戏的同源 SVG。正式服只为本服没有的物品补图。
        static spriteUrls = {};
        static itemIndexTask = null;
        static testItemsTask = null;
        static extraItemUrls = new Map();
        static async indexLocalItems(url) {
            try {
                const response = await fetch(url, { mode: 'same-origin', cache: 'force-cache' });
                if (!response.ok) throw new Error('本服物品图标库读取失败');
                const svg = await response.text();
                const ids = new Set();
                for (const [, id] of svg.matchAll(/<symbol\b[^>]*?\sid\s*=\s*["']([^"']+)["']/g)) ids.add(id);
                if (!ids.size) throw new Error('本服物品图标库缺少 symbol');
                return ids;
            } catch (error) {
                console.warn('[MWI_Calculator] 无法检查缺失图标，继续使用本服图标', error);
                return null;
            }
        }
        // Chrome 对同一 Blob 的不同 #id 可能逐个解析整库。只取单个 symbol 及其引用的渐变、遮罩等。
        static extractItemSvg(symbol, serializer) {
            const nodes = [symbol];
            const parts = [];
            for (const node of nodes) {
                const text = serializer.serializeToString(node);
                parts.push(text);
                for (const [, id] of text.matchAll(/(?:\bhref=["']#|url\(\s*['"]?#)([\w.:-]+)/g)) {
                    const ref = symbol.ownerDocument.getElementById(id);
                    if (ref && !nodes.some(n => n.contains(ref) || ref.contains(n))) nodes.push(ref);
                }
            }
            return '<svg xmlns="http://www.w3.org/2000/svg"><defs>' + parts.join('') + '</defs></svg>';
        }
        static async loadTestItemSprite(localIds) {
            const host = location.hostname.match(/^www\.(milkywayidle(?:cn)?\.com)$/);
            if (!host) return;
            const origin = 'https://test.' + host[1];
            // SVG use 不能直接引用跨域文件。仅匿名读取测试服公开资源，转为页面内的 Blob URL。
            const read = path => new Promise((resolve, reject) => {
                const fail = () => reject(new Error('测试服图标资源请求失败'));
                GM_xmlhttpRequest({
                    method: 'GET', url: origin + path, anonymous: true, redirect: 'error',
                    timeout: 20000, nocache: path === '/asset-manifest.json',
                    onload: response => {
                        if (response.status !== 200 || (response.finalUrl && !response.finalUrl.startsWith(origin + '/'))) return fail();
                        resolve(response.responseText);
                    },
                    onerror: fail, ontimeout: fail, onabort: fail,
                });
            });
            try {
                const manifest = JSON.parse(await read('/asset-manifest.json'));
                const path = Object.values(manifest.files || {}).find(value =>
                    typeof value === 'string' && /^\/static\/media\/items_sprite(?:\.[\w-]+)?\.svg$/.test(value));
                if (!path) throw new Error('未找到测试服物品图标库');
                if (this.spriteUrls.items === location.origin + path) return;
                const svg = await read(path);
                // 只在独立 XML 文档中解析，远端节点不插入游戏页面，也不长期保留整库。
                const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
                const symbols = doc.querySelectorAll('symbol[id]');
                if (doc.documentElement.localName !== 'svg' || doc.querySelector('parsererror') || !symbols.length) {
                    throw new Error('测试服物品图标库不完整');
                }
                const extra = new Map();
                const serializer = new XMLSerializer();
                for (const symbol of symbols) {
                    if (!localIds.has(symbol.id)) extra.set(symbol.id, this.extractItemSvg(symbol, serializer));
                }
                return extra;
            } catch (error) {
                console.warn('[MWI_Calculator] 测试服物品图标加载失败，继续使用本服图标', error);
            }
        }
        static async bindExtraItem(use, id) {
            const localIds = await (this.itemIndexTask ??= this.indexLocalItems(this.spriteUrls.items));
            if (!localIds || localIds.has(id)) return;
            const extra = await (this.testItemsTask ??= this.loadTestItemSprite(localIds));
            if (extra?.has(id)) {
                const blob = new Blob([extra.get(id)], { type: 'image/svg+xml' });
                this.extraItemUrls.set(id, URL.createObjectURL(blob));
                extra.delete(id);
            }
            const url = this.extraItemUrls.get(id);
            if (url) use.setAttribute('href', url + '#' + id);
        }
        static refreshSprite(type) {
            for (const use of document.querySelectorAll(`use[data-mwi-sprite="${type}"]`)) {
                this.bindSprite(use, type, use.getAttribute('data-mwi-icon'));
            }
        }
        static bindSprite(use, type, id) {
            const url = this.spriteUrls[type];
            if (!url) return;
            const extra = type === 'items' && this.extraItemUrls.get(id);
            use.setAttribute('href', (extra || url) + '#' + id);
            if (type === 'items' && id && !extra && location.hostname.startsWith('www.')) {
                void this.bindExtraItem(use, id);
            }
        }
        static registerSprite(href) {
            if (typeof href !== 'string' || !href.includes('_sprite')) return;
            let url;
            try { url = new URL(href, document.baseURI); }
            catch { return; }
            const type = url.pathname.match(/\/(items|skills|misc)_sprite(?:\.[\w-]+)?\.svg$/)?.[1];
            if (!type || url.origin !== location.origin || this.spriteUrls[type]) return;
            url.hash = '';
            this.spriteUrls[type] = url.href;
            this.refreshSprite(type);
        }
        static async initializeIconSprites() {
            window.addEventListener('pagehide', event => {
                if (event.persisted) return;
                for (const url of this.extraItemUrls.values()) URL.revokeObjectURL(url);
                this.extraItemUrls.clear();
            });
            const complete = () => Object.keys(this.spriteUrls).length === 3;
            for (const use of document.querySelectorAll('[class^="GamePage"] svg use')) {
                this.registerSprite(use.getAttribute('href') || use.getAttributeNS('http://www.w3.org/1999/xlink', 'href') || use.getAttribute('xlink:href'));
                if (complete()) return;
            }
            // 手机端或尚未打开库存时，页面可能缺少某类图标。
            try {
                const response = await fetch('/asset-manifest.json', { cache: 'no-cache', mode: 'same-origin' });
                if (response.ok) {
                    const manifest = await response.json();
                    for (const path of Object.values(manifest.files || {})) this.registerSprite(path);
                }
            } catch { /* 清单不可用时，继续从游戏加载的资源识别。 */ }
            if (complete()) return;
            for (const entry of performance.getEntriesByType('resource')) this.registerSprite(entry.name);
            if (complete() || typeof PerformanceObserver === 'undefined') return;
            const observer = new PerformanceObserver(list => {
                for (const entry of list.getEntries()) this.registerSprite(entry.name);
                if (complete()) observer.disconnect();
            });
            observer.observe({ entryTypes: ['resource'] });
        }
        // 只缓存图标类别和名称，防止预设或搜索结果长期持有旧地址。
        static getIconHref(type, hrid) {
            return type + '#' + (hrid.split('/').pop() || '');
        }
        // 获取物品图标链接
        static getIconHrefByItemHrid(itemHrid) {
            return this.getIconHref('items', itemHrid);
        }
        // 获取技能图标链接
        static getIconHrefBySkillHrid(skillHrid) {
            return this.getIconHref('skills', skillHrid);
        }
        // 获取房屋图标链接
        static getIconHrefByHouseRoomHrid(houseRoomHrid) {
            return MWI_Calculator_Utils.getIconHrefBySkillHrid(MWI_Calculator.initClientData?.houseRoomDetailMap?.[houseRoomHrid]?.skillHrid || houseRoomHrid);
        }
        // 获取杂项图标链接
        static getIconHrefByMiscHrid(hrid) {
            return this.getIconHref('misc', hrid);
        }
        // 创建图标SVG元素
        static createIconSvg(iconHref) {
            const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
            svg.setAttribute('width', '18px');
            svg.setAttribute('height', '18px');
            svg.style.display = 'block';
            const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
            const ref = /^(items|skills|misc)#(.*)$/.exec(iconHref);
            if (ref) {
                use.setAttribute('data-mwi-sprite', ref[1]);
                use.setAttribute('data-mwi-icon', ref[2]);
                this.bindSprite(use, ref[1], ref[2]);
            } else {
                use.setAttribute('href', iconHref);
            }
            svg.appendChild(use);
            return svg;
        }
        // 触发React对input元素的变更检测
        static reactInputTriggerHack(inputElem) {
            const lastValue = inputElem.value;
            const event = new Event("input", { bubbles: true });
            // 添加自定义标记
            event.simulated = true;
            // 访问React内部的value tracker
            const tracker = inputElem._valueTracker;
            if (tracker) {
                // 触发变更：设置为不同的值以触发React的change检测
                tracker.setValue(lastValue === '' ? ' ' : '');
            }
            inputElem.dispatchEvent(event);
        }
    }
    //#endregion
    //#region I18n
    class MWI_Calculator_I18n {
        // 获取当前游戏语言
        static getGameLanguage() {
            return MWI_Calculator.gameObject?.props.i18n.language || 'zh';
        }
        static isChinese() {
            return String(this.getGameLanguage() || '').replaceAll('_', '-').toLowerCase().startsWith('zh');
        }
        // 获取物品名称
        static getItemName(itemHrid) {
            return MWI_Calculator_I18n.getName(itemHrid, "itemNames");
        }
        // 获取名称
        static getName(hrid, category) {
            if (!hrid || !category) {
                return hrid;
            }
            // 特例自定义itemCategory名称
            if (category === 'itemCategoryNames') {
                switch (hrid) {
                    case '/item_categories/house_rooms':
                        return MWI_Calculator_I18n.isChinese() ? '房屋' : 'House';
                    case '/item_categories/tea':
                        return MWI_Calculator_I18n.isChinese() ? '茶' : 'Tea';
                    case '/item_categories/coffee':
                        return MWI_Calculator_I18n.isChinese() ? '咖啡' : 'Coffee';
                    case '/item_categories/materials':
                        return MWI_Calculator_I18n.isChinese() ? '材料' : 'Materials';
                    case '/item_categories/refinement':
                        return MWI_Calculator_I18n.isChinese() ? '精炼' : 'Refinement';
                    case '/item_categories/talisman':
                        return MWI_Calculator_I18n.isChinese() ? '符石' : 'Talismans';
                }
            }
            const resources = MWI_Calculator.gameObject?.props?.i18n?.options?.resources || {};
            const language = String(MWI_Calculator_I18n.getGameLanguage() || "").replaceAll("_", "-");
            const localeCandidates = [language, language.split("-")[0], language.toLowerCase(), language.toLowerCase().split("-")[0]];
            for (const locale of localeCandidates) {
                const translated = resources?.[locale]?.translation?.[category]?.[hrid];
                if (translated) return translated;
                const matchedKey = Object.keys(resources).find((key) => key.toLowerCase() === locale.toLowerCase());
                const matched = matchedKey && resources?.[matchedKey]?.translation?.[category]?.[hrid];
                if (matched) return matched;
            }
            const detailName = category === "itemNames" ? MWI_Calculator.initClientData?.itemDetailMap?.[hrid]?.name : null;
            if (detailName) return detailName;
            return hrid;
        }
        // 通过物品名称获取物品HRID
        static getItemHridByName(itemName) {
            return MWI_Calculator_I18n.getHridByName(itemName, "itemNames");
        }
        // 通过名称获取HRID
        static getHridByName(name, category) {
            if (!name || !category) {
                return null;
            }
            const resources = MWI_Calculator.gameObject?.props?.i18n?.options?.resources || {};
            const language = String(MWI_Calculator_I18n.getGameLanguage() || "").replaceAll("_", "-");
            const locales = [language, language.split("-")[0], language.toLowerCase()];
            for (const locale of locales) {
                const key = Object.keys(resources).find((candidate) => candidate.toLowerCase() === locale.toLowerCase());
                const table = resources?.[locale]?.translation?.[category] || resources?.[key]?.translation?.[category] || {};
                const found = Object.entries(table).find(([, value]) => (value || "").toLowerCase() === name.toLowerCase().trim());
                if (found) return found[0];
            }
            return null;
        }
    }
    //#endregion
    //#region ItemsMap
    class MWI_Calculator_ItemsMap {
        // 获取物品数量
        static getCount(itemHrid, enhancementLevel = 0) {
            return MWI_Calculator_ItemsMap.map.get(itemHrid)?.get(enhancementLevel) ?? 0;
        }
        // 拥有总数（含强化库存）：+N 版本同样计入拥有，与目标行口径一致。
        static getTotalOwnedCount(itemHrid) {
            let owned = this.getCount(itemHrid);
            const levels = this.map.get(itemHrid);
            if (levels) {
                for (const [level, count] of levels) {
                    if (level > 0 && count > 0) owned += count;
                }
            }
            return owned;
        }
        // 总共只有一件时省略 *1，多件按强化等级从高到低列出各档数量。
        static getEnhancedOwnedDetail(itemHrid) {
            const levels = this.map.get(itemHrid);
            if (!levels) return '';
            const enhanced = [...levels].filter(([level, count]) => level > 0 && count > 0);
            if (enhanced.length === 1 && enhanced[0][1] === 1 && !levels.get(0)) {
                return '+' + enhanced[0][0];
            }
            return enhanced.sort(([a], [b]) => b - a)
                .map(([level, count]) => `+${level}*${count}`).join('、');
        }
        static getEnhancedInventoryMap() {
            const result = new Map();
            for (const [hrid, levels] of this.map) {
                const enhanced = new Map([...levels].filter(([level, count]) => level > 0 && count > 0));
                if (enhanced.size) result.set(hrid, enhanced);
            }
            return result;
        }
        static getInventoryOnlyCount(itemHrid, level = 0) {
            return this.locationItems?.get(itemHrid)?.get('/item_locations/inventory')?.get(level) || 0;
        }
        static isMaterialLocation(location) {
            return location === '/item_locations/inventory' || /^\/item_locations\/(two_hand|main_hand|off_hand|back|head|body|legs|hands|feet|pouch|belt|neck|earrings|ring|charm|trinket|milking_tool|foraging_tool|woodcutting_tool|cheesesmithing_tool|crafting_tool|tailoring_tool|cooking_tool|brewing_tool|alchemy_tool|enhancing_tool)$/.test(location);
        }
        // 获取所有物品数量
        static getInventoryMap() {
            const inventoryMap = new Map();
            MWI_Calculator_ItemsMap.map.forEach((enhancementMap, itemHrid) => {
                inventoryMap.set(itemHrid, enhancementMap.get(0) || 0);
            });
            return inventoryMap;
        }
        // 获取物品最高强化等级
        static getMaxEnhancementLevel(itemHrid) {
            const m = MWI_Calculator_ItemsMap.map.get(itemHrid);
            if (!m) {
                return -1;
            }
            let max = -1;
            for (const [level, count] of m) {
                if (count > 0 && level > max) {
                    max = level;
                }
            }
            return max;
        }
        // 更新物品数据
        static update(endCharacterItems) {
            if (!endCharacterItems) {
                return;
            }
            let changed = false;
            this.locationItems ||= new Map();
            const touched = new Set();
            for (const item of endCharacterItems) {
                const location = item.itemLocationHrid || '/item_locations/inventory';
                const level = item.enhancementLevel;
                if (!this.isMaterialLocation(location) || !Number.isInteger(level) || level < 0 || !Number.isFinite(item.count)) continue;
                if (!this.locationItems.has(item.itemHrid)) this.locationItems.set(item.itemHrid, new Map());
                const locations = this.locationItems.get(item.itemHrid);
                if (!locations.has(location)) locations.set(location, new Map());
                const levels = locations.get(location);
                const count = Math.max(0, item.count);
                // 位置变化即使不改变总数也通知刷新（强化跳转/卸装提示需要最新位置）。
                if ((levels.get(level) || 0) !== count) changed = true;
                if (count > 0) levels.set(level, count);
                else levels.delete(level);
                if (!levels.size) locations.delete(location);
                if (!locations.size) this.locationItems.delete(item.itemHrid);
                touched.add(item.itemHrid);
            }
            // 同一批穿脱消息全部处理完后汇总，避免仓库与装备槽互相覆盖。
            for (const hrid of touched) {
                const totals = new Map();
                for (const levels of this.locationItems.get(hrid)?.values() || []) {
                    for (const [level, count] of levels) totals.set(level, (totals.get(level) || 0) + count);
                }
                if (totals.size) this.map.set(hrid, totals);
                else this.map.delete(hrid);
            }
            if (!changed) return;
            MWI_Calculator_ItemsMap.itemsUpdatedCallbacks.forEach(cb => {
                try {
                    cb(endCharacterItems);
                }
                catch (e) {
                    console.error('[MWI_Calculator] Error in item updated callback:', e);
                }
            });
        }
        // 清空物品数据
        static clear() {
            MWI_Calculator_ItemsMap.map.clear();
            this.locationItems?.clear();
        }
    }
    /** 物品数据映射表：itemHrid -> (enhancementLevel -> count) */
    MWI_Calculator_ItemsMap.map = new Map();
    MWI_Calculator_ItemsMap.itemsUpdatedCallbacks = [];
    //#endregion
    // 图书馆升级用书保护。只读取当前角色和游戏配方，不依赖计算器目标或物品名称。
    class MWI_Calculator_LibraryBooks {
        static menuSelector = 'div[class*="Item_actionMenu__"]';
        static itemSelector = 'div[class*="Item_item__"]';
        static unlocked = new WeakMap();
        static reserve(itemHrid, state) {
            const room = '/house_rooms/library';
            const costs = MWI_Calculator.initClientData?.houseRoomDetailMap?.[room]?.upgradeCostsMap;
            if (!costs || !state?.characterHouseRoomDict) return 0;
            const level = Number(state.characterHouseRoomDict[room]?.level ?? 0);
            let total = 0;
            for (const [target, materials] of Object.entries(costs)) {
                if (!(Number(target) > level) || !Array.isArray(materials)) continue;
                for (const material of materials) {
                    if (material?.itemHrid === itemHrid && material.count > 0) total += Number(material.count);
                }
            }
            return Math.ceil(total);
        }
        // 菜单通过 React Portal 显示。沿组件树找到它对应的库存堆叠，避免把 1K 等缩写当作精确库存。
        static bookInfo(element) {
            const key = Reflect.ownKeys(element).find(k => typeof k === 'string' && k.startsWith('__reactFiber$'));
            for (let fiber = key && element[key]; fiber; fiber = fiber.return) {
                const item = fiber.stateNode;
                if (typeof item?.props?.learnAbilityBookHandler !== 'function' || typeof item.actionAmountChanged !== 'function') continue;
                const { itemHrid, itemLocationHrid, count } = item.props;
                if (itemLocationHrid && itemLocationHrid !== '/item_locations/inventory') return null;
                const state = MWI_Calculator.gameObject?.state;
                const reserve = this.reserve(itemHrid, state);
                if (!reserve || !Number.isFinite(count)) return null;
                const available = Math.max(0, count - reserve);
                const identity = [state.character?.id, itemHrid, MWI_Calculator_Calculator.characterGeneration].join(':');
                return { item, reserve, available, identity };
            }
            return null;
        }
        static learnButton(menu, info) {
            const label = info.item.props.t?.('item.learn');
            return [...menu.querySelectorAll(':scope > button')].find(button => {
                const text = button.textContent.trim();
                return (label && text.startsWith(label)) || /^(学习|學習|Learn\b)/i.test(text);
            });
        }
        static blocked(menu, info) {
            if (!info || this.unlocked.get(menu) === info.identity) return false;
            const input = menu.querySelector('[class*="Item_amountInputContainer"] input');
            return info.available === 0 || Number(info.item.state.actionAmount) > info.available
                || Number(input?.value) > info.available;
        }
        // 防手滑可能运行在独立的脚本环境中，属性不可见时按它的放行提示和所在行识别。
        static otherUnlock(menu, learn) {
            if (learn._unlockBtn?.isConnected) return learn._unlockBtn;
            if (!learn.disabled) return null;
            return [...menu.querySelectorAll(':scope > button[title]')].find(button =>
                /^(临时恢复此按钮|Temporarily restore this button)/.test(button.title)
                && Math.abs(button.offsetTop - learn.offsetTop) < 3);
        }
        static sync(menu) {
            const info = this.bookInfo(menu);
            const learn = info && this.learnButton(menu, info);
            const previous = menu.querySelector('[data-mwi-library-locked]');
            let unlock = menu.querySelector('[data-mwi-library-unlock]');
            // 若同时启用了防手滑的全局学习锁，复用它的放行按钮。
            if (learn) this.observer.observe(menu, { childList: true });
            const lock = learn && this.blocked(menu, info) && !this.otherUnlock(menu, learn);
            if (previous && (!lock || previous !== learn)) {
                previous.removeAttribute('data-mwi-library-locked');
                previous.removeAttribute('inert');
                previous.style.removeProperty('--mwi-book-gap');
            }
            if (!lock) {
                unlock?.remove();
                return;
            }
            const h = learn.offsetHeight || 30;
            if (!unlock) {
                unlock = document.createElement('button');
                unlock.type = 'button';
                unlock.dataset.mwiLibraryUnlock = '';
                unlock.innerHTML = '<svg width="60%" height="60%" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 9.9-1"/></svg>';
                menu.appendChild(unlock);
            }
            // 用 inert 隔离点击和键盘操作，保留游戏原有的等级、战斗和数量限制。
            learn.setAttribute('data-mwi-library-locked', '');
            learn.setAttribute('inert', '');
            learn.style.setProperty('--mwi-book-gap', (h + 4) + 'px');
            const title = MWI_Calculator_I18n.isChinese()
                ? `图书馆升级需预留 ${info.reserve} 本，可学习 ${info.available} 本。点击临时解锁，关闭菜单后恢复。`
                : `Reserve ${info.reserve} for the Library. ${info.available} available. Unlock until this menu closes.`;
            unlock.title = title;
            unlock.setAttribute('aria-label', title);
            Object.assign(unlock.style, { width: h + 'px', height: h + 'px', top: learn.offsetTop + 'px', right: getComputedStyle(menu).paddingRight });
        }
        static onClick(event) {
            const menu = event.target.closest?.(this.menuSelector);
            if (!menu) {
                if (event.target.closest?.(this.itemSelector)) this.schedule();
                return;
            }
            const button = event.target.closest('button');
            if (!button) return;
            const info = this.bookInfo(menu);
            if (!info) return;
            const learn = this.learnButton(menu, info);
            if (!learn) return;
            const ownUnlock = button.hasAttribute('data-mwi-library-unlock');
            if (ownUnlock || button === this.otherUnlock(menu, learn)) {
                this.unlocked.set(menu, info.identity);
                if (Number(info.item.state.actionAmount) === 0) info.item.actionAmountChanged({ target: { value: '1' } });
                this.sync(menu);
                if (!ownUnlock) return;
            } else if (button.closest('[class*="Item_amountInputContainer"]')) {
                const text = button.textContent.trim();
                if (text !== info.item.props.t?.('item.all') && !/^(全部|All)$/i.test(text)) {
                    this.schedule();
                    return;
                }
                // 游戏的文本输入会把 0 修正为 1。无剩余时显示 0，解锁后再恢复到 1。
                info.item.setState({ actionAmount: info.available, isConfirmingSell: false });
            } else if (button !== learn || !this.blocked(menu, info)) return;
            event.preventDefault();
            event.stopImmediatePropagation();
            this.schedule();
        }
        static schedule() {
            if (this.frame) return;
            this.frame = requestAnimationFrame(() => {
                this.frame = null;
                const menus = document.querySelectorAll(this.menuSelector);
                this.menuOpen = menus.length > 0;
                for (const menu of menus) this.sync(menu);
            });
        }
        static initialize() {
            const style = document.createElement('style');
            style.textContent = `
                div[class*="Item_actionMenu__"]:has(> [data-mwi-library-unlock]) { position:relative; }
                button[data-mwi-library-locked] { width:calc(100% - var(--mwi-book-gap)) !important; align-self:flex-start; opacity:.5; }
                button[data-mwi-library-unlock] { position:absolute; box-sizing:border-box; padding:0; display:flex;
                    align-items:center; justify-content:center; background:#2c2e45; color:#cfd6f5; border:1px solid #4a4c6a;
                    border-radius:4px; cursor:pointer; z-index:20; }
            `;
            document.head.appendChild(style);
            document.addEventListener('click', event => this.onClick(event), true);
            const onAmount = event => {
                if (event.target.closest?.(this.menuSelector)) this.schedule();
            };
            document.addEventListener('input', onAmount, true);
            document.addEventListener('change', onAmount, true);
            // 库存右键是直接学习一本的快捷操作，不能消耗预留部分。
            document.addEventListener('contextmenu', event => {
                const icon = event.target.closest?.(this.itemSelector);
                if (!icon || this.bookInfo(icon)?.available !== 0) return;
                event.preventDefault();
                event.stopImmediatePropagation();
            }, true);
            // 只观察弹窗的挂载、卸载及当前书本菜单的直接子节点，不遍历整页变更。
            this.observer = new MutationObserver(() => this.schedule());
            this.observer.observe(document.body, { childList: true });
            this.schedule();
        }
    }

    //#region MWI_Calculator
    class MWI_Calculator {
        // 启动
        static start() {
            MWI_Calculator.setupWebSocketInterceptor();
            MWI_Calculator.waitForElement('[class^="GamePage"]', () => {
                MWI_Calculator.initialize();
            });
        }
        /**
         * 设置 WebSocket 消息拦截器（**只读取**，不发送任何东西）。
         * ⚠️ 与其它 MWI 系列脚本共存时必须"协作"，否则互相包裹 getter：
         *    前一个脚本把 data 定义成实例自有属性（默认 configurable:false），
         *    后一个脚本再 defineProperty 会抛 TypeError，异常从 getter 冒出去打断游戏收包 → 游戏卡死。
         * 做法：① 共享消息总线 unsafeWindow.MWI_MessageBus；
         *      ② 共享标记 unsafeWindow.MWI_WS_HOOKED，只挂一层；
         *      ③ 防重入的 defineProperty 带 configurable:true 且 try/catch 兜住。
         * 游戏消息的筛选由 handleWebSocketMessage 按消息类型完成（非游戏消息解析失败会被忽略）。
         */
        static setupWebSocketInterceptor() {
            const win = (typeof unsafeWindow !== "undefined" && unsafeWindow) || window;
            const bus = win.MWI_MessageBus || (win.MWI_MessageBus = new Set());
            bus.add(message => {
                try {
                    MWI_Calculator?.handleWebSocketMessage(message);
                }
                catch (e) {
                    // 拦截失败不能影响游戏本身的收发
                }
            });
            if (win.MWI_WS_HOOKED) {
                console.log("[MWI_Calculator] 已有 MWI 脚本挂过 WebSocket 拦截，这里只订阅（避免双重包装导致卡死）");
                return;
            }
            const oriGet = Object.getOwnPropertyDescriptor(MessageEvent.prototype, "data")?.get;
            if (!oriGet) {
                return;
            }
            win.MWI_WS_HOOKED = true;
            Object.defineProperty(MessageEvent.prototype, "data", {
                get: function () {
                    const message = oriGet.call(this);
                    // 防重入：实例自有属性。configurable 必须为 true，
                    // 否则别的 MWI 脚本再定义会抛 TypeError（就是卡死的真凶）
                    try {
                        Object.defineProperty(this, "data", { value: message, configurable: true, writable: true });
                    }
                    catch (e) {
                        // 已被别的脚本定义过，忽略
                    }
                    try {
                        bus.forEach(listener => listener(message));
                    }
                    catch (e) {
                        // 拦截失败不能影响游戏本身的收发
                    }
                    return message;
                }
            });
        }
        // 处理 WebSocket 消息
        // 性能分层：
        //   ① 计算器页签未激活（或浏览器页签隐藏）时：物品增量完全跳过——不做任何
        //      子串扫描与解析，激活时由 resyncItemsFromGameState 从游戏实时背包
        //      （characterItemMap）全量重建，数据精确无积压；
        //      仅保留 init_character_data 检测（切角色可能发生在不可见期，会话必须跟上）；
        //   ② 页签激活时：裸子串预筛（兼容空格差异，误命中无害）→ 只解析两类载荷；
        //   ③ 重建数据源不可用（游戏state未就绪/结构变化）时退回常规预筛+解析，
        //      避免数据永久陈旧。
        // 挂起判断用 calculatorActive/document.hidden 标志位，避免每条消息触发
        // isPanelVisible 的 getClientRects/getComputedStyle 强制布局计算。
        static handleWebSocketMessage(message) {
            if (typeof message !== 'string') return;
            const isInit = message.includes('init_character_data');
            if (MWI_Calculator_LibraryBooks.menuOpen && (isInit || message.includes('"house_rooms_updated"')
                || message.includes('"endCharacterItems"') || message.includes('"items_updated"'))) {
                MWI_Calculator_LibraryBooks.schedule();
            }
            const suspended = !MWI_Calculator_Calculator.calculatorActive || document.hidden;
            const canResync = MWI_Calculator.gameObject?.state?.characterItemMap instanceof Map;
            if (suspended && canResync) {
                if (isInit) {
                    try {
                        const obj = JSON.parse(message);
                        if (obj?.type === 'init_character_data' && Array.isArray(obj.characterItems)) {
                            MWI_Calculator.handleInitCharacterData(obj);
                        }
                    }
                    catch { /* 忽略解析错误 */ }
                }
                else {
                    MWI_Calculator.itemDataDirty = true;
                    // 挂起期间物品增量不入库；护符角标等常显功能仍需新鲜库存，
                    // 调度一次刷新（内部 200ms 节流，回调里先 resync 再重算）
                    MWI_Calculator_Calculator.scheduleCharmShortageUpdate();
                }
                return;
            }
            // 任务更新和换徽章可能不带物品增量，等游戏提交新状态后与队列一起刷新。
            if (!suspended && (message.includes('"actions_updated"') || message.includes('"action_completed"')
                || message.includes('"actionQueueCap"') || message.includes('"quests_updated"')
                || message.includes('"endCharacterQuests"') || message.includes('"equipment_buffs_updated"')
                || message.includes('"equipmentTaskActionBuffs"'))) {
                MWI_Calculator_Calculator.scheduleQueueDisplay();
            }
            if (!isInit && !message.includes('endCharacterItems')) return;
            try {
                const obj = JSON.parse(message);
                // 类型守卫：检查是否为对象
                if (!obj || typeof obj !== 'object')
                    return;
                const msgObj = obj;
                // 处理角色初始化消息（使用双重断言）
                if (msgObj.type === "init_character_data" && Array.isArray(msgObj.characterItems)) {
                    MWI_Calculator.handleInitCharacterData(obj);
                }
                // 处理物品变更消息（使用双重断言）
                else if (Array.isArray(msgObj.endCharacterItems)) {
                    MWI_Calculator.handleEndCharacterItems(obj);
                }
            }
            catch {
                // 忽略解析错误（非JSON消息或其他错误）
            }
        }
        // 收到新角色时先使旧清单失效，再等待 React 实例切到对应角色。
        // 面板不可见期间挂起的物品增量，在此从游戏 state 的实时背包全量重建：
        //   characterItemMap: Map<"角色ID::位置::物品hrid::强化等级", {count, ...}>
        // 转换为 ItemsMap.update 需要的条目数组；数据源缺失时保留挂起标记稍后重试。
        static resyncItemsFromGameState() {
            if (!MWI_Calculator.itemDataDirty) return false;
            const itemMap = MWI_Calculator.gameObject?.state?.characterItemMap;
            if (!(itemMap instanceof Map)) return false;
            const items = [];
            itemMap.forEach((value, hash) => {
                const parts = String(hash).split('::');
                if (parts.length !== 4) return;
                const itemHrid = parts[2];
                const itemLocationHrid = parts[1];
                const enhancementLevel = Number(parts[3]);
                const count = Number(value?.count);
                if (!itemHrid.startsWith('/items/')) return;
                if (!Number.isInteger(enhancementLevel) || enhancementLevel < 0) return;
                if (!Number.isFinite(count) || count <= 0) return;
                items.push({ itemHrid, itemLocationHrid, enhancementLevel, count });
            });
            if (items.length === 0) return false;
            MWI_Calculator_ItemsMap.clear();
            MWI_Calculator_ItemsMap.update(items);
            MWI_Calculator.itemDataDirty = false;
            return true;
        }
        static handleInitCharacterData(data) {
            MWI_Calculator.hasCharacterSession = true;
            MWI_Calculator.characterID = MWI_Calculator_Calculator.normalizeCharacterID(data?.character?.id);
            MWI_Calculator.characterGameMode = String(data?.character?.gameMode || '').toLowerCase();
            // 登录/切角色快照携带全量技能等级（init_character_data 顶层 characterSkills），
            // 生产行动窗口的产出装备等级提示依赖此数据（游戏 React state 中没有该字段）
            if (Array.isArray(data?.characterSkills)) {
                const skillLevelMap = new Map();
                for (const skill of data.characterSkills) {
                    if (skill?.skillHrid && skill.level != null) skillLevelMap.set(skill.skillHrid, Number(skill.level) || 0);
                }
                MWI_Calculator.characterSkillLevelMap = skillLevelMap;
            }
            MWI_Calculator_Calculator.prepareCharacterSession(MWI_Calculator.characterID);
            MWI_Calculator_ItemsMap.clear();
            MWI_Calculator_ItemsMap.update(data.characterItems);
            // init 全量快照已覆盖挂起期间的增量，清除待重建标记
            MWI_Calculator.itemDataDirty = false;
            if (MWI_Calculator.initialized) MWI_Calculator.syncCharacterSession();
        }
        static syncCharacterSession(attempt = 0) {
            clearTimeout(MWI_Calculator.characterSyncTimer);
            const calculator = MWI_Calculator_Calculator;
            if (calculator.pendingCharacterID == null || !MWI_Calculator.initialized) return;
            const game = MWI_Calculator.getGameObject();
            if (game) MWI_Calculator.gameObject = game;
            if (calculator.pendingCharacterID === calculator.getLiveCharacterID()) {
                MWI_Calculator_LabyrinthLoadout.bindCharacter(calculator.pendingCharacterID);
                calculator.initializeCalculatorUI();
                calculator.tryLoadActiveCharacter();
                calculator.scheduleRender();
                return;
            }
            if (attempt < 100) {
                const generation = calculator.characterGeneration;
                MWI_Calculator.characterSyncTimer = setTimeout(() => {
                    if (generation === calculator.characterGeneration) MWI_Calculator.syncCharacterSession(attempt + 1);
                }, 100);
            }
        }
        // 处理物品变更数据
        static handleEndCharacterItems(data) {
            // 更新物品映射表
            MWI_Calculator_ItemsMap.update(data.endCharacterItems);
        }
        // 等待元素出现
        static waitForElement(selector, callback) {
            const el = document.querySelector(selector);
            if (el) {
                // 元素已存在，直接执行回调
                callback();
                return;
            }
            // 元素不存在，监听DOM变化
            const observer = new MutationObserver(() => {
                const el = document.querySelector(selector);
                if (el) {
                    observer.disconnect();
                    callback();
                }
            });
            observer.observe(document.body, { childList: true, subtree: true });
        }
        // 初始化
        static initialize() {
            MWI_Calculator.gameObject = MWI_Calculator.getGameObject();
            MWI_Calculator.initClientData = MWI_Calculator.getInitClientData();
            if (!MWI_Calculator.gameObject || !MWI_Calculator.initClientData) {
                console.error("[MWI_Calculator] 初始化失败");
                return;
            }
            MWI_Calculator_Utils.initializeIconSprites();
            MWI_Calculator_Calculator.prepareCharacterSession(MWI_Calculator_Calculator.getSessionCharacterID());
            MWI_Calculator.initialized = true;
            MWI_Calculator_LibraryBooks.initialize();
            MWI_Calculator_ActionDetailPlus.initialize();
            MWI_Calculator_Calculator.initialize();
            MWI_Calculator.syncCharacterSession();
            console.log("[MWI_Calculator] 已初始化");
            console.log(MWI_Calculator.gameObject, MWI_Calculator.initClientData);
        }
        // 获取游戏主组件实例
        static getGameObject() {
            // (e => e?.[Object.keys(e).find(k => k.startsWith('__reactFiber$'))]?.return?.stateNode)(document.querySelector('[class^="GamePage"]'))
            const gamePageElement = document.querySelector('[class^="GamePage"]');
            if (!gamePageElement)
                return null;
            // 查找React Fiber的key（格式：__reactFiber$xxx）
            const reactKey = Reflect.ownKeys(gamePageElement).find(k => typeof k === 'string' && k.startsWith('__reactFiber$'));
            if (!reactKey)
                return null;
            // 通过Fiber节点获取组件实例
            const fiber = gamePageElement[reactKey];
            return fiber?.return?.stateNode || null;
        }
        // 获取初始化客户端数据
        static getInitClientData() {
            const compressedData = localStorage.getItem("initClientData");
            if (compressedData) {
                const decompressedData = LZString.decompressFromUTF16(compressedData);
                return JSON.parse(decompressedData);
            }
            return null;
        }
    }
    MWI_Calculator.gameObject = null;
    MWI_Calculator.initClientData = null;
    MWI_Calculator.characterGameMode = '';
    MWI_Calculator.initialized = false;
    MWI_Calculator.itemDataDirty = false;
    //#region 配装页《创建消耗预设》按钮
    // 仅战斗配装注入按钮，
    // 点击读取当前配装的 foodItemHrids / drinkItemHrids，以数量 1 预填预设新建弹窗。
    const LOADOUT_PRESET_SELECTORS = {
        selectedLoadout: '[class*="LoadoutsPanel_selectedLoadout__"]',
        loadoutDetails: '[class*="LoadoutsPanel_details__"], [class*="details"]',
        buttonsContainer: '[class*="buttonsContainer"]'
    };
    // 从 React 组件 props 挖取 memoizedProps（游戏把配装状态挂在组件 props 上）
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
    function createConsumablePresetFromLoadout() {
        if (!MWI_Calculator.initialized) {
            alert('请等待游戏加载完成后再创建消耗预设。');
            return;
        }
        const panel = document.querySelector(LOADOUT_PRESET_SELECTORS.selectedLoadout);
        const detailsEl = panel ? panel.querySelector(LOADOUT_PRESET_SELECTORS.loadoutDetails) : null;
        const reactData = getLoadoutReactData(detailsEl);
        const name = getLoadoutName(detailsEl);
        const collectionValues = collection => Array.isArray(collection) ? collection
            : collection instanceof Map ? [...collection.values()]
            : (collection && typeof collection === 'object' ? Object.values(collection) : []);
        const reactLoadouts = collectionValues(reactData?.characterLoadoutDict);
        const rawLoadouts = collectionValues(MWI_Calculator.gameObject?.state?.characterLoadoutMap);
        const loadouts = reactLoadouts.length ? reactLoadouts : rawLoadouts;
        const loadout = loadouts.find(item => item?.name === name);
        if (!loadout) {
            alert('未找到当前配装，请确认已打开战斗配装页。');
            return;
        }
        // 仅取食物与饮料，数量一律为 1
        const hrids = new Set();
        for (const itemHrid of [...(loadout.foodItemHrids || []), ...(loadout.drinkItemHrids || [])]) {
            if (typeof itemHrid === 'string' && itemHrid.startsWith('/items/')) hrids.add(itemHrid);
        }
        if (hrids.size === 0) {
            alert('当前配装没有可用的食物或饮料。');
            return;
        }
        const items = [...hrids].map(itemHrid => ({ itemHrid, count: 1 }));
        // 预设名称默认取当前配装名 + 「配装消耗」后缀
        const presetName = name ? (MWI_Calculator_I18n.isChinese() ? `${name}配装消耗` : `${name} loadout`) : null;
        MWI_Calculator_Calculator.showPresetEditorDialog(null, items, presetName);
    }
    // 战斗配装页注入按钮；非战斗配装或离开页面时移除
    let loadoutPresetSyncFrame = null;
    function syncLoadoutPresetButton() {
        const panel = document.querySelector(LOADOUT_PRESET_SELECTORS.selectedLoadout);
        const detailsEl = panel ? panel.querySelector(LOADOUT_PRESET_SELECTORS.loadoutDetails) : null;
        const combatIcon = detailsEl?.querySelector('[class*="metadata"] svg use')?.getAttribute('href')?.split('#').pop();
        let row = document.querySelector('.mwi-calculator-preset-row');
        if (!panel || combatIcon !== 'combat') {
            if (row) row.remove();
            return;
        }
        if (panel.querySelector('.mwi-calculator-preset-btn')) return;
        const container = panel.querySelector(LOADOUT_PRESET_SELECTORS.buttonsContainer) || panel;
        const reference = container.querySelector('button:last-child');
        const button = reference ? reference.cloneNode(true) : document.createElement('button');
        if (!reference) {
            button.style.cssText = 'margin:4px;padding:4px 8px;border:none;border-radius:4px;background:#1976D2;color:#fff;cursor:pointer';
        }
        button.type = 'button';
        button.classList.add('mwi-calculator-preset-btn');
        button.textContent = MWI_Calculator_I18n.isChinese() ? '创建消耗预设' : 'Create consumable preset';
        button.addEventListener('click', createConsumablePresetFromLoadout);
        row = document.createElement('div');
        row.className = 'mwi-calculator-preset-row';
        container.insertAdjacentElement('afterend', row);
        row.appendChild(button);
    }
    const loadoutPresetObserver = new MutationObserver(() => {
        if (loadoutPresetSyncFrame) return;
        loadoutPresetSyncFrame = requestAnimationFrame(() => {
            loadoutPresetSyncFrame = null;
            try { syncLoadoutPresetButton(); }
            catch (error) { console.error('[MWI_Calculator] 配装预设按钮同步失败', error); }
        });
    });
    {
        const root = document.body || document.documentElement;
        if (root) {
            loadoutPresetObserver.observe(root, { childList: true, subtree: true });
            try { syncLoadoutPresetButton(); }
            catch (_) { /* 初始化时配装页未打开属正常 */ }
        }
    }
    //#endregion
    // 防止重复加载
    if (unsafeWindow.MWI_Calculator_Started) {
        return;
    }
    unsafeWindow.MWI_Calculator_Started = true;
    // 启动工具包
    MWI_Calculator.start();
})();
