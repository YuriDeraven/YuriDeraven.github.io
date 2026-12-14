/* Business systems lab — five working logic systems.
   Money is handled in integer kobo (never floats) wherever it is summed. */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var NGN = function (kobo) { return '₦' + (kobo / 100).toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
  var el = function (tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
  var esc = function (s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); };

  /* ---------------- 1. Invoice & tax engine ---------------- */
  (function () {
    var out = $('#iv-out'); if (!out) return;
    var toKobo = function (n) { return Math.round(n * 100); };
    function invoice(lines, o) {
      var gross = lines.reduce(function (s, l) { return s + l.qty * toKobo(l.price); }, 0);
      var discount = Math.round(gross * o.discountPct / 100);
      var taxable = gross - discount;
      var vat = o.vat ? Math.round(taxable * 0.075) : 0;   // VAT 7.5% on the discounted value
      var wht = Math.round(taxable * o.whtPct / 100);      // withholding tax is taken on the pre-VAT value
      return { gross: gross, discount: discount, taxable: taxable, vat: vat, wht: wht, payable: taxable + vat - wht };
    }
    function read() {
      var lines = [1, 2, 3].map(function (i) {
        return { qty: Math.max(0, Math.floor(parseFloat($('#iv-q' + i).value) || 0)), price: Math.max(0, parseFloat($('#iv-p' + i).value) || 0) };
      });
      return invoice(lines, { discountPct: +$('#iv-disc').value, vat: $('#iv-vat').checked, whtPct: +$('#iv-wht').value });
    }
    function paint() {
      var r = read();
      var rows = [['Subtotal', r.gross], ['Discount', -r.discount], ['Taxable value', r.taxable], ['VAT (7.5%)', r.vat], ['Withholding tax', -r.wht]];
      out.innerHTML = rows.map(function (x) {
        return '<tr><td>' + x[0] + '</td><td class="r">' + (x[1] < 0 ? '−' : '') + NGN(Math.abs(x[1])) + '</td></tr>';
      }).join('') + '<tr class="tot"><td>Amount payable</td><td class="r">' + NGN(r.payable) + '</td></tr>';
    }
    $$('#lp-invoice input, #lp-invoice select').forEach(function (e) { e.addEventListener('input', paint); e.addEventListener('change', paint); });
    paint();
  })();

  /* ---------------- 2. Booking engine ---------------- */
  (function () {
    var grid = $('#bk-grid'); if (!grid) return;
    var OPEN = 8 * 60, CLOSE = 18 * 60, STEP = 30, BUFFER = 15;
    var fmt = function (m) { return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
    var booked = [{ id: 1, start: 9 * 60, end: 10 * 60, who: 'Airport transfer' }, { id: 2, start: 12 * 60 + 30, end: 13 * 60 + 30, who: 'Home visit' }, { id: 3, start: 15 * 60, end: 16 * 60 + 30, who: 'Charter' }];
    var nextId = 4;
    var overlaps = function (aS, aE, bS, bE) { return aS < bE && bS < aE; };
    function isFree(start, dur) {
      var end = start + dur;
      if (start < OPEN || end > CLOSE) return false;
      return booked.every(function (b) { return !overlaps(start - BUFFER, end + BUFFER, b.start, b.end); });
    }
    function paint() {
      var dur = +$('#bk-dur').value, free = 0, total = 0;
      grid.innerHTML = '';
      for (var t = OPEN; t + dur <= CLOSE; t += STEP) {
        total++;
        var ok = isFree(t, dur); if (ok) free++;
        var b = el('button', 'slot' + (ok ? '' : ' off'), fmt(t));
        b.type = 'button'; b.disabled = !ok; b.dataset.t = t;
        b.title = ok ? 'Book ' + fmt(t) + '–' + fmt(t + dur) : 'Unavailable (booked or inside the ' + BUFFER + '-min buffer)';
        grid.appendChild(b);
      }
      $('#bk-sum').textContent = free + ' of ' + total + ' start times open for a ' + dur + '-min service';
      var list = $('#bk-list'); list.innerHTML = '';
      booked.slice().sort(function (a, b) { return a.start - b.start; }).forEach(function (b) {
        var li = el('li', null, '<span class="mono">' + fmt(b.start) + '–' + fmt(b.end) + '</span><span>' + esc(b.who) + '</span>');
        var x = el('button', 'x', 'Cancel'); x.type = 'button'; x.dataset.id = b.id; x.setAttribute('aria-label', 'Cancel ' + b.who + ' at ' + fmt(b.start));
        li.appendChild(x); list.appendChild(li);
      });
    }
    grid.addEventListener('click', function (e) {
      var b = e.target.closest('.slot'); if (!b || b.disabled) return;
      var dur = +$('#bk-dur').value, t = +b.dataset.t;
      if (!isFree(t, dur)) return;
      booked.push({ id: nextId++, start: t, end: t + dur, who: 'You · ' + dur + ' min' });
      paint();
    });
    $('#bk-list').addEventListener('click', function (e) {
      var x = e.target.closest('.x'); if (!x) return;
      booked = booked.filter(function (b) { return b.id !== +x.dataset.id; });
      paint();
    });
    $('#bk-dur').addEventListener('change', paint);
    paint();
  })();

  /* ---------------- 3. Ledger reconciliation ---------------- */
  (function () {
    var out = $('#rc-out'); if (!out) return;
    var K = function (n) { return Math.round(n * 100); };
    var SCEN = {
      clean: {
        ledger: [['TX-1001', 15000], ['TX-1002', 8500.5], ['TX-1003', 42000], ['TX-1004', 3200]],
        bank: [['TX-1001', 15000], ['TX-1002', 8500.5], ['TX-1003', 42000], ['TX-1004', 3200]]
      },
      messy: {
        ledger: [['TX-1001', 15000], ['TX-1002', 8500.5], ['TX-1003', 42000], ['TX-1004', 3200], ['TX-1005', 120000], ['TX-1006', 6750]],
        bank: [['TX-1001', 15000], ['TX-1002', 8050.5], ['TX-1003', 42000], ['TX-1003', 42000], ['TX-1005', 119400], ['TX-1006', 6750], ['TX-1099', 2500]]
      }
    };
    function reconcile(ledger, bank) {
      var pool = {}, ledgerRefs = {}, rows = [];
      bank.forEach(function (b) { (pool[b.ref] = pool[b.ref] || []).push(b); });
      ledger.forEach(function (l) {
        ledgerRefs[l.ref] = true;
        var b = (pool[l.ref] || []).shift();
        if (!b) rows.push({ ref: l.ref, ledger: l.amt, bank: null, status: 'MISSING_IN_BANK' });
        else if (b.amt !== l.amt) rows.push({ ref: l.ref, ledger: l.amt, bank: b.amt, status: 'AMOUNT_MISMATCH' });
        else rows.push({ ref: l.ref, ledger: l.amt, bank: b.amt, status: 'MATCHED' });
      });
      Object.keys(pool).forEach(function (ref) {
        pool[ref].forEach(function (b) {
          rows.push({ ref: ref, ledger: null, bank: b.amt, status: ledgerRefs[ref] ? 'DUPLICATE_IN_BANK' : 'MISSING_IN_LEDGER' });
        });
      });
      return rows;
    }
    var LABEL = { MATCHED: ['ok', 'Matched'], AMOUNT_MISMATCH: ['warn', 'Amount mismatch'], MISSING_IN_BANK: ['bad', 'Not in bank'], MISSING_IN_LEDGER: ['bad', 'Not in ledger'], DUPLICATE_IN_BANK: ['bad', 'Duplicate credit'] };
    function run() {
      var s = SCEN[$('#rc-scen').value];
      var rows = reconcile(s.ledger.map(function (x) { return { ref: x[0], amt: K(x[1]) }; }), s.bank.map(function (x) { return { ref: x[0], amt: K(x[1]) }; }));
      var issues = rows.filter(function (r) { return r.status !== 'MATCHED'; }).length;
      var lSum = rows.reduce(function (a, r) { return a + (r.ledger || 0); }, 0), bSum = rows.reduce(function (a, r) { return a + (r.bank || 0); }, 0);
      out.innerHTML = '<thead><tr><th>Ref</th><th>Ledger</th><th>Bank</th><th>Status</th></tr></thead><tbody>' + rows.map(function (r) {
        var L = LABEL[r.status];
        return '<tr><td>' + r.ref + '</td><td>' + (r.ledger == null ? '—' : NGN(r.ledger)) + '</td><td>' + (r.bank == null ? '—' : NGN(r.bank)) + '</td><td><span class="st st-' + L[0] + '">' + L[1] + '</span></td></tr>';
      }).join('') + '</tbody>';
      var v = bSum - lSum;
      $('#rc-sum').innerHTML = '<strong>' + (issues ? issues + ' exception' + (issues > 1 ? 's' : '') + ' to review' : 'Books balance') + '</strong><span class="dim">Net variance (bank − ledger): ' + (v < 0 ? '−' : v > 0 ? '+' : '') + NGN(Math.abs(v)) + '</span>';
    }
    $('#rc-run').addEventListener('click', run);
    $('#rc-scen').addEventListener('change', run);
    run();
  })();

  /* ---------------- 4. Webhook verifier (HMAC-SHA256) ---------------- */
  (function () {
    var log = $('#wh-log'); if (!log) return;
    var enc = new TextEncoder(), seen = {}, last = null, n = 0;
    var hasCrypto = !!(window.crypto && crypto.subtle);
    function hex(buf) { return Array.prototype.map.call(new Uint8Array(buf), function (b) { return b.toString(16).padStart(2, '0'); }).join(''); }
    function sign(secret, ts, body) {
      return crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
        .then(function (key) { return crypto.subtle.sign('HMAC', key, enc.encode(ts + '.' + body)); }).then(hex);
    }
    function safeEqual(a, b) { if (a.length !== b.length) return false; var d = 0; for (var i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; }
    function verify(msg, secret) {
      var now = Math.floor(Date.now() / 1000);
      if (Math.abs(now - msg.ts) > 300) return Promise.resolve({ ok: false, why: 'Rejected: timestamp outside the 5-minute window (replay protection)' });
      return sign(secret, msg.ts, msg.body).then(function (expected) {
        if (!safeEqual(expected, msg.sig)) return { ok: false, why: 'Rejected: signature does not match the payload' };
        var id; try { id = JSON.parse(msg.body).id; } catch (e) { return { ok: false, why: 'Rejected: body is not valid JSON' }; }
        if (!id) return { ok: false, why: 'Rejected: event has no id' };
        if (seen[id]) return { ok: true, dup: true, why: 'Accepted, already processed: ' + id + ' acknowledged without re-crediting (idempotent)' };
        seen[id] = true;
        return { ok: true, why: 'Accepted: signature valid, ' + id + ' processed once' };
      });
    }
    function add(res) {
      n++;
      var li = el('li', null, '<span class="dim">#' + String(n).padStart(2, '0') + '</span><span class="' + (res.ok ? (res.dup ? 'warn' : 'ok') : 'bad') + '">' + esc(res.why) + '</span>');
      log.insertBefore(li, log.firstChild);
      while (log.children.length > 6) log.removeChild(log.lastChild);
    }
    function send(mode) {
      if (!hasCrypto) { add({ ok: false, why: 'Web Crypto needs a secure (https) page' }); return; }
      var secret = $('#wh-secret').value || 'whsec_demo', body = $('#wh-body').value, ts;
      if (mode === 'replay') {
        if (!last) { add({ ok: false, why: 'Send an event first, then replay it' }); return; }
        verify(last, secret).then(add); return;
      }
      ts = Math.floor(Date.now() / 1000) - ($('#wh-stale').checked ? 600 : 0);
      sign(secret, ts, body).then(function (sig) {
        var sent = { ts: ts, body: body, sig: sig };
        if (mode === 'tamper') sent = { ts: ts, sig: sig, body: body.replace(/("amount"\s*:\s*)(\d+)/, function (m, a, v) { return a + (parseInt(v, 10) * 10); }) };
        last = sent;
        $('#wh-sig').textContent = sig.slice(0, 16) + '…';
        return verify(sent, secret);
      }).then(add);
    }
    $('#wh-send').addEventListener('click', function () { send('ok'); });
    $('#wh-tamper').addEventListener('click', function () { send('tamper'); });
    $('#wh-replay').addEventListener('click', function () { send('replay'); });
    $('#wh-reset').addEventListener('click', function () { seen = {}; last = null; log.innerHTML = ''; n = 0; $('#wh-sig').textContent = '—'; });
  })();

  /* ---------------- 5. Access policy (RBAC + approval limits) ---------------- */
  (function () {
    var outEl = $('#ac-out'); if (!outEl) return;
    var POLICY = {
      admin: { '*': ['*'] },
      manager: { invoice: ['read', 'create', 'approve'], expense: ['read', 'approve'], report: ['read'], user: ['read'] },
      accountant: { invoice: ['read', 'create'], expense: ['read', 'create'], report: ['read'] },
      staff: { invoice: ['read'], expense: ['create'] }
    };
    var LIMIT = { manager: 500000 };   // naira ceiling for approvals
    function can(role, action, resource, ctx) {
      var trace = [], rules = POLICY[role];
      var granted = (rules['*'] || []).concat(rules[resource] || []);
      var has = granted.indexOf('*') > -1 || granted.indexOf(action) > -1;
      trace.push([has, 'Role “' + role + '” ' + (has ? 'may' : 'may not') + ' ' + action + ' ' + resource]);
      if (!has) return { allow: false, trace: trace };
      if (action === 'approve') {
        var lim = LIMIT[role];
        var within = !lim || ctx.amount <= lim;
        trace.push([within, lim ? 'Amount ' + NGN(ctx.amount * 100) + (within ? ' is within' : ' exceeds') + ' the ' + NGN(lim * 100) + ' approval limit' : 'No approval limit for this role']);
        var sod = !ctx.owner;
        trace.push([sod, sod ? 'Separation of duties: you did not create this record' : 'Separation of duties: you cannot approve your own record']);
        if (!within || !sod) return { allow: false, trace: trace };
      }
      return { allow: true, trace: trace };
    }
    function paint() {
      var r = can($('#ac-role').value, $('#ac-act').value, $('#ac-res').value, { amount: Math.max(0, parseFloat($('#ac-amt').value) || 0), owner: $('#ac-own').checked });
      outEl.className = 'verdict ' + (r.allow ? 'allow' : 'deny');
      outEl.textContent = r.allow ? 'ALLOW' : 'DENY';
      $('#ac-trace').innerHTML = r.trace.map(function (t) { return '<li class="' + (t[0] ? 'ok' : 'bad') + '"><span>' + (t[0] ? '✓' : '✕') + '</span><span>' + esc(t[1]) + '</span></li>'; }).join('');
    }
    $$('#lp-access select, #lp-access input').forEach(function (e) { e.addEventListener('input', paint); e.addEventListener('change', paint); });
    paint();
  })();
})();
