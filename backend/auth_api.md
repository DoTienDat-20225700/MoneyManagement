# Hợp đồng API xác thực bằng cookie

## Đăng nhập

- `POST /api/token/`: tối đa 10 lần thử (`LOGIN_FAILURE_LIMIT`) cho mỗi cặp email + IP trong 15 phút.
  Vượt giới hạn trả `429` kèm `Retry-After`; đăng nhập đúng xóa bộ đếm.

## Quên mật khẩu

- `POST /api/password-reset/`: JSON `email`, `language` (`vi` hoặc `en`, mặc định `vi`).
  Trả `202` với `code=password_reset_requested` và `expires_in` (giây), giống nhau cho
  email tồn tại, không tồn tại, tài khoản bị khóa hoặc không có mật khẩu dùng được.
  Chỉ gửi email cho tài khoản hoạt động, có mật khẩu dùng được.
- Email chứa liên kết `{FRONTEND_URL}/auth/reset-password#uid=...&token=...`.
  Credentials ở fragment, không được gửi trong URL HTTP hoặc Referer.
- `POST /api/password-reset/validate/`: JSON `uid`, `token`. Trả `200` với
  `code=valid_reset_link`; link sai/hết hạn/đã dùng trả `400`, `code=invalid_reset_link`.
  Kiểm tra này không tiêu thụ token.
- `POST /api/password-reset/confirm/`: JSON `uid`, `token`, `password`,
  `confirm_password`, `language`. Trả `200`, `code=password_reset_complete` và xóa cookie
  refresh. Mật khẩu không khớp trả `400`, `code=password_mismatch`; mật khẩu yếu trả
  `400`, `code=invalid_password`, `password` là danh sách thông báo theo ngôn ngữ yêu cầu.
- Thời hạn mặc định 30 phút (`PASSWORD_RESET_TIMEOUT=1800`). Token Django mất hiệu lực
  sau khi mật khẩu thay đổi. Backend khóa dòng user khi xác nhận để ngăn hai request
  đồng thời dùng lại link trên PostgreSQL.
- Sau thành công, tăng `password_version` và blacklist các refresh token đã lưu.
  Login mới ghi version vào JWT; refresh từ mọi phiên cũ, kể cả token đã rotation,
  bị từ chối. JWT cũ thiếu claim được coi là version 0, tiếp tục dùng đến lần reset đầu.
  Access JWT đã phát hành vẫn có hiệu lực tối đa 5 phút; không có cơ chế revoke access tức thì.
- Giới hạn bằng DB dùng chung giữa các worker: yêu cầu 20/IP/giờ và 3/email/giờ;
  kiểm tra + xác nhận 60/IP/giờ. Email được chuẩn hóa không phân biệt hoa thường.
  Trả `429` kèm `Retry-After` khi vượt giới hạn. Các bucket lưu HMAC, không lưu email/IP
  thô; bucket cũ hơn một ngày được dọn dần. Mặc định bỏ qua `X-Forwarded-For`;
  chỉ cấu hình `THROTTLE_NUM_PROXIES` khi có proxy tin cậy, đã lọc header này.

Gửi email hiện đồng bộ, có timeout 10 giây. SMTP lỗi vẫn trả cùng phản hồi 202 và ghi
log lỗi không chứa email/token. Phản hồi giống nhau không bảo đảm thời gian xử lý
giống nhau giữa email tồn tại và không tồn tại; gửi email nền là bước tiếp theo nếu
cần chống suy đoán tài khoản qua thời gian phản hồi. Không log request body của hai
endpoint validate/confirm ở reverse proxy/APM vì body có chứa token/mật khẩu.

## Đăng ký

`POST /api/register/` nhận JSON `firstName`, `lastName`, `email`, `password`.
Đăng ký và đặt lại mật khẩu áp dụng cùng điều kiện: 8–128 ký tự, ít nhất một
chữ hoa, một chữ thường và một chữ số (0–9), không thuộc mật khẩu phổ biến.
Chữ hoa/chữ thường hỗ trợ tiếng Việt; không yêu cầu ký tự đặc biệt và không
kiểm tra độ giống với tên/email. Chính sách mới không thay đổi mật khẩu đã lưu.
Thành công trả `201` với `{"message": "Tạo tài khoản thành công!"}`.
Lỗi kiểm tra dữ liệu trả `400` với `{"success": false, "message": "..."}`.
Frontend chấp nhận mọi phản hồi 2xx và hiển thị thông báo lỗi do server trả về.

## Đăng nhập

`POST /api/token/` nhận JSON `email`, `password`.
Thành công trả `200` với `{"access": "<access JWT>"}` và đặt refresh token
trong cookie HttpOnly. Refresh token không có trong JSON.

## Làm mới phiên

`POST /api/token/refresh/` không cần refresh token trong body; client gửi `{}`
và phải gửi kèm cookie (`withCredentials: true` khi dùng Axios).
Thành công trả `200` với **chỉ** `{"access_token": "<access JWT>"}`.

Server dùng rotation của SimpleJWT: blacklist refresh token cũ, phát hành token
mới và thay cookie HttpOnly. Trường `refresh_token` trong JSON đã bị loại bỏ.
Frontend chỉ lưu access token trong bộ nhớ.

Thiếu cookie, token hỏng/hết hạn hoặc đã blacklist: `403` với `error`.
Người dùng đã bị xóa hoặc vô hiệu hóa: `401` với `error`.
Refresh token trong body không thay thế được cookie.

## Đăng xuất

`POST /api/logout/` gửi kèm cookie, không cần bearer access token.
Server blacklist refresh token hợp lệ và xóa cookie; trả **204, body rỗng**.
Gọi lặp lại, không có cookie, token hỏng/hết hạn/đã blacklist đều vẫn trả 204.

Tên, path, domain và SameSite của cookie đặt/xóa lấy từ cùng cấu hình
`SIMPLE_JWT.AUTH_COOKIE*`. Cookie mới giữ HttpOnly/Secure theo cấu hình.
`ROTATE_REFRESH_TOKENS` và `BLACKLIST_AFTER_ROTATION` đã bật; ứng dụng
`rest_framework_simplejwt.token_blacklist` và các migration đã có sẵn.

Frontend gọi logout trước, sau đó luôn xóa state xác thực và cache React Query,
kể cả khi request thất bại. Không xóa tùy chọn giao diện trong localStorage;
không có token xác thực được lưu trong localStorage/sessionStorage hiện tại.

Nếu logout thất bại do mạng/server, frontend vẫn dọn trạng thái cục bộ, nhưng
không thể tự xóa cookie HttpOnly hoặc bảo đảm thu hồi token ở server. Access JWT
đã phát hành vẫn có hiệu lực đến khi hết hạn (hiện 5 phút); logout thu hồi refresh
token, không đưa access token vào blacklist.
