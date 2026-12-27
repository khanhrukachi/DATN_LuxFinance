# Quyền truy cập cho LuxFinance Admin

Ghép vào Rules hiện có; không ghi đè bộ Rules của Flutter. Các nhánh `allow` được OR với nhau: nhánh rộng cũ có thể vô hiệu hóa giới hạn mới.

## Frontend chỉ cần quyền đọc

Thêm helper trong `match /databases/{database}/documents`:

```javascript
function isAdmin() {
  return request.auth != null && (
    !exists(/databases/$(database)/documents/users/$(request.auth.uid)) ||
    get(/databases/$(database)/documents/users/$(request.auth.uid)).data.get('isActive', true) != false
  ) && (
    request.auth.token.get('admin', false) == true || (
      exists(/databases/$(database)/documents/users/$(request.auth.uid)) &&
      get(/databases/$(database)/documents/users/$(request.auth.uid)).data.get('role', '') == 'admin' &&
      get(/databases/$(database)/documents/users/$(request.auth.uid)).data.get('isActive', false) == true
    )
  );
}
```

Ghép các nhánh đọc dưới đây:

```javascript
match /users/{uid} {
  allow get: if request.auth != null && request.auth.uid == uid;
}
match /info/{uid} { allow read: if isAdmin(); }
match /data/{uid} { allow read: if isAdmin(); }
match /spending/{id} { allow read: if isAdmin(); }
match /budget/{uid}/items/{itemId} { allow read: if isAdmin(); }
```

Quyền quản trị được cấp trong Console hoặc backend tin cậy:
`users/{uid}` có `role: "admin", isActive: true`, hoặc custom claim `admin: true`.
Document `isActive: false` chặn quyền admin ngay cả khi còn claim.

Không cho client tự sửa `role`, `isActive`, hoặc tự cấp custom claims. Nếu Flutter cập nhật document users, giới hạn các trường được thay đổi bằng `diff().affectedKeys()`; bảo vệ cả create. Trước khi dùng, kiểm tra toàn bộ Rules bằng Emulator/Rules Playground.

## Backend ghi qua Admin SDK

Các thao tác sửa hồ sơ, ghi chú giao dịch, khóa tài khoản và thông báo chỉ đi qua `/api/v1/admin`. Mỗi route kiểm tra Firebase ID token với `check_revoked=True`, sau đó kiểm tra vai trò. Admin SDK bỏ qua Firestore Rules nên backend phải được bảo vệ như mã đi kèm.

- `admin_audit_logs`, `admin_notifications`: backend ghi; frontend đọc qua API. Không cấp quyền client ghi/xóa.
- `admin_ai_evaluations`: chỉ script đánh giá tin cậy ghi; frontend đọc qua API.
- `users/{uid}/notifications`: owner được đọc/đánh dấu đã đọc theo Rules hiện có; thông báo hệ thống do backend tạo. Không mở client ghi vào inbox người khác.
- Không còn quyền/collection Storage cho quản lý danh mục.

Khóa tài khoản chặn đăng nhập mới và thu hồi refresh token. ID token đang tồn tại có thể còn dùng tới khi hết hạn nếu dịch vụ khác không kiểm tra thu hồi/disabled; backend hiện hữu của LuxFinance cũng nên dùng `check_revoked=True`. Thao tác Auth và nhật ký Firestore không thể chung transaction; log có trạng thái requested/completed/partial/failed để đối chiếu.

CORS phải dùng đúng origin frontend, không dùng wildcard. HTTPS khi triển khai. Service-account chỉ ở server, tuyệt đối không đặt trong thư mục frontend được host.

Nguồn chính thức:
- https://firebase.google.com/docs/firestore/solutions/role-based-access
- https://firebase.google.com/docs/firestore/security/rules-conditions
- https://firebase.google.com/docs/auth/admin/manage-users
- https://firebase.google.com/docs/auth/admin/manage-sessions
- https://firebase.google.com/docs/firestore/manage-data/transactions
