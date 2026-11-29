#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""CI 数据校验门禁：
1. data/ 与 wtt_data/ 全部 JSON 可解析
2. score-log 结构与引用完整性：记录必须是对象、胜者/负者成对、球员存在于 players.json、
   无自弈、日期合法且不晚于今天；双打记录（类型=双打）胜者/负者必须是 "A/B" 两人组合
   （拆半逐个查登记，A/B 与 B/A 视为同一组合的自弈判定），其他类型禁用组合名
3. 加分记录（对象/分数 形态）的分数必须可解析为非零数值
4. 赛制校验：显式赛制 ∈ 赛制系数键（字面 "default" 不接受）；每场比赛必须写明**具体**赛制
   （缺失即失败，见 tools/backfill_score_log_format.py 的历史补全）；缺省赛制依赖的
   「默认赛制」必须覆盖该类型；decay-config 的 noDecayTypes ⊆ 已定义类型
   （本项仅作用于俱乐部记录，WTT 记录无「赛制」字段，由 [11] 校验）
5. 比分/局分自洽性（可选字段，口径与 tools/append_submission.py 一致；覆盖 data/score-log.json
   与 wtt_data/*/score-log-*.json）：总比分格式/胜方局数更大且 ≤4/与赛制匹配（WTT 记录无赛制字段，
   跳过局数匹配）；局分逐条合法、无平局、与总比分自洽；仅有局分时须能推出胜方；
   可选「结果: 平」= 平局记录（总比分须为相等局数、局分双方赢局数须相等）
6. 比赛类型都在 event-coefficient.json 中有定义
7. 赛季：ISO 日期、start<=end、不重叠、snapshotDates 合法且落在赛季内
8. players.json：uid/姓名唯一、initialScore 为数值、status 枚举、grade 为合法入学/毕业年份对
9. draws.json：competitionId 引用有效、卡片 id 唯一、winner 取值合法
10. 赛季覆盖检查：当前日期超出最后一个赛季结束时失败（强制创建新赛季，防止口径漂移）
11. WTT score-log（wtt_data/*/）：按项目目录判定单双打形态、类型须在该项目自己的
    event-coefficient.json 里有系数、日期合法且不在未来。俱乐部侧的「类型 == 双打」
    口径对 WTT 不成立——WTT 的「类型」是赛事名，单双打由 wtt_data/ 下的项目目录决定。
12. submission-log.json：入库动态的结构（条目上限、id 唯一、时间/渠道/记录形态合法）。

注：同日 (日期,类型,胜者,负者) 完全重复的记录属正常多次对局（README 有口径说明），不做去重检测。
用法: python tools/ci_validate.py
"""
import glob
import json
import os
import re
import sys
from collections import Counter
from datetime import date, datetime

# Windows GBK 控制台兜底：输出统一走 UTF-8（CI Linux 环境不受影响）
try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
errors = []
warn_count = 0


def err(msg):
    errors.append(msg)
    print("  [FAIL] " + msg)


def warn(msg):
    global warn_count
    warn_count += 1
    print("  [警告] " + msg)


def ok(msg):
    print("  [OK] " + msg)


def load(path):
    try:
        with open(path, encoding="utf-8-sig") as f:
            return json.load(f)
    except Exception as e:
        err(f"{path} JSON 解析失败: {e}")
        return None


def valid_iso(d):
    try:
        datetime.strptime(str(d), "%Y-%m-%d")
        return True
    except (ValueError, TypeError):
        return False


# ---- 双打组合名（与 js/common.js normalizeDoublesPairName 同口径：成员级校验）----
DOUBLES_TYPE = "双打"


def split_pair(name):
    """组合名拆分："A/B" → [A, B]（恰好两个非空成员），否则 None"""
    if not isinstance(name, str) or "/" not in name:
        return None
    parts = [p.strip() for p in name.split("/")]
    return parts if len(parts) == 2 and parts[0] and parts[1] else None


def pair_canon(name, pair):
    """组合规范化形态（拆半排序拼接），供自弈判定。任何一致的排序即可——
    无需复现前端 pinyin 排序，只用于相等比较"""
    return "/".join(sorted(pair)) if pair else name


# ---- 1) 全量 JSON 可解析 ----
print("[1] JSON 解析检查")
json_count = 0
for sub in ("data", "wtt_data"):
    for dirpath, dirs, files in os.walk(os.path.join(ROOT, sub)):
        dirs[:] = [d for d in dirs if d not in ("__pycache__", "node_modules")]
        for fn in files:
            if fn.endswith(".json"):
                json_count += 1
                load(os.path.join(dirpath, fn))
ok(f"{json_count} 个 JSON 文件解析通过" if not errors else f"{json_count} 个文件中有解析失败")

# ---- 2) 球员引用完整性 ----
print("[2] score-log 与 players.json 引用完整性")
players = load(os.path.join(ROOT, "data", "players.json")) or {}
names = set()
alias_map = {}
for p in players.get("players", []):
    if p.get("name"):
        names.add(p["name"])
        for a in p.get("aliases") or []:
            names.add(a)
            alias_map.setdefault(a, p["name"])
scorelog_path = os.path.join(ROOT, "data", "score-log.json")
scorelog_raw = load(scorelog_path)
if scorelog_raw is not None and not isinstance(scorelog_raw, list):
    err("data/score-log.json 不是数组")
    scorelog_raw = None
scorelog = [r for r in (scorelog_raw or []) if isinstance(r, dict)]
bad_shape = len(scorelog_raw or []) - len(scorelog)
if bad_shape:
    err(f"{bad_shape} 条 score-log 记录不是对象")
today = date.today().isoformat()
unknown, selfplay, baddate, future, incomplete, badpair = set(), 0, 0, 0, 0, 0
for r in scorelog:
    d = r.get("日期")
    if not valid_iso(d):
        baddate += 1
    elif str(d) > today:
        future += 1
    if r.get("胜者"):
        if not r.get("负者"):
            incomplete += 1
        w_pair, l_pair = split_pair(r["胜者"]), split_pair(r.get("负者"))
        # 姓名登记：组合拆半逐个查（含别名）；含 / 但非合法两人组合整体视为未知
        for name, pair in ((r["胜者"], w_pair), (r.get("负者"), l_pair)):
            if not name:
                continue
            if pair is None:
                if "/" in str(name) or name not in names:
                    unknown.add(name)
            else:
                for half in pair:
                    if half not in names:
                        unknown.add(half)
                # 同人组合（别名归一后两半相同）同样是形态错误
                if alias_map.get(pair[0], pair[0]) == alias_map.get(pair[1], pair[1]):
                    badpair += 1
        # 类型与形态匹配：双打必须 "A/B" 组合；其他类型禁用组合名
        if r.get("类型") == DOUBLES_TYPE:
            if w_pair is None or l_pair is None:
                badpair += 1
        elif w_pair is not None or l_pair is not None:
            badpair += 1
        # 自弈：组合规范化后比较，"A/B" vs "B/A" 同样拦截（"A/A" 亦命中）
        if r.get("负者") and pair_canon(r["胜者"], w_pair) == pair_canon(r["负者"], l_pair):
            selfplay += 1
    elif r.get("对象") and r["对象"] not in names:
        unknown.add(r["对象"])
if incomplete:
    err(f"{incomplete} 条记录只有胜者没有负者")
if unknown:
    err(f"未在 players.json 中登记的姓名: {sorted(unknown)}")
else:
    ok("所有姓名均已登记")
if selfplay:
    err(f"发现 {selfplay} 条自弈记录（胜者==负者，组合按成员集合比较）")
else:
    ok("无自弈记录")
if badpair:
    err(f"{badpair} 条记录的类型与组合形态不匹配（双打类型必须为 \"A/B\" 两人组合，其他类型禁用组合名）")
else:
    ok("类型与组合形态匹配")
if baddate:
    err(f"{baddate} 条日期不是合法 YYYY-MM-DD")
if future:
    err(f"{future} 条日期在未来（{today} 之后）")
if not (baddate or future or incomplete):
    ok("日期全部合法且无未来日期")

# ---- 3) 加分记录分数校验 ----
print("[3] 加分记录分数校验")
bonus_bad = 0
for r in scorelog:
    if r.get("胜者") or not r.get("对象"):
        continue
    raw = r.get("分数")
    try:
        val = float(str(raw))
    except (TypeError, ValueError):
        val = 0.0
    if val == 0:
        bonus_bad += 1
if bonus_bad:
    err(f"{bonus_bad} 条加分记录的分数无法解析为非零数值（如 \"+5O\" 会被前端静默吞成 0）")
else:
    ok("加分分数全部可解析且非零")

# ---- 4) 赛制校验 ----
print("[4] 赛制字段与默认赛制覆盖")
coeff = load(os.path.join(ROOT, "data", "event-coefficient.json")) or {}
coeff_types = {k for k, v in (coeff or {}).items() if isinstance(v, (int, float)) and not isinstance(v, bool)}
format_coeffs = coeff.get("赛制系数") if isinstance(coeff, dict) else None
default_formats = coeff.get("默认赛制") if isinstance(coeff, dict) else None
format_keys = {str(k).lower() for k in format_coeffs} if isinstance(format_coeffs, dict) else set()
bad_formats, uncovered_defaults = set(), set()
missing_fmt, literal_default = [], []
for r in scorelog:
    if not r.get("胜者"):
        continue
    et = r.get("类型")
    fmt = r.get("赛制")
    if fmt in (None, ""):
        missing_fmt.append((r.get("日期"), et))
        df = (default_formats or {}).get(et) if isinstance(default_formats, dict) else None
        if df is None and et in coeff_types:
            uncovered_defaults.add(et)
        elif df is not None and str(df).lower() not in format_keys and str(df).lower() != "default":
            uncovered_defaults.add(et)
    elif str(fmt).lower() == "default":
        literal_default.append((r.get("日期"), et))
    elif str(fmt).lower() not in format_keys:
        bad_formats.add(str(fmt))
if bad_formats:
    err(f"赛制取值不在 赛制系数 键中: {sorted(bad_formats)}（可用: {sorted(format_keys)}）")
else:
    ok("显式赛制取值全部合法")
if uncovered_defaults:
    err(f"以下类型的记录缺省「赛制」，但「默认赛制」未配置或非法（将按倍率 1 静默处理）: {sorted(uncovered_defaults)}")
else:
    ok("缺省赛制的类型均被「默认赛制」覆盖")
# 硬门禁：每场比赛都要有**具体**赛制。历史上 188/328 条缺失、且 q1 公布的 bo3 倍率与
# event-coefficient.json 不符，现已补全，故升级为 err。字面 "default" 同样不接受——
# 它把口径决定推迟到读表时，出错时无法从记录本身看出用了哪套赛制。
# 仅作用于俱乐部记录：wtt_data/*/score-log-*.json 无「赛制」字段，由 [11] 单独校验。
if missing_fmt or literal_default:
    parts = []
    if missing_fmt:
        parts.append("缺失 {} 条".format(len(missing_fmt)))
    if literal_default:
        parts.append("字面值 \"default\" {} 条".format(len(literal_default)))
    by_type = Counter(et for _, et in missing_fmt + literal_default)
    err("比赛记录的「赛制」必须写具体值（bo1/bo3/bo5/bo7），当前{}；按类型: {}".format(
        "、".join(parts), dict(sorted(by_type.items()))))
else:
    ok("所有比赛记录均已写明具体赛制")
decay_cfg = load(os.path.join(ROOT, "data", "decay-config.json")) or {}
no_decay = decay_cfg.get("noDecayTypes") if isinstance(decay_cfg, dict) else None
if isinstance(no_decay, list):
    stray = sorted(set(no_decay) - coeff_types)
    if stray:
        err(f"decay-config.json 的 noDecayTypes 含未定义类型: {stray}")
    else:
        ok("noDecayTypes ⊆ 已定义类型")
if isinstance(decay_cfg, dict):
    # 半衰期 t 是必填项：引擎在加载失败/缺 t 时会静默回退源码默认值 180，
    # 与线上公布的口径不一致，故这里升级为硬校验。
    t_val = decay_cfg.get("t")
    if isinstance(t_val, bool) or not isinstance(t_val, (int, float)) or t_val <= 0:
        err(f"decay-config.json 的 t 必须为正数（半衰期天数）: {t_val!r}")
    else:
        ok(f"decay-config.json 的 t 合法（{t_val:g} 天）")
    # 权重下限（可选）：引擎仅接受 0 < minWeight <= 1，其余静默忽略并沿用默认 0.2。
    mw_val = decay_cfg.get("minWeight")
    if mw_val is not None:
        if isinstance(mw_val, bool) or not isinstance(mw_val, (int, float)) or not (0 < mw_val <= 1):
            err(f"decay-config.json 的 minWeight 必须为 (0, 1] 区间的数值: {mw_val!r}")
        else:
            ok(f"decay-config.json 的 minWeight 合法（{mw_val:g}）")

# ---- 5) 比分/局分自洽性（可选字段；口径与 tools/append_submission.py validate_match 一致）----
print("[5] 比分/局分自洽性")
WINS_NEEDED = {"bo1": 1, "bo3": 2, "bo5": 3, "bo7": 4}
TOTAL_SCORE_RE = re.compile(r"^(\d{1,2})\s*[-:：]\s*(\d{1,2})$")

def check_score_fields(records, label, fmt_defaults):
    """校验一组比赛记录的可选 比分/局分 字段，返回 (错误列表, 含比分记录数)。
    label 为错误消息前缀（区分 data 与 wtt_data 各文件）；fmt_defaults 为「默认赛制」映射，
    传 None 时跳过局数与赛制的匹配检查（WTT 记录无赛制字段）。"""
    errs = []
    n_scored = 0
    for idx, r in enumerate(records, 1):
        if not isinstance(r, dict) or not r.get("胜者"):
            continue  # 加分记录无比分概念
        total = r.get("比分")
        games = r.get("局分")
        draw_raw = r.get("结果")
        if total is None and games is None and draw_raw in (None, ""):
            continue
        n_scored += 1
        where = f"{label} 第 {idx} 条"
        # 「结果」字段：仅接受「平」（与 tools/append_submission.py 口径一致）
        is_draw = False
        if draw_raw not in (None, ""):
            if str(draw_raw).strip() != "平":
                errs.append(f"{where}: 结果 {draw_raw!r} 不合法（仅支持「平」标记平局；分出胜负时省略该字段）")
            else:
                is_draw = True
        # 有效赛制：显式赛制 > 默认赛制映射；两者皆无则跳过局数匹配（[4] 已单独把关俱乐部覆盖性）
        fmt = r.get("赛制")
        fmt_l = str(fmt).lower() if fmt not in (None, "") else None
        if fmt_l is None:
            df = fmt_defaults.get(r.get("类型")) if isinstance(fmt_defaults, dict) else None
            eff = str(df).lower() if df else None
        else:
            eff = fmt_l
        needed = WINS_NEEDED.get(eff) if eff and eff != "default" else None

        w = l = None
        if total is not None:
            m = TOTAL_SCORE_RE.match(str(total).strip())
            if not m:
                errs.append(f"{where}: 总比分 {total!r} 格式应为「胜者局数-负者局数」，如 3-1")
            else:
                w, l = int(m.group(1)), int(m.group(2))
                if is_draw:
                    # 平局：局数相等（如 2-2），与 tools/append_submission.py 口径一致
                    if w != l:
                        errs.append(f"{where}: 总比分 {w}-{l} 平局须为相等局数（如 2-2）；分出胜负请删去「结果: 平」")
                    elif w > 4:
                        errs.append(f"{where}: 总比分 {w}-{l} 胜方最多 4 局（bo7 上限）")
                elif w <= l:
                    errs.append(f"{where}: 总比分 {w}-{l} 胜方局数必须大于负方（胜者在前的口径）")
                elif w > 4:
                    errs.append(f"{where}: 总比分 {w}-{l} 胜方最多 4 局（bo7 上限）")
                elif needed is not None and w != needed:
                    errs.append(f"{where}: 总比分 {w}-{l} 与赛制 {eff} 不符（需胜 {needed} 局）")
        if games is not None:
            if not isinstance(games, list) or not games:
                errs.append(f"{where}: 「局分」应为逐局比分数组，如 [\"11-9\", \"8-11\", \"11-7\"]")
            else:
                parsed, bad, wins = [], 0, 0
                for g in games:
                    m = TOTAL_SCORE_RE.match(str(g).strip())
                    if not m or m.group(1) == m.group(2):
                        bad += 1
                        continue
                    a, b = int(m.group(1)), int(m.group(2))
                    wins += 1 if a > b else 0
                    parsed.append(f"{a}-{b}")
                if bad:
                    errs.append(f"{where}: 局分含 {bad} 个非法条目（格式应为「11-9」，且无平局）")
                elif w is not None:
                    if wins != w or len(parsed) != w + l:
                        errs.append(f"{where}: 局分与总比分 {w}-{l} 不自洽（应共 {w + l} 局、胜方赢 {w} 局）")
                elif is_draw:
                    if wins != len(parsed) - wins:
                        errs.append(f"{where}: 局分与「结果: 平」不符（平局双方赢局数须相等，如 2-2）")
                elif wins <= len(parsed) - wins:
                    errs.append(f"{where}: 局分推不出胜方（按胜者视角记分，胜方赢的局须更多）")
    return errs, n_scored

score_errs, club_scored = check_score_fields(scorelog, "data/score-log.json", default_formats)

# WTT 各项目 score-log 同口径校验（WTT 记录无赛制字段且其系数文件无「默认赛制」→ 跳过局数匹配）
wtt_scored = 0
for wf in sorted(glob.glob(os.path.join(ROOT, "wtt_data", "*", "score-log-*.json"))):
    wlog = load(wf)
    if not isinstance(wlog, list):
        continue  # 解析失败已在 [1] 报错
    werrs, wn = check_score_fields(wlog, os.path.relpath(wf, ROOT), None)
    score_errs.extend(werrs)
    wtt_scored += wn

for e in score_errs:
    err(e)
if not score_errs:
    total_scored = club_scored + wtt_scored
    ok(f"比分/局分自洽（俱乐部 {club_scored} 条、WTT {wtt_scored} 条含比分记录）" if total_scored else "存量记录暂无比分/局分字段（可选字段）")

# ---- 6) 类型白名单 ----
print("[6] 比赛类型 ∈ event-coefficient.json")
bad_types = sorted({r.get("类型") for r in scorelog if r.get("胜者") and r.get("类型") not in coeff_types})
if bad_types:
    err(f"score-log 中存在未定义系数的类型: {bad_types}")
else:
    ok("比赛类型全部已定义")

# ---- 7) 赛季结构 ----
print("[7] 赛季结构检查")
seasons = load(os.path.join(ROOT, "data", "seasons.json")) or []
if not isinstance(seasons, list):
    err("data/seasons.json 不是数组")
    seasons = []
season_problems = 0
parsed_seasons = []
for s in seasons:
    if not isinstance(s, dict):
        err("seasons.json 存在非对象条目")
        season_problems += 1
        continue
    sid = s.get("id") or "?"
    sd, ed = s.get("startDate"), s.get("endDate")
    if not valid_iso(sd) or not valid_iso(ed):
        err(f"赛季 {sid}: startDate/endDate 不是合法 YYYY-MM-DD（{sd} ~ {ed}）")
        season_problems += 1
        continue
    if str(sd) > str(ed):
        err(f"赛季 {sid}: startDate 晚于 endDate（{sd} ~ {ed}）")
        season_problems += 1
        continue
    snaps = s.get("snapshotDates") or []
    if not isinstance(snaps, list):
        err(f"赛季 {sid}: snapshotDates 不是数组")
        season_problems += 1
        snaps = []
    for d in snaps:
        if not valid_iso(d):
            err(f"赛季 {sid}: snapshotDates 含非法日期 {d!r}")
            season_problems += 1
        elif not (str(sd) <= str(d) <= str(ed)):
            err(f"赛季 {sid}: snapshotDates 日期 {d} 不在赛季范围内（{sd} ~ {ed}）")
            season_problems += 1
    parsed_seasons.append((sid, str(sd), str(ed)))
ordered = sorted(parsed_seasons, key=lambda x: x[1])
for (id1, s1, e1), (id2, s2, e2) in zip(ordered, ordered[1:]):
    if s2 <= e1:
        err(f"赛季重叠: {id1}（{s1} ~ {e1}）与 {id2}（{s2} ~ {e2}）")
        season_problems += 1
    elif (datetime.strptime(s2, "%Y-%m-%d") - datetime.strptime(e1, "%Y-%m-%d")).days > 1:
        warn(f"赛季 {e1} → {s2} 存在 {((datetime.strptime(s2, '%Y-%m-%d') - datetime.strptime(e1, '%Y-%m-%d')).days - 1)} 天空窗（区间内比赛不归任何赛季）")
if not season_problems:
    ok("赛季日期/顺序/snapshotDates 全部合法")

# ---- 8) players.json schema ----
print("[8] players.json 结构检查")
plist = players.get("players")
if not isinstance(plist, list):
    err("players.json 缺少 players 数组")
    plist = []
uids, pnames, dup_uid, dup_name, bad_score, bad_status = set(), set(), 0, 0, 0, 0
bad_grade = 0
bad_visible = 0
hidden_players = 0
bad_joindate = 0
joindate_players = 0
bad_profile_text = 0   # hand/grip/style（及 *_en）可选文本字段：存在时须为字符串，空 = 前台不展示
STATUS_ENUM = {"active", "alumni"}
GRADE_MAX_SPAN = 6   # 入学到毕业合理跨度（年）；超出视为录错
PROFILE_TEXT_FIELDS = ("hand", "grip", "style")   # 持拍手 / 握板方式 / 打法
# score-log 每名球员首次出现日期（含双打逐成员拆分），供 joinDate 一致性校验：
# 出现记录早于「首次加入积分系统」日期即数据矛盾（该球员不可能在加入前参赛）
first_seen = {}
for r in scorelog:
    d = r.get("日期")
    if not valid_iso(d):
        continue
    # 加分记录取「对象」；比赛记录取胜/负双方（双打组合拆半逐成员）
    if r.get("对象"):
        cand = [r["对象"]]
    else:
        cand = []
        for side in (r.get("胜者"), r.get("负者")):
            pair = split_pair(side)
            cand.extend(pair if pair else ([side] if side else []))
    for nm in cand:
        if nm and (nm not in first_seen or d < first_seen[nm]):
            first_seen[nm] = d
for p in plist:
    if not isinstance(p, dict):
        err("players.json 存在非对象条目")
        continue
    uid = p.get("uid")
    if uid in uids:
        dup_uid += 1
    elif uid is not None:
        uids.add(uid)
    nm = p.get("name")
    if nm in pnames:
        dup_name += 1
    elif nm:
        pnames.add(nm)
    sc = p.get("initialScore")
    if sc is not None and not isinstance(sc, (int, float)):
        bad_score += 1
    st = p.get("status")
    if st is not None and st not in STATUS_ENUM:
        bad_status += 1
    # visible 可选：存在时须为布尔；false = 档案暂不在前台展示（排名表/球员列表/个人页/公开 API 均过滤）
    vs = p.get("visible")
    if vs is not None:
        if not isinstance(vs, bool):
            bad_visible += 1
        elif vs is False:
            hidden_players += 1
    # grade 可选：存在时须为 {enroll, graduate} 两个整数，且毕业年不早于入学年、跨度合理
    gr = p.get("grade")
    if gr is not None:
        if not isinstance(gr, dict):
            bad_grade += 1
        else:
            en, ge = gr.get("enroll"), gr.get("graduate")
            if not all(isinstance(v, int) and not isinstance(v, bool) for v in (en, ge)):
                bad_grade += 1
            elif ge - en < 0 or ge - en > GRADE_MAX_SPAN:
                bad_grade += 1
    # joinDate 可选：首次加入积分系统的日期。存在时须为合法 YYYY-MM-DD，
    # 不得早于 baseDate（初始分基准日）、不得晚于今日，且不得晚于该球员 score-log 首现日期。
    # 早于 joinDate 的快照/排名行按 isPlayerNotYetJoined() 过滤（仅展示层，不影响算分）。
    jd = p.get("joinDate")
    if jd is not None:
        joindate_players += 1
        jd_s = str(jd)
        if not valid_iso(jd_s):
            bad_joindate += 1
        else:
            base = players.get("baseDate")
            if base and jd_s < str(base):
                bad_joindate += 1
                err(f"players.json：{nm} 的 joinDate（{jd_s}）早于 baseDate（{base}）")
            if jd_s > today:
                bad_joindate += 1
                err(f"players.json：{nm} 的 joinDate（{jd_s}）在未来（今日 {today}）")
            fs = first_seen.get(nm)
            if fs and jd_s < fs:
                bad_joindate += 1
                err(f"players.json：{nm} 的 joinDate（{jd_s}）晚于其 score-log 首现日期（{fs}）——加入前不可能有比赛记录")
    # hand/grip/style（持拍手/握板方式/打法）及对应 *_en：可选自由文本，存在时须为字符串；空 = 前台不展示
    for fld in PROFILE_TEXT_FIELDS:
        for v in (p.get(fld), p.get(fld + "_en")):
            if v is not None and not isinstance(v, str):
                bad_profile_text += 1
                err(f"players.json：{nm} 的 {fld}（含 *_en）须为字符串或留空")
if dup_uid:
    err(f"players.json 存在 {dup_uid} 个重复 uid")
if dup_name:
    err(f"players.json 存在 {dup_name} 个重复姓名")
if bad_score:
    err(f"players.json 存在 {bad_score} 个非数值 initialScore（会触发前端字符串拼接链）")
if bad_status:
    err(f"players.json 存在未知 status（允许: {sorted(STATUS_ENUM)}）")
if bad_grade:
    err(f"players.json 存在 {bad_grade} 个非法 grade（须为 {{enroll, graduate}} 整数对，跨度 0~{GRADE_MAX_SPAN} 年）")
if bad_visible:
    err(f"players.json 存在 {bad_visible} 个非布尔 visible（须为 true/false；false = 前台隐藏）")
if bad_joindate:
    err(f"players.json 存在 {bad_joindate} 个非法 joinDate（须为合法 YYYY-MM-DD，不早于 baseDate、不晚于今日、不晚于 score-log 首现日期）")
if bad_profile_text:
    err(f"players.json 存在 {bad_profile_text} 个非法 hand/grip/style（须为字符串或留空；空值 = 前台不展示）")
if not (dup_uid or dup_name or bad_score or bad_status or bad_grade or bad_visible or bad_joindate or bad_profile_text):
    ok(f"{len(plist)} 名球员 uid/姓名唯一，initialScore、status 与 grade 合法"
       + (f"（{hidden_players} 人 visible:false 前台隐藏）" if hidden_players else "")
       + (f"，{joindate_players} 人带 joinDate" if joindate_players else ""))

# ---- 9) draws.json 引用 ----
print("[9] draws.json 引用检查")
draws = load(os.path.join(ROOT, "data", "draws.json")) or []
comp_dir = os.path.join(ROOT, "data", "competitions")
comp_ids = {d for d in os.listdir(comp_dir) if os.path.isdir(os.path.join(comp_dir, d))} if os.path.isdir(comp_dir) else set()
draw_problems = 0
if not isinstance(draws, list):
    err("data/draws.json 不是数组")
    draws = []
for dr in draws:
    if not isinstance(dr, dict):
        err("draws.json 存在非对象条目")
        draw_problems += 1
        continue
    did = dr.get("id") or "?"
    cid = dr.get("competitionId")
    if cid is not None and cid not in comp_ids:
        err(f"淘汰赛 {did}: competitionId \"{cid}\" 不存在（现有: {sorted(comp_ids)}）")
        draw_problems += 1
    cards = dr.get("cards") or []
    seen_cards = set()
    for c in cards if isinstance(cards, list) else []:
        if not isinstance(c, dict):
            continue
        card_id = c.get("id")
        if card_id in seen_cards:
            err(f"淘汰赛 {did}: 卡片 id 重复（{card_id}）")
            draw_problems += 1
        elif card_id is not None:
            seen_cards.add(card_id)
        w = c.get("winner")
        if w is not None and w not in (0, 1, 2):
            err(f"淘汰赛 {did}: 卡片 {card_id} 的 winner 取值非法（{w!r}，应为 0=平局/1/2/null）")
            draw_problems += 1
if not draw_problems:
    ok(f"{len(draws)} 张淘汰赛布表引用有效")
else:
    err(f"draws.json 共 {draw_problems} 处问题")

# ---- 10) 赛季过期守卫 ----
print("[10] 赛季过期守卫")
if not seasons:
    err("data/seasons.json 为空或缺失")
else:
    last = max(s.get("endDate", "") for s in seasons if isinstance(s, dict))
    if today > last:
        err(f"当前日期 {today} 已超出最后一个赛季结束日 {last} —— 请在 data/seasons.json 创建新赛季，"
            f"否则新比赛将持续计入被延伸的旧赛季且不会触发跨赛季积分继承")
    else:
        ok(f"赛季覆盖至 {last}")

# ---- 11) WTT score-log 结构校验 ----
# wtt_data/{ms,ws}/ 是单打，{md,wd,xd}/ 是双打；判别依据是项目目录而非「类型」字段
# （WTT 的「类型」是赛事名如「德甲联赛」「T联赛」，与单双打无关）。
print("[11] WTT score-log 结构")
WTT_DOUBLES_DIRS = {"md", "wd", "xd"}
wtt_badpair = wtt_selfplay = wtt_badtype = wtt_baddate = wtt_future = wtt_nodir = 0
wtt_files = 0
for cat_dir in sorted(os.listdir(os.path.join(ROOT, "wtt_data"))):
    cat_path = os.path.join(ROOT, "wtt_data", cat_dir)
    if not os.path.isdir(cat_path):
        continue
    is_doubles = cat_dir in WTT_DOUBLES_DIRS
    # 该项目自己的系数表；缺失时跳过类型检查而不是误报
    coeff_path = os.path.join(cat_path, "event-coefficient.json")
    cat_types = None
    if os.path.exists(coeff_path):
        coeff = load(coeff_path)
        if isinstance(coeff, dict):
            cat_types = {k for k, v in coeff.items() if isinstance(v, (int, float))}
    for fn in sorted(os.listdir(cat_path)):
        if not (fn.startswith("score-log-") and fn.endswith(".json")):
            continue
        wtt_files += 1
        wlog = load(os.path.join(cat_path, fn))
        if not isinstance(wlog, list):
            continue  # 解析失败已在 [1] 报错
        for r in wlog:
            if not isinstance(r, dict) or not r.get("胜者"):
                continue
            d = r.get("日期")
            if not valid_iso(d):
                wtt_baddate += 1
            elif str(d) > today:
                wtt_future += 1
            t = r.get("类型")
            if cat_types is not None and t and t not in cat_types:
                wtt_badtype += 1
            w_pair, l_pair = split_pair(r["胜者"]), split_pair(r.get("负者"))
            if is_doubles:
                if w_pair is None or l_pair is None:
                    wtt_badpair += 1
                    continue
                # 同人组合（A/A）与组合自弈（A/B vs B/A）
                if w_pair[0] == w_pair[1] or l_pair[0] == l_pair[1]:
                    wtt_badpair += 1
                if (pair_canon(r["胜者"], w_pair) == pair_canon(r.get("负者"), l_pair)):
                    wtt_selfplay += 1
            elif w_pair is not None or l_pair is not None:
                # 单打项目里出现组合名
                wtt_badpair += 1
if wtt_baddate:
    err(f"{wtt_baddate} 条 WTT 记录的日期不是合法 YYYY-MM-DD")
if wtt_future:
    err(f"{wtt_future} 条 WTT 记录的日期在未来（{today} 之后）")
if wtt_badpair:
    err(f"{wtt_badpair} 条 WTT 记录的组合形态与项目不符"
        f"（双打项目须为两人 A/B 组合且两侧成员不同；单打项目不得含组合名）")
if wtt_selfplay:
    err(f"发现 {wtt_selfplay} 条 WTT 自弈记录（组合按成员集合比较）")
if wtt_badtype:
    err(f"{wtt_badtype} 条 WTT 记录的类型未在该项目的 event-cofficient.json 中定义")
if not (wtt_baddate or wtt_future or wtt_badpair or wtt_selfplay or wtt_badtype):
    ok(f"{wtt_files} 个 WTT score-log 文件形态/类型/日期全部合法")


# ---- 12) 入库动态 ----
print("[12] submission-log.json 结构")
SUBMISSION_LOG_MAX_ENTRIES = 300
SUBMISSION_CHANNELS = {"form", "issue", "manual", "archive"}
slog_path = os.path.join(ROOT, "data", "submission-log.json")
slog = load(slog_path) if os.path.exists(slog_path) else None
if slog is None:
    if not os.path.exists(slog_path):
        warn("未找到 data/submission-log.json（入库动态区块将不显示）")
else:
    slog_bad = 0
    if not isinstance(slog, dict):
        err("submission-log.json 顶层应为对象")
        slog_bad += 1
        entries = []
    else:
        entries = slog.get("entries")
        if not isinstance(entries, list):
            err("submission-log.json 缺少 entries 数组")
            slog_bad += 1
            entries = []
        if slog.get("version") != 1:
            warn(f"submission-log.json 的 version 为 {slog.get('version')!r}（预期 1）")
        if len(entries) > SUBMISSION_LOG_MAX_ENTRIES:
            err(f"submission-log.json 条目数 {len(entries)} 超过上限 {SUBMISSION_LOG_MAX_ENTRIES}")

    ids = set()
    ats = []
    now = datetime.now().astimezone()
    for i, entry in enumerate(entries, 1):
        if not isinstance(entry, dict):
            err(f"入库动态第 {i} 条不是对象")
            slog_bad += 1
            continue
        eid = entry.get("id")
        if not isinstance(eid, str) or not eid.strip():
            err(f"入库动态第 {i} 条缺少非空 id")
            slog_bad += 1
        elif eid in ids:
            err(f"入库动态 id 重复：{eid}")
            slog_bad += 1
        else:
            ids.add(eid)
        at = entry.get("at")
        if not isinstance(at, str):
            err(f"入库动态第 {i} 条 at 不是字符串")
            slog_bad += 1
        else:
            try:
                dt = datetime.fromisoformat(at.replace("Z", "+00:00"))
                if dt.tzinfo is None:
                    dt = dt.replace(tzinfo=now.tzinfo)
                if dt.timestamp() > now.timestamp() + 86400:
                    err(f"入库动态第 {i} 条 at 在未来：{at}")
                    slog_bad += 1
                ats.append(dt.timestamp())
            except ValueError:
                err(f"入库动态第 {i} 条 at 不是合法 ISO 时间：{at}")
                slog_bad += 1
        if entry.get("channel") not in SUBMISSION_CHANNELS:
            err(f"入库动态第 {i} 条 channel 非法：{entry.get('channel')!r}")
            slog_bad += 1
        for field in ("submitter", "note"):
            if not isinstance(entry.get(field), str):
                err(f"入库动态第 {i} 条 {field} 应为字符串")
                slog_bad += 1
        records = entry.get("records")
        if not isinstance(records, list) or not records:
            err(f"入库动态第 {i} 条 records 应为非空数组")
            slog_bad += 1
            continue
        for j, rec in enumerate(records, 1):
            if not isinstance(rec, dict):
                err(f"入库动态第 {i} 条第 {j} 项记录不是对象")
                slog_bad += 1
                continue
            if not valid_iso(rec.get("日期")):
                err(f"入库动态第 {i} 条第 {j} 项记录日期非法：{rec.get('日期')!r}")
                slog_bad += 1
            elif str(rec.get("日期")) > today:
                err(f"入库动态第 {i} 条第 {j} 项记录日期在未来：{rec.get('日期')}")
                slog_bad += 1
            is_match = bool(rec.get("胜者")) or bool(rec.get("负者"))
            is_bonus = rec.get("对象") is not None or rec.get("分数") is not None
            if not is_match and not is_bonus:
                err(f"入库动态第 {i} 条第 {j} 项既不是比赛也不是积分调整")
                slog_bad += 1

    if ats and ats != sorted(ats, reverse=True):
        warn("submission-log.json 的条目未按 at 倒序排列")
    if isinstance(slog, dict) and entries:
        first_at = entries[0].get("at") if isinstance(entries[0], dict) else None
        if slog.get("updatedAt") != first_at:
            warn(f"submission-log.json 的 updatedAt 与最新条目不一致（{slog.get('updatedAt')!r} != {first_at!r}）")
    if not slog_bad:
        ok(f"{len(entries)} 条入库动态结构合法")


print()
if errors:
    print(f"CI 校验失败：{len(errors)} 项问题" + (f"（另有 {warn_count} 条警告）" if warn_count else ""))
    sys.exit(1)
print("CI 校验全部通过" + (f"（{warn_count} 条警告）" if warn_count else ""))
