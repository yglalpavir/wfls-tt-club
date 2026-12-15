/* ========================================
   viz-chart-ui.js - 数据可视化图表的共用外观层
   稳定配色 / 渐变 / 十字准线 / 悬停聚焦 / 自定义图例 / HTML tooltip
   被 data_viz.html 与 wtt_dataviz.html 共用，必须在各自页面脚本之前加载
   ======================================== */

const VIZ_PALETTE = ['#4da3ff', '#ff6b6b', '#52c41a', '#f5c542', '#ff9f43', '#a55eea', '#26de81', '#fd79a8', '#45b7d1', '#f78fb3', '#3dc1d3', '#e66767', '#778beb', '#f5cd79', '#cf6a87', '#786fa6', '#f8a5c2', '#63cdda', '#ea8685', '#596275'];

function vizIsDark() {
    return document.documentElement.classList.contains('dark-mode');
}

function vizTheme() {
    const dark = vizIsDark();
    return {
        dark,
        text: dark ? '#e4e6ed' : '#1a1a2e',
        muted: dark ? '#98a2b3' : '#5b6b7d',
        grid: dark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.08)',
        axis: dark ? 'rgba(255,255,255,0.16)' : 'rgba(15,23,42,0.14)',
        surface: dark ? '#20242f' : '#ffffff',
        surfaceAlt: dark ? '#171a23' : '#f8fafc',
        border: dark ? 'rgba(255,255,255,0.10)' : 'rgba(15,23,42,0.08)',
        shadow: dark ? '0 18px 44px rgba(0,0,0,0.55)' : '0 18px 44px rgba(15,23,42,0.14)',
        accent: dark ? '#7bbfff' : '#007bff'
    };
}

/* #rrggbb + alpha → rgba() */
function vizAlpha(hex, alpha) {
    const h = String(hex || '#4da3ff').replace('#', '');
    const full = h.length === 3 ? h.split('').map(c => c + c).join('') : h.padEnd(6, '0').slice(0, 6);
    const n = parseInt(full, 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + alpha + ')';
}

/* 图表字体：跟随 Chart.js 默认，换字体只改一处 */
function vizChartFontFamily() {
    try {
        if (window.Chart && Chart.defaults.font && Chart.defaults.font.family) return Chart.defaults.font.family;
    } catch (e) { /* 忽略 */ }
    return 'Poppins, "Noto Sans SC", sans-serif';
}

/* 离屏量文字宽度（分类轴不可靠，自己预留左侧空间） */
let VIZ_MEASURE_CTX = null;
function vizTextWidth(text, font) {
    try {
        if (!VIZ_MEASURE_CTX) {
            VIZ_MEASURE_CTX = document.createElement('canvas').getContext('2d');
        }
        VIZ_MEASURE_CTX.font = font || `500 11px ${vizChartFontFamily()}`;
        return VIZ_MEASURE_CTX.measureText(String(text)).width;
    } catch (e) { return String(text || '').length * 7; }
}

/* 球员颜色按当前积分排名固定分配，换图 / 换语言都不变色 */
let VIZ_PLAYER_COLOR_MAP = null;
function vizBuildPlayerColorMap() {
    const map = new Map();
    try {
        let names = [];
        let scores = {};
        if (typeof getAllPlayers === 'function') {
            names = getAllPlayers();
            scores = (typeof getCurrentSeasonFallbackScores === 'function') ? getCurrentSeasonFallbackScores() : {};
        } else if (typeof wttGetAllPlayers === 'function') {
            names = wttGetAllPlayers();
            scores = (typeof wttBuildCurrentScoreMap === 'function') ? wttBuildCurrentScoreMap() : {};
            if (!scores || !Object.keys(scores).length) {
                const tl = (typeof wttRankingTimeline !== 'undefined' && wttRankingTimeline) ? wttRankingTimeline : [];
                const last = tl.length ? tl[tl.length - 1] : null;
                scores = {};
                if (last && last.data) {
                    for (const p of last.data) {
                        const n = p['姓名'];
                        if (n != null && scores[n] === undefined) scores[n] = p['当前积分'] || 0;
                    }
                }
            }
        }
        const sorted = [...names].sort((a, b) => (scores[b] || 0) - (scores[a] || 0));
        sorted.forEach((n, i) => map.set(n, VIZ_PALETTE[i % VIZ_PALETTE.length]));
    } catch (e) { /* 数据未就绪时退回哈希取色 */ }
    return map;
}

function vizPlayerColor(name) {
    if (!VIZ_PLAYER_COLOR_MAP) VIZ_PLAYER_COLOR_MAP = vizBuildPlayerColorMap();
    if (VIZ_PLAYER_COLOR_MAP.has(name)) return VIZ_PLAYER_COLOR_MAP.get(name);
    let h = 0;
    const s = String(name);
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    return VIZ_PALETTE[h % VIZ_PALETTE.length];
}

function vizRefreshPlayerColors() {
    VIZ_PLAYER_COLOR_MAP = vizBuildPlayerColorMap();
}

/* 折线下方渐隐面积 */
function vizAreaGradient(chart, color, topAlpha, bottomAlpha) {
    const area = chart.chartArea;
    if (!area) return vizAlpha(color, 0.12);
    const g = chart.ctx.createLinearGradient(0, area.top, 0, area.bottom);
    g.addColorStop(0, vizAlpha(color, topAlpha === undefined ? 0.30 : topAlpha));
    g.addColorStop(1, vizAlpha(color, bottomAlpha === undefined ? 0.01 : bottomAlpha));
    return g;
}

/* 横向条形的左右渐隐 */
function vizBarGradient(chart, color) {
    const area = chart.chartArea;
    if (!area) return color;
    const g = chart.ctx.createLinearGradient(area.left, 0, area.right, 0);
    g.addColorStop(0, vizAlpha(color, 0.55));
    g.addColorStop(1, color);
    return g;
}

/* ============ HTML tooltip ============ */

function vizGetTipEl(chart) {
    const host = chart.canvas.parentNode;
    if (!host) return null;
    let el = host.querySelector('.viz-chart-tip');
    if (!el) {
        el = document.createElement('div');
        el.className = 'viz-chart-tip';
        el.setAttribute('role', 'tooltip');
        host.appendChild(el);
    }
    return el;
}

function vizTipRowHtml(row) {
    const badge = row.badge ? `<span class="viz-tip-badge">${escapeHtml(row.badge)}</span>` : '';
    return `<div class="viz-tip-row">${row.color ? `<span class="viz-tip-dot" style="background:${row.color}"></span>` : '<span class="viz-tip-dot viz-tip-dot--empty"></span>'}` +
        `<span class="viz-tip-name">${escapeHtml(row.name || '')}</span>${badge}` +
        `<span class="viz-tip-value">${escapeHtml(row.value == null ? '' : String(row.value))}</span></div>`;
}

function vizPositionTip(chart, tooltip, el) {
    const canvas = chart.canvas;
    const host = canvas.parentNode;
    if (!host) return;
    const hostRect = host.getBoundingClientRect();
    const canvasRect = canvas.getBoundingClientRect();
    const offsetLeft = canvasRect.left - hostRect.left;
    const offsetTop = canvasRect.top - hostRect.top;
    el.style.visibility = 'hidden';
    el.style.display = 'block';
    const w = el.offsetWidth, h = el.offsetHeight;
    let left = offsetLeft + tooltip.caretX + 18;
    let top = offsetTop + tooltip.caretY - h / 2;
    if (left + w > hostRect.width - 6) left = offsetLeft + tooltip.caretX - w - 18;
    if (left < 4) left = 4;
    if (top < 4) top = 4;
    if (top + h > hostRect.height - 4) top = hostRect.height - h - 4;
    el.style.left = Math.round(left) + 'px';
    el.style.top = Math.round(top) + 'px';
    el.style.visibility = 'visible';
}

/**
 * chart.options.plugins.tooltip.external = vizTooltipHandler
 * 图表需定义 chart.$vizTip(tooltip) => { title, note, rows:[{color,name,badge,value}], footer }
 */
function vizTooltipHandler(context) {
    const chart = context.chart;
    const tooltip = context.tooltip;
    const el = vizGetTipEl(chart);
    if (!el) return;
    if (!tooltip || tooltip.opacity === 0) {
        el.style.opacity = '0';
        el.style.visibility = 'hidden';
        return;
    }
    const make = chart.$vizTip;
    if (typeof make !== 'function') { el.style.opacity = '0'; return; }
    let tip;
    try { tip = make.call(chart, tooltip); } catch (e) { tip = null; }
    if (!tip) { el.style.opacity = '0'; return; }
    const rows = (tip.rows || []).map(vizTipRowHtml).join('');
    el.innerHTML = `<div class="viz-tip-head">${escapeHtml(tip.title || '')}</div>` +
        (tip.note ? `<div class="viz-tip-note">${escapeHtml(tip.note)}</div>` : '') +
        (rows ? `<div class="viz-tip-rows">${rows}</div>` : '') +
        (tip.footer ? `<div class="viz-tip-foot">${escapeHtml(tip.footer)}</div>` : '');
    el.style.opacity = '1';
    vizPositionTip(chart, tooltip, el);
}

/* ============ 自定义图例（可点击筛选） ============ */

const VIZ_LEGEND_STATE = {};

function vizResetLegend(key) { if (key) delete VIZ_LEGEND_STATE[key]; }

function vizApplyLegendState(chart, key) {
    if (!key || !VIZ_LEGEND_STATE[key]) return;
    const hidden = VIZ_LEGEND_STATE[key];
    chart.data.datasets.forEach((ds, i) => {
        const shouldHide = hidden.has(i);
        if (chart.isDatasetVisible(i) === shouldHide) chart.setDatasetVisibility(i, !shouldHide);
    });
}

function vizRenderLegend(hostId, chart, opts) {
    const host = document.getElementById(hostId);
    if (!host || !chart) return;
    opts = opts || {};
    const key = opts.key || hostId;
    if (!VIZ_LEGEND_STATE[key]) VIZ_LEGEND_STATE[key] = new Set();
    const state = VIZ_LEGEND_STATE[key];
    const labels = chart.data.labels || [];
    const datasets = chart.data.datasets || [];
    const isMobile = window.innerWidth <= 768;

    const chips = datasets.map((ds, i) => {
        const color = opts.colors ? opts.colors[i] : (ds.borderColor || ds.backgroundColor || VIZ_PALETTE[i % VIZ_PALETTE.length]);
        const hidden = state.has(i);
        return `<button type="button" class="viz-legend-chip${hidden ? ' is-off' : ''}" data-viz-dataset="${i}" ` +
            `aria-pressed="${hidden ? 'false' : 'true'}" title="${escapeHtml(i18n[currentLang].data_viz_hover_hint || '')}">` +
            `<span class="viz-legend-swatch" style="background:${color}"></span>` +
            `<span class="viz-legend-label">${escapeHtml(ds.label || '')}</span>` +
            (opts.showHint ? `<span class="viz-legend-meta">${escapeHtml(labels.length ? '' : '')}</span>` : '') +
            `</button>`;
    }).join('');

    host.innerHTML = chips;
    if (!chips) return;

    const apply = () => {
        datasets.forEach((ds, i) => chart.setDatasetVisibility(i, !state.has(i)));
        host.querySelectorAll('.viz-legend-chip').forEach(btn => {
            const i = parseInt(btn.getAttribute('data-viz-dataset'));
            const off = state.has(i);
            btn.classList.toggle('is-off', off);
            btn.setAttribute('aria-pressed', off ? 'false' : 'true');
        });
        chart.update();
    };

    host.onclick = e => {
        const btn = e.target.closest('.viz-legend-chip');
        if (!btn) return;
        const i = parseInt(btn.getAttribute('data-viz-dataset'));
        if (state.has(i)) state.delete(i); else {
            // 至少保留一条可见曲线
            if (state.size >= datasets.length - 1) return;
            state.add(i);
        }
        apply();
    };
    host.ondblclick = e => {
        const btn = e.target.closest('.viz-legend-chip');
        if (!btn) return;
        e.preventDefault();
        const only = parseInt(btn.getAttribute('data-viz-dataset'));
        if (state.size === datasets.length - 1 && !state.has(only)) {
            state.clear();           // 已经处于单看状态 → 双击还原
        } else {
            state.clear();
            datasets.forEach((_, i) => { if (i !== only) state.add(i); });
        }
        apply();
    };

    vizApplyLegendState(chart, key);
}

/* ============ 插件 ============ */

/* 竖向十字准线 */
const vizCrosshairPlugin = {
    id: 'vizCrosshair',
    beforeEvent(chart, args) {
        if (!chart.options.plugins || !chart.options.plugins.vizCrosshair) return;
        const e = args.event;
        if (e.type === 'mouseout' || e.type === 'mouseleave' || e.type === 'blur') { chart.$vizCrossX = null; return; }
        const pts = chart.getElementsAtEventForMode(e, 'index', { intersect: false }, true);
        chart.$vizCrossX = pts.length ? pts[0].element.x : null;
    },
    afterDatasetsDraw(chart) {
        const x = chart.$vizCrossX;
        if (x == null || !isFinite(x)) return;
        const area = chart.chartArea;
        if (!area || x < area.left || x > area.right) return;
        const t = vizTheme();
        const ctx = chart.ctx;
        ctx.save();
        ctx.beginPath();
        ctx.setLineDash([4, 5]);
        ctx.lineWidth = 1;
        ctx.strokeStyle = vizAlpha(t.dark ? '#7bbfff' : '#007bff', 0.55);
        ctx.moveTo(x, area.top);
        ctx.lineTo(x, area.bottom);
        ctx.stroke();
        ctx.restore();
    }
};

/* 悬停行背景带（横向条形图） */
const vizRowBandPlugin = {
    id: 'vizRowBand',
    beforeDatasetsDraw(chart) {
        if (!chart.options.plugins || !chart.options.plugins.vizRowBand) return;
        const idx = chart.$vizRowBand;
        if (idx == null) return;
        const yScale = chart.scales.y;
        const area = chart.chartArea;
        if (!yScale || !area) return;
        const count = Math.max(1, (chart.data.labels || []).length);
        const y = yScale.getPixelForValue(idx);
        const h = Math.max(16, Math.min(30, (area.height / count) * 0.86));
        const t = vizTheme();
        const ctx = chart.ctx;
        ctx.save();
        ctx.fillStyle = vizAlpha(t.accent, t.dark ? 0.10 : 0.06);
        if (typeof ctx.roundRect === 'function') {
            ctx.beginPath(); ctx.roundRect(area.left, y - h / 2, area.width, h, 8); ctx.fill();
        } else {
            ctx.fillRect(area.left, y - h / 2, area.width, h);
        }
        ctx.restore();
    }
};

/* 横向条形图左侧的行名：自己画，避免分类轴把中文/拼音名字裁掉 */
const vizRowLabelsPlugin = {
    id: 'vizRowLabels',
    beforeDatasetsDraw(chart) {
        const cfg = chart.options.plugins && chart.options.plugins.vizRowLabels;
        if (!cfg || !cfg.labels || !cfg.labels.length) return;
        const area = chart.chartArea;
        const yScale = chart.scales.y;
        if (!area || !yScale) return;
        const t = vizTheme();
        const ctx = chart.ctx;
        const font = cfg.font || `500 11px ${vizChartFontFamily()}`;
        ctx.save();
        ctx.font = font;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = cfg.color || t.text;
        cfg.labels.forEach((label, i) => {
            const y = yScale.getPixelForValue(i);
            if (!Number.isFinite(y) || y < area.top - 4 || y > area.bottom + 4) return;
            ctx.fillText(String(label), area.left - 10, y);
        });
        ctx.restore();
    }
};

/* 悬停某条曲线时，其余曲线淡出 */
const vizFocusPlugin = {
    id: 'vizFocus',
    afterEvent(chart, args) {
        const type = args.event && args.event.type;
        if (type === 'mouseout' || type === 'mouseleave' || type === 'blur') {
            if (chart.$vizFocusIndex != null) { chart.$vizFocusIndex = null; chart.draw(); }
        }
    },
    beforeDatasetDraw(chart, args) {
        const focus = chart.$vizFocusIndex;
        if (focus == null) return;
        if (args.index !== focus) chart.ctx.globalAlpha = 0.14;
        else chart.ctx.globalAlpha = 1;
    },
    afterDatasetDraw(chart, args) {
        if (chart.$vizFocusIndex != null) chart.ctx.globalAlpha = 1;
    }
};

/* 河流图右端球员名（带碰撞避让） */
const vizRankLabelsPlugin = {
    id: 'vizRankLabels',
    afterDatasetsDraw(chart) {
        const cfg = chart.options.plugins && chart.options.plugins.vizRankLabels;
        // 显式开启才画：柱子图等其它图表不会带入同名插件配置
        if (!cfg || cfg.enabled !== true) return;
        const area = chart.chartArea;
        if (!area) return;
        const t = vizTheme();
        const ctx = chart.ctx;
        const items = [];
        chart.data.datasets.forEach((ds, i) => {
            if (!chart.isDatasetVisible(i)) return;
            for (let j = ds.data.length - 1; j >= 0; j--) {
                const v = ds.data[j];
                if (v == null || !isFinite(v)) continue;
                const meta = chart.getDatasetMeta(i);
                const pt = meta.data[j];
                if (!pt) continue;
                items.push({ name: ds.label, color: ds.borderColor || VIZ_PALETTE[i % VIZ_PALETTE.length], x: pt.x, y: pt.y, value: v });
                break;
            }
        });
        if (!items.length) return;
        items.sort((a, b) => a.y - b.y);
        const minGap = 18;
        const topLimit = area.top + 9;
        const bottomLimit = area.bottom - 9;
        // 画布放不下就只保留名次靠前的名牌，避免最后几块挤在同一行
        const slots = Math.max(1, Math.floor((bottomLimit - topLimit) / minGap) + 1);
        const shown = items.length > slots ? items.slice(0, slots) : items;
        // 先向下推开，再整体上移，保证末端标签既不相撞也不越出绘图区
        let prev = -Infinity;
        shown.forEach(it => {
            if (it.y - prev < minGap) it.y = prev + minGap;
            prev = it.y;
        });
        const overflow = shown.length ? shown[shown.length - 1].y - bottomLimit : 0;
        if (overflow > 0) shown.forEach(it => { it.y -= overflow; });
        shown.forEach(it => { it.y = Math.min(bottomLimit, Math.max(topLimit, it.y)); });
        ctx.save();
        ctx.font = '600 11px Poppins, "Noto Sans SC", sans-serif';
        ctx.textBaseline = 'middle';
        shown.forEach(it => {
            const label = String(it.name);
            const w = ctx.measureText(label).width;
            const pillW = Math.min(w + 14, 96);
            // 贴着画布右缘右对齐，太长的名字不会画到画布外面
            const bx = Math.min(area.right + 6, chart.width - 6 - pillW);
            const by = it.y;
            // 从曲线末端引一条细虚线到右侧名牌，视觉上仍能对应
            if (it.x > area.right - 10) {
                ctx.strokeStyle = vizAlpha(it.color, 0.5);
                ctx.lineWidth = 1;
                ctx.setLineDash([3, 3]);
                ctx.beginPath();
                ctx.moveTo(Math.min(it.x, area.right - 2), it.y);
                ctx.lineTo(bx, by);
                ctx.stroke();
                ctx.setLineDash([]);
            }
            ctx.fillStyle = vizAlpha(it.color, t.dark ? 0.22 : 0.16);
            if (typeof ctx.roundRect === 'function') {
                ctx.beginPath(); ctx.roundRect(bx, by - 8, pillW, 16, 8); ctx.fill();
            } else {
                ctx.fillRect(bx, by - 8, pillW, 16);
            }
            ctx.fillStyle = it.color;
            ctx.fillText(label.length > 8 ? label.slice(0, 7) + '…' : label, bx + 7, by + 0.5);
        });
        ctx.restore();
    }
};

/* 战绩堆叠条：段内数量 + 右端胜率胶囊 */
const vizRecordStatsPlugin = {
    id: 'vizRecordStats',
    afterDatasetsDraw(chart) {
        const cfg = chart.options.plugins && chart.options.plugins.vizRecordStats;
        if (!cfg) return;
        const area = chart.chartArea;
        if (!area) return;
        const xScale = chart.scales.x;
        const yScale = chart.scales.y;
        if (!xScale || !yScale) return;
        const wins = cfg.wins || [];
        const losses = cfg.losses || [];
        const rates = cfg.rates || [];
        const t = vizTheme();
        const ctx = chart.ctx;
        ctx.save();
        ctx.font = '600 10px Poppins, "Noto Sans SC", sans-serif';
        ctx.textBaseline = 'middle';
        ctx.shadowColor = 'rgba(0, 0, 0, 0.32)';
        ctx.shadowBlur = 3;
        for (let i = 0; i < wins.length; i++) {
            const y = yScale.getPixelForValue(i);
            const x0 = xScale.getPixelForValue(0);
            const xw = xScale.getPixelForValue(wins[i]);
            const xt = xScale.getPixelForValue(wins[i] + losses[i]);
            ctx.fillStyle = '#ffffff';
            if (xw - x0 > 26) {
                ctx.textAlign = 'center';
                ctx.fillText(String(wins[i]), (x0 + xw) / 2, y);
            }
            if (xt - xw > 22) {
                ctx.textAlign = 'center';
                ctx.fillText(String(losses[i]), (xw + xt) / 2, y);
            }
            if (rates[i] != null) {
                ctx.shadowColor = 'transparent';
                ctx.shadowBlur = 0;
                const label = rates[i] + '%';
                const w = ctx.measureText(label).width + 14;
                const bx = Math.min(area.right - w, xt + 7);
                ctx.fillStyle = vizAlpha(t.dark ? '#7bbfff' : '#007bff', 0.14);
                if (typeof ctx.roundRect === 'function') {
                    ctx.beginPath(); ctx.roundRect(bx, y - 8, w, 16, 8); ctx.fill();
                } else {
                    ctx.fillRect(bx, y - 8, w, 16);
                }
                ctx.fillStyle = t.dark ? '#7bbfff' : '#007bff';
                ctx.textAlign = 'center';
                ctx.fillText(label, bx + w / 2, y + 0.5);
            }
        }
        ctx.restore();
    }
};

/* 根据当前鼠标所在曲线设置聚焦（在 data-viz.js 的 onHover 里调用） */
function vizHoverFocus(event, elements, chart) {
    if (!chart) return;
    let idx = null;
    try {
        const native = event && event.native;
        if (native) {
            const near = chart.getElementsAtEventForMode(native, 'nearest', { intersect: true }, true);
            if (near && near.length) idx = near[0].datasetIndex;
        }
    } catch (e) { /* 保持不聚焦 */ }
    if (idx == null && elements && elements.length) idx = elements[0].datasetIndex;
    chart.$vizFocusIndex = idx;
}

function vizLeaveFocus(chart) {
    if (chart) chart.$vizFocusIndex = null;
}

if (typeof Chart !== 'undefined') {
    Chart.register(vizCrosshairPlugin, vizFocusPlugin, vizRankLabelsPlugin, vizRecordStatsPlugin, vizRowBandPlugin, vizRowLabelsPlugin);
}
