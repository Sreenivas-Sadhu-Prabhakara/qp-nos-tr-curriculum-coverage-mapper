"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const C = require("../assets/coverage.js");
const M = require("../assets/matrix-layout.js");

const helpers = { statusLabel: (s) => C.statusMeta(s).label };

// --- fixtures -------------------------------------------------------------
// Criterion text here is invented placeholder wording for TESTS ONLY. The tool ships no
// criteria: a provider imports their own QP-NOS or TR document.
const CRIT_TEXT = [
  "U1|Unit one|PC1|do the first thing",
  "U1|Unit one|PC2|do the second thing",
  "U2|Unit two|PC1|do another thing"
].join("\n");

function setOf(text, version) {
  const r = C.buildSet({ scheme: "QP-NOS", source: "Test source doc", version: version || "1.0", text, importedAt: "2026-01-01" });
  assert.equal(r.errors.length, 0, JSON.stringify(r.errors));
  return r.set;
}

const ITEMS = C.parseItems(["lesson|L1|Lesson one", "lesson|L2|Lesson two", "assessment|A1|Practical demo"].join("\n"));
const map = (itemId, criterionId, confidence) => ({ itemId, criterionId, confidence: confidence || "confirmed" });
const L1 = C.itemId("lesson", "L1"), L2 = C.itemId("lesson", "L2"), A1 = C.itemId("assessment", "A1");
const U1PC1 = C.criterionId("U1", "PC1"), U1PC2 = C.criterionId("U1", "PC2"), U2PC1 = C.criterionId("U2", "PC1");

test("fixtures parse cleanly", () => {
  assert.equal(ITEMS.errors.length, 0, JSON.stringify(ITEMS.errors));
  assert.equal(ITEMS.items.length, 3);
  assert.equal(setOf(CRIT_TEXT).criteria.length, 3);
  assert.equal(setOf(CRIT_TEXT).units.length, 2);
});

// --- delimited parsing ----------------------------------------------------

test("delimiter detection and quoted fields", () => {
  assert.equal(C.detectDelimiter("a|b|c|d"), "|");
  assert.equal(C.detectDelimiter("a\tb\tc\td"), "\t");
  assert.equal(C.detectDelimiter("a,b,c,d"), ",");
  const p = C.parseDelimited('U1,Unit one,PC1,"measure, record and report"\n');
  assert.equal(p.rows.length, 1);
  assert.deepEqual(p.rows[0].cells, ["U1", "Unit one", "PC1", "measure, record and report"]);
  const nl = C.parseDelimited('U1,Unit one,PC1,"line one\nline two"');
  assert.equal(nl.rows[0].cells[3], "line one line two");
  const esc = C.parseDelimited('U1,Unit one,PC1,"she said ""go"""');
  assert.equal(esc.rows[0].cells[3], 'she said "go"');
});

test("an unclosed quote is a loud error, not a silent truncation", () => {
  const p = C.parseDelimited('U1,Unit one,PC1,"never closed');
  assert.equal(p.errors.length, 1);
  assert.match(p.errors[0].reason, /Unclosed/);
});

// --- criteria import: every bad row is reported with its line number -------

test("parseCriteria rejects bad rows table-driven", () => {
  const cases = [
    { name: "too few columns", text: "U1|Unit one|PC1", match: /needs 4 columns/ },
    { name: "empty criterion text", text: "U1|Unit one|PC1|", match: /needs 4 columns|empty criterion text/ },
    { name: "empty unit code", text: "|Unit one|PC1|do a thing", match: /empty unit code/ },
    { name: "duplicate criterion", text: "U1|Unit one|PC1|a thing\nU1|Unit one|PC1|a thing again", match: /duplicate criterion PC1/ },
    { name: "two titles for one unit code", text: "U1|Unit one|PC1|a thing\nU1|Unit ONE renamed|PC2|another", match: /already has the title/ },
    { name: "nothing at all", text: "   \n\n", match: /nothing to import/ }
  ];
  for (const c of cases) {
    const r = C.parseCriteria(c.text);
    assert.ok(r.errors.length >= 1, c.name + ": expected an error");
    assert.match(r.errors.map((e) => e.reason).join(" | "), c.match, c.name);
  }
});

test("header row is skipped, element column is optional", () => {
  const r = C.parseCriteria("Unit code|Unit title|Criterion code|Criterion text|Element\nU1|Unit one|PC1|a thing|E1");
  assert.equal(r.errors.length, 0);
  assert.equal(r.criteria.length, 1);
  assert.equal(r.criteria[0].element, "E1");
});

test("buildSet demands a named source and a version", () => {
  const noSource = C.buildSet({ text: CRIT_TEXT, version: "1.0" });
  assert.equal(noSource.ok, false);
  assert.match(noSource.errors[0].reason, /name the source document/);
  const noVersion = C.buildSet({ text: CRIT_TEXT, source: "QP ref" });
  assert.equal(noVersion.ok, false);
  assert.match(noVersion.errors.map((e) => e.reason).join(" "), /version or edition/);
  const ok = C.buildSet({ text: CRIT_TEXT, source: "QP ref", version: "3.0" });
  assert.equal(ok.ok, true);
  assert.equal(ok.set.source, "QP ref");
  assert.equal(ok.set.version, "3.0");
});

// --- item import ----------------------------------------------------------

test("parseItems table-driven", () => {
  const cases = [
    { text: "lesson|L1|Title", ok: true },
    { text: "Assessment|A1|Title", ok: true },
    { text: "quiz|Q1|Title", ok: false, match: /is not understood/ },
    { text: "lesson|L1|One\nlesson|L1|Two", ok: false, match: /duplicate lesson code L1/ },
    { text: "lesson|L1", ok: false, match: /needs 3 columns/ },
    { text: "lesson||Title", ok: false, match: /empty code/ }
  ];
  for (const c of cases) {
    const r = C.parseItems(c.text);
    if (c.ok) assert.equal(r.errors.length, 0, c.text + ": " + JSON.stringify(r.errors));
    else assert.match(r.errors.map((e) => e.reason).join(" | "), c.match, c.text);
  }
  // A lesson and an assessment may share a code; they get distinct ids.
  const both = C.parseItems("lesson|1|Lesson one\nassessment|1|Item one");
  assert.equal(both.errors.length, 0);
  assert.notEqual(both.items[0].id, both.items[1].id);
});

// --- the dangerous case: nothing imported ---------------------------------

test("zero criteria imported never reads as coverage", () => {
  const emptySet = { scheme: "QP-NOS", source: "Empty doc", version: "1.0", units: [], criteria: [] };
  for (const state of [
    { set: null, items: [], mappings: [] },
    { set: null, items: ITEMS.items, mappings: [map(L1, U1PC1)] },
    { set: emptySet, items: ITEMS.items, mappings: [map(L1, U1PC1)] }
  ]) {
    const rep = C.report(state);
    assert.equal(rep.hasCriteria, false);
    assert.equal(rep.state, "no-criteria");
    assert.match(rep.message, /no criteria/i);
    assert.equal(rep.rows.length, 0);
    assert.equal(rep.units.length, 0);
    assert.equal(rep.totals.fullyCovered, false, "an empty set must never be fully covered");
    assert.equal(rep.totals.coveredPct, null, "an empty set has no percentage, not 100%");
    assert.equal(rep.totals.counts.covered, 0);
    // Mappings made before/without an import are stranded, not quietly accepted.
    if (state.mappings.length) assert.equal(rep.problems.orphans.length, 1);
    // The export says so too, rather than shipping a clean empty matrix.
    const csv = M.toCsv(rep, helpers, "2026-01-02");
    assert.match(csv, /NO CRITERIA IMPORTED/);
    assert.match(csv, /not assessed — no criteria imported/);
  }
});

test("a criteria set with rows but no mappings is all gaps, not all clear", () => {
  const rep = C.report({ set: setOf(CRIT_TEXT), items: ITEMS.items, mappings: [] });
  assert.equal(rep.hasCriteria, true);
  assert.equal(rep.totals.counts.uncovered, 3);
  assert.equal(rep.totals.counts.covered, 0);
  assert.equal(rep.totals.fullyCovered, false);
  assert.equal(rep.totals.coveredPct, 0);
  rep.rows.forEach((r) => assert.match(r.why, /^Gap: no lesson and no assessment item/));
});

// --- per-criterion status table -------------------------------------------

test("criterion status table-driven", () => {
  const cases = [
    { name: "nothing mapped", mappings: [], status: "uncovered", why: /^Gap:/ },
    { name: "lesson only", mappings: [map(L1, U1PC1)], status: "lesson-only", why: /no assessment item is mapped/ },
    { name: "assessment only", mappings: [map(A1, U1PC1)], status: "assessment-only", why: /assessed without being taught/ },
    { name: "both but all provisional", mappings: [map(L1, U1PC1, "provisional"), map(A1, U1PC1, "provisional")], status: "unverified", why: /still marked provisional/ },
    { name: "lesson confirmed, assessment provisional", mappings: [map(L1, U1PC1), map(A1, U1PC1, "provisional")], status: "unverified", why: /no assessment mapping/ },
    { name: "assessment confirmed, lesson provisional", mappings: [map(L1, U1PC1, "provisional"), map(A1, U1PC1)], status: "unverified", why: /no lesson mapping/ },
    { name: "both confirmed", mappings: [map(L1, U1PC1), map(A1, U1PC1)], status: "covered", why: /^Covered: 1 confirmed lesson/ }
  ];
  for (const c of cases) {
    const rep = C.report({ set: setOf(CRIT_TEXT), items: ITEMS.items, mappings: c.mappings });
    const row = rep.rows.find((r) => r.id === U1PC1);
    assert.equal(row.status, c.status, c.name);
    assert.match(row.why, c.why, c.name);
    // Trap 10: a verdict always carries the evidence it rests on.
    assert.equal(row.lessons.length + row.assessments.length, c.mappings.length, c.name + ": evidence count");
  }
});

test("a provisional mapping is never the same verdict as a confirmed one", () => {
  const prov = C.report({ set: setOf(CRIT_TEXT), items: ITEMS.items, mappings: [map(L1, U1PC1, "provisional"), map(A1, U1PC1, "provisional")] });
  const conf = C.report({ set: setOf(CRIT_TEXT), items: ITEMS.items, mappings: [map(L1, U1PC1), map(A1, U1PC1)] });
  assert.notEqual(prov.rows.find((r) => r.id === U1PC1).status, conf.rows.find((r) => r.id === U1PC1).status);
  assert.equal(C.statusMeta("unverified").tone, "warn");
  assert.equal(C.statusMeta("covered").tone, "ok");
});

test("evidence names each lesson and item with its confidence", () => {
  const rep = C.report({ set: setOf(CRIT_TEXT), items: ITEMS.items, mappings: [map(L1, U1PC1), map(L2, U1PC1, "provisional"), map(A1, U1PC1)] });
  const row = rep.rows.find((r) => r.id === U1PC1);
  assert.deepEqual(row.lessons.map((e) => e.code + ":" + e.confidence), ["L1:confirmed", "L2:provisional"]);
  assert.deepEqual(row.assessments.map((e) => e.code), ["A1"]);
  assert.equal(row.confirmedLessons, 1);
  assert.equal(row.confirmedAssessments, 1);
  assert.equal(row.status, "covered");
});

// --- duplicates and dangling ----------------------------------------------

test("duplicate mappings are counted once and reported", () => {
  const rep = C.report({ set: setOf(CRIT_TEXT), items: ITEMS.items,
    mappings: [map(L1, U1PC1), map(L1, U1PC1), map(L1, U1PC1), map(A1, U1PC1)] });
  const row = rep.rows.find((r) => r.id === U1PC1);
  assert.equal(row.lessons.length, 1, "three identical rows are one piece of evidence");
  assert.match(row.why, /1 confirmed lesson/);
  assert.equal(rep.problems.duplicates.length, 2);
  assert.equal(rep.mappingCount, 2);
});

test("a duplicate can upgrade provisional to confirmed but never downgrade", () => {
  const up = C.dedupeMappings([map(L1, U1PC1, "provisional"), map(L1, U1PC1, "confirmed")]);
  assert.equal(up.mappings[0].confidence, "confirmed");
  const down = C.dedupeMappings([map(L1, U1PC1, "confirmed"), map(L1, U1PC1, "provisional")]);
  assert.equal(down.mappings[0].confidence, "confirmed");
});

test("a mapping from an unknown item is reported, not counted as evidence", () => {
  const rep = C.report({ set: setOf(CRIT_TEXT), items: ITEMS.items, mappings: [map("L::ghost", U1PC1), map(A1, U1PC1)] });
  assert.equal(rep.problems.dangling.length, 1);
  assert.equal(rep.rows.find((r) => r.id === U1PC1).status, "assessment-only");
});

// --- re-import: the real edge case ----------------------------------------

const V2_TEXT = [
  "U1|Unit one|PC1|do the first thing",           // unchanged
  "U1|Unit one|PC3|a brand new criterion",        // added  (PC2 removed)
  "U2|Unit two|PC1|do another thing, reworded"    // text changed
].join("\n");

test("diffSets reports added, removed, changed and unchanged", () => {
  const d = C.diffSets(setOf(CRIT_TEXT), setOf(V2_TEXT, "2.0"));
  assert.deepEqual(d.added, [C.criterionId("U1", "PC3")]);
  assert.deepEqual(d.removed, [U1PC2]);
  assert.deepEqual(d.changed.map((c) => c.id), [U2PC1]);
  assert.deepEqual(d.unchanged, [U1PC1]);
});

test("re-import strands mappings to removed criteria instead of deleting them", () => {
  const before = { set: setOf(CRIT_TEXT), items: ITEMS.items,
    mappings: [map(L1, U1PC1), map(A1, U1PC1), map(L2, U1PC2), map(A1, U1PC2), map(L1, U2PC1), map(A1, U2PC1)] };
  assert.equal(C.report(before).totals.counts.covered, 3);
  assert.equal(C.report(before).totals.fullyCovered, true);

  const v2 = setOf(V2_TEXT, "2.0");
  const impact = C.importImpact(before, v2);
  assert.equal(impact.firstImport, false);
  assert.equal(impact.orphaned.length, 2, "both PC2 mappings would be stranded");
  assert.equal(impact.needRecheck.length, 2, "both U2/PC1 mappings were made against the old wording");

  const after = C.applyImport(before, v2);
  assert.equal(after.mappings.length, before.mappings.length, "no mapping is ever deleted by an import");

  const rep = C.report(after);
  // Stranded mappings surface loudly rather than vanishing.
  assert.equal(rep.problems.orphans.length, 2);
  rep.problems.orphans.forEach((o) => assert.match(o.reason, /which is not in Test source doc 2\.0/));
  // A newly added criterion is a gap, not silently covered.
  const added = rep.rows.find((r) => r.id === C.criterionId("U1", "PC3"));
  assert.equal(added.status, "uncovered");
  assert.equal(added.isNew, true);
  assert.match(added.why, /new in 2\.0/);
  // A reworded criterion loses its green even though its mappings are intact.
  const reworded = rep.rows.find((r) => r.id === U2PC1);
  assert.equal(reworded.textChanged, true);
  assert.equal(reworded.status, "unverified");
  assert.match(reworded.why, /wording of this criterion changed in 2\.0/);
  assert.equal(reworded.lessons.length + reworded.assessments.length, 2, "the evidence is still there");
  // So last year's "100% covered" cannot be reported as this year's.
  assert.equal(rep.totals.fullyCovered, false);
  assert.notEqual(rep.totals.coveredPct, 100);
  assert.equal(rep.problems.changed.length, 1);
});

test("marking a reworded criterion re-checked restores the verdict", () => {
  const after = C.applyImport({ set: setOf(CRIT_TEXT), items: ITEMS.items, mappings: [map(L1, U2PC1), map(A1, U2PC1)] }, setOf(V2_TEXT, "2.0"));
  assert.equal(C.report(after).rows.find((r) => r.id === U2PC1).status, "unverified");
  C.markRechecked(after.set, U2PC1);
  assert.equal(C.report(after).rows.find((r) => r.id === U2PC1).status, "covered");
});

test("the first import flags nothing as new", () => {
  const first = C.applyImport({ set: null, items: [], mappings: [] }, setOf(CRIT_TEXT));
  assert.equal(first.set.criteria.every((c) => !c.isNew && !c.textChanged), true);
  assert.equal(first.lastImport.from, "");
});

// --- unit roll-up and the 99 / 100 boundary -------------------------------

function bigSet(n) {
  const lines = [];
  for (let i = 1; i <= n; i++) lines.push("U1|Unit one|PC" + i + "|criterion " + i);
  return setOf(lines.join("\n"));
}

test("a unit shows 100% only when every criterion is covered", () => {
  const cases = [
    { total: 100, covered: 100, pct: 100, fully: true },
    { total: 100, covered: 99, pct: 99, fully: false },
    { total: 1000, covered: 999, pct: 99, fully: false },   // floor(99.9) must not read 100
    { total: 3, covered: 2, pct: 66, fully: false },
    { total: 1, covered: 0, pct: 0, fully: false },
    { total: 1, covered: 1, pct: 100, fully: true }
  ];
  for (const c of cases) {
    const set = bigSet(c.total);
    const mappings = [];
    for (let i = 1; i <= c.covered; i++) {
      mappings.push(map(L1, C.criterionId("U1", "PC" + i)));
      mappings.push(map(A1, C.criterionId("U1", "PC" + i)));
    }
    const rep = C.report({ set, items: ITEMS.items, mappings });
    const label = c.covered + "/" + c.total;
    assert.equal(rep.units[0].coveredPct, c.pct, label + " pct");
    assert.equal(rep.units[0].fullyCovered, c.fully, label + " fullyCovered");
    assert.equal(rep.totals.coveredPct, c.pct, label + " overall pct");
    assert.equal(rep.units[0].counts.covered, c.covered, label + " count");
  }
});

test("pctOf never returns 100 for an incomplete unit", () => {
  assert.equal(C.pctOf(999, 1000, false), 99);
  assert.equal(C.pctOf(1000, 1000, true), 100);
  assert.equal(C.pctOf(0, 0, false), null);
  assert.equal(C.pctOf(0, 0, true), null);
});

test("roll-up is per unit, and one bad unit does not hide behind a good one", () => {
  const rep = C.report({ set: setOf(CRIT_TEXT), items: ITEMS.items,
    mappings: [map(L1, U1PC1), map(A1, U1PC1), map(L1, U1PC2), map(A1, U1PC2)] });
  const u1 = rep.units.find((u) => u.code === "U1");
  const u2 = rep.units.find((u) => u.code === "U2");
  assert.equal(u1.fullyCovered, true);
  assert.equal(u1.coveredPct, 100);
  assert.equal(u2.fullyCovered, false);
  assert.equal(u2.coveredPct, 0);
  assert.equal(rep.totals.fullyCovered, false);
});

// --- the exported matrix --------------------------------------------------

test("the CSV matrix carries the source stamp, the verdict basis and the disclaimer", () => {
  const rep = C.report({ set: setOf(CRIT_TEXT, "3.0"), items: ITEMS.items, mappings: [map(L1, U1PC1), map(A1, U1PC1)] });
  const csv = M.toCsv(rep, helpers, "2026-02-03");
  assert.match(csv, /Test source doc/);
  assert.match(csv, /Source version \/ edition,3\.0/);
  assert.match(csv, /Matrix generated on,2026-02-03/);
  assert.match(csv, /not copied from an NCVET or TESDA template/);
  assert.match(csv, /Basis of this verdict/);
  assert.match(csv, /Covered: 1 confirmed lesson/);
  assert.match(csv, /Gap: no lesson and no assessment/);
  assert.equal(M.COLUMNS.length, 8);
});

test("CSV quoting survives commas and quotes in criterion text", () => {
  const set = setOf('U1|Unit one|PC1|"measure, record and report"');
  const csv = M.toCsv(C.report({ set, items: [], mappings: [] }), helpers, "2026-02-03");
  assert.match(csv, /"measure, record and report"/);
});

test("open data problems are appended to the export, not dropped", () => {
  const after = C.applyImport({ set: setOf(CRIT_TEXT), items: ITEMS.items, mappings: [map(L1, U1PC2)] }, setOf(V2_TEXT, "2.0"));
  const csv = M.toCsv(C.report(after), helpers, "2026-02-03");
  assert.match(csv, /ORPHANED MAPPING/);
  assert.match(csv, /Open data problems,1/);
});
