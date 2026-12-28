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