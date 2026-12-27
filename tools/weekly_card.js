#!/usr/bin/env node
/**
 * tools/weekly_card.js — 生成每周日《武外乒坛周榜》的图 1（Top 15 设计榜）、
 * 图 2（赛季排名走势 + 本周看点）和两版发布文案。
 *
 * 用法：
 *   node tools/weekly_card.js [--date YYYY-MM-DD] [--out DIR] [--no-recompute] [--skip-render]
 *
 * 默认：
 *   --date        最近一个周日（北京时间）；周日当天运行就是当天
 *   --out         .poster-preview/weekly/<date>/（gitignore）
 *   先运行        node tools/recompute_rankings.js 刷新 data/api/
 *
 * 输出：
 *   weekly-<date>-rank.png   图 1（1080×1440）
 *   weekly-<date>-viz.png    图 2（1080×1440）
 *   weekly-<date>-chord.png  图 4（1080×1080）本周积分流向弦图 —— 数据可视化页上的原图，窗口 = 上一周日 → 报告日
 *   weekly-<date>-trend.png  图 5（1080×760）积分趋势 —— 数据可视化页上的原图，最近 20 个数据点
 *   model.json               本次计算所用的完整数据（可复现/校对）
 *   caption-qq.txt            QQ 空间文案
 *   post-forum.md             学校论坛（武外茶馆 · Flarum）标题/标签/正文
 *
 * 口径：
 *   - 目标节点 = timeline 里 time === date 的周日快照；若当天快照还没写入
 *     seasons.json，则用当天的「实时积分」节点（周日晚快照入库后重跑即可切回快照）。
 *   - 周变化基准 = 日期早于目标日的最后一个周日快照（不是上一个时间线节点，
 *     避免中途插入节点导致基准漂移）。
 *   - 本周统计窗口 = (上一周日, 目标日]；单打计分记录（类型 != 双打/不计分），
 *     不计分记录单独计数；双打不参与周榜主榜。弦图用的是同一个窗口。
 *   - 图 3（完整榜单）仍由 ranking.html 在「2026年12月27日」日期节点上
 *     导出图片 → 导出全部，不由本脚本生成。
 *   - 图 4 / 图 5 不是另画的：docs/weekly/viz-export.html 用同源 iframe 加载真实的
 *     data_viz.html，把页面上的图表卡片挪到干净舞台上重画后截图，算分口径与页面完全一致。
 *     导出页把自检结果写在 <html data-fit> 上，脚本同一次启动里 --dump-dom 读回来：
 *     不是 ok 就报错，不出坏图。赛季首期没有「上一周」，跳过弦图。
 *
 * 依赖：Node 20+、本机 Chrome（无头截图，路径可用 CHROME_PATH 覆盖）。
 * 注意：tools/* 默认被 .gitignore 忽略；本文件已在 .gitignore 里显式放行。
 */
'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');
const { spawnSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const DEFAULT_OUT_BASE = path.join(ROOT, '.poster-preview', 'weekly');
const TZ = 'Asia/Shanghai';

/* ---------- 参数 ---------- */
function parseArgs(argv) {
  const out = { date: null, out: null, recompute: true, render: true };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--date') out.date = argv[++i];
    else if (a === '--out') out.out = argv[++i];
    else if (a === '--no-recompute') out.recompute = false;
    else if (a === '--skip-render') out.render = false;
    else if (a === '--help' || a === '-h') { console.log('用法：node tools/weekly_card.js [--date YYYY-MM-DD] [--out DIR] [--no-recompute] [--skip-render]'); process.exit(0); }
    else { console.error('未知参数：' + a); process.exit(2); }
  }
  return out;
}

/* ---------- 日期工具（按北京时间，不依赖运行机器时区） ---------- */
function todayShanghai() {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const get = t => parts.find(p => p.type === t).value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}
function lastSunday(dateStr) {
  const d = new Date(dateStr + 'T00:00:00Z');
  const wd = d.getUTCDay(); // 0 = Sunday
  d.setUTCDate(d.getUTCDate() - wd);
  return d.toISOString().slice(0, 10);
}
function monthDay(dateStr) { return dateStr.slice(5).replace('-', '.'); }
function yearOf(dateStr) { return dateStr.slice(0, 4); }
function dateLabel(dateStr) { return dateStr.replace(/-/g, '.'); }
function round1(n) {
  const v = Math.round(n * 10) / 10;
  return Object.is(v, -0) ? 0 : v;
}

/* ---------- 数据计算 ---------- */
function readJson(rel) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf-8'));
}

function computeModel(dateStr, opts) {
  const timeline = readJson('data/api/rankings/timeline.json');
  const scoreLog = readJson('data/score-log.json');

  const snapshots = timeline.filter(n => !n.isInitial && !n.isRealtime && /^\d{4}-\d{2}-\d{2}$/.test(String(n.time)));
  const realtime = timeline.find(n => n.isRealtime);

  let targetNode = snapshots.find(n => n.time === dateStr);
  let targetIsRealtime = false;
  if (!targetNode && realtime && realtime.time === dateStr) {
    targetNode = realtime;
    targetIsRealtime = true;
  }
  if (!targetNode) {
    const near = snapshots.slice(-4).map(n => n.time).join(', ');
    throw new Error(
      `找不到 ${dateStr} 的排名节点。` +
      (realtime ? `当前实时节点日期：${realtime.time}；` : '') +
      `最近快照：${near || '无'}。\n` +
      `周日发布请在 data/seasons.json 的 snapshotDates 里补上 ${dateStr}，` +
      `再跑 node tools/recompute_rankings.js（或等部署），然后重跑本脚本。`
    );
  }

  const season = targetNode.season;
  const seasonSnaps = snapshots.filter(n => n.season === season);
  const prevNode = seasonSnaps.filter(n => n.time < dateStr).sort((a, b) => a.time.localeCompare(b.time)).pop() || null;
  const prevDate = prevNode ? prevNode.time : null;

  /* 逐行计算相对上一周日快照的变化（不依赖节点自身的 change 字段） */
  const prevMap = new Map();
  (prevNode ? prevNode.data : []).forEach(p => {
    prevMap.set(p['姓名'], { rank: p.rank, points: Number(p['当前积分']) || 0 });
  });
  const rows = targetNode.data.map((p, i) => {
    const name = p['姓名'];
    const rank = Number.isFinite(p.rank) ? p.rank : i + 1;
    const points = Number(p['当前积分']) || 0;
    const pr = prevMap.get(name);
    let pointsChange = 0, pointsChangeType = 'new';
    let change = 0, changeType = 'new';
    if (pr) {
      pointsChange = round1(points - pr.points);
      pointsChangeType = pointsChange > 0.05 ? 'up' : (pointsChange < -0.05 ? 'down' : 'same');
      change = pr.rank - rank;
      changeType = change > 0 ? 'up' : (change < 0 ? 'down' : 'same');
    }
    return {
      order: i, name, rank, points, pointsChange, pointsChangeType,
      change, changeType, prevRank: pr ? pr.rank : null, prevPoints: pr ? pr.points : null
    };
  });

  rows.sort((a, b) => (a.rank - b.rank) || (a.order - b.order));
  const top15Raw = rows.slice(0, 15);
  if (top15Raw.length < 15) console.warn(`⚠ 目标节点只有 ${top15Raw.length} 行排名`);
  if (rows[15] && rows[15].rank === top15Raw[top15Raw.length - 1].rank) {
    console.warn(`⚠ 第 15 名存在并列（${top15Raw[top15Raw.length - 1].name} / ${rows[15].name}），画布按前 15 行截取`);
  }
  const top15 = top15Raw.map(r => ({
    rank: r.rank, name: r.name, points: r.points,
    pointsChange: r.pointsChange, pointsChangeType: r.pointsChangeType,
    change: r.change, changeType: r.changeType
  }));

  /* 赛季排名走势：同赛季快照（含目标日；目标日不在快照里时把实时节点按目标日补上） */
  let seasonNodes = seasonSnaps.filter(n => n.time <= dateStr);
  if (!seasonNodes.some(n => n.time === dateStr)) {
    seasonNodes = seasonNodes.concat([{ ...targetNode, time: dateStr }]);
  }
  seasonNodes = seasonNodes.sort((a, b) => a.time.localeCompare(b.time));
  /* 若某周出现重复日期（理论上不会），保留最后一个 */
  const byTime = new Map();
  seasonNodes.forEach(n => byTime.set(n.time, n));
  seasonNodes = [...byTime.values()].sort((a, b) => a.time.localeCompare(b.time));

  const weeks = seasonNodes.map(n => ({ date: n.time, label: monthDay(n.time) }));
  const rankMaps = seasonNodes.map(n => {
    const m = new Map();
    n.data.forEach((p, i) => m.set(p['姓名'], Number.isFinite(p.rank) ? p.rank : i + 1));
    return m;
  });
  const players = top15.map(p => ({
    name: p.name,
    finalRank: p.rank,
    ranks: rankMaps.map(m => (m.has(p.name) ? m.get(p.name) : null))
  }));

  /* 本周比赛统计：上一周日之后到目标日（含）的计分记录，排除双打/加分记录 */
  let scored = 0, unscored = 0;
  const appearances = new Map();
  if (prevDate) {
    scoreLog.forEach(r => {
      const d = r['日期'];
      if (typeof d !== 'string' || d <= prevDate || d > dateStr) return;
      if (r['类型'] === '双打') return;
      if (r['胜者'] == null || r['负者'] == null) return; // 加分记录等
      if (r['类型'] === '不计分') { unscored++; return; }
      scored++;
      appearances.set(r['胜者'], (appearances.get(r['胜者']) || 0) + 1);
      appearances.set(r['负者'], (appearances.get(r['负者']) || 0) + 1);
    });
  }
  const participants = appearances.size;
  let busiest = null;
  for (const [name, matches] of appearances.entries()) {
    if (!busiest || matches > busiest.matches || (matches === busiest.matches && name.localeCompare(busiest.name, 'zh-Hans-CN') < 0)) {
      busiest = { name, matches };
    }
  }
  let topGain = null;
  {
    const withPrev = rows.filter(r => r.prevPoints != null && r.pointsChange > 0);
    const pool = withPrev.filter(r => (appearances.get(r.name) || 0) >= 2);
    const cand = pool.length ? pool : withPrev;
    if (cand.length) {
      cand.sort((a, b) => (b.pointsChange - a.pointsChange) || (a.rank - b.rank));
      const g = cand[0];
      topGain = { name: g.name, delta: g.pointsChange, matches: appearances.get(g.name) || 0 };
    }
  }
  let topRankGain = null;
  {
    const cand = rows.filter(r => r.prevRank != null && r.change > 0);
    if (cand.length) {
      cand.sort((a, b) => (b.change - a.change) || (a.rank - b.rank));
      const g = cand[0];
      topRankGain = { name: g.name, delta: g.change, from: g.prevRank, to: g.rank, matches: appearances.get(g.name) || 0 };
    }
  }
  let leaderGap = null;
  if (rows.length >= 2) {
    leaderGap = {
      first: rows[0].name, second: rows[1].name,
      firstPts: rows[0].points, secondPts: rows[1].points,
      gap: round1(rows[0].points - rows[1].points)
    };
  }

  const seasonShort = String(season || '').replace('年', ' ').replace(/年$/, '');
  const seasonTerm = String(season || '').replace(/^\d{4}年?/, '');
  const model = {
    date: dateStr,
    dateLabel: dateLabel(dateStr),
    monthDay: monthDay(dateStr),
    year: yearOf(dateStr),
    prevDate,
    prevMonthDay: prevDate ? monthDay(prevDate) : '',
    season: season || '',
    seasonShort: seasonShort || season || '',
    seasonTerm: seasonTerm || season || '',
    targetIsRealtime: targetIsRealtime,
    generatedAt: new Date().toISOString(),
    totalPlayers: targetNode.data.length,
    top15,
    seasonChart: { weeks, players },
    highlights: {
      matches: { scored, participants, unscored },
      busiest,
      topGain,
      topRankGain,
      leaderGap
    }
  };
  return model;
}

/* ---------- 文案 ---------- */
function signedPoints(p) {
  if (p.pointsChangeType === 'new') return 'NEW';
  if (p.pointsChangeType === 'same') return '0.0';
  return (p.pointsChange > 0 ? '+' : '-') + Math.abs(p.pointsChange).toFixed(1);
}
function top3Line(m) {
  return m.top15.slice(0, 3).map(p => `${p.rank}. ${p.name} ${p.points.toFixed(1)}（${signedPoints(p)}）`).join(' ｜ ');
}
/* opts.chord === false：弦图没出（空周 / 赛季首期）时文案里不引用它 */
function makeCaptions(m, opts) {
  const withChord = !!m.prevDate && !(opts && opts.chord === false);
  const h = m.highlights;
  const mt = h.matches;
  const dateCN = `${+m.date.slice(5, 7)} 月 ${+m.date.slice(8, 10)} 日`;
  const summary = `本周 ${mt.scored} 场计分对局，${mt.participants} 人上场${mt.unscored ? `（另有 ${mt.unscored} 场不计分）` : ''}。`;
  const extras = [];
  if (h.busiest) extras.push(`最活跃：${h.busiest.name} ${h.busiest.matches} 场`);
  if (h.topGain) extras.push(`涨分最多：${h.topGain.name} +${h.topGain.delta.toFixed(1)} 分（${h.topGain.matches} 场）`);
  if (h.topRankGain) extras.push(`名次上升最多：${h.topRankGain.name} ↑${h.topRankGain.delta}（第 ${h.topRankGain.from} → 第 ${h.topRankGain.to}）`);
  if (h.leaderGap) extras.push(`榜首分差：${h.leaderGap.gap.toFixed(1)} 分（${h.leaderGap.first} ${h.leaderGap.firstPts.toFixed(1)} / ${h.leaderGap.second} ${h.leaderGap.secondPts.toFixed(1)}）`);

  const qq = [
    `【武外乒坛周榜 · ${m.monthDay}】`,
    `${m.seasonShort} · 本周积分榜`,
    '',
    `前三：${top3Line(m)}`,
    summary,
    extras.join('；') + (extras.length ? '。' : ''),
    `完整榜单（共 ${m.totalPlayers} 人）见图 3 或官网 → yglalpavir.github.io/wfls-tt-club`,
    '——',
    '武外乒乓球社团 · 官方'
  ].join('\n');

  const top15List = m.top15.map(p => `${p.rank}. ${p.name} ${p.points.toFixed(1)}（${signedPoints(p)}）`).join('\n');
  const forum = [
    `**${m.seasonShort} · 截至 ${dateCN}**`,
    '',
    summary,
    '',
    '**本周看点**',
    ...extras.map(f => '- ' + f),
    '',
    '## 本周前 15',
    '',
    top15List,
    '',
    `![本周积分榜 Top 15](weekly-${m.date}-rank.png)`,
    '',
    `![本赛季排名走势](weekly-${m.date}-viz.png)`,
    ...(withChord ? ['', `![本周积分流向弦图](weekly-${m.date}-chord.png)`] : []),
    '',
    `![积分趋势（最近 20 个数据点）](weekly-${m.date}-trend.png)`,
    '',
    `完整榜单（全部 ${m.totalPlayers} 人）见下方回复。`,
    '完整排名 / 积分明细 / 个人主页：https://yglalpavir.github.io/wfls-tt-club'
  ].join('\n');

  const forumPost = [
    '# 发帖信息',
    '',
    '- 标题：`【武外乒坛周榜】' + m.dateLabel + '｜本周积分榜`',
    '- 标签：`社团`',
    '- 主帖：下面正文 + 上传图 1（rank）、图 2（viz）' + (withChord ? '、图 4（chord）' : '') + '和图 5（trend）',
    '- 1 楼回复：上传完整榜单图（图 3，ranking.html 导出全部）',
    '',
    '---',
    '',
    forum,
    '',
    '---',
    '',
    '## 1 楼回复（完整榜单）',
    '',
    '```markdown',
    `## 完整榜单（全部 ${m.totalPlayers} 人）`,
    '',
    '![完整榜单](weekly-' + m.date + '-full.png)',
    '```'
  ].join('\n');

  return { qq, forum: forumPost };
}

/* ---------- 渲染：本地静态服务器 + 无头 Chrome ---------- */
function mimeOf(file) {
  const ext = path.extname(file).toLowerCase();
  return ({
    '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
    '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf'
  })[ext] || 'application/octet-stream';
}
function startStaticServer() {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      try {
        const u = new URL(req.url, 'http://127.0.0.1');
        const rel = decodeURIComponent(u.pathname).replace(/^\/+/, '');
        const file = path.normalize(path.join(ROOT, rel));
        if (!file.startsWith(ROOT)) { res.writeHead(403); res.end('forbidden'); return; }
        fs.readFile(file, (err, data) => {
          if (err) { res.writeHead(404); res.end('not found'); return; }
          res.writeHead(200, { 'Content-Type': mimeOf(file), 'Cache-Control': 'no-store' });
          res.end(data);
        });
      } catch (e) { res.writeHead(500); res.end('error'); }
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}
function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium-browser', '/usr/bin/chromium'
  ].filter(Boolean);
  return candidates.find(p => { try { return fs.existsSync(p); } catch (e) { return false; } }) || null;
}
function launchChrome(chrome, args, timeoutMs, opts) {
  const capture = !!(opts && opts.captureDom);
  return new Promise(resolve => {
    const { spawn } = require('child_process');
    let done = false;
    let child;
    let stdout = '';
    const finish = result => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(result);
    };
    try { child = spawn(chrome, args, { cwd: ROOT, stdio: ['ignore', capture ? 'pipe' : 'ignore', 'ignore'] }); }
    catch (err) { resolve({ error: err }); return; }
    if (capture) {
      child.stdout.setEncoding('utf-8');
      child.stdout.on('data', d => { if (stdout.length < 32 * 1024 * 1024) stdout += d; });
    }
    const timer = setTimeout(() => {
      try { child.kill('SIGKILL'); } catch (e) {}
      finish({ timeout: true, stdout });
    }, timeoutMs);
    child.on('error', err => finish({ error: err }));
    child.on('exit', (code, signal) => {
      const settle = () => finish({ code, signal, stdout });
      if (!capture) { settle(); return; }
      /* stdout 可能比 exit 晚一点才流完：等 close，但最多等 3 秒（子进程若继承了管道，close 可能迟迟不来） */
      child.once('close', settle);
      setTimeout(settle, 3000);
    });
  });
}
/* opts.width / height：窗口尺寸；opts.captureDom：同一次启动里 --dump-dom，把 DOM 文本带回来
   （导出页把自检结果写在 <html data-fit> 上）；opts.timeoutMs */
async function screenshot(chrome, url, outPng, opts) {
  opts = opts || {};
  const width = opts.width || 1080, height = opts.height || 1440;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wfls-weekly-'));
  try {
    for (const mode of ['old', 'new']) {
      try { fs.unlinkSync(outPng); } catch (e) {}
      const args = [
        '--headless=' + mode, '--disable-gpu', '--no-sandbox', '--hide-scrollbars',
        '--user-data-dir=' + tmp,
        '--force-device-scale-factor=1',
        '--window-size=' + width + ',' + height,
        '--virtual-time-budget=25000',
        '--screenshot=' + outPng
      ];
      if (opts.captureDom) args.push('--dump-dom');
      args.push(url);
      const r = await launchChrome(chrome, args, opts.timeoutMs || 60000, opts);
      if (r.error && r.error.code === 'ENOENT') throw new Error('无法启动 Chrome：' + chrome);
      /* Windows 下主进程有时先退出、子进程稍后才把 PNG 写完，最多等 8 秒 */
      for (let i = 0; i < 40; i++) {
        if (fs.existsSync(outPng) && fs.statSync(outPng).size > 1000) return { dom: r.stdout || '' };
        await new Promise(res => setTimeout(res, 200));
      }
    }
    throw new Error('Chrome 无头截图失败：' + outPng + '（Chrome=' + chrome + '）');
  } finally {
    try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 2, retryDelay: 200 }); } catch (e) {}
  }
}
/* 图 4 / 图 5：数据可视化页上的原图，经 docs/weekly/viz-export.html 截取（见文件头「口径」） */
const VIZ_EXPORTS = [
  {
    view: 'chord', label: '图 4 · 本周积分流向弦图', width: 1080, height: 1080,
    query: m => 'chart=chord&date=' + m.date + '&from=' + m.prevDate + '&to=' + m.date,
    when: m => !!m.prevDate, skipNote: '赛季首期没有「上一周」，没有可画的周窗口'
  },
  {
    view: 'trend', label: '图 5 · 积分趋势（最近 20 个数据点）', width: 1080, height: 760,
    query: m => 'chart=trend&date=' + m.date + '&points=20'
  }
];
const decodeAttr = s => String(s == null ? '' : s)
  .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

async function renderImages(model, outDir) {
  const chrome = findChrome();
  if (!chrome) throw new Error('找不到 Chrome；请设置环境变量 CHROME_PATH 指向 chrome/msedge 可执行文件');
  const server = await startStaticServer();
  try {
    const port = server.address().port;
    const relModel = path.relative(ROOT, path.join(outDir, 'model.json')).split(path.sep).map(encodeURIComponent).join('/');
    const dataUrl = '/' + relModel;
    const out = {};
    const skipped = [];          // [view, 原因]
    const info = {};
    for (const view of ['rank', 'viz']) {
      const png = path.join(outDir, `weekly-${model.date}-${view}.png`);
      const url = `http://127.0.0.1:${port}/docs/weekly/weekly-card.html?view=${view}&data=${encodeURIComponent(dataUrl)}`;
      await screenshot(chrome, url, png);
      out[view] = png;
    }

    const failures = [];
    for (const ex of VIZ_EXPORTS) {
      if (ex.when && !ex.when(model)) { skipped.push([ex.view, ex.skipNote]); continue; }
      const png = path.join(outDir, `weekly-${model.date}-${ex.view}.png`);
      const url = `http://127.0.0.1:${port}/docs/weekly/viz-export.html?${ex.query(model)}`;
      let fit = '', meta = '';
      try {
        for (let attempt = 1; ; attempt++) {
          const r = await screenshot(chrome, url, png, { width: ex.width, height: ex.height, captureDom: true, timeoutMs: 120000 });
          fit = decodeAttr((r.dom.match(/<html[^>]*data-fit="([^"]*)"/) || [])[1]);
          meta = decodeAttr((r.dom.match(/<html[^>]*data-info="([^"]*)"/) || [])[1]);
          /* 没拿到自检结果多半是偶发（页面没在时限内加载完）：重试一次。
             拿到了但不是 ok 就不重试 —— 版式溢出是确定性的，重试只会白等 */
          if (fit || attempt >= 2) break;
          console.log(`  （${ex.label} 这次没拿到自检结果，重试一次）`);
        }
      } catch (err) {
        /* 单张出错不拖累另一张：记下来，继续导出下一张 */
        failures.push(`${ex.label}：${(err && err.message) || err}`);
        continue;
      }
      /* 页面是空状态（这一周没有对局）：不算出错，不留图，跳过并说明 */
      if (fit === 'empty') {
        try { fs.unlinkSync(png); } catch (e) {}
        skipped.push([ex.view, '这段时间没有可画的丝带（页面上是空状态）']);
        continue;
      }
      if (!fit || fit !== 'ok') {
        /* 自检没过：Chrome 已经把一张坏图写到磁盘了，删掉，别让它混进待发布的目录 */
        try { fs.unlinkSync(png); } catch (e) {}
        failures.push(!fit ? `${ex.label}：导出页没有返回自检结果（data_viz.html 可能没加载完）` : `${ex.label}：${fit}`);
        continue;
      }
      out[ex.view] = png;
      info[ex.view] = meta;
    }
    out.info = info;
    out.skipped = skipped;
    if (failures.length) {
      throw new Error('图 1 / 图 2 已写出，但数据可视化页的图没导出成功：\n  ' + failures.join('\n  '));
    }
    return out;
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
}

/* ---------- 主流程 ---------- */
(async () => {
  const args = parseArgs(process.argv.slice(2));
  const dateStr = args.date || lastSunday(todayShanghai());
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) { console.error('--date 需要 YYYY-MM-DD'); process.exit(2); }
  const outDir = path.resolve(args.out || path.join(DEFAULT_OUT_BASE, dateStr));
  fs.mkdirSync(outDir, { recursive: true });

  if (args.recompute) {
    console.log('→ 重算 data/api …');
    const r = spawnSync(process.execPath, [path.join(ROOT, 'tools', 'recompute_rankings.js')], {
      cwd: ROOT, env: { ...process.env, TZ }, encoding: 'utf-8'
    });
    if (r.status !== 0) {
      console.error('recompute_rankings.js 失败：\n' + (r.stderr || r.stdout || ''));
      process.exit(1);
    }
    const line = (r.stdout || '').trim().split('\n')[0];
    if (line) console.log('  ' + line);
  }

  /* 提醒：工作区未提交的配置会让本地榜单与已部署官网不一致 */
  try {
    const dirty = spawnSync('git', ['status', '--porcelain', '--', 'data/decay-config.json', 'data/event-coefficient.json'], { cwd: ROOT, encoding: 'utf-8' });
    if (dirty.stdout && dirty.stdout.trim()) {
      console.warn('⚠ 工作区有未提交的 data/decay-config.json / data/event-coefficient.json：');
      dirty.stdout.trim().split('\n').forEach(l => console.warn('  ' + l.trim()));
      console.warn('  当前图按工作区口径生成；若这些改动不随站上线，图片会和官网榜单不一致。');
    }
  } catch (e) {}

  const model = computeModel(dateStr, args);
  const captions = makeCaptions(model);
  const paths = {
    model: path.join(outDir, 'model.json'),
    qq: path.join(outDir, 'caption-qq.txt'),
    forum: path.join(outDir, 'post-forum.md')
  };
  fs.writeFileSync(paths.model, JSON.stringify(model, null, 2) + '\n', 'utf-8');
  fs.writeFileSync(paths.qq, captions.qq + '\n', 'utf-8');
  fs.writeFileSync(paths.forum, captions.forum + '\n', 'utf-8');

  console.log(`\n日期：${model.date}${model.targetIsRealtime ? '（实时节点；快照入库后重跑即切回快照）' : ''}`);
  console.log(`对比基准：${model.prevDate || '无（赛季首个节点）'} · 赛季：${model.season}`);
  console.log(`前 15：` + model.top15.slice(0, 3).map(p => `${p.rank} ${p.name} ${p.points.toFixed(1)}`).join(' / ') + ' …');
  console.log(`本周：${model.highlights.matches.scored} 场计分 / ${model.highlights.matches.participants} 人上场` +
    (model.highlights.busiest ? ` · 最活跃 ${model.highlights.busiest.name} ${model.highlights.busiest.matches} 场` : '') +
    (model.highlights.topGain ? ` · 涨分最多 ${model.highlights.topGain.name} +${model.highlights.topGain.delta.toFixed(1)}` : ''));
  console.log('\n已写出：');
  console.log('  ' + path.relative(ROOT, paths.model));
  console.log('  ' + path.relative(ROOT, paths.qq));
  console.log('  ' + path.relative(ROOT, paths.forum));

  if (args.render) {
    console.log('\n→ 渲染图片（无头 Chrome）…');
    const imgs = await renderImages(model, outDir);
    /* 图 4 / 图 5 的行尾带上导出页的自检信息（人数 / 丝带数 / 数据点数），出图时顺手校对 */
    for (const view of ['rank', 'viz', 'chord', 'trend']) {
      if (imgs[view]) {
        console.log('  ' + path.relative(ROOT, imgs[view]) + (imgs.info && imgs.info[view] ? '  ' + imgs.info[view] : ''));
      }
    }
    (imgs.skipped || []).forEach(([view, note]) => {
      const ex = VIZ_EXPORTS.find(e => e.view === view);
      if (ex) console.log(`  （${ex.label} 已跳过：${note}）`);
    });
    /* 弦图是渲染时才知道能不能画的：没出的话文案里不能引用一张不存在的图，重新生成一份 */
    if (!imgs.chord) {
      fs.writeFileSync(paths.forum, makeCaptions(model, { chord: false }).forum + '\n', 'utf-8');
    }
  }

  console.log('\n还差图 3（完整榜单）：');
  console.log('  ranking.html → 单打 → 点日期节点 ' + model.date + '（不要点实时积分）→ 导出图片 → 导出全部');
  console.log('  存到 ' + path.relative(ROOT, path.join(outDir, `weekly-${model.date}-full.png`)));
})().catch(err => { console.error('ERROR: ' + (err && err.stack || err)); process.exit(1); });
