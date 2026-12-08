# KCS final review - HAK_BAOCAONGAY 2.7.1 (independent, 2026-12-06)

Scope: HEAD b48bce3, product code 487c11b, merge-base with origin/main 4e994de. Reviewer did not edit product code, tests or matrix.

## 1. Product diff (merge-base..487c11b)
- desktop-app/main.js, licensing/*.cs, build/installer.nsh, release-installer.yml reviewed by targeted diff + grep (not line-by-line for all 829 lines of main.js).
- No password/secret written to logs found; only console.error of quit-gate task names behind HAK_QA_LOG_QUIT_GATE=1 and clock-anomaly text. Passwords for key export go through a prompt, not argv.
- Installer NSIS: install-guard, setup-fence, keep-license, all fail closed (exit 33/34), no data deletion, no forced close.
- Clock policy: ClockGuard is new, documented (tolerance 10 min, 14-day advance cap, init-from-now on missing file by owner decision 2026-12-01). Known limit: OS-admin can delete file then roll back clock. This is a new policy surface, recorded, not a bypass.
- LicenseProtocol.cs one-line change (carries expiresAt) - benign.
- Public key x=aS9Vy_CfraLPjzI_TEcJWjDoccAnhxdN_E54iPQOE_E present in HAK-PublicKey.jwk / HAK-CapPhep.html, unchanged. productId/appId com.hakgroup.baocaongay. package.json 2.6.1 -> 2.7.1 as stated.
- HAKR1/HAKRA1: Program.cs gates on policy.qa || policy.recovery; production keeps HAK4/HAKA4 path (protocolApproved=false). OFF in production.

## 2. After EXE source
git diff 487c11b HEAD: only tests (test-isolation-abca.js, test-helper-lifecycle.js, test-launcher-ui.ps1, windows-installer-upgrade.mjs), ci.yml (+4), docs, manifests. No product code changed.

## 3. CI via gh api (REST)
- 47665588252 "Release installer": success, head 487c11b, workflow_dispatch; "Publish ... draft" and green-CI gate steps skipped, upload-artifact success => publish=false. (SHA-256 of the artifact not re-computed by me.)
- 47676606608 CI on b48bce3: 9 jobs success (windows-tests, security, upgrade, backup-key-export, storage-windows, backup-key-roles, build-test, production-mode-install, production-equivalent-upgrade). Note: the run is event=pull_request, so it ran on the PR head commit.

## 4. Matrix
- scripts/check-acceptance-counts.mjs: "Không lệch". PASS 67, PARTIAL 118, NOT_RUN 12, N/A 13 = 210; APP-01 PARTIAL.
- Spot-check of 15 PASS rows (seeded sample: BC-25, TC-42, BC-27, TC-44, TC-10, RC-02, TC-52, RC-37, TC-29, TC-58, RC-56, TC-61, TC-43, TC-46, TC-48): cited files exist and are referenced in ci.yml (e2e-three-companies, test-credui, test-trusted-surface, windows-moiapp-recovery-csharp, test-password-recovery, windows-license-center-rc2-recovery, test-security-config; AccountStoreTests built in CI). I did not open the assertions of each; several rows (TC-29 "60/60", BC-25, TC-43) cite results from older SHAs (4dc5968, 4f91cfe) or prose, not re-verified on 487c11b. TC-58/48/61 cite file names without a CI line number; plausible, not proven.
- Rows changed this session: TC-49, 55, 66, 69, RC-59 downgraded PASS->PARTIAL (justified: conservative; TC-66/RC-59 upgrade was from 2.7.0 with owner-issued license, not the final EXE chain; TC-69 evidence is process description). LC-25, LC-32, RC-26, RC-27 NOT_RUN->PARTIAL with cited partial tests; all marked as QA-only / issuer-owned. Direction is conservative and justified.

## 5. Open items that matter
- FAIL: none recorded. PARTIAL 118 / NOT_RUN 12 (TC-26, TC-27, 7 LC rows, 3 RC rows incl. likely issuer-owned) / N/A 13.
- G0-G5 gates in matrix all PARTIAL/NOT_RUN (G5 NOT_RUN: merge rights, artifact acceptance on production Windows).
- Authenticode: EXE unsigned. Production recovery HAKR1 off pending owner approval. TC-66/RC-59 not PASS for the 2.7.1 EXE.
- Exceptions: ClockGuard init-on-missing-file; issuer (License Center) gaps LC-25/32.
- NO human KCS signature exists. This review is not a signature and not an acceptance certificate.

## Conclusion
Đủ điều kiện kỹ thuật để trình nghiệm thu (trình kèm trung thực: PASS 67/210, PARTIAL 118, NOT_RUN 12; không phải chứng nhận đã nghiệm thu; chưa chữ ký KCS người; EXE chưa ký Authenticode).
