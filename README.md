# M-studio-auto
M-Studio Auto PWA (Android &amp; Windows): 1-Tap Auto Render, Preview &amp; Timeline sửa cục bộ 0.0s–0.Xs, Auto-Ripple khớp beat, đổi chỗ segment, WebCodecs export.

Bản chạy thử: https://kenhugo9x.github.io/M-studio-auto/

PWA dựng video khớp nhịp nhạc cho Android và Windows. JavaScript thuần, không cần bước build.

## Chạy thử

    npm start        # mở http://localhost:8080
    npm test         # kiểm tra lõi timeline, cần Node 22

## Cài lên điện thoại

Đưa cả thư mục lên một host tĩnh có HTTPS, mở bằng Chrome rồi chọn "Thêm vào màn hình chính".
Tăng `VERSION` trong `sw.js` mỗi lần phát hành. Tệp mới cần có mặt trong danh sách `SHELL` của `sw.js`.

## Khóa chủ sở hữu

Mã nguồn chỉ giữ SHA-256 của khóa trong `src/app/owner.js`. Muốn đổi khóa, tự tạo một chuỗi ngẫu nhiên dài, viết hoa,
rồi thay `OWNER_KEY_SHA256` bằng kết quả của lệnh:

    printf %s 'KHOA-MOI' | sha256sum

App chạy hoàn toàn trên máy người dùng nên người sửa được mã vẫn bỏ được watermark.

## Đã có trong bản 0.4.0

- Bốn tab, Simple/Pro, hoàn tác, tự lưu, chạy offline
- Preview: phát, AB Loop, chỉ báo khớp nhịp, chữ, keyframe, chuyển cảnh
- Watermark mặc định trong tab Export, xem trước đúng vị trí; khóa chủ sở hữu để tắt
- Timeline: bám beat, Chính xác, hoán đổi theo ô nhịp, tách, xóa, đánh dấu đoạn cần render lại

- 1-Tap Auto với bốn phong cách trong `assets/presets/templates.json`
- Tự dò beat, đặt BPM, gõ nhịp
- Xuất MP4 H.264 và AAC ngay trên máy bằng WebCodecs, watermark theo cờ chủ sở hữu, chỉ render lại phần đã sửa
- Thử mã hóa WebCodecs trên máy đang dùng, đo tốc độ thật
- Glow, Blur, Light Leak, Film Grain, Particles và LUT .cube trên WebGL2

Chưa có: proxy, chia sẻ template và QR.

## Mã nguồn bên thứ ba

`vendor/mediabunny` dùng để đọc và ghi MP4, giấy phép MPL-2.0. Phông Be Vietnam Pro dùng giấy phép OFL.
