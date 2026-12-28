# LuxFinance — bản sửa chatbot v6 / công nợ v3

## Triển khai
Gói này tái tạo cây backend từ các file đã gửi; không chứa `.env` thực tế hoặc khóa Firebase. Sao lưu repo hiện có, chép đè `app/`, `main.py`, `requirements.txt`, `tests_http.py`, `tests_chat_regression.py` vào backend AI. Giữ secret Firebase và cấu hình Render đang dùng. Không thay web admin, server admin hoặc Flutter. README.md cũ được giữ làm tài liệu lịch sử; hướng dẫn cập nhật chatbot nằm ở đây.

Các file có thay đổi logic: `app/services/chat_ai_service.py`, `chat_query_engine.py`, `financial_insights_service.py`, `debt_qa_service.py`, `qa_language.py`, `app/routers/chat.py`. `tests_http.py` loại router admin khỏi vòng kiểm thử endpoint cá nhân. Thêm `tests_chat_regression.py`. Không huấn luyện lại hoặc sửa ba file mô hình ML. Tên file tải lên có hậu tố `(1)` đã được bỏ hậu tố khi đặt vào cây dự án. Các `__init__.py` rỗng được tạo cho các package chưa có file riêng trong bản gửi.

## Thay đổi hành vi
- Danh mục cụ thể được ưu tiên khi câu hỏi có từ chi phí/chi tiêu chung; tổng chi tiêu vẫn bao gồm tất cả giao dịch âm được chuẩn hóa. Tổng thu bao gồm giao dịch dương (không phải chỉ thu nhập hoạt động).
- So sánh hai tháng theo thứ tự người hỏi, hỗ trợ tháng hiện tại/tháng trước/tháng số; tháng số không nêu năm dùng năm hiện tại. Khi một tháng đang diễn ra, mặc định so sánh số ngày chung; yêu cầu “cả tháng” để dùng trọn tháng đối chiếu. Không dự báo phần chưa diễn ra.
- Câu hỏi phân tích tháng hiện tại/tháng vừa rồi/tháng trước và câu hỏi nối tiếp ngắn được hỗ trợ. Không có lịch sử hội thoại thì tháng được hỏi mặc định là tổng quan tài chính. Flutter cần gửi `history` chứa câu hỏi trước đó để kế thừa chủ đề; không phải bộ nhớ dài hạn.
- Phân biệt `lend` (cần thu) và `borrow` (cần trả), dùng sổ nợ xác thực Firestore như trước. Không tự động sửa dữ liệu công nợ.
- Tổng quan và tổng chi bổ sung bình quân ngày, khoản chi lớn nhất, gợi ý rà soát danh mục lớn và ngân sách. Không tạo dữ liệu giả hoặc giả định số dư ví từ chênh lệch thu chi.

## Kiểm thử
```bash
python -m pip install -r requirements.txt
python -m compileall -q app main.py
python -m unittest -v tests_chat_regression
python -m unittest -v tests_http
python -m uvicorn main:app --host 127.0.0.1 --port 8000
```

Đã chạy compileall và 17/17 kiểm thử hồi quy offline bằng mã service thật và dữ liệu tổng hợp, tham chiếu ngày 27/12/2026 (không phải ngày hard-code trong runtime). Xem TEST_RESULTS.txt. HTTP suite chưa chạy được trong môi trường bàn giao do thiếu `firebase-admin`. TensorFlow cũng không có trong môi trường kiểm tra; không xác minh việc huấn luyện, Firebase thật, Render hoặc ứng dụng Flutter. Các chức năng chat vẫn là phân tích intent theo quy tắc, không phải LLM tổng quát. Khả năng trả lời phụ thuộc dữ liệu giao dịch/catalog/history mà Flutter gửi; riêng công nợ lấy trực tiếp Firestore. Nếu câu hỏi về tháng 9 mà payload chỉ chứa tháng 12, backend không thể tạo ra dữ liệu tháng 9.

Kiểm tra `/api/v1/chat/capabilities` sau deploy: `revision=finance_category_chat_v6_bilingual`, `debtRevision=debt_qa_v3_bilingual`. Nếu vẫn thấy v5/v2 thì server đang chạy bản cũ.

Bảo mật: không đưa service-account.json vào repo. Khóa đã từng được gửi trong cuộc trò chuyện nên hãy thay khóa trên Firebase/Google Cloud, cập nhật Render Secret Files, rồi vô hiệu hóa khóa cũ.
