# Kiểm chứng các cải thiện sử dụng thực tế — 23/11/2026

Phạm vi: working tree `develop`, gồm tính năng khôi phục mật khẩu đang có và các
thay đổi quản lý ví/chu kỳ/dữ liệu cá nhân. Không commit, push hoặc deploy.

## Kiểm thử tự động

| Kiểm tra | Kết quả |
|---|---|
| Build frontend, ESLint, TypeScript E2E | Đạt |
| Toàn bộ backend trên SQLite | 276 test, không lỗi; bỏ qua 12 test cần PostgreSQL |
| Toàn bộ backend trên PostgreSQL 15 tạm | 276 test, không lỗi; chỉ bỏ qua bài online backup dành riêng SQLite |
| Hồi quy cuối sau khi bổ sung kiểm tra phiên bản pg_dump và mật khẩu đồng thời | 19 test trên SQLite đạt; trên PostgreSQL đạt, bỏ qua 1 bài SQLite |
| Playwright thông thường, không chạy bài chụp lại tài liệu | 36/36 đạt |
| Playwright khôi phục mật khẩu với hộp thư file tạm | 4/4 đạt |
| Chạy lại ví/thẻ/chu kỳ/khôi phục cùng ngân sách và báo cáo sau chỉnh định dạng tiền | 6/6 đạt |
| Kiểm tra mobile và xóa lựa chọn ví khỏi trình duyệt | Đạt; đợi kết thúc chuyển động bố cục trước khi chụp ảnh |
| Migration check | Không có model change chưa có migration |

Các test backend sau cùng bổ sung kiểm tra API từ chối mật khẩu đã cũ nếu mật
khẩu trong DB thay đổi trong lúc request đang xử lý. Xác nhận mật khẩu cho khôi
phục/xóa diễn ra sau khi lấy khóa và đọc lại tài khoản từ database.

Kiểm thử trình duyệt dùng API thật, database SQLite tạm và tài khoản tự tạo:
tạo ví ngân hàng, ghi chi mặc định trừ ví, chuyển tiền có phí, tạo thẻ tín dụng,
ghi chi bằng thẻ, trả nợ thẻ, lưu chu kỳ ngày 25, reload giữ phiên/cài đặt, xuất
JSON, khôi phục thành nhóm ví mới, kiểm tra số dư, xóa tài khoản và từ chối JWT cũ.
Kiểm tra thêm ở viewport 390×844. Không dùng tài khoản thật để xóa hoặc khôi phục.

## Phục hồi PostgreSQL thực tế

Tạo PostgreSQL 15 riêng, dùng tmpfs và cổng 55433; không dùng volume ứng dụng.
Chạy migration và seed demo trong database thử. Lệnh `backup_database` tạo bản
dump bằng pg_dump trong chính container PostgreSQL 15, quyền tệp 0600. Phục hồi
bằng pg_restore 15 vào một database mới trong cùng container thử.

- Số bản ghi của cả **25 bảng** khớp nguồn.
- Toàn bộ hàng của bảng ví, giao dịch, thanh toán công nợ và đóng góp tiết kiệm
  khớp chính xác nguồn, gồm số dư và khóa liên kết.
- Phát hiện pg_dump 17 trên host tạo bản dump không phục hồi sạch vào PostgreSQL
  15. Đã thêm kiểm tra major client/server; trường hợp lệch bị chặn trước khi
  tạo bản sao lưu hoàn chỉnh. Có thể chọn `PG_DUMP_BIN` hoặc dùng tùy chọn
  `--postgres-container`.

## Database local

Trước khi migrate, tạo bản sao SQLite riêng tư:
`/private/tmp/mm-before-readiness-20261123.sqlite3`.

Áp dụng migration 0020, 0021 và 0022 trên SQLite local. So sánh mọi cột cũ và mọi
hàng trong 7 bảng tài chính trước/sau: không thay đổi. Local không có giao dịch
chuyển tiền cũ cần đối chiếu cờ phân loại. Không migrate database production.

Các lệnh kiểm thử đặt `DEBUG=true`, `AUTH_COOKIE_SECURE=false` cho HTTP local;
không sửa tệp `.env` hoặc đưa bí mật vào code. Container PostgreSQL kiểm thử tạm
được dừng sau khi hoàn tất kiểm chứng.

## Phạm vi chưa được xác nhận ngoài local

- Chưa gửi email SMTP thật hoặc kiểm tra bản triển khai production.
- Chưa có kết quả dự báo mới trên dữ liệu người dùng thực; thuật toán hiện hành
  được giữ nguyên. Đã bổ sung thông báo giới hạn, CSV dữ liệu đầu vào và hướng
  dẫn dùng backtest hiện có.
- Chưa thực hiện đợt dùng thử với người dùng. Kịch bản và tiêu chí đo nằm trong
  [product-readiness.md](product-readiness.md).
- Lịch sao lưu và thời hạn lưu giữ production cần cấu hình trong hạ tầng triển
  khai; repo cung cấp lệnh sao lưu và quy trình phục hồi, không tự tạo lịch chạy.
