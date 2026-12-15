/* THE ONE PLACE the affiliation compliance matrix layout is defined.
   On-screen table, printed sheet and CSV export are all rendered from this file, so there
   is exactly one layout to check and change.

   IMPORTANT: this layout is THIS TOOL'S OWN WORKING LAYOUT. It is not a reproduction of
   any prescribed NCVET or TESDA form, and no claim is made that an awarding body accepts
   it. Check it against the current affiliation / programme-registration requirement for
   your scheme before you submit anything. */
(function (root) {
  "use strict";

  var DISCLAIMER =
    "Working layout — not a prescribed form. This matrix is laid out by the Open MSME coverage mapper, " +
    "not copied from an NCVET or TESDA template. Check the column set and wording against the current " +
    "affiliation / programme-registration requirement for your scheme before submitting it.";

  var COLUMNS = [
    { key: "unitCode", label: "Unit / NOS code", cell: function (r) { return r.unitCode; } },
    { key: "unitTitle", label: "Unit / NOS title", cell: function (r) { return r.unitTitle; } },
    { key: "code", label: "Criterion code", cell: function (r) { return r.code; } },
    { key: "text", label: "Performance criterion (as imported)", cell: function (r) { return r.text; } },
    { key: "status", label: "Coverage", cell: function (r, h) { return h.statusLabel(r.status); } },
    { key: "lessons", label: "Lessons mapped", cell: function (r) { return codes(r.lessons); } },
    { key: "assessments", label: "Assessment items mapped", cell: function (r) { return codes(r.assessments); } },
    { key: "why", label: "Basis of this verdict", cell: function (r) { return r.why; } }
  ];

  function codes(list) {
    if (!list || !list.length) return "—";
    return list.map(function (e) {
      return e.code + (e.confidence === "confirmed" ? "" : " (provisional)");
    }).join("; ");
  }

  // Header block that stamps every export with the source document it was judged against.
  function headerLines(rep, generatedAt) {
    var s = rep.set || {};
    return [
      ["Curriculum coverage matrix (working layout — not a prescribed form)"],
      ["Scheme", s.scheme || "—"],
      ["Qualification / programme", s.qualification || "—"],
      ["Criteria source document", s.source || "—"],
      ["Source version / edition", s.version || "—"],
      ["Criteria imported on", s.importedAt || "—"],
      ["Matrix generated on", generatedAt || "—"],
      ["Criteria in this set", String(rep.hasCriteria ? rep.rows.length : 0)],
      ["Fully covered", rep.hasCriteria ? (rep.totals.fullyCovered ? "yes — every criterion covered" : "no") : "not assessed — no criteria imported"],
      ["Open data problems", String(rep.problems.count)],
      [DISCLAIMER],
      []
    ];
  }

  function csvCell(v) {
    var s = String(v === undefined || v === null ? "" : v);
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  function toCsv(rep, helpers, generatedAt) {
    var rows = headerLines(rep, generatedAt).slice();
    if (!rep.hasCriteria) {
      rows.push(["NO CRITERIA IMPORTED — this file contains no coverage judgement."]);
      rows.push([rep.message]);
    } else {
      rows.push(COLUMNS.map(function (c) { return c.label; }));
      rep.rows.forEach(function (r) { rows.push(COLUMNS.map(function (c) { return c.cell(r, helpers); })); });
    }
    if (rep.problems.count) {
      rows.push([]);
      rows.push(["Open data problems — resolve these before relying on the matrix"]);
      rep.problems.orphans.forEach(function (o) { rows.push(["ORPHANED MAPPING", o.item.kind + " " + o.item.code, o.reason]); });
      rep.problems.dangling.forEach(function (d) { rows.push(["DANGLING MAPPING", d.mapping.itemId, d.reason]); });
      rep.problems.duplicates.forEach(function (d) { rows.push(["DUPLICATE MAPPING", d.itemId, d.criterionId]); });
    }
    return rows.map(function (r) { return r.map(csvCell).join(","); }).join("\n") + "\n";
  }

  var api = { DISCLAIMER: DISCLAIMER, COLUMNS: COLUMNS, headerLines: headerLines, toCsv: toCsv };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.MatrixLayout = api;
})(typeof self !== "undefined" ? self : this);
