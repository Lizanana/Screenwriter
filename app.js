/* Screenwriter app logic. Depends on js/fountain.js (window.Fountain). */
(function () {
  'use strict';

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var esc = Fountain.escapeHtml;

  var KEY = 'screenwriter.v1';
  var MAX_SNAPSHOTS = 10;

  var SAMPLE = [
    'Title: My First Screenplay',
    'Credit: Written by',
    'Author: Your Name',
    '',
    'FADE IN:',
    '',
    'INT. COFFEE SHOP - MORNING',
    '',
    'Rain streaks the window. A WRITER (30s) stares at a blinking cursor.',
    '',
    'WRITER',
    '(muttering)',
    'Every great script starts with one bad page.',
    '',
    'The BARISTA slides a cup across the counter.',
    '',
    'BARISTA',
    'On the house. Looks like you need it.',
    '',
    'CUT TO:',
    '',
    'EXT. CITY STREET - CONTINUOUS',
    '',
    'The Writer steps out, smiling for the first time. *Click the ? button for the full guide.*',
    '',
    '> THE END <',
    ''
  ].join('\n');

  /* ---------------------------------------------------------------- state */
  var db = loadDb();
  var parsed = null;
  var lineStarts = [0];
  var previewEls = [];
  var renderTimer = null, saveTimer = null, syncTimer = null;
  var completion = null;

  var editor = $('#editor');
  var preview = $('#preview');
  var previewPane = $('#previewPane');
  var appEl = $('#app');

  function uid() { return 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

  function newScript(text) {
    return { id: uid(), title: 'Untitled', text: text || '', updated: Date.now(), snapshots: [] };
  }

  function loadDb() {
    var d = null;
    try { d = JSON.parse(localStorage.getItem(KEY)); } catch (e) { /* ignore */ }
    if (!d || !Array.isArray(d.scripts) || !d.scripts.length) {
      var s = newScript(SAMPLE);
      d = { scripts: [s], currentId: s.id, settings: {}, lastBackup: 0 };
    }
    d.settings = d.settings || {};
    if (!d.scripts.some(function (x) { return x.id === d.currentId; })) d.currentId = d.scripts[0].id;
    return d;
  }

  function persist() {
    try {
      localStorage.setItem(KEY, JSON.stringify(db));
      setSaved(true);
      return true;
    } catch (e) {
      toast('Could not save: browser storage is full. Export a backup and delete old snapshots.');
      setSaved(false);
      return false;
    }
  }

  function current() {
    return db.scripts.filter(function (s) { return s.id === db.currentId; })[0];
  }

  function setSaved(ok) { $('#stSaved').textContent = ok ? 'Saved' : 'Not saved!'; }

  /* ---------------------------------------------------------------- util */
  var toastTimer;
  function toast(msg) {
    var t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2800);
  }

  function download(name, content, type) {
    var blob = new Blob([content], { type: type || 'text/plain;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  function safeName(s) {
    return (s || 'Untitled').replace(/[^\p{L}\p{N} ._-]+/gu, '').trim().slice(0, 80) || 'Untitled';
  }

  function ago(ts) {
    if (!ts) return 'never';
    var m = Math.round((Date.now() - ts) / 60000);
    if (m < 1) return 'just now';
    if (m < 60) return m + ' min ago';
    var h = Math.round(m / 60);
    if (h < 48) return h + ' h ago';
    return Math.round(h / 24) + ' days ago';
  }

  function deriveTitle(p, text) {
    var t = p.title && p.title.title ? Fountain.stripInline(p.title.title).replace(/\n/g, ' ') : '';
    if (t) return t;
    var first = p.elements.filter(function (e) { return e.type === 'scene'; })[0];
    return first ? first.text : (text.trim() ? text.trim().split('\n')[0].slice(0, 40) : 'Untitled');
  }

  /* ---------------------------------------------------------------- render */
  function scheduleRender() {
    clearTimeout(renderTimer);
    renderTimer = setTimeout(renderAll, 180);
    clearTimeout(saveTimer);
    setSaved(false);
    saveTimer = setTimeout(saveCurrent, 500);
  }

  function saveCurrent() {
    var s = current();
    if (!s) return;
    s.text = editor.value;
    s.updated = Date.now();
    if (parsed) s.title = deriveTitle(parsed, s.text);
    persist();
  }

  function renderAll() {
    var text = editor.value;
    parsed = Fountain.parse(text);

    lineStarts = [0];
    for (var i = 0; i < text.length; i++) if (text.charCodeAt(i) === 10) lineStarts.push(i + 1);

    var o = db.settings;
    preview.innerHTML = Fountain.render(parsed, { showNotes: !!o.notes, outline: !!o.outline, sceneNumbers: true });
    previewEls = $$('[data-line]', preview).map(function (el) { return { el: el, line: +el.getAttribute('data-line') }; });

    var s = current();
    if (s) { s.title = deriveTitle(parsed, text); $('#scriptTitle').textContent = s.title; document.title = s.title + ' - Screenwriter'; }

    renderNav();
    renderCast();
    renderPlaces();

    var st = parsed.stats;
    var nScenes = parsed.scenes.filter(function (x) { return x.kind === 'scene'; }).length;
    $('#stScenes').textContent = nScenes + (nScenes === 1 ? ' scene' : ' scenes');
    $('#stWords').textContent = st.words.toLocaleString() + ' words';
    $('#stPages').textContent = '≈ ' + st.pages + (st.pages === 1 ? ' page' : ' pages');
    updateBackupStatus();
    syncCaret();
  }

  /* -------------------------------------------------------------- caret/line */
  function caretLine() {
    var pos = editor.selectionStart, lo = 0, hi = lineStarts.length - 1;
    while (lo < hi) {
      var mid = (lo + hi + 1) >> 1;
      if (lineStarts[mid] <= pos) lo = mid; else hi = mid - 1;
    }
    return lo;
  }

  function syncCaret() {
    var line = caretLine();
    $('#stLine').textContent = 'Ln ' + (line + 1);

    var best = null;
    for (var i = 0; i < previewEls.length; i++) {
      if (previewEls[i].line <= line) best = previewEls[i]; else break;
    }
    $$('.current-el', preview).forEach(function (e) { e.classList.remove('current-el'); });
    if (best) {
      best.el.classList.add('current-el');
      if (appEl.classList.contains('preview-on') && document.activeElement === editor) {
        var r = best.el.getBoundingClientRect(), pr = previewPane.getBoundingClientRect();
        if (r.top < pr.top + 40 || r.bottom > pr.bottom - 40) {
          previewPane.scrollTop += r.top - pr.top - pr.height / 3;
        }
      }
    }
    // navigator highlight
    var cur = null;
    parsed && parsed.scenes.forEach(function (s) { if (s.line <= line) cur = s; });
    $$('#panel-scenes .nav-item').forEach(function (n) {
      n.classList.toggle('current', cur && +n.getAttribute('data-line') === cur.line);
    });
  }

  function scheduleSync() { clearTimeout(syncTimer); syncTimer = setTimeout(syncCaret, 80); }

  function caretTop(pos) {
    var m = $('#mirror');
    var cs = getComputedStyle(editor);
    m.style.width = editor.clientWidth + 'px';
    m.style.font = cs.font;
    m.style.padding = cs.padding;
    m.style.letterSpacing = cs.letterSpacing;
    m.textContent = editor.value.slice(0, pos);
    var span = document.createElement('span');
    span.textContent = '\u200b';
    m.appendChild(span);
    return span.offsetTop;
  }

  function jumpToLine(line, opts) {
    opts = opts || {};
    line = Math.max(0, Math.min(line, lineStarts.length - 1));
    var pos = lineStarts[line];
    var end = line + 1 < lineStarts.length ? lineStarts[line + 1] - 1 : editor.value.length;
    editor.focus({ preventScroll: true });
    editor.setSelectionRange(pos, opts.select ? end : pos);
    editor.scrollTop = Math.max(0, caretTop(pos) - editor.clientHeight / 3);
    syncCaret();
    if (appEl.classList.contains('nav-open')) appEl.classList.remove('nav-open');
  }

  /* ---------------------------------------------------------------- editing core */
  function applyText(newVal, selStart, selEnd) {
    var old = editor.value;
    if (selEnd == null) selEnd = selStart;
    if (old !== newVal) {
      var a = 0, max = Math.min(old.length, newVal.length);
      while (a < max && old.charCodeAt(a) === newVal.charCodeAt(a)) a++;
      var b = 0;
      while (b < max - a && old.charCodeAt(old.length - 1 - b) === newVal.charCodeAt(newVal.length - 1 - b)) b++;
      var ins = newVal.slice(a, newVal.length - b);
      editor.focus({ preventScroll: true });
      editor.setSelectionRange(a, old.length - b);
      var ok = false;
      try { ok = ins === '' ? document.execCommand('delete') : document.execCommand('insertText', false, ins); } catch (e) { ok = false; }
      if (!ok || editor.value !== newVal) editor.value = newVal;
    }
    editor.setSelectionRange(selStart, selEnd);
    scheduleRender();
  }

  function lineBounds(pos) {
    var v = editor.value;
    var s = v.lastIndexOf('\n', pos - 1) + 1;
    var e = v.indexOf('\n', pos);
    if (e < 0) e = v.length;
    return { start: s, end: e, text: v.slice(s, e) };
  }

  function prevLineBlank(start) {
    if (start === 0) return true;
    var v = editor.value;
    var ps = v.lastIndexOf('\n', start - 2) + 1;
    return v.slice(ps, start - 1).trim() === '';
  }

  function replaceLine(lb, newText, caretAtEnd) {
    var v = editor.value;
    var prefix = '';
    if (lb.start > 0 && !prevLineBlank(lb.start)) prefix = '\n';
    var nv = v.slice(0, lb.start) + prefix + newText + v.slice(lb.end);
    var pos = lb.start + prefix.length + newText.length;
    applyText(nv, caretAtEnd === false ? lb.start + prefix.length : pos);
  }

  function insertElement(kind) {
    var lb = lineBounds(editor.selectionStart);
    var t = lb.text.trim();
    var re = Fountain.SCENE_RE;
    if (kind === 'scene') {
      var next = 'INT. ';
      if (/^INT\.\/EXT\.?\s/i.test(t) || /^I\/E[. ]/i.test(t)) next = 'INT. ';
      else if (/^INT[. ]/i.test(t)) next = 'EXT. ';
      else if (/^EXT[. ]/i.test(t)) next = 'INT./EXT. ';
      if (re.test(t)) {
        var rest = t.replace(/^(INT\.\/EXT\.?|INT\.?\/EXT|I\/E\.?|INT\.?|EXT\.?|EST\.?)\s*/i, '');
        replaceLine(lb, next + rest);
      } else if (t === '') replaceLine(lb, 'INT. ');
      else replaceLine(lb, 'INT. ' + t.toUpperCase());
    } else if (kind === 'character') {
      if (t === '') { replaceLine(lb, ''); return; }
      var up = t.replace(/^[(@]+|[)]+$/g, '').toUpperCase();
      var v = editor.value;
      var prefix = lb.start > 0 && !prevLineBlank(lb.start) ? '\n' : '';
      var nv = v.slice(0, lb.start) + prefix + up + '\n' + v.slice(lb.end + (v.charAt(lb.end) === '\n' ? 1 : 0));
      applyText(nv, lb.start + prefix.length + up.length + 1);
    } else if (kind === 'paren') {
      var inner = t.replace(/^\(|\)$/g, '');
      var np = '(' + inner + ')';
      var v2 = editor.value;
      var nv2 = v2.slice(0, lb.start) + np + v2.slice(lb.end);
      applyText(nv2, lb.start + (inner ? np.length : 1));
    } else if (kind === 'transition') {
      var tr = t === '' ? 'CUT TO:' : t.toUpperCase();
      if (!/TO:$/.test(tr)) tr = '> ' + tr.replace(/^>\s*/, '');
      replaceLine(lb, tr);
    } else if (kind === 'note') {
      var s = editor.selectionStart, e = editor.selectionEnd, v3 = editor.value;
      var sel = v3.slice(s, e);
      applyText(v3.slice(0, s) + '[[' + sel + ']]' + v3.slice(e), s + 2, s + 2 + sel.length);
    }
  }

  function wrapSelection(mark) {
    var s = editor.selectionStart, e = editor.selectionEnd, v = editor.value;
    var sel = v.slice(s, e);
    var m = mark.length;
    if (sel.length >= 2 * m && sel.slice(0, m) === mark && sel.slice(-m) === mark) {
      applyText(v.slice(0, s) + sel.slice(m, -m) + v.slice(e), s, e - 2 * m);
    } else {
      applyText(v.slice(0, s) + mark + sel + mark + v.slice(e), s + m, e + m);
    }
  }

  /* ---------------------------------------------------------------- autocomplete */
  function tabComplete() {
    if (editor.selectionStart !== editor.selectionEnd) return false;
    var pos = editor.selectionStart;
    var lb = lineBounds(pos);
    if (pos !== lb.end) return false;
    var line = lb.text;
    if (!parsed) return false;

    // Cycling through an existing completion
    if (completion && completion.start === lb.start && completion.current === line) {
      completion.idx = (completion.idx + 1) % completion.options.length;
      return applyCompletion(lb, completion);
    }

    var options = [], prefix = '', head = '';
    var m = line.match(/^(INT\.\/EXT\.|EXT\.\/INT\.|INT\.|EXT\.|EST\.|I\/E\.|INT|EXT)\s+(.*)$/i);
    if (m && prevLineBlank(lb.start)) {
      head = m[1].toUpperCase() + ' ';
      prefix = m[2].toUpperCase();
      if (/ - /.test(prefix)) return false;
      options = parsed.locations.filter(function (l) { return l.indexOf(prefix) === 0 && l !== prefix; })
        .map(function (l) { return head + l + ' - '; });
    } else if (line.trim() && prevLineBlank(lb.start) && !/^[!@.>~=#(\[]/.test(line)) {
      prefix = line.trim().toUpperCase();
      options = parsed.characters.map(function (c) { return c.name; })
        .filter(function (n) { return n.indexOf(prefix) === 0 && n !== prefix; });
    }
    if (!options.length) { completion = null; return false; }
    completion = { start: lb.start, options: options, idx: 0, current: null };
    return applyCompletion(lb, completion);
  }

  function applyCompletion(lb, c) {
    var txt = c.options[c.idx];
    c.current = txt;
    c.applying = true;
    var v = editor.value;
    applyText(v.slice(0, lb.start) + txt + v.slice(lb.end), lb.start + txt.length);
    c.applying = false;
    return true;
  }

  function onKeyDown(e) {
    var mod = e.ctrlKey || e.metaKey;
    if (e.key === 'Tab' && !e.shiftKey && !mod && !e.altKey) {
      if (tabComplete()) e.preventDefault();
      return;
    }

    if (mod && !e.altKey) {
      var k = e.key.toLowerCase();
      if (k === 'b') { e.preventDefault(); wrapSelection('**'); return; }
      if (k === 'i') { e.preventDefault(); wrapSelection('*'); return; }
      if (k === 'u') { e.preventDefault(); wrapSelection('_'); return; }
      if (k === 's') { e.preventDefault(); saveCurrent(); doExport('fountain'); return; }
    }
    if (e.altKey && !mod) {
      var map = { Digit1: 'scene', Digit2: 'character', Digit3: 'paren', Digit4: 'transition', Digit5: 'note' };
      if (map[e.code]) { e.preventDefault(); insertElement(map[e.code]); return; }
    }
    if (e.key === 'Enter' && !e.shiftKey && !mod && !e.altKey) {
      var lb = lineBounds(editor.selectionStart);
      if (editor.selectionStart === lb.end && editor.selectionStart === editor.selectionEnd &&
          Fountain.SCENE_RE.test(lb.text) && prevLineBlank(lb.start) && lb.text.trim().length > 5 &&
          lb.text.charAt(0) !== '!') {
        e.preventDefault();
        var numM = lb.text.match(/(\s#[\w.\-]+#\s*)$/);
        var body = numM ? lb.text.slice(0, lb.text.length - numM[1].length) : lb.text;
        var up = body.toUpperCase() + (numM ? numM[1] : '');
        var v = editor.value;
        var nextBlank = v.charAt(lb.end) === '\n' && (v.charAt(lb.end + 1) === '\n' || lb.end + 1 >= v.length);
        var tail = nextBlank ? '\n' : '\n\n';
        applyText(v.slice(0, lb.start) + up + tail + v.slice(lb.end + (nextBlank ? 1 : 0)),
          lb.start + up.length + 2);
      }
    }
  }

  /* ---------------------------------------------------------------- sidebar: scenes */
  function renderNav() {
    var p = $('#panel-scenes');
    if (!parsed.scenes.length) {
      p.innerHTML = '<div class="empty">No scenes yet. Start a line with <b>INT.</b> or <b>EXT.</b> to create one.</div>';
      return;
    }
    var h = [];
    parsed.scenes.forEach(function (s, i) {
      var isScene = s.kind === 'scene';
      var cls = 'nav-item ' + (isScene ? 'scene' : 'section d' + Math.min(s.depth, 3));
      h.push('<div class="' + cls + '" data-line="' + s.line + '" data-i="' + i + '">' +
        '<button class="go" title="' + esc(s.text) + '">' + (isScene ? '<span class="n">' + esc(s.number) + '</span>' : '') +
        esc(Fountain.stripInline(s.text) || '(blank)') + '</button>' +
        (isScene ? '<button class="mv" data-mv="-1" title="Move scene up" aria-label="Move scene up">▲</button>' +
          '<button class="mv" data-mv="1" title="Move scene down" aria-label="Move scene down">▼</button>' : '') +
        '</div>');
    });
    p.innerHTML = h.join('');
  }

  function moveScene(i, dir) {
    var items = parsed.scenes;
    var j = i + dir;
    if (j < 0 || j >= items.length || items[j].kind !== 'scene') {
      toast(dir < 0 ? 'Already first in this section' : 'Already last in this section');
      return;
    }
    var lines = editor.value.split('\n');
    var a = Math.min(items[i].line, items[j].line), b = Math.max(items[i].line, items[j].line);
    var endB = (Math.max(i, j) + 1 < items.length) ? items[Math.max(i, j) + 1].line : lines.length;
    var first = lines.slice(a, b), second = lines.slice(b, endB);
    // keep a blank line between blocks
    function trimBlank(arr) { var r = arr.slice(); while (r.length && r[r.length - 1].trim() === '') r.pop(); return r; }
    var f = trimBlank(first), s = trimBlank(second);
    var merged = s.concat([''], f, ['']);
    var out = lines.slice(0, a).concat(merged, lines.slice(endB));
    var movedLine = a + (items[i].line < items[j].line ? s.length + 1 : 0);
    applyText(out.join('\n'), 0);
    renderAll();
    jumpToLine(movedLine);
    toast('Scene moved (Ctrl/Cmd+Z to undo)');
  }

  /* ---------------------------------------------------------------- sidebar: cast & places */
  function renderCast() {
    var p = $('#panel-cast');
    var chars = parsed.characters;
    if (!chars.length) { p.innerHTML = '<div class="empty">Characters appear here once they have dialogue.</div>'; return; }
    var max = chars[0].words || 1;
    p.innerHTML = chars.map(function (c) {
      return '<div class="cast-row" data-name="' + esc(c.name) + '"><div class="top"><button class="name" title="Jump to next speech">' + esc(c.name) +
        '</button><button class="ren" title="Rename this character everywhere">rename</button></div>' +
        '<div class="meta">' + c.lines + ' lines · ' + c.words + ' words</div>' +
        '<div class="bar"><i style="width:' + Math.max(3, Math.round(100 * c.words / max)) + '%"></i></div></div>';
    }).join('');
  }

  function renderPlaces() {
    var p = $('#panel-places');
    var locs = parsed.locations;
    if (!locs.length) { p.innerHTML = '<div class="empty">Locations from your scene headings appear here.</div>'; return; }
    var counts = {};
    parsed.elements.forEach(function (e) {
      if (e.type === 'scene') {
        var l = e.text.replace(Fountain.SCENE_RE, '').replace(/\s+-\s+.*$/, '').trim().toUpperCase();
        counts[l] = (counts[l] || 0) + 1;
      }
    });
    p.innerHTML = locs.map(function (l) {
      return '<div class="cast-row" data-loc="' + esc(l) + '"><div class="top"><button class="name">' + esc(l) + '</button></div>' +
        '<div class="meta">' + counts[l] + (counts[l] === 1 ? ' scene' : ' scenes') + '</div></div>';
    }).join('');
  }

  function jumpNext(filterFn) {
    var line = caretLine();
    var hits = parsed.elements.filter(filterFn);
    if (!hits.length) return;
    var next = hits.filter(function (e) { return e.line > line; })[0] || hits[0];
    jumpToLine(next.line, { select: true });
  }

  function renameCharacter(name) {
    var nn = prompt('Rename "' + name + '" to:', name);
    if (!nn || !nn.trim() || nn.trim().toUpperCase() === name) return;
    nn = nn.trim();
    var re = new RegExp('(^|[^\\p{L}\\p{N}_])(' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')(?![\\p{L}\\p{N}_])', 'giu');
    var count = 0;
    var out = editor.value.replace(re, function (m, pre, hit) {
      count++;
      var rep = hit === hit.toUpperCase() ? nn.toUpperCase()
        : hit.charAt(0) === hit.charAt(0).toUpperCase() ? nn.charAt(0).toUpperCase() + nn.slice(1) : nn;
      return pre + rep;
    });
    if (!count) return;
    if (!confirm('Replace ' + count + ' occurrence' + (count === 1 ? '' : 's') + ' of "' + name + '" with "' + nn + '"? (Undo with Ctrl/Cmd+Z)')) return;
    applyText(out, Math.min(editor.selectionStart, out.length));
    toast('Renamed ' + count + ' occurrence' + (count === 1 ? '' : 's'));
  }

  /* ---------------------------------------------------------------- library */
  function openScript(id) {
    saveCurrent();
    db.currentId = id;
    persist();
    loadIntoEditor();
  }

  function loadIntoEditor() {
    var s = current();
    editor.value = s.text;
    editor.scrollTop = 0;
    editor.setSelectionRange(0, 0);
    renderAll();
  }

  function renderLibrary() {
    var ul = $('#libList');
    var items = db.scripts.slice().sort(function (a, b) { return b.updated - a.updated; });
    ul.innerHTML = items.map(function (s) {
      var words = (s.text.match(/\S+/g) || []).length;
      return '<li class="' + (s.id === db.currentId ? 'active' : '') + '" data-id="' + s.id + '">' +
        '<div class="info"><b>' + esc(s.title || 'Untitled') + '</b><span>' + words.toLocaleString() + ' words · edited ' + ago(s.updated) + '</span></div>' +
        (s.id === db.currentId ? '<span class="muted">open</span>' : '<button class="btn" data-act="open">Open</button>') +
        '<button class="btn" data-act="dup">Duplicate</button>' +
        '<button class="btn danger" data-act="del">Delete</button></li>';
    }).join('');
  }

  function createScript(text) {
    saveCurrent();
    var s = newScript(text || 'Title: Untitled\nAuthor: \n\nINT. LOCATION - DAY\n\n');
    db.scripts.push(s);
    db.currentId = s.id;
    persist();
    loadIntoEditor();
    return s;
  }

  /* ---------------------------------------------------------------- snapshots */
  function renderSnapshots() {
    var s = current();
    var ul = $('#snapList');
    if (!s.snapshots.length) { ul.innerHTML = '<li><div class="info muted">No snapshots yet.</div></li>'; return; }
    ul.innerHTML = s.snapshots.map(function (sn, i) {
      var words = (sn.text.match(/\S+/g) || []).length;
      return '<li data-i="' + i + '"><div class="info"><b>' + esc(sn.label || 'Snapshot') + '</b><span>' +
        new Date(sn.t).toLocaleString() + ' · ' + words.toLocaleString() + ' words</span></div>' +
        '<button class="btn" data-act="restore">Restore</button><button class="btn danger" data-act="del">Delete</button></li>';
    }).join('');
  }

  function addSnapshot(label) {
    var s = current();
    saveCurrent();
    s.snapshots.unshift({ t: Date.now(), label: label || '', text: s.text });
    s.snapshots = s.snapshots.slice(0, MAX_SNAPSHOTS);
    return persist();
  }

  /* ---------------------------------------------------------------- import / export */
  function updateBackupStatus() {
    var el = $('#stBackup');
    var hasText = editor.value.trim().length > 200;
    var stale = hasText && (!db.lastBackup || Date.now() - db.lastBackup > 7 * 864e5);
    el.textContent = 'Last export: ' + ago(db.lastBackup);
    el.className = stale ? 'warn' : '';
    el.title = stale ? 'Your scripts live only in this browser. Export a copy (Export menu).' : 'Scripts live in this browser. Export regularly.';
  }

  function markBackup() { db.lastBackup = Date.now(); persist(); updateBackupStatus(); }

  function fdxRuns(text) {
    text = text.replace(/\[\[[\s\S]*?\]\]/g, '');
    var runs = [], buf = '', b = false, i = false, u = false;
    function flush() {
      if (!buf) return;
      var st = [b ? 'Bold' : '', i ? 'Italic' : '', u ? 'Underline' : ''].filter(Boolean).join('+');
      runs.push({ t: buf, s: st });
      buf = '';
    }
    for (var k = 0; k < text.length; k++) {
      var c = text[k];
      if (c === '\\' && /[*_\\]/.test(text[k + 1] || '')) { buf += text[++k]; continue; }
      if (c === '*') {
        flush();
        if (text.slice(k, k + 3) === '***') { b = !b; i = !i; k += 2; }
        else if (text.slice(k, k + 2) === '**') { b = !b; k += 1; }
        else i = !i;
        continue;
      }
      if (c === '_') { flush(); u = !u; continue; }
      buf += c;
    }
    flush();
    return runs;
  }

  function toFdx(p) {
    var x = ['<?xml version="1.0" encoding="UTF-8" standalone="no" ?>', '<FinalDraft DocumentType="Script" Template="No" Version="2">', '<Content>'];
    function para(type, text, extra) {
      var runs = fdxRuns(text).map(function (r) {
        return '<Text' + (r.s ? ' Style="' + r.s + '"' : '') + '>' + esc(r.t).replace(/"/g, '&quot;') + '</Text>';
      }).join('') || '<Text></Text>';
      x.push('<Paragraph Type="' + type + '"' + (extra || '') + '>' + runs + '</Paragraph>');
    }
    p.elements.forEach(function (e) {
      switch (e.type) {
        case 'scene': para('Scene Heading', e.text.toUpperCase(), e.number ? ' Number="' + esc(e.number) + '"' : ''); break;
        case 'action': para('Action', e.text); break;
        case 'centered': para('Action', e.text, ' Alignment="Center"'); break;
        case 'character': para('Character', e.text.toUpperCase()); break;
        case 'parenthetical': para('Parenthetical', e.text); break;
        case 'dialogue': para('Dialogue', e.text); break;
        case 'lyric': para('Dialogue', e.text); break;
        case 'transition': para('Transition', e.text.toUpperCase()); break;
      }
    });
    x.push('</Content>');
    var t = p.title;
    if (t.title) {
      x.push('<TitlePage><Content>');
      [t.title, t.credit, t.author || t.authors].forEach(function (v) {
        x.push('<Paragraph Alignment="Center"><Text>' + esc(Fountain.stripInline(v || '')) + '</Text></Paragraph>');
      });
      x.push('</Content></TitlePage>');
    }
    x.push('</FinalDraft>');
    return x.join('\n');
  }

  function fromFdx(xml, fallbackTitle) {
    var doc = new DOMParser().parseFromString(xml, 'application/xml');
    if (doc.querySelector('parsererror')) throw new Error('Not a valid FDX file');
    var content = doc.querySelector('FinalDraft > Content') || doc.querySelector('Content');
    var out = ['Title: ' + fallbackTitle, ''];
    var paras = content ? Array.prototype.slice.call(content.children).filter(function (n) { return n.tagName === 'Paragraph'; }) : [];
    paras.forEach(function (pEl) {
      var type = pEl.getAttribute('Type') || 'Action';
      var text = Array.prototype.slice.call(pEl.children).filter(function (n) { return n.tagName === 'Text'; }).map(function (tn) {
        var t = tn.textContent, st = tn.getAttribute('Style') || '';
        if (!t.trim()) return t;
        if (/Underline/.test(st)) t = '_' + t + '_';
        if (/Bold/.test(st) && /Italic/.test(st)) t = '***' + t + '***';
        else if (/Bold/.test(st)) t = '**' + t + '**';
        else if (/Italic/.test(st)) t = '*' + t + '*';
        return t;
      }).join('').replace(/\r?\n/g, '\n');
      if (type === 'Character') { out.push('', text.toUpperCase().trim()); }
      else if (type === 'Parenthetical') out.push(/^\(.*\)$/.test(text.trim()) ? text.trim() : '(' + text.trim().replace(/^\(|\)$/g, '') + ')');
      else if (type === 'Dialogue') out.push(text);
      else if (type === 'Scene Heading') out.push('', /^(INT|EXT|EST|I\/E)/i.test(text) ? text.toUpperCase() : '.' + text.toUpperCase());
      else if (type === 'Transition') out.push('', /TO:$/i.test(text.trim()) ? text.toUpperCase() : '> ' + text.toUpperCase());
      else out.push('', text);
    });
    return out.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
  }

  function doExport(kind) {
    saveCurrent();
    var s = current(), name = safeName(s.title);
    if (kind === 'print' || kind === 'print-title') {
      var cls = kind === 'print' ? 'print-script' : 'print-title';
      document.body.classList.add(cls);
      var done = function () { document.body.classList.remove(cls); window.removeEventListener('afterprint', done); };
      window.addEventListener('afterprint', done);
      window.print();
      return;
    }
    if (kind === 'fountain') download(name + '.fountain', s.text);
    else if (kind === 'txt') download(name + '.txt', s.text);
    else if (kind === 'fdx') download(name + '.fdx', toFdx(Fountain.parse(s.text)), 'application/xml');
    else if (kind === 'backup') {
      download('Screenwriter backup ' + new Date().toISOString().slice(0, 10) + '.json',
        JSON.stringify({ app: 'screenwriter', version: 1, exported: new Date().toISOString(), scripts: db.scripts }, null, 1),
        'application/json');
    }
    markBackup();
    toast('Exported ' + (kind === 'backup' ? 'backup' : name + '.' + (kind === 'txt' ? 'txt' : kind)));
  }

  function importFiles(files) {
    Array.prototype.forEach.call(files, function (f) {
      var ext = (f.name.match(/\.([^.]+)$/) || [, ''])[1].toLowerCase();
      var base = f.name.replace(/\.[^.]+$/, '');
      var r = new FileReader();
      r.onerror = function () { toast('Could not read ' + f.name); };
      r.onload = function () {
        try {
          var text = String(r.result);
          if (ext === 'json') {
            var data = JSON.parse(text);
            if (!data || !Array.isArray(data.scripts)) throw new Error('Not a Screenwriter backup');
            var added = 0;
            data.scripts.forEach(function (s) {
              if (typeof s.text !== 'string') return;
              var exists = db.scripts.some(function (x) { return x.id === s.id && x.text === s.text; });
              if (exists) return;
              var copy = newScript(s.text);
              copy.title = s.title || 'Untitled';
              copy.updated = s.updated || Date.now();
              copy.snapshots = Array.isArray(s.snapshots) ? s.snapshots.slice(0, MAX_SNAPSHOTS) : [];
              db.scripts.push(copy); added++;
            });
            persist();
            toast('Restored ' + added + ' script' + (added === 1 ? '' : 's') + ' from backup');
            if ($('#dlgLibrary').open) renderLibrary();
            return;
          }
          if (ext === 'fdx') text = fromFdx(text, base);
          createScript(text);
          toast('Imported ' + f.name);
        } catch (err) {
          toast('Import failed: ' + err.message);
        }
      };
      r.readAsText(f);
    });
  }

  /* ---------------------------------------------------------------- settings */
  function applySettings() {
    var o = db.settings;
    document.body.classList.toggle('dark', !!o.dark);
    appEl.classList.toggle('preview-on', o.preview !== false);
    editor.style.fontSize = (o.fontSize || 16) + 'px';
    $('#btnPreview').setAttribute('aria-pressed', String(o.preview !== false));
    $('#btnOutline').setAttribute('aria-pressed', String(!!o.outline));
    $('#btnNotes').setAttribute('aria-pressed', String(!!o.notes));
    $('#btnDark').textContent = o.dark ? 'Light' : 'Dark';
  }

  function fitPreview() {
    var w = previewPane.clientWidth - 32;
    if (w > 0) preview.style.setProperty('--pz', Math.min(1, w / 816).toFixed(3));
  }

  function setFocus(on) {
    document.body.classList.toggle('focus', on);
    $('#exitFocus').hidden = !on;
    if (on) editor.focus();
  }

  /* ---------------------------------------------------------------- wire up */
  function init() {
    if (window.matchMedia && db.settings.dark === undefined && matchMedia('(prefers-color-scheme: dark)').matches) db.settings.dark = true;
    if (db.settings.preview === undefined && window.innerWidth < 900) db.settings.preview = false;
    applySettings();
    loadIntoEditor();
    if (window.ResizeObserver) new ResizeObserver(fitPreview).observe(previewPane);
    window.addEventListener('resize', fitPreview);
    fitPreview();

    editor.addEventListener('input', function () { if (!(completion && completion.applying)) completion = null; scheduleRender(); });
    editor.addEventListener('keydown', onKeyDown);
    ['keyup', 'click', 'focus'].forEach(function (ev) { editor.addEventListener(ev, scheduleSync); });
    editor.addEventListener('blur', saveCurrent);
    window.addEventListener('beforeunload', saveCurrent);
    document.addEventListener('visibilitychange', function () { if (document.hidden) saveCurrent(); });

    // Toolbar
    $$('.toolbar [data-insert]').forEach(function (b) {
      b.addEventListener('mousedown', function (e) { e.preventDefault(); });
      b.addEventListener('click', function () { insertElement(b.getAttribute('data-insert')); });
    });
    $$('.toolbar [data-wrap]').forEach(function (b) {
      b.addEventListener('mousedown', function (e) { e.preventDefault(); });
      b.addEventListener('click', function () { wrapSelection(b.getAttribute('data-wrap')); });
    });

    // Header buttons
    $('#btnPreview').addEventListener('click', function () { db.settings.preview = db.settings.preview === false; applySettings(); fitPreview(); persist(); });
    $('#btnOutline').addEventListener('click', function () { db.settings.outline = !db.settings.outline; applySettings(); renderAll(); persist(); });
    $('#btnNotes').addEventListener('click', function () { db.settings.notes = !db.settings.notes; applySettings(); renderAll(); persist(); });
    $('#btnDark').addEventListener('click', function () { db.settings.dark = !db.settings.dark; applySettings(); persist(); });
    $('#btnBigger').addEventListener('click', function () { db.settings.fontSize = Math.min(28, (db.settings.fontSize || 16) + 1); applySettings(); persist(); });
    $('#btnSmaller').addEventListener('click', function () { db.settings.fontSize = Math.max(11, (db.settings.fontSize || 16) - 1); applySettings(); persist(); });
    $('#btnFocus').addEventListener('click', function () { setFocus(true); });
    $('#exitFocus').addEventListener('click', function () { setFocus(false); });
    $('#btnSidebar').addEventListener('click', function () { appEl.classList.toggle('nav-open'); });
    $('#btnHelp').addEventListener('click', function () { $('#dlgHelp').showModal(); });
    $('#btnImport').addEventListener('click', function () { $('#fileInput').click(); });
    $('#fileInput').addEventListener('change', function (e) { importFiles(e.target.files); e.target.value = ''; });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && document.body.classList.contains('focus')) setFocus(false); });

    // Export menu
    $$('#exportMenu [data-export]').forEach(function (b) {
      b.addEventListener('click', function () { $('#exportMenu').open = false; doExport(b.getAttribute('data-export')); });
    });
    document.addEventListener('click', function (e) { if (!e.target.closest('#exportMenu')) $('#exportMenu').open = false; });

    // Sidebar tabs
    $$('.tab').forEach(function (t) {
      t.addEventListener('click', function () {
        $$('.tab').forEach(function (x) { x.classList.toggle('active', x === t); });
        $$('.panel').forEach(function (p) { p.classList.toggle('active', p.id === 'panel-' + t.getAttribute('data-tab')); });
      });
    });
    $('#panel-scenes').addEventListener('click', function (e) {
      var item = e.target.closest('.nav-item');
      if (!item) return;
      var mv = e.target.closest('.mv');
      if (mv) moveScene(+item.getAttribute('data-i'), +mv.getAttribute('data-mv'));
      else if (e.target.closest('.go')) jumpToLine(+item.getAttribute('data-line'));
    });
    $('#panel-cast').addEventListener('click', function (e) {
      var row = e.target.closest('.cast-row');
      if (!row) return;
      var name = row.getAttribute('data-name');
      if (e.target.closest('.ren')) renameCharacter(name);
      else if (e.target.closest('.name')) jumpNext(function (el) { return el.type === 'character' && el.name === name; });
    });
    $('#panel-places').addEventListener('click', function (e) {
      var row = e.target.closest('.cast-row');
      if (!row || !e.target.closest('.name')) return;
      var loc = row.getAttribute('data-loc');
      jumpNext(function (el) {
        return el.type === 'scene' && el.text.replace(Fountain.SCENE_RE, '').replace(/\s+-\s+.*$/, '').trim().toUpperCase() === loc;
      });
    });

    // Preview click -> editor
    preview.addEventListener('click', function (e) {
      var el = e.target.closest('[data-line]');
      if (el) jumpToLine(+el.getAttribute('data-line'), { select: false });
    });

    // Library
    $('#scriptTitle').addEventListener('click', function () { saveCurrent(); renderLibrary(); $('#dlgLibrary').showModal(); });
    $('#btnNew').addEventListener('click', function () { createScript(); $('#dlgLibrary').close(); editor.focus(); });
    $('#libList').addEventListener('click', function (e) {
      var btn = e.target.closest('button[data-act]');
      if (!btn) return;
      var id = btn.closest('li').getAttribute('data-id');
      var s = db.scripts.filter(function (x) { return x.id === id; })[0];
      var act = btn.getAttribute('data-act');
      if (act === 'open') { openScript(id); $('#dlgLibrary').close(); }
      else if (act === 'dup') {
        saveCurrent();
        var c = newScript(s.text); c.title = s.title + ' (copy)';
        db.scripts.push(c); persist(); renderLibrary();
      } else if (act === 'del') {
        if (!confirm('Delete "' + s.title + '" and its snapshots? This cannot be undone.\n\nTip: Export a backup first if unsure.')) return;
        db.scripts = db.scripts.filter(function (x) { return x.id !== id; });
        if (!db.scripts.length) db.scripts.push(newScript(''));
        if (db.currentId === id) { db.currentId = db.scripts[0].id; persist(); loadIntoEditor(); } else persist();
        renderLibrary();
      }
    });

    // Snapshots
    $('#btnSnap').addEventListener('click', function () { renderSnapshots(); $('#dlgSnap').showModal(); });
    $('#btnSnapSave').addEventListener('click', function () {
      if (addSnapshot($('#snapLabel').value.trim())) { $('#snapLabel').value = ''; renderSnapshots(); toast('Snapshot saved'); }
    });
    $('#snapList').addEventListener('click', function (e) {
      var btn = e.target.closest('button[data-act]');
      if (!btn) return;
      var s = current(), i = +btn.closest('li').getAttribute('data-i');
      if (btn.getAttribute('data-act') === 'restore') {
        if (!confirm('Restore this snapshot? Your current text will be saved as a snapshot first.')) return;
        var target = s.snapshots[i];
        addSnapshot('Before restore');
        i = s.snapshots.indexOf(target);
        applyText(target.text, 0);
        saveCurrent();
        renderSnapshots();
        $('#dlgSnap').close();
        toast('Snapshot restored');
      } else {
        s.snapshots.splice(i, 1); persist(); renderSnapshots();
      }
    });

    // Drag and drop files
    window.addEventListener('dragover', function (e) { if (e.dataTransfer && e.dataTransfer.types.indexOf('Files') >= 0) e.preventDefault(); });
    window.addEventListener('drop', function (e) {
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) { e.preventDefault(); importFiles(e.dataTransfer.files); }
    });

    // Close dialogs by clicking the backdrop
    $$('dialog').forEach(function (d) {
      d.addEventListener('click', function (e) { if (e.target === d) d.close(); });
    });

    // Ask the browser not to evict our data
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
    if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) {
      navigator.serviceWorker.register('sw.js').catch(function () {});
    }
    editor.focus();
  }

  window.addEventListener('DOMContentLoaded', init);
})();
