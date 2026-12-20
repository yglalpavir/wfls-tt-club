/* ========================================
   ranking.js - 排名系统 + 积分明细（修复赛季继承）
   ======================================== */

let currentScoreContext = { player: '', snapshotDate: '' };

/* ===== 单打/双打双口径状态 =====
   两套时间线一次算好存 modeTimelines，切换零请求；
   singlesLogData/doublesLogData 为口径过滤后的日志（scoreLogData 全局保持全量，
   口径内计算一律经 withScoreContext 临时换血，见 renderScoreDetail / loadRankingData） */
let rankingMode = 'singles';
const modeTimelines = { singles: [], doubles: [] };
let singlesLogData = [];
let doublesLogData = [];
let doublesInitialScoresData = null;   // { initialScores: {组合串: 首赛日两人单打分平均} }

/* ===== 移动端积分明细：紧密排列（表格）偏好 =====
   勾选状态写入 localStorage，弹窗重开/刷新后保持；仅社团排名弹窗（.sd-cards）生效 */
const SD_COMPACT_KEY = 'wfls-score-detail-compact.v1';
let scoreDetailCompact = safeStorage.get(SD_COMPACT_KEY) === '1';

function sdSyncCompactToggle() {
    const cb = document.getElementById('scoreDetailCompactToggle');
    if (cb) cb.checked = scoreDetailCompact;
    const card = scoreDetailModal && scoreDetailModal.querySelector('.score-detail-modal');
    if (card) card.classList.toggle('sd-dense', scoreDetailCompact && card.classList.contains('sd-cards'));
}
(function bindScoreDetailCompactToggle() {
    const cb = document.getElementById('scoreDetailCompactToggle');
    if (!cb) return;
    cb.checked = scoreDetailCompact;
    cb.addEventListener('change', () => {
        scoreDetailCompact = cb.checked;
        safeStorage.set(SD_COMPACT_KEY, scoreDetailCompact ? '1' : '0');
        sdSyncCompactToggle();
    });
})();

/* 比分列仅在该球员窗口内存在含「比分/局分」的记录时显示（存量旧数据无比分，避免空列） */
function toggleScoreDetailScoreCol(show) { const th = document.getElementById('scoreDetailScoreHead'); if (th) th.style.display = show ? '' : 'none'; }

/* ===== 移动端账单卡片（≤768px 生效；桌面表格完全不变） ===== */
function sdWeekdayLabel(dateStr) {
    const d = new Date(dateStr + 'T00:00:00');
    if (isNaN(d.getTime())) return '';
    try {
        return d.toLocaleDateString(currentLang === 'en' ? 'en-US' : 'zh-CN', { weekday: 'short' });
    } catch (e) { return ''; }
}

function sdMobileCardHtml(r, i, player, hasScore) {
    const T = i18n[currentLang];
    const sign = r.decayedChange >= 0 ? '+' : '';
    const kind = r.isBonus ? 'bonus' : (r.isDraw ? 'draw' : (r.isWinner ? 'win' : 'loss'));
    const res = r.isBonus ? T.rank_add_short : (r.isDraw ? T.score_result_draw : (r.isWinner ? T.score_result_win : T.score_result_loss));
    const dow = sdWeekdayLabel(r.date);
    const dateTxt = `${escapeHtml(r.date)}${dow ? `<i class="sd-card-dow">${escapeHtml(dow)}</i>` : ''}`;
    let dateHtml;
    if (r.isBonus) {
        dateHtml = `<span class="sd-card-date">${dateTxt}</span>`;
    } else {
        const mdUrl = buildMatchDetailUrl(r.date, r.type, r.isWinner ? player : r.opponent, r.isWinner ? r.opponent : player, r.n);
        const aria = (T.sd_mob_view_match || '查看 {date} 比赛详情').replace('{date}', r.date);
        /* 拉伸链接：日期链接的 ::after 覆盖整张卡片，整卡可点；对手链接在上层独立可点 */
        dateHtml = `<a class="sd-card-date" href="${escapeHtml(mdUrl)}" aria-label="${escapeHtml(aria)}">${dateTxt}<span class="sd-card-go" aria-hidden="true">›</span></a>`;
    }
    const oppHtml = r.isBonus
        ? `<span class="sd-card-opp sd-card-opp--bonus">—</span>`
        : `<span class="sd-card-opp">${linkPlayerSide(r.opponent)}</span>`;
    const scoreHtml = (hasScore && !r.isBonus && r.score)
        ? `<span class="sd-card-score">${escapeHtml(playerViewScore(r.score, r.isWinner))}</span>`
        : '';
    const rawHtml = r.isBonus ? '' : `<i class="sd-card-raw">${escapeHtml(T.score_raw_short)} ${r.rawChange >= 0 ? '+' : ''}${r.rawChange.toFixed(1)}</i>`;
    const deltaCls = r.decayedChange > 0 ? 'is-pos' : (r.decayedChange < 0 ? 'is-neg' : 'is-zero');
    const flow = `<span class="sd-card-flow"><em>${escapeHtml(T.score_lb_before)}</em><b>${r.scoreBefore.toFixed(1)}</b><span class="sd-card-arrow" aria-hidden="true"></span><em>${escapeHtml(T.score_lb_after)}</em><b>${r.scoreAfter.toFixed(1)}</b></span>`;
    return `<article class="sd-card sd-card--${kind}" role="listitem" style="--sd-i:${Math.min(i, 12)}">
        <div class="sd-card-head">${dateHtml}<span class="sd-card-type">${escapeHtml(eventTypeLabel(r.type))}</span><span class="sd-card-res">${escapeHtml(res)}</span></div>
        <div class="sd-card-main">${oppHtml}</div>
        <span class="sd-card-delta"><b class="${deltaCls}">${sign}${r.decayedChange.toFixed(1)}</b>${rawHtml}</span>
        <div class="sd-card-foot">${scoreHtml}${flow}</div>
    </article>`;
}

function sdMobileSummaryHtml(records) {
    const T = i18n[currentLang];
    const matches = records.filter(r => !r.isBonus);
    const wins = matches.filter(r => r.isWinner && !r.isDraw).length;
    const losses = matches.filter(r => !r.isWinner && !r.isDraw).length;
    const draws = matches.filter(r => r.isDraw).length;
    const net = records.reduce((s, r) => s + r.decayedChange, 0);
    const record = matches.length
        ? `${wins}<em>${escapeHtml(T.sd_mob_stat_win)}</em> ${losses}<em>${escapeHtml(T.sd_mob_stat_loss)}</em>${draws ? ` ${draws}<em>${escapeHtml(T.sd_mob_stat_draw)}</em>` : ''}`
        : '—';
    return `<div class="sd-sum-item"><b>${matches.length}</b><span>${escapeHtml(T.sd_mob_stat_matches)}</span></div>
        <div class="sd-sum-item"><b class="sd-sum-record">${record}</b><span>${escapeHtml(T.sd_mob_stat_record)}</span></div>
        <div class="sd-sum-item"><b class="${net >= 0 ? 'is-pos' : 'is-neg'}">${net >= 0 ? '+' : ''}${net.toFixed(1)}</b><span>${escapeHtml(T.sd_mob_stat_net)}</span></div>`;
}

function renderScoreDetailMobile(records, player, hasScore) {
    const list = document.getElementById('scoreDetailMobile');
    if (!list) return;
    const sum = document.getElementById('scoreDetailSummary');
    if (!records.length) {
        if (sum) { sum.innerHTML = ''; sum.hidden = true; }
        list.innerHTML = `<div class="sd-mob-empty"><i class="fa-solid fa-inbox" aria-hidden="true"></i><p>${escapeHtml(i18n[currentLang].rank_no_records)}</p></div>`;
        return;
    }
    if (sum) { sum.innerHTML = sdMobileSummaryHtml(records); sum.hidden = false; }
    list.innerHTML = records.map((r, i) => sdMobileCardHtml(r, i, player, hasScore)).join('');
}

/* 移动端底部抽屉：拖动把手/标题下拉关闭（桌面不生效） */
function bindScoreDetailSheetDrag(modal) {
    if (!modal || modal._sdDragBound) return;
    const card = modal.querySelector('.score-detail-modal');
    if (!card) return;
    const targets = [modal.querySelector('.sd-sheet-handle'), modal.querySelector('#scoreDetailTitle')].filter(Boolean);
    if (!targets.length) return;
    modal._sdDragBound = true;
    let startY = 0, dy = 0, dragging = false;
    const isMobile = () => window.matchMedia && window.matchMedia('(max-width: 768px)').matches;
    const onDown = e => {
        if (!isMobile() || e.target.closest('button, a')) return;
        dragging = true; startY = e.clientY; dy = 0;
        card.style.transition = 'none';
        card.style.animation = 'none';
        try { e.currentTarget.setPointerCapture(e.pointerId); } catch (err) { /* 忽略 */ }
    };
    const onMove = e => {
        if (!dragging) return;
        dy = Math.max(0, e.clientY - startY);
        card.style.transform = `translateY(${dy <= 110 ? dy : 110 + (dy - 110) * 0.4}px)`;
        card.style.opacity = String(Math.max(0.55, 1 - dy / 520));
    };
    const onUp = () => {
        if (!dragging) return;
        dragging = false;
        card.style.transition = '';
        card.style.animation = '';
        card.style.opacity = '';
        if (dy > 88) {
            card.style.transition = 'transform 0.26s cubic-bezier(0.4, 0, 1, 1)';
            card.style.transform = 'translateY(102%)';
            setTimeout(() => {
                closeModal(modal);
                card.style.transition = '';
                card.style.transform = '';
            }, 240);
        } else {
            card.style.transform = '';
        }
        dy = 0;
    };
    targets.forEach(el => {
        el.style.touchAction = 'none';
        el.addEventListener('pointerdown', onDown);
        el.addEventListener('pointermove', onMove);
        el.addEventListener('pointerup', onUp);
        el.addEventListener('pointercancel', onUp);
    });
}

if (scoreDetailClose && scoreDetailModal) { scoreDetailClose.addEventListener('click', () => closeModal(scoreDetailModal)); scoreDetailModal.addEventListener('click', e => { if (e.target === scoreDetailModal) closeModal(scoreDetailModal); }); }
document.addEventListener('keydown', e => { if (e.key === 'Escape' && scoreDetailModal && scoreDetailModal.classList.contains('active')) closeModal(scoreDetailModal); });

/* 积分明细入口统一走事件委托（避免内联 onclick 拼接球员名） */
function handleScoreDetailTrigger(e) {
    const el = e.target.closest('[data-player][data-snapshot]');
    if (!el || el.tagName === 'A') return;
    if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
    if (e.type === 'keydown') e.preventDefault();
    showScoreDetail(el.dataset.player, el.dataset.snapshot);
}
document.addEventListener('click', handleScoreDetailTrigger);
document.addEventListener('keydown', handleScoreDetailTrigger);

function showScoreDetail(playerName, snapshotDate) {
    if (!scoreDetailModal || !scoreDetailBody) return;
    /* 社团排名弹窗在移动端用卡片式账单；WTT 弹窗共用同一套标记，故样式挂在 .sd-cards 上 */
    const sdCard = scoreDetailModal.querySelector('.score-detail-modal');
    if (sdCard) sdCard.classList.add('sd-cards');
    sdSyncCompactToggle();
    /* 移动端把弹窗做成底部抽屉（样式仅在 ≤768px 生效；桌面观感不变） */
    scoreDetailModal.classList.add('sd-sheet');
    bindScoreDetailSheetDrag(scoreDetailModal);
    if (sdCard) { sdCard.style.transform = ''; sdCard.style.opacity = ''; sdCard.style.transition = ''; sdCard.style.animation = ''; }
    currentScoreContext = { player: playerName, snapshotDate: snapshotDate || (rankingTimeline[currentTimeIndex]?.time || '') };
    const nodeLabel = getNodeDisplayLabel(rankingTimeline[currentTimeIndex]);
    scoreDetailTitle.innerHTML = `<span class="sd-title-name">${escapeHtml(playerDisplayName(playerName))}</span><span class="sd-title-sep"> - </span><span class="sd-title-meta">${escapeHtml(`${i18n[currentLang].score_detail_title}（${nodeLabel}）`)}</span>`;
    renderScoreDetail();
    adjustModalSize();
    openModal(scoreDetailModal);
}
function adjustModalSize() {
    if (!scoreDetailModal) return;
    const card = scoreDetailModal.querySelector('.score-detail-modal');
    if (card) card.classList.remove('is-compact');
    // 移动端明细是卡片列表，固定占视口，不做内容自适应（否则宽度会被卡片内容撑缩）
    if (window.matchMedia && window.matchMedia('(max-width: 768px)').matches) { scoreDetailModal.classList.remove('content-fit'); return; }
    scoreDetailModal.classList.remove('content-fit');
    setTimeout(() => { const tw = scoreDetailModal.querySelector('.score-detail-table-wrapper'), tb = scoreDetailModal.querySelector('.score-detail-table'); if (tw && tb && tb.scrollWidth <= tw.clientWidth + 2 && tb.scrollHeight <= tw.clientHeight + 2) scoreDetailModal.classList.add('content-fit'); }, 100);
}

function renderScoreDetail() {
    if (!scoreDetailBody) return;
    const player = currentScoreContext.player;
    const snapshotDate = currentScoreContext.snapshotDate;
    if (!player || !snapshotDate) return;
    // 单双打口径分离：getSeasonStartScores / playerTypeBatches / scoreLogData 都读全局，
    // 双打明细（组合行）与含双打数据后的单打明细都必须在对应口径上下文中重放
    const replay = () => renderScoreDetailReplay(player, snapshotDate);
    if (rankingMode === 'doubles') withScoreContext(doublesLogData, doublesInitialScoresData, replay);
    else if (doublesLogData.length) withScoreContext(singlesLogData, undefined, replay);
    else replay();
}

function renderScoreDetailReplay(player, snapshotDate) {
    // 找到快照日期所在的赛季
    const currentSeason = getSeasonForDate(snapshotDate);
    if (!currentSeason) return;

    // 找到该赛季的索引
    const seasonIndex = seasonsData.indexOf(currentSeason);
    
    // 获取该赛季的初始积分（考虑继承）
    const seasonStartScores = getSeasonStartScores(seasonIndex);

    // 只获取当前赛季内的比赛记录（从赛季开始到快照日期）
    let records = scoreLogData.filter(r =>
        r['日期'] >= currentSeason.startDate &&
        r['日期'] <= snapshotDate &&
        ((isMatchRecord(r) && (r['胜者'] === player || r['负者'] === player)) ||
         (isBonusRecord(r) && r['对象'] === player))
    );
    records.sort((a, b) => a['日期'].localeCompare(b['日期']));

    if (!records.length) {
        toggleScoreDetailScoreCol(false);
        scoreDetailBody.innerHTML = `<tr class="sd-empty"><td colspan="7">${i18n[currentLang].rank_no_records}</td></tr>`;
        renderScoreDetailMobile([], player, false);
        setTimeout(() => {
            if (!scoreDetailModal) return;
            const card = scoreDetailModal.querySelector('.score-detail-modal');
            if (window.matchMedia && window.matchMedia('(max-width: 768px)').matches) { if (card) card.classList.add('is-compact'); }
            else scoreDetailModal.classList.add('content-fit');
        }, 100);
        return;
    }

    // 从赛季初始积分开始计算
    const scores = { ...seasonStartScores };
    const allRecords = [...scoreLogData].sort((a, b) => a['日期'].localeCompare(b['日期']));
    const matchOccMap = computeMatchOccurrenceMap(allRecords);
    const recordsWithScores = [];
    // 构建赛季内 [赛季开始日, 快照日] 的批次定格索引
    playerTypeBatches = buildPlayerTypeBatches(allRecords.filter(r => r['日期'] >= currentSeason.startDate && r['日期'] <= snapshotDate));

    for (const record of allRecords) {
        // 只处理当前赛季开始到快照日期之间的记录
        if (record['日期'] < currentSeason.startDate || record['日期'] > snapshotDate) continue;

        if (isMatchRecord(record)) {
            const w = record['胜者'], l = record['负者'];
            if (!scores[w]) scores[w] = DEFAULT_INITIAL_SCORE; if (!scores[l]) scores[l] = DEFAULT_INITIAL_SCORE;
            const decayedDual = calcMatchPointsDual(w, l, record['类型'], record['日期'], snapshotDate, scores, record['赛制'], record);
            const decayedGain = decayedDual.wGain, decayedLoss = decayedDual.lLoss;
            const rawGain = calcRawPoints(w, l, record['类型'], scores, record['赛制'], record);
            if (record['胜者'] === player || record['负者'] === player) {
                const isDraw = isDrawRecord(record);
                const isWinner = !isDraw && record['胜者'] === player;
                const rawChange = isDraw ? rawGain * drawNetFactor() : (isWinner ? rawGain : -(rawGain * LOSER_POINT_MULTIPLIER));
                const decayedChange = isDraw ? (decayedDual.wGain - decayedDual.lLoss) : (isWinner ? decayedGain : -decayedLoss);
                const scoreBefore = scores[player];
                const scoreAfter = scoreBefore + decayedChange;
                recordsWithScores.push({ date: record['日期'], type: record['类型'], opponent: isWinner ? record['负者'] : record['胜者'], isWinner, isDraw, isBonus: false, scoreBefore, rawChange, decayedChange, scoreAfter, score: record['比分'] || null, games: Array.isArray(record['局分']) ? record['局分'] : null, n: matchOccMap.get(record) || 1, basis: getRecordBaseScoreInfo(record) });
            }
            scores[w] = Math.max(SCORE_FLOOR, scores[w] + decayedGain);
            scores[l] = Math.max(SCORE_FLOOR, scores[l] - decayedLoss);
        } else if (isBonusRecord(record) && record['对象'] === player) {
            const bonus = parseFloat(record['分数']) || 0;
            if (!scores[player]) scores[player] = DEFAULT_INITIAL_SCORE;
            recordsWithScores.push({ date: record['日期'], type: i18n[currentLang].score_type_bonus, opponent: '-', isWinner: true, isBonus: true, scoreBefore: scores[player], rawChange: bonus, decayedChange: bonus, scoreAfter: scores[player] + bonus });
            scores[player] = Math.max(SCORE_FLOOR, scores[player] + bonus);
        } else if (isBonusRecord(record)) {
            const target = record['对象']; const bonus = parseFloat(record['分数']) || 0;
            if (!scores[target]) scores[target] = DEFAULT_INITIAL_SCORE;
            scores[target] = Math.max(SCORE_FLOOR, scores[target] + bonus);
        }
    }

    recordsWithScores.reverse();
    const hasScore = recordsWithScores.some(r => !r.isBonus && (r.score || (r.games && r.games.length)));
    toggleScoreDetailScoreCol(hasScore);
    renderScoreDetailMobile(recordsWithScores, player, hasScore);
    scoreDetailBody.innerHTML = recordsWithScores.map((r, i) => {
        const stagger = ` style="--sd-i:${Math.min(i, 10)}"`;
        const lbBefore = `<span class="sd-lb">${i18n[currentLang].score_lb_before}</span>`;
        const lbAfter = `<span class="sd-lb">${i18n[currentLang].score_lb_after}</span>`;
        if (r.isBonus) { const cc = r.decayedChange >= 0 ? 'score-change-positive' : 'score-change-negative'; const sign = r.decayedChange >= 0 ? '+' : ''; return `<tr class="sd-row sd-bonus"${stagger}><td class="sd-date">${escapeHtml(r.date)}</td><td class="sd-type">${escapeHtml(eventTypeLabel(r.type))}</td><td class="sd-opp">-</td><td class="result-win sd-res">${i18n[currentLang].rank_add_short}</td>${hasScore ? '<td class="sd-score"></td>' : ''}<td class="sd-before">${lbBefore}${r.scoreBefore.toFixed(1)}</td><td class="${cc} sd-change"><span class="sd-desk">${sign}${r.decayedChange.toFixed(1)}</span><span class="sd-mob"><b class="sd-chg">${sign}${r.decayedChange.toFixed(1)}</b></span></td><td class="sd-after">${lbAfter}${r.scoreAfter.toFixed(1)}</td></tr>`; }
        const isDraw = !!r.isDraw;
        const res = isDraw ? i18n[currentLang].score_result_draw : (r.isWinner ? i18n[currentLang].score_result_win : i18n[currentLang].score_result_loss);
        const rc = isDraw ? 'result-draw' : (r.isWinner ? 'result-win' : 'result-loss');
        const cc = r.decayedChange >= 0 ? 'score-change-positive' : 'score-change-negative';
        const signRaw = r.rawChange >= 0 ? '+' : '';
        const signDecayed = r.decayedChange >= 0 ? '+' : '';
        const changeDisplay = `${signRaw}${r.rawChange.toFixed(1)}（${signDecayed}${r.decayedChange.toFixed(1)}）`;
        const mdUrl = escapeHtml(buildMatchDetailUrl(r.date, r.type, r.isWinner ? player : r.opponent, r.isWinner ? r.opponent : player, r.n));
        /* 比分/局分存储为胜者视角：负行按球员视角展示（对调数字、局序不变）；对手名可点（双打组合逐成员链接） */
        const gamesView = playerViewGames(r.games, r.isWinner);
        const scoreCell = hasScore ? `<td class="sd-score"${gamesView && gamesView.length ? ` title="${i18n[currentLang].sb_games_label || '局分'}：${escapeHtml(gamesView.join(' '))}"` : ''}>${r.score ? escapeHtml(playerViewScore(r.score, r.isWinner)) : '-'}</td>` : '';
        return `<tr class="sd-row"${stagger}><td class="sd-date"><a class="player-name-link" href="${mdUrl}">${escapeHtml(r.date)}</a></td><td class="sd-type">${escapeHtml(eventTypeLabel(r.type))}</td><td class="sd-opp">${linkPlayerSide(r.opponent)}</td><td class="${rc} sd-res">${res}</td>${scoreCell}<td class="sd-before">${lbBefore}${r.scoreBefore.toFixed(1)}</td><td class="${cc} sd-change"><span class="sd-desk">${changeDisplay}</span><span class="sd-mob"><b class="sd-chg">${signDecayed}${r.decayedChange.toFixed(1)}</b><span class="sd-raw">${i18n[currentLang].score_raw_short} ${signRaw}${r.rawChange.toFixed(1)}</span></span></td><td class="sd-after">${lbAfter}${r.scoreAfter.toFixed(1)}</td></tr>`;
    }).join('');
    setTimeout(adjustModalSize, 150);
}

/* 语言切换整体重渲染（setLanguage 探测）：排名表 + 已打开的积分明细弹窗 */
function rankingReapplyI18n() {
    if (!document.getElementById('rankingFullBody')) return;
    // 以时间线是否就绪为准，不能用 dataLoaded —— 它在 ranking.html 上始终为 false，
    // 会让整段重渲染被跳过，切语言后时间线侧栏仍留着中文
    if (rankingTimeline && rankingTimeline.length) {
        renderTimeNodeList();
        if (document.querySelector('#rankingFullBody tr')) updateRankingDisplay();
    }
    if (scoreDetailModal && scoreDetailModal.classList.contains('active') && currentScoreContext.player) showScoreDetail(currentScoreContext.player, currentScoreContext.snapshotDate);
    const sheet = document.getElementById('mrankNodeSheet');
    if (sheet && sheet.classList.contains('active')) mrankBuildNodeSheet();
    const si = document.getElementById('mrankSearch');
    if (si) si.placeholder = i18n[currentLang].mrank_search_ph || '';
    document.querySelectorAll('.sheet-close').forEach(b => b.setAttribute('aria-label', i18n[currentLang].mrank_close || ''));
    mrankSyncSortBtn();
}

async function loadRankingData() {
    const tb = document.getElementById('rankingFullBody');
    if (!tb) return;

    // 显示加载进度
    function updateProgress(msg) {
        if (tb) {
            tb.innerHTML = `<tr><td colspan="7" style="text-align:center;padding:40px;">
                <div class="wtt-spinner" style="width:36px;height:36px;border:3px solid var(--border-color);border-top-color:var(--accent-blue);border-radius:50%;animation:wttSpin 0.8s linear infinite;margin:0 auto 12px;"></div>
                <p style="color:var(--text-secondary);">${i18n[currentLang].rank_loading}</p>
                <p class="wtt-progress-text" style="font-size:0.8rem;color:var(--text-tertiary);margin-top:4px;">${msg}</p>
            </td></tr>`;
        }
    }

    updateProgress(i18n[currentLang].rank_prepare);

    try {
        // 两波并行下载（替代原 6 文件纯串行 await，省去叠加的请求往返）：
        // 波1：players / event-coefficient / decay-config / seasons 互不依赖，全部并行；
        // 波2：score-log（normalizeScoreLog 依赖 players 建立的 nameIndex 做别名归一）
        //      与 initial-scores（loadInitialScores 读取 playersData）都依赖波1的 players，
        //      但两者之间无依赖，可并行。
        const L = i18n[currentLang];
        const wave1 = [
            { name: 'players.json',          loader: loadPlayers,           label: L.data_viz_file_players },
            { name: 'event-coefficient.json',loader: loadEventCoefficients, label: L.data_viz_file_event },
            { name: 'decay-config.json',     loader: loadDecayConfig,       label: L.data_viz_file_decay },
            { name: 'seasons.json',          loader: loadSeasons,           label: L.data_viz_file_season }
        ];
        const wave2 = [
            { name: 'score-log.json',        loader: loadScoreLogData,      label: L.data_viz_file_matches },
            { name: 'initial-scores.json',   loader: loadInitialScores,     label: L.data_viz_file_initial }
        ];
        const totalFiles = wave1.length + wave2.length;
        let doneFiles = 0;
        const runWave = wave => Promise.all(wave.map(async f => {
            const ok = await f.loader();
            doneFiles++;
            updateProgress(i18n[currentLang].rank_download_file.replace('{label}', f.label).replace('{i}', doneFiles).replace('{total}', totalFiles));
            return { f, ok };
        }));
        const r1 = await runWave(wave1);
        const r2 = await runWave(wave2);
        const failed = r1.concat(r2).find(r => r.ok === false);
        if (failed) throw new Error(`${failed.f.label}（${failed.f.name}）加载失败`);

        if (!initialScoresData || !eventCoefficients || !seasonsData) throw new Error('数据加载失败');

        updateProgress(i18n[currentLang].rank_calculating);
        await new Promise(r => setTimeout(r, 0));

        // ===== 单打/双打双口径（同步计算，club数据量小，不需要分块异步）=====
        // 单打口径 = 全量日志减去双打记录（组合串不得混入单打榜）；无双打数据时保持原引用，回归零漂移。
        // 引擎内部 getSeasonStartScores 读全局 scoreLogData/initialScoresData，口径内计算一律包 withScoreContext。
        doublesLogData = scoreLogData.filter(isDoublesRecord);
        singlesLogData = doublesLogData.length ? scoreLogData.filter(r => !isDoublesRecord(r)) : scoreLogData;
        const computeTimeline = (log, initialScores) => {
            const t = calculateAllRankingsWithSeasons(log, initialScores, seasonsData);
            const rt = calculateRealtimeRanking();
            if (rt) t.push(rt);
            return t;
        };
        modeTimelines.singles = computeSinglesClubTimeline();
        if (doublesLogData.length) {
            // 组合初始分必须在单打上下文中计算（重放到各组合首赛日取两人单打分平均）
            const pairInitials = withScoreContext(singlesLogData, undefined, () => buildDoublesInitialScores(doublesLogData));
            doublesInitialScoresData = { initialScores: pairInitials };
            modeTimelines.doubles = withScoreContext(doublesLogData, doublesInitialScoresData, () => computeTimeline(doublesLogData, pairInitials));
        } else {
            modeTimelines.doubles = [];
        }
        rankingMode = 'singles';
        rankingTimeline = modeTimelines.singles;
        currentTimeIndex = rankingTimeline.length - 1;
        currentSortKey = '当前积分';
        currentSortDir = 'desc';
        setupSortListeners();
        setupMobileSortControls();
        setupRankTableExport();
        setupModeToggle();
        setupMobileRanking();
        // ?mode=doubles 直达双打榜（setRankingMode 内部会重渲染侧栏 + 表格）
        if (new URLSearchParams(window.location.search).get('mode') === 'doubles') setRankingMode('doubles', true);
        else { renderTimeNodeList(); updateRankingDisplay(); }
        renderSeasonExpiryNotice();
    } catch(e) {
        console.error('排名计算失败', e);
        // 错误 + 重试按钮（原来只有一行红字，访客只能手动刷新页面）
        tb.innerHTML = '';
        const tr = document.createElement('tr');
        const td = document.createElement('td');
        td.colSpan = 7;
        td.style.cssText = 'text-align:center;padding:40px;';
        td.innerHTML = `<p style="color:var(--accent-red);font-weight:600;">${i18n[currentLang].rank_calc_fail}</p>`;
        const btn = document.createElement('button');
        btn.className = 'btn btn-sm btn-primary';
        btn.style.marginTop = '12px';
        btn.textContent = i18n[currentLang].detail_retry;
        btn.addEventListener('click', () => loadRankingData());
        td.appendChild(btn);
        tr.appendChild(td);
        tb.appendChild(tr);
    }
}

function renderTimeNodeList() { const list = document.getElementById('timeNodeList'), lbl = document.getElementById('currentTimeLabel'); if (!list) return; if (!rankingTimeline.length) { list.innerHTML = ''; if (lbl) lbl.textContent = rankingMode === 'doubles' ? i18n[currentLang].rank_mode_doubles : ''; mrankSyncMeta(); return; } list.innerHTML = '';

    // 分离实时积分节点和普通节点
    const realtimeNodes = [], regularNodes = [];
    rankingTimeline.forEach((n, i) => { if (n.isRealtime) realtimeNodes.push({ ...n, index: i }); else regularNodes.push({ ...n, index: i }); });

    // 渲染实时积分节点（置于最顶部）
    realtimeNodes.forEach(n => {
        const rli = document.createElement('li');
        rli.className = `realtime-group`;
        rli.innerHTML = `<div class="realtime-header"><i class="fa-solid fa-clock"></i><span class="realtime-label">${i18n[currentLang].rank_realtime_header}</span></div><ul class="season-node-list"><li class="time-node-item realtime-node${n.index===currentTimeIndex?' active':''}" role="button" tabindex="0" data-index="${n.index}"><span class="node-dot"></span>${getNodeDisplayLabel(n)}<span class="node-count">${i18n[currentLang].rank_ppl.replace('{n}', n.data.length)}</span></li></ul>`;
        list.appendChild(rli);
        rli.querySelector('.time-node-item').addEventListener('click', () => {
            mrankSelectNode(parseInt(rli.querySelector('.time-node-item').getAttribute('data-index'), 10));
        });
    });

    // 渲染赛季分组。折叠类直接写进初始 HTML：渲染后再补加 .collapsed 会让每个赛季组的
    // max-height 布局动画同帧点火（.season-node-list transition: max-height），每次渲染都是重排风暴
    const seasons = {};
    regularNodes.forEach((n, i) => { const s = n.season || i18n[currentLang].wtt_default_season; if (!seasons[s]) seasons[s] = []; seasons[s].push({ ...n, index: n.index }); });
    const curSeason = rankingTimeline[currentTimeIndex]?.season;
    Object.entries(seasons).forEach(([season, nodes]) => { const sli = document.createElement('li'); sli.className = 'season-group' + ((curSeason && seasonLabel(season) !== seasonLabel(curSeason)) ? ' collapsed' : ''); sli.innerHTML = `<div class="season-header"><i class="fa-solid fa-chevron-down season-arrow"></i><span class="season-label">${seasonLabel(season)}</span><span class="season-count">${i18n[currentLang].rank_node_count.replace('{n}', nodes.length)}</span></div><ul class="season-node-list">${nodes.map(n => `<li class="time-node-item${n.index===currentTimeIndex?' active':''}${n.isInitial?' initial-node':''}" role="button" tabindex="0" data-index="${n.index}"><span class="node-dot"></span>${getNodeDisplayLabel(n)}<span class="node-count">${i18n[currentLang].rank_ppl.replace('{n}', n.data.length)}</span></li>`).join('')}</ul>`; list.appendChild(sli); sli.querySelector('.season-header').addEventListener('click', () => sli.classList.toggle('collapsed')); sli.querySelectorAll('.time-node-item').forEach(item => { item.addEventListener('click', () => { mrankSelectNode(parseInt(item.getAttribute('data-index'), 10)); }); }); });
    if (lbl && rankingTimeline[currentTimeIndex]) lbl.textContent = getNodeDisplayLabel(rankingTimeline[currentTimeIndex]);
    mrankSyncMeta();
    if (!list._kbdBound) {
        list._kbdBound = true;
        list.addEventListener('keydown', e => {
            if (e.key !== 'Enter' && e.key !== ' ') return;
            const item = e.target.closest('.time-node-item');
            if (!item) return;
            e.preventDefault();
            mrankSelectNode(parseInt(item.getAttribute('data-index'), 10));
        });
    }
}
/* ===== 单打/双打模式切换 ===== */
function setRankingMode(mode, force) {
    if (mode !== 'singles' && mode !== 'doubles') mode = 'singles';
    if (mode === rankingMode && !force) return;
    rankingMode = mode;
    rankingTimeline = modeTimelines[mode] || [];
    currentTimeIndex = rankingTimeline.length ? rankingTimeline.length - 1 : 0;
    currentSortKey = '当前积分'; currentSortDir = 'desc';
    mrankPendingDir = 0;
    document.querySelectorAll('.ranking-mode-btn').forEach(b => {
        const on = b.dataset.mode === mode;
        b.classList.toggle('active', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    const url = new URL(window.location.href);
    if (mode === 'doubles') url.searchParams.set('mode', 'doubles'); else url.searchParams.delete('mode');
    try { history.replaceState(null, '', url); } catch (e) { /* file:// 等受限环境忽略 */ }
    renderTimeNodeList();
    updateRankingDisplay();
}
function setupModeToggle() {
    document.querySelectorAll('.ranking-mode-btn').forEach(btn => {
        if (btn._modeBound) return;
        btn._modeBound = true;
        btn.addEventListener('click', () => setRankingMode(btn.dataset.mode));
    });
}
/* 双打模式尚无记录时的空状态（updateRankingDisplay 空时间线兜底，语言切换也会走到） */
function renderDoublesEmptyState() {
    const tb = document.getElementById('rankingFullBody');
    if (!tb || rankingMode !== 'doubles') return;
    tb.innerHTML = `<tr><td colspan="7" style="text-align:center;padding:48px 20px;color:var(--text-secondary);">${escapeHtml(i18n[currentLang].rank_doubles_empty)}</td></tr>`;
    const lbl = document.getElementById('currentTimeLabel');
    if (lbl) lbl.textContent = i18n[currentLang].rank_mode_doubles;
    renderMobileRanking(null);
}
function calculateRankChanges(cd, pd, isInitial) {
    const cur = assignTiedRanks(cd);
    if (!pd || isInitial) return cur.map(p => ({ ...p, change: 0, changeType: 'new', pointsChange: 0, pointsChangeType: 'new' }));
    const prm = {}, ppm = {};
    assignTiedRanks(pd).forEach(p => { prm[p['姓名']] = p.rank; ppm[p['姓名']] = p['当前积分'] || 0; });
    return cur.map(p => {
        const cr = p.rank, pr = prm[p['姓名']], pp = ppm[p['姓名']], cp = p['当前积分'] || 0;
        let rc = 0, rct = 'new';
        if (pr === undefined) rct = 'new';
        else { rc = pr - cr; if (rc > 0) rct = 'up'; else if (rc < 0) rct = 'down'; else rct = 'same'; }
        let pc = 0, pct = 'new';
        if (pp === undefined) pct = 'new';
        else { pc = cp - pp; if (pc > 0.05) pct = 'up'; else if (pc < -0.05) pct = 'down'; else pct = 'same'; }
        return { ...p, rank: cr, change: rc, changeType: rct, pointsChange: pc, pointsChangeType: pct };
    });
}

/* 当前日期超出最后赛季时显示口径提示（引擎会把超范围日期回退到最后赛季） */
function renderSeasonExpiryNotice() {
    const old = document.getElementById('seasonExpiredNotice');
    if (old) old.remove();
    if (!seasonsData || !seasonsData.length) return;
    const today = new Date();
    const tzToday = new Date(today.getTime() - today.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    const last = seasonsData[seasonsData.length - 1];
    if (tzToday <= last.endDate) return;
    const tb = document.getElementById('rankingFullBody');
    if (!tb) return;
    const host = tb.closest('table') || document.getElementById('rankingFullTable') || tb;
    const div = document.createElement('div');
    div.id = 'seasonExpiredNotice';
    div.style.cssText = 'margin:0 0 16px;padding:12px 16px;border-left:3px solid var(--accent-gold,#f0a500);font-size:0.85rem;color:var(--text-secondary);border-radius:6px;background:var(--card-bg,rgba(255,255,255,0.04));';
    div.textContent = i18n[currentLang].rank_season_expired.replace('{date}', last.endDate);
    host.parentNode.insertBefore(div, host);
}
function updateRankingDisplay() { if (!rankingTimeline.length || !rankingTimeline[currentTimeIndex]) { renderDoublesEmptyState(); return; } const cn = rankingTimeline[currentTimeIndex], pn = currentTimeIndex > 0 ? rankingTimeline[currentTimeIndex-1] : null; currentDisplayData = calculateRankChanges(cn.data, pn ? pn.data : null, cn.isInitial); currentDisplayData = sortDisplayData(currentSortKey, currentSortDir); renderRankingTable(currentDisplayData); const ind = document.getElementById('sortIndicator'); if (ind) ind.textContent = `${sortKeyLabel(currentSortKey)} ${currentSortDir==='desc'?i18n[currentLang].sort_desc:i18n[currentLang].sort_asc}`; updateSortHeaderHighlight(); const lbl = document.getElementById('currentTimeLabel'); if (lbl) lbl.textContent = getNodeDisplayLabel(cn); syncMobileSortControls(false); }
function sortDisplayData(key, dir) { return [...currentDisplayData].sort((a, b) => { let va, vb; if (key === '胜率') { va = parseWinRate(a['胜率']); vb = parseWinRate(b['胜率']); } else if (key === '姓名') return dir === 'asc' ? (a['姓名']||'').localeCompare(b['姓名']||'', 'zh') : (b['姓名']||'').localeCompare(a['姓名']||'', 'zh'); else if (key === 'rank') { va = a.rank || 0; vb = b.rank || 0; } else if (key === '变化') { va = a.change || 0; vb = b.change || 0; } else if (key === '积分变化') { va = a.pointsChange || 0; vb = b.pointsChange || 0; } else { va = a[key] || 0; vb = b[key] || 0; } return va < vb ? (dir === 'asc' ? -1 : 1) : va > vb ? (dir === 'asc' ? 1 : -1) : 0; }); }
function renderRankingTable(data) { const tb = document.getElementById('rankingFullBody'); if (!tb) return; renderMobileRanking(data); mrankSyncMeta(); const L = i18n[currentLang] || {}; if (!data || !data.length) { tb.innerHTML = `<tr><td colspan="7" style="text-align:center;padding:40px;">${i18n[currentLang].rank_no_data}</td></tr>`; return; } tb.innerHTML = ''; const currentSnapshotDate = rankingTimeline[currentTimeIndex]?.time || ''; data.forEach((p, i) => { const tr = document.createElement('tr'); const wr = p['胜率'] || '0%', wd = wr === '#DIV/0!' || wr === '-' ? '0%' : wr; let ch = '', pch = ''; if (p.changeType === 'up') ch = `<span class="rank-change rank-up">▲${Math.abs(p.change)}</span>`; else if (p.changeType === 'down') ch = `<span class="rank-change rank-down">▼${Math.abs(p.change)}</span>`; else if (p.changeType === 'new') ch = '<span class="rank-new">NEW</span>'; else ch = '<span class="rank-same">-</span>'; if (p.pointsChangeType === 'up') pch = `<span class="rank-change rank-up">▲${Math.abs(p.pointsChange).toFixed(1)}</span>`; else if (p.pointsChangeType === 'down') pch = `<span class="rank-change rank-down">▼${Math.abs(p.pointsChange).toFixed(1)}</span>`; else if (p.pointsChangeType === 'new') pch = '<span class="rank-new">NEW</span>'; else pch = '<span class="rank-same">-</span>'; const pn = String(p['姓名'] || '-'); const pnSafe = escapeHtml(pn); const pnShow = escapeHtml(playerDisplayName(pn)); const sds = escapeHtml(currentSnapshotDate || ''); const pairParts = splitPairNames(pn); let nc;
if (pairParts) {
    /* 双打组合行：逐成员链个人页（组合无独立档案），收据按钮打开组合积分明细 */
    nc = pairParts.map(m => { const mu = getUidForPlayerName(m); const ms = escapeHtml(playerDisplayName(m)); return mu != null ? `<a class="player-name-link" href="player.html?uid=${mu}" title="${L.rank_view_player_page}">${ms}</a>` : ms; }).join('<span class="pair-name-sep">/</span>');
} else {
    const uid = getUidForPlayerName(pn); nc = pnShow; if (uid != null) { nc = `<a class="player-name-link" href="player.html?uid=${uid}" title="${L.rank_view_player_page}">${pnShow}</a>`; } else if (scoreLogData.length > 0) { nc = `<span class="player-name-link" role="button" tabindex="0" data-player="${pnSafe}" data-snapshot="${sds}" title="${L.rank_click_detail}">${pnShow}</span>`; }
}
if (scoreLogData.length > 0) nc += ` <button class="score-detail-icon" type="button" data-player="${pnSafe}" data-snapshot="${sds}" title="${L.score_detail_title}"><i class="fa-solid fa-receipt"></i></button>`; tr.innerHTML = `<td>${p.rank || i + 1}</td><td>${nc}</td><td><strong>${(p['当前积分'] || 0).toFixed(1)}</strong></td><td data-label="${i18n[currentLang].rank_col_points_change}">${pch}</td><td data-label="${i18n[currentLang].rank_col_change}">${ch}</td><td data-label="${i18n[currentLang].rank_col_matches}">${p['总场次'] || 0}</td><td data-label="${i18n[currentLang].rank_col_winrate}">${wd}</td>`; tb.appendChild(tr); }); }
function updateSortHeaderHighlight() { document.querySelectorAll('.ranking-table-full th.sortable').forEach(th => { th.classList.remove('active-sort'); if (th.getAttribute('data-sort') === currentSortKey) th.classList.add('active-sort'); }); }
function setupSortListeners() { document.querySelectorAll('.ranking-table-full th.sortable').forEach(th => { const nt = th.cloneNode(true); th.parentNode.replaceChild(nt, th); nt.addEventListener('click', () => { const key = nt.getAttribute('data-sort'); currentSortDir = key === currentSortKey ? (currentSortDir === 'desc' ? 'asc' : 'desc') : 'desc'; currentSortKey = key; currentDisplayData = sortDisplayData(key, currentSortDir); renderRankingTable(currentDisplayData); updateSortHeaderHighlight(); document.querySelectorAll('.ranking-table-full th.sortable').forEach(h => { const a = h.querySelector('.sort-arrow'); if (a) a.innerHTML = ''; }); const ar = nt.querySelector('.sort-arrow'); if (ar) ar.innerHTML = currentSortDir === 'desc' ? '&#9660;' : '&#9650;'; nt.classList.add('active-sort'); document.getElementById('sortIndicator').textContent = `${sortKeyLabel(key)} ${currentSortDir === 'desc' ? i18n[currentLang].sort_desc : i18n[currentLang].sort_asc}`; syncMobileSortControls(false); }); }); }

/* ---- 移动端排序控件（卡片视图下替代表头排序）---- */
const MOBILE_SORT_KEYS = [['rank', 'rank_col_rank'], ['姓名', 'rank_col_name'], ['当前积分', 'rank_col_points'], ['积分变化', 'rank_col_points_change'], ['变化', 'rank_col_change'], ['总场次', 'rank_col_matches'], ['胜率', 'rank_col_winrate']];
/* 排序字段 → i18n 显示名（排序指示符等处不能直接显示原始字段键） */
function sortKeyLabel(key) { const m = MOBILE_SORT_KEYS.find(([v]) => v === key); return m ? (i18n[currentLang][m[1]] || key) : key; }
function syncMobileSortControls(rebuild) {
    const sel = document.getElementById('mobileSortSelect'), dir = document.getElementById('mobileSortDir');
    if (!sel || !dir) return;
    if (rebuild !== false) sel.innerHTML = MOBILE_SORT_KEYS.map(([v, k]) => `<option value="${v}">${i18n[currentLang][k]}</option>`).join('');
    if ([...sel.options].some(o => o.value === currentSortKey)) sel.value = currentSortKey;
    dir.innerHTML = currentSortDir === 'desc' ? '&#9660;' : '&#9650;';
}
function applyMobileSort() {
    currentDisplayData = sortDisplayData(currentSortKey, currentSortDir);
    renderRankingTable(currentDisplayData);
    updateSortHeaderHighlight();
    const ind = document.getElementById('sortIndicator');
    if (ind) ind.textContent = `${sortKeyLabel(currentSortKey)} ${currentSortDir === 'desc' ? i18n[currentLang].sort_desc : i18n[currentLang].sort_asc}`;
}
function setupMobileSortControls() {
    const sel = document.getElementById('mobileSortSelect'), dir = document.getElementById('mobileSortDir');
    if (!sel || !dir) return;
    syncMobileSortControls();
    sel.addEventListener('change', () => { currentSortKey = sel.value; applyMobileSort(); syncMobileSortControls(false); });
    dir.addEventListener('click', () => {
        currentSortDir = currentSortDir === 'desc' ? 'asc' : 'desc';
        applyMobileSort();
        document.querySelectorAll('.ranking-table-full th.sortable .sort-arrow').forEach(a => { a.innerHTML = ''; });
        const active = document.querySelector(`.ranking-table-full th.sortable[data-sort="${currentSortKey}"]`);
        if (active) { const ar = active.querySelector('.sort-arrow'); if (ar) ar.innerHTML = currentSortDir === 'desc' ? '&#9660;' : '&#9650;'; }
        syncMobileSortControls(false);
    });
}
/* ---- 积分数据表导出为图片（跨平台） ---- */
function setupRankTableExport() {
    const btn = document.getElementById('exportRankBtn');
    if (!btn) return;
    const doExport = limit => {
        if (!currentDisplayData || !currentDisplayData.length || !rankingTimeline.length) return;
        const cn = rankingTimeline[currentTimeIndex];
        let rows = currentDisplayData;
        let subtitle = `${cn?.label || ''} · ${document.getElementById('sortIndicator')?.textContent || ''}`.replace(/^ · /, '');
        let filenameBase = 'wfls-points-table';
        if (limit) {
            /* 按实际名次截取（同分并列者一并保留），保证导出图片中 # 列与真实排名一致 */
            rows = [...currentDisplayData].filter(p => p.rank && p.rank <= limit).sort((a, b) => (a.rank || 0) - (b.rank || 0));
            subtitle += ` · ${i18n[currentLang].rank_export_top_sub.replace('{n}', limit)}`;
            filenameBase += `-top${limit}`;
        }
        /* 积分/排名变化列的对比基准 = 时间线上前一节点；赛季初始节点或首节点无基准（变化列全 NEW），不附日期 */
        const prevNode = (cn && currentTimeIndex > 0 && !cn.isInitial) ? rankingTimeline[currentTimeIndex - 1] : null;
        if (prevNode) subtitle += ` · ${i18n[currentLang].rank_export_delta_ref.replace('{date}', getNodeDisplayLabel(prevNode))}`;
        const isDbl = rankingMode === 'doubles';
        exportRankTableAsImage(rows, { title: (i18n[currentLang].rank_title || '') + (isDbl ? ` · ${i18n[currentLang].rank_mode_doubles}` : ''), subtitle, filenameBase: isDbl ? 'wfls-points-table-doubles' : 'wfls-points-table' });
    };
    btn.addEventListener('click', () => doExport(null));
    attachRankExportMenu(btn, doExport);
    /* 移动端表头行的第二个导出按钮（图标版）：同一 doExport + 菜单（幂等守卫防重复挂） */
    const mbtn = document.getElementById('mrankExportBtn');
    if (mbtn) { mbtn.addEventListener('click', () => doExport(null)); attachRankExportMenu(mbtn, doExport); }
    /* 积分规则入口：单药丸 + 下拉切换（单打 q1 / 双打 q4），桌面与移动端 hero 两处 */
    const rulesLinks = [
        { key: 'rank_rules_menu_q1', href: 'detail.html?type=qa&id=q1' },
        { key: 'rank_qa_btn_doubles', href: 'detail.html?type=qa&id=q4' }
    ];
    attachDocLinkMenu(document.getElementById('rankRulesBtn'), rulesLinks);
    attachDocLinkMenu(document.getElementById('mrankRulesBtn'), rulesLinks);
}
/* 语言切换时同步下拉文案与卡片标签 */
if (typeof updateRankingHeaders === 'function') {
    const _origUpdateRankingHeaders = updateRankingHeaders;
    updateRankingHeaders = function () { _origUpdateRankingHeaders(); if (typeof currentDisplayData !== 'undefined' && currentDisplayData && currentDisplayData.length && rankingTimeline[currentTimeIndex]) renderRankingTable(currentDisplayData); syncMobileSortControls(); const ind = document.getElementById('sortIndicator'); if (ind) ind.textContent = `${sortKeyLabel(currentSortKey)} ${currentSortDir === 'desc' ? i18n[currentLang].sort_desc : i18n[currentLang].sort_asc}`; };
}

/* 语言切换时同步下拉文案与卡片标签 */
if (typeof updateRankingHeaders === 'function') {
    const _origUpdateRankingHeaders = updateRankingHeaders;
    updateRankingHeaders = function () { _origUpdateRankingHeaders(); if (typeof currentDisplayData !== 'undefined' && currentDisplayData && currentDisplayData.length && rankingTimeline[currentTimeIndex]) renderRankingTable(currentDisplayData); syncMobileSortControls(); const ind = document.getElementById('sortIndicator'); if (ind) ind.textContent = `${sortKeyLabel(currentSortKey)} ${currentSortDir === 'desc' ? i18n[currentLang].sort_desc : i18n[currentLang].sort_asc}`; };
}

/* ===== 移动端排行榜（≤768px；与表格同数据源双渲染，显隐由 CSS 控制）=====
   卡片 = 名次徽章 + 姓名（组合逐成员链个人页）+ 大积分 + 趋势；
   整卡点击打开积分明细弹窗（复用 showScoreDetail）；前三名 Podium 特殊卡 */
let mrankSearchQuery = '';
const mrankOpenCards = new Set();   // 展开中的卡片（按球员/组合名记忆，重渲染后保持展开态）
let mrankRailSig = '';              // 滑轨内容签名（模式/语言/时间线变化时才重建）
let mrankMetaKey = '';              // 当前节点+语言签名（同节点重渲染不重启动画）
let mrankPendingDir = 0;            // 下一次卡片渲染的切换方向（1 新→旧 / -1 旧→新）

function mrankChangeHtml(type, val, isPoints) {
    if (type === 'up') return `<span class="rank-change rank-up">▲${isPoints ? Math.abs(val).toFixed(1) : Math.abs(val)}</span>`;
    if (type === 'down') return `<span class="rank-change rank-down">▼${isPoints ? Math.abs(val).toFixed(1) : Math.abs(val)}</span>`;
    if (type === 'new') return '<span class="rank-new">NEW</span>';
    return '';
}

/* 姓名单元格：与表格同逻辑（组合逐成员链个人页 / 单人链档案 / 无档案纯文本）。
   整卡点击已委托打开明细，名字内不再重复挂 data-player，避免双触发 */
function mrankNameHtml(pn, L) {
    const pairParts = splitPairNames(pn);
    if (pairParts) {
        return pairParts.map(m => { const mu = getUidForPlayerName(m); const ms = escapeHtml(playerDisplayName(m)); return mu != null ? `<a class="player-name-link" href="player.html?uid=${mu}" title="${L.rank_view_player_page}">${ms}</a>` : ms; }).join('<span class="pair-name-sep">/</span>');
    }
    const uid = getUidForPlayerName(pn);
    const shown = escapeHtml(playerDisplayName(pn));
    if (uid != null) return `<a class="player-name-link" href="player.html?uid=${uid}" title="${L.rank_view_player_page}">${shown}</a>`;
    return shown;
}

function mrankCardHtml(p, sds, L) {
    const pn = String(p['姓名'] || '-');
    const wr = p['胜率'] || '0%'; const wd = wr === '#DIV/0!' || wr === '-' ? '0%' : wr;
    const pch = mrankChangeHtml(p.pointsChangeType, p.pointsChange, true);
    const pts = (p['当前积分'] || 0).toFixed(1);
    const rank = p.rank || 0;
    const rankCls = rank === 1 ? ' r1' : rank === 2 ? ' r2' : rank === 3 ? ' r3' : '';
    const open = mrankOpenCards.has(pn);
    const pnSafe = escapeHtml(pn);
    const aria = `${playerDisplayName(pn)} ${pts}`;
    return `<div class="mrank-card${open ? ' open' : ''}" data-mrank-player="${pnSafe}" data-mrank-snapshot="${sds}">
        <div class="mrank-head" role="button" tabindex="0" aria-expanded="${open}" aria-label="${escapeHtml(aria)}">
            <span class="mrank-rank${rankCls}">${rank || '·'}</span>
            <span class="mrank-name">${mrankNameHtml(pn, L)}</span>
            <span class="mrank-stat">${p['总场次'] || 0}</span>
            <span class="mrank-stat">${wd}</span>
            <span class="mrank-stat">${pch || '-'}</span>
            <span class="mrank-pts">${pts}</span>
            <i class="fa-solid fa-chevron-down mrank-chev" aria-hidden="true"></i>
        </div>
        <div class="mrank-x">
            <button type="button" class="mrank-detail-link" data-player="${pnSafe}" data-snapshot="${sds}"><i class="fa-solid fa-receipt" aria-hidden="true"></i> ${L.mrank_expand_detail}</button>
        </div>
    </div>`;
}

function renderMobileRanking(data) {
    const board = document.getElementById('mrankBoard');
    const dir = mrankPendingDir;
    mrankPendingDir = 0;
    if (!board) return;
    const L = i18n[currentLang] || {};
    if (!data || !data.length) {
        board.innerHTML = `<div class="mrank-empty">${escapeHtml(rankingMode === 'doubles' ? i18n[currentLang].rank_doubles_empty : i18n[currentLang].rank_no_data)}</div>`;
        if (dir) mrankAnimateBoard(board, dir);
        return;
    }
    const sds = escapeHtml(rankingTimeline[currentTimeIndex]?.time || '');
    const q = mrankSearchQuery.trim().toLowerCase();
    /* 模糊搜索（与个人数据页同款 playerSearchScore）：姓名/别名/编号/拼音全拼/首字母/字符顺序子序列；
       双打组合取两名成员的最高分 */
    const rows = q ? data.filter(p => {
        const pn = String(p['姓名'] || '');
        if (playerSearchScore(pn, getPlayerByName(pn), q) > 0) return true;
        const parts = splitPairNames(pn);
        return parts ? parts.some(m => playerSearchScore(m, getPlayerByName(m), q) > 0) : false;
    }) : data;
    if (!rows.length) { board.innerHTML = `<div class="mrank-empty">${escapeHtml(i18n[currentLang].mrank_no_result)}</div>`; if (dir) mrankAnimateBoard(board, dir); return; }
    board.innerHTML = rows.map(p => mrankCardHtml(p, sds, L)).join('');
    if (dir) mrankAnimateBoard(board, dir);
}

/* 切换节点时的卡片入场：方向感知 + 逐卡 16ms 错峰（搜索/排序重渲染不触发） */
function mrankAnimateBoard(board, dir) {
    if (!board || !dir) return;
    board.dataset.mrankDir = dir > 0 ? 'next' : 'prev';
    for (let i = 0; i < board.children.length; i++) board.children[i].style.setProperty('--mrank-i', Math.min(i, 9));
    board.classList.remove('mrank-swap');
    void board.offsetWidth;
    board.classList.add('mrank-swap');
    clearTimeout(board._mrankSwapTimer);
    board._mrankSwapTimer = setTimeout(() => board.classList.remove('mrank-swap'), 780);
}

/* ===== 时间轴滑轨（移动端）：横向列出全部节点，滑动指示器 + 自动居中 ===== */
/* 滑轨短标签：M/D（完整日期在 aria-label 与抽屉里） */
function mrankRailDate(ds) {
    const p = String(ds || '').split('-');
    if (p.length < 3 || isNaN(+p[1]) || isNaN(+p[2])) return String(ds || '');
    return `${+p[1]}/${+p[2]}`;
}
function mrankRailChipLabel(n) {
    if (!n) return '';
    const L = i18n[currentLang] || {};
    if (n.isRealtime) return L.mrank_rail_live || L.rank_realtime_label || '';
    if (n.isInitial) return L.mrank_rail_initial || L.season_initial_label || '';
    return mrankRailDate(n.time);
}
function mrankRailSignature() {
    const t = rankingTimeline;
    return `${rankingMode}|${currentLang}|${t.length}|${t[0] ? t[0].time : ''}|${t.length ? t[t.length - 1].time : ''}`;
}

/* 按签名重建滑轨（模式/语言/时间线变化才重建；切换节点只移动指示器） */
function mrankRenderRail(force) {
    const rail = document.getElementById('mrankNodeRail');
    const card = document.getElementById('mrankTime');
    if (!rail) return false;
    const sig = mrankRailSignature();
    if (!force && sig === mrankRailSig && rail.children.length) return false;
    mrankRailSig = sig;
    if (!rankingTimeline.length) {
        rail.innerHTML = '';
        if (card) card.classList.add('is-empty');
        return true;
    }
    if (card) card.classList.remove('is-empty');
    const L = i18n[currentLang] || {};
    const ariaTpl = L.mrank_node_aria || '{label} · {n}';
    let html = '<span class="mrank-rail-ind" aria-hidden="true"></span>';
    let lastSeason = null;
    rankingTimeline.forEach((n, i) => {
        if (n.season && n.season !== lastSeason) {
            html += `<span class="mrank-rail-season" aria-hidden="true">${escapeHtml(seasonShortLabel(n.season))}</span>`;
            lastSeason = n.season;
        }
        const cls = ['mrank-chip'];
        if (n.isInitial) cls.push('is-initial');
        if (n.isRealtime) cls.push('is-live');
        if (i === currentTimeIndex) cls.push('active');
        const dot = (n.isRealtime || n.isInitial) ? '<span class="mrank-chip-dot" aria-hidden="true"></span>' : '';
        const aria = ariaTpl.replace('{label}', getNodeDisplayLabel(n)).replace('{n}', n.data ? n.data.length : 0);
        html += `<button type="button" class="${cls.join(' ')}" data-index="${i}" tabindex="-1" aria-label="${escapeHtml(aria)}"${i === currentTimeIndex ? ' aria-current="true"' : ''}>${dot}<span class="mrank-chip-lb">${escapeHtml(mrankRailChipLabel(n))}</span></button>`;
    });
    rail.innerHTML = html;
    mrankSyncRail({ center: true, smooth: false });
    return true;
}

function mrankReducedMotion() {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
}

/* 胶囊换位：先拉长再回弹（果冻感），结束后落回最终内联位置 */
function mrankLiquidPill(ind, x0, w0, x1, w1) {
    const dir = x1 >= x0 ? 1 : -1;
    const stretch = Math.min(20, 9 + Math.abs(x1 - x0) * 0.028);
    const wMax = Math.max(w0, w1) + stretch;
    ind.classList.add('is-traveling');
    const anim = ind.animate([
        { transform: `translate3d(${x0}px,0,0)`, width: `${w0}px`, offset: 0 },
        { transform: `translate3d(${x0 + (x1 - x0) * 0.64}px,0,0)`, width: `${wMax}px`, offset: 0.44, easing: 'cubic-bezier(0.18, 0.82, 0.28, 1)' },
        { transform: `translate3d(${x1 + dir * 3}px,0,0)`, width: `${Math.max(26, w1 - 6)}px`, offset: 0.8, easing: 'cubic-bezier(0.34, 0.7, 0.4, 1)' },
        { transform: `translate3d(${x1}px,0,0)`, width: `${w1}px`, offset: 1 }
    ], { duration: 480, easing: 'linear', fill: 'none' });
    clearTimeout(ind._mrankTravelTimer);
    ind._mrankTravelTimer = setTimeout(() => ind.classList.remove('is-traveling'), 640);
    if (anim) anim.onfinish = () => {
        clearTimeout(ind._mrankTravelTimer);
        ind.classList.remove('is-traveling');
    };
}

/* 同步滑轨选中态 + 指示器位置（可选自动居中；roving tabindex 供键盘左右切换） */
function mrankSyncRail(opts) {
    const rail = document.getElementById('mrankNodeRail');
    if (!rail) return;
    const chips = rail.querySelectorAll('.mrank-chip');
    if (!chips.length) return;
    let active = null;
    chips.forEach(c => {
        const on = +c.dataset.index === currentTimeIndex;
        c.classList.toggle('active', on);
        c.tabIndex = on ? 0 : -1;
        if (on) { c.setAttribute('aria-current', 'true'); active = c; }
        else c.removeAttribute('aria-current');
    });
    const ind = rail.querySelector('.mrank-rail-ind');
    if (active && ind) {
        const w1 = active.offsetWidth;
        if (!w1) return;               /* 滑轨当前不可见（桌面端 / 空状态） */
        const x1 = active.offsetLeft;
        const x0 = ind._mrankX, w0 = ind._mrankW;
        ind.style.width = `${w1}px`;
        ind.style.transform = `translate3d(${x1}px,0,0)`;
        if (x0 != null && w0 != null && ind.animate && !mrankReducedMotion()) {
            const dist = Math.abs(x1 - x0);
            if (dist > 0.5 || Math.abs(w1 - w0) > 0.5) mrankLiquidPill(ind, x0, w0, x1, w1);
        }
        ind._mrankX = x1; ind._mrankW = w1;
        ind.classList.add('ready');
    }
    if (active && opts && opts.center) {
        /* 已完整可见就不挪动滑轨，避免点边缘节点时整条滑轨跟着平移 */
        const left = rail.scrollLeft, right = left + rail.clientWidth;
        const c0 = active.offsetLeft, c1 = c0 + active.offsetWidth;
        /* 留 18px 余量：滑轨两端有渐隐遮罩，选中胶囊贴边会被切掉圆头 */
        if (c0 < left + 18 || c1 > right - 18) {
            const target = c0 + active.offsetWidth / 2 - rail.clientWidth / 2;
            const max = Math.max(0, rail.scrollWidth - rail.clientWidth);
            rail.scrollTo({ left: Math.max(0, Math.min(target, max)), behavior: (opts.smooth && !mrankReducedMotion()) ? 'smooth' : 'auto' });
        }
    }
}

/* 选中节点（桌面侧栏 / 抽屉 / 滑轨共用）：记录方向供卡片入场动画使用 */
function mrankSelectNode(index, opts) {
    opts = opts || {};
    if (!Number.isInteger(index) || index < 0 || index >= rankingTimeline.length) return;
    if (opts.closeSheet) {
        const sheet = document.getElementById('mrankNodeSheet');
        if (sheet) mrankCloseSheet(sheet);
    }
    if (index === currentTimeIndex) return;
    const dir = index > currentTimeIndex ? 1 : -1;
    currentTimeIndex = index;
    currentSortKey = '当前积分'; currentSortDir = 'desc';
    mrankPendingDir = dir;
    updateRankingDisplay();
    renderTimeNodeList();
}

/* 节点卡文案 + 滑轨同步（同节点重渲染——搜索/排序——不重启标签动画、不重复居中） */
function mrankSyncMeta() {
    const rebuilt = mrankRenderRail();
    const node = rankingTimeline[currentTimeIndex];
    const card = document.getElementById('mrankTime');
    const label = document.getElementById('mrankTimeLabel');
    const count = document.getElementById('mrankTimeCount');
    const key = `${rankingMode}|${currentTimeIndex}|${currentLang}`;
    const changed = key !== mrankMetaKey;
    mrankMetaKey = key;
    if (!node) {
        if (card) card.classList.add('is-empty');
        if (label) label.textContent = i18n[currentLang].rank_sidebar_title || '';
        if (count) count.textContent = '';
        mrankSyncSortBtn();
        return;
    }
    if (card) { card.classList.remove('is-empty'); card.classList.toggle('is-live', !!node.isRealtime); }
    if (label) {
        label.textContent = getNodeDisplayLabel(node);
        if (changed) { label.classList.remove('is-swap'); void label.offsetWidth; label.classList.add('is-swap'); }
    }
    if (count) count.textContent = i18n[currentLang].rank_ppl.replace('{n}', node.data ? node.data.length : 0);
    mrankSyncRail({ center: changed || rebuilt, smooth: changed && !rebuilt });
    mrankSyncSortBtn();
}

/* 列头排序状态同步（亚运 Rk ⇅ / Total ⇅ 同款：当前排序列高亮 + 方向箭头） */
function mrankSyncSortBtn() {
    document.querySelectorAll('.mrank-col-sort').forEach(btn => {
        const active = btn.dataset.key === currentSortKey;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-sort', active ? (currentSortDir === 'desc' ? 'descending' : 'ascending') : 'none');
        const ic = btn.querySelector('i');
        if (ic) {
            ic.className = `fa-solid fa-caret-${currentSortDir === 'desc' ? 'down' : 'up'}`;
            ic.style.visibility = active ? 'visible' : 'hidden';
        }
    });
}

/* 时间线抽屉内容：实时节点置顶 + 赛季分组（非当前赛季折叠），与桌面侧栏同结构 */
function mrankBuildNodeSheet() {
    const body = document.getElementById('mrankNodeSheetBody');
    if (!body) return;
    const L = i18n[currentLang] || {};
    if (!rankingTimeline.length) { body.innerHTML = `<div class="mrank-empty">${escapeHtml(i18n[currentLang].rank_no_data)}</div>`; return; }
    const realtime = [], regular = [];
    rankingTimeline.forEach((n, i) => (n.isRealtime ? realtime : regular).push({ ...n, index: i }));
    const nodeBtn = (n, i) => {
        const active = n.index === currentTimeIndex;
        return `<button type="button" class="time-node-item${active ? ' active' : ''}${n.isInitial ? ' initial-node' : ''}" data-index="${n.index}"${active ? ' aria-current="true"' : ''} style="--mrank-i:${Math.min(i, 12)}"><span class="node-dot"></span>${escapeHtml(getNodeDisplayLabel(n))}<span class="node-count">${i18n[currentLang].rank_ppl.replace('{n}', n.data.length)}</span>${active ? '<i class="fa-solid fa-check mrank-node-check" aria-hidden="true"></i>' : ''}</button>`;
    };
    let html = '';
    realtime.forEach((n, i) => { html += `<div class="realtime-group"><div class="realtime-header"><i class="fa-solid fa-clock"></i><span class="realtime-label">${L.rank_realtime_header}</span></div><ul class="season-node-list">${nodeBtn(n, i)}</ul></div>`; });
    const seasons = {};
    regular.forEach(n => { const s = n.season || L.wtt_default_season; (seasons[s] = seasons[s] || []).push(n); });
    const curSeason = rankingTimeline[currentTimeIndex]?.season;
    Object.entries(seasons).forEach(([season, nodes]) => {
        const collapsed = season !== curSeason ? ' collapsed' : '';
        html += `<div class="season-group${collapsed}"><div class="season-header"><i class="fa-solid fa-chevron-down season-arrow"></i><span class="season-label">${escapeHtml(seasonLabel(season))}</span><span class="season-count">${L.rank_node_count.replace('{n}', nodes.length)}</span></div><ul class="season-node-list">${nodes.map(nodeBtn).join('')}</ul></div>`;
    });
    body.innerHTML = html;
}

function mrankOpenSheet(ov) {
    if (!ov) return;
    ov.classList.add('active');
    document.body.style.overflow = 'hidden';
    /* 打开时把当前节点滚到抽屉可视区中部（长赛季不必再手动找） */
    const body = ov.querySelector('.sheet-body');
    if (body) {
        const active = body.querySelector('.time-node-item.active');
        if (active) requestAnimationFrame(() => {
            const br = body.getBoundingClientRect(), ar = active.getBoundingClientRect();
            body.scrollTop += ar.top - br.top - Math.max(0, (body.clientHeight - ar.height) / 2);
        });
    }
    const c = ov.querySelector('.sheet-close');
    if (c) try { c.focus({ preventScroll: true }); } catch (e) { /* 忽略 */ }
}
function mrankCloseSheet(ov) {
    if (!ov) return;
    ov.classList.remove('active');
    if (!document.querySelector('.sheet-overlay.active') && !(scoreDetailModal && scoreDetailModal.classList.contains('active'))) document.body.style.overflow = '';
}

/* 抽屉下拉关闭：拖动把手/标题栏跟手，超过 90px 松手关闭，否则回弹 */
function mrankBindSheetDrag(ov) {
    if (!ov || ov._dragBound) return;
    const panel = ov.querySelector('.sheet-panel');
    const head = ov.querySelector('.sheet-head');
    const handle = ov.querySelector('.sheet-handle');
    if (!panel) return;
    ov._dragBound = true;
    let startY = 0, dy = 0, dragging = false;
    const onDown = e => {
        if (e.target.closest('button')) return;
        dragging = true; startY = e.clientY; dy = 0;
        panel.style.transition = 'none';
        try { e.currentTarget.setPointerCapture(e.pointerId); } catch (err) { /* 忽略 */ }
    };
    const onMove = e => {
        if (!dragging) return;
        dy = Math.max(0, e.clientY - startY);
        panel.style.transform = `translateY(${dy <= 120 ? dy : 120 + (dy - 120) * 0.35}px)`;
    };
    const onUp = () => {
        if (!dragging) return;
        dragging = false;
        panel.style.transition = '';
        panel.style.transform = '';
        if (dy > 90) mrankCloseSheet(ov);
        dy = 0;
    };
    [handle, head].forEach(el => {
        if (!el) return;
        el.style.touchAction = 'none';
        el.addEventListener('pointerdown', onDown);
        el.addEventListener('pointermove', onMove);
        el.addEventListener('pointerup', onUp);
        el.addEventListener('pointercancel', onUp);
    });
}

/* 事件绑定（loadRankingData 时一次；DOM 常驻，用 _bound 防重复） */
function setupMobileRanking() {
    const search = document.getElementById('mrankSearch');
    if (search && !search._bound) {
        search._bound = true;
        search.addEventListener('input', () => { mrankSearchQuery = search.value || ''; renderMobileRanking(currentDisplayData); });
    }
    const searchClear = document.getElementById('mrankSearchClear');
    if (searchClear && !searchClear._bound) {
        searchClear._bound = true;
        searchClear.addEventListener('click', () => { const s = document.getElementById('mrankSearch'); if (s) s.value = ''; mrankSearchQuery = ''; renderMobileRanking(currentDisplayData); });
    }
    /* 列头直排（亚运表头同款）：点列 = 按该列排序；同列再点 = 升降切换 */
    document.querySelectorAll('.mrank-col-sort').forEach(btn => {
        if (btn._bound) return;
        btn._bound = true;
        btn.addEventListener('click', () => {
            const key = btn.dataset.key;
            if (currentSortKey === key) currentSortDir = currentSortDir === 'desc' ? 'asc' : 'desc';
            else { currentSortKey = key; currentSortDir = 'desc'; }
            applyMobileSort();
        });
    });
    const timeAll = document.getElementById('mrankTimeAll'), nodeSheet = document.getElementById('mrankNodeSheet');
    if (timeAll && nodeSheet && !timeAll._bound) { timeAll._bound = true; timeAll.addEventListener('click', () => { mrankBuildNodeSheet(); mrankOpenSheet(nodeSheet); }); }
    if (nodeSheet) {
        if (!nodeSheet._bound) {
            nodeSheet._bound = true;
            nodeSheet.addEventListener('click', e => { if (e.target === nodeSheet) mrankCloseSheet(nodeSheet); });
            nodeSheet.querySelector('.sheet-close')?.addEventListener('click', () => mrankCloseSheet(nodeSheet));
        }
        mrankBindSheetDrag(nodeSheet);
    }
    /* 滑轨：点选节点；←/→/Home/End 切换（roving tabindex），选中后焦点跟到新节点 */
    const rail = document.getElementById('mrankNodeRail');
    if (rail && !rail._bound) {
        rail._bound = true;
        rail.addEventListener('click', e => {
            const chip = e.target.closest('.mrank-chip');
            if (chip) mrankSelectNode(parseInt(chip.dataset.index, 10));
        });
        rail.addEventListener('keydown', e => {
            if (!rankingTimeline.length) return;
            if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && e.key !== 'Home' && e.key !== 'End') return;
            e.preventDefault();
            let next = currentTimeIndex;
            if (e.key === 'ArrowLeft') next = Math.max(0, currentTimeIndex - 1);
            else if (e.key === 'ArrowRight') next = Math.min(rankingTimeline.length - 1, currentTimeIndex + 1);
            else if (e.key === 'Home') next = 0;
            else next = rankingTimeline.length - 1;
            if (next === currentTimeIndex) return;
            mrankSelectNode(next);
            const active = rail.querySelector('.mrank-chip.active');
            if (active) try { active.focus({ preventScroll: true }); } catch (err) { /* 忽略 */ }
        });
    }
    if (!window._mrankRailResize) {
        window._mrankRailResize = true;
        let rt = 0;
        window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => mrankSyncRail({ center: true, smooth: false }), 140); });
    }
    const nodeBody = document.getElementById('mrankNodeSheetBody');
    if (nodeBody && !nodeBody._bound) {
        nodeBody._bound = true;
        nodeBody.addEventListener('click', e => {
            const hdr = e.target.closest('.season-header');
            if (hdr) { hdr.closest('.season-group')?.classList.toggle('collapsed'); return; }
            const item = e.target.closest('.time-node-item');
            if (!item) return;
            mrankSelectNode(parseInt(item.getAttribute('data-index'), 10), { closeSheet: true });
        });
    }
    const board = document.getElementById('mrankBoard');
    if (board && !board._bound) {
        board._bound = true;
        /* 手风琴展开/收起：点卡头切换（a 链接正常跳转；明细按钮走 document 级 data-player 委托） */
        const toggle = e => {
            const head = e.target.closest('.mrank-head');
            if (!head || e.target.closest('a')) return;
            if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
            e.preventDefault();
            const card = head.closest('.mrank-card');
            if (!card) return;
            const pn = card.dataset.mrankPlayer;
            const willOpen = !card.classList.contains('open');
            card.classList.toggle('open', willOpen);
            head.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
            if (willOpen) mrankOpenCards.add(pn); else mrankOpenCards.delete(pn);
        };
        board.addEventListener('click', toggle);
        board.addEventListener('keydown', toggle);
    }
    if (!document.body._mrankEsc) {
        document.body._mrankEsc = true;
        document.addEventListener('keydown', e => { if (e.key !== 'Escape') return; document.querySelectorAll('.sheet-overlay.active').forEach(ov => mrankCloseSheet(ov)); });
    }
    /* 首屏加载即同步移动端文案（setLanguage 仅在切换时触发 reapply，初始化需自行补齐） */
    const L0 = i18n[currentLang] || {};
    if (search) search.placeholder = L0.mrank_search_ph || '';
    document.querySelectorAll('.sheet-close').forEach(b => b.setAttribute('aria-label', L0.mrank_close || ''));
    mrankSyncSortBtn();
}
