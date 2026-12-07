/* ========================================
   wtt_race_share.js - WTT 数据可视化的「积分占比动态竞速 Top 20」

   与社团页共用 race_share_core.js 的圆形 Voronoi 面积图，只换配置：
   帧数据来自 wtt_dataviz_extra.js 的排名竞速时间线（同一帧号、同一组控件），
   颜色取球员所在协会的协会色（与 Bar Chart Race 同一套色相），文案用 wtt_share_* 系列 key。
   ======================================== */

function wttShareRaceColorMap() {
    const assocColors = (typeof wttBarRace !== 'undefined' && wttBarRace.assocColors
        && Object.keys(wttBarRace.assocColors).length)
        ? wttBarRace.assocColors
        : (typeof wttBuildBarRaceAssocColors === 'function' ? wttBuildBarRaceAssocColors() : {});
    const unknown = (typeof WTT_RACE_UNKNOWN_COLOR !== 'undefined') ? WTT_RACE_UNKNOWN_COLOR : '#94a3b8';
    const map = {};
    if (typeof wttGetAllPlayers !== 'function') return map;
    for (const name of wttGetAllPlayers()) {
        const a = typeof wttGetPlayerAssoc === 'function' ? wttGetPlayerAssoc(name) : null;
        const code = a && a.assoc ? String(a.assoc).toUpperCase() : '';
        map[name] = assocColors[code] || unknown;
    }
    return map;
}

let wttShareRace = createRaceShareRunner({
    canvasId: 'wttShareCanvas',
    tooltipId: 'wttShareTooltip',
    legendId: 'wttShareLegend',
    emptyHintId: 'wttRaceEmptyHint',
    stageSelector: '#wtt-viz-race ~ .viz-race-stage',
    rankPaneId: 'wttRaceRankPane',
    sharePaneId: 'wttRaceSharePane',
    modeButtonSelector: '.viz-race-mode',
    sliderId: 'wttRaceSlider',
    playBtnId: 'wttRacePlayBtn',
    speedSelectId: 'wttRaceSpeedSelect',
    titleElId: 'wttRaceTitle',
    hintElId: 'wttRaceHint',
    tagElId: 'wttRaceTag',
    navSections: ['wtt-viz-race'],
    topN: 20,
    unitKey: 'wtt_axis_points',
    texts: {
        rank: { title: 'wtt_race_title', hint: 'wtt_race_hint', tag: 'Bar Chart Race' },
        share: { title: 'wtt_share_title', hint: 'wtt_share_hint', tag: 'Share Race' }
    },
    timelineCount: () => (typeof wttRankingTimeline !== 'undefined' ? wttRankingTimeline.length : 0),
    getFrame: i => wttGetBarRaceFrame(i),
    getFrameIndex: () => (typeof wttBarRace !== 'undefined' ? wttBarRace.frameIndex : 0),
    isPlaying: () => !!(typeof wttBarRace !== 'undefined' && wttBarRace.playing),
    colorMap: wttShareRaceColorMap,
    displayName: n => n,
    initialMode: () => (typeof wttDataVizExtraState !== 'undefined' && wttDataVizExtraState.raceMode === 'share')
        ? 'share' : 'rank',
    onModeChange: mode => {
        if (typeof wttDataVizExtraState !== 'undefined') wttDataVizExtraState.raceMode = mode;
    }
});

function initWttShareRace() {
    if (wttShareRace.initialized) return;
    wttShareRace.init();
}

function wttShareRaceRecolor() { wttShareRace.recolor(); }
function wttShareRaceApplyModeTexts() { wttShareRace.applyModeTexts(); }
function wttShareRaceSnap() { wttShareRace.snap(); }
function wttShareRaceKick() {
    if (typeof wttShareRace !== 'undefined') wttShareRace.kick();
}

// 该节点没有任何比赛记录时，舞台中央给一句提示（两种视图共用）
function wttRaceToggleEmptyHint(empty) {
    raceShareToggleEmptyHint('wttRaceEmptyHint', '#wtt-viz-race ~ .viz-race-stage', empty);
}
