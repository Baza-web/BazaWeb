/* See your name: draws the typed name in twelve numbered designs, in the colour chosen on the page.
   The numbers are the workshop's own: never renumber them. */
(function () {
  var DESIGNS = [['Oleo Script', 0], ['Italianno', 22], ['Great Vibes', 18], ['Lobster', 0], ['Pacifico', 0], ['Allura', 22], ['Playball', 10], ['Norican', 6], ['Mr Dafoe', 6], ['Parisienne', 18], ['Cookie', 12], ['Old English', 0]];
  var METAL = {
    silver: ['#f4f6f8', '#aab1b9', '#70777f', '#dfe3e7', '#878e96'],
    yellow: ['#f7e3a4', '#dcae45', '#96670f', '#f3d98c', '#ad7a1c'],
    rose: ['#f6d3c5', '#d99a83', '#9c5a46', '#f1c4b3', '#b06c57'],
    white: ['#ffffff', '#c6cbd0', '#8b9298', '#f1f3f5', '#a3a9af']
  };
  var STOPS = [0, 0.34, 0.5, 0.62, 1];
  var DRAWABLE = /^[\u0020-\u007E\u00A0-\u00FF\u2019]+$/;
  var NS = 'http://www.w3.org/2000/svg', EM = 200, PAD = 160;
  var loading = null, seq = 0;

  function family(n) { return 'BazaName' + n; }
  function loadFonts(urls) {
    if (!loading) loading = Promise.all(urls.map(function (u, i) {
      return new FontFace(family(i + 1), 'url(' + u + ')').load().then(function (f) { document.fonts.add(f); });
    })).catch(function (e) { loading = null; throw e; });
    return loading;
  }
  function metalOf(root) {
    var picked = Array.prototype.map.call(root.querySelectorAll('[data-baza-opt] input:checked'), function (i) { return i.value.toLowerCase(); }).join(' ');
    if (picked.indexOf('rose') > -1) return 'rose';
    if (picked.indexOf('rhodium') > -1 || picked.indexOf('white') > -1) return 'white';
    if (picked.indexOf('gold') > -1) return 'yellow';
    return 'silver';
  }
  /* The real edges of the lettering, and where a chain can hold it. */
  function measure(text, n) {
    var c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true });
    x.font = EM + 'px ' + family(n);
    c.width = Math.min(4000, Math.ceil(x.measureText(text).width) + PAD * 2); c.height = EM * 3;
    x.font = EM + 'px ' + family(n); x.fillText(text, PAD, EM * 1.6);
    if (DESIGNS[n - 1][1]) { x.lineJoin = 'round'; x.lineWidth = DESIGNS[n - 1][1] * EM / 1000; x.strokeText(text, PAD, EM * 1.6); }
    var d = x.getImageData(0, 0, c.width, c.height).data, w = c.width, tops = [], l = w, r = -1, t = c.height, b = -1;
    for (var i = 0; i < w; i++) {
      tops[i] = -1;
      for (var j = 0; j < c.height; j++) if (d[(j * w + i) * 4 + 3] > 120) { if (tops[i] < 0) tops[i] = j; if (j > b) b = j; }
      if (tops[i] > -1) { if (i < l) l = i; r = i; if (tops[i] < t) t = tops[i]; }
    }
    if (r < 0) return null;
    var edge = Math.max(2, (r - l) * 0.03);
    function hold(from, to) { var best = null; for (var i = from; i <= to; i++) if (tops[i] > -1 && (!best || tops[i] < best[1])) best = [i, tops[i]]; return best; }
    return { l: l - PAD, r: r - PAD, t: t - EM * 1.6, b: b - EM * 1.6, a: hold(l, Math.floor(l + edge)), z: hold(Math.ceil(r - edge), r) };
  }
  function el(name, attrs, parent) { var e = document.createElementNS(NS, name); for (var k in attrs) e.setAttribute(k, attrs[k]); if (parent) parent.appendChild(e); return e; }
  function draw(stage, text, n, metal, shape, mark) {
    var m = measure(text, n); if (!m) return false;
    var H = shape === 'chain' ? 660 : 480, cy = shape === 'chain' ? 450 : 240, id = 'baza-np-' + (++seq), thick = DESIGNS[n - 1][1];
    var w = m.r - m.l, h = m.b - m.t, plate = shape.indexOf('plate') === 0, s = Math.min((plate ? 700 : 920) / w, (plate ? 170 : 300) / h);
    var x = 800 - (m.l + w / 2) * s, y = cy - (m.t + h / 2) * s;
    var svg = el('svg', { viewBox: '0 0 1600 ' + H, role: 'img', 'aria-label': text + ', design ' + n });
    var defs = el('defs', {}, svg), g = el('linearGradient', { id: id, x1: 0, y1: 0, x2: 0.25, y2: 1 }, defs);
    METAL[metal].forEach(function (c, i) { el('stop', { offset: STOPS[i], 'stop-color': c }, g); });
    var line = METAL[metal][2], soft = 'filter:drop-shadow(0 10px 10px rgba(0,0,0,.22))';
    var pt = function (p) { return [(p[0] - PAD) * s + x, (p[1] - EM * 1.6) * s + y]; };
    if (plate) {
      var pw = Math.max(620, w * s + 160), ph = Math.max(210, h * s + 90), px = 800 - pw / 2, py = cy - ph / 2;
      if (shape === 'plate-chain') { [[px + 14, -1], [px + pw - 14, 1]].forEach(function (e) { el('path', { d: 'M' + e[0] + ' ' + cy + 'L' + (800 + e[1] * 830) + ' ' + cy, stroke: line, 'stroke-width': 9, 'stroke-dasharray': '0 15', 'stroke-linecap': 'round' }, svg); }); }
      el('rect', { x: px, y: py, width: pw, height: ph, rx: 34, fill: 'url(#' + id + ')', stroke: line, 'stroke-width': 2, style: soft }, svg);
      el('rect', { x: px, y: py, width: pw, height: ph, rx: 34, fill: '#fff', opacity: 0.32 }, svg);
    } else if (shape === 'chain') {
      var a = pt(m.a), z = pt(m.z);
      [['M' + a[0] + ' ' + a[1] + 'C' + (a[0] - 130) + ' ' + (a[1] - 60) + ' 200 180 140 -20', a], ['M' + z[0] + ' ' + z[1] + 'C' + (z[0] + 130) + ' ' + (z[1] - 60) + ' 1400 180 1460 -20', z]].forEach(function (q) {
        el('path', { d: q[0], fill: 'none', stroke: line, 'stroke-width': 9, 'stroke-dasharray': '0 14', 'stroke-linecap': 'round' }, svg);
        el('circle', { cx: q[1][0], cy: q[1][1] - 6, r: 13, fill: 'none', stroke: line, 'stroke-width': 6 }, svg);
      });
    } else if (shape === 'link') {
      [[m.l * s + x, -1], [m.r * s + x, 1]].forEach(function (e) { el('path', { d: 'M' + (e[0] - e[1] * 14) + ' ' + (y - 40) + 'L' + (800 + e[1] * 830) + ' ' + (y - 40), stroke: line, 'stroke-width': 9, 'stroke-dasharray': '0 15', 'stroke-linecap': 'round' }, svg); });
    } else if (shape === 'band') {
      el('rect', { x: -40, y: y - 14, width: 1680, height: 40, rx: 20, fill: 'url(#' + id + ')', stroke: line, 'stroke-width': 1.5 }, svg);
    }
    if (n === 12 && !plate) el('rect', { x: m.l * s + x, y: y - 7 * s, width: w * s, height: 9 * s, fill: METAL[metal][1] }, svg);
    var t = { x: x, y: y, 'font-family': family(n), 'font-size': EM * s, fill: plate ? '#2f2f2f' : 'url(#' + id + ')', 'aria-hidden': 'true' };
    if (thick) { t.stroke = t.fill; t['stroke-width'] = thick * EM * s / 1000; t['stroke-linejoin'] = 'round'; }
    if (plate) { var hi = {}; for (var k in t) hi[k] = t[k]; hi.y = y + 3; hi.fill = '#fff'; hi.opacity = 0.75; if (thick) hi.stroke = '#fff'; el('text', hi, svg).textContent = text; } else t.style = soft;
    el('text', t, svg).textContent = text;
    var p = el('pattern', { id: id + 'm', width: 400, height: 150, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(-16 800 240)' }, defs), f = { 'font-size': 36, 'font-weight': 600, 'letter-spacing': 2, fill: '#fff', stroke: '#444', 'stroke-width': 1, 'paint-order': 'stroke' };
    [[20, 50], [-180, 125], [220, 125]].forEach(function (q) { f.x = q[0]; f.y = q[1]; el('text', f, p).textContent = mark; });
    el('rect', { x: 0, y: 0, width: 1600, height: H, fill: 'url(#' + id + 'm)', opacity: 0.5, 'aria-hidden': 'true' }, svg);
    stage.textContent = ''; stage.appendChild(svg);
    return true;
  }
  function setup() {
    document.querySelectorAll('[data-baza-np]').forEach(function (box) {
      if (box.dataset.bazaReady) return;
      var root = box.closest('[data-baza-product]'), pers = box.closest('[data-baza-pers]'), typed = pers && pers.querySelector('[data-baza-eng]');
      if (!root || !typed || !window.FontFace) return;
      box.dataset.bazaReady = '1';
      var q = function (n) { return box.querySelector('[data-baza-np-' + n + ']'); };
      var urls = JSON.parse(q('fonts').textContent), stage = q('stage'), holder = q('holder'), order = q('order'), cap = q('cap'), none = q('none'), pick = q('pick'), grid = q('grid'), tease = q('tease'), calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      var shape = box.getAttribute('data-shape'), mark = box.getAttribute('data-mark') || 'Baza Boutique', chosen = 0, words = [], started = 0;
      DESIGNS.forEach(function (d, i) {
        var tile = document.createElement('label'); tile.className = 'baza-np__tile';
        var r = document.createElement('input'); r.type = 'radio'; r.name = q('photo').name; r.value = i + 1; r.setAttribute('aria-label', box.getAttribute('data-word') + ' ' + (i + 1) + ', ' + d[0]);
        var face = document.createElement('span'); face.className = 'baza-np__face';
        var num = document.createElement('span'); num.className = 'baza-np__num'; num.textContent = i + 1;
        var word = document.createElement('span'); word.className = 'baza-np__word'; word.style.fontFamily = family(i + 1);
        var wm = document.createElement('span'); wm.className = 'baza-np__mark'; wm.setAttribute('aria-hidden', 'true'); wm.textContent = mark;
        face.appendChild(num); face.appendChild(word); face.appendChild(wm); tile.appendChild(r); tile.appendChild(face); grid.appendChild(tile); words.push(word);
      });
      function text() { return typed.value.replace(/\s+/g, ' ').trim(); }
      function big() {
        var ok = chosen > 0 && text() && DRAWABLE.test(text()) && draw(stage, text(), chosen, metalOf(root), shape, mark);
        holder.hidden = !ok;
        if (ok) { cap.textContent = cap.getAttribute('data-text').replace('[n]', chosen); order.name = order.getAttribute('data-name'); order.value = chosen + ' (' + DESIGNS[chosen - 1][0] + ')'; }
        else { order.removeAttribute('name'); order.value = ''; }
      }
      function refresh() {
        var t = text(), can = DRAWABLE.test(t), mine = ++started;
        tease.hidden = !!t; none.hidden = !t || can; pick.hidden = !can;
        if (!t || !can) { big(); return; }
        loadFonts(urls).then(function () {
          if (mine !== started) return;
          var strip = getComputedStyle(grid).gridAutoFlow.indexOf('column') > -1, wide = strip ? 210 : grid.querySelector('.baza-np__tile:not(.baza-np__tile--photo)').clientWidth - 26;
          words.forEach(function (w, i) { w.textContent = t; w.style.fontSize = '30px'; var real = w.getBoundingClientRect().width; w.style.fontSize = Math.max(9, Math.min(30, Math.floor(30 * wide / Math.max(1, real)))) + 'px'; });
          big();
        }).catch(function () { pick.hidden = true; });
      }
      typed.addEventListener('input', refresh);
      typed.addEventListener('focus', function () { loadFonts(urls).catch(function () {}); }, { once: true });
      grid.addEventListener('change', function (e) {
        chosen = Number(e.target.value) || 0; big();
        if (!chosen) return;
        e.target.parentNode.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: calm ? 'auto' : 'smooth' });
        setTimeout(function () { var b = holder.getBoundingClientRect(); if (b.bottom > window.innerHeight - 24) window.scrollBy({ top: Math.min(b.bottom - window.innerHeight + 24, pers.getBoundingClientRect().bottom - b.bottom + 400), behavior: calm ? 'auto' : 'smooth' }); }, calm ? 0 : 60);
      });
      root.addEventListener('change', function (e) { if (e.target.closest('[data-baza-opt]')) big(); });
      typed.setAttribute('enterkeyhint', 'done'); typed.setAttribute('autocorrect', 'off'); typed.spellcheck = false;
      typed.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.isComposing) typed.blur(); });
      refresh();
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', setup); else setup();
  document.addEventListener('shopify:section:load', setup);
})();
