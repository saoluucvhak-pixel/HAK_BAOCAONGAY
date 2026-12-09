# Company Picker Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Refresh the WinForms company chooser using the approved focused-picker design while preserving its existing behavior.

**Architecture:** Keep `WorkspaceDialogs.Choose` and `UiKit`; clarify the selected company card and primary actions, and move less-used actions into a management menu. Keep the helper command/result contract unchanged.

**Tech Stack:** C# 7.3, WinForms on .NET Framework 4.8, PowerShell UI Automation, Node.js tests.

**Spec:** `docs/superpowers/specs/2026-12-09-company-picker-redesign.md`

## Global Constraints

- Change only the company chooser and directly related UI/test code.
- Preserve `Program.cs` result tokens and existing company/license rules.
- Keep all current chooser actions reachable and retain keyboard and DPI behavior.
- Do not rewrite the dialog in web/Electron, add dependencies, or build an installer.
- Do not merge the feature branch into `main` or publish an installer without approval.

## Review Focus

- **Search by name or MST:** filtered results and clearing the query behave as before; covered by `test-launcher-ui.ps1`.
- **Missing data folder:** opening/renewal remain disabled and relinking remains available; add UI Automation assertions in `test-launcher-ui.ps1`.
- **Near-expiry or expired license:** warning/status remains visible; retain the 10-day assertion and add an expired-license fixture.
- **Remembered selection and keyboard:** the last-used company is selected but never opened automatically; retain `REMOVE:b` and verify Enter opens the focused ready company while Escape exits.
- **Long company name/path and small display area:** content stays within the dialog or scrolls without hiding the fixed action area; add a long-value fixture and bounds assertions to `test-launcher-ui.ps1`.

---

### Task 1: Refresh the company chooser

**Files:**
- Modify: `desktop-app/licensing/WorkspaceDialogs.cs`
- Modify: `desktop-app/tests/test-launcher-ui.ps1`

**Interfaces:**
- Consumes: `WorkspaceDialogs.Choose(ChooseInput)` and its current `Item` state.
- Produces: no public API changes; continue returning the same selected ID or `NEW`, `RENEW:<id>`, `REMOVE:<id>`, `RELINK:<id>`, and `REMOVED` tokens.

- [ ] **Step 1: Extend the Windows UI Automation regression**

Update the chooser section of `test-launcher-ui.ps1` to expect “Mở công ty”, “Thêm công ty” and “Quản lý”; open the management menu and verify “Gia hạn”, “Tìm lại…”, “Gỡ” and “Đã gỡ…” are present, including their enabled state for a missing folder. Add an expired-license fixture and long company/path values; verify those values remain readable and within the dialog, search filtering still works, the remembered choice still returns `REMOVE:b`, Enter opens the focused ready company, and Escape exits. Find menu items through the helper process's UI Automation tree while the menu is open.

- [ ] **Step 2: Run the regression against the current dialog**

Run on the Windows CI desktop using `.github/workflows/ci.yml`’s existing `Drive the real company chooser (Launcher) with UI Automation` step.

Expected: FAIL because the existing dialog has the old footer buttons and no management menu.

- [ ] **Step 3: Implement the focused picker**

Update `WorkspaceDialogs.Choose` to use the approved hierarchy: selected company details in a clear card, “Mở công ty” as the primary action, “Thêm công ty” as a visible secondary action, less-used actions in “Quản lý”, and “Thoát” retained. Preserve selection, search, missing-folder gating, license warnings, and result tokens.

- [ ] **Step 4: Verify the chooser**

Run `node desktop-app/tests/test-helper-dialogs.js` and `node desktop-app/tests/test-workspaces.js`; build the helper with `node desktop-app/scripts/build-license.mjs`; then confirm the updated `test-launcher-ui.ps1` passes in Windows CI.

Expected: both Node tests and the helper build pass; UI Automation passes on the real WinForms chooser.
