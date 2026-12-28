/* ========================================
   score-engine.js - 积分计算核心（性能优化版）
   ======================================== */

function isMatchRecord(record) { return record['胜者'] && record['负者']; }
function isBonusRecord(record) { return record['类型'] === '比赛结果加分' && record['对象']; }
/**
 * 平局记录：比赛记录（胜者/负者 = 对局双方）携带 "结果": "平"。
 * 双方不分胜负，按「半胜半负」计分（见 calcMatchPointsDual / drawShareMultiplier）。
 * 无 "结果" 字段或非 "平" 值一律按已分胜负处理。
 */
function isDrawRecord(record) { return !!record && !!record['胜者'] && !!record['负者'] && record['结果'] === '平'; }

function getBaseScore(gap) { const ag = Math.abs(gap); if (gap >= 0) { if (ag <= 49) return 30; if (ag <= 99) return 24; if (ag <= 149) return 20; if (ag <= 199) return 16; if (ag <= 299) return 12; if (ag <= 399) return 8; return 4; } if (ag <= 49) return 30; if (ag <= 99) return 36; if (ag <= 149) return 42; if (ag <= 199) return 48; if (ag <= 299) return 54; if (ag <= 399) return 60; return 66; }
// 可配置的时间衰减半衰期 t（单位：天），默认 180，可由 data/decay-config.json 的 "t" 覆盖
let DECAY_HALF_LIFE_DAYS = 180;
// 时间权重下限：无论距比赛多久，权重不再低于该值（“衰减最多衰减到最开始的 0.2 倍”）。
// 默认 0.2，可由 data/decay-config.json 的 "minWeight" 覆盖（须 0 < v ≤ 1）。
// 作用于 getTimeWeight 与 getFreezeWeight（定格值同样有下限）；WTT 不衰减、保值类型恒 1，均不受影响。
let DECAY_WEIGHT_FLOOR = 0.2;
// ===== 赛制系数（bo3/bo5/bo7，仅社团积分生效；WTT 模式恒为 1）=====
// 由 event-coefficient.json 的保留键解析：
//   "赛制系数": {
//       "bo3": 0.8, "bo5": 1.1, "bo7": 1.5,   —— 数值条目：全局统一倍率（兜底）
//       "普通": { "bo3": 0.7, "bo5": 1.2 }     —— 对象条目：该赛事类型专属倍率表，
//                                                仅覆盖列出的赛制，未列出的回退全局
//   }
//   "默认赛制": { "普通": "bo3", ... }         —— 各类型 default 对应的赛制映射
let matchFormats = null;        // { bo3: 0.8, ... } 全局统一倍率，或 null（未配置）
let typeFormatCoeffs = null;    // { 类型: { bo3: x, ... } } 类型专属倍率表，或 null（未配置）
let typeDefaultFormats = null;  // { 类型: 'bo3', ... } 或 null（未配置）
function parseFormatConfig(cfg) {
    matchFormats = null; typeFormatCoeffs = null; typeDefaultFormats = null;
    if (!cfg || typeof cfg !== 'object') return;
    const f = cfg['赛制系数'];
    if (f && typeof f === 'object' && !Array.isArray(f)) {
        const m = {}, tm = {};
        for (const k in f) {
            const v = f[k];
            if (typeof v === 'number' && isFinite(v) && v > 0) m[String(k).toLowerCase()] = v;
            else if (v && typeof v === 'object' && !Array.isArray(v)) {
                const t = {}; let has = false;
                for (const fk in v) if (typeof v[fk] === 'number' && isFinite(v[fk]) && v[fk] > 0) { t[String(fk).toLowerCase()] = v[fk]; has = true; }
                if (has) tm[k] = t;
            }
        }
        if (Object.keys(m).length) matchFormats = m;
        if (Object.keys(tm).length) typeFormatCoeffs = tm;
    }
    const d = cfg['默认赛制'];
    if (d && typeof d === 'object' && !Array.isArray(d)) {
        const m = {};
        for (const k in d) if (typeof d[k] === 'string' && d[k]) m[k] = String(d[k]).toLowerCase();
        if (Object.keys(m).length) typeDefaultFormats = m;
    }
}
/**
 * 计算某场比赛的赛制倍率（优先级：类型专属 > 全局统一 > 1）：
 * - 显式赛制（如 bo3/bo5/bo7）：先查该类型在「赛制系数」中的专属对象条目，
 *   未命中再查全局数值条目；都未登记按 1。
 * - 缺省 / "default"：先经「默认赛制」映射到具体赛制，再按上述规则取倍率。
 * - WTT 模式（SCORE_TIME_DECAY_ENABLED=false）恒为 1，不影响 WTT 积分。
 */
function getFormatMultiplier(eventType, matchFormat) {
    if (SCORE_TIME_DECAY_ENABLED === false) return 1;   // WTT / 非衰减模式不启用赛制系数
    let f = (matchFormat == null || matchFormat === '') ? 'default' : String(matchFormat).trim().toLowerCase();
    if (f === 'default') {
        if (!typeDefaultFormats) return 1;
        f = typeDefaultFormats[eventType];
        if (!f || f === 'default') return 1;
    }
    const t = typeFormatCoeffs ? typeFormatCoeffs[eventType] : null;
    if (t && typeof t[f] === 'number' && t[f] > 0) return t[f];   // 类型专属倍率
    const mult = matchFormats ? matchFormats[f] : undefined;      // 全局统一倍率兜底
    return (typeof mult === 'number' && mult > 0) ? mult : 1;
}
function getEventCoefficient(et) { if (!eventCoefficients) return 0.2; const v = eventCoefficients[et]; return (typeof v === 'number') ? v : 0.2; }
// ===== 日期串 → 天数（缓存） =====
// 衰减/定格权重只依赖两个日期相差的天数。原先每次都 new Date(str + 'T00:00:00') 解析——热路径上每条记录
// 2~4 次（时间线每个快照、逐日回放每一天都重复），且在实行夏令时的时区会得到 23/25 小时的"小数天"。
// 这里把 YYYY-MM-DD 缓存成 UTC 整数天（与 CI 生成 API 的 UTC 运行环境一致）；非标准日期串回退旧算法。
const _dayNumCache = new Map();          // 日期串 → 天数（日期串在日志里高度重复，缓存命中率极高）
const _ISO_DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
function dayNum(dateStr) {
    const s = String(dateStr);
    let v = _dayNumCache.get(s);
    if (v !== undefined) return v;
    const m = _ISO_DAY_RE.exec(s);
    v = m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) / 86400000 : new Date(s + 'T00:00:00').getTime() / 86400000;
    _dayNumCache.set(s, v);
    return v;
}
function getTimeWeight(matchDate, snapshotDate) {
    if (SCORE_TIME_DECAY_ENABLED === false) return 1;   // WTT / 非衰减模式：调用点两参同值、权重恒 1，跳过日期解析
    const dd = dayNum(snapshotDate) - dayNum(matchDate); if (dd < 0) return 0; return Math.max(DECAY_WEIGHT_FLOOR, Math.pow(2, -dd / DECAY_HALF_LIFE_DAYS)); }

// ===== 类型刷新·定格衰减：批次索引 =====
// 对每名球员的每种类型，按日期聚簇（BATCH_GROUP_DAYS 内视为同一批）成批次。
// 规则：同一球员同一类型出现"第二批"时，第一批及之前的批次衰减被锁死（定格于下一批出现日），
//       只有"最后一批次"随时间继续衰减。
let playerTypeBatches = null;   // { [player + '\u0000' + type]: [{date, count}, ...] ，批次按日期升序，且已合并同批 }

function _batchKey(player, type) { return player + '\u0000' + type; }

function _dayDiffNum(fromDateStr, toDateStr) { return dayNum(toDateStr) - dayNum(fromDateStr); }

/**
 * 从（已按日期排序的）全量日志构建 球员×类型 批次索引。
 * 批次按日期升序；同日（或 BATCH_GROUP_DAYS 内）的场次并入同一批。
 * 每批带数值日期 dateNum（定格权重查找用，避免在热路径上反复解析日期串）。
 * 调用方要整份日志的索引时优先用 getPlayerTypeBatches(log)（按日志引用缓存）；
 * 自建"窗口索引"（只含某赛季 / 某日期之前的记录）仍然合法，口径见 getFreezeWeight。
 */
function buildPlayerTypeBatches(sortedLog) {
    const map = {};
    const add = (player, type, date) => {
        const key = _batchKey(player, type);
        if (!map[key]) map[key] = [];
        map[key].push(date);
    };
    for (const r of sortedLog) {
        if (!isMatchRecord(r)) continue;
        add(r['胜者'], r['类型'], r['日期']);
        add(r['负者'], r['类型'], r['日期']);
    }
    for (const key in map) {
        const list = map[key].sort(); // 按日期字符串升序
        const merged = [];
        for (const date of list) {
            const last = merged[merged.length - 1];
            if (last && _dayDiffNum(last.date, date) <= BATCH_GROUP_DAYS) {
                last.count++;
            } else {
                merged.push({ date: date, count: 1, dateNum: dayNum(date) });
            }
        }
        map[key] = merged;
    }
    return map;
}

// ===== 批次索引缓存（按日志数组引用） =====
// 索引只由记录决定、与快照日无关——"下一批晚于快照日"的情形在 _freezeWeightIn 里按快照日截断，
// 与"先把日志按 [赛季开始日, 快照日] 截断再建索引"逐位等价。所以整份日志的索引建一次就够：
// 时间线每个快照、赛季末、实时排名、getScoreMapAsOf 全部共用，不再逐快照 filter + 重建。
const _typeBatchesCache = new WeakMap();   // 日志数组 → 批次索引（视为只读）
function getPlayerTypeBatches(log) {
    let idx = _typeBatchesCache.get(log);
    if (!idx) { idx = buildPlayerTypeBatches(getSortedScoreLog(log)); _typeBatchesCache.set(log, idx); }
    return idx;
}

/**
 * 计算 球员×类型×比赛日 的"定格时间权重"。
 * - noDecay 类型：恒为 1（永久保值）。
 * - 该批存在下一批（且下一批不晚于快照日）：定格于下一批出现日，权重不再随时间缩小。
 * - 该批为最后一批，或下一批晚于快照日：按 snapshotDate 正常衰减。
 * - 权重下限 DECAY_WEIGHT_FLOOR（默认 0.2）：衰减不会低于该值。
 * - WTT（SCORE_TIME_DECAY_ENABLED=false）：恒为 1。
 * 索引里找不到该 球员×类型、或比赛日早于首批：退化为普通时间权重（返回 1 是静默的"不衰减"错值）。
 */
function getFreezeWeight(player, et, matchDate, snapshotDate) {
    return _freezeWeightIn(playerTypeBatches, player, et, matchDate, snapshotDate);
}
/**
 * 定格权重的计算本体（前置判断也在这里——calcMatchPointsDual / 按球员回放都直接调它，保证口径只有一处）。
 * batches 显式传入批次索引，不读也不改全局。
 */
function _freezeWeightIn(batches, player, et, matchDate, snapshotDate) {
    if (SCORE_TIME_DECAY_ENABLED === false) return 1;            // WTT 关闭衰减
    if (!isFreezeEligible(et)) return 1;                          // 保值类型
    if (!FREEZE_ON_REPEAT || !batches) return getTimeWeight(matchDate, snapshotDate);
    const list = batches[_batchKey(player, et)];
    if (!list || !list.length) return getTimeWeight(matchDate, snapshotDate);
    const mNum = dayNum(matchDate), sNum = dayNum(snapshotDate);
    const num = b => (b.dateNum != null) ? b.dateNum : (b.dateNum = dayNum(b.date));
    // 找到包含 matchDate 的那一批（首个 date >= matchDate），二分查找
    let lo = 0, hi = list.length - 1, idx = -1;
    while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (num(list[mid]) >= mNum) { idx = mid; hi = mid - 1; } else lo = mid + 1;
    }
    if (idx < 0) return getTimeWeight(matchDate, snapshotDate);
    const nxt = list[idx + 1];
    const freezeNum = (nxt && num(nxt) <= sNum) ? nxt.dateNum : sNum;   // 下一批晚于快照日 ⇒ 仍按快照日衰减
    return Math.max(DECAY_WEIGHT_FLOOR, Math.pow(2, -(freezeNum - list[idx].dateNum) / DECAY_HALF_LIFE_DAYS));
}

function calcMatchPoints(winner, loser, eventType, matchDate, snapshotDate, currentScores, matchFormat) {
    const wScore = (typeof currentScores[winner] === 'number') ? currentScores[winner] : DEFAULT_INITIAL_SCORE;
    const lScore = (typeof currentScores[loser] === 'number') ? currentScores[loser] : DEFAULT_INITIAL_SCORE;
    if (SCORE_TIME_DECAY_ENABLED === false) {
        // WTT / 非衰减模式：维持原语义（权重 1，无赛制系数）
        return getBaseScore(wScore - lScore) * getEventCoefficient(eventType) * getTimeWeight(matchDate, snapshotDate);
    }
    // 俱乐部模式：类型刷新·定格衰减 × 赛制系数
    return getBaseScore(wScore - lScore) * getEventCoefficient(eventType) * getFormatMultiplier(eventType, matchFormat) * getFreezeWeight(winner, eventType, matchDate, snapshotDate);
}
/**
 * 平局「半胜半负」净分系数：双方各按 半胜(+0.5×raw) + 半负(−0.5×raw×LOSER_POINT_MULTIPLIER) 计，
 * 净变动 = 0.5×(1 − LOSER_POINT_MULTIPLIER)×raw×各自时间权重。
 * 俱乐部（0.8）→ +0.1×产生分×权重；WTT（1.0，零和）→ 0，平局只计场次不动分。
 */
function drawNetFactor() { return 0.5 * (1 - LOSER_POINT_MULTIPLIER); }
/** 平局产生分档位：不存在「爆冷/预期」之分，按双方赛前分差的绝对值套「预期档」（gap≥0 分支），
 *  与记录中 胜者/负者 字段的先后顺序无关（平局两侧语义对等，录入顺序不得影响分值）。 */
function getDrawBaseScore(gap) { return getBaseScore(Math.abs(gap)); }
function calcRawPoints(winner, loser, eventType, currentScores, matchFormat, record) {
    const fromTable = getRecordRawPoints(record);
    if (fromTable !== null) return fromTable;   // 比赛当日口径的产生分（与快照无关）
    const wScore = (typeof currentScores[winner] === 'number') ? currentScores[winner] : DEFAULT_INITIAL_SCORE;
    const lScore = (typeof currentScores[loser] === 'number') ? currentScores[loser] : DEFAULT_INITIAL_SCORE;
    // 平局（无查表可用时的回退路径）：按分差绝对值套预期档
    const gap = wScore - lScore;
    const base = isDrawRecord(record) ? getBaseScore(Math.abs(gap)) : getBaseScore(gap);
    return base * getEventCoefficient(eventType) * getFormatMultiplier(eventType, matchFormat); }
/**
 * 单场双方衰减后变动（俱乐部口径：胜负各自按自己的 球员×类型 批次定格/衰减，
 * 禁止用胜者权重推负者——两人的批次/定格日不同，衰减权重一般不同）。
 * 返回 { wGain, lLoss }：wGain 为胜者加分（或平局半胜幅值），lLoss 为负者扣分幅值（正数，或平局半负幅值）。
 * 平局记录（isDrawRecord）改用带符号净额口径（半胜半负的净值）：
 * wGain = +0.5×raw×(1−0.8)×胜者权重 = +0.1×raw×胜者权重（胜者位净得分），
 * lLoss = −0.1×raw×负者权重（负者位净得分的相反数；平局两侧语义对等，
 * 无论「甲/乙」谁是 胜者 字段，双方各自净得 0.1×raw×自己的权重——俱乐部口径）。
 * WTT（LOSER_POINT_MULTIPLIER=1.0）：净额为 0，双方不动分、只计场次。
 * 非平局记录保持原语义（wGain/lLoss 均为正幅值，调用方 w +wGain / l −lLoss）。
 */
function calcMatchPointsDual(winner, loser, eventType, matchDate, snapshotDate, currentScores, matchFormat, record) {
    return calcMatchPointsDualIn(playerTypeBatches, winner, loser, eventType, matchDate, snapshotDate, currentScores, matchFormat, record);
}
/** calcMatchPointsDual 的显式索引版：定格权重从传入的批次索引取，不读也不改全局 playerTypeBatches（只读回放路径用）。 */
function calcMatchPointsDualIn(batches, winner, loser, eventType, matchDate, snapshotDate, currentScores, matchFormat, record) {
    if (SCORE_TIME_DECAY_ENABLED === false) {
        const wg = calcMatchPoints(winner, loser, eventType, matchDate, snapshotDate, currentScores, matchFormat);
        if (isDrawRecord(record)) {
            // WTT 零和口径：半胜 = 半负，净变动双方均为 0（只计场次）
            return { wGain: 0, lLoss: 0 };
        }
        return { wGain: wg, lLoss: wg * LOSER_POINT_MULTIPLIER };
    }
    const raw = calcRawPoints(winner, loser, eventType, currentScores, matchFormat, record);
    if (isDrawRecord(record)) {
        // 带符号净额：双方各 +0.1×raw×各自权重；lLoss 返回负者位净额的相反数（≤0）
        const wNet = 0.5 * raw * (1 - LOSER_POINT_MULTIPLIER) * _freezeWeightIn(batches, winner, eventType, matchDate, snapshotDate);
        const lNet = 0.5 * raw * (1 - LOSER_POINT_MULTIPLIER) * _freezeWeightIn(batches, loser, eventType, matchDate, snapshotDate);
        return { wGain: wNet, lLoss: -lNet };
    }
    return {
        wGain: raw * _freezeWeightIn(batches, winner, eventType, matchDate, snapshotDate),
        lLoss: raw * LOSER_POINT_MULTIPLIER * _freezeWeightIn(batches, loser, eventType, matchDate, snapshotDate)
    };
}

// ===== 比赛当日口径的「产生分」表（与快照无关）=====
// 口径：一场比赛的基础分档位按「比赛当日口径」的分差确定 —— 把双方在该场开赛前的积分按
// 「回放到该比赛日」评估（同一球员同类型的最后一批按比赛日衰减，而非按快照日）。
// 于是「产生分」（未计时间权重的 基础分 × 赛事系数 × 赛制系数）只由比赛记录决定，
// 与查看哪个快照无关；积分明细与各页面的「产生」列都读这张表（见 getRecordRawPoints）。
// 状态分解：每名球员 = 已定格部分(frozen) + 每种类型正在衰减的尾部(tail:{raw, date})；
// 「按比赛日评估」与「按快照日评估」共用同一套状态，只是尾部衰减到不同的基准日。
// 定格条件与 getFreezeWeight 完全一致：非末批定格于下一批出现日、末批衰减到基准日、权重下限同一常量。
// 缓存按日志数组引用分槽（单打 / 全量 / 双打 / WTT 上下文各一份，切换上下文不再互相挤占重算），
// 键含全部输入：起始分、赛事系数表、赛季表、半衰期、权重下限——任一变化即重建。
// ===== 缓存键里的「初始分」 =====
// 各缓存按初始分的对象引用判断是否失效。WTT 每次进入数据上下文都会新建一个内容相同的 initialScoresData
// （flat1300 模式下其中的 initialScores 还是一个新的空对象），双打上下文也是每次新建外壳——
// 按外壳引用比较会让缓存每次都失效、把整条赛季继承链重算一遍（WTT 球员页战绩台账曾因此慢了 60%）。
// 所以统一按内层 initialScores 的引用比较，空表共用一个哨兵对象。
const _EMPTY_INITIAL_KEY = {};
function _initialKey() {
    const init = initialScoresData && initialScoresData.initialScores;
    if (!init || typeof init !== 'object') return _EMPTY_INITIAL_KEY;
    for (const _ in init) return init;   // 非空：按引用
    return _EMPTY_INITIAL_KEY;
}
const _rawPointsTableCache = new WeakMap();   // 日志数组 → { initial, coeff, seasons, t, floor, data: Map<record, {raw, base, gap}> }
let _rawTableBuilding = false;      // 构建中禁止查表（防止 继承链/replay 递归进来）
let _buildStartScratch = null;      // 建表期间的赛季起始分暂存（见 getSeasonStartScores）：只供建表自用，不进 _seasonStartCache
function _rawTableSlotValid(slot) {
    return !!slot && slot.initial === _initialKey() && slot.coeff === eventCoefficients && slot.seasons === seasonsData &&
        slot.t === DECAY_HALF_LIFE_DAYS && slot.floor === DECAY_WEIGHT_FLOOR;
}
/**
 * 构建（并缓存）「比赛记录 → 比赛当日口径产生分」表。
 * 缓存随 scoreLogData 引用与 起始分/系数/赛季/半衰期/下限 变化失效，与引擎其它缓存同一约定。
 */
function buildRawPointsTable() {
    const log = scoreLogData;
    const slot = (log && typeof log === 'object') ? _rawPointsTableCache.get(log) : null;
    if (_rawTableSlotValid(slot)) return slot.data;
    const data = new Map();
    const commit = () => {
        if (log && typeof log === 'object') _rawPointsTableCache.set(log, { initial: _initialKey(), coeff: eventCoefficients, seasons: seasonsData, t: DECAY_HALF_LIFE_DAYS, floor: DECAY_WEIGHT_FLOOR, data });
        return data;
    };
    if (!scoreLogData || !scoreLogData.length || !seasonsData || !seasonsData.length) return commit();
    _rawTableBuilding = true;
    const _savedBatches = playerTypeBatches;   // 构建过程会走赛季继承链，可能重算批次索引；不得改变调用方的批次口径
    const _savedScratch = _buildStartScratch;
    _buildStartScratch = new Map();
    try {
        // 双打走独立口径（组合为实体、初始分为成员单打分的折算），本表只服务单打口径
        const sorted = scoreLogData.filter(r => !isDoublesRecord(r)).slice().sort((a, b) => a['日期'].localeCompare(b['日期']));
        const clampW = (dd) => Math.max(DECAY_WEIGHT_FLOOR, Math.pow(2, -dd / DECAY_HALF_LIFE_DAYS));
        let st = new Map();
        const ensure = (p) => { let s = st.get(p); if (!s) { s = { frozen: DEFAULT_INITIAL_SCORE, tail: new Map() }; st.set(p, s); } return s; };
        const basisAt = (p, base) => { const s = ensure(p); let v = s.frozen; for (const t of s.tail.values()) v += t.raw * clampW(_dayDiffNum(t.date, base)); return v; };
        const add = (p, type, date, amt) => {
            const s = ensure(p);
            if (!isFreezeEligible(type)) { s.frozen += amt; return; }                 // 保值类型：全额、永不衰减
            const cur = s.tail.get(type);
            if (!cur) { s.tail.set(type, { raw: amt, date: date }); return; }
            if (cur.date !== date) {                                                   // 该类型出现新批次：旧批定格于新批日期
                s.frozen += cur.raw * clampW(_dayDiffNum(cur.date, date));
                s.tail.set(type, { raw: amt, date: date });
                return;
            }
            cur.raw += amt;                                                            // 同一批（同日）：并入尾部
        };
        for (let si = 0; si < seasonsData.length; si++) {
            const season = seasonsData[si];
            const startScores = getSeasonStartScores(si);
            st = new Map();
            for (const p in startScores) st.set(p, { frozen: startScores[p], tail: new Map() });
            for (const r of sorted) {
                if (r['日期'] < season.startDate || r['日期'] > season.endDate) continue;
                if (isMatchRecord(r)) {
                    const w = r['胜者'], l = r['负者'];
                    const gap = basisAt(w, r['日期']) - basisAt(l, r['日期']);
                    const base = isDrawRecord(r) ? getDrawBaseScore(gap) : getBaseScore(gap);
                    const raw = base * getEventCoefficient(r['类型']) * getFormatMultiplier(r['类型'], r['赛制']);
                    data.set(r, { raw: raw, base: base, gap: gap });
                    if (isDrawRecord(r)) {
                        // 平局：双方各按「半胜 − 半负」净额 +0.1×raw 计入状态（两侧对称，与录入顺序无关）
                        add(w, r['类型'], r['日期'], raw * drawNetFactor());
                        add(l, r['类型'], r['日期'], raw * drawNetFactor());
                    } else {
                        add(w, r['类型'], r['日期'], raw);
                        add(l, r['类型'], r['日期'], -raw * LOSER_POINT_MULTIPLIER);
                    }
                } else if (isBonusRecord(r)) {
                    ensure(r['对象']).frozen += parseFloat(r['分数']) || 0;             // 调整记录：不衰减、不参与批次
                }
            }
        }
    } finally { _rawTableBuilding = false; playerTypeBatches = _savedBatches; _buildStartScratch = _savedScratch; }
    return commit();
}
/** 取某场比赛「比赛当日口径」的产生分；表里没有（双打、WTT、外部构造的比赛）→ null（回退旧算法）。 */
function getRecordRawPoints(record) {
    if (_rawTableBuilding || !record) return null;
    if (typeof isDoublesRecord === 'function' && isDoublesRecord(record)) return null;
    const e = buildRawPointsTable().get(record);
    return e ? e.raw : null;
}
/** 取某场比赛「比赛当日口径」的基础分档位与查表分差（明细提示用）；取不到 → null。 */
function getRecordBaseScoreInfo(record) {
    if (_rawTableBuilding || !record) return null;
    if (typeof isDoublesRecord === 'function' && isDoublesRecord(record)) return null;
    const e = buildRawPointsTable().get(record);
    return e ? { base: e.base, gap: e.gap } : null;
}

// ===== 每场比赛「开赛前回放积分」表（比赛当日口径；六维战力雷达④强敌判定用）=====
// 口径与顶部「产生分」注释一致：某场开赛前的积分 = 把全部更早记录回放到该比赛日评估
// （frozen 部分 + 各类型尾批衰减到该日）。单打/加分记录推进状态机；双打记录不推进单打
// 状态、仅捕获双方四名成员的当asis（强敌判定看对方成员任一 ≥ 阈值，见 capability-radar.js）。
// 必须在单打 withScoreContext 内调用（getSeasonStartScores 读全局 scoreLogData）。
const _preMatchBasisCache = new WeakMap();   // 单打日志数组 → { doubles, initial, coeff, seasons, t, floor, data: Map<record, {wPre,lPre}|{members}> }
function buildPreMatchBasisTable(singlesLog, doublesLog) {
    const slot = _preMatchBasisCache.get(singlesLog);
    if (slot && slot.doubles === doublesLog && slot.initial === _initialKey() && slot.coeff === eventCoefficients && slot.seasons === seasonsData &&
        slot.t === DECAY_HALF_LIFE_DAYS && slot.floor === DECAY_WEIGHT_FLOOR) return slot.data;
    const data = new Map();
    if (!singlesLog || !singlesLog.length || !seasonsData || !seasonsData.length) return data;
    const _savedBatches = playerTypeBatches;   // 继承链会重算批次索引；不得改变调用方口径（同 buildRawPointsTable）
    try {
        const byDate = (a, b) => String(a['日期']).localeCompare(String(b['日期']));
        const singles = singlesLog.slice().sort(byDate);
        const merged = (doublesLog && doublesLog.length) ? singles.concat(doublesLog).sort(byDate) : singles;
        const isDouble = (r) => (typeof isDoublesRecord === 'function') && isDoublesRecord(r);
        const clampW = (dd) => Math.max(DECAY_WEIGHT_FLOOR, Math.pow(2, -dd / DECAY_HALF_LIFE_DAYS));
        let st = new Map();
        const ensure = (p) => { let s = st.get(p); if (!s) { s = { frozen: DEFAULT_INITIAL_SCORE, tail: new Map() }; st.set(p, s); } return s; };
        const basisAt = (p, base) => { const s = ensure(p); let v = s.frozen; for (const tl of s.tail.values()) v += tl.raw * clampW(_dayDiffNum(tl.date, base)); return v; };
        const add = (p, type, date, amt) => {
            const s = ensure(p);
            if (!isFreezeEligible(type)) { s.frozen += amt; return; }                 // 保值类型：全额、永不衰减
            const cur = s.tail.get(type);
            if (!cur) { s.tail.set(type, { raw: amt, date: date }); return; }
            if (cur.date !== date) {                                                   // 新批次出现：旧批定格于新批日期
                s.frozen += cur.raw * clampW(_dayDiffNum(cur.date, date));
                s.tail.set(type, { raw: amt, date: date });
                return;
            }
            cur.raw += amt;
        };
        for (let si = 0; si < seasonsData.length; si++) {
            const season = seasonsData[si];
            const startScores = getSeasonStartScores(si);
            st = new Map();
            for (const p in startScores) st.set(p, { frozen: startScores[p], tail: new Map() });
            for (const r of merged) {
                if (r['日期'] < season.startDate || r['日期'] > season.endDate) continue;
                if (isDouble(r)) {
                    const members = {};
                    for (const side of ['胜者', '负者']) {
                        const pair = splitPairNames(r[side]);
                        if (pair) for (const m of pair) members[m] = basisAt(m, r['日期']);
                    }
                    data.set(r, { members: members });
                } else if (isMatchRecord(r)) {
                    const w = r['胜者'], l = r['负者'];
                    const wPre = basisAt(w, r['日期']), lPre = basisAt(l, r['日期']);
                    data.set(r, { wPre: wPre, lPre: lPre });
                    // 与 buildRawPointsTable 同式的产生分（同一状态机 ⇒ 数值一致）
                    const raw = (isDrawRecord(r) ? getDrawBaseScore(wPre - lPre) : getBaseScore(wPre - lPre)) * getEventCoefficient(r['类型']) * getFormatMultiplier(r['类型'], r['赛制']);
                    if (isDrawRecord(r)) {
                        add(w, r['类型'], r['日期'], raw * drawNetFactor());
                        add(l, r['类型'], r['日期'], raw * drawNetFactor());
                    } else {
                        add(w, r['类型'], r['日期'], raw);
                        add(l, r['类型'], r['日期'], -raw * LOSER_POINT_MULTIPLIER);
                    }
                } else if (isBonusRecord(r)) {
                    ensure(r['对象']).frozen += parseFloat(r['分数']) || 0;             // 调整记录：不衰减、不参与批次
                }
            }
        }
    } finally { playerTypeBatches = _savedBatches; }
    // 建成后才入缓存：中途抛异常不会留下半张表被后续调用当成完整结果
    _preMatchBasisCache.set(singlesLog, { doubles: doublesLog, initial: _initialKey(), coeff: eventCoefficients, seasons: seasonsData, t: DECAY_HALF_LIFE_DAYS, floor: DECAY_WEIGHT_FLOOR, data });
    return data;
}

// 计算球员近期状态分（最近10场比赛的积分变化总和）
// beforeDate 可选：传入时只统计该日期之前的比赛（YYYY-MM-DD 字符串比较），用于"赛前状态"口径；不传行为不变
function calcFormScore(playerName, beforeDate) {
    if (!scoreLogData || !scoreLogData.length) return 0;
    const playerMatches = scoreLogData
        .filter(r => isMatchRecord(r) && (r['胜者'] === playerName || r['负者'] === playerName) && (!beforeDate || r['日期'] < beforeDate))
        .sort((a, b) => a['日期'].localeCompare(b['日期']));
    if (!playerMatches.length) return 0;
    const recentMatches = playerMatches.slice(-10);
    const firstRecentDate = recentMatches[0]['日期'];

    // 使用赛季感知的起始积分
    const scores = {};
    let seasonStartDate = '';
    if (seasonsData && seasonsData.length > 0) {
        let seasonIdx = -1;
        for (let si = 0; si < seasonsData.length; si++) {
            if (firstRecentDate >= seasonsData[si].startDate && firstRecentDate <= seasonsData[si].endDate) {
                seasonIdx = si; break;
            }
        }
        if (seasonIdx === -1 && firstRecentDate > seasonsData[seasonsData.length - 1].endDate) {
            seasonIdx = seasonsData.length - 1;
        }
        if (seasonIdx >= 0) {
            const inheritedScores = getSeasonStartScores(seasonIdx);
            Object.assign(scores, inheritedScores);
            seasonStartDate = seasonsData[seasonIdx].startDate;
        }
    }
    if (Object.keys(scores).length === 0 && initialScoresData) {
        Object.assign(scores, initialScoresData.initialScores);
    }

    const sortedLog = getSortedScoreLog(scoreLogData);
    for (const m of sortedLog) {
        if (m['日期'] >= firstRecentDate) break;
        // 跳过赛季开始前的记录
        if (seasonStartDate && m['日期'] < seasonStartDate) continue;
        if (isMatchRecord(m)) {
            const w = m['胜者'], l = m['负者'];
            if (!scores[w]) scores[w] = DEFAULT_INITIAL_SCORE;
            if (!scores[l]) scores[l] = DEFAULT_INITIAL_SCORE;
            const wg = calcRawPoints(w, l, m['类型'], scores, m['赛制'], m);
            if (isDrawRecord(m)) {
                const net = wg * drawNetFactor();
                scores[w] = Math.max(SCORE_FLOOR, scores[w] + net);
                scores[l] = Math.max(SCORE_FLOOR, scores[l] + net);
            } else {
                scores[w] = Math.max(SCORE_FLOOR, scores[w] + wg);
                scores[l] = Math.max(SCORE_FLOOR, scores[l] - wg * LOSER_POINT_MULTIPLIER);
            }
        } else if (isBonusRecord(m)) {
            const target = m['对象'];
            const bonus = parseFloat(m['分数']) || 0;
            if (!scores[target]) scores[target] = DEFAULT_INITIAL_SCORE;
            scores[target] = Math.max(SCORE_FLOOR, scores[target] + bonus);
        }
    }
    let totalChange = 0;
    for (const m of recentMatches) {
        const w = m['胜者'], l = m['负者'];
        if (!scores[w]) scores[w] = DEFAULT_INITIAL_SCORE;
        if (!scores[l]) scores[l] = DEFAULT_INITIAL_SCORE;
        const rawPoints = calcRawPoints(w, l, m['类型'], scores, m['赛制'], m);
        if (isDrawRecord(m)) {
            // 平局：本人净变动 = 半胜 − 半负 = +0.1×raw（俱乐部口径），推进状态与净额同步
            const net = rawPoints * drawNetFactor();
            totalChange += net;
            scores[w] = Math.max(SCORE_FLOOR, scores[w] + net);
            scores[l] = Math.max(SCORE_FLOOR, scores[l] + net);
        } else if (w === playerName) {
            totalChange += rawPoints;
            scores[w] = Math.max(SCORE_FLOOR, scores[w] + rawPoints);
            scores[l] = Math.max(SCORE_FLOOR, scores[l] - rawPoints * LOSER_POINT_MULTIPLIER);
        } else {
            totalChange -= rawPoints * LOSER_POINT_MULTIPLIER;
            scores[w] = Math.max(SCORE_FLOOR, scores[w] + rawPoints);
            scores[l] = Math.max(SCORE_FLOOR, scores[l] - rawPoints * LOSER_POINT_MULTIPLIER);
        }
    }
    return totalChange;
}

// 计算预测胜率（基于Elo + 交手 + 状态的三因子模型，无交手时退化为二因子）
function calcPredictedWinRate(rA, rB, aWins, bWins, fA, fB) {
    const pElo = 1 / (1 + Math.pow(10, (rB - rA) / 400));
    const k = 0.02;
    const pForm = 1 / (1 + Math.exp(-k * (fA - fB)));
    if (aWins + bWins === 0) return 0.7 * pElo + 0.3 * pForm;
    const pH2H = (aWins + 2) / (aWins + bWins + 4);
    return 0.6 * pElo + 0.2 * pH2H + 0.2 * pForm;
}

function getActivePlayers(sortedLog, startDate, endDate) { const ap = new Set(); sortedLog.forEach(r => { if (r['日期'] < startDate || r['日期'] > endDate) return; if (isMatchRecord(r)) { ap.add(r['胜者']); ap.add(r['负者']); } else if (isBonusRecord(r)) { ap.add(r['对象']); } }); return ap; }

// 胜率统计三态：win / loss / draw。draw 不进胜率分子，但计入场次（isDrawRecord 口径）。
// （下方「性能优化」节的同名旧实现已被本三态版替换，见 buildPlayerMatchIndex 的 isWin: null 约定）

// ===== 排名表显示口径：players.json 档案活跃状态 =====
// 档案 status === 'active'（在校）的球员始终进入排名表，不再只看"当前赛季有没有比赛记录"；
// 窗口内有比赛记录的球员（含已离校者，用于历史快照回溯）仍然显示。
// 仅在球员档案（playersData）已加载时生效 —— WTT 管线不加载档案，自动回退到纯比赛记录口径。
function isProfileActivePlayer(name) {
    if (typeof playersData === 'undefined' || !playersData || !Array.isArray(playersData.players)) return false;
    const p = (typeof getPlayerByName === 'function') ? getPlayerByName(name) : null;
    if (!p) return false;
    // 档案 visible === false（暂不在前台展示）不进入排名表；有比赛记录者仍按下面的窗口口径显示
    if (p.visible === false) return false;
    return !p.status || p.status === 'active';
}

// 排名行隐藏口径：档案 visible === false 的球员，即使窗口内有他的比赛记录，也不进排名行 / 时间线。
// 否则「隐藏」只挡档案页：他有战绩就会被窗口口径带回来，还会占用其他球员的名次编号。
// 名次编号按公开名单连续（隐藏者整行不出现，不做空位占位）。
// 第二参 dateStr（可选）＝节点日期：档案 joinDate（首次加入积分系统日期）晚于该日的球员同样隐藏——
// 新建档成员不得出现在加入之前的历史快照/赛季初节点里；不传日期时保持旧行为（只按 visible 过滤）。
function isRankingRowHidden(name, dateStr) {
    if (typeof isPlayerHiddenName === 'function' && isPlayerHiddenName(name)) return true;
    return typeof isPlayerNotYetJoined === 'function' && isPlayerNotYetJoined(name, dateStr);
}

// ============ 🔥 性能优化：球员比赛预索引 ============

// ============ 🔥 性能优化：按日期排序日志的记忆化 ============

// 同一数据源（数组引用不变）在一次页面生命周期内会被多处整段排序
// （球员索引、实时排名、赛季链、occurrence map、个人统计……），这里按引用缓存排序副本。
// 数据重载（引用变化）自动失效；名字归一化只改名字字段、不影响日期序，仍可复用。
// 返回的数组是共享副本，调用方只读；需要改动时自行 slice()。
// 多槽（WeakMap 按数组引用）：单打 / 全量 / 双打上下文、以及各列表页自建的排序副本互不挤占。
const _sortedLogCache = new WeakMap();   // 原数组引用 → 排序副本
const _byLogDate = (a, b) => String(a['日期'] || '').localeCompare(String(b['日期'] || ''));
function getSortedScoreLog(scoreLog) {
    if (!scoreLog || typeof scoreLog !== 'object') return [...scoreLog].sort(_byLogDate);
    let sorted = _sortedLogCache.get(scoreLog);
    if (!sorted) { sorted = [...scoreLog].sort(_byLogDate); _sortedLogCache.set(scoreLog, sorted); }
    return sorted;
}

/**
 * 构建球员比赛索引，避免每次快照都对全量数据做 filter
 * 返回 { playerName: [{date, isWin}, ...] }，每个球员的数组按日期排序
 * 同时返回按日期排序的全量日志（避免重复排序）
 */
function buildPlayerMatchIndex(scoreLog) {
    const sortedLog = getSortedScoreLog(scoreLog);
    const playerMatches = {};  // player -> [{date, isWin}, ...]

    for (const r of sortedLog) {
        if (!isMatchRecord(r)) continue;
        const date = r['日期'];
        const w = r['胜者'], l = r['负者'];
        const isDraw = isDrawRecord(r);   // 平局：isWin = null（未分胜负），胜率分子不计

        if (!playerMatches[w]) playerMatches[w] = [];
        playerMatches[w].push({ date, isWin: isDraw ? null : true });

        if (!playerMatches[l]) playerMatches[l] = [];
        playerMatches[l].push({ date, isWin: isDraw ? null : false });
    }

    return { sortedLog, playerMatches };
}

/**
 * 从预建索引中快速获取球员在日期范围内的比赛统计
 * 平局三态：isWin === null 计入总场次、不进胜负分母（胜率 = 胜 / 分出胜负的场次）
 * @returns { totalMatches, wins, winRate }
 */
function getPlayerStatsFromIndex(playerMatches, playerName, startDate, endDate) {
    const matches = playerMatches[playerName];
    if (!matches || !matches.length) return { totalMatches: 0, wins: 0, winRate: '0%' };

    let total = 0, wins = 0, draws = 0;
    for (const m of matches) {
        if (m.date < startDate) continue;
        if (m.date > endDate) break;  // 数组已按日期排序，可以提前退出
        total++;
        if (m.isWin === true) wins++;
        else if (m.isWin === null) draws++;   // 平局：null = 未分胜负
    }
    const decided = total - draws;   // 分出胜负的场次
    return {
        totalMatches: total,
        wins: wins,
        winRate: decided ? Math.round((wins / decided) * 100) + '%' : '0%'
    };
}

/**
 * 排名行稳定比较器：积分（显示值，已四舍五入到 0.1）降序 → 总场次降序 → 姓名（zh 字典序）升序。
 * 消除同分时按对象插入顺序排序带来的跨快照顺序抖动（曾导致积分变化列出现假▲▼）。
 * 注意：行对象需已含 姓名/当前积分/总场次 三个字段（先 map 后 sort）。
 */
function compareRankedRows(a, b) {
    if (b['当前积分'] !== a['当前积分']) return b['当前积分'] - a['当前积分'];
    if ((b['总场次'] || 0) !== (a['总场次'] || 0)) return (b['总场次'] || 0) - (a['总场次'] || 0);
    return String(a['姓名'] || '').localeCompare(String(b['姓名'] || ''), 'zh');
}

// 获取每位球员的首次参赛日期（基于 score log）
// 返回 { playerName: 'YYYY-MM-DD', ... }
function getPlayerFirstAppearanceDate(scoreLog) {
    const firstDate = {};
    for (const r of scoreLog) {
        const date = r['日期'];
        if (isMatchRecord(r)) {
            if (!firstDate[r['胜者']] || date < firstDate[r['胜者']]) firstDate[r['胜者']] = date;
            if (!firstDate[r['负者']] || date < firstDate[r['负者']]) firstDate[r['负者']] = date;
        } else if (isBonusRecord(r)) {
            if (!firstDate[r['对象']] || date < firstDate[r['对象']]) firstDate[r['对象']] = date;
        }
    }
    return firstDate;
}

// 首次参赛日期缓存（按日志数组引用分槽：俱乐部全量 / 单打 / WTT 各一份，切换数据上下文不再串用）
let _firstAppearanceCache = new WeakMap();   // 日志数组 → { playerName: 'YYYY-MM-DD' }
function _firstAppearanceFor(log) {
    if (!log || typeof log !== 'object') return getPlayerFirstAppearanceDate(log || []);
    let m = _firstAppearanceCache.get(log);
    if (!m) { m = getPlayerFirstAppearanceDate(log); _firstAppearanceCache.set(log, m); }
    return m;
}
function getClubFirstAppearanceDate() { return _firstAppearanceFor(scoreLogData); }

// WTT 数据的首次参赛日期缓存
function getWttFirstAppearanceDate() {
    return _firstAppearanceFor((typeof wttScoreLogData !== 'undefined' && wttScoreLogData) ? wttScoreLogData : []);
}

// 清除首次参赛日期缓存（数据重新加载时调用）
function clearFirstAppearanceCache() {
    _firstAppearanceCache = new WeakMap();
}

/**
 * 🔥 性能优化版：使用预建索引计算排名时间线
 * 原来 O(S×D×P×L) → 现在 O(S×D×(L+P))
 */
function calculateAllRankingsWithSeasons(scoreLog, initialScores, seasons) {
    const { sortedLog, playerMatches } = buildPlayerMatchIndex(scoreLog);
    if (SCORE_TIME_DECAY_ENABLED !== false) playerTypeBatches = getPlayerTypeBatches(scoreLog);
    const allRankings = [];
    let seasonStartScores = { ...initialScores };
    let currentScores = { ...initialScores };
    let endScores = null;   // 上一赛季的期末积分：衰减模式下季末已算过，下一季继承时直接复用（不再整季重放一遍）

    seasons.forEach((season, seasonIndex) => {
        // 赛季继承逻辑
        if (seasonIndex > 0) {
            currentScores = computeInheritedScores(sortedLog, seasonStartScores, seasons[seasonIndex - 1], initialScores, endScores);
            seasonStartScores = { ...currentScores };
            _cacheSeasonStartScores(seasonIndex, currentScores, scoreLog, initialScores, seasons);
        }
        endScores = null;

        // 赛季初排名
        allRankings.push(buildSeasonInitialNode(currentScores, season));

        // 每个快照日期
        season.snapshotDates.forEach(sd => {
            if (sd <= season.startDate) return;

            const sp = replaySeasonWindowToSnapshot(sortedLog, currentScores, season, sd, playerMatches);
            allRankings.push({
                time: sd,
                label: formatSnapshotLabel(sd),
                season: season.label,
                isInitial: false,
                data: sp
            });
        });

        // 赛季末积分（仅衰减模式保留；结果供下一轮 computeInheritedScores 复用。
        // WTT 非衰减模式下是纯死功，跳过——继承时按需计算）
        if (SCORE_TIME_DECAY_ENABLED !== false) {
            endScores = calculateEndScores(sortedLog, currentScores, season.startDate, season.endDate);
        }
    });
    return allRankings;
}

/**
 * 🔥 异步分块计算版本 — 不仅赛季间 yield，赛季内每 N 个快照也 yield
 * @param {function} onProgress - 进度回调 (current, total, message)
 * @param {number} chunkSize - 每个 chunk 处理多少个快照后 yield（默认 3）
 */
async function calculateAllRankingsWithSeasonsAsync(scoreLog, initialScores, seasons, onProgress, chunkSize) {
    chunkSize = chunkSize || 3;
    const { sortedLog, playerMatches } = buildPlayerMatchIndex(scoreLog);
    if (SCORE_TIME_DECAY_ENABLED !== false) playerTypeBatches = getPlayerTypeBatches(scoreLog);
    const allRankings = [];
    let seasonStartScores = { ...initialScores };
    let currentScores = { ...initialScores };
    let endScores = null;   // 上一赛季的期末积分（同同步版：季末算过就留给下一季继承复用）

    // 计算总快照数用于进度
    let totalSnapshots = seasons.length;  // 赛季初节点
    seasons.forEach(s => totalSnapshots += s.snapshotDates.filter(d => d > s.startDate).length);
    let processedSnapshots = 0;

    for (let seasonIndex = 0; seasonIndex < seasons.length; seasonIndex++) {
        const season = seasons[seasonIndex];

        // 赛季继承逻辑
        if (seasonIndex > 0) {
            currentScores = computeInheritedScores(sortedLog, seasonStartScores, seasons[seasonIndex - 1], initialScores, endScores);
            seasonStartScores = { ...currentScores };
            _cacheSeasonStartScores(seasonIndex, currentScores, scoreLog, initialScores, seasons);
        }
        endScores = null;

        // 赛季初排名
        allRankings.push(buildSeasonInitialNode(currentScores, season));
        processedSnapshots++;
        if (onProgress) onProgress(processedSnapshots, totalSnapshots, season.label);

        // 每个快照日期（分块处理）
        const validSnapshots = season.snapshotDates.filter(d => d > season.startDate);
        if (SCORE_TIME_DECAY_ENABLED === false && validSnapshots.length) {
            // 🔥 WTT 非衰减快路径：快照结果是前缀一致的（每个快照 = 赛季起始分 + 按日期重放至快照日），
            //    因此按日期单次增量重放即可得到与逐快照全量重放完全相同的结果。
            //    复杂度 O(快照数 × 记录数) → O(记录数 + 快照数 × 球员数)。
            processedSnapshots += await replaySnapshotsIncrementalAsync(
                sortedLog, playerMatches, currentScores, season, validSnapshots,
                allRankings, onProgress, processedSnapshots, totalSnapshots);
        } else {
            for (let i = 0; i < validSnapshots.length; i++) {
                const sd = validSnapshots[i];

                const sp = replaySeasonWindowToSnapshot(sortedLog, currentScores, season, sd, playerMatches);
                allRankings.push({
                    time: sd,
                    label: formatSnapshotLabel(sd),
                    season: season.label,
                    isInitial: false,
                    data: sp
                });
                processedSnapshots++;
                if (onProgress) onProgress(processedSnapshots, totalSnapshots, season.label);

                // 🔥 每个快照后都 yield 到浏览器，保持 UI 响应
                if (i < validSnapshots.length - 1) {
                    await new Promise(r => setTimeout(r, 0));
                }
            }
        }

        // 🔥 赛季末计算前先 yield，避免长时间冻结
        await new Promise(r => setTimeout(r, 0));
        // 赛季末积分（仅衰减模式：结果供下一季继承复用；WTT 非衰减模式下是纯死功，跳过）
        if (SCORE_TIME_DECAY_ENABLED !== false) {
            endScores = calculateEndScores(sortedLog, currentScores, season.startDate, season.endDate);
        }

        // 🔥 赛季间 yield
        if (seasonIndex < seasons.length - 1) {
            await new Promise(r => setTimeout(r, 0));
        }
    }

    return allRankings;
}

/**
 * 🔥 WTT 非衰减快路径：按日期单次增量重放生成整个赛季的快照排名。
 * 语义与逐快照全量重放完全一致（快照窗口 [赛季开始日, 快照日] 含当日记录），
 * 仅在 SCORE_TIME_DECAY_ENABLED === false 时使用。
 * @returns 实际生成的快照数
 */
async function replaySnapshotsIncrementalAsync(sortedLog, playerMatches, startScores, season, validSnapshots, allRankings, onProgress, processedBase, totalSnapshots) {
    // 快照按日期升序处理（与逐快照重放的积分结果一致）
    const snaps = [...validSnapshots].sort();
    const lastSd = snaps[snaps.length - 1];
    const sc = { ...startScores };   // 增量累积到当前快照日的积分（startScores 保持赛季初值，不改动）
    const active = new Set();        // 增量维护的参赛球员集（对应 getActivePlayers(…, sd)）
    let processed = processedBase;
    let snapIdx = 0;

    const captureSnapshot = async (sd) => {
        const sp = buildRankedSnapshotRows(sc, n => active.has(n) || isProfileActivePlayer(n), playerMatches, season.startDate, sd);
        allRankings.push({
            time: sd,
            label: formatSnapshotLabel(sd),
            season: season.label,
            isInitial: false,
            data: sp
        });
        processed++;
        if (onProgress) onProgress(processed, totalSnapshots, season.label);
        // 快照计算本身已很快，无需每快照 yield（浏览器 setTimeout 会被钳到 ~4ms，
        // 数百个快照逐个 yield 会白白增加秒级等待）；每 10 个快照让出一次主线程即可
        if (processed % 10 === 0) await new Promise(r => setTimeout(r, 0));
    };

    for (let i = 0; i < sortedLog.length; i++) {
        const r = sortedLog[i];
        if (r['日期'] < season.startDate) continue;
        if (r['日期'] > lastSd) break;   // 最后一个快照之后的记录不影响任何快照（赛季末另算）
        // 先捕获早于本条记录日期的快照；等于本条日期的快照待本条处理后捕获（窗口含当日）
        while (snapIdx < snaps.length && snaps[snapIdx] < r['日期']) {
            await captureSnapshot(snaps[snapIdx++]);
        }
        if (isMatchRecord(r)) {
            const w = r['胜者'], l = r['负者'];
            if (!sc[w]) sc[w] = DEFAULT_INITIAL_SCORE;
            if (!sc[l]) sc[l] = DEFAULT_INITIAL_SCORE;
            const { wGain, lLoss } = calcMatchPointsDual(w, l, r['类型'], r['日期'], r['日期'], sc, r['赛制'], r);
            // 平局：wGain/lLoss 为带符号净额（lLoss ≤ 0），统一式 w + wGain / l − lLoss 对两种记录都成立
            sc[w] = Math.max(SCORE_FLOOR, sc[w] + wGain);
            sc[l] = Math.max(SCORE_FLOOR, sc[l] - lLoss);
            active.add(w); active.add(l);
        } else if (isBonusRecord(r)) {
            const t = r['对象'];
            const b = parseFloat(r['分数']) || 0;
            if (!sc[t]) sc[t] = DEFAULT_INITIAL_SCORE;
            sc[t] = Math.max(SCORE_FLOOR, sc[t] + b);
            active.add(t);
        }
        // 定期 yield，保持 UI 响应
        if (i % 5000 === 4999) await new Promise(rs => setTimeout(rs, 0));
    }
    while (snapIdx < snaps.length) {
        await captureSnapshot(snaps[snapIdx++]);
    }
    return processed - processedBase;
}

function calculateEndScores(sl, ss, sst, sen) {
    // 批次索引：整份日志建一次并缓存。"每赛季清零"由快照日 = sen 的截断保证——赛季 [sst, sen] 内的记录，
    // 下一批若晚于 sen 则仍按 sen 衰减，与原先"按赛季窗口重建索引"逐位等价（见 _freezeWeightIn）。
    // （WTT 非衰减模式：getFreezeWeight 恒返回 1，批次索引不被消费，跳过）
    if (SCORE_TIME_DECAY_ENABLED !== false) playerTypeBatches = getPlayerTypeBatches(sl);
    const sc = { ...ss };
    sl.forEach(r => {
        if (r['日期'] < sst || r['日期'] > sen) return;
        if (isMatchRecord(r)) {
            const w = r['胜者'], l = r['负者'];
            if (!sc[w]) sc[w] = DEFAULT_INITIAL_SCORE;
            if (!sc[l]) sc[l] = DEFAULT_INITIAL_SCORE;
            // 传 record → 产生分按「比赛当日口径」定档（读 buildRawPointsTable），
            // 与快照排名 replaySeasonWindowToSnapshot / 实时排名 / getScoreMapAsOf 同口径；
            // 不传会退化为「快照口径」（分档随重放中的动态分差变化），曾造成赛季末积分
            // 与同日快照积分相差 0.1~1.1 的口径分裂（2026-11-03 平局改动时统一）。
            const { wGain, lLoss } = calcMatchPointsDual(w, l, r['类型'], r['日期'], SCORE_TIME_DECAY_ENABLED ? sen : r['日期'], sc, r['赛制'], r);
            sc[w] = Math.max(SCORE_FLOOR, sc[w] + wGain);
            sc[l] = Math.max(SCORE_FLOOR, sc[l] - lLoss);
        } else if (isBonusRecord(r)) {
            const t = r['对象'];
            const b = parseFloat(r['分数']) || 0;
            if (!sc[t]) sc[t] = DEFAULT_INITIAL_SCORE;
            sc[t] = Math.max(SCORE_FLOOR, sc[t] + b);
        }
    });
    return sc;
}
// ============ 同步/异步两套管线共用的计算段（提取自原先逐行克隆的重复块） ============

// 赛季继承：50% 继承规则（赛季初积分 + (赛季末 - 赛季初) * 0.5），并补齐 initialScores 中未参赛球员
// prevEndScores 可选：上一赛季的期末积分（时间线季末已算过时传入，省掉一次整季重放）
function computeInheritedScores(sortedLog, seasonStartScores, prevSeason, initialScores, prevEndScores) {
    const pes = prevEndScores || calculateEndScores(sortedLog, seasonStartScores, prevSeason.startDate, prevSeason.endDate);
    const is2 = {};
    // 🔧 遍历所有在上一赛季有过比赛的球员（而不仅是 seasonStartScores），
    // 确保 flat1300 模式下新球员也能被正确继承
    const allPrevPlayers = new Set([...Object.keys(seasonStartScores), ...Object.keys(pes)]);
    for (const n of allPrevPlayers) {
        const ss = seasonStartScores[n] || DEFAULT_INITIAL_SCORE;
        const es = pes[n] || ss;
        is2[n] = ss + (es - ss) * 0.5;
    }
    for (const n in initialScores) {
        if (!is2[n]) is2[n] = initialScores[n];
    }
    return is2;
}

// 赛季初排名节点（时间线首个节点：人人按当前积分排序，无场次数据）
function buildSeasonInitialNode(currentScores, season) {
    const id = Object.entries(currentScores)
        // 档案 visible:false（暂不在前台展示）的球员不进赛季初节点：该节点是纯档案清单（总场次 0），
        // 隐藏档案没有战绩可依据；有战绩的隐藏球员仍会出现在真正的快照节点（active.has(n) 口径）。
        // joinDate 晚于赛季开始日的球员同样不进：赛季初节点是「该赛季开始时在场」的名单。
        .filter(([n]) => !isRankingRowHidden(n, season.startDate))
        .map(([n, pt]) => ({
            '姓名': n,
            '当前积分': Math.round(pt * 10) / 10,
            '总场次': 0,
            '胜率': '0%'
        }))
        .sort(compareRankedRows);
    return {
        time: season.startDate,
        label: i18n[currentLang].season_initial_label.replace('{season}', season.label),
        season: season.label,
        isInitial: true,
        data: id
    };
}

// 由积分表生成排序后的排名行（比较器统一走 compareRankedRows；统计取自预建索引）
// sd（快照日）同时用作 joinDate 过滤：加入日之前的历史快照行不出现该球员
function buildRankedSnapshotRows(scoreMap, isActiveName, playerMatches, startDate, sd) {
    return Object.entries(scoreMap)
        .filter(([n]) => isActiveName(n) && !isRankingRowHidden(n, sd))
        .map(([n, pt]) => {
            const stats = getPlayerStatsFromIndex(playerMatches, n, startDate, sd);
            return {
                '姓名': n,
                '当前积分': Math.round(pt * 10) / 10,
                '总场次': stats.totalMatches,
                '胜率': stats.winRate
            };
        })
        .sort(compareRankedRows);
}

// 把 [赛季开始日, 快照日 sd] 窗口重放到积分表并生成排名行
// （批次索引用整份日志的缓存索引："每赛季清零 + 时间截断定格"由 _freezeWeightIn 按快照日截断实现，
//   与原先逐快照 filter + 重建索引逐位等价；WTT 非衰减模式下 getFreezeWeight/getFormatMultiplier 恒返回 1）
function replaySeasonWindowToSnapshot(sortedLog, startScores, season, sd, playerMatches) {
    const sc = { ...startScores };
    if (SCORE_TIME_DECAY_ENABLED !== false) playerTypeBatches = getPlayerTypeBatches(sortedLog);
    const sap = new Set();   // 窗口内出现过的球员（= getActivePlayers(sortedLog, season.startDate, sd)），回放时顺带收集
    sortedLog.forEach(r => {
        if (r['日期'] < season.startDate || r['日期'] > sd) return;
        if (isMatchRecord(r)) {
            const w = r['胜者'], l = r['负者'];
            if (!sc[w]) sc[w] = DEFAULT_INITIAL_SCORE;
            if (!sc[l]) sc[l] = DEFAULT_INITIAL_SCORE;
            const { wGain, lLoss } = calcMatchPointsDual(w, l, r['类型'], r['日期'], SCORE_TIME_DECAY_ENABLED ? sd : r['日期'], sc, r['赛制'], r);
            sc[w] = Math.max(SCORE_FLOOR, sc[w] + wGain);
            sc[l] = Math.max(SCORE_FLOOR, sc[l] - lLoss);
            sap.add(w); sap.add(l);
        } else if (isBonusRecord(r)) {
            const t = r['对象'];
            const b = parseFloat(r['分数']) || 0;
            if (!sc[t]) sc[t] = DEFAULT_INITIAL_SCORE;
            sc[t] = Math.max(SCORE_FLOOR, sc[t] + b);
            sap.add(t);
        }
    });
    return buildRankedSnapshotRows(sc, n => sap.has(n) || isProfileActivePlayer(n), playerMatches, season.startDate, sd);
}

// 日期 → 赛季下标（含越界回退：早于首季归首季、晚于末季归末季）。各回放入口共用同一归属规则。
function seasonIndexForDate(dateStr) {
    let si = seasonsData.findIndex(s => dateStr >= s.startDate && dateStr <= s.endDate);
    if (si < 0) si = dateStr > seasonsData[seasonsData.length - 1].endDate ? seasonsData.length - 1 : 0;
    return si;
}

// 时点分数表：把 [赛季开始日, dateStr] 窗口重放到积分表并返回（不生成排名行）。
// 供双打组合初始分使用：在单打上下文中调用（读全局 scoreLogData / seasonsData / initialScoresData）。
// 会改写 playerTypeBatches（换成该日志的缓存索引）——调用方无需恢复。
function getScoreMapAsOf(dateStr) {
    if (!seasonsData || !seasonsData.length) return {};
    return replayWindowAsOf(dateStr);
}
// getScoreMapAsOf 的回放本体。onRecord 可选：每条窗口内记录结算前回调
// onRecord(record, 结算前积分表, 比赛的 calcMatchPointsDual 结果或 null, 加分记录的分数)。
function replayWindowAsOf(dateStr, onRecord) {
    const si = seasonIndexForDate(dateStr);
    const season = seasonsData[si];
    const sc = { ...getSeasonStartScores(si) };
    const sortedLog = getSortedScoreLog(scoreLogData);
    if (SCORE_TIME_DECAY_ENABLED !== false) playerTypeBatches = getPlayerTypeBatches(scoreLogData);
    sortedLog.forEach(r => {
        if (r['日期'] < season.startDate || r['日期'] > dateStr) return;
        if (isMatchRecord(r)) {
            const w = r['胜者'], l = r['负者'];
            if (!sc[w]) sc[w] = DEFAULT_INITIAL_SCORE;
            if (!sc[l]) sc[l] = DEFAULT_INITIAL_SCORE;
            const dual = calcMatchPointsDual(w, l, r['类型'], r['日期'], SCORE_TIME_DECAY_ENABLED ? dateStr : r['日期'], sc, r['赛制'], r);
            if (onRecord) onRecord(r, sc, dual, null);
            sc[w] = Math.max(SCORE_FLOOR, sc[w] + dual.wGain);
            sc[l] = Math.max(SCORE_FLOOR, sc[l] - dual.lLoss);
        } else if (isBonusRecord(r)) {
            const t = r['对象'], b = parseFloat(r['分数']) || 0;
            if (!sc[t]) sc[t] = DEFAULT_INITIAL_SCORE;
            if (onRecord) onRecord(r, sc, null, b);
            sc[t] = Math.max(SCORE_FLOOR, sc[t] + b);
        }
    });
    return sc;
}

// ===== 按球员回放（只读） =====
// 产生分查表（比赛当日口径）之后，单打积分只取决于球员自己的记录：产生分不再依赖回放中的跑动分差。
// 所以只回放本人的记录 + 逐步地板钳制，结果就与整表回放（replaySeasonWindowToSnapshot / getScoreMapAsOf）
// 逐位相等，代价从 O(记录数) 降到 O(本人记录数)。遇到不在产生分表里的记录（赛季外等）自动退回整表回放。
// 不改写全局 playerTypeBatches。
const _playerRecordsCache = new WeakMap();   // 排序日志 → { 球员名: [本人的单打比赛 / 加分记录，按日志顺序] }
function getPlayerRecords(sortedLog) {
    let idx = _playerRecordsCache.get(sortedLog);
    if (idx) return idx;
    idx = Object.create(null);
    const push = (name, r) => { (idx[name] || (idx[name] = [])).push(r); };
    for (const r of sortedLog) {
        if (isMatchRecord(r)) {
            if (isDoublesRecord(r)) continue;      // 组合串不是单打球员（双打走独立口径）
            push(r['胜者'], r); push(r['负者'], r);
        } else if (isBonusRecord(r)) {
            push(r['对象'], r);
        }
    }
    _playerRecordsCache.set(sortedLog, idx);
    return idx;
}
// 有「赛季之外」比赛记录的球员（这些记录不在产生分表里）：他们的积分只能整表回放。
// 产生分表固定 ⇒ 这是每名球员的常量，按日志缓存，正常数据（全部记录都在赛季内）下集合为空。
const _fullReplayPlayersCache = new WeakMap();   // 排序日志 → { table, set: Set<球员名> }
function _fullReplayPlayers(sortedLog, table) {
    let slot = _fullReplayPlayersCache.get(sortedLog);
    if (!slot || slot.table !== table) {
        const set = new Set();
        const idx = getPlayerRecords(sortedLog);
        for (const name in idx) {
            if (idx[name].some(r => isMatchRecord(r) && !table.get(r))) set.add(name);
        }
        slot = { table: table, set: set };
        _fullReplayPlayersCache.set(sortedLog, slot);
    }
    return slot.set;
}
/**
 * 某名球员在 dateStr 当天收盘（含当日全部记录）的积分，口径同引擎快照回放（逐位相等）。
 * 在当前数据上下文（scoreLogData / seasonsData）内计算；WTT 非衰减模式退回整表回放。
 * onDelta 可选：对窗口内本人每条记录回调 onDelta(record, 净变动, 类型键)——净变动 = 回放中实际落账的
 * 变动（带符号，已含地板钳制），加分记录的类型键为 '__bonus'（逐日曲线的"按类型分解"用）。
 * @returns 球员既无记录又不在该季起始分表里时为 undefined
 */
function getPlayerScoreAsOf(playerName, dateStr, onDelta) {
    if (!playerName || !dateStr || !seasonsData || !seasonsData.length) return undefined;
    if (SCORE_TIME_DECAY_ENABLED === false) return getScoreMapAsOf(dateStr)[playerName];   // 非衰减模式产生分依赖双方跑动分差
    const sortedLog = getSortedScoreLog(scoreLogData);
    const si = seasonIndexForDate(dateStr);
    const season = seasonsData[si];
    const start = getSeasonStartScores(si);
    const has = Object.prototype.hasOwnProperty.call(start, playerName) && typeof start[playerName] === 'number';
    const own = getPlayerRecords(sortedLog)[playerName];
    if (!own) return has ? start[playerName] : undefined;
    const table = buildRawPointsTable();
    // 本人含赛季外记录：产生分依赖双方跑动分差，只能整表回放（必须先判定，否则前面的记录会被重复计入）
    if (_fullReplayPlayers(sortedLog, table).has(playerName)) return replayWindowTracking(playerName, dateStr, onDelta);
    let v = has ? start[playerName] : DEFAULT_INITIAL_SCORE;
    const batches = getPlayerTypeBatches(sortedLog);
    for (const r of own) {
        const d = r['日期'];
        if (d > dateStr) break;                 // 本人记录按日志（日期升序）排列
        if (d < season.startDate) continue;     // 赛季开始前的记录不进本季
        if (isMatchRecord(r)) {
            const mine = (r['胜者'] === playerName);
            const { wGain, lLoss } = calcMatchPointsDualIn(batches, r['胜者'], r['负者'], r['类型'], d, dateStr, start, r['赛制'], r);
            const delta = mine ? wGain : -lLoss;
            const nv = Math.max(SCORE_FLOOR, v + delta);
            if (onDelta) onDelta(r, nv - v, r['类型']);   // 实际落账的净变动（触底钳制时与名义变动不同）
            v = nv;
        } else {
            const b = parseFloat(r['分数']) || 0;
            const nv = Math.max(SCORE_FLOOR, v + b);
            if (onDelta) onDelta(r, nv - v, '__bonus');
            v = nv;
        }
    }
    return v;
}
// getPlayerScoreAsOf 的整表回放形态：同 replayWindowAsOf，另把本人每条记录的实际落账净变动回调出去
function replayWindowTracking(playerName, dateStr, onDelta) {
    const sc = replayWindowAsOf(dateStr, onDelta ? (r, pre, dual, bonus) => {
        const isMatch = (dual !== null);
        const target = isMatch ? (r['胜者'] === playerName ? playerName : r['负者']) : r['对象'];
        if (target !== playerName) return;
        const before = pre[playerName];
        const d = isMatch ? ((r['胜者'] === playerName) ? dual.wGain : -dual.lLoss) : bonus;
        onDelta(r, Math.max(SCORE_FLOOR, before + d) - before, isMatch ? r['类型'] : '__bonus');
    } : null);
    return sc[playerName];
}

// ===== 「实时口径」台账回放 =====
// 快照日统一取 asOfDate（缺省今天）：每条记录的变动 = 产生分 × 按赛季窗口批次索引算出的定格/衰减权重
// （赛季内的"下一批"才算定格点，跨赛季的不算）。逐赛季重放（赛季起始分 → 该季窗口内的全部单打记录），
// 对每条单打比赛记录回调 onRecord(record, scores, dual, raw)、对加分记录回调 onRecord(record, scores, null, 分数)：
// scores 是该条记录结算前的积分表，dual = calcMatchPointsDual 结果（{wGain, lLoss}）。
// 球员页战绩表（player-page.js）与 对比页交锋表（data-viz.js）共用，保证两处同口径。
// 不改写调用方的 playerTypeBatches（try/finally 恢复）。
function replayRealtimeLedgerRecords(asOfDate, onRecord) {
    if (!seasonsData || !seasonsData.length) return;
    const asOf = asOfDate || getTodayStr();
    const sortedLog = getSortedScoreLog(scoreLogData);
    const prevBatches = playerTypeBatches;
    try {
        for (let si = 0; si < seasonsData.length; si++) {
            const season = seasonsData[si];
            // getSeasonStartScores 冷启动会走继承链并改写 playerTypeBatches，所以批次索引必须在它之后建
            const scores = Object.assign({}, getSeasonStartScores(si));
            const windowLog = [];
            for (const r of sortedLog) {
                if (r['日期'] < season.startDate) continue;
                if (r['日期'] > season.endDate) break;
                windowLog.push(r);
            }
            playerTypeBatches = buildPlayerTypeBatches(windowLog);
            for (const r of windowLog) {
                if (isMatchRecord(r)) {
                    if (isDoublesRecord(r)) continue;      // 双打走独立口径（组合为实体），不进单打台账
                    const w = r['胜者'], l = r['负者'];
                    if (!scores[w]) scores[w] = DEFAULT_INITIAL_SCORE;
                    if (!scores[l]) scores[l] = DEFAULT_INITIAL_SCORE;
                    const dual = calcMatchPointsDual(w, l, r['类型'], r['日期'], asOf, scores, r['赛制'], r);
                    const raw = calcRawPoints(w, l, r['类型'], scores, r['赛制'], r);
                    onRecord(r, scores, dual, raw);
                    scores[w] = Math.max(SCORE_FLOOR, scores[w] + dual.wGain);
                    scores[l] = Math.max(SCORE_FLOOR, scores[l] - dual.lLoss);
                } else if (isBonusRecord(r)) {
                    const t = r['对象'], b = parseFloat(r['分数']) || 0;
                    if (!scores[t]) scores[t] = DEFAULT_INITIAL_SCORE;
                    onRecord(r, scores, null, b);
                    scores[t] = Math.max(SCORE_FLOOR, scores[t] + b);
                }
            }
        }
    } finally { playerTypeBatches = prevBatches; }
}

// 无衰减全额积分表（六维战力雷达⑤定格保值率用）：同一批比赛按时间权重 = 1.0 重放。
// 产生分走 calcRawPoints（比赛当日口径、含赛制系数——时间权重本就不参与 raw），
// 胜者 +raw、负者 −raw×LOSER_POINT_MULTIPLIER、逐步钳制 SCORE_FLOOR（与引擎每步地板一致）；
// 跨赛季 50% 继承在本函数内按同一口径自算（不复用 _seasonStartCache——那是衰减口径缓存）。
// 必须在单打 withScoreContext 内调用（读全局 scoreLogData / initialScoresData / seasonsData）。
function computeNoDecayScoreMapAsOf(asOfDate) {
    if (!scoreLogData || !scoreLogData.length || !seasonsData || !seasonsData.length) return {};
    const si = seasonIndexForDate(asOfDate);
    const sorted = getSortedScoreLog(scoreLogData);
    const init = (initialScoresData && initialScoresData.initialScores) || {};
    let sc = { ...init };
    for (let i = 0; i <= si; i++) {
        const season = seasonsData[i];
        const end = (i === si && asOfDate < season.endDate) ? asOfDate : season.endDate;
        const es = { ...sc };
        for (const r of sorted) {
            if (r['日期'] < season.startDate || r['日期'] > end) continue;
            if (isMatchRecord(r)) {
                const w = r['胜者'], l = r['负者'];
                if (!es[w]) es[w] = DEFAULT_INITIAL_SCORE;
                if (!es[l]) es[l] = DEFAULT_INITIAL_SCORE;
                const raw = calcRawPoints(w, l, r['类型'], es, r['赛制'], r);
                if (isDrawRecord(r)) {
                    const net = raw * drawNetFactor();
                    es[w] = Math.max(SCORE_FLOOR, es[w] + net);
                    es[l] = Math.max(SCORE_FLOOR, es[l] + net);
                } else {
                    es[w] = Math.max(SCORE_FLOOR, es[w] + raw);
                    es[l] = Math.max(SCORE_FLOOR, es[l] - raw * LOSER_POINT_MULTIPLIER);
                }
            } else if (isBonusRecord(r)) {
                const t = r['对象'], b = parseFloat(r['分数']) || 0;
                if (!es[t]) es[t] = DEFAULT_INITIAL_SCORE;
                es[t] = Math.max(SCORE_FLOOR, es[t] + b);
            }
        }
        if (i === si) return es;
        // 50% 继承（与 computeInheritedScores 同式），并补齐 initialScores 中未参赛球员
        const next = {};
        for (const n of new Set([...Object.keys(sc), ...Object.keys(es)])) {
            const ss = sc[n] || DEFAULT_INITIAL_SCORE;
            const e2 = es[n] || ss;
            next[n] = ss + (e2 - ss) * 0.5;
        }
        for (const n in init) if (!next[n]) next[n] = init[n];
        sc = next;
    }
    return sc;
}

// ===== 双打组合初始分 =====
// 分差加成率：初始分 = 两人平均 + 0.25 × 两人分差（首赛日时点）。
// 等价于 50% 权重取两人平均 + 50% 权重取较强一方（混合权重 γ = 2×0.25 = 0.5：
// γ=0 纯平均、γ=1 完全由强者决定）。
const DOUBLES_GAP_BONUS = 0.25;

/**
 * 双打组合初始分表（key: 规范组合串 → value: 首场比赛日（含当日）两人单打分数的平均，
 * 再加分差加成 0.25×两人分差 —— 组合里有一名强手时，起点向该强手的水平靠拢）。
 * 必须在单打数据上下文中调用（getScoreMapAsOf 依赖全局 scoreLogData/initialScoresData）；
 * 组合此后跨赛季的分数由引擎 50% 继承链自然携带（initialScores 兜底注入保证未 formed 赛季也有起点）。
 */
function buildDoublesInitialScores(doublesLog) {
    if (!Array.isArray(doublesLog) || !doublesLog.length || !seasonsData || !seasonsData.length) return {};
    const firstDate = {};
    for (const r of doublesLog) {
        if (!isMatchRecord(r)) continue;
        for (const side of ['胜者', '负者']) {
            const pair = r[side];
            if (!pair) continue;
            if (firstDate[pair] === undefined || r['日期'] < firstDate[pair]) firstDate[pair] = r['日期'];
        }
    }
    const singlesInitial = (initialScoresData && initialScoresData.initialScores) || {};
    const dateCache = {};
    const out = {};
    for (const pair in firstDate) {
        const members = splitPairNames(pair);
        if (!members) continue;
        const d0 = firstDate[pair];
        if (!dateCache[d0]) dateCache[d0] = getScoreMapAsOf(d0);
        const sc = dateCache[d0];
        const vals = members.map(n =>
            (typeof sc[n] === 'number') ? sc[n] :
            (typeof singlesInitial[n] === 'number') ? singlesInitial[n] : DEFAULT_INITIAL_SCORE);
        const avg = (vals[0] + vals[1]) / 2;
        out[pair] = avg + DOUBLES_GAP_BONUS * Math.abs(vals[0] - vals[1]);
    }
    return out;
}

function formatSnapshotLabel(ds) { const d = new Date(ds + 'T00:00:00'); return `${d.getFullYear()}年${d.getMonth()+1}月${d.getDate()}日`; }
// 今日日期（YYYY-MM-DD）：重放类计算把衰减基准统一到"现在"，与实时排名口径一致
function getTodayStr() { const n = new Date(); return n.getFullYear() + '-' + String(n.getMonth()+1).padStart(2, '0') + '-' + String(n.getDate()).padStart(2, '0'); }

// 获取快照日期所在的赛季
function getSeasonForDate(snapshotDate) {
    if (!seasonsData) return null;
    for (const season of seasonsData) {
        if (snapshotDate >= season.startDate && snapshotDate <= season.endDate) return season;
    }
    if (seasonsData.length === 0) return null;
    // 赛季开始之前 → 归入第一个赛季；赛季结束后 → 延伸最后一个赛季
    return snapshotDate < seasonsData[0].startDate ? seasonsData[0] : seasonsData[seasonsData.length-1];
}

// 获取某赛季的初始积分（考虑继承）
// 结果按 seasonIndex 缓存（每次切换数据源时自动失效，见下方 key 设计）
// 结果按 seasonIndex 缓存。缓存按日志数组引用分槽（单打 / 全量 / 双打 / WTT 上下文各一份，
// 切换上下文不再互相挤占重算），槽内记录 起始分 / 赛季表 / 半衰期 / 下限，任一变化即视为失效。
const _seasonStartCache = new WeakMap();   // 日志数组 → { initial, seasons, t, floor, map: Map<seasonIndex, scores> }
function _seasonStartSlot(log) {
    let slot = _seasonStartCache.get(log);
    if (!slot || slot.initial !== _initialKey() || slot.seasons !== seasonsData || slot.t !== DECAY_HALF_LIFE_DAYS || slot.floor !== DECAY_WEIGHT_FLOOR) {
        slot = { initial: _initialKey(), seasons: seasonsData, t: DECAY_HALF_LIFE_DAYS, floor: DECAY_WEIGHT_FLOOR, map: new Map() };
        _seasonStartCache.set(log, slot);
    }
    return slot;
}

// 时间线算得的赛季起始分回填 getSeasonStartScores 缓存（仅当数据源与全局一致，
// 供实时排名等后续计算热缓存复用；参数口径不一致时静默跳过，走冷启动链）
function _cacheSeasonStartScores(seasonIndex, scores, scoreLog, initialScores, seasons) {
    if (seasonIndex <= 0) return;
    if (scoreLog !== scoreLogData || seasons !== seasonsData || !initialScoresData) return;
    const eff = initialScoresData.initialScores;
    const sameInitial = (initialScores === eff) ||
        ((!initialScores || Object.keys(initialScores).length === 0) && (!eff || Object.keys(eff).length === 0));
    if (!sameInitial) return;
    const store = _seasonStartSlot(scoreLogData).map;
    if (!store.has(seasonIndex)) store.set(seasonIndex, { ...scores });
}

function getSeasonStartScores(seasonIndex) {
    if (!initialScoresData || !seasonsData) return {};
    if (seasonIndex <= 0) return { ...initialScoresData.initialScores };
    // ★ 建表期间（_rawTableBuilding）查表被禁用，继承链只能回退「快照口径」定档，算出的起始分
    //   与查完整表的结果并不相等（曾造成实时节点与同日快照相差 0.5，2026-12-27）。
    //   这批值只供建表自己定分差档位用，存进临时表、建表结束即丢弃 —— 不能落进 _seasonStartCache：
    //   否则抢占时间线回填（_cacheSeasonStartScores 只在空位上写）的位置，实时排名等后续调用
    //   就一直拿另一套起始分。WTT 非衰减模式下两条链数值相同，不受影响。
    let store;
    if (_rawTableBuilding) {
        store = _buildStartScratch || (_buildStartScratch = new Map());
    } else {
        // 缓存：数据源（scoreLogData 引用）及其依赖不变时复用，WTT/club、单打/双打切换各占各的槽
        store = _seasonStartSlot(scoreLogData).map;
    }
    const cached = store.get(seasonIndex);
    if (cached) return { ...cached };
    // 🔥 链式复用：从已缓存的最近赛季起步只补算缺口，链上中间赛季一并入缓存。
    //    调用方按 0..N-1 顺序预热（如个人统计页）时，整体从 O(N²) 次全量重放降为 O(N) 次。
    let startIdx = 0;
    let startScores = { ...initialScoresData.initialScores };
    for (let j = seasonIndex - 1; j >= 1; j--) {
        const lower = store.get(j);
        if (lower) { startIdx = j; startScores = { ...lower }; break; }
    }
    const sortedLog = getSortedScoreLog(scoreLogData);
    for (let i = startIdx; i < seasonIndex; i++) {
        startScores = computeInheritedScores(sortedLog, startScores, seasonsData[i], initialScoresData.initialScores);
        if (!store.has(i + 1)) store.set(i + 1, { ...startScores });
    }
    return { ...startScores };
}

// 计算实时积分（按当前日期快照）
function calculateRealtimeRanking() {
    if (!scoreLogData || !initialScoresData || !seasonsData || !seasonsData.length) return null;
    const d = new Date();
    const today = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    const sortedLog = getSortedScoreLog(scoreLogData);

    // 找到今天所在的赛季（若今天已超出所有赛季，使用最后一个赛季并延伸至今天）
    let activeSeason = null, seasonIndex = -1;
    for (let i = 0; i < seasonsData.length; i++) {
        if (today >= seasonsData[i].startDate && today <= seasonsData[i].endDate) {
            activeSeason = seasonsData[i]; seasonIndex = i; break;
        }
    }
    if (!activeSeason) {
        activeSeason = seasonsData[seasonsData.length - 1];
        seasonIndex = seasonsData.length - 1;
    }

    // 🔥 赛季起始积分：该链（computeInheritedScores 逐季推进）与 getSeasonStartScores 逐字等价，
    //    时间线计算时已回填缓存，直接取用；原实现为 2×(N-1) 次全量重放
    const currentScores = getSeasonStartScores(seasonIndex);

    // 从当前赛季初计算到今天的积分
    const sc = { ...currentScores };
    const effectiveEnd = today < activeSeason.startDate ? activeSeason.startDate : today;
    // 批次索引：整份日志的缓存索引（快照日 = effectiveEnd 截断，等价于原先按 [赛季开始日, 今天] 窗口重建）
    if (SCORE_TIME_DECAY_ENABLED !== false) playerTypeBatches = getPlayerTypeBatches(scoreLogData);
    sortedLog.forEach(r => {
        if (r['日期'] < activeSeason.startDate || r['日期'] > effectiveEnd) return;
        if (isMatchRecord(r)) {
            const w = r['胜者'], l = r['负者'];
            if (!sc[w]) sc[w] = DEFAULT_INITIAL_SCORE; if (!sc[l]) sc[l] = DEFAULT_INITIAL_SCORE;
                const { wGain, lLoss } = calcMatchPointsDual(w, l, r['类型'], r['日期'], SCORE_TIME_DECAY_ENABLED ? effectiveEnd : r['日期'], sc, r['赛制'], r);
            sc[w] = Math.max(SCORE_FLOOR, sc[w] + wGain);
            sc[l] = Math.max(SCORE_FLOOR, sc[l] - lLoss);
        } else if (isBonusRecord(r)) {
            const t = r['对象']; const b = parseFloat(r['分数']) || 0;
            if (!sc[t]) sc[t] = DEFAULT_INITIAL_SCORE;
            sc[t] = Math.max(SCORE_FLOOR, sc[t] + b);
        }
    });

    const activeStart = activeSeason.startDate;
    const sap = getActivePlayers(sortedLog, activeStart, effectiveEnd);
    // 🔥 单次遍历窗口内记录统计每名球员的场次/胜场（原实现为每球员两次全量 filter，O(球员数×记录数)）
    // 胜率口径与 getPlayerStatsFromIndex 一致：平局计入场次、不进胜负分母
    const matchStats = {};   // player -> { total, wins, draws }
    const bumpStats = (r) => {
        const w = r['胜者'], l = r['负者'];
        if (!matchStats[w]) matchStats[w] = { total: 0, wins: 0, draws: 0 };
        if (!matchStats[l]) matchStats[l] = { total: 0, wins: 0, draws: 0 };
        matchStats[w].total++; matchStats[l].total++;
        if (isDrawRecord(r)) { matchStats[w].draws++; matchStats[l].draws++; }
        else { matchStats[w].wins++; }
    };
    sortedLog.forEach(r => {
        if (!isMatchRecord(r) || r['日期'] < activeStart || r['日期'] > effectiveEnd) return;
        bumpStats(r);
    });
    const sp = Object.entries(sc).filter(([n]) => (sap.size === 0 || sap.has(n) || isProfileActivePlayer(n)) && !isRankingRowHidden(n, today)).map(([n, pt]) => {
        const ms = matchStats[n];
        const decided = ms ? (ms.total - ms.draws) : 0;
        return {
            '姓名': n, '当前积分': Math.round(pt * 10) / 10,
            '总场次': ms ? ms.total : 0,
            '胜率': (ms && decided) ? Math.round((ms.wins / decided) * 100) + '%' : '0%'
        };
    }).sort(compareRankedRows);

    return { time: today, label: i18n[currentLang].rank_realtime_label, season: activeSeason.label, isInitial: false, isRealtime: true, data: sp };
}

/**
 * 异步分块版实时排名计算 — 每 N 条记录 yield 一次，保持 UI 响应
 * @param {function} [onProgress] - 进度回调 (processed, total)
 */
async function calculateRealtimeRankingAsync(onProgress) {
    if (!scoreLogData || !initialScoresData || !seasonsData || !seasonsData.length) return null;
    const d = new Date();
    const today = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    const sortedLog = getSortedScoreLog(scoreLogData);

    let activeSeason = null, seasonIndex = -1;
    for (let i = 0; i < seasonsData.length; i++) {
        if (today >= seasonsData[i].startDate && today <= seasonsData[i].endDate) {
            activeSeason = seasonsData[i]; seasonIndex = i; break;
        }
    }
    if (!activeSeason) {
        activeSeason = seasonsData[seasonsData.length - 1];
        seasonIndex = seasonsData.length - 1;
    }

    // 🔥 赛季起始积分：该链（computeInheritedScores 逐季推进）与 getSeasonStartScores 逐字等价，
    //    时间线计算时已回填缓存，直接取用；原实现为 2×(N-1) 次全量重放（收尾 yield 保留）
    let currentScores = getSeasonStartScores(seasonIndex);
    if (onProgress && seasonIndex > 1) {
        onProgress(seasonIndex + 1, seasonIndex + 1);
    }
    await new Promise(r => setTimeout(r, 0));

    const sc = { ...currentScores };
    const effectiveEnd = today < activeSeason.startDate ? activeSeason.startDate : today;
    // 批次索引：整份日志的缓存索引（快照日 = effectiveEnd 截断，等价于原先按 [赛季开始日, 今天] 窗口重建）
    if (SCORE_TIME_DECAY_ENABLED !== false) playerTypeBatches = getPlayerTypeBatches(scoreLogData);

    // 分块处理比赛记录，每块后 yield
    const totalRecords = sortedLog.length;
    const chunkSize = Math.max(1000, Math.floor(totalRecords / 10));
    const totalSteps = 2 + (seasonIndex > 1 ? seasonIndex + 1 : 0);
    let step = 0;

    for (let i = 0; i < sortedLog.length; i++) {
        const r = sortedLog[i];
        if (r['日期'] >= activeSeason.startDate && r['日期'] <= effectiveEnd) {
            if (isMatchRecord(r)) {
                const w = r['胜者'], l = r['负者'];
                if (!sc[w]) sc[w] = DEFAULT_INITIAL_SCORE; if (!sc[l]) sc[l] = DEFAULT_INITIAL_SCORE;
            const { wGain, lLoss } = calcMatchPointsDual(w, l, r['类型'], r['日期'], SCORE_TIME_DECAY_ENABLED ? effectiveEnd : r['日期'], sc, r['赛制'], r);
                sc[w] = Math.max(SCORE_FLOOR, sc[w] + wGain);
                sc[l] = Math.max(SCORE_FLOOR, sc[l] - lLoss);
            } else if (isBonusRecord(r)) {
                const t = r['对象']; const b = parseFloat(r['分数']) || 0;
                if (!sc[t]) sc[t] = DEFAULT_INITIAL_SCORE;
                sc[t] = Math.max(SCORE_FLOOR, sc[t] + b);
            }
        }
        if (onProgress && i > 0 && i % chunkSize === 0) {
            step++;
            onProgress(step, totalSteps);
            await new Promise(r => setTimeout(r, 0));
        }
    }
    if (onProgress) { step++; onProgress(step, totalSteps); }
    await new Promise(r => setTimeout(r, 0));

    const activeStart = activeSeason.startDate;
    const sap = getActivePlayers(sortedLog, activeStart, effectiveEnd);
    // 🔥 单次遍历窗口内记录统计每名球员的场次/胜场（原实现为每球员两次全量 filter，O(球员数×记录数)）
    // 胜率口径与 getPlayerStatsFromIndex 一致：平局计入场次、不进胜负分母
    const matchStats = {};   // player -> { total, wins, draws }
    sortedLog.forEach(r => {
        if (!isMatchRecord(r) || r['日期'] < activeStart || r['日期'] > effectiveEnd) return;
        const w = r['胜者'], l = r['负者'];
        if (!matchStats[w]) matchStats[w] = { total: 0, wins: 0, draws: 0 };
        if (!matchStats[l]) matchStats[l] = { total: 0, wins: 0, draws: 0 };
        matchStats[w].total++; matchStats[l].total++;
        if (isDrawRecord(r)) { matchStats[w].draws++; matchStats[l].draws++; }
        else { matchStats[w].wins++; }
    });
    const sp = Object.entries(sc).filter(([n]) => (sap.size === 0 || sap.has(n) || isProfileActivePlayer(n)) && !isRankingRowHidden(n, today)).map(([n, pt]) => {
        const ms = matchStats[n];
        const decided = ms ? (ms.total - ms.draws) : 0;
        return {
            '姓名': n, '当前积分': Math.round(pt * 10) / 10,
            '总场次': ms ? ms.total : 0,
            '胜率': (ms && decided) ? Math.round((ms.wins / decided) * 100) + '%' : '0%'
        };
    }).sort(compareRankedRows);

    return { time: today, label: i18n[currentLang].rank_realtime_label, season: activeSeason.label, isInitial: false, isRealtime: true, data: sp };
}

async function loadInitialScores() {
    if (playersData && Array.isArray(playersData.players)) {
        const is = {};
        for (const p of playersData.players) {
            if (!p || !p.name) continue;
            const n = Number(p.initialScore);
            is[p.name] = Number.isFinite(n) ? n : DEFAULT_INITIAL_SCORE;
        }
        initialScoresData = { baseDate: playersData.baseDate || '2026-03-01', initialScores: is };
        return true;
    }
    console.error('初始积分加载失败：players.json 未就绪（旧版 data/_legacy/ 回退已退役）');
    return false;
}
async function loadEventCoefficients() { try { const resp = await fetch('data/event-coefficient.json', { cache: 'no-cache' }); if (!resp.ok) throw new Error('HTTP ' + resp.status); eventCoefficients = await resp.json(); parseFormatConfig(eventCoefficients); return true; } catch(e) { console.error('event-coefficient.json 加载失败', e); return false; } }
// 保值类型默认值：decay-config.json 加载失败时的兜底（与 data/decay-config.json 保持一致）
const DEFAULT_NO_DECAY_TYPES = ['校乒赛单打', '校乒赛团体', '双打', '校队选拔', '校乒联赛', '十二强赛'];
// 加载衰减配置。返回 true/false 供调用方判定成败（失败时 ranking 页会显示可见错误，
// 而不是静默沿用错误的半衰期 180 天继续计算）。
async function loadDecayConfig() {
    try {
        const resp = await fetch('data/decay-config.json', { cache: 'no-cache' }); if (!resp.ok) throw new Error('HTTP ' + resp.status); decayConfig = await resp.json() || {};
    } catch(e) {
        console.error('decay-config.json 加载失败（使用默认配置）', e);
        decayConfig = { noDecayTypes: DEFAULT_NO_DECAY_TYPES };
        return false;
    }
    if (typeof decayConfig.t === 'number' && decayConfig.t > 0) DECAY_HALF_LIFE_DAYS = decayConfig.t;
    if (typeof decayConfig.minWeight === 'number' && decayConfig.minWeight > 0 && decayConfig.minWeight <= 1) DECAY_WEIGHT_FLOOR = decayConfig.minWeight;
    return true;
}

/**
 * 判断某赛事类型是否永久保值（不参与衰减/定格）
 */
function isNoDecayType(et) {
    if (!decayConfig || !Array.isArray(decayConfig.noDecayTypes)) return false;
    return decayConfig.noDecayTypes.includes(et);
}
/**
 * 判断某赛事类型是否参与"类型刷新·定格衰减"
 * 默认所有类型参与；仅 noDecayTypes 中的类型被排除。
 */
function isFreezeEligible(et) {
    return FREEZE_ON_REPEAT && !isNoDecayType(et);
}
async function loadSeasons() { try { const resp = await fetch('data/seasons.json', { cache: 'no-cache' }); if (!resp.ok) throw new Error('HTTP ' + resp.status); seasonsData = (await resp.json()).filter(s => s.visible !== false); return true; } catch(e) { console.error('seasons.json 加载失败', e); seasonsData = []; return false; } }
async function loadScoreLogData() { try { const resp = await fetch('data/score-log.json', { cache: 'no-cache' }); if (!resp.ok) throw new Error('HTTP ' + resp.status); scoreLogData = normalizeScoreLog(await resp.json()); clearFirstAppearanceCache(); return true; } catch(e) { console.error('score-log.json 加载失败', e); scoreLogData = []; return false; } }