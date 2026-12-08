// Thư mục sao lưu của app desktop: chọn, nhớ, lưu file sao lưu và đọc lại để khôi phục từ nhật ký.
// Không phụ thuộc Electron (nhận `dialog` từ main.js) để kiểm thử được riêng. Dữ liệu từ giao diện luôn bị kiểm tra lại ở đây.
//
// Định danh và toàn vẹn (HAK Group V3.3 §10): mỗi file sao lưu có file đi kèm "<tên>.manifest.json" (backupFormatVersion, productId,
// companyId, mst, databaseId, appVersion, createdAt UTC, backupType, files[{path,size,sha256}]). File sao lưu giữ nguyên định dạng cũ nên
// bản web và bản cũ vẫn đọc được. Khi khôi phục qua read(): khác sản phẩm/MST bị từ chối; cùng MST khác databaseId cần xác nhận thay thế;
// manifest thiếu/hỏng/schema mới hơn, hash hoặc kích thước lệch → từ chối. Checksum chỉ phát hiện hỏng, không chứng minh nguồn gốc.
// v1 (không chữ ký) luôn qua luồng legacy (xác nhận + Install Admin), kể cả kho chưa từng có v2. Giới hạn: không có trust anchor độc lập nên không chống được người có toàn quyền hệ điều hành.
// Không truyền `identity` thì không có manifest (chỉ dùng cho kiểm thử cũ; main.js luôn truyền).
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { writeFileAtomic } = require('./atomic-file');

const MAX_BYTES = 100 * 1024 * 1024;
const NAME = /^BaoCaoNgay_Backup_(?:Nam_\d{4}_)?\d{4}-\d{2}-\d{2}\.json$/;
const MANIFEST_SUFFIX = '.manifest.json';
const MANIFEST_MAX_BYTES = 64 * 1024;
const FORMAT_VERSION = 2;   // v2 thêm provenance (HMAC theo khóa của kho dữ liệu này); v1 vẫn đọc được
const KEY_FILE = 'backup-provenance.key';
const sortKeys = (value) => Array.isArray(value) ? value.map(sortKeys)
  : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, sortKeys(value[key])])) : value;
/** Bản tuần tự hóa chuẩn tắc của TOÀN BỘ manifest (khóa sắp xếp, JSON có ranh giới rõ) trừ mac; mọi trường (phiên bản, sản phẩm, MST, databaseId, phạm vi, loại, danh sách file…) đều được ký. */
const canonicalManifest = (manifest) => JSON.stringify(sortKeys({ ...manifest, provenance: { alg: manifest.provenance.alg, keyId: manifest.provenance.keyId } }));
const sha256 = (data) => crypto.createHash('sha256').update(data).digest('hex');
const fail = (code, error) => ({ ok: false, code, error });
const NO_FOLDER = { ok: false, code: 'no-folder', error: 'Chưa chọn thư mục sao lưu.' };

/** Ghi file mới, không ghi đè: ghi vào file tạm rồi đưa vào tên đích. Đĩa đầy/rút USB giữa chừng chỉ để lại file tạm (đã dọn), không để lại file sao lưu cắt cụt mang tên hợp lệ. */
function writeNew(destination, data) {
  const temp = destination + '.tmp-' + process.pid + '-' + Date.now();
  try {
    const fd = fs.openSync(temp, 'wx');
    try { fs.writeSync(fd, data, 0, data.length); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    try { fs.linkSync(temp, destination); } // nguyên tử và không ghi đè: trùng tên báo EEXIST
    catch (error) {
      if (error.code === 'EEXIST') throw error;
      // Ổ không hỗ trợ liên kết cứng (FAT/exFAT của USB): đổi tên sau khi kiểm tra tên chưa có.
      if (fs.existsSync(destination)) { const exists = new Error('exists'); exists.code = 'EEXIST'; throw exists; }
      fs.renameSync(temp, destination);
    }
  } finally { fs.rmSync(temp, { force: true }); }
}

function createBackupFolder({ dialog, getWindow, userDataDir, identity = null, audit = () => {}, validateFolder = null, installAuth = null, protect = (buf) => buf, unprotect = (buf) => buf }) {
  const stateFile = path.join(userDataDir, 'backup-folder.json');
  const keyFile = path.join(userDataDir, KEY_FILE);

  /**
   * Khóa nguồn gốc của kho dữ liệu này, bảo vệ bằng `protect/unprotect` (main truyền Electron safeStorage = DPAPI trên Windows). Ghi nguyên tử, loại trừ lẫn nhau
   * (không ghi đè), tạo ĐÚNG MỘT LẦN: phân biệt CHƯA CÓ khóa với khóa HỎNG/không giải mã được; khóa hỏng KHÔNG bị thay thế âm thầm (sao lưu mới bị từ chối,
   * bản cũ chỉ khôi phục qua xác thực quản trị bản cài). Không bảo vệ trước người có toàn quyền hệ điều hành.
   */
  function readKey() {
    let text;
    try { text = fs.readFileSync(keyFile, 'utf8'); } catch (error) { return error.code === 'ENOENT' ? { state: 'missing' } : { state: 'corrupt' }; }
    try {
      const saved = JSON.parse(text);
      if (saved.v !== 2 || !/^[0-9a-f]{32}$/.test(saved.keyId) || typeof saved.key !== 'string') return { state: 'corrupt' };
      const raw = unprotect(Buffer.from(saved.key, 'base64'));
      return /^[0-9a-f]{64}$/.test(raw.toString('utf8')) ? { state: 'ok', keyId: saved.keyId, key: raw.toString('utf8') } : { state: 'corrupt' };
    } catch { return { state: 'corrupt' }; }
  }
  function ensureKey() {
    const current = readKey();
    if (current.state !== 'missing') return current;
    fs.mkdirSync(userDataDir, { recursive: true });
    const keyId = crypto.randomBytes(16).toString('hex'), key = crypto.randomBytes(32).toString('hex');
    try { writeNew(keyFile, Buffer.from(JSON.stringify({ v: 2, keyId, key: protect(Buffer.from(key, 'utf8')).toString('base64') }), 'utf8')); }
    catch (error) { if (error.code !== 'EEXIST') return { state: 'corrupt' }; }   // tiến trình khác vừa tạo: đọc lại bản đó
    return readKey();
  }
  const macOf = (key, manifest) => crypto.createHmac('sha256', Buffer.from(key.key, 'hex')).update('hak-backup-manifest-v2\n' + canonicalManifest(manifest)).digest('hex');

  function folder() {
    try {
      const saved = JSON.parse(fs.readFileSync(stateFile, 'utf8')).folder;
      return typeof saved === 'string' && fs.statSync(saved).isDirectory() ? saved : '';
    } catch { return ''; }
  }

  async function choose() {
    const result = await dialog.showOpenDialog(getWindow(), {
      title: 'Chọn thư mục sao lưu',
      properties: ['openDirectory', 'createDirectory'],
      defaultPath: folder() || undefined,
    });
    if (!result || result.canceled || !result.filePaths?.length) return { ok: true, canceled: true };
    let selected = path.resolve(result.filePaths[0]);
    const rejected = (error) => ({ ok: false, code: error.code || 'DATA_DIR_CONFLICT', error: error.safeMessage || 'Không dùng được thư mục này. Hãy chọn thư mục khác.' });
    if (validateFolder) {
      // Không chọn thư mục chồng lấn dữ liệu của công ty khác / của chính công ty này (V3.3 §05, TC-20/21).
      try { selected = validateFolder(selected, false); } catch (error) { return rejected(error); }
    }
    let previous = null;
    try { previous = fs.readFileSync(stateFile, 'utf8'); } catch { /* chưa có lựa chọn trước */ }
    try {
      if (!fs.statSync(selected).isDirectory()) throw new Error('not a directory');
      writeFileAtomic(stateFile, JSON.stringify({ folder: selected }));
    } catch {
      return { ok: false, error: 'Không dùng được thư mục này. Hãy chọn thư mục khác.' };
    }
    if (validateFolder) {
      // Ghi vào danh mục công ty SAU CÙNG: lỗi ở các bước trên không để lại thư mục sao lưu "ma" trong danh mục.
      try { validateFolder(selected, true); } catch (error) {
        try { if (previous === null) fs.rmSync(stateFile, { force: true }); else writeFileAtomic(stateFile, previous); } catch { /* giữ nguyên nếu không hoàn tác được */ }
        return rejected(error);
      }
    }
    return { ok: true, folder: selected };
  }

  /** Kiểm lại ngay trước khi ghi/đọc (giảm TOCTOU): thư mục có thể đã bị thay bằng liên kết hoặc nay trùng dữ liệu hồ sơ khác. */
  function recheck(directory) {
    if (!validateFolder) return { ok: true };
    try { validateFolder(directory, false); return { ok: true }; } catch (error) {
      note({ action: 'OPERATION_FAILED', result: 'BACKUP', errorCode: error.code || 'DATA_DIR_CONFLICT' });
      return { ok: false, code: error.code || 'DATA_DIR_CONFLICT', error: (error.safeMessage || 'Thư mục sao lưu không còn hợp lệ.') + ' Hãy chọn lại thư mục sao lưu.' };
    }
  }

  const note = (event) => { try { audit(event); } catch { /* audit không được làm hỏng sao lưu/khôi phục đã đúng */ } };

  /** Kiểm tra manifest đi kèm với dữ liệu thật và định danh công ty hiện tại. Trả { ok:true, replace } hoặc lỗi có mã chuẩn. */
  function verify(target, name, data) {
    const current = identity();
    let manifestText;
    try {
      const info = fs.statSync(target + MANIFEST_SUFFIX);
      if (!info.isFile() || info.size > MANIFEST_MAX_BYTES) return fail('BACKUP_INVALID', 'File thông tin đi kèm bản sao lưu không hợp lệ.');
      manifestText = fs.readFileSync(target + MANIFEST_SUFFIX, 'utf8');
    } catch (error) {
      if (error.code === 'ENOENT') {
        return fail('BACKUP_UNVERIFIED', 'Bản sao lưu này không có thông tin định danh công ty (tạo bởi bản cũ) nên không tự khôi phục được, ' +
          'vì không thể bảo đảm nó thuộc công ty đang mở. Hãy liên hệ HAK nếu cần khôi phục.');
      }
      return fail('BACKUP_INVALID', 'Không đọc được file thông tin đi kèm bản sao lưu.');
    }
    let manifest;
    try { manifest = JSON.parse(manifestText); } catch { return fail('BACKUP_INVALID', 'File thông tin đi kèm bản sao lưu bị hỏng.'); }
    const isText = (value) => typeof value === 'string';
    if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest) || !Number.isInteger(manifest.backupFormatVersion)) {
      return fail('BACKUP_INVALID', 'File thông tin đi kèm bản sao lưu không đúng định dạng.');
    }
    if (manifest.backupFormatVersion > FORMAT_VERSION) {
      return fail('SCHEMA_INCOMPATIBLE', 'Bản sao lưu do phiên bản ứng dụng mới hơn tạo ra. Hãy cập nhật ứng dụng rồi thử lại.');
    }
    const entry = Array.isArray(manifest.files) && manifest.files.length === 1 ? manifest.files[0] : null;
    if (manifest.backupFormatVersion < 1 || !isText(manifest.productId) || !isText(manifest.mst) || !isText(manifest.databaseId) || !entry ||
        entry.path !== name || path.basename(String(entry.path)) !== entry.path || !Number.isInteger(entry.size) || !/^[0-9a-f]{64}$/.test(String(entry.sha256))) {
      return fail('BACKUP_INVALID', 'File thông tin đi kèm bản sao lưu không đúng định dạng.');
    }
    if (manifest.productId !== current.productId) return fail('PRODUCT_MISMATCH', 'Bản sao lưu thuộc sản phẩm khác, không khôi phục vào ứng dụng này.');
    if (!current.mst || !manifest.mst) return fail('BINDING_UNKNOWN', 'Không xác định được mã số thuế của bản sao lưu hoặc của công ty đang mở nên không thể đối chiếu.');
    if (manifest.mst !== current.mst) {
      return fail('MST_MISMATCH', 'Bản sao lưu thuộc công ty khác (MST ' + manifest.mst + '), không khôi phục vào công ty đang mở (MST ' + current.mst + ').');
    }
    if (data.length !== entry.size || sha256(data) !== entry.sha256) {
      return fail('BACKUP_INVALID', 'Bản sao lưu đã bị thay đổi hoặc hỏng (kích thước/mã kiểm tra không khớp), không dùng để khôi phục.');
    }
    let origin = 'verified';
    const replace = !current.databaseId || manifest.databaseId !== current.databaseId;
    if (manifest.backupFormatVersion < 2) {
      // CHÍNH SÁCH LEGACY V1 (chủ sở hữu chốt): v1 hợp lệ vẫn khôi phục được nhưng KHÔNG mặc định coi là đã xác minh nguồn gốc (checksum chỉ phát hiện hỏng).
      // Mọi manifest v1 qua luồng legacy: hộp xác nhận + Install Admin, KỂ CẢ kho chưa từng tạo v2. Định danh (sản phẩm/MST ở trên) vẫn bắt buộc khớp; databaseId lệch vẫn cần xác nhận thay thế.
      // Kho đã có khóa nguồn gốc (kể cả khóa hỏng) = BACKUP_DOWNGRADE (có thể là bản bị sửa rồi hạ cấp); chưa có khóa = BACKUP_LEGACY_V1. Cả hai cùng một luồng.
      const keyState = readKey().state;
      const result = fail(keyState !== 'missing' ? 'BACKUP_DOWNGRADE' : 'BACKUP_LEGACY_V1',
        keyState !== 'missing'
          ? 'Bản sao lưu ghi theo định dạng cũ (không có chữ ký nguồn gốc) trong khi dữ liệu này đã dùng sao lưu có chữ ký. Không thể phân biệt bản cũ thật với bản bị sửa nên cần xác nhận quản trị bản cài.'
          : 'Bản sao lưu định dạng cũ (v1) không có chữ ký nguồn gốc nên chưa xác minh được ai tạo ra. Cần xác nhận và xác thực quản trị bản cài.');
      result.replace = replace;
      return result;
    }
    if (manifest.backupFormatVersion >= 2) {
      const p = manifest.provenance;
      if (!p || p.alg !== 'HMAC-SHA256' || !/^[0-9a-f]{32}$/.test(String(p.keyId)) || !/^[0-9a-f]{64}$/.test(String(p.mac))) {
        return fail('BACKUP_INVALID', 'Thông tin nguồn gốc của bản sao lưu không hợp lệ.');
      }
      const mine = readKey();
      if (mine.state === 'ok' && mine.keyId === p.keyId) {
        const expected = Buffer.from(macOf(mine, manifest), 'hex'), given = Buffer.from(p.mac, 'hex');
        if (!crypto.timingSafeEqual(expected, given)) return fail('BACKUP_INVALID', 'Thông tin định danh của bản sao lưu đã bị sửa đổi, không dùng để khôi phục.');
        origin = 'verified';
      } else origin = 'foreign';   // tạo ở kho dữ liệu khác (máy khác/khóa khác): không chứng minh được nguồn gốc
    }
    return { ok: true, replace, manifest, origin };
  }

  function existsEntry(target) {
    try { fs.lstatSync(target); return true; } catch { return false; }
  }

  /**
   * Di chuyển khóa nguồn gốc giữa các máy (BC-R06): xuất ra tệp MÃ HÓA bằng mật khẩu (scrypt + AES-256-GCM), ghi không ghi đè. Nhập chỉ khi máy này CHƯA có khóa
   * (không bao giờ thay khóa đang có hay khóa hỏng); giải mã sai mật khẩu/tệp bị sửa thì từ chối. Quyền thực hiện do main kiểm (config.paths).
   */
  function exportKey(destination, password) {
    if (typeof password !== 'string' || password.length < 12) return fail('INVALID_PASSWORD', 'Mật khẩu bảo vệ khóa cần ít nhất 12 ký tự.');
    const current = readKey();
    if (current.state !== 'ok') return fail('KEY_UNAVAILABLE', 'Kho dữ liệu này chưa có khóa nguồn gốc hợp lệ để xuất.');
    const salt = crypto.randomBytes(16), iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', crypto.scryptSync(password, salt, 32, { N: 1 << 15, r: 8, p: 1, maxmem: 128 * 1024 * 1024 }), iv);
    cipher.setAAD(Buffer.from(current.keyId));
    const data = Buffer.concat([cipher.update(Buffer.from(JSON.stringify({ keyId: current.keyId, key: current.key }), 'utf8')), cipher.final()]);
    const envelope = { format: 'hak-backup-provenance-key-v1', keyId: current.keyId, salt: salt.toString('base64'), iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), data: data.toString('base64') };
    try { writeNew(destination, Buffer.from(JSON.stringify(envelope), 'utf8')); }
    catch (error) { return fail('WRITE_FAILED', error.code === 'EEXIST' ? 'Tệp đích đã tồn tại, không ghi đè.' : 'Không ghi được tệp khóa: ' + error.message); }
    note({ action: 'BACKUP_KEY_EXPORTED', result: 'OK' });
    return { ok: true, keyId: current.keyId };
  }
  function importKey(source, password) {
    if (readKey().state !== 'missing') return fail('KEY_EXISTS', 'Kho dữ liệu này đã có khóa nguồn gốc nên không nhập khóa khác (không thay khóa đang có).');
    let envelope;
    try { envelope = JSON.parse(fs.readFileSync(source, 'utf8')); } catch { return fail('KEY_INVALID', 'Tệp khóa không đọc được hoặc hỏng.'); }
    try {
      if (envelope.format !== 'hak-backup-provenance-key-v1' || !/^[0-9a-f]{32}$/.test(String(envelope.keyId))) throw new Error('format');
      const decipher = crypto.createDecipheriv('aes-256-gcm', crypto.scryptSync(String(password), Buffer.from(envelope.salt, 'base64'), 32, { N: 1 << 15, r: 8, p: 1, maxmem: 128 * 1024 * 1024 }), Buffer.from(envelope.iv, 'base64'));
      decipher.setAAD(Buffer.from(envelope.keyId));
      decipher.setAuthTag(Buffer.from(envelope.tag, 'base64'));
      const plain = JSON.parse(Buffer.concat([decipher.update(Buffer.from(envelope.data, 'base64')), decipher.final()]).toString('utf8'));
      if (plain.keyId !== envelope.keyId || !/^[0-9a-f]{64}$/.test(String(plain.key))) throw new Error('content');
      fs.mkdirSync(userDataDir, { recursive: true });
      writeNew(keyFile, Buffer.from(JSON.stringify({ v: 2, keyId: plain.keyId, key: protect(Buffer.from(plain.key, 'utf8')).toString('base64') }), 'utf8'));
    } catch (error) {
      if (error.code === 'EEXIST') return fail('KEY_EXISTS', 'Kho dữ liệu này vừa có khóa nguồn gốc nên không nhập khóa khác.');
      return fail('KEY_INVALID', 'Mật khẩu sai hoặc tệp khóa đã bị sửa.');
    }
    note({ action: 'BACKUP_KEY_IMPORTED', result: 'OK' });
    return { ok: true, keyId: envelope.keyId };
  }

  async function save(payload) {
    const { name, bytes } = payload && typeof payload === 'object' ? payload : {};
    if (typeof name !== 'string' || !NAME.test(name)) return { ok: false, error: 'Tên file sao lưu không hợp lệ.' };
    if (!(bytes instanceof Uint8Array) || bytes.length === 0) return { ok: false, error: 'Nội dung file không hợp lệ.' };
    if (bytes.length > MAX_BYTES) return { ok: false, error: 'File quá lớn (tối đa 100 MB).' };
    const directory = folder();
    if (!directory) return NO_FOLDER;
    const stillValid = recheck(directory);
    if (!stillValid.ok) return stillValid;
    const stem = name.slice(0, -'.json'.length);
    const data = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.length);
    // Không bao giờ ghi đè: trùng tên thì thêm số.
    for (let copy = 1; copy <= 999; copy++) {
      const destination = path.join(directory, stem + (copy > 1 ? ' (' + copy + ')' : '') + '.json');
      if (path.dirname(destination) !== directory) return { ok: false, error: 'Tên file không hợp lệ.' };
      // Manifest mồ côi (đã xóa riêng file .json) sẽ làm ghi manifest mới thất bại: dùng tên kế tiếp thay vì xóa file vừa ghi.
      if (identity && existsEntry(destination + MANIFEST_SUFFIX)) continue;
      try {
        writeNew(destination, data);
        if (identity) {
          // Backup không có manifest sẽ không khôi phục được: nếu ghi manifest lỗi thì không để lại file sao lưu "mồ côi".
          try {
            const current = identity();
            const manifest = {
              backupFormatVersion: FORMAT_VERSION, schemaVersion: 1, scope: 'company-data', productId: current.productId, companyId: current.companyId, mst: current.mst,
              databaseId: current.databaseId, appVersion: current.appVersion, createdAt: new Date().toISOString(),
              backupType: /^BaoCaoNgay_Backup_Nam_/.test(name) ? 'yearly' : 'manual',
              files: [{ path: path.basename(destination), size: data.length, sha256: sha256(data) }],
            };
            const key = ensureKey();
            if (key.state !== 'ok') throw new Error('Khóa nguồn gốc của kho dữ liệu bị hỏng hoặc không đọc được (BACKUP_KEY_UNAVAILABLE). Không tự tạo khóa mới; hãy liên hệ HAK.');
            manifest.provenance = { alg: 'HMAC-SHA256', keyId: key.keyId };
            manifest.provenance.mac = macOf(key, manifest);
            writeNew(destination + MANIFEST_SUFFIX, Buffer.from(JSON.stringify(manifest, null, 2), 'utf8'));
          } catch (manifestError) {
            // Chỉ xóa file sao lưu vừa ghi. writeNew không ghi đè nên manifest lỗi nghĩa là chưa có manifest của giao dịch này: không xóa đường dẫn đó.
            try { fs.rmSync(destination, { force: true }); } catch { /* giữ nguyên nếu không xóa được; vẫn báo lỗi bên dưới */ }
            note({ action: 'OPERATION_FAILED', result: 'BACKUP', errorCode: 'BACKUP_INVALID' });
            return { ok: false, error: 'Không ghi được thông tin định danh của bản sao lưu: ' + manifestError.message };
          }
          note({ action: 'BACKUP_CREATED', result: 'OK' });
        }
        return { ok: true, destination };
      } catch (error) {
        if (error.code === 'EEXIST') continue;
        return { ok: false, error: 'Không ghi được file: ' + error.message };
      }
    }
    return { ok: false, error: 'Có quá nhiều file trùng tên trong thư mục này.' };
  }

  /**
   * Cửa chung cho mọi đường khôi phục: xác minh manifest + định danh, rồi các bước xác nhận của người dùng. Ghi audit mọi kết quả.
   * `legacyConfirm`: cho phép người dùng (đã được xác thực quyền khôi phục) xác nhận RÕ RÀNG một bản sao lưu cũ không có manifest
   * thuộc công ty đang mở — chỉ dùng cho đường chủ động chọn file; không bao giờ tự nhận.
   */
  async function requireInstallAuth(kind) {
    let ok = false;
    try { ok = typeof installAuth === 'function' ? (await installAuth(kind)) === true : false; } catch { ok = false; }
    if (!ok) note({ action: 'RESTORE_REJECTED', result: 'DENIED', errorCode: 'AUTH_REQUIRED' });
    return ok;
  }

  async function release(target, name, raw, legacyConfirm) {
    const checked = verify(target, name, raw);
    const legacyV1 = checked.code === 'BACKUP_DOWNGRADE' || checked.code === 'BACKUP_LEGACY_V1';
    if (!checked.ok && !(legacyV1 || (legacyConfirm && checked.code === 'BACKUP_UNVERIFIED'))) {
      note({ action: 'RESTORE_REJECTED', result: 'DENIED', errorCode: checked.code });
      return checked;
    }
    const current = identity();
    if (!checked.ok) {
      const downgrade = checked.code === 'BACKUP_DOWNGRADE', v1 = legacyV1;
      const answer = await dialog.showMessageBox(getWindow(), {
        type: 'warning', title: v1 ? 'Bản sao lưu định dạng cũ, không có chữ ký' : 'Bản sao lưu cũ chưa xác minh được công ty',
        message: downgrade ? 'File này theo định dạng cũ (không có chữ ký nguồn gốc) nhưng dữ liệu này đã dùng sao lưu có chữ ký.'
          : v1 ? 'File này theo định dạng cũ (v1), không có chữ ký nguồn gốc nên chưa xác minh được ai tạo ra.' : 'File này không có thông tin định danh công ty (tạo bởi bản cũ).',
        detail: (v1 ? 'Ứng dụng KHÔNG thể phân biệt bản cũ thật với bản đã bị sửa nội dung. Khôi phục sẽ ghi đè dữ liệu của công ty đang mở:\n'
          : 'Ứng dụng KHÔNG thể kiểm tra file thuộc công ty nào. Khôi phục sẽ ghi đè dữ liệu của công ty đang mở:\n') +
          (current.name ? current.name : '(chưa có tên)') + (current.mst ? ' — MST ' + current.mst : '') + '\n\nChỉ tiếp tục nếu bạn chắc chắn file này là của đúng công ty này.',
        buttons: ['Hủy', 'Tôi chắc chắn, tiếp tục'], defaultId: 0, cancelId: 0, noLink: true,
      });
      if (!answer || answer.response !== 1) {
        note({ action: 'RESTORE_REJECTED', result: 'DENIED', errorCode: 'OPERATION_CANCELLED' });
        return fail('OPERATION_CANCELLED', 'Đã hủy khôi phục.');
      }
      if (!(await requireInstallAuth('LEGACY'))) return fail('AUTH_REQUIRED', 'Cần xác thực quản trị bản cài để khôi phục bản sao lưu chưa xác minh được nguồn gốc.');
      note({ action: downgrade ? 'DOWNGRADED_BACKUP_ACCEPTED' : v1 ? 'LEGACY_V1_BACKUP_ACCEPTED' : 'LEGACY_BACKUP_ACCEPTED', result: 'OK' });
      if (v1 && checked.replace) {
        // Định danh vẫn phải khớp: cùng MST nhưng khác databaseId thì chỉ khôi phục khi xác nhận rõ là THAY THẾ dữ liệu hiện tại.
        const replaceAnswer = await dialog.showMessageBox(getWindow(), {
          type: 'warning', title: 'Xác nhận thay thế dữ liệu', message: 'Bản sao lưu này thuộc cùng công ty nhưng là một bộ dữ liệu khác.',
          detail: 'Khôi phục sẽ THAY THẾ dữ liệu đang có của công ty này bằng nội dung trong bản sao lưu. Dữ liệu hiện tại có thể mất nếu chưa được sao lưu.\n\nChỉ tiếp tục nếu bạn chắc chắn.',
          buttons: ['Hủy', 'Thay thế dữ liệu'], defaultId: 0, cancelId: 0, noLink: true,
        });
        if (!replaceAnswer || replaceAnswer.response !== 1) {
          note({ action: 'RESTORE_REJECTED', result: 'DENIED', errorCode: 'OPERATION_CANCELLED' });
          return fail('OPERATION_CANCELLED', 'Đã hủy khôi phục.');
        }
        note({ action: 'RESTORE_REPLACE_CONFIRMED', result: 'OK' });
      }
      return { ok: true, verified: false };
    }
    if (checked.origin === 'foreign') {
      // Bản không do kho này ký: chỉ chấp nhận khi CÙNG dòng dữ liệu (databaseId trùng manifest) — xác thực quản trị bản cài chỉ chứng minh quyền thao tác, không biến
      // bản khác dòng dữ liệu/không rõ nguồn thành hợp lệ. Khác databaseId: từ chối, giữ nguyên file để xử lý theo quy trình khôi phục của HAK.
      if (!current.databaseId || checked.manifest.databaseId !== current.databaseId) {
        note({ action: 'RESTORE_REJECTED', result: 'DENIED', errorCode: 'ORIGIN_UNVERIFIED' });
        return fail('ORIGIN_UNVERIFIED', 'Bản sao lưu này không do dữ liệu của công ty đang mở tạo ra và không chứng minh được nguồn gốc nên không khôi phục. Giữ nguyên file và liên hệ HAK để xử lý.');
      }
      // Nguồn gốc ngoài kho này: người dùng bấm xác nhận KHÔNG đủ; phải qua xác thực quản trị bản cài.
      if (!(await requireInstallAuth('FOREIGN'))) return fail('AUTH_REQUIRED', 'Bản sao lưu này không do kho dữ liệu hiện tại tạo ra. Cần xác thực quản trị bản cài để khôi phục.');
      note({ action: 'RESTORE_FOREIGN_ORIGIN_AUTHORIZED', result: 'OK' });
    }
    if (checked.replace) {
      // Cùng MST nhưng khác dòng dữ liệu (databaseId): phải được xác nhận rõ là sẽ THAY THẾ dữ liệu hiện tại.
      const answer = await dialog.showMessageBox(getWindow(), {
        type: 'warning', title: 'Xác nhận thay thế dữ liệu', message: 'Bản sao lưu này thuộc cùng công ty nhưng là một bộ dữ liệu khác.',
        detail: 'Khôi phục sẽ THAY THẾ dữ liệu đang có của công ty này bằng nội dung trong bản sao lưu. Dữ liệu hiện tại có thể mất nếu chưa được sao lưu.\n\nChỉ tiếp tục nếu bạn chắc chắn.',
        buttons: ['Hủy', 'Thay thế dữ liệu'], defaultId: 0, cancelId: 0, noLink: true,
      });
      if (!answer || answer.response !== 1) {
        note({ action: 'RESTORE_REJECTED', result: 'DENIED', errorCode: 'OPERATION_CANCELLED' });
        return fail('OPERATION_CANCELLED', 'Đã hủy khôi phục.');
      }
      note({ action: 'RESTORE_REPLACE_CONFIRMED', result: 'OK' });
    }
    note({ action: 'RESTORE_VERIFIED', result: 'OK' });
    return { ok: true, verified: true };
  }

  /**
   * File do người dùng CHỌN trực tiếp (ô "Khôi phục dữ liệu" trong trình duyệt): xác minh theo đường dẫn thật của file.
   * Đường dẫn không xác định (file tạo bằng mã, không nằm trên đĩa) → từ chối. Manifest phải nằm cạnh file với đúng tên.
   */
  async function verifyPicked(filePath) {
    if (!identity) return { ok: true };
    if (typeof filePath !== 'string' || !filePath || !path.isAbsolute(filePath) || filePath.includes('\0')) {
      note({ action: 'RESTORE_REJECTED', result: 'DENIED', errorCode: 'BACKUP_INVALID' });
      return fail('BACKUP_INVALID', 'Không xác định được vị trí của file trên máy nên không thể xác minh. Hãy chọn file sao lưu lưu trên đĩa.');
    }
    let raw;
    try {
      const info = fs.statSync(filePath);
      if (!info.isFile()) return fail('BACKUP_INVALID', 'Đây không phải file sao lưu.');
      if (info.size > MAX_BYTES) return fail('BACKUP_INVALID', 'File quá lớn (tối đa 100 MB).');
      raw = fs.readFileSync(filePath);
      JSON.parse(raw.toString('utf8'));
    } catch (error) {
      if (error instanceof SyntaxError) return fail('BACKUP_INVALID', 'File sao lưu bị hỏng hoặc bị cắt cụt, không dùng để khôi phục.');
      return fail('BACKUP_INVALID', 'Không đọc được file: ' + error.message);
    }
    return release(filePath, path.basename(filePath), raw, true);
  }

  async function read(name) {
    // Tên có thể kèm số " (2)" do save() thêm vào.
    const plain = typeof name === 'string' ? name.replace(/ \(\d{1,3}\)\.json$/, '.json') : '';
    if (typeof name !== 'string' || !NAME.test(plain)) return { ok: false, error: 'Tên file sao lưu không hợp lệ.' };
    const directory = folder();
    if (!directory) return NO_FOLDER;
    const stillValid = recheck(directory);
    if (!stillValid.ok) return stillValid;
    const target = path.join(directory, name);
    if (path.dirname(target) !== directory) return { ok: false, error: 'Tên file không hợp lệ.' };
    try {
      const info = fs.statSync(target);
      if (!info.isFile()) return { ok: false, error: 'Đây không phải file sao lưu.' };
      if (info.size > MAX_BYTES) return { ok: false, error: 'File quá lớn (tối đa 100 MB).' };
      const raw = fs.readFileSync(target); // hash tính trên đúng byte của file, không qua chuỗi
      const text = raw.toString('utf8');
      try { JSON.parse(text); } catch { return { ok: false, error: 'File sao lưu bị hỏng hoặc bị cắt cụt, không dùng để khôi phục.' }; }
      if (!identity) return { ok: true, text };
      const released = await release(target, name, raw, false);
      return released.ok ? { ok: true, text, verified: true } : released;
    } catch (error) {
      if (error.code === 'ENOENT') return { ok: false, code: 'missing', error: 'Không thấy file trong thư mục sao lưu hiện tại.' };
      return { ok: false, error: 'Không đọc được file: ' + error.message };
    }
  }

  return { choose, folder, save, read, verifyPicked, exportKey, importKey };
}

module.exports = { createBackupFolder };
