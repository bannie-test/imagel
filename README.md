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

Mở **Nguồn ảnh** trên thanh trên cùng:

- **Máy tính**: folder (Chrome/Edge nhớ folder, tối đa 150 ảnh) hoặc tải ảnh lên (tối đa 10 ảnh mỗi lần, lưu trong IndexedDB, kéo thả được).
- **Google Drive**: dán link folder công khai, hoặc đăng nhập Google để mở folder riêng tư (chỉ quyền đọc).
- **Facebook**: đăng nhập hoặc dán access token, rồi chọn album.
- **Instagram**: dán access token (chỉ tài khoản Business/Creator).
- **Link ảnh**: dán link ảnh hoặc link tệp `.json`.
- Mỗi nguồn online lấy tối đa 20 ảnh mỗi lần kết nối.
- **Khoá PIN**: khoá album trên thiết bị này. Token được mã hoá bằng khoá sinh từ PIN.

Cách tạo API key, Client ID, App ID, token: [docs/KET-NOI.md](docs/KET-NOI.md). Chưa có ảnh thì hiện 12 ảnh mẫu.

Camera và ảnh chỉ xử lý trên máy, không gửi đi đâu. Nhận diện tay dùng MediaPipe Hand Landmarker; wasm và model được tự host trong `public/` (script `npm run assets`).

## Chạy

Node 22+.

```sh
npm ci
npm run dev      # http://localhost:5173 (camera cần localhost hoặc https)
npm test         # test logic cử chỉ và giới hạn tải lên
VITE_GOOGLE_API_KEY=test-key npm run build
NODE_PATH=$(npm root -g) node tests/e2e.mjs          # không gian, cử chỉ, tải lên
NODE_PATH=$(npm root -g) node tests/e2e-online.mjs   # Drive/Facebook/Instagram/link (API giả lập) + PIN
```

## Cấu trúc

- `src/gestures.js`: phân loại tư thế tay và nhận diện vuốt, chụm-mở, nắm tay, trỏ-giữ (thuần, có test).
- `src/scene.js`: không gian three.js (biển điểm, bụi, bố cục ảnh, xem chi tiết).
- `src/hands.js`: camera + MediaPipe, trả về landmark đã lật gương.
- `src/library.js`: tải lên (≤10), folder, IndexedDB.
- `src/sources/`: bộ đọc link, client Drive/Facebook/Instagram/link, đăng nhập Google/Facebook.
- `src/pin.js`, `src/vault.js`: PIN (PBKDF2) và kho token mã hoá AES-GCM.
- `tests/hands.js`: bàn tay giả lập dùng cho cả unit test và test trình duyệt.
