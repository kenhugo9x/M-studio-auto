// Các ô điều khiển dùng chung trong bảng công cụ.
import { el, icon } from './dom.js';
import { warnings } from './report.js';

export const percent = (v) => `${Math.round(v * 100)}%`;
export const signed = (v) => `${v > 0 ? '+' : ''}${Math.round(v * 100)}`;

// Thanh trượt: hình đổi ngay khi kéo, chỉ ghi một bước hoàn tác khi thả tay.
// `action(project, value)` trả về kết quả của một thao tác sửa.
export function slider(store, { id, label, value, min = 0, max = 1, step = 0.01, show = percent, read = Number, write = Number }, action) {
  const caption = el('span', { textContent: `${label} ${show(value)}` });
  const input = el('input', { id, type: 'range', min, max, step, value: write(value) });
  const now = () => read(Number(input.value));
  input.oninput = () => {
    caption.textContent = `${label} ${show(now())}`;
    store.peek((p) => action(p, now()));
  };
  input.onchange = () => store.edit((p) => action(p, now()), warnings);
  return el('label', {}, caption, input);
}

export function choices(label, options, current, onPick) {
  return el('div', { className: 'choices', role: 'group', ariaLabel: label }, options.map(([value, text]) => {
    const button = el('button', { type: 'button', textContent: text, onclick: () => onPick(value) });
    button.setAttribute('aria-pressed', value === current);
    return button;
  }));
}

export function check(id, label, checked, onChange) {
  const input = el('input', { id, type: 'checkbox', checked, onchange: () => onChange(input.checked) });
  return el('label', { className: 'check' }, input, label);
}

export function colorField(store, id, label, value, action) {
  const input = el('input', { id, type: 'color', value });
  input.oninput = () => store.peek((p) => action(p, input.value));
  input.onchange = () => store.edit((p) => action(p, input.value), warnings);
  return el('label', { className: 'color' }, label, input);
}

export function select(id, label, options, value, onPick) {
  const node = el('select', { id }, options.map(([v, textContent]) => el('option', { value: v, textContent })));
  node.value = value;
  node.onchange = () => onPick(node.value);
  return el('label', {}, label, node);
}

export const button = (textContent, onclick, props = {}) => el('button', { type: 'button', textContent, onclick, ...props });
export const fact = (label, value, className = '') =>
  el('li', {}, el('span', { textContent: label }), el('span', { textContent: value, className }));
export const row = (...children) => el('div', { className: 'row' }, ...children);

// Lời giải thích gập sau dấu ⓘ, chỉ mở khi người dùng cần.
export const hint = (text, label = 'Giải thích') => el('details', { className: 'hint' }, el('summary', { ariaLabel: label }, icon('info')), el('p', { textContent: text }));

// Nhánh đang mở: mục có `tools` là một nhánh con, mở ra ngay trên cùng thanh này. Bảng của công cụ con cũng thuộc nhánh đó.
export const branchOf = (tools, tool) => tools.find((t) => t && t.tools && (t.id === tool || t.tools.some((x) => x && x.id === tool))) ?? null;

// Dải công cụ cuộn ngang. Mục có `run` thực hiện ngay, mục còn lại mở nhánh con hoặc bảng của nó. `gap` là vạch ngăn trước một nhóm.
export function toolStrip(store, tools) {
  return tools.filter(Boolean).flatMap((tool) => {
    const node = el('button', {
      type: 'button', id: `tool-${tool.id}`, disabled: tool.disabled, className: tool.danger ? 'danger' : '',
      onclick: () => (tool.run ? tool.run() : store.set({ tool: store.tool === tool.id ? null : tool.id })),
    }, icon(tool.icon), el('span', { textContent: tool.name }));
    if (tool.tools) node.setAttribute('aria-haspopup', 'true');
    if (!tool.run || tool.on !== undefined) node.setAttribute('aria-pressed', tool.on ?? store.tool === tool.id);
    return tool.gap ? [el('i', { className: 'gap' }), node] : [node];
  });
}
