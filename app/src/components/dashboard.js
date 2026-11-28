/**
 * [COMPONENT] Dashboard — KPI tính từ cùng RESULTS với các báo cáo chi tiết (không có công
 * thức KPI riêng khác báo cáo), vẽ biểu đồ bằng Chart.js. Logic GIỮ NGUYÊN 100% so với bản gốc.
 *
 * [SỬA — Phase 3.4] Chart.js trước đây nạp qua <script src="cdn..."> — nếu mạng/máy chặn CDN
 * thì `typeof Chart === 'undefined'` và dashboard không vẽ được biểu đồ nào (âm thầm, không có
 * thông báo lỗi). Đã sửa: `import { color } from 'chart.js/helpers';
import { eventBus } from '../utils/event-bus.js';
import Chart from 'chart.js/auto'` — bundle thẳng vào
 * `dist/index.html`, tự đăng ký đủ mọi loại biểu đồ giống hệt bản UMD CDN cũ, không phụ thuộc
 * mạng nữa. Xem BUG_FIXED.md.
 *
 * `RESULTS` được import từ `legacy-app.js` (nơi `runReport()` gán giá trị) — cạnh phụ thuộc
 * vòng an toàn tương tự `components/report-table.js` (xem ghi chú ở đó), vì `renderDashboard()`
 * chỉ được GỌI (từ `runReport()`) sau khi `RESULTS` đã được gán, không phải lúc import module.
 * @module components/dashboard
 */
import { color } from 'chart.js/helpers';
import { eventBus } from '../utils/event-bus.js';
import Chart from 'chart.js/auto';
import { $ } from '../utils/dom-utils.js';
import { fmtMoney, fmtKL, parseNum } from '../utils/number-utils.js';
import { fmtDate, inDateRange } from '../utils/date-utils.js';
import { displayDecimal } from '../utils/display-format.js';
import { RESULTS } from '../store/report-runtime.js';
import { fitCardsIn } from './card-fit.js';

const CHARTS = {};

export function renderDashboard(ctx, dashFromKey, dashToKey) {
  var r = RESULTS;
  var soXe = new Set(r.nhap.rows.map(function (x) { return x['Biển số 1']; }).filter(Boolean)).size;
  // [CHUẨN HAK] Bảng/báo cáo không kèm "đ" (đơn vị ghi ở tiêu đề); thẻ KPI là con số đứng riêng nên
  // ghi đơn vị ngay sau số, giống "tấn"/"xe" ở các thẻ khác.
  var cards = [
    ['TỔNG NHẬP', fmtKL(r.nhap.totalKL / 1000) + ' tấn', 'c1'],
    ['GIÁ TRỊ NHẬP', fmtMoney(r.nhap.totalTien) + ' đ', 'c1'],
    ['TỔNG THANH TOÁN', fmtMoney(r.tt.totalTien) + ' đ', 'c2'],
    ['CÔNG NỢ', fmtMoney(r.congno.totalTien) + ' đ', 'c4'],
    ['SỐ XE', displayDecimal(soXe, 3) + ' xe', 'c2'],
    ['XE CHỜ > 1 GIỜ', displayDecimal(r.xecho.length, 3) + ' xe', 'c3'],
    ['HỖ TRỢ TÀI XẾ', fmtMoney(r.hotro.totalTien) + ' đ', 'c3'],
    ['TRỢ GIÁ', fmtMoney(r.trogia.totalTien) + ' đ', 'c3'],
    // [MỚI 2026-09-22] Theo dõi "bao nhiêu nguyên liệu phục vụ tàu nào" — r.tautonghop tính trên
    // TOÀN BỘ hồ sơ đã gán tàu (không giới hạn theo khoảng ngày đang lọc), xem runReport().
    ['SỐ TÀU ĐANG THEO DÕI', displayDecimal(r.tautonghop.rows.length, 3) + ' tàu', 'c4'],
    ['NGUYÊN LIỆU ĐÃ XUẤT THEO TÀU', fmtKL(r.tautonghop.totalKL) + ' tấn', 'c4']
  ];
  $('#dashCards').innerHTML = cards.map(function (c) {
    return '<div class="card ' + c[2] + '"><div class="lbl">' + c[0] + '</div><div class="val">' + c[1] + '</div></div>';
  }).join('');
  fitCardValues();

  var labels = r.tonghop.map(function (x) { return fmtDate(x['Ngày']); });
  var klData = r.tonghop.map(function (x) { return +x['Khối lượng nhập'].toFixed(2); });
  var gtData = r.tonghop.map(function (x) { return x['Giá trị nhập']; });

  var byDL = {}, byNG = {};
  ctx.phieucan.forEach(function (row) {
    if (!inDateRange(row['Ngày cân 1'], dashFromKey, dashToKey)) return;
    var kl = (parseNum(row['KL hàng (KG)']) || 0) / 1000;
    var dl = row['ĐL'] || '(khác)'; byDL[dl] = (byDL[dl] || 0) + kl;
    var ng = row['NG'] || '(khác)'; byNG[ng] = (byNG[ng] || 0) + kl;
  });

  const theme = readChartTheme();
  drawChart(theme, 'chartKLNgay', 'bar', labels, [{ label: 'Khối lượng (tấn)', data: klData }]);
  drawChart(theme, 'chartGTNgay', 'line', labels, [{ label: 'Giá trị (đ)', data: gtData, fill: true, tension: .25 }]);
  drawChart(theme, 'chartDL', 'bar', Object.keys(byDL), [{ label: 'Tấn', data: Object.values(byDL) }]);
  drawChart(theme, 'chartNG', 'bar', Object.keys(byNG), [{ label: 'Tấn', data: Object.values(byNG) }]);

  // [MỚI 2026-09-22] "Dashboard có theo dõi bao nhiêu nguyên liệu phục vụ tàu nào" — mỗi cột là
  // 1 Tàu (nhãn kèm khách hàng), chiều cao = tổng khối lượng (tấn) đã gán cho tàu đó.
  var tauLabels = r.tautonghop.rows.map(function (x) { return x['Tàu'] + (x['Khách hàng xuất'] ? (' (' + x['Khách hàng xuất'] + ')') : ''); });
  var tauData = r.tautonghop.rows.map(function (x) { return +x['Khối lượng_Tấn'].toFixed(2); });
  drawChart(theme, 'chartTau', 'bar', tauLabels, [{ label: 'Tấn', data: tauData }]);
}

/**
 * [SỬA 2026-09-23] Người dùng báo: đơn vị tiền "đ" (và "tấn"/"xe") bị xuống dòng riêng 1 mình
 * khi số tiền dài, nhìn mất cân đối. Nguyên nhân: `.card .val` không có white-space:nowrap nên
 * trình duyệt tự ngắt dòng ở khoảng trắng trước đơn vị khi không đủ chỗ. Đã sửa bằng cách CHO
 * KHÔNG XUỐNG DÒNG (nowrap) rồi tự co nhỏ cỡ chữ (không đổi SỐ LIỆU/định dạng số, chỉ đổi cỡ chữ
 * hiển thị) cho tới khi vừa đúng 1 dòng trong bề rộng thẻ — tự thích ứng theo mọi kích thước màn
 * hình/độ dài số tiền, không cần sửa lại mỗi khi số liệu thay đổi.
 */
function fitCardValues() {
  fitCardsIn($('#dashCards'));
}

export function initDashboardTheme() {
  eventBus.on('theme:change', updateChartTheme);
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', updateChartTheme);
}

function readChartTheme() {
  const style = getComputedStyle(document.documentElement);
  const token = (name) => style.getPropertyValue('--' + name).trim();
  const accent = token('accent');
  const palette = {
    chartKLNgay: accent,
    chartGTNgay: color(token('ok')).mix(color(accent), 0.55).hexString(),
    chartDL: token('champ'),
    chartNG: color(token('err')).mix(color(accent), 0.55).hexString(),
    chartTau: token('accent-2')
  };
  return { palette, ink: token('ink'), line: token('line') };
}

function styleDataset(id, type, dataset, theme) {
  const shade = theme.palette[id];
  dataset.borderColor = shade;
  dataset.backgroundColor = type === 'line' ? color(shade).alpha(0.15).rgbString() : shade;
}

function updateChartTheme() {
  const theme = readChartTheme();
  for (const [id, chart] of Object.entries(CHARTS)) {
    const { labels, datasets } = chart.data;
    drawChart(theme, id, chart.config.type, labels, datasets);
  }
}

function drawChart(theme, canvasId, type, labels, datasets) {
  const canvas = document.getElementById(canvasId);
  if (!canvas) return;
  CHARTS[canvasId]?.destroy();
  styleDataset(canvasId, type, datasets[0], theme);
  const axisStyle = { ticks: { color: theme.ink }, grid: { color: theme.line } };
  CHARTS[canvasId] = new Chart(canvas, {
    type,
    data: { labels, datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: datasets.length > 1 } },
      scales: { x: { ...axisStyle }, y: { ...axisStyle, beginAtZero: true } }
    }
  });
}
