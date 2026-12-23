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

## Đã có trong bản 0.5.0

- Hai luồng tách riêng, mỗi luồng giữ một dự án: Auto (theo gói) và Manual (dự án trống, không tự cắt hay ép nhịp)
- Auto: 12 gói Bắt Beat, Điện Ảnh, Kỷ Niệm, Sạch Chữ × 15s, 45s, 60s trong `assets/presets/templates.json`; phần tự sửa được giữ khi đổi gói
- Cắt: tách, tỉa, xóa, nhân bản, đổi thứ tự, đóng băng khung, 0,2x–10x, speed ramp, crop, xoay, lật, bốn tỉ lệ khung
- Lớp: PIP, độ mờ, chế độ hòa trộn, mask, keyframe vị trí, cỡ, góc, độ mờ
- Màu: tách nền theo màu, chín thông số chỉnh màu, LUT dựng sẵn và tệp .cube
- 12 hiệu ứng, chuyển cảnh, chữ nhiều lớp với năm phông có dấu tiếng Việt
- Tiếng: tự dò beat, sửa mốc beat bằng tay, tách tiếng, nhiều track nhạc và SFX, fade
- Xuất MP4 H.264 và AAC ngay trên máy bằng WebCodecs; "Dựng lại" chỉ render phần đã sửa, phần còn lại lấy từ OPFS

Chưa có: proxy, chia sẻ template và QR.

## Mã nguồn bên thứ ba

`vendor/mediabunny` dùng để đọc và ghi MP4, giấy phép MPL-2.0. Các phông trong `assets/fonts` dùng giấy phép OFL, xem `assets/fonts/LICENSE.txt`.
