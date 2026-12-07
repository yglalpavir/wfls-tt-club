/* ========================================
   race_share_core.js - 积分占比动态竞速的共用引擎（圆形 Voronoi 面积图）

   社团数据可视化（Top 15）与 WTT 数据可视化（Top 20）共用这一份实现：
   每个页面用 createRaceShareRunner(cfg) 造一个实例，cfg 只描述「数据从哪来、
   颜色怎么取、文案用哪些 key」，几何、布局、绘制、动画、图例都在这里。

   图形本身：每一帧取当时的前 N 名，把积分先做一次平滑的单调放大，再换算成占比，
   用「面积 ∝ 占比」的圆形 Voronoi 拼接图呈现，随时间连续变形。

   为什么需要先放大积分：积分本身差距很小（前 15 名往往只差几十上百分），
   直接算占比就是十几个几乎等大的扇形，看不出强弱。变换
     t = (score - lo) / span        每帧内归一化到 0..1
     w = e^(k·t)                    平滑单调放大，k 随人数轻微缩放（见 frameShares）
   指数放大的是"本来就有"的分差：分差越大的那一档，面积差越明显；分差相同的
   两个人占比也相同，不会退化成只按名次排队。

   布局：加性加权 Voronoi（power diagram）。给每个站点一个权重 w_i，单元 i 为
     { x : |x-p_i|² - w_i ≤ |x-p_j|² - w_j }
   的半平面交（再裁到单位圆内）。每帧只做一次「面积误差 → 权重修正」+ 轻微
   Lloyd 松弛，让单元面积向目标占比收敛，于是形变是连续的，而不是重新随机布局。
   站点集合取整条时间线上进过前 N 的并集：淡出/淡入靠权重自然收缩/生长，
   不会因为榜单换人而整体重排。

   图例：画布旁边一列与时间线同步的名次榜（名次 / 色点 / 姓名 / 占比 / 积分），
   行用 absolute + translateY 过渡，换帧时整列平滑换位；悬停图例行会高亮对应单元。
   ======================================== */

const RACE_SHARE_K = 4.0;               // 放大强度：满员时的指数；人数少时按 sqrt 缩放（见 frameShares）
const RACE_SHARE_GAIN = 0.6;            // 面积误差 → 权重修正的步长
const RACE_SHARE_LLOYD = 0.08;          // 站点向单元质心松弛的比例（让单元更紧凑）
const RACE_SHARE_TAU_MS = 224;          // 占比的指数平滑时间常数（与 Bar Race 一致）
const RACE_SHARE_SCORE_TAU_MS = 150;    // 细胞里积分数字的平滑时间常数（比占比快一拍）
const RACE_SHARE_W_MIN = -0.6;          // 权重下限：足够小，让离榜单元完全收缩
const RACE_SHARE_W_MAX = 0.6;
const RACE_SHARE_SETTLE_MS = 420;       // 目标达成后再走多久的松弛，然后停掉 RAF
const RACE_SHARE_VCUT = 0.0006;         // 面积占比低于此值的单元不画（已收缩干净）
const RACE_SHARE_APPEAR_MS = 620;       // 切换到本图时的入场（整体轻微放大 + 淡入）
const RACE_SHARE_RING = 'rgba(77,163,255,0.86)';   // 榜首单元的描边色
const RACE_SHARE_RING_DARK = 'rgba(120,190,255,0.95)';

/* ---------------- 几何小工具（单位圆坐标系） ---------------- */

function raceShareClamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }

function raceShareDiscPolygon(n) {
    const pts = [];
    for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        pts.push([Math.cos(a), Math.sin(a)]);
    }
    return pts;
}

// Sutherland–Hodgman：保留 n·x ≤ c 的部分
function raceShareClipHalf(poly, nx, ny, c) {
    const out = [];
    const eps = 1e-9;
    for (let i = 0; i < poly.length; i++) {
        const a = poly[i];
        const b = poly[(i + 1) % poly.length];
        const da = nx * a[0] + ny * a[1] - c;
        const db = nx * b[0] + ny * b[1] - c;
        if (da <= eps) out.push(a);
        if ((da < -eps && db > eps) || (da > eps && db < -eps)) {
            const t = da / (da - db);
            out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
        }
    }
    return out;
}

function raceSharePolyArea(poly) {
    let s = 0;
    for (let i = 0; i < poly.length; i++) {
        const a = poly[i], b = poly[(i + 1) % poly.length];
        s += a[0] * b[1] - b[0] * a[1];
    }
    return Math.abs(s) / 2;
}

function raceSharePolyCentroid(poly) {
    let cx = 0, cy = 0, A = 0;
    for (let i = 0; i < poly.length; i++) {
        const a = poly[i], b = poly[(i + 1) % poly.length];
        const cr = a[0] * b[1] - b[0] * a[1];
        cx += (a[0] + b[0]) * cr;
        cy += (a[1] + b[1]) * cr;
        A += cr;
    }
    if (Math.abs(A) < 1e-12) return null;
    return [cx / (3 * A), cy / (3 * A)];
}

function raceSharePolyPerimeter(poly) {
    let s = 0;
    for (let i = 0; i < poly.length; i++) {
        const a = poly[i], b = poly[(i + 1) % poly.length];
        s += Math.hypot(b[0] - a[0], b[1] - a[1]);
    }
    return s;
}

function raceShareHexToHsl(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
    if (!m) return [210, 0.5];
    const v = parseInt(m[1], 16);
    const r = ((v >> 16) & 255) / 255, g = ((v >> 8) & 255) / 255, b = (v & 255) / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    const l = (max + min) / 2;
    let h = 210, s = 0;
    if (max !== min) {
        const d = max - min;
        s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
        if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
        else if (max === g) h = ((b - r) / d + 2) * 60;
        else h = ((r - g) / d + 4) * 60;
    }
    return [h, s];
}

// 深色底 + 白字在高饱和色块上会糊：压成马赛克用的浅色调，浅色块 + 深色字更清楚
function raceSharePastelColors(base, dark) {
    const out = {};
    const sat = dark ? 42 : 52;
    const light = dark ? 56 : 74;
    for (const name of Object.keys(base || {})) {
        const hs = raceShareHexToHsl(base[name]);
        out[name] = 'hsl(' + hs[0].toFixed(1) + ', ' + sat + '%, ' + light + '%)';
    }
    return out;
}

function raceShareTextColor(css) {
    const s = String(css || '');
    const mh = /hsl\(\s*[\d.]+\s*,\s*[\d.]+%\s*,\s*([\d.]+)%\s*\)/i.exec(s);
    if (mh) return parseFloat(mh[1]) > 59 ? '#161a26' : '#ffffff';
    const m = /^#?([0-9a-f]{6})$/i.exec(s);
    if (!m) return '#ffffff';
    const v = parseInt(m[1], 16);
    const r = (v >> 16) & 255, g = (v >> 8) & 255, b = v & 255;
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    return lum > 152 ? '#161a26' : '#ffffff';
}

function raceSharePath(ctx, poly, cx, cy, R) {
    ctx.moveTo(cx + poly[0][0] * R, cy + poly[0][1] * R);
    for (let i = 1; i < poly.length; i++) {
        ctx.lineTo(cx + poly[i][0] * R, cy + poly[i][1] * R);
    }
    ctx.closePath();
}

// 单元在指定高度处的水平交段（凸多边形与一条水平线至多两个交点）
function raceShareHorizSpan(poly, y) {
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < poly.length; i++) {
        const a = poly[i], b = poly[(i + 1) % poly.length];
        if ((a[1] - y) * (b[1] - y) > 0) continue;
        if (Math.abs(b[1] - a[1]) < 1e-12) continue;
        const t = (y - a[1]) / (b[1] - a[1]);
        if (t < 0 || t > 1) continue;
        const x = a[0] + (b[0] - a[0]) * t;
        if (x < lo) lo = x;
        if (x > hi) hi = x;
    }
    return hi > lo ? [lo, hi] : null;
}

// 舞台中央的空状态提示：排名竞速与占比竞速共用同一个提示节点
function raceShareToggleEmptyHint(emptyHintId, stageSelector, empty) {
    const el = emptyHintId ? document.getElementById(emptyHintId) : null;
    if (el) el.hidden = !empty;
    const stage = stageSelector ? document.querySelector(stageSelector) : null;
    if (stage) stage.classList.toggle('is-empty', !!empty);
}

/* ---------------- 实例工厂 ---------------- */

function createRaceShareRunner(cfg) {
    const R = {
        cfg: cfg,
        initialized: false,
        mode: 'rank',              // rank = Bar Chart Race / share = 本图
        canvas: null,
        ctx: null,
        size: 0,                   // 画布 CSS 边长（px）
        dpr: 1,
        sites: [],
        siteMap: new Map(),
        colors: {},
        shareCache: new Map(),
        disc: null,
        targetFrame: -1,
        rafId: null,
        lastTs: null,
        settleMs: 0,
        appear: 1,
        empty: false,
        bg: '#ffffff',
        dark: false,
        hover: null,
        tooltip: null,
        legendEl: null,
        legendTrack: null,
        legendRows: new Map()
    };

    /* ---------- 站点与目标占比 ---------- */

    R.buildSites = function () {
        const total = cfg.timelineCount ? cfg.timelineCount() : 0;
        const seen = new Set();
        for (let i = 0; i < total; i++) {
            const frame = cfg.getFrame(i);
            if (!frame || !frame.items) continue;
            for (const it of frame.items) seen.add(it.name);
        }
        const names = Array.from(seen).sort((a, b) => a.localeCompare(b, 'zh-Hans-CN'));
        R.colors = raceSharePastelColors(cfg.colorMap ? cfg.colorMap() : {}, R.dark);
        const n = Math.max(1, names.length);
        R.sites = names.map((name, i) => {
            const r = Math.sqrt((i + 0.5) / n) * 0.8;
            const a = i * 2.399963229728653;   // 黄金角
            return {
                name,
                x: r * Math.cos(a),
                y: r * Math.sin(a),
                w: 0,
                color: R.colors[name] || '#9ec5ff',
                target: 0,
                share: 0,
                scoreTarget: null,      // 当前节点榜单里的积分
                scoreShown: null,       // 标签上显示的积分（指数平滑，换帧时数字滚动）
                rank: 0,                // 当前节点名次（图例与提示用）
                cell: null,
                area: 0,
                perimeter: 0,
                centroid: null,
                inradius: 0
            };
        });
        R.siteMap = new Map(R.sites.map(s => [s.name, s]));
        R.shareCache.clear();
    };

    // 主题/语言切换后重取颜色（社团按球员色、WTT 按协会色）
    R.recolor = function () {
        if (!R.initialized) return;
        R.colors = raceSharePastelColors(cfg.colorMap ? cfg.colorMap() : {}, R.dark);
        for (const st of R.sites) {
            if (R.colors[st.name]) st.color = R.colors[st.name];
        }
        if (R.legendRows) {
            for (const [name, row] of R.legendRows) {
                const st = R.siteMap.get(name);
                const dot = row.querySelector('.viz-share-legend-dot');
                if (dot && st) dot.style.background = st.color;
            }
        }
    };

    // 放大函数：每帧先把积分归一化到 0..1，再取指数 w = e^(k·t)。
    // 指数 k 随人数轻微缩放（满员时 = RACE_SHARE_K），人数少时按 sqrt 收窄，
    // 否则 3~4 人的早期节点会出现「第一名占七成」的过度夸张。
    R.frameShares = function (frameIndex) {
        const cached = R.shareCache.get(frameIndex);
        if (cached) return cached;
        const map = new Map();
        const frame = cfg.getFrame(frameIndex);
        R.shareCache.set(frameIndex, map);
        const items = frame && frame.items ? frame.items : [];
        if (!items.length) return map;
        let lo = Infinity, hi = -Infinity;
        for (const it of items) {
            if (it.score < lo) lo = it.score;
            if (it.score > hi) hi = it.score;
        }
        const span = Math.max(hi - lo, 1e-9);
        const n = items.length;
        const topN = Math.max(2, cfg.topN || 15);
        const k = RACE_SHARE_K * Math.sqrt(Math.max(0, n - 1) / (topN - 1));
        let sum = 0;
        const weights = items.map(it => {
            const t = (it.score - lo) / span;
            const w = Math.exp(k * t);
            sum += w;
            return w;
        });
        if (!(sum > 0)) return map;
        items.forEach((it, i) => map.set(it.name, weights[i] / sum));
        return map;
    };

    /* ---------- 布局：加权 Voronoi + 面积修正 ---------- */

    R.computeCells = function () {
        const sites = R.sites;
        const n = sites.length;
        const disc = R.disc || (R.disc = raceShareDiscPolygon(128));
        for (let i = 0; i < n; i++) {
            const pi = sites[i];
            let poly = disc;
            for (let j = 0; j < n; j++) {
                if (j === i) continue;
                const pj = sites[j];
                const nx = pj.x - pi.x;
                const ny = pj.y - pi.y;
                if (Math.abs(nx) < 1e-12 && Math.abs(ny) < 1e-12) continue;
                const c = (((pj.x * pj.x + pj.y * pj.y) - pj.w) - ((pi.x * pi.x + pi.y * pi.y) - pi.w)) / 2;
                poly = raceShareClipHalf(poly, nx, ny, c);
                if (poly.length < 3) { poly = null; break; }
            }
            const st = sites[i];
            st.cell = poly;
            if (!poly) { st.area = 0; st.perimeter = 0; st.centroid = null; st.inradius = 0; continue; }
            const A = raceSharePolyArea(poly);
            const P = raceSharePolyPerimeter(poly);
            st.area = A;
            st.perimeter = P;
            st.centroid = raceSharePolyCentroid(poly);
            // 内切圆半径估算：A = r·P/2
            st.inradius = P > 1e-9 ? (2 * A) / P : 0;
        }
    };

    // 一次迭代：按面积误差修正权重（让单元面积趋近 share×π），并轻微 Lloyd 松弛
    R.step = function () {
        R.computeCells();
        for (const st of R.sites) {
            if (!st.cell) {
                // 单元被完全压制时也要能重新长出来：目标非 0 就抬权重，否则继续收缩
                if (st.share > 0.0002) st.w = Math.min(RACE_SHARE_W_MAX, st.w + 0.02);
                else st.w = Math.max(RACE_SHARE_W_MIN, st.w - 0.01);
                continue;
            }
            // 已经没有份额的单元：直接压权重（按面积误差收敛在 0 附近会停在细条上）
            if (st.share < 0.001) {
                st.w = Math.max(RACE_SHARE_W_MIN, st.w - 0.04);
                continue;
            }
            const target = st.share * Math.PI;
            const per = Math.max(st.perimeter, 1e-3);
            const dw = RACE_SHARE_GAIN * (target - st.area) / per * 2 * Math.sqrt(Math.max(st.area, 0.004));
            st.w = raceShareClamp(st.w + dw, RACE_SHARE_W_MIN, RACE_SHARE_W_MAX);
            if (RACE_SHARE_LLOYD > 0 && st.centroid && st.area > 1e-4) {
                st.x += (st.centroid[0] - st.x) * RACE_SHARE_LLOYD;
                st.y += (st.centroid[1] - st.y) * RACE_SHARE_LLOYD;
                const r = Math.hypot(st.x, st.y);
                if (r > 0.94) { st.x *= 0.94 / r; st.y *= 0.94 / r; }
            }
        }
    };

    /* ---------- 画布大小 / 主题 ---------- */

    R.resize = function () {
        const cv = R.canvas;
        if (!cv) return;
        const wrap = cv.parentElement;
        const w = wrap ? wrap.clientWidth : 0;
        const size = Math.max(0, Math.round(w));
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        if (size === R.size && dpr === R.dpr && cv.width) { R.readTheme(); return; }
        R.size = size;
        R.dpr = dpr;
        cv.width = Math.round(size * dpr);
        cv.height = Math.round(size * dpr);
        R.readTheme();
    };

    // 卡片底色（分隔线用）与明暗判断：主题切换后需要重新读取
    R.readTheme = function () {
        const stage = cfg.stageSelector ? document.querySelector(cfg.stageSelector) : null;
        const cs = stage ? getComputedStyle(stage) : null;
        const darkNow = document.documentElement.classList.contains('dark-mode');
        const changed = darkNow !== R.dark;
        R.dark = darkNow;
        R.bg = (cs && cs.backgroundColor && cs.backgroundColor !== 'rgba(0, 0, 0, 0)')
            ? cs.backgroundColor
            : (R.dark ? '#1a1d28' : '#ffffff');
        if (changed && R.initialized) R.recolor();
    };

    R.clear = function () {
        if (!R.ctx || !R.size) return;
        R.ctx.setTransform(R.dpr, 0, 0, R.dpr, 0, 0);
        R.ctx.clearRect(0, 0, R.size, R.size);
    };

    /* ---------- 绘制 ---------- */

    R.draw = function () {
        const ctx = R.ctx;
        const size = R.size;
        if (!ctx || !size) return;
        if (R.empty) { R.clear(); return; }
        ctx.setTransform(R.dpr, 0, 0, R.dpr, 0, 0);
        ctx.clearRect(0, 0, size, size);

        const cx = size / 2;
        const cy = size / 2;
        const dark = R.dark;
        // 入场：整体轻微放大 + 淡入（easeOutCubic），只在切到本图/重绘时跑一次
        const appear = raceShareClamp(R.appear, 0, 1);
        const ease = 1 - Math.pow(1 - appear, 3);
        const R0 = (size / 2 - 6) * (0.9 + 0.1 * ease);
        const total = Math.PI;

        ctx.globalAlpha = 0.2 + 0.8 * ease;

        // 0) 夜间模式的柔光底：让浅色块从深色卡片里"浮"出来
        if (dark) {
            const glow = ctx.createRadialGradient(cx, cy, R0 * 0.5, cx, cy, R0 * 1.12);
            glow.addColorStop(0, 'rgba(77,163,255,0.13)');
            glow.addColorStop(1, 'rgba(77,163,255,0)');
            ctx.fillStyle = glow;
            ctx.beginPath();
            ctx.arc(cx, cy, R0 * 1.12, 0, Math.PI * 2);
            ctx.fill();
        }

        // 1) 填充
        for (const st of R.sites) {
            if (!st.cell || st.cell.length < 3) continue;
            if (st.area / total < RACE_SHARE_VCUT) continue;
            ctx.beginPath();
            raceSharePath(ctx, st.cell, cx, cy, R0);
            ctx.fillStyle = st.color;
            ctx.fill();
        }

        // 2) 分隔线（卡片底色，形成马赛克缝隙）
        ctx.lineWidth = 1.6;
        ctx.lineJoin = 'round';
        ctx.strokeStyle = R.bg;
        for (const st of R.sites) {
            if (!st.cell || st.cell.length < 3) continue;
            if (st.area / total < RACE_SHARE_VCUT) continue;
            ctx.beginPath();
            raceSharePath(ctx, st.cell, cx, cy, R0);
            ctx.stroke();
        }

        // 3) 外沿细环，收住整张图的轮廓
        ctx.beginPath();
        ctx.arc(cx, cy, R0, 0, Math.PI * 2);
        ctx.lineWidth = 1.2;
        ctx.strokeStyle = dark ? 'rgba(255,255,255,0.18)' : 'rgba(20,30,50,0.10)';
        ctx.stroke();

        // 4) 榜首：品牌蓝细描边，一眼看出谁的面积最大
        let leader = null;
        for (const st of R.sites) {
            if (!st.cell || st.cell.length < 3) continue;
            if (st.area / total < RACE_SHARE_VCUT) continue;
            if (!leader || st.area > leader.area) leader = st;
        }
        if (leader && leader.area / total >= 0.02) {
            ctx.beginPath();
            raceSharePath(ctx, leader.cell, cx, cy, R0);
            ctx.lineWidth = 2;
            ctx.strokeStyle = dark ? RACE_SHARE_RING_DARK : RACE_SHARE_RING;
            ctx.stroke();
        }

        // 5) 悬停高亮：单元轻微「抬起」（向外放大一点点 + 投影）再提亮描边
        if (R.hover && R.hover.cell && R.hover.cell.length >= 3) {
            const grow = 1.012;
            ctx.save();
            ctx.translate(cx, cy);
            ctx.scale(grow, grow);
            ctx.translate(-cx, -cy);
            ctx.beginPath();
            raceSharePath(ctx, R.hover.cell, cx, cy, R0);
            ctx.shadowColor = dark ? 'rgba(0,0,0,0.55)' : 'rgba(16,24,40,0.22)';
            ctx.shadowBlur = 16;
            ctx.shadowOffsetY = 3;
            ctx.fillStyle = dark ? 'rgba(255,255,255,0.18)' : 'rgba(255,255,255,0.30)';
            ctx.fill();
            ctx.shadowColor = 'transparent';
            ctx.shadowBlur = 0;
            ctx.shadowOffsetY = 0;
            ctx.lineWidth = 2.4;
            ctx.strokeStyle = dark ? 'rgba(255,255,255,0.95)' : 'rgba(16,24,40,0.72)';
            ctx.stroke();
            ctx.restore();
        }

        // 6) 标签：球员名 + 当前积分 (+ 占比)，字号随单元大小缩放
        const family = '"Noto Sans SC", "Poppins", sans-serif';
        const numFamily = '"Poppins", "Noto Sans SC", sans-serif';
        for (const st of R.sites) {
            if (!st.cell || !st.centroid) continue;
            const share = st.area / total;
            if (share < RACE_SHARE_VCUT) continue;
            const rinPx = st.inradius * R0;
            if (rinPx < 12 || share < 0.006) continue;
            const px0 = cx + st.centroid[0] * R0;
            const py = cy + st.centroid[1] * R0;
            // 字号 = 单元面积的单调函数（用内切半径表征 √面积，归一化到画布半径后不受屏幕宽度影响）：
            // 大单元才明显更大、小单元明显更小，整体比早先 34px 的上限小一档
            const qArea = raceShareClamp((st.inradius - 0.045) / 0.395, 0, 1);
            const labelScale = raceShareClamp(size / 560, 0.9, 1.06);
            let fs = labelScale * (8.8 + 12.2 * Math.pow(qArea, 1.35));
            // 单元够大时补一行占比：这张图讲的就是占比，数字比色块更直接
            const showShare = rinPx >= 30 && fs >= 10;

            const shownScore = st.scoreShown != null ? st.scoreShown : st.scoreTarget;
            let value = shownScore == null ? '' : Number(shownScore).toFixed(1);
            let shareText = (share * 100).toFixed(1) + '%';
            let name = cfg.displayName ? cfg.displayName(st.name) : String(st.name);
            const fullName = name;
            const nameFont = f => '700 ' + f.toFixed(1) + 'px ' + family;
            const valueFont = f => '600 ' + f.toFixed(1) + 'px ' + numFamily;

            // 每一行各自取所处高度的水平交段：宽度用来收字号，中点用来定水平位置。
            // 贴着圆边的窄单元（质心 ≠ 交段中点）靠这一步才不会把字写到圆外。
            let vSize = Math.max(7, fs * 0.7);
            let blockH = 0;
            const lineY = [];
            {
                const gap = fs * 0.2;
                const sSize = Math.max(6.8, fs * 0.62);
                blockH = fs + (value ? (gap + vSize) : 0) + (showShare ? (gap * 0.8 + sSize) : 0);
                let y = -blockH / 2 + fs * 0.5;
                lineY.push(y);
                if (value) { y += fs * 0.5 + gap + vSize * 0.5; lineY.push(y); }
                if (showShare) { y += vSize * 0.5 + gap * 0.8 + sSize * 0.5; lineY.push(y); }
            }
            const spansAt = () => lineY.map(off => raceShareHorizSpan(st.cell, st.centroid[1] + off / R0));

            // 姓名先按自身宽度收缩（不因数字更长而被压小）
            for (let guard = 0; guard < 40; guard++) {
                const sp = spansAt()[0];
                const limit = Math.max(sp ? (sp[1] - sp[0]) * R0 * 0.9 : 0, 8);
                ctx.font = nameFont(fs);
                if (ctx.measureText(name).width <= limit || fs <= 7.2) break;
                fs -= 0.7;
            }
            let spans = spansAt();
            const nameLimit = Math.max(spans[0] ? (spans[0][1] - spans[0][0]) * R0 * 0.9 : 0, 8);
            ctx.font = nameFont(fs);
            if (ctx.measureText(name).width > nameLimit) {
                while (name.length > 1 && ctx.measureText(name + '…').width > nameLimit) name = name.slice(0, -1);
                if (name !== fullName) name += '…';
            }

            // 积分与占比各自定字号：先缩到 8px，积分再退成整数（2120.0 → 2120），
            // 仍放不下就整行不画 —— 宁缺不糊
            const fitText = (text, size, sizeFn, limit) => {
                let px = size;
                for (let guard = 0; guard < 30; guard++) {
                    ctx.font = sizeFn(px);
                    if (ctx.measureText(text).width <= limit || px <= 7) break;
                    px = Math.max(7, px - 0.6);
                }
                return px;
            };
            if (value) {
                const limit = Math.max(spans[1] ? (spans[1][1] - spans[1][0]) * R0 * 0.9 : 0, 8);
                vSize = fitText(value, vSize, valueFont, limit);
                ctx.font = valueFont(vSize);
                if (ctx.measureText(value).width > limit) {
                    value = Number(shownScore).toFixed(0);
                    if (ctx.measureText(value).width > limit) value = '';
                }
            }
            let sSize = showShare ? Math.max(6.8, fs * 0.62) : 0;
            if (showShare) {
                const limit = Math.max(spans[2] ? (spans[2][1] - spans[2][0]) * R0 * 0.9 : 0, 8);
                sSize = fitText(shareText, sSize, valueFont, limit);
                ctx.font = valueFont(sSize);
                if (ctx.measureText(shareText).width > limit) shareText = '';
            }

            // 重新排版后中心位置可能因行数变化而变，按最终保留的行重算
            const lines = [{ text: name, font: nameFont(fs), size: fs, alpha: 1 }];
            if (value) lines.push({ text: value, font: valueFont(vSize), size: vSize, alpha: 0.82 });
            if (shareText) lines.push({ text: shareText, font: valueFont(sSize), size: sSize, alpha: 0.72 });
            const gap = fs * 0.2;
            blockH = 0;
            lines.forEach((ln, i) => { blockH += ln.size + (i ? gap * (i === 2 ? 0.8 : 1) : 0); });
            let cursor = -blockH / 2;
            const centers = lines.map(ln => {
                const y = cursor + ln.size / 2;
                cursor += ln.size + gap * (ln === lines[2] ? 0.8 : 1);
                return y;
            });
            const finalSpans = centers.map(off => raceShareHorizSpan(st.cell, st.centroid[1] + off / R0));

            ctx.fillStyle = raceShareTextColor(st.color);
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            lines.forEach((ln, i) => {
                const sp = finalSpans[i];
                const px = sp ? cx + (sp[0] + sp[1]) / 2 * R0 : px0;
                ctx.globalAlpha = (0.2 + 0.8 * ease) * ln.alpha;
                ctx.font = ln.font;
                ctx.fillText(ln.text, px, py + centers[i]);
            });
            ctx.globalAlpha = 0.2 + 0.8 * ease;
        }
        ctx.globalAlpha = 1;
    };

    /* ---------- 图例 ---------- */

    R.legendRowHeight = function () {
        const track = R.legendTrack;
        if (!track) return 30;
        const v = parseFloat(getComputedStyle(track).getPropertyValue('--viz-share-row-h'));
        return v > 0 ? v : 30;
    };

    R.renderLegend = function () {
        const el = R.legendEl;
        if (!el) return;
        const frame = cfg.getFrame(R.targetFrame);
        const items = frame && frame.items ? frame.items : [];
        const L = i18n[currentLang] || {};
        if (!R.legendTrack || !el.contains(R.legendTrack)) {
            el.innerHTML = '<div class="viz-share-legend-cap">' + escapeHtml(L.share_legend_caption || '') + '</div>' +
                '<div class="viz-share-legend-track"></div>';
            R.legendTrack = el.querySelector('.viz-share-legend-track');
        }
        const track = R.legendTrack;
        const rowH = R.legendRowHeight();
        const seen = new Set();
        items.forEach((it, idx) => {
            let row = R.legendRows.get(it.name);
            if (!row) {
                row = document.createElement('div');
                row.className = 'viz-share-legend-row is-out';
                row.dataset.name = it.name;
                row.innerHTML = '<span class="viz-share-legend-rank"></span>' +
                    '<i class="viz-share-legend-dot"></i>' +
                    '<span class="viz-share-legend-main"><span class="viz-share-legend-name"></span>' +
                    '<em class="viz-share-legend-score"></em></span>' +
                    '<b class="viz-share-legend-share"></b>';
                const name = it.name;
                row.addEventListener('mouseenter', () => {
                    const st = R.siteMap.get(name);
                    if (st) { R.hover = st; R.draw(); }
                    row.classList.add('is-hover');
                });
                row.addEventListener('mouseleave', () => {
                    if (R.hover && R.hover.name === name) { R.hover = null; R.draw(); }
                    row.classList.remove('is-hover');
                });
                track.appendChild(row);
                R.legendRows.set(name, row);
            }
            seen.add(it.name);
            const st = R.siteMap.get(it.name);
            const rankEl = row.querySelector('.viz-share-legend-rank');
            if (row._rank !== idx + 1) {
                row._rank = idx + 1;
                rankEl.textContent = String(idx + 1);
                rankEl.classList.toggle('top1', idx === 0);
                rankEl.classList.toggle('top2', idx === 1);
                rankEl.classList.toggle('top3', idx === 2);
            }
            if (row._dot !== st || !row._dotPainted) {
                row._dot = st;
                row._dotPainted = true;
                const dot = row.querySelector('.viz-share-legend-dot');
                dot.style.background = st ? st.color : '#9ec5ff';
            }
            const nameEl = row.querySelector('.viz-share-legend-name');
            const display = cfg.displayName ? cfg.displayName(it.name) : String(it.name);
            if (row._name !== display) { row._name = display; nameEl.textContent = display; nameEl.title = display; }
            const share = st ? st.share : 0;
            const pct = share * 100;
            const pctEl = row.querySelector('.viz-share-legend-share');
            if (row._pct == null || Math.abs(pct - row._pct) >= 0.05) {
                row._pct = pct;
                pctEl.textContent = pct.toFixed(1) + '%';
            }
            const scoreSrc = st ? (st.scoreShown != null ? st.scoreShown : st.scoreTarget) : it.score;
            const scoreTxt = scoreSrc == null ? '–' : Number(scoreSrc).toFixed(1);
            const scoreEl = row.querySelector('.viz-share-legend-score');
            if (row._score !== scoreTxt) { row._score = scoreTxt; emText(scoreEl, scoreTxt); }
            const y = idx * rowH;
            if (row._y !== y) {
                row._y = y;
                row.style.transform = 'translate3d(0,' + y + 'px,0)';
            }
            if (row.classList.contains('is-out')) row.classList.remove('is-out');
        });
        for (const [name, row] of R.legendRows) {
            if (!seen.has(name)) row.classList.add('is-out');
        }
        const h = items.length * rowH;
        if (track._h !== h) { track._h = h; track.style.height = h + 'px'; }
    };

    function emText(el, txt) {
        if (el && el.textContent !== txt) el.textContent = txt;
    }

    /* ---------- 动画循环 ---------- */

    R.ensureRaf = function () {
        if (R.rafId == null) {
            R.lastTs = null;
            R.settleMs = 0;
            R.rafId = requestAnimationFrame(R.tick);
        }
    };

    R.cancelRaf = function () {
        if (R.rafId != null) {
            cancelAnimationFrame(R.rafId);
            R.rafId = null;
        }
        R.lastTs = null;
    };

    R.tick = function (ts) {
        if (R.mode !== 'share' || !R.initialized) { R.rafId = null; R.lastTs = null; return; }
        if (R.lastTs == null) R.lastTs = ts;
        const dt = Math.min(64, Math.max(0, ts - R.lastTs));
        R.lastTs = ts;

        // 入场动画：整体放大 + 淡入
        const appearing = R.appear < 1;
        if (appearing) R.appear = Math.min(1, R.appear + dt / RACE_SHARE_APPEAR_MS);

        const frameIndex = Math.max(0, Math.min(cfg.getFrameIndex(), Math.max(0, cfg.timelineCount() - 1)));
        if (frameIndex !== R.targetFrame) R.targetFrame = frameIndex;
        const targets = R.frameShares(frameIndex);
        const frame = cfg.getFrame(frameIndex);
        const scoreMap = (frame && frame.byName) ? frame.byName : null;
        const playing = cfg.isPlaying ? !!cfg.isPlaying() : false;

        // 该节点没有任何打过比赛的球员：整张图收起，只留舞台中央的提示，
        // 布局状态保留（Voronoi 的权重是相对量，全压到同一档也收不成空图）
        if (!targets.size) {
            R.empty = true;
            R.settleMs = 0;
            R.clear();
            R.renderLegend();
            raceShareToggleEmptyHint(cfg.emptyHintId, cfg.stageSelector, true);
            if (playing) {
                R.rafId = requestAnimationFrame(R.tick);
            } else {
                R.rafId = null;
                R.lastTs = null;
            }
            return;
        }
        R.empty = false;
        raceShareToggleEmptyHint(cfg.emptyHintId, cfg.stageSelector, false);

        // 占比按帧率无关的指数平滑逼近目标帧（换帧时连续、无折角）
        const smooth = 1 - Math.exp(-dt / RACE_SHARE_TAU_MS);
        let shareMoving = false;
        for (const st of R.sites) {
            st.target = targets.get(st.name) || 0;
            const diff = st.target - st.share;
            if (Math.abs(diff) > 1e-5) {
                st.share += diff * smooth;
                shareMoving = true;
            } else if (st.share !== st.target) {
                st.share = st.target;
            }
            const sc = (scoreMap && scoreMap.has(st.name)) ? scoreMap.get(st.name) : null;
            st.scoreTarget = (sc == null) ? null : Number(sc);
        }

        // 名次：图例与提示按当前帧的榜单顺序（积分降序）算
        if (frame && frame.items) {
            frame.items.forEach((it, i) => {
                const st = R.siteMap.get(it.name);
                if (st) st.rank = i + 1;
            });
        }

        // 分数也做一次指数平滑：换帧时数字滚动上去，而不是硬跳（比占比快一拍）
        const scoreSmooth = 1 - Math.exp(-dt / RACE_SHARE_SCORE_TAU_MS);
        let scoreMoving = false;
        for (const st of R.sites) {
            if (st.scoreTarget == null) { st.scoreShown = null; continue; }
            if (st.scoreShown == null) { st.scoreShown = st.scoreTarget; continue; }
            const dScore = st.scoreTarget - st.scoreShown;
            if (Math.abs(dScore) > 0.04) {
                st.scoreShown += dScore * scoreSmooth;
                scoreMoving = true;
            } else {
                st.scoreShown = st.scoreTarget;
            }
        }

        // 每帧两步：先修正权重，再让下一帧的图跟上（步骤便宜，站点数很少）
        R.step();
        R.step();
        R.draw();
        R.renderLegend();

        R.settleMs = (playing || shareMoving || scoreMoving || appearing) ? 0 : R.settleMs + dt;
        if (playing || shareMoving || scoreMoving || appearing || R.settleMs < RACE_SHARE_SETTLE_MS) {
            R.rafId = requestAnimationFrame(R.tick);
        } else {
            R.rafId = null;
            R.lastTs = null;
        }
    };

    /* ---------- 对外入口 ---------- */

    R.kick = function () {
        if (!R.initialized || R.mode !== 'share') return;
        R.resize();
        if (!R.size) return;
        R.settleMs = 0;
        R.ensureRaf();
    };

    // 直接就位（首次显示 / 语言切换 / 重新初始化），不做形变过渡
    R.snap = function () {
        if (!R.initialized) return;
        R.targetFrame = Math.max(0, Math.min(cfg.getFrameIndex(), Math.max(0, cfg.timelineCount() - 1)));
        const targets = R.frameShares(R.targetFrame);
        if (!targets.size) {
            R.empty = true;
            R.resize();
            R.clear();
            R.renderLegend();
            raceShareToggleEmptyHint(cfg.emptyHintId, cfg.stageSelector, true);
            R.settleMs = 0;
            return;
        }
        R.empty = false;
        raceShareToggleEmptyHint(cfg.emptyHintId, cfg.stageSelector, false);
        const frame = cfg.getFrame(R.targetFrame);
        for (const st of R.sites) {
            st.target = targets.get(st.name) || 0;
            st.share = st.target;
            const sc = (frame && frame.byName && frame.byName.has(st.name)) ? frame.byName.get(st.name) : null;
            st.scoreTarget = (sc == null) ? null : Number(sc);
            st.scoreShown = st.scoreTarget;
            st.rank = 0;
        }
        if (frame && frame.items) {
            frame.items.forEach((it, i) => {
                const st = R.siteMap.get(it.name);
                if (st) st.rank = i + 1;
            });
        }
        for (let i = 0; i < 140; i++) R.step();
        R.resize();
        R.appear = 1;
        R.draw();
        R.renderLegend();
        R.settleMs = 0;
    };

    /* ---------- 提示框 ---------- */

    R.tooltipHtml = function (st) {
        const share = st.area / Math.PI;
        const L = i18n[currentLang] || {};
        const unit = cfg.unitKey ? (L[cfg.unitKey] || '') : '';
        const rankTxt = st.rank ? '<b>#' + st.rank + '</b> · ' : '';
        const score = st.scoreShown == null ? st.scoreTarget : st.scoreShown;
        const meta = rankTxt + (share * 100).toFixed(1) + '% · <b>' +
            (score == null ? '–' : Number(score).toFixed(1)) + '</b> ' + escapeHtml(unit);
        return '<span class="viz-share-tip-name"><i class="viz-share-tip-dot" style="background:' + st.color + '"></i>' +
            escapeHtml(cfg.displayName ? cfg.displayName(st.name) : st.name) + '</span>' +
            '<span class="viz-share-tip-meta">' + meta + '</span>';
    };

    R.updateTooltip = function (evt) {
        const tip = R.tooltip;
        if (!tip) return;
        if (!R.hover || R.mode !== 'share') {
            tip.hidden = true;
            R.hover = null;
            return;
        }
        const st = R.hover;
        tip.innerHTML = R.tooltipHtml(st);
        tip.hidden = false;
        const rect = R.canvas.getBoundingClientRect();
        let x = evt.clientX - rect.left + 14;
        let y = evt.clientY - rect.top + 14;
        if (x + tip.offsetWidth > rect.width) x = evt.clientX - rect.left - tip.offsetWidth - 12;
        if (y + tip.offsetHeight > rect.height) y = evt.clientY - rect.top - tip.offsetHeight - 12;
        tip.style.left = Math.max(4, x) + 'px';
        tip.style.top = Math.max(4, y) + 'px';
    };

    R.pick = function (clientX, clientY) {
        const cv = R.canvas;
        if (!cv || !R.size) return null;
        const rect = cv.getBoundingClientRect();
        const cx = R.size / 2, cy = R.size / 2, Rr = R.size / 2 - 4;
        const ux = (clientX - rect.left - cx) / Rr;
        const uy = (clientY - rect.top - cy) / Rr;
        if (ux * ux + uy * uy > 1.04) return null;
        for (const st of R.sites) {
            const poly = st.cell;
            if (!poly || poly.length < 3 || st.area / Math.PI < RACE_SHARE_VCUT) continue;
            let inside = false;
            for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
                const xi = poly[i][0], yi = poly[i][1];
                const xj = poly[j][0], yj = poly[j][1];
                if (((yi > uy) !== (yj > uy)) && (ux < (xj - xi) * (uy - yi) / (yj - yi) + xi)) inside = !inside;
            }
            if (inside) return st;
        }
        return null;
    };

    /* ---------- 模式切换与文案 ---------- */

    R.applyModeTexts = function () {
        const L = i18n[currentLang] || {};
        const isShare = R.mode === 'share';
        const texts = (cfg.texts && (isShare ? cfg.texts.share : cfg.texts.rank)) || {};
        const titleKey = texts.title;
        const hintKey = texts.hint;
        const titleEl = cfg.titleElId ? document.getElementById(cfg.titleElId) : null;
        if (titleEl && titleKey) {
            titleEl.textContent = L[titleKey] || '';
            titleEl.setAttribute('data-i18n', titleKey);
        }
        (cfg.navSections || []).forEach(sec => {
            document.querySelectorAll('.side-nav-link[data-section="' + sec + '"], .viz-tab-link[data-section="' + sec + '"]')
                .forEach(a => {
                    a.textContent = L[titleKey] || '';
                    if (titleKey) a.setAttribute('data-i18n', titleKey);
                });
        });
        const hintEl = cfg.hintElId ? document.getElementById(cfg.hintElId) : null;
        if (hintEl && hintKey) {
            hintEl.textContent = L[hintKey] || '';
            hintEl.setAttribute('data-i18n', hintKey);
        }
        const tagEl = cfg.tagElId ? document.getElementById(cfg.tagElId) : null;
        if (tagEl) tagEl.textContent = texts.tag || '';
        // 图例标题也要跟着语言换（行内容由 renderLegend 负责）
        if (R.legendEl) {
            const cap = R.legendEl.querySelector('.viz-share-legend-cap');
            if (cap) cap.textContent = L.share_legend_caption || '';
        }
        if (cfg.modeButtonSelector) {
            document.querySelectorAll(cfg.modeButtonSelector).forEach(btn => {
                const on = btn.getAttribute('data-race-mode') === (isShare ? 'share' : 'rank');
                btn.classList.toggle('is-active', on);
                btn.setAttribute('aria-selected', on ? 'true' : 'false');
            });
        }
        // 语言切换后工具提示里的姓名要跟着换，否则停留在上一语言
        if (R.tooltip && !R.tooltip.hidden && R.hover && isShare) {
            R.tooltip.innerHTML = R.tooltipHtml(R.hover);
        }
    };

    R.setMode = function (mode) {
        if (!R.initialized) return;
        const next = mode === 'share' ? 'share' : 'rank';
        const changed = next !== R.mode;
        R.mode = next;
        const rankPane = cfg.rankPaneId ? document.getElementById(cfg.rankPaneId) : null;
        const sharePane = cfg.sharePaneId ? document.getElementById(cfg.sharePaneId) : null;
        if (rankPane) rankPane.hidden = R.mode === 'share';
        if (sharePane) sharePane.hidden = R.mode !== 'share';
        R.applyModeTexts();
        if (R.mode === 'share') {
            if (!R.size) R.snap();
            // 尊重系统「减少动态效果」设置：直接到位，不做入场
            R.appear = (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) ? 1 : 0;
            R.kick();
        } else {
            R.cancelRaf();
            if (R.tooltip) R.tooltip.hidden = true;
            R.hover = null;
            document.querySelectorAll('.viz-share-legend-row.is-hover').forEach(el => el.classList.remove('is-hover'));
        }
        if (cfg.onModeChange) cfg.onModeChange(R.mode, changed);
    };

    /* ---------- 初始化 ---------- */

    R.init = function () {
        if (R.initialized) return false;
        const canvas = cfg.canvasId ? document.getElementById(cfg.canvasId) : null;
        if (!canvas) return false;
        if (cfg.timelineCount && !cfg.timelineCount()) return false;

        R.canvas = canvas;
        R.ctx = canvas.getContext('2d');
        R.tooltip = cfg.tooltipId ? document.getElementById(cfg.tooltipId) : null;
        R.legendEl = cfg.legendId ? document.getElementById(cfg.legendId) : null;
        R.initialized = true;
        R.readTheme();
        R.buildSites();

        if (cfg.modeButtonSelector) {
            document.querySelectorAll(cfg.modeButtonSelector).forEach(btn => {
                btn.addEventListener('click', () => R.setMode(btn.getAttribute('data-race-mode')));
            });
        }

        // 与 Bar Race 共用同一套控件：动作交给各自的 Bar Race，这里只负责唤醒本图的循环
        const slider = cfg.sliderId ? document.getElementById(cfg.sliderId) : null;
        const playBtn = cfg.playBtnId ? document.getElementById(cfg.playBtnId) : null;
        const speedSel = cfg.speedSelectId ? document.getElementById(cfg.speedSelectId) : null;
        slider?.addEventListener('input', () => R.kick());
        playBtn?.addEventListener('click', () => R.kick());
        speedSel?.addEventListener('change', () => R.kick());

        canvas.addEventListener('mousemove', evt => {
            const picked = R.pick(evt.clientX, evt.clientY);
            if (picked !== R.hover) {
                R.hover = picked;
                R.draw();
            }
            R.updateTooltip(evt);
        });
        canvas.addEventListener('mouseleave', () => {
            R.hover = null;
            if (R.tooltip) R.tooltip.hidden = true;
            document.querySelectorAll('.viz-share-legend-row.is-hover').forEach(el => el.classList.remove('is-hover'));
            R.draw();
        });
        // 触屏没有 hover：点一下单元就看它的占比/积分，点空白收起
        canvas.addEventListener('pointerdown', evt => {
            if (evt.pointerType === 'mouse') return;
            const picked = R.pick(evt.clientX, evt.clientY);
            R.hover = picked;
            R.draw();
            R.updateTooltip(evt);
        });

        let resizeTimer = null;
        window.addEventListener('resize', () => {
            if (R.mode !== 'share') return;
            R.size = 0;   // 强制重算画布尺寸
            clearTimeout(resizeTimer);
            resizeTimer = setTimeout(() => {
                R.resize();
                R.draw();
                R.renderLegend();
            }, 120);
        });

        document.addEventListener('visibilitychange', () => {
            if (!document.hidden) R.kick();
        });

        // 主题切换：分隔线用卡片底色，色块也要换一档明度
        new MutationObserver(() => {
            if (R.mode !== 'share') return;
            R.readTheme();
            R.draw();
        }).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });

        R.setMode(cfg.initialMode ? cfg.initialMode() : 'rank');
        return true;
    };

    return R;
}
