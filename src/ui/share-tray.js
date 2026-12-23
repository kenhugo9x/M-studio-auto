// Khay chia sẻ khi xuất xong: caption theo gói và hàng mạng xã hội.
import { captionOf, withTags } from '../core/export/caption.js';
import { el, icon, toast } from './dom.js';

// Hình vẽ biểu tượng lấy từ Simple Icons (giấy phép CC0), nhúng sẵn để chạy khi không có mạng.
// `url` là trang đăng bài dùng khi máy không gửi thẳng tệp được.
const NETWORKS = [
  {
    id: 'tiktok', name: 'TikTok', color: '#010101', url: 'https://www.tiktok.com/tiktokstudio/upload',
    next: 'Trong trang TikTok Studio, chọn tệp vừa tải.',
    path: 'M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z',
  },
  {
    id: 'facebook', name: 'Facebook', color: '#0866FF', url: 'https://www.facebook.com/',
    next: 'Trên Facebook, tạo bài hoặc thước phim rồi chọn tệp vừa tải.',
    path: 'M9.101 23.691v-7.98H6.627v-3.667h2.474v-1.58c0-4.085 1.848-5.978 5.858-5.978.401 0 .955.042 1.468.103a8.68 8.68 0 0 1 1.141.195v3.325a8.623 8.623 0 0 0-.653-.036 26.805 26.805 0 0 0-.733-.009c-.707 0-1.259.096-1.675.309a1.686 1.686 0 0 0-.679.622c-.258.42-.374.995-.374 1.752v1.297h3.919l-.386 2.103-.287 1.564h-3.246v8.245C19.396 23.238 24 18.179 24 12.044c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.628 3.874 10.35 9.101 11.647Z',
  },
  {
    id: 'instagram', name: 'Reels', color: '#D6296B', url: 'https://www.instagram.com/',
    next: 'Trên Instagram, bấm Tạo rồi chọn tệp vừa tải.',
    path: 'M7.0301.084c-1.2768.0602-2.1487.264-2.911.5634-.7888.3075-1.4575.72-2.1228 1.3877-.6652.6677-1.075 1.3368-1.3802 2.127-.2954.7638-.4956 1.6365-.552 2.914-.0564 1.2775-.0689 1.6882-.0626 4.947.0062 3.2586.0206 3.6671.0825 4.9473.061 1.2765.264 2.1482.5635 2.9107.308.7889.72 1.4573 1.388 2.1228.6679.6655 1.3365 1.0743 2.1285 1.38.7632.295 1.6361.4961 2.9134.552 1.2773.056 1.6884.069 4.9462.0627 3.2578-.0062 3.668-.0207 4.9478-.0814 1.28-.0607 2.147-.2652 2.9098-.5633.7889-.3086 1.4578-.72 2.1228-1.3881.665-.6682 1.0745-1.3378 1.3795-2.1284.2957-.7632.4966-1.636.552-2.9124.056-1.2809.0692-1.6898.063-4.948-.0063-3.2583-.021-3.6668-.0817-4.9465-.0607-1.2797-.264-2.1487-.5633-2.9117-.3084-.7889-.72-1.4568-1.3876-2.1228C21.2982 1.33 20.628.9208 19.8378.6165 19.074.321 18.2017.1197 16.9244.0645 15.6471.0093 15.236-.005 11.977.0014 8.718.0076 8.31.0215 7.0301.0839m.1402 21.6932c-1.17-.0509-1.8053-.2453-2.2287-.408-.5606-.216-.96-.4771-1.3819-.895-.422-.4178-.6811-.8186-.9-1.378-.1644-.4234-.3624-1.058-.4171-2.228-.0595-1.2645-.072-1.6442-.079-4.848-.007-3.2037.0053-3.583.0607-4.848.05-1.169.2456-1.805.408-2.2282.216-.5613.4762-.96.895-1.3816.4188-.4217.8184-.6814 1.3783-.9003.423-.1651 1.0575-.3614 2.227-.4171 1.2655-.06 1.6447-.072 4.848-.079 3.2033-.007 3.5835.005 4.8495.0608 1.169.0508 1.8053.2445 2.228.408.5608.216.96.4754 1.3816.895.4217.4194.6816.8176.9005 1.3787.1653.4217.3617 1.056.4169 2.2263.0602 1.2655.0739 1.645.0796 4.848.0058 3.203-.0055 3.5834-.061 4.848-.051 1.17-.245 1.8055-.408 2.2294-.216.5604-.4763.96-.8954 1.3814-.419.4215-.8181.6811-1.3783.9-.4224.1649-1.0577.3617-2.2262.4174-1.2656.0595-1.6448.072-4.8493.079-3.2045.007-3.5825-.006-4.848-.0608M16.953 5.5864A1.44 1.44 0 1 0 18.39 4.144a1.44 1.44 0 0 0-1.437 1.4424M5.8385 12.012c.0067 3.4032 2.7706 6.1557 6.173 6.1493 3.4026-.0065 6.157-2.7701 6.1506-6.1733-.0065-3.4032-2.771-6.1565-6.174-6.1498-3.403.0067-6.156 2.771-6.1496 6.1738M8 12.0077a4 4 0 1 1 4.008 3.9921A3.9996 3.9996 0 0 1 8 12.0077',
  },
  {
    id: 'youtube', name: 'Shorts', color: '#E60000', url: 'https://studio.youtube.com/',
    next: 'Trong YouTube Studio, bấm Tạo, Tải video lên, rồi chọn tệp vừa tải.',
    path: 'm18.931 9.99-1.441-.601 1.717-.913a4.48 4.48 0 0 0 1.874-6.078 4.506 4.506 0 0 0-6.09-1.874L4.792 5.929a4.504 4.504 0 0 0-2.402 4.193 4.521 4.521 0 0 0 2.666 3.904c.036.012 1.442.6 1.442.6l-1.706.901a4.51 4.51 0 0 0-2.369 3.967A4.528 4.528 0 0 0 6.93 24c.725 0 1.437-.174 2.08-.508l10.21-5.406a4.494 4.494 0 0 0 2.39-4.192 4.525 4.525 0 0 0-2.678-3.904ZM9.597 15.19V8.824l6.007 3.184z',
  },
  {
    id: 'zalo', name: 'Zalo', color: '#0068FF', url: 'https://chat.zalo.me/',
    next: 'Zalo Web chỉ gửi được video vào cuộc trò chuyện. Chọn tệp vừa tải để gửi.',
    path: 'M12.49 10.2722v-.4496h1.3467v6.3218h-.7704a.576.576 0 01-.5763-.5729l-.0006.0005a3.273 3.273 0 01-1.9372.6321c-1.8138 0-3.2844-1.4697-3.2844-3.2823 0-1.8125 1.4706-3.2822 3.2844-3.2822a3.273 3.273 0 011.9372.6321l.0006.0005zM6.9188 7.7896v.205c0 .3823-.051.6944-.2995 1.0605l-.03.0343c-.0542.0615-.1815.206-.2421.2843L2.024 14.8h4.8948v.7682a.5764.5764 0 01-.5767.5761H0v-.3622c0-.4436.1102-.6414.2495-.8476L4.8582 9.23H.1922V7.7896h6.7266zm8.5513 8.3548a.4805.4805 0 01-.4803-.4798v-7.875h1.4416v8.3548H15.47zM20.6934 9.6C22.52 9.6 24 11.0807 24 12.9044c0 1.8252-1.4801 3.306-3.3066 3.306-1.8264 0-3.3066-1.4808-3.3066-3.306 0-1.8237 1.4802-3.3044 3.3066-3.3044zm-10.1412 5.253c1.0675 0 1.9324-.8645 1.9324-1.9312 0-1.065-.865-1.9295-1.9324-1.9295s-1.9324.8644-1.9324 1.9295c0 1.0667.865 1.9312 1.9324 1.9312zm10.1412-.0033c1.0737 0 1.945-.8707 1.945-1.9453 0-1.073-.8713-1.9436-1.945-1.9436-1.0753 0-1.945.8706-1.945 1.9436 0 1.0746.8697 1.9453 1.945 1.9453z',
  },
];

// Chỉ điện thoại, máy tính bảng dùng bảng chia sẻ của hệ thống. Windows đi thẳng tới trang đăng bài.
const handheld = /Android|iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
// Caption người dùng đã sửa, nhớ theo dự án cho tới khi đóng app.
const edited = new Map();

function logo({ path }) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const shape = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  shape.setAttribute('d', path);
  svg.append(shape);
  return svg;
}

// Trả về Promise true khi chép được. Phần ghi chạy ngay trong lần bấm, nơi gọi không cần chờ.
function copy(text) {
  try {
    return navigator.clipboard.writeText(text).then(() => true, () => false);
  } catch {
    return Promise.resolve(false);
  }
}

// `result`: tệp vừa xuất, đã nằm sẵn trên máy nên bấm là gửi được ngay.
export function shareTray(project, result) {
  const { file, url } = result;
  const text = el('textarea', {
    id: 'caption', rows: 3, maxLength: 2000, ariaLabel: 'Caption và hashtag', value: edited.get(project.id) ?? captionOf(project),
    oninput: () => edited.set(project.id, text.value),
  });
  const note = el('p', { className: 'share-note', role: 'status', textContent: handheld ? 'Bấm một mạng, rồi chọn ứng dụng đó trong bảng chia sẻ của máy.' : 'Bấm một mạng để tải video về và mở trang đăng bài.' });
  const save = el('a', { id: 'export-save', className: 'button primary wide', href: url, download: file.name, onclick: () => { result.saved = true; } }, icon('download'), 'Lưu về máy');
  const saveOnce = () => { if (!result.saved) save.click(); };

  const viaWeb = (network, copied) => {
    saveOnce();
    const tab = window.open(network.url, '_blank');
    if (tab) tab.opener = null;
    const lead = tab ? network.next : `Trình duyệt chặn cửa sổ mới. Mở ${new URL(network.url).host} rồi chọn tệp vừa tải.`;
    note.textContent = lead;
    copied.then((ok) => { note.textContent = `${lead}${ok ? ' Caption đã copy, chỉ cần dán.' : ''}`; });
  };

  const send = async (network) => {
    const copied = copy(withTags(text.value, network.id));
    if (!handheld || !navigator.canShare?.({ files: [file] })) {
      viaWeb(network, copied);
      return;
    }
    try {
      // Gọi ngay, không chờ chép caption, vì bảng chia sẻ chỉ mở được trong lần bấm này.
      await navigator.share({ files: [file] });
      note.textContent = (await copied) ? 'Caption đã copy, dán vào bài đăng là xong.' : 'Chưa copy được caption, bấm Copy caption & hashtag để copy lại.';
    } catch (error) {
      if (error.name === 'AbortError') return;
      saveOnce();
      note.textContent = `Máy không gửi thẳng được tệp này nên đã lưu về máy. Mở ${network.name} rồi chọn video vừa lưu.`;
    }
  };

  const copyButton = el('button', {
    type: 'button', id: 'caption-copy', className: 'wide',
    onclick: async () => {
      if (await copy(text.value)) {
        toast('Đã copy caption và hashtag.');
        return;
      }
      text.select();
      toast('Trình duyệt không cho copy tự động. Chữ đã được chọn sẵn, hãy bấm Sao chép.', true);
    },
  }, icon('copy'), 'Copy caption & hashtag');

  return [
    save, text, copyButton,
    el('div', { className: 'networks', role: 'group', ariaLabel: 'Chia sẻ' }, NETWORKS.map((network) => {
      const face = el('i', {}, logo(network));
      face.style.background = network.color;
      return el('button', { type: 'button', id: `share-${network.id}`, onclick: () => send(network) }, face, el('span', { textContent: network.name }));
    })),
    note,
  ];
}
