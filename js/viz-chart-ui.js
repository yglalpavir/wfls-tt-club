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

/* 河流图右端球员名（带碰撞避让）
   设计要点：
   - 只给最后一个节点仍在榜的曲线贴名牌，已跌出的曲线让图例/悬停说明，避免右侧堆一排“过期”名字
   - 名牌槽宽由渲染方按最长名字动态预留，这里按可用宽度做像素级截断，不再按固定字数硬切
   - 上下双向避让，保证任意数量名牌都不重叠、不越出绘图区
   - 名牌统一右对齐：色点标身份、正文用主题文字色，浅色曲线也能看清 */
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
        const lastIndex = chart.data.labels ? chart.data.labels.length - 1 : -1;
        const items = [];
        chart.data.datasets.forEach((ds, i) => {
            if (!chart.isDatasetVisible(i)) return;
            let j = -1;
            for (let k = ds.data.length - 1; k >= 0; k--) {
                const v = ds.data[k];
                if (v != null && isFinite(v)) { j = k; break; }
            }
            if (j < 0) return;
            // 只在最后一个节点仍有名次的曲线上贴名牌
            if (cfg.onlyLast !== false && j !== lastIndex) return;
            const meta = chart.getDatasetMeta(i);
            const pt = meta.data[j];
            if (!pt) return;
            items.push({
                dsIndex: i,
                name: String(ds.label),
                color: ds.borderColor || VIZ_PALETTE[i % VIZ_PALETTE.length],
                x: pt.x, y: pt.y, value: ds.data[j]
            });
        });
        if (!items.length) return;
        // 名次越高越靠上；并列名次按数据集顺序稳定排列
        items.sort((a, b) => a.y - b.y || a.dsIndex - b.dsIndex);

        const labelH = 18;
        const minGap = labelH + 4;
        const topLimit = area.top + labelH / 2;
        const bottomLimit = area.bottom - labelH / 2;
        const slots = Math.max(1, Math.floor((bottomLimit - topLimit) / minGap) + 1);
        // 空间不够时保留名次更靠前的名牌
        const shown = items.length > slots ? items.slice(0, slots) : items;

        // 先向下推开，再从底部回推；两次都守住上下边界，任意数量都不会叠在一起
        shown.forEach(it => { it.ty = it.y; });
        let prev = -Infinity;
        shown.forEach(it => {
            it.ty = Math.max(it.ty, prev + minGap);
            prev = it.ty;
        });
        const overflow = shown[shown.length - 1].ty - bottomLimit;
        if (overflow > 0) {
            shown.forEach(it => { it.ty -= overflow; });
            for (let k = shown.length - 2; k >= 0; k--) {
                shown[k].ty = Math.min(shown[k].ty, shown[k + 1].ty - minGap);
            }
            const topOver = topLimit - shown[0].ty;
            if (topOver > 0) shown.forEach(it => { it.ty += topOver; });
        }

        ctx.save();
        ctx.font = `600 11px ${vizChartFontFamily()}`;
        ctx.textBaseline = 'middle';
        const rightEdge = chart.width - 8;
        const gutter = Math.max(56, rightEdge - area.right);
        const maxTextW = Math.max(42, gutter - 26);
        const fitText = text => {
            if (ctx.measureText(text).width <= maxTextW) return text;
            let lo = 0, hi = text.length;
            while (lo < hi) {
                const mid = Math.ceil((lo + hi) / 2);
                if (ctx.measureText(text.slice(0, mid) + '…').width <= maxTextW) lo = mid;
                else hi = mid - 1;
            }
            return lo > 0 ? text.slice(0, lo) + '…' : '…';
        };

        const focus = chart.$vizFocusIndex;
        shown.forEach(it => {
            const dimmed = focus != null && focus !== it.dsIndex;
            const label = fitText(it.name);
            const pillW = Math.ceil(ctx.measureText(label).width) + 26;
            const bx = rightEdge - pillW;
            const by = it.ty;
            ctx.globalAlpha = dimmed ? 0.22 : 1;

            // 曲线末端 → 名牌的引线，用短贝塞尔弯头，避免直线穿过别的曲线
            if (it.x < bx - 2) {
                const fromX = Math.min(it.x, area.right - 2);
                const elbowX = Math.max(fromX + 8, Math.min(bx - 8, area.right + 12));
                ctx.strokeStyle = vizAlpha(it.color, 0.42);
                ctx.lineWidth = 1;
                ctx.setLineDash([2, 3]);
                ctx.beginPath();
                ctx.moveTo(fromX, it.y);
                ctx.bezierCurveTo(elbowX, it.y, elbowX, by, bx - 2, by);
                ctx.stroke();
                ctx.setLineDash([]);
            }

            // 名牌底：主题表面色 + 曲线色描边，保证浅色曲线也清晰
            ctx.fillStyle = t.dark ? vizAlpha('#20242f', 0.94) : 'rgba(255,255,255,0.94)';
            if (typeof ctx.roundRect === 'function') {
                ctx.beginPath(); ctx.roundRect(bx, by - labelH / 2, pillW, labelH, 9); ctx.fill();
            } else {
                ctx.fillRect(bx, by - labelH / 2, pillW, labelH);
            }
            ctx.strokeStyle = vizAlpha(it.color, dimmed ? 0.28 : 0.55);
            ctx.lineWidth = 1;
            if (typeof ctx.roundRect === 'function') {
                ctx.beginPath(); ctx.roundRect(bx + 0.5, by - labelH / 2 + 0.5, pillW - 1, labelH - 1, 9); ctx.stroke();
            } else {
                ctx.strokeRect(bx + 0.5, by - labelH / 2 + 0.5, pillW - 1, labelH - 1);
            }

            // 色点 + 正文
            ctx.fillStyle = it.color;
            ctx.beginPath(); ctx.arc(bx + 9, by, 3.2, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = t.text;
            ctx.textAlign = 'left';
            ctx.fillText(label, bx + 16, by + 0.5);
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
