# LuxFinance Chat V8

Cập nhật từ V7, giữ nguyên các mô hình LSTM, K-Means, Isolation Forest.

- So sánh chi tiêu: chỉ giao dịch tiền âm; hiển thị trị tuyệt đối của khoản chi.
- So sánh thu nhập: chỉ giao dịch tiền dương.
- So sánh thu và chi: evidence.metrics.income, expense, net có current, previous, change, changePercent độc lập; evidence.current/previous có income, expense, net. amount và change tổng hợp là null khi direction=both, vì không có một tổng đại diện thích hợp. Flutter cần hiển thị từng metrics thay vì cộng hoặc ép null thành 0. Các câu hỏi thu chi thông thường dùng evidence.income, expense, net, amount=null.
- Câu hỏi ngắn thu và chi mặc định tháng hiện tại, không cần từ khoản hoặc tổng; không kế thừa danh mục cũ khi đã yêu cầu cả thu và chi.
- Giữ mặc định so sánh cùng số ngày đã diễn ra, có thể yêu cầu cả tháng để dùng toàn bộ dữ liệu tháng đối chiếu.
- Không tính phần trăm khi cơ sở bằng 0 hoặc âm, hoặc chênh lệch thu chi đổi dấu.

## Cài đặt
Sao lưu backend cũ; chép nội dung ZIP vào thư mục backend AI, giữ .env và credential Firebase riêng. Không chứa khóa Firebase.

```bash
pip install -r requirements.txt
python -m unittest -v tests_chat_regression tests_chat_metrics_v7 tests_chat_comparison_v8
python -m uvicorn main:app --host 127.0.0.1 --port 8000
```

Kiểm tra GET /api/v1/chat/capabilities: revision=finance_category_chat_v8_bilingual.

