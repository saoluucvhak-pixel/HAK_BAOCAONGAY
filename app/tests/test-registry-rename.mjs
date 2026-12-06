// LC-08: đổi tên công ty (cùng MST) giữ nguyên hồ sơ — tên theo giấy phép mới, còn MST, databaseId, thư mục dữ liệu, ngày tạo không đổi;
// tên khác MST khác vẫn bị chặn (MST_MISMATCH / DUPLICATE_MST); chạy lại không nhân bản hồ sơ.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';

const { createRegistry } = createRequire(import.meta.url)('../../desktop-app/registry.js');
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'hak-rename-')));
try {
  const reg = createRegistry({ rootDir: path.join(tmp, 'root'), productId: 'com.hakgroup.baocaongay' });
  const dataDir = path.join(tmp, 'data', 'a');
  const created = reg.add({ mst: '0401447476', ten: 'Công ty A', dataDir });
  const before = reg.snapshot().items.find((item) => item.id === created.id);

  // Giấy phép mới cùng MST nhưng tên mới.
  const renamed = reg.upsertKnown({ id: created.id, ten: 'Công ty A Việt Nam', mst: '0401447476', dataDir });
  assert.equal(renamed.ten, 'Công ty A Việt Nam', 'Tên cập nhật theo giấy phép.');
  const after = reg.snapshot();
  assert.equal(after.items.length, 1, 'Không nhân bản hồ sơ.');
  const item = after.items[0];
  for (const field of ['id', 'mst', 'databaseId', 'dataDir', 'createdAt']) assert.equal(item[field], before[field], field + ' không đổi khi đổi tên.');
  assert.equal(item.mst, '0401447476');

  // Gửi lại cùng giấy phép: idempotent.
  reg.upsertKnown({ id: created.id, ten: 'Công ty A Việt Nam', mst: '0401447476', dataDir });
  assert.equal(reg.snapshot().items.length, 1);

  // Tên rỗng không xóa tên đang có.
  reg.upsertKnown({ id: created.id, ten: '   ', mst: '0401447476', dataDir });
  assert.equal(reg.snapshot().items[0].ten, 'Công ty A Việt Nam');

  // Cùng tên nhưng MST khác: bị chặn, tên/MST cũ giữ nguyên.
  assert.throws(() => reg.upsertKnown({ id: created.id, ten: 'Công ty A Việt Nam', mst: '0401447477', dataDir }), (error) => error.code === 'MST_MISMATCH');
  // Hồ sơ khác mang MST đã có: bị chặn.
  assert.throws(() => reg.upsertKnown({ id: 'khac', ten: 'Công ty B', mst: '0401447476', dataDir: path.join(tmp, 'data', 'b') }), (error) => error.code === 'DUPLICATE_MST');
  const final = reg.snapshot().items;
  assert.equal(final.length, 1);
  assert.equal(final[0].mst, '0401447476');
  assert.equal(final[0].ten, 'Công ty A Việt Nam');
  console.log('PASS: đổi tên cùng MST — tên mới, MST/databaseId/dataDir/createdAt giữ nguyên, không nhân bản; MST khác hoặc trùng bị chặn.');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
