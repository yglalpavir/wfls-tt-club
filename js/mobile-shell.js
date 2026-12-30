/* ========================================
   mobile-shell.js - 移动端 Plan C 共享壳层运行时
   依赖：js/common.js（i18n / setLanguage / toggleTheme / initSearch）
   生效条件：样式文件 css/mobile-shell.css + DOM 中已注入 .ms-shell
   桌面端（>768px）不改变原有 .navbar 体验。
   ======================================== */
(function () {
    'use strict';

    var initialized = false;
    var copyTimer = null;
    var copyFeedback = false;
    var lastFocus = null;

    function getPage() {
        var p = (window.location.pathname.split('/').pop() || 'index.html').toLowerCase();
        return p === '' ? 'index.html' : p;
    }

    function isHomePage() {
        var p = getPage();
        return p === 'index.html' || p === '';
    }

    function getLang() {
        try {
            if (typeof currentLang !== 'undefined' && currentLang) return currentLang;
        } catch (e) { /* fall through */ }
        return (document.documentElement.lang || 'zh').toLowerCase().indexOf('en') === 0 ? 'en' : 'zh';
    }

    function dict() {
        try {
            if (typeof i18n !== 'undefined' && i18n && i18n[getLang()]) return i18n[getLang()];
        } catch (e) { /* ignore */ }
        return {};
    }

    function t(key, fallback) {
        var d = dict();
        return d[key] != null ? String(d[key]) : (fallback != null ? fallback : key);
    }

    function prefersReducedMotion() {
        return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    }

    /******************** TopBar ********************/
    function parseColor(str) {
        var m = /rgba?\(([^)]+)\)/.exec(str || '');
        if (!m) return null;
        var p = m[1].split(',').map(function (x) { return parseFloat(x); });
        return { r: p[0] || 0, g: p[1] || 0, b: p[2] || 0, a: p.length > 3 ? p[3] : 1 };
    }
    function relLuminance(c) {
        if (!c) return 1;
        return (0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b) / 255;
    }
    // 根据 TopBar 下方实际背景亮度决定文字颜色（深色 hero -> ink / 浅色页 -> paper）
    function detectTone() {
        // 调用时 body 尚未加 ms-enabled，壳层仍在 display:none，命中测试直接落在页面内容上
        if (!document.elementsFromPoint) return 'paper';
        var xs = [0.12, 0.5, 0.88], y = 24, votes = 0, total = 0;
        xs.forEach(function (rx) {
            var els = document.elementsFromPoint(Math.round(window.innerWidth * rx), y) || [];
            for (var i = 0; i < els.length; i++) {
                var el = els[i];
                if (!el || el.nodeType !== 1) continue;
                if (el.closest && (el.closest('#msShell') || el.closest('.navbar'))) continue;
                if (el === document.documentElement) continue;
                var cs = window.getComputedStyle(el);
                if (!cs) continue;
                var bg = parseColor(cs.backgroundColor);
                if (bg && bg.a > 0.05) {
                    total++;
                    if (relLuminance(bg) < 0.45) votes++;
                    break;
                }
                var bi = cs.backgroundImage || '';
                if (bi && bi !== 'none' && /gradient|url\(/.test(bi)) {
                    total++;
                    if (el !== document.body) votes++;
                    break;
                }
            }
        });
        return (total > 0 && votes > total / 2) ? 'ink' : 'paper';
    }

    function initTopbar() {
        var topbar = document.getElementById('msTopbar');
        if (!topbar) return;

        function applyTone() {
            topbar.setAttribute('data-tone', detectTone());
        }
        applyTone();
        // 异步渲染的页面（如 match.html 先空后填入内容）首次探测可能命中页尾，内容渲染后再校正
        if (window.scrollY <= 6) {
            [120, 600, 1600].forEach(function (ms) {
                window.setTimeout(function () {
                    if ((window.scrollY || 0) <= 6) applyTone();
                }, ms);
            });
        }

        function update() {
            var y = window.scrollY || window.pageYOffset || 0;
            topbar.setAttribute('data-scrolled', y > 6 ? '1' : '0');
        }
        update();
        window.addEventListener('scroll', update, { passive: true });

        // 首页品牌名/底部首页 -> 平滑回顶；其余页面正常跳转 index.html
        function bindHomeLink(el) {
            if (!el) return;
            el.addEventListener('click', function (e) {
                if (!isHomePage()) return;
                e.preventDefault();
                try {
                    window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
                } catch (err) {
                    window.scrollTo(0, 0);
                }
            });
        }
        bindHomeLink(document.getElementById('msHomeBrand'));
        bindHomeLink(document.getElementById('msDockHome'));
    }

    /******************** Dock 激活映射 ********************/
    function resolveDockKey() {
        var p = getPage();
        if (p === 'index.html' || p === '') return 'home';
        if (p === 'ranking.html' || p === 'player.html' || p === 'wtt_ranking.html' || p === 'wtt_player.html') return 'rank';
        if (p === 'competitions.html') return 'comps';
        if (p === 'news.html') return 'news';
        if (p === 'detail.html') {
            var type = '';
            try { type = (new URLSearchParams(window.location.search).get('type') || '').toLowerCase(); } catch (e) { /* ignore */ }
            if (type.indexOf('comp') === 0) return 'comps';
            if (type.indexOf('news') === 0 || type.indexOf('article') === 0) return 'news';
        }
        return '';
    }

    function initDock() {
        var key = resolveDockKey();
        var map = { home: 'msDockHome', rank: 'msDockRank', comps: 'msDockComps', news: 'msDockNews' };
        document.querySelectorAll('.ms-dock-btn').forEach(function (btn) {
            var active = btn.id === map[key];
            btn.classList.toggle('active', active);
            var pill = btn.querySelector('.ms-dock-pill');
            if (active) {
                if (!pill) {
                    pill = document.createElement('span');
                    pill.className = 'ms-dock-pill';
                    pill.setAttribute('aria-hidden', 'true');
                    btn.insertBefore(pill, btn.firstChild);
                }
                btn.setAttribute('aria-current', 'page');
            } else {
                if (pill) pill.remove();
                btn.removeAttribute('aria-current');
            }
        });
    }

    function highlightMenu() {
        var p = getPage();
        document.querySelectorAll('#msMenuSheet .ms-sheet-menu-list a').forEach(function (a) {
            var href = (a.getAttribute('href') || '').split('?')[0].split('#')[0].toLowerCase();
            var active = href === p;
            a.classList.toggle('active', active);
            if (active) a.setAttribute('aria-current', 'page');
            else a.removeAttribute('aria-current');
        });
    }

    /******************** Sheets ********************/
    function closeSheets() {
        var any = false;
        document.querySelectorAll('.ms-sheet-overlay.open').forEach(function (el) {
            el.classList.remove('open');
            el.setAttribute('aria-hidden', 'true');
            any = true;
        });
        document.body.classList.remove('ms-sheet-open');
        var searchOpen = document.querySelector('#searchOverlay.active');
        if (!searchOpen) document.body.style.overflow = '';
        if (any && lastFocus && typeof lastFocus.focus === 'function') {
            try { lastFocus.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
        }
        lastFocus = null;
    }

    function openSheet(id) {
        var el = document.getElementById(id);
        if (!el) return;
        var wasOpen = el.classList.contains('open');
        closeSheets();
        if (wasOpen) return;
        lastFocus = document.activeElement;
        el.classList.add('open');
        el.setAttribute('aria-hidden', 'false');
        document.body.classList.add('ms-sheet-open');
        document.body.style.overflow = 'hidden';
        var focusEl = el.querySelector('.ms-sheet-close, button, a');
        if (focusEl) {
            window.setTimeout(function () {
                try { focusEl.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
            }, 80);
        }
    }

    function initSheets() {
        document.querySelectorAll('.ms-sheet-overlay').forEach(function (overlay) {
            overlay.setAttribute('aria-hidden', 'true');
            overlay.addEventListener('click', function (e) {
                if (e.target === overlay) closeSheets();
                else if (e.target.closest && e.target.closest('[data-ms-close]')) closeSheets();
            });
        });
        document.querySelectorAll('[data-ms-open]').forEach(function (btn) {
            btn.addEventListener('click', function () {
                var id = btn.getAttribute('data-ms-open');
                if (id) openSheet(id);
            });
        });
        var menuBtn = document.getElementById('msMenuBtn');
        if (menuBtn) {
            menuBtn.addEventListener('click', function () { openSheet('msMenuSheet'); });
        }
        document.addEventListener('keydown', function (e) {
            if (e.key === 'Escape') closeSheets();
        });
    }

    /******************** 复制 QQ 群号 ********************/
    function copyText(text) {
        return new Promise(function (resolve) {
            function fallback() {
                try {
                    var ta = document.createElement('textarea');
                    ta.value = text;
                    ta.setAttribute('readonly', '');
                    ta.style.position = 'fixed';
                    ta.style.top = '-9999px';
                    ta.style.opacity = '0';
                    document.body.appendChild(ta);
                    ta.select();
                    var ok = document.execCommand('copy');
                    document.body.removeChild(ta);
                    resolve(ok !== false);
                } catch (e) {
                    resolve(false);
                }
            }
            if (navigator.clipboard && window.isSecureContext) {
                navigator.clipboard.writeText(text).then(function () { resolve(true); }, fallback);
            } else {
                fallback();
            }
        });
    }

    function resetCopyLabel() {
        copyFeedback = false;
        if (copyTimer) { window.clearTimeout(copyTimer); copyTimer = null; }
        var btn = document.getElementById('msCopyBtn');
        if (btn) btn.textContent = t('ms_copy_qq', '复制群号');
    }

    function initJoin() {
        var btn = document.getElementById('msCopyBtn');
        if (!btn) return;
        btn.addEventListener('click', function () {
            copyText('760667083').then(function () {
                copyFeedback = true;
                btn.textContent = t('ms_copied', '已复制 ✓');
                if (copyTimer) window.clearTimeout(copyTimer);
                copyTimer = window.setTimeout(function () {
                    copyFeedback = false;
                    copyTimer = null;
                    btn.textContent = t('ms_copy_qq', '复制群号');
                }, 1600);
            });
        });
    }

    /******************** 主题 / 语言 ********************/
    function syncLangLabel() {
        var el = document.querySelector('.ms-lang-txt');
        if (el) el.textContent = getLang() === 'zh' ? 'EN' : '中文';
    }

    function initThemeLang() {
        var themeBtn = document.getElementById('msThemeBtn');
        if (themeBtn) {
            themeBtn.addEventListener('click', function () {
                if (typeof window.toggleTheme === 'function') window.toggleTheme(themeBtn);
            });
        }
        var langBtn = document.getElementById('msLangBtn');
        if (langBtn) {
            langBtn.addEventListener('click', function () {
                var next = getLang() === 'zh' ? 'en' : 'zh';
                if (typeof setLanguage === 'function') setLanguage(next);
                syncLangLabel();
            });
        }
        syncLangLabel();
    }

    /******************** 搜索（复用 common.js 搜索层） ********************/
    function initSearchBridge() {
        var btn = document.getElementById('msSearchBtn');
        var toggle = document.getElementById('searchToggle');
        var overlay = document.getElementById('searchOverlay');
        if (!btn) return;

        if (!toggle || !overlay) {
            btn.style.display = 'none';
            return;
        }

        // 使 common.js 的搜索绑定在无 main.js 的页面（如 umpire-training）也能工作
        if (typeof initSearch === 'function' && toggle.dataset.searchBound !== '1') {
            try { initSearch(); } catch (e) { /* ignore */ }
        }

        // 移动端用“取消”文本按钮替代原来的 × 图标（桌面端保持原样）
        var closeBtn = document.getElementById('searchClose');
        if (closeBtn && !document.getElementById('msSearchCancel')) {
            var cancel = document.createElement('button');
            cancel.type = 'button';
            cancel.id = 'msSearchCancel';
            cancel.className = 'ms-search-cancel press';
            cancel.setAttribute('data-i18n', 'ms_cancel');
            cancel.textContent = t('ms_cancel', '取消');
            closeBtn.insertAdjacentElement('afterend', cancel);
            cancel.addEventListener('click', function () {
                if (closeBtn) closeBtn.click();
                else {
                    overlay.classList.remove('active');
                    document.body.style.overflow = '';
                }
            });
        }

        btn.addEventListener('click', function () {
            if (toggle.dataset.searchBound === '1') {
                toggle.click();
            } else {
                overlay.classList.add('active');
                document.body.style.overflow = 'hidden';
                var input = document.getElementById('searchInput');
                if (input) window.setTimeout(function () { input.focus(); }, 200);
            }
        });
    }

    /******************** 初始化 & i18n 重绘钩子 ********************/
    function init() {
        if (initialized) return;
        if (!document.getElementById('msShell')) return;
        initialized = true;

        var body = document.body;
        body.classList.toggle('ms-no-footer', !document.querySelector('.footer, .ms-footer'));
        // 先隐藏旧导航（body.ms-enabled），壳层仍由 ms-ready 控制显示，便于 tone 探测命中页面内容
        body.classList.add('ms-enabled');

        initTopbar();
        initDock();
        highlightMenu();
        initSheets();
        initJoin();
        initThemeLang();
        initSearchBridge();
        syncLangLabel();

        body.classList.add('ms-ready');
    }

    window.mobileShellReapplyI18n = function () {
        syncLangLabel();
        if (!copyFeedback) resetCopyLabel();
        var cancel = document.getElementById('msSearchCancel');
        if (cancel) cancel.textContent = t('ms_cancel', '取消');
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
