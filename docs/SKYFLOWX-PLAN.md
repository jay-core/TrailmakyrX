# SkyFlowX into TrailmakyrX: implementation plan

**Status (2026-11-21):** plan agreed. All 21 open questions are answered (section 8), and the decisions are recorded in [ROADMAP.md](ROADMAP.md).

**What may start:**
- Categories **A** (decide and show) and **B** (prerequisite TrailmakyrX fixes) may start now.
- Categories **C to F** implement SkyFlowX requirements. They start only after "Skyflow execute!" ([SKYFLOWX-TASK.md](SKYFLOWX-TASK.md), status line; the bundle's EP-020).
- No product code has changed for this plan.

**Where the detail lives:** the full reading notes are kept with the specification bundle in the private SkyFlowX repository (`plan/`):
- `ui-impact.tsv`: one row per UI-facing requirement;
- `reading-notes-2.md`: the bundle, section by section;
- `trailmakyrx-reading.md`: the TrailmakyrX code and TEST-SUITE, file by file, with "→" lines for where SkyFlowX lands.

## 1. Where the code lives

**Split:**
- **The Rust program `skyflowx`** is developed in the private SkyFlowX repository, with its ledger, specification and tests (EP-100, SB-150).
- **The TrailmakyrX side** lives in this repository: the link, the tab, the results views, the contracts and the stand-in used by the tests.
- TrailmakyrX ships the built `skyflowx` binary, one per platform (SB-010).
- Licensed-standard material, including the own-words MISRA C++:2023 table that RUL-850 asks for, stays in the private repository only. This repository holds rule IDs and own-words checks, never licensed text ([ROADMAP.md](ROADMAP.md), 2026-10-30).

## 2. What the bundle is

- **Files:** 731, matching MANIFEST.sha256 (730 of 730 hashes OK; the 731st is the manifest itself).
- **Content:** 656 requirements (537 MUST, 89 SHOULD, 30 MAY), 1096 laws, 38 decisions and 247 review amendments.
  - By release: R1 423, R2 53, R3 116, R4 5, R5 59.
- **The program:** one Rust program, `skyflowx`. It reaches Clang 23.1.x through a small C++ layer with a C ABI, bundles z3, and has a C99 target runtime (SB-010, SB-020, SDD Part A).
- **What TrailmakyrX sees:**
  - the 24 SB requirements;
  - the FND-180 data contracts;
  - the FND-140 store;
  - SARIF (FND-160);
  - the FND-300 report model.
  - The GUI is out of the bundle's scope (FND-180), so every screen is TrailmakyrX's own design (D-034(c), SB-240).
- **Integrity, checked by script (none of the bundle's code was run):**
  - baseline 1.0.0 plus the 247 patches equals `sources/` byte for byte;
  - SRD, SVP, SDD and Traceability agree with the index;
  - all 656 per-requirement files agree with the index and the master.

## 3. Decisions (the user's words in quotes)

### 3.1 Link, shape and scope
| # | Decision | Overrides or adds to |
|---|---|---|
| U1 | Local link: TrailmakyrX main starts `skyflowx` as a child process and speaks JSON-RPC 2.0 over its stdio pipes with LSP framing. No local socket or port ("Pipe only"). | Narrows FND-142's "HTTP or a local socket" option. |
| U2 | Keep the standalone CLI. | Confirms ARC-092. |
| U3 | Remote analysis on the user's own machine ("Yes over SSH"): the same JSON-RPC through `ssh host skyflowx --stdio`, with content-hash sync, mapped compile paths, runs resumable by RunId and atomic results. No server of its own, no CI vendor. | SB-170 and EP-130 (no network): the analysis itself stays network-free; only the editor-to-machine SSH link crosses a network (Q4). |
| U4 | No separate `skyflowx` GUI; views stay in TrailmakyrX. | Confirms FND-180. |
| U5 | HTML reports in the "same look", "as well as light mode for printing". | New: TrailmakyrX has dark tokens only (styles.css:14–48; `html.hc` is high contrast, not light). |
| U6 | "SkyFlowX is always optional … the TrailmakyrX engine is always running. So on init only." | Overrides SB-130's keystroke and save triggers (Q5). |
| U7 | Edits are absorbed at the next Init: "only what changed, plus the mix of existing results and new one … behave as if a full run was made". | FND-130, UA-180, ARC-061; proven by LAW-FND-130a/b and LAW-ARC-061b. A full run happens only when the model changes (toolchain, flags, rules, tool version). |
| U8 | "no comments needed": the EP-090 `SFX-REQ:` header is dropped. Traceability goes in the ledger; justifications for unsafe blocks sit outside the code. | C1 |

### 3.2 Implementation language
| # | Decision |
|---|---|
| L1 | Rust is the one main implementation language for the analyser. No second general language is added: alternatives replace, they do not add. |
| L2 | Only the independent certificate checker (VER-090) may use a separate, proof-backed language. Lean 4 is the slight preference (already on the roadmap; it compiles to C). Rocq extracted to OCaml is the alternative. Decided at F4 (qualification). |
| L3 | Before the L2 choice, MC/DC coverage support for Rust and for the checker's language is checked, because VER-090 requires full MC/DC of the checker. Not yet checked. |
| L4 | L1–L3 affect nothing in categories A and B; the language matters from D1. |

## 4. Where every requirement lands

### 4.1 All 656, by component (counts from requirements-index.json; release assignment re-derived from assignments.json, 656 of 656)

| Component | R1 | R2 | R3 | R4 | R5 | All | Lands in | TrailmakyrX UI sees it as |
|---|---|---|---|---|---|---|---|---|
| PROCESS (EP) | 18 | | | | | 18 | the SkyFlowX repository's process: ledger, tags, commits | nothing (C1, C2) |
| FOUNDATION (X, ARC, MK, UA, CM) | 146 | 4 | 9 | | 6 | 165 | skyflowx | labels, budgets, Can't tell reasons, fingerprint, exact percentages (CM-018/500) |
| INTEGRATION (SB) | 24 | | | | | 24 | TrailmakyrX main and renderer, and skyflowx | 4.2 |
| SFX-S1 front end (FE, IR) | 50 | | | | 2 | 52 | skyflowx | per-file "can't analyse" (FE-700); a θ mismatch is a configuration error (FE-010) |
| SFX-S2 rules (RUL) | 36 | | | | 3 | 39 | skyflowx | findings, Standards view, suppressions and deviations (RUL-500..550) |
| SFX-S3 metrics | 23 | | | | 2 | 25 | skyflowx | metric values on the card; thresholds |
| SFX-S4 graphs | 19 | | | | | 19 | skyflowx | call graph, unreachable functions (IR-340); duplicates D8 |
| SFX-S5 data flow | 40 | | | | 1 | 41 | skyflowx | witnesses on the flow; DF-810 replaces pairs; DF-380 W·R |
| SFX-S6 information flow | 1 | | 8 | | | 9 | skyflowx | a value's journey (D12) |
| SFX-S7 deep semantics | | | 71 | | 23 | 94 | skyflowx | proven / possible / can't tell per operation |
| SFX-S8 cross-reference | 2 | | | | | 2 | skyflowx | nothing new; clangd keeps navigation |
| SFX-S9 coverage | | 31 | | | 7 | 38 | skyflowx | coverage as light, MC/DC marks, exclusions editor |
| SFX-S10 target runtime | | 2 | | | 1 | 3 | skyflowx's C library | none |
| SFX-S11 unit testing | | 16 | 7 | | 3 | 26 | skyflowx | a tests view (not designed) |
| SFX-S12 concurrency | | | 5 | | 10 | 15 | skyflowx | races on the flow; task model (D13) |
| SFX-S13 traceability, compliance | | | 14 | | | 14 | skyflowx | Standards view, trace view |
| SFX-S14 findings and reports | 41 | | 1 | 1 | 1 | 44 | skyflowx store and reports; TrailmakyrX draws them | 4.3 |
| SFX-S15 qualification | 23 | | 1 | 4 | | 28 | skyflowx harness | none |
| **Total** | 423 | 53 | 116 | 5 | 59 | **656** | | |

### 4.2 The 24 binding requirements
Every SB requirement has a row in `ui-impact.tsv`. Four points from the full reading:
- **SB-010:** the client reuses the LSP framing of `src/main/lsp.ts`, but not its stop. `stop()` (`lsp.ts:237–248`) sends the terminate signal once (line 244), drops its exit listener and never kills (TEST-SUITE P3.P.4), while the `skyflowx` client must end its child within Tq = 5 s (P3.P.1/2). That is prerequisite B2.
- **SB-040:** `src/main/datadir.ts:57` DATA_SUBDIRS gains `skyflowx`, and TEST-SUITE P6 M7 then measures it. The project key is `sha1(root)` truncated to 12 characters, the key already used for the compile database (`lsp.ts:103`) (Q1).
- **SB-130:** overridden by U6.
- **SB-240:** the join key is settled by reading. A Run row's `key` is `${uri}#${selectionRange.start.line}` (`src/renderer/lib/flow.ts:39`). A SkyFlowX function lands on a row when `skyflowx` reports the file and the 0-based line of the function's name. Functions made by macros and templates need the spelling location; this is tested on ThreadX before it is relied on.

### 4.3 The 44 SFX-S14 requirements
- **FND-300:** the report stylesheet is generated at build time from the `styles.css` `:root` tokens and the classes the report uses, with one light token set for print, following the `html.hc` pattern. There is one generated copy, never a hand-kept one (D15).
- **FND-230:** reviewer dispositions are stored by `skyflowx` and set from the card.
- **FND-302:** the report header shows the profile, the project inputs at default, and the completeness block.

### 4.4 One state vocabulary (Q2)
SB-080's five states are the single vocabulary for every view:

| State | When |
|---|---|
| Violation (proven) | a confirmed or exact finding |
| Possible, with the path | an imprecise result, with its path |
| Can't tell, with the reason | budget, unsupported construct, guessed flags, failed file, or self-check; the reason is never empty |
| Deviation | accepted with a recorded justification (RUL-520) |
| Pass | proved, or exact with no finding |

- Today's three grades (proved, possible, unknown) map onto these states.
- The tab's `proven · possible` counts (ROADMAP 2026-11-04) count the first two states.
- Each state's ink and colour is settled by mock-up first (A2).

## 5. The UI: where each piece mounts (read in full; `trailmakyrx-reading.md` has the line references)

| UI piece | Mounts on | Reused | New |
|---|---|---|---|
| Tab, page | `page` signal `'editor' \| 'flow'` (store.ts:22) gains `'skyflowx'`; Header.tsx:27–28 | header pivot (`.pivot`) | page component |
| Button states: not started / running / ready `3 · 12` / stale / stopped; Init; ON \| OFF = cancel (CM-470) | header or tab | ROADMAP 2026-11-04 design | state machine in a new lib store, one owner (P1.D6) |
| Progress | its own tab and status only; the five-part load bar (TEST-SUITE P5.B) is unchanged (Q12) | `.lbar` style | |
| Results page: Summary, Along the run, Assurance, Standards, Map, Print, Export | new small components (P1.D10.7: at most 400 lines each) | `.set`-style tabs; `.ibx` sections | lists capped and scrollable (P5.T.2, P5.T.7); counts link to lists (FND-306); exact percentages (CM-018/500) |
| Metro | the row notes column `.mnotes` (Sequence.tsx:912–928) via metroRow notes; the findings chip and popup (771–785); band facts with `g-<grade>` (984–995); spine canvas (624–647); Skyline (1126–1212); legend `.mkeys` (811) | `mchip`, `.sfndl`, `path()`/onpath dimming for witness paths | state tones (4.4); one mount line per place |
| Grid | row and column heads `.grh`/`.gch` (a state class like `lv`/`dim`), cell marks `em.gm`, legend row 2, `gtop` counts, a W·R arrow kind in row 3 (lane routing reused) | class pattern (styles.css:775–785) | state classes |
| Card | a new `Sec t="SkyFlowX"` after "notes" (StepPreview.tsx:281–285); the footer source line names SkyFlowX and the fingerprint | `.ibx .sec`, `.kv` | disposition controls (FND-230) |
| Editor code pane | FND-190 location marks in CodeMirror | `.cm-lintRange-*` pattern | |
| Permission and set-up window: θ probes (VER-060, C13), compiler permission (SB-060) | `.cwin` (styles.css:350–394) | CompilerWindow | live output (ROADMAP 2026-11-04, U.13) |
| Settings: profile, project inputs PI-01..09 (default vs supplied), rule enable and level, budgets, taint configuration, MC/DC variant | the settings page `.set` | `.ctl`, toggles, choices | the project file of Q18 |
| Reports, HTML and print | generated stylesheet (D15) | | light token set (U5) |
| Preview pane (editor) | unchanged | | none |

Rules for every piece:
- nothing reads "none" or "passing" unless the state is Pass (SB-090); otherwise it reads "not checked" with a reason;
- every sentence shows its code range on hover (P5.T.4) and is a template the user confirms once (P2.C.3);
- placement is generic and measured ([UI-GENERALIZATION.md](UI-GENERALIZATION.md) rules 1–8);
- new overlays get named `--z-…` tokens (P5.S.1);
- no information out of reach: growing lists scroll, and cut labels show their full text on hover (ROADMAP 2026-11-12).

## 6. Release order: categories from quickest to longest

Every release obeys these rules:
- It is small enough to test in one or two days.
- SkyFlowX is optional and runs on Init only (U6). With SkyFlowX off or missing, every existing screen, fact and smoke verdict is byte-identical to before (integrity standard, ROADMAP 2026-11-09; SB-200).
- Its tests are written first and shown failing, then passing (TEST-SUITE R13). The full suite runs afterwards, unchanged. New units go into TEST-SUITE only with the user's yes.
- Visual pieces are mocked up first, in the app's own look and with real data.
- Commits are made as Jatin Aggarwal with the no-reply email. In the SkyFlowX repository, commit messages begin with requirement IDs (EP-090, Q8); this repository keeps plain messages.
- Each release states "checked n of N" and what was not checked.
- Categories C to F start only after "Skyflow execute!". Categories A and B may start now.

### A. Decide and show (hours to a day each; no product code)
| # | Release | Ships | How the user tests it | Size |
|---|---|---|---|---|
| A1 | Decisions recorded | this plan; the decisions in ROADMAP.md | reads the diff | hours |
| A2 | Mock-ups | PNGs: tab and button states; the ink and colour of the five states (4.4); metro, grid and card with findings; results page; report in dark and in light print | approves or corrects each | 1 day |
| A3 | Test-suite additions | F45, a SkyFlowX finding fact; `skyflowx` as a P3.P child kind with W, D and R instances; the approved SkyFlowX mock-ups in the P5 contract; an Init-with-SkyFlowX action once per round in Table P6-1 (Q13); `cargo test` in the P4 tool list | approves the text (TEST-SUITE §8) | 1 day |

### B. Prerequisite fixes in TrailmakyrX (half a day to a day each; 1.2.x patches; chosen in Q14; B1 found already fixed on 2026-11-21)
| # | Fix | Why first |
|---|---|---|
| B1 | **already fixed, nothing to do:** `release.yml` has no `continue-on-error` (checked 2026-11-21); fix G1 landed in c2657f4 with the guard test `src/tests/release.test.ts`. The plan first quoted TEST-SUITE P4.C.1, written before that fix | every SkyFlowX test drop relies on failing tests stopping a release |
| B2 | the child stop sends TERM once and never KILL (`src/main/lsp.ts` `stop()`, lines 237–248, the signal at 244; P3.P.4) | the `skyflowx` client reuses this path |
| B3 | a 'pair' finding is labelled "result unused" (`src/shared/flowseq.ts:421`) | SkyFlowX labels go beside it; check docs/UI-INVENTORY.md first in case it is already listed |
| B4 | the grid's "cross a file" percentage rounds 199/200 to 100% (GridView.tsx:314) | one percentage rule for the whole app: never 100% unless nothing is open (CM-018/500) |

### C. The TrailmakyrX side against a stand-in `skyflowx` (1–2 days each)
The stand-in is a small test fixture that speaks SB-030 with canned results. It lives with the tests, and the shipped build never contains it (R10). Each release lets the user press Init and see the stand-in's results in the real UI.

| # | Release | Changes | Keeps unchanged | Check |
|---|---|---|---|---|
| C1 | Contracts | `src/shared/skyflowx-contracts.ts` (types only, P1-3): SB-030 messages, SB-070 labels, SB-080 states, SB-100 fingerprint, FND-010 fields; validators at the boundary (P1.D9.2.b) | everything | unit tests on valid and invalid messages |
| C2 | The link | `src/main/skyflowx/` process manager: start, cancel, crash → a quiet SB-200 note, ended within Tq; `data/skyflowx/<project>/`; preload `sfx` group; IPC handlers that check their arguments (P1.D1.6) | clangd and the other engines | P3.P.1/2/4 and P3.W.1–4 instances; kill mid-run and the editor carries on (LAW-SB-010a) |
| C3 | Tab, button and states | the A2 mock-up built: states, fingerprint, OFF = cancel with the last complete results kept | flow and editor pages | P5 units at every size; P5.R.4 placement rules |
| C4 | Results page v1 | list, counts, filters, exact percentages, counts linking to lists, sorted by a total order (P1.D8) | flow views | P5.T, the P5.R.1 ladder up to 5,000 findings |
| C5 | Findings on metro, grid and card | the join key (4.2), state chips, card section, legend items, a twin findings list | today's findings and notes, exactly, when SkyFlowX is off | smoke scenarios byte-equal with SkyFlowX off; P5.C.5 inks; P5.T.4 hovers |
| C6 | Kept results and staleness | reading `results.db` in main via `node:sqlite`, bounded and off the main loop's critical path (P3.B.2, Tm 100 ms); refusal on fingerprint change (P2.I.6); "as last time"; edits mark affected functions stale (the refreshChanged logic, flowstore.ts:359–381) | the kept flow picture | P3.D.2/3 crash and full-disk units; P3.R.2 damaged `results.db` |
| C7 | One source at a time (Q9) | per piece (dropped results, races, pairs) a switch decides whose findings are shown, labelled with their source; the other source feeds only the comparison report until switch-over | TrailmakyrX's own findings | P2.S8 traps keep their verdicts |

### D. The `skyflowx` program's skeleton (2–5 days each; in the SkyFlowX repository)
| # | Release | Ships | Size |
|---|---|---|---|
| D1 | `skyflowx --stdio` | the Cargo workspace; the SB-030 surface; fingerprint; a deterministic run that says "not checked: no analysis yet" for every function (never Pass); built into TrailmakyrX's `tools/` by `src/build/package.mjs`; notices (SB-160); no vendor names in its strings (SB-180); LEDGER.json, ISSUES.md, `spec/` and `tests/` layout (EP-100, SB-150). It replaces the stand-in. | 3–5 days, mostly the toolchain on 3 systems |
| D2 | SSH remote (U3) | `ssh host skyflowx --stdio`; content-hash sync; path mapping; resumable runs | 3–5 days |
| D3 | HTML reports, same look and light print (U5, D15) | the generated stylesheet; the report writer for the first report kinds; TrailmakyrX's own layout, no look-alikes (Q15e) | 3–5 days |
| D4 | SARIF 2.1.0 export (FND-160) | once findings exist | 1–2 days |

### E. First real analyses (1–4 weeks each; each switch-over passes every P2.S8 trap the old piece passed)
| # | Release | Ships | Size |
|---|---|---|---|
| E1 | Clang front end through the C++ layer (LLVM 23.1.x) | per file, analysed or incomplete with reasons (FE-700); θ set-up in the permission window (C13, VER-060); host Clang as the only target until `targets.csv` is supplied (Q15h) | 2–3 weeks; linking LLVM on 3 systems is the risk |
| E2 | Foundations by dependency closure | the X, ARC, MK, UA and CM requirements the next slices depend on: determinism (SB-110) with byte-identical results on macOS arm64, Windows x64 and Linux x64 (Q15d), work-unit budgets (RV-102), lattices | alongside E1, ongoing |
| E3 | Metrics (S3) | v(G), NPATH and others on the card, replacing its regex loop count (D10) | 1–2 weeks after E1 |
| E4 | First rules (S2) | the decidable rules of MISRA C:2023 (Q15a); suppressions and deviations in the project file (Q18) | about 2 weeks |
| E5 | Leaks, use after free, double free (DF-810) | switch-over of pairs (D4) | 2–3 weeks |
| E6 | Lockset races (DF-360) with a task-model draft from TrailmakyrX's thread and ISR detection (D13); fixed priority on one core only (Q15f) | switch-over of races; P2.S8.T12/T13 then pass | 2–3 weeks |
| E7 | Store and incremental re-analysis equal to a full run (U7; FND-130, UA-180, ARC-061) | needed before large projects | 2–4 weeks; can start after E3 |
| E8 | W·R data coupling in the grid (DF-380, D11) | | 1–2 weeks |

Validation projects: ThreadX and RTEMS, fetched per run and deleted after testing with the user's yes (Q15i).

### F. Multi-week to months (the bundle's R2–R5)
| # | Area | Size |
|---|---|---|
| F1 | Deep semantics S7 (94 requirements, z3): proven / possible / can't tell per operation | months |
| F2 | Coverage S9/S10: instrumentation, C99 runtime, masking MC/DC (Q15c), T7 builds on targets | weeks to months |
| F3 | Unit testing S11, traceability and compliance S13 (Standards view, GEP/GRP editors), information flow S6 | weeks each |
| F4 | Qualification kit S15 aimed at DO-178C Level A (Q15b); the first qualified workflow is S2, S9 and S7 (Q16); the certificate checker's language (L2, L3); independence is an open gap (Q17) | weeks |
| F5 | Extended analyses (file 13, R5); none move earlier (Q15g) | months |
| F6 | Lean 4 proofs of the core theorems, after R1 (Q20) | later |

**Release gates:**
- The bundle's own release gate (VER-016) applies to its releases R1 to R5. The missing gate item 5 in SVP A.5 is taken from VER-016 and recorded in the ledger (Q11).
- The quick test drops above are TrailmakyrX pre-releases with SkyFlowX marked preview. They claim no SOUND or EXACT result beyond what their own tests passed. SkyFlowX R-tags are made only when VER-016 passes (Q10).

## 7. Conflicts and duplicates

| # | Bundle | TrailmakyrX | Status |
|---|---|---|---|
| C1 | EP-090 `SFX-REQ:` comment headers; SDP unsafe blocks with "safety comments" | no-comments rule (ROADMAP 2026-11-08) | resolved (U8) |
| C2 | EP-090: commit messages begin with requirement IDs | plain commit messages | resolved: SkyFlowX repository only (Q8) |
| C3 | EP-130 / SB-170: no network | U3 SSH | resolved: the analysis stays offline; only the SSH link crosses a network (Q4) |
| C4 | SB-130: keystroke and save triggers | U6 Init only | resolved (Q5) |
| C5 | SB-040 / SB-210 / D-034(a): `data/index/<project>.db` and a "trailmakyrx-clangd fact extractor" | none exists in `src` (searched) | the bundle's statement is not true of the code; the key is settled by Q1 |
| C6 | FND-142: HTTP or a local socket | U1 | resolved |
| C7 | FND-310 "Reference counterpart" columns | SB-180 | check that templates carry none |
| C8 | ROADMAP 2026-10-31: Lean 4 theorems | not in the bundle | resolved: a later item after R1 (Q20) |
| C9 | VER-175: profiles named after vendors | SB-180: no vendor names anywhere | resolved: neutral names; any vendor mapping stays outside the product (Q6) |
| C10 | RUL-850: a 179-row MISRA C++:2023 table | never copy licensed text (ROADMAP 2026-10-30) | resolved: the own-words table lives in the private SkyFlowX repository only (Q7) |
| C11 | RUL-550 statuses vs FND-150 statuses vs the ROADMAP 2026-11-05 Standards words | | three vocabularies, one owner (D9); the states follow 4.4 |
| C12 | D-029 vs VER-080 mutation thresholds | | D-029 governs (EP-050); the ledger records it |
| C13 | VER-060 θ probes build with the user's compiler vs SB-050 "never builds" | | resolved as a separate set-up step with permission, outside T0–T6 |
| C14 | SDD A.4 "z3 per-query timeout" vs RV-023 / CM-032 resource limits | | follow RV-023/CM-032; the SDD sentence is stale |
| C15 | SVP A.5 gate list skips item 5 | | resolved: taken from VER-016 (Q11) |
| C16 | SB-080 has five states | FLOW-DESIGN §5b: three inks (proved, possible, unknown); colour budget: amber is now only, teal repetition, red risk (P5.C.1, P5.C.5) | resolved: five states (4.4); inks by mock-up (A2) |
| C17 | budgets in deterministic work units, no wall clock (RV-102) | P3.W.2: every wait has a limit | not a contradiction: the budget decides results; a wall-clock limit on the pipe only ends a stuck link as "can't tell: link stopped" |
| C18 | SB-190: side by side, then switch per piece | alternatives replace, they do not add | resolved: one source shown per piece at a time (Q9) |
| C19 | VER-016 / SVP A.5 release gates; SCMP tags `skyflowx-<release>-<version>` | a test drop every one or two days | resolved: quick drops are TrailmakyrX pre-releases (Q10) |
| C20 | RUL-520, VER-176, ARC-012: deviations, suppressions and project inputs; SB-040: skyflowx never writes in the project | ROADMAP 2026-11-04: results only in the data folder | resolved: results stay in the data folder; these user decisions live in one file the user chooses in the project, written only by TrailmakyrX on the user's action, and only read by skyflowx (Q18) |
| G1 | SB-220 has no law and no statement test | | audit only; noted for the ledger |
| D1 | SB-080 states | FLOW-DESIGN §8 grades; `Fact.grade` and `Finding.grade` (flowseq.ts:363, 506) | one vocabulary (4.4) |
| D2 | FND-060/070 history | flowalign.ts alignChange | different objects; both stay, each with one owner |
| D3 | FND-240 verified fixes | the repair engine | one apply UI |
| D4 | DF-360 / DF-810 | flowseq.ts:531–587, flowpairs.ts | one source at a time until switch-over (C18) |
| D5 | TASK S14 canvas/WebGL | ROADMAP 2026-11-02 | resolved in the bundle |
| D6 | ARC-016 build variants | the flow's settings chip (flowstore.ts:215–238) | one variant list |
| D7 | ARC-022 entry points | findEntries (flow.ts:55–72), entries.ts | one source |
| D8 | IR-200 call graph | flow.ts crawl, flowrun.ts walkRun | TypeScript owns it until switch-over |
| D9 | C11's three status vocabularies | | one owner |
| D10 | MET loop and complexity counts | metrofacts.ts:215 counts loops by regex | MET owns after E3 |
| D11 | DF-380 sound W·R coupling | ROADMAP 2026-11-09 W·R plan (pointers not followed) | one owner, different promises |
| D12 | DF-300 information flow | flowwatch.ts journey | TypeScript owns until switch-over |
| D13 | AI-550 task model | THREAD_START (flowrun.ts:35), ISR detection (flow.ts:51–52) | TrailmakyrX pre-fills a draft; the user confirms; skyflowx owns it |
| D14 | TST-250 / EXT-250 change impact | "What a change does" (alignChange) | both stay, cross-linked |
| D15 | FND-300 report look | styles.css | one generated stylesheet, never two hand copies |
| D16 | P2.L library tables of threads, locks, allocation and noreturn | both engines need them | after switch-over skyflowx owns them; TrailmakyrX reads them through the contract (Q19) |

## 8. Answers (2026-11-21)

| Q | Question | Answer |
|---|---|---|
| 1 | Project key for `data/skyflowx/<project>/` | `sha1(root)` truncated to 12, as `lsp.ts:103` |
| 2 | One state vocabulary | SB-080's five states (4.4); inks by mock-up |
| 3 | Where the plan lives | this file; decisions in ROADMAP.md |
| 4 | Network | the analysis stays offline; only the SSH link crosses a network |
| 5 | Init only | recorded as overriding SB-130 |
| 6 | Profile names | neutral; vendor mapping outside the product |
| 7 | RUL-850 table | private SkyFlowX repository only |
| 8 | Requirement IDs in commit messages | SkyFlowX repository only |
| 9 | Side by side | one source shown per piece; the other only in the comparison report |
| 10 | Quick drops | TrailmakyrX pre-releases, SkyFlowX marked preview; R-tags only when VER-016 passes |
| 11 | Release gate item 5 | taken from VER-016 |
| 12 | Progress | the SkyFlowX tab only; load bar unchanged |
| 13 | Table P6-1 | an Init-with-SkyFlowX action once per round |
| 14 | Prerequisite fixes | B1–B4 chosen; B1 was found already fixed (c2657f4), so B2–B4 remain |
| 15 | First targets | MISRA C:2023; DO-178C Level A; masking MC/DC; identical results on macOS arm64, Windows x64, Linux x64; fixed priority on one core; TrailmakyrX's own report layout; no file-13 analysis before R5; host Clang until the user supplies `targets.csv`; ThreadX and RTEMS as validation projects |
| 16 | First qualified workflow | S2 rules, S9 coverage, S7 semantics |
| 17 | Independence (VER-090) | deferred and recorded as an open gap; no independence claim until a second person or a qualified tool is named |
| 18 | Where deviations, suppressions and project inputs live | one file the user chooses in the project, written only by TrailmakyrX on the user's action |
| 19 | Library tables after switch-over | skyflowx owns them |
| 20 | Lean 4 theorems | a later item after R1 |
| 21 | What may start | A and B now; C–F after "Skyflow execute!" |
| — | Where the code lives | split (section 1) |
| — | Implementation language | L1–L4 (3.2) |

## 9. Examined (for the plan as first drafted)

**Bundle: 731 of 731 files examined.**
- **Read in full (9):**
  - README.md;
  - the master, all 16,001 lines except Part 4, which was checked equal to requirements-index.json by script, 656 of 656 rows;
  - SDP, SCMP, SQAP, TQP and the User-Inputs Guide;
  - `tools/build_spec.py` and `sources/tools/build_spec.py`: byte-identical, 985 of 985 lines read, not run.
- **Unique text read, generated text checked by script (4):** SRD, SDD, SVP and Traceability. Each one's lines not in the master were read; the generated blocks were compared with the index (headings, metadata, laws, generators, release tables, Traceability §1–5); Traceability §6 was read.
- **Machine files checked by script (4):** MANIFEST.sha256 (730 of 730 hashes); requirements-index.json (the source of every comparison); review-patches.json (247 patches, Part 1b equal; the 3 created files checked by size and hash); assignments.json (114 rules reproduce all 656 assignments).
- **Read through the master (30):** the 29 `sources/specs` .md files and one tool-mapping file. Every line is in the master, by line comparison.
- **Checked by script (28):** baseline-1.0.0. Baseline plus the patches equals `sources/` byte for byte.
- **Checked by script (656):** `skyflowx/spec/*.md`. Header tables equal the index; every block hashes to `block_sha256` and is in the master verbatim once generator-added lines are removed; every amendment section holds its D and RV blocks.

**TrailmakyrX docs: 5 of 5 read in full.** SKYFLOWX-TASK, ROADMAP, FLOW-DESIGN, UI-GENERALIZATION, and TEST-SUITE (1,734 of 1,734 lines).

**TrailmakyrX code: 14 of 14 files read in full.**
- Renderer: App.tsx, Flow.tsx, Sequence.tsx, GridView.tsx, StepPreview.tsx, Preview.tsx, styles.css.
- Engine: flowrun.ts, flowseq.ts, flowfacts.ts, flowpairs.ts, metrofacts.ts.
- lib: flow.ts and flowstore.ts.
- **Read only at the lines cited:** lsp.ts (outline; lines 10, 103, 145, 182, 239); preload.ts:66 and 113; datadir.ts:57; main.ts:53–54; store.ts:22; Header.tsx:27–28; fetch-clangd.ts:8; package.json:45 (Electron 45.0.0); release.yml line 49, as quoted by TEST-SUITE P4.C.1, not opened.
- **Not read:** gridmodel.ts, gridlinks.ts, flowalign.ts, flowwatch.ts, junctions.ts, flowcore.ts, entries.ts; SettingChip, CompareChip, LoadBar, SeqCode, Card; lib/preview.ts, seqtext.ts, runmarks.ts, smoke.ts, probe.ts; docs/UI-INVENTORY.md and docs/READING-FINDINGS.md. The mount points in section 5 do not depend on them, except that B3 must be checked against UI-INVENTORY first.

**Verified:** the hashes and script comparisons above; `CLANGD_VERSION` = 23.1.0; no `data/index` and no `trailmakyrx-clangd` in `src`; Electron 45.0.0; no SQLite in `src/main` today.

**Not verified:**
- nothing in TrailmakyrX was run;
- the line references are from reading the working tree at 5951c48;
- the join key's behaviour on functions made by macros and templates is a prediction until tested on ThreadX;
- L3 (MC/DC tooling) is not checked.
