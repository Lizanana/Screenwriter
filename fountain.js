/*
 * Fountain parser for Screenwriter.
 * Works in the browser (window.Fountain) and in Node (module.exports).
 * Spec: https://fountain.io/syntax
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Fountain = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var TITLE_KEYS = /^\s*(title|credit|author|authors|source|notes|draft date|date|contact|copyright)\s*:(.*)$/i;
  var SCENE_RE = /^(INT|EXT|EST|INT\.?\/EXT|EXT\.?\/INT|I\/E)(\.|\s)/i;
  var SCENE_NUM_RE = /\s#([\w.\-]+)#\s*$/;

  function isUpper(s) {
    return s === s.toUpperCase() && /[A-Z0-9]/.test(s) && !/[a-z]/.test(s);
  }

  function blank(s) { return s.trim() === ''; }

  /** Strip /* boundary comments *\/ but keep line numbering intact. */
  function stripBoundary(text) {
    return text.replace(/\/\*[\s\S]*?\*\//g, function (m) { return m.replace(/[^\n]/g, ''); });
  }

  /** Remove [[notes]] spanning lines, keeping line numbering. Returns text with notes marked for inline use. */
  function escapeHtml(s) {
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  /** Inline formatting: bold/italic/underline, notes, escapes. Returns safe HTML. */
  function inline(text, opts) {
    opts = opts || {};
    var s = escapeHtml(text);
    var esc = [];
    s = s.replace(/\\([*_\\\[\]])/g, function (_, c) { esc.push(c); return '\u0001' + (esc.length - 1) + '\u0002'; });
    s = s.replace(/\[\[([\s\S]*?)\]\]/g, function (_, n) {
      return opts.showNotes ? '<span class="note">[' + n + ']</span>' : '';
    });
    s = s.replace(/\*\*\*([^\s*][^*]*?)\*\*\*/g, '<strong><em>$1</em></strong>');
    s = s.replace(/\*\*([^\s*][^*]*?)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/\*([^\s*][^*]*?)\*/g, '<em>$1</em>');
    s = s.replace(/(^|[^\w])_([^\s_][^_]*?)_(?=$|[^\w])/g, '$1<u>$2</u>');
    s = s.replace(/\u0001(\d+)\u0002/g, function (_, i) { return escapeHtml(esc[+i]); });
    return s;
  }

  function stripInline(text) {
    return text.replace(/\[\[[\s\S]*?\]\]/g, '').replace(/\*+|(?:^|\s)_|_(?=\s|$)/g, '').trim();
  }

  function parseTitlePage(lines) {
    var i = 0, entries = [], cur = null;
    if (!lines.length || !TITLE_KEYS.test(lines[0])) return { entries: entries, next: 0 };
    for (; i < lines.length; i++) {
      var l = lines[i];
      if (blank(l)) break;
      var m = l.match(TITLE_KEYS);
      if (m) {
        cur = { key: m[1].toLowerCase(), value: m[2].trim() };
        entries.push(cur);
      } else if (cur && /^(\s{2,}|\t)/.test(l)) {
        cur.value += (cur.value ? '\n' : '') + l.trim();
      } else {
        break;
      }
    }
    return { entries: entries, next: i };
  }

  /**
   * Parse a Fountain string.
   * Returns { title: {key: value}, titleEntries, elements, scenes, characters, locations, stats }
   * Each element: { type, text, line (0-based index into the original text), ...extras }
   */
  function parse(source) {
    var text = stripBoundary(String(source || '').replace(/\r\n?/g, '\n'));
    var all = text.split('\n');
    var tp = parseTitlePage(all);
    var title = {};
    tp.entries.forEach(function (e) { title[e.key] = e.value; });

    var elements = [], scenes = [], inDialogue = false, sceneCount = 0;
    var chars = {}, locs = {};

    for (var i = tp.next; i < all.length; i++) {
      var raw = all[i];
      var t = raw.trim();

      if (t === '') {
        // Two-space line inside dialogue keeps the speech going
        if (inDialogue && raw.length >= 2 && /^\s+$/.test(raw)) {
          elements.push({ type: 'dialogue', text: '', line: i, blankGap: true });
        } else {
          inDialogue = false;
        }
        continue;
      }

      var prevBlank = i === 0 || blank(all[i - 1]);
      var nextBlank = i === all.length - 1 || blank(all[i + 1]);
      var last = elements[elements.length - 1];

      if (inDialogue) {
        if (/^\(.*\)$/.test(t)) elements.push({ type: 'parenthetical', text: t, line: i });
        else if (t.charAt(0) === '~') elements.push({ type: 'lyric', text: t.slice(1).trim(), line: i });
        else {
          elements.push({ type: 'dialogue', text: t, line: i });
          if (last && last.character) { /* keep */ }
          var cue = lastCue(elements);
          if (cue) { chars[cue.name].words += wordCount(t); chars[cue.name].lines++; }
        }
        continue;
      }

      var m;
      if (t.charAt(0) === '!') {
        elements.push({ type: 'action', text: raw.replace(/^\s*!/, ''), line: i });
      } else if (/^={3,}\s*$/.test(t)) {
        elements.push({ type: 'pagebreak', text: '', line: i });
      } else if ((m = t.match(/^(#+)\s*(.*)$/))) {
        elements.push({ type: 'section', depth: m[1].length, text: m[2], line: i });
        scenes.push({ kind: 'section', depth: m[1].length, text: m[2], line: i });
      } else if (/^=(?!=)/.test(t)) {
        elements.push({ type: 'synopsis', text: t.replace(/^=\s*/, ''), line: i });
      } else if (/^>.*<$/.test(t)) {
        elements.push({ type: 'centered', text: t.replace(/^>\s*/, '').replace(/\s*<$/, ''), line: i });
      } else if (t.charAt(0) === '>') {
        elements.push({ type: 'transition', text: t.slice(1).trim(), line: i });
      } else if ((t.charAt(0) === '.' && t.charAt(1) !== '.') || (prevBlank && SCENE_RE.test(t))) {
        var h = t.charAt(0) === '.' ? t.slice(1).trim() : t;
        var num = null, nm = h.match(SCENE_NUM_RE);
        if (nm) { num = nm[1]; h = h.replace(SCENE_NUM_RE, ''); }
        sceneCount++;
        var el = { type: 'scene', text: h, line: i, number: num || String(sceneCount) };
        elements.push(el);
        scenes.push({ kind: 'scene', text: h, line: i, number: el.number });
        var loc = h.replace(SCENE_RE, '').replace(/\s+-\s+.*$/, '').trim();
        if (loc) locs[loc.toUpperCase()] = (locs[loc.toUpperCase()] || 0) + 1;
      } else if (prevBlank && nextBlank && isUpper(t) &&
        (/TO:$/.test(t) || /^(FADE OUT|FADE TO BLACK|CUT TO BLACK)\.?$/.test(t))) {
        elements.push({ type: 'transition', text: t, line: i });
      } else if (prevBlank && !nextBlank && (t.charAt(0) === '@' || isCue(t))) {
        var name = t.charAt(0) === '@' ? t.slice(1) : t;
        var dual = /\^\s*$/.test(name);
        name = name.replace(/\^\s*$/, '').trim();
        var base = name.replace(/\s*\(.*\)\s*$/, '').trim().toUpperCase();
        elements.push({ type: 'character', text: name, name: base, line: i, dual: dual });
        chars[base] = chars[base] || { name: base, lines: 0, words: 0, first: i };
        inDialogue = true;
      } else {
        elements.push({ type: 'action', text: raw.replace(/\t/g, '    ').replace(/\s+$/, ''), line: i });
      }
    }

    return {
      title: title,
      titleEntries: tp.entries,
      elements: elements,
      scenes: scenes,
      characters: Object.keys(chars).map(function (k) { return chars[k]; })
        .sort(function (a, b) { return b.lines - a.lines; }),
      locations: Object.keys(locs).sort(),
      stats: stats(elements, text)
    };
  }

  function lastCue(elements) {
    for (var i = elements.length - 1; i >= 0; i--) {
      if (elements[i].type === 'character') return elements[i];
    }
    return null;
  }

  function isCue(t) {
    if (/^[!@.>~=#]/.test(t)) return false;
    var base = t.replace(/\^\s*$/, '').replace(/\s*\(.*\)\s*$/, '').trim();
    return base.length > 0 && isUpper(base) && !SCENE_RE.test(t);
  }

  function wordCount(s) {
    var w = stripInline(s).match(/\S+/g);
    return w ? w.length : 0;
  }

  function wrapLines(s, width) {
    if (!s) return 1;
    var n = 0;
    s.split('\n').forEach(function (para) {
      var len = 0, lines = 1;
      para.split(/\s+/).forEach(function (w) {
        if (len && len + 1 + w.length > width) { lines++; len = w.length; }
        else len += (len ? 1 : 0) + w.length;
      });
      n += lines;
    });
    return n;
  }

  /** Rough page estimate (Courier 12pt, ~55 lines per page) plus word counts. */
  function stats(elements, text) {
    var lines = 0, words = 0, prev = null;
    elements.forEach(function (e) {
      var plain = stripInline(e.text);
      words += wordCount(e.text);
      switch (e.type) {
        case 'scene': lines += 2 + wrapLines(plain, 60); break;
        case 'action': lines += 1 + wrapLines(plain, 60); break;
        case 'character': lines += 1 + 1; break;
        case 'parenthetical': lines += wrapLines(plain, 25); break;
        case 'dialogue': lines += wrapLines(plain, 35) + (e.blankGap ? 1 : 0); break;
        case 'lyric': lines += wrapLines(plain, 35); break;
        case 'transition': lines += 2; break;
        case 'centered': lines += 1 + wrapLines(plain, 60); break;
        case 'pagebreak': lines = Math.ceil(lines / 55) * 55; break;
      }
      prev = e;
    });
    var pages = Math.max(lines ? 1 : 0, Math.round((lines / 55) * 10) / 10);
    return { words: words, lines: lines, pages: pages };
  }

  /** Render parsed elements to HTML for the preview/print view. */
  function render(parsed, opts) {
    opts = opts || {};
    var out = [];
    var t = parsed.title;
    if (opts.titlePage !== false && parsed.titleEntries.length) {
      var pick = function (k) { return t[k] ? inline(t[k], opts).replace(/\n/g, '<br>') : ''; };
      out.push('<section class="title-page">' +
        '<div class="tp-center"><h1 class="tp-title">' + (pick('title') || '') + '</h1>' +
        (t.credit ? '<p class="tp-credit">' + pick('credit') + '</p>' : '') +
        (t.author || t.authors ? '<p class="tp-author">' + (t.author ? pick('author') : pick('authors')) + '</p>' : '') +
        (t.source ? '<p class="tp-source">' + pick('source') + '</p>' : '') + '</div>' +
        '<div class="tp-bottom"><div class="tp-left">' + (t.contact ? '<p>' + pick('contact') + '</p>' : '') +
        (t.copyright ? '<p>' + pick('copyright') + '</p>' : '') + '</div>' +
        '<div class="tp-right">' + (t['draft date'] ? '<p>' + pick('draft date') + '</p>' : '') +
        (t.date ? '<p>' + pick('date') + '</p>' : '') + (t.notes ? '<p>' + pick('notes') + '</p>' : '') +
        '</div></div></section>');
    }
    out.push('<section class="script">');
    var els = parsed.elements, i = 0, lastSpk = null;
    while (i < els.length) {
      var e = els[i], d = ' data-line="' + e.line + '"';
      switch (e.type) {
        case 'scene':
          lastSpk = null;
          out.push('<h2 class="scene"' + d + '>' +
            (opts.sceneNumbers !== false ? '<span class="sn l">' + escapeHtml(e.number) + '</span>' : '') +
            inline(e.text, opts) +
            (opts.sceneNumbers !== false ? '<span class="sn r">' + escapeHtml(e.number) + '</span>' : '') + '</h2>');
          i++; break;
        case 'action': out.push('<p class="action"' + d + '>' + inline(e.text, opts) + '</p>'); i++; break;
        case 'centered': out.push('<p class="centered"' + d + '>' + inline(e.text, opts) + '</p>'); i++; break;
        case 'transition': out.push('<p class="transition"' + d + '>' + inline(e.text, opts) + '</p>'); i++; break;
        case 'pagebreak': out.push('<div class="page-break"></div>'); i++; break;
        case 'section':
          if (opts.outline) out.push('<h3 class="section d' + e.depth + '"' + d + '>' + inline(e.text, opts) + '</h3>');
          i++; break;
        case 'synopsis':
          if (opts.outline) out.push('<p class="synopsis"' + d + '>' + inline(e.text, opts) + '</p>');
          i++; break;
        case 'character':
          var cue = inline(e.text, opts);
          if (opts.contd !== false && !e.dual && e.name === lastSpk && !/CONT.?D/i.test(e.text)) cue += " (CONT'D)";
          lastSpk = e.name;
          var block = ['<div class="dialogue-block"><p class="character"' + d + '>' + cue + '</p>'];
          i++;
          while (i < els.length && /^(dialogue|parenthetical|lyric)$/.test(els[i].type)) {
            var x = els[i], dd = ' data-line="' + x.line + '"';
            block.push('<p class="' + x.type + '"' + dd + '>' + (x.text ? inline(x.text, opts) : '&nbsp;') + '</p>');
            i++;
          }
          block.push('</div>');
          var bh = block.join('');
          if (e.dual && out.length && out[out.length - 1].indexOf('<div class="dialogue-block"') === 0) {
            out.push('<div class="dual-row">' + out.pop() + bh + '</div>');
          } else out.push(bh);
          break;
        default: i++;
      }
    }
    out.push('</section>');
    return out.join('');
  }

  return { parse: parse, render: render, inline: inline, stripInline: stripInline, escapeHtml: escapeHtml, SCENE_RE: SCENE_RE };
});
