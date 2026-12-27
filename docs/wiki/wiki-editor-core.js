(function () {
  'use strict';

  const STORAGE_KEY = 'wfls-wiki-editor-draft-v1';
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  const state = {
    preview: false,
    sourceOpen: false,
    sourceDirty: false,
    dirty: false,
    latestSource: '',
    undoStack: [],
    activeBlock: null,
    activeBlockId: null,
    lastRange: null,
    lastEditable: null,
    modalOpen: false,
    syncTimer: null,
    draftTimer: null,
    toastTimer: null,
    lastInputUndoAt: 0,
    blockSeq: 0
  };

  let app, editor, sourceText, blockTypeSel, paperScroll;

  function nextId() {
    state.blockSeq += 1;
    return 'b' + state.blockSeq;
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  const escapeAttr = escapeHtml;

  /* ---------------- inline wikitext <-> HTML ---------------- */

  function wikilinkChipHtml(target, label) {
    const shown = label || target;
    return '<span class="wl-wikilink" contenteditable="false" data-target="' +
      escapeAttr(target) + '" data-label="' + escapeAttr(label) + '" title="内部链接：' +
      escapeAttr(target) + '">' + escapeHtml(shown) + '</span>';
  }

  function citeChipHtml(entry, section) {
    const shown = section ? entry + ' · ' + section : entry;
    const title = '引用：' + entry + (section ? ' › ' + section : '');
    return '<span class="wl-cite" contenteditable="false" data-entry="' + escapeAttr(entry) +
      '" data-section="' + escapeAttr(section) + '" title="' + escapeAttr(title) +
      '"><span class="wl-cite-tag">Cite</span><span class="wl-cite-text">' +
      escapeHtml(shown) + '</span></span>';
  }

  function extlinkHtml(url, label) {
    const shown = label || url;
    return '<a class="wl-extlink" contenteditable="false" data-url="' + escapeAttr(url) +
      '" href="' + escapeAttr(url) + '" target="_blank" rel="noopener">' +
      escapeHtml(shown) + '</a>';
  }

  function renderInline(text) {
    text = String(text == null ? '' : text);
    const re = /'''([\s\S]+?)'''|''([\s\S]+?)''|\{\{Cite\|([^{}|]*)(?:\|([^{}|]*))?\}\}|\[\[([^\[\]|]+)(?:\|([^\[\]]+))?\]\]|\[(https?:\/\/[^\s\]]+)(?:\s+([^\]]+))?\]/g;
    let out = '', last = 0, m;
    while ((m = re.exec(text))) {
      out += escapeHtml(text.slice(last, m.index)).replace(/\n/g, '<br>');
      if (m[1] !== undefined) {
        out += '<strong>' + renderInline(m[1]) + '</strong>';
      } else if (m[2] !== undefined) {
        out += '<em>' + renderInline(m[2]) + '</em>';
      } else if (m[3] !== undefined) {
        out += citeChipHtml(m[3].trim(), (m[4] || '').trim());
      } else if (m[5] !== undefined) {
        if (/^\s*(File|Image|文件|图像):/i.test(m[5])) out += escapeHtml(m[0]);
        else out += wikilinkChipHtml(m[5].trim(), (m[6] || '').trim());
      } else if (m[7] !== undefined) {
        out += extlinkHtml(m[7], (m[8] || '').trim());
      }
      last = m.index + m[0].length;
    }
    out += escapeHtml(text.slice(last)).replace(/\n/g, '<br>');
    return out;
  }

  function serializeInline(node) {
    let out = '';
    node.childNodes.forEach(function (n) {
      if (n.nodeType === 3) {
        out += n.nodeValue.replace(/\u00a0/g, ' ');
      } else if (n.nodeType === 1) {
        const el = n;
        if (el.classList.contains('wl-cite')) {
          const entry = el.dataset.entry || '';
          const section = el.dataset.section || '';
          out += '{{Cite|' + entry + (section ? '|' + section : '') + '}}';
        } else if (el.classList.contains('wl-wikilink')) {
          const target = el.dataset.target || '';
          const label = el.dataset.label || '';
          out += '[[' + target + (label && label !== target ? '|' + label : '') + ']]';
        } else if (el.classList.contains('wl-extlink')) {
          const url = el.dataset.url || '';
          const label = (el.textContent || '').trim();
          out += '[' + url + (label && label !== url ? ' ' + label : '') + ']';
        } else if (el.tagName === 'STRONG' || el.tagName === 'B') {
          out += "'''" + serializeInline(el) + "'''";
        } else if (el.tagName === 'EM' || el.tagName === 'I') {
          out += "''" + serializeInline(el) + "''";
        } else if (el.tagName === 'BR') {
          out += '\n';
        } else if (el.tagName === 'DIV' || el.tagName === 'P') {
          if (out && !out.endsWith('\n')) out += '\n';
          out += serializeInline(el);
        } else {
          out += serializeInline(el);
        }
      }
    });
    return out;
  }

  /* ---------------- wikitext -> blocks ---------------- */

  function isFileOption(s) {
    return /^(thumb|thumbnail|frameless|border|left|right|center|none|\d+(?:x\d+)?px)$/i.test(String(s).trim());
  }

  function parseFileInner(inner) {
    const parts = String(inner).split('|');
    const rawSrc = (parts.shift() || '').trim();
    const src = rawSrc.replace(/^(File|Image|文件|图像):/i, '').trim();
    const opts = [];
    const captionParts = [];
    parts.forEach(function (p) {
      const s = p.trim();
      if (!s) return;
      if (isFileOption(s)) opts.push(s);
      else captionParts.push(s);
    });
    return { type: 'image', src: src, opts: opts, caption: captionParts.join('|') };
  }

  function parseTableCell(raw, isHeader) {
    let s = String(raw).trim();
    let colspan = 1;
    const attrRe = /^((?:(?:colspan|rowspan|align|valign|style|class|width|scope)\s*=\s*"[^"]*"\s*)+)\|\s*([\s\S]*)$/;
    const m = s.match(attrRe);
    let content = s;
    if (m) {
      const attrs = m[1];
      content = m[2];
      const cm = attrs.match(/colspan\s*=\s*"(\d+)"/i);
      if (cm) colspan = Math.max(1, parseInt(cm[1], 10) || 1);
    }
    return { html: renderInline(content.trim()), colspan: colspan };
  }

  function parseTable(lines, start) {
    let i = start + 1;
    let caption = '';
    const rows = [];
    let cur = null;
    while (i < lines.length) {
      const t = lines[i].trim();
      if (t.indexOf('|}') === 0) {
        if (cur) rows.push(cur);
        cur = null;
        i += 1;
        break;
      }
      if (t.indexOf('|+') === 0) {
        caption = t.slice(2).trim();
        i += 1;
        continue;
      }
      if (t.indexOf('|-') === 0) {
        if (cur) rows.push(cur);
        cur = null;
        i += 1;
        continue;
      }
      if (t.indexOf('!') === 0 || t.indexOf('|') === 0) {
        const isHeader = t.indexOf('!') === 0;
        const body = t.slice(1);
        const parts = isHeader ? body.split('!!') : body.split('||');
        if (!cur) cur = { header: isHeader, cells: [] };
        parts.forEach(function (p) { cur.cells.push(parseTableCell(p, isHeader)); });
        i += 1;
        continue;
      }
      i += 1;
    }
    if (cur) rows.push(cur);
    return { block: { type: 'table', caption: caption, rows: rows }, next: i };
  }

  function parseWikitext(src) {
    const text = String(src == null ? '' : src)
      .replace(/\r\n?/g, '\n')
      .replace(/<!--[\s\S]*?-->/g, '');
    const lines = text.split('\n');
    const blocks = [];
    let para = [];
    let i = 0;

    function flushPara() {
      if (!para.length) return;
      const raw = para.join('\n').replace(/^\n+|\n+$/g, '');
      para = [];
      if (!raw.trim()) return;
      blocks.push({ type: 'p', html: renderInline(raw) });
    }

    while (i < lines.length) {
      const line = lines[i];
      const trimmed = line.trim();

      if (trimmed === '') { flushPara(); i += 1; continue; }

      const hl = line.trim();
      const hm = hl.match(/^(={2,6})\s*(.*?)\s*(={2,6})$/);
      if (hm && hm[1].length === hm[3].length && hm[2].trim()) {
        flushPara();
        blocks.push({ type: 'h', level: hm[1].length, html: renderInline(hm[2].trim()) });
        i += 1;
        continue;
      }

      if (trimmed.indexOf('{|') === 0) {
        flushPara();
        const res = parseTable(lines, i);
        blocks.push(res.block);
        i = res.next;
        continue;
      }

      if (trimmed.indexOf('|}') === 0) { i += 1; continue; }

      if (/^----+\s*$/.test(trimmed)) {
        flushPara();
        blocks.push({ type: 'hr' });
        i += 1;
        continue;
      }

      if (/^[*#] /.test(trimmed)) {
        flushPara();
        const ordered = trimmed.charAt(0) === '#';
        const items = [];
        while (i < lines.length && /^[*#] /.test(lines[i].trim())) {
          items.push(renderInline(lines[i].trim().slice(2)));
          i += 1;
        }
        blocks.push({ type: 'list', ordered: ordered, items: items });
        continue;
      }

      if (/\[\[File:[^\]]+\]\]/.test(line)) {
        flushPara();
        const fre = /\[\[File:([^\]]+)\]\]/g;
        let last = 0, fm;
        while ((fm = fre.exec(line))) {
          const before = line.slice(last, fm.index);
          if (before.trim()) blocks.push({ type: 'p', html: renderInline(before.trim()) });
          const img = parseFileInner(fm[1]);
          if (img && img.src) blocks.push(img);
          last = fre.lastIndex;
        }
        const after = line.slice(last);
        if (after.trim()) para.push(after);
        i += 1;
        continue;
      }

      para.push(line);
      i += 1;
    }
    flushPara();
    return blocks;
  }

  /* ---------------- blocks -> wikitext ---------------- */

  function getImageData(blockEl) {
    const src = (blockEl.querySelector('.wl-img-src') || {}).value || '';
    const caption = (blockEl.querySelector('.wl-img-caption') || {}).value || '';
    const align = (blockEl.querySelector('.wl-img-align') || {}).value || '';
    const widthRaw = ((blockEl.querySelector('.wl-img-width') || {}).value || '').trim();
    const extraOpts = Array.isArray(blockEl._imageExtras) ? blockEl._imageExtras : [];
    const hasFrameless = extraOpts.some(function (o) { return /^frameless$/i.test(o); });
    const opts = [];
    if (!hasFrameless) opts.push('thumb');
    if (align) opts.push(align);
    if (widthRaw) {
      if (/^\d+$/.test(widthRaw)) opts.push(widthRaw + 'px');
      else if (/^\d+(?:x\d+)?px$/i.test(widthRaw)) opts.push(widthRaw);
    }
    extraOpts.forEach(function (o) {
      if (!/^(thumb|thumbnail|frameless|border|left|right|center|none|\d+(?:x\d+)?px)$/i.test(o)) opts.push(o);
    });
    return { src: src.trim(), caption: caption.trim(), opts: opts };
  }

  function serializeBlock(wrap) {
    const type = wrap.dataset.type;
    if (type === 'h') {
      const el = wrap.querySelector('.wl-editable');
      if (!el) return '';
      const lvl = Number(wrap.dataset.level) || 2;
      const marks = '='.repeat(lvl);
      const txt = serializeInline(el).trim();
      return txt ? marks + ' ' + txt + ' ' + marks : '';
    }
    if (type === 'p') {
      const el = wrap.querySelector('.wl-editable');
      if (!el) return '';
      return serializeInline(el).trim();
    }
    if (type === 'hr') return '----';
    if (type === 'list') {
      const list = wrap.querySelector('ul, ol');
      if (!list) return '';
      const prefix = list.tagName === 'OL' ? '#' : '*';
      const lines = $$('li', list).map(function (li) {
        return serializeInline(li).trim();
      }).filter(Boolean);
      if (!lines.length) return '';
      return lines.map(function (t) { return prefix + ' ' + t; }).join('\n');
    }
    if (type === 'image') {
      const data = getImageData(wrap);
      if (!data.src) return '';
      let line = '[[File:' + data.src;
      data.opts.forEach(function (o) { line += '|' + o; });
      if (data.caption) line += '|' + data.caption;
      line += ']]';
      return line;
    }
    if (type === 'table') {
      const table = wrap.querySelector('table');
      if (!table) return '';
      const capEl = table.querySelector('caption');
      const cap = capEl ? serializeInline(capEl).replace(/\s+/g, ' ').trim() : '';
      const lines = ['{| class="wikitable"'];
      if (cap) lines.push('|+' + cap);
      const rows = $$('tr', table);
      rows.forEach(function (tr, idx) {
        if (idx > 0) lines.push('|-');
        const cells = Array.from(tr.children);
        const isHeader = tr.dataset.header === '1' ||
          (cells.length > 0 && cells.every(function (c) { return c.tagName === 'TH'; }));
        cells.forEach(function (cell) {
          const content = serializeInline(cell).replace(/\n+/g, ' ').trim();
          const cs = cell.colSpan > 1 ? ' colspan="' + cell.colSpan + '"' : '';
          if (isHeader) lines.push('!' + cs + (cs ? ' |' : '') + content);
          else lines.push('|' + cs + (cs ? ' |' : '') + content);
        });
      });
      lines.push('|}');
      return lines.join('\n');
    }
    return '';
  }

  function serializeArticle() {
    if (!editor) return '';
    const chunks = $$('.wl-block', editor).map(serializeBlock).filter(function (s) { return s !== ''; });
    if (!chunks.length) return '';
    return chunks.join('\n\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
  }

  /* ---------------- blocks -> DOM ---------------- */

  function setEditable(el) {
    el.contentEditable = 'true';
    el.dataset.wlEditable = '1';
    return el;
  }

  function updateImageFieldPreview(blockEl) {
    if (!blockEl) return;
    const srcInput = blockEl.querySelector('.wl-img-src');
    const capInput = blockEl.querySelector('.wl-img-caption');
    const fname = blockEl.querySelector('.wl-img-fname');
    const capPreview = blockEl.querySelector('.wl-image-caption-preview');
    if (fname) fname.textContent = srcInput ? (srcInput.value.trim() || '未填写文件名') : '';
    if (capPreview) capPreview.textContent = capInput ? capInput.value.trim() : '';
  }

  function renderBlock(block) {
    const wrap = document.createElement('div');
    wrap.className = 'wl-block';
    wrap.dataset.id = nextId();
    wrap.dataset.type = block.type;

    const tools = document.createElement('div');
    tools.className = 'wl-block-tools';
    tools.innerHTML = '<button type="button" data-bact="up" title="上移">↑</button>' +
      '<button type="button" data-bact="down" title="下移">↓</button>' +
      '<button type="button" data-bact="del" title="删除这个块">✕</button>';

    if (block.type === 'h') {
      const lvl = Math.min(5, Math.max(2, Number(block.level) || 2));
      wrap.dataset.level = String(lvl);
      const h = document.createElement('h' + lvl);
      h.className = 'wl-editable';
      setEditable(h);
      h.dataset.placeholder = '输入标题…';
      h.innerHTML = block.html || '';
      wrap.appendChild(tools);
      wrap.appendChild(h);
    } else if (block.type === 'p') {
      const p = document.createElement('p');
      p.className = 'wl-editable wl-p';
      setEditable(p);
      p.dataset.placeholder = '在这里输入正文…';
      p.innerHTML = block.html || '';
      wrap.appendChild(tools);
      wrap.appendChild(p);
    } else if (block.type === 'hr') {
      const hr = document.createElement('hr');
      hr.className = 'wl-hr';
      wrap.appendChild(tools);
      wrap.appendChild(hr);
    } else if (block.type === 'list') {
      const list = document.createElement(block.ordered ? 'ol' : 'ul');
      list.className = 'wl-list';
      const items = (block.items && block.items.length) ? block.items : [''];
      items.forEach(function (item) {
        const li = document.createElement('li');
        setEditable(li);
        li.innerHTML = item || '';
        list.appendChild(li);
      });
      wrap.appendChild(tools);
      wrap.appendChild(list);
    } else if (block.type === 'image') {
      const opts = Array.isArray(block.opts) ? block.opts.slice() : [];
      wrap._imageExtras = opts;
      const alignOpt = opts.find(function (o) { return /^(left|right|center|none)$/i.test(o); }) || '';
      const align = alignOpt.toLowerCase();
      const width = opts.find(function (o) { return /^\d+(?:x\d+)?px$/i.test(o); }) || '';
      const src = block.src || '';
      const card = document.createElement('div');
      card.className = 'wl-image-card';
      card.innerHTML =
        '<div class="wl-image-preview">' +
          '<img class="wl-img-el" alt="" hidden>' +
          '<div class="wl-img-empty">' +
            '<div class="wl-img-ico">▧</div>' +
            '<small class="wl-img-fname"></small>' +
            '<em>本地预览不会上传</em>' +
          '</div>' +
        '</div>' +
        '<div class="wl-image-fields">' +
          '<label class="wl-field"><span>维基文件名（File: 后面的部分）</span>' +
            '<input class="wl-img-src" type="text" value="' + escapeAttr(src) + '" placeholder="例如：2026年团体赛决赛.png"></label>' +
          '<label class="wl-field"><span>图注</span>' +
            '<input class="wl-img-caption" type="text" value="' + escapeAttr(block.caption || '') + '" placeholder="显示在图片下方的说明文字"></label>' +
          '<div class="wl-image-row">' +
            '<label class="wl-field short"><span>对齐方式</span><select class="wl-img-align">' +
              '<option value=""' + (align === '' ? ' selected' : '') + '>默认（右浮动）</option>' +
              '<option value="right"' + (align === 'right' ? ' selected' : '') + '>右浮动（right）</option>' +
              '<option value="left"' + (align === 'left' ? ' selected' : '') + '>左浮动（left）</option>' +
              '<option value="center"' + (align === 'center' ? ' selected' : '') + '>居中（center）</option>' +
              '<option value="none"' + (align === 'none' ? ' selected' : '') + '>无浮动（none）</option>' +
            '</select></label>' +
            '<label class="wl-field short"><span>宽度</span>' +
              '<input class="wl-img-width" type="text" value="' + escapeAttr(width) + '" placeholder="如 300px（可空）"></label>' +
            '<div class="wl-img-actions">' +
              '<button type="button" class="mini-btn wl-img-local">选择本地预览图</button>' +
              '<input type="file" class="wl-img-file" accept="image/*" hidden>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<figcaption class="wl-image-caption-preview"></figcaption>';
      wrap.appendChild(tools);
      wrap.appendChild(card);
      updateImageFieldPreview(wrap);
    } else if (block.type === 'table') {
      const rows = Array.isArray(block.rows) ? block.rows : [];
      const tableWrap = document.createElement('div');
      tableWrap.className = 'wl-table-wrap';

      const ttools = document.createElement('div');
      ttools.className = 'wl-table-tools';
      ttools.innerHTML =
        '<button type="button" data-tact="addRow" title="在表格末尾添加一行">＋行</button>' +
        '<button type="button" data-tact="addCol" title="在表格末尾添加一列">＋列</button>' +
        '<button type="button" data-tact="delRow" title="删除最后一行">－行</button>' +
        '<button type="button" data-tact="delCol" title="删除最后一列">－列</button>';
      tableWrap.appendChild(ttools);

      const table = document.createElement('table');
      table.className = 'wikitable';
      const caption = document.createElement('caption');
      setEditable(caption);
      caption.dataset.placeholder = '点击输入表格标题';
      caption.innerHTML = block.caption ? renderInline(block.caption) : '';
      table.appendChild(caption);

      const tbody = document.createElement('tbody');
      rows.forEach(function (row) {
        const tr = document.createElement('tr');
        tr.dataset.header = row.header ? '1' : '0';
        (row.cells || []).forEach(function (cell) {
          const c = document.createElement(row.header ? 'th' : 'td');
          setEditable(c);
          if (cell.colspan > 1) c.colSpan = cell.colspan;
          c.innerHTML = cell.html || '';
          tr.appendChild(c);
        });
        tbody.appendChild(tr);
      });
      table.appendChild(tbody);
      tableWrap.appendChild(table);
      wrap.appendChild(tools);
      wrap.appendChild(tableWrap);
    }

    return wrap;
  }

  /* ---------------- selection / caret helpers ---------------- */

  function getBlockFromNode(node) {
    if (!node) return null;
    const el = node.nodeType === 1 ? node : node.parentElement;
    if (!el || !el.closest) return null;
    const block = el.closest('.wl-block');
    return block && editor.contains(block) ? block : null;
  }

  function getEditableFromNode(node) {
    if (!node) return null;
    const el = node.nodeType === 1 ? node : node.parentElement;
    if (!el || !el.closest) return null;
    if (el.closest('.wl-cite, .wl-wikilink, .wl-extlink')) return null;
    const editable = el.closest('.wl-editable, td, th, caption, li, [contenteditable="true"]');
    return editable && editor.contains(editable) ? editable : null;
  }

  function setActiveBlock(block) {
    if (state.activeBlock && state.activeBlock !== block) {
      state.activeBlock.classList.remove('active-block');
    }
    state.activeBlock = block || null;
    if (block) {
      block.classList.add('active-block');
      state.activeBlockId = block.dataset.id;
    } else {
      state.activeBlockId = null;
    }
  }

  function updateBlockTypeUI(block) {
    if (!blockTypeSel) return;
    if (!block) {
      blockTypeSel.selectedIndex = -1;
      return;
    }
    if (block.dataset.type === 'p') blockTypeSel.value = 'p';
    else if (block.dataset.type === 'h') blockTypeSel.value = 'h' + (block.dataset.level || '2');
    else blockTypeSel.selectedIndex = -1;
  }

  function getActiveBlock() {
    const sel = window.getSelection();
    if (sel && sel.rangeCount) {
      const b = getBlockFromNode(sel.getRangeAt(0).startContainer);
      if (b) return b;
    }
    if (state.activeBlock && editor.contains(state.activeBlock)) return state.activeBlock;
    if (state.activeBlockId) {
      const b = editor.querySelector('.wl-block[data-id="' + state.activeBlockId + '"]');
      if (b) return b;
    }
    return null;
  }

  function canInsertAtCaret() {
    const r = state.lastRange;
    if (!r || !r.startContainer || !r.startContainer.isConnected) return false;
    if (!editor.contains(r.startContainer)) return false;
    return !!getEditableFromNode(r.startContainer);
  }

  function placeCaretAtEnd(el) {
    if (!el) return;
    el.focus();
    const r = document.createRange();
    r.selectNodeContents(el);
    r.collapse(false);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(r);
    state.lastRange = r.cloneRange();
    state.lastEditable = el;
    const b = el.closest('.wl-block');
    if (b) { setActiveBlock(b); updateBlockTypeUI(b); }
  }

  function placeCaretAtStart(el) {
    if (!el) return;
    el.focus();
    const r = document.createRange();
    r.setStart(el, 0);
    r.collapse(true);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(r);
    state.lastRange = r.cloneRange();
    state.lastEditable = el;
    const b = el.closest('.wl-block');
    if (b) { setActiveBlock(b); updateBlockTypeUI(b); }
  }

  function insertNodeAtCaret(node) {
    const range = state.lastRange;
    if (!range || !range.startContainer || !range.startContainer.isConnected) return false;
    if (!editor.contains(range.startContainer)) return false;
    const editable = getEditableFromNode(range.startContainer);
    if (!editable) return false;

    editable.focus({ preventScroll: true });
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    range.deleteContents();
    range.insertNode(node);

    const after = document.createRange();
    after.setStartAfter(node);
    after.collapse(true);
    sel.removeAllRanges();
    sel.addRange(after);
    state.lastRange = after.cloneRange();
    state.lastEditable = editable;
    const block = editable.closest('.wl-block');
    if (block) { setActiveBlock(block); updateBlockTypeUI(block); }
    return true;
  }

  /* ---------------- source panel / sync / draft ---------------- */

  function updateSourceWarn() {
    const el = $('#sourceWarn');
    if (!el) return;
    el.textContent = state.sourceDirty ? '源码已手动修改，点击左侧按钮应用' : '实时生成';
    el.classList.toggle('warn', state.sourceDirty);
  }

  function updateStatusInfo(source) {
    const el = $('#statusInfo');
    if (!el) return;
    const text = typeof source === 'string' ? source : serializeArticle();
    const blocks = editor ? editor.querySelectorAll('.wl-block').length : 0;
    el.textContent = '内容块 ' + blocks + ' · 源码 ' + text.length + ' 字符';
  }

  function scheduleSync() {
    if (state.preview) return;
    clearTimeout(state.syncTimer);
    state.syncTimer = setTimeout(function () { syncSourceNow(); }, 120);
  }

  function syncSourceNow(opts) {
    opts = opts || {};
    const text = serializeArticle();
    state.latestSource = text;
    if (!state.sourceDirty && sourceText) sourceText.value = text;
    updateSourceWarn();
    updateStatusInfo(text);
    if (opts.dirty !== false) {
      state.dirty = true;
      scheduleDraftSave();
    }
  }

  function scheduleDraftSave() {
    clearTimeout(state.draftTimer);
    state.draftTimer = setTimeout(saveDraft, 700);
  }

  function saveDraft() {
    if (!state.dirty) return;
    try {
      const text = state.sourceDirty ? sourceText.value : serializeArticle();
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ text: text, at: Date.now() }));
      const el = $('#saveInfo');
      if (el) el.textContent = '草稿自动保存于 ' + new Date().toLocaleTimeString('zh-CN', { hour12: false });
    } catch (e) { /* file:// 或隐私模式下可能不可用 */ }
  }

  function loadWikitext(src, opts) {
    opts = opts || {};
    if (state.preview) setPreview(false, { silent: true });
    let blocks = [];
    try {
      blocks = parseWikitext(src);
    } catch (e) {
      blocks = [{ type: 'p', html: renderInline(String(src || '')) }];
    }
    editor.innerHTML = '';
    const frag = document.createDocumentFragment();
    blocks.forEach(function (b) { frag.appendChild(renderBlock(b)); });
    editor.appendChild(frag);
    if (!editor.querySelector('.wl-block')) {
      editor.appendChild(renderBlock({ type: 'p', html: '' }));
    }
    state.activeBlock = null;
    state.activeBlockId = null;
    state.lastRange = null;
    state.lastEditable = null;
    state.sourceDirty = false;
    state.lastInputUndoAt = 0;
    state.latestSource = serializeArticle();
    if (sourceText) sourceText.value = state.latestSource;
    updateSourceWarn();
    updateStatusInfo(state.latestSource);
    if (blockTypeSel) blockTypeSel.value = 'p';
    state.dirty = !!opts.markDirty;
    if (opts.markDirty) scheduleDraftSave();
    if (paperScroll) paperScroll.scrollTop = 0;
  }

  function pushUndoValue(src) {
    if (typeof src !== 'string') return;
    if (state.undoStack[state.undoStack.length - 1] !== src) {
      state.undoStack.push(src);
      if (state.undoStack.length > 40) state.undoStack.shift();
    }
  }

  function pushUndo() {
    try {
      pushUndoValue(serializeArticle());
    } catch (e) { /* ignore */ }
  }

  function undo() {
    if (state.preview) { showToast('请先退出预览模式'); return; }
    if (!state.undoStack.length) { showToast('没有可撤销的操作'); return; }
    const prev = state.undoStack.pop();
    loadWikitext(prev, { markDirty: true });
    showToast('已撤销');
  }

  function setPreview(on, opts) {
    opts = opts || {};
    state.preview = !!on;
    if (app) app.classList.toggle('preview-mode', state.preview);
    if (editor) {
      $$('.wl-editable, td, th, caption, li', editor).forEach(function (el) {
        el.contentEditable = state.preview ? 'false' : 'true';
      });
      $$('input, select', editor).forEach(function (el) {
        el.disabled = state.preview;
      });
    }
    const btn = $('#btnPreview');
    if (btn) {
      btn.classList.toggle('active', state.preview);
      btn.textContent = state.preview ? '退出预览' : '预览模式';
    }
    if (state.preview) {
      const sel = window.getSelection();
      if (sel) sel.removeAllRanges();
    }
    if (!opts.silent) showToast(state.preview ? '已进入预览模式' : '已返回编辑模式');
  }

  /* ---------------- structural edits ---------------- */

  function insertBlockAfterActive(block) {
    pushUndo();
    const el = renderBlock(block);
    const active = getActiveBlock();
    if (active && active.parentElement === editor) active.insertAdjacentElement('afterend', el);
    else editor.appendChild(el);
    setActiveBlock(el);
    updateBlockTypeUI(el);
    syncSourceNow();
    return el;
  }

  function addParagraph() {
    if (state.preview) return;
    const el = insertBlockAfterActive({ type: 'p', html: '' });
    placeCaretAtEnd(el.querySelector('.wl-editable'));
  }

  function addImage() {
    if (state.preview) return;
    const el = insertBlockAfterActive({ type: 'image', src: '', opts: ['thumb'], caption: '' });
    const input = el.querySelector('.wl-img-src');
    if (input) input.focus();
  }

  function addTable() {
    if (state.preview) return;
    const emptyRow = function () {
      return { header: false, cells: [{ html: '', colspan: 1 }, { html: '', colspan: 1 }, { html: '', colspan: 1 }] };
    };
    const block = {
      type: 'table',
      caption: '新表格',
      rows: [
        { header: true, cells: [{ html: '列1', colspan: 1 }, { html: '列2', colspan: 1 }, { html: '列3', colspan: 1 }] },
        emptyRow(),
        emptyRow()
      ]
    };
    const el = insertBlockAfterActive(block);
    const cap = el.querySelector('caption');
    if (cap) placeCaretAtEnd(cap);
  }

  function addList() {
    if (state.preview) return;
    const el = insertBlockAfterActive({ type: 'list', ordered: false, items: [''] });
    const li = el.querySelector('li');
    if (li) placeCaretAtEnd(li);
  }

  function convertBlock(toType) {
    if (state.preview) return;
    const block = getActiveBlock();
    if (!block) {
      updateBlockTypeUI(null);
      showToast('请先点击一个段落或标题');
      return;
    }
    if (block.dataset.type !== 'p' && block.dataset.type !== 'h') {
      updateBlockTypeUI(block);
      showToast('表格、图片、列表块无需转换级别');
      return;
    }
    if (toType !== 'p' && !/^h[2-5]$/.test(toType)) return;
    pushUndo();
    const inner = block.querySelector('.wl-editable');
    const html = inner ? inner.innerHTML : '';
    const newBlock = toType === 'p'
      ? renderBlock({ type: 'p', html: html })
      : renderBlock({ type: 'h', level: Number(toType.slice(1)), html: html });
    newBlock.dataset.id = block.dataset.id;
    block.replaceWith(newBlock);
    setActiveBlock(newBlock);
    updateBlockTypeUI(newBlock);
    const editable = newBlock.querySelector('.wl-editable');
    if (editable) placeCaretAtEnd(editable);
    syncSourceNow();
  }

  function handleBlockAction(btn) {
    const block = btn.closest('.wl-block');
    if (!block) return;
    const act = btn.dataset.bact;
    if (act === 'del') {
      pushUndo();
      block.remove();
      if (!editor.querySelector('.wl-block')) {
        const p = renderBlock({ type: 'p', html: '' });
        editor.appendChild(p);
        placeCaretAtEnd(p.querySelector('.wl-editable'));
      }
      syncSourceNow();
      showToast('已删除该块');
    } else if (act === 'up') {
      const prev = block.previousElementSibling;
      if (!prev) return;
      pushUndo();
      editor.insertBefore(block, prev);
      setActiveBlock(block);
      syncSourceNow();
    } else if (act === 'down') {
      const next = block.nextElementSibling;
      if (!next) return;
      pushUndo();
      editor.insertBefore(next, block);
      setActiveBlock(block);
      syncSourceNow();
    }
  }

  function handleTableAction(btn) {
    const block = btn.closest('.wl-block');
    if (!block) return;
    const table = block.querySelector('table');
    if (!table) return;
    const act = btn.dataset.tact;
    const tbody = table.querySelector('tbody') || table;
    const rows = $$('tr', table);
    const colTotal = function (tr) {
      return Array.from(tr.children).reduce(function (s, c) { return s + (c.colSpan || 1); }, 0);
    };
    const maxCols = Math.max.apply(null, [1].concat(rows.map(colTotal)));

    if (act === 'addRow') {
      pushUndo();
      const tr = document.createElement('tr');
      tr.dataset.header = '0';
      for (let i = 0; i < maxCols; i += 1) {
        const td = document.createElement('td');
        setEditable(td);
        tr.appendChild(td);
      }
      tbody.appendChild(tr);
      syncSourceNow();
      showToast('已添加一行');
    } else if (act === 'addCol') {
      pushUndo();
      rows.forEach(function (tr) {
        const cell = document.createElement(tr.dataset.header === '1' ? 'th' : 'td');
        setEditable(cell);
        tr.appendChild(cell);
      });
      syncSourceNow();
      showToast('已添加一列');
    } else if (act === 'delRow') {
      if (rows.length <= 1) { showToast('表格至少保留一行'); return; }
      pushUndo();
      rows[rows.length - 1].remove();
      syncSourceNow();
      showToast('已删除最后一行');
    } else if (act === 'delCol') {
      if (maxCols <= 1) { showToast('表格至少保留一列'); return; }
      pushUndo();
      rows.forEach(function (tr) {
        const cells = Array.from(tr.children);
        if (!cells.length) return;
        const last = cells[cells.length - 1];
        if (last.colSpan > 1) last.colSpan -= 1;
        else if (cells.length > 1) last.remove();
      });
      syncSourceNow();
      showToast('已删除最后一列');
    }
  }

  function splitEditableBlock(el) {
    pushUndo();
    const block = el.closest('.wl-block');
    if (!block) return;
    const sel = window.getSelection();
    let frag = document.createDocumentFragment();
    if (sel && sel.rangeCount) {
      const range = sel.getRangeAt(0);
      const after = document.createRange();
      after.selectNodeContents(el);
      after.setStart(range.endContainer, range.endOffset);
      frag = after.extractContents();
    }
    const newBlock = renderBlock({ type: 'p', html: '' });
    const newP = newBlock.querySelector('.wl-editable');
    if (frag) newP.appendChild(frag);
    block.parentNode.insertBefore(newBlock, block.nextSibling);
    const originalEmpty = el.textContent.trim() === '' &&
      !el.querySelector('.wl-wikilink, .wl-cite, .wl-extlink');
    if (originalEmpty) block.remove();
    setActiveBlock(newBlock);
    updateBlockTypeUI(newBlock);
    placeCaretAtStart(newP);
    syncSourceNow();
  }

  function splitListItem(li) {
    pushUndo();
    const sel = window.getSelection();
    const newLi = document.createElement('li');
    setEditable(newLi);
    if (sel && sel.rangeCount) {
      const range = sel.getRangeAt(0);
      const after = document.createRange();
      after.selectNodeContents(li);
      after.setStart(range.endContainer, range.endOffset);
      newLi.appendChild(after.extractContents());
    }
    li.parentNode.insertBefore(newLi, li.nextSibling);
    const block = li.closest('.wl-block');
    if (block) setActiveBlock(block);
    placeCaretAtStart(newLi);
    syncSourceNow();
  }

  function moveTableCell(cell, dr, dc) {
    const table = cell.closest('table');
    if (!table) return;
    const rows = $$('tr', table);
    let r = rows.indexOf(cell.closest('tr'));
    let c = Array.from(rows[r].children).indexOf(cell);
    if (dc) {
      c += dc;
      if (c < 0) {
        r -= 1;
        if (r < 0) return;
        c = rows[r].children.length - 1;
      } else if (c >= rows[r].children.length) {
        r += 1;
        if (r >= rows.length) return;
        c = 0;
      }
    } else if (dr) {
      r += dr;
      if (r < 0 || r >= rows.length) return;
      c = Math.min(c, rows[r].children.length - 1);
    }
    const target = rows[r] && rows[r].children[c];
    if (target) placeCaretAtEnd(target);
  }

  /* ---------------- toast / clipboard / download ---------------- */

  function showToast(message) {
    const el = $('#toast');
    if (!el) return;
    el.textContent = message;
    el.classList.remove('hidden');
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(function () { el.classList.add('hidden'); }, 1900);
  }

  function copyText(text) {
    const done = function () { showToast('已复制到剪贴板'); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(function () { fallbackCopy(text, done); });
    } else {
      fallbackCopy(text, done);
    }
  }

  function fallbackCopy(text, done) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    ta.style.top = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    try { document.execCommand('copy'); } catch (e) { /* ignore */ }
    ta.remove();
    done();
  }

  function downloadWiki() {
    const text = getExportSource();
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'wfls-tt-club.wiki';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    showToast('已下载 wfls-tt-club.wiki');
  }

  /* ---------------- modal ---------------- */

  function openModal(opts) {
    const root = $('#modalRoot');
    const titleEl = $('#modalTitle');
    const bodyEl = $('#modalBody');
    const footEl = $('#modalFoot');
    titleEl.textContent = opts.title || '';
    bodyEl.innerHTML = '';
    if (typeof opts.body === 'string') bodyEl.innerHTML = opts.body;
    else if (opts.body) bodyEl.appendChild(opts.body);
    footEl.innerHTML = '';
    (opts.footer || []).forEach(function (item) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'modal-btn' + (item.primary ? ' primary' : '') + (item.danger ? ' danger' : '');
      btn.textContent = item.label;
      btn.addEventListener('click', item.onClick);
      footEl.appendChild(btn);
    });
    state.modalOpen = true;
    root.classList.remove('hidden');
    root.setAttribute('aria-hidden', 'false');
    setTimeout(function () {
      const first = bodyEl.querySelector('input:not([type="hidden"]), textarea, select');
      if (first) first.focus();
    }, 30);
  }

  function closeModal() {
    if (!state.modalOpen) return;
    state.modalOpen = false;
    const root = $('#modalRoot');
    root.classList.add('hidden');
    root.setAttribute('aria-hidden', 'true');
    $('#modalBody').innerHTML = '';
    $('#modalFoot').innerHTML = '';
  }

  function openLinkModal(existingChip) {
    const isEdit = !!existingChip;
    let targetVal = isEdit ? (existingChip.dataset.target || '') : '';
    let labelVal = isEdit ? (existingChip.dataset.label || '') : '';
    if (!isEdit) {
      const selText = (window.getSelection ? window.getSelection().toString() : '').trim();
      if (selText && !/[\n\r]/.test(selText) && selText.length <= 60) {
        targetVal = selText;
        labelVal = '';
      }
    }
    const body = document.createElement('div');
    body.className = 'field-stack';
    body.innerHTML =
      '<label class="field"><span>目标页面 / 人物 / 班级</span>' +
        '<input id="mlTarget" type="text" placeholder="例如：陈瑜萱、武汉外国语学校、2024级4班" value="' + escapeAttr(targetVal) + '"></label>' +
      '<label class="field"><span>显示文字（可选，留空则直接显示目标页面名）</span>' +
        '<input id="mlLabel" type="text" placeholder="例如：陈瑜萱" value="' + escapeAttr(labelVal) + '"></label>' +
      '<p class="field-hint">生成格式：<code>[[页面]]</code> 或 <code>[[页面|显示文字]]</code></p>';

    const footer = [{ label: '取消', onClick: closeModal }];
    if (isEdit) {
      footer.push({
        label: '删除链接', danger: true,
        onClick: function () {
          pushUndo();
          existingChip.remove();
          closeModal();
          syncSourceNow();
          showToast('已删除链接');
        }
      });
    }
    footer.push({
      label: isEdit ? '保存修改' : '插入链接', primary: true,
      onClick: function () {
        const target = body.querySelector('#mlTarget').value.trim();
        const label = body.querySelector('#mlLabel').value.trim();
        if (!target) { showToast('请填写目标页面'); return; }
        if (isEdit) {
          pushUndo();
          existingChip.dataset.target = target;
          existingChip.dataset.label = label;
          existingChip.textContent = label || target;
          existingChip.title = '内部链接：' + target;
          closeModal();
          syncSourceNow();
          showToast('已更新链接');
        } else {
          if (!canInsertAtCaret()) { showToast('请先在正文或表格中点击要插入的位置'); return; }
          pushUndo();
          const holder = document.createElement('div');
          holder.innerHTML = wikilinkChipHtml(target, label);
          const chip = holder.firstElementChild;
          if (!insertNodeAtCaret(chip)) { showToast('无法插入到当前位置'); return; }
          closeModal();
          syncSourceNow();
          showToast('已插入链接');
        }
      }
    });
    openModal({ title: isEdit ? '编辑维基链接' : '插入维基链接', body: body, footer: footer });
  }

  function openCiteModal(existingChip) {
    const isEdit = !!existingChip;
    const entryVal = isEdit ? (existingChip.dataset.entry || '') : '';
    const sectionVal = isEdit ? (existingChip.dataset.section || '') : '';
    const body = document.createElement('div');
    body.className = 'field-stack';
    body.innerHTML =
      '<label class="field"><span>引用条目 / 页面名</span>' +
        '<input id="mcEntry" type="text" placeholder="例如：武汉外国语学校2026年乒乓球团体比赛" value="' + escapeAttr(entryVal) + '"></label>' +
      '<label class="field"><span>小节 / 定位（可选）</span>' +
        '<input id="mcSection" type="text" placeholder="例如：赛制、结果、社长公告" value="' + escapeAttr(sectionVal) + '"></label>' +
      '<p class="field-hint">生成格式：<code>{{Cite|条目|小节}}</code>；保存后会显示为橙色 Cite 标签，点击标签可再次编辑。</p>';

    const footer = [{ label: '取消', onClick: closeModal }];
    if (isEdit) {
      footer.push({
        label: '删除引用', danger: true,
        onClick: function () {
          pushUndo();
          existingChip.remove();
          closeModal();
          syncSourceNow();
          showToast('已删除引用');
        }
      });
    }
    footer.push({
      label: isEdit ? '保存修改' : '插入引用', primary: true,
      onClick: function () {
        const entry = body.querySelector('#mcEntry').value.trim();
        const section = body.querySelector('#mcSection').value.trim();
        if (!entry) { showToast('请填写引用条目'); return; }
        if (isEdit) {
          pushUndo();
          existingChip.dataset.entry = entry;
          existingChip.dataset.section = section;
          const textEl = existingChip.querySelector('.wl-cite-text');
          if (textEl) textEl.textContent = section ? entry + ' · ' + section : entry;
          existingChip.title = '引用：' + entry + (section ? ' › ' + section : '');
          closeModal();
          syncSourceNow();
          showToast('已更新引用');
        } else {
          if (!canInsertAtCaret()) { showToast('请先在正文或表格中点击要插入的位置'); return; }
          pushUndo();
          const holder = document.createElement('div');
          holder.innerHTML = citeChipHtml(entry, section);
          const chip = holder.firstElementChild;
          if (!insertNodeAtCaret(chip)) { showToast('无法插入到当前位置'); return; }
          closeModal();
          syncSourceNow();
          showToast('已插入引用');
        }
      }
    });
    openModal({ title: isEdit ? '编辑引用 Cite' : '插入引用 Cite', body: body, footer: footer });
  }

  function openExtlinkModal(existingChip) {
    const isEdit = !!existingChip;
    const urlVal = isEdit ? (existingChip.dataset.url || '') : '';
    const labelVal = isEdit ? (existingChip.textContent || '').trim() : '';
    const body = document.createElement('div');
    body.className = 'field-stack';
    body.innerHTML =
      '<label class="field"><span>链接地址（http 或 https）</span>' +
        '<input id="meUrl" type="text" placeholder="https://example.com" value="' + escapeAttr(urlVal) + '"></label>' +
      '<label class="field"><span>显示文字（可选，留空则显示网址）</span>' +
        '<input id="meLabel" type="text" placeholder="例如：官方网站" value="' + escapeAttr(labelVal) + '"></label>' +
      '<p class="field-hint">生成格式：<code>[https://example.com 显示文字]</code></p>';

    const footer = [{ label: '取消', onClick: closeModal }];
    if (isEdit) {
      footer.push({
        label: '删除链接', danger: true,
        onClick: function () {
          pushUndo();
          existingChip.remove();
          closeModal();
          syncSourceNow();
          showToast('已删除外部链接');
        }
      });
    }
    footer.push({
      label: isEdit ? '保存修改' : '插入链接', primary: true,
      onClick: function () {
        let url = body.querySelector('#meUrl').value.trim();
        const label = body.querySelector('#meLabel').value.trim();
        if (!url) { showToast('请填写链接地址'); return; }
        if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
        if (isEdit) {
          pushUndo();
          existingChip.dataset.url = url;
          existingChip.setAttribute('href', url);
          existingChip.textContent = label || url;
          closeModal();
          syncSourceNow();
          showToast('已更新外部链接');
        } else {
          if (!canInsertAtCaret()) { showToast('请先在正文或表格中点击要插入的位置'); return; }
          pushUndo();
          const holder = document.createElement('div');
          holder.innerHTML = extlinkHtml(url, label);
          const chip = holder.firstElementChild;
          if (!insertNodeAtCaret(chip)) { showToast('无法插入到当前位置'); return; }
          closeModal();
          syncSourceNow();
          showToast('已插入外部链接');
        }
      }
    });
    openModal({ title: isEdit ? '编辑外部链接' : '插入外部链接', body: body, footer: footer });
  }

  function openImportModal() {
    const body = document.createElement('div');
    body.className = 'field-stack';
    body.innerHTML =
      '<p class="field-hint">粘贴完整 wikitext，点击导入后会替换编辑器中当前的全部内容（可用左上角「撤销」回退）：</p>' +
      '<textarea id="miText" class="modal-textarea" spellcheck="false" placeholder="在此粘贴 wikitext..."></textarea>';
    openModal({
      title: '粘贴导入 Wikitext',
      body: body,
      footer: [
        { label: '取消', onClick: closeModal },
        {
          label: '导入并替换', primary: true,
          onClick: function () {
            const txt = body.querySelector('#miText').value;
            if (!txt.trim()) { showToast('请先粘贴内容'); return; }
            pushUndo();
            loadWikitext(txt, { markDirty: true });
            closeModal();
            showToast('已导入 wikitext');
          }
        }
      ]
    });
  }

  /* ---------------- draft banner / init ---------------- */

  function showDraftBanner(data) {
    const banner = $('#draftBanner');
    if (!banner) return;
    const time = new Date(data.at || Date.now()).toLocaleString('zh-CN', { hour12: false });
    banner.innerHTML =
      '<span class="banner-main">发现上次自动保存的本地草稿（' + escapeHtml(time) + '）</span>' +
      '<button type="button" id="btnLoadDraft">载入草稿</button>' +
      '<button type="button" id="btnIgnoreDraft">忽略并删除</button>';
    banner.classList.remove('hidden');
    banner.querySelector('#btnLoadDraft').addEventListener('click', function () {
      pushUndo();
      loadWikitext(data.text, { markDirty: true });
      banner.classList.add('hidden');
      showToast('已载入本地草稿');
    });
    banner.querySelector('#btnIgnoreDraft').addEventListener('click', function () {
      banner.classList.add('hidden');
      try { localStorage.removeItem(STORAGE_KEY); } catch (e) { /* ignore */ }
      showToast('已忽略本地草稿');
    });
  }

  function checkDraft(currentSource) {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const data = JSON.parse(raw);
      if (!data || typeof data.text !== 'string' || !data.text.trim()) return;
      if (data.text.trim() === String(currentSource).trim()) return;
      showDraftBanner(data);
    } catch (e) { /* ignore */ }
  }

  async function initContent() {
    let source = window.WFLS_WIKI_DEFAULT || '';
    try {
      const res = await fetch('wfls-tt-club.wiki', { cache: 'no-store' });
      if (res.ok) {
        const text = await res.text();
        if (text.trim()) source = text;
      }
    } catch (e) { /* file:// 下 fetch 不可用，使用内嵌默认内容 */ }
    loadWikitext(source, { markDirty: false });
    checkDraft(source);
  }

  /* ---------------- event bindings ---------------- */

  function getExportSource() {
    if (state.sourceOpen && state.sourceDirty) return sourceText.value;
    return serializeArticle();
  }

  function saveSelection() {
    if (state.preview) return;
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount) return;
    const range = sel.getRangeAt(0);
    if (!editor.contains(range.startContainer)) return;
    const editable = getEditableFromNode(range.startContainer);
    if (!editable) return;
    state.lastRange = range.cloneRange();
    state.lastEditable = editable;
    const block = editable.closest('.wl-block');
    if (block) {
      setActiveBlock(block);
      updateBlockTypeUI(block);
    }
  }

  function bindEditorEvents() {
    document.addEventListener('selectionchange', saveSelection);

    editor.addEventListener('focusin', function (e) {
      if (state.preview) return;
      const block = getBlockFromNode(e.target);
      if (block) {
        setActiveBlock(block);
        updateBlockTypeUI(block);
      }
    });

    editor.addEventListener('click', function (e) {
      const target = e.target;
      if (!(target instanceof Element)) return;

      const bactBtn = target.closest('.wl-block-tools button');
      if (bactBtn) { e.preventDefault(); handleBlockAction(bactBtn); return; }

      const tactBtn = target.closest('.wl-table-tools button');
      if (tactBtn) { e.preventDefault(); handleTableAction(tactBtn); return; }

      const localBtn = target.closest('.wl-img-local');
      if (localBtn) {
        e.preventDefault();
        if (state.preview) return;
        const block = localBtn.closest('.wl-block');
        const fileInput = block && block.querySelector('.wl-img-file');
        if (fileInput) fileInput.click();
        return;
      }

      const wikilink = target.closest('.wl-wikilink');
      if (wikilink) {
        e.preventDefault();
        if (!state.preview) openLinkModal(wikilink);
        return;
      }

      const cite = target.closest('.wl-cite');
      if (cite) {
        e.preventDefault();
        if (!state.preview) openCiteModal(cite);
        return;
      }

      const extlink = target.closest('.wl-extlink');
      if (extlink) {
        if (!state.preview) {
          e.preventDefault();
          openExtlinkModal(extlink);
        }
        return;
      }
    });

    editor.addEventListener('input', function (e) {
      if (state.preview) return;
      const t = e.target;
      if (t instanceof HTMLElement && t.isContentEditable) {
        const now = Date.now();
        if (now - state.lastInputUndoAt > 800) {
          pushUndoValue(state.latestSource);
        }
        state.lastInputUndoAt = now;
      }
      if (t instanceof Element && t.classList &&
          (t.classList.contains('wl-img-src') || t.classList.contains('wl-img-caption') || t.classList.contains('wl-img-width'))) {
        const block = t.closest('.wl-block');
        if (block) updateImageFieldPreview(block);
      }
      scheduleSync();
    });

    editor.addEventListener('change', function (e) {
      const t = e.target;
      if (!(t instanceof Element)) return;

      if (t.classList.contains('wl-img-file')) {
        const file = t.files && t.files[0];
        if (!file) return;
        const block = t.closest('.wl-block');
        if (!block) return;
        const img = block.querySelector('.wl-img-el');
        const empty = block.querySelector('.wl-img-empty');
        if (block._objectUrl) {
          try { URL.revokeObjectURL(block._objectUrl); } catch (err) { /* ignore */ }
        }
        block._objectUrl = URL.createObjectURL(file);
        if (img) { img.src = block._objectUrl; img.hidden = false; }
        if (empty) empty.hidden = true;
        const srcInput = block.querySelector('.wl-img-src');
        if (srcInput && !srcInput.value.trim()) {
          srcInput.value = file.name;
          updateImageFieldPreview(block);
          scheduleSync();
        }
        t.value = '';
        return;
      }

      if (t.classList.contains('wl-img-align') || t.classList.contains('wl-img-src') || t.classList.contains('wl-img-caption')) {
        const block = t.closest('.wl-block');
        if (block) updateImageFieldPreview(block);
        scheduleSync();
      }
    });

    editor.addEventListener('paste', function (e) {
      if (state.preview) return;
      const t = e.target;
      if (!(t instanceof HTMLElement) || !t.isContentEditable) return;
      const cd = e.clipboardData || window.clipboardData;
      if (!cd) return;
      e.preventDefault();
      const text = cd.getData('text/plain');
      document.execCommand('insertText', false, text);
      scheduleSync();
    });

    editor.addEventListener('keydown', function (e) {
      if (state.preview) return;
      if (e.isComposing || e.keyCode === 229) return;
      const t = e.target;
      if (!(t instanceof HTMLElement) || !t.isContentEditable) return;

      const cell = t.closest('td, th');
      if (cell && e.key === 'Tab') {
        e.preventDefault();
        moveTableCell(cell, 0, e.shiftKey ? -1 : 1);
        return;
      }
      if (cell && e.key === 'Enter') {
        e.preventDefault();
        if (e.shiftKey) {
          document.execCommand('insertLineBreak', false, null);
          scheduleSync();
        } else {
          moveTableCell(cell, 1, 0);
        }
        return;
      }
      if (t.tagName === 'CAPTION' && (e.key === 'Enter' || e.key === 'Tab')) {
        e.preventDefault();
        const table = t.closest('table');
        const first = table && table.querySelector('th, td');
        if (first) placeCaretAtEnd(first);
        return;
      }
      if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey) {
        if (t.tagName === 'LI') {
          e.preventDefault();
          splitListItem(t);
          return;
        }
        if (t.classList.contains('wl-editable')) {
          e.preventDefault();
          splitEditableBlock(t);
          return;
        }
      }
      if (e.key === 'Backspace') {
        const isEmptyP = t.classList.contains('wl-p') && t.textContent.replace(/\u00a0/g, ' ').trim() === '' &&
          !t.querySelector('.wl-wikilink, .wl-cite, .wl-extlink');
        const isEmptyLi = t.tagName === 'LI' && t.textContent.replace(/\u00a0/g, ' ').trim() === '' &&
          !t.querySelector('.wl-wikilink, .wl-cite, .wl-extlink');
        const sel = window.getSelection();
        const collapsed = !sel || !sel.rangeCount ? true : sel.isCollapsed;
        if ((isEmptyP || isEmptyLi) && collapsed) {
          if (isEmptyLi) {
            const list = t.closest('ul, ol');
            if (list && list.children.length > 1) {
              e.preventDefault();
              pushUndo();
              const nextLi = t.nextElementSibling || t.previousElementSibling;
              t.remove();
              if (nextLi) placeCaretAtEnd(nextLi);
              syncSourceNow();
              return;
            }
          }
          const block = t.closest('.wl-block');
          if (!block) return;
          e.preventDefault();
          pushUndo();
          const prevBlock = block.previousElementSibling;
          const nextBlock = block.nextElementSibling;
          block.remove();
          if (!editor.querySelector('.wl-block')) {
            const p = renderBlock({ type: 'p', html: '' });
            editor.appendChild(p);
            placeCaretAtEnd(p.querySelector('.wl-editable'));
          } else if (prevBlock) {
            const ed = prevBlock.querySelector('.wl-editable, td, th, caption, li');
            if (ed) placeCaretAtEnd(ed);
          } else if (nextBlock) {
            const ed = nextBlock.querySelector('.wl-editable, td, th, caption, li');
            if (ed) placeCaretAtStart(ed);
          }
          syncSourceNow();
          return;
        }
      }
    });
  }

  function bindToolbar() {
    $$('.tool-btn').forEach(function (btn) {
      btn.addEventListener('mousedown', function (e) { e.preventDefault(); });
    });

    $('#btnBold').addEventListener('click', function () {
      if (state.preview) return;
      const sel = window.getSelection();
      if (!sel || !sel.rangeCount || sel.isCollapsed) {
        showToast('请先在正文或表格中选中要加粗的文字');
        return;
      }
      if (!editor.contains(sel.getRangeAt(0).commonAncestorContainer)) {
        showToast('请先在正文或表格中选中文字');
        return;
      }
      pushUndo();
      document.execCommand('styleWithCSS', false, false);
      document.execCommand('bold', false, null);
      syncSourceNow();
    });

    $('#btnWikilink').addEventListener('click', function () {
      if (state.preview) return;
      if (!canInsertAtCaret()) { showToast('请先在正文或表格中点击要插入的位置'); return; }
      openLinkModal(null);
    });
    $('#btnExtlink').addEventListener('click', function () {
      if (state.preview) return;
      if (!canInsertAtCaret()) { showToast('请先在正文或表格中点击要插入的位置'); return; }
      openExtlinkModal(null);
    });
    $('#btnCite').addEventListener('click', function () {
      if (state.preview) return;
      if (!canInsertAtCaret()) { showToast('请先在正文或表格中点击要插入的位置'); return; }
      openCiteModal(null);
    });

    $('#btnAddP').addEventListener('click', addParagraph);
    $('#btnAddImage').addEventListener('click', addImage);
    $('#btnAddTable').addEventListener('click', addTable);
    $('#btnAddList').addEventListener('click', addList);

    blockTypeSel.addEventListener('change', function () {
      convertBlock(blockTypeSel.value);
    });
  }

  function bindTopbar() {
    const fileInput = $('#fileInput');
    $('#btnOpen').addEventListener('click', function () { fileInput.click(); });
    fileInput.addEventListener('change', function () {
      const file = fileInput.files && fileInput.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = function () {
        pushUndo();
        loadWikitext(String(reader.result || ''), { markDirty: true });
        showToast('已打开：' + file.name);
      };
      reader.readAsText(file, 'utf-8');
      fileInput.value = '';
    });

    $('#btnImport').addEventListener('click', openImportModal);
    $('#btnUndo').addEventListener('click', undo);
    $('#btnSource').addEventListener('click', function () { toggleSource(); });
    $('#btnPreview').addEventListener('click', function () { setPreview(!state.preview); });
    $('#btnCopy').addEventListener('click', function () { copyText(getExportSource()); });
    $('#btnDownload').addEventListener('click', downloadWiki);
  }

  function toggleSource(force) {
    const show = typeof force === 'boolean' ? force : !state.sourceOpen;
    state.sourceOpen = show;
    $('#sourcePanel').classList.toggle('hidden', !show);
    $('#btnSource').classList.toggle('active', show);
    if (show && !state.sourceDirty) sourceText.value = serializeArticle();
  }

  function bindSourcePanel() {
    sourceText.addEventListener('input', function () {
      state.sourceDirty = sourceText.value !== state.latestSource;
      updateSourceWarn();
    });
    $('#btnCopySource').addEventListener('click', function () {
      copyText(sourceText.value);
    });
    $('#btnApplySource').addEventListener('click', function () {
      const txt = sourceText.value;
      if (!txt.trim()) { showToast('源码为空'); return; }
      pushUndo();
      loadWikitext(txt, { markDirty: true });
      showToast('已应用到可视化编辑器');
    });
  }

  function bindModal() {
    const root = $('#modalRoot');
    root.addEventListener('click', function (e) {
      const t = e.target;
      if (t instanceof Element && t.closest('[data-modal-close]')) closeModal();
    });
    root.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && e.target instanceof HTMLElement && e.target.tagName === 'INPUT') {
        const primary = $('#modalFoot .modal-btn.primary');
        if (primary) {
          e.preventDefault();
          primary.click();
        }
      }
    });
  }

  function bindGlobalKeys() {
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && state.modalOpen) {
        closeModal();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'S')) {
        e.preventDefault();
        downloadWiki();
      }
    });
  }

  function init() {
    app = $('#app');
    editor = $('#editor');
    sourceText = $('#sourceText');
    blockTypeSel = $('#blockType');
    paperScroll = $('#paperScroll');

    bindEditorEvents();
    bindToolbar();
    bindTopbar();
    bindSourcePanel();
    bindModal();
    bindGlobalKeys();

    window.WFLSWikiEditor = {
      parseWikitext: parseWikitext,
      serializeArticle: serializeArticle,
      loadWikitext: loadWikitext,
      getState: function () { return state; },
      getEditor: function () { return editor; },
      getSource: function () { return serializeArticle(); },
      setPreview: setPreview
    };

    initContent();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
