# Audit TC-30 / TC-71 / RC-27 (license + clock state across Setup/Repair/Reinstall/Uninstall)

Repo HEAD 0915159 (docs); product code 487c11b. CI evidence is from run 47663642544 (head_sha 487c11b73290f10ddaab42d3f93043f6aa124a9f); jobs desktop-upgrade-tests 146126599711, desktop-production-mode-install 146126599702, desktop-windows-tests 146126599694, desktop-production-equivalent-upgrade 146126599683 are all `success`. Run 47665588252 (installer) is also `success`; `production-upgrade-acceptance` was `skipped`.
No product code was changed. No product bug was found (section 4).

## 1. Requirements, verbatim (HAK_ACCEPTANCE_MATRIX.md)

- TC-30 (line 66): "Windows sạch: new/update/uninstall/reinstall: Dữ liệu giữ, license theo policy". The matrix status is PARTIAL. Its note ends with "Chưa có cài lại sau gỡ (chính sách kích hoạt chờ quyết định)."
- TC-71 (line 107): "Khôi phục snapshot cũ hoặc xóa clock trong hồ sơ đã cấp phép: Không tự coi lần đầu; recovery theo policy, nêu giới hạn offline". The matrix status is PARTIAL. Note: "Chủ dự án chọn: thiếu mốc → khởi tạo từ giờ hiện tại + audit (không phát hiện xóa file). Giới hạn offline đã ghi."
- RC-27 (line 225): "Mất file clock | Không bypass". The matrix status is NOT_RUN. Note: "Chưa có test mất file clock trong luồng khôi phục."
- Related rows: TC-05 and LC-36 (clock rollback), LC-48 (as TC-71), RC-26 (clock rollback in recovery, NOT_RUN), TC-08 (repair), TC-46 (backup does not touch license/clock), BC-UX03 (update keeps license).
- Policy text lives in the `ClockGuard.cs` header comment, which cites HAK Group V3.3 §07 and the owner decision of 2026-12-01. There is no separate license-policy .md for the clock. LICENSE_PROTOCOL_COMPATIBILITY.md covers the protocol only.

## 2. Where state lives and what Setup/Repair/Reinstall/Uninstall do to it

| State | Path | Owner | Notes |
|---|---|---|---|
| License | `<workspace>\license.haklic` (default `%LOCALAPPDATA%\HAK\BaoCaoNgay`, or `HAK_WORKSPACE_DIR`) | `Program.cs` `LicensePath` | DPAPI CurrentUser; contains the signed setup and the session secret. |
| Clock mark | `%LOCALAPPDATA%\HAK\BaoCaoNgay\license\clock.json` plus `clock-audit.log` | `Program.cs:28` (`ClockRoot`) | A single file for the whole install, shared by all companies and not tied to the workspace. DPAPI with context `com.hakgroup.baocaongay.clock-v1`. It holds `MaxSeen` and there is no second clock source. |

- NSIS: `desktop-app/build/installer.nsh` has only `customInit` and `customInstall`; there is no `customUnInstall`. `package.json` `nsis` sets `oneClick:false` and no `deleteAppDataOnUninstall`.
- Setup/update/repair (`customInit`):
  - `install-guard`, then `setup-fence acquire`, then `keep-license`, then the activation flow only if `keep-license` returns non-zero.
  - Nothing touches `clock.json`. `keep-license` only reads licenses through `ReadLicense`, and `enroll-install` writes only `license.haklic` via `ReplaceFile`.
- Uninstall: the uninstaller removes the install directory only. No script path deletes `%LOCALAPPDATA%\HAK\BaoCaoNgay`, so license, data and clock are kept.
- Reinstall: the same `customInit`. A still-valid license is kept without prompting. Otherwise the full activation gate runs, which needs a new random request and a new approval.
- Clock writers: `ClockGuard.Check()` is called only from `check` (after `ReadLicense`, `Program.cs:236-243`, exit 32 = CLOCK_ANOMALY) and from `NowChecked()` (recovery, `Program.cs:358`). `Check()` never lowers the mark. It advances the mark at most 14 days per check and tolerates 600 s of backward drift. A missing or unreadable file is initialized from the current time and audited as `CLOCK_INITIALIZED` or `CLOCK_STATE_REPAIRED`.
- Other code that touches the clock file: none. `grep` for `clock.json` in the non-test sources finds only `Program.cs:28`. Backups never include it (`test-security-config.js:34,40`). `main.js:1133` removes only a `license.haklic` (company change); it never removes the clock.
- License verification (`LicenseProtocol.OpenSetup`) checks, in order: issuer Ed25519 signature, request bound to the session, `product` and `machine` equal to this app and this device, then `issuedAt <= now+600` and `expiresAt > now`, using the raw `UtcNow`.
- Ordering consequence: with a rolled-back clock, `ReadLicense` can pass on a really-expired license, and `Clock.Check()` immediately after turns that into exit 32. The license is not re-enrolled in that case (`main.js:1085-1090`).

## 3. Existing test coverage

Legend: P = asserted on CI with the evidence below; G = gap.

| Scenario | Evidence | Verdict |
|---|---|---|
| Reinstall keeps a valid license (after uninstall) | `app/tests/windows-installer-upgrade.mjs:375-394` (uninstall, then `install()`, license bytes `deepEqual`, config unchanged, user data kept), job desktop-upgrade-tests. Also `test-production-install.ps1:209-226` (uninstall keeps the license hash; reinstall runs `--hak-check-license` and expects exit 0), job desktop-production-mode-install. | P |
| Update over the same version keeps the license | `windows-installer-upgrade.mjs:244-248` (`Cập nhật không được đổi giấy phép hợp lệ`); BC-UX03; TC-08 repair SHA 4dc5968 | P |
| Tampered, wrong-device and expired license are rejected at install | `windows-installer-upgrade.mjs:224-228` (`install(candidate, 31)` for each of wrong-device, tampered, expired; fixtures in `prepare-license-fixtures.mjs:28-34`) | P (no assertion of the individual error message) |
| Wrong product (`request.product != Product`) | No fixture with a foreign product. Only `check-other-machine-qa` (device mismatch, HAK-DEVICE-MISMATCH) is tested. | G |
| `keep-license` with multiple companies, corrupt, expired or missing | `test-keep-license.mjs`, CI step "Verify keep-license across several companies" | P |
| Clock rollback detected, never lowers the mark, self-heals on correct time, 14-day cap | `desktop-app/tests/account-store/ClockGuardTests.cs` (`Basics` and `Cap`), job desktop-windows-tests step "Verify the local Windows account store" | P (unit level) |
| Rollback on the real helper (`check` exit 32) and in recovery (RC-26) | `test-recovery-qa-gaps.mjs` RC-26 (a, b, c) with a real DPAPI clock, CI step "Verify recovery clock rollback, clock loss and expired license (RC-26, RC-27, RC-44)" = success. The matrix still says NOT_RUN: stale. | P for recovery; G for the license `check` path (no E2E with an expired license plus a rolled-back clock) |
| Loss of the clock file | Unit: `ClockGuardTests.Corrupt` (final block: file deleted gives `Initialized`; audit failure does not block). Real helper: `test-recovery-qa-gaps.mjs` RC-27 (a) deleted gives `CLOCK_INITIALIZED` audited and mark about now; (b) a deleted file never bypasses other checks (foreign key, expired response, superseded request are still rejected); (d) a valid response works. | P (RC-27 effectively covered; matrix NOT_RUN is stale) |
| Corruption of the clock file | `ClockGuardTests.Corrupt` (5 bad payloads, each gives `Repaired` plus an audit line); RC-27 (c) | P |
| "All clock sources" | There is only one source; the file holds a single `MaxSeen`. | N/A by design |
| Clock mark is not auto-reset or lowered | `ClockGuardTests.Basics` ("The mark is never lowered", "A rollback does not lower or change the mark"); RC-26 `readClock() == mark` | P |
| Mark persists across uninstall, reinstall, update and upgrade, with no auto-reset | No assertion on `clock.json` in any installer test (`grep clock` in `windows-installer-upgrade.mjs`, `test-production-install.ps1` and `windows-production-equivalent-upgrade.mjs` finds nothing). It holds by code reading (nothing deletes it). | G |
| Restoring an old snapshot or upgrade/rollback restoring old data | Business-data restore: TC-46 / `test-security-config.js` (clock is not in the backup and restore does not touch it). `production-upgrade` kits compare data, but not the clock. A full machine/VM snapshot is outside what the product can detect (documented limitation). | PARTIAL |
| Delete the clock file and then roll back time: not detected | Accepted by the owner and documented in `ClockGuard.cs` and in the matrix. | Known limitation |

## 4. Safety analysis from code

- Consistent with the documented policy: missing or corrupt clock gives init from now plus audit; rollback beyond 600 s gives CLOCK_ANOMALY with no re-enroll and no mark lowered; the 14-day cap prevents a permanent lock after a future-jump; the mutex plus atomic replace keep the maximum under concurrent writers.
- Setup, Repair, Reinstall and Uninstall cannot reset the mark: no NSIS or product path deletes or rewrites `clock.json`. The post-install `--hak-check-license` only calls `Check()`.
- Possible weakness (not a bug against the chosen policy): the init audit is identical (`CLOCK_INITIALIZED`) for a first run and for a missing file on an already-licensed profile. TC-71's "không tự coi lần đầu" is therefore satisfied only by the audit trail, not by any user-visible warning or distinct event. Changing this is a policy decision and was not touched.
- No reproducible product bug, so no fix and no regression test were added. Nothing was changed in ci.yml.

## 5. Verdicts

| Row | Verdict | Evidence | Missing |
|---|---|---|---|
| TC-30 | PARTIAL, better than the matrix says | Fresh install, upgrade, uninstall, reinstall (license kept): `windows-installer-upgrade.mjs:375-394` and `test-production-install.ps1:209-226` (job desktop-production-mode-install 146126599702, desktop-upgrade-tests 146126599711, SHA 487c11b). The matrix note "Chưa có cài lại sau gỡ" is stale: both tests do uninstall then reinstall. | Authenticode signing; real production key; no assertion that `clock.json` survives or is not reset; no wrong-product fixture; reinstall without a valid license is only covered by the activation-gate tests. |
| TC-71 | PARTIAL | The policy is implemented as chosen (`ClockGuard.cs`). Unit coverage in `ClockGuardTests.cs`; real-helper coverage in `test-recovery-qa-gaps.mjs` RC-27 (a), (c). | No test of restoring a stale snapshot in a licensed profile end to end; no distinct audit event for "missing on a licensed profile"; the limitation (delete the file, then roll back) is accepted and documented. |
| RC-27 | PASS (QA scope) as implemented, matrix NOT_RUN is stale | `desktop-app/tests/test-recovery-qa-gaps.mjs` RC-27 (a)-(d): missing file initializes the mark from now with `CLOCK_INITIALIZED`; corrupt gives `CLOCK_STATE_REPAIRED`; a wrong-issuer, expired or superseded response is still rejected with the file missing (`rejects(...)`); a valid response still works. CI step in ci.yml:315-317, job desktop-upgrade-tests 146126599711 success at 487c11b. | Runs against the QA helper only; the production recovery path stays disabled (HAK_RECOVERY_ACTIVATION_CHECKLIST). The claim is "does not bypass the other checks", not "fail-closed". |
| RC-26 (related) | PASS (QA scope), matrix NOT_RUN is stale | Same file, RC-26 (a)-(c); same CI step. | Same scope limits as RC-27. |
| LC-48 | PARTIAL | As TC-71. | As TC-71. |
| TC-05, LC-36 | As in the matrix (PARTIAL, PASS) | `ClockGuardTests.cs` on CI Windows. | E2E rollback of machine time with an app launch (`check` exit 32 in the real app). |

## 6. Suggested follow-ups (not done: they need a Windows runner to verify)

1. Add to `test-production-install.ps1`: read `%LOCALAPPDATA%\HAK\BaoCaoNgay\license\clock.json` before uninstall and assert it exists with the same bytes afterwards. After reinstall, decode it with DPAPI and assert `MaxSeen` is not lower than before.
2. Add a wrong-product fixture to `prepare-license-fixtures.mjs` and `windows-installer-upgrade.mjs` (`install(candidate, 31)`).
3. Add a license `check` test: an expired license under a rolled-back clock gives exit 32 when a mark exists.
4. Update the stale matrix notes (TC-30, RC-26, RC-27); that file was not edited here.

## 7. Local runs (Linux, node 22)

- `node desktop-app/tests/test-security-config.js`: PASS (backup contains no license, account or clock state).
- `node desktop-app/tests/test-expiry-warning.js`: PASS.
- `node desktop-app/tests/test-install-guard.mjs`: cannot run on Linux (Windows runner only).
- The C# ClockGuard tests, `test-recovery-qa-gaps.mjs` and the installer tests need Windows (DPAPI, NSIS, `HAK-License.exe`) and could not be run locally. Their results are taken from CI run 47663642544.
