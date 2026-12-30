/* ========================================
   mobile-pages.js - 移动端专属页面渲染（Plan C）
   - news.html / competitions.html：置顶蓝卡 + 年份分组列表
   - detail.html：蓝色返回、日期 + 黑胶囊 tag、编辑排版正文
   - detail.html 对阵表：draws.json 拍平为 rounds（轮次 Tab + 横滑 + 堆叠实心条 + 小组积分黑面板）
   仅在宽度 <=768px 时接管呈现；桌面端原渲染保持不变。
   ======================================== */
(function () {
    'use strict';

    var ARROW_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12h16M13 5l7 7-7 7"/></svg>';

    function esc(v) {
        var s = v == null ? '' : String(v);
        if (typeof window.escapeHtml === 'function') return window.escapeHtml(s);
        return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }

    function getLang() {
        return (typeof currentLang !== 'undefined' && currentLang) ? currentLang : 'zh';
    }

    function dict() {
        try {
            if (typeof i18n !== 'undefined' && i18n && i18n[getLang()]) return i18n[getLang()];
        } catch (e) {}
        return {};
    }

    function L(key, fallback) {
        var d = dict();
        var v = d[key];
        if (v != null && v !== '') return String(v);
        return fallback != null ? fallback : key;
    }

    function isMobile() {
        return !!(window.matchMedia && window.matchMedia('(max-width: 768px)').matches);
    }

    function reduceMotion() {
        return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    }

    /* ============================================================
       一、移动端动态 / 赛事列表
       ============================================================ */

    var EN_PLAYER_NAMES = {
        '任安喆': 'REN Anzhe',
        '任峻贤': 'REN Junxian',
        '姜子润': 'JIANG Zirun',
        '付大卫': 'FU Dawei',
        '魏罗瑞': 'WEI Luorui',
        '陈瑜萱': 'CHEN Yuxuan',
        '王成悦': 'WANG Chengyue',
        '祁子傲': 'QI Ziao',
        '李南熠': 'LI Nanyi',
        '丁瑞': 'DING Rui',
        '张书行': 'ZHANG Shuxing'
    };

    var COMP_HL = {
        c6: { key: 'mp_final4', names: ['任安喆', '任峻贤', '姜子润', '付大卫'] },
        c5: { key: 'mp_champion', names: ['任峻贤'] },
        c4: { key: 'mp_cochampion', names: ['魏罗瑞 陈瑜萱 王成悦', '祁子傲 李南熠 丁瑞 张书行'] },
        c3: { key: 'mp_runnerup', names: ['祁子傲', '任峻贤', '付大卫'] }
    };

    function localizeEnName(name) {
        var s = String(name || '').trim();
        if (!s) return s;
        return s.split(/\s+/).map(function (token) {
            if (EN_PLAYER_NAMES[token]) return EN_PLAYER_NAMES[token];
            try {
                var p = (typeof playerDisplayName === 'function') ? playerDisplayName(token) : token;
                if (p && !/[\u3400-\u9FFF]/.test(String(p))) return p;
            } catch (e) {}
            return token;
        }).join(' ');
    }

    function getCompHighlight(itemId) {
        var meta = COMP_HL[itemId];
        if (!meta) return null;
        var names = meta.names.map(function (n) {
            return getLang() === 'en' ? localizeEnName(n) : n;
        });
        return { label: L(meta.key), names: names };
    }

    function safeText(item, field) {
        try {
            if (typeof contentField === 'function') return contentField(item, field) || '';
        } catch (e) {}
        var lang = getLang();
        if (lang === 'en' && item && item[field + '_en'] != null && String(item[field + '_en']).trim() !== '') return item[field + '_en'];
        return item ? (item[field] || '') : '';
    }

    function dateParts(dateStr) {
        var s = String(dateStr || '');
        var m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
        if (!m) return { year: s.slice(0, 4), md: s, full: s };
        return { year: m[1], md: m[2] + '.' + m[3], full: m[1] + '.' + m[2] + '.' + m[3] };
    }

    function sortByDateDesc(list) {
        return list.slice().sort(function (a, b) {
            return String((b && b.date) || '').localeCompare(String((a && a.date) || ''));
        });
    }

    function tagLabel(tag) {
        if (tag === 'all') return L('filter_all', '全部');
        return L('tag_' + tag, tag);
    }

    function buildTabsHtml(tags, active) {
        return tags.map(function (tag) {
            var on = tag === active;
            return '<button type="button" class="mp-tab' + (on ? ' is-active' : '') + '" data-mp-filter="' + esc(tag) + '" aria-pressed="' + (on ? 'true' : 'false') + '">' + esc(tagLabel(tag)) + '</button>';
        }).join('');
    }

    function buildFeatureHtml(item, type, hl) {
        var title = safeText(item, 'title');
        var dp = dateParts(item.date);
        var href = 'detail.html?type=' + type + '&id=' + encodeURIComponent(item.id);
        var hlHtml = '';
        if (hl) {
            hlHtml = '<div class="mp-feature-hl">' +
                '<span class="mp-feature-hl-label">' + esc(hl.label) + '</span>' +
                hl.names.map(function (n) { return '<span class="mp-feature-hl-name">' + esc(n) + '</span>'; }).join('') +
                '</div>';
        }
        return '<a class="mp-feature" href="' + href + '">' +
            '<div class="mp-feature-top">' +
                '<span class="mp-feature-year">' + esc(dp.year) + '</span>' +
                '<span class="mp-feature-md">' + esc(dp.md) + '</span>' +
            '</div>' +
            '<div class="mp-feature-bottom">' +
                hlHtml +
                '<h2 class="mp-feature-title">' + esc(title) + '</h2>' +
                '<span class="mp-feature-arrow" aria-hidden="true">' + ARROW_SVG + '</span>' +
            '</div>' +
        '</a>';
    }

    function buildYearGroupsHtml(rest, type) {
        if (!rest.length) return '';
        var groups = [];
        var map = {};
        rest.forEach(function (item) {
            var dp = dateParts(item.date);
            var y = dp.year;
            if (!map[y]) { map[y] = []; groups.push({ year: y, items: map[y] }); }
            map[y].push(item);
        });
        return groups.map(function (g) {
            var rows = g.items.map(function (item) {
                var dp = dateParts(item.date);
                var title = safeText(item, 'title');
                var href = 'detail.html?type=' + type + '&id=' + encodeURIComponent(item.id);
                var hl = type === 'competition' ? getCompHighlight(item.id) : null;
                var main = '';
                if (hl) {
                    main += '<span class="mp-row-hl">' +
                        '<span class="mp-row-hl-label">' + esc(hl.label) + '</span>' +
                        '<span class="mp-row-hl-names">' + hl.names.map(esc).join(' · ') + '</span>' +
                        '</span>';
                }
                main += '<span class="mp-row-title">' + esc(title) + '</span>';
                return '<a class="mp-row" href="' + href + '">' +
                    '<span class="mp-row-date">' + esc(dp.md) + '</span>' +
                    '<span class="mp-row-mark" aria-hidden="true"></span>' +
                    '<span class="mp-row-main">' + main + '</span>' +
                '</a>';
            }).join('');
            return '<section class="mp-year-group">' +
                '<h2 class="mp-year-title">' + esc(g.year) + '</h2>' +
                '<div class="mp-year-rows">' + rows + '</div>' +
            '</section>';
        }).join('');
    }

    function renderMobileList(kind) {
        var rootId = kind === 'news' ? 'mpNewsRoot' : 'mpCompRoot';
        var root = document.getElementById(rootId);
        if (!root) return;
        var isNews = kind === 'news';
        var all, filtered, active, titleKey, tags, type;
        try {
            if (isNews) {
                all = (typeof newsData !== 'undefined' && Array.isArray(newsData)) ? newsData : [];
                filtered = (typeof getFilteredNewsData === 'function') ? getFilteredNewsData() : all;
                active = (typeof newsFilterTag !== 'undefined') ? newsFilterTag : 'all';
                titleKey = 'mp_news_title';
                tags = ['all', 'notice', 'match', 'daily', 'training'];
                type = 'news';
            } else {
                all = (typeof competitionsData !== 'undefined' && Array.isArray(competitionsData)) ? competitionsData : [];
                filtered = (typeof getFilteredCompetitionsData === 'function') ? getFilteredCompetitionsData() : all;
                active = (typeof competitionsFilterTag !== 'undefined') ? competitionsFilterTag : 'all';
                titleKey = 'mp_comp_title';
                tags = ['all'];
                all.forEach(function (it) { if (it && it.tag && tags.indexOf(it.tag) < 0) tags.push(it.tag); });
                type = 'competition';
            }
        } catch (e) {
            console.error('[mobile-pages] list data failure', e);
            return;
        }

        var activeEl = document.activeElement;
        var hadFocus = !!(activeEl && root.contains(activeEl));
        var focusTag = hadFocus && activeEl.dataset ? activeEl.dataset.mpFilter : null;

        var items = sortByDateDesc(filtered || []);
        var feature = items.length ? items[0] : null;
        var rest = items.slice(1);
        var hl = feature && type === 'competition' ? getCompHighlight(feature.id) : null;

        var html = '<div class="mp-list-head">' +
            '<h1 class="mp-masthead-title">' + esc(L(titleKey, isNews ? '动态' : '赛事')) + '</h1>' +
            '<span class="mp-masthead-dot" aria-hidden="true"></span>' +
        '</div>' +
        '<nav class="mp-tabs" aria-label="' + esc(L(titleKey, '')) + '">' + buildTabsHtml(tags, active) + '</nav>';

        if (items.length) {
            html += '<div class="mp-list-body">' +
                (feature ? buildFeatureHtml(feature, type, hl) : '') +
                (rest.length ? buildYearGroupsHtml(rest, type) : '') +
            '</div>';
        } else {
            html += '<div class="mp-empty">' + esc(L('mp_empty', '暂无内容')) + '</div>';
        }

        root.innerHTML = html;

        root.querySelectorAll('[data-mp-filter]').forEach(function (btn) {
            btn.addEventListener('click', function () {
                var tag = btn.getAttribute('data-mp-filter') || 'all';
                if (tag === active) return;
                try {
                    if (isNews && typeof setNewsFilter === 'function') setNewsFilter(tag);
                    else if (!isNews && typeof setCompetitionsFilter === 'function') setCompetitionsFilter(tag);
                    else renderMobileList(kind);
                } catch (e) {
                    console.error('[mobile-pages] filter failure', e);
                }
            });
        });

        // 当前筛选胶囊滚动到可见区域（居中）
        var tabsEl = root.querySelector('.mp-tabs');
        var activeTab = root.querySelector('.mp-tab.is-active');
        if (tabsEl && activeTab) {
            var target = activeTab.offsetLeft - (tabsEl.clientWidth - activeTab.offsetWidth) / 2;
            tabsEl.scrollLeft = Math.max(0, target);
        }
        if (hadFocus && focusTag) {
            var again = root.querySelector('[data-mp-filter="' + (window.CSS && CSS.escape ? CSS.escape(focusTag) : focusTag) + '"]');
            if (again) { try { again.focus({ preventScroll: true }); } catch (e) { again.focus(); } }
        }
    }

    function renderMobileNews() { renderMobileList('news'); }
    function renderMobileComp() { renderMobileList('comp'); }

    function wrapListRenderers() {
        try {
            if (typeof window.renderAllNews === 'function' && !window.renderAllNews.__mpWrapped) {
                var origNews = window.renderAllNews;
                var wrappedNews = function () {
                    var res = origNews.apply(this, arguments);
                    try { renderMobileNews(); } catch (e) { console.error('[mobile-pages] news render failure', e); }
                    return res;
                };
                wrappedNews.__mpWrapped = true;
                window.renderAllNews = wrappedNews;
            }
            if (typeof window.renderAllCompetitions === 'function' && !window.renderAllCompetitions.__mpWrapped) {
                var origComp = window.renderAllCompetitions;
                var wrappedComp = function () {
                    var res = origComp.apply(this, arguments);
                    try { renderMobileComp(); } catch (e) { console.error('[mobile-pages] competitions render failure', e); }
                    return res;
                };
                wrappedComp.__mpWrapped = true;
                window.renderAllCompetitions = wrappedComp;
            }
        } catch (e) {
            console.error('[mobile-pages] wrap list renderers failed', e);
        }
    }

    /* ============================================================
       二、详情页头部与返回链接
       ============================================================ */

    function currentDetailType() {
        try {
            var q = new URLSearchParams(window.location.search);
            var t = q.get('type');
            if (t) return t;
        } catch (e) {}
        try {
            if (typeof detailState !== 'undefined' && detailState && detailState.type) return detailState.type;
        } catch (e) {}
        return 'news';
    }

    function backConfig(type) {
        if (type === 'competition') return { href: 'competitions.html', key: 'mp_back_comp', fb: '赛事' };
        if (type === 'qa') return { href: 'qa.html', key: 'mp_back_qa', fb: '问答' };
        return { href: 'news.html', key: 'mp_back_news', fb: '动态' };
    }

    function ensureDetailHero(type) {
        var host = document.querySelector('.detail-page-hero .page-hero-content');
        if (!host) return;
        var t = type || currentDetailType();
        var cfg = backConfig(t);
        var back = host.querySelector('.mp-detail-back');
        if (!back) {
            back = document.createElement('a');
            back.className = 'mp-detail-back';
            back.innerHTML = '<span class="mp-detail-back-arrow" aria-hidden="true">\u2190</span><span class="mp-detail-back-label"></span>';
            host.insertBefore(back, host.firstChild);
        }
        back.setAttribute('href', cfg.href);
        var label = back.querySelector('.mp-detail-back-label');
        if (label) label.textContent = L(cfg.key, cfg.fb);

        var title = document.getElementById('detailTitle');
        if (title && !host.querySelector('.mp-detail-dot')) {
            var dot = document.createElement('span');
            dot.className = 'mp-detail-dot';
            dot.setAttribute('aria-hidden', 'true');
            if (title.parentNode === host) host.insertBefore(dot, title.nextSibling);
        }
    }

    function wrapDetailRenderer() {
        try {
            if (typeof window.renderDetailItem === 'function' && !window.renderDetailItem.__mpWrapped) {
                var orig = window.renderDetailItem;
                var wrapped = function (type, item) {
                    try { ensureDetailHero(type); } catch (e) {}
                    var res = orig.apply(this, arguments);
                    if (res && typeof res.then === 'function') {
                        return res.then(function (r) {
                            try { ensureDetailHero(type); } catch (e) {}
                            return r;
                        });
                    }
                    try { ensureDetailHero(type); } catch (e) {}
                    return res;
                };
                wrapped.__mpWrapped = true;
                window.renderDetailItem = wrapped;
            }
        } catch (e) {
            console.error('[mobile-pages] wrap detail renderer failed', e);
        }
    }

    /* ============================================================
       三、对阵表：draws.json -> 拍平 rounds
       ============================================================ */

    function pickLoc(obj, field, lang) {
        if (!obj) return '';
        if (lang === 'en') {
            var en = obj[field + '_en'];
            if (en != null && String(en).trim() !== '') return en;
        }
        var v = obj[field];
        return v != null ? v : '';
    }

    function cleanName(name, lang) {
        var s = String(name == null ? '' : name).trim();
        if (!s) return '';
        if (lang === 'en') {
            s = s.replace(/^(?:(?:Gr\.?|Grade)\s*\d+\s+Class\s+\d+|Class\s+\d+)(?:\s*[,，/&]\s*(?:(?:Gr\.?|Grade)\s*\d+\s+Class\s+\d+|Class\s+\d+))*\s+/i, '');
        } else {
            s = s.replace(/^(?:(?:高|初)[一二三]?|\d+年级)?\s*[（(]?\s*\d+\s*[)）]?\s*班(?:\s*[、,，/]\s*(?:(?:高|初)[一二三]?|\d+年级)?\s*[（(]?\s*\d+\s*[)）]?\s*班)*\s*/, '');
        }
        return s.trim();
    }

    function parseScore(score) {
        if (score == null) return { sa: null, sb: null, hasScore: false };
        var m = String(score).match(/^\s*(\d+)\s*[-–—:]\s*(\d+)\s*$/);
        if (!m) return { sa: null, sb: null, hasScore: false };
        return { sa: Number(m[1]), sb: Number(m[2]), hasScore: true };
    }

    function readSide(card, side, lang) {
        var raw, note = '';
        if (lang === 'en') {
            var en = card[side + '_en'];
            if (typeof en === 'string') {
                raw = en;
            } else if (en && typeof en === 'object') {
                raw = en.name || '';
                note = en.note_en || '';
                if (!note && en.note != null && !/[\u3400-\u9FFF]/.test(String(en.note))) note = en.note;
            }
            if (!raw) {
                var zh = card[side];
                if (typeof zh === 'string') raw = zh;
                else if (zh && typeof zh === 'object') raw = zh.name || '';
            }
            // EN 下若仍回到中文原始值，尽量通过球员拼音兜底
            if (raw && /[\u3400-\u9FFF]/.test(String(raw))) {
                raw = String(raw).split(/([、,，/])/).map(function (part) {
                    var trimmed = part.trim();
                    if (!trimmed || /^[、,，/]$/.test(trimmed)) return part;
                    return localizeEnName(trimmed);
                }).join('');
            }
        } else {
            var base = card[side];
            if (base && typeof base === 'object') {
                raw = base.name || '';
                note = base.note || '';
            } else {
                raw = base || '';
            }
        }
        return { name: cleanName(raw, lang), note: note ? String(note).trim() : '' };
    }

    function readCardNote(card, lang) {
        if (lang === 'en') {
            var n = card.note_en;
            return (n != null && String(n).trim() !== '' && !/[\u3400-\u9FFF]/.test(String(n))) ? String(n).trim() : '';
        }
        return card.note != null ? String(card.note).trim() : '';
    }

    function cardToMatch(card, lang) {
        var p1 = readSide(card, 'player1', lang);
        var p2 = readSide(card, 'player2', lang);
        var sc = parseScore(card.score);
        var w = card.winner === 1 ? 1 : (card.winner === 2 ? 2 : null);
        var bye = card.type === 'bye';
        return {
            a: p1.name,
            b: p2.name,
            aNote: p1.note,
            bNote: p2.note,
            sa: sc.sa,
            sb: sc.sb,
            hasScore: sc.hasScore,
            w: w,
            bye: bye,
            note: readCardNote(card, lang),
            _row: Number(card.row) || 0
        };
    }

    function sortCardsRow(cards) {
        return cards.slice().sort(function (a, b) { return (Number(a.row) || 0) - (Number(b.row) || 0); });
    }

    function parseStandings(text, lang) {
        var out = [];
        String(text == null ? '' : text).split(/\r?\n/).forEach(function (rawLine) {
            var line = rawLine.trim();
            if (!line) return;
            var elim = /^[\u2715\u2716\u2717xX×]\s*/.test(line) || /淘汰|eliminated/i.test(line);
            var rankMatch = line.match(/^\s*(\d+)\s*[.、)]\s*/);
            if (!elim && !rankMatch) return; // 标题行 / 说明行
            var rank = rankMatch ? Number(rankMatch[1]) : (out.length + 1);
            var s = line.replace(/^[\u2715\u2716\u2717xX×]\s*/, '').replace(/^\s*\d+\s*[.、)]\s*/, '').trim();
            var segs = s.split(/\s*[·•]\s*/);
            var first = (segs[0] || s).trim();
            var name = first, record = '';
            var m = first.match(/^(.*\S)\s+(\d+\s*(?:胜|wins?|win))\s*$/i);
            if (!m) m = first.match(/^(.*?)(\d+\s*(?:胜|wins?|win))\s*$/i);
            if (m) { name = m[1].trim(); record = m[2].replace(/\s+/g, ' ').trim(); }
            out.push({ rank: rank, name: name, record: record, through: !elim });
        });
        return out;
    }

    function latestPlayedIndex(rounds) {
        for (var i = rounds.length - 1; i >= 0; i--) {
            var ms = rounds[i].matches || [];
            for (var j = 0; j < ms.length; j++) {
                if (!ms[j].bye && ms[j].hasScore && ms[j].sa != null && ms[j].sb != null) return i;
            }
        }
        return 0;
    }

    function normalizeDraws(draws) {
        var lang = getLang();
        var id = draws && draws.id;
        var cards = (draws && Array.isArray(draws.cards)) ? draws.cards : [];
        var labelsZh = (draws && draws.roundLabels && typeof draws.roundLabels === 'object') ? draws.roundLabels : {};
        var labelsEn = (draws && draws.roundLabels_en && typeof draws.roundLabels_en === 'object') ? draws.roundLabels_en : {};
        var labels = lang === 'en' ? labelsEn : labelsZh;
        var rounds = [];
        var team = id === 'd2';

        function roundTitle(col, zhFixed, enFallback) {
            if (lang === 'en') {
                return labels[col] || (enFallback && enFallback[col]) || ('Round ' + (Number(col) + 1));
            }
            return (zhFixed && zhFixed[col]) || labelsZh[col] || ('第' + (Number(col) + 1) + '轮');
        }

        if (id === 'd1') {
            var zhD1 = ['首轮', '第二轮', '1/4决赛', '半决赛', '决赛'];
            var enD1 = ['Round 1', 'Round 2', 'Quarterfinals', 'Semifinals', 'Final'];
            var colSet = {};
            cards.forEach(function (c) { if (c.type !== 'note') colSet[String(c.col)] = true; });
            Object.keys(colSet).map(Number).sort(function (a, b) { return a - b; }).forEach(function (col) {
                var cs = cards.filter(function (c) { return c.type !== 'note' && Number(c.col) === col; });
                if (!cs.length) return;
                rounds.push({
                    title: lang === 'en' ? (labelsEn[col] || enD1[col] || ('Round ' + (col + 1))) : (zhD1[col] || labelsZh[col] || ('第' + (col + 1) + '轮')),
                    matches: sortCardsRow(cs).map(function (c) { return cardToMatch(c, lang); }),
                    standings: null
                });
            });
        } else if (id === 'd2') {
            var groups = [
                { zh: '6进3', en: labelsEn['0'] || 'Six to Three', test: function (c) { return Number(c.col) === 0 && (Number(c.row) || 0) < 6; } },
                { zh: '复活赛', en: labelsEn['1'] || 'Repechage', test: function (c) { return Number(c.col) === 0 && (Number(c.row) || 0) >= 6; } },
                { zh: '半决赛', en: labelsEn['2'] || 'Semifinals', test: function (c) { return Number(c.col) === 2; } },
                { zh: '决赛·铜牌赛', en: labelsEn['3'] || 'Final / Bronze Match', test: function (c) { return Number(c.col) === 3; } }
            ];
            groups.forEach(function (g) {
                var cs = cards.filter(function (c) { return c.type !== 'note' && g.test(c); });
                if (!cs.length) return;
                rounds.push({
                    title: lang === 'en' ? g.en : g.zh,
                    matches: sortCardsRow(cs).map(function (c) { return cardToMatch(c, lang); }),
                    standings: null
                });
            });
        } else {
            var colMap = {};
            cards.forEach(function (c) { if (c.type !== 'note') colMap[String(c.col)] = true; });
            var cols = Object.keys(colMap).map(Number).sort(function (a, b) { return a - b; });
            // 若某列只有 note 卡也补上
            cards.forEach(function (c) {
                if (c.type === 'note') {
                    var nCol = Number(c.col);
                    if (cols.indexOf(nCol) < 0) cols.push(nCol);
                }
            });
            cols.sort(function (a, b) { return a - b; });
            cols.forEach(function (col) {
                var colCards = cards.filter(function (c) { return Number(c.col) === col; });
                var noteCards = colCards.filter(function (c) { return c.type === 'note'; });
                var matchCards = colCards.filter(function (c) { return c.type !== 'note'; });
                var standings = null;
                if (noteCards.length) {
                    var noteCard = noteCards[0];
                    var noteText = lang === 'en' ? pickLoc(noteCard, 'text', 'en') : (noteCard.text || '');
                    if (lang === 'en' && (!noteCard.text_en || String(noteCard.text_en).trim() === '')) noteText = '';
                    standings = parseStandings(noteText, lang);
                    if (!standings.length) standings = null;
                }
                if (!matchCards.length && !standings) return;
                var title = lang === 'en' ? (labelsEn[col] || labels[col] || ('Round ' + (col + 1))) : (labelsZh[col] || labels[col] || ('第' + (col + 1) + '轮'));
                rounds.push({
                    title: title,
                    matches: sortCardsRow(matchCards).map(function (c) { return cardToMatch(c, lang); }),
                    standings: standings
                });
            });
        }

        var highlight = null;
        if (rounds.length) {
            var last = rounds[rounds.length - 1];
            var finalMatch = last.matches && last.matches[0];
            if (finalMatch && !finalMatch.bye && finalMatch.hasScore) {
                if (finalMatch.w == null && finalMatch.sa === finalMatch.sb) {
                    highlight = { label: L('mp_cochampion', '并列冠军'), names: [finalMatch.a, finalMatch.b] };
                } else if (finalMatch.w === 1 || finalMatch.w === 2) {
                    highlight = { label: L('mp_champion', '冠军'), names: [finalMatch.w === 1 ? finalMatch.a : finalMatch.b] };
                }
            }
        }

        return {
            id: id,
            team: team,
            title: pickLoc(draws, 'title', lang),
            subtitle: pickLoc(draws, 'subtitle', lang),
            rounds: rounds,
            highlight: highlight
        };
    }

    /* ============================================================
       四、对阵表：移动端渲染与交互
       ============================================================ */

    var drawsUid = 0;

    function notesHtml(note) {
        if (!note) return '';
        return ' <span class="mp-note">' + esc(note) + '</span>';
    }

    function matchHtml(m, team, byeLabel) {
        if (m.bye) {
            return '<div class="mp-match mp-match-bye">' +
                '<div class="mp-bar mp-bar-bye">' +
                    '<span class="mp-bar-name">' + esc(m.a || '\u2014') + notesHtml(m.aNote) + '</span>' +
                    '<span class="mp-bye-label">' + esc(byeLabel) + '</span>' +
                '</div>' +
                (m.note ? '<div class="mp-match-note">' + esc(m.note) + '</div>' : '') +
            '</div>';
        }
        var decided = m.hasScore && (m.w === 1 || m.w === 2);
        var tie = m.hasScore && !decided;
        function barCls(isA) {
            if (decided) return isA ? (m.w === 1 ? 'is-win' : 'is-loss') : (m.w === 2 ? 'is-win' : 'is-loss');
            if (tie) return 'is-tie';
            return 'is-pending';
        }
        var scoreA = m.hasScore ? String(m.sa) : '';
        var scoreB = m.hasScore ? String(m.sb) : '';
        return '<div class="mp-match' + (team ? ' is-team' : '') + '">' +
            '<div class="mp-bar ' + barCls(true) + '">' +
                '<span class="mp-bar-name">' + esc(m.a || '\u2014') + notesHtml(m.aNote) + '</span>' +
                '<span class="mp-bar-score">' + esc(scoreA) + '</span>' +
            '</div>' +
            '<div class="mp-bar ' + barCls(false) + '">' +
                '<span class="mp-bar-name">' + esc(m.b || '\u2014') + notesHtml(m.bNote) + '</span>' +
                '<span class="mp-bar-score">' + esc(scoreB) + '</span>' +
            '</div>' +
            (m.note ? '<div class="mp-match-note">' + esc(m.note) + '</div>' : '') +
        '</div>';
    }

    function standingsHtml(rows) {
        if (!rows || !rows.length) return '';
        return '<div class="mp-standings" role="table" aria-label="' + esc(L('mp_rounds_aria', '积分')) + '">' +
            rows.map(function (r) {
                return '<div class="mp-stand-row' + (r.through ? '' : ' is-out') + '" role="row">' +
                    '<span class="mp-stand-rank" aria-hidden="true">' + esc(r.rank) + '</span>' +
                    '<span class="mp-stand-name" role="cell">' + esc(r.name) + '</span>' +
                    '<span class="mp-stand-record" role="cell">' + esc(r.record) + '</span>' +
                    (r.through ? '<span class="mp-stand-dot" aria-hidden="true"></span>' : '') +
                '</div>';
            }).join('') +
        '</div>';
    }

    function renderMobileDraws(containerId, draws) {
        var container = document.getElementById(containerId);
        if (!container) return;
        if (typeof container._mpDrawsCleanup === 'function') {
            try { container._mpDrawsCleanup(); } catch (e) {}
            container._mpDrawsCleanup = null;
        }
        var payload = normalizeDraws(draws);
        var rounds = payload.rounds || [];
        var lang = getLang();

        // 记录最后一次渲染参数，便于语言切换重绘
        lastDrawsState = { containerId: containerId, draws: draws };

        if (!rounds.length) {
            container.innerHTML = '';
            return;
        }

        var active = latestPlayedIndex(rounds);
        var uid = ++drawsUid;
        var team = !!payload.team;
        var byeLabel = L('mp_bye', '轮空');

        var tabsHtml = '<span class="mp-draws-indicator" aria-hidden="true"></span>' + rounds.map(function (r, i) {
            var on = i === active;
            return '<button type="button" class="mp-draws-tab' + (on ? ' is-active' : '') + '" role="tab" id="mpd-' + uid + '-tab-' + i + '" aria-controls="mpd-' + uid + '-panel-' + i + '" aria-selected="' + (on ? 'true' : 'false') + '" tabindex="' + (on ? '0' : '-1') + '">' + esc(r.title) + '</button>';
        }).join('');

        var panelsHtml = rounds.map(function (r, i) {
            var on = i === active;
            var inner = '';
            if (r.standings && r.standings.length) inner += standingsHtml(r.standings);
            if (r.matches && r.matches.length) {
                inner += '<div class="mp-match-list" role="tabpanel" aria-labelledby="mpd-' + uid + '-tab-' + i + '">' +
                    r.matches.map(function (m) { return matchHtml(m, team, byeLabel); }).join('') +
                '</div>';
            }
            return '<div class="mp-round-panel' + (on ? ' is-active' : '') + '" role="tabpanel" id="mpd-' + uid + '-panel-' + i + '" aria-labelledby="mpd-' + uid + '-tab-' + i + '" aria-hidden="' + (on ? 'false' : 'true') + '" tabindex="' + (on ? '0' : '-1') + '">' + inner + '</div>';
        }).join('');

        var hlHtml = '';
        if (payload.highlight) {
            hlHtml = '<div class="mp-draws-hl">' +
                '<span class="mp-draws-hl-label">' + esc(payload.highlight.label) + '</span>' +
                payload.highlight.names.map(function (n) { return '<p class="mp-draws-hl-name">' + esc(n) + '</p>'; }).join('') +
            '</div>';
        }

        container.innerHTML = '<div class="mp-draws' + (team ? ' is-team' : '') + '" data-draws-id="' + esc(payload.id || '') + '">' +
            '<div class="mp-draws-head">' +
                '<p class="mp-draws-event">' + esc(payload.title) + '</p>' +
                (payload.subtitle ? '<p class="mp-draws-sub">' + esc(payload.subtitle) + '</p>' : '') +
                hlHtml +
            '</div>' +
            '<div class="mp-draws-tabs-wrap">' +
                '<div class="mp-draws-tabs" role="tablist" aria-label="' + esc(L('mp_rounds_aria', '轮次')) + '">' + tabsHtml + '</div>' +
            '</div>' +
            '<div class="mp-draws-viewport">' +
                '<div class="mp-draws-track">' + panelsHtml + '</div>' +
            '</div>' +
        '</div>';

        var wrap = container.querySelector('.mp-draws');
        var tabsEl = container.querySelector('.mp-draws-tabs');
        var indicator = container.querySelector('.mp-draws-indicator');
        var viewport = container.querySelector('.mp-draws-viewport');
        var tabBtns = Array.prototype.slice.call(container.querySelectorAll('.mp-draws-tab'));
        var panels = Array.prototype.slice.call(container.querySelectorAll('.mp-round-panel'));
        var current = active;
        var drag = null;
        var resizeObserver = null;
        var rafPending = false;
        var panelAnimToken = 0;
        var activeAnims = [];
        var lastViewportWidth = viewport ? viewport.clientWidth : 0;

        function positionIndicator(animate) {
            var btn = tabBtns[current];
            if (!btn || !indicator) return;
            if (!animate) indicator.classList.add('no-anim');
            else indicator.classList.remove('no-anim');
            indicator.style.width = btn.offsetWidth + 'px';
            indicator.style.transform = 'translate3d(' + btn.offsetLeft + 'px,0,0)';
            if (!animate) {
                requestAnimationFrame(function () { indicator.classList.remove('no-anim'); });
            }
        }

        function scrollTabIntoView(btn, instant) {
            if (!btn || !tabsEl) return;
            var target = btn.offsetLeft - (tabsEl.clientWidth - btn.offsetWidth) / 2;
            target = Math.max(0, target);
            if (tabsEl.scrollTo) {
                try {
                    tabsEl.scrollTo({ left: target, behavior: (instant || reduceMotion()) ? 'auto' : 'smooth' });
                } catch (e) {
                    tabsEl.scrollLeft = target;
                }
            } else {
                tabsEl.scrollLeft = target;
            }
        }

        function syncAria() {
            tabBtns.forEach(function (b, i) {
                var on = i === current;
                b.classList.toggle('is-active', on);
                b.setAttribute('aria-selected', on ? 'true' : 'false');
                b.setAttribute('tabindex', on ? '0' : '-1');
                b.tabIndex = on ? 0 : -1;
            });
            panels.forEach(function (p, i) {
                var on = i === current;
                p.classList.toggle('is-active', on);
                p.setAttribute('aria-hidden', on ? 'false' : 'true');
                p.setAttribute('tabindex', on ? '0' : '-1');
                p.tabIndex = on ? 0 : -1;
            });
        }

        /* 覆盖式幻灯片：新面板从手势方向盖入，旧面板原地缩放淡出，避免露出被切开的两栏内容 */
        function coverState(progress, dir, width) {
            var p = Math.max(0, Math.min(1, progress || 0));
            return {
                inTransform: 'translate3d(' + (dir * width * (1 - p)) + 'px,0,0) scale(1)',
                outTransform: 'translate3d(0,0,0) scale(' + (1 - 0.016 * p) + ')',
                outOpacity: 1 - 0.68 * p,
                shadow: (dir > 0 ? '-18px 0 36px ' : '18px 0 36px ') + 'rgba(10,10,11,' + (0.12 * Math.min(1, p * 3)) + ')'
            };
        }

        function cancelPanelAnimations() {
            panelAnimToken++;
            activeAnims.forEach(function (a) { try { a.cancel(); } catch (e) {} });
            activeAnims = [];
        }

        function resetPanelVisuals() {
            cancelPanelAnimations();
            panels.forEach(function (p) {
                p.classList.remove('is-entering', 'is-leaving', 'is-drag-in');
                p.style.transform = '';
                p.style.opacity = '';
                p.style.boxShadow = '';
            });
        }

        function measurePanel(index) {
            var p = panels[index];
            return p ? p.offsetHeight : 0;
        }

        function setViewportHeight(index, animate) {
            if (!viewport) return;
            var h = measurePanel(index);
            if (!animate || reduceMotion()) {
                viewport.classList.add('is-sizing');
                viewport.style.height = h + 'px';
                void viewport.offsetHeight;
                viewport.classList.remove('is-sizing');
            } else {
                viewport.classList.remove('is-sizing');
                viewport.style.height = h + 'px';
            }
        }

        function settleInstant() {
            resetPanelVisuals();
            syncAria();
            setViewportHeight(current, false);
        }

        function runPanelAnimations(fromIndex, toIndex, dir, startProgress) {
            var incoming = panels[toIndex];
            var outgoing = panels[fromIndex];
            if (!incoming || !outgoing) {
                settleInstant();
                return;
            }
            if (reduceMotion() || typeof incoming.animate !== 'function' || typeof outgoing.animate !== 'function') {
                settleInstant();
                return;
            }
            var token = panelAnimToken;
            var width = viewport.clientWidth || 1;
            var p0 = Math.max(0, Math.min(1, startProgress || 0));
            var start = coverState(p0, dir, width);
            var endOut = coverState(1, dir, width);
            var shadowSide = dir > 0 ? '-18px 0 36px ' : '18px 0 36px ';
            var duration = Math.round(320 - 130 * p0);
            var easing = 'cubic-bezier(0.22, 1, 0.36, 1)';
            var inAnim = incoming.animate([
                { transform: start.inTransform, boxShadow: shadowSide + 'rgba(10,10,11,0.12)' },
                { transform: 'translate3d(0,0,0) scale(1)', boxShadow: shadowSide + 'rgba(10,10,11,0.12)' }
            ], { duration: duration, easing: easing, fill: 'both' });
            var outAnim = outgoing.animate([
                { transform: start.outTransform, opacity: start.outOpacity },
                { transform: endOut.outTransform, opacity: endOut.outOpacity }
            ], { duration: duration, easing: easing, fill: 'both' });
            activeAnims = [inAnim, outAnim];
            setViewportHeight(toIndex, true);
            Promise.all([inAnim.finished, outAnim.finished]).then(function () {
                if (token !== panelAnimToken) return;
                activeAnims = [];
                inAnim.cancel();
                outAnim.cancel();
                incoming.style.boxShadow = '';
                panels.forEach(function (p, i) {
                    p.classList.remove('is-entering', 'is-leaving', 'is-drag-in');
                    p.classList.toggle('is-active', i === toIndex);
                });
            }).catch(function () {});
        }

        function goTo(index, opts) {
            opts = opts || {};
            index = Math.max(0, Math.min(rounds.length - 1, index));
            if (index === current && !opts.force) return;
            var from = current;
            var dir = index > from ? 1 : -1;
            resetPanelVisuals();
            current = index;
            syncAria();
            positionIndicator(true);
            scrollTabIntoView(tabBtns[current], false);
            var incoming = panels[index];
            var outgoing = panels[from];
            if (from === index || !incoming || !outgoing || reduceMotion() || typeof incoming.animate !== 'function' || typeof outgoing.animate !== 'function') {
                settleInstant();
                return;
            }
            incoming.classList.add('is-entering');
            outgoing.classList.add('is-leaving');
            runPanelAnimations(from, index, dir, 0);
        }

        function onTabClick(e) {
            var btn = e.currentTarget;
            var idx = Number(btn.getAttribute('data-idx'));
            if (!isNaN(idx)) goTo(idx);
        }
        tabBtns.forEach(function (btn, i) {
            btn.setAttribute('data-idx', String(i));
            btn.addEventListener('click', onTabClick);
        });

        function onTabsKeydown(e) {
            var idx = tabBtns.indexOf(document.activeElement);
            if (idx < 0) return;
            var next = null;
            if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (idx + 1) % tabBtns.length;
            else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = (idx - 1 + tabBtns.length) % tabBtns.length;
            else if (e.key === 'Home') next = 0;
            else if (e.key === 'End') next = tabBtns.length - 1;
            if (next != null) {
                e.preventDefault();
                goTo(next);
                try { tabBtns[next].focus({ preventScroll: true }); } catch (err) { tabBtns[next].focus(); }
                scrollTabIntoView(tabBtns[next], false);
            }
        }
        tabsEl.addEventListener('keydown', onTabsKeydown);

        function dragTargetFor(dx) {
            if (dx < 0 && current < rounds.length - 1) return current + 1;
            if (dx > 0 && current > 0) return current - 1;
            return null;
        }

        function applyDragStyle(target, dx) {
            var width = drag.width;
            var cur = panels[current];
            if (target == null) {
                panels.forEach(function (p, i) {
                    if (i === current) return;
                    p.classList.remove('is-drag-in');
                    p.style.transform = '';
                    p.style.opacity = '';
                    p.style.boxShadow = '';
                });
                cur.style.boxShadow = '';
                cur.style.transform = 'translate3d(' + (dx * 0.32) + 'px,0,0)';
                cur.style.opacity = String(1 - Math.min(0.5, Math.abs(dx) / width * 0.5));
                viewport.classList.add('is-sizing');
                viewport.style.height = measurePanel(current) + 'px';
                drag.target = null;
                drag.progress = 0;
                return;
            }
            var dir = target > current ? 1 : -1;
            var p = Math.min(1, Math.abs(dx) / width);
            panels.forEach(function (pEl, i) {
                if (i === target) return;
                pEl.classList.remove('is-drag-in');
                if (i !== current) {
                    pEl.style.transform = '';
                    pEl.style.boxShadow = '';
                }
            });
            var incoming = panels[target];
            var st = coverState(p, dir, width);
            incoming.classList.add('is-drag-in');
            incoming.style.transform = st.inTransform;
            incoming.style.boxShadow = st.shadow;
            cur.style.transform = st.outTransform;
            cur.style.opacity = String(st.outOpacity);
            viewport.classList.add('is-sizing');
            viewport.style.height = Math.max(measurePanel(current), measurePanel(target)) + 'px';
            drag.target = target;
            drag.progress = p;
        }

        function onPointerDown(e) {
            if (e.pointerType === 'mouse' && e.button !== 0) return;
            if (rounds.length <= 1) return;
            settleInstant();
            drag = {
                id: e.pointerId,
                startX: e.clientX,
                startY: e.clientY,
                dx: 0,
                dragging: false,
                width: viewport.clientWidth || 1,
                target: null,
                progress: 0
            };
        }

        function onPointerMove(e) {
            if (!drag || e.pointerId !== drag.id) return;
            var dx = e.clientX - drag.startX;
            var dy = e.clientY - drag.startY;
            if (!drag.dragging) {
                if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
                if (Math.abs(dy) >= Math.abs(dx)) {
                    drag = null;
                    return;
                }
                drag.dragging = true;
                wrap.classList.add('is-swiping');
                try { viewport.setPointerCapture(e.pointerId); } catch (err) {}
            }
            drag.dx = dx;
            applyDragStyle(dragTargetFor(dx), dx);
        }

        function endDrag(e, cancelled) {
            if (!drag || e.pointerId !== drag.id) return;
            var d = drag;
            drag = null;
            try { viewport.releasePointerCapture(e.pointerId); } catch (err) {}
            if (!d.dragging) return;
            wrap.classList.remove('is-swiping');
            var dx = d.dx;
            var target = d.target;
            var progress = d.progress || 0;
            var commit = !cancelled && target != null && (dx < -60 || dx > 60);
            if (commit) {
                var from = current;
                var dir = target > from ? 1 : -1;
                resetPanelVisuals();
                current = target;
                syncAria();
                positionIndicator(true);
                scrollTabIntoView(tabBtns[current], false);
                var incoming = panels[target];
                var outgoing = panels[from];
                if (dir === 0 || reduceMotion() || typeof incoming.animate !== 'function' || typeof outgoing.animate !== 'function') {
                    settleInstant();
                } else {
                    incoming.classList.add('is-entering');
                    outgoing.classList.add('is-leaving');
                    runPanelAnimations(from, target, dir, progress);
                }
                return;
            }
            if (target != null && progress > 0 && !reduceMotion() &&
                typeof panels[target].animate === 'function' && typeof panels[current].animate === 'function') {
                var backIn = panels[target];
                var backOut = panels[current];
                var backDir = target > current ? 1 : -1;
                var width = viewport.clientWidth || d.width || 1;
                var st = coverState(progress, backDir, width);
                var dur = Math.round(150 + 130 * progress);
                var easing = 'cubic-bezier(0.22, 1, 0.36, 1)';
                var inAnim = backIn.animate([
                    { transform: st.inTransform, boxShadow: st.shadow },
                    { transform: 'translate3d(' + (backDir * width) + 'px,0,0) scale(1)', boxShadow: '18px 0 36px rgba(10,10,11,0)' }
                ], { duration: dur, easing: easing, fill: 'both' });
                var outAnim = backOut.animate([
                    { transform: st.outTransform, opacity: st.outOpacity },
                    { transform: 'translate3d(0,0,0) scale(1)', opacity: 1 }
                ], { duration: dur, easing: easing, fill: 'both' });
                activeAnims = [inAnim, outAnim];
                var token = panelAnimToken;
                viewport.classList.remove('is-sizing');
                viewport.style.height = measurePanel(current) + 'px';
                Promise.all([inAnim.finished, outAnim.finished]).then(function () {
                    if (token !== panelAnimToken) return;
                    activeAnims = [];
                    inAnim.cancel();
                    outAnim.cancel();
                    resetPanelVisuals();
                    syncAria();
                    setViewportHeight(current, false);
                }).catch(function () {});
            } else {
                resetPanelVisuals();
                syncAria();
                setViewportHeight(current, false);
            }
        }
        function onPointerUp(e) { endDrag(e, false); }
        function onPointerCancel(e) { endDrag(e, true); }

        viewport.addEventListener('pointerdown', onPointerDown);
        window.addEventListener('pointermove', onPointerMove, { passive: true });
        window.addEventListener('pointerup', onPointerUp);
        window.addEventListener('pointercancel', onPointerCancel);

        function reposition() {
            if (drag) return;
            settleInstant();
            positionIndicator(false);
        }
        function onResize() {
            if (rafPending) return;
            rafPending = true;
            requestAnimationFrame(function () {
                rafPending = false;
                lastViewportWidth = viewport ? viewport.clientWidth : 0;
                reposition();
            });
        }
        window.addEventListener('resize', onResize);
        if (typeof ResizeObserver === 'function') {
            resizeObserver = new ResizeObserver(function () {
                var w = viewport ? viewport.clientWidth : 0;
                if (w === lastViewportWidth) return;
                lastViewportWidth = w;
                onResize();
            });
            resizeObserver.observe(viewport);
        }

        // 初次定位（无动画）
        positionIndicator(false);
        settleInstant();
        scrollTabIntoView(tabBtns[active], true);
        if (document.fonts && document.fonts.ready && typeof document.fonts.ready.then === 'function') {
            document.fonts.ready.then(function () {
                if (!document.body.contains(wrap)) return;
                if (drag) return;
                positionIndicator(false);
                if (!activeAnims.length) setViewportHeight(current, false);
                scrollTabIntoView(tabBtns[current], true);
            }).catch(function () {});
        }

        function cleanup() {
            window.removeEventListener('pointermove', onPointerMove);
            window.removeEventListener('pointerup', onPointerUp);
            window.removeEventListener('pointercancel', onPointerCancel);
            window.removeEventListener('resize', onResize);
            viewport.removeEventListener('pointerdown', onPointerDown);
            tabsEl.removeEventListener('keydown', onTabsKeydown);
            tabBtns.forEach(function (b) { b.removeEventListener('click', onTabClick); });
            if (resizeObserver) { try { resizeObserver.disconnect(); } catch (e) {} }
            cancelPanelAnimations();
        }
        container._mpDrawsCleanup = cleanup;
    }

    var lastDrawsState = null;

    function wrapDrawsViewer() {
        try {
            if (typeof window.initDrawsViewer === 'function' && !window.initDrawsViewer.__mpWrapped) {
                var orig = window.initDrawsViewer;
                var wrapped = function (containerId, draws) {
                    if (isMobile()) {
                        try {
                            renderMobileDraws(containerId, draws);
                            return;
                        } catch (e) {
                            console.error('[mobile-pages] mobile draws render failed', e);
                        }
                    }
                    return orig.apply(this, arguments);
                };
                wrapped.__mpWrapped = true;
                window.initDrawsViewer = wrapped;
            }
        } catch (e) {
            console.error('[mobile-pages] wrap draws viewer failed', e);
        }
    }

    /* ============================================================
       五、i18n 重绘与初始化
       ============================================================ */

    function mobilePagesReapplyI18n() {
        try { ensureDetailHero(); } catch (e) {}
        // 若当前移动对阵表正在展示，按新语言重绘
        try {
            if (lastDrawsState) {
                var c = document.getElementById(lastDrawsState.containerId);
                if (c && c.querySelector('.mp-draws')) {
                    renderMobileDraws(lastDrawsState.containerId, lastDrawsState.draws);
                }
            }
        } catch (e) {}
    }

    window.mobilePagesReapplyI18n = mobilePagesReapplyI18n;
    window.mpRenderMobileNews = renderMobileNews;
    window.mpRenderMobileComp = renderMobileComp;
    window.mpNormalizeDraws = normalizeDraws;
    window.mpRenderMobileDraws = renderMobileDraws;

    wrapListRenderers();
    wrapDetailRenderer();
    wrapDrawsViewer();
    try { ensureDetailHero(); } catch (e) {}

    function init() {
        wrapListRenderers();
        wrapDetailRenderer();
        wrapDrawsViewer();
        try { ensureDetailHero(); } catch (e) {}
        // 若数据已在脚本执行前到达（缓存/同步渲染），补一次移动端渲染
        try {
            if (document.getElementById('mpNewsRoot') && typeof newsData !== 'undefined' && newsData.length) renderMobileNews();
            if (document.getElementById('mpCompRoot') && typeof competitionsData !== 'undefined' && competitionsData.length) renderMobileComp();
        } catch (e) {}
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
