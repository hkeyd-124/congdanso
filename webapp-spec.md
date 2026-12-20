# Bảng tin (mạng xã hội) — spec bổ sung cho app lớn "Cổng ứng dụng học sinh"

> **TRẠNG THÁI: ĐÃ XÁC NHẬN** — người dùng đã chốt: chia sẻ kiểu A (repost lên bảng tin) và có chuông thông báo.
> Đây là app con thứ 5 trong cùng webapp `hoc-sinh-cong-app-whzfcrdq` (không tạo app mới).

## 1. Mục tiêu và tài khoản
- App con "Bảng tin" (`/bang-tin`): đăng bài, chia sẻ lại bài (repost), thả cảm xúc, bình luận, chuông thông báo, trang cá nhân.
- **Cần tài khoản** — dùng chung tài khoản với Nhắn tin: cùng bảng `users`, cùng cookie phiên, cùng bảng `profiles` (ID 5 số, tên, ảnh đại diện, màu chủ đề). Không tạo bảng user/profile riêng.
- Đăng nhập/đăng ký dùng chung trang `/nhan-tin/dang-nhap`, `/nhan-tin/dang-ky`; `/bang-tin/dang-nhap` chuyển về đó.

## 2. Mô hình dữ liệu (mới, đều gắn `users.id`)
- `posts`: id, authorId → users, body (text, có thể rỗng nếu có ảnh), imageKey (nullable), sharedFromPostId → posts (nullable, self-ref, on delete set null), createdAt.
- `post_reactions`: id, postId → posts (cascade), userId → users, kind ('like'|'heart'|'haha'|'wow'|'sad'|'angry'), createdAt. UNIQUE (postId, userId) — mỗi người 1 cảm xúc/bài.
- `post_comments`: id, postId → posts (cascade), authorId → users, body, createdAt.
- `notifications`: id, userId (người nhận) → users, actorId (người gây ra) → users, kind ('like'|'comment'|'share'), postId → posts (cascade), commentId (nullable), readAt (nullable), createdAt. Không tự thông báo cho chính mình.

## 3. Trang và route
- `/bang-tin` — bảng tin (cần đăng nhập): ô đăng bài (chữ + ảnh), danh sách bài, 6 cảm xúc, bình luận, chia sẻ, chuông thông báo.
- `/bang-tin/ho-so` — trang cá nhân (cần đăng nhập): dùng lại đúng bố cục `ChatProfile` (Avatar, tên, @username, mã 5 số, đổi ảnh/tên/màu) + danh sách bài của mình.
- `/bang-tin/dang-nhap` — chuyển về `/nhan-tin/dang-nhap`.
- Menu chung: thêm 1 object vào `APPS` (`lib/apps.ts`), `needsAccount: true`.

## 4. Quyền
- Mọi procedure là `protectedProcedure`; đọc bảng tin cho mọi người đã đăng nhập.
- Chỉ tác giả xoá được bài / bình luận của mình; xoá bài gốc thì bài chia sẻ vẫn còn (sharedFromPostId = null, hiện "bài gốc đã bị xoá").
- Thông báo chỉ người nhận đọc được; đánh dấu đã đọc theo `ctx.user.id`.

## 5. Hướng hình ảnh
- Đồng bộ với Nhắn tin: dùng `ChatShell` theo màu chủ đề của hồ sơ, thẻ trắng bo tròn, chữ đậm tròn, nút "← Về menu" ở header giống 3 app kia.

## 6. Ngoài phạm vi
- Không email/thông báo đẩy; không realtime WebSocket (dùng polling khi tab đang mở); không kiểm duyệt nội dung tự động.
