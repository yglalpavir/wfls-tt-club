/* ========================================
   index-plan-c.js - Plan C mobile-portrait homepage runtime
   Only boots on (max-width: 768px) and (orientation: portrait);
   desktop keeps the original index.html page.
   ======================================== */
(function () {
    var mq = window.matchMedia ? window.matchMedia('(max-width: 768px) and (orientation: portrait)') : null;
    if (mq && !mq.matches) {
        window.indexPlanCReapplyI18n = function () {};
        if (mq.addEventListener) {
            mq.addEventListener('change', function (e) {
                if (e.matches) window.location.reload();
            });
        }
        return;
    }

    window.PC_I18N = {
        zh: {
            pc_desktop_club: '乒乓球社',
            pc_brand_cn: '乒乓',
            pc_aria_home: '首页',
            pc_aria_more: '更多页面',
            pc_join: '加入',
            pc_hero_school: '武汉外国语学校',
            pc_hero_title_sr: '乒乓球社',
            pc_hero_title_1: '乒乓',
            pc_hero_title_2: '球社',
            pc_hero_slogan_sr: '挥拍逐梦，旋转青春',
            pc_join_us: '加入我们',
            pc_rankings: '排行榜',
            pc_aria_juggle: '颠球',
            pc_sec_ranking: '排行',
            pc_sec_news: '动态',
            pc_sec_comps: '赛事',
            pc_sec_activities: '活动',
            pc_sec_members: '骨干',
            pc_all: '全部',
            pc_news_dots_aria: '动态翻页',
            pc_news_dot_label: '第 {n} 条',
            pc_rank_label: '第 {rank} 名 {name} {score} 分',
            pc_rank_change_up: '上升 {n} 名',
            pc_rank_change_down: '下降 {n} 名',
            pc_philosophy_sr: '社团理念',
            pc_mani_sr: '健康第一，快乐为本。',
            pc_pillar_1: '精进技术',
            pc_pillar_2: '收获友谊',
            pc_pillar_3: '磨炼心性',
            pc_act_months_1: '4–6月',
            pc_act_months_2: '3–4月',
            pc_act_singles: '单打赛',
            pc_act_team: '团体赛',
            pc_act_top12: '十二强赛',
            pc_act_league: '校队联赛',
            pc_act_points: '个人积分',
            pc_act_friendly: '友谊赛',
            pc_join_heading: '一起<br>打球',
            pc_qq_label: 'QQ 群',
            pc_copy_qq: '复制群号',
            pc_copied: '已复制 ✓',
            pc_signup: '报名',
            pc_qr_alt: 'QQ 群二维码',
            pc_venue: '体育馆三楼',
            pc_footer_rankings: '排行榜',
            pc_footer_comps: '赛事',
            pc_footer_news: '动态',
            pc_footer_rules: '积分规则',
            pc_footer_brand: '武汉外国语学校乒乓球社团',
            pc_footer_egg: '3D 乒乓 ↗',
            pc_footer_school: '武汉外国语学校',
            pc_footer_location: '湖北省武汉市',
            pc_footer_motto: '挥拍逐梦，旋转青春',
            pc_footer_col_club: '社团',
            pc_footer_col_data: '数据',
            pc_footer_col_info: '信息',
            pc_footer_home: '首页',
            pc_footer_members: '社团骨干',
            pc_footer_season_review: '赛季总结',
            pc_footer_data_viz: '数据可视化',
            pc_footer_personal: '个人数据',
            pc_footer_data_scale: '数据规模',
            pc_footer_wtt_rank: 'WTT 排行',
            pc_footer_wtt_viz: 'WTT 数据可视化',
            pc_footer_submit: '提交战绩',
            pc_footer_qa: '常见问题',
            pc_footer_changelog: '更新日志',
            pc_footer_docs: '网站文档',
            pc_footer_umpire: '裁判培训',
            pc_footer_contact: '联系我们',
            pc_footer_philosophy: '社团理念',
            pc_footer_copy: '© 2026 WFLS Table Tennis Club. All rights reserved.',
            pc_footer_github: 'GitHub ↗',
            pc_dock_aria: '主导航',
            pc_dock_home: '首页',
            pc_dock_rank: '排行',
            pc_dock_comps: '赛事',
            pc_dock_news: '动态',
            pc_sheet_join_aria: '加入我们',
            pc_sheet_close_aria: '关闭',
            pc_sheet_join_heading: '一起打球',
            pc_sheet_join_text: '扫码加入社团 QQ 群',
            pc_sheet_venue: '体育馆三楼 · 武汉外国语学校乒乓球馆',
            pc_sheet_qr_alt: '社团QQ群二维码',
            pc_menu_aria: '全站导航',
            pc_menu_heading: '全站导航',
            pc_menu_rank: '积分排行',
            pc_menu_comps: '赛事信息',
            pc_menu_news: '社团动态',
            pc_menu_viz: '数据可视化',
            pc_menu_personal: '个人数据',
            pc_menu_submit: '提交战绩',
            pc_menu_qa: '常见问题 / 规则',
            pc_search_placeholder: '搜索球员、动态、赛事...',
            pc_cancel: '取消',
            pc_search_empty: '没有找到与“{q}”相关的内容',
            pc_search_tag_player: '球员',
            pc_search_tag_news: '动态',
            pc_search_tag_comp: '赛事',
            pc_comp_c6_short: '十二强争冠赛',
            pc_comp_c5_short: '校乒赛单打',
            pc_comp_c4_short: '校乒赛团体',
            pc_comp_c3_short: '三校联赛',
            pc_comp_hl_final4: '四强',
            pc_comp_hl_champion: '冠军',
            pc_comp_hl_cochampion: '并列冠军',
            pc_comp_hl_runnerup: '亚军',
            pc_role_fallback: '社团骨干'
        },
        en: {
            pc_desktop_club: 'TABLE TENNIS',
            pc_brand_cn: 'TT',
            pc_aria_home: 'Home',
            pc_aria_more: 'More pages',
            pc_join: 'Join',
            pc_hero_school: 'Wuhan Foreign Languages School',
            pc_hero_title_sr: 'Table Tennis Club',
            pc_hero_title_1: 'TABLE',
            pc_hero_title_2: 'TENNIS',
            pc_hero_slogan_sr: 'Swing for dreams, spin for youth',
            pc_join_us: 'Join Us',
            pc_rankings: 'Rankings',
            pc_aria_juggle: 'Keep the ball up',
            pc_sec_ranking: 'Rankings',
            pc_sec_news: 'News',
            pc_sec_comps: 'Competitions',
            pc_sec_activities: 'Activities',
            pc_sec_members: 'Core Team',
            pc_all: 'All',
            pc_news_dots_aria: 'News pages',
            pc_news_dot_label: 'News item {n}',
            pc_rank_label: 'Rank {rank}, {name}, {score} points',
            pc_rank_change_up: 'Up {n}',
            pc_rank_change_down: 'Down {n}',
            pc_philosophy_sr: 'Club philosophy',
            pc_mani_sr: 'Health first, joy foremost.',
            pc_pillar_1: 'Sharpen Skills',
            pc_pillar_2: 'Grow Friendships',
            pc_pillar_3: 'Build Character',
            pc_act_months_1: 'APR–JUN',
            pc_act_months_2: 'MAR–APR',
            pc_act_singles: 'Singles',
            pc_act_team: 'Team Event',
            pc_act_top12: 'Top 12',
            pc_act_league: 'School League',
            pc_act_points: 'Player Points',
            pc_act_friendly: 'Friendly Matches',
            pc_join_heading: 'Come<br>Play',
            pc_qq_label: 'QQ Group',
            pc_copy_qq: 'Copy Group ID',
            pc_copied: 'Copied ✓',
            pc_signup: 'Sign Up',
            pc_qr_alt: 'QQ group QR code',
            pc_venue: 'Gymnasium, 3F',
            pc_footer_rankings: 'Rankings',
            pc_footer_comps: 'Competitions',
            pc_footer_news: 'News',
            pc_footer_rules: 'Ranking Rules',
            pc_footer_brand: 'WFLS Table Tennis Club',
            pc_footer_egg: '3D Table Tennis ↗',
            pc_footer_school: 'Wuhan Foreign Languages School',
            pc_footer_location: 'Wuhan, Hubei, China',
            pc_footer_motto: 'Swing for dreams, spin for youth',
            pc_footer_col_club: 'Club',
            pc_footer_col_data: 'Data',
            pc_footer_col_info: 'Information',
            pc_footer_home: 'Home',
            pc_footer_members: 'Core Members',
            pc_footer_season_review: 'Season Review',
            pc_footer_data_viz: 'Data Viz',
            pc_footer_personal: 'Personal Stats',
            pc_footer_data_scale: 'Data Scale',
            pc_footer_wtt_rank: 'WTT Rankings',
            pc_footer_wtt_viz: 'WTT Data Viz',
            pc_footer_submit: 'Submit Results',
            pc_footer_qa: 'Q&A',
            pc_footer_changelog: 'Changelog',
            pc_footer_docs: 'Docs',
            pc_footer_umpire: 'Umpire Training',
            pc_footer_contact: 'Contact',
            pc_footer_philosophy: 'Philosophy',
            pc_footer_copy: '© 2026 WFLS Table Tennis Club. All rights reserved.',
            pc_footer_github: 'GitHub ↗',
            pc_dock_aria: 'Main navigation',
            pc_dock_home: 'Home',
            pc_dock_rank: 'Rank',
            pc_dock_comps: 'Events',
            pc_dock_news: 'News',
            pc_sheet_join_aria: 'Join us',
            pc_sheet_close_aria: 'Close',
            pc_sheet_join_heading: 'Play Together',
            pc_sheet_join_text: 'Scan to join the club QQ group',
            pc_sheet_venue: 'Gymnasium 3F · WFLS Table Tennis Hall',
            pc_sheet_qr_alt: 'Club QQ group QR code',
            pc_menu_aria: 'Site navigation',
            pc_menu_heading: 'Site Navigation',
            pc_menu_rank: 'Rankings',
            pc_menu_comps: 'Competitions',
            pc_menu_news: 'News',
            pc_menu_viz: 'Data Visualization',
            pc_menu_personal: 'Personal Stats',
            pc_menu_submit: 'Submit Results',
            pc_menu_qa: 'Q&A / Rules',
            pc_search_placeholder: 'Search players, news, competitions...',
            pc_cancel: 'Cancel',
            pc_search_empty: 'No results for “{q}”',
            pc_search_tag_player: 'Player',
            pc_search_tag_news: 'News',
            pc_search_tag_comp: 'Competition',
            pc_comp_c6_short: 'Top-12 Championship',
            pc_comp_c5_short: 'Singles Championship',
            pc_comp_c4_short: 'Team Championship',
            pc_comp_c3_short: 'Three-School League',
            pc_comp_hl_final4: 'Final Four',
            pc_comp_hl_champion: 'Champion',
            pc_comp_hl_cochampion: 'Co-Champions',
            pc_comp_hl_runnerup: 'Runner-up',
            pc_role_fallback: 'Core Member'
        }
    };

    (function(){
        var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        function clamp(v, lo, hi) {
            if (lo === undefined) lo = 0;
            if (hi === undefined) hi = 1;
            return Math.min(hi, Math.max(lo, v));
        }
        function lerp(a, b, t) { return a + (b - a) * t; }
        function easeOutCubic(t) { return 1 - Math.pow(1 - clamp(t), 3); }
        function monthDay(iso) {
            var s = String(iso || '');
            return s.length >= 10 ? (s.slice(5, 7) + '.' + s.slice(8, 10)) : s;
        }
        function yearOf(iso) { return String(iso || '').slice(0, 4); }

        function pcLang() {
            try {
                if (typeof currentLang !== 'undefined' && currentLang === 'en') return 'en';
            } catch (e) {}
            return document.documentElement.lang === 'en' ? 'en' : 'zh';
        }
        function pcT(key, vars) {
            var lang = pcLang();
            var dict = window.PC_I18N[lang] || window.PC_I18N.zh;
            var val = dict[key];
            if (val == null) val = window.PC_I18N.zh[key];
            if (val == null) {
                try {
                    var common = (typeof i18n !== 'undefined' && i18n[lang]) || {};
                    val = common[key];
                } catch (e) {}
            }
            if (val == null) val = key;
            if (vars) {
                val = String(val).replace(/\{(\w+)\}/g, function(m, k){
                    return vars[k] != null ? String(vars[k]) : m;
                });
            }
            return String(val);
        }
        function applyPlanCStaticI18n() {
            var lang = pcLang();
            var dict = window.PC_I18N[lang] || window.PC_I18N.zh;
            document.querySelectorAll('[data-i18n]').forEach(function(el){
                var k = el.getAttribute('data-i18n');
                if (k && k.indexOf('pc_') === 0 && dict[k] != null) el.innerHTML = dict[k];
            });
            var attrs = [
                ['data-i18n-aria', 'aria-label'],
                ['data-i18n-title', 'title'],
                ['data-i18n-alt', 'alt'],
                ['data-i18n-placeholder', 'placeholder'],
                ['data-i18n-content', 'content']
            ];
            attrs.forEach(function(pair){
                document.querySelectorAll('[' + pair[0] + ']').forEach(function(el){
                    var k = el.getAttribute(pair[0]);
                    if (k && k.indexOf('pc_') === 0 && dict[k] != null) el.setAttribute(pair[1], dict[k]);
                });
            });
        }

        /* ---------- Generative Bauhaus Avatar (exact port of shapes.tsx) ---------- */
        var AVA_PALETTE = [
            ['#0b3be6', '#ffffff', '#0a0a0b'],
            ['#0a0a0b', '#0b3be6', '#ffffff'],
            ['#0b3be6', '#0a0a0b', '#ffffff'],
            ['#0a0a0b', '#ffffff', '#0b3be6'],
            ['#ffffff', '#0b3be6', '#0a0a0b']
        ];
        function bauhausAvatar(seed) {
            var a = (Number(seed) || 1) * 2654435761;
            function rnd() {
                a |= 0;
                a = (a + 0x6d2b79f5) | 0;
                var t = Math.imul(a ^ (a >>> 15), 1 | a);
                t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
                return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
            }
            var pal = AVA_PALETTE[Math.floor(rnd() * AVA_PALETTE.length)];
            var accentAt = Math.floor(rnd() * 4);
            var out = '<svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect width="100" height="100" fill="' + pal[0] + '"/>';
            for (var i = 0; i < 4; i++) {
                var x = (i % 2) * 50, y = Math.floor(i / 2) * 50;
                var kind = Math.floor(rnd() * 4), turn = Math.floor(rnd() * 4) * 90;
                var col = i === accentAt ? pal[2] : pal[1];
                var shape = kind === 0 ? '<path d="M0 0A50 50 0 0 1 50 50H0Z"/>'
                    : kind === 1 ? '<circle cx="25" cy="25" r="25"/>'
                    : kind === 2 ? '<path d="M0 50V0L50 50Z"/>'
                    : '<path d="M0 0a25 25 0 0 0 50 0Z"/>';
                out += '<g transform="translate(' + x + ' ' + y + ') rotate(' + turn + ' 25 25)" fill="' + col + '">' + shape + '</g>';
            }
            return out + '</svg>';
        }

        function shapeSvg(kind) {
            if (kind === 'square') return '<svg viewBox="0 0 100 100" fill="currentColor"><rect width="100" height="100"/></svg>';
            if (kind === 'triangle') return '<svg viewBox="0 0 100 100" fill="currentColor"><path d="M50 0 100 100H0Z"/></svg>';
            if (kind === 'half') return '<svg viewBox="0 0 100 100" fill="currentColor"><path d="M0 50a50 50 0 0 1 100 0Z"/></svg>';
            return '<svg viewBox="0 0 100 100" fill="currentColor"><circle cx="50" cy="50" r="50"/></svg>';
        }

        var ARROW_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path d="M4 12h16M13 5l7 7-7 7"/></svg>';

        /* ---------- 1. Hero: 颠球物理 + 蓝球扩张转场 (exact port of Hero.tsx) ---------- */
        var heroSection = document.getElementById('pcHome');
        var heroStage = document.getElementById('pcHeroStage');
        var heroAnchor = document.getElementById('pcHeroBallAnchor');
        var heroBlue = document.getElementById('pcHeroBlueLayer');
        var heroHit = document.getElementById('pcHeroBallHit');
        var heroHead = document.getElementById('pcHeroHead');
        var heroCtas = document.getElementById('pcHeroCtas');
        var heroPaddleG = document.getElementById('pcHeroPaddleG');
        var heroCornerG = document.getElementById('pcHeroCornerG');
        var heroCountWrap = document.getElementById('pcHeroCountWrap');
        var sloganWrap = document.getElementById('pcSloganWrap');
        var sloganWall = document.getElementById('pcSloganWall');
        var sloganBall = document.getElementById('pcSloganBall');
        var sloganChars = Array.prototype.slice.call(document.querySelectorAll('.sl-char'));

        var GRAVITY = 2400, KICK = 880, GROW_END = 0.4;
        var geo = { x: 0, y: 0, r: 0, w: 390, h: 800 };
        var ballBody = { y: 0, v: 0, air: false, played: false, idle: 0 };
        var squash = 0, appear = 0, startTs = 0, lastTs = 0;
        var heroP = 0, juggleCount = 0, countResetTimer = null;

        function measureHeroGeo() {
            var x = 0, y = 0, node = heroAnchor;
            while (node && node !== heroStage) {
                x += node.offsetLeft;
                y += node.offsetTop;
                node = node.offsetParent;
            }
            var r = heroAnchor.offsetWidth / 2;
            geo = { x: x + r, y: y + r, r: r, w: heroStage.offsetWidth, h: heroStage.offsetHeight };
            heroBlue.style.visibility = 'visible';
        }
        measureHeroGeo();
        window.addEventListener('resize', measureHeroGeo);
        if (typeof ResizeObserver === 'function') {
            new ResizeObserver(measureHeroGeo).observe(heroStage);
            new ResizeObserver(measureHeroGeo).observe(heroAnchor);
        }

        function heroRadiusAt(p) {
            var t = clamp(p / GROW_END);
            var far = Math.hypot(Math.max(geo.x, geo.w - geo.x), Math.max(geo.y, geo.h - geo.y)) + 32;
            return geo.r + (far - geo.r) * Math.pow(t, 2.1);
        }

        function readSectionProgress(sec, sticky) {
            var rect = sec.getBoundingClientRect();
            var span = Math.max(1, sec.offsetHeight - sticky.offsetHeight);
            return clamp(-rect.top / span, 0, 1);
        }

        function kickHeroBall() {
            if (heroP >= 0.03) return;
            clearTimeout(countResetTimer);
            juggleCount = ballBody.played ? juggleCount + 1 : 1;
            ballBody.played = true;
            ballBody.air = true;
            ballBody.v = KICK - Math.min(ballBody.y, 160) * 1.4;
            heroCountWrap.innerHTML = '<span class="num hero-count-num" style="animation:pop-in 0.35s var(--ease-spring)">' + juggleCount + '</span>';
            try { navigator.vibrate && navigator.vibrate(8); } catch (e) {}
        }
        heroHit.addEventListener('pointerdown', function(e){ e.preventDefault(); kickHeroBall(); });
        heroHit.addEventListener('keydown', function(e){
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); kickHeroBall(); }
        });

        /* ---------- 2. TopBar 色调自适应 (exact port of TopBar.tsx) ---------- */
        var topbar = document.getElementById('pcTopbar');
        var navSections = Array.prototype.slice.call(document.querySelectorAll('[data-nav]'));
        function checkTopBar() {
            topbar.dataset.scrolled = window.scrollY > 6 ? '1' : '0';
            var probe = 28, tone = 'paper';
            for (var i = 0; i < navSections.length; i++) {
                var rect = navSections[i].getBoundingClientRect();
                var val = navSections[i].dataset.nav;
                if (rect.top <= probe && rect.bottom > probe && (val === 'ink' || val === 'blue' || val === 'paper')) {
                    tone = val;
                }
            }
            topbar.dataset.tone = tone;
        }

        /* ---------- 3. 其他滚动驱动：NewsRail / CompStack / Manifesto / Join ---------- */
        var newsRail = document.getElementById('pcNewsRail');
        var compStack = document.getElementById('pcCompStack');
        var maniQuote = document.getElementById('pcManiQuote');
        var maniChars = Array.prototype.slice.call(document.querySelectorAll('.mani-char'));
        var joinSec = document.getElementById('pcJoinSection');
        var joinHalves = document.getElementById('pcJoinHalves');
        var joinBall = document.getElementById('pcJoinBall');

        var ZH_SLOGAN_HTML = sloganWall.innerHTML;
        var ZH_MANI_HTML = maniQuote.innerHTML;

        /* IntersectionObserver: 领奖台升起 + 元素入场动画 */
        var io = new IntersectionObserver(function(entries){
            entries.forEach(function(en){
                if (!en.isIntersecting) return;
                en.target.classList.add('in');
                if (en.target.id === 'pcPodium') animatePodiumCountUp();
                io.unobserve(en.target);
            });
        }, { rootMargin: '0px 0px -8% 0px', threshold: 0.15 });

        document.querySelectorAll('[data-reveal]').forEach(function(el){ io.observe(el); });

        var podiumCounted = false;
        function animatePodiumCountUp() {
            if (podiumCounted || reduced) return;
            podiumCounted = true;
            document.querySelectorAll('.pod-score[data-val]').forEach(function(el){
                var target = Number(el.dataset.val) || 0;
                var t0 = performance.now(), dur = 1200;
                function step(now) {
                    var k = easeOutCubic((now - t0) / dur);
                    el.textContent = String(Math.round(target * k));
                    if (k < 1) requestAnimationFrame(step);
                    else el.textContent = String(target);
                }
                requestAnimationFrame(step);
            });
        }

        /* 主 rAF 循环：Hero 颠球/扩张 + 全部滚动视差 */
        function frame(ts) {
            if (!startTs) startTs = ts;
            var elapsed = (ts - startTs) / 1000;
            var dt = lastTs ? Math.min(0.034, (ts - lastTs) / 1000) : 0.016;
            lastTs = ts;

            /* Hero 弹簧出现 */
            if (reduced) appear = 1;
            else if (elapsed > 0.52) appear = easeOutCubic((elapsed - 0.52) / 0.48);

            heroP = readSectionProgress(heroSection, heroStage);
            var p = heroP;

            /* 颠球物理 + 2.6s 闲置轻跳 */
            if (!reduced) {
                if (!ballBody.air) {
                    ballBody.idle += dt;
                    if (ballBody.idle > 2.6 && p < 0.02) {
                        ballBody.idle = 0;
                        ballBody.air = true;
                        ballBody.v = 340;
                    }
                } else {
                    ballBody.v -= GRAVITY * dt;
                    ballBody.y += ballBody.v * dt;
                    if (ballBody.y <= 0) {
                        ballBody.y = 0;
                        squash = Math.min(1, Math.abs(ballBody.v) / 900);
                        if (ballBody.played) {
                            ballBody.played = false;
                            clearTimeout(countResetTimer);
                            countResetTimer = setTimeout(function(){
                                juggleCount = 0;
                                heroCountWrap.innerHTML = '';
                            }, 1400);
                        }
                        if (Math.abs(ballBody.v) > 300) ballBody.v = -ballBody.v * 0.34;
                        else { ballBody.v = 0; ballBody.air = false; ballBody.idle = 0; }
                    }
                }
                if (squash > 0.002) squash *= Math.pow(0.0008, dt);
                else squash = 0;
            }

            var rest = 1 - clamp((p / GROW_END) * 6);
            var r = heroRadiusAt(p) * (rest > 0.5 ? Math.max(0.01, appear) : 1);
            var sq = squash * rest;
            var rx = r * (1 + 0.2 * sq);
            var ry = r * (1 - 0.2 * sq);
            var cy = geo.y - ballBody.y * rest + r * 0.2 * sq;
            var clip = 'ellipse(' + rx.toFixed(1) + 'px ' + ry.toFixed(1) + 'px at ' + geo.x.toFixed(1) + 'px ' + cy.toFixed(1) + 'px)';
            heroBlue.style.clipPath = clip;
            heroBlue.style.webkitClipPath = clip;

            var hitR = geo.r + 20;
            heroHit.style.left = (geo.x - hitR).toFixed(1) + 'px';
            heroHit.style.top = (geo.y - ballBody.y * rest - hitR).toFixed(1) + 'px';
            heroHit.style.width = (hitR * 2).toFixed(1) + 'px';
            heroHit.style.height = (hitR * 2).toFixed(1) + 'px';
            heroHit.style.pointerEvents = p < 0.03 ? 'auto' : 'none';
            heroBlue.setAttribute('aria-hidden', p < 0.25 ? 'true' : 'false');
            heroBlue.classList.toggle('is-scene2', p >= 0.35);

            heroHead.style.transform = 'translateY(' + (-90 * clamp(p / 0.3)).toFixed(1) + 'px)';
            heroHead.style.opacity = clamp(1 - p / 0.26).toFixed(3);
            heroPaddleG.setAttribute('transform', 'translate(' + (-150 * clamp(p / 0.34)).toFixed(1) + ' 0) rotate(' + (-70 * clamp(p / 0.34)).toFixed(1) + ' 148 128)');
            heroCornerG.setAttribute('transform', 'translate(' + (140 * clamp(p / 0.3)).toFixed(1) + ' 0)');

            heroCtas.style.opacity = clamp(1 - p / 0.1).toFixed(3);
            heroCtas.style.transform = 'translateY(' + (30 * clamp(p / 0.12)).toFixed(1) + 'px)';
            heroCtas.style.pointerEvents = p < 0.06 ? 'auto' : 'none';

            /* Hero 蓝球触及左上顶栏时切 TopBar 蓝调 */
            if (p > 0.08 && p < 0.96 && r > Math.hypot(geo.x * 0.85, geo.y - 28)) {
                heroStage.dataset.nav = 'blue';
            } else {
                heroStage.dataset.nav = 'paper';
            }

            /* Scene 2 逐字排印 */
            var sExit = p > 0.86 ? -60 * clamp((p - 0.86) / 0.14) : 0;
            sloganWrap.style.transform = 'translateY(' + sExit.toFixed(1) + 'px)';
            sloganChars.forEach(function(ch){
                var from = Number(ch.dataset.from), to = Number(ch.dataset.to);
                var t = easeOutCubic((p - from) / Math.max(0.01, to - from));
                ch.style.opacity = clamp(t / 0.6).toFixed(3);
                if (ch.dataset.spin === '1') {
                    ch.style.transform = 'rotate(' + (-270 * (1 - t)).toFixed(1) + 'deg) scale(' + (0.2 + 0.8 * t).toFixed(3) + ')';
                } else {
                    ch.style.transform = 'translateY(' + (55 * (1 - t)).toFixed(1) + '%)';
                }
            });
            var bY = -140;
            if (p >= 0.7) bY = 0;
            else if (p > 0.44) {
                if (p < 0.54) bY = lerp(-140, 0, (p - 0.44) / 0.10);
                else if (p < 0.60) bY = lerp(0, -38, (p - 0.54) / 0.06);
                else if (p < 0.66) bY = lerp(-38, 0, (p - 0.60) / 0.06);
                else bY = 0;
            }
            if (sloganBall) {
                sloganBall.style.opacity = clamp((p - 0.42) / 0.04).toFixed(3);
                sloganBall.style.transform = 'translateY(' + bY.toFixed(1) + '%)';
            }

            /* NewsRail 卡片缩放 + 几何图形随横滑旋转 */
            if (newsRail && newsRail.children.length) {
                var rW = newsRail.clientWidth;
                var sx = newsRail.scrollLeft;
                var best = 0, bestD = Infinity;
                Array.prototype.forEach.call(newsRail.children, function(wrap, i){
                    var center = wrap.offsetLeft + wrap.offsetWidth / 2;
                    var d = Math.abs(center - (sx + rW / 2));
                    if (d < bestD) { bestD = d; best = i; }
                    var off = clamp((center - (sx + rW / 2)) / Math.max(1, rW), -1, 1);
                    if (i === 0 && sx < 4) off = 0;
                    wrap.style.transform = 'scale(' + (1 - Math.abs(off) * 0.09).toFixed(4) + ')';
                    var sh = wrap.querySelector('.nc-shape');
                    if (sh) sh.style.transform = 'rotate(' + (off * 110).toFixed(1) + 'deg)';
                });
                if (sx >= newsRail.scrollWidth - rW - 4) best = newsRail.children.length - 1;
                var dots = document.querySelectorAll('#pcNewsDots .news-dot');
                dots.forEach(function(d, idx){
                    d.classList.toggle('active', idx === best);
                    d.setAttribute('aria-selected', idx === best ? 'true' : 'false');
                });
            }

            /* CompetitionStack 卡片黏性堆叠缩放 + 遮暗（仅在被下一张卡盖住时退后） */
            if (compStack && compStack.children.length) {
                var cards = compStack.children;
                var total = cards.length;
                for (var ci = 0; ci < total; ci++) {
                    var cur = cards[ci];
                    var scale = 1, shade = 0;
                    if (ci < total - 1) {
                        var nextR = cards[ci + 1].getBoundingClientRect();
                        var curR = cur.getBoundingClientRect();
                        var cov = curR.height > 0 ? clamp(1 - (nextR.top - curR.top) / curR.height, 0, 1) : 0;
                        if (nextR.top < window.innerHeight) {
                            scale = 1 - 0.045 * cov;
                            shade = 0.45 * cov;
                        }
                    }
                    var scaleEl = cur.querySelector('.comp-card-scale');
                    var shadeEl = cur.querySelector('.comp-card-shade');
                    if (scaleEl) scaleEl.style.transform = 'scale(' + scale.toFixed(4) + ')';
                    if (shadeEl) shadeEl.style.opacity = shade.toFixed(3);
                }
            }

            /* Manifesto 逐字显墨 */
            if (maniQuote) {
                var mRect = maniQuote.getBoundingClientRect();
                var vh2 = window.innerHeight || 844;
                var mp = clamp((vh2 * 0.85 - mRect.top) / Math.max(1, vh2 * 0.4 + mRect.height));
                maniChars.forEach(function(ch, idx){
                    var start = idx / Math.max(1, maniChars.length);
                    var op = clamp(0.1 + 0.9 * ((mp - start) * maniChars.length));
                    ch.style.opacity = op.toFixed(3);
                });
            }

            /* JoinSection 裁切展开 + 白球双弹 + 半圆旋转 */
            var jRect = joinSec.getBoundingClientRect();
            var jp = clamp((vh2 - jRect.top) / Math.max(1, vh2));
            var jInset = jp < 0.85 ? lerp(18, 0, clamp((jp - 0.15) / 0.7)) : 0;
            joinSec.style.clipPath = 'inset(0 ' + jInset.toFixed(1) + 'px 0 ' + jInset.toFixed(1) + 'px)';
            joinHalves.style.transform = 'rotate(' + lerp(-120, 0, jp).toFixed(1) + 'deg)';
            var jbY = -220;
            if (jp >= 0.85) jbY = 0;
            else if (jp > 0.2) {
                if (jp < 0.55) jbY = lerp(-220, 0, (jp - 0.2) / 0.35);
                else if (jp < 0.7) jbY = lerp(0, -60, (jp - 0.55) / 0.15);
                else jbY = lerp(-60, 0, (jp - 0.7) / 0.15);
            }
            joinBall.style.transform = 'translateY(' + jbY.toFixed(1) + 'px)';

            checkTopBar();
            requestAnimationFrame(frame);
        }
        requestAnimationFrame(frame);

        /* ---------- 4. Shared data + rendering ---------- */
        var pcState = { rankingTop: [], newsAll: [], compsAll: [], visiblePlayers: [] };

        function renderAnimatedType() {
            var lang = pcLang();
            if (lang === 'en') {
                sloganWall.classList.add('slogan-en');
                sloganWall.innerHTML =
                    '<div class="sl-row"><span class="sl-line"><span class="sl-char" data-from="0.30" data-to="0.45">SWING</span></span><span class="sl-ball" id="pcSloganBall"></span></div>' +
                    '<div class="sl-row end"><span class="sl-line"><span class="sl-char" data-from="0.37" data-to="0.50">DREAM</span></span></div>' +
                    '<div class="sl-row start"><span class="sl-line"><span class="sl-char" data-from="0.47" data-to="0.64" data-spin="1">SPIN</span></span></div>' +
                    '<div class="sl-row end"><span class="sl-line"><span class="sl-char" data-from="0.58" data-to="0.78">YOUTH</span></span></div>';
                maniQuote.classList.add('mani-en');
                var enLine = function(text) {
                    return Array.prototype.map.call(text, function(ch){
                        return '<span class="mani-char">' + (ch === ' ' ? '&nbsp;' : escapeHtml(ch)) + '</span>';
                    }).join('');
                };
                maniQuote.innerHTML = '<span class="sr-only">' + escapeHtml(pcT('pc_mani_sr')) + '</span>' +
                    '<span aria-hidden="true" class="mani-line">' + enLine('Health First,') + '</span>' +
                    '<span aria-hidden="true" class="mani-line blue">' + enLine('Joy Foremost.') + '</span>';
            } else {
                sloganWall.classList.remove('slogan-en');
                sloganWall.innerHTML = ZH_SLOGAN_HTML;
                maniQuote.classList.remove('mani-en');
                maniQuote.innerHTML = ZH_MANI_HTML;
            }
            sloganChars = Array.prototype.slice.call(sloganWall.querySelectorAll('.sl-char'));
            sloganBall = document.getElementById('pcSloganBall');
            maniChars = Array.prototype.slice.call(maniQuote.querySelectorAll('.mani-char'));
        }

        function withRankChanges(curRows, prevRows, isInitial) {
            var cur = assignTiedRanks(curRows || []);
            if (!prevRows || isInitial) {
                return cur.map(function(p){ return Object.assign({}, p, { change: 0, changeType: 'new' }); });
            }
            var prevRank = {}, prevScore = {};
            assignTiedRanks(prevRows).forEach(function(p){
                prevRank[p['姓名']] = p.rank;
                prevScore[p['姓名']] = Number(p['当前积分']) || 0;
            });
            return cur.map(function(p){
                var name = p['姓名'];
                var pr = prevRank[name];
                var change = pr == null ? 0 : (pr - p.rank);
                var ct = pr == null ? 'new' : (change > 0 ? 'up' : (change < 0 ? 'down' : 'same'));
                return Object.assign({}, p, { change: change, changeType: ct });
            });
        }

        function localizePlayerName(name, rawName) {
            if (pcLang() !== 'en') return rawName || name;
            var out = typeof playerDisplayName === 'function' ? playerDisplayName(name) : name;
            if (/[\u4e00-\u9fff]/.test(out) && window.pinyinPro && typeof window.pinyinPro.pinyin === 'function') {
                try {
                    var arr = window.pinyinPro.pinyin(name, { toneType: 'none', type: 'array' });
                    if (Array.isArray(arr) && arr.length) {
                        out = arr.map(function(s){ s = String(s); return s ? s.charAt(0).toUpperCase() + s.slice(1) : ''; }).join(' ');
                    }
                } catch (e) {}
            }
            if (/[\u4e00-\u9fff]/.test(out)) out = out.replace(/[\u4e00-\u9fff]+/g, 'Player');
            return out;
        }

        function renderRankings() {
            var top = pcState.rankingTop;
            var podium = document.getElementById('pcPodium');
            var rowsEl = document.getElementById('pcRankRows');
            if (!podium || !rowsEl) return;
            var cols = [
                { p: top[1], cls: 'pod-2' },
                { p: top[0], cls: 'pod-1' },
                { p: top[2], cls: 'pod-3' }
            ];
            podium.innerHTML = cols.map(function(c){
                if (!c.p) return '<span></span>';
                var href = c.p.href;
                var displayName = localizePlayerName(c.p.rawName, c.p.displayName);
                var label = pcT('pc_rank_label', { rank: c.p.rank, name: displayName, score: c.p.score });
                return '<a href="' + escapeHtml(href) + '" class="pod-col ' + c.cls + ' press" aria-label="' + escapeHtml(label) + '">' +
                    '<span class="pod-info"><span class="display pod-name">' + escapeHtml(displayName) + '</span>' +
                    '<span class="num pod-score" data-val="' + c.p.score + '">' + c.p.score + '</span></span>' +
                    '<span class="num pod-num">' + c.p.rank + '</span></a>';
            }).join('');
            if (top.length) io.observe(podium);

            rowsEl.innerHTML = top.slice(3, 6).map(function(p){
                var deltaHtml = '<span class="rr-delta" aria-hidden="true"></span>';
                if (p.change) {
                    var up = p.change > 0;
                    var n = Math.abs(p.change);
                    var label = pcT(up ? 'pc_rank_change_up' : 'pc_rank_change_down', { n: n });
                    deltaHtml = '<span class="rr-delta ' + (up ? 'up' : 'down') + '" aria-label="' + escapeHtml(label) + '">' +
                        '<svg viewBox="0 0 10 10" fill="currentColor" aria-hidden="true"><path d="M5 1 9 9H1Z"/></svg>' +
                        (up ? '+' : '-') + n + '</span>';
                }
                var displayName = localizePlayerName(p.rawName, p.displayName);
                return '<li><a href="' + escapeHtml(p.href) + '" class="rank-row press">' +
                    '<span class="num rr-rank">' + p.rank + '</span>' +
                    '<span class="rr-name">' + escapeHtml(displayName) + '</span>' +
                    '<span class="num rr-score">' + p.score + '</span>' +
                    deltaHtml + '</a></li>';
            }).join('');
        }

        var TAG_SHAPE = { notice: 'square', match: 'circle', daily: 'half', training: 'triangle' };

        function renderNews() {
            var list = pcState.newsAll.slice(0, 6);
            var rail = document.getElementById('pcNewsRail');
            var dots = document.getElementById('pcNewsDots');
            if (!rail || !dots) return;
            rail.innerHTML = list.map(function(item, i){
                var blue = i % 2 === 0;
                var href = 'detail.html?type=news&id=' + encodeURIComponent(item.id);
                var title = (typeof contentField === 'function') ? contentField(item, 'title') : item.title;
                return '<div class="news-card-wrap"><a href="' + href + '" class="news-card ' + (blue ? 'blue' : 'paper') + ' press">' +
                    '<span class="num nc-date">' + escapeHtml(monthDay(item.date)) + '</span>' +
                    '<h3 class="display nc-title">' + escapeHtml(title) + '</h3>' +
                    '<span class="nc-shape">' + shapeSvg(TAG_SHAPE[item.tag] || 'circle') + '</span>' +
                    '<span class="nc-arrow">' + ARROW_SVG + '</span></a></div>';
            }).join('');
            dots.innerHTML = list.map(function(item, i){
                var label = pcT('pc_news_dot_label', { n: i + 1 });
                return '<button type="button" class="news-dot' + (i === 0 ? ' active' : '') + '" role="tab" aria-selected="' + (i === 0 ? 'true' : 'false') + '" aria-label="' + escapeHtml(label) + '" data-idx="' + i + '"><span></span></button>';
            }).join('');
        }

        var PC_COMP_META = {
            c6: { shortKey: 'pc_comp_c6_short', hlKey: 'pc_comp_hl_final4', names: ['任安喆', '任峻贤', '姜子润', '付大卫'] },
            c5: { shortKey: 'pc_comp_c5_short', hlKey: 'pc_comp_hl_champion', names: ['任峻贤'] },
            c4: { shortKey: 'pc_comp_c4_short', hlKey: 'pc_comp_hl_cochampion', names: ['魏罗瑞 陈瑜萱 王成悦', '祁子傲 李南熠 丁瑞 张书行'] },
            c3: { shortKey: 'pc_comp_c3_short', hlKey: 'pc_comp_hl_runnerup', names: ['祁子傲 任峻贤 付大卫'] }
        };
        var DECOR_KIND = { blue: 'trio', ink: 'circle', tint: 'halves' };
        function compDecorSvg(kind) {
            if (kind === 'trio') return '<svg class="cc-decor" viewBox="0 0 100 100" fill="currentColor" aria-hidden="true"><circle cx="50" cy="24" r="23"/><circle cx="24" cy="72" r="23"/><circle cx="76" cy="72" r="23"/></svg>';
            if (kind === 'halves') return '<svg class="cc-decor" viewBox="0 0 100 100" fill="currentColor" aria-hidden="true"><path d="M0 0a50 50 0 0 1 0 100Z"/><path d="M100 0a50 50 0 0 0 0 100Z"/></svg>';
            return '<svg class="cc-decor" viewBox="0 0 100 100" fill="currentColor" aria-hidden="true"><circle cx="50" cy="50" r="50"/></svg>';
        }
        function coverOfComp(item) {
            var media = Array.isArray(item.media) ? item.media : [];
            for (var i = 0; i < media.length; i++) {
                var m = media[i];
                var src = typeof m === 'string' ? m : (m && m.src);
                var type = m && m.type;
                if (src && (type === 'image' || /\.(png|jpe?g|webp|gif|svg)(\?|$)/i.test(src))) return src;
            }
            return '';
        }
        function localizeCompName(str) {
            return String(str || '').split(/\s+/).filter(Boolean).map(function(name){
                return localizePlayerName(name);
            }).join(' ');
        }

        function compFallbackCover() {
            var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 1000">' +
                '<rect width="800" height="1000" fill="#fff"/>' +
                '<circle cx="620" cy="235" r="235" fill="#000"/>' +
                '<circle cx="620" cy="235" r="108" fill="#fff"/>' +
                '<rect x="0" y="480" width="800" height="36" fill="#000"/>' +
                '<rect x="0" y="560" width="800" height="14" fill="#000"/>' +
                '<path d="M0 1000 L330 670 L330 1000 Z" fill="#000"/>' +
                '<circle cx="112" cy="675" r="58" fill="#000"/>' +
                '<rect x="560" y="740" width="200" height="200" fill="#000"/>' +
                '<circle cx="660" cy="840" r="68" fill="#fff"/>' +
                '</svg>';
            return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
        }

        function renderComps() {
            var list = pcState.compsAll.slice(0, 4);
            var stack = document.getElementById('pcCompStack');
            if (!stack) return;
            stack.innerHTML = list.map(function(item, i){
                var meta = PC_COMP_META[item.id];
                var cover = coverOfComp(item) || compFallbackCover(item);
                var tone = 'photo';
                var href = 'detail.html?type=competition&id=' + encodeURIComponent(item.id);
                var bgHtml = '<div class="cc-photo-bg"><div class="duotone"><img src="' + escapeHtml(cover) + '" alt="" data-comp-id="' + escapeHtml(item.id) + '"></div></div><div class="cc-photo-grad"></div>';
                var title = meta ? pcT(meta.shortKey) : ((typeof contentField === 'function') ? contentField(item, 'title') : item.title);
                var hlHtml = '';
                if (meta && meta.names && meta.names.length) {
                    var names = meta.names.map(localizeCompName);
                    var teams = names.some(function(n){ return n.indexOf(' ') >= 0; });
                    var inner = teams
                        ? '<div class="display cc-hl-teams">' + names.map(function(n){ return '<p>' + escapeHtml(n) + '</p>'; }).join('') + '</div>'
                        : names.length === 1
                            ? '<p class="display cc-hl-single">' + escapeHtml(names[0]) + '</p>'
                            : '<div class="display cc-hl-grid">' + names.map(function(n){ return '<p>' + escapeHtml(n) + '</p>'; }).join('') + '</div>';
                    hlHtml = '<div><p class="cc-hl-label">' + escapeHtml(pcT(meta.hlKey)) + '</p>' + inner + '</div>';
                }
                return '<div class="comp-sticky" style="top:' + (68 + i * 14) + 'px"><div class="comp-card-scale">' +
                    '<a href="' + href + '" class="comp-card ' + tone + ' press">' + bgHtml +
                    '<div class="cc-top"><p class="num cc-year">' + escapeHtml(yearOf(item.date)) + '</p><p class="num cc-md">' + escapeHtml(monthDay(item.date)) + '</p></div>' +
                    '<div class="cc-bottom">' + hlHtml + '<div class="cc-foot"><h3 class="display cc-title">' + escapeHtml(title) + '</h3><span class="cc-arrow">' + ARROW_SVG + '</span></div></div>' +
                    '</a><div class="comp-card-shade"></div></div></div>';
            }).join('');
            stack.querySelectorAll('.duotone img').forEach(function(img){
                img.addEventListener('error', function(){
                    if (img.dataset.fallback === '1') return;
                    img.dataset.fallback = '1';
                    var cid = img.getAttribute('data-comp-id');
                    var item = pcState.compsAll.find(function(c){ return String(c.id) === String(cid); }) || {};
                    img.src = compFallbackCover(item);
                });
            });
        }

        function renderMembers() {
            var rail = document.getElementById('pcMembersRail');
            if (!rail) return;
            var core = pcState.visiblePlayers.filter(function(p){
                return p && isPlayerVisible(p) && p.role && String(p.role).trim();
            });
            rail.innerHTML = core.map(function(p){
                var href = typeof getPlayerProfileUrl === 'function' ? getPlayerProfileUrl(p) : ('player.html?uid=' + encodeURIComponent(p.uid));
                var displayName = typeof playerDisplayName === 'function' ? playerDisplayName(p.name) : p.name;
                var roleRaw = typeof playerRole === 'function' ? playerRole(p) : (pcLang() === 'en' && p.role_en ? p.role_en : p.role);
                var role = String(roleRaw || '').split('&')[0].trim();
                if (pcLang() === 'en' && /[\u4e00-\u9fff]/.test(role)) role = pcT('pc_role_fallback');
                return '<li class="member-item"><a href="' + escapeHtml(href) + '" class="member-card press">' +
                    '<span class="member-avatar" style="display:block">' + bauhausAvatar(p.uid || p.name.length) + '</span>' +
                    '<span class="display member-name">' + escapeHtml(displayName) + '</span>' +
                    '<span class="member-role">' + escapeHtml(role) + '</span></a></li>';
            }).join('');
            rail.querySelectorAll('.member-item').forEach(function(el, idx){
                el.style.transitionDelay = (idx * 0.08) + 's';
                io.observe(el);
            });
        }

        async function loadPlanCRankings() {
            try {
                await Promise.all([loadPlayers(), loadEventCoefficients(), loadDecayConfig(), loadSeasons()]);
                if (typeof playersData !== 'undefined' && playersData && Array.isArray(playersData.players)) {
                    pcState.visiblePlayers = playersData.players.filter(function(p){ return isPlayerVisible(p); });
                }
                renderMembers();
            } catch (e) { return; }
            try {
                await Promise.all([loadScoreLogData(), loadInitialScores()]);
                var timeline = computeSinglesClubTimeline();
                if (!timeline || !timeline.length) return;
                var last = timeline[timeline.length - 1];
                var prev = timeline.length > 1 ? timeline[timeline.length - 2] : null;
                var rows = withRankChanges(last.data || [], prev ? prev.data : null, last.isInitial);
                pcState.rankingTop = rows.slice(0, 6).map(function(r){
                    var rawName = r['姓名'];
                    var p = getPlayerByName(rawName);
                    var uid = p ? p.uid : '';
                    var href = p ? getPlayerProfileUrl(p) : ('player.html?uid=' + encodeURIComponent(uid));
                    return {
                        rank: r.rank || 0,
                        rawName: rawName,
                        displayName: typeof playerDisplayName === 'function' ? playerDisplayName(rawName) : rawName,
                        score: Math.round(Number(r['当前积分']) || 0),
                        change: Number(r.change) || 0,
                        changeType: r.changeType || 'same',
                        href: href
                    };
                });
                renderRankings();
            } catch (e) {}
        }

        async function loadPlanCNews() {
            try {
                var res = await fetch('data/news/index.json');
                if (!res.ok) return;
                var arr = await res.json();
                pcState.newsAll = (Array.isArray(arr) ? arr : []).filter(function(x){ return x && x.visible !== false; })
                    .sort(function(a, b){ return String(b.date || '').localeCompare(String(a.date || '')); });
                renderNews();
            } catch (e) {}
        }

        async function loadPlanCComps() {
            try {
                var res = await fetch('data/competitions/index.json');
                if (!res.ok) return;
                var arr = await res.json();
                pcState.compsAll = (Array.isArray(arr) ? arr : []).filter(function(x){ return x && x.visible !== false; })
                    .sort(function(a, b){ return String(b.date || '').localeCompare(String(a.date || '')); });
                renderComps();
            } catch (e) {}
        }

        /* ---------- 5. 交互：Copy / Sheets / Search / Dock ---------- */
        async function copyText(text) {
            try { await navigator.clipboard.writeText(text); } catch (e) {
                var ta = document.createElement('textarea');
                ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
                document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove();
            }
        }
        var copyTxt = document.getElementById('pcCopyQqTxt');
        var sheetCopyBtn = document.getElementById('pcSheetCopyBtn');
        var copyTimer = null, sheetCopyTimer = null;
        function resetCopyLabels() {
            clearTimeout(copyTimer);
            clearTimeout(sheetCopyTimer);
            if (copyTxt) { copyTxt.textContent = pcT('pc_copy_qq'); copyTxt.classList.remove('out'); }
            if (sheetCopyBtn) sheetCopyBtn.textContent = pcT('pc_copy_qq');
        }
        var copyBtn = document.getElementById('pcCopyQqBtn');
        if (copyBtn) copyBtn.addEventListener('click', async function(){
            await copyText('760667083');
            copyTxt.classList.add('out');
            clearTimeout(copyTimer);
            setTimeout(function(){
                copyTxt.textContent = pcT('pc_copied');
                copyTxt.classList.remove('out');
            }, 180);
            copyTimer = setTimeout(function(){
                copyTxt.classList.add('out');
                setTimeout(function(){
                    copyTxt.textContent = pcT('pc_copy_qq');
                    copyTxt.classList.remove('out');
                }, 180);
            }, 1800);
        });

        function openSheet(id) { var el = document.getElementById(id); if (el) el.classList.add('open'); }
        function closeSheets() { document.querySelectorAll('.sheet-overlay.open').forEach(function(el){ el.classList.remove('open'); }); }
        var heroJoinBtn = document.getElementById('pcHeroJoinBtn');
        var joinSignupBtn = document.getElementById('pcJoinSignupBtn');
        var openMenuBtn = document.getElementById('pcOpenMenuBtn');
        if (heroJoinBtn) heroJoinBtn.addEventListener('click', function(){ openSheet('pcJoinSheet'); });
        if (joinSignupBtn) joinSignupBtn.addEventListener('click', function(){ openSheet('pcJoinSheet'); });
        if (openMenuBtn) openMenuBtn.addEventListener('click', function(){ openSheet('pcMenuSheet'); });
        if (sheetCopyBtn) sheetCopyBtn.addEventListener('click', async function(){
            await copyText('760667083');
            sheetCopyBtn.textContent = pcT('pc_copied');
            clearTimeout(sheetCopyTimer);
            sheetCopyTimer = setTimeout(function(){ sheetCopyBtn.textContent = pcT('pc_copy_qq'); }, 1600);
        });
        document.querySelectorAll('.sheet-overlay').forEach(function(ov){
            ov.addEventListener('click', function(e){ if (e.target === ov || e.target.closest('[data-close]')) closeSheets(); });
        });

        /* Dock 首页按钮平滑回顶 */
        var dockHome = document.getElementById('pcDockHome');
        var tbHome = document.getElementById('pcTbHome');
        if (dockHome) dockHome.addEventListener('click', function(e){
            e.preventDefault();
            window.scrollTo({ top: 0, behavior: 'smooth' });
        });
        if (tbHome) tbHome.addEventListener('click', function(e){
            e.preventDefault();
            window.scrollTo({ top: 0, behavior: 'smooth' });
        });

        /* 全屏搜索 */
        var searchPanel = document.getElementById('pcSearchPanel');
        var spInput = document.getElementById('pcSpInput');
        var spBody = document.getElementById('pcSpBody');
        function renderSearch(q) {
            q = String(q || '').trim();
            if (!q) {
                spBody.innerHTML = '<div class="sp-shortcuts">' +
                    '<a href="ranking.html" class="sp-sc press"><span>' + escapeHtml(pcT('pc_rankings')) + '</span><span>→</span></a>' +
                    '<a href="competitions.html" class="sp-sc press"><span>' + escapeHtml(pcT('pc_sec_comps')) + '</span><span>→</span></a>' +
                    '<a href="news.html" class="sp-sc press"><span>' + escapeHtml(pcT('pc_sec_news')) + '</span><span>→</span></a>' +
                    '<a href="qa.html" class="sp-sc press"><span>' + escapeHtml(pcT('pc_footer_rules')) + '</span><span>→</span></a>' +
                    '</div>';
                return;
            }
            var ql = q.toLowerCase();
            var items = [];
            var players = pcState.visiblePlayers.slice();
            if (typeof playerSearchScore === 'function') {
                players = players.map(function(p){ return { p: p, s: playerSearchScore(p.name, p, q) }; })
                    .filter(function(x){ return x.s > 0; })
                    .sort(function(a, b){ return b.s - a.s; })
                    .map(function(x){ return x.p; });
            } else {
                players = players.filter(function(p){ return String(p.name || '').toLowerCase().indexOf(ql) >= 0; });
            }
            players.slice(0, 6).forEach(function(p){
                items.push({
                    tag: pcT('pc_search_tag_player'),
                    title: typeof playerDisplayName === 'function' ? playerDisplayName(p.name) : p.name,
                    href: typeof getPlayerProfileUrl === 'function' ? getPlayerProfileUrl(p) : ('player.html?uid=' + encodeURIComponent(p.uid))
                });
            });
            pcState.newsAll.filter(function(n){
                var t = (typeof contentField === 'function') ? contentField(n, 'title') : n.title;
                return String(t || '').toLowerCase().indexOf(ql) >= 0 ||
                    String(n.title || '').toLowerCase().indexOf(ql) >= 0 ||
                    String(n.title_en || '').toLowerCase().indexOf(ql) >= 0;
            }).slice(0, 6).forEach(function(n){
                items.push({
                    tag: pcT('pc_search_tag_news'),
                    title: (typeof contentField === 'function') ? (contentField(n, 'title') || n.title) : n.title,
                    href: 'detail.html?type=news&id=' + encodeURIComponent(n.id)
                });
            });
            pcState.compsAll.filter(function(c){
                var t = (typeof contentField === 'function') ? contentField(c, 'title') : c.title;
                return String(t || '').toLowerCase().indexOf(ql) >= 0 ||
                    String(c.title || '').toLowerCase().indexOf(ql) >= 0 ||
                    String(c.title_en || '').toLowerCase().indexOf(ql) >= 0;
            }).slice(0, 6).forEach(function(c){
                items.push({
                    tag: pcT('pc_search_tag_comp'),
                    title: (typeof contentField === 'function') ? (contentField(c, 'title') || c.title) : c.title,
                    href: 'detail.html?type=competition&id=' + encodeURIComponent(c.id)
                });
            });
            if (!items.length) {
                spBody.innerHTML = '<p class="sp-empty">' + escapeHtml(pcT('pc_search_empty', { q: q })) + '</p>';
                return;
            }
            spBody.innerHTML = '<div class="sp-res-list">' + items.map(function(it){
                return '<a href="' + escapeHtml(it.href) + '" class="sp-res-item"><span>' + escapeHtml(it.title) + '</span><span class="sp-res-tag">' + escapeHtml(it.tag) + '</span></a>';
            }).join('') + '</div>';
        }
        function openSearchPanel() {
            searchPanel.classList.add('open');
            renderSearch(spInput.value);
            setTimeout(function(){ spInput.focus(); }, 180);
        }
        function closeSearchPanel() { searchPanel.classList.remove('open'); }
        var openSearchBtn = document.getElementById('pcOpenSearchBtn');
        var spClose = document.getElementById('pcSpClose');
        if (openSearchBtn) openSearchBtn.addEventListener('click', openSearchPanel);
        if (spClose) spClose.addEventListener('click', closeSearchPanel);
        spInput.addEventListener('input', function(){ renderSearch(this.value); });
        window.addEventListener('keydown', function(e){
            if (e.key === 'Escape') {
                closeSearchPanel();
                closeSheets();
            }
        });

        /* News 横向翻页：只绑定一次 */
        var newsDots = document.getElementById('pcNewsDots');
        if (newsDots) newsDots.addEventListener('click', function(e){
            var btn = e.target.closest('.news-dot');
            if (!btn) return;
            var idx = Number(btn.dataset.idx) || 0;
            var child = newsRail.children[idx];
            if (child) newsRail.scrollTo({ left: child.offsetLeft - 20, behavior: reduced ? 'auto' : 'smooth' });
        });

        /* Reapply hook for common.js setLanguage() */
        window.indexPlanCReapplyI18n = function(){
            applyPlanCStaticI18n();
            renderAnimatedType();
            resetCopyLabels();
            renderRankings();
            renderNews();
            renderComps();
            renderMembers();
            if (searchPanel && searchPanel.classList.contains('open')) renderSearch(spInput.value);
        };
        applyPlanCStaticI18n();
        renderAnimatedType();
        resetCopyLabels();

        loadPlanCRankings();
        loadPlanCNews();
        loadPlanCComps();
    })();

    /* TopBar theme / language buttons. Plan C relied on common.js binding old IDs; wire them explicitly here. */
    var pcThemeBtn = document.getElementById('pcThemeToggle');
    if (pcThemeBtn) {
        pcThemeBtn.addEventListener('click', function () {
            if (typeof window.toggleTheme === 'function') window.toggleTheme(pcThemeBtn);
        });
    }
    var pcLangBtn = document.getElementById('pcLangToggle');
    if (pcLangBtn) {
        pcLangBtn.addEventListener('click', function () {
            var cur = (typeof currentLang !== 'undefined' && currentLang)
                ? currentLang
                : ((document.documentElement.lang || '').toLowerCase().indexOf('en') === 0 ? 'en' : 'zh');
            if (typeof setLanguage === 'function') setLanguage(cur === 'zh' ? 'en' : 'zh');
        });
    }

})();
