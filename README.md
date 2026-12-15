# QP-NOS / TR curriculum coverage mapper

Import the performance criteria from **your own** QP-NOS document (India) or TESDA
**Training Regulations** (Philippines), map every lesson and assessment item to them, and
see which criteria are genuinely covered, which are taught but never assessed, and which
are still a gap — instead of re-reading a 60-page PDF and guessing.

Part of the **Open MSME** family of free, single-purpose tools for micro and small
businesses in **India and the Philippines**.

Live tool: <https://sreenivas-sadhu-prabhakara.github.io/qp-nos-tr-curriculum-coverage-mapper/>

## What it does

1. **Import the criteria.** You paste them from the document you hold, four columns
   (`unit code | unit title | criterion code | criterion text`), and you name the source
   document and its version. Every row is validated with its line number; if any row is
   bad, **nothing** is imported.
2. **Add your lessons and assessment items** — `kind | code | title`.
3. **Map** each item to the criteria it delivers or tests. A new mapping starts
   *provisional*; a curriculum head marks it *confirmed* after reading the criterion
   against the content.
4. **Read the coverage.** Per criterion, per unit and overall — with the evidence next to
   every verdict.
5. **Export the compliance matrix** as CSV, or print it, stamped with the source document
   and version it was judged against.

### The five states

| State | Meaning |
|---|---|
| **Gap** | No lesson and no assessment item is mapped to the criterion. |
| **Assessed, not taught** | An assessment item tests it; no lesson delivers it. |
| **Taught, not assessed** | A lesson delivers it; nothing assesses it. |
| **Unverified** | Both sides are mapped but every mapping is still provisional — or the criterion was reworded in a later import, so the judgement was made against the old text. |
| **Covered** | At least one **confirmed** lesson and one **confirmed** assessment item map to it. |

### Re-importing an updated QP or TR

This is the case the tool exists for. When the awarding body publishes a new version, the
tool diffs it against the set you already have and shows you, **before** it commits
anything, how many criteria were added, removed and reworded, and which of your mappings
are affected. Then:

- **No mapping is ever deleted by an import.** A mapping whose criterion is gone from the
  new document becomes an **orphaned mapping** and is listed, loudly, until you deal with
  it yourself. It never just disappears.
- A criterion that is **new** appears as a **gap**, flagged `new in <version>`.
- A criterion whose **wording changed** keeps its mappings but **loses its covered
  status** until a human re-reads it and marks it re-checked.

That is the difference between a useful tool and one that quietly reports last year's
compliance.

## Who it's for

Curriculum heads, programme coordinators and quality staff at skilling providers and TVET
centres who have to demonstrate, criterion by criterion, that their content and assessment
reach the whole qualification.

## The rules it implements

This tool implements **no statutory rate, threshold, fee or deadline**, so there is no
rates file to go stale. What it implements is a set of explicit decision rules, all of
them tested in `test/coverage.test.js`:

| Rule | Where | Why |
|---|---|---|
| A criterion is **Covered** only with ≥1 confirmed lesson **and** ≥1 confirmed assessment mapping | `assets/coverage.js` → `evaluate()` | Taught-but-not-assessed and assessed-but-not-taught are both real affiliation findings, and a provisional guess is not a judgement |
| A criterion whose **text changed** on re-import cannot read Covered | `evaluate()` | The mapping was made against wording that no longer exists |
| Mappings to **removed** criteria become orphans, never deletions | `report()`, `applyImport()` | Silent deletion is how a tool reports last year's compliance |
| A unit reads **100%** only when *every* criterion in it is covered | `pctOf()` | 999 of 1000 must read 99%, never a rounded 100% |
| **Duplicate** mappings count once and are reported | `dedupeMappings()` | A pasted duplicate must not inflate the evidence for a criterion |
| A **parse error** blocks the whole import and names its line | `parseCriteria()`, `parseItems()` | A half-imported compliance document is worse than none |
| **Zero criteria imported** renders as "no criteria imported", never as an empty clean matrix | `report()`, `renderMatrix()` | An empty result that reads "all clear" is the most dangerous failure here |

### Frameworks referenced

**NCVET QP-NOS** (National Council for Vocational Education and Training — Qualification
Pack / National Occupational Standards) in India, and **TESDA Training Regulations** in
the Philippines. These are real framework names and the tool uses them only as labels.

**The tool ships no criteria, no qualification pack, no NOS and no Training Regulation.**
Nothing is seeded from memory, because a performance criterion that *looks* official and
is wrong is far more dangerous than an empty field. The criteria are yours to import, and
the imported set is stamped with the source and version you give it.

### The compliance matrix layout

**The matrix layout is this tool's own working layout.** It is not a reproduction of any
prescribed NCVET or TESDA form, and no claim is made that an awarding body accepts it.
Check the column set and wording against the current affiliation / programme-registration
requirement for your scheme before you submit anything. The layout is defined in exactly
one file — **`assets/matrix-layout.js`** — and the on-screen table, the printed sheet and
the CSV export are all rendered from it, so there is one place to check and one place to
change. The same statement appears in the UI above the matrix and in every CSV export.

## Install and run

A static page: no build step, no dependencies, no network calls. Open `index.html`
directly, or serve the folder:

```sh
python3 -m http.server 20282
```

Then visit <http://localhost:20282/>.

Run the tests (Node 18+, no packages to install):

```sh
node --test
```

## Privacy

**A provider's curriculum is their commercial asset, so none of it is uploaded.** All
parsing, mapping and reporting happens in your browser. The page makes **no network
requests at all** — its `Content-Security-Policy` sets `connect-src 'none'` and restricts
everything else to `'self'`, so there is no origin it could talk to even by accident.

Your project is saved in this browser's local storage on this device. Anyone with access
to that browser profile on that machine can read it. There is no account and no server, so
there is also nothing to sync: another computer, another browser or a cleared cache will
not have your work. Use **Download project file (JSON)** to move or back it up.

## Scope and accuracy — what it does NOT do

- **It does not make anyone compliant, affiliated or registered.** It shows what your own
  mapping says about your own imported criteria. The awarding body decides.
- **It does not read your lesson plans.** It cannot judge whether a lesson genuinely
  delivers a criterion. It records the judgement a human made, keeps the evidence beside
  it, and refuses to show a provisional judgement as a confirmed one.
- **It does not supply criteria.** See above — that is deliberate.
- **It does not know the prescribed affiliation form** for either scheme, and does not
  pretend to. See the matrix-layout note above.
- **It does not quote fees, deadlines, circular numbers or affiliation thresholds.** None
  are built in, because none could be stated with confidence.
- **It does not sync across devices.** One browser, one machine, plus a project file.
- **Percentages are display sugar.** The verdict that matters is per criterion, with its
  evidence. A bare percentage is never the answer the tool gives.

## Related Open MSME tools

- [TESDA UTPRAS programme registration](https://sreenivas-sadhu-prabhakara.github.io/tesda-utpras-program-registration/) — assembling the programme-registration pack itself.
- [TVET competency-based assessment recording](https://sreenivas-sadhu-prabhakara.github.io/tvet-competency-based-assessment/) — recording what each candidate was actually assessed on.

This mapper covers the middle step: whether the content and the assessment items between
them reach every criterion.

MIT licensed.
