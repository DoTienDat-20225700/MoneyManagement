# Kiểm chứng local và bộ ảnh bảo vệ — 30/11/2026

Phạm vi: nhánh `develop`, nền mã nguồn `dd433fe0` cùng thay đổi script chụp ảnh và tài liệu trong working tree. Không commit, push hoặc deploy trong lần kiểm chứng này.

## Kết quả cuối

| Kiểm tra | Kết quả |
|---|---|
| `makemigrations --check --dry-run` | Không có thay đổi thiếu migration |
| Backend SQLite, toàn bộ suite | 283 test được thu thập: 271 đạt, 12 bỏ qua vì cần PostgreSQL; không lỗi (63,552 giây) |
| `hubModels.test_concurrency_postgres` trên PostgreSQL 15 | 9/9 đạt, không bỏ qua (38,893 giây) |
| `npm run typecheck:e2e` | Đạt |
| `npm run lint` | Đạt, không cảnh báo |
| `npm run build` | Đạt |
| `npm run test:a11y` | 20/20 đạt; là kiểm tra tự động có sẵn, không chứng nhận toàn diện WCAG |
| Playwright đầy đủ | 47/47 đạt trong 3,3 phút, gồm 37 bài chức năng/hợp đồng và 10 bài chụp ảnh |
| `npm run test:password-reset` | 4/4 đạt trong 32,5 giây, database và hộp thư file tạm riêng |
| Bộ ảnh bảo vệ | 10 ảnh, 10 hash SHA-256 khác nhau; đã xem nội dung từng ảnh |

Các bài hợp đồng auth và một bài OCR chủ động giả lập API để kiểm tra cô lập. Các luồng tài chính và toàn bộ ảnh minh họa dùng API local thật với dữ liệu demo. Không diễn giải toàn bộ 47 bài như kiểm thử không có mock.

## Thay đổi script chụp ảnh

Nguồn: [capture_all_screens.spec.ts](../frontend/e2e/capture_all_screens.spec.ts).

- Bỏ các lần `goto()` không cần thiết sau đăng nhập; dùng liên kết điều hướng trong ứng dụng để giữ access token trong bộ nhớ. Dashboard được chụp trực tiếp từ fixture đã đăng nhập; Cài đặt được mở qua menu tài khoản.
- Kiểm tra URL, tiêu đề và nội dung cần thiết trước khi ghi đè ảnh; đợi spinner kết thúc và font tải xong. Screenshot tắt animation và ẩn caret, dùng viewport 1440×900.
- Mở đúng tab dự báo, đợi API và biểu đồ; chụp toàn trang để thấy biểu đồ phía dưới.
- OCR dùng PDF mẫu, đợi preview API thành công rồi kiểm tra nội dung, số tiền và ngày; không dùng thời gian chờ cố định để suy đoán kết quả.
- Vì seed không có kế hoạch tiết kiệm, bài chụp ảnh tạo kế hoạch 10 triệu đồng và đóng góp 2,5 triệu đồng qua UI, kiểm tra tiến độ 25%, chụp rồi xóa kế hoạch trong `finally`.
- Swagger UI phải tải schema và danh sách endpoint trước khi chụp.

Trước sửa, tám tệp gồm ảnh đăng nhập và bảy trang bảo vệ có cùng nội dung. Sau sửa, từng ảnh đã được đối chiếu bằng assertion và xem trực tiếp. Hash khác nhau là kiểm tra bổ sung, không thay thế việc xác nhận nội dung màn hình.

## Danh mục ảnh cuối

SHA-256 bên dưới hiển thị 16 ký tự đầu để tiện đối chiếu.

| Tệp | Kích thước | SHA-256 (rút gọn) |
|---|---|---|
| `01_login.png` | 1440×900 | `e86e5f56c4649c97` |
| `02_dashboard.png` | 1440×900 | `bf8fd728a2413c32` |
| `03_transactions.png` | 1440×900 | `627e357ded7e3bb1` |
| `04_budgets.png` | 1440×900 | `a2082ab566ff2b23` |
| `05_reports_and_forecast.png` | 1440×1612 | `ac16eecab52ac2c4` |
| `06_saving_plans.png` | 1440×900 | `3394ec1d55d78d3f` |
| `07_debts.png` | 1440×900 | `353a12efee9e00aa` |
| `08_invoices_ocr.png` | 1440×900 | `8d89aee3b7d5d3a3` |
| `09_settings.png` | 1440×900 | `bdd4e3df947e6fcd` |
| `10_swagger_api.png` | 1440×900 | `9cb5b0c72c29ee18` |

## Cách chạy lại

Từ `frontend/`, dùng database E2E riêng, không dùng database ứng dụng:

```sh
verification_dir=$(mktemp -d /tmp/mm-defense-e2e.XXXXXX)
DEBUG=true AUTH_COOKIE_SECURE=false DB_ENGINE=sqlite TEST_DB=sqlite \
  E2E_DB_PATH="$verification_dir/db.sqlite3" \
  EMAIL_BACKEND=django.core.mail.backends.locmem.EmailBackend GEMINI_API_KEY='' \
  npm run test:e2e -- --output="$verification_dir/results" --reporter=list
```

Để chỉ tạo lại bộ ảnh, thêm `--project=general capture_all_screens.spec.ts` sau `--` của lệnh Playwright. Chạy riêng `npm run test:password-reset` cho luồng khôi phục mật khẩu. Nếu chạy nhiều tiến trình Playwright, mỗi tiến trình cần thư mục `--output` riêng để tránh xóa artifact của nhau.

Backend được chạy với `DEBUG=true AUTH_COOKIE_SECURE=false DB_ENGINE=sqlite TEST_DB=sqlite`. Kiểm thử PostgreSQL dùng container `postgres:15-alpine` tạm, cổng `127.0.0.1:55434`, dữ liệu trên tmpfs; container đã dừng và tự xóa sau khi hoàn tất. Không chạy migration hay seed lên database ứng dụng hoặc production, không sửa `.env`.

## Cập nhật báo cáo giảng viên

[ADVISOR_PROGRESS_REPORT.md](graduation_defense/ADVISOR_PROGRESS_REPORT.md) đã bổ sung chức năng quên mật khẩu, đa ví, chu kỳ tháng và sao lưu/khôi phục; thay số lượng test cũ bằng kết quả hiện tại, dùng liên kết tương đối cho ảnh và bằng chứng.

Số liệu nghiên cứu được đối chiếu với artifact đang có, **không chạy lại benchmark**:

- OCR: đúng số tiền 24/24, đúng ngày và khớp hoàn toàn 19/24 (79,2%), độ trễ trung bình 1.778,4 ms. Đây là bộ mẫu được tạo bằng mã, chưa phải dữ liệu người dùng thực độc lập.
- Dự báo: thay bảng số liệu cũ không khớp bằng MAE từ CSV backtest V2; phân biệt EWMA mặc định với Adaptive Mean/EWMA trong nghiên cứu, nêu trường hợp kém baseline và giới hạn dữ liệu mô phỏng.
- Bỏ các cam kết tuyệt đối về độ chính xác, chống deadlock và mức hoàn thiện; thông tin họ tên/MSSV chưa được cung cấp nên ghi rõ cần bổ sung trước khi nộp.

## Chưa kiểm chứng ngoài local

Chưa smoke test production, gửi email SMTP thật, thiết lập lịch backup production hoặc tổ chức dùng thử người dùng. Chưa chạy lại toàn bộ backend trên PostgreSQL trong lần này; chỉ suite concurrency 9 bài được chạy trên PostgreSQL. Kết quả backtest/OCR lưu trong repo không thay thế đánh giá trên dữ liệu người dùng thực.
