# Kết nối nguồn ảnh online

Imagel chạy hoàn toàn trong trình duyệt. Mỗi nguồn online cần một mã định danh công khai (API key, Client ID, App ID) đặt trong `.env.local`, hoặc một access token dán thẳng vào app. **Không có mã bí mật (client secret) nào nằm trong app.**

```sh
cp .env.example .env.local   # rồi điền các giá trị bên dưới
npm run dev
```

Mỗi nguồn online lấy tối đa **20 ảnh** cho mỗi lần kết nối (hằng số `ONLINE_LIMIT` trong `src/config.js`, nâng lên khi cần). Ảnh được tải về bộ nhớ khi mở app, không lưu lại trên máy.

## Google Drive

Có hai cách, dùng được cùng lúc:

| | Cần gì | Mở được |
|---|---|---|
| Dán link folder | `VITE_GOOGLE_API_KEY` | Folder bật chia sẻ “Bất kỳ ai có đường liên kết” |
| Đăng nhập Google | `VITE_GOOGLE_CLIENT_ID` (+ API key cho link công khai) | Mọi folder bạn xem được, kể cả riêng tư. Chỉ quyền đọc. |

1. Vào [Google Cloud Console](https://console.cloud.google.com/), tạo một project.
2. **APIs & Services → Library**, bật **Google Drive API**.
3. **Credentials → Create credentials → API key**. Bấm vào key để giới hạn:
   - *Application restrictions*: **Websites**, thêm `http://localhost:5173/*` và địa chỉ web thật của bạn.
   - *API restrictions*: chỉ **Google Drive API**.
   - Điền vào `VITE_GOOGLE_API_KEY`.
4. **Google Auth Platform** (OAuth consent screen): loại **External**, trạng thái **Testing**. Ở *Audience*, thêm Gmail của bạn (và người thân) vào **Test users**. Ở *Data access*, thêm scope `https://www.googleapis.com/auth/drive.readonly`.
5. **Clients → Create client → Web application**. Ở *Authorized JavaScript origins*, thêm `http://localhost:5173` và địa chỉ https thật. Copy **Client ID** vào `VITE_GOOGLE_CLIENT_ID`.

Lưu ý:
- Ở chế độ Testing chỉ test users đăng nhập được (tối đa 100 người). `drive.readonly` là scope bị hạn chế: mở cho mọi người cần Google xác minh app.
- Phiên đăng nhập Google chỉ giữ trong bộ nhớ khoảng 1 giờ, không lưu xuống máy. Lần mở app sau, folder riêng tư hiện “cần đăng nhập lại”. Bấm nút đó là xong.

## Facebook (album ảnh)

Cần quyền `user_photos`. Khi app ở **Development mode**, quyền này dùng được ngay cho người có vai trò trong app (admin, developer, tester). Muốn người ngoài dùng thì phải qua **App Review** và xác minh doanh nghiệp của Meta.

**Cách nhanh: dán token**
1. Vào [Graph API Explorer](https://developers.facebook.com/tools/explorer/), chọn app của bạn.
2. Bấm *Generate Access Token*, tick quyền **user_photos**, đăng nhập.
3. Copy token, vào Imagel → **Nguồn ảnh → Facebook → Hoặc dán access token**.
4. Token này hết hạn sau khoảng 1–2 giờ. Dán nó vào [Access Token Debugger](https://developers.facebook.com/tools/debug/accesstoken/) và bấm **Extend Access Token** để có token khoảng 60 ngày.

**Cách đầy đủ: nút “Đăng nhập Facebook”**
1. [developers.facebook.com](https://developers.facebook.com/apps) → *Create app* → chọn use case *Authenticate and request data from users with Facebook Login*.
2. Ở *Facebook Login → Settings*: bật **Login with the JavaScript SDK**, thêm domain của bạn vào **Allowed Domains for the JavaScript SDK** (cần https; `localhost` được phép khi phát triển).
3. Thêm quyền `user_photos` vào use case. Copy **App ID** vào `VITE_FACEBOOK_APP_ID`.

## Instagram

Meta đã tắt Instagram Basic Display API (API cho tài khoản cá nhân) từ 12/2024. Hiện chỉ đọc được ảnh của **tài khoản Business hoặc Creator** qua *Instagram API with Instagram Login*. Đổi tài khoản sang Creator trong Instagram là miễn phí: *Cài đặt → Loại tài khoản và công cụ*.

1. [developers.facebook.com](https://developers.facebook.com/apps) → *Create app* (loại Business) → thêm sản phẩm **Instagram** → **API setup with Instagram login**.
2. Ở bước *Generate access tokens*, thêm tài khoản Instagram, đăng nhập, rồi copy token. Token có hạn khoảng 60 ngày.
3. Vào Imagel → **Nguồn ảnh → Instagram**, dán token. App lấy 20 ảnh mới nhất, tách ảnh trong bài nhiều ảnh, bỏ qua video.

## Link ảnh trực tiếp

Dán một hoặc nhiều link ảnh (mỗi dòng một link), hoặc một link tới tệp `.json`:

```json
{ "photos": [ { "url": "https://…/hoi-an.jpg", "name": "Hội An", "date": "2020-05-01" } ] }
```

Trình duyệt chỉ đọc được ảnh từ máy chủ cho phép trang khác đọc (header CORS `Access-Control-Allow-Origin`). Ví dụ: ảnh trên GitHub qua `raw.githubusercontent.com`, hoặc bucket/CDN bạn tự bật CORS. Link bị chặn được báo trong thông báo và bỏ qua. Link Google Drive dán ở đây tự chuyển sang kết nối Drive.

## Khoá PIN và token

- **Nguồn ảnh → Khoá PIN** đặt PIN 4–8 chữ số. Mở app phải nhập PIN. Nút **Khoá** trên thanh trên cùng khoá ngay, và app tự khoá sau 1/5/15 phút không dùng.
- PIN không được lưu. App chỉ giữ hash PBKDF2 có salt.
- Token Facebook/Instagram và danh sách nguồn được mã hoá AES-GCM bằng khoá sinh từ PIN, nên không đọc được khi chưa mở khoá.
- Sai 5 lần phải chờ 30 giây, thời gian chờ tăng gấp đôi mỗi lần sai tiếp (tối đa 15 phút).
- Giới hạn: ảnh **đã tải lên** nằm trong IndexedDB của trình duyệt và **không** được mã hoá. Ai có quyền vào máy và biết công cụ dev vẫn xem được. PIN 4 số là lớp che mắt, không thay được mật khẩu máy.
- Quên PIN: xoá dữ liệu trang (Cài đặt trình duyệt → Quyền riêng tư → Dữ liệu trang web), rồi kết nối lại các nguồn.
