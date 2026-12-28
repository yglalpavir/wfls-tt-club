/* ========================================
   player-page.js - 球员个人主页（一人一页）
   入口: player.html?uid=10000
   ======================================== */

let ppCurrentPlayer = null;

// 最近一个有数据的快照中的球员行
function getLatestSnapshotRow(playerName) {
    for (let i = rankingTimeline.length - 1; i >= 0; i--) {
        const t = rankingTimeline[i];
        if (t && t.data && t.data.length) {
            const row = t.data.find(p => p['姓名'] === playerName);
            if (row) return { row: row, label: getNodeDisplayLabel(t), time: t.time };
        }
    }
    return null;
}

// 最近快照中的当前排名（名次口径同排名表：同分并列，assignTiedRanks；节点 data 已按积分降序）
function getCurrentRank(playerName) {
    for (let i = rankingTimeline.length - 1; i >= 0; i--) {
        const t = rankingTimeline[i];
        if (t && t.data && t.data.length) {
            const me = assignTiedRanks(t.data).find(p => p['姓名'] === playerName);
            if (me) return me.rank;
        }
    }
    return null;
}

// 按当前积分（无数据时按初始积分）排序全部球员，供上一位/下一位导航
function getOrderedPlayerList() {
    const scoreMap = {};
    for (let i = rankingTimeline.length - 1; i >= 0; i--) {
        const t = rankingTimeline[i];
        if (t && t.data && t.data.length) {
            for (const p of t.data) scoreMap[p['姓名']] = p['当前积分'];
            break;
        }
    }
    const initial = (initialScoresData && initialScoresData.initialScores) || {};
    const names = getAllPlayersForPersonal();
    for (const n of names) {
        if (scoreMap[n] == null && initial[n] != null) scoreMap[n] = initial[n];
    }
    return [...names].sort((a, b) => (scoreMap[b] || -1) - (scoreMap[a] || -1) || String(a).localeCompare(String(b), 'zh'));
}

function renderPlayerNavSwitch(player) {
    const container = document.getElementById('playerNavSwitch');
    if (!container) return;
    const ordered = getOrderedPlayerList();
    let idx = -1;
    for (let i = 0; i < ordered.length; i++) {
        const p = getPlayerByName(ordered[i]);
        if (p && p.uid === player.uid) { idx = i; break; }
    }
    const prev = idx > 0 ? getPlayerByName(ordered[idx - 1]) : null;
    const next = idx >= 0 && idx < ordered.length - 1 ? getPlayerByName(ordered[idx + 1]) : null;
    let html = '';
    if (prev) html += `<a class="btn btn-sm player-nav-btn" href="player.html?uid=${prev.uid}" title="${escapeHtml(playerDisplayName(prev.name))}"><i class="fa-solid fa-chevron-left"></i> ${i18n[currentLang].pp_prev_player}</a>`;
    html += `<span class="player-nav-count">${idx >= 0 ? idx + 1 : '-'} / ${ordered.length}</span>`;
    if (next) html += `<a class="btn btn-sm player-nav-btn" href="player.html?uid=${next.uid}" title="${escapeHtml(playerDisplayName(next.name))}">${i18n[currentLang].pp_next_player} <i class="fa-solid fa-chevron-right"></i></a>`;
    container.innerHTML = html;
}

function renderPlayerHeader(player) {
    const content = document.getElementById('playerDetailContent');
    const snap = getLatestSnapshotRow(player.name);
    const rank = getCurrentRank(player.name);
    const row = snap ? snap.row : null;
    const curScore = row && row['当前积分'] != null ? (typeof row['当前积分'] === 'number' ? row['当前积分'].toFixed(1) : row['当前积分']) : '-';
    const roleHtml = player.role ? `<span class="player-role-chip"><i class="fa-solid fa-user-tie"></i> ${escapeHtml(String(playerRole(player)))}</span>` : '';
    const gradeLabel = playerGrade(player);
    const gradeHtml = gradeLabel ? `<span class="player-score-chip"><i class="fa-solid fa-graduation-cap"></i> ${escapeHtml(gradeLabel)}</span>` : '';
    // 持拍手 / 握板方式 / 打法：players.json 填写后才展示，空值整块省略
    const handHtml = playerHand(player) ? `<span class="player-score-chip"><i class="fa-solid fa-hand"></i> ${i18n[currentLang].pp_hand} ${escapeHtml(playerHand(player))}</span>` : '';
    const gripHtml = playerGrip(player) ? `<span class="player-score-chip"><i class="fa-solid fa-table-tennis-paddle-ball"></i> ${i18n[currentLang].pp_grip} ${escapeHtml(playerGrip(player))}</span>` : '';
    const styleHtml = playerStyle(player) ? `<span class="player-score-chip"><i class="fa-solid fa-bullseye"></i> ${i18n[currentLang].pp_style} ${escapeHtml(playerStyle(player))}</span>` : '';
    const statusHtml = `<span class="player-status-chip ${player.status === 'active' ? 'active' : 'alumni'}"><i class="fa-solid fa-circle"></i> ${player.status === 'active' ? i18n[currentLang].pp_status_active : i18n[currentLang].pp_status_alumni}</span>`;
    const tagsHtml = (player.tags || []).map(t => `<span class="personal-tag-badge">${escapeHtml(String(playerTagLabel(t)))}</span>`).join('');
    const honorsHtml = (player.honors || []).map(h => `<span class="personal-honor-badge"><i class="fa-solid fa-medal"></i> ${escapeHtml(String(playerHonorLabel(h)))}</span>`).join('');

    const header = document.createElement('div');
    header.className = 'player-profile glass-card';
    header.innerHTML = `
        <div class="player-profile-info">
            <div class="player-profile-title">
                <h1>${escapeHtml(playerDisplayName(player.name))}</h1>
                <span class="player-index-uid">#${escapeHtml(String(player.uid))}</span>
                ${statusHtml}
            </div>
            <div class="player-profile-meta">
                ${roleHtml}
                ${gradeHtml}
                ${handHtml}
                ${gripHtml}
                ${styleHtml}
                <span class="player-score-chip"><i class="fa-solid fa-gem"></i> ${i18n[currentLang].rank_col_points} ${curScore}</span>
                <span class="player-score-chip"><i class="fa-solid fa-medal"></i> ${rank ? '#' + rank : '-'}</span>
                ${snap ? `<span class="player-score-chip"><i class="fa-solid fa-clock"></i> ${escapeHtml(String(snap.label))}</span>` : ''}
            </div>
            ${tagsHtml ? '<div class="player-profile-tags">' + tagsHtml + '</div>' : ''}
            ${honorsHtml ? '<div class="player-profile-honors">' + honorsHtml + '</div>' : ''}
        </div>
    `;
    content.appendChild(header);
}

// 计算球员全部比赛记录（实时口径台账：快照日 = 今天，逐赛季回放、含赛季继承），返回按日期倒序 rows。
// 回放本体与对比页交锋表共用 score-engine 的 replayRealtimeLedgerRecords（两处同口径）；
// 这里只负责把本人相关的记录整理成战绩行。
function computePlayerMatchRecords(playerName) {
    const matchOccMap = computeMatchOccurrenceMap(scoreLogData);
    const rows = [];
    replayRealtimeLedgerRecords(getTodayStr(), (r, scores, dual, raw) => {
        if (dual === null) {   // 加分记录（raw = 分数）
            const t = r['对象'];
            if (t !== playerName) return;
            rows.push({ date: r['日期'], type: i18n[currentLang].score_type_bonus, opp: '-', isWin: true, isBonus: true, pre: scores[t], change: raw, post: Math.max(SCORE_FLOOR, scores[t] + raw) });
            return;
        }
        const w = r['胜者'], l = r['负者'];
        const mine = (w === playerName);
        if (!mine && l !== playerName) return;
        const isDraw = isDrawRecord(r);
        const isWin = !isDraw && mine;
        const pre = scores[playerName];
        const oppPre = scores[mine ? l : w];
        // 变动只取本人一侧（胜 +wGain / 负 −lLoss；平局取本人在 胜者/负者 位上的净额），
        // 不能把双方净额相加——那是两人合计，不是本人的变动
        const change = (isWin || (isDraw && mine)) ? dual.wGain : -dual.lLoss;
        const rawChange = isDraw ? raw * drawNetFactor() : (isWin ? raw : -raw * LOSER_POINT_MULTIPLIER);
        rows.push({
            date: r['日期'], type: r['类型'], opp: mine ? l : w, isWin: isWin, isDraw: isDraw, isBonus: false,
            // 赛后分同引擎逐步地板钳制（触底时 赛前 + 变动 会低于 1200）
            pre: pre, oppPre: oppPre, rawChange: rawChange, change: change, post: Math.max(SCORE_FLOOR, pre + change),
            score: r['比分'] || null, games: Array.isArray(r['局分']) ? r['局分'] : null,
            n: matchOccMap.get(r) || 1,
            rawW: w, rawL: l   // 记录里的原始 胜者/负者（生成详情链接用；平局行的链接顺序不随本人所在侧调换）
        });
    });
    rows.sort((a, b) => b.date.localeCompare(a.date));
    return rows;
}

// 计算球员全部比赛记录（逐赛季回放，含赛季继承），返回按日期倒序 rows
// records 可选传入已算好的结果，避免同一页内重复回放
function renderPlayerMatchTable(playerName, records) {
    const container = document.getElementById('playerMatchTable');
    if (!container) return;
    const rows = records || computePlayerMatchRecords(playerName);
    if (!rows.length) { container.innerHTML = ''; return; }
    const hasScore = rows.some(r => !r.isBonus && (r.score || (r.games && r.games.length)));

    const rowsHtml = rows.map(r => {
        if (r.isBonus) {
            const cc = r.change >= 0 ? 'score-change-positive' : 'score-change-negative';
            const sign = r.change >= 0 ? '+' : '';
            return `<tr><td>${escapeHtml(r.date)}</td><td>${escapeHtml(eventTypeLabel(r.type))}</td><td>-</td><td class="result-win">${i18n[currentLang].score_type_bonus}</td>${hasScore ? '<td></td>' : ''}<td>${r.pre.toFixed(1)}</td><td class="${cc}">${sign}${r.change.toFixed(1)}</td><td>${r.post.toFixed(1)}</td></tr>`;
        }
        const isDraw = !!r.isDraw;
        const res = isDraw ? '<td class="result-draw">' + i18n[currentLang].score_result_draw + '</td>' : (r.isWin ? '<td class="result-win">' + i18n[currentLang].score_result_win + '</td>' : '<td class="result-loss">' + i18n[currentLang].score_result_loss + '</td>');
        const signRaw = r.rawChange >= 0 ? '+' : '';
        const signDec = r.change >= 0 ? '+' : '';
        const cc = r.change >= 0 ? 'score-change-positive' : 'score-change-negative';
        const mdUrl = escapeHtml(buildMatchDetailUrl(r.date, r.type, r.rawW, r.rawL, r.n));
        /* 负行按球员视角展示比分/局分（存储为胜者视角，对调数字、局序不变） */
        const gamesView = playerViewGames(r.games, r.isWin);
        const scoreCell = hasScore ? `<td${gamesView && gamesView.length ? ` title="${i18n[currentLang].sb_games_label || '局分'}：${escapeHtml(gamesView.join(' '))}"` : ''}>${r.score ? escapeHtml(playerViewScore(r.score, r.isWin)) : '-'}</td>` : '';
        return `<tr><td><a class="player-name-link" href="${mdUrl}">${escapeHtml(r.date)}</a></td><td>${escapeHtml(eventTypeLabel(r.type))}</td><td>${linkPlayerName(r.opp)}</td>${res}${scoreCell}<td>${r.pre.toFixed(1)}</td><td class="${cc}">${signRaw}${r.rawChange.toFixed(1)}<span class="decayed-note">（${signDec}${r.change.toFixed(1)}）</span></td><td>${r.post.toFixed(1)}</td></tr>`;
    }).join('');

    container.innerHTML = `
        <div class="personal-card glass-card match-list-card">
            <div class="personal-card-header"><i class="fa-solid fa-table-list"></i> ${i18n[currentLang].pp_all_records} <span class="tag-match-count">${i18n[currentLang].pp_matches_count.replace('{n}', rows.length)}</span></div>
            <div class="score-detail-table-wrapper" style="max-height:420px;">
                <table class="score-detail-table">
                    <thead><tr><th>${i18n[currentLang].score_col_date}</th><th>${i18n[currentLang].score_col_type}</th><th>${i18n[currentLang].score_col_opponent}</th><th>${i18n[currentLang].score_col_result}</th>${hasScore ? `<th>${i18n[currentLang].score_col_score || '比分'}</th>` : ''}<th>${i18n[currentLang].pp_col_before}</th><th>${i18n[currentLang].pp_col_change}</th><th>${i18n[currentLang].pp_col_after}</th></tr></thead>
                    <tbody>${rowsHtml}</tbody>
                </table>
            </div>
        </div>`;
}

// ===== 双打战绩：本人作为成员参与的双打场次（组合 key 天然不进单打台账，此区块单独呈现）=====
// occurrence n 必须取自全量日志（与 match-detail mdCompute 的搜索口径一致，AGENTS 规则 #11）
function computePlayerDoublesRecords(playerName) {
    const occMap = computeMatchOccurrenceMap(scoreLogData);
    const rows = [];
    for (const r of scoreLogData) {
        if (!isDoublesRecord(r)) continue;
        const wp = splitPairNames(r['胜者']) || [];
        const lp = splitPairNames(r['负者']) || [];
        const inW = wp.includes(playerName), inL = lp.includes(playerName);
        if (!inW && !inL) continue;
        const isDraw = isDrawRecord(r);
        const isWin = !isDraw && inW;
        const mates = (inW ? wp : lp).filter(n => n !== playerName);
        const opp = inW ? lp : wp;
        rows.push({ date: r['日期'], type: r['类型'], partner: mates[0] || '-', opp, isWin, isDraw, score: r['比分'] || null, games: Array.isArray(r['局分']) ? r['局分'] : null, n: occMap.get(r) || 1, rawW: r['胜者'], rawL: r['负者'] });
    }
    rows.sort((a, b) => b.date.localeCompare(a.date));
    return rows;
}

function renderPlayerDoublesTable(playerName) {
    const container = document.getElementById('playerDoublesTable');
    if (!container) return;
    const rows = computePlayerDoublesRecords(playerName);
    if (!rows.length) { container.innerHTML = ''; return; }
    // 胜率分母 = 分出胜负的场次（平局只计场次，不进分母）
    const wins = rows.filter(r => r.isWin).length;
    const draws = rows.filter(r => r.isDraw).length;
    const decided = rows.length - draws;
    const rate = decided > 0 ? Math.round(wins / decided * 100) : 0;
    const hasScore = rows.some(r => r.score || (r.games && r.games.length));
    const rowsHtml = rows.map(r => {
        const res = r.isDraw ? '<td class="result-draw">' + i18n[currentLang].score_result_draw + '</td>' : (r.isWin ? '<td class="result-win">' + i18n[currentLang].score_result_win + '</td>' : '<td class="result-loss">' + i18n[currentLang].score_result_loss + '</td>');
        const mdUrl = escapeHtml(buildMatchDetailUrl(r.date, r.type, r.rawW, r.rawL, r.n));
        /* 负行按球员视角展示比分/局分（存储为胜者视角，对调数字、局序不变） */
        const gamesView = playerViewGames(r.games, r.isWin);
        const scoreCell = hasScore ? `<td${gamesView && gamesView.length ? ` title="${i18n[currentLang].sb_games_label || '局分'}：${escapeHtml(gamesView.join(' '))}"` : ''}>${r.score ? escapeHtml(playerViewScore(r.score, r.isWin)) : '-'}</td>` : '';
        const oppHtml = r.opp.map(n => linkPlayerName(n)).join('<span class="pair-name-sep">/</span>');
        return `<tr><td><a class="player-name-link" href="${mdUrl}">${escapeHtml(r.date)}</a></td><td>${escapeHtml(eventTypeLabel(r.type))}</td><td>${linkPlayerName(r.partner)}</td><td>${oppHtml}</td>${res}${scoreCell}</tr>`;
    }).join('');
    container.innerHTML = `
        <div class="personal-card glass-card match-list-card">
            <div class="personal-card-header"><i class="fa-solid fa-people-group"></i> ${i18n[currentLang].pp_doubles_title} <span class="tag-match-count">${escapeHtml(i18n[currentLang].pp_doubles_summary.replace('{n}', String(rows.length)).replace('{w}', String(wins)).replace('{r}', String(rate)))}</span></div>
            <div class="score-detail-table-wrapper" style="max-height:420px;">
                <table class="score-detail-table">
                    <thead><tr><th>${i18n[currentLang].score_col_date}</th><th>${i18n[currentLang].score_col_type}</th><th>${i18n[currentLang].pp_doubles_partner}</th><th>${i18n[currentLang].score_col_opponent}</th><th>${i18n[currentLang].score_col_result}</th>${hasScore ? `<th>${i18n[currentLang].score_col_score}</th>` : ''}</tr></thead>
                    <tbody>${rowsHtml}</tbody>
                </table>
            </div>
        </div>`;
}

async function initPlayerPage() {
    const content = document.getElementById('playerDetailContent');
    if (!content) return;
    try {
        await loadPersonalChartSettings();

        const uid = new URLSearchParams(window.location.search).get('uid');
        const player = uid != null ? getPlayerByUid(uid) : null;
        if (!player) {
            content.innerHTML = `<div class="compare-placeholder"><i class="fa-solid fa-user-xmark"></i><p>${i18n[currentLang].pp_no_player} (uid: ${escapeHtml(String(uid || '-'))})</p><a href="personal_stats.html" class="btn btn-sm btn-primary" style="margin-top:14px;">${i18n[currentLang].pp_back_index}</a></div>`;
            return;
        }

        document.title = playerDisplayName(player.name) + ' - ' + i18n[currentLang].personal_stats_page_title;

        ppCurrentPlayer = player;
        content.innerHTML = '';
        renderPlayerNavSwitch(player);
        renderPlayerHeader(player);

        content.innerHTML += '<div id="playerStatsBody"></div><div id="playerAnalyticsBody"></div><div id="playerMatchTable"></div><div id="playerDoublesTable"></div>';
        const matchRecords = computePlayerMatchRecords(player.name);
        renderPersonalStats(player.name, 'playerStatsBody');
        renderPlayerAnalytics(player.name, matchRecords);
        renderPlayerMatchTable(player.name, matchRecords);
        renderPlayerDoublesTable(player.name);
        console.log('[PlayerPage] 初始化完成:', player.name, '#' + player.uid);
    } catch (e) {
        console.error('[PlayerPage] 初始化失败', e);
        content.innerHTML = `<div class="compare-placeholder"><i class="fa-solid fa-triangle-exclamation"></i><p>${i18n[currentLang].pp_load_fail}</p><button class="btn btn-sm btn-primary" style="margin-top:14px;" onclick="location.reload()">${i18n[currentLang].pp_refresh}</button></div>`;
    }
}

function reapplyPlayerPage() {
    if (!ppCurrentPlayer) return;
    const content = document.getElementById('playerDetailContent');
    if (!content) return;
    const canvas = document.getElementById('personalScoreChart');
    if (canvas && window.Chart && Chart.getChart) {
        const existing = Chart.getChart(canvas);
        if (existing) existing.destroy();
    }
    destroyPlayerAnalytics();
    document.title = playerDisplayName(ppCurrentPlayer.name) + ' - ' + i18n[currentLang].personal_stats_page_title;
    content.innerHTML = '';
    renderPlayerNavSwitch(ppCurrentPlayer);
    renderPlayerHeader(ppCurrentPlayer);
    content.innerHTML += '<div id="playerStatsBody"></div><div id="playerAnalyticsBody"></div><div id="playerMatchTable"></div><div id="playerDoublesTable"></div>';
    const matchRecords = computePlayerMatchRecords(ppCurrentPlayer.name);
    renderPersonalStats(ppCurrentPlayer.name, 'playerStatsBody');
    renderPlayerAnalytics(ppCurrentPlayer.name, matchRecords);
    renderPlayerMatchTable(ppCurrentPlayer.name, matchRecords);
    renderPlayerDoublesTable(ppCurrentPlayer.name);
}
