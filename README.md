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

Mã nguồn chỉ giữ giá trị băm của khóa trong `src/app/owner.js`: khóa dài băm SHA-256, khóa ngắn băm PBKDF2 có salt.

App chạy hoàn toàn trên máy người dùng nên người sửa được mã vẫn bỏ được watermark.

## Đã có trong bản 0.15.0

- Hai luồng tách riêng, mỗi luồng giữ một dự án: Auto (theo gói) và Manual (dự án trống, không tự cắt hay ép nhịp)
- Trang chủ: 1-Tap Auto, Manual, 12 gói, video ngang/vuông, danh sách dự án, xóa một hoặc nhiều dự án
- Editor: đầu phát đứng giữa, timeline trượt bên dưới; một thanh công cụ kéo ngang, nút lùi đứng yên bên trái, nhánh con mở ngay trên thanh đó
- Ngăn kéo nửa dưới cho Templates và Hiệu ứng, có ô tìm kiếm và ô "Không có"; Preview và timeline thu gọn nằm phía trên
- Auto: 12 gói Xé Gió Beat, Cine Frame, Giang Hồ Ký, Hook 3 Giây × 15s, 45s, 60s trong `assets/presets/templates.json`; mỗi gói có màu, hiệu ứng, chuyển cảnh, nhịp cắt và kiểu chữ riêng; phần tự sửa được giữ khi đổi gói
- 5 template theo thời gian trong `assets/presets/presets_090.json`: chia khung, giấy xé, speed ramp, bokeh và chữ tan, đen trắng âm bản; mỗi template có bố cục, màu, chuyển cảnh và hiệu ứng riêng, dựng bởi `src/render/template-render.js`
- Sửa hiệu ứng, màu, giữ khuôn mặt, khóa hình trong một khoảng thời gian; ngoài khoảng đó hình không đổi
- Có nhạc là bám beat: điểm cắt, chớp, nảy, cháy sáng, ánh sáng và hoạt ảnh lặp; thêm hoặc đổi bài sau khi dựng thì tự dời theo (`src/core/timeline/rhythm.js`). Ở Manual chỉ hiệu ứng nảy theo, không đoạn nào bị cắt hay dời
- Template của tôi: lưu trên máy, đổi tên, xóa, xuất và nhập tệp .json (`schema/template.schema.json`), không kèm video, ảnh, nhạc, lớp phủ
- 53 hiệu ứng có thumbnail: 17 có sẵn, 36 nằm trong 5 gói tải khi cần (`packs/`), dùng được khi mất mạng, cập nhật app không mất, xóa được
- Hiệu ứng cơ thể và làm đẹp da chạy ngay trên máy bằng mô hình Selfie Segmenter của Google MediaPipe (Apache 2.0, `packs/LICENSE-person.txt`)
- 30 preset trong `src/render/effects_library.js` (bắt nhịp, chuyển cảnh, ánh sáng, glitch, VFX, cơ thể), vẽ bằng Canvas2D, nối vào Preview và MP4 qua `src/render/effects-adapter.js`
- 30 chuyển cảnh, 22 bộ lọc màu, nhập `.cube`; hoạt ảnh vào, ra, lặp cho clip, lớp phủ và chữ
- Cắt: tách, tỉa, xóa, nhân bản, đổi thứ tự, đóng băng khung, 0,2x–10x, speed ramp, crop, xoay, lật, bốn tỉ lệ khung
- Thay thế tệp mà giữ mọi chỉnh sửa; đảo chiều video ngay trên máy; tách người khỏi nền và tách phông xanh
- Lớp phủ: chuyển hoặc nhân clip giữa track chính và lớp phủ, độ mờ, hòa trộn, mask, tách nền, keyframe
- Timeline: khóa và tắt tiếng từng track, marker, Fit, so sánh Trước/Sau trên Preview
- Ảnh bìa ở đầu track chính: chụp khung, ảnh trong máy, chữ bìa; gắn làm ảnh đại diện của MP4, không làm đổi độ dài
- Tiếng: nhiều track, trích tiếng từ video, bản ghi âm, 20 hiệu ứng âm thanh tạo ngay trên máy, tự dò beat và bắt điểm, sửa mốc beat, fade
- Chữ: 12 mẫu văn bản, 24 nhãn dán và emoji, vẽ tay
- Phụ đề: nhập SRT, VTT, LRC, ASS, TXT; 8 mẫu; tìm sẵn đoạn có tiếng nói; rải lời bài hát theo beat; xuất SRT
- Màu và chất lượng: 12 kiểu cài sẵn, bộ lọc theo chủ đề, tùy chỉnh, đồ thị màu, HSL, giảm nhiễu, xóa nhấp nháy, ổn định hình
- Nút độ phân giải cạnh nút Xuất: 720p, 1080p, 4K; 15, 25, 30, 60fps; keyframe 1–2 giây; bitrate ước tính, kiểm tra máy, cảnh báo
- Màn hình xuất chỉ có tiến trình; xong thì lưu về máy, copy caption và hashtag theo gói, chia sẻ qua TikTok, Facebook, Reels, Shorts, Zalo
- Xuất MP4 H.264 và AAC ngay trên máy bằng WebCodecs; "Dựng lại" chỉ render phần đã sửa, phần còn lại lấy từ OPFS
- Bản nháp và hỏi lại trước khi xóa mục đã chỉnh sửa

Chưa có: tự nghe lời nói thành chữ, hiệu ứng AI cần máy chủ, proxy, chia sẻ template bằng QR.

## Mã nguồn bên thứ ba

`vendor/face` là mô hình BlazeFace (short range) của Google MediaPipe, giấy phép Apache 2.0, dùng để tìm khuôn mặt ngay trên máy.
`vendor/mediabunny` dùng để đọc và ghi MP4, giấy phép MPL-2.0. Các phông trong `assets/fonts` dùng giấy phép OFL, xem `assets/fonts/LICENSE.txt`.
Biểu tượng mạng xã hội trong `src/ui/share-tray.js` lấy từ Simple Icons, giấy phép CC0; nhãn hiệu thuộc về từng công ty.
