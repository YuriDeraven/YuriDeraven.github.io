/* ==========================================================================
   Yuri Olorunfemi — portfolio
   No dependencies. Sections: theme · nav · reveal · clock · showcase/video ·
   lightbox · systems lab (demos + source) · misc
   ========================================================================== */
(function () {
  'use strict';

  var $ = function (s, c) { return (c || document).querySelector(s); };
  var $$ = function (s, c) { return Array.prototype.slice.call((c || document).querySelectorAll(s)); };
  var root = document.documentElement;
  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var lightQuery = window.matchMedia('(prefers-color-scheme: light)');

  /* ---------- Theme ---------- */
  var themeBtn = $('#theme-toggle');
  function effectiveTheme() {
    return root.getAttribute('data-theme') || (lightQuery.matches ? 'light' : 'dark');
  }
  function paintTheme() {
    var t = effectiveTheme();
    if (themeBtn) themeBtn.setAttribute('aria-label', t === 'dark' ? 'Switch to light theme' : 'Switch to dark theme');
    var meta = $('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', t === 'dark' ? '#07080c' : '#f6f5f1');
  }
  if (themeBtn) {
    themeBtn.addEventListener('click', function () {
      var next = effectiveTheme() === 'dark' ? 'light' : 'dark';
      root.setAttribute('data-theme', next);
      try { localStorage.setItem('theme', next); } catch (e) {}
      paintTheme();
    });
  }
  paintTheme();

  /* ---------- Nav: stuck state, progress, active link, mobile menu ---------- */
  var nav = $('#nav');
  var bar = $('#progress');
  var ticking = false;
  function onScroll() {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(function () {
      var y = window.scrollY || 0;
      var max = document.documentElement.scrollHeight - window.innerHeight;
      if (nav) nav.classList.toggle('is-stuck', y > 8);
      if (bar) bar.style.transform = 'scaleX(' + (max > 0 ? Math.min(1, y / max) : 0) + ')';
      ticking = false;
    });
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  var links = $$('.nav-links a');
  if ('IntersectionObserver' in window) {
    var secObs = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (!e.isIntersecting) return;
        links.forEach(function (a) { a.classList.toggle('is-active', a.getAttribute('href') === '#' + e.target.id); });
      });
    }, { rootMargin: '-45% 0px -50% 0px' });
    $$('main section[id]').forEach(function (s) { secObs.observe(s); });
  }

  var burger = $('#burger');
  function setMenu(open) {
    if (!nav || !burger) return;
    nav.classList.toggle('nav-open', open);
    burger.setAttribute('aria-expanded', String(open));
    burger.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    if (open) nav.classList.add('is-stuck');
    else onScroll();
  }
  if (burger) {
    burger.addEventListener('click', function () { setMenu(!nav.classList.contains('nav-open')); });
    links.forEach(function (a) { a.addEventListener('click', function () { setMenu(false); }); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') setMenu(false); });
  }

  /* ---------- Scroll reveal ---------- */
  var revealEls = $$('[data-reveal]');
  if ('IntersectionObserver' in window && !reduceMotion) {
    var rObs = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) { e.target.classList.add('in'); rObs.unobserve(e.target); }
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -5% 0px' });
    revealEls.forEach(function (el) { rObs.observe(el); });
  } else {
    revealEls.forEach(function (el) { el.classList.add('in'); });
  }

  /* ---------- Count-up stats ---------- */
  var counts = $$('.count');
  if ('IntersectionObserver' in window && !reduceMotion && counts.length) {
    var cObs = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (!e.isIntersecting) return;
        cObs.unobserve(e.target);
        var el = e.target, to = parseInt(el.getAttribute('data-to'), 10), t0 = performance.now(), dur = 1200;
        (function step(now) {
          var p = Math.min(1, (now - t0) / dur);
          el.textContent = Math.round(to * (1 - Math.pow(1 - p, 3)));
          if (p < 1) requestAnimationFrame(step);
        })(t0);
      });
    }, { threshold: 0.6 });
    counts.forEach(function (c) { c.textContent = '0'; cObs.observe(c); });
  }

  /* ---------- Spotlight cards ---------- */
  $$('.spot').forEach(function (el) {
    el.addEventListener('pointermove', function (e) {
      var r = el.getBoundingClientRect();
      el.style.setProperty('--mx', (e.clientX - r.left) + 'px');
      el.style.setProperty('--my', (e.clientY - r.top) + 'px');
    });
  });

  /* ---------- Lagos clock ---------- */
  var clockFmt;
  try { clockFmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Lagos', hour: '2-digit', minute: '2-digit', hour12: false }); } catch (e) {}
  function tickClock() {
    if (!clockFmt) return;
    var t = clockFmt.format(new Date());
    var a = $('#hero-clock'), b = $('#hero-clock-2'), c = $('#foot-clock');
    if (a) a.textContent = 'Abuja · ' + t + ' WAT';
    if (b) b.textContent = t + ' WAT';
    if (c) c.textContent = 'Abuja, NG · ' + t + ' WAT';
  }
  tickClock();
  setInterval(tickClock, 20000);

  /* ---------- Generic accessible tabs ---------- */
  function makeTabs(list, onSelect) {
    var tabs = $$('[role="tab"]', list);
    function select(i, focus) {
      tabs.forEach(function (t, j) {
        var on = i === j;
        t.setAttribute('aria-selected', String(on));
        t.tabIndex = on ? 0 : -1;
        var p = document.getElementById(t.getAttribute('aria-controls'));
        if (p) p.hidden = !on;
      });
      if (focus) tabs[i].focus();
      if (onSelect) onSelect(i);
    }
    tabs.forEach(function (t, i) {
      t.addEventListener('click', function () { select(i); });
      t.addEventListener('keydown', function (e) {
        var n = tabs.length, k = e.key, j = null;
        if (k === 'ArrowRight' || k === 'ArrowDown') j = (i + 1) % n;
        else if (k === 'ArrowLeft' || k === 'ArrowUp') j = (i - 1 + n) % n;
        else if (k === 'Home') j = 0;
        else if (k === 'End') j = n - 1;
        if (j !== null) { e.preventDefault(); select(j, true); }
      });
    });
    return select;
  }

  /* ---------- Plugin showcase + video engine ---------- */
  var stages = $$('.stage').filter(function (s) { return s.querySelector('video.clip'); });
  var inView = new WeakMap();
  var userPaused = new WeakMap();

  function clipsOf(stage) { return $$('video.clip', stage); }
  function activeClip(stage) { return $('video.clip.is-on', stage) || clipsOf(stage)[0]; }
  function panelActive(stage) { var p = stage.closest('.plug'); return p && !p.hidden; }
  function ensureSrc(v) {
    if (!v.getAttribute('src') && v.getAttribute('data-src')) { v.src = v.getAttribute('data-src'); v.load(); }
  }
  function syncStage(stage) {
    var act = activeClip(stage);
    var play = inView.get(stage) && !userPaused.get(stage) && panelActive(stage) && !document.hidden && !lightboxOpen;
    clipsOf(stage).forEach(function (v) {
      if (v === act && play) {
        ensureSrc(v);
        var pr = v.play();
        if (pr && pr.catch) pr.catch(function () {});
      } else { v.pause(); }
    });
    var btn = $('[data-playpause]', stage);
    if (btn) {
      var paused = !!userPaused.get(stage);
      btn.classList.toggle('is-paused', paused);
      btn.setAttribute('aria-label', paused ? 'Play preview' : 'Pause preview');
    }
  }
  function syncAll() { stages.forEach(syncStage); }

  stages.forEach(function (stage) {
    var clips = clipsOf(stage);
    if (!$('video.clip.is-on', stage) && clips.length) clips[0].classList.add('is-on');
    userPaused.set(stage, reduceMotion); // reduced motion: start paused, user can opt in
    var pp = $('[data-playpause]', stage);
    if (pp) pp.addEventListener('click', function () { userPaused.set(stage, !userPaused.get(stage)); syncStage(stage); });
    var ex = $('[data-expand]', stage);
    if (ex) ex.addEventListener('click', function () {
      var v = activeClip(stage);
      openLightbox(v.getAttribute('data-src'), v.getAttribute('poster'), v.getAttribute('aria-label'));
    });
    $$('[data-clip]', stage).forEach(function (b) {
      b.addEventListener('click', function () {
        var i = parseInt(b.getAttribute('data-clip'), 10);
        $$('[data-clip]', stage).forEach(function (x) { x.classList.toggle('is-on', x === b); });
        clips.forEach(function (v, j) { v.classList.toggle('is-on', j === i); });
        var poster = clips[i].getAttribute('poster');
        if (poster) stage.style.setProperty('--poster', 'url(' + poster.replace(/^assets\//, '../') + ')');
        syncStage(stage);
      });
    });
  });

  if ('IntersectionObserver' in window) {
    var vObs = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) { inView.set(e.target, e.isIntersecting); syncStage(e.target); });
    }, { threshold: 0.35 });
    stages.forEach(function (s) { vObs.observe(s); });
  } else {
    stages.forEach(function (s) { inView.set(s, true); });
  }
  document.addEventListener('visibilitychange', syncAll);

  var showcase = $('#showcase');
  if (showcase) makeTabs($('.tabs', showcase), function () { syncAll(); });

  /* ---------- Lightbox ---------- */
  var lb = $('#lightbox'), lbVideo = $('#lb-video'), lightboxOpen = false;
  function openLightbox(src, poster, label) {
    if (!lb || !src) return;
    lightboxOpen = true;
    syncAll();
    lbVideo.setAttribute('aria-label', label || 'Video preview');
    if (poster) lbVideo.poster = poster;
    lbVideo.src = src;
    if (lb.showModal) lb.showModal(); else lb.setAttribute('open', '');
    var pr = lbVideo.play();
    if (pr && pr.catch) pr.catch(function () {});
  }
  function closeLightbox() {
    lightboxOpen = false;
    lbVideo.pause();
    lbVideo.removeAttribute('src');
    lbVideo.load();
    syncAll();
  }
  if (lb) {
    $('#lb-close').addEventListener('click', function () { lb.close ? lb.close() : lb.removeAttribute('open'); closeLightbox(); });
    lb.addEventListener('close', closeLightbox);
    lb.addEventListener('click', function (e) { if (e.target === lb) lb.close(); });
  }

  /* ==========================================================================
     Systems lab
     ========================================================================== */
  var lab = $('.lab');
  $$('.lab').forEach(function (l) { makeTabs($('.lab-tabs', l)); });

  /* --- tiny syntax highlighter --- */
  function highlight(src, lang) {
    var comment = { php: '\\/\\*[\\s\\S]*?\\*\\/|\\/\\/[^\\n]*', js: '\\/\\*[\\s\\S]*?\\*\\/|\\/\\/[^\\n]*', py: '#[^\\n]*', sql: '--[^\\n]*' }[lang];
    var kw = {
      php: 'function|return|if|elseif|else|foreach|as|array|int|float|bool|round|max',
      js: 'const|let|var|class|constructor|return|if|else|for|of|new|function|this|true|false|use|async|await|continue',
      py: 'import|def|return|bool|for|in|if|elif|else|not|and|or|from|None|True|False|round',
      sql: 'SELECT|FROM|WHERE|ORDER BY|GROUP BY|LIMIT|DESC|ASC|COUNT|SUM'
    }[lang];
    var re = new RegExp('(' + comment + ')|("(?:\\\\.|[^"\\\\\\n])*"|\'(?:\\\\.|[^\'\\\\\\n])*\')|\\b(\\d+(?:\\.\\d+)?)\\b|\\b(' + kw + ')\\b', lang === 'sql' ? 'gi' : 'g');
    var esc = function (s) { return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); };
    var out = '', last = 0, m;
    while ((m = re.exec(src))) {
      out += esc(src.slice(last, m.index));
      var cls = m[1] ? 'c' : m[2] ? 's' : m[3] ? 'n' : 'k';
      out += '<span class="tk-' + cls + '">' + esc(m[0]) + '</span>';
      last = m.index + m[0].length;
      if (m[0].length === 0) re.lastIndex++;
    }
    return out + esc(src.slice(last));
  }
  $$('code[data-src]').forEach(function (code) {
    var src = document.getElementById(code.getAttribute('data-src'));
    if (!src) return;
    var raw = src.textContent.replace(/^\n/, '');
    code.setAttribute('data-raw', raw);
    code.innerHTML = highlight(raw, code.getAttribute('data-lang'));
  });
  $$('[data-copy]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var code = $('code[data-raw]', btn.closest('.src'));
      if (!code) return;
      var text = code.getAttribute('data-raw');
      var done = function () { btn.textContent = 'Copied'; setTimeout(function () { btn.textContent = 'Copy'; }, 1600); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, done);
      else done();
    });
  });

  /* --- 1. Smart greeting (Africa/Lagos) --- */
  (function () {
    var nameEl = $('#g-name'); if (!nameEl) return;
    var fmt;
    try { fmt = new Intl.DateTimeFormat('en-US', { timeZone: 'Africa/Lagos', weekday: 'long', hour: 'numeric', minute: '2-digit', hour12: false }); } catch (e) { return; }
    function run() {
      var p = {};
      fmt.formatToParts(new Date()).forEach(function (x) { p[x.type] = x.value; });
      var hour = (parseInt(p.hour, 10) || 0) % 24;
      var greeting = hour < 12 ? 'Good Morning' : hour < 17 ? 'Good Afternoon' : 'Good Evening';
      var weekend = p.weekday === 'Saturday' || p.weekday === 'Sunday';
      var open = !weekend && hour >= 9 && hour < 17;
      var name = (nameEl.value || 'Visitor').trim() || 'Visitor';
      $('#g-msg').textContent = greeting + ', ' + name + '!';
      $('#g-status').textContent = open ? 'Open for new projects' : 'Away – Back soon!';
      $('#g-dot').className = open ? 'on' : 'off';
      $('#g-time').textContent = p.weekday + ' · ' + String(hour).padStart(2, '0') + ':' + p.minute + ' WAT';
    }
    nameEl.addEventListener('input', run);
    run();
    setInterval(run, 30000);
  })();

  /* --- 2. Quote engine --- */
  (function () {
    var typeEl = $('#q-type'); if (!typeEl) return;
    var rates = {
      landing: { min: 150000, max: 250000, days: [5, 7] },
      wordpress: { min: 300000, max: 500000, days: [10, 14] },
      webapp: { min: 600000, max: 1000000, days: [20, 30] },
      ecommerce: { min: 500000, max: 800000, days: [15, 21] },
      api: { min: 400000, max: 650000, days: [12, 18] }
    };
    var cx = $('#q-complex'), rush = $('#q-rush');
    var naira = function (n) { return '₦' + n.toLocaleString('en-US'); };
    function run() {
      var base = rates[typeEl.value], c = +cx.value, r = rush.checked;
      var f = 0.8 + c * 0.1, rf = r ? 1.25 : 1, rd = r ? 0.7 : 1;
      $('#q-cval').textContent = c;
      $('#q-price').textContent = naira(Math.round(base.min * f * rf)) + ' – ' + naira(Math.round(base.max * f * rf));
      var d = base.days.map(function (x) { return Math.round(x * rd); });
      $('#q-days').textContent = d[0] + '–' + d[1] + ' business days';
    }
    [typeEl, cx, rush].forEach(function (el) { el.addEventListener('input', run); el.addEventListener('change', run); });
    run();
  })();

  /* --- 3. Validator --- */
  (function () {
    var em = $('#v-email'); if (!em) return;
    var ph = $('#v-phone');
    var EMAIL = /^[\w.+-]+@[\w-]+\.[a-zA-Z]{2,}$/;
    var PHONE = /^(\+234|0)[789][01]\d{8}$/;
    function wire(input, msg, test, okTxt, badTxt) {
      input.addEventListener('input', function () {
        var v = input.value;
        if (!v) { msg.textContent = 'Start typing…'; msg.className = 'vmsg'; return; }
        var ok = test(v);
        msg.textContent = ok ? '✓ ' + okTxt : '✗ ' + badTxt;
        msg.className = 'vmsg ' + (ok ? 'ok' : 'bad');
      });
    }
    wire(em, $('#v-email-msg'), function (v) { return EMAIL.test(v); }, 'Valid email address', 'Not a valid email yet');
    wire(ph, $('#v-phone-msg'), function (v) { return PHONE.test(v.replace(/ /g, '')); }, 'Valid Nigerian mobile number', 'Use +234… or 0… with a 7/8/9 prefix');
  })();

  /* --- 4. SQL playground (mock data, computed in JS) --- */
  (function () {
    var out = $('#s-out'); if (!out) return;
    var rows = [
      { id: 1, client: 'Northwind Logistics', type: 'Full-Stack', status: 'active', amount: 850000, deadline: '2026-12-18' },
      { id: 2, client: 'Kite Clinic', type: 'WordPress', status: 'active', amount: 380000, deadline: '2026-12-09' },
      { id: 3, client: 'Harbor Bank', type: 'Full-Stack', status: 'completed', amount: 920000, deadline: '2026-10-30' },
      { id: 4, client: 'Lumen Academy', type: 'E-commerce', status: 'active', amount: 640000, deadline: '2027-01-22' },
      { id: 5, client: 'Savanna Foods', type: 'Landing Page', status: 'completed', amount: 180000, deadline: '2026-09-14' },
      { id: 6, client: 'Orbit Pay', type: 'Full-Stack', status: 'pending', amount: 760000, deadline: '2027-02-05' },
      { id: 7, client: 'Delta Relief NGO', type: 'WordPress', status: 'completed', amount: 420000, deadline: '2026-11-03' },
      { id: 8, client: 'Pivot Studio', type: 'API', status: 'pending', amount: 510000, deadline: '2027-01-08' }
    ];
    var naira = function (n) { return '₦' + n.toLocaleString('en-US'); };
    var queries = [
      function () { return { cols: ['id', 'client', 'type', 'status', 'amount', 'deadline'], data: rows.filter(function (r) { return r.status === 'active'; }) }; },
      function () { return { cols: ['client', 'amount'], data: rows.filter(function (r) { return r.type === 'Full-Stack'; }).sort(function (a, b) { return b.amount - a.amount; }) }; },
      function () {
        var g = {};
        rows.forEach(function (r) { g[r.status] = g[r.status] || { status: r.status, 'COUNT(*)': 0, 'SUM(amount)': 0 }; g[r.status]['COUNT(*)']++; g[r.status]['SUM(amount)'] += r.amount; });
        return { cols: ['status', 'COUNT(*)', 'SUM(amount)'], data: Object.keys(g).map(function (k) { return g[k]; }) };
      },
      function () { return { cols: ['id', 'client', 'type', 'status', 'amount', 'deadline'], data: rows.slice().sort(function (a, b) { return a.deadline < b.deadline ? -1 : 1; }).slice(0, 3) }; }
    ];
    function run() {
      var res = queries[+$('#s-preset').value]();
      var cell = function (c, v) { return (c === 'amount' || c === 'SUM(amount)') ? naira(v) : v; };
      out.innerHTML = '<thead><tr>' + res.cols.map(function (c) { return '<th>' + c + '</th>'; }).join('') + '</tr></thead><tbody>' +
        res.data.map(function (r) { return '<tr>' + res.cols.map(function (c) { return '<td>' + cell(c, r[c]) + '</td>'; }).join('') + '</tr>'; }).join('') +
        '</tbody>';
    }
    $('#s-run').addEventListener('click', run);
    $('#s-preset').addEventListener('change', run);
    run();
  })();

  /* --- 5. Token bucket rate limiter --- */
  (function () {
    var bucketEl = $('#r-bucket'); if (!bucketEl) return;
    function TokenBucket(capacity, refillMs) { this.capacity = capacity; this.tokens = capacity; this.refillMs = refillMs; this.last = Date.now(); }
    TokenBucket.prototype.refill = function () {
      var add = Math.floor((Date.now() - this.last) / this.refillMs);
      if (add > 0) { this.tokens = Math.min(this.capacity, this.tokens + add); this.last += add * this.refillMs; }
    };
    TokenBucket.prototype.tryRequest = function () { this.refill(); if (this.tokens > 0) { this.tokens--; return true; } return false; };
    var bucket = new TokenBucket(5, 2000);
    var pips = [];
    for (var i = 0; i < 5; i++) { var p = document.createElement('i'); bucketEl.appendChild(p); pips.push(p); }
    var log = $('#r-log'), n = 0;
    function paint() { bucket.refill(); pips.forEach(function (p, i) { p.classList.toggle('full', i < bucket.tokens); }); }
    $('#r-send').addEventListener('click', function () {
      var ok = bucket.tryRequest();
      n++;
      var li = document.createElement('li');
      li.innerHTML = '<span class="dim">#' + String(n).padStart(2, '0') + '</span><span class="' + (ok ? 'ok' : 'bad') + '">' + (ok ? '200 OK' : '429 Too Many Requests') + '</span>';
      log.insertBefore(li, log.firstChild);
      while (log.children.length > 6) log.removeChild(log.lastChild);
      paint();
      if (ok) { var pip = pips[bucket.tokens]; if (pip) { pip.classList.add('pop'); setTimeout(function () { pip.classList.remove('pop'); }, 220); } }
    });
    paint();
    setInterval(function () { if (!document.hidden) paint(); }, 250);
  })();
})();
