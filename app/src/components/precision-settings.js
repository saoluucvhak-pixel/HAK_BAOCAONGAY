import { CONFIG } from '../config/config.js';
import { storageService } from '../services/storage-service.js';
import { $ } from '../utils/dom-utils.js';
import { eventBus, notify } from '../utils/event-bus.js';
import { displayDateParts, displayGroupedNumber } from '../utils/display-format.js';
import { formatMoney, formatQuantity, getPrecisionSettings, loadPrecisionSettings } from '../utils/hak-format.js';

/** Dòng xem trước: tiền, khối lượng, số âm, ngày — theo cả kiểu số/ngày (displayFormat) lẫn chữ số lẻ/số âm (precisionSettings). */
export function renderFormatPreview() {
  const preview = $('#settingsFormatPreview');
  if (!preview) return;
  preview.textContent = 'Tiền ' + formatMoney(1234567.89) + ' · Khối lượng ' + formatQuantity(1234.567) +
    ' · Số âm ' + formatMoney(-1234) + ' · Ngày ' + displayDateParts(2026, 11, 27);
}

/** Nhãn tùy chọn số âm theo kiểu số đang chọn: vi-VN -1.234 / (1.234); en-US -1,234 / (1,234). */
export function renderNegativeLabels(form = $('#precisionForm')) {
  const select = form?.elements.namedItem('negative');
  if (!select) return;
  const sample = displayGroupedNumber('1.234');
  for (const option of select.options) option.textContent = option.value === 'parentheses' ? '(' + sample + ')' : '-' + sample;
}

function refreshFormatHints() {
  renderFormatPreview();
  renderNegativeLabels();
}

export function initPrecisionSettings() {
  const dialog = $('#precisionSettings');
  const form = $('#precisionForm');
  const error = $('#precisionError');
  eventBus.on('precision:change', refreshFormatHints);
  document.addEventListener('displayformatchange', refreshFormatHints);
  refreshFormatHints();
  $('#btnPrecisionSettings').addEventListener('click', () => {
    refreshFormatHints();
    const settings = getPrecisionSettings();
    for (const [name, value] of Object.entries(settings)) {
      const input = form.elements.namedItem(name);
      if (input) input.value = String(value);
    }
    error.hidden = true;
    dialog.showModal();
  });
  $('#btnPrecisionCancel').addEventListener('click', () => dialog.close());
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const fields = new FormData(form);
    const settings = {
      moneyDigits: Number(fields.get('moneyDigits')),
      quantityDigits: Number(fields.get('quantityDigits')),
      negative: fields.get('negative')
    };
    if (!storageService.set(CONFIG.STORAGE_KEYS.PRECISION_SETTINGS, settings)) {
      error.textContent = 'Không lưu được cài đặt định dạng số.';
      error.hidden = false;
      return;
    }
    loadPrecisionSettings();
    dialog.close();
    eventBus.emit('precision:change');
    notify('success', 'Đã lưu cài đặt định dạng số.');
  });
}
