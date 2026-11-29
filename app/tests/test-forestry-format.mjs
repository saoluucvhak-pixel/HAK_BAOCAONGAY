// Định dạng ngày/số dùng chung: đổi ở display-format thì báo cáo kiểm lâm (màn hình + file xuất) đổi theo.
// Chạy: npm run test:forestry-format
import { displayDecimal, displayIsoDate, displayLocalDate, setDisplayFormat } from '../src/utils/display-format.js';
import { forestryPrintPages } from '../src/services/export/forestry-layout.js';

let pass = 0, fail = 0;
const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'OK   ' : 'FAIL ') + n + (x !== undefined ? '  [' + x + ']' : '')); };

const row = Array(18).fill('');
row[1] = '2026-11-05'; row[9] = '2026-11-06';
const reports = [{ name: 'RP_MAU04', rows: [row] }];
const pagesFor = () => forestryPrintPages(reports, { from: '2026-11-01', to: '2026-11-30', company: 'CTY', commodityCode: '4401', bookNumber: '01' });

for (const [date, expected, range] of [
  ['dd/mm/yyyy', '05/11/2026', '01/11/2026'], ['dd-mm-yyyy', '05-11-2026', '01-11-2026'], ['yyyy-mm-dd', '2026-11-05', '2026-11-01'],
]) {
  setDisplayFormat({ date, number: 'vi-VN' });
  const [page] = pagesFor();
  check(date + ': ngày nhập/xuất trong bảng', page.rows[0][1] === expected && page.rows[0][9] === expected.replace('05', '06'), page.rows[0][1] + ' / ' + page.rows[0][9]);
  check(date + ': dòng kỳ báo cáo', page.period.includes(range), page.period);
  check(date + ': displayIsoDate', displayIsoDate('2026-11-05') === expected);
}
setDisplayFormat({ date: 'dd/mm/yyyy', number: 'vi-VN' });
check('displayIsoDate: ngày không có thật hoặc sai dạng → rỗng', displayIsoDate('2026-02-30') === '' && displayIsoDate('abc') === '' && displayIsoDate('') === '');
setDisplayFormat({ date: 'dd/mm/yyyy', number: 'en-US' });
check('Số en-US: 1,234.56', displayDecimal(1234.56, 2, 2) === '1,234.56', displayDecimal(1234.56, 2, 2));
setDisplayFormat({ date: 'dd/mm/yyyy', number: 'vi-VN' });
check('Số vi-VN: 1.234,56', displayDecimal(1234.56, 2, 2) === '1.234,56', displayDecimal(1234.56, 2, 2));
const localDay = new Date(2026, 9, 6, 3, 0, 0);
setDisplayFormat({ date: 'dd/mm/yyyy', number: 'vi-VN' });
check('displayLocalDate mặc định giữ chữ cũ của app (không thêm số 0)', displayLocalDate(localDay) === '6/10/2026', displayLocalDate(localDay));
setDisplayFormat({ date: 'yyyy-mm-dd', number: 'vi-VN' });
check('displayLocalDate yyyy-mm-dd', displayLocalDate(localDay) === '2026-10-06', displayLocalDate(localDay));
setDisplayFormat({ date: 'dd-mm-yyyy', number: 'vi-VN' });
check('displayLocalDate dd-mm-yyyy', displayLocalDate(localDay) === '06-10-2026', displayLocalDate(localDay));
setDisplayFormat({ date: 'dd/mm/yyyy', number: 'vi-VN' });
console.log(`\n=== RESULT: ${pass} passed, ${fail} failed ===`);
process.exit(fail ? 1 : 0);
