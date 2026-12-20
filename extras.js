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
