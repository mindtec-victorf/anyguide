(function () {
  'use strict';
  var root = document.documentElement.getAttribute('data-root') || '';
  var embed = document.documentElement.classList.contains('embed');
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var norm = function (s) { return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); };
  var index = null;

  /** Keeps embed mode on every internal link. */
  function keepEmbed() {
    if (!embed) return;
    $$('a[href]').forEach(function (a) {
      var h = a.getAttribute('href');
      if (/^(https?:|mailto:|#)/.test(h) || /\.pdf$/.test(h)) return;
      var cut = h.indexOf('#');
      a.setAttribute('href', cut < 0 ? h + '?embed=1' : h.slice(0, cut) + '?embed=1' + h.slice(cut));
    });
  }

  /** Loads the search index once, on the first use of a search box. */
  function load() {
    if (index) return index;
    index = fetch(root + 'search.json').then(function (r) { return r.json(); }).catch(function () { return []; });
    return index;
  }

  /** Marks the first occurrence of the query in a text. */
  function highlight(text, q) {
    var i = norm(text).indexOf(norm(q));
    if (i < 0) return esc(text);
    return esc(text.slice(0, i)) + '<mark>' + esc(text.slice(i, i + q.length)) + '</mark>' + esc(text.slice(i + q.length));
  }

  /** Turns a search placeholder into a search box with instant results. */
  function mount(el) {
    el.innerHTML = '<svg class="ug-ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="7" cy="7" r="5"/><path d="m11 11 3.5 3.5"/></svg>'
      + '<input type="search" autocomplete="off" aria-label="' + esc(el.dataset.placeholder) + '" placeholder="' + esc(el.dataset.placeholder) + '">'
      + '<kbd>/</kbd><div class="ug-results" role="listbox"></div>';
    var input = el.querySelector('input');
    var box = el.querySelector('.ug-results');
    var sel = -1;
    var close = function () { box.classList.remove('open'); };
    var render = function () {
      var q = input.value.trim();
      if (!q) { close(); return; }
      load().then(function (all) {
        var nq = norm(q);
        var hits = all.map(function (e) { return { e: e, s: (norm(e.t).indexOf(nq) > -1 ? 2 : 0) + (norm(e.x).indexOf(nq) > -1 ? 1 : 0) }; })
          .filter(function (h) { return h.s; }).sort(function (a, b) { return b.s - a.s; }).slice(0, 8);
        sel = hits.length ? 0 : -1;
        box.innerHTML = hits.length
          ? hits.map(function (h, i) { return '<a href="' + esc(root + h.e.h) + '" role="option" aria-selected="' + (i === sel) + '"><b>' + highlight(h.e.t, q) + '</b><small>' + esc(h.e.k) + '</small></a>'; }).join('')
          : '<div class="ug-empty">' + esc(el.dataset.empty || '') + '</div>';
        keepEmbed();
        box.classList.add('open');
      });
    };
    input.addEventListener('focus', load);
    input.addEventListener('input', render);
    input.addEventListener('keydown', function (e) {
      var items = $$('a', box);
      if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && items.length) {
        e.preventDefault();
        sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
        items.forEach(function (a, i) { a.setAttribute('aria-selected', i === sel); });
      } else if (e.key === 'Enter' && items[sel]) {
        location.href = items[sel].getAttribute('href');
      } else if (e.key === 'Escape') { input.value = ''; close(); }
    });
    document.addEventListener('click', function (e) { if (!el.contains(e.target)) close(); });
  }

  $$('.ug-search').forEach(mount);
  keepEmbed();
  document.addEventListener('keydown', function (e) {
    if (e.key !== '/' || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) return;
    var visible = $$('.ug-search input').filter(function (i) { return i.offsetParent !== null; });
    if (visible.length) { e.preventDefault(); visible[0].focus(); }
  });
  if (location.hash) {
    var t = document.getElementById(location.hash.slice(1));
    if (t) { t.classList.add('ug-flash'); setTimeout(function () { t.classList.remove('ug-flash'); }, 1600); }
  }
})();
