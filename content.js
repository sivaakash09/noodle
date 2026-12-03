// AgentView page-map engine.
// Turns the current web page into a small, clean "AI view":
//   page type, main text, tables, and every usable button/link/field with a stable ID.
// Also performs actions on those IDs (click, type, select, check, scroll, highlight).
(() => {
  if (window.__agentView) return;

  const ID_ATTR = 'data-agent-id';
  const P_ATTR = 'data-agent-p';
  let nextId = 1;
  let nextP = 1;

  const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'SVG', 'CANVAS', 'IFRAME',
    'OBJECT', 'EMBED', 'HEAD', 'META', 'LINK', 'BUTTON', 'SELECT', 'OPTION', 'TEXTAREA']);
  const CHROME_SEL = 'nav,header,footer,aside,[role=navigation],[role=banner],[role=contentinfo],[role=complementary]';
  const COOKIE_SEL = '[id*=cookie i],[class*=cookie i],[id*=consent i],[class*=consent i],[id*=gdpr i],[class*=gdpr i]';
  const INTERACTIVE_SEL = [
    'a[href]', 'button', 'input:not([type=hidden])', 'select', 'textarea', 'summary',
    '[role=button]', '[role=link]', '[role=checkbox]', '[role=radio]', '[role=tab]', '[role=menuitem]',
    '[role=option]', '[role=switch]', '[role=combobox]', '[role=textbox]', '[role=searchbox]',
    '[contenteditable=""]', '[contenteditable=true]'
  ].join(',');
  const FIELD_TAGS = new Set(['INPUT', 'SELECT', 'TEXTAREA']);
  const CONTROL_TEXT_SEL = 'label,summary,[role=button],[role=checkbox],[role=radio],[role=switch],[role=tab],' +
    '[role=menuitem],[role=option],[role=combobox],[contenteditable=""],[contenteditable=true]';

  const LIMITS = { textChars: 12000, elements: 400, tables: 15, tableRows: 60, tableCols: 15, cell: 80, name: 100 };

  const clean = (s) => (s || '').replace(/\s+/g, ' ').trim();
  const cut = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

  // ---------- visibility ----------
  let visCache = new WeakMap();
  function isVisible(el) {
    if (!el || !el.isConnected) return false;
    if (visCache.has(el)) return visCache.get(el);
    let v;
    if (el.closest('[hidden],[aria-hidden="true"]')) v = false;
    else if (el.checkVisibility) {
      v = el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
      if (v) { const r = el.getBoundingClientRect(); v = r.width > 0 && r.height > 0; }
    } else {
      const st = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      v = st.display !== 'none' && st.visibility !== 'hidden' && parseFloat(st.opacity) > 0 && r.width > 0 && r.height > 0;
    }
    visCache.set(el, v);
    return v;
  }

  function inViewport(el) {
    const r = el.getBoundingClientRect();
    return r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;
  }

  // ---------- naming ----------
  function textOfIds(ids) {
    return clean(ids.split(/\s+/).map((id) => document.getElementById(id)).filter(Boolean)
      .map((n) => n.innerText || n.textContent).join(' '));
  }

  function nameOf(el) {
    const aria = clean(el.getAttribute('aria-label'));
    if (aria) return aria;
    const by = el.getAttribute('aria-labelledby');
    if (by) { const t = textOfIds(by); if (t) return t; }
    if (el.labels && el.labels.length) {
      // Label text without the text of any control inside it (e.g. <label>Quantity <select>…</select></label>).
      const t = clean([...el.labels].map((l) => {
        const c = l.cloneNode(true);
        c.querySelectorAll('select,input,textarea,button').forEach((n) => n.remove());
        return c.textContent;
      }).join(' '));
      if (t) return t;
    }
    const tag = el.tagName;
    if (tag === 'INPUT' && ['submit', 'button', 'reset'].includes((el.type || '').toLowerCase())) {
      if (clean(el.value)) return clean(el.value);
    }
    if (tag === 'INPUT' && el.type === 'image' && clean(el.alt)) return clean(el.alt);
    if (!FIELD_TAGS.has(tag)) {
      const t = clean(el.innerText || el.textContent);
      if (t) return t;
      const img = el.querySelector && el.querySelector('img[alt]');
      if (img && clean(img.alt)) return clean(img.alt);
    }
    const ph = clean(el.getAttribute('placeholder'));
    if (ph) return ph;
    const title = clean(el.getAttribute('title'));
    if (title) return title;
    if (el.name) return clean(el.name);
    if (el.id) return clean(el.id.replace(/[-_]+/g, ' '));
    return '';
  }

  function roleOf(el) {
    const r = el.getAttribute('role');
    if (r) return r;
    const t = el.tagName;
    if (t === 'A') return 'link';
    if (t === 'BUTTON' || t === 'SUMMARY') return 'button';
    if (t === 'SELECT') return 'select';
    if (t === 'TEXTAREA') return 'textbox';
    if (t === 'INPUT') {
      const ty = (el.type || 'text').toLowerCase();
      if (['button', 'submit', 'reset', 'image'].includes(ty)) return 'button';
      if (ty === 'checkbox') return 'checkbox';
      if (ty === 'radio') return 'radio';
      if (ty === 'range') return 'slider';
      if (ty === 'file') return 'file';
      if (ty === 'search') return 'searchbox';
      return 'textbox';
    }
    if (el.isContentEditable) return 'textbox';
    return 'button';
  }

  function regionOf(el) {
    if (el.closest('dialog[open],[role=dialog],[role=alertdialog],[aria-modal=true]')) return 'dialog';
    if (el.closest('nav,[role=navigation]')) return 'nav';
    if (el.closest('footer,[role=contentinfo]')) return 'footer';
    if (el.closest('aside,[role=complementary]')) return 'aside';
    if (el.closest('header,[role=banner]') && !el.closest('main,article,[role=main]')) return 'header';
    return 'main';
  }

  function idFor(el) {
    let id = el.getAttribute(ID_ATTR);
    if (!id) { id = 'e' + nextId++; el.setAttribute(ID_ATTR, id); }
    return id;
  }

  // ---------- interactive elements ----------
  function collectElements() {
    const all = [...document.querySelectorAll(INTERACTIVE_SEL)];
    const included = new Set();
    const out = [];
    all.forEach((el, docIndex) => {
      let visible = isVisible(el);
      // Custom-styled checkboxes/radios are often hidden; keep them if their label is visible.
      if (!visible && el.tagName === 'INPUT' && /^(checkbox|radio)$/i.test(el.type) && el.labels) {
        visible = [...el.labels].some(isVisible);
      }
      if (!visible) return;
      if (el.disabled && el.tagName !== 'INPUT') { /* keep, marked disabled */ }
      // Skip elements nested inside another included control (e.g. <span role=button> inside <a>).
      if (!FIELD_TAGS.has(el.tagName)) {
        const parent = el.parentElement && el.parentElement.closest(INTERACTIVE_SEL);
        if (parent && included.has(parent)) return;
      }
      included.add(el);
      out.push({ el, docIndex, view: inViewport(el) });
    });

    let chosen = out;
    if (out.length > LIMITS.elements) {
      chosen = [...out].sort((a, b) => (b.view - a.view) || (a.docIndex - b.docIndex))
        .slice(0, LIMITS.elements).sort((a, b) => a.docIndex - b.docIndex);
    }

    return {
      total: out.length,
      list: chosen.map(({ el, view }) => {
        const role = roleOf(el);
        const item = { id: idFor(el), role, name: cut(nameOf(el), LIMITS.name) };
        const region = regionOf(el);
        if (region !== 'main') item.region = region;
        if (!view) item.offscreen = true;
        if (el.disabled || el.getAttribute('aria-disabled') === 'true') item.disabled = true;
        if (el.tagName === 'A') {
          const href = el.getAttribute('href') || '';
          if (href && !href.startsWith('javascript:')) {
            try {
              const u = new URL(href, location.href);
              item.href = cut(u.origin === location.origin ? u.pathname + u.search + u.hash : u.href, 150);
            } catch (_) { /* ignore bad URLs */ }
          }
        }
        if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') {
          const ty = (el.type || 'text').toLowerCase();
          if (el.tagName === 'INPUT' && !['text', 'search', 'submit', 'button', 'checkbox', 'radio'].includes(ty)) item.type = ty;
          if (ty === 'password') item.value = el.value ? '(filled)' : '';
          else if (!['checkbox', 'radio', 'submit', 'button', 'reset', 'image', 'file'].includes(ty)) item.value = cut(el.value || '', 60);
          if (el.required) item.required = true;
        }
        if (el.isContentEditable && !FIELD_TAGS.has(el.tagName)) item.value = cut(clean(el.innerText), 60);
        if (/^(checkbox|radio)$/i.test(el.type || '') || /^(checkbox|radio|switch)$/.test(role)) {
          item.checked = el.checked ?? el.getAttribute('aria-checked') === 'true';
        }
        if (el.tagName === 'SELECT') {
          const opts = [...el.options];
          item.value = el.selectedOptions[0] ? clean(el.selectedOptions[0].text) : '';
          item.options = opts.slice(0, 30).map((o) => cut(clean(o.text), 40));
          if (opts.length > 30) item.moreOptions = opts.length - 30;
        }
        return item;
      })
    };
  }

  // ---------- main text ----------
  function mainRoot() {
    const bodyLen = (document.body.innerText || '').length || 1;
    const mains = [...document.querySelectorAll('main,[role=main]')].filter(isVisible);
    const best = (list) => list.sort((a, b) => (b.innerText || '').length - (a.innerText || '').length)[0];
    const m = best(mains);
    if (m && (m.innerText || '').length >= 0.3 * bodyLen) return m;
    const arts = [...document.querySelectorAll('article')].filter(isVisible);
    const a = best(arts);
    if (a && (a.innerText || '').length >= 0.4 * bodyLen) return a;
    return document.body;
  }

  function collectText(root) {
    const displayCache = new Map();
    const display = (el) => {
      if (!displayCache.has(el)) displayCache.set(el, getComputedStyle(el).display);
      return displayCache.get(el);
    };
    const blockOf = (node) => {
      let el = node.parentElement;
      while (el && el !== root) {
        const d = display(el);
        if (!(d === 'inline' || d === 'contents' || d.startsWith('inline'))) break;
        el = el.parentElement;
      }
      return el || root;
    };
    const skipCache = new Map();
    const skipped = (el) => {
      if (skipCache.has(el)) return skipCache.get(el);
      let s = false;
      for (let p = el; p && p !== root.parentElement; p = p.parentElement) {
        if (SKIP_TAGS.has(p.tagName)) { s = true; break; }
      }
      if (!s && el.closest('table')) s = true;                       // tables handled separately
      if (!s && root === document.body && el.closest(CHROME_SEL)) s = true; // menus, headers, footers
      if (!s && el.closest(COOKIE_SEL)) s = true;                     // cookie banners
      if (!s && el.closest(CONTROL_TEXT_SEL)) s = true;               // labels/buttons: already listed as actions
      skipCache.set(el, s);
      return s;
    };

    const blocks = [];
    let current = null;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const txt = n.nodeValue;
      if (!txt || !txt.trim()) continue;
      const parent = n.parentElement;
      if (!parent || skipped(parent)) continue;
      const block = blockOf(n);
      if (!isVisible(block)) continue;
      if (current && current.el === block) current.parts.push(txt);
      else { current = { el: block, parts: [txt] }; blocks.push(current); }
    }

    const lines = [];
    const headings = [];
    let chars = 0;
    let truncated = false;
    let last = '';
    for (const b of blocks) {
      let t = clean(b.parts.join(''));
      if (t.length < 2 || t === last) continue;
      last = t;
      const tag = b.el.tagName;
      const h = /^H([1-6])$/.exec(tag);
      if (h) { headings.push({ level: +h[1], text: cut(t, 120) }); t = '#'.repeat(+h[1]) + ' ' + t; }
      else if (tag === 'LI') t = '- ' + t;
      // Give each text block a stable ID so a tutor can spotlight or point at it.
      let pid = b.el.getAttribute(P_ATTR);
      if (!pid) { pid = 'p' + nextP++; b.el.setAttribute(P_ATTR, pid); }
      t = `[${pid}] ` + t;
      if (chars + t.length > LIMITS.textChars) { truncated = true; break; }
      lines.push(t);
      chars += t.length + 1;
    }
    return { text: lines.join('\n'), headings: headings.slice(0, 40), truncated, paragraphs: lines.length };
  }

  // ---------- tables ----------
  function collectTables() {
    const out = [];
    for (const t of document.querySelectorAll('table')) {
      if (out.length >= LIMITS.tables) break;
      if (t.parentElement && t.parentElement.closest('table')) continue;           // nested
      if (/^(presentation|none)$/.test(t.getAttribute('role') || '')) continue;   // layout tables
      if (!isVisible(t)) continue;
      const rows = [...t.rows];
      if (rows.length < 2) continue;
      const grid = rows.slice(0, LIMITS.tableRows).map((r) =>
        [...r.cells].slice(0, LIMITS.tableCols).map((c) => cut(clean(c.innerText), LIMITS.cell)));
      if (Math.max(...grid.map((r) => r.length)) < 2) continue;
      let headers = null;
      let skip = 0;
      if (t.tHead && t.tHead.rows.length) {
        skip = t.tHead.rows.length;
        headers = grid[skip - 1];
      } else if ([...rows[0].cells].every((c) => c.tagName === 'TH')) {
        skip = 1;
        headers = grid[0];
      }
      const id = 't' + (out.length + 1);
      t.setAttribute('data-agent-table', id);
      out.push({
        id,
        caption: t.caption ? cut(clean(t.caption.innerText), 120) : '',
        headers,
        rows: grid.slice(skip).filter((r) => r.some((c) => c)),
        totalRows: rows.length - skip,
        truncated: rows.length > LIMITS.tableRows
      });
    }
    return out;
  }

  // ---------- page type ----------
  function pageType(text, elements, tables) {
    const pageText = (document.body.innerText || '').slice(0, 20000);
    const lower = pageText.toLowerCase();
    if (document.querySelector('input[type=password]') && elements.list.some((e) => e.type === 'password')) return 'login';
    if (/[?&](q|query|search|s|k|keywords?)=/i.test(location.search)) return 'search-results';
    if (/add to (cart|bag|basket)|buy now/.test(lower) && /[$€£₹¥]\s?\d/.test(pageText)) return 'product';
    const fields = elements.list.filter((e) => ['textbox', 'searchbox', 'select', 'checkbox', 'radio'].includes(e.role) && !e.region);
    const tableCells = tables.reduce((s, t) => s + t.rows.length * (t.headers ? t.headers.length : 1), 0);
    if (tableCells > 40 && tableCells * 15 > text.length) return 'data-table';
    if (fields.length >= 3 && text.length < 3000) return 'form';
    if (document.querySelector('article') || text.length > 2500) return 'article';
    return 'general';
  }

  // ---------- compact text for an AI model ----------
  function toText(map, opts = {}) {
    const maxText = opts.maxText ?? 8000;
    const maxEls = opts.maxElements ?? 250;
    const out = [];
    out.push(`PAGE: ${map.title}`);
    out.push(`URL: ${map.url}`);
    out.push(`TYPE: ${map.pageType}`);
    out.push('--- CONTENT ---');
    out.push(map.text.length > maxText ? map.text.slice(0, maxText) + '\n…(more text not shown)' : (map.text || '(no main text)'));
    if (map.tables.length) {
      out.push('--- TABLES ---');
      for (const t of map.tables) {
        out.push(`[${t.id}]${t.caption ? ' ' + t.caption : ''} (${t.totalRows} rows${t.truncated ? ', first ' + t.rows.length + ' shown' : ''})`);
        if (t.headers) out.push('  ' + t.headers.join(' | '));
        for (const r of t.rows.slice(0, 25)) out.push('  ' + r.join(' | '));
        if (t.rows.length > 25) out.push(`  …${t.rows.length - 25} more rows`);
      }
    }
    out.push('--- ACTIONS ---');
    for (const e of map.elements.slice(0, maxEls)) {
      let line = `[${e.id}] ${e.role}${e.type ? ':' + e.type : ''} "${e.name}"`;
      if (e.value !== undefined) line += ` value="${e.value}"`;
      if (e.checked !== undefined) line += e.checked ? ' (checked)' : ' (unchecked)';
      if (e.options) line += ` options=[${e.options.join(', ')}${e.moreOptions ? ', +' + e.moreOptions + ' more' : ''}]`;
      if (e.href) line += ` -> ${e.href}`;
      if (e.disabled) line += ' (disabled)';
      if (e.region) line += ` {${e.region}}`;
      if (e.offscreen) line += ' {offscreen}';
      out.push(line);
    }
    if (map.elements.length > maxEls) out.push(`…${map.elements.length - maxEls} more actions not shown`);
    return out.join('\n');
  }

  // ---------- build the full map ----------
  function buildMap(opts = {}) {
    const t0 = performance.now();
    visCache = new WeakMap();
    const root = mainRoot();
    const elements = collectElements();
    const tables = collectTables();
    const { text, headings, truncated, paragraphs } = collectText(root);
    const map = {
      url: location.href,
      title: clean(document.title),
      lang: document.documentElement.lang || '',
      pageType: pageType(text, elements, tables),
      headings,
      text,
      textTruncated: truncated,
      tables,
      elements: elements.list,
      elementsTotal: elements.total
    };
    const aiText = toText(map, opts);
    const raw = document.documentElement.outerHTML.length;
    map.stats = {
      rawHtmlChars: raw,
      aiTextChars: aiText.length,
      approxRawTokens: Math.round(raw / 4),
      approxAiTokens: Math.round(aiText.length / 4),
      smallerBy: Math.max(1, Math.round(raw / Math.max(1, aiText.length))),
      paragraphs,
      buildMs: Math.round(performance.now() - t0)
    };
    return { map, text: aiText };
  }

  // ---------- actions ----------
  function find(id) {
    return document.querySelector(`[${ID_ATTR}="${CSS.escape(id)}"]`);
  }

  function setNativeValue(el, value) {
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
    setter.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function pressEnter(el) {
    const o = { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true };
    const down = new KeyboardEvent('keydown', o);
    el.dispatchEvent(down);
    el.dispatchEvent(new KeyboardEvent('keypress', o));
    el.dispatchEvent(new KeyboardEvent('keyup', o));
    // If the page did not handle Enter itself, submit the form the normal way.
    if (!down.defaultPrevented && el.form) {
      if (el.form.requestSubmit) el.form.requestSubmit(); else el.form.submit();
    }
  }

  let flash = null; // { el, outline, offset, timer }
  function clearHighlight() {
    if (!flash) return;
    clearTimeout(flash.timer);
    flash.el.style.outline = flash.outline;
    flash.el.style.outlineOffset = flash.offset;
    flash = null;
  }
  function highlight(el, ms = 1500) {
    clearHighlight();
    flash = { el, outline: el.style.outline, offset: el.style.outlineOffset, timer: null };
    el.style.outline = '3px solid #d85a30';
    el.style.outlineOffset = '2px';
    flash.timer = setTimeout(clearHighlight, ms);
  }


  // ---------- teaching visuals (Noodle) ----------
  const NS = 'noodle-ui';
  function ensureStyles() {
    if (document.getElementById(NS + '-style')) return;
    const st = document.createElement('style');
    st.id = NS + '-style';
    st.textContent = `
      .${NS}{position:absolute;pointer-events:none;z-index:2147483601}
      .${NS}-mark{background:rgba(255,205,70,.55);border-radius:4px;mix-blend-mode:multiply;transform-origin:left center;animation:${NS}-sweep .55s ease-out both}
      .${NS}-spot{z-index:2147483600;border-radius:12px;box-shadow:0 0 0 4px #F6C343,0 0 0 100vmax rgba(30,20,10,.45);animation:${NS}-fade .4s ease-out both}
      .${NS}-ptr{position:absolute;z-index:2147483646;pointer-events:none;display:flex;align-items:flex-start;gap:2px;transition:left .65s cubic-bezier(.3,1.3,.5,1),top .65s cubic-bezier(.3,1.3,.5,1)}
      .${NS}-ptr span{margin-top:18px;background:#C8401E;color:#fff;font:700 11px/1 system-ui,sans-serif;border-radius:999px;padding:4px 8px;box-shadow:0 2px 6px rgba(0,0,0,.2)}
      .${NS}-badge{position:absolute;z-index:2147483646;pointer-events:none;background:#2B2118;color:#FFF9F0;font:600 12px system-ui,sans-serif;border-radius:999px;padding:6px 12px;animation:${NS}-fade .3s ease-out both}
      @keyframes ${NS}-sweep{from{transform:scaleX(0)}to{transform:scaleX(1)}}
      @keyframes ${NS}-fade{from{opacity:0}to{opacity:1}}
      @media (prefers-reduced-motion: reduce){.${NS}-mark,.${NS}-spot,.${NS}-badge{animation:none}.${NS}-ptr{transition:none}}
    `;
    document.documentElement.appendChild(st);
  }

  function findAny(id) {
    if (!id) return null;
    return document.querySelector(`[${ID_ATTR}="${CSS.escape(id)}"]`) || document.querySelector(`[${P_ATTR}="${CSS.escape(id)}"]`);
  }

  function docRect(r) {
    return { left: r.left + scrollX, top: r.top + scrollY, width: r.width, height: r.height };
  }

  function place(div, r, pad = 0) {
    div.style.left = (r.left - pad) + 'px';
    div.style.top = (r.top - pad) + 'px';
    div.style.width = (r.width + pad * 2) + 'px';
    div.style.height = (r.height + pad * 2) + 'px';
  }

  // Visuals remember what they point at, so they can be redrawn if the page layout changes.
  let live = [];
  let relayoutTimer = null;
  function relayout() {
    const items = live;
    live = [];
    document.querySelectorAll(`.${NS}-spot,.${NS}-mark`).forEach((n) => n.remove());
    for (const it of items) it.draw(false);
  }
  addEventListener('resize', () => { clearTimeout(relayoutTimer); relayoutTimer = setTimeout(relayout, 150); });

  function clearVisuals(kind) {
    if (!kind) live = [];
    else if (kind === 'spot') live = live.filter((x) => x.kind !== 'spot');
    document.querySelectorAll(kind ? `.${NS}-${kind}` : `.${NS},.${NS}-ptr,.${NS}-badge`).forEach((n) => n.remove());
  }

  // Find exact words on the page (inside one block if given) and return a DOM Range.
  function findText(text, within) {
    const want = clean(text).toLowerCase();
    if (!want) return null;
    const root = within || document.body;
    const nodes = [];
    let joined = '';
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const p = n.parentElement;
      if (!p || SKIP_TAGS.has(p.tagName) || p.closest('.' + NS)) continue;
      nodes.push({ n, start: joined.length });
      joined += n.nodeValue;
    }
    // Compare with collapsed whitespace, keeping a map back to original offsets.
    let norm = '';
    const map = [];
    let prevSpace = false;
    for (let i = 0; i < joined.length; i++) {
      const ch = joined[i];
      if (/\s/.test(ch)) { if (!prevSpace) { norm += ' '; map.push(i); } prevSpace = true; }
      else { norm += ch.toLowerCase(); map.push(i); prevSpace = false; }
    }
    const at = norm.indexOf(want);
    if (at < 0) return null;
    const startAbs = map[at];
    const endAbs = map[at + want.length - 1] + 1;
    const locate = (abs) => {
      for (let i = nodes.length - 1; i >= 0; i--) if (nodes[i].start <= abs) return { node: nodes[i].n, off: abs - nodes[i].start };
      return null;
    };
    const a = locate(startAbs);
    const b = locate(endAbs - 1);
    if (!a || !b) return null;
    const range = document.createRange();
    range.setStart(a.node, a.off);
    range.setEnd(b.node, Math.min(b.node.nodeValue.length, b.off + 1));
    return range;
  }

  // The box around an element's actual text (a full-width block's box is much wider than its words).
  function textRect(el) {
    const rg = document.createRange();
    rg.selectNodeContents(el);
    const r = rg.getBoundingClientRect();
    return (r.width > 0 && r.height > 0) ? r : el.getBoundingClientRect();
  }

  function pointerTo(r) {
    ensureStyles();
    let ptr = document.querySelector(`.${NS}-ptr`);
    const x = r.left + Math.min(r.width * 0.5, 220);
    const y = r.top + r.height - 6;
    if (!ptr) {
      ptr = document.createElement('div');
      ptr.className = `${NS}-ptr`;
      ptr.innerHTML = '<svg width="28" height="28" viewBox="0 0 24 24"><path d="M4 3l15 7-6.5 2L10 19z" fill="#C8401E" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg><span>Noodle</span>';
      ptr.style.left = (x + 30) + 'px';
      ptr.style.top = (y + 30) + 'px';
      document.body.appendChild(ptr);
      void ptr.offsetWidth;
    }
    ptr.style.left = x + 'px';
    ptr.style.top = y + 'px';
  }

  function teach(a) {
    ensureStyles();
    const scroll = (el) => el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    if (a.type === 'clear') { clearVisuals(); return { ok: true }; }

    if (a.type === 'spotlight') {
      const el = findAny(a.id);
      let r;
      if (el) { scroll(el); r = docRect(textRect(el)); }
      else if (a.text) { const rg = findText(a.text); if (!rg) return { ok: false, error: `Text not found: "${a.text}"` }; scroll(rg.startContainer.parentElement); r = docRect(rg.getBoundingClientRect()); }
      else return { ok: false, error: `Nothing to spotlight (${a.id}).` };
      clearVisuals('spot');
      const target = el || null;
      const range = el ? null : findText(a.text);
      const item = { kind: 'spot', draw(animate) {
        const rr = target ? docRect(textRect(target)) : docRect(range.getBoundingClientRect());
        const d = document.createElement('div');
        d.className = `${NS} ${NS}-spot`;
        if (!animate) d.style.animation = 'none';
        place(d, rr, 8);
        document.body.appendChild(d);
        live.push(item);
      } };
      item.draw(true);
      return { ok: true };
    }

    if (a.type === 'highlight') {
      const within = findAny(a.id);
      const rg = findText(a.text || '', within || undefined) || (within ? findText(a.text || '') : null);
      if (!rg) return { ok: false, error: `Text not found on the page: "${a.text}". Copy words exactly from CONTENT.` };
      scroll(rg.startContainer.parentElement);
      const item = { kind: 'mark', draw(animate) {
        [...rg.getClientRects()].filter((r) => r.width > 2).forEach((cr, i) => {
          const d = document.createElement('div');
          d.className = `${NS} ${NS}-mark`;
          if (animate) d.style.animationDelay = (i * 0.12) + 's'; else d.style.animation = 'none';
          place(d, docRect(cr), 1);
          document.body.appendChild(d);
        });
        if (a.point !== false) pointerTo(docRect(rg.getBoundingClientRect()));
        live.push(item);
      } };
      item.draw(true);
      return { ok: true };
    }

    if (a.type === 'point') {
      const el = findAny(a.id);
      if (el) { scroll(el); pointerTo(docRect(textRect(el))); return { ok: true }; }
      if (a.text) { const rg = findText(a.text); if (rg) { scroll(rg.startContainer.parentElement); pointerTo(docRect(rg.getBoundingClientRect())); return { ok: true }; } }
      return { ok: false, error: `Nothing to point at (${a.id || a.text}).` };
    }

    if (a.type === 'play_clip') {
      const vids = [...document.querySelectorAll('video')].filter(isVisible)
        .sort((x, y) => (y.clientWidth * y.clientHeight) - (x.clientWidth * x.clientHeight));
      const v = vids[0];
      if (!v) return { ok: false, error: 'No video on this page.' };
      const start = Math.max(0, Number(a.start) || 0);
      const end = Number(a.end) > start ? Number(a.end) : start + 45;
      scroll(v);
      v.currentTime = start;
      const stopAt = () => { if (v.currentTime >= end) { v.pause(); v.removeEventListener('timeupdate', stopAt); } };
      v.addEventListener('timeupdate', stopAt);
      const fmtT = (s) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
      clearVisuals('badge');
      const r = docRect(v.getBoundingClientRect());
      const badge = document.createElement('div');
      badge.className = `${NS}-badge`;
      badge.textContent = `Noodle clip · ${fmtT(start)} to ${fmtT(end)}`;
      badge.style.left = (r.left + 12) + 'px';
      badge.style.top = (r.top + 12) + 'px';
      document.body.appendChild(badge);
      const p = v.play();
      if (p && p.catch) p.catch(() => {});
      return { ok: true, note: `Video set to ${fmtT(start)}; it stops at ${fmtT(end)}. If it did not start, the person may need to press play once.` };
    }
    return null;
  }

  function act(a) {
    try {
      const t = teach(a);
      if (t) return t;
      if (a.type === 'scroll') {
        if (a.id) { const t = find(a.id); if (t) t.scrollIntoView({ block: 'center' }); }
        else window.scrollBy(0, (a.direction === 'up' ? -1 : 1) * innerHeight * 0.8);
        return { ok: true };
      }
      const el = a.id ? find(a.id) : null;
      if (!el) return { ok: false, error: `Element ${a.id} not found. The page may have changed; read it again.` };

      switch (a.type) {
        case 'flash':
          el.scrollIntoView({ block: 'center', behavior: 'smooth' });
          highlight(el);
          return { ok: true };
        case 'click': {
          el.scrollIntoView({ block: 'center' });
          highlight(el, 800);
          if (el.focus) el.focus({ preventScroll: true });
          el.click();
          return { ok: true };
        }
        case 'type': {
          if (el.type === 'password') return { ok: false, error: 'Typing into password fields is not allowed. The user must type it.' };
          el.scrollIntoView({ block: 'center' });
          highlight(el, 800);
          el.focus();
          const text = String(a.text ?? '');
          if (el.isContentEditable && !FIELD_TAGS.has(el.tagName)) {
            el.textContent = text;
            el.dispatchEvent(new InputEvent('input', { bubbles: true }));
          } else {
            setNativeValue(el, text);
          }
          if (a.submit) pressEnter(el);
          return { ok: true };
        }
        case 'select': {
          if (el.tagName !== 'SELECT') return { ok: false, error: `${a.id} is not a dropdown.` };
          const want = String(a.value ?? '').toLowerCase();
          const opt = [...el.options].find((o) => o.value.toLowerCase() === want || clean(o.text).toLowerCase() === want)
            || [...el.options].find((o) => clean(o.text).toLowerCase().includes(want));
          if (!opt) return { ok: false, error: `No option matching "${a.value}".` };
          el.value = opt.value;
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
          return { ok: true };
        }
        case 'check': {
          const want = a.checked !== false;
          const isChecked = el.checked ?? el.getAttribute('aria-checked') === 'true';
          if (isChecked !== want) el.click();
          return { ok: true };
        }
        default:
          return { ok: false, error: `Unknown action "${a.type}".` };
      }
    } catch (err) {
      return { ok: false, error: String(err && err.message || err) };
    }
  }

  window.__agentView = {
    map: (opts) => buildMap(opts),
    act: (a) => act(a),
    version: 1
  };
})();
