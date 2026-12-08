/**
 * Xuất PDF báo cáo kiểm lâm (mẫu 04, 14, 29): cùng dữ liệu trang (`forestryPrintPages`) với bản Word/Excel.
 * Nhận `{ jsPDF }` (đã gắn jspdf-autotable) giống cách `forestryWorkbook(ExcelJS, pages)` nhận ExcelJS,
 * nên chạy được cả trong trình duyệt lẫn Node (test). Không import pdf-export.js để tránh kéo theo mã chỉ có ở trình duyệt.
 * Phông Roboto nhúng sẵn (có dấu tiếng Việt); không có chữ nghiêng riêng nên chữ nghiêng dùng chữ thường.
 * @module services/export/forestry-pdf
 */
import { PDF_FONT_BOLD_B64, PDF_FONT_REGULAR_B64 } from '../../config/pdf-fonts.js';
import { displayDecimal } from '../../utils/display-format.js';

const country = 'CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM';
const motto = 'Độc lập - Tự do - Hạnh phúc';
const MARGIN = 10;

function registerFonts(doc) {
  // addFont chỉ có hiệu lực trên đúng document đang truyền vào: phải gọi lại cho mỗi document mới.
  doc.addFileToVFS('Roboto-Regular.ttf', PDF_FONT_REGULAR_B64);
  doc.addFont('Roboto-Regular.ttf', 'Roboto', 'normal');
  doc.addFileToVFS('Roboto-Bold.ttf', PDF_FONT_BOLD_B64);
  doc.addFont('Roboto-Bold.ttf', 'Roboto', 'bold');
}

function formLabel(page) {
  return 'Mẫu số ' + page.number + (page.description ? ': ' + page.description : '');
}

/** Hàng tiêu đề nhiều tầng: mỗi ô chỉ nằm ở hàng nó bắt đầu, autoTable tự bỏ qua cột đã bị rowSpan chiếm. */
function headRows(page) {
  return page.headers.map(cells => [...cells].sort((a, b) => a.column - b.column).map(cell => ({
    content: cell.text, colSpan: cell.across, rowSpan: cell.down,
  })));
}

function bodyRows(page) {
  const count = page.widths.length;
  const rows = page.rows.length ? page.rows : Array.from({ length: 3 }, () => Array(count).fill(''));
  const precision = page.number === '14' ? 2 : 3;
  return rows.map(row => row.map((value, index) => {
    const numeric = typeof value === 'number' && (index !== 0 || page.number === '04');
    return { content: numeric ? displayDecimal(value, precision, precision) : String(value ?? ''), styles: { halign: numeric ? 'right' : 'center' } };
  }));
}

function drawPage(doc, page) {
  const width = doc.internal.pageSize.getWidth();
  const height = doc.internal.pageSize.getHeight();
  const content = width - 2 * MARGIN;
  const half = content / 2;
  const text = (value, x, y, { size = 9, bold = false, align = 'left' } = {}) => {
    doc.setFont('Roboto', bold ? 'bold' : 'normal');
    doc.setFontSize(size);
    doc.text(String(value ?? ''), x, y, { align });
  };

  text(formLabel(page), page.number === '14' ? width - MARGIN : MARGIN, 12, { bold: true, align: page.number === '14' ? 'right' : 'left' });
  const lines = [[page.unit ?? '', country, true], [page.company, motto, true], ['', page.reference ?? '', false]];
  lines.forEach(([left, right, bold], index) => {
    const y = 18 + index * 5;
    text(left, MARGIN + half / 2, y, { bold, align: 'center' });
    text(right, MARGIN + half + half / 2, y, { bold, align: 'center' });
  });
  text(page.title, width / 2, 38, { size: 13, bold: true, align: 'center' });
  text('(' + page.period + ')', width / 2, 44, { size: 9, align: 'center' });

  const total = page.widths.reduce((sum, value) => sum + value, 0);
  const columnStyles = Object.fromEntries(page.widths.map((value, index) => [index, { cellWidth: value * content / total }]));
  doc.autoTable({
    startY: 48,
    head: headRows(page),
    body: bodyRows(page),
    theme: 'grid',
    margin: { left: MARGIN, right: MARGIN, top: MARGIN, bottom: MARGIN },
    tableWidth: content,
    columnStyles,
    styles: {
      font: 'Roboto', fontSize: page.number === '04' ? 5.5 : 7.5, cellPadding: 0.8, halign: 'center', valign: 'middle',
      lineColor: [0, 0, 0], lineWidth: 0.1, textColor: [0, 0, 0], overflow: 'linebreak',
    },
    headStyles: { fillColor: [255, 255, 255], textColor: [0, 0, 0], fontStyle: 'bold' },
    showHead: 'everyPage',
  });

  let y = (doc.lastAutoTable?.finalY ?? 48) + 8;
  if (y + 32 > height - MARGIN) { doc.addPage('a4', page.landscape ? 'landscape' : 'portrait'); y = MARGIN + 4; }
  const columns = [MARGIN + half / 2, MARGIN + half + half / 2];
  if (page.number === '29') text('……, ngày …… tháng …… năm ………', columns[1], y, { align: 'center' });
  page.signatures.forEach((name, index) => {
    text(name, columns[index], y + 6, { size: 10, bold: true, align: 'center' });
    text(page.signatureNotes[index], columns[index], y + 11, { size: 8, align: 'center' });
  });
  y += 30;
  if (page.notes) {
    text('Ghi chú', MARGIN, y, { bold: true });
    y += 5;
    doc.setFont('Roboto', 'normal');
    doc.setFontSize(8);
    for (const note of page.notes) {
      for (const line of doc.splitTextToSize(note, content)) {
        if (y > height - MARGIN) { doc.addPage('a4', page.landscape ? 'landscape' : 'portrait'); y = MARGIN + 4; }
        doc.text(line, MARGIN, y);
        y += 4;
      }
    }
  }
}

/** @returns {ArrayBuffer} nội dung file PDF, mỗi biểu mẫu bắt đầu ở trang mới theo hướng giấy của mẫu. */
export function forestryPdf({ jsPDF }, pages) {
  const first = pages[0];
  // compress: nén luồng nội dung (Flate). Không nén, mỗi trang ~85–100 KB nên báo cáo cả năm vượt giới hạn 50 MB của desktop; nén không đổi chữ, số, bảng hay vị trí.
  const doc = new jsPDF({ orientation: first?.landscape === false ? 'portrait' : 'landscape', unit: 'mm', format: 'a4', compress: true });
  registerFonts(doc);
  pages.forEach((page, index) => {
    if (index > 0) doc.addPage('a4', page.landscape ? 'landscape' : 'portrait');
    drawPage(doc, page);
  });
  return doc.output('arraybuffer');
}
