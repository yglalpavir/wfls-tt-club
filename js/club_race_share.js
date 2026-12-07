/* ========================================
   club_race_share.js - 社团数据可视化的「积分占比动态竞速 Top 15」

   图形引擎在 race_share_core.js（社团与 WTT 共用），这里只提供社团这一侧的配置：
   数据来自 club_race.js 的排名时间线（与 Bar Chart Race 同一帧号、同一组控件），
   颜色取球员身份色，文案用 data_viz_share_* 系列 key。

   兼容层：历史上其他脚本只认 clubShareRace* 这几个全局函数，保留同名包装。
   ======================================== */

let clubShareRace = createRaceShareRunner({
    canvasId: 'clubShareCanvas',
    tooltipId: 'clubShareTooltip',
    legendId: 'clubShareLegend',
    emptyHintId: 'clubRaceEmptyHint',
    stageSelector: '.viz-race-stage',
    rankPaneId: 'clubRaceRankPane',
    sharePaneId: 'clubRaceSharePane',
    modeButtonSelector: '.viz-race-mode',
    sliderId: 'clubRaceSlider',
    playBtnId: 'clubRacePlayBtn',
    speedSelectId: 'clubRaceSpeedSelect',
    titleElId: 'clubRaceTitle',
    hintElId: 'clubRaceHint',
    tagElId: 'clubRaceTag',
    navSections: ['viz-race'],
    topN: 15,
    unitKey: 'data_viz_chord_points',
    texts: {
        rank: { title: 'data_viz_race_title', hint: 'data_viz_race_hint', tag: 'Bar Chart Race' },
        share: { title: 'data_viz_share_title', hint: 'data_viz_share_hint', tag: 'Share Race' }
    },
    timelineCount: () => (typeof rankingTimeline !== 'undefined' ? rankingTimeline.length : 0),
    getFrame: i => clubGetRaceFrame(i),
    getFrameIndex: () => (typeof clubBarRace !== 'undefined' ? clubBarRace.frameIndex : 0),
    isPlaying: () => !!(typeof clubBarRace !== 'undefined' && clubBarRace.playing),
    // 与 Bar Race 同色相（球员身份跨视图一致），引擎再压成马赛克用的浅色调
    colorMap: () => (typeof clubBarRace !== 'undefined' && clubBarRace.playerColors)
        || (typeof clubBuildRacePlayerColors === 'function' ? clubBuildRacePlayerColors() : {}),
    displayName: n => (typeof playerDisplayName === 'function' ? playerDisplayName(n) : n),
    initialMode: () => (typeof dataVizExtraState !== 'undefined' && dataVizExtraState.raceMode === 'share')
        ? 'share' : 'rank',
    onModeChange: mode => {
        if (typeof dataVizExtraState !== 'undefined') dataVizExtraState.raceMode = mode;
        if (mode === 'share' && typeof clubRaceSyncPlayButton === 'function') clubRaceSyncPlayButton();
    }
});

function initClubShareRace() {
    if (clubShareRace.initialized) return;
    clubShareRace.init();
}

function clubShareRaceRecolor() { clubShareRace.recolor(); }
function clubShareRaceApplyModeTexts() { clubShareRace.applyModeTexts(); }
function clubShareRaceSnap() { clubShareRace.snap(); }
function clubShareRaceKick() { clubShareRace.kick(); }
function clubShareRaceSetMode(mode) { clubShareRace.setMode(mode); }

// 当前节点没有任何"打过比赛"的球员时，舞台中央给一句提示（两种视图共用）
function clubRaceToggleEmptyHint(empty) {
    raceShareToggleEmptyHint('clubRaceEmptyHint', '.viz-race-stage', empty);
}
