/* Batch 1 add-ons: auto-format typing, real page breaks, index cards. Loads after app.js. */
(function () {
  'use strict';
  var $ = function (s) { return document.querySelector(s); };
  var editor = $('#editor'), preview = $('#preview');
  var MODES = ['action', 'character', 'scene', 'transition'], mode = 0;
  var PAGE = 864, GAP = 192; // 9in of text, 2in of margins (96px = 1in)

  function put(start, end, text, caret) {
    editor.focus({ preventScroll: true });
    editor.setSelectionRange(start, end);
    var ok = false;
    try { ok = document.execCommand('insertText', false, text); } catch (e) {}
    if (!ok) { editor.setRangeText(text, start, end, 'end'); editor.dispatchEvent(new Event('input', { bubbles: true })); }
    editor.setSelectionRange(caret, caret);
  }

  /* ---------- auto-format typing ---------- */
  var btnMode = document.createElement('button');
  btnMode.id = 'btnMode'; btnMode.type = 'button';
  btnMode.title = 'Next line type. Press Tab on an empty line, or tap this, to change it.';
  var tb = $('.toolbar'); var sep = document.createElement('span'); sep.className = 'sep';
  tb.appendChild(sep); tb.appendChild(btnMode);
  btnMode.addEventListener('mousedown', function (e) { e.preventDefault(); });
  btnMode.addEventListener('click', cycle);
  function label() { btnMode.textContent = 'Next: ' + MODES[mode]; }
  function cycle() { mode = (mode + 1) % MODES.length; label(); }
  label();
  window.SWMODE = function () { return MODES[mode]; };

  editor.addEventListener('keydown', function (e) {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
    var v = editor.value, pos = editor.selectionStart;
    if (pos !== editor.selectionEnd) return;
    var ls = v.lastIndexOf('\n', pos - 1) + 1;
    var le = v.indexOf('\n', pos); if (le < 0) le = v.length;
    var text = v.slice(ls, le);

    if (e.key === 'Tab') {
      if (text.trim() === '') { e.preventDefault(); cycle(); }
      return;
    }
    if (e.key !== 'Enter' || pos !== le || text.trim() === '') return;
    var nextBlank = le >= v.length ? false : (v.charAt(le + 1) === '\n' || le + 1 >= v.length);
    if (nextBlank) return;

    var m = MODES[mode], out = null, tail = '\n\n', t = text.trim();
    if (m === 'character') { out = t.toUpperCase(); tail = '\n'; }
    else if (m === 'scene') { out = t.toUpperCase(); if (!Fountain.SCENE_RE.test(out)) out = 'INT. ' + out; }
    else if (m === 'transition') {
      out = t.toUpperCase(); if (!/TO:$/.test(out) && out.charAt(0) !== '>') out = '> ' + out;
    }
    if (out !== null) {
      e.preventDefault();
      put(ls, le, out + tail, ls + out.length + tail.length);
      mode = 0; label(); return;
    }
    // Plain typing: figure out what kind of line this is.
    var lineNo = v.slice(0, ls).split('\n').length - 1;
    var el = Fountain.parse(v).elements.filter(function (x) { return x.line === lineNo; })[0];
    if (el && (el.type === 'action' || el.type === 'dialogue' || el.type === 'transition')) {
      e.preventDefault();
      put(le, le, '\n\n', le + 2);
    }
  });

  /* (page layout now lives in the Batch 7 section below) */

  /* ---------- index cards ---------- */
  var dlg = document.createElement('dialog');
  dlg.id = 'dlgCards'; dlg.style.width = 'min(900px, 96vw)';
  dlg.innerHTML = '<form method="dialog" class="dlg-head"><h2>Index cards</h2><button class="icon-btn" aria-label="Close">✕</button></form>' +
    '<div class="dlg-body"><p class="muted">Tap a heading to jump to the scene. Use ◀ ▶ to move a scene earlier or later.</p><div id="cards" class="cards"></div></div>';
  document.body.appendChild(dlg);
  var btn = document.createElement('button');
  btn.className = 'btn'; btn.textContent = 'Cards'; btn.title = 'Index cards: see and reorder scenes';
  $('#btnSnap').parentNode.insertBefore(btn, $('#btnSnap'));
  btn.addEventListener('click', function () { drawCards(); dlg.showModal(); });

  function drawCards() {
    var p = Fountain.parse(editor.value), box = $('#cards'), h = [];
    var scenes = p.scenes;
    scenes.forEach(function (s, i) {
      if (s.kind === 'section') { h.push('<div class="cardsec">' + Fountain.escapeHtml(s.text) + '</div>'); return; }
      var end = i + 1 < scenes.length ? scenes[i + 1].line : Infinity;
      var body = p.elements.filter(function (x) { return x.line > s.line && x.line < end && x.type === 'action'; })[0];
      var syn = p.elements.filter(function (x) { return x.line > s.line && x.line < end && x.type === 'synopsis'; })[0];
      var snippet = syn ? syn.text : body ? body.text : '';
      if (snippet.length > 110) snippet = snippet.slice(0, 107) + '…';
      var pg = Math.max(1, Math.round(p.elements.filter(function (x) { return x.line >= s.line && x.line < end; }).length / 5) / 10);
      h.push('<div class="card" data-i="' + i + '"><div class="h" data-line="' + s.line + '"><i>' + Fountain.escapeHtml(s.number) + '</i>' +
        Fountain.escapeHtml(Fountain.stripInline(s.text)) + '</div><p>' + Fountain.escapeHtml(Fountain.stripInline(snippet)) + '</p>' +
        '<div class="acts"><button data-mv="-1" aria-label="Move earlier">◀</button><span>~' + pg + ' pg</span><button data-mv="1" aria-label="Move later">▶</button></div></div>');
    });
    box.innerHTML = h.length ? h.join('') : '<div class="empty">No scenes yet.</div>';
  }

  $('#cards').addEventListener('click', function (e) {
    var card = e.target.closest('.card'); if (!card) return;
    var i = card.getAttribute('data-i');
    var item = document.querySelector('#panel-scenes .nav-item[data-i="' + i + '"]');
    if (!item) return;
    var mv = e.target.closest('[data-mv]');
    if (mv) {
      item.querySelector('.mv[data-mv="' + mv.getAttribute('data-mv') + '"]').click();
      setTimeout(drawCards, 450);
    } else if (e.target.closest('.h')) {
      dlg.close(); item.querySelector('.go').click();
    }
  });
})();

/* ===== Batch 2: + New button, goals, reports, comments, revisions ===== */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var esc = Fountain.escapeHtml, editor = $('#editor'), preview = $('#preview');
  var COLORS = [['White', '#ffffff'], ['Blue', '#4a90e2'], ['Pink', '#e86aa6'], ['Yellow', '#e6c200'], ['Green', '#3aa655'], ['Goldenrod', '#c8921a']];
  function get(k, d) { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } }
  function set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function sid() { try { return JSON.parse(localStorage.getItem('screenwriter.v1')).currentId || 'x'; } catch (e) { return 'x'; } }
  function today() { var d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }
  function toast(m) { var t = $('#toast'); t.textContent = m; t.classList.add('show'); setTimeout(function () { t.classList.remove('show'); }, 2500); }

  /* + New script button */
  var nb = document.createElement('button');
  nb.className = 'btn'; nb.textContent = '+ New'; nb.title = 'Start a new script';
  $('#btnSnap').parentNode.insertBefore(nb, $('#btnSnap'));
  nb.addEventListener('click', function () { $('#btnNew').click(); toast('New script created. Tap the title to switch scripts.'); });

  /* goals: words written today */
  var goals = get('sw.goals', { words: 500, pages: 0 });
  var daily = get('sw.daily', { date: today(), base: {} });
  var words = 0, lastText = null, parsed = null;
  function refresh() {
    var t = editor.value;
    if (t !== lastText) { lastText = t; parsed = Fountain.parse(t); words = parsed.stats.words; }
    if (daily.date !== today()) daily = { date: today(), base: {} };
    var id = sid();
    if (daily.base[id] == null) { daily.base[id] = words; set('sw.daily', daily); }
    return Math.max(0, words - daily.base[id]);
  }
  var st = document.createElement('span'); st.className = 'stgoal'; st.title = 'Open goals and reports';
  $('#stBackup').parentNode.insertBefore(st, $('#stBackup'));
  function tick() { var w = refresh(); st.textContent = 'Today: ' + w + (goals.words ? '/' + goals.words : '') + ' words'; }
  setInterval(tick, 2500); setTimeout(tick, 500);

  /* dialog */
  var dlg = document.createElement('dialog'); dlg.id = 'dlgReports';
  dlg.innerHTML = '<form method="dialog" class="dlg-head"><h2>Reports</h2><button class="icon-btn" aria-label="Close">✕</button></form><div class="dlg-body">' +
    '<div class="rtabs"><button class="tab active" data-r="goals">Goals</button><button class="tab" data-r="chars">Cast</button><button class="tab" data-r="places">Places</button><button class="tab" data-r="cmts">Comments</button><button class="tab" data-r="revs">Revisions</button></div>' +
    '<div class="rpane on" id="r-goals"></div><div class="rpane" id="r-chars"></div><div class="rpane" id="r-places"></div><div class="rpane" id="r-cmts"></div><div class="rpane" id="r-revs"></div></div>';
  document.body.appendChild(dlg);
  var rb = document.createElement('button'); rb.className = 'btn'; rb.textContent = 'Reports';
  $('#btnSnap').parentNode.insertBefore(rb, $('#btnSnap'));
  var cur = 'goals';
  function open(tab) { cur = tab || cur; draw(); if (!dlg.open) dlg.showModal(); }
  rb.addEventListener('click', function () { open(); });
  st.addEventListener('click', function () { open('goals'); });
  dlg.addEventListener('click', function (e) {
    var t = e.target.closest('[data-r]');
    if (t) { cur = t.getAttribute('data-r'); draw(); }
  });
  function pct(a, b) { return b ? Math.min(100, Math.round(a / b * 100)) : 0; }
  function pages() { return parseFloat(($('#stPages').textContent.match(/[\d.]+/) || [0])[0]); }

  function draw() {
    refresh();
    Array.prototype.forEach.call(dlg.querySelectorAll('.rtabs .tab'), function (b) { b.classList.toggle('active', b.getAttribute('data-r') === cur); });
    Array.prototype.forEach.call(dlg.querySelectorAll('.rpane'), function (p) { p.classList.toggle('on', p.id === 'r-' + cur); });
    var box = $('#r-' + cur), p = parsed, h = '';
    if (cur === 'goals') {
      var w = refresh();
      h = '<b>Today</b>: ' + w + ' words' + (goals.words ? ' of ' + goals.words : '') + '<div class="bar"><i style="width:' + pct(w, goals.words) + '%"></i></div>' +
        '<b>Script length</b>: ' + pages() + ' pages' + (goals.pages ? ' of ' + goals.pages : '') + '<div class="bar"><i style="width:' + pct(pages(), goals.pages) + '%"></i></div>' +
        '<div class="rrow">Daily word goal <input id="gW" type="number" min="0" value="' + goals.words + '"></div>' +
        '<div class="rrow">Page goal <input id="gP" type="number" min="0" value="' + goals.pages + '"> <button class="btn" id="gS">Save goals</button></div>' +
        '<p class="muted">' + p.scenes.filter(function (s) { return s.kind === 'scene'; }).length + ' scenes, ' + words + ' words in total. "Today" counts net words added since you first opened this script today. Set a goal to 0 to turn it off.</p>';
    } else if (cur === 'chars') {
      var sc = p.scenes.filter(function (s) { return s.kind === 'scene'; });
      var tot = p.characters.reduce(function (a, c) { return a + c.words; }, 0);
      h = '<table class="rtable"><tr><th>Character</th><th>Lines</th><th>Words</th><th>Scenes</th><th>Share</th></tr>' + p.characters.map(function (c) {
        var n = 0;
        sc.forEach(function (s, i) {
          var end = i + 1 < sc.length ? sc[i + 1].line : Infinity;
          if (p.elements.some(function (e) { return e.type === 'character' && e.name === c.name && e.line > s.line && e.line < end; })) n++;
        });
        return '<tr><td>' + esc(c.name) + '</td><td>' + c.lines + '</td><td>' + c.words + '</td><td>' + n + '</td><td>' + pct(c.words, tot) + '%</td></tr>';
      }).join('') + '</table>' + (p.characters.length ? '' : '<p class="muted">No characters with dialogue yet.</p>');
    } else if (cur === 'places') {
      var counts = {};
      p.scenes.forEach(function (s) { if (s.kind !== 'scene') return; var l = s.text.replace(Fountain.SCENE_RE, '').replace(/\s+-\s+.*$/, '').trim().toUpperCase(); if (l) counts[l] = (counts[l] || 0) + 1; });
      var ks = Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a]; });
      h = '<table class="rtable"><tr><th>Location</th><th>Scenes</th></tr>' + ks.map(function (k) { return '<tr><td>' + esc(k) + '</td><td>' + counts[k] + '</td></tr>'; }).join('') + '</table>' + (ks.length ? '' : '<p class="muted">No scenes yet.</p>');
    } else if (cur === 'cmts') {
      var v = editor.value, re = /\[\[([\s\S]*?)\]\]/g, m, n = 0;
      while ((m = re.exec(v))) {
        n++; var line = v.slice(0, m.index).split('\n').length;
        h += '<div class="cmt"><span><small>Line ' + line + '</small>' + esc(m[1].trim()) + '</span><button class="btn small" data-go="' + m.index + '">Go</button><button class="btn small danger" data-del="' + m.index + '" data-len="' + m[0].length + '">Delete</button></div>';
      }
      h = '<div class="rrow"><button class="btn primary" id="cAdd">+ Add comment at cursor</button></div>' + (h || '<p class="muted">No comments yet. A comment is a [[note]] in your script. It never prints.</p>');
    } else {
      var rv = get('sw.rev', {}), r = rv[sid()], k = r ? r.locks : 0;
      var next = COLORS[Math.min(k + 1, 5)];
      h = '<p>' + (r ? 'Locked draft: <b>' + COLORS[Math.min(k - 1, 5)][0] + '</b> (' + new Date(r.date).toLocaleDateString() + '). ' : 'No draft locked yet. ') +
        'Changes since then are marked with a <span class="swatch" style="background:' + next[1] + '"></span><b>' + next[0] + '</b> bar and an asterisk (*) in the preview.</p>' +
        '<p class="muted">Lock your draft when you send it out. Everything you change afterwards gets marked. Locking again starts the next color. Marks are only for the preview, and they don\'t change your text.</p>' +
        '<div class="rrow"><button class="btn primary" id="rLock">Lock draft now</button><button class="btn danger" id="rClear"' + (r ? '' : ' disabled') + '>Remove revision tracking</button></div>' +
        (r ? '<p>' + changed().length + ' lines changed since the lock.</p>' : '');
    }
    box.innerHTML = h;
  }

  dlg.addEventListener('click', function (e) {
    var t = e.target;
    if (t.id === 'gS') {
      goals = { words: +$('#gW').value || 0, pages: +$('#gP').value || 0 }; set('sw.goals', goals); tick(); draw(); toast('Goals saved');
    } else if (t.id === 'cAdd') {
      dlg.close(); editor.focus(); var s = editor.selectionStart;
      document.execCommand('insertText', false, '[[]]'); editor.setSelectionRange(s + 2, s + 2);
    } else if (t.hasAttribute && t.hasAttribute('data-go')) {
      var pos = +t.getAttribute('data-go'); dlg.close(); editor.focus(); editor.setSelectionRange(pos, pos);
      var ln = editor.value.slice(0, pos).split('\n').length, tot = editor.value.split('\n').length;
      editor.scrollTop = Math.max(0, ln / tot * editor.scrollHeight - editor.clientHeight / 3);
    } else if (t.hasAttribute && t.hasAttribute('data-del')) {
      var a = +t.getAttribute('data-del'), l = +t.getAttribute('data-len');
      editor.focus(); editor.setSelectionRange(a, a + l); document.execCommand('delete'); setTimeout(draw, 100);
    } else if (t.id === 'rLock') {
      var rv = get('sw.rev', {}), id = sid(); rv[id] = { locks: (rv[id] ? rv[id].locks : 0) + 1, text: editor.value, date: Date.now() };
      set('sw.rev', rv); marks(); draw(); toast('Draft locked');
    } else if (t.id === 'rClear') {
      var rv2 = get('sw.rev', {}); delete rv2[sid()]; set('sw.rev', rv2); marks(); draw();
    }
  });

  /* revision marks in the preview */
  function changed() {
    var r = get('sw.rev', {})[sid()]; if (!r) return [];
    var base = {}; r.text.split('\n').forEach(function (l) { l = l.trim(); if (l) base[l] = 1; });
    var out = [];
    editor.value.split('\n').forEach(function (l, i) { var t = l.trim(); if (t && !base[t]) out.push(i); });
    return out;
  }
  function marks() {
    var r = get('sw.rev', {})[sid()], set_ = {};
    changed().forEach(function (i) { set_[i] = 1; });
    var col = r ? COLORS[Math.min(r.locks, 5)][1] : '';
    Array.prototype.forEach.call(preview.querySelectorAll('[data-line]'), function (el) {
      var on = r && set_[el.getAttribute('data-line')];
      el.classList.toggle('rev', !!on);
      if (on) el.style.setProperty('--rc', col === '#ffffff' ? '#4a90e2' : col);
    });
  }
  var mt;
  new MutationObserver(function () { clearTimeout(mt); mt = setTimeout(marks, 150); }).observe(preview, { childList: true });
  setTimeout(marks, 600);
  preview.addEventListener('swpaginated', marks);
})();

/* ===== Batch 3: table read (your phone's voices read the script aloud) ===== */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var esc = Fountain.escapeHtml, editor = $('#editor'), preview = $('#preview'), synth = window.speechSynthesis;
  var btn = document.createElement('button');
  btn.className = 'btn'; btn.textContent = 'Read'; btn.title = 'Table read: hear the script read aloud';
  $('#btnSnap').parentNode.insertBefore(btn, $('#btnSnap'));
  if (!synth || typeof SpeechSynthesisUtterance === 'undefined') {
    btn.addEventListener('click', function () { alert('This browser cannot read aloud.'); });
    return;
  }
  function get(k, d) { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } }
  function sid() { try { return JSON.parse(localStorage.getItem('screenwriter.v1')).currentId || 'x'; } catch (e) { return 'x'; } }

  var panel = document.createElement('div'); panel.id = 'tr'; panel.hidden = true;
  panel.innerHTML = '<div class="row"><button class="btn" id="trPrev" aria-label="Previous line">⏮</button><button class="btn primary" id="trPlay">▶ Play</button>' +
    '<button class="btn" id="trStop" aria-label="Stop">⏹</button><button class="btn" id="trNext" aria-label="Next line">⏭</button>' +
    '<select id="trRate" aria-label="Speed"><option value="0.8">0.8×</option><option value="1" selected>1×</option><option value="1.2">1.2×</option><option value="1.5">1.5×</option></select>' +
    '<button class="btn" id="trVoices">Voices ▾</button><button class="btn" id="trClose" aria-label="Close">✕</button></div>' +
    '<label class="muted"><input type="checkbox" id="trNarr" checked> Read scene headings and action too</label>' +
    '<div class="now" id="trNow">Plays from where your cursor is.</div><div id="trVoiceList" hidden></div>';
  document.body.appendChild(panel);
  var q = [], qi = 0, playing = false, paused = false, tok = 0, chars = [], pitches = [1, 0.85, 1.2, 0.95, 1.1, 0.8];

  function voices() {
    var all = synth.getVoices() || [];
    var en = all.filter(function (v) { return /^en/i.test(v.lang); });
    return en.length ? en : all;
  }
  function vmap() { return get('sw.voices', {})[sid()] || {}; }
  function voiceFor(who) {
    var vs = voices(), m = vmap(), pick = m[who];
    var v = vs.filter(function (x) { return x.voiceURI === pick; })[0];
    var idx = who === '_narr' ? 0 : chars.indexOf(who) + 1;
    return { voice: v || vs[idx % Math.max(vs.length, 1)] || null, pitch: who === '_narr' ? 1 : pitches[idx % pitches.length] };
  }
  function clean(s) { return Fountain.stripInline(s).replace(/\s+/g, ' ').trim(); }
  function build() {
    var p = Fountain.parse(editor.value), who = null, items = [], narr = $('#trNarr').checked;
    chars = p.characters.map(function (c) { return c.name; });
    p.elements.forEach(function (e) {
      var t = clean(e.text || '');
      if (e.type === 'character') who = e.name;
      else if ((e.type === 'dialogue' || e.type === 'lyric') && t) items.push({ text: t, who: who || '_narr', line: e.line, label: who });
      else if (narr && t && e.type === 'scene') items.push({ text: t.replace(/^INT\.?\/EXT\.?|^I\/E\.?/i, 'Interior exterior.').replace(/^INT\.?/i, 'Interior.').replace(/^EXT\.?/i, 'Exterior.').replace(/\s+-\s+/g, '. '), who: '_narr', line: e.line, label: 'Scene' });
      else if (narr && t && (e.type === 'action' || e.type === 'centered' || e.type === 'transition')) items.push({ text: t, who: '_narr', line: e.line, label: 'Narrator' });
    });
    return items;
  }
  function chunks(s) {
    var parts = s.match(/[^.!?]+[.!?]*\s*/g) || [s], out = [], cur = '';
    parts.forEach(function (x) { if ((cur + x).length > 180 && cur) { out.push(cur); cur = x; } else cur += x; });
    if (cur.trim()) out.push(cur);
    return out;
  }
  function mark(line) {
    var old = preview.querySelector('.tr-now'); if (old) old.classList.remove('tr-now');
    var el = preview.querySelector('[data-line="' + line + '"]');
    if (el) { el.classList.add('tr-now'); if (preview.offsetHeight) el.scrollIntoView({ block: 'center' }); }
  }
  function speak(i) {
    var my = ++tok;
    synth.cancel();
    if (i >= q.length) { finish(); return; }
    qi = i; var it = q[i], vf = voiceFor(it.who), parts = chunks(it.text), k = 0;
    $('#trNow').innerHTML = '<b>' + esc(it.label || '') + '</b>: ' + esc(it.text);
    mark(it.line);
    (function next() {
      if (my !== tok) return;
      if (k >= parts.length) { speak(i + 1); return; }
      var u = new SpeechSynthesisUtterance(parts[k++]);
      if (vf.voice) { u.voice = vf.voice; u.lang = vf.voice.lang; }
      u.pitch = vf.pitch; u.rate = +$('#trRate').value;
      u.onend = next; u.onerror = function (ev) { if (ev.error !== 'canceled' && ev.error !== 'interrupted') next(); };
      synth.speak(u);
    })();
  }
  function finish() {
    playing = false; paused = false; q = []; tok++;
    $('#trPlay').textContent = '▶ Play'; $('#trNow').textContent = 'Finished.';
    var old = preview.querySelector('.tr-now'); if (old) old.classList.remove('tr-now');
  }
  function play() {
    if (paused && q.length) { paused = false; playing = true; $('#trPlay').textContent = '⏸ Pause'; speak(qi); return; }
    q = build();
    var line = editor.selectionStart >= editor.value.length - 1 ? 0 : editor.value.slice(0, editor.selectionStart).split('\n').length - 1;
    var start = q.findIndex(function (x) { return x.line >= line; });
    if (!q.length) { $('#trNow').textContent = 'Nothing to read yet. Write some dialogue first.'; return; }
    playing = true; paused = false; $('#trPlay').textContent = '⏸ Pause'; speak(start < 0 ? 0 : start);
  }
  $('#trPlay').addEventListener('click', function () {
    if (playing) { playing = false; paused = true; tok++; synth.cancel(); this.textContent = '▶ Resume'; }
    else play();
  });
  $('#trStop').addEventListener('click', function () { tok++; synth.cancel(); finish(); $('#trNow').textContent = 'Stopped. Plays from your cursor.'; });
  $('#trNext').addEventListener('click', function () { if (q.length) { playing = true; paused = false; $('#trPlay').textContent = '⏸ Pause'; speak(Math.min(qi + 1, q.length)); } });
  $('#trPrev').addEventListener('click', function () { if (q.length) { playing = true; paused = false; $('#trPlay').textContent = '⏸ Pause'; speak(Math.max(qi - 1, 0)); } });
  $('#trRate').addEventListener('change', function () { if (playing) speak(qi); });
  $('#trNarr').addEventListener('change', function () { if (!playing) q = []; });
  $('#trClose').addEventListener('click', function () { tok++; synth.cancel(); finish(); panel.hidden = true; });
  btn.addEventListener('click', function () { panel.hidden = !panel.hidden; if (panel.hidden) { tok++; synth.cancel(); finish(); } });

  /* voice assignment */
  function drawVoices() {
    var box = $('#trVoiceList'), vs = voices(), m = vmap();
    chars = Fountain.parse(editor.value).characters.map(function (c) { return c.name; });
    if (!vs.length) { box.innerHTML = '<p class="muted">No voices found on this phone. Install a text-to-speech voice in Android settings.</p>'; return; }
    box.innerHTML = ['_narr'].concat(chars).map(function (n) {
      var cur = voiceFor(n).voice;
      return '<div class="vrow"><span>' + (n === '_narr' ? 'Narrator' : esc(n)) + '</span><select data-who="' + esc(n) + '">' +
        vs.map(function (v) { return '<option value="' + esc(v.voiceURI) + '"' + (cur && cur.voiceURI === v.voiceURI ? ' selected' : '') + '>' + esc(v.name + ' (' + v.lang + ')') + '</option>'; }).join('') + '</select></div>';
    }).join('');
  }
  $('#trVoices').addEventListener('click', function () { var b = $('#trVoiceList'); b.hidden = !b.hidden; if (!b.hidden) drawVoices(); });
  $('#trVoiceList').addEventListener('change', function (e) {
    var s = e.target.closest('select'); if (!s) return;
    var all = get('sw.voices', {}), id = sid(); all[id] = all[id] || {}; all[id][s.getAttribute('data-who')] = s.value;
    try { localStorage.setItem('sw.voices', JSON.stringify(all)); } catch (x) {}
    if (playing) speak(qi);
  });
  if (synth.onvoiceschanged !== undefined) synth.onvoiceschanged = function () { if (!$('#trVoiceList').hidden) drawVoices(); };
})();

/* ===== Batch 5: Writer Duet-style menu drawer ===== */
(function () {
  'use strict';
  var $ = function (s) { return document.querySelector(s); };
  var topbar = $('.topbar'), editor = $('#editor'), app = $('#app');
  function toast(m) { var t = $('#toast'); t.textContent = m; t.classList.add('show'); setTimeout(function () { t.classList.remove('show'); }, 2500); }
  function tb(text) {
    return Array.prototype.filter.call(topbar.querySelectorAll('button'), function (b) { return b.textContent.trim() === text; })[0];
  }
  function click(sel) { return function () { var e = typeof sel === 'string' && sel.indexOf('text:') === 0 ? tb(sel.slice(5)) : $(sel); if (e) e.click(); }; }
  function rep(tab) { return function () { tb('Reports').click(); setTimeout(function () { var t = $('#dlgReports [data-r="' + tab + '"]'); if (t) t.click(); }, 30); }; }
  function exp(k) { return click('[data-export="' + k + '"]'); }
  function ins(k) { return click('.toolbar [data-insert="' + k + '"]'); }
  function wrap(k) { return click('.toolbar [data-wrap="' + k + '"]'); }
  function pressed(id) { return function () { return $(id).getAttribute('aria-pressed') === 'true'; }; }
  function edit(cmd) { return function () { editor.focus(); document.execCommand(cmd); }; }
  function sidebar(tab) { return function () { app.classList.add('nav-open'); var t = $('.tab[data-tab="' + tab + '"]'); if (t) t.click(); }; }
  var dark = function () { return document.body.classList.contains('dark'); };
  var textSize = [['Larger text', click('#btnBigger')], ['Smaller text', click('#btnSmaller')]];

  function find() {
    var q = prompt('Find:'); if (!q) return;
    var v = editor.value.toLowerCase(), s = q.toLowerCase(), i = v.indexOf(s, editor.selectionEnd);
    if (i < 0) i = v.indexOf(s);
    if (i < 0) { toast('Not found'); return; }
    editor.focus(); editor.setSelectionRange(i, i + q.length);
    var ln = editor.value.slice(0, i).split('\n').length, tot = editor.value.split('\n').length;
    editor.scrollTop = Math.max(0, ln / tot * editor.scrollHeight - editor.clientHeight / 3);
  }

  var MENU = [
    ['File', [['New Script', click('text:+ New')], ['Open Script…', click('#scriptTitle')], ['Snapshots…', click('#btnSnap')], ['Import…', click('#btnImport')],
      ['Export…', [['PDF / Print script…', exp('print')], ['Print title page…', exp('print-title')], ['Fountain (.fountain)', exp('fountain')], ['Final Draft (.fdx)', exp('fdx')], ['Plain text (.txt)', exp('txt')]]],
      ['Quick Export (PDF)', exp('print')], ['Backup all scripts (.json)', exp('backup')]]],
    ['Edit', [['Undo', edit('undo')], ['Redo', edit('redo')], ['Find…', find], ['Go To Scene…', sidebar('scenes')],
      ['Insert', [['Scene Heading', ins('scene')], ['Character', ins('character')], ['Parenthetical', ins('paren')], ['Transition', ins('transition')], ['Note / Comment', ins('note')]]]]],
    ['Format', [['Bold', wrap('**')], ['Italic', wrap('*')], ['Underline', wrap('_')], ['Next Line Type', click('#btnMode')], ['Text Size', textSize]]],
    ['View', [['Preview', click('#btnPreview'), pressed('#btnPreview')], ['Card View', click('text:Cards')], ['Show Outline', click('#btnOutline'), pressed('#btnOutline')],
      ['Show Notes', click('#btnNotes'), pressed('#btnNotes')], ['Dark Mode', click('#btnDark'), dark], ['Focus Mode', click('#btnFocus')], ['Text Size', textSize]]],
    ['Tools', [['Read Aloud', click('text:Read')], ['Rename Character…', function () { sidebar('cast')(); toast('Tap the rename icon next to a name'); }], ['Word Count', rep('goals')], ['Comments', rep('cmts')], ['Scenes List', sidebar('scenes')]]],
    ['Reports', [['Goals', rep('goals')], ['Character Report', rep('chars')], ['Location Report', rep('places')], ['Comments', rep('cmts')]]],
    ['Revisions', [['Lock Draft…', rep('revs')], ['Revision Marks', rep('revs')]]],
    ['Customize', [['Dark Mode', click('#btnDark'), dark], ['Text Size', textSize]]],
    ['Help', [['Help & Shortcuts', click('#btnHelp')]]]
  ];

  window.SWMENU = MENU;

  /* drawer */
  var dim = document.createElement('div'); dim.id = 'swDim'; dim.hidden = true;
  var dr = document.createElement('aside'); dr.id = 'swDrawer'; dr.hidden = true; dr.setAttribute('aria-label', 'Menu');
  dr.innerHTML = '<nav class="rail"><button data-r="proj"><b>🗂</b>Project</button><button data-r="cards"><b>▦</b>Cards</button><button data-r="cmts"><b>💬</b>Comments</button><button data-r="goals"><b>📈</b>Goals</button><button data-r="help"><b>?</b>Help</button></nav>' +
    '<div class="mpane"><div class="mhead">Menu</div><input id="swSearch" type="search" placeholder="Search menu" aria-label="Search menu"><div id="swList"></div></div>';
  document.body.appendChild(dim); document.body.appendChild(dr);
  var stack = [], list = $('#swList'), search = $('#swSearch');
  function open() { stack = [{ t: 'Menu', items: MENU }]; search.value = ''; render(); dim.hidden = dr.hidden = false; }
  function close() { dim.hidden = dr.hidden = true; }
  function flat(items, path, out) {
    items.forEach(function (it) { if (Array.isArray(it[1]) ) flat(it[1], path.concat(it[0]), out); else out.push({ label: it[0], path: path.join(' › '), fn: it[1], chk: it[2] }); });
    return out;
  }
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;'); }
  var rows = [];
  function render() {
    var q = search.value.trim().toLowerCase(), h = ''; rows = [];
    if (q) {
      rows = flat(MENU, [], []).filter(function (x) { return (x.path + ' ' + x.label).toLowerCase().indexOf(q) >= 0; });
      h = rows.map(function (x, i) { return '<button data-i="' + i + '"><span>' + esc(x.label) + (x.path ? '<small>' + esc(x.path) + '</small>' : '') + '</span></button>'; }).join('') || '<div class="none">Nothing found</div>';
    } else {
      var top = stack[stack.length - 1];
      if (stack.length > 1) h += '<button class="back" data-back="1">‹&nbsp; ' + esc(top.t) + '</button>';
      top.items.forEach(function (it, i) {
        var sub = Array.isArray(it[1]), on = it[2] && it[2]();
        rows.push(it);
        h += '<button data-i="' + i + '"><span>' + esc(it[0]) + '</span>' + (sub ? '<span>›</span>' : on ? '<span class="ck">✓</span>' : '') + '</button>';
      });
    }
    list.innerHTML = h;
  }
  list.addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    if (b.hasAttribute('data-back')) { stack.pop(); render(); return; }
    var it = rows[+b.getAttribute('data-i')]; if (!it) return;
    var fn = it.fn || it[1];
    if (Array.isArray(fn)) { search.value = ''; stack.push({ t: it[0], items: fn }); render(); return; }
    close(); setTimeout(fn, 60);
  });
  search.addEventListener('input', render);
  dim.addEventListener('click', close);
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !dr.hidden) close(); });
  var RAIL = { proj: click('#scriptTitle'), cards: click('text:Cards'), cmts: rep('cmts'), goals: rep('goals'), help: click('#btnHelp') };
  dr.querySelector('.rail').addEventListener('click', function (e) { var b = e.target.closest('button'); if (b) { close(); setTimeout(RAIL[b.getAttribute('data-r')], 60); } });

  /* slim top bar: Menu | title | Scenes, Preview, Undo */
  function mk(id, txt, title, fn) { var b = document.createElement('button'); b.id = id; b.className = 'btn keep'; b.textContent = txt; b.title = title; b.setAttribute('aria-label', title); b.addEventListener('click', fn); return b; }
  var menuBtn = mk('swMenuBtn', '☰ Menu', 'Open menu', open);
  topbar.insertBefore(menuBtn, topbar.firstChild);
  $('#scriptTitle').classList.add('keep');
  Array.prototype.forEach.call(topbar.querySelectorAll('.spacer'), function (s) { s.classList.add('keep'); });
  topbar.appendChild(mk('swScenes', 'Go to ▾', 'Show scene list', function () { app.classList.toggle('nav-open'); }));
  topbar.appendChild(mk('swPrev', 'Preview', 'Switch between editor and preview', click('#btnPreview')));
  topbar.appendChild(mk('swUndo', '↶', 'Undo', edit('undo')));
  ['swUndo'].forEach(function (id) { $('#' + id).addEventListener('mousedown', function (e) { e.preventDefault(); }); });
})();

/* ===== Batch 6: more Writer Duet elements and tools ===== */
(function () {
  'use strict';
  var $ = function (s) { return document.querySelector(s); };
  var editor = $('#editor'), M = window.SWMENU;
  function toast(m) { var t = $('#toast'); t.textContent = m; t.classList.add('show'); setTimeout(function () { t.classList.remove('show'); }, 2800); }
  function get(k, d) { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } }
  function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function L() { var v = editor.value, p = editor.selectionStart, s = v.lastIndexOf('\n', p - 1) + 1, e = v.indexOf('\n', p); if (e < 0) e = v.length; return { v: v, s: s, e: e, t: v.slice(s, e), ln: v.slice(0, s).split('\n').length - 1 }; }
  function put(a, b, t, c) {
    editor.focus({ preventScroll: true }); editor.setSelectionRange(a, b);
    var ok = false; try { ok = document.execCommand('insertText', false, t); } catch (e) {}
    if (!ok) { editor.setRangeText(t, a, b, 'end'); editor.dispatchEvent(new Event('input', { bubbles: true })); }
    editor.setSelectionRange(c, c);
  }
  function strip(t) { return t.replace(/^\s*[@.!>~#=]+\s*/, '').replace(/\s*<\s*$/, '').replace(/\s*\^\s*$/, '').trim(); }

  /* element conversion */
  function conv(type) {
    return function () {
      var l = L(), t = strip(l.t), o;
      if (type === 'action') o = (/[A-Z]/.test(t) && !/[a-z]/.test(t) ? '!' : '') + t;
      else if (type === 'shot') o = '!' + (t || 'ANGLE ON ').toUpperCase();
      else if (type === 'lyrics') o = '~' + t;
      else if (type === 'center') o = '> ' + t + ' <';
      else if (type === 'outline') o = '# ' + t;
      else if (type === 'sequence') o = '## ' + t;
      else { // dialogue: attach to the cue above
        if (l.s >= 2 && l.v.charAt(l.s - 1) === '\n' && l.v.charAt(l.s - 2) === '\n') { put(l.s - 1, l.e, t, l.s - 1 + t.length); return; }
        o = t;
      }
      put(l.s, l.e, o, l.s + o.length);
    };
  }
  var NUM = ['ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT'];
  function acts(v) { return (v.match(/^#\s*ACT\b/gim) || []).length; }
  function newAct() { var l = L(), n = acts(l.v), t = (l.t.trim() ? '\n\n' : '') + (n ? '===\n\n' : '') + '# ACT ' + (NUM[n] || n + 1) + '\n\n'; put(l.e, l.e, t, l.e + t.length); }
  function endAct() { var l = L(), n = Math.max(acts(l.v), 1), t = (l.t.trim() ? '\n\n' : '') + '>END OF ACT ' + (NUM[n - 1] || n) + '<\n\n'; put(l.e, l.e, t, l.e + t.length); }
  function dual(on) {
    return function () {
      var l = L(), c = Fountain.parse(l.v).elements.filter(function (e) { return e.type === 'character' && e.line <= l.ln; }).pop();
      if (!c) { toast('Put the cursor inside a character\'s dialogue first'); return; }
      var lines = l.v.split('\n'), s = 0, i; for (i = 0; i < c.line; i++) s += lines[i].length + 1;
      var old = lines[c.line], nt = old.replace(/\s*\^\s*$/, '') + (on ? ' ^' : ''), pos = editor.selectionStart + nt.length - old.length;
      put(s, s + old.length, nt, Math.max(s, pos));
      toast(on ? 'This speaker now shares the screen with the previous one' : 'Dual dialogue removed');
    };
  }

  /* scene tools */
  function sceneAt(l) { var sc = Fountain.parse(l.v).scenes, idx = -1; sc.forEach(function (s, i) { if (s.line <= l.ln) idx = i; }); return idx >= 0 && sc[idx].kind === 'scene' ? { sc: sc, i: idx } : null; }
  function omit() {
    var l = L(), r = sceneAt(l); if (!r) { toast('Put the cursor inside a scene'); return; }
    var lines = l.v.split('\n'), a = r.sc[r.i].line, b = (r.i + 1 < r.sc.length ? r.sc[r.i + 1].line : lines.length) - 1;
    while (b > a && !lines[b].trim()) b--;
    lines[a] = '/*OMIT\n' + lines[a]; lines[b] = lines[b] + '\nOMIT*/';
    put(0, l.v.length, lines.join('\n'), 0); toast('Scene omitted. Use Revive Omitted to bring it back.');
  }
  function revive() { var v = editor.value, n = v.replace(/\/\*OMIT\n/g, '').replace(/\nOMIT\*\//g, ''); if (n === v) { toast('Nothing omitted'); return; } put(0, v.length, n, 0); toast('Omitted scenes revived'); }
  function separate() {
    var l = L(), r = sceneAt(l); if (!r) { toast('Put the cursor inside a scene'); return; }
    var lines = l.v.split('\n'), a = r.sc[r.i].line, s = 0, i; for (i = 0; i < a; i++) s += lines[i].length + 1;
    if (/^===/.test(lines[a - 2] || '') || /^===/.test(lines[a - 1] || '')) { toast('Already starts a new page'); return; }
    put(s, s, '===\n\n', s + 4); toast('Scene now starts on a new page');
  }

  /* views and print options */
  var vw = get('sw.view', { sn: true, pb: true, pc: true, tw: false });
  function applyView() { var c = document.body.classList; c.toggle('no-sn', !vw.sn); c.toggle('no-pb', !vw.pb); c.toggle('no-pc', !vw.pc); }
  applyView();
  function flip(k) { return function () { vw[k] = !vw[k]; save('sw.view', vw); applyView(); }; }
  function chk(k) { return function () { return vw[k]; }; }
  var mir = document.createElement('div'); document.body.appendChild(mir);
  function center() {
    if (!vw.tw) return; var cs = getComputedStyle(editor);
    mir.style.cssText = 'position:fixed;left:-9999px;top:0;visibility:hidden;white-space:pre-wrap;overflow-wrap:break-word;box-sizing:border-box;tab-size:4;width:' + editor.clientWidth + 'px;font:' + cs.font + ';padding:' + cs.padding + ';line-height:' + cs.lineHeight;
    mir.textContent = editor.value.slice(0, editor.selectionStart);
    var sp = document.createElement('span'); sp.textContent = '|'; mir.appendChild(sp);
    editor.scrollTop = sp.offsetTop - editor.clientHeight / 2;
  }
  ['input', 'keyup', 'click'].forEach(function (ev) { editor.addEventListener(ev, function () { requestAnimationFrame(center); }); });

  var hf = get('sw.hf', { h: '', f: '', w: '' }), hs = document.createElement('style'), wm = document.createElement('div');
  wm.id = 'swWm'; document.head.appendChild(hs); document.body.appendChild(wm);
  function q(s) { return String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, ' '); }
  function applyHF() {
    var f = 'font:11pt "Courier New",monospace;';
    hs.textContent = '@page{' + (hf.h ? '@top-left{content:"' + q(hf.h) + '";' + f + 'margin-top:.5in}' : '') + (hf.f ? '@bottom-center{content:"' + q(hf.f) + '";' + f + '}' : '') + '}';
    wm.textContent = hf.w;
  }
  applyHF();
  function headers() {
    var h = prompt('Header, printed top-left on every page (leave empty for none):', hf.h); if (h === null) return;
    var f = prompt('Footer, printed bottom-center on every page (leave empty for none):', hf.f); if (f === null) return;
    hf.h = h; hf.f = f; save('sw.hf', hf); applyHF(); toast('Saved. Applies when you print to PDF.');
  }
  function watermark() { var w = prompt('Watermark text for printed pages (e.g. CONFIDENTIAL). Leave empty for none:', hf.w); if (w === null) return; hf.w = w; save('sw.hf', hf); applyHF(); toast('Saved. Applies when you print to PDF.'); }

  /* lines and projects */
  function mv(dir) {
    var v = editor.value, a = v.lastIndexOf('\n', editor.selectionStart - 1) + 1, e0 = editor.selectionEnd;
    var b = v.indexOf('\n', e0 > a && v.charAt(e0 - 1) === '\n' ? e0 - 1 : e0); if (b < 0) b = v.length;
    var lines = v.split('\n'), la = v.slice(0, a).split('\n').length - 1, lb = v.slice(0, b).split('\n').length - 1, m;
    if (dir < 0) { if (la === 0) return; m = lines.splice(la - 1, 1)[0]; lines.splice(lb, 0, m); }
    else { if (lb >= lines.length - 1) return; m = lines.splice(lb + 1, 1)[0]; lines.splice(la, 0, m); }
    var ns = 0, ne, k; for (k = 0; k < la + dir; k++) ns += lines[k].length + 1;
    ne = ns; for (k = la + dir; k <= lb + dir; k++) ne += lines[k].length + (k < lb + dir ? 1 : 0);
    put(0, v.length, lines.join('\n'), ns); editor.setSelectionRange(ns, ne);
  }
  function renameProject() {
    var t = prompt('Script title:'); if (!t) return; var v = editor.value, n;
    if (/^\s*title\s*:/i.test(v)) n = v.replace(/^(\s*title\s*:).*$/im, function (m, a) { return a + ' ' + t; });
    else if (/^\s*(credit|author|authors|source|notes|draft date|date|contact|copyright)\s*:/i.test(v)) n = 'Title: ' + t + '\n' + v;
    else n = 'Title: ' + t + '\n\n' + v;
    put(0, v.length, n, 0);
  }
  function duplicate() { var txt = editor.value; $('#btnNew').click(); setTimeout(function () { put(0, editor.value.length, txt, 0); toast('Duplicated into a new script'); }, 350); }
  function renameChar() {
    var n = prompt('Rename which character? Type the current name:'); if (!n) return; n = n.trim().toUpperCase();
    var row = Array.prototype.filter.call(document.querySelectorAll('#panel-cast .cast-row'), function (r) { var b = r.querySelector('.name'); return b && b.textContent.trim().toUpperCase() === n; })[0];
    if (!row) { toast('No character named ' + n); return; }
    row.querySelector('.ren').click();
  }

  /* toolbar buttons */
  var tb = $('.toolbar'), sep = tb.querySelector('.sep');
  [['Action', 'action'], ['Dialogue', 'dialogue'], ['Shot', 'shot'], ['Lyrics', 'lyrics'], ['Text', 'center'], ['Outline', 'outline'], ['Sequence', 'sequence']].forEach(function (x) {
    var b = document.createElement('button'); b.type = 'button'; b.textContent = x[0]; b.title = x[0];
    b.addEventListener('mousedown', function (e) { e.preventDefault(); }); b.addEventListener('click', conv(x[1])); tb.insertBefore(b, sep);
  });
  [['New Act', newAct], ['End Act', endAct], ['Dual', dual(true)]].forEach(function (x) {
    var b = document.createElement('button'); b.type = 'button'; b.textContent = x[0]; b.title = x[0];
    b.addEventListener('mousedown', function (e) { e.preventDefault(); }); b.addEventListener('click', x[1]); tb.insertBefore(b, sep);
  });

  /* menu additions */
  function sub(n) { return M.filter(function (x) { return x[0] === n; })[0][1]; }
  var types = [['Action', conv('action')], ['Dialogue', conv('dialogue')], ['Shot', conv('shot')], ['Lyrics', conv('lyrics')], ['Text (centered)', conv('center')], ['Outline Heading', conv('outline')], ['Sequence Heading', conv('sequence')]];
  sub('File').splice(2, 0, ['Open Recent…', function () { $('#scriptTitle').click(); }], ['Rename Script…', renameProject], ['Duplicate Script…', duplicate], ['Remove Script…', function () { $('#scriptTitle').click(); toast('Tap Delete next to the script you want to remove'); }]);
  sub('Edit').splice(2, 0, ['Move Selection Up', function () { mv(-1); }], ['Move Selection Down', function () { mv(1); }]);
  sub('Edit').filter(function (x) { return x[0] === 'Insert'; })[0][1].push.apply(sub('Edit').filter(function (x) { return x[0] === 'Insert'; })[0][1], types.concat([['New Act', newAct], ['End Act', endAct]]));
  sub('Format').unshift(['Line Type', types], ['Dual Dialogue', dual(true)], ['Exit Dual', dual(false)], ['Center Line', conv('center')]);
  sub('View').push(['Typewriter Mode', function () { vw.tw = !vw.tw; save('sw.view', vw); center(); }, chk('tw')], ['Page Breaks', flip('pb'), chk('pb')], ['Page Count', flip('pc'), chk('pc')]);
  var tools = sub('Tools'); tools.forEach(function (x) { if (x[0] === 'Rename Character…') x[1] = renameChar; });
  M.splice(M.map(function (x) { return x[0]; }).indexOf('Tools') + 1, 0, ['Production', [
    ['Scene Numbers', flip('sn'), chk('sn')], ['Headers & Footers…', headers], ['Watermark…', watermark], ['Separate Scene', separate],
    ['Omit Scene', [['Entire Scene', omit], ['Revive Omitted', revive]]]]]);
})();

/* ===== Batch 4: cloud sync (Firebase Auth + Firestore over plain web requests) ===== */
(function () {
  'use strict';
  var $ = function (s) { return document.querySelector(s); };
  var editor = $('#editor'), DBK = 'screenwriter.v1';
  var orig = Storage.prototype.setItem, frozen = false;
  Storage.prototype.setItem = function (k) { if (frozen && k === DBK) return; return orig.apply(this, arguments); };
  function get(k, d) { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } }
  var S = get('sw.cloud', { key: '', pid: '', email: '', uid: '', refresh: '', auto: true, last: 0, known: {} }), tok = { id: '', exp: 0 };
  function saveS() { localStorage.setItem('sw.cloud', JSON.stringify(S)); }
  function readDb() { try { return JSON.parse(localStorage.getItem(DBK)); } catch (e) { return null; } }
  function writeDb(d) { orig.call(localStorage, DBK, JSON.stringify(d)); }
  function toast(m) { var t = $('#toast'); t.textContent = m; t.classList.add('show'); setTimeout(function () { t.classList.remove('show'); }, 3000); }
  function ready() { return !!(S.key && S.pid && S.refresh && S.uid); }
  function flush() {
    var d = readDb(); if (!d) return d;
    var c = d.scripts.filter(function (x) { return x.id === d.currentId; })[0];
    if (c && c.text !== editor.value) { c.text = editor.value; c.updated = Date.now(); writeDb(d); }
    return d;
  }
  function pristine(s) { return S.known[s.id] === undefined && s.text.length < 900 && s.text.indexOf('Every great script starts with one bad page.') >= 0; }

  /* web requests */
  function fail(j, r) { return new Error((j && j.error && (j.error.message || j.error.status)) || ('Error ' + r.status)); }
  function post(url, body) {
    return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw fail(j, r); return j; }); });
  }
  function signIn(email, pw, create) {
    return post('https://identitytoolkit.googleapis.com/v1/accounts:' + (create ? 'signUp' : 'signInWithPassword') + '?key=' + encodeURIComponent(S.key),
      { email: email, password: pw, returnSecureToken: true }).then(function (j) {
      if (S.uid && S.uid !== j.localId) S.known = {};
      S.email = email; S.uid = j.localId; S.refresh = j.refreshToken; tok = { id: j.idToken, exp: Date.now() + (+j.expiresIn) * 1000 }; saveS();
    });
  }
  function token() {
    if (tok.id && tok.exp > Date.now() + 60000) return Promise.resolve(tok.id);
    if (!S.refresh) return Promise.reject(new Error('Not signed in'));
    return fetch('https://securetoken.googleapis.com/v1/token?key=' + encodeURIComponent(S.key), {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'grant_type=refresh_token&refresh_token=' + encodeURIComponent(S.refresh)
    }).then(function (r) { return r.json().then(function (j) {
      if (!r.ok) throw fail(j, r);
      S.refresh = j.refresh_token; saveS(); tok = { id: j.id_token, exp: Date.now() + (+j.expires_in) * 1000 }; return tok.id;
    }); });
  }
  function fs(method, path, body) {
    return token().then(function (t) {
      return fetch('https://firestore.googleapis.com/v1/projects/' + S.pid + '/databases/(default)/documents/users/' + S.uid + '/scripts' + path, {
        method: method, headers: { 'Authorization': 'Bearer ' + t, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined
      }).then(function (r) {
        if (r.status === 404 && method === 'GET') return null;
        return r.json().then(function (j) { if (!r.ok) throw fail(j, r); return j; });
      });
    });
  }
  function enc(s) { return { fields: { title: { stringValue: s.title || 'Untitled' }, text: { stringValue: s.text || '' }, updated: { integerValue: String(s.updated) } } }; }
  function dec(d) { var f = d.fields || {}; return { id: d.name.split('/').pop(), title: (f.title && f.title.stringValue) || 'Untitled', text: (f.text && f.text.stringValue) || '', updated: +((f.updated && f.updated.integerValue) || 0) }; }
  function listAll() {
    var out = [];
    function page(tk) {
      return fs('GET', '?pageSize=100' + (tk ? '&pageToken=' + encodeURIComponent(tk) : '')).then(function (j) {
        if (!j) return out; (j.documents || []).forEach(function (d) { out.push(dec(d)); });
        return j.nextPageToken ? page(j.nextPageToken) : out;
      });
    }
    return page('');
  }
  function push(l) { return fs('PATCH', '/' + l.id, enc(l)).then(function () { S.known[l.id] = l.updated; }); }
  var skipped = [];
  function pushSafe(l) {
    var n = new Blob([l.text || '']).size;
    if (n > 950000) { skipped.push((l.title || 'Untitled') + ' (' + (n / 1048576).toFixed(1) + ' MB)'); return Promise.resolve(); }
    return push(l);
  }
  function doneMsg() {
    return skipped.length ? 'Synced, except: ' + skipped.join(', ') + '. That is too big for Firebase (limit about 1 MB of text per script). Open Script… shows each script\'s size. If it is a mistake, delete it. Otherwise split it into two scripts.' : 'Done. Your scripts are synced.';
  }

  /* status */
  var st = document.createElement('span'); st.id = 'swCloud'; st.title = 'Cloud sync';
  $('#stBackup').parentNode.insertBefore(st, $('#stBackup'));
  function ago(t) { var m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : Math.round(m / 60) + ' h ago'; }
  function status(txt) { st.textContent = '☁ ' + (txt || (ready() ? (S.last ? 'synced ' + ago(S.last) : 'ready') : 'off')); }
  status(); setInterval(function () { status(); }, 60000);
  st.addEventListener('click', openDlg);
  function errText(e) {
    var m = String(e && e.message || e);
    if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return 'No internet connection. Your scripts are safe on this phone and will sync later.';
    if (/EMAIL_EXISTS/.test(m)) return 'That email already has an account. Tap Sign in.';
    if (/INVALID_LOGIN|INVALID_PASSWORD|EMAIL_NOT_FOUND|INVALID_EMAIL/.test(m)) return 'Wrong email or password.';
    if (/WEAK_PASSWORD/.test(m)) return 'Choose a password with at least 6 characters.';
    if (/OPERATION_NOT_ALLOWED/.test(m)) return 'Email/password sign-in is not switched on in Firebase yet (Authentication, Sign-in method).';
    if (/API key/i.test(m)) return 'The API key looks wrong. Check it and try again.';
    if (/PERMISSION_DENIED|insufficient permissions/i.test(m)) return 'Firestore refused access. Check that you published the rules in Firebase (Firestore Database, Rules tab).';
    if (/NOT_FOUND|database/i.test(m)) return 'Firestore database not found. Check the Project ID and that you created the database.';
    return m;
  }

  /* sync */
  var busy = false;
  function sync() {
    if (busy || !ready()) return Promise.resolve(false);
    busy = true; skipped = []; status('syncing…'); flush();
    return listAll().then(function (remote) {
      var d = flush(), changed = false, jobs = [];
      if (remote.length && d.scripts.every(pristine)) { d.scripts = []; changed = true; }
      var lm = {}, rm = {}; d.scripts.forEach(function (s) { lm[s.id] = s; }); remote.forEach(function (r) { rm[r.id] = r; });
      remote.forEach(function (r) {
        var l = lm[r.id], k = S.known[r.id];
        if (!l) {
          if (k !== undefined) { jobs.push(fs('DELETE', '/' + r.id)); delete S.known[r.id]; }
          else { d.scripts.push({ id: r.id, title: r.title, text: r.text, updated: r.updated, snapshots: [] }); S.known[r.id] = r.updated; changed = true; }
          return;
        }
        if (l.text === r.text) { S.known[r.id] = Math.max(l.updated, r.updated); return; }
        var lc = l.updated > (k || 0), rc = r.updated > (k || 0);
        if (rc && lc) {
          d.scripts.push({ id: 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), title: (l.title || 'Untitled') + ' (conflict copy)', text: l.text, updated: Date.now(), snapshots: [] });
          l.text = r.text; l.title = r.title; l.updated = r.updated; S.known[r.id] = r.updated; changed = true;
        } else if (rc) { l.text = r.text; l.title = r.title; l.updated = r.updated; S.known[r.id] = r.updated; changed = true; }
        else jobs.push(pushSafe(l));
      });
      d.scripts.slice().forEach(function (l) { if (!rm[l.id] && !pristine(l)) jobs.push(pushSafe(l)); });
      return Promise.all(jobs).then(function () {
        S.last = Date.now(); saveS(); busy = false;
        if (changed) {
          if (!d.scripts.some(function (x) { return x.id === d.currentId; })) d.currentId = d.scripts[0].id;
          writeDb(d); frozen = true; toast('Synced. Loading the latest version…'); setTimeout(function () { location.reload(); }, 400);
        } else status();
        return true;
      });
    }).catch(function (e) { busy = false; status('sync problem'); throw e; });
  }
  var pt;
  function pushCurrent() {
    if (!ready() || busy) return;
    var d = flush(); if (!d) return;
    var l = d.scripts.filter(function (x) { return x.id === d.currentId; })[0];
    if (!l || pristine(l) || l.updated <= (S.known[l.id] || 0)) return;
    fs('GET', '/' + l.id).then(function (r) {
      var rr = r && dec(r);
      if (rr && rr.text !== l.text && rr.updated > (S.known[l.id] || 0)) return sync();
      return pushSafe(l).then(function () { S.last = Date.now(); saveS(); status(); });
    }).catch(function () { status('offline'); });
  }
  editor.addEventListener('input', function () { clearTimeout(pt); if (S.auto) pt = setTimeout(pushCurrent, 25000); });
  document.addEventListener('visibilitychange', function () { if (document.hidden && S.auto) pushCurrent(); });
  window.addEventListener('online', function () { if (S.auto) sync().catch(function () {}); });
  if (ready() && S.auto) setTimeout(function () { sync().catch(function () {}); }, 8000);

  /* dialog */
  var dlg = document.createElement('dialog'); dlg.id = 'dlgCloud'; document.body.appendChild(dlg);
  var msg = '', isErr = false;
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'); }
  function draw() {
    var h = '<form method="dialog" class="dlg-head"><h2>Cloud sync</h2><button class="icon-btn" aria-label="Close">✕</button></form><div class="dlg-body">';
    if (msg) h += '<div class="msg' + (isErr ? ' err' : '') + '">' + esc(msg) + '</div>';
    if (!S.key || !S.pid) {
      h += '<p>Sync keeps your scripts in your own free Firebase account, so they are safe if you lose this phone, and you can open them on another device. Follow the setup steps I sent you, then paste these two values:</p>' +
        '<label>API key (Web API key)</label><input type="text" id="cKey" autocomplete="off" autocapitalize="off" value="' + esc(S.key) + '">' +
        '<label>Project ID</label><input type="text" id="cPid" autocomplete="off" autocapitalize="off" value="' + esc(S.pid) + '">' +
        '<button class="btn primary" data-c="cfg">Save</button>';
    } else if (!ready()) {
      h += '<label>Email</label><input type="email" id="cMail" autocomplete="email" value="' + esc(S.email) + '"><label>Password (at least 6 characters)</label><input type="password" id="cPw" autocomplete="current-password">' +
        '<div class="rrow"><button class="btn primary" data-c="in">Sign in</button><button class="btn" data-c="up">Create account</button></div>' +
        '<p class="muted">First time? Tap Create account. On your other device, use Sign in with the same email and password.</p>' +
        '<button class="btn small" data-c="chg">Change Firebase details</button>';
    } else {
      h += '<p>Signed in as <b>' + esc(S.email) + '</b><br><span class="muted">' + (S.last ? 'Last synced ' + ago(S.last) : 'Not synced yet') + '</span></p>' +
        '<div class="rrow"><button class="btn primary" data-c="sync">Sync now</button><button class="btn" data-c="out">Sign out</button></div>' +
        '<label><input type="checkbox" id="cAuto"' + (S.auto ? ' checked' : '') + '> Sync automatically (when you open the app, and about 25 seconds after you stop typing)</label>' +
        '<p class="muted">What syncs: the text and title of every script. Snapshots and settings stay on each device. If a script was changed on two devices, the newer one wins and your other version is kept as a "conflict copy".</p>';
    }
    dlg.innerHTML = h + '</div>';
  }
  function openDlg() { msg = ''; draw(); if (!dlg.open) dlg.showModal(); }
  function say(m, e) { msg = m; isErr = !!e; draw(); }
  dlg.addEventListener('change', function (e) { if (e.target.id === 'cAuto') { S.auto = e.target.checked; saveS(); } });
  dlg.addEventListener('click', function (e) {
    var a = e.target.getAttribute && e.target.getAttribute('data-c'); if (!a) return;
    var v = function (id) { var x = dlg.querySelector(id); return x ? x.value.trim() : ''; };
    if (a === 'cfg') { var k = v('#cKey'), p = v('#cPid'); if (!k || !p) return say('Please fill in both.', true); S.key = k; S.pid = p; saveS(); say(''); }
    else if (a === 'chg') { S.key = S.pid = ''; saveS(); say(''); }
    else if (a === 'in' || a === 'up') {
      var em = v('#cMail'), pw = dlg.querySelector('#cPw').value;
      if (!em || !pw) return say('Enter your email and password.', true);
      say('Working…'); signIn(em, pw, a === 'up').then(function () { say('Signed in. Syncing…'); return sync(); })
        .then(function () { say(doneMsg()); }).catch(function (x) { say(errText(x), true); });
    } else if (a === 'sync') {
      say('Syncing…'); sync().then(function () { say(doneMsg()); }).catch(function (x) { say(errText(x), true); });
    } else if (a === 'out') { S.refresh = ''; S.uid = ''; S.known = {}; tok = { id: '', exp: 0 }; saveS(); status(); say('Signed out. Your scripts stay on this phone.'); }
  });
  window.SWMENU.filter(function (x) { return x[0] === 'File'; })[0][1].splice(1, 0, ['Cloud Sync…', openDlg]);
  var rail = $('#swDrawer .rail'), rb = document.createElement('button');
  rb.setAttribute('data-r', 'sync'); rb.innerHTML = '<b>☁</b>Sync'; rail.appendChild(rb);
  rail.addEventListener('click', function (e) { var b = e.target.closest('button'); if (b && b.getAttribute('data-r') === 'sync') { e.stopPropagation(); $('#swDim').click(); setTimeout(openDlg, 60); } }, true);
})();

/* ===== Batch 7: write in page view (page breaks, MORE / CONT'D, auto-capitals, icon bar) ===== */
(function () {
  'use strict';
  var $ = function (s) { return document.querySelector(s); };
  var editor = $('#editor'), preview = $('#preview'), pane = $('.editor-pane');
  var PAGE = 864, GAP = 192, pages = [];
  function esc(s) { return s.replace(/&/g, '&amp;').replace(/</g, '&lt;'); }

  /* ---- icon bar, in Writer Duet order ---- */
  var BAR = [['Scene', '🎬', '[data-insert="scene"]'], ['Action', '📣'], ['Character', '👤', '[data-insert="character"]'], ['Parens', '( )', '[data-insert="paren"]'], ['Dialogue', '💬'], ['Transition', '⇄', '[data-insert="transition"]'],
    ['Shot', '🎥'], ['Text', 'A'], ['Note', '❗', '[data-insert="note"]'], ['Outline', '☰'], ['New Act', '❝'], ['End Act', '❞'], ['Lyrics', '♪'], ['Sequence', '≡'], ['Dual', '👥'],
    ['Bold', '𝗕', '[data-wrap="**"]'], ['Italic', '𝘐', '[data-wrap="*"]'], ['Underline', 'U̲', '[data-wrap="_"]']];
  var bar = document.createElement('div'); bar.id = 'wdBar'; $('.toolbar').appendChild(bar);
  BAR.forEach(function (x) {
    var b = document.createElement('button'); b.type = 'button'; b.innerHTML = '<span class="wi">' + x[1] + '</span>' + x[0]; b.setAttribute('aria-label', x[0]);
    b.addEventListener('mousedown', function (e) { e.preventDefault(); });
    b.addEventListener('click', function () {
      var t = x[2] ? $('.toolbar ' + x[2]) : Array.prototype.filter.call($('.toolbar').children, function (c) { return c.tagName === 'BUTTON' && c.textContent.trim() === x[0]; })[0];
      if (t) t.click();
    });
    bar.appendChild(b);
  });

  /* ---- start in the writing view (once) ---- */
  try { if (!localStorage.getItem('sw.writeFirst')) { localStorage.setItem('sw.writeFirst', '1'); var bp = $('#btnPreview'); if (bp && bp.getAttribute('aria-pressed') === 'true') bp.click(); } } catch (e) {}

  /* ---- capital letters as you type ---- */
  var known = [], kt;
  var SCENE_START = /^\s*(int|ext|est|int\.?\/ext|ext\.?\/int|i\/e)[./]/i;
  editor.addEventListener('input', function (e) {
    clearTimeout(kt); kt = setTimeout(function () { known = Fountain.parse(editor.value).characters.map(function (c) { return c.name; }); }, 600);
    if (e.isComposing || (e.inputType && e.inputType.indexOf('delete') === 0)) return;
    var v = editor.value, pos = editor.selectionStart; if (pos !== editor.selectionEnd) return;
    var s = v.lastIndexOf('\n', pos - 1) + 1, le = v.indexOf('\n', pos); if (le < 0) le = v.length;
    if (pos !== le) return;
    var line = v.slice(s, le), up = line.toUpperCase(); if (up === line || !line.trim()) return;
    var prevBlank = s < 2 || v.charAt(s - 2) === '\n', mode = window.SWMODE ? window.SWMODE() : 'action';
    var base = line.replace(/\s*\(.*$/, '').trim().toUpperCase();
    var yes = (prevBlank && SCENE_START.test(line)) || (mode !== 'action' && mode !== 'dialogue') || (prevBlank && known.indexOf(base) >= 0 && !/[.!?,]$/.test(line.trim()));
    if (!yes) return;
    var k = 0; while (k < line.length && line.charAt(k) === up.charAt(k)) k++;
    editor.focus({ preventScroll: true }); editor.setSelectionRange(s + k, pos);
    if (!document.execCommand('insertText', false, up.slice(k))) { editor.setRangeText(up.slice(k), s + k, pos, 'end'); editor.dispatchEvent(new Event('input', { bubbles: true })); }
  });

  /* ---- page layout: pages, MORE and CONT'D ---- */
  var meas = document.createElement('div'); meas.className = 'preview measure'; meas.setAttribute('aria-hidden', 'true'); document.body.appendChild(meas);
  function lineBreaks(p) {
    var node = p.firstChild; if (!node || node.nodeType !== 3 || p.children.length) return null;
    var s = node.data, r = document.createRange(), out = [0], last = null, i, rc;
    for (i = 0; i < s.length; i++) {
      if (i === 0 || (/\s/.test(s.charAt(i - 1)) && !/\s/.test(s.charAt(i)))) {
        r.setStart(node, i); r.setEnd(node, i + 1); rc = r.getClientRects()[0]; if (!rc) continue;
        if (last !== null && rc.top > last + 2) out.push(i);
        last = rc.top;
      }
    }
    return out;
  }
  function paginate(sc) {
    Array.prototype.forEach.call(sc.querySelectorAll(':scope > .page-break'), function (pb) { var n = pb.nextElementSibling; if (n) n.setAttribute('data-force', '1'); pb.remove(); });
    var kids = Array.prototype.slice.call(sc.children), N = kids.length, ops = [], res = [];
    if (!N) return { pages: [], count: 1 };
    var lh = parseFloat(getComputedStyle(kids[0]).lineHeight) || 16;
    var top = kids.map(function (k) { return k.offsetTop; }), hh = kids.map(function (k) { return k.offsetHeight; });
    var shift = 0, pageTop = top[0], page = 1, i;

    function trySplit(k, t, limit) {
      var B = k.offsetHeight;
      if (k.classList.contains('dialogue-block')) {
        var ch = Array.prototype.slice.call(k.children), rel = ch.map(function (c) { return c.offsetTop - k.offsetTop; }), chh = ch.map(function (c) { return c.offsetHeight; });
        var avail = limit - t - lh; if (avail < lh * 3) return null;
        var j = -1, q; for (q = 1; q < ch.length; q++) { if (rel[q] + chh[q] > avail) { j = q; break; } }
        if (j < 0) return null;
        var lines = Math.round(chh[j] / lh);
        if (/^(dialogue|lyric)$/.test(ch[j].className) && lines >= 4) {
          var n = Math.min(Math.floor((avail - rel[j]) / lh), lines - 2);
          if (n >= 2) { var br = lineBreaks(ch[j]); if (br && br.length === lines) return { op: { t: 'split', k: k, j: j, idx: br[n] }, b1: rel[j] + n * lh + lh, h2: chh[0] + (lines - n) * lh + (B - rel[j] - chh[j]) }; }
        }
        if (j > 1 && rel[j] - chh[0] >= 2 * lh) return { op: { t: 'between', k: k, j: j }, b1: rel[j] + lh, h2: chh[0] + (B - rel[j]) };
        return null;
      }
      if (k.tagName === 'P' && k.classList.contains('action') && !k.children.length) {
        var L = Math.round(B / lh); if (L < 4) return null;
        var m = Math.min(Math.floor((limit - t) / lh), L - 2); if (m < 2) return null;
        var bk = lineBreaks(k); if (!bk || bk.length !== L) return null;
        return { op: { t: 'asplit', k: k, idx: bk[m] }, b1: m * lh, h2: (L - m) * lh };
      }
      return null;
    }

    for (i = 1; i < N; i++) {
      var k = kids[i], t = top[i] + shift, h = hh[i], b = t + h, limit = pageTop + PAGE, force = k.getAttribute('data-force') === '1';
      var need = b; if (k.classList.contains('scene') && kids[i + 1]) need = top[i + 1] + shift + hh[i + 1];
      if (force ? t <= pageTop + 1 : (need <= limit || t <= pageTop + 1)) continue;
      var newTop = limit + GAP, prevB = top[i - 1] + hh[i - 1] + shift;
      var sp = !force && t < limit ? trySplit(k, t, limit) : null;
      if (sp) {
        sp.op.G = newTop - (t + sp.b1); sp.op.page = page + 1; ops.push(sp.op);
        shift = newTop + sp.h2 - (top[i] + h);
      } else {
        ops.push({ t: 'start', k: k, G: newTop - prevB, page: page + 1 });
        shift += newTop - t;
      }
      pageTop = newTop; page++;
    }

    ops.forEach(function (o) {
      var k = o.k, start = k, txt;
      if (o.t === 'split' || o.t === 'between') {
        var ch = Array.prototype.slice.call(k.children), c = ch[o.j], b2 = k.cloneNode(false), cue2 = ch[0].cloneNode(true);
        cue2.removeAttribute('data-line');
        if (!/CONT.?D/i.test(cue2.textContent)) cue2.appendChild(document.createTextNode(" (CONT'D)"));
        b2.appendChild(cue2);
        if (o.t === 'split') {
          txt = c.textContent; var p2 = c.cloneNode(false);
          c.textContent = txt.slice(0, o.idx).replace(/\s+$/, ''); p2.textContent = txt.slice(o.idx).replace(/^\s+/, ''); b2.appendChild(p2);
          ch.slice(o.j + 1).forEach(function (x) { b2.appendChild(x); });
        } else ch.slice(o.j).forEach(function (x) { b2.appendChild(x); });
        var more = document.createElement('p'); more.className = 'more'; more.textContent = '(MORE)'; k.appendChild(more);
        k.after(b2); start = b2;
      } else if (o.t === 'asplit') {
        txt = k.textContent; var p3 = k.cloneNode(false);
        k.textContent = txt.slice(0, o.idx).replace(/\s+$/, ''); p3.textContent = txt.slice(o.idx).replace(/^\s+/, ''); k.after(p3); start = p3;
      }
      start.classList.add('pgstart'); start.style.marginTop = o.G + 'px';
      var sn = document.createElement('span'); sn.className = 'pgn'; sn.textContent = o.page + '.'; start.insertBefore(sn, start.firstChild);
      var dl = start.hasAttribute('data-line') ? start : start.querySelector('[data-line]');
      res.push({ page: o.page, line: dl ? +dl.getAttribute('data-line') : null });
    });
    return { pages: res, count: page };
  }

  var timer;
  var dur = 0;
  function schedule() { clearTimeout(timer); timer = setTimeout(run, Math.min(3000, Math.max(120 + editor.value.length / 150, dur * 4))); }
  function run() {
    var sc = preview.querySelector('.script'); if (!sc) return;
    var t0 = performance.now();
    meas.innerHTML = '<section class="script">' + sc.innerHTML + '</section>';
    var r = paginate(meas.firstChild);
    sc.innerHTML = meas.firstChild.innerHTML; meas.innerHTML = '';
    pages = r.pages; window.SWPAGES = r;
    var st = $('#stPages'); if (st) st.textContent = r.count + (r.count === 1 ? ' page' : ' pages');
    place(); preview.dispatchEvent(new Event('swpaginated'));
    dur = performance.now() - t0;
  }
  new MutationObserver(schedule).observe(preview, { childList: true });
  (window.requestIdleCallback || function (f) { setTimeout(f, 1500); })(run, { timeout: 4000 });

  /* ---- page markers inside the editor ---- */
  var ov = document.createElement('div'); ov.id = 'pgOverlay'; ov.innerHTML = '<div class="inner"></div>'; pane.appendChild(ov);
  var inner = ov.firstChild, mir = document.createElement('div'); document.body.appendChild(mir);
  function sync() { inner.style.transform = 'translateY(' + (-editor.scrollTop) + 'px)'; }
  function place() {
    ov.style.top = editor.offsetTop + 'px'; ov.style.left = editor.offsetLeft + 'px'; ov.style.width = editor.clientWidth + 'px'; ov.style.height = editor.clientHeight + 'px';
    var cs = getComputedStyle(editor), mk = {};
    pages.forEach(function (p) { if (p.line != null) mk[p.line] = p.page; });
    mir.style.cssText = 'position:fixed;left:-99999px;top:0;visibility:hidden;white-space:pre-wrap;overflow-wrap:break-word;box-sizing:border-box;tab-size:4;width:' + editor.clientWidth + 'px;font:' + cs.font + ';padding:' + cs.padding + ';line-height:' + cs.lineHeight;
    mir.innerHTML = editor.value.split('\n').map(function (l, i) { return (mk[i] ? '<b class="pgm" data-p="' + mk[i] + '"></b>' : '') + esc(l); }).join('\n');
    inner.innerHTML = '';
    Array.prototype.forEach.call(mir.querySelectorAll('.pgm'), function (m) {
      var d = document.createElement('div'); d.className = 'pgmark'; d.style.top = (m.offsetTop - 3) + 'px';
      d.innerHTML = '<span>Page ' + m.getAttribute('data-p') + '</span>'; inner.appendChild(d);
    });
    mir.innerHTML = ''; inner.style.height = editor.scrollHeight + 'px'; sync();
  }
  editor.addEventListener('scroll', sync);
  window.addEventListener('resize', function () { clearTimeout(timer); timer = setTimeout(place, 250); });
})();
