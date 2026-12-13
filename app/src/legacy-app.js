/**
 * [LEGACY_APP → nay là ĐIỀU PHỐI] Sau Phase 4.2 (06/10/2026) file này chỉ còn:
 *  - `runReport()` + `RESULTS`: chạy 15 hàm compute*() (services/report-service.js) theo bộ lọc rồi giao
 *    cho các component vẽ bảng/dashboard;
 *  - `initEvents()`/`boot()`: gắn sự kiện cho các nút, khởi động app, bắt lỗi toàn cục, nạp sẵn thư
 *    viện xuất file lúc rảnh.
 * Xuất Excel/PDF/In, mẫu WO/02-TNDN/Phiếu nhập kho → `services/export/*`; Danh mục → `components/
 * dm-tables.js`; modal Tàu → `components/tau-modal.js` (xem ARCHITECTURE.md §5c).
 *
 * Import vòng có chủ đích: report-table, dashboard, data-service, backup-restore, loan-editor và các
 * module export/* import ngược `RESULTS`/`runReport` từ file này — an toàn vì chỉ dùng bên trong hàm xử
 * lý sự kiện (sau khi mọi module đã nạp xong), không dùng lúc nạp module.
 */
// [PERF-06] ExcelJS/jsPDF/jspdf-autotable nạp KHI CẦN (lần đầu bấm xuất file) — xem services/export-libs.js.
// Mọi nút xuất đi qua runExport() (services/export-runner.js), nơi đã bảo đảm thư viện sẵn sàng trước khi gọi.
import { ensureExportLibs } from './services/export-libs.js';
import { CONFIG, MANAGED_COMPANY } from './config/config.js';

import { NHAPKEO_COLS, XECHO_COLS, THANHTOAN_COLS, CONGNO_COLS, HOTRO_COLS, TROGIA_COLS, TONGHOPTRO_COLS, HOAHONG_COLS, BKLSCT_COLS, BKLSTH_COLS, TAUTONGHOP_COLS, BANKVAY_COLS, BANKTHTT_COLS, BANKTNDN_COLS, BANKPNK_COLS } from './constants/columns.js';
import { pad2, toKeyFromInput, dateKeyToday } from './utils/date-utils.js';

import { sumCols } from './services/report-service.js';
import { computeReports } from './services/report-batch.js';
import ReportWorker from './services/report-worker.js?worker&inline';
import { storageService } from './services/storage-service.js';
import { logger } from './services/logger.js';

import { $, $$ } from './utils/dom-utils.js';
import { STATE, loadDM, applyFilters } from './store/state.js';
import { setStatus, loadAllData } from './services/data-service.js';
import { renderReportTable } from './components/report-table.js';
import { initDashboardTheme, renderDashboard } from './components/dashboard.js';
import { initLoanEditor, getLoanView, refreshLoanFormatting } from './components/loan-editor.js';
import { initForestrySettings } from './components/forestry-settings.js';
import { initForestryReports } from './components/forestry-reports.js';
import { initBackupLog } from './components/backup-log.js';
import { initThemePicker } from './components/theme-picker.js';
import { initPrecisionSettings } from './components/precision-settings.js';
import { initToast } from './components/toast.js';
import { eventBus, notify } from './utils/event-bus.js';
import { loadPrecisionSettings } from './utils/hak-format.js';
import { initDisplayFormat } from './utils/display-format.js';
import { initOpeningBalance, initLuyKeMode, renderTienVayKpi, renderThttKpi } from './components/tienvay-summary.js';
import { pushUndoSnapshot, undo, redo } from './store/app-state.js';
import { backupData, restoreData, recoverInterruptedRestore } from './services/backup-restore.js';
import { loadTauAssignments } from './services/tau-assignment.js';
import { runExport } from './services/export-runner.js';

import { onDMChanged, renderDMTables } from './components/dm-tables.js';
import { closeTauModal, confirmTauAssignClick, confirmTauUnassignClick, openTauModal, renderTauRowList, tauNorm, updateTauSelectedCount } from './components/tau-modal.js';
import { BANK_INFO_MODAL_MODE, closeBankInfoModal, downloadTienVayTemplate, exportKhoanVayExcel, exportPNKPdf, exportTNDNExcel, exportTNDNPDF, openBankInfoModal } from './services/export/bank-forms.js';
import { exportAllExcel, exportBankExcel, exportLamSanExcel, exportNgayExcel } from './services/export/excel-export.js';
import { showReportTab } from './services/export/print-sheet.js';
import { setRenderedPeriod } from './services/export/report-meta.js';
import { getPendingReport, refreshReport, registerRunReport, setPendingReport, setResults } from './store/report-runtime.js';
import { closeWOModal, exportWOExcel, exportWOPDF, openWOModal } from './services/export/wo-form.js';
import { installModalA11y } from './utils/modal-a11y.js';

/* ============================================================
   [STATE] Kho dữ liệu trong bộ nhớ — nay nằm ở store/state.js (import ở trên).
   ============================================================ */

/* ============================================================
   [DATA_SERVICE] GoogleSheetService — fetch CSV (1 lần/refresh), chuẩn hoá,
   nạp vào STATE. Đây là ranh giới duy nhất chạm tới Google Sheet.
   ============================================================ */

/* ============================================================
   [DATA_SERVICE] Áp dụng bộ lọc (Đại lý / Nguồn gốc / Khách hàng / Biển số)
   — lọc hoàn toàn trong bộ nhớ (STATE), không gọi lại Google Sheet.
   ============================================================ */

/* ============================================================
   [REPORT_SERVICE] Điều phối — chạy toàn bộ các báo cáo + Dashboard theo bộ
   lọc/khoảng ngày hiện tại, gọi các hàm compute*() ở trên rồi giao cho UI_SERVICE
   render (RESULTS = model dùng chung cho bảng, dashboard, export, đối chiếu).
   ============================================================ */
const WORKER_ROW_THRESHOLD = 10_000;
let stopReportWorker;
let renderedReport;

export function runReport() {
  stopReportWorker?.();
  stopReportWorker = undefined;
  setPendingReport(null);
  const ctx = applyFilters();
  const fromKey = toKeyFromInput($('#fFrom').value);
  const toKey = toKeyFromInput($('#fTo').value);
  const reportKey = toKey ?? fromKey ?? dateKeyToday();
  const input = { ctx, fromKey, toKey, reportKey, tauAssignments: loadTauAssignments(),
    dmht: STATE.dmht, dmdl: STATE.dmdl, hosokeo: STATE.hosokeo, hdmbByKey: STATE.hdmbByKey,
    vayRecords: STATE.vayRecords, dntt: STATE.dntt, soDuDauSo: STATE.soDuDauSo,
    tienVayLuyKe: STATE.tienVayLuyKe, hdnccBySoHopDong: STATE.hdnccBySoHopDong,
    plantCode: CONFIG.NHA_MAY, hsCode: CONFIG.MA_HS };
  const period = [$('#fFrom').value, $('#fTo').value];
  const show = (result) => {
    setRenderedPeriod(period[0], period[1]); // tiêu đề Excel/PDF/In theo kỳ của số liệu, không theo ô ngày đã bị đổi sau đó
    STATE.filtered = ctx;
    renderedReport = { input, result };
    renderReports(input, result);
  };
  if (STATE.phieucan.length <= WORKER_ROW_THRESHOLD || typeof Worker === 'undefined') {
    show(computeReports(input));
    return;
  }

  const button = $('#btnLapBC');
  const label = button.textContent;
  button.textContent = 'ĐANG LẬP BÁO CÁO…';
  button.setAttribute('aria-busy', 'true');
  const request = startReportWorker(input);
  stopReportWorker = () => {
    request.cancel();
    resetButton();
  };
  function resetButton() {
    button.textContent = label;
    button.removeAttribute('aria-busy');
  }
  const task = request.result.catch((error) => {
    if (getPendingReport() !== task) return null;
    logger.warn('[Lập báo cáo] Worker không khả dụng:', error.message);
    return computeReports(input);
  }).then((result) => {
    if (result && getPendingReport() === task) show(result);
  }).finally(() => {
    if (getPendingReport() === task) {
      setPendingReport(null);
      stopReportWorker = undefined;
      resetButton();
    }
  });
  setPendingReport(task);
  return task;
}

function startReportWorker(input) {
  let worker;
  let timer;
  let cancel;
  const result = new Promise((resolve, reject) => {
    cancel = () => resolve(null);
    worker = new ReportWorker();
    worker.onmessage = ({ data }) => {
      if (data.error) reject(new Error(data.error));
      else resolve(data.result);
    };
    worker.onerror = (event) => {
      event.preventDefault();
      reject(new Error(event.message || 'Không chạy được Worker'));
    };
    worker.onmessageerror = () => reject(new Error('Không đọc được dữ liệu từ Worker'));
    timer = setTimeout(() => reject(new Error('Worker không phản hồi')), 30_000);
    worker.postMessage(input);
  }).finally(() => {
    clearTimeout(timer);
    worker?.terminate();
  });
  return { result, cancel };
}

function renderReports({ ctx, fromKey, toKey }, result) {
  const { nhap, xecho, tt, congno, hotro, trogia, tonghoptro, hoahong, tonghop, bklsct, bklsth, tautonghop, tienvay, thtt, tndn, pnk } = result;

  // tonghop.rows (không phải cả object {rows,cols,totals}) — dashboard.js (biểu đồ) đọc
  // RESULTS.tonghop như 1 mảng (`.map(...)`), phải giữ đúng shape cũ để không vỡ biểu đồ.
  setResults({ nhap: nhap, xecho: xecho, tt: tt, congno: congno, hotro: hotro, trogia: trogia, tonghoptro: tonghoptro, hoahong: hoahong, tonghop: tonghop.rows, bklsct: bklsct, bklsth: bklsth, tautonghop: tautonghop, tienvay: tienvay, thtt: thtt, tndn: tndn, pnk: pnk });

  renderReportTable('nhapkeo', nhap.rows, NHAPKEO_COLS, { 'KL hàng (KG)': nhap.totalKL, 'Thành tiền': nhap.totalTien });
  renderReportTable('xecho', xecho, XECHO_COLS, null);
  renderReportTable('thanhtoan', tt.rows, THANHTOAN_COLS, { 'Khối lượng': tt.totalKL, 'Thành tiền': tt.totalTien });
  renderReportTable('congno', congno.rows, CONGNO_COLS, { 'KL hàng (KG)': congno.totalKL, 'Thành tiền': congno.totalTien });
  renderReportTable('hotro', hotro.rows, HOTRO_COLS, { 'Khối lượng_Tấn': hotro.totalKL, 'Tiền hỗ trợ': hotro.totalTien });
  renderReportTable('trogia', trogia.rows, TROGIA_COLS, { 'Khối lượng_Tấn': trogia.totalKL, 'Tiền trợ giá': trogia.totalTien });
  renderReportTable('tonghoptro', tonghoptro, TONGHOPTRO_COLS, sumCols(tonghoptro, ['Khối lượng_Tấn','Tiền hỗ trợ','Khấu trừ thuế TNCN','Còn thanh toán']));
  renderReportTable('hoahong', hoahong, HOAHONG_COLS, sumCols(hoahong, ['Khối lượng thanh toán','Tiền hoa hồng']));
  renderReportTable('tonghop', tonghop.rows, tonghop.cols, tonghop.totals);
  renderReportTable('bklsct', bklsct.rows, BKLSCT_COLS, { 'Khối lượng (Tấn)': bklsct.totalKL, 'Thanh toán': bklsct.totalTT });
  renderReportTable('bklsth', bklsth.rows, BKLSTH_COLS, { 'Khối lượng_Tấn': bklsth.totalKL, 'Tổng trị giá': bklsth.totalTT });
  renderReportTable('tautonghop', tautonghop.rows, TAUTONGHOP_COLS, { 'Số dòng BKLS': tautonghop.totalDong, 'Khối lượng_Tấn': tautonghop.totalKL, 'Tổng thanh toán': tautonghop.totalTT });
  renderReportTable('tienvay', tienvay.rows, BANKVAY_COLS, { 'Tổng tiền vay': tienvay.totalVay, 'Tổng tiền chi': tienvay.totalChi });
  renderTienVayKpi(tienvay, fromKey); // thẻ số liệu tổng phía trên sổ — cùng số với bảng
  renderReportTable('thtt', thtt.rows, BANKTHTT_COLS, { 'Khối lượng': thtt.totalKL, 'Thành tiền': thtt.totalTien });
  renderThttKpi(thtt); // thẻ số liệu tổng Tổng hợp thanh toán — cùng số với bảng
  renderReportTable('tndn', tndn.rows, BANKTNDN_COLS, { 'Số lượng/trọng lượng': tndn.totalSL, 'Tổng giá thanh toán': tndn.totalTT });
  renderReportTable('pnk', pnk.rows, BANKPNK_COLS, { 'Khối lượng': pnk.totalKL, 'Thành tiền': pnk.totalTT });

  renderDashboard(ctx, fromKey, toKey);
}

registerRunReport(runReport);

/* ============================================================
   tổng — thuần thao tác DOM, không chứa business logic (đọc từ RESULTS/CONSTANTS).
   ============================================================ */

/* ============================================================
   [UI_SERVICE] Dashboard — KPI tính từ cùng RESULTS với các báo cáo chi tiết
   (không có công thức KPI riêng khác báo cáo), vẽ biểu đồ bằng Chart.js.
   ============================================================ */

/* ============================================================
   [UI_SERVICE] Đối chiếu Excel — nhập tay số liệu từ Excel gốc để so sánh với số
   HTML tính ra (công cụ hỗ trợ VALIDATION.md), lưu localStorage giữa các lần mở.
   ============================================================ */

/* ============================================================
   [EXPORT_SERVICE] Xuất dữ liệu: In / PDF (jsPDF + font Roboto nhúng sẵn) /
   Excel (ExcelJS, có định dạng đậm/viền/số) — luôn xuất TOÀN BỘ dữ liệu đã lọc,
   không chỉ trang đang xem.
   ============================================================ */
/* ============================================================
   [UI_SERVICE] Điều hướng / gắn sự kiện / khởi động ứng dụng (boot)
   ============================================================ */
function showSection(target){
  $$('.item', $('#navList')).forEach(function(it){ it.classList.toggle('active', it.dataset.target===target); });
  $$('.section').forEach(function(s){ s.classList.remove('active'); });
  $('#sec-'+target).classList.add('active');
  $('#side').classList.remove('open');
}
function initDefaultDates(){
  var d = new Date();
  var first = d.getFullYear()+'-'+pad2(d.getMonth()+1)+'-01';
  var todayStr = d.getFullYear()+'-'+pad2(d.getMonth()+1)+'-'+pad2(d.getDate());
  $('#fFrom').value = first; $('#fTo').value = todayStr;
}
/* [FIX] Gắn sự kiện an toàn: nếu 1 id không tồn tại trong DOM (vd lỡ gõ sai id khi sửa
   HTML sau này), bản gốc sẽ ném lỗi ngay tại addEventListener() và làm initEvents() dừng
   giữa chừng — mọi nút bấm khai báo SAU dòng lỗi đó sẽ KHÔNG được gắn sự kiện, mà không có
   cảnh báo rõ ràng nào ngoài lỗi im lặng trong console. on() chỉ bỏ qua (kèm cảnh báo
   console) đúng 1 nút bị thiếu thay vì làm hỏng toàn bộ phần còn lại của initEvents().
   Với HTML hiện tại (mọi id đều tồn tại) hành vi hoàn toàn không đổi. */
function on(selector, event, handler){
  var el = $(selector);
  if (!el){ logger.warn('[initEvents] Không tìm thấy phần tử "'+selector+'" — bỏ qua gắn sự kiện "'+event+'".'); return; }
  el.addEventListener(event, handler);
}
function applyHistoryChange(action, success, empty) {
  if (!action()) {
    notify('info', empty);
    return false;
  }
  renderDMTables();
  refreshReport();
  notify('success', success);
  return true;
}

function undoDM() {
  return applyHistoryChange(undo, 'Đã hoàn tác thay đổi danh mục.', 'Không còn thay đổi để hoàn tác.');
}

function redoDM() {
  return applyHistoryChange(redo, 'Đã làm lại thay đổi danh mục.', 'Không còn thay đổi để làm lại.');
}

function initManagedCompanySettings() {
  if (!MANAGED_COMPANY || typeof window.api?.openConfig !== 'function') return;
  const tabs = $('#configurationTabs');
  const companyPanel = $('#settingsCompany');
  const panels = [$('#settingsGeneral'), $('#settingsReport'), companyPanel];
  const buttons = [$('#settingsGeneralTab'), $('#settingsReportTab'), $('#settingsCompanyTab')];
  tabs.hidden = false;
  $('#webConfigInstructions').hidden = true;
  panels.forEach((panel, i) => {
    panel.setAttribute('role', 'tabpanel');
    panel.setAttribute('aria-labelledby', buttons[i].id);
  });
  $$('[data-company-field]', companyPanel).forEach(function (field) {
    field.textContent = MANAGED_COMPANY[field.dataset.companyField] || '—';
  });
  function select(index) {
    panels.forEach((panel, i) => { panel.hidden = i !== index; });
    buttons.forEach((button, i) => {
      const selected = i === index;
      button.classList.toggle('active', selected);
      button.setAttribute('aria-selected', String(selected));
      button.tabIndex = selected ? 0 : -1;
    });
  }
  select(0);
  buttons.forEach((button, i) => button.addEventListener('click', () => select(i)));
  tabs.addEventListener('keydown', (event) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    const current = buttons.indexOf(document.activeElement);
    if (current < 0) return;
    const last = buttons.length - 1;
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? last
      : event.key === 'ArrowRight' ? Math.min(last, current + 1) : Math.max(0, current - 1);
    event.preventDefault();
    select(next);
    buttons[next].focus();
  });
  on('#btnDesktopSheetSources', 'click', function () {
    window.api.openConfig().then(function (result) {
      if (!result?.ok) throw new Error(result?.error || 'Không mở được xác minh của HAK.');
    }).catch(function (error) {
      setStatus(error.message, 'err');
    });
  });
}

function initCompanySwitch() {
  if (!MANAGED_COMPANY || typeof window.api?.switchCompany !== 'function') return;
  const box = $('#companySwitch');
  const button = $('#btnSwitchCompany');
  box.hidden = false;
  button.addEventListener('click', async () => {
    button.disabled = true;
    try {
      const result = await window.api.switchCompany();
      if (result && result.ok === false) throw new Error(result.error || 'Không mở được màn hình chọn công ty.');
    } catch (error) {
      setStatus(error.message, 'err');
    } finally {
      button.disabled = false;
    }
  });
}

function initDesktopAccountSettings() {
  if (!MANAGED_COMPANY || typeof window.api?.getAccountMode !== 'function' ||
      typeof window.api.configureAccount !== 'function') return;
  const card = $('#desktopAccountSettings');
  const button = $('#btnConfigureAccount');
  const status = $('#desktopAccountStatus');
  let mode;
  card.hidden = false;

  function showMode(result) {
    if (!result?.ok) throw new Error(result?.error || 'Không đọc được chế độ đăng nhập.');
    if (result.canceled) return;
    mode = result.mode;
    const enabled = mode === 'account';
    button.textContent = enabled ? 'Tắt đăng nhập' : 'Bật đăng nhập';
    status.textContent = enabled ? 'Ứng dụng yêu cầu tài khoản và mật khẩu khi mở.' :
      'Chế độ một người sử dụng. Mở ứng dụng trực tiếp.';
    button.disabled = false;
  }

  window.api.getAccountMode().then(showMode).catch((error) => { status.textContent = error.message; });
  button.addEventListener('click', async () => {
    button.disabled = true;
    try {
      showMode(await window.api.configureAccount(mode === 'account' ? 'disable' : 'enable'));
    } catch (error) {
      status.textContent = error.message;
    } finally {
      button.disabled = false;
    }
  });
}

function initEvents(){
  $$('.item', $('#navList')).forEach(function(it){ it.addEventListener('click', function(){ showSection(it.dataset.target); }); });
  $$('.rtab[data-rtab]').forEach(function(b){ b.addEventListener('click', function(){ showReportTab(b.dataset.rtab); }); });
  on('#sideToggle', 'click', function(){ $('#side').classList.toggle('open'); });
  on('#btnLapBC', 'click', runReport);
  on('#btnReload', 'click', loadAllData);
  initManagedCompanySettings();
  initDesktopAccountSettings();
  initCompanySwitch();
  // [2026-09-22] Tách "Xuất tất cả Excel" thành 2 nút riêng (trước đó gộp 1 nút ra 2 file, nay
  // theo yêu cầu người dùng tách hẳn 2 nút bấm riêng): "BÁO CÁO TỔNG HỢP THÁNG" = đúng
  // exportAllExcel() cũ (Từ ngày→Đến ngày, không đổi gì); "BÁO CÁO TỔNG HỢP NGÀY" = exportNgayExcel().
  on('#btnExportAllThang', 'click', runExport('xuất Excel báo cáo tổng hợp tháng', exportAllExcel));
  on('#btnExportAllNgay', 'click', runExport('xuất Excel báo cáo tổng hợp ngày', exportNgayExcel));
  on('#btnExportAllLamSan', 'click', runExport('xuất Excel tổng hợp lâm sản', exportLamSanExcel));
  on('#btnTauModal', 'click', openTauModal);
  on('#btnTauCancel', 'click', closeTauModal);
  on('#tauModalOverlay', 'click', function(e){ if (e.target.id === 'tauModalOverlay') closeTauModal(); });
  on('#tauTenTau', 'input', renderTauRowList);
  on('#tauSelectExisting', 'change', function(){
    var t = $('#tauSelectExisting').value;
    if (t){
      $('#tauTenTau').value = t;
      var assignments = loadTauAssignments(), kh = '';
      Object.keys(assignments).some(function(k){ if (tauNorm(assignments[k].tau) === t){ kh = assignments[k].khachHang || ''; return true; } return false; });
      $('#tauKhachHang').value = kh;
    }
    renderTauRowList();
  });
  on('#tauCheckAll', 'change', function(){
    var checkedAll = $('#tauCheckAll').checked;
    $$('.tauRowChk:not(:disabled)', $('#tauRowList')).forEach(function(chk){ chk.checked = checkedAll; });
    updateTauSelectedCount();
  });
  on('#btnTauAssignConfirm', 'click', confirmTauAssignClick);
  on('#btnTauUnassign', 'click', confirmTauUnassignClick);
  on('#btnAddDL', 'click', function(){ pushUndoSnapshot(); STATE.dmdl.push({ 'Đại lý':'', 'Tên Đại lý':'', 'Sản lượng Min':0, 'Sản lượng max':0, 'Hoa hồng':0, 'Ngày bắt đầu':'', 'Ngày kết thúc':'' }); onDMChanged(); renderDMTables(); });
  on('#btnAddHT', 'click', function(){ pushUndoSnapshot(); STATE.dmht.push({ 'Nguồn gốc':'', 'Hỗ trợ':0, 'Hình thức':'Cuối tháng', 'Ngày bắt đầu':'', 'Ngày kết thúc':'' }); onDMChanged(); renderDMTables(); });
  on('#btnUndoDM', 'click', undoDM);
  on('#btnRedoDM', 'click', redoDM);
  on('#btnBackupData', 'click', backupData);
  on('#btnRestoreDataInput', 'change', function(e){
    var f = e.target.files && e.target.files[0];
    if (f) restoreData(f).then(function(){ e.target.value = ''; }); // reset input để chọn lại đúng file cũ vẫn bắn được sự kiện 'change'
  });
  // Phím tắt Ctrl+Z / Ctrl+Y (hoặc Ctrl+Shift+Z) — chỉ tác dụng khi KHÔNG đang gõ trong 1 ô
  // input/textarea/select khác (tránh chặn undo văn bản mặc định của trình duyệt trong ô nhập
  // liệu), và chỉ khi đang ở tab "Danh mục" (nơi bảng Đại lý/Hỗ trợ hiển thị) và không có hộp
  // thoại nào đang mở, để tránh hoàn tác ngầm danh mục khi người dùng đang ở tab báo cáo khác.
  document.addEventListener('keydown', function(e){
    var tag = (document.activeElement && document.activeElement.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    if (!(e.ctrlKey || e.metaKey)) return;
    var dm = document.getElementById('sec-danhmuc');
    if (!dm || !dm.classList.contains('active')) return;
    if (document.querySelector('.modalOverlay.active, dialog[open]')) return;
    var k = String(e.key || '').toLowerCase();
    if (k === 'z' && !e.shiftKey) { if (undoDM()) e.preventDefault(); }
    else if (k === 'y' || (k === 'z' && e.shiftKey)) { if (redoDM()) e.preventDefault(); }
  });
  on('#btnWOModal', 'click', openWOModal);
  on('#btnWOCancel', 'click', closeWOModal);
  on('#btnWOPdf', 'click', runExport('tạo PDF mẫu WO', exportWOPDF));
  on('#btnWOExcel', 'click', runExport('tạo Excel mẫu WO', exportWOExcel));
  on('#woModalOverlay', 'click', function(e){ if (e.target.id === 'woModalOverlay') closeWOModal(); });

  // [Báo cáo ngân hàng]
  // Nhập file Excel khoản vay (#tienVayFileInput) do components/loan-editor.js xử lý (initLoanEditor).
  on('#btnTienVayTemplate', 'click', runExport('tải file Excel mẫu', downloadTienVayTemplate));
  on('#btnLoanExport', 'click', runExport('lưu khoản vay ra Excel', function(){ return exportKhoanVayExcel(getLoanView()); }));
  on('#btnExportAllNganHang', 'click', runExport('xuất Excel báo cáo ngân hàng', exportBankExcel));
  on('#btnTNDNModal', 'click', function(){ openBankInfoModal('tndn'); });
  on('#btnPNKModal', 'click', function(){ openBankInfoModal('pnk'); });
  on('#btnBankCancel', 'click', closeBankInfoModal);
  on('#btnBankPdf', 'click', runExport('tạo file PDF', function(){ if (BANK_INFO_MODAL_MODE==='pnk') return exportPNKPdf(); else return exportTNDNPDF(); }));
  on('#btnBankExcel', 'click', runExport('tạo Excel mẫu 02/TNDN', function(){ return exportTNDNExcel(); }));
  on('#bankModalOverlay', 'click', function(e){ if (e.target.id === 'bankModalOverlay') closeBankInfoModal(); });
}

function boot(){
  // Phục hồi giao dịch khôi phục dữ liệu dở dang (mất điện/đóng app giữa chừng) TRƯỚC khi đọc dữ liệu; không phục hồi được thì dừng, không mở kho có thể sai lệch.
  recoverInterruptedRestore().then(function (r) { return r; }, function () { return { state: 'recovery_required', reason: 'journal-unreadable' }; }).then(function (r) {
    if (r.state === 'recovery_required') {
      document.body.innerHTML = '<div style="padding:32px;font:16px sans-serif;max-width:640px"><h2>Cần phục hồi dữ liệu</h2><p>Lần khôi phục dữ liệu trước bị gián đoạn và chưa hoàn nguyên được. Ứng dụng giữ nguyên dữ liệu và chưa mở để tránh sai lệch. Hãy liên hệ HAK để được hỗ trợ (RECOVERY_REQUIRED).</p></div>';
      return;
    }
    bootCore();
    if (r.state === 'rolled_back') notify('warning', 'Lần khôi phục dữ liệu trước bị gián đoạn nên dữ liệu đã được hoàn nguyên về trạng thái trước đó.');
  });
}

function bootCore(){
  // [Logger] Cho phép đổi cấp độ log ngay từ console trình duyệt lúc hỗ trợ từ xa, không cần
  // sửa code (vd gõ: app.logger.setLevel('DEBUG')) — đúng như JSDoc của services/logger.js đã
  // mô tả từ đầu (trước đây "app" chưa thực sự được gán ra window, sửa nốt cho đúng lời hứa).
  if (typeof window !== 'undefined') window.app = { logger: logger, storageService: storageService };
  if (typeof document !== 'undefined') installModalA11y(document);
  // [CONFIG] Gán tên công ty ra sidebar + tiêu đề trang từ CONFIG.TEN_CONG_TY thay vì để cứng
  // trong HTML — để công cụ tạo file cấu hình riêng (config.html) chỉ cần đổi CONFIG là mọi nơi
  // hiển thị tên công ty đều tự khớp theo (sidebar, tiêu đề trang, báo cáo Excel/PDF).
  if (typeof document !== 'undefined') {
    var brandEl = $('#brandCompanyName');
    if (brandEl) brandEl.textContent = CONFIG.TEN_CONG_TY;
    document.title = 'Hệ thống báo cáo — ' + CONFIG.TEN_CONG_TY;
    var woKhoInput = $('#bankNhapTaiKho');
    if (woKhoInput) woKhoInput.placeholder = 'VD: Nhà máy dăm gỗ ' + CONFIG.TEN_CONG_TY;
  }
  installGlobalErrorHandlers();
  initToast();
  initThemePicker();
  initDashboardTheme();
  loadPrecisionSettings();
  initPrecisionSettings();
  eventBus.on('precision:change', () => {
    refreshLoanFormatting();
    if (renderedReport) renderReports(renderedReport.input, renderedReport.result);
  });
  initDisplayFormat(() => {
    refreshLoanFormatting();
    if (renderedReport) renderReports(renderedReport.input, renderedReport.result);
  });
  initDefaultDates();
  loadDM();
  renderDMTables();
  initEvents();
  initForestrySettings();
  initForestryReports();
  initBackupLog();
  initLoanEditor(refreshReport);
  initLuyKeMode(refreshReport); // lũy kế trong kỳ báo cáo (mặc định) / từ đầu sổ
  initOpeningBalance(refreshReport); // số dư đầu kỳ nhập tay của Sổ chi tiết tiền vay
  loadAllData();
  preloadExportLibsWhenIdle();
}

/**
 * [PERF-06] Nạp sẵn thư viện xuất file khi trình duyệt RẢNH, ~3 giây sau khi mở app — mở app vẫn
 * nhanh (không nạp lúc khởi động), còn lần bấm xuất file đầu tiên thường đã có sẵn thư viện, không
 * phải chờ thêm ~0,3 giây. Lỗi nạp ở đây bị bỏ qua: khi bấm xuất, runExport() sẽ nạp lại và báo lỗi rõ.
 */
function preloadExportLibsWhenIdle(){
  if (typeof window === 'undefined') return;
  setTimeout(function(){
    var run = function(){ ensureExportLibs().catch(function(e){ logger.warn('[Xuất file] Nạp sẵn thư viện chưa được:', e.message); }); };
    if (window.requestIdleCallback) window.requestIdleCallback(run, { timeout: 15000 }); else run();
  }, 3000);
}

/**
 * [SỬA 2026-09-23 — xử lý lỗi] Trước đây mọi lỗi phát sinh khi bấm nút (xuất Excel/PDF, lập báo
 * cáo với dữ liệu bất thường...) chỉ nằm trong console của trình duyệt — người dùng bấm nút rồi
 * KHÔNG thấy gì xảy ra, không biết là lỗi hay đang chạy (đã tái hiện: lỗi khi ghi file Excel →
 * không file, không thông báo). Nay mọi lỗi chưa được xử lý đều hiện lên thanh trạng thái (chấm
 * đỏ) kèm nội dung lỗi, để người dùng biết thao tác vừa rồi CHƯA hoàn tất và báo lại khi cần.
 * Không chặn/không đổi luồng xử lý nào — chỉ hiển thị.
 */
function installGlobalErrorHandlers(){
  if (typeof window === 'undefined' || window.__bcErrHandlers) return;
  window.__bcErrHandlers = true;
  function show(msg){
    msg = String(msg || 'Lỗi không xác định').replace(/^Uncaught\s+/, '');
    logger.error('[Lỗi chưa xử lý] ' + msg);
    try { setStatus('Có lỗi — thao tác vừa rồi chưa hoàn tất: ' + msg, 'err'); } catch { /* thanh trạng thái chưa sẵn sàng */ }
  }
  // Bỏ qua 2 "lỗi" vô hại mà trình duyệt vẫn bắn ra window.onerror: cảnh báo vòng lặp
  // ResizeObserver (Chart.js tự co giãn biểu đồ) và "Script error." (lỗi từ nguồn ngoài, không có
  // nội dung) — không phải lỗi của thao tác người dùng, hiện lên sẽ gây báo động giả.
  window.addEventListener('error', function(e){ if (e && e.message && !/ResizeObserver loop|^Script error\.?$/i.test(e.message)) show(e.message); });
  window.addEventListener('unhandledrejection', function(e){ var r = e && e.reason; show(r && r.message ? r.message : r); });
}
if (typeof document !== 'undefined') document.addEventListener('DOMContentLoaded', boot);
