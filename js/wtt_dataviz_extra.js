/* ========================================
   wtt_dataviz_extra.js - WTT 数据可视化扩展板块
   复刻 data-viz-extra.js，使用 WTT 系列数据
   ======================================== */

let wttRecordBarChart = null, wttEfficiencyScatterChart = null, wttMatchFrequencyChart = null, wttScoreDistributionChart = null;
let wttAssocTrendChart = null, wttAssocTop5Chart = null;
let wttDataVizExtraState = { recordTopN: 10, recordSort: 'total', efficiencyTopN: 15, heatmapTopN: 8, heatmapMode: 'wins', netTopN: 24, freqBucket: 'week', freqCount: 24, distBins: 10, assocTrendCount: 20, assocTrendStart: '', assocTrendEnd: '', assocTop5TopN: 8, raceFrameIndex: 0, raceMode: 'rank', activeOnly: false };
const WTT_RECORD_WIN_COLOR = '#52c41a', WTT_RECORD_LOSS_COLOR = '#ff6b6b';

// ============ 「仅显示当前活跃球员」全局开关 ============
// 勾选后所有以球员池为输入的图表统一按「本赛季有交手记录」过滤，
// 排除非本赛季球员与已退役球员；复用协会实力分同款的 wttGetSeasonActivePlayers 口径。
// 历史视角图表（排名竞速 / 协会趋势）保持各自时点赛季的原有过滤，不受本开关影响。

// 开关是否打开。wtt_dataviz.js 的 initWttDataViz 会同步 #wttActiveOnlyToggle 的勾选状态；
// 两个脚本加载顺序不定，读 DOM 兜底，避免出现第二个事实来源
function wttIsActiveOnly() {
    if (typeof wttDataVizExtraState !== 'undefined' && wttDataVizExtraState) {
        return !!wttDataVizExtraState.activeOnly;
    }
    const el = document.getElementById('wttActiveOnlyToggle');
    return !!(el && el.checked);
}

// 应用开关后的球员名单：关闭（或拿不到活跃集合）时原样返回，打开时只留本赛季打过球的
function wttFilterActiveNames(names) {
    if (!wttIsActiveOnly()) return names;
    const active = wttGetSeasonActivePlayers(wttGetCurrentSeason());
    if (!active || !active.size) return names;
    return names.filter(n => active.has(n));
}

// ============ 通用辅助（WTT 页未加载 data-viz-extra.js，需自带） ============

function shortenPlayerName(name) {
    const s = String(name);
    return s.length > 14 ? s.slice(0, 12) + '…' : s;
}

// tooltip 跟随鼠标定位器（与 data-viz-extra.js 同名注册；Chart.js 加载后才执行到此处）
if (typeof Chart !== 'undefined' && Chart.Tooltip && !Chart.Tooltip.positioners.recordFollowMouse) {
    Chart.Tooltip.positioners.recordFollowMouse = function (items, eventPosition) {
        return { x: eventPosition.x, y: eventPosition.y };
    };
}

// 网络图的节点名：双打组合「甲/乙」两侧分别截断，避免不同搭档被截成同一串
function wttNetLabel(name) {
    const s = String(name);
    const parts = s.split('/');
    if (parts.length === 2) {
        return parts.map(function (p) {
            const t = p.trim();
            return t.length > 10 ? t.slice(0, 9) + '…' : t;
        }).join('/');
    }
    return shortenPlayerName(s);
}

function buildFrequencyBuckets(records, bucketType) {
    const buckets = new Map();
    function keyOf(dateStr) {
        const d = new Date(dateStr + 'T00:00:00');
        if (isNaN(d)) return null;
        if (bucketType === 'month') {
            return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
        }
        const day = d.getDay() || 7;
        const monday = new Date(d);
        monday.setDate(d.getDate() - (day - 1));
        return monday.getFullYear() + '-' + String(monday.getMonth() + 1).padStart(2, '0') + '-' + String(monday.getDate()).padStart(2, '0');
    }
    function labelOf(key) {
        if (bucketType === 'month') {
            const [y, m] = key.split('-');
            const _L = i18n[currentLang] || {};
            return (_L.chart_axis_ym_tpl || '{y}年{m}月').replace('{y}', y).replace('{m}', String(parseInt(m)));
        }
        const d = new Date(key + 'T00:00:00');
        const _Ld = i18n[currentLang] || {};
        return (_Ld.date_md || '{m}月{d}日').replace('{m}', String(d.getMonth() + 1)).replace('{d}', String(d.getDate()));
    }
    for (const r of records) {
        const k = keyOf(r['日期']);
        if (!k) continue;
        if (!buckets.has(k)) buckets.set(k, { label: labelOf(k), types: {} });
        const b = buckets.get(k);
        b.types[r['类型']] = (b.types[r['类型']] || 0) + 1;
    }
    return Array.from(buckets.entries())
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([k, v]) => v);
}

// ============ 数据辅助 ============

function wttBuildCurrentScoreMap() {
    const scores = {};
    let cd = [];
    for (let i = wttRankingTimeline.length - 1; i >= 0; i--) {
        if (wttRankingTimeline[i].data && wttRankingTimeline[i].data.length > 0) {
            cd = wttRankingTimeline[i].data;
            break;
        }
    }
    for (const p of cd) { scores[p['姓名']] = p['当前积分']; }

    // 不活跃球员：使用当前赛季的继承起始积分（在 WTT 数据上下文中计算）
    wttWithDataContext(() => {
        if (wttSeasonsData && wttSeasonsData.length > 0) {
            let currentSeasonIdx = wttSeasonsData.length - 1;
            for (let i = wttRankingTimeline.length - 1; i >= 0; i--) {
                if (wttRankingTimeline[i].season) {
                    const s = wttSeasonsData.find(s2 => s2.label === wttRankingTimeline[i].season);
                    if (s) { currentSeasonIdx = wttSeasonsData.indexOf(s); break; }
                }
            }
            const startScores = getSeasonStartScores(currentSeasonIdx);
            for (const [name, score] of Object.entries(startScores)) {
                if (!(name in scores)) scores[name] = score;
            }
        }
        const effInit = wttGetInitialScoresDataForEngine();
        if (effInit && effInit.initialScores) {
            for (const [name, score] of Object.entries(effInit.initialScores)) {
                if (!(name in scores)) scores[name] = score;
            }
        }
    });
    return scores;
}

function wttBuildRecordStats(playerNames) {
    const stats = {};
    for (const n of playerNames) stats[n] = { wins: 0, losses: 0, total: 0 };
    if (!wttScoreLogData) return stats;
    for (const r of wttScoreLogData) {
        if (!isMatchRecord(r)) continue;
        const w = r['胜者'], l = r['负者'];
        if (w && stats[w]) { stats[w].wins++; stats[w].total++; }
        if (l && stats[l]) { stats[l].losses++; stats[l].total++; }
    }
    return stats;
}

// ============ 协会籍辅助 ============

const WTT_ASSOC_WEIGHTS = [0.4, 0.3, 0.15, 0.1, 0.05];

function wttBuildAssocCountryMap() {
    const m = {};
    if (wttPlayerAssocData) {
        for (const v of Object.values(wttPlayerAssocData)) {
            if (v && v.assoc) {
                const code = String(v.assoc).toUpperCase();
                if (!m[code]) m[code] = v.country || v.assoc;
            }
        }
    }
    return m;
}

// 按标签在 wttSeasonsData 中查找赛季对象
function wttGetSeasonByLabel(label) {
    if (!label || !wttSeasonsData || !wttSeasonsData.length) return null;
    return wttSeasonsData.find(s => s.label === label) || null;
}

// 定位当前赛季：优先取排名时间线最后一条记录的赛季标签，其次取 seasons 列表最后一项
function wttGetCurrentSeason() {
    if (!wttSeasonsData || !wttSeasonsData.length) return null;
    if (wttRankingTimeline && wttRankingTimeline.length) {
        for (let i = wttRankingTimeline.length - 1; i >= 0; i--) {
            if (wttRankingTimeline[i] && wttRankingTimeline[i].season) {
                const s = wttGetSeasonByLabel(wttRankingTimeline[i].season);
                if (s) return s;
            }
        }
    }
    return wttSeasonsData[wttSeasonsData.length - 1];
}

// 返回某赛季 [startDate, endDate] 内有过比赛记录的球员集合（无赛季时返回 null，表示不过滤）
function wttGetSeasonActivePlayers(season) {
    if (!season || !wttScoreLogData || !wttScoreLogData.length) return null;
    const active = new Set();
    for (const r of wttScoreLogData) {
        if (!isMatchRecord(r)) continue;
        const d = r['日期'];
        if (d && d >= season.startDate && d <= season.endDate) {
            if (r['胜者']) active.add(r['胜者']);
            if (r['负者']) active.add(r['负者']);
        }
    }
    return active;
}

// 由按积分降序的球员数组计算协会实力分（前五加权，不足5人按可用权重归一化）
// 协会人数 n < 5 时，实力分额外乘以 0.95^(5-n)，避免单名高排名球员撑起小协会排名
function wttAssocStrengthFromScores(sortedPlayers) {
    if (!sortedPlayers || !sortedPlayers.length) return 0;
    const top = sortedPlayers.slice(0, 5);
    let num = 0, den = 0;
    for (let i = 0; i < top.length; i++) {
        num += top[i].score * WTT_ASSOC_WEIGHTS[i];
        den += WTT_ASSOC_WEIGHTS[i];
    }
    let strength = den > 0 ? num / den : 0;
    if (strength > 0 && top.length < 5) {
        strength *= Math.pow(0.95, 5 - top.length);
    }
    return strength;
}

// 给定一个快照，返回完整 姓名->积分 映射（活跃 + 赛季继承 + 初始分兜底）
function wttBuildSnapshotScoreMap(entry) {
    const scores = {};
    for (const p of (entry && entry.data) || []) {
        if (p['姓名'] != null) scores[p['姓名']] = p['当前积分'] || 0;
    }
    wttWithDataContext(() => {
        if (wttSeasonsData && wttSeasonsData.length > 0 && entry && entry.season) {
            const season = wttSeasonsData.find(s => s.label === entry.season);
            if (season) {
                const idx = wttSeasonsData.indexOf(season);
                if (idx >= 0) {
                    const startScores = getSeasonStartScores(idx);
                    for (const [name, score] of Object.entries(startScores)) {
                        if (!(name in scores)) scores[name] = score;
                    }
                }
            }
        }
        const effInit = wttGetInitialScoresDataForEngine();
        if (effInit && effInit.initialScores) {
            for (const [name, score] of Object.entries(effInit.initialScores)) {
                if (!(name in scores)) scores[name] = score;
            }
        }
    });
    return scores;
}

// 代码 -> [球员名...]（仅包含能在 assoc.json 中匹配到的球员）
function wttBuildAssocPlayerMap() {
    const map = {};
    for (const name of wttGetAllPlayers()) {
        const a = wttGetPlayerAssoc(name);
        if (!a || !a.assoc) continue;
        const code = String(a.assoc).toUpperCase();
        if (!map[code]) map[code] = [];
        map[code].push(name);
    }
    return map;
}

// 由某时刻的完整积分映射计算各协会实力分，返回按分数降序的列表
// season 可选：历史快照传入其所属赛季；缺省时保持现状用当前赛季
// 历史快照（传 season）保持「按当时赛季活跃」的口径；当前口径的调用方
// （协会前五）跟随全页开关——开关关闭时含所有在册球员
function wttComputeAssocStrengthList(scoreMap, season) {
    const assocPlayers = wttBuildAssocPlayerMap();
    const countryMap = wttBuildAssocCountryMap();
    // 不计算该赛季无比赛数据的球员
    const historical = season !== undefined && season;
    const activeThisSeason = wttGetSeasonActivePlayers(historical ? season : wttGetCurrentSeason());
    const filterActive = (!historical && typeof wttIsActiveOnly === 'function' && !wttIsActiveOnly())
        ? () => true
        : (activeThisSeason && activeThisSeason.size > 0
            ? name => activeThisSeason.has(name)
            : () => true);
    const list = [];
    for (const [code, players] of Object.entries(assocPlayers)) {
        const scored = players
            .filter(filterActive)
            .map(name => ({ name, score: (scoreMap && scoreMap[name] != null) ? scoreMap[name] : 0 }))
            .sort((a, b) => b.score - a.score);
        const top5 = scored.slice(0, 5);
        const score = wttAssocStrengthFromScores(scored);
        list.push({ assoc: code, country: countryMap[code] || code, score, top5, count: scored.length });
    }
    list.sort((a, b) => b.score - a.score);
    return list;
}

// 旗帜图例
function wttRenderAssocFlagLegend(containerId, items) {
    const el = document.getElementById(containerId);
    if (!el) return;
    if (!items || !items.length) { el.innerHTML = ''; return; }
    el.innerHTML = items.map(it => {
        const cls = wttAssocFlagClass(it.assoc);
        const flag = cls ? `<span class="player-flag ${cls}"></span>` : '';
        return `<span class="flag-legend-item" title="${escapeHtml(it.assoc)}">${flag}<span>${escapeHtml(it.country || it.assoc)}</span></span>`;
    }).join('');
}

// ============ 初始化 ============

function initWttDataVizExtra() {
    if (!document.getElementById('wttRecordBarChart')) return;
    if (!wttRankingTimeline || wttRankingTimeline.length === 0) return;

    const players = wttGetAllPlayers();
    if (!players.length) return;

    wttDataVizExtraState.recordTopN = parseInt(document.getElementById('wttRecordTopN')?.value) || 10;
    wttDataVizExtraState.recordSort = document.getElementById('wttRecordSortSelect')?.value || 'total';
    wttDataVizExtraState.efficiencyTopN = parseInt(document.getElementById('wttEfficiencyTopN')?.value) || 15;
    wttDataVizExtraState.heatmapTopN = parseInt(document.getElementById('wttHeatmapTopN')?.value) || 8;
    wttDataVizExtraState.heatmapMode = document.getElementById('wttHeatmapModeSelect')?.value === 'rate' ? 'rate' : 'wins';
    wttDataVizExtraState.netTopN = wttClampInt(document.getElementById('wttNetTopN')?.value, 8, 200);
    wttDataVizExtraState.distBins = parseInt(document.getElementById('wttDistBinCount')?.value) || 10;
    wttDataVizExtraState.assocTrendCount = parseInt(document.getElementById('wttAssocTrendCount')?.value) || 20;
    wttDataVizExtraState.assocTrendStart = document.getElementById('wttAssocTrendStart')?.value || '';
    wttDataVizExtraState.assocTrendEnd = document.getElementById('wttAssocTrendEnd')?.value || '';
    wttDataVizExtraState.assocTop5TopN = parseInt(document.getElementById('wttAssocTop5TopN')?.value) || 8;
    wttRenderRecordBar(wttDataVizExtraState.recordTopN);
    wttRenderEfficiencyScatter(wttDataVizExtraState.efficiencyTopN);
    wttRenderH2hHeatmap(wttDataVizExtraState.heatmapTopN);
    wttRenderInteractionNetwork(wttDataVizExtraState.netTopN);
    wttRenderMatchFrequency(wttDataVizExtraState.freqBucket, wttDataVizExtraState.freqCount);
    wttRenderScoreDistribution(wttDataVizExtraState.distBins);
    wttRenderAssocCheckboxes();
    wttRenderAssocTrend(wttGetSelectedAssocs(), wttDataVizExtraState.assocTrendCount, wttDataVizExtraState.assocTrendStart, wttDataVizExtraState.assocTrendEnd);
    wttRenderAssocTop5(wttDataVizExtraState.assocTop5TopN);

    document.getElementById('wttRecordTopN')?.addEventListener('change', () => {
        const v = wttClampInt(document.getElementById('wttRecordTopN').value, 1, 50);
        document.getElementById('wttRecordTopN').value = v;
        wttDataVizExtraState.recordTopN = v;
        if (typeof vizResetLegend === 'function') vizResetLegend('wttRecordBar');
        wttRenderRecordBar(v);
    });
    document.getElementById('wttRecordSortSelect')?.addEventListener('change', e => {
        wttDataVizExtraState.recordSort = e.target.value === 'wins' || e.target.value === 'rate' ? e.target.value : 'total';
        if (typeof vizResetLegend === 'function') vizResetLegend('wttRecordBar');
        wttRenderRecordBar(wttDataVizExtraState.recordTopN);
    });
    document.addEventListener('wflsthemechange', () => {
        if (wttRecordBarChart) wttRenderRecordBar(wttDataVizExtraState.recordTopN);
    });
    document.getElementById('wttEfficiencyTopN')?.addEventListener('change', () => {
        const v = wttClampInt(document.getElementById('wttEfficiencyTopN').value, 1, 100);
        document.getElementById('wttEfficiencyTopN').value = v;
        wttDataVizExtraState.efficiencyTopN = v;
        wttRenderEfficiencyScatter(v);
    });
    document.getElementById('wttHeatmapModeSelect')?.addEventListener('change', e => {
        wttDataVizExtraState.heatmapMode = e.target.value === 'rate' ? 'rate' : 'wins';
        wttRenderH2hHeatmap(wttDataVizExtraState.heatmapTopN);
    });
    document.getElementById('wttHeatmapTopN')?.addEventListener('change', () => {
        const v = wttClampInt(document.getElementById('wttHeatmapTopN').value, 2, 20);
        document.getElementById('wttHeatmapTopN').value = v;
        wttDataVizExtraState.heatmapTopN = v;
        wttRenderH2hHeatmap(v);
    });
    document.getElementById('wttNetTopN')?.addEventListener('change', () => {
        const v = wttClampInt(document.getElementById('wttNetTopN').value, 8, 200);
        document.getElementById('wttNetTopN').value = v;
        wttDataVizExtraState.netTopN = v;
        wttRenderInteractionNetwork(v);
    });
    document.getElementById('wttFreqBucketSelect')?.addEventListener('change', e => {
        wttDataVizExtraState.freqBucket = e.target.value;
        wttRenderMatchFrequency(e.target.value, wttDataVizExtraState.freqCount);
    });
    document.getElementById('wttFreqDataCount')?.addEventListener('change', () => {
        const v = wttClampInt(document.getElementById('wttFreqDataCount').value, 2, 200);
        document.getElementById('wttFreqDataCount').value = v;
        wttDataVizExtraState.freqCount = v;
        wttRenderMatchFrequency(wttDataVizExtraState.freqBucket, v);
    });
    document.getElementById('wttDistBinCount')?.addEventListener('change', () => {
        const v = wttClampInt(document.getElementById('wttDistBinCount').value, 4, 100);
        document.getElementById('wttDistBinCount').value = v;
        wttDataVizExtraState.distBins = v;
        wttRenderScoreDistribution(v);
    });
    document.getElementById('wttApplyAssocTrend')?.addEventListener('click', () => {
        const sel = wttGetSelectedAssocs();
        if (!sel.length) { alert(i18n[currentLang].wtt_alert_select_assoc); return; }
        if (sel.length > 8) { alert(i18n[currentLang].wtt_alert_max_assoc); return; }
        const dc = parseInt(document.getElementById('wttAssocTrendCount')?.value) || 20;
        wttDataVizExtraState.assocTrendCount = dc;
        wttRenderAssocTrend(sel, dc, wttDataVizExtraState.assocTrendStart, wttDataVizExtraState.assocTrendEnd);
    });
    document.getElementById('wttAssocTrendCount')?.addEventListener('change', () => {
        const sel = wttGetSelectedAssocs();
        const dc = parseInt(document.getElementById('wttAssocTrendCount')?.value) || 20;
        wttDataVizExtraState.assocTrendCount = dc;
        if (sel.length) wttRenderAssocTrend(sel, dc, wttDataVizExtraState.assocTrendStart, wttDataVizExtraState.assocTrendEnd);
    });
    const syncTrendRangeMode = () => {
        const cnt = document.getElementById('wttAssocTrendCount');
        if (cnt) cnt.disabled = !!(wttDataVizExtraState.assocTrendStart || wttDataVizExtraState.assocTrendEnd);
    };
    const trFirst = wttRankingTimeline[0]?.time || '', trLast = wttRankingTimeline[wttRankingTimeline.length - 1]?.time || '';
    ['wttAssocTrendStart', 'wttAssocTrendEnd'].forEach(id => {
        const el = document.getElementById(id);
        if (el && trFirst) { el.min = trFirst; el.max = trLast; }
        el?.addEventListener('change', () => {
            wttDataVizExtraState.assocTrendStart = document.getElementById('wttAssocTrendStart')?.value || '';
            wttDataVizExtraState.assocTrendEnd = document.getElementById('wttAssocTrendEnd')?.value || '';
            syncTrendRangeMode();
            const sel = wttGetSelectedAssocs();
            if (sel.length) wttRenderAssocTrend(sel, wttDataVizExtraState.assocTrendCount, wttDataVizExtraState.assocTrendStart, wttDataVizExtraState.assocTrendEnd);
        });
    });
    syncTrendRangeMode();
    document.getElementById('wttAssocTop5TopN')?.addEventListener('change', () => {
        const v = wttClampInt(document.getElementById('wttAssocTop5TopN').value, 1, 66);
        document.getElementById('wttAssocTop5TopN').value = v;
        wttDataVizExtraState.assocTop5TopN = v;
        wttRenderAssocTop5(v);
    });

    // 「仅显示当前活跃球员」全局开关：切换后所有以球员池为输入的图全部重渲。
    // 排名竞速 / 协会积分趋势是历史视角，口径按各帧自己的赛季，不在重渲之列
    document.getElementById('wttActiveOnlyToggle')?.addEventListener('change', e => {
        wttDataVizExtraState.activeOnly = !!e.target.checked;
        if (typeof wttRerenderAllForActiveToggle === 'function') wttRerenderAllForActiveToggle();
    });

    wttInitBarRace();
    if (typeof initWttShareRace === 'function') initWttShareRace();
}

// 开关切换后的整页重渲（extra 板块 + 主板块），由 initWttDataVizExtra 的开关监听调用
function wttRerenderAllForActiveToggle() {
    if (typeof wttRerenderDataVizMainForActiveToggle === 'function') wttRerenderDataVizMainForActiveToggle();
    wttReapplyDataVizExtra();
}

function wttClampInt(v, min, max) {
    let n = parseInt(v);
    if (isNaN(n)) n = min;
    if (n < min) n = min;
    if (n > max) n = max;
    return n;
}

// ============ Bar Chart Race（排名动态竞速 Top 20） ============

const WTT_RACE_TOP_N = 20;
// 协会配色：黄金角色相步进 + 中低饱和度，保证相邻协会色差大且不刺眼
const WTT_RACE_HUE_STEP = 137.508;  // 黄金角（度）
const WTT_RACE_SATURATION = 50;     // 饱和度 %（中低，避免过高）
const WTT_RACE_LIGHTNESS = 55;      // 亮度 %
const WTT_RACE_UNKNOWN_COLOR = '#94a3b8';
const WTT_RACE_FRAME_MS = 700;
// 横轴刻度：候选步长阶梯，全部是 50 的倍数 —— 于是轴的两端（轨道 0% 与 100% 位置）
// 以及中间每一格都落在 50 分的整数倍上；跨度变宽时自动升到更粗的步长，避免刻度挤成一团
const WTT_RACE_STEP_LADDER = [50, 100, 150, 200, 250, 300, 400, 500];
const WTT_RACE_MIN_BAR_PCT = 2;     // 条长保底（%）：分数正好等于轴左端时宽度不会归零
const WTT_RACE_MIN_TICK_PX = 36;    // 单个刻度至少要占的像素宽，用来按屏幕宽度定刻度数量上限
const WTT_RACE_MIN_TICKS = 3;
const WTT_RACE_MAX_TICKS = 12;

let wttBarRace = {
    initialized: false,
    playing: false,
    rafId: null,
    frameIndex: 0,
    playClock: 0,          // 当前帧段内累计时长（ms，已含速度倍率）；达到 FRAME_MS 即段完成
    speed: 1,
    enterMs: 400,          // 入场滑入时长（随速度档缩放）
    fadeInMs: 200,         // 入场淡入时长
    fadeOutMs: 350,        // 离场淡出时长
    exitMs: 550,           // 离场下滑时长
    tauMs: 224,            // 指数平滑时间常数 τ（随速度档缩放，帧率无关）
    cache: new Map(),
    assocColors: {},
    rowMap: new Map(),
    rowHeight: 32,
    trackPx: 0,            // 条形轨道的实测像素宽（决定刻度数量上限），init/resize 时刷新
    axisMin: null,         // 显示中的轴域（连续量，朝 50 倍数目标域缓动；静止时精确落在倍数上）
    axisMax: null,
    axisMoving: false,     // 轴域是否仍在缓动（决定动画循环要不要续帧）
    lastTs: null,
    axisTicks: null,       // 复用的坐标轴刻度 span，数量随轴域步长变化，避免每帧重建 innerHTML
    activeCount: -1        // 上次渲染的活跃行数，避免每帧写容器高度
};

function wttRaceClampNum(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }

// 按当前速度档推导进出场时长与平滑时间常数，保证各速度档下过渡节奏一致
function wttRaceComputeDurations() {
    const seg = WTT_RACE_FRAME_MS / Math.max(0.01, wttBarRace.speed);
    wttBarRace.enterMs = wttRaceClampNum(seg * 0.7, 180, 600);
    wttBarRace.fadeInMs = wttRaceClampNum(seg * 0.4, 120, 320);
    wttBarRace.fadeOutMs = wttRaceClampNum(seg * 0.6, 160, 480);
    wttBarRace.exitMs = wttRaceClampNum(seg * 0.85, 240, 700);
    wttBarRace.tauMs = wttRaceClampNum(seg * 0.32, 80, 320);
}

// HSL -> 十六进制颜色（h: 0-360, s/l: 0-100）
function wttHslToHex(h, s, l) {
    h = ((h % 360) + 360) % 360;
    s = Math.max(0, Math.min(100, s)) / 100;
    l = Math.max(0, Math.min(100, l)) / 100;
    const c = (1 - Math.abs(2 * l - 1)) * s;
    const x = c * (1 - Math.abs((h / 60) % 2 - 1));
    const m = l - c / 2;
    let r = 0, g = 0, b = 0;
    if (h < 60) { r = c; g = x; b = 0; }
    else if (h < 120) { r = x; g = c; b = 0; }
    else if (h < 180) { r = 0; g = c; b = x; }
    else if (h < 240) { r = 0; g = x; b = c; }
    else if (h < 300) { r = x; g = 0; b = c; }
    else { r = c; g = 0; b = x; }
    const toHex = v => Math.round((v + m) * 255).toString(16).padStart(2, '0');
    return '#' + toHex(r) + toHex(g) + toHex(b);
}

// 收集全部协会代码并分配稳定颜色（按协会分层设色）
// 按黄金角色相分配，相邻协会色相相差约 137.5°，饱和度/亮度统一控制
function wttBuildBarRaceAssocColors() {
    const codes = new Set();
    for (const name of wttGetAllPlayers()) {
        const a = wttGetPlayerAssoc(name);
        if (a && a.assoc) codes.add(String(a.assoc).toUpperCase());
    }
    const colors = {};
    Array.from(codes).sort().forEach((code, i) => {
        colors[code] = wttHslToHex(i * WTT_RACE_HUE_STEP, WTT_RACE_SATURATION, WTT_RACE_LIGHTNESS);
    });
    return colors;
}

// 懒缓存：按需计算某一帧的 Top 20 数据（含积分、协会、旗帜）
// 该帧所属赛季无比赛数据的球员自动隐去，有比赛数据的赛季正常显示
// byName 保存未截断前的全部分数，供新晋行从「榜外分数」平滑生长
// （历史回放不接全页「仅活跃」开关：帧内口径始终按该帧自己的赛季算，
//   否则回放老赛季时会把当时活跃、如今退役的球员错误隐去）
function wttGetBarRaceFrame(frameIndex) {
    if (wttBarRace.cache.has(frameIndex)) return wttBarRace.cache.get(frameIndex);
    const entry = wttRankingTimeline[frameIndex];
    if (!entry) return null;
    const season = wttGetSeasonByLabel(entry.season);
    const seasonActive = wttGetSeasonActivePlayers(season);
    const filterActive = seasonActive && seasonActive.size > 0
        ? name => seasonActive.has(name)
        : () => true;
    const scoreMap = wttBuildSnapshotScoreMap(entry);
    const sorted = Object.keys(scoreMap)
        .filter(filterActive)
        .map(name => {
            const a = wttGetPlayerAssoc(name);
            const code = a && a.assoc ? String(a.assoc).toUpperCase() : '';
            return {
                name,
                score: Number(scoreMap[name]) || 0,
                assoc: code,
                country: (a && a.country) ? a.country : code,
                flagClass: code ? wttAssocFlagClass(code) : ''
            };
        })
        .sort((a, b) => b.score - a.score);
    const byName = new Map();
    for (const it of sorted) byName.set(it.name, it.score);
    const frame = { label: entry.label || '', items: sorted.slice(0, WTT_RACE_TOP_N), byName };
    wttBarRace.cache.set(frameIndex, frame);
    return frame;
}

function wttCreateBarRaceRow(item) {
    const row = document.createElement('div');
    row.className = 'bar-race-row';
    row.setAttribute('data-name', item.name);
    row.innerHTML =
        '<span class="bar-race-rank"></span>' +
        '<span class="bar-race-name" title="' + escapeHtml(item.name) + '">' +
            (item.flagClass ? '<span class="player-flag ' + item.flagClass + '"></span>' : '') +
            '<span class="bar-race-name-text">' + escapeHtml(item.name) + '</span>' +
        '</span>' +
        '<span class="bar-race-track">' +
            '<span class="bar-race-fill"></span>' +
            '<span class="bar-race-value"></span>' +
        '</span>';
    row.style.opacity = '0';
    row.style.zIndex = '2';
    return row;
}

// 行颜色仅在映射变化时写入（初始化或主题/语言重载后刷新一次）
function wttApplyBarRaceRowColor(st) {
    const color = wttBarRace.assocColors[st.colorKey] || WTT_RACE_UNKNOWN_COLOR;
    if (color === st.lastColor) return;
    st.lastColor = color;
    st.fillEl.style.background = color;
    st.valueEl.style.color = color;
}

// 更新行内容（脏检查：仅写发生变化的 DOM 属性，元素引用已在创建时缓存）
// 条长按当前横轴域做线性映射：轴左端即 0%，条长与分数真实对应，不再随榜单自动拉伸
function wttUpdateBarRaceRow(st, rank, axis) {
    if (st.lastRank !== rank) {
        st.lastRank = rank;
        st.rankEl.textContent = rank + 1;
        st.rankEl.classList.toggle('top1', rank === 0);
        st.rankEl.classList.toggle('top2', rank === 1);
        st.rankEl.classList.toggle('top3', rank === 2);
    }
    // 写法同时兜住 NaN：!(NaN > k) 为真，会落回保底宽度
    let pct = (st.score - axis.min) / (axis.max - axis.min) * 100;
    if (!(pct > WTT_RACE_MIN_BAR_PCT)) pct = WTT_RACE_MIN_BAR_PCT;
    else if (pct > 100) pct = 100;
    if (!(Math.abs(pct - st.lastPct) < 0.03)) {
        st.lastPct = pct;
        const s = pct.toFixed(2) + '%';
        st.fillEl.style.width = s;
        st.valueEl.style.left = s;
    }
    const txt = st.score.toFixed(1);
    if (txt !== st.lastTxt) {
        st.lastTxt = txt;
        st.valueEl.textContent = txt;
    }
}

// 读取 CSS 变量中的行高（含行间距）
function wttReadBarRaceRowHeight() {
    const container = document.getElementById('wttBarRaceContainer');
    if (!container) return;
    const v = getComputedStyle(container).getPropertyValue('--bar-race-row-h');
    const n = parseFloat(v);
    if (n > 0) wttBarRace.rowHeight = n;
}

// 读取条形轨道的实测像素宽：窄屏刻度更密会挤在一起，用它算出刻度数量上限
function wttReadBarRaceTrackWidth() {
    const container = document.getElementById('wttBarRaceContainer');
    if (!container) return;
    const track = container.querySelector('.bar-race-track');
    if (!track) return;
    const w = track.getBoundingClientRect().width;
    if (w > 0) wttBarRace.trackPx = w;
}

// 刻度数量上限 = 轨道能容纳的刻度数，钳在 [MIN_TICKS, MAX_TICKS]
function wttRaceMaxTicks() {
    const px = wttBarRace.trackPx > 0 ? wttBarRace.trackPx : 600;
    return wttRaceClampNum(Math.floor(px / WTT_RACE_MIN_TICK_PX) + 1, WTT_RACE_MIN_TICKS, WTT_RACE_MAX_TICKS);
}

// 按当前画面第 1 名 / 末名的分数域求横轴：两端与中间每格都落在 50 分的整数倍上
// 从阶梯里挑第一个刻度数不超上限的步长；都超了就用最粗的那个（刻度最少）
function wttComputeBarRaceAxis(minScore, maxScore) {
    const maxTicks = wttRaceMaxTicks();
    let fallback = null;
    for (let i = 0; i < WTT_RACE_STEP_LADDER.length; i++) {
        const step = WTT_RACE_STEP_LADDER[i];
        const lo = Math.floor(minScore / step) * step;
        const hi = Math.ceil((maxScore - 1e-6) / step) * step;
        if (hi <= lo) continue;                 // 分数跨度不足一格，跳过
        const axis = { min: lo, max: hi, step, count: Math.round((hi - lo) / step) + 1 };
        fallback = axis;                         // 循环跑完时保留的是最粗步长
        if (axis.count <= maxTicks) return axis;
    }
    if (fallback) return fallback;
    // 所有行分数相同：造一个 50 分宽的最小合法轴域，保证两端仍是 50 的倍数
    const lo = Math.floor(minScore / 50) * 50;
    return { min: lo, max: lo + 50, step: 50, count: 2 };
}

// 刻度 span 池：数量随轴域步长增减，之后仅更新文本与位置
// 显示中的轴域是连续量，朝「50 倍数目标域」缓动，而不是每帧直接吸附：
// 直接吸附会让轴域每跨过一个 50 边界就整张图瞬间缩放一次（条宽随之跳变），观感是一跳一跳。
// 收敛后轴域精确落在 50 的整数倍上，刻度首尾也精确压在 0% / 100%。
// smooth 与分数用的是同一个帧率无关系数，各速度档的节奏自动保持一致。
function wttEaseBarRaceAxis(target, animate, smooth) {
    const B = wttBarRace;
    if (B.axisMin == null || B.axisMax == null || !animate) {
        B.axisMin = target.min;
        B.axisMax = target.max;
        B.axisMoving = false;
        return { min: B.axisMin, max: B.axisMax, step: target.step, count: target.count };
    }
    B.axisMin += (target.min - B.axisMin) * smooth;
    B.axisMax += (target.max - B.axisMax) * smooth;
    // 半个点以内直接吸附，保证一定收敛、不留下永远微动的长尾
    if (Math.abs(target.min - B.axisMin) < 0.5) B.axisMin = target.min;
    if (Math.abs(target.max - B.axisMax) < 0.5) B.axisMax = target.max;
    B.axisMoving = Math.abs(target.min - B.axisMin) > 0.001 || Math.abs(target.max - B.axisMax) > 0.001;
    return { min: B.axisMin, max: B.axisMax, step: target.step, count: target.count };
}

function wttEnsureBarRaceTicks(axisEl, count) {
    let t = wttBarRace.axisTicks;
    if (!t || t.axisEl !== axisEl || !t.spans[0] || !t.spans[0].isConnected) {
        axisEl.textContent = '';
        t = { axisEl, spans: [] };
        wttBarRace.axisTicks = t;
    }
    while (t.spans.length > count) t.spans.pop().remove();
    while (t.spans.length < count) {
        const s = document.createElement('span');
        s.className = 'bar-race-tick';
        s._left = null;
        s._txt = null;
        // 新增刻度从左邻位置起步，再滑到自己的槽位，避免凭空弹出
        s._pos = t.spans.length > 0 ? t.spans[t.spans.length - 1]._pos : 0;
        t.spans.push(s);
        axisEl.appendChild(s);
    }
    return t;
}

// 渲染横坐标轴刻度
// 刻度值恒为 step（50 的倍数）的整数倍：base 取显示轴域左端最近的 step 倍数，
//   静止时 axis.min 正好等于 base，首刻度精确落在 0%、末刻度精确落在 100%。
// 刻度位置由显示轴域换算，并各自缓动到目标槽位 —— 刻度数量/步长变化时是滑过去而不是瞬间重排。
function wttRenderBarRaceAxis(axisEl, axis, animate, smooth) {
    if (!axisEl) return;
    const n = axis.count;
    const t = wttEnsureBarRaceTicks(axisEl, n);
    const span = axis.max - axis.min;
    const base = Math.round(axis.min / axis.step) * axis.step;
    let moving = false;
    for (let i = 0; i < n; i++) {
        const s = t.spans[i];
        const target = span > 0 ? (base + i * axis.step - axis.min) / span * 100 : 0;
        if (!animate) {
            s._pos = target;
        } else {
            s._pos += (target - s._pos) * smooth;
            if (Math.abs(target - s._pos) < 0.01) s._pos = target;   // 收敛后吸附，避免长尾微动
            else moving = true;
        }
        const left = s._pos.toFixed(2) + '%';
        if (left !== s._left) { s._left = left; s.style.left = left; }
        const txt = String(base + i * axis.step);
        if (txt !== s._txt) { s._txt = txt; s.textContent = txt; }
    }
    // 刻度位置的收敛阈值比轴域更紧，轴停了但刻度还在滑时也要续帧，否则会冻结在半路
    if (moving) wttBarRace.axisMoving = true;
}

// 根据当前显示分数排序并定位所有行（仅写发生变化的样式，无 CSS 过渡）
// 升入行从榜单底端之外上滑入场；离场行从原位向下滑过底端后移除（层级压低避免与活跃行交叠突兀）
// animate=false 时轴域与刻度直接就位（初始化 / 语言切换 / 窗口缩放），不做缓动
function wttRenderBarRacePositions(animate, smooth) {
    const container = document.getElementById('wttBarRaceContainer');
    if (!container) return;

    const rowH = wttBarRace.rowHeight || 32;
    const all = Array.from(wttBarRace.rowMap.values());
    const active = all.filter(st => !st.leaving);
    active.sort((a, b) => b.score - a.score);

    if (active.length !== wttBarRace.activeCount) {
        wttBarRace.activeCount = active.length;
        container.style.height = (active.length * rowH) + 'px';
    }

    const minScore = active.length ? active[active.length - 1].score : 0;
    const maxScore = active.length ? active[0].score : 0;
    // 行首次建好后才量得到轨道宽度，用它定刻度数量上限（只量一次，之后靠 resize 刷新）
    if (!wttBarRace.trackPx) wttReadBarRaceTrackWidth();
    // 吸附值只是目标，实际渲染用缓动中的轴域，避免每跨一个 50 边界就整图瞬间缩放
    const axis = active.length
        ? wttEaseBarRaceAxis(wttComputeBarRaceAxis(minScore, maxScore), animate, smooth)
        : null;
    const axisEl = document.getElementById('wttRaceScaleLabel');
    if (axisEl) {
        if (axis) wttRenderBarRaceAxis(axisEl, axis, animate, smooth);
        else if (wttBarRace.axisTicks) { axisEl.textContent = ''; wttBarRace.axisTicks = null; }
    }

    const exitBaseY = (active.length + 1) * rowH;
    for (const st of all) {
        if (!st.leaving) continue;
        const startY = st.exitStartY != null ? st.exitStartY : (st.lastY != null ? st.lastY : exitBaseY);
        const targetY = Math.max(startY, exitBaseY);
        const t = st.exitProgress * st.exitProgress; // ease-in，模拟下坠加速
        const y = startY + (targetY - startY) * t;
        st.lastY = y;
        if (st.lastWriteY == null || !(Math.abs(y - st.lastWriteY) < 0.02)) {
            st.lastWriteY = y;
            st.row.style.transform = 'translate3d(0,' + y.toFixed(2) + 'px,0)';
        }
        if (Math.abs(st.opacity - st.lastWriteOpacity) > 0.004) {
            st.lastWriteOpacity = st.opacity;
            st.row.style.opacity = st.opacity.toFixed(3);
        }
    }

    let rankIndex = 0;
    for (const st of active) {
        const y = (rankIndex + (st.enterOffset || 0)) * rowH;
        st.lastY = y;
        if (st.lastWriteY == null || !(Math.abs(y - st.lastWriteY) < 0.02)) {
            st.lastWriteY = y;
            st.row.style.transform = 'translate3d(0,' + y.toFixed(2) + 'px,0)';
        }
        if (Math.abs(st.opacity - st.lastWriteOpacity) > 0.004) {
            st.lastWriteOpacity = st.opacity;
            st.row.style.opacity = st.opacity.toFixed(3);
        }
        wttApplyBarRaceRowColor(st);
        wttUpdateBarRaceRow(st, rankIndex, axis);
        rankIndex++;
    }
}

// 移除已经滑出榜单底端的离场行
function wttBarRaceRemoveLeftovers() {
    for (const [name, st] of Array.from(wttBarRace.rowMap)) {
        if (st.leaving && st.exitProgress >= 1 && st.opacity <= 0.01) {
            st.row.remove();
            wttBarRace.rowMap.delete(name);
        }
    }
}

// 将榜单成员同步到目标帧：
// 新晋行创建/复活并从底端滑入（起点分数取上一帧的榜外分数，使条长随之生长）；
// 掉榜行标记离场；已有行的本段起点固定为其当前显示分数，被打断也不跳变
function wttApplyBarRaceMembership(frameIndex, animate, prevIndex) {
    const container = document.getElementById('wttBarRaceContainer');
    if (!container) return false;

    wttReadBarRaceRowHeight();
    const frame = wttGetBarRaceFrame(frameIndex);
    if (!frame) return false;
    const prevFrame = (animate && prevIndex != null && prevIndex !== frameIndex)
        ? wttGetBarRaceFrame(prevIndex) : null;

    wttBarRace.frameIndex = frameIndex;
    wttDataVizExtraState.raceFrameIndex = frameIndex;
    const slider = document.getElementById('wttRaceSlider');
    if (slider) { slider.value = frameIndex; setRangeFill(slider); }
    const dateLabel = document.getElementById('wttRaceDateLabel');
    if (dateLabel) dateLabel.textContent = frame.label;
    if (typeof wttRaceToggleEmptyHint === 'function') wttRaceToggleEmptyHint(frame.items.length === 0);
    // 手动拖滑块 / 外部整帧切换时把占比图叫醒；播放中它自己跟着 RAF 跑，不必每帧重复唤醒
    if (!wttBarRace.playing && typeof wttShareRaceKick === 'function') wttShareRaceKick();

    const rowCount = frame.items.length;
    const rowH = wttBarRace.rowHeight || 32;
    const activeNames = new Set();
    let itemIndex = 0;
    for (const item of frame.items) {
        activeNames.add(item.name);
        let st = wttBarRace.rowMap.get(item.name);
        const wasLeaving = st ? st.leaving : false;
        const isNew = !st;
        if (isNew) {
            const row = wttCreateBarRaceRow(item);
            container.appendChild(row);
            st = {
                name: item.name,
                row,
                rankEl: row.querySelector('.bar-race-rank'),
                fillEl: row.querySelector('.bar-race-fill'),
                valueEl: row.querySelector('.bar-race-value'),
                colorKey: item.assoc,
                lastRank: -1,
                lastPct: -99,
                lastTxt: '',
                lastColor: '',
                startScore: item.score,
                endScore: item.score,
                score: item.score,
                opacity: 0,
                lastWriteOpacity: -1,
                leaving: false,
                // 从榜单底端之外升入：初始偏移 = 底边到目标槽位的行距（固定时长滑入）
                enterOffset: animate ? Math.max(1, rowCount - itemIndex) : 0,
                enterTotal: 0,
                exitProgress: 0,
                exitStartY: null,
                lastY: null,
                lastWriteY: null
            };
            st.enterTotal = st.enterOffset;
            wttApplyBarRaceRowColor(st);
            wttBarRace.rowMap.set(item.name, st);
        } else if (wasLeaving) {
            // 离场途中被重新激活：从当前位置平滑归位，避免瞬移
            st.leaving = false;
            st.exitProgress = 0;
            st.exitStartY = null;
            if (animate && st.lastY != null) {
                st.enterOffset = Math.max(0, st.lastY / rowH - itemIndex);
            } else {
                st.enterOffset = 0;
            }
            st.enterTotal = st.enterOffset;
            st.row.style.zIndex = '2';
        }
        st.endScore = item.score;
        if (isNew) {
            st.startScore = (prevFrame && prevFrame.byName.has(item.name))
                ? prevFrame.byName.get(item.name)
                : item.score;
            st.score = st.startScore;
        } else {
            // 起点 = 当前显示分数：无论在何处打断都无缝衔接
            st.startScore = st.score;
        }
        itemIndex++;
    }

    for (const [name, st] of wttBarRace.rowMap) {
        if (!activeNames.has(name) && !st.leaving) {
            st.leaving = true;
            st.exitProgress = 0;
            st.exitStartY = st.lastY;   // 从当前所在位置开始下滑
            st.row.style.zIndex = '1';
        }
    }
    return true;
}

function wttBarRaceEnsureRaf() {
    if (wttBarRace.rafId == null) {
        wttBarRace.lastTs = null;
        wttBarRace.rafId = requestAnimationFrame(wttBarRaceTick);
    }
}

function wttBarRaceCancelRaf() {
    if (wttBarRace.rafId != null) {
        cancelAnimationFrame(wttBarRace.rafId);
        wttBarRace.rafId = null;
    }
    wttBarRace.lastTs = null;
}

// 设置目标帧（手动拖动滑块与外部调用入口）：
// 以当前画面为起点，在一段时长内匀速过渡到该帧
function wttSetBarRaceFrame(frameIndex, animate = true) {
    const B = wttBarRace;
    if (!wttRankingTimeline.length) return;

    if (!animate) {
        B.playing = false;
        if (wttApplyBarRaceMembership(frameIndex, false, frameIndex)) {
            B.playClock = WTT_RACE_FRAME_MS;   // 段完成态，画面静止在该帧
            const frame = wttGetBarRaceFrame(frameIndex);
            for (const st of B.rowMap.values()) {
                st.enterOffset = 0;
                st.enterTotal = 0;
                st.lastWriteOpacity = -1;      // 强制重写透明度
                if (st.leaving) {
                    st.exitProgress = 1;
                    st.opacity = 0;
                } else {
                    const target = frame.byName.has(st.name) ? frame.byName.get(st.name) : st.score;
                    st.startScore = target;
                    st.endScore = target;
                    st.score = target;
                    st.opacity = 1;
                }
            }
            wttRenderBarRacePositions(false);
            wttBarRaceRemoveLeftovers();
        }
        wttBarRaceCancelRaf();
        return;
    }

    const prevIndex = B.frameIndex;
    B.playing = false;
    B.playClock = 0;
    wttApplyBarRaceMembership(frameIndex, true, prevIndex);
    wttBarRaceSyncPlayButton();
    wttBarRaceEnsureRaf();
}

// 连续动画循环：playClock 按 dt×speed 推进，跨过整帧时切换目标并处理进出场；
// 行分数按时间常数 τ 指数趋近目标帧值（帧率无关的 ease-out，目标切换处速度连续、无折角）
function wttBarRaceTick(ts) {
    const B = wttBarRace;
    let busy = false;

    if (B.lastTs == null) B.lastTs = ts;
    const dt = Math.min(64, Math.max(0, ts - B.lastTs));
    B.lastTs = ts;

    // ---- 时间线时钟推进 ----
    if (B.playing || B.playClock < WTT_RACE_FRAME_MS) {
        B.playClock += dt * B.speed;
        let guard = 0;
        while (B.playClock >= WTT_RACE_FRAME_MS && guard++ < 6) {
            if (!B.playing) { B.playClock = WTT_RACE_FRAME_MS; break; } // 暂停后把当前段收尾
            if (B.frameIndex >= wttRankingTimeline.length - 1) {
                // 末帧收尾：自动停止播放（不回绕循环），分数指数收敛到实时积分后静止
                B.playing = false;
                B.playClock = WTT_RACE_FRAME_MS;
                wttBarRaceSyncPlayButton();
                break;
            }
            const prevIndex = B.frameIndex;
            B.frameIndex += 1;
            B.playClock -= WTT_RACE_FRAME_MS;
            wttApplyBarRaceMembership(B.frameIndex, true, prevIndex);
        }
        busy = true;
    }

    // 指数平滑系数：1 - e^(-dt/τ)，帧率无关；dt=0 时为 0（同帧双次 rAF 不空转）
    const smooth = B.tauMs > 0 ? 1 - Math.exp(-dt / B.tauMs) : 1;
    const fadeInStep = dt / B.fadeInMs;
    const fadeOutStep = dt / B.fadeOutMs;
    const exitStep = dt / B.exitMs;

    for (const st of B.rowMap.values()) {
        if (st.leaving) {
            st.exitProgress = Math.min(1, st.exitProgress + exitStep);
            st.opacity = Math.max(0, st.opacity - fadeOutStep);
            if (st.exitProgress < 1 || st.opacity > 0.01) busy = true;
            continue;
        }
        if (st.opacity < 1) {
            st.opacity = Math.min(1, st.opacity + fadeInStep);
            if (st.opacity < 1) busy = true;
        }
        if (st.enterOffset > 0) {
            // 固定时长滑入：无论从底端攀爬多少行，入场耗时一致
            const step = Math.max(1, st.enterTotal) * dt / B.enterMs;
            st.enterOffset = Math.max(0, st.enterOffset - step);
            busy = true;
        }
        // 指数趋近目标帧分数；收敛阈值内吸附，避免长尾微动导致 RAF 常驻
        const diff = st.endScore - st.score;
        if (Math.abs(diff) < 0.05) {
            if (st.score !== st.endScore) st.score = st.endScore;
        } else {
            st.score += diff * smooth;
            busy = true;
        }
    }

    wttRenderBarRacePositions(true, smooth);
    wttBarRaceRemoveLeftovers();
    // 分数收敛后轴域可能还在缓动，续帧直到轴也停稳，避免留下半截的轴
    if (wttBarRace.axisMoving) busy = true;

    if (busy || B.playing) {
        B.rafId = requestAnimationFrame(wttBarRaceTick);
    } else {
        B.rafId = null;
        B.lastTs = null;
    }
}

function wttBarRaceSyncPlayButton() {
    const btn = document.getElementById('wttRacePlayBtn');
    if (!btn) return;
    const key = wttBarRace.playing ? 'wtt_race_pause' : 'wtt_race_play';
    const icon = wttBarRace.playing ? 'fa-pause' : 'fa-play';
    btn.innerHTML = '<i class="fa-solid ' + icon + '"></i> <span data-i18n="' + key + '">' + escapeHtml(i18n[currentLang][key]) + '</span>';
}

function wttBarRaceStartPlay() {
    const B = wttBarRace;
    if (B.playing) return;
    B.playing = true;
    if (B.playClock >= WTT_RACE_FRAME_MS) {
        // 从静止开播：立即进入下一段（处于末尾则回绕到第 0 帧重新播放）
        const prevIndex = B.frameIndex;
        if (prevIndex >= wttRankingTimeline.length - 1) {
            B.frameIndex = 0;
            B.playClock = WTT_RACE_FRAME_MS;
            wttApplyBarRaceMembership(0, true, prevIndex);
        } else {
            B.frameIndex = prevIndex + 1;
            B.playClock = 0;
            wttApplyBarRaceMembership(B.frameIndex, true, prevIndex);
        }
    }
    wttBarRaceSyncPlayButton();
    wttBarRaceEnsureRaf();
    if (typeof wttShareRaceKick === 'function') wttShareRaceKick();
}

// 暂停不打断动画：当前段继续播完，画面自然停在整帧上
function wttBarRaceStopPlay() {
    if (!wttBarRace.playing) return;
    wttBarRace.playing = false;
    wttBarRaceSyncPlayButton();
}

function wttInitBarRace() {
    const container = document.getElementById('wttBarRaceContainer');
    const slider = document.getElementById('wttRaceSlider');
    const playBtn = document.getElementById('wttRacePlayBtn');
    const speedSelect = document.getElementById('wttRaceSpeedSelect');
    if (!container || !slider || !playBtn) return;
    if (!wttRankingTimeline || !wttRankingTimeline.length) return;

    wttBarRace.initialized = true;
    wttBarRace.assocColors = wttBuildBarRaceAssocColors();
    wttBarRace.speed = parseFloat(speedSelect && speedSelect.value) || 1;
    wttRaceComputeDurations();
    wttBarRace.frameIndex = (wttDataVizExtraState.raceFrameIndex > 0)
        ? Math.min(wttDataVizExtraState.raceFrameIndex, wttRankingTimeline.length - 1)
        : wttRankingTimeline.length - 1;
    slider.max = wttRankingTimeline.length - 1;
    slider.value = wttBarRace.frameIndex;

    slider.addEventListener('input', () => {
        wttBarRaceStopPlay();
        wttSetBarRaceFrame(wttClampInt(slider.value, 0, wttRankingTimeline.length - 1), true);
    });
    playBtn.addEventListener('click', () => {
        if (wttBarRace.playing) wttBarRaceStopPlay();
        else wttBarRaceStartPlay();
    });
    speedSelect?.addEventListener('change', () => {
        wttBarRace.speed = parseFloat(speedSelect.value) || 1;
        wttRaceComputeDurations();
    });

    // 响应窗口大小变化：行高由 CSS 变量控制、刻度数量受轨道宽度约束，变化后重新读取并重排
    let resizeTimer = null;
    window.addEventListener('resize', () => {
        wttBarRace.trackPx = 0;         // 立刻作废旧轨道宽，下一帧渲染就会重测，刻度密度不会用错档
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(() => {
            wttReadBarRaceRowHeight();
            wttRenderBarRacePositions(false);
        }, 150);
    });

    // 回到前台时重置时间戳，避免后台节流产生大步进跳变
    document.addEventListener('visibilitychange', () => {
        if (!document.hidden) wttBarRace.lastTs = null;
    });

    wttSetBarRaceFrame(wttBarRace.frameIndex, false);
}

// ============ 战绩统计条形图 ============

function wttRenderRecordBar(topN) {
    const canvas = document.getElementById('wttRecordBarChart');
    if (!canvas) return;
    if (wttRecordBarChart) { wttRecordBarChart.destroy(); wttRecordBarChart = null; }

    const isMobile = window.innerWidth <= 768;
    const theme = vizTheme();
    const allPlayers = wttApplyActiveFilter(wttGetAllPlayers());
    const stats = wttBuildRecordStats(allPlayers);
    const rateOf = n => stats[n].total > 0 ? stats[n].wins / stats[n].total * 100 : 0;

    const sortMode = (wttDataVizExtraState && wttDataVizExtraState.recordSort) || 'total';
    const sorted = allPlayers
        .filter(n => stats[n].total > 0)
        .sort((a, b) => {
            if (sortMode === 'wins') return stats[b].wins - stats[a].wins || stats[b].total - stats[a].total;
            if (sortMode === 'rate') return rateOf(b) - rateOf(a) || stats[b].total - stats[a].total;
            return stats[b].total - stats[a].total || stats[b].wins - stats[a].wins;
        })
        .slice(0, topN);

    const figure = canvas.classList.contains('viz-chart-figure') ? canvas : canvas.parentNode;
    if (!sorted.length) {
        // 开关打开但过滤后无人有数据：保留 canvas，显示占位而不是空图
        canvas.style.display = 'none';
        if (figure && !figure.querySelector('[data-wtt-record-empty]')) {
            const ph = document.createElement('div');
            ph.className = 'compare-placeholder';
            ph.setAttribute('data-wtt-record-empty', '1');
            ph.innerHTML = '<i class="fa-solid fa-user-slash"></i><p>' + escapeHtml(i18n[currentLang].wtt_no_data) + '</p>';
            figure.appendChild(ph);
        }
        const legendEl = document.getElementById('wttRecordBarLegend');
        if (legendEl) legendEl.innerHTML = '';
        return;
    }
    canvas.style.display = '';
    const oldPh = figure?.querySelector('[data-wtt-record-empty]');
    if (oldPh) oldPh.remove();

    const labels = sorted.map(n => shortenPlayerName(n));
    const wins = sorted.map(n => Math.round(stats[n].wins * 10) / 10);
    const losses = sorted.map(n => Math.round(stats[n].losses * 10) / 10);
    const totals = sorted.map(n => stats[n].total);
    const rates = sorted.map(n => Math.round(rateOf(n)));
    const matchesSuffix = (i18n[currentLang] || {}).chart_matches_suffix || ' 场';

    // 行多时把画布拉高，避免 30 名球员挤在 420px 里
    if (figure && figure.classList.contains('viz-chart-figure')) {
        figure.style.height = Math.max(isMobile ? 300 : 340, sorted.length * (isMobile ? 30 : 32) + 62) + 'px';
    }

    // 行名自己画：分类轴对中英文名字的测量偏窄，会把首字裁到画布外
    const labelSize = isMobile ? 10 : 11;
    const labelFont = `500 ${labelSize}px ${typeof vizChartFontFamily === 'function'
        ? vizChartFontFamily()
        : 'Poppins, "Noto Sans SC", sans-serif'}`;
    const measure = (txt) => (typeof vizTextWidth === 'function' ? vizTextWidth(txt, labelFont) : String(txt).length * labelSize);
    let labelPad = Math.ceil(labels.reduce((w, l) => Math.max(w, measure(l)), 0)) + 22;
    const wrapWidth = (figure && figure.clientWidth) || canvas.clientWidth || 0;
    if (wrapWidth) labelPad = Math.min(labelPad, Math.round(wrapWidth * 0.4));
    labelPad = Math.max(64, labelPad);

    const barColor = (color) => ctx => {
        const chart = ctx.chart;
        const band = chart.$vizRowBand;
        if (band != null && ctx.dataIndex !== band) return vizAlpha(color, 0.22);
        return vizBarGradient(chart, color);
    };

    try {
        wttRecordBarChart = new Chart(canvas, {
            type: 'bar',
            data: {
                labels,
                datasets: [
                    {
                        label: i18n[currentLang].wtt_win || i18n[currentLang].data_viz_win, data: wins,
                        backgroundColor: barColor(WTT_RECORD_WIN_COLOR),
                        hoverBackgroundColor: WTT_RECORD_WIN_COLOR,
                        stack: 'records', borderRadius: 5, borderSkipped: false,
                        barPercentage: 0.72, categoryPercentage: 0.84,
                        animation: { delay: ctx => (ctx.type === 'data' ? Math.min(360, ctx.dataIndex * 26) : 0) }
                    },
                    {
                        label: i18n[currentLang].wtt_loss, data: losses,
                        backgroundColor: barColor(WTT_RECORD_LOSS_COLOR),
                        hoverBackgroundColor: WTT_RECORD_LOSS_COLOR,
                        stack: 'records', borderRadius: 5, borderSkipped: false,
                        barPercentage: 0.72, categoryPercentage: 0.84,
                        animation: { delay: ctx => (ctx.type === 'data' ? Math.min(360, ctx.dataIndex * 26 + 60) : 0) }
                    }
                ]
            },
            options: {
                responsive: true, maintainAspectRatio: false,
                indexAxis: 'y',
                layout: { padding: { left: labelPad } },
                animation: { duration: 620, easing: 'easeOutQuart' },
                // axis:'y' 必需：index 模式默认按 x 取最近项，横向条形图会命中错误的行
                interaction: { intersect: false, mode: 'index', axis: 'y' },
                onHover: (event, elements, chart) => {
                    const idx = elements && elements.length ? elements[0].index : null;
                    if (chart.$vizRowBand === idx) return;
                    chart.$vizRowBand = idx;
                    chart.update('none');
                },
                plugins: {
                    legend: { display: false },
                    vizRowBand: true,
                    vizRowLabels: { labels, font: labelFont, color: theme.text },
                    vizRecordStats: { wins, losses, rates },
                    tooltip: { enabled: false, external: vizTooltipHandler }
                },
                scales: {
                    x: {
                        beginAtZero: true, stacked: true, grace: '22%',
                        grid: { color: theme.grid },
                        border: { display: false },
                        ticks: { color: theme.muted, font: { size: isMobile ? 10 : 11 }, callback: value => Number.isInteger(value) ? value : '' },
                        title: { display: !isMobile, text: i18n[currentLang].wtt_axis_matches || i18n[currentLang].wtt_axis_points, color: theme.muted, font: { size: 12 } }
                    },
                    y: {
                        stacked: true,
                        grid: { display: false },
                        border: { display: false },
                        ticks: { display: false }
                    }
                }
            }
        });

        wttRecordBarChart.$vizTip = tooltip => {
            const i = tooltip.dataPoints && tooltip.dataPoints[0] ? tooltip.dataPoints[0].dataIndex : -1;
            if (i < 0 || !sorted[i]) return null;
            const winLabel = i18n[currentLang].wtt_win || i18n[currentLang].data_viz_win;
            const lossLabel = i18n[currentLang].wtt_loss || i18n[currentLang].data_viz_loss;
            return {
                title: String(sorted[i]),
                note: `${i18n[currentLang].data_viz_total} ${totals[i]} · ${i18n[currentLang].data_viz_winrate} ${rates[i]}%`,
                rows: [
                    { color: WTT_RECORD_WIN_COLOR, name: winLabel, value: wins[i] + matchesSuffix },
                    { color: WTT_RECORD_LOSS_COLOR, name: lossLabel, value: losses[i] + matchesSuffix }
                ]
            };
        };

        canvas.onmouseleave = () => {
            if (!wttRecordBarChart) return;
            wttRecordBarChart.$vizRowBand = null;
            wttRecordBarChart.update('none');
        };

        if (typeof vizRenderLegend === 'function') {
            vizRenderLegend('wttRecordBarLegend', wttRecordBarChart, { key: 'wttRecordBar', colors: [WTT_RECORD_WIN_COLOR, WTT_RECORD_LOSS_COLOR] });
        }
    } catch (err) { console.error('WTT战绩条形图失败', err); }
}

// ============ 效率散点图 ============

function wttRenderEfficiencyScatter(topN) {
    const canvas = document.getElementById('wttEfficiencyScatterChart');
    if (!canvas) return;
    if (wttEfficiencyScatterChart) { wttEfficiencyScatterChart.destroy(); wttEfficiencyScatterChart = null; }
    const isMobile = window.innerWidth <= 768;
    const allPlayers = wttGetAllPlayers();
    const scoreMap = wttBuildCurrentScoreMap();
    const stats = wttBuildRecordStats(allPlayers);
    // 过滤口径跟随全页开关：打开 = 仅本赛季活跃（原硬性口径）；关闭 = 全部球员
    // （此前是固定只画本赛季活跃球员，开关给用户选择权；赛季数据缺失时两个口径都退回不过滤）
    const activeThisSeason = wttIsActiveOnly()
        ? wttGetSeasonActivePlayers(wttGetCurrentSeason())
        : null;
    const filterActiveThisSeason = activeThisSeason && activeThisSeason.size > 0
        ? name => activeThisSeason.has(name)
        : () => true;

    const data = allPlayers
        .filter(n => (stats[n] && stats[n].total > 0))
        // 本赛季没有任何比赛记录的球员不进效率图，否则老赛季球员会长期占满前 N
        .filter(filterActiveThisSeason)
        .sort((a, b) => (scoreMap[b] || 0) - (scoreMap[a] || 0))
        .slice(0, topN)
        .map(n => {
            const st = stats[n];
            const wr = st.total > 0 ? (st.wins / st.total) * 100 : 0;
            const r = Math.max(4, Math.min(26, 4 + (wr / 100) * 22));
            return { x: st.total, y: scoreMap[n] || 0, r, player: n, winRate: Math.round(wr * 10) / 10, form: Math.round(wttCalcFormScore(n) * 10) / 10 };
        });
    if (!data.length) return;

    try {
        wttEfficiencyScatterChart = new Chart(canvas, {
            type: 'bubble',
            data: {
                datasets: [{
                    label: i18n[currentLang].wtt_axis_players || i18n[currentLang].wtt_select_player, data,
                    backgroundColor: data.map(() => WTT_CHART_COLORS[0] + '50'),
                    borderColor: WTT_CHART_COLORS[0], borderWidth: isMobile ? 1 : 1.5,
                    hoverBackgroundColor: WTT_CHART_COLORS[0]
                }]
            },
            options: {
                responsive: true, maintainAspectRatio: false,
                plugins: {
                    legend: { display: false },
                    tooltip: {
                        backgroundColor: 'rgba(26,29,40,0.9)', titleFont: { size: isMobile ? 12 : 13 }, bodyFont: { size: isMobile ? 11 : 12 }, padding: isMobile ? 8 : 12, cornerRadius: 8,
                        callbacks: {
                            title: ctx => ctx[0]?.raw?.player || '',
                            label: ctx => {
                                const d = ctx.raw;
                                return [
                                    (i18n[currentLang].wtt_axis_matches || i18n[currentLang].wtt_axis_points) + ': ' + d.x,
                                    (i18n[currentLang].wtt_pts_norm || i18n[currentLang].wtt_axis_points) + ': ' + d.y,
                                    i18n[currentLang].wtt_winrate + ': ' + d.winRate + '%',
                                    i18n[currentLang].wtt_form + ': ' + d.form
                                ].join('  |  ');
                            }
                        }
                    }
                },
                scales: {
                    x: { type: 'logarithmic', title: { display: true, text: i18n[currentLang].wtt_axis_matches || i18n[currentLang].wtt_axis_points, font: { size: isMobile ? 11 : 12 } }, grid: { color: 'rgba(128,128,128,0.1)' }, ticks: { font: { size: isMobile ? 10 : 11 }, callback: value => Number.isInteger(value) ? value : '' } },
                    y: { title: { display: true, text: i18n[currentLang].wtt_pts_norm || i18n[currentLang].wtt_axis_points, font: { size: isMobile ? 11 : 12 } }, grid: { color: 'rgba(128,128,128,0.1)' }, ticks: { font: { size: isMobile ? 10 : 11 } } }
                }
            }
        });
    } catch (err) { console.error('WTT效率散点图失败', err); }
}

// ============ 交手热力矩阵 ============

function wttRenderH2hHeatmap(topN) {
    const container = document.getElementById('wttH2hHeatmapContainer');
    if (!container) return;
    // 「仅当前活跃」开关：矩阵行列都只留本赛季打过球的球员
    const allPlayers = wttApplyActiveFilter(wttGetAllPlayers());
    const scoreMap = wttBuildCurrentScoreMap();
    const sortedPlayers = [...allPlayers].sort((a, b) => (scoreMap[b] || 0) - (scoreMap[a] || 0)).slice(0, topN);
    if (sortedPlayers.length < 2) {
        container.innerHTML = '<div class="compare-placeholder"><p>' + i18n[currentLang].wtt_no_data + '</p></div>';
        return;
    }

    // 交手矩阵：wins[row][col] = row 球员胜 col 球员的场次（初始化为 0）
    const matrix = {};
    for (const n of sortedPlayers) matrix[n] = {};
    let maxWins = 0, anyMatch = false;
    if (wttScoreLogData) {
        for (const r of wttScoreLogData) {
            if (!isMatchRecord(r)) continue;
            const w = r['胜者'], l = r['负者'];
            if (!w || !l || !matrix[w] || !matrix[l]) continue;
            matrix[w][l] = (matrix[w][l] || 0) + 1;
            if (matrix[w][l] > maxWins) maxWins = matrix[w][l];
            anyMatch = true;
        }
    }
    if (!anyMatch) {
        container.innerHTML = '<div class="compare-placeholder"><i class="fa-solid fa-people-arrows"></i><p>' + i18n[currentLang].wtt_no_h2h + '</p></div>';
        return;
    }
    maxWins = maxWins || 1;
    const rateMode = wttDataVizExtraState.heatmapMode === 'rate';

    // 列头：正立缩短名，避免竖排导致错位
    const header = sortedPlayers.map(n => `<th class="h2h-col-label" title="${escapeHtml(n)}">${escapeHtml(shortenPlayerName(n))}</th>`).join('');
    let body = '';
    sortedPlayers.forEach(row => {
        body += `<tr><td class="h2h-row-label" title="${escapeHtml(row)}">${escapeHtml(shortenPlayerName(row))}</td>`;
        sortedPlayers.forEach(col => {
            if (row === col) {
                body += `<td class="h2h-cell h2h-diag" title="${escapeHtml(row)}"></td>`;
                return;
            }
            const wins = matrix[row][col] || 0;
            const losses = matrix[col][row] || 0;
            const meets = wins + losses;
            let bg, text, tip;
            if (rateMode) {
                // 胜率模式：以 50% 为分界的红蓝双色标度（蓝=占优，红=劣势）
                if (!meets) {
                    bg = 'rgba(128,128,128,0.06)';
                    text = '-';
                    tip = `${row} → ${col} | ${i18n[currentLang].wtt_total}: 0`;
                } else {
                    const rate = (wins / meets) * 100;
                    text = Math.round(rate) + '%';
                    if (rate >= 50) {
                        bg = `rgba(77,163,255,${(0.12 + ((rate - 50) / 50) * 0.88).toFixed(2)})`;
                    } else {
                        bg = `rgba(255,107,107,${(0.12 + ((50 - rate) / 50) * 0.88).toFixed(2)})`;
                    }
                    tip = i18n[currentLang].wtt_heatmap_cell_rate
                        .replace('{winner}', row).replace('{loser}', col).replace('{r}', rate.toFixed(1)).replace('{n}', meets)
                        + ` | ${i18n[currentLang].wtt_win || i18n[currentLang].data_viz_win}: ${wins} | ${i18n[currentLang].wtt_loss}: ${losses}`;
                }
            } else {
                const alpha = wins / maxWins;
                bg = wins > 0 ? `rgba(77,163,255,${(0.12 + alpha * 0.88).toFixed(2)})` : 'rgba(128,128,128,0.06)';
                text = wins;
                tip = i18n[currentLang].wtt_heatmap_cell
                    .replace('{winner}', row).replace('{loser}', col).replace('{n}', wins)
                    + ` | ${i18n[currentLang].wtt_loss}: ${losses} | ${i18n[currentLang].wtt_total}: ${meets}`;
            }
            body += `<td class="h2h-cell" data-row="${escapeHtml(row)}" data-col="${escapeHtml(col)}" style="background:${bg};" title="${escapeHtml(tip)}">${text}</td>`;
        });
        body += '</tr>';
    });

    // 颜色说明
    const legend = rateMode
        ? `<div class="h2h-legend"><span class="h2h-legend-label">${escapeHtml(i18n[currentLang].wtt_heatmap_hint_rate)}</span>` +
          `<span class="h2h-legend-bar"><b style="margin-left:0;margin-right:4px;">0%</b><i style="background:rgba(255,107,107,0.9);"></i><i style="background:rgba(255,107,107,0.35);"></i><i style="background:rgba(128,128,128,0.10);"></i><i style="background:rgba(77,163,255,0.35);"></i><i style="background:rgba(77,163,255,0.9);"></i><b>100%</b></span></div>`
        : `<div class="h2h-legend"><span class="h2h-legend-label">${escapeHtml(i18n[currentLang].wtt_heatmap_hint)}</span>` +
          `<span class="h2h-legend-bar"><i style="background:rgba(128,128,128,0.06);"></i><i style="background:rgba(77,163,255,0.3);"></i><i style="background:rgba(77,163,255,0.6);"></i><i style="background:rgba(77,163,255,0.9);"></i><b>${maxWins}</b></span></div>`;

    container.innerHTML = `<div class="h2h-heatmap-wrapper"><table class="h2h-heatmap-table"><thead><tr><th class="h2h-corner"></th>${header}</tr></thead><tbody>${body}</tbody></table>${legend}</div>`;

    // 悬停高亮镜像格：光标停在 A-B 时，B-A 同样突出
    const tbl = container.querySelector('.h2h-heatmap-table');
    if (tbl) {
        const cellMap = {};
        tbl.querySelectorAll('.h2h-cell[data-row]').forEach(cell => {
            cellMap[cell.getAttribute('data-row') + '\n' + cell.getAttribute('data-col')] = cell;
        });
        const clearMirror = () => {
            const prev = tbl.querySelector('.h2h-mirror-hover');
            if (prev) prev.classList.remove('h2h-mirror-hover');
        };
        tbl.addEventListener('mouseover', (e) => {
            clearMirror();
            const cell = e.target.closest('.h2h-cell[data-row]');
            if (!cell) return;
            const mirror = cellMap[(cell.getAttribute('data-col') || '') + '\n' + (cell.getAttribute('data-row') || '')];
            if (mirror && mirror !== cell) mirror.classList.add('h2h-mirror-hover');
        });
        tbl.addEventListener('mouseleave', clearMirror);
    }
}

// ============ 交手网络 ============

// 只保留两类边，否则职业赛场几乎人人互为对手：
// ① 每位球员交手最多的 K 位对手（骨干）；② 交手次数 ≥ WTT_NET_MIN_GAMES 的老对手（宿敌线）
const WTT_NET_KEEP_PER_NODE = 2;
const WTT_NET_MIN_GAMES = 5;
const WTT_NET_MAX_COHORTS = 6;

function wttNetHint() {
    const L = i18n[currentLang] || {};
    const touch = !!(window.matchMedia && window.matchMedia('(hover: none)').matches);
    return touch ? (L.wtt_net_hint_touch || '') : (L.wtt_net_hint || '');
}

function wttNetTipNode(nd) {
    const L = i18n[currentLang] || {};
    const tpl = L.wtt_net_tip_node || '{opp} · {games}';
    const text = tpl
        .replace('{assoc}', nd.country || '')
        .replace('{opp}', nd.deg)
        .replace('{games}', nd.games)
        .replace(/^[\s·|]+/, '');
    return '<b>' + escapeHtml(nd.name || nd.label) + '</b><span>' + escapeHtml(text) + '</span>';
}

function wttNetTipEdge(edge, a, b) {
    const L = i18n[currentLang] || {};
    const tpl = L.wtt_net_tip_edge || '{n}';
    return '<b>' + escapeHtml(a.label) + ' ↔ ' + escapeHtml(b.label) + '</b><span>' +
        escapeHtml(tpl.replace('{n}', edge.w)) + '</span>';
}

function wttBuildInteractionNetwork(topN) {
    const scoreMap = wttBuildCurrentScoreMap();
    // 「仅当前活跃」开关：网络只在活跃球员里建，退役/休息的球员连同他们的边一起退出
    const picked = wttApplyActiveFilter(wttGetAllPlayers())
        .slice()
        .sort((a, b) => (scoreMap[b] || 0) - (scoreMap[a] || 0) || String(a).localeCompare(String(b)))
        .slice(0, topN);
    if (picked.length < 2) return null;

    const indexOf = new Map();
    picked.forEach((n, i) => indexOf.set(n, i));

    // 先累计全部对阵，再裁剪出骨干网络：每人最强的 K 条 ∪ 交手 ≥ MIN_GAMES 的边
    const pairGames = new Map();
    const totalGames = new Array(picked.length).fill(0);
    for (const r of (wttScoreLogData || [])) {
        if (!isMatchRecord(r)) continue;
        const a = indexOf.get(r['胜者']);
        const b = indexOf.get(r['负者']);
        if (a === undefined || b === undefined || a === b) continue;
        totalGames[a]++;
        totalGames[b]++;
        const key = a < b ? a + '-' + b : b + '-' + a;
        pairGames.set(key, (pairGames.get(key) || 0) + 1);
    }

    const all = [];
    pairGames.forEach((w, key) => {
        const parts = key.split('-');
        all.push({ a: Number(parts[0]), b: Number(parts[1]), w });
    });
    const incident = picked.map(() => []);
    all.forEach((e, i) => { incident[e.a].push(i); incident[e.b].push(i); });
    const keep = new Set();
    incident.forEach(list => {
        list.sort((x, y) => all[y].w - all[x].w || x - y);
        list.slice(0, WTT_NET_KEEP_PER_NODE).forEach(i => keep.add(i));
    });
    all.forEach((e, i) => { if (e.w >= WTT_NET_MIN_GAMES) keep.add(i); });
    const edges = all.filter((e, i) => keep.has(i));
    if (!edges.length) return null;

    const deg = picked.map(() => 0);
    edges.forEach(e => { deg[e.a]++; deg[e.b]++; });
    const maxDeg = Math.max(1, ...deg);
    const shownGames = edges.reduce((s, e) => s + e.w, 0);

    // 协会配色：取人数最多的前几个协会，其余归入“其他”
    const countryMap = wttBuildAssocCountryMap();
    const assocCount = {};
    picked.forEach(n => {
        const a = wttGetPlayerAssoc(n);
        const code = a && a.assoc ? String(a.assoc).toUpperCase() : '';
        assocCount[code] = (assocCount[code] || 0) + 1;
    });
    const ranked = Object.entries(assocCount).filter(e => e[0]).sort((a, b) => b[1] - a[1]);
    const colorIndex = {};
    ranked.slice(0, WTT_NET_MAX_COHORTS).forEach((e, i) => { colorIndex[e[0]] = i; });
    const covered = ranked.slice(0, WTT_NET_MAX_COHORTS).reduce((s, e) => s + e[1], 0);
    const otherCount = picked.length - covered;
    const L = i18n[currentLang] || {};
    const cohorts = ranked.slice(0, WTT_NET_MAX_COHORTS).map((e, i) => ({
        label: countryMap[e[0]] || e[0],
        cls: 'oppnet-c' + i,
        count: e[1]
    }));
    if (otherCount > 0) {
        cohorts.push({ label: L.wtt_net_other || '其他', cls: 'oppnet-cx', count: otherCount });
    }

    const nodes = picked.map((name, i) => {
        const a = wttGetPlayerAssoc(name);
        const code = a && a.assoc ? String(a.assoc).toUpperCase() : '';
        const country = a ? (countryMap[code] || a.country || '') : '';
        return {
            label: wttNetLabel(name),
            name: name,
            country: country,
            deg: deg[i],
            games: totalGames[i],
            cls: colorIndex[code] !== undefined ? 'oppnet-c' + colorIndex[code] : 'oppnet-cx',
            href: wttPlayerPageUrl(name),
            title: country ? name + ' · ' + country : name
        };
    });

    const isolated = [];
    nodes.forEach((n, i) => { if (!n.deg) isolated.push(i); });

    return {
        nodes: nodes,
        edges: edges,
        isolated: isolated,
        maxDeg: maxDeg,
        cohorts: cohorts,
        stats: [
            [String(picked.length), L.wtt_net_people || ''],
            [String(edges.length), L.wtt_net_pairs || ''],
            [String(shownGames), L.wtt_net_games || '']
        ],
        edgeKeyLabel: L.wtt_net_key_edge || '',
        isolatedLabel: L.wtt_net_isolated || '',
        isolatedCaption: isolated.length ? (L.wtt_net_isolated_cap || L.wtt_net_isolated || '')
            .replace('{n}', isolated.length) : '',
        hint: wttNetHint(),
        aria: L.wtt_net_aria || ''
    };
}

function wttRenderInteractionNetwork(topN) {
    const container = document.getElementById('wttNetworkContainer');
    if (!container) return;
    const model = (typeof OpponentNetwork !== 'undefined') ? wttBuildInteractionNetwork(topN) : null;
    if (!model) {
        if (typeof OpponentNetwork !== 'undefined') OpponentNetwork.destroy(container);
        container.innerHTML = '<div class="compare-placeholder"><i class="fa-solid fa-circle-nodes"></i><p>' +
            escapeHtml(i18n[currentLang].wtt_no_data) + '</p></div>';
        return;
    }
    OpponentNetwork.render(container, model, {
        tipNode: wttNetTipNode,
        tipEdge: wttNetTipEdge
    });
}

// ============ 比赛频次时间轴 ============

function wttRenderMatchFrequency(bucketType, count) {
    const canvas = document.getElementById('wttMatchFrequencyChart');
    if (!canvas) return;
    if (wttMatchFrequencyChart) { wttMatchFrequencyChart.destroy(); wttMatchFrequencyChart = null; }
    const isMobile = window.innerWidth <= 768;

    const records = (wttScoreLogData || []).filter(isMatchRecord);
    if (!records.length) return;
    let buckets = buildFrequencyBuckets(records, bucketType);
    if (buckets.length > count) buckets = buckets.slice(-count);

    // 展示所有赛事类型（按总场次降序着色，不再把长尾类型折叠进"其他"）
    const typeTotals = {};
    for (const b of buckets) {
        for (const [t, c] of Object.entries(b.types)) typeTotals[t] = (typeTotals[t] || 0) + c;
    }
    const sortedTypes = Object.entries(typeTotals).sort((a, b) => b[1] - a[1]);

    const labels = buckets.map(b => b.label);
    const datasets = sortedTypes.map(([t], idx) => {
        return { label: wttEventTypeLabel(t), data: buckets.map(b => b.types[t] || 0), backgroundColor: WTT_CHART_COLORS[idx % WTT_CHART_COLORS.length], stack: 'freq' };
    });

    try {
        wttMatchFrequencyChart = new Chart(canvas, {
            type: 'bar',
            data: { labels, datasets },
            options: {
                responsive: true, maintainAspectRatio: false,
                plugins: {
                    legend: { position: 'bottom', labels: { usePointStyle: true, padding: isMobile ? 10 : 16, font: { size: isMobile ? 10 : 11, family: "'Poppins', sans-serif" }, boxWidth: isMobile ? 11 : 12 } },
                    tooltip: { backgroundColor: 'rgba(26,29,40,0.9)', titleFont: { size: isMobile ? 12 : 13 }, bodyFont: { size: isMobile ? 11 : 12 }, padding: isMobile ? 8 : 12, cornerRadius: 8, callbacks: { label: ctx => `${ctx.dataset.label}: ${ctx.raw}${(i18n[currentLang] || {}).chart_matches_suffix || ' 场'}` } }
                },
                scales: {
                    x: { stacked: true, grid: { color: 'rgba(128,128,128,0.1)' }, ticks: isMobile ? { autoSkip: true, maxTicksLimit: 5, autoSkipPadding: 10, maxRotation: 0, font: { size: 10 } } : { maxRotation: 0, font: { size: 11 } } },
                    y: { stacked: true, beginAtZero: true, grid: { color: 'rgba(128,128,128,0.1)' }, ticks: { font: { size: isMobile ? 10 : 11 } }, title: { display: true, text: i18n[currentLang].wtt_axis_matches || i18n[currentLang].wtt_axis_points, font: { size: isMobile ? 11 : 12 } } }
                }
            }
        });
    } catch (err) { console.error('WTT比赛频次时间轴失败', err); }
}

// ============ 积分区间分布 ============

// 柱顶数值标签插件：无需悬停即在每根柱形上方显示人数（0 值不显示）
const wttDistValueLabelPlugin = {
    id: 'distValueLabels',
    afterDatasetsDraw(chart, args, opts) {
        const meta = chart.getDatasetMeta(0);
        const data = chart.data.datasets[0] && chart.data.datasets[0].data;
        if (!meta || !data) return;
        const isDark = (typeof isDarkTheme === 'function' ? isDarkTheme() : false);
        const ctx = chart.ctx;
        ctx.save();
        ctx.fillStyle = isDark ? '#aeb4c2' : '#4a5568';
        ctx.font = ((opts && opts.fontSize) || 10) + 'px "Poppins", "Microsoft YaHei", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        meta.data.forEach((bar, i) => {
            const v = data[i];
            if (!v) return;
            ctx.fillText(String(v), bar.x, bar.y - 3);
        });
        ctx.restore();
    }
};

function wttRenderScoreDistribution(bins) {
    const canvas = document.getElementById('wttScoreDistributionChart');
    if (!canvas) return;
    if (wttScoreDistributionChart) { wttScoreDistributionChart.destroy(); wttScoreDistributionChart = null; }
    const isMobile = window.innerWidth <= 768;
    const scoreMap = wttBuildCurrentScoreMap();
    // 「仅当前活跃」开关：分布只统计本赛季打过球的球员
    const keptNames = wttApplyActiveFilter(Object.keys(scoreMap));
    const keptSet = new Set(keptNames);
    const scores = Object.keys(scoreMap).filter(n => keptSet.has(n)).map(n => scoreMap[n]);
    if (!scores.length) return;

    let min = Math.min(...scores), max = Math.max(...scores);
    if (min === max) { min -= 50; max += 50; }
    bins = wttClampInt(bins, 4, 100);
    const rawStep = (max - min) / bins;
    const mag = Math.pow(10, Math.floor(Math.log10(rawStep)));
    let step = Math.ceil(rawStep / mag) * mag;
    const start = Math.floor(min / step) * step;
    const end = Math.ceil(max / step) * step;

    const counts = new Array(Math.max(1, Math.round((end - start) / step))).fill(0);
    const labels = [];
    for (let s = start; s < end; s += step) {
        const lo = s, hi = s + step;
        labels.push(lo.toFixed(0) + '–' + hi.toFixed(0));
        const idx = (s - start) / step;
        counts[idx] = scores.filter(v => v >= lo && v < hi).length;
    }
    counts[counts.length - 1] = scores.filter(v => v >= end - step && v <= max).length;

    try {
        wttScoreDistributionChart = new Chart(canvas, {
            type: 'bar',
            data: {
                labels,
                datasets: [{ label: i18n[currentLang].wtt_axis_count || i18n[currentLang].wtt_axis_points, data: counts, backgroundColor: WTT_CHART_COLORS[0] + '90', borderRadius: 4 }]
            },
            options: {
                responsive: true, maintainAspectRatio: false,
                plugins: {
                    distValueLabels: { fontSize: isMobile ? 9 : 10 },
                    legend: { display: false },
                    tooltip: { backgroundColor: 'rgba(26,29,40,0.9)', titleFont: { size: isMobile ? 12 : 13 }, bodyFont: { size: isMobile ? 11 : 12 }, padding: isMobile ? 8 : 12, cornerRadius: 8, callbacks: { label: ctx => (i18n[currentLang].wtt_axis_count || i18n[currentLang].wtt_axis_points) + ': ' + ctx.raw } }
                },
                scales: {
                    x: { grid: { color: 'rgba(128,128,128,0.1)' }, ticks: isMobile ? { autoSkip: true, maxTicksLimit: 5, autoSkipPadding: 10, maxRotation: 0, font: { size: 10 } } : { maxRotation: 0, font: { size: 11 } } },
                    y: { beginAtZero: true, grace: '12%', grid: { color: 'rgba(128,128,128,0.1)' }, ticks: { font: { size: isMobile ? 10 : 11 } }, title: { display: true, text: i18n[currentLang].wtt_axis_count || i18n[currentLang].wtt_axis_points, font: { size: isMobile ? 11 : 12 } } }
                }
            },
            plugins: [wttDistValueLabelPlugin]
        });
    } catch (err) { console.error('WTT积分区间分布失败', err); }
}

// ============ 协会积分趋势（折线） ============

function wttRenderAssocCheckboxes() {
    const container = document.getElementById('wttAssocCheckboxList');
    if (!container) return;
    if (!wttPlayerAssocData) {
        container.innerHTML = '<div style="padding:20px;text-align:center;color:var(--text-muted);">' + i18n[currentLang].wtt_no_data + '</div>';
        return;
    }
    const list = wttComputeAssocStrengthList(wttBuildCurrentScoreMap());
    if (!list.length) {
        container.innerHTML = '<div style="padding:20px;text-align:center;color:var(--text-muted);">' + i18n[currentLang].wtt_no_data + '</div>';
        return;
    }
    container.innerHTML = list.map((a, i) => {
        const checked = i < 8 ? 'checked' : '';
        const cls = wttAssocFlagClass(a.assoc);
        const flag = cls ? `<span class="player-flag ${cls}"></span>` : '';
        return `<label class="player-checkbox-item ${i < 8 ? 'checked' : ''}"><input type="checkbox" value="${escapeHtml(a.assoc)}" ${checked}>` +
            `<span class="assoc-checkbox-label">${flag}${escapeHtml(a.country || a.assoc)}</span>` +
            `<span class="player-rank">${a.score.toFixed(1)}</span></label>`;
    }).join('');
    container.querySelectorAll('.player-checkbox-item').forEach(item => {
        item.addEventListener('click', e => {
            if (e.target.tagName === 'INPUT') return;
            const cb = item.querySelector('input');
            cb.checked = !cb.checked;
            item.classList.toggle('checked', cb.checked);
        });
    });
}

function wttGetSelectedAssocs() {
    return Array.from(document.querySelectorAll('#wttAssocCheckboxList input[type="checkbox"]:checked')).map(cb => cb.value);
}

function wttRenderAssocTrend(assocCodes, dataCount, startDate, endDate) {
    const canvas = document.getElementById('wttAssocTrendChart');
    if (!canvas || !wttRankingTimeline.length) return;
    if (wttAssocTrendChart) { wttAssocTrendChart.destroy(); wttAssocTrendChart = null; }
    if (!assocCodes || !assocCodes.length) return;

    let sliced;
    if (startDate && endDate && startDate > endDate) { const tmp = startDate; startDate = endDate; endDate = tmp; }
    if (startDate || endDate) {
        sliced = wttRankingTimeline.filter(t => t.time &&
            (!startDate || t.time >= startDate) && (!endDate || t.time <= endDate));
    } else {
        dataCount = Math.max(2, Math.min(dataCount || 20, wttRankingTimeline.length));
        sliced = wttRankingTimeline.slice(-dataCount);
    }
    if (!sliced.length) return;
    const isMobile = window.innerWidth <= 768;
    const countryMap = wttBuildAssocCountryMap();

    const labels = sliced.map(t => t.label);
    const strengthByAssoc = {};
    for (const code of assocCodes) strengthByAssoc[code] = [];
    for (const t of sliced) {
        const scoreMap = wttBuildSnapshotScoreMap(t);
        const list = wttComputeAssocStrengthList(scoreMap, wttGetSeasonByLabel(t.season));
        const m = {};
        for (const a of list) m[a.assoc] = a.score;
        for (const code of assocCodes) strengthByAssoc[code].push(m[code] != null ? m[code] : null);
    }

    const datasets = assocCodes.map((code, idx) => ({
        label: countryMap[code] || code,
        data: strengthByAssoc[code],
        borderColor: WTT_CHART_COLORS[idx % WTT_CHART_COLORS.length],
        backgroundColor: WTT_CHART_COLORS[idx % WTT_CHART_COLORS.length] + '20',
        borderWidth: isMobile ? 1.5 : 2,
        pointRadius: isMobile ? 2 : 3,
        pointHoverRadius: isMobile ? 4 : 6,
        tension: 0.3, fill: false, spanGaps: true
    }));

    try {
        wttAssocTrendChart = new Chart(canvas, {
            type: 'line', data: { labels, datasets },
            options: {
                responsive: true, maintainAspectRatio: false,
                interaction: { intersect: false, mode: 'index' },
                plugins: {
                    legend: { position: 'bottom', display: !isMobile, labels: { usePointStyle: true, padding: isMobile ? 10 : 16, font: { size: isMobile ? 10 : 11, family: "'Poppins', sans-serif" }, boxWidth: isMobile ? 11 : 12 } },
                    tooltip: { backgroundColor: 'rgba(26,29,40,0.9)', titleFont: { size: isMobile ? 12 : 13 }, bodyFont: { size: isMobile ? 11 : 12 }, padding: isMobile ? 8 : 12, cornerRadius: 8, itemSort: (a, b) => (b.parsed.y ?? -Infinity) - (a.parsed.y ?? -Infinity), callbacks: { label: ctx => `${ctx.dataset.label}: ${ctx.raw == null ? '-' : ctx.raw.toFixed(1)}` } }
                },
                scales: {
                    x: { grid: { color: 'rgba(128,128,128,0.1)' }, ticks: isMobile ? { autoSkip: true, maxTicksLimit: 5, autoSkipPadding: 10, maxRotation: 0, font: { size: 10 } } : { maxRotation: 0, font: { size: 11 } } },
                    y: { beginAtZero: false, grid: { color: 'rgba(128,128,128,0.1)' }, ticks: { font: { size: isMobile ? 10 : 11 } }, title: { display: true, text: i18n[currentLang].wtt_assoc_strength_axis, font: { size: isMobile ? 11 : 12 } } }
                }
            }
        });
    } catch (err) { console.error('WTT协会积分趋势失败', err); }
}

// ============ 协会前五球员（分组柱状） ============

function wttRenderAssocTop5(topN) {
    const canvas = document.getElementById('wttAssocTop5Chart');
    const legendEl = document.getElementById('wttAssocTop5Legend');
    if (!canvas) return;
    if (wttAssocTop5Chart) { wttAssocTop5Chart.destroy(); wttAssocTop5Chart = null; }
    if (!wttPlayerAssocData) {
        if (legendEl) legendEl.innerHTML = '<div class="compare-placeholder"><p>' + i18n[currentLang].wtt_no_data + '</p></div>';
        return;
    }
    const isMobile = window.innerWidth <= 768;
    const list = wttComputeAssocStrengthList(wttBuildCurrentScoreMap()).slice(0, topN);
    if (!list.length) {
        if (legendEl) legendEl.innerHTML = '<div class="compare-placeholder"><p>' + i18n[currentLang].wtt_no_data + '</p></div>';
        return;
    }

    const labels = list.map(a => a.country || a.assoc);
    const rankColors = ['#4da3ff', '#6fb7ff', '#90cbff', '#b1dfff', '#d2efff'];
    const datasets = [0, 1, 2, 3, 4].map(rank => ({
        label: i18n[currentLang].wtt_assoc_rank_n.replace('{n}', rank + 1),
        data: list.map(a => (a.top5[rank] ? a.top5[rank].score : 0)),
        backgroundColor: rankColors[rank],
        borderRadius: 4
    }));

    try {
        wttAssocTop5Chart = new Chart(canvas, {
            type: 'bar',
            data: { labels, datasets },
            options: {
                responsive: true, maintainAspectRatio: false,
                interaction: { intersect: false, mode: 'index' },
                plugins: {
                    legend: { position: 'bottom', labels: { usePointStyle: true, padding: isMobile ? 10 : 16, font: { size: isMobile ? 10 : 11, family: "'Poppins', sans-serif" }, boxWidth: isMobile ? 11 : 12 } },
                    tooltip: {
                        backgroundColor: 'rgba(26,29,40,0.9)', titleFont: { size: isMobile ? 12 : 13 }, bodyFont: { size: isMobile ? 11 : 12 }, padding: isMobile ? 8 : 12, cornerRadius: 8,
                        callbacks: {
                            title: items => {
                                const a = items[0] && list[items[0].dataIndex];
                                if (!a) return '';
                                return (a.country || a.assoc) + ' · ' + i18n[currentLang].wtt_assoc_players_count.replace('{n}', a.count);
                            },
                            label: ctx => {
                                const a = list[ctx.dataIndex];
                                const p = a && a.top5[ctx.datasetIndex];
                                const rankLabel = i18n[currentLang].wtt_assoc_rank_n.replace('{n}', ctx.datasetIndex + 1);
                                return p ? `${rankLabel} ${p.name}: ${p.score.toFixed(1)}` : `${rankLabel}: -`;
                            }
                        }
                    }
                },
                scales: {
                    x: { grid: { color: 'rgba(128,128,128,0.1)' }, ticks: isMobile ? { autoSkip: true, maxTicksLimit: 5, autoSkipPadding: 10, maxRotation: 0, font: { size: 9 } } : { maxRotation: 0, font: { size: 10 } } },
                    y: { beginAtZero: false, grid: { color: 'rgba(128,128,128,0.1)' }, ticks: { font: { size: isMobile ? 10 : 11 } }, title: { display: true, text: i18n[currentLang].wtt_axis_points, font: { size: isMobile ? 11 : 12 } } }
                }
            }
        });
    } catch (err) { console.error('WTT协会前五柱状图失败', err); }

    wttRenderAssocFlagLegend('wttAssocTop5Legend', list.map(a => ({ assoc: a.assoc, country: a.country })));
}

// ============ 语言切换重绘 ============

function wttReapplyDataVizExtra() {
    if (!document.getElementById('wttRecordBarChart')) return;
    document.querySelectorAll('.viz-chart-tip').forEach(el => { el.style.display = 'none'; el.innerHTML = ''; });
    wttRenderRecordBar(wttDataVizExtraState.recordTopN);
    wttRenderEfficiencyScatter(wttDataVizExtraState.efficiencyTopN);
    wttRenderH2hHeatmap(wttDataVizExtraState.heatmapTopN);
    wttRenderInteractionNetwork(wttDataVizExtraState.netTopN);
    wttRenderMatchFrequency(wttDataVizExtraState.freqBucket, wttDataVizExtraState.freqCount);
    wttRenderScoreDistribution(wttDataVizExtraState.distBins);
    const assocSel = wttGetSelectedAssocs();
    if (assocSel.length) wttRenderAssocTrend(assocSel, wttDataVizExtraState.assocTrendCount, wttDataVizExtraState.assocTrendStart, wttDataVizExtraState.assocTrendEnd);
    wttRenderAssocTop5(wttDataVizExtraState.assocTop5TopN);
    if (wttBarRace.initialized) {
        wttBarRace.assocColors = wttBuildBarRaceAssocColors();
        wttBarRaceSyncPlayButton();
        wttSetBarRaceFrame(wttDataVizExtraState.raceFrameIndex, false);
    }
    if (typeof wttShareRace !== 'undefined' && wttShareRace.initialized) {
        wttShareRaceRecolor();
        wttShareRaceApplyModeTexts();
        if (wttShareRace.mode === 'share') wttShareRaceSnap();
    }
}
