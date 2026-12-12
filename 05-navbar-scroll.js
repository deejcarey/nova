/* ==========================================================================
   05-navbar-scroll.js — tells the CSS whether the page is scrolled
   Sets data-nova-nav="top" or "scrolled" on the <html> element. All the
   visual behavior lives in 02-design.css; this file only sets the label.
   Uses a data attribute rather than a class on purpose: Super/Next.js
   manages <html>'s classes (e.g. theme-dark), and could wipe ours.

   v2: Super rebuilds parts of the page just after it loads, which was
   removing the label — so the navbar fell back to its tinted/blurred
   default until the next scroll. The script now watches for its label
   being removed and puts it straight back, and re-checks once the page
   has fully loaded.

   v3: also publishes --nova-scrollbar, the width of the vertical
   scrollbar, on <html>. CSS has no way to measure that, and 100vw
   INCLUDES it — so a full-bleed element sized at 100vw overflows the
   page by exactly the scrollbar's width. The full-width hero image
   rule in 01-layout.css subtracts this to land exactly edge to edge.
   Falls back to 0px if this script never runs, which is the ordinary
   100vw behavior.

   v4: marks the navbar item for the SECTION you're in, not just the
   exact page. Super only adds its .active class on an exact path
   match, so opening /work/email-marketing left nothing selected and
   the navbar lost its "you are here" indicator the moment you went one
   level deep. This adds .active to any item whose href is the current
   path OR a parent segment of it — the same class the CSS already
   styles, so no new styling is needed.

   v5 (2026-12-12): dropdowns. The dropdown header (Purpose) has no
   link of its own, so v4 never marked it, and its pages live under
   /about/ — so v4 lit up About on WHAT, HOW and WHY instead.
   Now the closest match wins: the item whose link is the LONGEST
   match for the current path is the only one marked. If that link
   belongs to a dropdown, its header is marked instead. The dropdown's
   links come from Super's own navbar settings in the page, so new
   pages added to the dropdown in Super are picked up with no edit
   here. If those settings can't be read, it falls back to v4.
   Search for 'VERSION v5' to confirm.
   ========================================================================== */
(function () {
  // How far (in px) the page must scroll before the navbar fades in.
  var THRESHOLD = 10;

  var root = document.documentElement;
  var pending = false;

  function scrollPosition() {
    return Math.max(
      window.scrollY || 0,
      root.scrollTop || 0,
      document.body ? document.body.scrollTop : 0
    );
  }

  function update() {
    pending = false;
    var state = scrollPosition() > THRESHOLD ? 'scrolled' : 'top';
    // Only writes when the value actually differs, so the watcher
    // below never triggers itself in a loop.
    if (root.getAttribute('data-nova-nav') !== state) {
      root.setAttribute('data-nova-nav', state);
    }
  }

  // The scrollbar's width: the gap between the window (which 100vw
  // measures) and the document's visible area (which content fills).
  function measureScrollbar() {
    var w = window.innerWidth - root.clientWidth;
    root.style.setProperty('--nova-scrollbar', (w > 0 ? w : 0) + 'px');
  }
  measureScrollbar();
  window.addEventListener('resize', measureScrollbar, { passive: true });
  window.addEventListener('load', measureScrollbar);

  // Check at most once per frame, however fast scroll events arrive.
  function schedule() {
    if (!pending) {
      pending = true;
      requestAnimationFrame(update);
    }
  }

  // capture:true catches scrolling no matter which element scrolls.
  window.addEventListener('scroll', schedule, { passive: true, capture: true });
  window.addEventListener('resize', schedule, { passive: true });
  window.addEventListener('pageshow', update);
  window.addEventListener('load', update);
  document.addEventListener('DOMContentLoaded', update);

  // Watch the label: if anything removes or changes it, restore it.
  new MutationObserver(update).observe(root, {
    attributes: true,
    attributeFilter: ['data-nova-nav']
  });

  update();

  /* ------------------------------------------------------------------
     SECTION-AWARE NAV HIGHLIGHTING

     Matching is segment-aware: an item's href matches when it IS the
     current path, or when the path continues with a "/" after it. So
     /work lights up on /work and /work/email-marketing, but never on
     /workshop. The logo (href="/") and any absolute/external link are
     skipped, since "/" is a prefix of everything.

     Items we mark are tagged data-nova-section-active so they can be
     un-marked on navigation without disturbing an .active class Super
     set itself.

     Needs its own observer: the one above watches a single attribute
     on <html>, while this watches the navbar being rebuilt. Super
     re-renders it after load and on client-side navigation, which
     wipes the class — without re-applying, this works on first paint
     and then silently stops.
     ------------------------------------------------------------------ */
  var lastPath = null;
  var navPending = false;

  function currentPath() {
    return window.location.pathname.replace(/\/+$/, '') || '/';
  }

  function clearOurMarks() {
    var marked = document.querySelectorAll('[data-nova-section-active]');
    for (var i = 0; i < marked.length; i++) {
      marked[i].classList.remove('active');
      marked[i].removeAttribute('data-nova-section-active');
    }
  }

  /* VERSION v5 — dropdown links, read once from Super's navbar
     settings embedded in the page. Returns [{label, links}] or null.
     Cached after the first successful read: the navbar is the same on
     every page. */
  var navLists = null;

  function readNavLists() {
    if (navLists) return navLists;
    try {
      var scripts = document.scripts, src = null;
      for (var i = 0; i < scripts.length; i++) {
        var t = scripts[i].textContent;
        if (t.indexOf('\\"navbar\\":{') < 0) continue;
        var a = t.indexOf('push([1,');
        var b = t.lastIndexOf('])');
        if (a < 0 || b < 0) continue;
        src = JSON.parse(t.slice(a + 8, b));
        break;
      }
      if (!src) return null;

      var k = src.indexOf('"navbar":{');
      if (k < 0) return null;
      var s = k + 9, depth = 0, inStr = false, e = -1;
      for (var j = s; j < src.length; j++) {
        var c = src[j];
        if (inStr) {
          if (c === '\\') { j++; continue; }
          if (c === '"') inStr = false;
          continue;
        }
        if (c === '"') { inStr = true; continue; }
        if (c === '{') depth++;
        else if (c === '}') { depth--; if (depth === 0) { e = j; break; } }
      }
      if (e < 0) return null;

      var links = JSON.parse(src.slice(s, e + 1)).links || [];
      var out = [];
      for (var n = 0; n < links.length; n++) {
        if (links[n].type !== 'list') continue;
        var hrefs = [];
        var list = links[n].list || [];
        for (var m = 0; m < list.length; m++) {
          if (list[m].link) hrefs.push(list[m].link.replace(/\/+$/, ''));
        }
        out.push({ label: links[n].label, links: hrefs });
      }
      navLists = out;
      return out;
    } catch (err) {
      return null;
    }
  }

  // Segment-aware: /work matches /work and /work/x, never /workshop.
  function matches(path, href) {
    return path === href || path.indexOf(href + '/') === 0;
  }

  function usable(href) {
    if (!href || href === '/' || href.charAt(0) === '#') return false;
    if (href.indexOf('//') === 0 || href.indexOf('://') !== -1) return false;
    return true;
  }

  function mark(el) {
    if (!el.classList.contains('active')) {
      el.classList.add('active');
      el.setAttribute('data-nova-section-active', '');
    }
  }

  function markSection() {
    navPending = false;
    var path = currentPath();

    // On a change of page, drop the marks from the previous one first.
    if (path !== lastPath) {
      clearOurMarks();
      lastPath = path;
    }

    // Find the closest match: the longest link that matches the path.
    var best = '', bestList = null;

    var items = document.querySelectorAll(
      '.super-navbar__item, .super-navigation-menu__item'
    );
    for (var i = 0; i < items.length; i++) {
      var link = items[i].tagName === 'A' ? items[i] : items[i].querySelector('a');
      var href = (link || items[i]).getAttribute('href');
      if (!usable(href)) continue;
      href = href.replace(/\/+$/, '');
      if (matches(path, href) && href.length > best.length) {
        best = href;
        bestList = null;
      }
    }

    var lists = readNavLists() || [];
    for (var l = 0; l < lists.length; l++) {
      for (var h = 0; h < lists[l].links.length; h++) {
        var lh = lists[l].links[h];
        if (usable(lh) && matches(path, lh) && lh.length >= best.length) {
          best = lh;
          bestList = lists[l].label;
        }
      }
    }

    if (!best) return;

    // Mark every link to the winning page (desktop + mobile menu).
    for (var x = 0; x < items.length; x++) {
      var a2 = items[x].tagName === 'A' ? items[x] : items[x].querySelector('a');
      var h2 = (a2 || items[x]).getAttribute('href');
      if (h2 && h2.replace(/\/+$/, '') === best) mark(items[x]);
    }

    // And the dropdown header, if the winning page is in a dropdown.
    if (bestList) {
      var headers = document.querySelectorAll('.super-navbar__list');
      for (var y = 0; y < headers.length; y++) {
        if (headers[y].textContent.trim() === bestList) mark(headers[y]);
      }
    }
  }

  function scheduleMark() {
    if (!navPending) {
      navPending = true;
      requestAnimationFrame(markSection);
    }
  }

  markSection();
  document.addEventListener('DOMContentLoaded', markSection);
  window.addEventListener('load', markSection);
  window.addEventListener('pageshow', markSection);
  window.addEventListener('popstate', markSection);

  // Super rebuilds the navbar after load and on client-side
  // navigation; re-apply whenever its subtree changes.
  new MutationObserver(scheduleMark).observe(document.documentElement, {
    childList: true,
    subtree: true
  });
})();
