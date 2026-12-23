// Thanh báo có bản mới, nằm yên trên cùng cho tới khi người dùng bấm.
import { updater } from '../app/update.js';
import { exportJob } from '../export/job.js';
import { $, el, icon, toast } from './dom.js';

export async function applyUpdate(store) {
  if (exportJob.busy) {
    toast('Đang xuất video. Xuất xong rồi hãy cập nhật.', true);
    return;
  }
  await store.flush();
  if (store.saveFailed) {
    toast('Chưa lưu được dự án nên chưa cập nhật. Hãy lưu project.json trong màn hình Export trước.', true);
    return;
  }
  updater.apply();
}

export function updateBar(store) {
  const bar = $('update');
  const show = (on) => {
    bar.hidden = !on;
    document.body.classList.toggle('has-update', on);
  };
  bar.append(
    el('span', { textContent: 'Đã có bản mới' }),
    el('button', { type: 'button', id: 'update-now', textContent: 'Cập nhật ngay', onclick: () => applyUpdate(store) }),
    el('button', { type: 'button', className: 'icon', ariaLabel: 'Để sau', onclick: () => show(false) }, icon('close')));
  const refresh = () => show(updater.state === 'ready');
  updater.addEventListener('change', refresh);
  // Đã bấm "Để sau" thì nhắc lại ở lần quay về app.
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
  refresh();
}

const STATES = {
  off: 'Trình duyệt này không hỗ trợ tự cập nhật.', idle: 'Bạn đang dùng bản mới nhất.', downloading: 'Đang tải bản mới.',
  ready: 'Bản mới đã tải xong.', failed: 'Tải bản mới chưa xong. Phần đã tải được giữ lại, bấm để tải tiếp.',
};

const describe = () => (updater.state === 'downloading' && updater.percent !== null ? `Đang tải bản mới: ${updater.percent}%` : STATES[updater.state]);

// Dòng cập nhật trong màn hình Giới thiệu.
export function updateSection(store) {
  const note = el('p', { className: 'muted', role: 'status' });
  const action = el('button', { type: 'button', id: 'update-check' });
  const refresh = () => {
    const ready = updater.state === 'ready';
    if (updater.state !== 'idle') note.textContent = describe();
    action.textContent = ready ? 'Cập nhật ngay' : updater.state === 'failed' ? 'Tải tiếp' : 'Kiểm tra cập nhật';
    action.disabled = updater.state === 'off' || updater.state === 'downloading';
  };
  action.onclick = async () => {
    if (updater.state === 'ready') {
      applyUpdate(store);
      return;
    }
    action.disabled = true;
    note.textContent = 'Đang kiểm tra';
    const reached = await updater.check();
    note.textContent = reached ? describe() : 'Không kết nối được. Kiểm tra mạng rồi thử lại.';
    refresh();
  };
  updater.addEventListener('change', refresh);
  refresh();
  return { node: el('div', { className: 'update-section' }, note, action), stop: () => updater.removeEventListener('change', refresh) };
}
