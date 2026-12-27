# LuxFinance Admin 2.0

## Khởi chạy trên Windows

Giải nén vào thư mục Admin. Cài Python 3.10+ và thư viện một lần bằng `python -m pip install -r requirements.txt` (cài vào đúng môi trường Python dùng để chạy). Nếu dùng venv thì phải kích hoạt trước hoặc dùng trực tiếp Python của venv. Không cần chạy export hoặc HTTP server riêng.

Đặt khóa Firebase Admin SDK mới tại `E:/DATN/Admin/firebase-service-account.json`, hoặc cạnh main.py. Khóa riêng không được cung cấp trong ZIP. Thu hồi khóa cũ đã chia sẻ. File `.env` đã có cấu hình:

```dotenv
GOOGLE_APPLICATION_CREDENTIALS=E:/DATN/Admin/firebase-service-account.json
AI_ANALYSIS_API_BASE_URL=https://datn-luxfinance.onrender.com
FIREBASE_PROJECT_ID=facebook-clone-9f92c
ADMIN_ALLOWED_ORIGINS=http://localhost:5500,http://127.0.0.1:5500
```

Biến môi trường terminal hiện có được ưu tiên hơn .env. Nếu đường dẫn đã cấu hình không tồn tại, chương trình thử file khóa cạnh main.py. Khi chuyển Firebase project, cập nhật cả `.env` và `web/firebase-config.js`.

```bash
python -m uvicorn main:app --host 127.0.0.1 --port 8000
```

Truy cập http://127.0.0.1:8000/ và đăng nhập admin. `/health` kiểm tra khởi tạo credential, không xác nhận kết nối Firestore. Kiểm tra Firestore thật qua AI & API sau đăng nhập. API docs: http://127.0.0.1:8000/docs.

## Chức năng

- Tổng quan tài chính, người dùng, lọc giao dịch, xuất CSV, ngân sách và kiểm tra chất lượng dữ liệu.
- Authentication: phân trang 100 tài khoản (kể cả không có hồ sơ), tìm trong trang, khóa/mở khóa, thu hồi phiên, gửi email đặt lại mật khẩu qua Firebase Web SDK. Bảo vệ admin khỏi thao tác quản trị tài khoản. Email reset tuân theo cấu hình Firebase và không ghi audit backend vì gửi qua Web SDK.
- Ngân sách: xem tối đa 500 mục mỗi người dùng, cập nhật hạn mức và isActive, lưu nhật ký trước/sau.
- AI & API: giữ luồng chạy LSTM, K-Means, Isolation Forest trên server AI riêng, kết quả cùng job, xuất chỉ số, gán nhãn và báo cáo kiểm chứng.
- Thông báo inbox, nhật ký quản trị, thông tin cấu hình hệ thống không chứa khóa/token.
- CORS có allowlist, kiểm tra ID token bị thu hồi, bảo vệ tài khoản admin, chỉ phục vụ web/ qua HTTP. Không host thư mục chứa credential.

## Giới hạn và kiểm thử

Không tự cấp quyền admin từ UI, không xóa tài khoản/giao dịch, không sửa số tiền hoặc số dư ví vì chưa có quy tắc nhất quán sổ giao dịch, ví, công nợ và mục tiêu tiết kiệm của Flutter. Không tự sửa Rules production. Xem security-rules-guide.md và đối chiếu schema thực tế trước triển khai. Tài liệu README-original.md giữ lại để tham khảo kiến trúc trước đây; lệnh chạy trong tài liệu này thay thế lệnh cũ.

Frontend: `cd web` rồi `npm test` (7/7 pass), `node --check app.js` (pass). Python: `python -m compileall -q .` (pass). Backend unit tests: cài `python -m pip install -r requirements-dev.txt` rồi `python -m unittest -v test_admin`. Chưa chạy được backend test tại môi trường tạo ZIP vì thiếu Firebase SDK và không cài được dependency. Chưa kiểm tra đăng nhập thật, kết nối Render, giao diện trình duyệt hoặc cập nhật dữ liệu thật. Khuyến nghị kiểm thử bằng tài khoản/project thử nghiệm trước.

## Khắc phục 404
- Chạy uvicorn trong thư mục chứa main.py của bản này, mở http://127.0.0.1:8000/ và /docs.
- Nếu dùng frontend riêng ở localhost:5500, cấu hình tự chuyển API sang cổng 8000.
- Nếu API phân tích trả 404 từ Render, kiểm tra router admin_analysis và endpoint POST /api/v1/admin/evaluations/run trên AI server. Bản Admin không tự triển khai AI server.
- Thông báo lỗi hiển thị phương thức, endpoint và mã HTTP để đối chiếu.

## Thông báo đẩy FCM
Xem PUSH_SETUP.md để tích hợp Flutter và cấu hình quyền. Bản này gửi FCM cùng với inbox; trạng thái lịch sử phân biệt FCM chấp nhận, lỗi và thiếu token.
