# Audit: installer Repair/Reinstall/Rollback/Setup-cancel, A-B-C-A isolation, export before/after upgrade

Scope: branch `claude/acceptance-docs`, product code 487c11b. Nothing here was committed or dispatched. `HAK_ACCEPTANCE_MATRIX.md` was not edited and no criteria IDs were added.
CI facts below come from run 47663642544 (head_sha 487c11b; jobs desktop-upgrade-tests, desktop-production-mode-install, desktop-windows-tests, desktop-production-equivalent-upgrade all `success`), as recorded in `docs/evidence/audit-tc30-tc71.md`. They were not re-queried here (no GitHub access from this session).
Two things in this audit are NEW and uncommitted, so they have NOT run in CI on any SHA: `desktop-app/tests/test-isolation-abca.js` (Part 2, ran locally) and the reinstall-over block in `app/tests/windows-installer-upgrade.mjs` (Part 1, cannot run on Linux).

## Part 1. Windows installer

### 1.1 What the installer does (code facts)

- `desktop-app/build/installer.nsh` has only `customInit` and `customInstall`. `customInit` runs, in order: `install-guard` (exit 33 on pending journal/app busy), `setup-fence acquire` (exit 34 if another Setup holds `system\setup.lock`), `keep-license` (a valid license is kept; otherwise the activation gate, exit 31 on failure). `customInstall` releases the fence.
- There is no `customUnInstall` and no NSIS rollback/transaction. electron-builder NSIS copies files in place; a Setup killed after the fence but before the copy leaves the old install untouched, but a Setup killed mid-copy has no designed rollback.
- Nothing in Setup touches `license\clock.json`, user data, registry (`companies.json`) or backups (see `audit-tc30-tc71.md` section 2).
- `install-for-test.ps1` is only `Start-Process <EXE> /S /D=<dir> -Wait`; it returns the NSIS exit code.

### 1.2 Proven in CI on 487c11b (before my change)

| Scenario | Evidence (file:what) | Job |
|---|---|---|
| Repair, same version, corrupted program | `app/tests/windows-installer-upgrade.mjs` Repair block: `app.asar` truncated to 512 bytes, then the same EXE run silently. Asserts app.asar and main exe SHA-256 restored, SHA-256 of license, account, company-config, IndexedDB/Local Storage files, `before-repair.json`, `old-backup.json` unchanged, app reopens with the same login, every row and total of Nhap keo/Cong no/Tien vay equal, backup content equal via `compareBackups` | desktop-upgrade-tests |
| Setup cancel (forced kill) before copy | `interruptBeforeCopy`: real interactive Setup is held at the wizard once it owns `setup.lock`; a second Setup is refused (exit 1/2/33/34) and leaves the first fence intact; the first is killed (`setup.kill()`), exit != 0; data hashes, app.asar and main exe unchanged; next Setup releases the fence | desktop-upgrade-tests |
| Activation window canceled | `test-installer-activation-window.ps1`: closing the HAK activation window makes Setup exit 31 | desktop-upgrade-tests |
| Setup blocked by pending journal / other Setup fence | `windows-installer-upgrade.mjs` TC-64 block (exit 33 twice, journal and license untouched), then installs once the blocker is gone | desktop-upgrade-tests |
| Update over same version keeps valid license | `install(candidate)` twice, `license.haklic` bytes `deepEqual` | desktop-upgrade-tests |
| Uninstall keeps data, then reinstall keeps license/config/data | `windows-installer-upgrade.mjs` (uninstall `/S _?=`, directory listing of profile `deepEqual`, `company-config.json` string equal, license bytes equal after reinstall); `test-production-install.ps1` (uninstall keeps license hash, reinstall needs no activation window, `--hak-check-license` exit 0) | desktop-upgrade-tests, desktop-production-mode-install |
| Bad/missing/old approvals rejected (31), silent install | same file | desktop-upgrade-tests |
| Upgrade 2.6.1 to candidate, production-mode UI | `test-production-install.ps1` (byte hash of every non-log data file before/after) | desktop-production-mode-install |
| Upgrade 2.6.1 source (QA key) | `windows-production-equivalent-upgrade.mjs` | desktop-production-equivalent-upgrade |
| Upgrade 2.7.0 rehearsal, UI and `/S`, 16 tables, loans, backups, export compare | `production-upgrade-flow.ps1 -Rehearsal -Fixtures` (test key) | desktop-production-mode-install |

### 1.3 Missing (stated plainly)

1. Reinstall over an intact install (same EXE twice, silently) was NOT asserted for: databaseId/company registry, account file, business data, backup files, clock mark, uninstall registry entry. Repair above corrupts a file first; the other "reinstall" proofs are after uninstall, and the same-version update only compares `license.haklic`. Added now (1.4).
2. Rollback: there is none by design (no NSIS rollback; no `customUnInstall`). No test interrupts Setup DURING the file copy (only before the copy, via the fence), and none checks that an interrupted copy is repaired by re-running Setup other than the truncated-asar Repair. Verdict NOT_RUN / not designed.
3. Setup cancel is only tested as a forced process kill and as closing the activation window. Clicking Cancel on the NSIS wizard pages and the "Cancel on the confirm-abort dialog" path are not driven. (`Drive-Wizard` in `test-production-install.ps1` only clicks Next/Install/Finish.)
4. Repair via the real interactive wizard or via Windows "Apps and features" Change/Repair: not run. Only `/S` rerun of the same EXE.
5. No Authenticode signature on the production EXE; Repair/Reinstall were run with QA or test-key builds, not with the production-signed EXE and the official HAK key (the 2.7.0 to 2.7.1 production-key upgrade was a different run, 47569361624).
6. The clock mark (`license\clock.json`) is never asserted across any install flow (also in `audit-tc30-tc71.md` follow-up 1). Included in the new block, conditionally.

### 1.4 Change made (Part 1)

File: `app/tests/windows-installer-upgrade.mjs`. Pure addition (0 lines removed), inserted right after the Repair block and before the TC-64 block. It runs inside the existing `desktop-upgrade-tests` job step "Install both versions and verify upgrade and restore"; `ci.yml` needed no edit for it.

Flow: close the app (it already is), take a baseline, then run `install(candidate)` (the same EXE, `/S`, expected exit 0) twice. After EACH run it asserts:

- fence file `system\setup.lock` released;
- SHA-256 of `license.haklic`, `account.hakaccount`, `company-config.json`, `companies.json` (+ `.lkg`, v1 `workspaces.json`) and `license\clock.json` in `%LOCALAPPDATA%\HAK\BaoCaoNgay` equal to baseline (missing stays missing);
- databaseId/MST list from `companies.json` and from `hak-binding.json` unchanged (`companyIdentity`);
- `dataHashes` (IndexedDB, Local Storage files plus license, account, config, `before-repair.json`, `old-backup.json`, `after-repair.json`) equal to baseline;
- the full user-data tree, minus `system\`, `audit`, `*.log`, equals baseline (`diff` must be empty; reports ĐỔI/THÊM/MẤT with the path);
- the Uninstall registry entries whose `InstallLocation` is the install dir (HKCU and HKLM) are identical (key, DisplayVersion, location, UninstallString), and at least one exists;
- `app.asar` and main exe SHA-256 equal to baseline.

Then it runs `--hak-check-license` (exit 0; deliberately after the loop because it rewrites `clock.json`), reopens the real Electron app with the same account login, and asserts version, `userData` path, `getAccountMode` = account, every row/total (`snapshot(..., true)` `deepEqual` `repairNumbers`) and the backup content (`compareBackups` against `before-repair.json`, allow only `exportedAt`), and each durable file SHA-256 still equals the baseline.

Self-review notes (the block could not be run here, no Windows/NSIS/PowerShell):
- `node --check` passes; `treeDigest`, `stableTree` and `diff` were exercised in a scratch Node harness on Linux (they skip `system`, `*.log` and `audit`, and report a changed file).
- Fixed in review: PowerShell `-Command` has no `$args`, so the install path is embedded in the command string with quote doubling; `--hak-check-license` was moved out of the loop so it cannot change the clock between rounds.
- Nothing existing was changed or loosened. The new asserts use only helpers already in the file (`install`, `dataHashes`, `sha256`, `openInstalled`, `snapshot`, `saveBackup`, `compareBackups`, `waitForReport`).
- Residual risks if CI is red on first run (look at the message, not the product first): (a) `stableTree` requires two consecutive identical snapshots within 10 s after the app closes; a lingering Chromium writer would fail it with a clear message. (b) The assertion that at least one Uninstall entry matches `InstallLocation` assumes electron-builder writes `InstallLocation` to HKCU/HKLM for `/D=` installs, which `Resolve-InstallDir` in `test-production-install.ps1` also relies on. (c) A real product defect would show as a named file in the `ĐỔI/THÊM/MẤT` list.

### 1.5 Verdict per related row

| Row | Verdict | Evidence | Missing |
|---|---|---|---|
| TC-08 Update/repair keeps ID/license | PASS (QA installer) | Repair with truncated app.asar, section 1.2; data, account, license, backups, rows, totals. Matrix row already PASS on 4dc5968; same code path on 487c11b run 47663642544 | Same-EXE reinstall over an intact install: new block, NOT_RUN in CI until pushed. Production-signed EXE not used |
| TC-30 new/update/uninstall/reinstall | PARTIAL | new, upgrade, uninstall (data and license kept), reinstall (license kept, no activation window) in two jobs. The matrix note "Chua co cai lai sau go" is stale, as `audit-tc30-tc71.md` also says | Authenticode; official key; wizard Cancel; clock mark; reinstall with no valid license is only covered by the activation-gate tests |
| TC-64 Installer vs running app/journal | PASS (as matrix) | section 1.2, TC-64 block, exit 33/34 | none new |
| G3 Installers/upgrade | PARTIAL | as matrix | Rollback, interrupted mid-copy, Repair via wizard, signed EXE |
| BC-UX03 update keeps license | PASS (QA key) | as matrix | none new |
| Matrix line "Nang cap bo cai ... Chua: Repair, cap nhat khi dang ghi du lieu, cai gian doan/rollback" | Repair is now proven (stale text); update while writing is TC-64 (blocked, not corrupt); interrupted install before copy proven; mid-copy rollback NOT_RUN | section 1.2 | mid-copy interruption; rollback not designed |
| "Rollback" (installer) | NOT_RUN, not designed | no NSIS rollback exists | decide: design one or record as N/A in the matrix |
| "Setup cancel" | PARTIAL | forced kill before copy and activation-window close (exit 31) | Cancel button on wizard pages, abort confirmation |
| Reinstall over intact install (databaseId etc.) | NOT_RUN in CI (test written, uncommitted) | section 1.4 | first CI run on the new SHA |

## Part 2. A to B to C to A isolation

### 2.1 What existed

| File | What it proves | Gap |
|---|---|---|
| `test-multi-company.js` | 3 companies via real `workspaces`; licenses isolated, duplicate MST refused, per-company backup, cross-company backup read refused (`MST_MISMATCH`), tampered backup refused | no sessions/tokens, no export, no cache/draft/temp, no in-flight work |
| `test-storage-switch-sequence.js` | A to B to C to A with `decideSwitch` (wait, cancel, stay, discard); tree hashes of each company before/after prove a session writes only its own directories; journal clean | single data set per company, no authz tokens, no export, no temp/orphan, no late writes |
| `test-workspaces.js` | registry/create/check folder/missing drive | single flow, not an isolation sweep |
| `test-company-change.js` | MST/name comparison and `splitOldData` | n/a to switching |
| `app/tests/e2e-three-companies.mjs` (Windows, real Electron, desktop-upgrade-tests) | A to B to C to A relaunch; Local Storage and IndexedDB per company; offline cache not shared (BC-27); cross backup refused; unsaved form blocks switch; running tasks block switch; late Sheets response not in B | draft/temp/export files not scanned; tokens are in-process |

### 2.2 Added: `desktop-app/tests/test-isolation-abca.js`

Real modules: `workspaces`, `backup-folder`, `forestry-export`, `authz`, `task-registry`. Each company has distinct data seeded in its own directory (Local Storage, IndexedDB, account, cache, draft, config, license) containing a per-company, per-run random canary. Sessions model a new process (own authz, task registry, temp dir).

Asserts:
- Four sessions (A, B as `entry`, C, A again), each doing a real backup save plus Excel/Word/PDF export saves. Before/after tree hashes show other companies untouched.
- After every phase a full scan of the whole temp tree finds every canary (raw, hex, base64 at three offsets); each file containing company X's canary must lie in X's own data, backup, export or temp directory. A negative control plants leaks and requires the scan to throw.
- Session tokens: all four session ids differ (including A again); any earlier or other-company session id is refused by `can` and by `authorize` (`AUTH_REQUIRED`); closed sessions are revoked; B (entry) cannot `data.restore`; returning A has role admin and no memory of B's role.
- Temp directories are removed per session and none is left in any company's temp area; no `.part` left in export folders.
- B cannot pick A's data directory (or a sub folder) as its export folder (validateFolder), and nothing is remembered or written.
- In flight: (1) export running in A, switch to B requested, user waits: authz drains (`SESSION_DRAINING`, writes refused), export lands in A's folder, B and C bytes unchanged; (2) switch cancelled with export running: session resumes, export goes to C only, A and B unchanged; (3) orphan `.part` of a dead process in A's export folder is not touched by B's save or sweep, and is removed when A returns; (4) background backup of A that completes after B opened lands in A only, B and C trees unchanged; (5) every cross-company copy of a backup (6 ordered pairs) is refused with no content returned, and each company reads its own backup with no other canary inside it.
- Registry after the loop: `ws.recover()` ok, no pending journal, three distinct databaseIds and data dirs, `verifyBinding` ok for each.

Mutation check performed: pointing the exporter state file at a shared path makes the test fail ("khong nho thu muc bi tu choi" assertion). Product bugs found: none (no product code changed).

Limits: renderer cache and drafts are modelled as files in the company's userData; the real renderer isolation remains in `e2e-three-companies.mjs`. `forestry-export.save` is synchronous, so "in flight" is represented by the task registry plus authz drain around the call and by orphan `.part` files, not by a mid-write kill (that is `test-forestry-export-failures.js`, `test-storage-sigkill-sweep.js`). The test does not run the Electron main process.

Wired into `.github/workflows/ci.yml`: job `desktop-security-tests` (ubuntu) and job `desktop-windows-tests` (windows), right after `test-multi-company.js`.

Local results (Linux, node 22): `test-isolation-abca.js` PASS twice in a row; `test-multi-company.js`, `test-storage-switch-sequence.js`, `test-workspaces.js`, `test-company-change.js`, `test-forestry-export-folder.js`, `test-export-catalog.mjs`, `test-task-registry.js`, `test-authz.js` all PASS.

### 2.3 Verdict per related row

| Row | Verdict | Evidence | Missing |
|---|---|---|---|
| TC-65 A-B-C-A new process, different roles: new PID/context; data, token, draft, backup, permissions independent | PARTIAL (stronger) | `test-isolation-abca.js` covers roles admin/entry/admin across A-B-C-A with tokens, data, drafts, backups, exports in one scenario (code level, local only until CI runs it); `e2e-three-companies.mjs` and `e2e-roles.mjs` on real Electron separately | one Electron scenario that combines roles with A-B-C-A; PID/context are only modelled at code level |
| TC-16 Switch while backup/OCR/import/sync | PARTIAL | as matrix, plus code-level export/backup in flight | restore committing across several processes; not changed |
| TC-17 unsaved form | PARTIAL | as matrix | no "Save" choice exists |
| TC-24 browser storage/temp/drafts not mixed | PARTIAL | E2E on Local Storage and IndexedDB (matrix); now also file-level draft/cache/temp scan | real renderer draft files and `app.getPath('temp')` of the Electron process are not scanned |
| TC-43 worker timeout on switch | PASS (as matrix) | no change | |
| BC-02 IndexedDB isolation | PARTIAL | as matrix | secondary IndexedDBs; unchanged |
| BC-27 offline cache not cross-company | PASS (as matrix) | e2e-three-companies | unchanged |
| TC-11/12/34 cross-company restore | as matrix | six ordered pairs again refused | cross-product on Electron |

## Part 3. Report/export (Excel, Word, PDF)

### 3.1 Tests that exist

- Catalog: `desktop-app/tests/export-catalog.mjs` defines 41 buttons/files (14 tables x xlsx+pdf = 28, 3 summary, 3 bank, 2 WO, 5 TNDN/PNK). `test-export-catalog.mjs` (job desktop-security-tests) checks it against the 14 tables and the documented list. `docs/BAO_CAO_DANH_MUC_NUT_XUAT.md` states the evidence label per file. Out of catalog: forestry Excel/Word/PDF (A1-A3), backup JSON (A4), backup key (A5), Print (A6, `window.print`, not a file).
- Source level (job build-test, Linux Chromium): `test-export-golden.mjs` against `export-golden.json` (36 files; every Excel cell, formats, merges, column widths, PDF text with coordinates), `test-export-libs`, `test-export-filter-period`, `test-forestry-*` (format, report, PDF, PDF scale, folder, errors UI), `test-pdf-compress`, `test-forestry-export-failures.js`, `test-forestry-export-folder.js`, `regression-baseline-production.mjs` (business totals against the production 2.7.0 source).
- Comparison tool: `compare-exports.mjs` (sheet names/counts, formulas, number formats, merges, column widths, paper/margins/breaks, signature cells, PDF text and coordinates; `--dirs`, `--ignore-print-time`) with self-tests `test-compare-exports.mjs`, `test-compare-exports-dirs.mjs` (job desktop-production-mode-install; needs poppler `pdftotext`, installed by choco in that job).
- Packaged app (Windows): `production-upgrade-data.mjs xexp` presses all 41 buttons via CDP download capture and `fexp` the forestry month/quarter/year; `production-upgrade-flow.ps1 -Rehearsal -Fixtures` does it before the upgrade and after each of two cases (UI and `/S`), then runs `compare-exports.mjs ... --dirs --ignore-print-time`. Real production 2.7.0 to 2.7.1 (run 47593677053, key HAK official, `tapDuot=false`): forestry Dec-2026 Excel/Word/PDF 0 differences, 16 tables / 521 rows 0 differences; evidence in `docs/evidence/nang-cap-production-47593677053/`.

### 3.2 What compares before/after upgrade, and what does not

| Item | Before/after upgrade comparison | Where |
|---|---|---|
| Forestry Excel/Word/PDF, Dec 2026 (Mau 04, 14) | YES on the real installed production 2.7.0 then 2.7.1 (run 47593677053) | evidence folder |
| Forestry quarter/year | rehearsal only (test key) | production-upgrade-flow `-Fixtures` |
| 41 catalog files | rehearsal only (test key, fixed seed, one period) | same |
| 16 table snapshots, loans, opening balance | YES on the real production 2.7.0 | run 47593677053 |
| Golden Excel/PDF vs production 2.7.0 source | YES, source level, 36 files | test-export-golden |

### 3.3 Missing on the final EXE

1. Bank Excel, WO, 02/TNDN, summary and the other non-forestry buttons have never been compared before/after on the REAL production 2.7.0 install (BC-30 stays PARTIAL for exactly this).
2. Quarter and year forestry on a production install: PDF for the whole year once exceeded 50 MB; fixed in 28106ed but the 560f688 EXE does not contain it; the final candidate EXE has not been run against a real 2.7.0 for quarter/year.
3. Five files are in the catalog but not in the golden: `thtt.xlsx`, `thtt.pdf`, `khoanvay.xlsx`, `tndn-bang.xlsx`, `pnk-bang.xlsx` (compared only in the rehearsal).
4. Only one period for the 41 files (TC-72: print templates and period rules not exercised at several periods). `--period` exists but the flow does not call it.
5. Opening the exported documents in Word/Excel/PDF viewers after upgrade is not done (BC-23); content is compared by parsers, not by applications.
6. Print (`window.print`) is out of scope for file comparison.
7. Weak spot found in `production-upgrade-flow.ps1` (Run-Case): the export comparison result is only recorded (`$entry.xuat = 'PASS' | 'FAIL (ma N)' | 'NOT_RUN'`); a FAIL or NOT_RUN does NOT fail the case and does not change `ketLuan = PASS`. The workflow does not read `xuat`. So a green `desktop-production-mode-install` or `production-upgrade-acceptance` job can hide an export difference; the check must be made by reading `ket-qua.json` (`ca.*.xuat`). In the real run 47593677053 `ket-qua.json` shows `xuat = PASS` for both cases (`docs/evidence/nang-cap-production-47593677053/ket-qua.json`). Suggested hardening, not applied because it cannot be validated without a Windows run and could turn existing runs red: after Save-Results in Run-Case, `if ($Fixtures -and $entry.xuat -ne 'PASS') { throw }` for the rehearsal, and the same for the acceptance run.

### 3.4 Verdict per related row

| Row | Verdict | Evidence | Missing |
|---|---|---|---|
| BC-24 Word/Excel/PDF match business numbers | PASS (as matrix) | golden + regression baseline against production 2.7.0 source | none new |
| BC-23 historical templates unchanged | PARTIAL | Excel/DOCX/PDF vs 2.7.0 on fixed data; forestry Dec-2026 on real install | open exported files in real apps; non-forestry buttons on real install |
| BC-30 full before/after | PARTIAL | run 47593677053 | items 3.3-1, 3.3-2 |
| TC-72 import/export before/after | PARTIAL | golden 36 files; rehearsal 41 files; forestry on real install | multi-period templates; 5 files outside golden; xuat non-fatal (3.3-7) |
| TC-29 regression | PASS (as matrix) | build-test | none new |

## Files changed in this audit

- `desktop-app/tests/test-isolation-abca.js` (new)
- `app/tests/windows-installer-upgrade.mjs` (addition only: reinstall-over block)
- `.github/workflows/ci.yml` (two lines: run `test-isolation-abca.js` in desktop-security-tests and desktop-windows-tests)
- `docs/evidence/audit-install-isolation-export.md` (this file)
