# Imagel

Album ký ức trong một đại dương số ba chiều. Ảnh lơ lửng quanh người xem giữa hai tầng biển điểm sáng (một tầng lộn ngược, chảy ngược chiều), bụi sáng trôi lên như thời gian chảy lùi. Biểu tượng là con quay.

## Điều khiển

| Cử chỉ tay (camera) | Chuột / cảm ứng / phím | Tác dụng |
|---|---|---|
| Vuốt bàn tay mở sang trái / phải | Kéo, ← → | Xoay không gian; khi đang xem ảnh: ảnh kế / trước |
| Chụm các ngón rồi mở ra | Cuộn, chụm 2 ngón, + | Phóng to (cả không gian hoặc ảnh đang xem) |
| Giơ ngón trỏ, giữ yên trên ảnh 1 giây | Bấm vào ảnh, Enter | Mở ảnh xem chi tiết |
| Nắm tay giữ một nhịp | Esc, − | Đóng ảnh / thu nhỏ |

## Nguồn ảnh

- **Kết nối folder**: Chrome/Edge dùng File System Access, folder được nhớ (bấm "Mở lại" để cấp quyền lại). Trình duyệt khác chọn folder qua hộp thoại, không nhớ. Đọc tối đa 150 ảnh, sâu 2 cấp thư mục con.
- **Tải ảnh**: tối đa 10 ảnh mỗi lần (chọn nhiều hơn thì phần dư bị bỏ qua), lưu trong IndexedDB của trình duyệt. Kéo thả vào cửa sổ cũng được.
- Chưa có ảnh thì hiện 12 ảnh mẫu, ghi rõ "ảnh mẫu".

Camera và ảnh chỉ xử lý trên máy, không gửi đi đâu. Nhận diện tay dùng MediaPipe Hand Landmarker; wasm và model được tự host trong `public/` (script `npm run assets`).

## Chạy

Node 22+.

```sh
npm ci
npm run dev      # http://localhost:5173 (camera cần localhost hoặc https)
npm test         # test logic cử chỉ và giới hạn tải lên
npm run build && NODE_PATH=$(npm root -g) node tests/e2e.mjs   # test trình duyệt bằng Playwright
```

## Cấu trúc

- `src/gestures.js`: phân loại tư thế tay và nhận diện vuốt, chụm-mở, nắm tay, trỏ-giữ (thuần, có test).
- `src/scene.js`: không gian three.js (biển điểm, bụi, bố cục ảnh, xem chi tiết).
- `src/hands.js`: camera + MediaPipe, trả về landmark đã lật gương.
- `src/library.js`: tải lên (≤10), folder, IndexedDB.
- `tests/hands.js`: bàn tay giả lập dùng cho cả unit test và test trình duyệt.
