// Business snapshots for A→B→C→A and relaunch, called from the packaged Electron workspace test.
import assert from 'node:assert/strict';
import { genDNTT, genPhieuCan, toCSV } from './fixtures.mjs';

const reports = ['nhapkeo', 'thanhtoan', 'congno', 'tonghop', 'tienvay', 'thtt', 'tndn', 'pnk'];
const bankKey = 'baocaongay_bank_info';

function inputs(company, slot) {
  const weight = 1_000 + slot * 500;
  const gross = weight * 1_200;
  const paid = gross / 2;
  const document = 'CT-NE-' + company.key;
  const [ticket] = genPhieuCan(1);
  const phieu = {
    ...ticket, So_CT: document, 'Khách hàng': company.TenCty,
    'Ngày cân 1': '15/6/2026', 'Ngày cân 2': '15/6/2026', 'Giờ cân 1': '10:15', 'Giờ cân 2': '10:30',
    'Cân lần 1': String(10_000 + weight), 'Cân lần 2': '10000',
    'KL hàng (KG)': String(weight), 'Đơn giá_TC': '1200', 'Thành tiền': String(gross),
    'ĐL': 'DL01', 'NG': 'NG01'
  };
  const [payment] = genDNTT([phieu], 1);
  const request = {
    ...payment, 'Ngày thanh toán': '16/6/2026', 'Số CT': document,
    'Khối lượng': String(weight / 2), 'Đơn giá thanh toán': '1200', 'Thành tiền': String(paid)
  };
  const urls = new Map([[company.PhieuCan, toCSV([phieu])], [company.DNTT, toCSV([request])]]);
  return { urls, weight, gross, paid };
}

function assertAmount(rows, amount, message) {
  const digits = String(amount);
  assert(rows.some((row) => row.some((value) => value.replace(/\D/g, '') === digits)), message);
}

async function loanStores(page) {
  return page.evaluate(() => new Promise((resolve, reject) => {
    const request = indexedDB.open('baocaongay-khoanvay');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const names = [...db.objectStoreNames];
      if (!names.length) {
        db.close();
        reject(new Error('App chưa khởi tạo kho khoản vay.'));
        return;
      }
      const tx = db.transaction(names);
      const result = {};
      for (const name of names) {
        const rows = tx.objectStore(name).getAll();
        rows.onsuccess = () => { result[name] = rows.result; };
      }
      tx.oncomplete = () => { db.close(); resolve(result); };
      tx.onabort = () => { db.close(); reject(tx.error); };
      tx.onerror = () => { db.close(); reject(tx.error); };
    };
  }));
}

export async function checkBusinessScope(page, company, { baseline, otherCompanies }) {
  const slot = otherCompanies.indexOf(company);
  const { urls, weight, gross, paid } = inputs(company, slot);
  const actualSources = new Set();
  const companySources = new Set(otherCompanies.flatMap((item) => [item.PhieuCan, item.DNTT]));
  const handleSheets = (route) => {
    const url = route.request().url();
    if (companySources.has(url)) actualSources.add(url);
    return urls.has(url)
      ? route.fulfill({ status: 200, contentType: 'text/csv; charset=utf-8', body: urls.get(url) })
      : route.abort('internetdisconnected');
  };

  const context = page.context();
  await context.route('https://docs.google.com/**', handleSheets);
  try {
    await page.reload();
    await page.waitForFunction(() => document.querySelector('#statusText')?.textContent.includes('Đã tải 1 phiếu cân')
      && document.querySelector('#tbl-nhapkeo tbody tr'));
    assert.deepEqual([...actualSources].sort(), [...urls.keys()].sort(), company.key + ': chỉ tải và đồng bộ đúng hai nguồn của chính công ty');

    await page.locator('[data-target="nganhang"]').click();
    await page.locator('[data-rtab="khoanvay"]').click();
    const amount = 50_000_000 + slot * 20_000_000;
    const opening = 5_000_000 + slot * 1_000_000;
    const companyBankData = { diaChi: company.DiaChi, maSoThue: company.MST, maCtyThu: company.key };
    const savedBankData = await page.evaluate((key) => window.app.storageService.get(key), bankKey);
    if (!baseline) {
      assert(Object.values(await loanStores(page)).every((rows) => rows.length === 0), company.key + ': các store khoản vay mới phải trống');
      assert.equal(savedBankData, null, company.key + ': LocalStorage nghiệp vụ phải trống lúc tạo');
      await page.evaluate(({ key, data }) => window.app.storageService.set(key, data), { key: bankKey, data: companyBankData });
      await page.locator('#btnLoanAdd').click();
      await page.locator('#loan_ngayHachToan').fill('15/06/2026');
      await page.locator('#loan_tongTienVay').fill(String(amount));
      await page.locator('#btnLoanSave').click();
      await page.waitForFunction(() => document.querySelector('#loanSummary').textContent.includes('1 khoản vay'));
      await page.locator('[data-rtab="tienvay"]').click();
      await page.locator('#tvOpening summary').click();
      await page.locator('#tvOpNgay').fill('01/06/2026');
      await page.locator('#tvOpTien').fill(String(opening));
      await page.locator('#btnTvOpSave').click();
      await page.waitForFunction((want) => document.querySelector('#tvOpCurrent').textContent.replace(/\D/g, '').includes(String(want)), opening);
    }
    const local = await page.evaluate((key) => window.app.storageService.get(key), bankKey);
    assert.deepEqual(local, companyBankData, company.key + ': LocalStorage nghiệp vụ đúng công ty');

    const loans = await loanStores(page);
    assert.equal(loans.thvay.length, 1);
    assert.equal(loans.thvay[0].tongTienVay, amount);
    assert(loans.meta.some((entry) => entry.value?.soTien === opening));
    await page.locator('#fFrom').fill('2026-06-01');
    await page.locator('#fTo').fill('2026-06-30');
    await page.locator('#btnLapBC').click();
    const data = await page.evaluate((keys) => Object.fromEntries(keys.map((key) => {
      const table = document.querySelector('#tbl-' + key);
      const read = (selector) => [...table.querySelectorAll(selector)].map((row) =>
        [...row.cells].map((cell) => cell.textContent.trim()));
      return [key, { rows: read('tbody tr'), totals: read('tfoot tr') }];
    })), reports);
    assert.equal(data.nhapkeo.rows.length, 1);
    assertAmount(data.nhapkeo.rows, weight, company.key + ': đối chiếu khối lượng theo phiếu');
    assertAmount(data.nhapkeo.rows, gross, company.key + ': đối chiếu tiền theo phiếu');
    assertAmount(data.nhapkeo.totals, gross, company.key + ': tổng thu mua');
    assertAmount(data.thanhtoan.totals, paid, company.key + ': tổng thanh toán');
    assertAmount(data.tienvay.totals, amount, company.key + ': tổng tiền vay');
    const snapshot = { reports: data, loans, local };
    if (baseline) assert.deepEqual(snapshot, baseline, company.key + ': từng dòng, tổng, LocalStorage và mọi store khoản vay giữ nguyên khi mở lại');
    return snapshot;
  } finally {
    await context.unroute('https://docs.google.com/**', handleSheets);
  }
}
