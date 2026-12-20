/* ========================================
   wtt_dataviz.js - WTT 数据可视化
   复刻 data-viz.js，使用 WTT 系列数据
   ======================================== */

let wttPointsTrendChart = null, wttRankStreamChart = null;
let wttCurrentCompare = null;  // 当前对比的球员对（语言切换时重渲染用）
let wttDataVizSettings = null;  // 折线图设置（从 data/data_viz-settings.json 加载）
let wttPlayerSelection = [];
const WTT_MAX_TREND_PLAYERS = 15;
const WTT_CHART_COLORS = ['#4da3ff','#ff6b6b','#52c41a','#f5c542','#ff9f43','#a55eea','#26de81','#fd79a8','#45b7d1','#f78fb3','#3dc1d3','#e66767','#778beb','#f5cd79','#cf6a87','#786fa6','#f8a5c2','#63cdda','#ea8685','#596275'];
const WTT_MOBILE_STREAM_POINTS_MAX = 12;

function wttVizNodeLabel(node, isMobile) {
    const s = getNodeDisplayLabel(node) || '';
    if (!isMobile) return s;
    return String(s).replace(/^\d{4}年/, '').replace(/,\s*\d{4}$/, '');
}

/**
 * 根据数据点数量从 settings tiers 中匹配最佳参数档位
 */
function wttGetDataVizTier(dataCount) {
    const tiers = (wttDataVizSettings && wttDataVizSettings.tiers) ? wttDataVizSettings.tiers : [
        { maxPoints: 12, tension: 0.35, pointRadius: 5, pointHoverExtra: 4, borderWidth: 2.5 },
        { maxPoints: 24, tension: 0.30, pointRadius: 4, pointHoverExtra: 3, borderWidth: 2.5 },
        { maxPoints: 48, tension: 0.20, pointRadius: 3, pointHoverExtra: 3, borderWidth: 2.2 },
        { maxPoints: 96, tension: 0.12, pointRadius: 2, pointHoverExtra: 2, borderWidth: 2.0 },
        { maxPoints: 200, tension: 0.06, pointRadius: 1, pointHoverExtra: 2, borderWidth: 1.8 },
        { maxPoints: 999, tension: 0.03, pointRadius: 0, pointHoverExtra: 2, borderWidth: 1.5 }
    ];
    for (const t of tiers) {
        if (dataCount <= t.maxPoints) return t;
    }
    return tiers[tiers.length - 1];
}

async function wttLoadDataVizSettings() {
    try {
        const resp = await fetch('data/data_viz-settings.json');
        if (!resp.ok) throw new Error('HTTP ' + resp.status);
        wttDataVizSettings = await resp.json();
        console.log('[WttDataViz] 折线图设置加载完成');
    } catch (e) {
        console.warn('[WttDataViz] 折线图设置加载失败，使用内置默认值', e);
        wttDataVizSettings = null;
    }
}

// ============ WTT 数据加载 ============

/**
 * 兼容保留：在指定容器挂载标准进度块
 * @param {string} containerId - 显示加载进度的容器 ID
 * @param {string} msg - 进度文字
 */
function wttVizShowProgress(containerId, msg) {
    wttMountLoading(containerId, msg);
}

async function wttLoadRankingDataForViz() {
    // 🔥 进度显示在首屏可见位置：排名竞速舞台覆盖层（打开页面即见）+ 积分趋势球员列表区
    const raceStage = document.querySelector('.viz-race-stage');
    let raceOverlay = null;

    function mountRaceOverlay(msg) {
        if (!raceStage || raceStage.querySelector('.wtt-loading-overlay')) return;
        raceOverlay = document.createElement('div');
        raceOverlay.className = 'wtt-loading-overlay';
        raceOverlay.innerHTML = wttLoadingBlockHtml(msg || i18n[currentLang].wtt_loading);
        raceOverlay.style.cssText = 'position:absolute;top:0;left:0;right:0;bottom:0;z-index:10;display:flex;';
        raceStage.appendChild(raceOverlay);
    }

    function setP(pct, detail, main) {
        wttSetLoadingProgress(raceOverlay, pct, detail, main);
        wttSetLoadingProgress('wttPlayerCheckboxList', pct, detail, main);
    }

    function hideRaceOverlay() {
        wttStopLoadingTimer(raceOverlay);
        if (raceOverlay) { raceOverlay.remove(); raceOverlay = null; }
    }

    wttMountLoading('wttPlayerCheckboxList', i18n[currentLang].wtt_prepare);
    mountRaceOverlay();
    setP(wttLoadPhasePct('download', 0, 1), i18n[currentLang].wtt_prepare);
    console.log('[WttDataViz] 开始加载数据...');

    try {
        await new Promise(r => setTimeout(r, 0));

        // settings 先行，其余数据文件并行下载（每个文件完成即推进进度条）
        await wttLoadSettingsAndFiles(true, (done, total, label) => {
            setP(wttLoadPhasePct('download', done + 1, total + 1),
                 i18n[currentLang].wtt_downloading.replace('{label}', label).replace('{i}', String(done + 1)).replace('{total}', String(total + 1)).replace('{file}', label));
        });

        // flat1300 模式不需要 initialScoresData
        const isFlat = wttSettings && wttSettings.scoreMode === 'flat1300';
        if (!isFlat && !wttInitialScoresData) throw new Error(i18n[currentLang].wtt_err_initial);
        if (!wttEventCoefficients || !wttSeasonsData) throw new Error(i18n[currentLang].wtt_err_data);

        // 异步分块计算（带进度回调）
        setP(wttLoadPhasePct('calc', 0, 1), '', i18n[currentLang].wtt_calculating);
        wttRankingTimeline = await wttCalculateAllRankingsAsync((current, total, label, phase) => {
            setP(wttLoadPhasePct(phase || 'calc', current, total),
                 (label ? label + ' · ' : '') + i18n[currentLang].wtt_snapshot.replace('{current}', current).replace('{total}', total));
        });

        // 加载完成，移除首屏覆盖层与计时器（竞速图随后正常渲染）
        hideRaceOverlay();
        return true;
    } catch(e) {
        console.error('WttDataViz: 排名计算失败', e);
        wttRankingTimeline = [];
        hideRaceOverlay();
        const progressContainer = document.getElementById('wttPlayerCheckboxList');
        if (progressContainer) {
            progressContainer.innerHTML = '<div style="padding:20px;color:var(--accent-red);">❌ ' + i18n[currentLang].wtt_error_fail + '</div>';
        }
        return false;
    }
}

// 数据加载由 wtt_common.js 提供（分类目录：wtt_data/{category}/）
// 共享变量（wttScoreLogData 等）由 wtt_common.js 声明

// ============ 初始化 ============

function initWttDataViz() {
    console.log('[WttDataViz] 开始初始化，wttRankingTimeline 长度:', wttRankingTimeline.length, 'wttScoreLogData 长度:', wttScoreLogData.length);

    if (!document.getElementById('wttPointsTrendChart')) {
        console.warn('[WttDataViz] 页面上找不到 wttPointsTrendChart 元素');
        return;
    }

    if (!wttRankingTimeline || wttRankingTimeline.length === 0) {
        console.error('[WttDataViz] wttRankingTimeline 为空，排名数据未加载成功');
        console.error('[WttDataViz] wttRankingTimeline 为空，排名数据未加载成功');
        document.getElementById('wttPlayerCheckboxList').innerHTML = '<div style="padding:20px;color:var(--accent-red);">❌ ' + i18n[currentLang].wtt_error_fail + '</div>';
        return;
    }

    const players = wttGetAllPlayers();
    if (!players.length) {
        console.error('[WttDataViz] wttGetAllPlayers() 返回空数组');
        document.getElementById('wttPlayerCheckboxList').innerHTML = '<div style="padding:20px;color:var(--accent-red);">❌ ' + i18n[currentLang].wtt_no_players + '</div>';
        return;
    }

    // 🔥 按实时积分降序排列
    const wttLastSnapshot = wttRankingTimeline[wttRankingTimeline.length - 1];
    const wttScoreMap = {};
    if (wttLastSnapshot && wttLastSnapshot.data) {
        for (const p of wttLastSnapshot.data) {
            wttScoreMap[p['姓名']] = p['当前积分'];
        }
    }
    players.sort((a, b) => (wttScoreMap[b] || 0) - (wttScoreMap[a] || 0));

    console.log('[WttDataViz] 成功获取球员列表:', players.length, '人');
    wttLoadDataVizSettings().then(() => {
        // 两个脚本加载顺序不定：extra 板块晚加载也在这里兜底同步一次开关状态
        wttDataVizExtraState.activeOnly = !!(typeof wttDataVizExtraState !== 'undefined' && wttDataVizExtraState.activeOnly);
        wttRenderPlayerCheckboxes();
        wttInitPlayerSelectorControls();
        wttRenderCompareSelects();
        const pool = wttApplyActiveFilter(players);
        const dp = wttPlayerSelection.length ? wttPlayerSelection.slice() : (pool.length ? pool : players).slice(0, Math.min(8, (pool.length ? pool : players).length));
        const defaultDataCount = parseInt(document.getElementById('wttPointsTrendDataCount')?.value) || 20;
        wttRenderPointsTrend(dp, defaultDataCount);
        let defaultStreamCount = parseInt(document.getElementById('wttStreamDataCount')?.value) || 20;
        if (window.innerWidth <= 768 && defaultStreamCount > WTT_MOBILE_STREAM_POINTS_MAX) {
            defaultStreamCount = WTT_MOBILE_STREAM_POINTS_MAX;
            const scInput = document.getElementById('wttStreamDataCount');
            if (scInput) scInput.value = String(WTT_MOBILE_STREAM_POINTS_MAX);
        }
        wttRenderRankStream(Math.min(10, players.length), defaultStreamCount);

        // 事件监听
        document.getElementById('wttApplyPointsTrend')?.addEventListener('click', () => {
            const sel = wttGetSelectedPlayers();
            if (!sel.length) { alert(i18n[currentLang].wtt_alert_select_one); return; }
            if (sel.length > WTT_MAX_TREND_PLAYERS) { alert(i18n[currentLang].wtt_alert_max); return; }
            wttPlayerSelection = sel.slice(0, WTT_MAX_TREND_PLAYERS);
            const dc = parseInt(document.getElementById('wttPointsTrendDataCount')?.value) || 20;
            wttRenderPointsTrend(sel, dc);
        });
        document.getElementById('wttApplyRadar')?.addEventListener('click', () => {
            const pa = document.getElementById('wttRadarPlayerA')?.value, pb = document.getElementById('wttRadarPlayerB')?.value;
            if (!pa && !pb) { alert(i18n[currentLang].radar_pick_players); return; }
            if (pa && pb && pa === pb) { alert(i18n[currentLang].wtt_alert_diff); return; }
            if (typeof wttMountVizRadar === 'function') wttMountVizRadar(pa, pb);
        });
        // 六维战力雷达区块默认渲染实时榜前 2 名（须在 wttRenderCompareSelects 填充下拉框之后）
        if (typeof wttInitVizRadar === 'function') wttInitVizRadar();

    document.getElementById('wttPointsTrendDataCount')?.addEventListener('change', () => {
        const sel = wttGetSelectedPlayers();
        if (!sel.length) {
            const fallback = wttPlayerSelection.length ? wttPlayerSelection.slice() : players.slice(0, Math.min(8, players.length));
            sel.push(...fallback);
        }
        if (!sel.length) return;
        const dc = parseInt(document.getElementById('wttPointsTrendDataCount')?.value) || 20;
        wttRenderPointsTrend(sel, dc);
    });
    document.getElementById('wttTopNSelect')?.addEventListener('change', e => {
        let v = parseInt(e.target.value);
        if (isNaN(v) || v < 1) v = 1;
        if (v > 20) v = 20;
        e.target.value = v;
        if (typeof vizResetLegend === 'function') vizResetLegend('wttRankStream');
        const dc = parseInt(document.getElementById('wttStreamDataCount')?.value) || 20;
        wttRenderRankStream(v, dc);
    });
    document.getElementById('wttStreamDataCount')?.addEventListener('change', () => {
        if (typeof vizResetLegend === 'function') vizResetLegend('wttRankStream');
        const topN = parseInt(document.getElementById('wttTopNSelect')?.value) || 10;
        const dc = parseInt(document.getElementById('wttStreamDataCount')?.value) || 20;
        wttRenderRankStream(topN, dc);
    });
    document.getElementById('wttApplyCompare')?.addEventListener('click', () => {
        const pa = document.getElementById('wttPlayerASelect')?.value, pb = document.getElementById('wttPlayerBSelect')?.value;
        if (!pa || !pb) { alert(i18n[currentLang].wtt_alert_two); return; }
        if (pa === pb) { alert(i18n[currentLang].wtt_alert_diff); return; }
        wttCurrentCompare = { a: pa, b: pb };
        wttRenderComparison(pa, pb);
    });
    document.addEventListener('wflsthemechange', () => {
        if (typeof vizRefreshPlayerColors === 'function') vizRefreshPlayerColors();
        const sel = wttGetSelectedPlayers();
        const chosen = sel.length ? sel : wttPlayerSelection;
        const dc = parseInt(document.getElementById('wttPointsTrendDataCount')?.value) || 20;
        if (chosen.length && wttPointsTrendChart) wttRenderPointsTrend(chosen, dc);
        const topN = parseInt(document.getElementById('wttTopNSelect')?.value) || 10;
        const sdc = parseInt(document.getElementById('wttStreamDataCount')?.value) || 20;
        if (wttRankStreamChart) wttRenderRankStream(topN, sdc);
    });
    console.log('[WttDataViz] 初始化完成');
    });  // ← 关闭 wttLoadDataVizSettings().then()

    // 响应窗口大小变化：仅跨断点时重建（应用移动端样式），否则 Chart.js 自动 resize
    let resizeTimeout;
    let lastIsMobile = window.innerWidth <= 768;
    window.addEventListener('resize', () => {
        clearTimeout(resizeTimeout);
        resizeTimeout = setTimeout(() => {
            const isMobile = window.innerWidth <= 768;
            if (isMobile !== lastIsMobile) {
                lastIsMobile = isMobile;
                const sel = wttGetSelectedPlayers();
                const chosen = sel.length ? sel : wttPlayerSelection;
                const dc = parseInt(document.getElementById('wttPointsTrendDataCount')?.value) || 20;
                if (chosen.length && wttPointsTrendChart) wttRenderPointsTrend(chosen, dc);
                const topN = parseInt(document.getElementById('wttTopNSelect')?.value) || 10;
                const sdc = parseInt(document.getElementById('wttStreamDataCount')?.value) || 20;
                if (wttRankStreamChart) wttRenderRankStream(topN, sdc);
                if (typeof wttAssocTrendChart !== 'undefined' && wttAssocTrendChart && typeof wttGetSelectedAssocs === 'function') {
                    wttRenderAssocTrend(wttGetSelectedAssocs(),
                        parseInt(document.getElementById('wttAssocTrendCount')?.value) || 20,
                        (typeof wttDataVizExtraState !== 'undefined') ? wttDataVizExtraState.assocTrendStart : '',
                        (typeof wttDataVizExtraState !== 'undefined') ? wttDataVizExtraState.assocTrendEnd : '');
                }
            } else {
                try { wttPointsTrendChart?.resize(); } catch(e) {}
                try { wttRankStreamChart?.resize(); } catch(e) {}
            }
        }, 300);
    });
}

// ============ 辅助函数 ============

function wttGetAllPlayers() {
    const playerSet = new Set();

    // 1. 从 ranking timeline 的所有快照中收集球员
    if (wttRankingTimeline && wttRankingTimeline.length) {
        for (const t of wttRankingTimeline) {
            if (t.data && t.data.length) {
                for (const p of t.data) {
                    if (p['姓名']) playerSet.add(p['姓名']);
                }
            }
        }
    }

    // 2. 从初始积分中收集球员（含无比赛记录的球员）
    if (wttInitialScoresData && wttInitialScoresData.initialScores) {
        for (const name of Object.keys(wttInitialScoresData.initialScores)) {
            if (name) playerSet.add(name);
        }
    }

    // 3. 从 score log 中收集球员
    if (wttScoreLogData && wttScoreLogData.length) {
        for (const r of wttScoreLogData) {
            if (isMatchRecord(r)) {
                if (r['胜者']) playerSet.add(r['胜者']);
                if (r['负者']) playerSet.add(r['负者']);
            } else if (isBonusRecord(r)) {
                if (r['对象']) playerSet.add(r['对象']);
            }
        }
    }

    const players = Array.from(playerSet);
    if (!players.length) {
        console.warn('[WttDataViz] wttGetAllPlayers: 未找到任何球员');
    }
    return players;
}

// 全页「仅显示当前活跃球员」开关（实现在 wtt_dataviz_extra.js；两脚本加载顺序不定，做降级）
function wttApplyActiveFilter(players) {
    if (typeof wttFilterActiveNames === 'function') return wttFilterActiveNames(players);
    return players;
}

function wttGetSelectedPlayers() {
    return Array.from(document.querySelectorAll('#wttPlayerCheckboxList input[type="checkbox"]:checked')).map(cb => cb.value);
}

function wttUpdatePlayerSelectionMeta() {
    const el = document.getElementById('wttPlayerSelectedCount');
    const n = document.querySelectorAll('#wttPlayerCheckboxList input[type="checkbox"]:checked').length;
    wttPlayerSelection = wttGetSelectedPlayers();
    if (el) el.textContent = (i18n[currentLang].data_viz_selected_count || '{n} / {max}')
        .replace('{n}', n).replace('{max}', WTT_MAX_TREND_PLAYERS);
    const list = document.getElementById('wttPlayerCheckboxList');
    if (list) list.querySelectorAll('.player-checkbox-item').forEach(item => {
        item.classList.toggle('checked', !!item.querySelector('input')?.checked);
    });
}

// ============ 球员选择复选框 ============

function wttRenderPlayerCheckboxes() {
    const container = document.getElementById('wttPlayerCheckboxList');
    if (!container) return;

    // 颜色分配依赖积分顺序，数据变化后重建一次
    if (typeof vizRefreshPlayerColors === 'function') vizRefreshPlayerColors();

    // 「仅显示当前活跃球员」开关打开时，非本赛季球员直接从列表里隐去
    const players = wttApplyActiveFilter(wttGetAllPlayers());
    if (!players.length) {
        container.innerHTML = '<div class="viz-player-empty">' + escapeHtml(i18n[currentLang].wtt_no_players) + '</div>';
        return;
    }

    // 切换到 WTT 全局数据以使用 getSeasonStartScores（异常安全，自动恢复）
    const scoreMap = wttWithDataContext(() => {
    // 构建积分查找表（含不活跃球员，使用赛季继承起始积分）
    const scoreMap = {};
    let cd = [];
    for (let i = wttRankingTimeline.length - 1; i >= 0; i--) {
        if (wttRankingTimeline[i].data && wttRankingTimeline[i].data.length > 0) {
            cd = wttRankingTimeline[i].data;
            break;
        }
    }
    for (const p of cd) { scoreMap[p['姓名']] = p['当前积分']; }
    // 不活跃球员：使用当前赛季的继承起始积分
    if (seasonsData && seasonsData.length > 0) {
        let currentSeasonIdx = seasonsData.length - 1;
        for (let i = wttRankingTimeline.length - 1; i >= 0; i--) {
            if (wttRankingTimeline[i].season) {
                const s = seasonsData.find(s => s.label === wttRankingTimeline[i].season);
                if (s) { currentSeasonIdx = seasonsData.indexOf(s); break; }
            }
        }
        const startScores = getSeasonStartScores(currentSeasonIdx);
        for (const [name, score] of Object.entries(startScores)) {
            if (!(name in scoreMap)) scoreMap[name] = score;
        }
    }
    if (initialScoresData && initialScoresData.initialScores) {
        for (const [name, score] of Object.entries(initialScoresData.initialScores)) {
            if (!(name in scoreMap)) scoreMap[name] = score;
        }
    }

        return scoreMap;
    });

    // 按积分降序排列
    const sortedPlayers = [...players].sort((a, b) => (scoreMap[b] || 0) - (scoreMap[a] || 0));

    // 保留上一次的选择；首次进入默认前 8 名
    const keep = wttPlayerSelection.length ? wttPlayerSelection.filter(n => sortedPlayers.includes(n)) : sortedPlayers.slice(0, 8);
    wttPlayerSelection = keep.slice(0, WTT_MAX_TREND_PLAYERS);

    container.innerHTML = sortedPlayers.map((name) => {
        const checked = wttPlayerSelection.includes(name);
        const pts = scoreMap[name] !== undefined ? scoreMap[name].toFixed(1) : '-';
        const display = String(name);
        return `<label class="player-checkbox-item${checked ? ' checked' : ''}" data-name="${escapeHtml(String(name))}" data-search="${escapeHtml(display.toLowerCase())}">` +
            `<input type="checkbox" value="${escapeHtml(String(name))}" ${checked ? 'checked' : ''}>` +
            `<span class="viz-dot" style="background:${vizPlayerColor(name)}" aria-hidden="true"></span>` +
            `<span class="player-name">${escapeHtml(display)}</span>` +
            `<span class="player-rank">${pts}</span></label>`;
    }).join('');

    wttUpdatePlayerSelectionMeta();
}

function wttInitPlayerSelectorControls() {
    const container = document.getElementById('wttPlayerCheckboxList');
    if (!container) return;

    container.addEventListener('change', e => {
        const cb = e.target.closest('input[type="checkbox"]');
        if (!cb) return;
        const checkedCount = container.querySelectorAll('input[type="checkbox"]:checked').length;
        if (cb.checked && checkedCount > WTT_MAX_TREND_PLAYERS) {
            cb.checked = false;
            alert(i18n[currentLang].wtt_alert_max);
        }
        wttUpdatePlayerSelectionMeta();
    });

    const search = document.getElementById('wttPlayerSearchInput');
    search?.addEventListener('input', () => {
        const q = String(search.value || '').trim().toLowerCase();
        container.querySelectorAll('.player-checkbox-item').forEach(item => {
            const hit = !q || (item.getAttribute('data-search') || '').includes(q);
            item.style.display = hit ? '' : 'none';
        });
    });

    document.getElementById('wttPlayerSelectAll')?.addEventListener('click', () => {
        const items = Array.from(container.querySelectorAll('.player-checkbox-item')).filter(i => i.style.display !== 'none');
        for (const item of items) {
            const cb = item.querySelector('input');
            if (!cb || cb.checked) continue;
            if (container.querySelectorAll('input[type="checkbox"]:checked').length >= WTT_MAX_TREND_PLAYERS) break;
            cb.checked = true;
        }
        wttUpdatePlayerSelectionMeta();
    });

    document.getElementById('wttPlayerSelectClear')?.addEventListener('click', () => {
        container.querySelectorAll('input[type="checkbox"]').forEach(cb => { cb.checked = false; });
        wttUpdatePlayerSelectionMeta();
    });
}

function wttRenderCompareSelects() {
    const players = wttApplyActiveFilter(wttGetAllPlayers());
    if (!players.length) return;

    // 切换到 WTT 全局数据（异常安全，自动恢复）
    const scoreMap = wttWithDataContext(() => {
    // 构建积分查找表（含不活跃球员）并排序
    const scoreMap = {};
    let cd = [];
    for (let i = wttRankingTimeline.length - 1; i >= 0; i--) {
        if (wttRankingTimeline[i].data && wttRankingTimeline[i].data.length > 0) {
            cd = wttRankingTimeline[i].data;
            break;
        }
    }
    for (const p of cd) { scoreMap[p['姓名']] = p['当前积分']; }
    if (seasonsData && seasonsData.length > 0) {
        let currentSeasonIdx = seasonsData.length - 1;
        for (let i = wttRankingTimeline.length - 1; i >= 0; i--) {
            if (wttRankingTimeline[i].season) {
                const s = seasonsData.find(s => s.label === wttRankingTimeline[i].season);
                if (s) { currentSeasonIdx = seasonsData.indexOf(s); break; }
            }
        }
        const startScores = getSeasonStartScores(currentSeasonIdx);
        for (const [name, score] of Object.entries(startScores)) {
            if (!(name in scoreMap)) scoreMap[name] = score;
        }
    }
    if (initialScoresData && initialScoresData.initialScores) {
        for (const [name, score] of Object.entries(initialScoresData.initialScores)) {
            if (!(name in scoreMap)) scoreMap[name] = score;
        }
    }

        return scoreMap;
    });

    const sortedPlayers = [...players].sort((a, b) => (scoreMap[b] || 0) - (scoreMap[a] || 0));

    const opts = sortedPlayers.map(p => `<option value="${escapeHtml(String(p))}">${escapeHtml(String(p))}</option>`).join('');
    const ph = i18n[currentLang].wtt_select_player;
    const sa = document.getElementById('wttPlayerASelect'), sb = document.getElementById('wttPlayerBSelect');
    /* 语言切换时重建占位项，保留已选球员（值为球员名，未受影响） */
    const prevA = sa ? sa.value : '', prevB = sb ? sb.value : '';
    if (sa) { sa.innerHTML = `<option value="">${ph}</option>` + opts; if (prevA) sa.value = prevA; }
    if (sb) { sb.innerHTML = `<option value="">${ph}</option>` + opts; if (prevB) sb.value = prevB; }
    /* 六维战力雷达区块的 A/B 下拉同源填充 */
    const ra = document.getElementById('wttRadarPlayerA'), rb = document.getElementById('wttRadarPlayerB');
    const prevRa = ra ? ra.value : '', prevRb = rb ? rb.value : '';
    if (ra) { ra.innerHTML = `<option value="">${ph}</option>` + opts; if (prevRa) ra.value = prevRa; }
    if (rb) { rb.innerHTML = `<option value="">${ph}</option>` + opts; if (prevRb) rb.value = prevRb; }
}

// ============ 积分趋势图 ============

// 获取球员在某个WTT快照时点的积分（含无比赛记录的球员）
// 注意：球员首次参赛前不纳入统计，返回 null
function wttGetPlayerScoreAtSnapshot(playerName, timelineEntry) {
    const p = timelineEntry.data.find(x => x['姓名'] === playerName);
    if (p) return p['当前积分'];

    // 检查快照日期是否在球员首次参赛之前
    const firstAppearance = getWttFirstAppearanceDate();
    const playerFirstDate = firstAppearance[playerName];
    if (playerFirstDate && timelineEntry.time && timelineEntry.time < playerFirstDate) {
        return null;
    }

    // 切换到 WTT 全局数据（异常安全，自动恢复），计算该快照的起始积分
    return wttWithDataContext(() => {
    let result = null;
    if (seasonsData && seasonsData.length > 0 && timelineEntry.season) {
        const season = seasonsData.find(s => s.label === timelineEntry.season);
        if (season) {
            const seasonIdx = seasonsData.indexOf(season);
            if (seasonIdx >= 0) {
                const startScores = getSeasonStartScores(seasonIdx);
                if (startScores[playerName] !== undefined) result = startScores[playerName];
            }
        }
    }
    if (result === null && initialScoresData && initialScoresData.initialScores && initialScoresData.initialScores[playerName] !== undefined) {
        result = initialScoresData.initialScores[playerName];
    }

    return result;
    });
}

// 获取球员在某个WTT快照时点的排名（含无比赛记录的球员）
// 注意：球员首次参赛前不纳入统计，返回 null
function wttGetPlayerRankAtSnapshot(playerName, timelineEntry) {
    // 检查快照日期是否在球员首次参赛之前
    const firstAppearance = getWttFirstAppearanceDate();
    const playerFirstDate = firstAppearance[playerName];
    if (playerFirstDate && timelineEntry.time && timelineEntry.time < playerFirstDate) {
        return null;
    }

    const allScores = [];
    const seen = new Set();
    for (const p of timelineEntry.data) {
        allScores.push({ name: p['姓名'], score: p['当前积分'] });
        seen.add(p['姓名']);
    }

    // 切换到 WTT 全局数据（异常安全，自动恢复），补充未上榜球员的起始积分
    wttWithDataContext(() => {
    if (seasonsData && seasonsData.length > 0 && timelineEntry.season) {
        const season = seasonsData.find(s => s.label === timelineEntry.season);
        if (season) {
            const seasonIdx = seasonsData.indexOf(season);
            if (seasonIdx >= 0) {
                const startScores = getSeasonStartScores(seasonIdx);
                for (const [name, score] of Object.entries(startScores)) {
                    if (!seen.has(name)) { allScores.push({ name, score }); seen.add(name); }
                }
            }
        }
    }

    });

    allScores.sort((a, b) => b.score - a.score);
    const idx = allScores.findIndex(x => x.name === playerName);
    return idx >= 0 ? idx + 1 : null;
}

function wttRenderPointsTrend(playerNames, dataCount) {
    const canvas = document.getElementById('wttPointsTrendChart');
    if (!canvas || !wttRankingTimeline.length) return;
    if (!playerNames || !playerNames.length) return;
    if (wttPointsTrendChart) { wttPointsTrendChart.destroy(); wttPointsTrendChart = null; }

    dataCount = Math.max(2, Math.min(dataCount || 20, wttRankingTimeline.length));
    const slicedTimeline = wttRankingTimeline.slice(-dataCount);

    const isMobile = window.innerWidth <= 768;
    const mobileScale = (wttDataVizSettings && wttDataVizSettings.mobile) ? wttDataVizSettings.mobile : { pointRadiusScale: 0.5, borderWidthScale: 0.8, pointHoverExtraScale: 0.7 };

    // 根据数据点数量匹配最佳参数档位
    const tier = wttGetDataVizTier(dataCount);
    const tension = tier.tension;
    const pointRadius = isMobile
        ? Math.max(1, Math.round(tier.pointRadius * (mobileScale.pointRadiusScale || 0.5)))
        : tier.pointRadius;
    const pointHoverRadius = pointRadius + (isMobile
        ? Math.round(tier.pointHoverExtra * (mobileScale.pointHoverExtraScale || 0.7))
        : tier.pointHoverExtra) + 1;
    const borderWidth = isMobile
        ? tier.borderWidth * (mobileScale.borderWidthScale || 0.8)
        : tier.borderWidth;
    const theme = vizTheme();

    const labels = slicedTimeline.map(t => wttVizNodeLabel(t, isMobile));
    const rankByPlayer = {};
    const datasets = playerNames.map((name, idx) => {
        const color = vizPlayerColor(name);
        const data = slicedTimeline.map(t => wttGetPlayerScoreAtSnapshot(name, t));
        rankByPlayer[name] = slicedTimeline.map(t => wttGetPlayerRankAtSnapshot(name, t));
        return {
            label: String(name), data,
            borderColor: color,
            backgroundColor: ctx => vizAreaGradient(ctx.chart, color, 0.15, 0.0),
            borderWidth: borderWidth,
            pointRadius: pointRadius,
            pointHoverRadius: pointHoverRadius,
            pointBackgroundColor: theme.surface,
            pointBorderColor: color,
            pointBorderWidth: Math.min(2, Math.max(1, borderWidth)),
            pointHoverBackgroundColor: color,
            pointHoverBorderColor: theme.surface,
            pointHoverBorderWidth: 3,
            tension: tension,
            cubicInterpolationMode: 'default',
            fill: 'origin',
            spanGaps: true,
            order: idx,
            animation: { delay: ctx => (ctx.type === 'data' ? Math.min(420, ctx.dataIndex * 16 + idx * 45) : 0) }
        };
    });

    try {
        wttPointsTrendChart = new Chart(canvas, {
            type: 'line', data: { labels, datasets },
            options: {
                responsive: true, maintainAspectRatio: false,
                layout: { padding: { top: 8, right: isMobile ? 2 : 10 } },
                animation: { duration: 620, easing: 'easeOutQuart' },
                interaction: { intersect: false, mode: 'index' },
                onHover: (event, elements, chart) => vizHoverFocus(event, elements, chart),
                plugins: {
                    legend: { display: false },
                    vizCrosshair: true,
                    vizRankLabels: { enabled: false },
                    tooltip: {
                        enabled: false, external: vizTooltipHandler,
                        itemSort: (a, b) => (b.parsed.y ?? -Infinity) - (a.parsed.y ?? -Infinity)
                    }
                },
                scales: {
                    x: {
                        grid: { display: false },
                        border: { color: theme.axis },
                        ticks: isMobile
                            ? { autoSkip: true, maxTicksLimit: 5, autoSkipPadding: 10, maxRotation: 0, color: theme.muted, font: { size: 10 } }
                            : { maxRotation: 0, color: theme.muted, font: { size: 11 } }
                    },
                    y: {
                        beginAtZero: false, grace: '8%',
                        grid: { color: theme.grid },
                        border: { display: false },
                        ticks: { color: theme.muted, font: { size: isMobile ? 10 : 11 }, padding: 6 },
                        title: { display: true, text: i18n[currentLang].wtt_axis_points, color: theme.muted, font: { size: isMobile ? 11 : 12 } }
                    }
                }
            }
        });

        // HTML tooltip：名次徽章 + 积分，按当前值排序
        wttPointsTrendChart.$vizTip = tooltip => {
            const i = tooltip.dataPoints && tooltip.dataPoints[0] ? tooltip.dataPoints[0].dataIndex : -1;
            if (i < 0) return null;
            const rows = playerNames.map(name => {
                const v = wttGetPlayerScoreAtSnapshot(name, slicedTimeline[i]);
                if (v == null) return null;
                const rank = (rankByPlayer[name] || [])[i];
                return {
                    color: vizPlayerColor(name),
                    name: String(name),
                    badge: rank ? i18n[currentLang].wtt_rank_suffix.replace('{n}', rank) : '',
                    value: Number(v).toFixed(1),
                    raw: v
                };
            }).filter(Boolean).sort((a, b) => b.raw - a.raw);
            return {
                title: labels[i],
                rows: rows.map(r => ({ color: r.color, name: r.name, badge: r.badge, value: r.value }))
            };
        };

        if (typeof vizRenderLegend === 'function') vizRenderLegend('wttPointsTrendLegend', wttPointsTrendChart, { key: 'wttPointsTrend' });
    } catch(err) { console.error('WTT积分趋势图失败', err); }
}

// ============ 排名河流图 ============

function wttRenderRankStream(topN, dataCount) {
    const canvas = document.getElementById('wttRankStreamChart');
    if (!canvas || !wttRankingTimeline.length) return;
    if (wttRankStreamChart) { wttRankStreamChart.destroy(); wttRankStreamChart = null; }

    topN = Math.max(1, Math.min(topN || 10, 20));
    // 排名变化河流图不展示赛季初始积分节点（该节点非比赛产生，画入会在赛季边界形成假平台）
    const timelineNoInitial = wttRankingTimeline.filter(t => !t.isInitial);
    // 取最近 dataCount 个数据点
    dataCount = Math.max(2, Math.min(dataCount || 20, timelineNoInitial.length));
    const slicedTimeline = timelineNoInitial.slice(-dataCount);
    const isMobile = window.innerWidth <= 768;
    const theme = vizTheme();
    const labels = slicedTimeline.map(t => wttVizNodeLabel(t, isMobile));

    // 每个节点各自的并列名次表（1,2,2,4 式，与排行榜显示口径一致）
    const nodeRankMaps = slicedTimeline.map(t => {
        const m = new Map();
        assignTiedRanks(t.data || []).forEach(p => m.set(p['姓名'], p.rank));
        return m;
    });

    // 展示"每个节点当时的前 topN 名"：任一节点进入过前 topN 的球员并入数据集，
    // 每条曲线只在该节点排名 ≤ topN 时有点，其余节点为 null（spanGaps 断开不连线）
    const inTop = new Map();
    slicedTimeline.forEach((t, i) => {
        for (const [name, r] of nodeRankMaps[i]) {
            if (r <= topN) {
                const rec = inTop.get(name) || { lastIdx: -1, last: Infinity };
                rec.lastIdx = i; rec.last = r;
                inTop.set(name, rec);
            }
        }
    });
    const streamPlayers = [...inTop.entries()]
        .sort((a, b) => a[1].lastIdx - b[1].lastIdx || a[1].last - b[1].last)
        .map(([name]) => name);
    // 「仅当前活跃」开关：只画本赛季打过球的球员
    const streamPlayers2 = wttApplyActiveFilter(streamPlayers);
    if (!streamPlayers2.length) return;
    // 按最长球员名动态预留右缘名牌槽，WTT 英文长名不再硬挤进固定 88px
    const rankLabelFont = `600 11px ${vizChartFontFamily()}`;
    const maxRankLabelW = streamPlayers2.reduce((m, n) => Math.max(m, vizTextWidth(String(n), rankLabelFont)), 0);
    const rankGutter = isMobile ? 2 : Math.max(88, Math.min(200, Math.ceil(maxRankLabelW) + 46));

    const datasets = streamPlayers2.map((name, idx) => {
        const data = slicedTimeline.map((t, i) => {
            const r = nodeRankMaps[i].get(name);
            return (r !== undefined && r <= topN) ? r : null;
        });
        const color = vizPlayerColor(name);
        return {
            label: String(name), data,
            borderColor: color,
            backgroundColor: color,
            borderWidth: isMobile ? 1.8 : 2.2,
            pointRadius: isMobile ? 2 : 3,
            pointHoverRadius: isMobile ? 4 : 6,
            pointBackgroundColor: color,
            pointBorderColor: theme.surface,
            pointBorderWidth: 1.5,
            pointHoverBackgroundColor: color,
            pointHoverBorderColor: theme.surface,
            pointHoverBorderWidth: 3,
            tension: 0.32,
            cubicInterpolationMode: 'monotone',
            fill: false, spanGaps: false,
            order: idx,
            animation: { delay: ctx => (ctx.type === 'data' ? Math.min(480, ctx.dataIndex * 18 + idx * 35) : 0) }
        };
    });

    try {
        wttRankStreamChart = new Chart(canvas, {
            type: 'line', data: { labels, datasets },
            options: {
                responsive: true, maintainAspectRatio: false,
                layout: { padding: { top: 8, right: rankGutter, bottom: 2 } },
                animation: { duration: 640, easing: 'easeOutQuart' },
                interaction: { intersect: false, mode: 'index' },
                onHover: (event, elements, chart) => vizHoverFocus(event, elements, chart),
                plugins: {
                    legend: { display: false },
                    vizCrosshair: true,
                    vizRankLabels: { enabled: !isMobile },
                    tooltip: {
                        enabled: false, external: vizTooltipHandler,
                        itemSort: (a, b) => (a.parsed.y ?? Infinity) - (b.parsed.y ?? Infinity)
                    }
                },
                scales: {
                    x: {
                        grid: { display: false },
                        border: { color: theme.axis },
                        ticks: isMobile
                            ? { autoSkip: true, maxTicksLimit: 5, autoSkipPadding: 10, maxRotation: 0, color: theme.muted, font: { size: 10 } }
                            : { maxRotation: 0, color: theme.muted, font: { size: 11 } }
                    },
                    y: {
                        reverse: true, min: 1, max: topN,
                        grid: { color: theme.grid },
                        border: { display: false },
                        ticks: { color: theme.muted, font: { size: isMobile ? 10 : 11 }, stepSize: 1, padding: 6 },
                        title: { display: true, text: i18n[currentLang].wtt_axis_rank, color: theme.muted, font: { size: isMobile ? 11 : 12 } }
                    }
                }
            }
        });

        wttRankStreamChart.$vizTip = tooltip => {
            const i = tooltip.dataPoints && tooltip.dataPoints[0] ? tooltip.dataPoints[0].dataIndex : -1;
            if (i < 0) return null;
            const rows = streamPlayers2.map(name => {
                const r = nodeRankMaps[i].get(name);
                if (r === undefined || r > topN) return null;
                const pts = wttGetPlayerScoreAtSnapshot(name, slicedTimeline[i]);
                return {
                    color: vizPlayerColor(name),
                    name: String(name),
                    badge: '#' + r,
                    value: pts == null ? '' : Number(pts).toFixed(1),
                    rank: r
                };
            }).filter(Boolean).sort((a, b) => a.rank - b.rank);
            return { title: labels[i], rows };
        };

        if (typeof vizRenderLegend === 'function') vizRenderLegend('wttRankStreamLegend', wttRankStreamChart, { key: 'wttRankStream' });
    } catch(err) { console.error('WTT排名河流图失败', err); }
}

// ============ 球员对比 ============

// 计算 WTT 球员近期状态分（最近10场比赛的积分变化总和）
function wttCalcFormScore(playerName) {
    if (!wttScoreLogData || !wttScoreLogData.length) return 0;

    // 切换到 WTT 全局数据（异常安全，自动恢复）
    return wttWithDataContext(() => {

    const playerMatches = scoreLogData
        .filter(r => isMatchRecord(r) && (r['胜者'] === playerName || r['负者'] === playerName))
        .sort((a, b) => a['日期'].localeCompare(b['日期']));

    if (!playerMatches.length) {
        return 0;
    }

    const recentMatches = playerMatches.slice(-10);
    const firstRecentDate = recentMatches[0]['日期'];

    // 使用赛季感知的起始积分
    const scores = {};
    let seasonStartDate = '';
    if (seasonsData && seasonsData.length > 0) {
        let seasonIdx = -1;
        for (let si = 0; si < seasonsData.length; si++) {
            if (firstRecentDate >= seasonsData[si].startDate && firstRecentDate <= seasonsData[si].endDate) {
                seasonIdx = si; break;
            }
        }
        if (seasonIdx === -1 && firstRecentDate > seasonsData[seasonsData.length - 1].endDate) {
            seasonIdx = seasonsData.length - 1;
        }
        if (seasonIdx >= 0) {
            const inheritedScores = getSeasonStartScores(seasonIdx);
            Object.assign(scores, inheritedScores);
            seasonStartDate = seasonsData[seasonIdx].startDate;
        }
    }
    if (Object.keys(scores).length === 0 && initialScoresData) {
        Object.assign(scores, initialScoresData.initialScores);
    }

    const sortedLog = [...scoreLogData].sort((a, b) => a['日期'].localeCompare(b['日期']));

    for (const m of sortedLog) {
        if (m['日期'] >= firstRecentDate) break;
        // 跳过赛季开始前的记录
        if (seasonStartDate && m['日期'] < seasonStartDate) continue;
        if (isMatchRecord(m)) {
            const w = m['胜者'], l = m['负者'];
            if (!scores[w]) scores[w] = DEFAULT_INITIAL_SCORE;
            if (!scores[l]) scores[l] = DEFAULT_INITIAL_SCORE;
            const wg = calcRawPoints(w, l, m['类型'], scores, m['赛制']);
            scores[w] = Math.max(SCORE_FLOOR, scores[w] + wg);
            scores[l] = Math.max(SCORE_FLOOR, scores[l] - wg * LOSER_POINT_MULTIPLIER);
        } else if (isBonusRecord(m)) {
            const target = m['对象'];
            const bonus = parseFloat(m['分数']) || 0;
            if (!scores[target]) scores[target] = DEFAULT_INITIAL_SCORE;
            scores[target] = Math.max(SCORE_FLOOR, scores[target] + bonus);
        }
    }

    let totalChange = 0;
    for (const m of recentMatches) {
        const w = m['胜者'], l = m['负者'];
        if (!scores[w]) scores[w] = DEFAULT_INITIAL_SCORE;
        if (!scores[l]) scores[l] = DEFAULT_INITIAL_SCORE;
        const rawPoints = calcRawPoints(w, l, m['类型'], scores, m['赛制']);
        if (w === playerName) {
            totalChange += rawPoints;
            scores[w] = Math.max(SCORE_FLOOR, scores[w] + rawPoints);
            scores[l] = Math.max(SCORE_FLOOR, scores[l] - rawPoints * LOSER_POINT_MULTIPLIER);
        } else {
            totalChange -= rawPoints * LOSER_POINT_MULTIPLIER;
            scores[w] = Math.max(SCORE_FLOOR, scores[w] + rawPoints);
            scores[l] = Math.max(SCORE_FLOOR, scores[l] - rawPoints * LOSER_POINT_MULTIPLIER);
        }
    }

    return totalChange;
    });
}

function wttCalcPredictedWinRate(rA, rB, aWins, bWins, fA, fB) {
    const pElo = 1 / (1 + Math.pow(10, (rB - rA) / 400));
    const k = 0.02;
    const pForm = 1 / (1 + Math.exp(-k * (fA - fB)));
    if (aWins + bWins === 0) return 0.7 * pElo + 0.3 * pForm;
    const pH2H = (aWins + 2) / (aWins + bWins + 4);
    return 0.6 * pElo + 0.2 * pH2H + 0.2 * pForm;
}

function wttRenderComparison(playerA, playerB) {
    const container = document.getElementById('wttCompareResult');
    if (!container) return;

    // 切换到 WTT 全局数据（异常安全，自动恢复）
    const html = wttWithDataContext(() => {

    let lastNonEmptySnapshot = null;
    for (let i = wttRankingTimeline.length - 1; i >= 0; i--) {
        if (wttRankingTimeline[i].data && wttRankingTimeline[i].data.length > 0) {
            lastNonEmptySnapshot = wttRankingTimeline[i];
            break;
        }
    }

    const cd = lastNonEmptySnapshot?.data || [];
    const ad = cd.find(p => p['姓名'] === playerA),
          bd = cd.find(p => p['姓名'] === playerB);
    const h2h = scoreLogData.filter(r => isMatchRecord(r) && ((r['胜者'] === playerA && r['负者'] === playerB) || (r['胜者'] === playerB && r['负者'] === playerA)));
    const aW = h2h.filter(r => r['胜者'] === playerA).length,
          bW = h2h.filter(r => r['胜者'] === playerB).length,
          total = h2h.length;
    const recent = h2h.length ? h2h[h2h.length - 1] : null;
    const aWinRate = total > 0 ? ((aW / total) * 100).toFixed(1) + '%' : '-',
          bWinRate = total > 0 ? ((bW / total) * 100).toFixed(1) + '%' : '-';

    const rA = ad ? ad['当前积分'] : DEFAULT_INITIAL_SCORE, rB = bd ? bd['当前积分'] : DEFAULT_INITIAL_SCORE;
    const fA = wttCalcFormScore(playerA), fB = wttCalcFormScore(playerB);
    const predA = (wttCalcPredictedWinRate(rA, rB, aW, bW, fA, fB) * 100).toFixed(1);
    const predB = (wttCalcPredictedWinRate(rB, rA, bW, aW, fB, fA) * 100).toFixed(1);

    let html = `<div class="compare-summary">
        <div class="compare-player-col">
            <div class="compare-player-name">${escapeHtml(playerA)}</div>
            <div class="compare-player-stat">${i18n[currentLang].wtt_cur_score}: <strong>${ad ? ad['当前积分'].toFixed(1) : '-'}</strong></div>
            <div class="compare-player-stat">${i18n[currentLang].wtt_h2h_rate}: <strong>${aWinRate}</strong></div>
            <div class="compare-player-stat">${i18n[currentLang].wtt_pred_rate}: <strong>${predA}%</strong></div>
        </div>
        <div class="compare-divider">VS</div>
        <div class="compare-player-col">
            <div class="compare-player-name">${escapeHtml(playerB)}</div>
            <div class="compare-player-stat">${i18n[currentLang].wtt_cur_score}: <strong>${bd ? bd['当前积分'].toFixed(1) : '-'}</strong></div>
            <div class="compare-player-stat">${i18n[currentLang].wtt_h2h_rate}: <strong>${bWinRate}</strong></div>
            <div class="compare-player-stat">${i18n[currentLang].wtt_pred_rate}: <strong>${predB}%</strong></div>
        </div>
    </div>`;

    if (total > 0) {
        html += `<div style="text-align:center;margin-bottom:16px;">
            <span style="font-weight:600;">${i18n[currentLang].wtt_total_h2h.replace('{n}', total)}</span> |
            <span style="color:#52c41a;">${escapeHtml(i18n[currentLang].wtt_wins.replace('{player}', playerA).replace('{n}', aW))}</span> |
            <span style="color:#52c41a;">${escapeHtml(i18n[currentLang].wtt_wins.replace('{player}', playerB).replace('{n}', bW))}</span>
            ${recent ? ` | ${escapeHtml(i18n[currentLang].wtt_recent.replace('{date}', recent['日期']).replace('{winner}', recent['胜者']))}` : ''}
        </div>
        <div class="compare-h2h-wrapper">
            <table class="compare-h2h-table">
                <thead><tr><th>${i18n[currentLang].score_col_date}</th><th>${i18n[currentLang].score_col_type}</th><th>${i18n[currentLang].wtt_winner}</th><th>${escapeHtml(i18n[currentLang].wtt_pts_change.replace('{player}', playerA))}</th><th>${escapeHtml(i18n[currentLang].wtt_pts_change.replace('{player}', playerB))}</th></tr></thead>
                <tbody>`;

        const scores = {};
        // 使用赛季感知的起始积分
        if (seasonsData && seasonsData.length > 0 && h2h.length > 0) {
            const firstH2hDate = h2h[0]['日期'];
            let seasonIdx = -1;
            for (let si = 0; si < seasonsData.length; si++) {
                if (firstH2hDate >= seasonsData[si].startDate && firstH2hDate <= seasonsData[si].endDate) { seasonIdx = si; break; }
            }
            if (seasonIdx === -1 && firstH2hDate > seasonsData[seasonsData.length - 1].endDate) { seasonIdx = seasonsData.length - 1; }
            if (seasonIdx >= 0) { const inheritedScores = getSeasonStartScores(seasonIdx); Object.assign(scores, inheritedScores); }
        }
        if (Object.keys(scores).length === 0 && initialScoresData) Object.assign(scores, initialScoresData.initialScores);
        const sortedLog = [...scoreLogData].sort((a, b) => a['日期'].localeCompare(b['日期']));
        const matchOccMap = computeMatchOccurrenceMap(sortedLog);

        // 确定赛季起始日期，跳过之前的记录
        const h2hSeasonStart = (seasonsData && seasonsData.length > 0 && h2h.length > 0) ? (() => { const d = h2h[0]['日期']; for (const s of seasonsData) { if (d >= s.startDate && d <= s.endDate) return s.startDate; } return seasonsData[seasonsData.length - 1].startDate; })() : '';

        for (const m of sortedLog) {
            if (h2hSeasonStart && m['日期'] < h2hSeasonStart) continue;
            if (!isMatchRecord(m)) continue;
            const w = m['胜者'], l = m['负者'];
            if ((w !== playerA || l !== playerB) && (w !== playerB || l !== playerA)) continue;
            if (!scores[w]) scores[w] = DEFAULT_INITIAL_SCORE;
            if (!scores[l]) scores[l] = DEFAULT_INITIAL_SCORE;
            const wg = calcMatchPoints(w, l, m['类型'], m['日期'], m['日期'], scores, m['赛制']);
            const aIsW = w === playerA;
            const aChange = aIsW ? wg : -(wg * LOSER_POINT_MULTIPLIER);
            const bChange = aIsW ? -(wg * LOSER_POINT_MULTIPLIER) : wg;
            html += `<tr>
                <td><a class="player-name-link" href="${escapeHtml(buildMatchDetailUrl(m['日期'], m['类型'], w, l, matchOccMap.get(m), wttCurrentCategory))}">${escapeHtml(m['日期'])}</a></td><td>${escapeHtml(wttEventTypeLabel(m['类型']))}</td><td>${escapeHtml(w)}</td>
                <td class="${aIsW ? 'win-highlight' : 'loss-highlight'}">${aChange > 0 ? '+' : ''}${aChange.toFixed(1)}</td>
                <td class="${!aIsW ? 'win-highlight' : 'loss-highlight'}">${bChange > 0 ? '+' : ''}${bChange.toFixed(1)}</td>
            </tr>`;
            scores[w] = Math.max(SCORE_FLOOR, scores[w] + wg);
            scores[l] = Math.max(SCORE_FLOOR, scores[l] - wg * LOSER_POINT_MULTIPLIER);
        }
        html += '</tbody></table></div>';
    } else {
        html += '<div class="compare-placeholder"><p>' + i18n[currentLang].wtt_no_h2h + '</p></div>';
    }

    return html;
    });

    container.innerHTML = html;
}

// 语言切换时重绘图表（覆盖 wtt_common.js 中的同名函数）
function wttReapplyI18n() {
    wttUpdatePageCategoryDisplay();
    document.querySelectorAll('.viz-chart-tip').forEach(el => { el.style.display = 'none'; el.innerHTML = ''; });
    if (typeof wttUpdatePlayerSelectionMeta === 'function') wttUpdatePlayerSelectionMeta();
    const sel = wttGetSelectedPlayers();
    const chosen = sel.length ? sel : wttPlayerSelection;
    const dc = parseInt(document.getElementById('wttPointsTrendDataCount')?.value) || 20;
    if (chosen.length) wttRenderPointsTrend(chosen, dc);
    const topN = parseInt(document.getElementById('wttTopNSelect')?.value) || 10;
    const sdc = parseInt(document.getElementById('wttStreamDataCount')?.value) || 20;
    if (wttRankStreamChart) wttRenderRankStream(topN, sdc);
    wttRenderCompareSelects();
    if (typeof wttRerenderVizRadar === 'function') wttRerenderVizRadar();
    wttUpdateCompareBox();
    if (typeof wttReapplyDataVizExtra === 'function') wttReapplyDataVizExtra();
}

function wttUpdateCompareBox() {
    const container = document.getElementById('wttCompareResult');
    if (!container || !wttCurrentCompare) return;
    wttRenderComparison(wttCurrentCompare.a, wttCurrentCompare.b);
}

// 「仅显示当前活跃球员」开关切换后，重渲主板块里以球员池为输入的部件：
// 选人复选框、对比/雷达下拉、排名河流图。已渲染的趋势图按用户已选名单保留（选人不在此清空）
function wttRerenderDataVizMainForActiveToggle() {
    wttRenderPlayerCheckboxes();
    wttRenderCompareSelects();
    const topN = parseInt(document.getElementById('wttTopNSelect')?.value) || 10;
    const sdc = parseInt(document.getElementById('wttStreamDataCount')?.value) || 20;
    if (wttRankStreamChart) wttRenderRankStream(topN, sdc);
}
