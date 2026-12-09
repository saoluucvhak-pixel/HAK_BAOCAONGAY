// Server tĩnh đơn giản, KHÔNG cần cài thêm gì (chỉ dùng module có sẵn của Node.js, không cần
// internet/npm) — chỉ để mở dist/index.html qua http://localhost thay vì mở trực tiếp kiểu
// double-click (file://). Một số trình duyệt/máy chặn app gọi dữ liệu Google Sheet khi mở kiểu
// file://, nhưng lại cho phép bình thường khi mở qua http://localhost — dùng file này để mở
// đúng theo cách chạy được, không cần biết lập trình, không cần "npm run dev".
//
// Cách dùng: double-click "start.bat" (Windows) hoặc "start.sh" (Mac/Linux). File này tự chạy,
// tự mở trình duyệt tới http://localhost:8791 — dùng y hệt như trước, không có gì khác trên
// giao diện.
import http from 'http';
import fs from 'fs';
import path from 'path';
import { exec } from 'child_process';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(__dirname, 'dist');
const PORT = 8791;
// Chỉ lắng nghe trên vòng lặp nội bộ: máy khác trong mạng LAN không truy cập được server tĩnh này.
const HOST = '127.0.0.1';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

/**
 * Đổi URL yêu cầu thành đường dẫn tệp NẰM TRONG thư mục dist.
 * 400: URL mã hóa lỗi (decodeURIComponent ném lỗi) hoặc chứa byte NUL; 403: đường dẫn sau chuẩn hóa nằm ngoài dist
 * (kể cả thư mục anh em có cùng tiền tố như "dist-evil", nên so với DIST_DIR + path.sep chứ không chỉ startsWith(DIST_DIR)).
 */
export function resolveRequest(rawUrl, distDir = DIST_DIR) {
  let reqPath;
  try { reqPath = decodeURIComponent(String(rawUrl || '/').split('?')[0].split('#')[0]); }
  catch { return { status: 400 }; }
  if (reqPath.includes('\0')) return { status: 400 };
  const root = path.resolve(distDir);
  // Bỏ dấu gạch đầu để path.resolve không coi là đường dẫn tuyệt đối và bỏ qua thư mục gốc.
  const relative = reqPath === '/' ? 'index.html' : reqPath.replace(/^[\\/]+/, '');
  const filePath = path.resolve(root, relative);
  if (filePath !== root && !filePath.startsWith(root + path.sep)) return { status: 403 };
  return { status: 200, filePath, reqPath };
}

export function createStaticServer(distDir = DIST_DIR) {
  return http.createServer((req, res) => {
    const resolved = resolveRequest(req.url, distDir);
    if (resolved.status === 400) { res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('Bad Request'); return; }
    if (resolved.status === 403) { res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('Forbidden'); return; }
    fs.readFile(resolved.filePath, function (err, data) {
      if (err) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('Không tìm thấy: ' + resolved.reqPath); return; }
      var ext = path.extname(resolved.filePath);
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      res.end(data);
    });
  });
}

function start() {
  const server = createStaticServer();
  server.on('error', function (err) {
    if (err.code === 'EADDRINUSE') {
      console.log('Cổng ' + PORT + ' đang bận (có thể cửa sổ trước chưa đóng hẳn) — mở lại http://localhost:' + PORT + '/index.html là được, không cần chạy lại.');
    } else {
      console.log('Lỗi khởi động server: ' + err.message);
    }
  });
  server.listen(PORT, HOST, function () {
    // Giữ địa chỉ "localhost" (không đổi sang 127.0.0.1) để không đổi nguồn gốc lưu trữ của trình duyệt (localStorage) của người đang dùng.
    var url = 'http://localhost:' + PORT + '/index.html';
    console.log('Đang chạy tại: ' + url);
    console.log('(Cứ để cửa sổ này mở trong lúc dùng báo cáo; đóng cửa sổ này hoặc bấm Ctrl+C khi xong việc.)');
    var opener = process.platform === 'win32' ? 'start ""' : (process.platform === 'darwin' ? 'open' : 'xdg-open');
    exec(opener + ' ' + url, function () { /* im lặng nếu máy không tự mở được trình duyệt — người dùng tự copy link ở trên dán vào trình duyệt */ });
  });
}

// Chỉ tự chạy khi được gọi trực tiếp (node server.mjs); import để kiểm thử không mở cổng.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) start();
