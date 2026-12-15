/* Page wiring. All coverage logic lives in coverage.js; the matrix layout lives in
   matrix-layout.js. No network calls: state is kept in this browser's local storage only. */
(function () {
  "use strict";
  var C = window.Coverage, M = window.MatrixLayout;
  var KEY = "omsme-qpnos-coverage-v1";
  var LABEL = {
    "QP-NOS": { unit: "NOS / unit", criterion: "performance criterion" },
    "TR": { unit: "unit of competency", criterion: "competency criterion" }
  };

  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }
  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); }
  function today() {
    var d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }
  function statusLabel(s) { return C.statusMeta(s).label; }
  var helpers = { statusLabel: statusLabel };

  /* ---------- state ---------- */
  var state = { set: null, items: [], mappings: [], lastImport: null };
  var pending = null;  // a validated set awaiting the operator's confirmation

  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return;
      var s = JSON.parse(raw);
      if (s && typeof s === "object") {
        state = { set: s.set || null, items: s.items || [], mappings: s.mappings || [], lastImport: s.lastImport || null };
      }
    } catch (e) {
      // Corrupt or unreadable storage must say so, not start silently empty on top of real work.
      say($("project-msg"), "Saved work in this browser could not be read (" + e.message + "). Nothing has been overwritten — load your project file, or erase everything to start fresh.", false);
    }
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); }
    catch (e) { say($("project-msg"), "Could not save to this browser (" + e.message + "). Download the project file so the work is not lost.", false); }
  }

  function say(node, msg, ok) {
    clear(node);
    if (!msg) return;
    node.className = ok ? "errors ok-msg" : "errors";
    node.appendChild(el("p", null, msg));
  }
  function listErrors(node, errors, head) {
    clear(node);
    node.className = "errors";
    if (!errors.length) return;
    node.appendChild(el("p", null, head));
    var ul = el("ul");
    errors.forEach(function (e) {
      ul.appendChild(el("li", null, (e.line ? "line " + e.line + ": " : "") + e.reason));
    });
    node.appendChild(ul);
  }

  /* ---------- step 1: criteria import ---------- */

  function validateImport() {
    clear($("import-preview"));
    pending = null;
    var built = C.buildSet({
      scheme: $("scheme").value,
      source: $("source").value,
      version: $("version").value,
      qualification: $("qualification").value,
      text: $("criteria-text").value,
      importedAt: today()
    });
    if (!built.ok) {
      listErrors($("criteria-errors"), built.errors, "Nothing was imported. Fix these and try again:");
      return;
    }
    clear($("criteria-errors"));
    pending = built.set;
    var impact = C.importImpact(state, pending);
    renderPreview(impact);
  }

  function renderPreview(impact) {
    var box = $("import-preview");
    clear(box);
    var wrap = el("div", "alert info");
    var d = impact.diff;
    var n = pending.criteria.length;
    if (impact.firstImport) {
      wrap.appendChild(el("p", null, n + " criteria across " + pending.units.length + " " + LABEL[pending.scheme].unit + "(s) parsed cleanly from " + pending.source + " " + pending.version + "."));
    } else {
      var head = el("p");
      head.appendChild(el("b", null, "Re-import check — nothing has changed yet."));
      wrap.appendChild(head);
      var ul = el("ul");
      ul.appendChild(el("li", null, d.unchanged.length + " criteria unchanged."));
      ul.appendChild(el("li", null, d.added.length + " new criteria — they will appear as gaps until you map them."));
      var rem = el("li");
      rem.appendChild(el("b", null, d.removed.length + " criteria are gone from the new document."));
      rem.appendChild(document.createTextNode(" " + impact.orphaned.length + " of your mappings point at them. Those mappings are kept and listed as orphaned — they are never deleted for you."));
      ul.appendChild(rem);
      var ch = el("li");
      ch.appendChild(el("b", null, d.changed.length + " criteria were reworded."));
      ch.appendChild(document.createTextNode(" " + impact.needRecheck.length + " mappings were made against the old wording, so those criteria lose their covered status until someone re-reads them."));
      ul.appendChild(ch);
      wrap.appendChild(ul);
    }
    box.appendChild(wrap);
    var row = el("div", "btnrow");
    var go = el("button", "btn primary", impact.firstImport ? "Import " + n + " criteria" : "Replace the set with " + pending.source + " " + pending.version);
    go.type = "button";
    go.addEventListener("click", commitImport);
    var no = el("button", "btn ghost", "Cancel");
    no.type = "button";
    no.addEventListener("click", function () { pending = null; clear(box); });
    row.appendChild(go); row.appendChild(no);
    box.appendChild(row);
  }

  function commitImport() {
    if (!pending) return;
    state = C.applyImport(state, pending);
    pending = null;
    clear($("import-preview"));
    save();
    render();
    say($("criteria-errors"), "Imported " + state.set.criteria.length + " criteria from " + state.set.source + " " + state.set.version + ".", true);
    $("step-coverage").scrollIntoView({ block: "start" });
  }

  /* ---------- step 2: items ---------- */

  function addItems() {
    var r = C.parseItems($("items-text").value);
    if (r.errors.length) {
      listErrors($("items-errors"), r.errors, "Nothing was added. Fix these and try again:");
      return;
    }
    var have = {};
    state.items.forEach(function (i) { have[i.id] = i; });
    var dups = [], added = 0;
    r.items.forEach(function (i) {
      if (have[i.id]) { dups.push({ line: 0, reason: i.kind + " " + i.code + " is already in this project (" + have[i.id].title + ") — it was not added again" }); return; }
      state.items.push(i); have[i.id] = i; added++;
    });
    save();
    render();
    if (dups.length) listErrors($("items-errors"), dups, "Added " + added + " item(s). These were already present:");
    else say($("items-errors"), "Added " + added + " item(s).", true);
    if (added) $("items-text").value = "";
  }

  function renderItems() {
    var t = $("items-table");
    clear(t);
    $("item-stamp").textContent = state.items.length + " items";
    if (!state.items.length) {
      t.appendChild(el("caption", "empty", "No lessons or assessment items yet."));
      return;
    }
    var thead = el("thead"), hr = el("tr");
    ["Kind", "Code", "Title", "Criteria mapped", ""].forEach(function (h) { hr.appendChild(el("th", null, h)); });
    thead.appendChild(hr); t.appendChild(thead);
    var tb = el("tbody");
    var per = {};
    state.mappings.forEach(function (m) { per[m.itemId] = (per[m.itemId] || 0) + 1; });
    state.items.forEach(function (i) {
      var tr = el("tr");
      var k = el("td");
      k.appendChild(el("span", "badge st-" + (i.kind === C.LESSON ? "lesson-only" : "assessment-only"), i.kind));
      tr.appendChild(k);
      tr.appendChild(el("td", "code", i.code));
      tr.appendChild(el("td", null, i.title));
      tr.appendChild(el("td", "code", String(per[i.id] || 0)));
      var act = el("td");
      var rm = el("button", "linkbtn", "remove");
      rm.type = "button";
      rm.addEventListener("click", function () { removeItem(i); });
      act.appendChild(rm);
      tr.appendChild(act);
      tb.appendChild(tr);
    });
    t.appendChild(tb);
  }

  function removeItem(i) {
    var n = state.mappings.filter(function (m) { return m.itemId === i.id; }).length;
    if (n && !window.confirm("Remove " + i.kind + " " + i.code + "? Its " + n + " mapping(s) go with it, and any criterion that relied on it loses that evidence.")) return;
    state.items = state.items.filter(function (x) { return x.id !== i.id; });
    state.mappings = state.mappings.filter(function (m) { return m.itemId !== i.id; });
    save(); render();
  }

  /* ---------- step 3: mapping ---------- */

  function renderItemPicker() {
    var sel = $("map-item");
    var prev = sel.value;
    clear(sel);
    if (!state.items.length) {
      var o = el("option", null, "— add lessons or assessment items first —");
      o.value = "";
      sel.appendChild(o);
      return;
    }
    [C.LESSON, C.ASSESSMENT].forEach(function (kind) {
      var g = el("optgroup");
      g.label = kind === C.LESSON ? "Lessons" : "Assessment items";
      state.items.filter(function (i) { return i.kind === kind; }).forEach(function (i) {
        var o = el("option", null, i.code + " — " + i.title);
        o.value = i.id;
        g.appendChild(o);
      });
      if (g.childNodes.length) sel.appendChild(g);
    });
    if (prev) sel.value = prev;
    if (!sel.value && sel.options.length) sel.selectedIndex = 0;
  }

  function findMapping(itemId, criterionId) {
    for (var i = 0; i < state.mappings.length; i++) {
      if (state.mappings[i].itemId === itemId && state.mappings[i].criterionId === criterionId) return state.mappings[i];
    }
    return null;
  }

  function renderMapList() {
    var box = $("map-list");
    clear(box);
    var itemId = $("map-item").value;
    if (!state.set || !state.set.criteria.length) {
      box.appendChild(el("p", "empty", "Import the criteria first — there is nothing to map to."));
      return;
    }
    if (!itemId) {
      box.appendChild(el("p", "empty", "Add a lesson or an assessment item first."));
      return;
    }
    var q = C.norm($("map-filter").value).toLowerCase();
    var shown = 0, lastUnit = null;
    state.set.criteria.forEach(function (c) {
      var hay = (c.unitCode + " " + c.unitTitle + " " + c.code + " " + c.text).toLowerCase();
      if (q && hay.indexOf(q) === -1) return;
      shown++;
      if (c.unitCode !== lastUnit) {
        lastUnit = c.unitCode;
        box.appendChild(el("div", "mu", c.unitCode + " · " + c.unitTitle));
      }
      var row = el("div", "maprow");
      var cb = el("input");
      cb.type = "checkbox";
      cb.id = "cb-" + c.id;
      var existing = findMapping(itemId, c.id);
      cb.checked = !!existing;
      cb.addEventListener("change", function () { toggleMapping(itemId, c.id, cb.checked); });
      row.appendChild(cb);
      var lab = el("label", "mtxt");
      lab.htmlFor = cb.id;
      lab.appendChild(el("span", "mc", c.code + "  "));
      lab.appendChild(document.createTextNode(c.text));
      if (c.isNew) lab.appendChild(el("span", "badge st-uncovered", " new"));
      if (c.textChanged) lab.appendChild(el("span", "badge st-unverified", " reworded"));
      row.appendChild(lab);
      if (existing) {
        var btn = el("button", "conf", existing.confidence === "confirmed" ? "confirmed" : "provisional");
        btn.type = "button";
        btn.setAttribute("data-on", existing.confidence);
        btn.title = "Click to switch between provisional and confirmed";
        btn.addEventListener("click", function () {
          existing.confidence = existing.confidence === "confirmed" ? "provisional" : "confirmed";
          save(); render();
        });
        row.appendChild(btn);
      }
      box.appendChild(row);
    });
    if (!shown) box.appendChild(el("p", "empty", "No criterion matches that filter."));
  }

  function toggleMapping(itemId, criterionId, on) {
    if (on) {
      if (!findMapping(itemId, criterionId)) state.mappings.push({ itemId: itemId, criterionId: criterionId, confidence: "provisional", note: "" });
    } else {
      state.mappings = state.mappings.filter(function (m) { return !(m.itemId === itemId && m.criterionId === criterionId); });
    }
    save(); render();
  }

  /* ---------- coverage ---------- */

  var rep = null;

  function renderCoverage() {
    rep = C.report(state);
    var banner = $("coverage-banner"), tiles = $("coverage-tiles"), units = $("units"), probs = $("problems");
    clear(banner); clear(tiles); clear(units); clear(probs);

    if (!rep.hasCriteria) {
      // The one thing this must never do is render an empty, clean matrix.
      var a = el("div", "alert");
      a.appendChild(el("b", null, "No criteria imported — coverage cannot be assessed. "));
      a.appendChild(document.createTextNode(rep.message));
      banner.appendChild(a);
      renderProblems(probs);
      return;
    }

    var t = rep.totals;
    var head = el("div", t.fullyCovered && !rep.problems.count ? "alert info" : "alert");
    if (t.fullyCovered && !rep.problems.count) {
      head.appendChild(el("b", null, "Every one of the " + t.total + " criteria in " + rep.set.source + " " + rep.set.version + " has a confirmed lesson and a confirmed assessment item. "));
      head.appendChild(document.createTextNode("That is what your mapping says — it is not a compliance decision. The awarding body decides."));
    } else {
      var gaps = t.counts.uncovered + t.counts["assessment-only"] + t.counts["lesson-only"] + t.counts.unverified;
      head.appendChild(el("b", null, gaps + " of " + t.total + " criteria are not confirmed as covered."));
      head.appendChild(document.createTextNode(" Judged against " + rep.set.source + " " + rep.set.version + ", imported " + (rep.set.importedAt || "—") + "."));
    }
    banner.appendChild(head);

    var grid = el("div", "tiles");
    C.STATUSES.slice().reverse().forEach(function (s) {
      var tile = el("div", "tile st-" + s.code);
      tile.appendChild(el("span", "n", String(t.counts[s.code])));
      tile.appendChild(el("span", "k", s.label));
      grid.appendChild(tile);
    });
    tiles.appendChild(grid);

    renderProblems(probs);

    rep.units.forEach(function (u) {
      var box = el("div", "unit");
      box.appendChild(el("div", "ucode", u.code));
      box.appendChild(el("h3", null, u.title));
      var bar = el("div", "ubar");
      bar.setAttribute("role", "img");
      bar.setAttribute("aria-label", u.counts.covered + " of " + u.total + " criteria covered");
      C.STATUSES.slice().reverse().forEach(function (s) {
        if (!u.counts[s.code]) return;
        var seg = el("span", "seg-" + s.code);
        seg.style.width = (u.counts[s.code] * 100 / u.total) + "%";
        seg.title = u.counts[s.code] + " " + s.label;
        bar.appendChild(seg);
      });
      box.appendChild(bar);
      var st = el("div", "ustat");
      st.appendChild(el("span", "upct", u.coveredPct + "% covered"));
      st.appendChild(el("span", null, u.counts.covered + " of " + u.total + " criteria confirmed"));
      st.appendChild(el("span", "badge st-" + (u.fullyCovered ? "covered" : "uncovered"), u.fullyCovered ? "fully covered" : "not fully covered"));
      box.appendChild(st);
      units.appendChild(box);
    });
  }

  function renderProblems(box) {
    var p = rep.problems;
    if (!p.count && !p.changed.length) return;
    var wrap = el("div", "alert probs");
    wrap.appendChild(el("h3", null, "Open data problems — resolve these before relying on the matrix"));
    var ul = el("ul");
    p.orphans.forEach(function (o) {
      var li = el("li");
      li.appendChild(el("b", null, "Orphaned mapping: "));
      li.appendChild(document.createTextNode(o.item.kind + " " + o.item.code + " (" + o.item.title + ") " + o.reason + "."));
      var fix = el("button", "linkbtn", " discard this mapping");
      fix.type = "button";
      fix.addEventListener("click", function () {
        if (!window.confirm("Discard the mapping from " + o.item.code + " to " + o.criterionId.replace("::", " / ") + "? This is the only way it is ever removed.")) return;
        state.mappings = state.mappings.filter(function (m) { return !(m.itemId === o.mapping.itemId && m.criterionId === o.mapping.criterionId); });
        save(); render();
      });
      li.appendChild(fix);
      ul.appendChild(li);
    });
    p.dangling.forEach(function (d) {
      var li = el("li");
      li.appendChild(el("b", null, "Dangling mapping: "));
      li.appendChild(document.createTextNode("a mapping " + d.reason + "."));
      ul.appendChild(li);
    });
    if (p.duplicates.length) {
      ul.appendChild(el("li", null, p.duplicates.length + " duplicate mapping row(s) were found; each pair counts once, so they cannot inflate the evidence for a criterion."));
    }
    if (p.changed.length) {
      ul.appendChild(el("li", null, p.changed.length + " criterion wording(s) changed at the last import; those criteria stay unverified until someone re-reads them and marks them re-checked in the matrix below."));
    }
    wrap.appendChild(ul);
    box.appendChild(wrap);
  }

  /* ---------- matrix ---------- */

  function evCell(list) {
    var td = el("td", "ev");
    if (!list.length) { td.appendChild(el("span", "none", "none")); return td; }
    list.forEach(function (e, i) {
      if (i) td.appendChild(document.createTextNode("; "));
      var s = el("span", e.confidence === "confirmed" ? null : "prov", e.code + (e.confidence === "confirmed" ? "" : " (prov.)"));
      s.title = e.title;
      td.appendChild(s);
    });
    return td;
  }

  function renderMatrix() {
    $("layout-disclaimer").textContent = " " + M.DISCLAIMER.replace(/^Working layout — not a prescribed form\.\s*/, "");
    var t = $("matrix-table");
    clear(t);
    if (!rep.hasCriteria) {
      t.appendChild(el("caption", "empty", "No criteria imported — there is no matrix to show. An empty matrix would read as full coverage, so none is produced."));
      return;
    }
    var want = $("matrix-filter").value;
    var rows = rep.rows.filter(function (r) {
      if (want === "all") return true;
      if (want === "problem") return r.status !== "covered";
      return r.status === want;
    });
    var thead = el("thead"), hr = el("tr");
    M.COLUMNS.forEach(function (c) { hr.appendChild(el("th", null, c.label)); });
    hr.appendChild(el("th", "noprint", ""));
    thead.appendChild(hr); t.appendChild(thead);
    var tb = el("tbody");
    if (!rows.length) {
      var tr = el("tr"), td = el("td", "empty", "No criterion is in that state.");
      td.colSpan = M.COLUMNS.length + 1;
      tr.appendChild(td); tb.appendChild(tr); t.appendChild(tb);
      return;
    }
    rows.forEach(function (r) {
      var tr = el("tr", "r-" + r.status);
      tr.appendChild(el("td", "code", r.unitCode));
      tr.appendChild(el("td", null, r.unitTitle));
      tr.appendChild(el("td", "code", r.code));
      var txt = el("td", null, r.text);
      if (r.isNew) txt.appendChild(el("span", "badge st-uncovered", " new in " + rep.set.version));
      tr.appendChild(txt);
      var st = el("td");
      st.appendChild(el("span", "badge st-" + r.status, statusLabel(r.status)));
      tr.appendChild(st);
      tr.appendChild(evCell(r.lessons));
      tr.appendChild(evCell(r.assessments));
      tr.appendChild(el("td", "why", r.why));
      var act = el("td", "noprint");
      if (r.textChanged) {
        var b = el("button", "linkbtn", "mark re-checked");
        b.type = "button";
        b.addEventListener("click", function () { C.markRechecked(state.set, r.id); save(); render(); });
        act.appendChild(b);
      }
      tr.appendChild(act);
      tb.appendChild(tr);
    });
    t.appendChild(tb);
  }

  /* ---------- files ---------- */

  function download(name, text, type) {
    var url = URL.createObjectURL(new Blob([text], { type: type }));
    var a = el("a");
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function exportCsv() {
    download("coverage-matrix-working-layout-" + today() + ".csv", M.toCsv(rep, helpers, today()), "text/csv");
  }
  function exportProject() {
    download("curriculum-coverage-project-" + today() + ".json", JSON.stringify(state, null, 2), "application/json");
  }

  function importProject(file) {
    var fr = new FileReader();
    fr.onerror = function () { say($("project-msg"), "That file could not be read.", false); };
    fr.onload = function () {
      var s;
      try { s = JSON.parse(String(fr.result)); }
      catch (e) { say($("project-msg"), "That is not a valid project file (" + e.message + "). Nothing was changed.", false); return; }
      if (!s || typeof s !== "object" || !Array.isArray(s.items) || !Array.isArray(s.mappings)) {
        say($("project-msg"), "That file is not a coverage-mapper project (it has no items and mappings). Nothing was changed.", false);
        return;
      }
      if (!window.confirm("Replace everything currently in this browser with the contents of that file?")) return;
      state = { set: s.set || null, items: s.items, mappings: s.mappings, lastImport: s.lastImport || null };
      save(); render();
      say($("project-msg"), "Loaded " + state.items.length + " items and " + state.mappings.length + " mappings" + (state.set ? " against " + state.set.source + " " + state.set.version : " with no criteria set") + ".", true);
    };
    fr.readAsText(file);
  }

  /* ---------- render ---------- */

  function render() {
    var s = state.set;
    $("set-stamp").textContent = s
      ? s.criteria.length + " criteria · " + s.source + " " + s.version
      : "nothing imported";
    if (s) {
      $("scheme").value = s.scheme;
      if (!$("source").value) $("source").value = s.source;
      if (!$("version").value) $("version").value = s.version;
      if (!$("qualification").value) $("qualification").value = s.qualification || "";
    }
    renderItems();
    renderItemPicker();
    renderMapList();
    renderCoverage();
    renderMatrix();
  }

  /* ---------- wiring ---------- */

  $("btn-import").addEventListener("click", validateImport);
  $("btn-items").addEventListener("click", addItems);
  $("btn-clear-items").addEventListener("click", function () {
    if (!state.items.length) return;
    if (!window.confirm("Remove all " + state.items.length + " items and their " + state.mappings.length + " mappings?")) return;
    state.items = []; state.mappings = [];
    save(); render();
  });
  $("map-item").addEventListener("change", renderMapList);
  $("map-filter").addEventListener("input", renderMapList);
  $("matrix-filter").addEventListener("change", renderMatrix);
  $("btn-csv").addEventListener("click", exportCsv);
  $("btn-print").addEventListener("click", function () { window.print(); });
  $("btn-export").addEventListener("click", exportProject);
  $("file-import").addEventListener("change", function (e) {
    if (e.target.files && e.target.files[0]) importProject(e.target.files[0]);
    e.target.value = "";
  });
  $("btn-reset").addEventListener("click", function () {
    if (!window.confirm("Erase the criteria set, every item and every mapping from this browser? This cannot be undone — download the project file first if you want a copy.")) return;
    state = { set: null, items: [], mappings: [], lastImport: null };
    try { localStorage.removeItem(KEY); } catch (e) { /* nothing saved to remove */ }
    ["criteria-text", "items-text", "source", "version", "qualification"].forEach(function (id) { $(id).value = ""; });
    clear($("criteria-errors")); clear($("items-errors"));
    render();
    say($("project-msg"), "Everything was erased from this browser.", true);
  });

  // A shape example only: the codes and wording are obviously placeholder, so nobody can
  // mistake it for real NOS or TR content. It shows the column order, nothing else.
  $("btn-sample").addEventListener("click", function () {
    $("criteria-text").value = [
      "UNIT-A | Replace with your unit title | PC1 | Replace with the criterion text exactly as printed in your document",
      "UNIT-A | Replace with your unit title | PC2 | Replace with the next criterion text",
      "UNIT-B | Replace with your second unit title | PC1 | Replace with the criterion text"
    ].join("\n");
    $("items-text").value = ["lesson | L1 | Replace with your lesson title", "assessment | A1 | Replace with your assessment item"].join("\n");
    say($("criteria-errors"), "Placeholder shape only — replace every line with your own document's wording before importing. Nothing here is real NOS or TR content.", false);
  });

  load();
  render();
})();
