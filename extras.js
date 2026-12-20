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

  /* ---------- real page breaks in the preview ---------- */
  var obs, timer;
  function layout() {
    var sc = preview.querySelector('.script');
    var info = $('#stPages');
    if (!sc || !sc.offsetHeight) return;
    obs.disconnect();
    Array.prototype.forEach.call(sc.querySelectorAll('.pgbreak'), function (n) { n.remove(); });
    var kids = Array.prototype.slice.call(sc.children).filter(function (k) { return !k.classList.contains('pgbreak'); });
    var start = kids.length ? kids[0].offsetTop : 96, page = 1;
    kids.forEach(function (k, i) {
      var top = k.offsetTop, bottom = top + k.offsetHeight;
      var need = bottom;
      var nx = kids[i + 1];
      if (k.classList.contains('scene') && nx) need = nx.offsetTop + nx.offsetHeight;
      var forced = k.classList.contains('page-break');
      if ((need > start + PAGE && top > start + 1) || forced) {
        var h = start + PAGE - top + GAP;
        if (h < GAP - 4) h = GAP;
        var sp = document.createElement('div');
        sp.className = 'pgbreak'; sp.style.height = h + 'px';
        sp.innerHTML = '<b>' + (page + 1) + '.</b>';
        sc.insertBefore(sp, k);
        page++; start = k.offsetTop;
      }
    });
    if (info) info.textContent = page + (page === 1 ? ' page' : ' pages');
    obs.observe(preview, { childList: true });
  }
  obs = new MutationObserver(function () { clearTimeout(timer); timer = setTimeout(layout, 120); });
  obs.observe(preview, { childList: true });
  window.addEventListener('resize', function () { clearTimeout(timer); timer = setTimeout(layout, 200); });
  $('#btnPreview').addEventListener('click', function () { setTimeout(layout, 80); });
  setTimeout(layout, 400);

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
  topbar.appendChild(mk('swScenes', 'Scenes', 'Show scene list', function () { app.classList.toggle('nav-open'); }));
  topbar.appendChild(mk('swPrev', 'Preview', 'Switch between editor and preview', click('#btnPreview')));
  topbar.appendChild(mk('swUndo', '↶', 'Undo', edit('undo')));
  ['swUndo'].forEach(function (id) { $('#' + id).addEventListener('mousedown', function (e) { e.preventDefault(); }); });
})();
