/* ========================================
   data-viz.js - 数据可视化
   ======================================== */

let pointsTrendChart = null, rankStreamChart = null;
let dataVizSettings = null;  // 折线图设置（从 data/data_viz-settings.json 加载）
let lastVizComparePair = null;  // 最近一次对比的两名球员（语言切换重绘用，存原始中文姓名）
const MAX_TREND_PLAYERS = 15;
let vizPlayerSelection = [];   // 积分趋势已选球员（原始姓名），语言切换 / 重绘时保留
const CHART_COLORS = ['#4da3ff','#ff6b6b','#52c41a','#f5c542','#ff9f43','#a55eea','#26de81','#fd79a8','#45b7d1','#f78fb3','#3dc1d3','#e66767','#778beb','#f5cd79','#cf6a87','#786fa6','#f8a5c2','#63cdda','#ea8685','#596275'];
const MOBILE_STREAM_POINTS_MAX = 12;

// 移动端的时间轴标签去掉年份（"2026年8月16日" → "8月16日"），
// 窄屏同一轴上能多放几个刻度，不必把日期斜着排
function vizNodeLabel(node, isMobile) {
    const s = getNodeDisplayLabel(node) || '';
    if (!isMobile) return s;
    return String(s).replace(/^\d{4}年/, '').replace(/,\s*\d{4}$/, '');
}

/**
 * 根据数据点数量从 settings tiers 中匹配最佳参数档位
 */
function getDataVizTier(dataCount) {
    const tiers = (dataVizSettings && dataVizSettings.tiers) ? dataVizSettings.tiers : [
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

async function loadDataVizSettings() {
    try {
        const resp = await fetch('data/data_viz-settings.json');
        if (!resp.ok) throw new Error('HTTP ' + resp.status);
        dataVizSettings = await resp.json();
        console.log('[DataViz] 折线图设置加载完成');
    } catch (e) {
        console.warn('[DataViz] 折线图设置加载失败，使用内置默认值', e);
        dataVizSettings = null;
    }
}

function initDataViz() {
    console.log('[DataViz] 开始初始化，rankingTimeline 长度:', rankingTimeline.length, 'scoreLogData 长度:', scoreLogData.length);
    
    if (!document.getElementById('pointsTrendChart')) {
        console.warn('[DataViz] 页面上找不到 pointsTrendChart 元素');
        return;
    }
    
    if (!rankingTimeline || rankingTimeline.length === 0) {
        console.error('[DataViz] rankingTimeline 为空，排名数据未加载成功');
        document.getElementById('playerCheckboxList').innerHTML = '<div style="padding:20px;color:var(--accent-red);">' + i18n[currentLang].data_viz_load_fail.replace('❌ ', '') + '</div>';
        return;
    }
    
    const players = getAllPlayers();
    if (!players.length) {
        console.error('[DataViz] getAllPlayers() 返回空数组');
        document.getElementById('playerCheckboxList').innerHTML = '<div style="padding:20px;color:var(--accent-red);">' + i18n[currentLang].data_viz_no_player_list.replace('❌ ', '') + '</div>';
        return;
    }

    // 🔥 按实时积分降序排列
    const lastSnapshot = rankingTimeline[rankingTimeline.length - 1];
    const scoreMap = {};
    if (lastSnapshot && lastSnapshot.data) {
        for (const p of lastSnapshot.data) {
            scoreMap[p['姓名']] = p['当前积分'];
        }
    }
    players.sort((a, b) => (scoreMap[b] || 0) - (scoreMap[a] || 0));

    console.log('[DataViz] 成功获取球员列表:', players.length, '人');
    loadDataVizSettings().then(() => {
        renderPlayerCheckboxes();
        initPlayerSelectorControls();
        renderCompareSelects();
        // 雷达区块默认渲染实时榜前 2 名（须在 renderCompareSelects 填充下拉框之后）
        if (typeof crInitVizRadar === 'function') crInitVizRadar();
        const dp = vizPlayerSelection.length ? [...vizPlayerSelection] : players.slice(0, Math.min(8, players.length));
        const defaultDataCount = parseInt(document.getElementById('pointsTrendDataCount')?.value) || 20;
        renderPointsTrend(dp, defaultDataCount); 
        let defaultStreamCount = parseInt(document.getElementById('streamDataCount')?.value) || 20;
        if (window.innerWidth <= 768 && defaultStreamCount > MOBILE_STREAM_POINTS_MAX) {
            defaultStreamCount = MOBILE_STREAM_POINTS_MAX;
            const scInput = document.getElementById('streamDataCount');
            if (scInput) scInput.value = String(MOBILE_STREAM_POINTS_MAX);
        }
        renderRankStream(Math.min(10, players.length), defaultStreamCount);
        
        // 事件监听
        document.getElementById('applyPointsTrend')?.addEventListener('click', () => { 
            const sel = getSelectedPlayers(); 
            if (!sel.length) { alert(i18n[currentLang].data_viz_alert_select_one); return; } 
            if (sel.length > MAX_TREND_PLAYERS) { alert(i18n[currentLang].data_viz_alert_max); return; } 
            vizPlayerSelection = sel;
            const dc = parseInt(document.getElementById('pointsTrendDataCount')?.value) || 20;
            renderPointsTrend(sel, dc); 
        });
        document.getElementById('pointsTrendDataCount')?.addEventListener('change', () => {
            const sel = getSelectedPlayers();
            const chosen = sel.length ? sel : (vizPlayerSelection.length ? vizPlayerSelection : players.slice(0, Math.min(8, players.length)));
            const dc = parseInt(document.getElementById('pointsTrendDataCount')?.value) || 20;
            renderPointsTrend(chosen, dc);
        });
    });
    document.getElementById('topNSelect')?.addEventListener('change', e => {
        let v = parseInt(e.target.value);
        if (isNaN(v) || v < 1) v = 1;
        if (v > 20) v = 20;
        e.target.value = v;
        const dc = parseInt(document.getElementById('streamDataCount')?.value) || 20;
        if (typeof vizResetLegend === 'function') vizResetLegend('rankStream');
        renderRankStream(v, dc);
    });
    document.getElementById('streamDataCount')?.addEventListener('change', () => {
        const topN = parseInt(document.getElementById('topNSelect')?.value) || 10;
        const dc = parseInt(document.getElementById('streamDataCount')?.value) || 20;
        if (typeof vizResetLegend === 'function') vizResetLegend('rankStream');
        renderRankStream(topN, dc);
    });
    document.getElementById('applyCompare')?.addEventListener('click', () => {
        const pa = document.getElementById('playerASelect')?.value, pb = document.getElementById('playerBSelect')?.value;
        if (!pa || !pb) { alert(i18n[currentLang].data_viz_alert_two); return; }
        if (pa === pb) { alert(i18n[currentLang].data_viz_alert_diff); return; }
        lastVizComparePair = [pa, pb];
        renderComparison(pa, pb);
    });
    document.getElementById('applyRadar')?.addEventListener('click', () => {
        const pa = document.getElementById('crRadarPlayerA')?.value, pb = document.getElementById('crRadarPlayerB')?.value;
        if (!pa && !pb) { alert(i18n[currentLang].radar_pick_players); return; }
        if (pa && pb && pa === pb) { alert(i18n[currentLang].data_viz_alert_diff); return; }
        if (typeof crMountVizRadar === 'function') crMountVizRadar(pa, pb);
    });
    console.log('[DataViz] 初始化完成');

    // 主题切换：按新主题色重绘两张折线图
    document.addEventListener('wflsthemechange', () => {
        if (typeof vizRefreshPlayerColors === 'function') vizRefreshPlayerColors();
        const sel = getSelectedPlayers();
        const chosen = sel.length ? sel : vizPlayerSelection;
        const dc = parseInt(document.getElementById('pointsTrendDataCount')?.value) || 20;
        if (pointsTrendChart && chosen.length) renderPointsTrend(chosen, dc);
        const topN = parseInt(document.getElementById('topNSelect')?.value) || 10;
        const sdc = parseInt(document.getElementById('streamDataCount')?.value) || 20;
        if (rankStreamChart) renderRankStream(topN, sdc);
    });

    // 响应窗口大小变化：仅跨断点时重建（应用移动端样式），否则 Chart.js 自动 resize
    let resizeTimeout;
    let lastIsMobile = window.innerWidth <= 768;
    window.addEventListener('resize', () => {
        clearTimeout(resizeTimeout);
        resizeTimeout = setTimeout(() => {
            const isMobile = window.innerWidth <= 768;
            if (isMobile !== lastIsMobile) {
                lastIsMobile = isMobile;
                const sel = getSelectedPlayers();
                const dc = parseInt(document.getElementById('pointsTrendDataCount')?.value) || 20;
                if (sel.length && pointsTrendChart) renderPointsTrend(sel, dc);
                const topN = parseInt(document.getElementById('topNSelect')?.value) || 10;
                const sdc = parseInt(document.getElementById('streamDataCount')?.value) || 20;
                if (rankStreamChart) renderRankStream(topN, sdc);
            } else {
                try { pointsTrendChart?.resize(); } catch(e) {}
                try { rankStreamChart?.resize(); } catch(e) {}
            }
        }, 300);
    });
}
function getAllPlayers() { 
    const playerSet = new Set();
    
    // 1. 从 ranking timeline 的所有快照中收集球员
    if (rankingTimeline && rankingTimeline.length) {
        for (const t of rankingTimeline) {
            if (t.data && t.data.length) {
                for (const p of t.data) {
                    if (p['姓名']) playerSet.add(p['姓名']);
                }
            }
        }
    }
    
    // 2. 从初始积分中收集球员（含无比赛记录的球员）
    if (initialScoresData && initialScoresData.initialScores) {
        for (const name of Object.keys(initialScoresData.initialScores)) {
            if (name) playerSet.add(name);
        }
    }
    
    // 3. 从 score log 中收集球员（双打组合不进单打球员列表）
    if (scoreLogData && scoreLogData.length) {
        for (const r of scoreLogData) {
            if (isDoublesRecord(r)) continue;
            if (isMatchRecord(r)) {
                if (r['胜者']) playerSet.add(r['胜者']);
                if (r['负者']) playerSet.add(r['负者']);
            } else if (isBonusRecord(r)) {
                if (r['对象']) playerSet.add(r['对象']);
            }
        }
    }
    
    // 档案 visible === false 的球员不进前台列表
    const players = Array.from(playerSet).filter(n => !isPlayerHiddenName(n));
    if (!players.length) {
        console.warn('[DataViz] getAllPlayers: 未找到任何球员');
    }
    return players; 
}
function getSelectedPlayers() {
    return Array.from(document.querySelectorAll('#playerCheckboxList input[type="checkbox"]:checked')).map(cb => cb.value);
}

function updatePlayerSelectionMeta() {
    const el = document.getElementById('playerSelectedCount');
    const n = document.querySelectorAll('#playerCheckboxList input[type="checkbox"]:checked').length;
    vizPlayerSelection = getSelectedPlayers();
    if (el) el.textContent = (i18n[currentLang].data_viz_selected_count || '{n} / {max}')
        .replace('{n}', n).replace('{max}', MAX_TREND_PLAYERS);
    const list = document.getElementById('playerCheckboxList');
    if (list) list.querySelectorAll('.player-checkbox-item').forEach(item => {
        item.classList.toggle('checked', !!item.querySelector('input')?.checked);
    });
}

function renderPlayerCheckboxes() {
    const container = document.getElementById('playerCheckboxList');
    if (!container) return;

    // 颜色分配依赖积分顺序，数据变化后重建一次
    if (typeof vizRefreshPlayerColors === 'function') vizRefreshPlayerColors();

    const players = getAllPlayers();
    if (!players.length) {
        container.innerHTML = '<div class="viz-player-empty">' + escapeHtml(i18n[currentLang].data_viz_no_players) + '</div>';
        return;
    }

    // 获取所有球员的当前积分（含不活跃球员，使用赛季继承起始积分）
    const scoreMap = getCurrentSeasonFallbackScores();
    // 按积分降序排列
    const sortedPlayers = [...players].sort((a, b) => (scoreMap[b] || 0) - (scoreMap[a] || 0));

    // 保留上一次的选择；首次进入默认前 8 名
    const keep = vizPlayerSelection.length ? vizPlayerSelection.filter(n => sortedPlayers.includes(n)) : sortedPlayers.slice(0, 8);
    vizPlayerSelection = keep.slice(0, MAX_TREND_PLAYERS);

    container.innerHTML = sortedPlayers.map((name) => {
        const checked = vizPlayerSelection.includes(name);
        const pts = scoreMap[name] !== undefined ? scoreMap[name].toFixed(1) : '-';
        const display = playerDisplayName(String(name));
        return `<label class="player-checkbox-item${checked ? ' checked' : ''}" data-name="${escapeHtml(String(name))}" data-search="${escapeHtml((String(name) + ' ' + display).toLowerCase())}">` +
            `<input type="checkbox" value="${escapeHtml(String(name))}" ${checked ? 'checked' : ''}>` +
            `<span class="viz-dot" style="background:${vizPlayerColor(name)}" aria-hidden="true"></span>` +
            `<span class="player-name">${escapeHtml(display)}</span>` +
            `<span class="player-rank">${pts}</span></label>`;
    }).join('');

    updatePlayerSelectionMeta();
}

function initPlayerSelectorControls() {
    const container = document.getElementById('playerCheckboxList');
    if (!container) return;

    container.addEventListener('change', e => {
        const cb = e.target.closest('input[type="checkbox"]');
        if (!cb) return;
        const checkedCount = container.querySelectorAll('input[type="checkbox"]:checked').length;
        if (cb.checked && checkedCount > MAX_TREND_PLAYERS) {
            cb.checked = false;
            alert(i18n[currentLang].data_viz_alert_max);
        }
        updatePlayerSelectionMeta();
    });

    const search = document.getElementById('playerSearchInput');
    search?.addEventListener('input', () => {
        const q = String(search.value || '').trim().toLowerCase();
        container.querySelectorAll('.player-checkbox-item').forEach(item => {
            const hit = !q || (item.getAttribute('data-search') || '').includes(q);
            item.style.display = hit ? '' : 'none';
        });
    });

    document.getElementById('playerSelectAll')?.addEventListener('click', () => {
        const items = Array.from(container.querySelectorAll('.player-checkbox-item')).filter(i => i.style.display !== 'none');
        for (const item of items) {
            const cb = item.querySelector('input');
            if (!cb || cb.checked) continue;
            if (container.querySelectorAll('input[type="checkbox"]:checked').length >= MAX_TREND_PLAYERS) break;
            cb.checked = true;
        }
        updatePlayerSelectionMeta();
    });

    document.getElementById('playerSelectClear')?.addEventListener('click', () => {
        container.querySelectorAll('input[type="checkbox"]').forEach(cb => { cb.checked = false; });
        updatePlayerSelectionMeta();
    });
}

function renderCompareSelects() { 
    const players = getAllPlayers();
    if (!players.length) {
        console.warn('[DataViz] renderCompareSelects: 球员列表为空');
        return;
    }
    
    // 获取所有球员的当前积分（含不活跃球员）并排序
    const scoreMap = getCurrentSeasonFallbackScores();
    const sortedPlayers = [...players].sort((a, b) => (scoreMap[b] || 0) - (scoreMap[a] || 0));
    
    const opts = sortedPlayers.map(p => `<option value="${escapeHtml(String(p))}">${escapeHtml(playerDisplayName(String(p)))}</option>`).join(''); 
    const sa = document.getElementById('playerASelect'),
          sb = document.getElementById('playerBSelect'),
          ra = document.getElementById('crRadarPlayerA'),
          rb = document.getElementById('crRadarPlayerB');
    if (sa) sa.innerHTML = `<option value="">${escapeHtml(i18n[currentLang].data_viz_select_player_ph)}</option>` + opts;
    if (sb) sb.innerHTML = `<option value="">${escapeHtml(i18n[currentLang].data_viz_select_player_ph)}</option>` + opts;
    if (ra) ra.innerHTML = `<option value="">${escapeHtml(i18n[currentLang].data_viz_select_player_ph)}</option>` + opts;
    if (rb) rb.innerHTML = `<option value="">${escapeHtml(i18n[currentLang].data_viz_select_player_ph)}</option>` + opts;
    console.log('[DataViz] renderCompareSelects: 已加载', players.length, '名球员');
}

// 获取球员在某个快照时点的积分（含无比赛记录的球员，回退到赛季继承起始积分）
// 注意：球员首次参赛前不纳入统计，返回 null
function getPlayerScoreAtSnapshot(playerName, timelineEntry) {
    const p = timelineEntry.data.find(x => x['姓名'] === playerName);
    if (p) return p['当前积分'];

    // 检查快照日期是否在球员首次参赛之前
    const firstAppearance = getClubFirstAppearanceDate();
    const playerFirstDate = firstAppearance[playerName];
    if (playerFirstDate && timelineEntry.time && timelineEntry.time < playerFirstDate) {
        return null;
    }

    if (seasonsData && seasonsData.length > 0 && timelineEntry.season) {
        const season = seasonsData.find(s => s.label === timelineEntry.season);
        if (season) {
            const seasonIdx = seasonsData.indexOf(season);
            if (seasonIdx >= 0) {
                const startScores = getSeasonStartScores(seasonIdx);
                if (startScores[playerName] !== undefined) return startScores[playerName];
            }
        }
    }
    if (initialScoresData && initialScoresData.initialScores && initialScoresData.initialScores[playerName] !== undefined) {
        return initialScoresData.initialScores[playerName];
    }
    return null;
}

// 获取球员在某个快照时点的排名（含无比赛记录的球员）
// 注意：球员首次参赛前不纳入统计，返回 null
function getPlayerRankAtSnapshot(playerName, timelineEntry) {
    // 检查快照日期是否在球员首次参赛之前
    const firstAppearance = getClubFirstAppearanceDate();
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
    if (seasonsData && seasonsData.length > 0 && timelineEntry.season) {
        const season = seasonsData.find(s => s.label === timelineEntry.season);
        if (season) {
            const seasonIdx = seasonsData.indexOf(season);
            if (seasonIdx >= 0) {
                const startScores = getSeasonStartScores(seasonIdx);
                for (const [name, score] of Object.entries(startScores)) {
                    // joinDate 未到（首次加入积分系统之前）的球员同样不进名次池，
                    // 否则行虽被时间线守卫过滤、名次仍被未加入者抬高
                    if (!seen.has(name) && !isPlayerNotYetJoined(name, timelineEntry.time)) {
                        allScores.push({ name, score }); seen.add(name);
                    }
                }
            }
        }
    }
    allScores.sort((a, b) => b.score - a.score);
    const idx = allScores.findIndex(x => x.name === playerName);
    return idx >= 0 ? idx + 1 : null;
}

// 获取当前赛季所有球员的积分（含不活跃球员，回退到赛季继承起始积分）
function getCurrentSeasonFallbackScores() {
    const scores = {};
    // 从最后一个快照获取活跃球员积分
    let cd = [];
    for (let i = rankingTimeline.length - 1; i >= 0; i--) {
        if (rankingTimeline[i].data && rankingTimeline[i].data.length > 0) {
            cd = rankingTimeline[i].data;
            break;
        }
    }
    for (const p of cd) { scores[p['姓名']] = p['当前积分']; }

    // 对于不活跃球员，使用当前赛季的继承起始积分
    if (seasonsData && seasonsData.length > 0) {
        // 从最后一个快照确定当前赛季
        let currentSeasonIdx = seasonsData.length - 1;
        for (let i = rankingTimeline.length - 1; i >= 0; i--) {
            if (rankingTimeline[i].season) {
                const s = seasonsData.find(s => s.label === rankingTimeline[i].season);
                if (s) { currentSeasonIdx = seasonsData.indexOf(s); break; }
            }
        }
        const startScores = getSeasonStartScores(currentSeasonIdx);
        for (const [name, score] of Object.entries(startScores)) {
            if (!(name in scores)) scores[name] = score;
        }
    }

    // 最终回退：初始积分（无赛季数据时使用）
    if (initialScoresData && initialScoresData.initialScores) {
        for (const [name, score] of Object.entries(initialScoresData.initialScores)) {
            if (!(name in scores)) scores[name] = score;
        }
    }
    return scores;
}

function renderPointsTrend(playerNames, dataCount) {
    const canvas = document.getElementById('pointsTrendChart');
    if (!canvas || !rankingTimeline.length) return;
    if (!playerNames || !playerNames.length) return;
    if (pointsTrendChart) { pointsTrendChart.destroy(); pointsTrendChart = null; }

    dataCount = Math.max(2, Math.min(dataCount || 20, rankingTimeline.length));
    const slicedTimeline = rankingTimeline.slice(-dataCount);

    const isMobile = window.innerWidth <= 768;
    const mobileScale = (dataVizSettings && dataVizSettings.mobile) ? dataVizSettings.mobile : { pointRadiusScale: 0.5, borderWidthScale: 0.8, pointHoverExtraScale: 0.7 };

    // 根据数据点数量匹配最佳参数档位
    const tier = getDataVizTier(dataCount);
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

    const labels = slicedTimeline.map(t => vizNodeLabel(t, isMobile));
    const rankByPlayer = {};
    const datasets = playerNames.map((name, idx) => {
        const color = vizPlayerColor(name);
        const data = slicedTimeline.map(t => getPlayerScoreAtSnapshot(name, t));
        rankByPlayer[name] = slicedTimeline.map(t => getPlayerRankAtSnapshot(name, t));
        return {
            label: playerDisplayName(name), data,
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
        pointsTrendChart = new Chart(canvas, {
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
                        title: { display: true, text: i18n[currentLang].data_viz_axis_points, color: theme.muted, font: { size: isMobile ? 11 : 12 } }
                    }
                }
            }
        });

        // HTML tooltip：名次徽章 + 积分，按当前值排序
        pointsTrendChart.$vizTip = tooltip => {
            const i = tooltip.dataPoints && tooltip.dataPoints[0] ? tooltip.dataPoints[0].dataIndex : -1;
            if (i < 0) return null;
            const rows = playerNames.map(name => {
                const v = getPlayerScoreAtSnapshot(name, slicedTimeline[i]);
                if (v == null) return null;
                const rank = (rankByPlayer[name] || [])[i];
                return {
                    color: vizPlayerColor(name),
                    name: playerDisplayName(name),
                    badge: rank ? i18n[currentLang].data_viz_rank_suffix.replace('{n}', rank) : '',
                    value: Number(v).toFixed(1),
                    raw: v
                };
            }).filter(Boolean).sort((a, b) => b.raw - a.raw);
            return {
                title: labels[i],
                rows: rows.map(r => ({ color: r.color, name: r.name, badge: r.badge, value: r.value }))
            };
        };

        if (typeof vizRenderLegend === 'function') vizRenderLegend('pointsTrendLegend', pointsTrendChart, { key: 'pointsTrend' });
    } catch(err) { console.error('积分趋势图失败', err); }
}
function renderRankStream(topN, dataCount) {
    const canvas = document.getElementById('rankStreamChart');
    if (!canvas || !rankingTimeline.length) return;
    if (rankStreamChart) { rankStreamChart.destroy(); rankStreamChart = null; }

    topN = Math.max(1, Math.min(topN || 10, 20));
    // 排名变化河流图不展示赛季初始积分节点（该节点非比赛产生，画入会在赛季边界形成假平台）
    const timelineNoInitial = rankingTimeline.filter(t => !t.isInitial);
    dataCount = Math.max(2, Math.min(dataCount || 20, timelineNoInitial.length));
    const slicedTimeline = timelineNoInitial.slice(-dataCount);
    const isMobile = window.innerWidth <= 768;
    const theme = vizTheme();
    const labels = slicedTimeline.map(t => vizNodeLabel(t, isMobile));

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
    if (!streamPlayers.length) {
        console.error('[DataViz] renderRankStream: 没有找到非空快照');
        return;
    }
    // 按最长球员名动态预留右缘名牌槽，长名字不再硬挤进固定 88px
    const rankLabelFont = `600 11px ${vizChartFontFamily()}`;
    const maxRankLabelW = streamPlayers.reduce((m, n) => Math.max(m, vizTextWidth(playerDisplayName(n), rankLabelFont)), 0);
    const rankGutter = isMobile ? 2 : Math.max(88, Math.min(200, Math.ceil(maxRankLabelW) + 46));

    const datasets = streamPlayers.map((name, idx) => {
        const color = vizPlayerColor(name);
        const data = slicedTimeline.map((t, i) => {
            const r = nodeRankMaps[i].get(name);
            return (r !== undefined && r <= topN) ? r : null;
        });
        return {
            label: playerDisplayName(name), data,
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
        rankStreamChart = new Chart(canvas, {
            type: 'line',
            data: { labels, datasets },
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
                        title: { display: true, text: i18n[currentLang].data_viz_axis_rank, color: theme.muted, font: { size: isMobile ? 11 : 12 } }
                    }
                }
            }
        });

        rankStreamChart.$vizTip = tooltip => {
            const i = tooltip.dataPoints && tooltip.dataPoints[0] ? tooltip.dataPoints[0].dataIndex : -1;
            if (i < 0) return null;
            const rows = streamPlayers.map(name => {
                const r = nodeRankMaps[i].get(name);
                if (r === undefined || r > topN) return null;
                const pts = getPlayerScoreAtSnapshot(name, slicedTimeline[i]);
                return {
                    color: vizPlayerColor(name),
                    name: playerDisplayName(name),
                    badge: '#' + r,
                    value: pts == null ? '' : Number(pts).toFixed(1),
                    rank: r
                };
            }).filter(Boolean).sort((a, b) => a.rank - b.rank);
            return { title: labels[i], rows };
        };

        if (typeof vizRenderLegend === 'function') vizRenderLegend('rankStreamLegend', rankStreamChart, { key: 'rankStream' });
    } catch(err) { console.error('排名河流图失败', err); }
}

function renderComparison(playerA, playerB) { 
    const container = document.getElementById('compareResult'); 
    if (!container) return; 
    
    // 获取最后一个非空快照的数据
    let lastNonEmptySnapshot = null;
    for (let i = rankingTimeline.length - 1; i >= 0; i--) {
        if (rankingTimeline[i].data && rankingTimeline[i].data.length > 0) {
            lastNonEmptySnapshot = rankingTimeline[i];
            break;
        }
    }
    
    const cd = lastNonEmptySnapshot?.data || [];
    const ad = cd.find(p => p['姓名'] === playerA), 
          bd = cd.find(p => p['姓名'] === playerB); 
    const h2h = scoreLogData.filter(r => isMatchRecord(r) && ((r['胜者'] === playerA && r['负者'] === playerB) || (r['胜者'] === playerB && r['负者'] === playerA)));
    const aW = h2h.filter(r => r['胜者'] === playerA && !isDrawRecord(r)).length,
          bW = h2h.filter(r => r['胜者'] === playerB && !isDrawRecord(r)).length,
          h2hDraws = h2h.filter(r => isDrawRecord(r)).length,
          total = h2h.length,
          decidedTotal = total - h2hDraws;
    const recent = h2h.length ? h2h[h2h.length-1] : null; const aWinRate = decidedTotal > 0 ? ((aW/decidedTotal)*100).toFixed(1)+'%' : '-', bWinRate = decidedTotal > 0 ? ((bW/decidedTotal)*100).toFixed(1)+'%' : '-';
    // 计算预测胜率
    const rA = ad ? ad['当前积分'] : DEFAULT_INITIAL_SCORE, rB = bd ? bd['当前积分'] : DEFAULT_INITIAL_SCORE;
    const fA = calcFormScore(playerA), fB = calcFormScore(playerB);
    const predA = (calcPredictedWinRate(rA, rB, aW, bW, fA, fB) * 100).toFixed(1);
    const predB = (calcPredictedWinRate(rB, rA, bW, aW, fB, fA) * 100).toFixed(1);
    let html = `<div class="compare-summary"><div class="compare-player-col"><div class="compare-player-name">${linkPlayerName(playerA)}</div><div class="compare-player-stat">${i18n[currentLang].data_viz_cur_score}: <strong>${ad?ad['当前积分'].toFixed(1):'-'}</strong></div><div class="compare-player-stat">${i18n[currentLang].data_viz_h2h_rate}: <strong>${aWinRate}</strong></div><div class="compare-player-stat">${i18n[currentLang].data_viz_pred_rate}: <strong>${predA}%</strong></div></div><div class="compare-divider">VS</div><div class="compare-player-col"><div class="compare-player-name">${linkPlayerName(playerB)}</div><div class="compare-player-stat">${i18n[currentLang].data_viz_cur_score}: <strong>${bd?bd['当前积分'].toFixed(1):'-'}</strong></div><div class="compare-player-stat">${i18n[currentLang].data_viz_h2h_rate}: <strong>${bWinRate}</strong></div><div class="compare-player-stat">${i18n[currentLang].data_viz_pred_rate}: <strong>${predB}%</strong></div></div></div>`; if (total > 0) { html += `<div style="text-align:center;margin-bottom:16px;"><span style="font-weight:600;">${i18n[currentLang].data_viz_total_h2h.replace('{n}', total)}</span> | <span style="color:#52c41a;">${linkPlayerName(playerA)} ${aW} ${i18n[currentLang].data_viz_win}</span> | <span style="color:#52c41a;">${linkPlayerName(playerB)} ${bW} ${i18n[currentLang].data_viz_win}</span>${h2hDraws>0?` | <span style="color:#d48806;">${i18n[currentLang].data_viz_draw_short.replace('{n}', h2hDraws)}</span>`:''}${recent?` | ${i18n[currentLang].data_viz_recent_match.replace('{date}', recent['日期']).replace('{winner}', isDrawRecord(recent) ? i18n[currentLang].score_result_draw : linkPlayerName(recent['胜者']))}`:''}</div><div class="compare-h2h-wrapper"><table class="compare-h2h-table"><thead><tr><th>${i18n[currentLang].data_viz_col_date}</th><th>${i18n[currentLang].data_viz_col_type}</th><th>${i18n[currentLang].data_viz_col_winner}</th><th>${i18n[currentLang].data_viz_pts_change.replace('{player}', linkPlayerName(playerA))}</th><th>${i18n[currentLang].data_viz_pts_change.replace('{player}', linkPlayerName(playerB))}</th></tr></thead><tbody>`; const scores = {};
        // 使用赛季感知的起始积分（如果存在赛季数据）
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
        const h2hSeasonStart = (seasonsData && seasonsData.length > 0 && h2h.length > 0) ? (() => { const d = h2h[0]['日期']; for (const s of seasonsData) { if (d >= s.startDate && d <= s.endDate) return s.startDate; } return seasonsData[seasonsData.length - 1].startDate; })() : '';
        const sortedLog = [...scoreLogData].sort((a,b) => a['日期'].localeCompare(b['日期'])); const matchOccMap = computeMatchOccurrenceMap(sortedLog); for (const m of sortedLog) { if (h2hSeasonStart && m['日期'] < h2hSeasonStart) continue; if (isMatchRecord(m)) { const w = m['胜者'], l = m['负者']; if (!scores[w]) scores[w] = DEFAULT_INITIAL_SCORE; if (!scores[l]) scores[l] = DEFAULT_INITIAL_SCORE; const _d = calcMatchPointsDual(w, l, m['类型'], m['日期'], getTodayStr(), scores, m['赛制'], m); const wg = _d.wGain, wl = _d.lLoss; if ((w === playerA && l === playerB) || (w === playerB && l === playerA)) { const isD = isDrawRecord(m); const aIsW = w === playerA; const aChange = isD ? wg : (aIsW ? wg : -wl); const bChange = isD ? wl : (aIsW ? -wl : wg); const ac = aChange > 0 ? 'win-highlight' : (aChange < 0 ? 'loss-highlight' : ''); const bc = bChange > 0 ? 'win-highlight' : (bChange < 0 ? 'loss-highlight' : ''); html += `<tr><td><a class="player-name-link" href="${escapeHtml(buildMatchDetailUrl(m['日期'], m['类型'], w, l, matchOccMap.get(m)))}">${escapeHtml(m['日期'])}</a></td><td>${escapeHtml(m['类型'])}</td><td>${isD ? i18n[currentLang].score_result_draw : linkPlayerName(w)}</td><td class="${ac}">${aChange>0?'+':''}${aChange.toFixed(1)}</td><td class="${bc}">${bChange>0?'+':''}${bChange.toFixed(1)}</td></tr>`; } scores[w] = Math.max(SCORE_FLOOR, scores[w] + wg); scores[l] = Math.max(SCORE_FLOOR, scores[l] - wl); } else if (isBonusRecord(m)) { const target = m['对象']; const bonus = parseFloat(m['分数']) || 0; if (!scores[target]) scores[target] = DEFAULT_INITIAL_SCORE; scores[target] = Math.max(SCORE_FLOOR, scores[target] + bonus); } } html += '</tbody></table></div>'; } else { html += '<div class="compare-placeholder"><i class="fa-solid fa-circle-info"></i><p>' + i18n[currentLang].data_viz_no_h2h + '</p></div>'; } container.innerHTML = html; }
// ========================================
// 个人数据板块
// ========================================

function renderPersonalPlayerSelect() {
    const players = getAllPlayers();
    const sel = document.getElementById('personalPlayerSelect');
    if (!sel) return;

    // 按当前积分降序排列（使用赛季继承起始积分处理不活跃球员）
    const scoreMap = getCurrentSeasonFallbackScores();
    const sortedPlayers = [...players].sort((a, b) => (scoreMap[b] || 0) - (scoreMap[a] || 0));

    const opts = sortedPlayers.map(p => `<option value="${escapeHtml(String(p))}">${escapeHtml(playerDisplayName(String(p)))}</option>`).join('');
    sel.innerHTML = `<option value="">${escapeHtml(i18n[currentLang].data_viz_select_player_ph)}</option>` + opts;
}

function getApproxScoreAtDate(playerName, targetDate, sortedLog, startScores, beforeMatch) {
    // 找到目标日期所在的赛季，使用赛季继承起始积分
    let effectiveStartScores = { ...startScores };
    let seasonStartDate = '';
    if (seasonsData && seasonsData.length > 0) {
        let seasonIdx = -1;
        for (let si = 0; si < seasonsData.length; si++) {
            if (targetDate >= seasonsData[si].startDate && targetDate <= seasonsData[si].endDate) {
                seasonIdx = si; break;
            }
        }
        if (seasonIdx === -1 && targetDate > seasonsData[seasonsData.length - 1].endDate) {
            seasonIdx = seasonsData.length - 1;
        }
        if (seasonIdx >= 0) {
            effectiveStartScores = getSeasonStartScores(seasonIdx);
            seasonStartDate = seasonsData[seasonIdx].startDate;
        }
    }

    const sc = { ...effectiveStartScores };
    // 构建赛季内 [seasonStartDate, targetDate] 的批次定格索引。calcMatchPointsDual 内部经
    // getFreezeWeight 读这个全局，索引缺失或错配会静默退化成「不衰减」(score-engine.js:128)，
    // 这正是本函数此前算出错误积分的原因。取完恢复原值，避免污染同页其它口径
    // （与 match-detail.js / season-review.js 同一惯用法）。
    const prevBatches = playerTypeBatches;
    playerTypeBatches = buildPlayerTypeBatches(sortedLog.filter(r => (!seasonStartDate || r['日期'] >= seasonStartDate) && r['日期'] <= targetDate));
    try {
        for (const r of sortedLog) {
            // 跳过赛季开始前的记录
            if (seasonStartDate && r['日期'] < seasonStartDate) continue;
            if (beforeMatch ? (r['日期'] >= targetDate) : (r['日期'] > targetDate)) break;
            if (isMatchRecord(r)) {
                const w = r['胜者'], l = r['负者'];
                if (!sc[w]) sc[w] = DEFAULT_INITIAL_SCORE;
                if (!sc[l]) sc[l] = DEFAULT_INITIAL_SCORE;
                // 快照日必须是 targetDate（= 该对手的最后交手日），不能取今天：
                // 本函数要的是「截至 targetDate 的积分」，取今天会额外衰减一次。
                const { wGain: wg, lLoss: wl } = calcMatchPointsDual(w, l, r['类型'], r['日期'], targetDate, sc, r['赛制'], r);
                sc[w] = Math.max(SCORE_FLOOR, sc[w] + wg);
                sc[l] = Math.max(SCORE_FLOOR, sc[l] - wl);
            } else if (isBonusRecord(r)) {
                const t = r['对象'];
                const b = parseFloat(r['分数']) || 0;
                if (!sc[t]) sc[t] = DEFAULT_INITIAL_SCORE;
                sc[t] = Math.max(SCORE_FLOOR, sc[t] + b);
            }
        }
    } finally {
        playerTypeBatches = prevBatches;
    }
    return Math.round(sc[playerName] || DEFAULT_INITIAL_SCORE);
}

function renderPersonalStats(playerName) {
    const container = document.getElementById('personalResult');
    if (!container) return;

    if (!scoreLogData || !scoreLogData.length) {
        container.innerHTML = `<div class="compare-placeholder"><p>${i18n[currentLang].personal_stats_no_data}</p></div>`;
        return;
    }

    const sortedLog = [...scoreLogData].sort((a, b) => a['日期'].localeCompare(b['日期']));
    const allMatches = sortedLog.filter(r => isMatchRecord(r) && (r['胜者'] === playerName || r['负者'] === playerName));
    const totalMatches = allMatches.length;
    const wins = allMatches.filter(r => r['胜者'] === playerName).length;
    const losses = totalMatches - wins;

    const allPlayers = getAllPlayers();
    let percentile = 0;
    if (allPlayers.length > 1) {
        let cd = [];
        for (let i = rankingTimeline.length - 1; i >= 0; i--) {
            if (rankingTimeline[i].data && rankingTimeline[i].data.length > 0) {
                cd = rankingTimeline[i].data;
                break;
            }
        }
        const myData = cd.find(p => p['姓名'] === playerName);
        if (myData) {
            const myPts = myData['当前积分'];
            const others = cd.filter(p => p['姓名'] !== playerName);
            const below = others.filter(p => p['当前积分'] < myPts).length;
            percentile = others.length > 0 ? (below / others.length * 100) : 0;
        }
    }

    let curScoreDisp = '-';
    let latestCd = [];
    for (let i = rankingTimeline.length - 1; i >= 0; i--) {
        if (rankingTimeline[i].data && rankingTimeline[i].data.length > 0) { latestCd = rankingTimeline[i].data; break; }
    }
    const curMine = latestCd.find(p => p['姓名'] === playerName);
    if (curMine && curMine['当前积分'] != null) {
        curScoreDisp = typeof curMine['当前积分'] === 'number' ? curMine['当前积分'].toFixed(1) : curMine['当前积分'];
    }

    const startScores = initialScoresData ? { ...initialScoresData.initialScores } : {};
    const oppStats = {};
    for (const r of allMatches) {
        const opp = r['胜者'] === playerName ? r['负者'] : r['胜者'];
        const isDraw = isDrawRecord(r);
        const isWin = !isDraw && r['胜者'] === playerName;
        if (!oppStats[opp]) {
            oppStats[opp] = { wins: 0, losses: 0, draws: 0, lastDate: r['日期'], lastWinDate: '', preWinScore: 0, preMatchScore: 0, curScore: 0 };
        }
        if (isDraw) oppStats[opp].draws++;
        else if (isWin) { oppStats[opp].wins++; if (r['日期'] >= (oppStats[opp].lastWinDate || '')) oppStats[opp].lastWinDate = r['日期']; }
        else oppStats[opp].losses++;
        if (r['日期'] >= oppStats[opp].lastDate) {
            oppStats[opp].lastDate = r['日期'];
        }
    }

    // 获取最后一个非空快照的数据，用于获取对手当前积分
    let currentCd = [];
    for (let i = rankingTimeline.length - 1; i >= 0; i--) {
        if (rankingTimeline[i].data && rankingTimeline[i].data.length > 0) {
            currentCd = rankingTimeline[i].data;
            break;
        }
    }

    // 计算对手各项分数：比赛时分数（胜利/PK用）和当前分数（福星/苦主用）
    for (const opp in oppStats) {
        const s = oppStats[opp];
        // 比赛时分数：模拟到比赛日期（含当天），即截至显示日期的积分
        if (s.lastWinDate) s.preWinScore = getApproxScoreAtDate(opp, s.lastWinDate, sortedLog, startScores, false);
        s.preMatchScore = getApproxScoreAtDate(opp, s.lastDate, sortedLog, startScores, false);
        // 当前积分
        const oppCur = currentCd.find(p => p['姓名'] === opp);
        s.curScore = oppCur ? oppCur['当前积分'] : getApproxScoreAtDate(opp, s.lastDate, sortedLog, startScores, false);
    }

    const scores = { ...startScores };
    const oppPointsGained = {};
    const oppPointsLost = {};
    for (const r of sortedLog) {
        if (!isMatchRecord(r)) {
            if (isBonusRecord(r)) {
                const t = r['对象'];
                const b = parseFloat(r['分数']) || 0;
                if (!scores[t]) scores[t] = DEFAULT_INITIAL_SCORE;
                scores[t] = Math.max(SCORE_FLOOR, scores[t] + b);
            }
            continue;
        }
        const w = r['胜者'], l = r['负者'];
        if (!scores[w]) scores[w] = DEFAULT_INITIAL_SCORE;
        if (!scores[l]) scores[l] = DEFAULT_INITIAL_SCORE;
        const { wGain: wg, lLoss: wl } = calcMatchPointsDual(w, l, r['类型'], r['日期'], getTodayStr(), scores, r['赛制'], r);
        // 以「对手」为键记录**本人**在该对手身上的得分/失分，net = 本人净得分：
        // 拿捏筛 net>0（我压制他）、克星筛 net<0（我打不过他）。两分支各只记本人一侧——
        // 胜方记 wg（本人所得），败方记 wl（本人所失）。败方若把对手的 wg 记进 gained，
        // net 会变成「对手所得 − 本人所失」，因 wg > wl（LOSER_POINT_MULTIPLIER=0.8）
        // 而恒为正，克星卡将永远为空。
        // 平局（带符号净额口径）：双方各 +0.1×raw，记进 gained/lost 的正是带符号本人净额
        if (w === playerName) {
            oppPointsGained[l] = (oppPointsGained[l] || 0) + wg;
        } else if (l === playerName) {
            oppPointsLost[w] = (oppPointsLost[w] || 0) + wl;
        }
        scores[w] = Math.max(SCORE_FLOOR, scores[w] + wg);
        scores[l] = Math.max(SCORE_FLOOR, scores[l] - wl);
    }

    const beatenOpps = Object.entries(oppStats)
        .filter(([_, s]) => s.wins > 0)
        .sort((a, b) => b[1].preWinScore - a[1].preWinScore)
        .slice(0, 3);

    const frequentOpps = Object.entries(oppStats)
        .sort((a, b) => b[1].preMatchScore - a[1].preMatchScore)
        .slice(0, 3);

    const luckyStars = Object.entries(oppStats)
        .map(([name, s]) => {
            const gained = oppPointsGained[name] || 0;
            const lost = oppPointsLost[name] || 0;
            return { name, wins: s.wins, losses: s.losses, curScore: s.curScore, gained, lost, net: gained - lost };
        })
        .filter(x => x.wins + x.losses > 0 && x.wins > 0 && x.net > 0)
        .sort((a, b) => b.net - a.net)
        .slice(0, 3);

    const nemeses = Object.entries(oppStats)
        .map(([name, s]) => {
            const gained = oppPointsGained[name] || 0;
            const lost = oppPointsLost[name] || 0;
            return { name, wins: s.wins, losses: s.losses, curScore: s.curScore, gained, lost, net: gained - lost };
        })
        .filter(x => x.wins + x.losses > 0 && x.losses > 0 && x.net < 0)
        .sort((a, b) => a.net - b.net)
        .slice(0, 3);

    function fmtDate(ds) {
        const d = new Date(ds + 'T00:00:00');
        return i18n[currentLang].ps_date_ymd.replace('{y}', d.getFullYear()).replace('{m}', d.getMonth()+1).replace('{d}', d.getDate());
    }

    let html = '';
    html += '<div class="personal-overview">';
    html += '<div class="personal-overview-item"><span class="personal-overview-num">' + totalMatches + '</span><span class="personal-overview-label">' + i18n[currentLang].ps_ov_total + '</span></div>';
    html += '<div class="personal-overview-item win"><span class="personal-overview-num">' + wins + '</span><span class="personal-overview-label">' + i18n[currentLang].ps_ov_wins + '</span></div>';
    html += '<div class="personal-overview-item loss"><span class="personal-overview-num">' + losses + '</span><span class="personal-overview-label">' + i18n[currentLang].ps_ov_losses + '</span></div>';
    html += '<div class="personal-overview-item"><span class="personal-overview-num">' + (totalMatches > 0 ? Math.round(wins / totalMatches * 100) : 0) + '%</span><span class="personal-overview-label">' + i18n[currentLang].ps_ov_rate + '</span></div>';
    html += '<div class="personal-overview-item"><span class="personal-overview-num">' + curScoreDisp + '</span><span class="personal-overview-label">' + i18n[currentLang].ps_ov_points + '</span></div>';
    html += '</div>';

    html += '<div class="personal-summary-text">';
    html += i18n[currentLang].ps_sum1.replace('{player}', '<strong>' + escapeHtml(playerDisplayName(playerName)) + '</strong>').replace('{total}', '<strong>' + totalMatches + '</strong>').replace('{wins}', '<strong>' + wins + '</strong>').replace('{losses}', '<strong>' + losses + '</strong>');
    html += '<br>';
    html += i18n[currentLang].ps_sum2.replace('{player}', '<strong>' + escapeHtml(playerDisplayName(playerName)) + '</strong>').replace('{percent}', '<strong>' + (totalMatches > 0 ? Math.round(wins / totalMatches * 100) : 0) + '</strong>');
    html += '</div>';

    // === 自定义标签和荣誉 ===
    const playerTagInfo = (playerTagsData && playerTagsData.players && playerTagsData.players[playerName]) || null;
    const playerTags = playerTagInfo ? (playerTagInfo.tags || []) : [];
    const playerHonors = playerTagInfo ? (playerTagInfo.honors || []) : [];
    if (playerTags.length > 0 || playerHonors.length > 0) {
        html += '<div class="personal-tags-honors">';
        if (playerTags.length > 0) {
            html += '<div class="personal-tags-section">';
            html += '<span class="personal-tags-label"><i class="fa-solid fa-tags"></i> ' + i18n[currentLang].ps_tags_label + '</span>';
            playerTags.forEach(tag => {
                html += '<span class="personal-tag-badge">' + escapeHtml(playerTagLabel(tag)) + '</span>';
            });
            html += '</div>';
        }
        if (playerHonors.length > 0) {
            html += '<div class="personal-honors-section">';
            html += '<span class="personal-honors-label"><i class="fa-solid fa-medal"></i> ' + i18n[currentLang].ps_honors_label + '</span>';
            playerHonors.forEach((honor, i) => {
                html += '<span class="personal-honor-badge">';
                if (i === 0) html += '<i class="fa-solid fa-crown"></i> ';
                html += escapeHtml(honor) + '</span>';
            });
            html += '</div>';
        }
        html += '</div>';
    }

    html += '<div class="personal-cards-grid">';

    html += '<div class="personal-card victory-card">';
    html += '<div class="personal-card-header"><i class="fa-solid fa-trophy"></i> ' + i18n[currentLang].ps_card_victory + '</div>';
    if (beatenOpps.length === 0) {
        html += '<div class="personal-card-empty">' + i18n[currentLang].ps_none + '</div>';
    } else {
        html += '<div class="personal-card-list">';
        beatenOpps.forEach(([name, s], i) => {
            html += '<div class="personal-card-item">';
            html += '<span class="personal-card-rank">' + (i+1) + '</span>';
            html += '<span class="personal-card-name">' + escapeHtml(playerDisplayName(name)) + '<span class="personal-card-score">(' + s.preWinScore + ')</span></span>';
            html += '<span class="personal-card-date">' + fmtDate(s.lastWinDate) + '</span>';
            html += '</div>';
        });
        html += '</div>';
    }
    html += '</div>';

    html += '<div class="personal-card pk-card">';
    html += '<div class="personal-card-header"><i class="fa-solid fa-hand-fist"></i> ' + i18n[currentLang].ps_card_pk + '</div>';
    if (frequentOpps.length === 0) {
        html += '<div class="personal-card-empty">' + i18n[currentLang].ps_none + '</div>';
    } else {
        html += '<div class="personal-card-list">';
        frequentOpps.forEach(([name, s], i) => {
            html += '<div class="personal-card-item">';
            html += '<span class="personal-card-rank">' + (i+1) + '</span>';
            html += '<span class="personal-card-name">' + escapeHtml(playerDisplayName(name)) + '<span class="personal-card-score">(' + s.preMatchScore + ')</span></span>';
            html += '<span class="personal-card-date">' + fmtDate(s.lastDate) + '</span>';
            html += '</div>';
        });
        html += '</div>';
    }
    html += '</div>';

    html += '<div class="personal-card lucky-card">';
    html += '<div class="personal-card-header"><i class="fa-solid fa-star"></i> ' + i18n[currentLang].ps_card_lucky + '</div>';
    if (luckyStars.length === 0) {
        html += '<div class="personal-card-empty">' + i18n[currentLang].ps_none + '</div>';
    } else {
        html += '<div class="personal-card-list">';
        luckyStars.forEach((x, i) => {
            const totalGames = x.wins + x.losses;
            const wr = totalGames > 0 ? ((x.wins / totalGames) * 100).toFixed(0) : 0;
            html += '<div class="personal-card-item">';
            html += '<span class="personal-card-rank">' + (i+1) + '</span>';
            html += '<span class="personal-card-name">' + escapeHtml(playerDisplayName(x.name)) + '<span class="personal-card-score">(' + x.curScore + ')</span></span>';
            html += '<span class="personal-card-sub">' + i18n[currentLang].ps_card_sub.replace('{w}', x.wins).replace('{l}', x.losses).replace('{wr}', wr) + '</span>';
            html += '</div>';
        });
        html += '</div>';
    }
    html += '</div>';

    html += '<div class="personal-card nemesis-card">';
    html += '<div class="personal-card-header"><i class="fa-solid fa-skull"></i> ' + i18n[currentLang].ps_card_nemesis + '</div>';
    if (nemeses.length === 0) {
        html += '<div class="personal-card-empty">' + i18n[currentLang].ps_none + '</div>';
    } else {
        html += '<div class="personal-card-list">';
        nemeses.forEach((x, i) => {
            const totalGames = x.wins + x.losses;
            const wr = totalGames > 0 ? ((x.wins / totalGames) * 100).toFixed(0) : 0;
            html += '<div class="personal-card-item">';
            html += '<span class="personal-card-rank">' + (i+1) + '</span>';
            html += '<span class="personal-card-name">' + escapeHtml(playerDisplayName(x.name)) + '<span class="personal-card-score">(' + x.curScore + ')</span></span>';
            html += '<span class="personal-card-sub">' + i18n[currentLang].ps_card_sub.replace('{w}', x.wins).replace('{l}', x.losses).replace('{wr}', wr) + '</span>';
            html += '</div>';
        });
        html += '</div>';
    }
    html += '</div>';

    html += '</div>';
    container.innerHTML = html;
}

/* 语言切换重绘（setLanguage 探测）：原地刷新姓名标签，按当前控件状态重建图表与对比区 */
function refreshDataVizNameLabels() {
    document.querySelectorAll('#playerCheckboxList input[type="checkbox"]').forEach(cb => {
        const span = cb.parentElement.querySelector('.player-name');
        if (span) span.textContent = playerDisplayName(cb.value);
    });
    updatePlayerSelectionMeta();
    ['playerASelect', 'playerBSelect', 'personalPlayerSelect', 'crRadarPlayerA', 'crRadarPlayerB'].forEach(id => {
        const sel = document.getElementById(id);
        if (!sel) return;
        const keep = sel.value;
        Array.from(sel.options).forEach(op => {
            if (op.value) op.textContent = playerDisplayName(op.value);
            else op.textContent = i18n[currentLang].data_viz_select_player_ph;
        });
        sel.value = keep;
    });
}
function dataVizMainReapplyI18n() {
    if (!document.getElementById('pointsTrendChart')) return;
    // 切语言时把仍浮在图上的旧语言 tooltip 收掉
    document.querySelectorAll('.viz-chart-tip').forEach(el => { el.style.display = 'none'; el.innerHTML = ''; });
    refreshDataVizNameLabels();
    const sel = getSelectedPlayers();
    const chosen = sel.length ? sel : vizPlayerSelection;
    const dc = parseInt(document.getElementById('pointsTrendDataCount')?.value) || 20;
    if (chosen.length) renderPointsTrend(chosen, dc);
    const topN = parseInt(document.getElementById('topNSelect')?.value) || 10;
    const sdc = parseInt(document.getElementById('streamDataCount')?.value) || 20;
    renderRankStream(topN, sdc);
    if (lastVizComparePair) renderComparison(lastVizComparePair[0], lastVizComparePair[1]);
    if (typeof crRerenderVizRadar === 'function') crRerenderVizRadar();
    const psel = document.getElementById('personalPlayerSelect');
    if (psel && psel.value) renderPersonalStats(psel.value);
    // 竞速帧的 label 在建帧时就烤进了 getNodeDisplayLabel() 的结果，
    // 切语言后缓存里的 label 是旧语言的 —— 清缓存再重画当前帧
    if (typeof clubApplyRaceMembership === 'function' && typeof clubBarRace === 'object'
        && clubBarRace && clubBarRace.cache && clubBarRace.cache.clear) {
        const idx = dataVizExtraState && dataVizExtraState.raceFrameIndex != null
            ? dataVizExtraState.raceFrameIndex
            : clubBarRace.frameIndex;
        clubBarRace.cache.clear();
        if (idx != null && Number.isFinite(idx)) clubApplyRaceMembership(idx, false, idx);
    }
}
