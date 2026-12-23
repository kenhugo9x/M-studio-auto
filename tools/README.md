# Công cụ dựng gói hiệu ứng

Thư mục này không chạy trong app.

- `packs/`: shader nguồn của từng hiệu ứng. Sửa xong thì tăng `version` của gói trong `packs/build.mjs` rồi chạy `node tools/packs/build.mjs` để sinh `packs/*.json` và `src/render/pack-catalog.js`.
- `person/convert.py`: đổi `selfie_segmenter.tflite` của Google MediaPipe (Apache 2.0) thành `packs/person.bin`, trọng số giữ nguyên ở dạng float16.
- `person/segment.c`: bộ chạy mô hình, viết riêng cho app, dịch bằng `zig cc --target=wasm32-freestanding -O3 -msimd128 -nostdlib -Wl,--no-entry -Wl,--export-memory -Wl,-z,stack-size=65536 -o packs/segment.wasm tools/person/segment.c`.
