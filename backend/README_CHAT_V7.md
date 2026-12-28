# LuxFinance Chatbot V7

Bản cập nhật tiếp nối ZIP V6. Thay mã nguồn đúng cấu trúc app/; giữ .env và credential Firebase ở môi trường riêng. Không chứa khóa Firebase.

## Thay đổi
- Ngân sách: lọc đúng trạng thái trong cả answer và evidence.budgets. Vượt: >100%; gần vượt: 80%–<100%; chạm hạn mức: =100%; chưa vượt: <=100% (bao gồm gần vượt/chạm hạn mức); an toàn: <80%. Mặc định 80% được chọn theo ngưỡng cảnh báo sẵn có trong overview. Hạn mức <=0 hoặc số chi âm/không hữu hạn bị loại, có cảnh báo. Nếu không có kết quả khớp, trả danh sách rỗng thay vì toàn bộ danh mục.
- Số dư: ưu tiên advisor_context.available_balance hoặc current_balance dạng số hữu hạn, kể cả 0 và số âm; nếu không có, router đọc info/{uid}.money theo UID đã xác thực, cùng nguồn với sổ nợ. Không lấy thu trừ chi làm số dư. Nếu thiếu nguồn, trả availableBalance=null và needsInput. Số dư hiện tại không dùng thay số dư lịch sử/tương lai. Nguồn info.money cần được Flutter đồng bộ đúng số dư thực tế.
- Câu hỏi tổng thu và chi: trả income, expense, net; số tiền tính trên giao dịch được cung cấp, theo quy ước dấu hiện hành. Chênh lệch không phải số dư. Có intent financial_metrics mới; client có thể hiển thị answer như cũ, nếu dùng switch theo intent thì thêm trường hợp mới.
- Giữ nguyên 3 mô hình AI và API cũ, bổ sung wallet_balance.py, tests_chat_metrics_v7.py, sửa router/chat.py, chat_ai_service.py, chat_query_engine.py, financial_insights_service.py, debt_qa_service.py, qa_language.py.

## Kiểm tra
python -m compileall -q app main.py
python -m unittest -v tests_chat_regression tests_chat_metrics_v7
python -m unittest -v tests_http
python -m uvicorn main:app --host 127.0.0.1 --port 8000

30/30 tests offline đã chạy đạt; compileall đạt. tests_http không chạy được vì thiếu firebase-admin trong môi trường kiểm tra. Chưa đọc Firebase thật hoặc deploy Render, chưa chạy tích hợp Flutter. Kiểm tra /api/v1/chat/capabilities revision finance_category_chat_v7_bilingual sau deploy.
