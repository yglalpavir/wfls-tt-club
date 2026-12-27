/* ========================================
   data-viz-chord.js - 积分流向弦图
   环上每个扇区 = 一名球员；两人之间的丝带 = 该对组合在区间内的净积分交换
   丝带由相对失分方指向相对得分方，宽度 = 双方净变化之差的一半
   ======================================== */

const CHORD_GAP = 0.018;                 // 相邻扇区之间的角度间隔（弧度）
const CHORD_W = 900, CHORD_H = 800;      // viewBox 尺寸
const CHORD_CX = 450, CHORD_CY = 400;    // 圆心
const CHORD_R_OUT = 312;                 // 环外半径
const CHORD_RING = 14;                   // 环厚
const CHORD_R_IN = CHORD_R_OUT - CHORD_RING; // 环内半径 = 丝带挂载半径
const CHORD_LABEL_R = CHORD_R_OUT + 16;  // 名字标签半径

let chordState = { topN: 12, points: 20, lastNodes: null, ready: false, window: null }; // window = {from,to}：外部指定的统计窗口，null = 按「最近 N 个数据点」推算
let chordHostBound = false;

function chordL() { return i18n[currentLang] || {}; }

/* 窄屏：环填满宽度、外圈名字改用下方色点图例（SVG 整体缩放会让文字小到看不清） */
function chordIsNarrow() {
    const host = document.getElementById('chordContainer');
    const w = host ? host.clientWidth : 0;
    return w > 0 ? w < 560 : window.innerWidth <= 768;
}

function chordEsc(v) { return escapeHtml(v == null ? '' : String(v)); }

function chordNum(v, digits) {
    const p = Math.pow(10, digits == null ? 1 : digits);
    return Math.round(v * p) / p;
}

function chordName(name) {
    const s = String(playerDisplayName(name) || name || '');
    return s.length > 12 ? s.slice(0, 11) + '…' : s;
}

function chordAngleMid(a0, a1) { return (a0 + a1) / 2; }

function chordPolar(radius, angle) {
    return [CHORD_CX + radius * Math.cos(angle), CHORD_CY + radius * Math.sin(angle)];
}

function chordFmtXY(p) { return p[0].toFixed(2) + ',' + p[1].toFixed(2); }

/* 环形扇区（外弧 → 内弧 → 闭合） */
function chordAnnulusPath(a0, a1, rIn, rOut) {
    const large = (a1 - a0) > Math.PI ? 1 : 0;
    const p1 = chordPolar(rOut, a0), p2 = chordPolar(rOut, a1);
    const p3 = chordPolar(rIn, a1), p4 = chordPolar(rIn, a0);
    return 'M' + chordFmtXY(p1) +
        ' A' + rOut + ',' + rOut + ' 0 ' + large + ',1 ' + chordFmtXY(p2) +
        ' L' + chordFmtXY(p3) +
        ' A' + rIn + ',' + rIn + ' 0 ' + large + ',0 ' + chordFmtXY(p4) + ' Z';
}

/* 丝带：源端弧 → 穿过圆心的二次曲线 → 目标端弧 → 回程曲线 */
function chordRibbonPath(a0, a1, b0, b1, r) {
    const la1 = (a1 - a0) > Math.PI ? 1 : 0;
    const la2 = (b1 - b0) > Math.PI ? 1 : 0;
    const p1 = chordPolar(r, a0), p2 = chordPolar(r, a1);
    const p3 = chordPolar(r, b0), p4 = chordPolar(r, b1);
    const c = CHORD_CX + ',' + CHORD_CY;
    return 'M' + chordFmtXY(p1) +
        ' A' + r + ',' + r + ' 0 ' + la1 + ',1 ' + chordFmtXY(p2) +
        ' Q' + c + ' ' + chordFmtXY(p3) +
        ' A' + r + ',' + r + ' 0 ' + la2 + ',1 ' + chordFmtXY(p4) +
        ' Q' + c + ' ' + chordFmtXY(p1) + ' Z';
}

/* ============ 数据：区间内每名球员的净变化 + 每对组合的净交换 ============ */

/* 「最近 N 个数据点」对应的统计窗口（左开右闭 (from, to]）。
   - 同一天的两个节点（周日快照 + 当天实时节点）算同一个数据点：否则「最近 2 个」会被同日的
     实时节点占掉名额，窗口塌成当天，而不是一周。
   - 起点不含当日：首个数据点当天的比赛已经计入该数据点本身，再算一次就重复了。
   win = { from, to } 时直接用外部窗口（周报导出按报告日取「上一周日 → 报告日」）。 */
function chordResolveWindow(points, win) {
    const tl = (typeof rankingTimeline !== 'undefined' && rankingTimeline) ? rankingTimeline : [];
    const nodesTl = tl.filter(t => t && t.time && !t.isInitial);
    if (win && win.from && win.to) {
        const from = String(win.from), to = String(win.to);
        return { from: from, to: to, count: nodesTl.filter(t => t.time >= from && t.time <= to).length };
    }
    if (!nodesTl.length) return null;

    const byDay = new Map();
    nodesTl.forEach(t => { if (!byDay.has(t.time)) byDay.set(t.time, t); });
    const days = Array.from(byDay.values()).sort((a, b) => (a.time < b.time ? -1 : a.time > b.time ? 1 : 0));
    const want = Math.max(2, Math.min(points, days.length));
    const sliced = days.slice(-want);
    let from = sliced[0].time;
    let to = getTodayStr();
    if (from > to) { const tmp = from; from = to; to = tmp; }
    return { from: from, to: to, count: sliced.length };
}

function chordCollect(from, to) {
    const deltas = new Map();   // 球员 -> 区间净变化
    const pairs = new Map();    // 'A\u0000B' -> { a, b, dA, dB, games }
    const log = (typeof scoreLogData !== 'undefined' && scoreLogData) ? scoreLogData : [];
    if (!log.length) return { deltas, pairs };

    const sorted = getSortedScoreLog(log);
    const windowRecords = sorted.filter(r => r && r['日期'] && r['日期'] > from && r['日期'] <= to && !isDoublesRecord(r));

    // 衰减权重按「区间内的比赛批次」计，跑完必须还原全局批次表
    const hasBatches = (typeof playerTypeBatches !== 'undefined');
    const prevBatches = hasBatches ? playerTypeBatches : null;
    const decayOn = (typeof SCORE_TIME_DECAY_ENABLED === 'undefined') ? true : SCORE_TIME_DECAY_ENABLED !== false;
    try {
        if (decayOn && hasBatches && typeof buildPlayerTypeBatches === 'function') {
            playerTypeBatches = buildPlayerTypeBatches(windowRecords.filter(isMatchRecord));
        }
        for (const r of windowRecords) {
            if (!isMatchRecord(r)) continue;
            const w = r['胜者'], l = r['负者'];
            if (!w || !l || w === l) continue;
            if (isPlayerHiddenName(w) || isPlayerHiddenName(l)) continue;

            let wGain = 0, lLoss = 0;
            try {
                const pts = calcMatchPointsDual(w, l, r['类型'], r['日期'], to, {}, r['赛制'], r);
                wGain = Number(pts && pts.wGain) || 0;
                lLoss = Number(pts && pts.lLoss) || 0;
            } catch (err) { continue; }

            const dW = wGain;
            const dL = -lLoss;
            if (!isFinite(dW) || !isFinite(dL)) continue;

            deltas.set(w, (deltas.get(w) || 0) + dW);
            deltas.set(l, (deltas.get(l) || 0) + dL);

            const a = String(w) < String(l) ? w : l;
            const b = a === w ? l : w;
            const key = a + '\u0000' + b;
            const pair = pairs.get(key) || { a: a, b: b, dA: 0, dB: 0, games: 0 };
            if (a === w) { pair.dA += dW; pair.dB += dL; }
            else { pair.dA += dL; pair.dB += dW; }
            pair.games++;
            pairs.set(key, pair);
        }
    } finally {
        if (hasBatches) playerTypeBatches = prevBatches;
    }
    return { deltas, pairs };
}

function chordBuildModel(points, topN, win) {
    const range = chordResolveWindow(points, win);
    if (!range) return null;
    const from = range.from, to = range.to, count = range.count;

    const collected = chordCollect(from, to);
    const deltas = collected.deltas;

    // 一对组合一条丝带：方向由「谁净变化更多」决定
    const rawLinks = [];
    collected.pairs.forEach(p => {
        const diff = (p.dA - p.dB) / 2;
        if (!isFinite(diff) || Math.abs(diff) < 0.05) return;
        rawLinks.push({
            source: diff > 0 ? p.b : p.a,
            target: diff > 0 ? p.a : p.b,
            value: Math.abs(diff),
            games: p.games
        });
    });

    if (!rawLinks.length) return { from: from, to: to, count: count, nodes: [], links: [] };

    // 先按活跃度（流入 + 流出）排名，只保留前 topN 名球员
    const totals = new Map();
    for (const l of rawLinks) {
        const s = totals.get(l.source) || { in: 0, out: 0 };
        s.out += l.value; totals.set(l.source, s);
        const t = totals.get(l.target) || { in: 0, out: 0 };
        t.in += l.value; totals.set(l.target, t);
    }
    const ranked = Array.from(totals.entries())
        .sort((x, y) => (y[1].in + y[1].out) - (x[1].in + x[1].out) || String(x[0]).localeCompare(String(y[0])));
    const keep = new Set(ranked.slice(0, Math.max(3, topN)).map(e => e[0]));

    const links = rawLinks.filter(l => keep.has(l.source) && keep.has(l.target));
    const nodes = [];
    const byName = new Map();
    for (const l of links) {
        for (const side of ['source', 'target']) {
            const nm = l[side];
            let node = byName.get(nm);
            if (!node) {
                node = { name: nm, in: 0, out: 0, delta: deltas.get(nm) || 0 };
                byName.set(nm, node);
                nodes.push(node);
            }
            if (side === 'source') node.out += l.value;
            else node.in += l.value;
        }
    }
    nodes.sort((x, y) => (y.in + y.out) - (x.in + x.out));
    return { from: from, to: to, count: count, nodes: nodes, links: links };
}

/* ============ 布局：扇区角度 + 每条丝带两端的切片 ============ */

function chordLayout(model) {
    const nodes = model.nodes;
    if (!nodes.length) return nodes;
    const total = nodes.reduce((s, n) => s + n.in + n.out, 0) || 1;
    const gap = nodes.length > 1 ? CHORD_GAP : 0;
    const avail = Math.PI * 2 - gap * nodes.length;

    let cursor = -Math.PI / 2;
    for (const n of nodes) {
        const span = (n.in + n.out) / total * avail;
        n.start = cursor;
        n.end = cursor + span;
        n.mid = (n.start + n.end) / 2;
        const outShare = (n.in + n.out) > 0 ? n.out / (n.in + n.out) : 0;
        n.outStart = n.start;
        n.outEnd = n.start + span * outShare;
        n.inStart = n.outEnd;
        n.inEnd = n.end;
        n.outLinks = [];
        n.inLinks = [];
        cursor = n.end + gap;
    }

    const byName = new Map(nodes.map(n => [n.name, n]));
    for (const l of model.links) {
        byName.get(l.source).outLinks.push(l);
        byName.get(l.target).inLinks.push(l);
    }

    for (const n of nodes) {
        // 按对端扇区中心角排序，减少丝带交叉
        n.outLinks.sort((x, y) => byName.get(x.target).mid - byName.get(y.target).mid);
        n.inLinks.sort((x, y) => byName.get(x.source).mid - byName.get(y.source).mid);

        let cur = n.outStart;
        const outSpan = n.outEnd - n.outStart;
        for (const l of n.outLinks) {
            const w = n.out > 0 ? (l.value / n.out) * outSpan : 0;
            l.sourceA0 = cur;
            l.sourceA1 = cur + w;
            cur += w;
        }
        cur = n.inStart;
        const inSpan = n.inEnd - n.inStart;
        for (const l of n.inLinks) {
            const w = n.in > 0 ? (l.value / n.in) * inSpan : 0;
            l.targetA0 = cur;
            l.targetA1 = cur + w;
            cur += w;
        }
    }
    return nodes;
}

/* ============ 渲染 ============ */

function renderChordViz() {
    const host = document.getElementById('chordContainer');
    if (!host) return;

    const L = chordL();
    const model = chordBuildModel(chordState.points, chordState.topN, chordState.window);

    if (!model || !model.nodes.length) {
        chordState.lastNodes = null;
        host.innerHTML = '<div class="compare-placeholder"><i class="fa-solid fa-circle-nodes"></i><p>' +
            chordEsc(L.data_viz_chord_empty || '') + '</p></div>';
        return;
    }

    const nodes = chordLayout(model);
    const nodeMap = {};
    for (const n of nodes) nodeMap[n.name] = n;
    chordState.lastNodes = nodeMap;
    const narrow = chordIsNarrow();
    const colorOf = new Map();
    nodes.forEach((n, i) => colorOf.set(n.name, CHART_COLORS[i % CHART_COLORS.length]));

    const maxValue = model.links.reduce((m, l) => Math.max(m, l.value), 0);
    const bigLinks = model.links.slice().sort((a, b) => b.value - a.value).slice(0, 8);
    const ioLinks = new Set(bigLinks.filter(l => l.value >= maxValue * 0.35));

    const defs = [];
    const ribbons = [];
    model.links.forEach((l, i) => {
        const gid = 'chord-grad-' + i;
        const sMid = chordAngleMid(l.sourceA0, l.sourceA1);
        const tMid = chordAngleMid(l.targetA0, l.targetA1);
        const gp1 = chordPolar(CHORD_R_IN * 0.45, sMid);
        const gp2 = chordPolar(CHORD_R_IN * 0.45, tMid);
        defs.push('<linearGradient id="' + gid + '" gradientUnits="userSpaceOnUse" x1="' + gp1[0].toFixed(2) +
            '" y1="' + gp1[1].toFixed(2) + '" x2="' + gp2[0].toFixed(2) + '" y2="' + gp2[1].toFixed(2) + '">' +
            '<stop offset="0" stop-color="' + colorOf.get(l.source) + '"/>' +
            '<stop offset="1" stop-color="' + colorOf.get(l.target) + '"/></linearGradient>');

        ribbons.push('<path class="chord-ribbon" data-chord-link="1" data-source="' + chordEsc(l.source) +
            '" data-target="' + chordEsc(l.target) + '" data-value="' + chordNum(l.value, 2) +
            '" data-games="' + l.games + '" d="' +
            chordRibbonPath(l.sourceA0, l.sourceA1, l.targetA0, l.targetA1, CHORD_R_IN) +
            '" fill="url(#' + gid + ')"></path>');
    });

    const rings = [];
    const labels = [];
    const ioLabels = [];

    nodes.forEach(n => {
        const color = colorOf.get(n.name);
        const parts = [];
        if (n.out > 0) {
            parts.push('<path class="chord-arc" d="' + chordAnnulusPath(n.outStart, n.outEnd, CHORD_R_IN, CHORD_R_OUT) +
                '" fill="' + color + '"></path>');
        }
        if (n.in > 0) {
            parts.push('<path class="chord-arc" d="' + chordAnnulusPath(n.inStart, n.inEnd, CHORD_R_IN, CHORD_R_OUT) +
                '" fill="' + color + '" fill-opacity="0.45"></path>');
        }
        const cosv = Math.cos(n.mid);
        const anchor = cosv > 0.18 ? 'start' : (cosv < -0.18 ? 'end' : 'middle');
        const lp = chordPolar(CHORD_LABEL_R, n.mid);
        if (!narrow) {
            labels.push('<text class="chord-label chord-node" data-chord-node="1" data-name="' + chordEsc(n.name) +
                '" x="' + lp[0].toFixed(1) + '" y="' + (lp[1] + 4).toFixed(1) +
                '" text-anchor="' + anchor + '">' + chordEsc(chordName(n.name)) + '</text>');
        }
        rings.push('<g class="chord-node" data-chord-node="1" data-name="' + chordEsc(n.name) + '">' + parts.join('') + '</g>');
    });

    ioLinks.forEach(l => {
        const sMid = chordAngleMid(l.sourceA0, l.sourceA1);
        const tMid = chordAngleMid(l.targetA0, l.targetA1);
        const sp = chordPolar(CHORD_R_IN - 13, sMid);
        const tp = chordPolar(CHORD_R_IN - 13, tMid);
        const ioSize = narrow ? ' font-size="17"' : '';
        ioLabels.push('<text class="chord-io"' + ioSize + ' x="' + sp[0].toFixed(1) + '" y="' + (sp[1] + 3).toFixed(1) +
            '" text-anchor="middle">' + chordEsc(L.data_viz_chord_out || '出') + '</text>');
        ioLabels.push('<text class="chord-io"' + ioSize + ' x="' + tp[0].toFixed(1) + '" y="' + (tp[1] + 3).toFixed(1) +
            '" text-anchor="middle">' + chordEsc(L.data_viz_chord_in || '入') + '</text>');
    });

    const viewBox = narrow ? '110 62 680 676' : ('0 0 ' + CHORD_W + ' ' + CHORD_H);
    const svg = '<svg class="chord-svg" viewBox="' + viewBox + '" role="img" aria-label="' +
        chordEsc(L.data_viz_chord_title || '') + '">' +
        '<defs>' + defs.join('') + '</defs>' +
        '<g class="chord-ribbons">' + ribbons.join('') + '</g>' +
        '<g class="chord-rings">' + rings.join('') + '</g>' +
        '<g class="chord-labels">' + labels.join('') + '</g>' +
        '<g class="chord-io-labels">' + ioLabels.join('') + '</g>' +
        '</svg>';

    const rangeText = formatNodeDate(model.from) + ' – ' + formatNodeDate(model.to);
    const meta = '<div class="chord-meta">' +
        '<span class="chord-range">' + chordEsc(rangeText) + '</span>' +
        '<span class="chord-hint">' + chordEsc(L.data_viz_chord_hint || '') + '</span>' +
        '</div>';

    const chips = nodes.map(n => ({ name: n.name, delta: n.delta }))
        .sort((a, b) => b.delta - a.delta)
        .map(c => {
            const v = chordNum(c.delta, 1);
            const cls = v > 0.05 ? 'is-up' : (v < -0.05 ? 'is-down' : 'is-flat');
            const sign = v > 0 ? '+' : '';
            return '<span class="chord-chip ' + cls + '">' +
                '<i class="chord-dot" style="background:' + colorOf.get(c.name) + '"></i>' +
                chordEsc(chordName(c.name)) + '<b>' + sign + v + '</b></span>';
        }).join('');
    const chipRow = '<div class="chord-chips">' + chips + '</div>';

    host.innerHTML = meta + svg + chipRow + '<div class="chord-tooltip" hidden></div>';
}

/* ============ 悬停高亮 + 提示气泡 ============ */

function chordHighlight(host, nameA, nameB) {
    host.querySelectorAll('.chord-ribbon').forEach(el => {
        const s = el.getAttribute('data-source');
        const t = el.getAttribute('data-target');
        const hot = nameA == null ? false :
            (nameB == null ? (s === nameA || t === nameA) : ((s === nameA && t === nameB) || (s === nameB && t === nameA)));
        el.classList.toggle('is-hot', hot);
        el.classList.toggle('is-dim', nameA != null && !hot);
    });
    host.querySelectorAll('.chord-node').forEach(el => {
        const nm = el.getAttribute('data-name');
        const hot = nameA == null ? false :
            (nameB == null ? nm === nameA : (nm === nameA || nm === nameB));
        el.classList.toggle('is-hot', hot);
        el.classList.toggle('is-dim', nameA != null && !hot);
    });
}

function chordTipEl(host) { return host.querySelector('.chord-tooltip'); }

function chordPlaceTip(host, e) {
    const tip = chordTipEl(host);
    if (!tip) return;
    const rect = host.getBoundingClientRect();
    let x = e.clientX - rect.left + 16;
    let y = e.clientY - rect.top + 16;
    const tw = tip.offsetWidth || 160;
    const th = tip.offsetHeight || 60;
    if (x + tw > rect.width - 8) x = e.clientX - rect.left - tw - 14;
    if (y + th > rect.height - 8) y = e.clientY - rect.top - th - 14;
    tip.style.left = Math.max(6, x) + 'px';
    tip.style.top = Math.max(6, y) + 'px';
}

function chordShowTip(host, e, html) {
    const tip = chordTipEl(host);
    if (!tip) return;
    tip.innerHTML = html;
    tip.hidden = false;
    chordPlaceTip(host, e);
}

function chordHideTip(host) {
    const tip = chordTipEl(host);
    if (tip) tip.hidden = true;
}

function chordBindHost(host) {
    if (chordHostBound) return;
    chordHostBound = true;

    host.addEventListener('mousemove', e => {
        const tip = chordTipEl(host);
        if (tip && !tip.hidden) chordPlaceTip(host, e);
    });

    host.addEventListener('mouseover', e => {
        const L = chordL();
        const t = e.target;
        if (!t || typeof t.closest !== 'function') return;

        const linkEl = t.closest('.chord-ribbon');
        if (linkEl) {
            const s = linkEl.getAttribute('data-source');
            const d = linkEl.getAttribute('data-target');
            const value = parseFloat(linkEl.getAttribute('data-value')) || 0;
            const games = parseInt(linkEl.getAttribute('data-games'), 10) || 0;
            chordHighlight(host, s, d);
            chordShowTip(host, e,
                '<div class="chord-tip-head">' + chordEsc(chordName(s)) +
                ' <span class="chord-tip-arrow">→</span> ' + chordEsc(chordName(d)) + '</div>' +
                '<div class="chord-tip-meta">' + chordEsc(L.data_viz_chord_net || '') +
                ' <b class="chord-tip-val">+' + chordNum(value, 1) + '</b> ' +
                chordEsc(L.data_viz_chord_points || '') + ' · ' + games + ' ' +
                chordEsc(L.data_viz_chord_games || '') + '</div>');
            return;
        }

        const nodeEl = t.closest('.chord-node');
        if (nodeEl) {
            const nm = nodeEl.getAttribute('data-name');
            const node = chordState.lastNodes && chordState.lastNodes[nm];
            chordHighlight(host, nm, null);
            const net = node ? (node.in - node.out) : 0;
            chordShowTip(host, e,
                '<div class="chord-tip-head">' + chordEsc(chordName(nm)) + '</div>' +
                '<div class="chord-tip-meta">' + chordEsc(L.data_viz_chord_out || '') + ' ' + chordNum(node ? node.out : 0, 1) +
                ' · ' + chordEsc(L.data_viz_chord_in || '') + ' ' + chordNum(node ? node.in : 0, 1) +
                '<br>' + chordEsc(L.data_viz_chord_net || '') + ' <b class="chord-tip-val">' +
                (net > 0 ? '+' : '') + chordNum(net, 1) + '</b></div>');
            return;
        }

        chordHighlight(host, null, null);
        chordHideTip(host);
    });

    host.addEventListener('mouseleave', () => {
        chordHighlight(host, null, null);
        chordHideTip(host);
    });

    let narrowNow = chordIsNarrow();
    window.addEventListener('resize', () => {
        const next = chordIsNarrow();
        if (next === narrowNow) return;
        narrowNow = next;
        renderChordViz();
    });
}

/* ============ 入口 ============ */

function initChordViz() {
    const host = document.getElementById('chordContainer');
    if (!host) return;
    if (!rankingTimeline || !rankingTimeline.length) return;

    chordState.points = parseInt(document.getElementById('chordDataCount') && document.getElementById('chordDataCount').value) || 20;
    chordState.topN = parseInt(document.getElementById('chordTopN') && document.getElementById('chordTopN').value) || 12;

    chordBindHost(host);
    renderChordViz();
    chordState.ready = true;

    const countEl = document.getElementById('chordDataCount');
    if (countEl) {
        countEl.addEventListener('change', () => {
            chordState.points = clampInt(countEl.value, 2, 200);
            countEl.value = chordState.points;
            chordState.window = null;   // 手动改数据点数 = 回到按数据点推算
            renderChordViz();
        });
    }
    const topEl = document.getElementById('chordTopN');
    if (topEl) {
        topEl.addEventListener('change', () => {
            chordState.topN = clampInt(topEl.value, 3, 20);
            topEl.value = chordState.topN;
            renderChordViz();
        });
    }
}

/* 外部指定统计窗口（周报导出用）：win = { from, to }，窗口为 (from, to]；传 null 恢复按数据点推算 */
function chordSetWindow(win) {
    chordState.window = (win && win.from && win.to) ? { from: String(win.from), to: String(win.to) } : null;
    if (chordState.ready) renderChordViz();
}

function dataVizChordReapplyI18n() {
    if (!chordState.ready) return;
    if (!document.getElementById('chordContainer')) return;
    renderChordViz();
}
