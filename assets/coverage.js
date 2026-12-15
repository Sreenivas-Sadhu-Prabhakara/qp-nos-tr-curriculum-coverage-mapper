/* QP-NOS / TR curriculum coverage mapper — pure logic (no DOM, no network, no storage).
   Loaded by the page as a plain script (window.Coverage) and by `node --test` via require().

   The criteria set is ALWAYS imported by the operator. This file ships no criteria, no
   qualification codes and no thresholds: an authoritative-looking wrong performance
   criterion is worse than an empty tool, so there is nothing seeded to be wrong. */
(function (root) {
  "use strict";

  var LESSON = "lesson";
  var ASSESSMENT = "assessment";

  // Status order is also the display/severity order, worst first.
  var STATUSES = [
    { code: "uncovered", label: "Gap", tone: "bad" },
    { code: "assessment-only", label: "Assessed, not taught", tone: "bad" },
    { code: "lesson-only", label: "Taught, not assessed", tone: "warn" },
    { code: "unverified", label: "Unverified", tone: "warn" },
    { code: "covered", label: "Covered", tone: "ok" }
  ];

  function norm(s) { return String(s === undefined || s === null ? "" : s).replace(/\s+/g, " ").trim(); }
  function lower(s) { return norm(s).toLowerCase(); }

  /* ---------- delimited-text parsing ----------
     Providers paste from a spreadsheet (tab), a CSV export (comma) or a hand-typed
     pipe table. Quoted fields are RFC4180-style so criterion text may contain the
     delimiter or a line break. */

  function countOutsideQuotes(line, d) {
    var n = 0, q = false;
    for (var i = 0; i < line.length; i++) {
      var ch = line[i];
      if (ch === '"') { q = !q; continue; }
      if (!q && ch === d) n++;
    }
    return n;
  }

  function detectDelimiter(text) {
    var lines = String(text || "").split(/\r?\n/);
    var first = "";
    for (var i = 0; i < lines.length; i++) { if (norm(lines[i])) { first = lines[i]; break; } }
    var best = null, bestN = 0;
    ["\t", "|", ","].forEach(function (d) {
      var n = countOutsideQuotes(first, d);
      if (n > bestN) { bestN = n; best = d; }
    });
    return best || ",";
  }

  // -> { delimiter, rows: [{ line, cells: [] }], errors: [{ line, reason }] }
  function parseDelimited(text, delimiter) {
    var src = String(text || "").replace(/\r\n?/g, "\n");
    var d = delimiter || detectDelimiter(src);
    var rows = [], errors = [];
    var cells = [], cur = "", q = false, line = 1, rowLine = 1, started = false;

    function endCell() { cells.push(cur); cur = ""; }
    function endRow() {
      endCell();
      var blank = cells.every(function (c) { return norm(c) === ""; });
      if (!blank) rows.push({ line: rowLine, cells: cells.map(norm) });
      cells = []; started = false;
    }

    for (var i = 0; i < src.length; i++) {
      var ch = src[i];
      if (!started) { rowLine = line; started = true; }
      if (q) {
        if (ch === '"') {
          if (src[i + 1] === '"') { cur += '"'; i++; } else { q = false; }
        } else { if (ch === "\n") line++; cur += ch; }
        continue;
      }
      if (ch === '"') { q = true; continue; }
      if (ch === d) { endCell(); continue; }
      if (ch === "\n") { endRow(); line++; continue; }
      cur += ch;
    }
    if (q) errors.push({ line: rowLine, reason: 'Unclosed " quote — the paste ends inside a quoted field.' });
    if (started || cells.length || cur !== "") endRow();
    return { delimiter: d, rows: rows, errors: errors };
  }

  /* ---------- criteria import ----------
     Columns: unit code | unit title | criterion code | criterion text [| element]
     A criterion's identity is unitCode::criterionCode — that is what mappings point at,
     so a mapping survives a re-import exactly when its criterion code survives. */

  function criterionId(unitCode, code) { return norm(unitCode) + "::" + norm(code); }

  var CRITERIA_COLUMNS = ["unit code", "unit title", "criterion code", "criterion text", "element"];

  function looksLikeHeader(cells) {
    return lower(cells[0]) === "unit code" || lower(cells[0]) === "unit" || lower(cells[0]) === "nos code";
  }

  // -> { units, criteria, errors }   errors are fatal: a partial import of a compliance
  // document is worse than no import, so the caller must refuse while errors is non-empty.
  function parseCriteria(text) {
    var p = parseDelimited(text);
    var errors = p.errors.slice();
    var units = [], unitByCode = {}, seen = {}, criteria = [];

    p.rows.forEach(function (row, idx) {
      if (idx === 0 && looksLikeHeader(row.cells)) return;
      var c = row.cells;
      if (c.length < 4) {
        errors.push({ line: row.line, reason: "needs 4 columns (unit code, unit title, criterion code, criterion text) — found " + c.length });
        return;
      }
      var unitCode = c[0], unitTitle = c[1], code = c[2], textVal = c[3], element = c.length > 4 ? c[4] : "";
      var missing = [];
      if (!unitCode) missing.push("unit code");
      if (!unitTitle) missing.push("unit title");
      if (!code) missing.push("criterion code");
      if (!textVal) missing.push("criterion text");
      if (missing.length) {
        errors.push({ line: row.line, reason: "empty " + missing.join(", ") });
        return;
      }
      var id = criterionId(unitCode, code);
      if (seen[id]) {
        errors.push({ line: row.line, reason: "duplicate criterion " + code + " in unit " + unitCode + " (first seen on line " + seen[id] + ")" });
        return;
      }
      seen[id] = row.line;
      var u = unitByCode[unitCode];
      if (!u) {
        u = { code: unitCode, title: unitTitle, criteriaIds: [] };
        unitByCode[unitCode] = u;
        units.push(u);
      } else if (u.title !== unitTitle) {
        errors.push({ line: row.line, reason: 'unit ' + unitCode + ' already has the title "' + u.title + '" — two different titles for one unit code usually means the paste is damaged' });
        return;
      }
      u.criteriaIds.push(id);
      criteria.push({ id: id, unitCode: unitCode, unitTitle: unitTitle, code: code, text: textVal, element: element });
    });

    if (!errors.length && !criteria.length) {
      errors.push({ line: 0, reason: "nothing to import — no criterion rows were found in the pasted text" });
    }
    return { units: units, criteria: criteria, errors: errors };
  }

  // Build an importable set. source + version are mandatory: an unstamped criteria set
  // cannot be audited later, and "which version of the QP is this?" is the whole question.
  function buildSet(input) {
    var scheme = norm(input && input.scheme) || "QP-NOS";
    var source = norm(input && input.source);
    var version = norm(input && input.version);
    var errors = [];
    if (!source) errors.push({ line: 0, reason: "name the source document (e.g. the QP reference or TR title you are importing from) — the imported set is stamped with it" });
    if (!version) errors.push({ line: 0, reason: "give the version or edition of that document" });
    var parsed = parseCriteria(input && input.text);
    errors = errors.concat(parsed.errors);
    if (errors.length) return { ok: false, errors: errors, set: null };
    return {
      ok: true,
      errors: [],
      set: {
        scheme: scheme,
        source: source,
        version: version,
        qualification: norm(input && input.qualification),
        importedAt: norm(input && input.importedAt),
        units: parsed.units,
        criteria: parsed.criteria
      }
    };
  }

  /* ---------- curriculum items ----------
     Columns: kind | code | title.  kind is lesson or assessment. */

  var KINDS = {
    lesson: LESSON, l: LESSON, session: LESSON, module: LESSON, content: LESSON,
    assessment: ASSESSMENT, a: ASSESSMENT, item: ASSESSMENT, question: ASSESSMENT, task: ASSESSMENT
  };

  function itemId(kind, code) { return (kind === LESSON ? "L" : "A") + "::" + norm(code); }

  function parseItems(text) {
    var p = parseDelimited(text);
    var errors = p.errors.slice();
    var items = [], seen = {};
    p.rows.forEach(function (row, idx) {
      if (idx === 0 && (lower(row.cells[0]) === "kind" || lower(row.cells[0]) === "type")) return;
      var c = row.cells;
      if (c.length < 3) {
        errors.push({ line: row.line, reason: "needs 3 columns (kind, code, title) — found " + c.length });
        return;
      }
      var kind = KINDS[lower(c[0])];
      if (!kind) {
        errors.push({ line: row.line, reason: 'kind "' + c[0] + '" is not understood — use lesson or assessment' });
        return;
      }
      if (!c[1] || !c[2]) {
        errors.push({ line: row.line, reason: "empty " + (!c[1] ? "code" : "title") });
        return;
      }
      var id = itemId(kind, c[1]);
      if (seen[id]) {
        errors.push({ line: row.line, reason: "duplicate " + kind + " code " + c[1] + " (first seen on line " + seen[id] + ")" });
        return;
      }
      seen[id] = row.line;
      items.push({ id: id, kind: kind, code: c[1], title: c[2] });
    });
    if (!errors.length && !items.length) errors.push({ line: 0, reason: "nothing to import — no lesson or assessment rows were found" });
    return { items: items, errors: errors };
  }

  /* ---------- mappings ---------- */

  function mappingKey(m) { return m.itemId + "\u0000" + m.criterionId; }

  // Same item mapped to the same criterion twice is a data-entry duplicate: it is counted
  // once, and reported, so it can never inflate an evidence count.
  function dedupeMappings(mappings) {
    var out = [], dups = [], kept = {}, firstIndex = {};
    (mappings || []).forEach(function (m, i) {
      var k = mappingKey(m);
      var confidence = m.confidence === "confirmed" ? "confirmed" : "provisional";
      if (!kept[k]) {
        firstIndex[k] = i;
        kept[k] = { itemId: m.itemId, criterionId: m.criterionId, confidence: confidence, note: norm(m.note) };
        out.push(kept[k]);
        return;
      }
      // A confirmed duplicate upgrades the kept row; never silently downgrade a confirmation.
      if (confidence === "confirmed") kept[k].confidence = "confirmed";
      dups.push({ itemId: m.itemId, criterionId: m.criterionId, firstIndex: firstIndex[k], index: i });
    });
    return { mappings: out, duplicates: dups };
  }

  /* ---------- coverage report ---------- */

  function emptyCounts() {
    var c = {};
    STATUSES.forEach(function (s) { c[s.code] = 0; });
    return c;
  }

  function evidenceOf(list) {
    return list.map(function (x) {
      return { itemId: x.item.id, kind: x.item.kind, code: x.item.code, title: x.item.title, confidence: x.mapping.confidence, note: x.mapping.note };
    });
  }

  function isConfirmed(x) { return x.mapping.confidence === "confirmed"; }

  function evaluate(criterion, maps, version) {
    var lessons = maps.filter(function (x) { return x.item.kind === LESSON; });
    var assessments = maps.filter(function (x) { return x.item.kind === ASSESSMENT; });
    var confL = lessons.filter(isConfirmed).length;
    var confA = assessments.filter(isConfirmed).length;
    var status, why;

    if (!lessons.length && !assessments.length) {
      status = "uncovered";
      why = criterion.isNew
        ? "Gap: this criterion is new in " + (version || "this version") + " and nothing is mapped to it yet."
        : "Gap: no lesson and no assessment item is mapped to this criterion.";
    } else if (!assessments.length) {
      status = "lesson-only";
      why = "Partial: " + lessons.length + " lesson(s) deliver this criterion but no assessment item is mapped to it, so there is no evidence a candidate can perform it.";
    } else if (!lessons.length) {
      status = "assessment-only";
      why = "Partial: " + assessments.length + " assessment item(s) test this criterion but no lesson is mapped to it, so it is assessed without being taught.";
    } else if (!confL || !confA) {
      status = "unverified";
      why = "Unverified: " + (!confL ? "no lesson mapping" : "no assessment mapping") + " for this criterion has been confirmed — every one is still marked provisional.";
    } else {
      status = "covered";
      why = "Covered: " + confL + " confirmed lesson(s) and " + confA + " confirmed assessment item(s) map to this criterion.";
    }

    // A re-import that changed the wording invalidates the judgement, not the mapping:
    // the mapping stays, the green does not.
    if (status === "covered" && criterion.textChanged) {
      status = "unverified";
      why = "Re-check: the wording of this criterion changed in " + (version || "the latest import") +
        ", so its " + maps.length + " existing mapping(s) were made against the old wording. " + why;
    }

    return {
      id: criterion.id, unitCode: criterion.unitCode, unitTitle: criterion.unitTitle,
      code: criterion.code, text: criterion.text, element: criterion.element || "",
      isNew: !!criterion.isNew, textChanged: !!criterion.textChanged,
      status: status, why: why,
      lessons: evidenceOf(lessons), assessments: evidenceOf(assessments),
      confirmedLessons: confL, confirmedAssessments: confA
    };
  }

  // Percent is display sugar only. It is pinned to 99 unless EVERY criterion in the unit
  // is covered, so 999 of 1000 can never round up and read as a complete unit.
  function pctOf(covered, total, fullyCovered) {
    if (!total) return null;
    if (fullyCovered) return 100;
    return Math.min(99, Math.floor(covered * 100 / total));
  }

  function rollUp(rows) {
    var counts = emptyCounts();
    rows.forEach(function (r) { counts[r.status]++; });
    var total = rows.length;
    var fully = total > 0 && counts.covered === total;
    return { total: total, counts: counts, fullyCovered: fully, coveredPct: pctOf(counts.covered, total, fully) };
  }

  /* state = { set, items, mappings } ; set may be null before the first import. */
  function report(state) {
    var set = (state && state.set) || null;
    var items = (state && state.items) || [];
    var rawMappings = (state && state.mappings) || [];

    var itemById = {};
    items.forEach(function (i) { itemById[i.id] = i; });
    var critById = {};
    var criteria = (set && set.criteria) || [];
    criteria.forEach(function (c) { critById[c.id] = c; });

    var ded = dedupeMappings(rawMappings);
    var byCriterion = {}, orphans = [], dangling = [];

    ded.mappings.forEach(function (m) {
      var item = itemById[m.itemId];
      if (!item) {
        dangling.push({ mapping: m, reason: "maps from a curriculum item that is not in this project (" + m.itemId + ")" });
        return;
      }
      var c = critById[m.criterionId];
      if (!c) {
        orphans.push({ mapping: m, item: item, criterionId: m.criterionId,
          reason: set
            ? "maps to criterion " + m.criterionId.replace("::", " / ") + ", which is not in " + set.source + " " + set.version
            : "maps to criterion " + m.criterionId.replace("::", " / ") + ", but no criteria are imported" });
        return;
      }
      (byCriterion[c.id] = byCriterion[c.id] || []).push({ mapping: m, item: item, criterion: c });
    });

    var problems = {
      orphans: orphans, duplicates: ded.duplicates, dangling: dangling,
      changed: criteria.filter(function (c) { return c.textChanged; }).map(function (c) { return c.id; }),
      count: orphans.length + ded.duplicates.length + dangling.length
    };

    // The dangerous case: nothing imported must never render as an empty, clean matrix.
    if (!criteria.length) {
      return {
        hasCriteria: false,
        state: "no-criteria",
        message: set
          ? "The imported set " + set.source + " " + set.version + " contains no criteria — coverage cannot be assessed."
          : "No criteria imported — coverage cannot be assessed. Import the QP-NOS performance criteria or TR competency criteria first.",
        set: set, units: [], rows: [],
        totals: { total: 0, counts: emptyCounts(), fullyCovered: false, coveredPct: null },
        problems: problems, itemCount: items.length, mappingCount: ded.mappings.length
      };
    }

    var rows = criteria.map(function (c) { return evaluate(c, byCriterion[c.id] || [], set.version); });
    var rowById = {};
    rows.forEach(function (r) { rowById[r.id] = r; });

    var units = (set.units || []).map(function (u) {
      var urows = u.criteriaIds.map(function (id) { return rowById[id]; }).filter(Boolean);
      var r = rollUp(urows);
      return { code: u.code, title: u.title, rows: urows, total: r.total, counts: r.counts, fullyCovered: r.fullyCovered, coveredPct: r.coveredPct };
    });

    return {
      hasCriteria: true,
      state: "ok",
      message: "",
      set: set, units: units, rows: rows,
      totals: rollUp(rows),
      problems: problems, itemCount: items.length, mappingCount: ded.mappings.length
    };
  }

  /* ---------- re-import ----------
     The point of this tool: when the provider imports an updated QP or TR, criteria that
     disappeared must surface as ORPHANED mappings, not vanish, and criteria that were
     added must appear as uncovered. Nothing here deletes a mapping. */

  function diffSets(oldSet, newSet) {
    var before = {}, after = {};
    ((oldSet && oldSet.criteria) || []).forEach(function (c) { before[c.id] = c; });
    ((newSet && newSet.criteria) || []).forEach(function (c) { after[c.id] = c; });
    var added = [], removed = [], changed = [], unchanged = [];
    Object.keys(after).forEach(function (id) {
      if (!before[id]) { added.push(id); return; }
      if (before[id].text !== after[id].text) changed.push({ id: id, before: before[id].text, after: after[id].text });
      else unchanged.push(id);
    });
    Object.keys(before).forEach(function (id) { if (!after[id]) removed.push(id); });
    added.sort(); removed.sort(); unchanged.sort();
    changed.sort(function (a, b) { return a.id < b.id ? -1 : a.id > b.id ? 1 : 0; });
    return { added: added, removed: removed, changed: changed, unchanged: unchanged };
  }

  // Which existing mappings the import would strand, and which criteria would need re-checking.
  function importImpact(state, newSet) {
    var d = diffSets(state && state.set, newSet);
    var gone = {};
    d.removed.forEach(function (id) { gone[id] = true; });
    var touched = {};
    d.changed.forEach(function (c) { touched[c.id] = true; });
    var ms = ((state && state.mappings) || []);
    return {
      diff: d,
      orphaned: ms.filter(function (m) { return gone[m.criterionId]; }),
      needRecheck: ms.filter(function (m) { return touched[m.criterionId]; }),
      firstImport: !(state && state.set)
    };
  }

  // Returns the new state. Mappings are carried over untouched; the flags that force the
  // operator to look again live on the criteria.
  function applyImport(state, newSet) {
    var impact = importImpact(state, newSet);
    var isNew = {}, changedText = {};
    if (!impact.firstImport) {
      impact.diff.added.forEach(function (id) { isNew[id] = true; });
      impact.diff.changed.forEach(function (c) { changedText[c.id] = true; });
    }
    var set = {
      scheme: newSet.scheme, source: newSet.source, version: newSet.version,
      qualification: newSet.qualification, importedAt: newSet.importedAt,
      units: newSet.units.map(function (u) { return { code: u.code, title: u.title, criteriaIds: u.criteriaIds.slice() }; }),
      criteria: newSet.criteria.map(function (c) {
        return { id: c.id, unitCode: c.unitCode, unitTitle: c.unitTitle, code: c.code, text: c.text,
          element: c.element, isNew: !!isNew[c.id], textChanged: !!changedText[c.id] };
      })
    };
    return {
      set: set,
      items: ((state && state.items) || []).slice(),
      mappings: ((state && state.mappings) || []).slice(),
      lastImport: {
        at: newSet.importedAt, from: state && state.set ? state.set.source + " " + state.set.version : "",
        to: set.source + " " + set.version,
        added: impact.diff.added.length, removed: impact.diff.removed.length,
        changed: impact.diff.changed.length, orphaned: impact.orphaned.length
      }
    };
  }

  // Clear the "wording changed" flag once a human has re-read the criterion.
  function markRechecked(set, criterionId_) {
    if (!set) return set;
    set.criteria.forEach(function (c) { if (c.id === criterionId_) { c.textChanged = false; c.isNew = false; } });
    return set;
  }

  function statusMeta(code) {
    for (var i = 0; i < STATUSES.length; i++) if (STATUSES[i].code === code) return STATUSES[i];
    return { code: code, label: code, tone: "warn" };
  }

  var api = {
    LESSON: LESSON, ASSESSMENT: ASSESSMENT, STATUSES: STATUSES, CRITERIA_COLUMNS: CRITERIA_COLUMNS,
    norm: norm, detectDelimiter: detectDelimiter, parseDelimited: parseDelimited,
    criterionId: criterionId, itemId: itemId, parseCriteria: parseCriteria, buildSet: buildSet,
    parseItems: parseItems, dedupeMappings: dedupeMappings, pctOf: pctOf,
    report: report, diffSets: diffSets, importImpact: importImpact, applyImport: applyImport,
    markRechecked: markRechecked, statusMeta: statusMeta
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Coverage = api;
})(typeof self !== "undefined" ? self : this);
