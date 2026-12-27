# FCM – tích hợp Flutter

Admin gửi notification + data FCM sau khi ghi inbox thành công. Không gửi lại cùng campaign ID. Nếu tiến trình dừng giữa chừng, trạng thái sending/unknown cần đối chiếu thủ công; không tự gửi lại để tránh trùng.

Schema được chọn vì chưa có mã Flutter: `users/<uid>.fcmToken` (string) hoặc `fcmTokens` (array string). Chỉ lưu token của thiết bị thuộc tài khoản hiện tại; không cho người dùng đọc/ghi token của người khác. Nếu app đã lưu token ở nơi khác, cần sửa `admin_push.py` theo schema thật. Tránh dùng cả hai trường nếu token cũ chưa được dọn. Không lưu nội dung tài chính nhạy cảm trong push.

Sau khi Firebase initialize và đăng nhập thành công, tích hợp vào service thông báo hiện có (ví dụ một thiết bị/tài khoản):

```dart
final messaging = FirebaseMessaging.instance;
final uid = FirebaseAuth.instance.currentUser!.uid;
final ref = FirebaseFirestore.instance.collection('users').doc(uid);
await messaging.requestPermission(alert: true, badge: true, sound: true);
final token = await messaging.getToken();
if (token != null && FirebaseAuth.instance.currentUser?.uid == uid) {
  await ref.set({'fcmToken': token}, SetOptions(merge: true));
}
final subscription = messaging.onTokenRefresh.listen((token) async {
  if (FirebaseAuth.instance.currentUser?.uid == uid) {
    await ref.set({'fcmToken': token}, SetOptions(merge: true));
  }
});
```

Imports: firebase_messaging, firebase_auth, cloud_firestore. Đoạn trên chỉ là ví dụ tích hợp, không phải service Flutter hoàn chỉnh. Khi logout/chuyển tài khoản, hủy subscription, xóa token khỏi tài khoản cũ (chỉ khi token còn khớp, dùng transaction), gọi deleteToken trước khi signOut; không bỏ qua lỗi dọn token. Với nhiều thiết bị cần quản lý đăng ký riêng theo thiết bị và loại bỏ token cũ. Không dùng chung thiết bị giữa tài khoản nếu chưa xử lý đầy đủ vòng đời token.

Rules: ghép vào rules hiện hành, chỉ cho owner cập nhật đúng trường token; dùng diff().affectedKeys().hasOnly(['fcmToken','fcmTokens']) cho nhánh update token, không mở quyền role/isActive. Nếu document users chưa tồn tại, tạo bằng luồng đăng ký an toàn hiện có; không mở create tùy ý. Kiểm tra các nhánh allow khác. Không công khai token.

Android: xin quyền thông báo Android 13+, bật thông báo trong Settings; khi app foreground dùng FirebaseMessaging.onMessage kết hợp flutter_local_notifications và channel phù hợp nếu chưa có. iOS: cấu hình APNs, Push Notifications capability, quyền thông báo và foreground presentation. Tránh hiển thị local lần nữa khi hệ điều hành đã hiển thị push. Cùng Firebase project, bật FCM API, service account có quyền gửi FCM.

Kiểm tra: đăng nhập app trên điện thoại, xác nhận Firestore có token, đưa app ra background (không force stop), gửi thử từ Admin tới đúng một tài khoản; xem lịch sử push. Accepted chỉ là FCM chấp nhận, không chứng minh thiết bị hiển thị. Nếu UnregisteredError, cập nhật/xóa token cũ. Nếu no_devices, kiểm tra schema và đăng ký token. Không gửi thử toàn bộ người dùng trước khi xác nhận.
