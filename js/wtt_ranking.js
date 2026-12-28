/* ========================================
   wtt_ranking.js - WTT 国际乒联积分排名（彩蛋页面）
   复用 score-engine.js 核心计算逻辑
   ======================================== */

// 注意：wttScoreLogData、wttInitialScoresData 等共享变量由 wtt_common.js 声明
// 本文件仅声明 wtt_ranking.js 独有的局部变量

/* 比分列仅在该球员窗口内存在含「比分/局分」的记录时显示（存量旧数据无比分，避免空列） */
function toggleScoreDetailScoreCol(show) { const th = document.getElementById('scoreDetailScoreHead'); if (th) th.style.display = show ? '' : 'none'; }

/* ===== 移动端积分明细：紧密列表偏好（与 ranking.html 共用 localStorage 键） ===== */
const WTT_SD_COMPACT_KEY = 'wfls-score-detail-compact.v1';
let wttScoreDetailCompact = safeStorage.get(WTT_SD_COMPACT_KEY) === '1';

function wttSdSyncCompactToggle() {
    const cb = document.getElementById('scoreDetailCompactToggle');
    if (cb) cb.checked = wttScoreDetailCompact;
    const card = scoreDetailModal && scoreDetailModal.querySelector('.score-detail-modal');
    if (card) card.classList.toggle('sd-dense', wttScoreDetailCompact && card.classList.contains('sd-cards'));
}
(function bindWttScoreDetailCompactToggle() {
    const cb = document.getElementById('scoreDetailCompactToggle');
    if (!cb) return;
    cb.checked = wttScoreDetailCompact;
    cb.addEventListener('change', () => {
        wttScoreDetailCompact = cb.checked;
        safeStorage.set(WTT_SD_COMPACT_KEY, wttScoreDetailCompact ? '1' : '0');
        wttSdSyncCompactToggle();
    });
})();

/* ===== 移动端积分明细卡片（≤768px；桌面表格不变） ===== */
function sdWeekdayLabel(dateStr) {
    const d = new Date(dateStr + 'T00:00:00');
    if (isNaN(d.getTime())) return '';
    try {
        return d.toLocaleDateString(currentLang === 'en' ? 'en-US' : 'zh-CN', { weekday: 'short' });
    } catch (e) { return ''; }
}

function wttSdMobileCardHtml(r, i, player, hasScore) {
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
        const mdUrl = buildMatchDetailUrl(r.date, r.type, r.rawW, r.rawL, r.n, wttCurrentCategory);
        const aria = (T.sd_mob_view_match || '查看 {date} 比赛详情').replace('{date}', r.date);
        dateHtml = `<a class="sd-card-date" href="${escapeHtml(mdUrl)}" aria-label="${escapeHtml(aria)}">${dateTxt}<span class="sd-card-go" aria-hidden="true">›</span></a>`;
    }
    const oppHtml = r.isBonus
        ? `<span class="sd-card-opp sd-card-opp--bonus">—</span>`
        : `<span class="sd-card-opp">${wttLinkPlayerName(r.opponent)}</span>`;
    const scoreHtml = (hasScore && !r.isBonus && r.score)
        ? `<span class="sd-card-score">${escapeHtml(playerViewScore(r.score, r.isWinner))}</span>`
        : '';
    const rawHtml = r.isBonus ? '' : `<i class="sd-card-raw">${escapeHtml(T.score_raw_short)} ${r.rawChange >= 0 ? '+' : ''}${r.rawChange.toFixed(1)}</i>`;
    const deltaCls = r.decayedChange > 0 ? 'is-pos' : (r.decayedChange < 0 ? 'is-neg' : 'is-zero');
    const flow = `<span class="sd-card-flow"><em>${escapeHtml(T.score_lb_before)}</em><b>${r.scoreBefore.toFixed(1)}</b><span class="sd-card-arrow" aria-hidden="true"></span><em>${escapeHtml(T.score_lb_after)}</em><b>${r.scoreAfter.toFixed(1)}</b></span>`;
    return `<article class="sd-card sd-card--${kind}" role="listitem" style="--sd-i:${Math.min(i, 12)}">
        <div class="sd-card-head">${dateHtml}<span class="sd-card-type">${escapeHtml(wttEventTypeLabel(r.type))}</span><span class="sd-card-res">${escapeHtml(res)}</span></div>
        <div class="sd-card-main">${oppHtml}</div>
        <span class="sd-card-delta"><b class="${deltaCls}">${sign}${r.decayedChange.toFixed(1)}</b>${rawHtml}</span>
        <div class="sd-card-foot">${scoreHtml}${flow}</div>
    </article>`;
}

function wttSdMobileSummaryHtml(records) {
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

function wttRenderScoreDetailMobile(records, player, hasScore) {
    const list = document.getElementById('scoreDetailMobile');
    if (!list) return;
    const sum = document.getElementById('scoreDetailSummary');
    if (!records.length) {
        if (sum) { sum.innerHTML = ''; sum.hidden = true; }
        list.innerHTML = `<div class="sd-mob-empty"><i class="fa-solid fa-inbox" aria-hidden="true"></i><p>${escapeHtml(i18n[currentLang].rank_no_records)}</p></div>`;
        return;
    }
    if (sum) { sum.innerHTML = wttSdMobileSummaryHtml(records); sum.hidden = false; }
    list.innerHTML = records.map((r, i) => wttSdMobileCardHtml(r, i, player, hasScore)).join('');
}

/* 移动端底部抽屉：拖动把手/标题下拉关闭（桌面不生效） */
function wttBindScoreDetailSheetDrag(modal) {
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

// 桥接：让 main.js 中的 initPage() 调用 WTT 版本的加载（覆盖 wtt_common.js 中的版本）
function loadRankingData() { return wttLoadRankingData(); }

// 桥接：让 score-engine.js 的函数使用 WTT 数据
function getWttActiveData() {
    return {
        get scoreLogData() { return wttScoreLogData; },
        get initialScoresData() { return wttInitialScoresData; },
        get eventCoefficients() { return wttEventCoefficients; },
        get seasonsData() { return wttSeasonsData; }
    };
}

// 封装计算统一使用 wtt_common.js 的 wttCalculateAllRankings / wttCalculateAllRankingsAsync
// （原此处曾重复定义同步版 wttCalculateAllRankings 并靠加载顺序覆盖，已删除以避免漂移）

function wttCalculateRealtimeRanking() {
    wttApplyNameNormalization();
    return wttWithDataContext(() => calculateRealtimeRanking());
}

// 为 WTT 封装 getSeasonStartScores
function wttGetSeasonStartScores(seasonIndex) {
    return wttWithDataContext(() => getSeasonStartScores(seasonIndex));
}

// 显示积分明细
function wttShowScoreDetail(playerName, snapshotDate) {
    const modal = document.getElementById('scoreDetailModal');
    const body = document.getElementById('scoreDetailBody');
    const title = document.getElementById('scoreDetailTitle');
    if (!modal || !body) return;

    /* 与 ranking.html 共用同一套移动端卡片/底部抽屉标记（样式挂在 .sd-cards / .sd-sheet 上） */
    const sdCard = modal.querySelector('.score-detail-modal');
    if (sdCard) sdCard.classList.add('sd-cards');
    wttSdSyncCompactToggle();
    modal.classList.add('sd-sheet');
    wttBindScoreDetailSheetDrag(modal);
    if (sdCard) { sdCard.style.transform = ''; sdCard.style.opacity = ''; sdCard.style.transition = ''; sdCard.style.animation = ''; }

    wttCurrentScoreContext = {
        player: playerName,
        snapshotDate: snapshotDate || (wttRankingTimeline[wttCurrentTimeIndex]?.time || '')
    };
    const nodeLabel = wttRankingTimeline[wttCurrentTimeIndex] ? getNodeDisplayLabel(wttRankingTimeline[wttCurrentTimeIndex]) : '';
    const meta = `${i18n[currentLang].score_detail_title}${(i18n[currentLang].wtt_parens || '（{v}）').replace('{v}', () => nodeLabel)}`;
    title.innerHTML = `<span class="sd-title-name">${escapeHtml(playerName)}</span><span class="sd-title-sep"> - </span><span class="sd-title-meta">${escapeHtml(meta)}</span>`;
    wttRenderScoreDetail();
    wttAdjustModalSize();
    openModal(modal);
}

/* 积分明细入口统一走事件委托（避免内联 onclick 拼接球员名） */
function wttHandleScoreDetailTrigger(e) {
    const el = e.target.closest('[data-player][data-snapshot]');
    if (!el || el.tagName === 'A') return;
    if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
    if (e.type === 'keydown') e.preventDefault();
    wttShowScoreDetail(el.dataset.player, el.dataset.snapshot);
}
document.addEventListener('click', wttHandleScoreDetailTrigger);
document.addEventListener('keydown', wttHandleScoreDetailTrigger);

function wttAdjustModalSize() {
    const modal = document.getElementById('scoreDetailModal');
    if (!modal) return;
    const card = modal.querySelector('.score-detail-modal');
    if (card) card.classList.remove('is-compact');
    // 移动端：底部抽屉接管尺寸，不套 content-fit
    if (window.matchMedia && window.matchMedia('(max-width: 768px)').matches) { modal.classList.remove('content-fit'); return; }
    modal.classList.remove('content-fit');
    setTimeout(() => {
        const tw = modal.querySelector('.score-detail-table-wrapper');
        const tb = modal.querySelector('.score-detail-table');
        if (tw && tb && tb.scrollWidth <= tw.clientWidth + 2 && tb.scrollHeight <= tw.clientHeight + 2) {
            modal.classList.add('content-fit');
        }
    }, 100);
}

function wttRenderScoreDetail() {
    const body = document.getElementById('scoreDetailBody');
    if (!body) return;

    const player = wttCurrentScoreContext.player;
    const snapshotDate = wttCurrentScoreContext.snapshotDate;
    if (!player || !snapshotDate) return;

    // 在 WTT 数据上下文中计算（自动切换/恢复引擎全局，异常安全）
    wttWithDataContext(() => wttRenderScoreDetailInContext(player, snapshotDate, body));

    setTimeout(wttAdjustModalSize, 150);
}

function wttRenderScoreDetailInContext(player, snapshotDate, body) {
    const noRecordsHtml = '<tr class="sd-empty"><td colspan="7">' + escapeHtml(i18n[currentLang].wtt_no_records) + '</td></tr>';
    const renderEmpty = () => {
        toggleScoreDetailScoreCol(false);
        body.innerHTML = noRecordsHtml;
        wttRenderScoreDetailMobile([], player, false);
        setTimeout(() => {
            const m = document.getElementById('scoreDetailModal');
            if (!m) return;
            const card = m.querySelector('.score-detail-modal');
            if (window.matchMedia && window.matchMedia('(max-width: 768px)').matches) { if (card) card.classList.add('is-compact'); }
            else m.classList.add('content-fit');
        }, 100);
    };

    // 找到快照日期所在的赛季
    const currentSeason = getSeasonForDate(snapshotDate);
    if (!currentSeason) { renderEmpty(); return; }

    const seasonIndex = seasonsData.indexOf(currentSeason);
    const seasonStartScores = getSeasonStartScores(seasonIndex);

    let records = scoreLogData.filter(r =>
        r['日期'] >= currentSeason.startDate &&
        r['日期'] <= snapshotDate &&
        ((isMatchRecord(r) && (r['胜者'] === player || r['负者'] === player)) ||
         (isBonusRecord(r) && r['对象'] === player))
    );
    records.sort((a, b) => a['日期'].localeCompare(b['日期']));

    if (!records.length) { renderEmpty(); return; }

    const scores = { ...seasonStartScores };
    const allRecords = [...scoreLogData].sort((a, b) => a['日期'].localeCompare(b['日期']));
    const matchOccMap = computeMatchOccurrenceMap(allRecords);
    const recordsWithScores = [];

    for (const record of allRecords) {
        if (record['日期'] < currentSeason.startDate || record['日期'] > snapshotDate) continue;

        if (isMatchRecord(record)) {
            const w = record['胜者'], l = record['负者'];
            if (!scores[w]) scores[w] = DEFAULT_INITIAL_SCORE; if (!scores[l]) scores[l] = DEFAULT_INITIAL_SCORE;
            const decayedGain = calcMatchPoints(w, l, record['类型'], record['日期'], record['日期'], scores, record['赛制']);
            const rawGain = calcRawPoints(w, l, record['类型'], scores, record['赛制']);
            if (record['胜者'] === player || record['负者'] === player) {
                const isWinner = record['胜者'] === player;
                const rawChange = isWinner ? rawGain : -(rawGain * LOSER_POINT_MULTIPLIER);
                const decayedChange = isWinner ? decayedGain : -(decayedGain * LOSER_POINT_MULTIPLIER);
                const scoreBefore = scores[player];
                const scoreAfter = scoreBefore + decayedChange;
                recordsWithScores.push({
                    date: record['日期'], type: record['类型'],
                    opponent: isWinner ? record['负者'] : record['胜者'],
                    isWinner, isBonus: false,
                    scoreBefore, rawChange, decayedChange, scoreAfter,
                    score: record['比分'] || null,
                    games: Array.isArray(record['局分']) ? record['局分'] : null,
                    n: matchOccMap.get(record) || 1,
                    rawW: w, rawL: l
                });
            }
            scores[w] = Math.max(SCORE_FLOOR, scores[w] + decayedGain);
            scores[l] = Math.max(SCORE_FLOOR, scores[l] - decayedGain * LOSER_POINT_MULTIPLIER);
        } else if (isBonusRecord(record) && record['对象'] === player) {
            const bonus = parseFloat(record['分数']) || 0;
            if (!scores[player]) scores[player] = DEFAULT_INITIAL_SCORE;
            recordsWithScores.push({
                date: record['日期'], type: i18n[currentLang].wtt_bonus, opponent: '-',
                isWinner: true, isBonus: true,
                scoreBefore: scores[player], rawChange: bonus, decayedChange: bonus,
                scoreAfter: scores[player] + bonus
            });
            scores[player] = Math.max(SCORE_FLOOR, scores[player] + bonus);
        } else if (isBonusRecord(record)) {
            const target = record['对象'];
            const bonus = parseFloat(record['分数']) || 0;
            if (!scores[target]) scores[target] = DEFAULT_INITIAL_SCORE;
            scores[target] = Math.max(SCORE_FLOOR, scores[target] + bonus);
        }
    }

    recordsWithScores.reverse();
    const hasScore = recordsWithScores.some(r => !r.isBonus && (r.score || (r.games && r.games.length)));
    toggleScoreDetailScoreCol(hasScore);
    wttRenderScoreDetailMobile(recordsWithScores, player, hasScore);
    body.innerHTML = recordsWithScores.map((r, i) => {
        const stagger = ` style="--sd-i:${Math.min(i, 10)}"`;
        const lbBefore = `<span class="sd-lb">${escapeHtml(i18n[currentLang].score_lb_before)}</span>`;
        const lbAfter = `<span class="sd-lb">${escapeHtml(i18n[currentLang].score_lb_after)}</span>`;
        if (r.isBonus) {
            const cc = r.decayedChange >= 0 ? 'score-change-positive' : 'score-change-negative';
            const sign = r.decayedChange >= 0 ? '+' : '';
            return `<tr class="sd-row sd-bonus"${stagger}><td class="sd-date">${escapeHtml(r.date)}</td><td class="sd-type">${escapeHtml(wttEventTypeLabel(r.type))}</td><td class="sd-opp">-</td><td class="result-win sd-res">${escapeHtml(i18n[currentLang].wtt_bonus)}</td>${hasScore ? '<td class="sd-score"></td>' : ''}<td class="sd-before">${lbBefore}${r.scoreBefore.toFixed(1)}</td><td class="${cc} sd-change"><span class="sd-desk">${sign}${r.decayedChange.toFixed(1)}</span><span class="sd-mob"><b class="sd-chg">${sign}${r.decayedChange.toFixed(1)}</b></span></td><td class="sd-after">${lbAfter}${r.scoreAfter.toFixed(1)}</td></tr>`;
        }
        const res = r.isWinner ? i18n[currentLang].score_result_win : i18n[currentLang].score_result_loss;
        const rc = r.isWinner ? 'result-win' : 'result-loss';
        const cc = r.decayedChange >= 0 ? 'score-change-positive' : 'score-change-negative';
        const signRaw = r.rawChange >= 0 ? '+' : '';
        const signDecayed = r.decayedChange >= 0 ? '+' : '';
        const changeDisplay = `${signRaw}${r.rawChange.toFixed(1)}` + (i18n[currentLang].wtt_parens || '（{v}）').replace('{v}', () => `${signDecayed}${r.decayedChange.toFixed(1)}`);
        const mdUrl = escapeHtml(buildMatchDetailUrl(r.date, r.type, r.rawW, r.rawL, r.n, wttCurrentCategory));
        const gamesView = playerViewGames(r.games, r.isWinner);
        const scoreCell = hasScore ? `<td class="sd-score"${gamesView && gamesView.length ? ` title="${escapeHtml((i18n[currentLang].sb_games_label || '局分') + (i18n[currentLang].wtt_colon || '：') + gamesView.join(' '))}"` : ''}>${r.score ? escapeHtml(playerViewScore(r.score, r.isWinner)) : '-'}</td>` : '';
        return `<tr class="sd-row"${stagger}><td class="sd-date"><a class="player-name-link" href="${mdUrl}">${escapeHtml(r.date)}</a></td><td class="sd-type">${escapeHtml(wttEventTypeLabel(r.type))}</td><td class="sd-opp">${wttLinkPlayerName(r.opponent)}</td><td class="${rc} sd-res">${escapeHtml(res)}</td>${scoreCell}<td class="sd-before">${lbBefore}${r.scoreBefore.toFixed(1)}</td><td class="${cc} sd-change"><span class="sd-desk">${changeDisplay}</span><span class="sd-mob"><b class="sd-chg">${signDecayed}${r.decayedChange.toFixed(1)}</b><span class="sd-raw">${escapeHtml(i18n[currentLang].score_raw_short)} ${signRaw}${r.rawChange.toFixed(1)}</span></span></td><td class="sd-after">${lbAfter}${r.scoreAfter.toFixed(1)}</td></tr>`;
    }).join('');
}

async function wttLoadRankingData() {
    if (wttInitialized) return;
    wttInitialized = true;
    const tb = document.getElementById('rankingFullBody');
    if (!tb) return;

    // 骨架屏占位行（与表头 7 列一致）
    tb.innerHTML = wttSkeletonRowsHtml(8, 7);

    // 表格上方插入紧凑进度条行（进度 + 百分比 + 详情 + 已用时）
    let prog = document.getElementById('wttRankingLoadProgress');
    if (!prog) {
        const table = tb.closest('table');
        if (table && table.parentNode) {
            prog = document.createElement('div');
            prog.id = 'wttRankingLoadProgress';
            table.parentNode.insertBefore(prog, table);
        }
    }
    if (prog) {
        prog.innerHTML = wttLoadingBlockHtml(i18n[currentLang].wtt_loading, { compact: true });
        wttStartLoadingTimer(prog);
    }
    const setP = (pct, detail, main) => { if (prog) wttSetLoadingProgress(prog, pct, detail, main); };

    try {
        setP(wttLoadPhasePct('download', 0, 1), i18n[currentLang].wtt_prepare);
        await new Promise(r => setTimeout(r, 0));

        // settings 先行，其余数据文件并行下载（每个文件完成即推进进度条）
        await wttLoadSettingsAndFiles(true, (done, total, label) => {
            setP(wttLoadPhasePct('download', done + 1, total + 1),
                 i18n[currentLang].wtt_downloading.replace('{label}', label).replace('{i}', String(done + 1)).replace('{total}', String(total + 1)).replace('{file}', label));
        });

        // flat1300 模式不需要 initialScoresData
        const isFlat = wttSettings && wttSettings.scoreMode === 'flat1300';
        if (!isFlat && !wttInitialScoresData) throw new Error(i18n[currentLang].wtt_err_initial);
        // seasons.json 加载失败时 wttSeasonsData 为 []（truthy），必须显式判空，
        // 否则空时间线会让骨架屏永久挂起、无任何错误提示
        if (!wttEventCoefficients || !Array.isArray(wttSeasonsData) || !wttSeasonsData.length) throw new Error(i18n[currentLang].wtt_err_data);

        // 异步分块计算（每快照 yield 到浏览器，保持 UI 响应）
        setP(wttLoadPhasePct('calc', 0, 1), '', i18n[currentLang].wtt_calculating);
        wttRankingTimeline = await wttCalculateAllRankingsAsync((current, total, label, phase) => {
            setP(wttLoadPhasePct(phase || 'calc', current, total),
                 (label ? label + ' · ' : '') + i18n[currentLang].wtt_snapshot.replace('{current}', current).replace('{total}', total));
        });

        // 移除进度条并渲染真实数据（骨架屏随之被真实行替换）
        wttStopLoadingTimer(prog);
        if (prog) prog.remove();

        wttCurrentTimeIndex = wttRankingTimeline.length - 1;
        wttCurrentSortKey = '当前积分';
        wttCurrentSortDir = 'desc';

        wttRenderTimeNodeList();
        wttUpdateRankingDisplay();
        wttSetupSortListeners();
        wttSetupMobileRanking();
    } catch (e) {
        console.error('WTT排名计算失败', e);
        wttInitialized = false;   // 允许用户重试（否则只能刷新页面）
        wttStopLoadingTimer(prog);
        if (prog) prog.remove();
        if (tb) tb.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:40px;color:var(--accent-red);">' + i18n[currentLang].wtt_cant_compute + '</td></tr>';
        const mb = document.getElementById('mrankBoard');
        if (mb) mb.innerHTML = `<div class="mrank-empty">${escapeHtml(i18n[currentLang].wtt_cant_compute)}</div>`;
    }
}

function wttRenderTimeNodeList() {
    const list = document.getElementById('timeNodeList');
    const lbl = document.getElementById('currentTimeLabel');
    if (!list || !wttRankingTimeline.length) return;
    list.innerHTML = '';

    const realtimeNodes = [], regularNodes = [];
    wttRankingTimeline.forEach((n, i) => {
        if (n.isRealtime) realtimeNodes.push({ ...n, index: i });
        else regularNodes.push({ ...n, index: i });
    });

    // 实时积分节点
    realtimeNodes.forEach(n => {
        const rli = document.createElement('li');
        rli.className = 'realtime-group';
        rli.innerHTML = `<div class="realtime-header"><i class="fa-solid fa-clock"></i><span class="realtime-label">${i18n[currentLang].rank_realtime_header}</span></div><ul class="season-node-list"><li class="time-node-item realtime-node${n.index === wttCurrentTimeIndex ? ' active' : ''}" role="button" tabindex="0" data-index="${n.index}"><span class="node-dot"></span>${getNodeDisplayLabel(n)}<span class="node-count">${i18n[currentLang].wtt_ppl.replace('{n}', n.data.length)}</span></li></ul>`;
        list.appendChild(rli);
        rli.querySelector('.time-node-item').addEventListener('click', () => {
            wttCurrentTimeIndex = parseInt(rli.querySelector('.time-node-item').getAttribute('data-index'));
            wttCurrentSortKey = '当前积分'; wttCurrentSortDir = 'desc';
            wttUpdateRankingDisplay(); wttRenderTimeNodeList();
        });
    });

    // 赛季分组
    const seasons = {};
    regularNodes.forEach((n) => {
        const s = n.season || i18n[currentLang].wtt_default_season;
        if (!seasons[s]) seasons[s] = [];
        seasons[s].push({ ...n, index: n.index });
    });

    // 赛季分组。折叠类直接写进初始 HTML：渲染后再补加 .collapsed 会让每个赛季组的
    // max-height 布局动画同帧点火（.season-node-list transition: max-height），
    // 每次渲染（加载完成/切换节点/切语言）都是一次 24 连发重排风暴
    const curSeason = wttRankingTimeline[wttCurrentTimeIndex]?.season;
    Object.entries(seasons).forEach(([season, nodes]) => {
        const sli = document.createElement('li');
        const collapsed = (curSeason && seasonLabel(season) !== seasonLabel(curSeason)) ? ' collapsed' : '';
        sli.className = 'season-group' + collapsed;
        sli.innerHTML = `<div class="season-header"><i class="fa-solid fa-chevron-down season-arrow"></i><span class="season-label">${seasonLabel(season)}</span><span class="season-count">${i18n[currentLang].wtt_node_count.replace('{n}', nodes.length)}</span></div><ul class="season-node-list">${nodes.map(n => `<li class="time-node-item${n.index === wttCurrentTimeIndex ? ' active' : ''}${n.isInitial ? ' initial-node' : ''}" role="button" tabindex="0" data-index="${n.index}"><span class="node-dot"></span>${getNodeDisplayLabel(n)}<span class="node-count">${i18n[currentLang].wtt_ppl.replace('{n}', n.data.length)}</span></li>`).join('')}</ul>`;
        list.appendChild(sli);
        sli.querySelector('.season-header').addEventListener('click', () => sli.classList.toggle('collapsed'));
        sli.querySelectorAll('.time-node-item').forEach(item => {
            item.addEventListener('click', () => {
                wttCurrentTimeIndex = parseInt(item.getAttribute('data-index'));
                wttCurrentSortKey = '当前积分'; wttCurrentSortDir = 'desc';
                wttUpdateRankingDisplay(); wttRenderTimeNodeList();
            });
        });
    });

    if (!list._kbdBound) {
        list._kbdBound = true;
        list.addEventListener('keydown', e => {
            if (e.key !== 'Enter' && e.key !== ' ') return;
            const item = e.target.closest('.time-node-item');
            if (!item) return;
            e.preventDefault();
            wttCurrentTimeIndex = parseInt(item.getAttribute('data-index'));
            wttCurrentSortKey = '当前积分'; wttCurrentSortDir = 'desc';
            wttUpdateRankingDisplay(); wttRenderTimeNodeList();
        });
    }

    if (lbl && wttRankingTimeline[wttCurrentTimeIndex]) {
        lbl.textContent = getNodeDisplayLabel(wttRankingTimeline[wttCurrentTimeIndex]);
    }
}

function wttCalculateRankChanges(cd, pd, isInitial) {
    // 同分并列名次（1,2,2,4 式），与 club 管线口径一致（assignTiedRanks 定义于 common.js）：
    // 消除同分球员跨快照互换顺序导致的假▲▼
    const withRanks = assignTiedRanks(cd);
    if (!pd || isInitial) {
        return withRanks.map(p => ({
            ...p, change: 0, changeType: 'new',
            pointsChange: 0, pointsChangeType: 'new'
        }));
    }
    const prm = {}, ppm = {};
    assignTiedRanks(pd).forEach(p => { prm[p['姓名']] = p.rank; ppm[p['姓名']] = p['当前积分'] || 0; });
    return withRanks.map(p => {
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

function wttSortKeyLabel(key) {
    return i18n[currentLang]['rank_col_' + ({ rank: 'rank', '姓名': 'name', '当前积分': 'points', '积分变化': 'points_change', '变化': 'change', '总场次': 'matches', '胜率': 'winrate' }[key] || key)] || key;
}

function wttUpdateRankingDisplay() {
    if (!wttRankingTimeline.length || !wttRankingTimeline[wttCurrentTimeIndex]) return;
    const cn = wttRankingTimeline[wttCurrentTimeIndex];
    const pn = wttCurrentTimeIndex > 0 ? wttRankingTimeline[wttCurrentTimeIndex - 1] : null;
    wttCurrentDisplayData = wttCalculateRankChanges(cn.data, pn ? pn.data : null, cn.isInitial);
    wttCurrentDisplayData = wttSortDisplayData(wttCurrentSortKey, wttCurrentSortDir);
    wttRankingShown = WTT_RANKING_PAGE_SIZE;   // 切换时间节点/语言时重置分页
    wttRenderRankingTable(wttCurrentDisplayData);
    const ind = document.getElementById('sortIndicator');
    if (ind) ind.textContent = `${wttSortKeyLabel(wttCurrentSortKey)}${wttCurrentSortDir === 'desc' ? i18n[currentLang].sort_desc : i18n[currentLang].sort_asc}`;
    wttUpdateSortHeaderHighlight();
    const lbl = document.getElementById('currentTimeLabel');
    if (lbl) lbl.textContent = getNodeDisplayLabel(cn);
    wttSyncMobileSortControls(false);
}

function wttSortDisplayData(key, dir) {
    return [...wttCurrentDisplayData].sort((a, b) => {
        let va, vb;
        if (key === '胜率') { va = parseWinRate(a['胜率']); vb = parseWinRate(b['胜率']); }
        else if (key === '姓名') return dir === 'asc' ? (a['姓名'] || '').localeCompare(b['姓名'] || '', 'zh') : (b['姓名'] || '').localeCompare(a['姓名'] || '', 'zh');
        else if (key === 'rank') { va = a.rank || 0; vb = b.rank || 0; }
        else if (key === '变化') { va = a.change || 0; vb = b.change || 0; }
        else if (key === '积分变化') { va = a.pointsChange || 0; vb = b.pointsChange || 0; }
        else { va = a[key] || 0; vb = b[key] || 0; }
        return va < vb ? (dir === 'asc' ? -1 : 1) : va > vb ? (dir === 'asc' ? 1 : -1) : 0;
    });
}

/* ---- 排名表分页：移动端一次渲染 1256+ 行 DOM 开销过大，先渲染前 N 行，"显示更多"逐步追加 ----
   （复用个人统计页 WTT_INDEX_PAGE_SIZE 的分页模式；切换时间节点时重置，排序保持已展开行数）
   🔥 "显示更多"只追加新行（DocumentFragment），不再从头重建全部已显示行（旧实现 O(n²)） */
const WTT_RANKING_PAGE_SIZE = 200;
let wttRankingShown = WTT_RANKING_PAGE_SIZE;

function wttBuildRankingRow(p, i, currentSnapshotDate) {
    const tr = document.createElement('tr');
    const wr = p['胜率'] || '0%';
    const wd = wr === '#DIV/0!' || wr === '-' ? '0%' : wr;

    let ch = '', pch = '';
    if (p.changeType === 'up') ch = `<span class="rank-change rank-up">▲${Math.abs(p.change)}</span>`;
    else if (p.changeType === 'down') ch = `<span class="rank-change rank-down">▼${Math.abs(p.change)}</span>`;
    else if (p.changeType === 'new') ch = '<span class="rank-new">NEW</span>';
    else ch = '<span class="rank-same">-</span>';

    if (p.pointsChangeType === 'up') pch = `<span class="rank-change rank-up">▲${Math.abs(p.pointsChange).toFixed(1)}</span>`;
    else if (p.pointsChangeType === 'down') pch = `<span class="rank-change rank-down">▼${Math.abs(p.pointsChange).toFixed(1)}</span>`;
    else if (p.pointsChangeType === 'new') pch = '<span class="rank-new">NEW</span>';
    else pch = '<span class="rank-same">-</span>';

    const pn = String(p['姓名'] || '-');
    const pnSafe = escapeHtml(pn);
    const sds = escapeHtml(currentSnapshotDate || '');
    const flagHtml = (function () {
        const a = wttGetPlayerAssoc(pn);
        const cls = a ? wttAssocFlagClass(a.assoc) : '';
        if (!cls) return '';
        return `<span class="player-flag ${cls}" title="${escapeHtml(a.assoc)}${a.country ? ' · ' + escapeHtml(a.country) : ''}"></span> `;
    })();
    const nc = (wttScoreLogData.length > 0)
        ? flagHtml + wttLinkPlayerName(pn) + ` <button class="score-detail-icon" type="button" data-player="${pnSafe}" data-snapshot="${sds}" title="${escapeHtml(i18n[currentLang].wtt_click_detail)}"><i class="fa-solid fa-receipt"></i></button>`
        : flagHtml + pnSafe;

    tr.innerHTML = `<td>${p.rank || i + 1}</td><td>${nc}</td><td><strong>${(p['当前积分'] || 0).toFixed(1)}</strong></td><td data-label="${i18n[currentLang].rank_col_points_change}">${pch}</td><td data-label="${i18n[currentLang].rank_col_change}">${ch}</td><td data-label="${i18n[currentLang].rank_col_matches}">${p['总场次'] || 0}</td><td data-label="${i18n[currentLang].rank_col_winrate}">${wd}</td>`;
    return tr;
}

function wttAppendRankingRows(data, from, to, currentSnapshotDate) {
    const tb = document.getElementById('rankingFullBody');
    if (!tb) return;
    const frag = document.createDocumentFragment();
    for (let i = from; i < to && i < data.length; i++) {
        frag.appendChild(wttBuildRankingRow(data[i], i, currentSnapshotDate));
    }
    tb.appendChild(frag);
}

function wttRenderLoadMoreRow(data, shown) {
    const tb = document.getElementById('rankingFullBody');
    if (!tb) return;
    const old = document.getElementById('wttRankingLoadMoreRow');
    if (old) old.remove();
    if (data.length <= shown) return;
    const more = document.createElement('tr');
    more.id = 'wttRankingLoadMoreRow';
    more.innerHTML = `<td colspan="7" style="text-align:center;padding:14px;"><button type="button" class="btn btn-secondary btn-sm" id="wttRankingLoadMore"><i class="fa-solid fa-chevron-down"></i> ${escapeHtml(i18n[currentLang].wtt_ps_load_more)}${(i18n[currentLang].wtt_parens || '（{v}）').replace('{v}', () => `${shown}/${data.length}`)}</button></td>`;
    tb.appendChild(more);
    more.querySelector('button').addEventListener('click', () => {
        const d = (wttCurrentDisplayData && wttCurrentDisplayData.length) ? wttCurrentDisplayData : data;
        const from = Math.min(wttRankingShown, d.length);
        wttRankingShown += WTT_RANKING_PAGE_SIZE;
        const to = Math.min(wttRankingShown, d.length);
        wttAppendRankingRows(d, from, to, wttRankingTimeline[wttCurrentTimeIndex]?.time || '');
        wttRenderLoadMoreRow(d, to);
    });
}

function wttRenderRankingTable(data) {
    /* 移动端卡片视图（≤768px）与桌面表格同数据源双渲染，显隐由 CSS 控制 */
    wttRenderMobileRanking(data);
    wttMrankSyncMeta();
    const tb = document.getElementById('rankingFullBody');
    if (!tb) return;
    if (!data || !data.length) {
        tb.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:40px;">' + i18n[currentLang].wtt_no_data + '</td></tr>';
        return;
    }
    tb.innerHTML = '';
    const currentSnapshotDate = wttRankingTimeline[wttCurrentTimeIndex]?.time || '';
    const shown = Math.min(wttRankingShown, data.length);
    wttAppendRankingRows(data, 0, shown, currentSnapshotDate);
    wttRenderLoadMoreRow(data, shown);
}

function wttUpdateSortHeaderHighlight() {
    document.querySelectorAll('.ranking-table-full th.sortable').forEach(th => {
        th.classList.remove('active-sort');
        if (th.getAttribute('data-sort') === wttCurrentSortKey) th.classList.add('active-sort');
    });
    if (typeof wttMrankSyncSortBtn === 'function') wttMrankSyncSortBtn();
}

function wttSetupSortListeners() {
    document.querySelectorAll('.ranking-table-full th.sortable').forEach(th => {
        const nt = th.cloneNode(true);
        th.parentNode.replaceChild(nt, th);
        nt.addEventListener('click', () => {
            const key = nt.getAttribute('data-sort');
            wttCurrentSortDir = key === wttCurrentSortKey ? (wttCurrentSortDir === 'desc' ? 'asc' : 'desc') : 'desc';
            wttCurrentSortKey = key;
            wttCurrentDisplayData = wttSortDisplayData(key, wttCurrentSortDir);
            wttRenderRankingTable(wttCurrentDisplayData);
            wttUpdateSortHeaderHighlight();
            document.querySelectorAll('.ranking-table-full th.sortable').forEach(h => {
                const a = h.querySelector('.sort-arrow');
                if (a) a.innerHTML = '';
            });
            const ar = nt.querySelector('.sort-arrow');
            if (ar) ar.innerHTML = wttCurrentSortDir === 'desc' ? '&#9660;' : '&#9650;';
            nt.classList.add('active-sort');
            const ind = document.getElementById('sortIndicator');
            if (ind) ind.textContent = `${wttSortKeyLabel(key)}${wttCurrentSortDir === 'desc' ? i18n[currentLang].sort_desc : i18n[currentLang].sort_asc}`;
            wttSyncMobileSortControls(false);
        });
    });
}

/* ---- 移动端排序控件（卡片视图下替代表头排序）---- */
const WTT_MOBILE_SORT_KEYS = [['rank', 'rank_col_rank'], ['姓名', 'rank_col_name'], ['当前积分', 'rank_col_points'], ['积分变化', 'rank_col_points_change'], ['变化', 'rank_col_change'], ['总场次', 'rank_col_matches'], ['胜率', 'rank_col_winrate']];
function wttSyncMobileSortControls(rebuild) {
    const sel = document.getElementById('mobileSortSelect'), dir = document.getElementById('mobileSortDir');
    if (!sel || !dir) return;
    if (rebuild !== false) sel.innerHTML = WTT_MOBILE_SORT_KEYS.map(([v, k]) => `<option value="${v}">${i18n[currentLang][k]}</option>`).join('');
    if ([...sel.options].some(o => o.value === wttCurrentSortKey)) sel.value = wttCurrentSortKey;
    dir.innerHTML = wttCurrentSortDir === 'desc' ? '&#9660;' : '&#9650;';
}
function wttApplyMobileSort() {
    wttCurrentDisplayData = wttSortDisplayData(wttCurrentSortKey, wttCurrentSortDir);
    wttRenderRankingTable(wttCurrentDisplayData);
    wttUpdateSortHeaderHighlight();
    const ind = document.getElementById('sortIndicator');
    if (ind) ind.textContent = `${wttSortKeyLabel(wttCurrentSortKey)}${wttCurrentSortDir === 'desc' ? i18n[currentLang].sort_desc : i18n[currentLang].sort_asc}`;
}
function wttSetupMobileSortControls() {
    const sel = document.getElementById('mobileSortSelect'), dir = document.getElementById('mobileSortDir');
    if (!sel || !dir) return;
    wttSyncMobileSortControls();
    sel.addEventListener('change', () => { wttCurrentSortKey = sel.value; wttApplyMobileSort(); wttSyncMobileSortControls(false); });
    dir.addEventListener('click', () => {
        wttCurrentSortDir = wttCurrentSortDir === 'desc' ? 'asc' : 'desc';
        wttApplyMobileSort();
        document.querySelectorAll('.ranking-table-full th.sortable .sort-arrow').forEach(a => { a.innerHTML = ''; });
        const active = document.querySelector(`.ranking-table-full th.sortable[data-sort="${wttCurrentSortKey}"]`);
        if (active) { const ar = active.querySelector('.sort-arrow'); if (ar) ar.innerHTML = wttCurrentSortDir === 'desc' ? '&#9660;' : '&#9650;'; }
        wttSyncMobileSortControls(false);
    });
}

/* ===== 移动端排行榜（≤768px；与 ranking.html 同款 mrank-* 体系）=====
   卡片 = 名次徽章 + 旗帜/姓名（链 WTT 个人页）+ 场次/胜率/积分变化 + 大积分；
   整卡点击展开明细入口（复用 wttShowScoreDetail）；搜索 / 列头排序 / 时间轴滑轨 / 节点抽屉 */
let wttMrankSearchQuery = '';
const wttMrankOpenCards = new Set();
let wttMrankRailSig = '';
let wttMrankMetaKey = '';
let wttMrankPendingDir = 0;

function wttMrankChangeHtml(type, val, isPoints) {
    if (type === 'up') return `<span class="rank-change rank-up">▲${isPoints ? Math.abs(val).toFixed(1) : Math.abs(val)}</span>`;
    if (type === 'down') return `<span class="rank-change rank-down">▼${isPoints ? Math.abs(val).toFixed(1) : Math.abs(val)}</span>`;
    if (type === 'new') return '<span class="rank-new">NEW</span>';
    return '';
}

/* 姓名：与桌面表格同逻辑（协会旗帜 + WTT 个人页链接） */
function wttMrankNameHtml(pn) {
    let flag = '';
    const a = wttGetPlayerAssoc(pn);
    const cls = a ? wttAssocFlagClass(a.assoc) : '';
    if (cls) flag = `<span class="player-flag ${cls}" title="${escapeHtml(a.assoc)}${a.country ? ' · ' + escapeHtml(a.country) : ''}"></span>`;
    const nameHtml = (wttScoreLogData && wttScoreLogData.length > 0) ? wttLinkPlayerName(pn) : escapeHtml(pn);
    return flag + nameHtml;
}

function wttMrankCardHtml(p, sds, L) {
    const pn = String(p['姓名'] || '-');
    const wr = p['胜率'] || '0%';
    const wd = wr === '#DIV/0!' || wr === '-' ? '0%' : wr;
    const pch = wttMrankChangeHtml(p.pointsChangeType, p.pointsChange, true);
    const pts = (p['当前积分'] || 0).toFixed(1);
    const rank = p.rank || 0;
    const rankCls = rank === 1 ? ' r1' : rank === 2 ? ' r2' : rank === 3 ? ' r3' : '';
    const open = wttMrankOpenCards.has(pn);
    const pnSafe = escapeHtml(pn);
    const aria = `${pn} ${pts}`;
    return `<div class="mrank-card${open ? ' open' : ''}" data-mrank-player="${pnSafe}" data-mrank-snapshot="${sds}">
        <div class="mrank-head" role="button" tabindex="0" aria-expanded="${open}" aria-label="${escapeHtml(aria)}">
            <span class="mrank-rank${rankCls}">${rank || '·'}</span>
            <span class="mrank-name">${wttMrankNameHtml(pn)}</span>
            <span class="mrank-stat">${p['总场次'] || 0}</span>
            <span class="mrank-stat">${escapeHtml(wd)}</span>
            <span class="mrank-stat">${pch || '-'}</span>
            <span class="mrank-pts">${pts}</span>
            <i class="fa-solid fa-chevron-down mrank-chev" aria-hidden="true"></i>
        </div>
        <div class="mrank-x">
            <button type="button" class="mrank-detail-link" data-player="${pnSafe}" data-snapshot="${sds}"><i class="fa-solid fa-receipt" aria-hidden="true"></i> ${escapeHtml(L.mrank_expand_detail || '')}</button>
        </div>
    </div>`;
}

function wttRenderMobileRanking(data) {
    const board = document.getElementById('mrankBoard');
    const dir = wttMrankPendingDir;
    wttMrankPendingDir = 0;
    if (!board) return;
    const L = i18n[currentLang] || {};
    if (!data || !data.length) {
        board.innerHTML = `<div class="mrank-empty">${escapeHtml(i18n[currentLang].wtt_no_data)}</div>`;
        if (dir) wttMrankAnimateBoard(board, dir);
        return;
    }
    const sds = escapeHtml(wttRankingTimeline[wttCurrentTimeIndex]?.time || '');
    const q = wttMrankSearchQuery.trim().toLowerCase();
    /* 模糊搜索（playerSearchScore）：姓名/拼音全拼/首字母/字符顺序子序列（来自 pinyin-pro）；
       双打组合取两名成员的最高分 */
    const rows = q ? data.filter(p => {
        const pn = String(p['姓名'] || '');
        if (playerSearchScore(pn, getPlayerByName(pn), q) > 0) return true;
        const parts = splitPairNames(pn);
        return parts ? parts.some(m => playerSearchScore(m, getPlayerByName(m), q) > 0) : false;
    }) : data;
    if (!rows.length) {
        board.innerHTML = `<div class="mrank-empty">${escapeHtml(i18n[currentLang].mrank_no_result)}</div>`;
        if (dir) wttMrankAnimateBoard(board, dir);
        return;
    }
    const shown = Math.min(wttRankingShown, rows.length);
    let html = rows.slice(0, shown).map(p => wttMrankCardHtml(p, sds, L)).join('');
    if (rows.length > shown) {
        const more = (i18n[currentLang].wtt_parens || '（{v}）').replace('{v}', () => `${shown}/${rows.length}`);
        html += `<button type="button" class="btn btn-secondary btn-sm mrank-load-more"><i class="fa-solid fa-chevron-down" aria-hidden="true"></i> ${escapeHtml(i18n[currentLang].wtt_ps_load_more)}${escapeHtml(more)}</button>`;
    }
    board.innerHTML = html;
    if (dir) wttMrankAnimateBoard(board, dir);
}

function wttMrankAnimateBoard(board, dir) {
    if (!board || !dir) return;
    board.dataset.mrankDir = dir > 0 ? 'next' : 'prev';
    for (let i = 0; i < board.children.length; i++) board.children[i].style.setProperty('--mrank-i', Math.min(i, 9));
    board.classList.remove('mrank-swap');
    void board.offsetWidth;
    board.classList.add('mrank-swap');
    clearTimeout(board._mrankSwapTimer);
    board._mrankSwapTimer = setTimeout(() => board.classList.remove('mrank-swap'), 780);
}

/* ===== 时间轴滑轨：横向列出全部节点，滑动指示器 + 自动居中 ===== */
function wttMrankRailDate(ds) {
    const pr = String(ds || '').split('-');
    if (pr.length < 3 || isNaN(+pr[1]) || isNaN(+pr[2])) return String(ds || '');
    return `${+pr[1]}/${+pr[2]}`;
}
function wttMrankRailChipLabel(n) {
    if (!n) return '';
    const L = i18n[currentLang] || {};
    if (n.isRealtime) return L.mrank_rail_live || L.rank_realtime_label || '';
    if (n.isInitial) return L.mrank_rail_initial || L.season_initial_label || '';
    return wttMrankRailDate(n.time);
}
function wttMrankRailSignature() {
    const t = wttRankingTimeline;
    return `${wttCurrentCategory}|${currentLang}|${t.length}|${t[0] ? t[0].time : ''}|${t.length ? t[t.length - 1].time : ''}`;
}

function wttMrankRenderRail(force) {
    const rail = document.getElementById('mrankNodeRail');
    const card = document.getElementById('mrankTime');
    if (!rail) return false;
    const sig = wttMrankRailSignature();
    if (!force && sig === wttMrankRailSig && rail.children.length) return false;
    wttMrankRailSig = sig;
    if (!wttRankingTimeline.length) {
        rail.innerHTML = '';
        if (card) card.classList.add('is-empty');
        return true;
    }
    if (card) card.classList.remove('is-empty');
    const L = i18n[currentLang] || {};
    const ariaTpl = L.mrank_node_aria || '{label} · {n}';
    let html = '<span class="mrank-rail-ind" aria-hidden="true"></span>';
    let lastSeason = null;
    wttRankingTimeline.forEach((n, i) => {
        if (n.season && n.season !== lastSeason) {
            html += `<span class="mrank-rail-season" aria-hidden="true">${escapeHtml(seasonShortLabel(n.season))}</span>`;
            lastSeason = n.season;
        }
        const cls = ['mrank-chip'];
        if (n.isInitial) cls.push('is-initial');
        if (n.isRealtime) cls.push('is-live');
        if (i === wttCurrentTimeIndex) cls.push('active');
        const dot = (n.isRealtime || n.isInitial) ? '<span class="mrank-chip-dot" aria-hidden="true"></span>' : '';
        const aria = ariaTpl.replace('{label}', getNodeDisplayLabel(n)).replace('{n}', n.data ? n.data.length : 0);
        html += `<button type="button" class="${cls.join(' ')}" data-index="${i}" tabindex="-1" aria-label="${escapeHtml(aria)}"${i === wttCurrentTimeIndex ? ' aria-current="true"' : ''}>${dot}<span class="mrank-chip-lb">${escapeHtml(wttMrankRailChipLabel(n))}</span></button>`;
    });
    rail.innerHTML = html;
    wttMrankSyncRail({ center: true, smooth: false });
    return true;
}

function wttMrankReducedMotion() {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
}

function wttMrankLiquidPill(ind, x0, w0, x1, w1) {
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
    clearTimeout(ind._wttMrankTravelTimer);
    ind._wttMrankTravelTimer = setTimeout(() => ind.classList.remove('is-traveling'), 640);
    if (anim) anim.onfinish = () => {
        clearTimeout(ind._wttMrankTravelTimer);
        ind.classList.remove('is-traveling');
    };
}

function wttMrankSyncRail(opts) {
    const rail = document.getElementById('mrankNodeRail');
    if (!rail) return;
    const chips = rail.querySelectorAll('.mrank-chip');
    if (!chips.length) return;
    let active = null;
    chips.forEach(c => {
        const on = +c.dataset.index === wttCurrentTimeIndex;
        c.classList.toggle('active', on);
        c.tabIndex = on ? 0 : -1;
        if (on) { c.setAttribute('aria-current', 'true'); active = c; }
        else c.removeAttribute('aria-current');
    });
    const ind = rail.querySelector('.mrank-rail-ind');
    if (active && ind) {
        const w1 = active.offsetWidth;
        if (!w1) return;
        const x1 = active.offsetLeft;
        const x0 = ind._mrankX, w0 = ind._mrankW;
        ind.style.width = `${w1}px`;
        ind.style.transform = `translate3d(${x1}px,0,0)`;
        if (x0 != null && w0 != null && ind.animate && !wttMrankReducedMotion()) {
            const dist = Math.abs(x1 - x0);
            if (dist > 0.5 || Math.abs(w1 - w0) > 0.5) wttMrankLiquidPill(ind, x0, w0, x1, w1);
        }
        ind._mrankX = x1; ind._mrankW = w1;
        ind.classList.add('ready');
    }
    if (active && opts && opts.center) {
        const left = rail.scrollLeft, right = left + rail.clientWidth;
        const c0 = active.offsetLeft, c1 = c0 + active.offsetWidth;
        if (c0 < left + 18 || c1 > right - 18) {
            const target = c0 + active.offsetWidth / 2 - rail.clientWidth / 2;
            const max = Math.max(0, rail.scrollWidth - rail.clientWidth);
            rail.scrollTo({ left: Math.max(0, Math.min(target, max)), behavior: (opts.smooth && !wttMrankReducedMotion()) ? 'smooth' : 'auto' });
        }
    }
}

function wttMrankSelectNode(index, opts) {
    opts = opts || {};
    if (!Number.isInteger(index) || index < 0 || index >= wttRankingTimeline.length) return;
    if (opts.closeSheet) {
        const sheet = document.getElementById('mrankNodeSheet');
        if (sheet) wttMrankCloseSheet(sheet);
    }
    if (index === wttCurrentTimeIndex) return;
    const dir = index > wttCurrentTimeIndex ? 1 : -1;
    wttCurrentTimeIndex = index;
    wttCurrentSortKey = '当前积分'; wttCurrentSortDir = 'desc';
    wttMrankPendingDir = dir;
    wttUpdateRankingDisplay();
    wttRenderTimeNodeList();
}

function wttMrankSyncMeta() {
    const rebuilt = wttMrankRenderRail();
    const node = wttRankingTimeline[wttCurrentTimeIndex];
    const card = document.getElementById('mrankTime');
    const label = document.getElementById('mrankTimeLabel');
    const count = document.getElementById('mrankTimeCount');
    const key = `${wttCurrentCategory}|${wttCurrentTimeIndex}|${currentLang}`;
    const changed = key !== wttMrankMetaKey;
    wttMrankMetaKey = key;
    if (!node) {
        if (card) card.classList.add('is-empty');
        if (label) label.textContent = i18n[currentLang].rank_sidebar_title || '';
        if (count) count.textContent = '';
        wttMrankSyncSortBtn();
        return;
    }
    if (card) { card.classList.remove('is-empty'); card.classList.toggle('is-live', !!node.isRealtime); }
    if (label) {
        label.textContent = getNodeDisplayLabel(node);
        if (changed) { label.classList.remove('is-swap'); void label.offsetWidth; label.classList.add('is-swap'); }
    }
    if (count) count.textContent = (i18n[currentLang].wtt_ppl || i18n[currentLang].rank_ppl || '{n}').replace('{n}', node.data ? node.data.length : 0);
    wttMrankSyncRail({ center: changed || rebuilt, smooth: changed && !rebuilt });
    wttMrankSyncSortBtn();
}

function wttMrankSyncSortBtn() {
    document.querySelectorAll('.mrank-col-sort').forEach(btn => {
        const active = btn.dataset.key === wttCurrentSortKey;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-sort', active ? (wttCurrentSortDir === 'desc' ? 'descending' : 'ascending') : 'none');
        const ic = btn.querySelector('i');
        if (ic) {
            ic.className = `fa-solid fa-caret-${wttCurrentSortDir === 'desc' ? 'down' : 'up'}`;
            ic.style.visibility = active ? 'visible' : 'hidden';
        }
    });
}

function wttMrankBuildNodeSheet() {
    const body = document.getElementById('mrankNodeSheetBody');
    if (!body) return;
    const L = i18n[currentLang] || {};
    if (!wttRankingTimeline.length) { body.innerHTML = `<div class="mrank-empty">${escapeHtml(i18n[currentLang].wtt_no_data)}</div>`; return; }
    const realtime = [], regular = [];
    wttRankingTimeline.forEach((n, i) => (n.isRealtime ? realtime : regular).push({ ...n, index: i }));
    const nodeBtn = (n, i) => {
        const active = n.index === wttCurrentTimeIndex;
        const ppl = (i18n[currentLang].wtt_ppl || i18n[currentLang].rank_ppl || '{n}').replace('{n}', n.data ? n.data.length : 0);
        return `<button type="button" class="time-node-item${active ? ' active' : ''}${n.isInitial ? ' initial-node' : ''}" data-index="${n.index}"${active ? ' aria-current="true"' : ''} style="--mrank-i:${Math.min(i, 12)}"><span class="node-dot"></span>${escapeHtml(getNodeDisplayLabel(n))}<span class="node-count">${escapeHtml(ppl)}</span>${active ? '<i class="fa-solid fa-check mrank-node-check" aria-hidden="true"></i>' : ''}</button>`;
    };
    let html = '';
    realtime.forEach((n, i) => { html += `<div class="realtime-group"><div class="realtime-header"><i class="fa-solid fa-clock"></i><span class="realtime-label">${escapeHtml(L.rank_realtime_header || '')}</span></div><ul class="season-node-list">${nodeBtn(n, i)}</ul></div>`; });
    const seasons = {};
    regular.forEach(n => { const s = n.season || L.wtt_default_season; (seasons[s] = seasons[s] || []).push(n); });
    const curSeason = wttRankingTimeline[wttCurrentTimeIndex]?.season;
    const nodeCountTpl = L.wtt_node_count || L.rank_node_count || '{n}';
    Object.entries(seasons).forEach(([season, nodes]) => {
        const collapsed = season !== curSeason ? ' collapsed' : '';
        html += `<div class="season-group${collapsed}"><div class="season-header"><i class="fa-solid fa-chevron-down season-arrow"></i><span class="season-label">${escapeHtml(seasonLabel(season))}</span><span class="season-count">${escapeHtml(nodeCountTpl.replace('{n}', nodes.length))}</span></div><ul class="season-node-list">${nodes.map(nodeBtn).join('')}</ul></div>`;
    });
    body.innerHTML = html;
}

function wttMrankOpenSheet(ov) {
    if (!ov) return;
    ov.classList.add('active');
    document.body.style.overflow = 'hidden';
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
function wttMrankCloseSheet(ov) {
    if (!ov) return;
    ov.classList.remove('active');
    if (!document.querySelector('.sheet-overlay.active') && !(typeof scoreDetailModal !== 'undefined' && scoreDetailModal && scoreDetailModal.classList.contains('active'))) document.body.style.overflow = '';
}

function wttMrankBindSheetDrag(ov) {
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
        if (dy > 90) wttMrankCloseSheet(ov);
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

function wttMrankSyncI18n() {
    const L0 = i18n[currentLang] || {};
    const search = document.getElementById('mrankSearch');
    if (search) search.placeholder = L0.mrank_search_ph || '';
    const clear = document.getElementById('mrankSearchClear');
    if (clear) clear.setAttribute('aria-label', L0.mrank_search_clear || '');
    document.querySelectorAll('.sheet-close').forEach(b => b.setAttribute('aria-label', L0.mrank_close || ''));
    wttMrankSyncSortBtn();
    const sheet = document.getElementById('mrankNodeSheet');
    if (sheet && sheet.classList.contains('active')) wttMrankBuildNodeSheet();
}

function wttSetupMobileRanking() {
    const search = document.getElementById('mrankSearch');
    if (search && !search._bound) {
        search._bound = true;
        search.addEventListener('input', () => { wttMrankSearchQuery = search.value || ''; wttRenderMobileRanking(wttCurrentDisplayData); });
    }
    const searchClear = document.getElementById('mrankSearchClear');
    if (searchClear && !searchClear._bound) {
        searchClear._bound = true;
        searchClear.addEventListener('click', () => { const s = document.getElementById('mrankSearch'); if (s) s.value = ''; wttMrankSearchQuery = ''; wttRenderMobileRanking(wttCurrentDisplayData); });
    }
    document.querySelectorAll('.mrank-col-sort').forEach(btn => {
        if (btn._bound) return;
        btn._bound = true;
        btn.addEventListener('click', () => {
            const key = btn.dataset.key;
            if (wttCurrentSortKey === key) wttCurrentSortDir = wttCurrentSortDir === 'desc' ? 'asc' : 'desc';
            else { wttCurrentSortKey = key; wttCurrentSortDir = 'desc'; }
            wttApplyMobileSort();
        });
    });
    const timeAll = document.getElementById('mrankTimeAll'), nodeSheet = document.getElementById('mrankNodeSheet');
    if (timeAll && nodeSheet && !timeAll._bound) { timeAll._bound = true; timeAll.addEventListener('click', () => { wttMrankBuildNodeSheet(); wttMrankOpenSheet(nodeSheet); }); }
    if (nodeSheet) {
        if (!nodeSheet._bound) {
            nodeSheet._bound = true;
            nodeSheet.addEventListener('click', e => { if (e.target === nodeSheet) wttMrankCloseSheet(nodeSheet); });
            nodeSheet.querySelector('.sheet-close')?.addEventListener('click', () => wttMrankCloseSheet(nodeSheet));
        }
        wttMrankBindSheetDrag(nodeSheet);
    }
    const rail = document.getElementById('mrankNodeRail');
    if (rail && !rail._bound) {
        rail._bound = true;
        rail.addEventListener('click', e => {
            const chip = e.target.closest('.mrank-chip');
            if (chip) wttMrankSelectNode(parseInt(chip.dataset.index, 10));
        });
        rail.addEventListener('keydown', e => {
            if (!wttRankingTimeline.length) return;
            if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && e.key !== 'Home' && e.key !== 'End') return;
            e.preventDefault();
            let next = wttCurrentTimeIndex;
            if (e.key === 'ArrowLeft') next = Math.max(0, wttCurrentTimeIndex - 1);
            else if (e.key === 'ArrowRight') next = Math.min(wttRankingTimeline.length - 1, wttCurrentTimeIndex + 1);
            else if (e.key === 'Home') next = 0;
            else next = wttRankingTimeline.length - 1;
            if (next === wttCurrentTimeIndex) return;
            wttMrankSelectNode(next);
            const active = rail.querySelector('.mrank-chip.active');
            if (active) try { active.focus({ preventScroll: true }); } catch (err) { /* 忽略 */ }
        });
    }
    if (!window._wttMrankRailResize) {
        window._wttMrankRailResize = true;
        let rt = 0;
        window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => wttMrankSyncRail({ center: true, smooth: false }), 140); });
    }
    const nodeBody = document.getElementById('mrankNodeSheetBody');
    if (nodeBody && !nodeBody._bound) {
        nodeBody._bound = true;
        nodeBody.addEventListener('click', e => {
            const hdr = e.target.closest('.season-header');
            if (hdr) { hdr.closest('.season-group')?.classList.toggle('collapsed'); return; }
            const item = e.target.closest('.time-node-item');
            if (!item) return;
            wttMrankSelectNode(parseInt(item.getAttribute('data-index'), 10), { closeSheet: true });
        });
    }
    const board = document.getElementById('mrankBoard');
    if (board && !board._bound) {
        board._bound = true;
        board.addEventListener('click', e => {
            const more = e.target.closest('.mrank-load-more');
            if (more) {
                wttRankingShown += WTT_RANKING_PAGE_SIZE;
                wttRenderRankingTable(wttCurrentDisplayData);
                return;
            }
        });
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
            if (willOpen) wttMrankOpenCards.add(pn); else wttMrankOpenCards.delete(pn);
        };
        board.addEventListener('click', toggle);
        board.addEventListener('keydown', toggle);
    }
    if (!document.body._wttMrankEsc) {
        document.body._wttMrankEsc = true;
        document.addEventListener('keydown', e => { if (e.key !== 'Escape') return; document.querySelectorAll('.sheet-overlay.active').forEach(ov => wttMrankCloseSheet(ov)); });
    }
    wttMrankSyncI18n();
}

// 初始化：绑定事件并启动数据加载
// 使用 readyState 检查确保在 DOM 就绪后执行（兼容脚本在 DOMContentLoaded 之后运行的情况）
function wttInitRankingPage() {
    // 绑定明细模态框事件
    const scoreDetailModal = document.getElementById('scoreDetailModal');
    const scoreDetailClose = document.getElementById('scoreDetailClose');
    if (scoreDetailClose && scoreDetailModal) {
        scoreDetailClose.addEventListener('click', () => closeModal(scoreDetailModal));
        scoreDetailModal.addEventListener('click', e => {
            if (e.target === scoreDetailModal) closeModal(scoreDetailModal);
        });
    }
    document.addEventListener('keydown', e => {
        if (e.key === 'Escape' && scoreDetailModal && scoreDetailModal.classList.contains('active')) {
            closeModal(scoreDetailModal);
        }
    });

    wttSetupMobileSortControls();

    const exportBtn = document.getElementById('exportRankBtn');
    if (exportBtn) {
        const doExport = limit => {
            if (!wttCurrentDisplayData || !wttCurrentDisplayData.length || !wttRankingTimeline.length) return;
            const cn = wttRankingTimeline[wttCurrentTimeIndex];
            let rows = wttCurrentDisplayData;
            let subtitle = `${cn ? getNodeDisplayLabel(cn) : ''} · ${i18n[currentLang].rank_sort_hint}${wttSortKeyLabel(wttCurrentSortKey)}${wttCurrentSortDir === 'desc' ? i18n[currentLang].sort_desc : i18n[currentLang].sort_asc}`;
            let filenameBase = 'wtt-points-table';
            if (limit) {
                /* 按实际名次截取，保证导出图片中 # 列与真实排名一致 */
                rows = [...wttCurrentDisplayData].sort((a, b) => (a.rank || 0) - (b.rank || 0)).slice(0, limit);
                subtitle += ` · ${i18n[currentLang].rank_export_top_sub.replace('{n}', limit)}`;
                filenameBase += `-top${limit}`;
            }
            /* 积分/排名变化列的对比基准 = 时间线上前一节点；赛季初始节点或首节点无基准（变化列全 NEW），不附日期 */
            const prevNode = (cn && wttCurrentTimeIndex > 0 && !cn.isInitial) ? wttRankingTimeline[wttCurrentTimeIndex - 1] : null;
            if (prevNode) subtitle += ` · ${i18n[currentLang].rank_export_delta_ref.replace('{date}', getNodeDisplayLabel(prevNode))}`;
            exportRankTableAsImage(rows, {
                title: i18n[currentLang].wtt_table_title,
                subtitle,
                filenameBase
            });
        };
        exportBtn.addEventListener('click', () => doExport(null));
        attachRankExportMenu(exportBtn, doExport);
        /* 移动端 hero 内的导出按钮：同一 doExport + 菜单 */
        const mExportBtn = document.getElementById('wttMrankExportBtn');
        if (mExportBtn) {
            mExportBtn.addEventListener('click', () => doExport(null));
            attachRankExportMenu(mExportBtn, doExport);
        }
    }

    wttSetupMobileRanking();
    wttLoadRankingData();
}

// 语言切换时重渲染排名界面（覆盖 wtt_common.js 中的同名函数）
function wttReapplyI18n() {
    wttUpdatePageCategoryDisplay();
    wttMrankSyncI18n();
    if (!wttRankingTimeline || !wttRankingTimeline.length) return;
    wttRenderTimeNodeList();
    wttUpdateRankingDisplay();
    wttUpdateScoreDetailIfOpen();
}

// （旧版 wttUpdateCategoryDisplay 与 wtt_common.js 的同名函数重复且从未被调用，已删除）

function wttUpdateScoreDetailIfOpen() {
    const modal = document.getElementById('scoreDetailModal');
    if (modal && modal.classList.contains('active') && wttCurrentScoreContext && wttCurrentScoreContext.player) {
        /* 重新走 wttShowScoreDetail：标题 span / 卡片 / 汇总文案都随语言更新 */
        wttShowScoreDetail(wttCurrentScoreContext.player, wttCurrentScoreContext.snapshotDate);
    }
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', wttInitRankingPage);
} else {
    // DOM 已经就绪，立即执行
    wttInitRankingPage();
}
