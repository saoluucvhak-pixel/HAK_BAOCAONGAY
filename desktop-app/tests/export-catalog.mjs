// Danh mục nút xuất của app (khớp docs/BAO_CAO_DANH_MUC_NUT_XUAT.md) để driver CDP bấm từng nút và bắt tệp tải xuống.
// Mỗi mục: id (tên tệp ra), group, ext, steps (các bộ chọn bấm lần lượt; nút trong hộp thoại cần mở hộp thoại trước).
export const TABLE_KEYS = ['nhapkeo', 'xecho', 'thanhtoan', 'congno', 'hotro', 'trogia', 'tonghoptro', 'hoahong', 'tonghop', 'bklsct', 'bklsth', 'tautonghop', 'tienvay', 'thtt'];
export const GROUPS = {
  bang: TABLE_KEYS.flatMap((key) => [
    { id: key + '.xlsx', ext: 'xlsx', steps: [`[data-tools="${key}"] [data-act="excel"]`] },
    { id: key + '.pdf', ext: 'pdf', steps: [`[data-tools="${key}"] [data-act="pdf"]`] },
  ]),
  tonghop: [
    { id: 'tonghop-thang.xlsx', ext: 'xlsx', steps: ['#btnExportAllThang'] },
    { id: 'tonghop-ngay.xlsx', ext: 'xlsx', steps: ['#btnExportAllNgay'] },
    { id: 'lamsan.xlsx', ext: 'xlsx', steps: ['#btnExportAllLamSan'] },
  ],
  nganhang: [
    { id: 'nganhang.xlsx', ext: 'xlsx', steps: ['#btnExportAllNganHang'] },
    { id: 'khoanvay.xlsx', ext: 'xlsx', steps: ['#btnLoanExport'] },
    { id: 'mau-tienvay.xlsx', ext: 'xlsx', steps: ['#btnTienVayTemplate'] },
  ],
  wo: [
    { id: 'WO.pdf', ext: 'pdf', steps: ['#btnWOModal', '#btnWOPdf'] },
    { id: 'WO.xlsx', ext: 'xlsx', steps: ['#btnWOModal', '#btnWOExcel'] },
  ],
  tndn: [
    { id: 'TNDN.pdf', ext: 'pdf', steps: ['#btnTNDNModal', '#btnBankPdf'] },
    { id: 'TNDN.xlsx', ext: 'xlsx', steps: ['#btnTNDNModal', '#btnBankExcel'] },
    { id: 'tndn-bang.xlsx', ext: 'xlsx', steps: ['[data-tools="tndn"] [data-act="excel"]'] },
    { id: 'PNK.pdf', ext: 'pdf', steps: ['#btnPNKModal', '#btnBankPdf'] },
    { id: 'pnk-bang.xlsx', ext: 'xlsx', steps: ['[data-tools="pnk"] [data-act="excel"]'] },
  ],
};
export const GROUP_NAMES = Object.keys(GROUPS);
// Nút xuất không chụp được bằng tải xuống của trình duyệt (xem tài liệu danh mục): In (window.print), kiểm lâm (có lệnh riêng fgen/fexp), sao lưu JSON (lệnh backup), khóa sao lưu, trang cấu hình.
export const NOT_COVERED = ['[data-act="print"] (window.print: hộp thoại in của hệ điều hành)', '#btnBackupData (lệnh backup)', '#btnExportBackupKey (hộp thoại lưu native + mật khẩu)', '#forestryExport/#forestryWord/#forestryPdf (lệnh fgen + fexp)'];
