# LuxFinance Admin

Bản viết lại từ các file admin bạn cung cấp. Giao diện tiếng Việt, màu xanh LuxFinance, responsive; không có quản lý danh mục vì danh mục cố định trong Flutter. Không chỉnh Firebase đang chạy và không tự triển khai.

## Chức năng

1. **Tổng quan:** phạm vi ngày/tháng, tổng thu/chi/chênh lệch, giao dịch mới, danh mục chi nhiều nhất và thống kê tháng từ dữ liệu thật đã tải.
2. **Người dùng:** tìm không dấu, lọc khảo sát, phân trang, xuất CSV, sửa hồ sơ; xem ngân sách và giao dịch. Trong chi tiết: email/xác minh/trạng thái/đăng nhập gần nhất từ Firebase Auth; khóa/mở khóa có xác nhận. Bảo vệ tài khoản admin và tài khoản đang dùng.
3. **Giao dịch:** tìm không dấu, lọc UID, danh mục, thu/chi, ngày; phân trang; CSV có BOM/chống công thức; chi tiết và sửa ghi chú/địa điểm. Không sửa tiền, số dư, ngày hay xóa giao dịch.
4. **AI & API:** kiểm tra Admin API và Firestore bằng request thật; xem chỉ số LSTM/K-Means/Isolation Forest và lịch sử thực nghiệm. Chưa có bản ghi thì hiển thị chưa có kết quả. Không tự huấn luyện/đánh giá hoặc giả lập độ chính xác. Trạng thái này không xác nhận các endpoint chat/predict khác đang hoạt động.
5. **Thông báo:** soạn, xem trước nội dung + danh sách người nhận, xác nhận gửi, lịch sử. Ghi inbox `users/<uid>/notifications`; chưa gửi FCM push. Mỗi đợt 1–200 hồ sơ; gửi lại cùng mã yêu cầu không tạo trùng. Khi phản hồi chậm, giữ hộp xác nhận và thử lại cùng nút.
6. **Nhật ký quản trị:** backend ghi các thay đổi, actor, thời điểm, đối tượng, trước/sau hoặc trạng thái. Tìm kiếm/phân trang trên 200 sự kiện gần nhất.
7. **Kiểm tra dữ liệu:** giao dịch chưa rõ chủ sở hữu, xung đột UID, ngày/tiền bất thường.

## Cấu hình Firebase trước khi dùng

`firebase-config.js` giữ nguyên file bạn gửi, hiện projectId là **facebook-clone-9f92c**. Đối chiếu với `lib/firebase_options.dart` của LuxFinance; nếu khác, thay bằng cấu hình Web App đúng trong Firebase Console. Backend phải sử dụng service account của **cùng project**. Không đưa khóa service account lên web.

Tạo tài khoản trong Firebase Authentication. Cấp document `users/<UID>`:

```json
{"role":"admin","isActive":true}
```

Hoặc cấp custom claim `admin: true` từ backend tin cậy. Frontend cần đọc được document `users/<UID>` của chính mình. Xem `security-rules-guide.md` để ghép quyền đọc admin vào Rules hiện tại.

## Chạy frontend

Các file phải nằm cùng thư mục theo tên chuẩn trong ZIP: `index.html`, `app.js`, `core.js`, `firebase-config.js`, `admin-config.js`, `style.css`, `theme.css`.

```bash
python -m http.server 5500
```

Mở http://localhost:5500. Cần mạng để tải Firebase Web SDK. Không mở bằng `file://`.

**Chỉ host thư mục frontend cần thiết khi triển khai.** Không công khai backend, môi trường ảo, file .env hay service-account. Máy chạy backend có thể khác máy host frontend.

## Chạy backend đi kèm

Cần Python 3.10+. Trong terminal khác:

```bash
cd backend
python -m venv .venv
```

Windows PowerShell:

```powershell
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
$env:GOOGLE_APPLICATION_CREDENTIALS="E:\keys\luxfinance-service-account.json"
$env:ADMIN_ALLOWED_ORIGINS="http://localhost:5500,http://127.0.0.1:5500"
uvicorn main:app --host 0.0.0.0 --port 8000
```

Linux/macOS:

```bash
source .venv/bin/activate
pip install -r requirements.txt
export GOOGLE_APPLICATION_CREDENTIALS=/absolute/path/luxfinance-service-account.json
export ADMIN_ALLOWED_ORIGINS=http://localhost:5500,http://127.0.0.1:5500
uvicorn main:app --host 0.0.0.0 --port 8000
```

File `.env.example` chỉ minh họa tên biến; chương trình không tự đọc `.env`. Có thể dùng Application Default Credentials của môi trường hosting thay cho file khóa.

Trong `admin-config.js`, `apiBaseUrl` mặc định `http://localhost:8000`. Khi triển khai thay bằng URL HTTPS backend; không thêm `/api/v1/admin` vào URL này. Cập nhật `ADMIN_ALLOWED_ORIGINS` đúng URL frontend và bỏ localhost nếu không dùng.

### Tích hợp vào backend FastAPI LuxFinance hiện có

Không thay `main.py` đang dùng của bạn bằng file launcher đi kèm. Chép `admin_router.py` vào package phù hợp, ví dụ `app/api/admin_router.py`. Sau khi Firebase Admin SDK đã được khởi tạo:

```python
from app.api.admin_router import router as admin_router
app.include_router(admin_router)
```

Giữ cơ chế khởi tạo Firebase sẵn có, không gọi `initialize_app` lần hai. Cài dependency còn thiếu từ requirements. Ghép origin web admin vào CORSMiddleware hiện có. Router này đã mang prefix `/api/v1/admin`, không thêm prefix lần nữa.

## Nguồn dữ liệu và phạm vi

- `info/<uid>`: hồ sơ (không phải toàn bộ danh sách Firebase Authentication).
- `spending/<id>`: tiền âm = chi, dương = thu.
- `data/<uid>`: map tháng → danh sách ID. Ưu tiên UID trong giao dịch; nếu thiếu, đối chiếu map này. Không tự gán nếu xung đột.
- `budget/<uid>/items/<id>`: chỉ đọc trong chi tiết. Tổng chi đối chiếu categoryId/parentId hoặc type; dữ liệu cũ thiếu parentId có thể thiếu tổng danh mục cha. Không dùng collection categories.
- `admin_audit_logs`, `admin_notifications`, `admin_ai_evaluations`: backend quản trị quản lý.
- Thông báo ghi các trường `id`, `title`, `body`, `message`, `type:system`, `isRead:false`, `createdAt`, `deduplicationKey`, `campaignId`. Cần đối chiếu Notification model Flutter bản hiện tại nếu app dùng trường/enum khác; chưa có file model đó trong bộ nguồn này.

Mỗi lần tải: tối đa 2.000 hồ sơ, 2.000 chỉ mục, 10.000 giao dịch, 2.000 ngân sách/người dùng. Tải theo trang 500 document. UI báo nếu thiếu quyền/vượt giới hạn. Tổng, tìm kiếm, CSV và người nhận “tất cả” chỉ trong phần đã tải. Trạng thái thu chi không phải tổng số dư ví. Nhấn Làm mới để tải lại; chưa có realtime listener.

Backend trả tối đa 100 kết quả AI, 100 đợt thông báo, 200 log gần nhất. Các collection này cần trường createdAt để xuất hiện trong truy vấn sắp xếp.

## Ghi kết quả đánh giá AI

Từ script đánh giá tin cậy đã chạy và có số liệu thực, ghi vào `admin_ai_evaluations`. Các trường:

| Trường | Ý nghĩa |
|---|---|
| model | Chính xác `LSTM`, `K-Means`, hoặc `Isolation Forest` |
| dataset | Tên/phiên bản tập đánh giá, có thể kèm số mẫu |
| metrics | Map chỉ số → số, lấy từ thực nghiệm |
| notes | Cách chia tập, cấu hình, giới hạn |
| createdAt | Firestore SERVER_TIMESTAMP |

LSTM có thể ghi MAE, RMSE, MAPE (nêu quy ước % và xử lý mẫu bằng 0). K-Means có thể ghi silhouette, Davies–Bouldin. Isolation Forest có thể ghi precision/recall/F1 khi có nhãn kiểm chứng; không suy ra “accuracy” từ số mẫu bị đánh dấu. Web chỉ trình bày dữ liệu, không tính thay phần thực nghiệm.

## Kiểm tra

```bash
node --check app.js
node --test core.test.mjs
pip install -r backend/requirements-dev.txt
python -m unittest discover -s backend -p 'test_*.py'
```

Bộ kiểm tra frontend bao gồm: đối chiếu UID/xung đột, lọc kết hợp, ngày Firestore, tổng thu chi, escape HTML và CSV. Backend dùng Firebase giả lập trong kiểm thử đơn vị để kiểm tra phân quyền, bảo vệ admin, cập nhật kèm log và chống gửi trùng. Các kiểm thử không thay thế kiểm thử Firebase Emulator/production.

Đã chạy 7 kiểm thử logic frontend và 11 kiểm thử backend. Đã kiểm tra DOM với dữ liệu giả lập cho 7 màn hình, tiêu đề, hộp chi tiết và xem trước thông báo; chưa kiểm tra bố cục bằng trình duyệt thực do môi trường không tải được Chromium.

Chưa xác thực với Firebase thật, chưa gửi thông báo thật và chưa kiểm tra tương thích model Notification Flutter. Đăng nhập thử với tài khoản admin và gửi thử tới một tài khoản kiểm thử trước khi sử dụng thực tế.
