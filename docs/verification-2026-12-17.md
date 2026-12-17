# Kiểm chứng giao diện MoneyManager ngày 17/12/2026

## Phạm vi

Ứng dụng React dùng chủ đề sáng, logo hiện có và ảnh đồng tiền làm mờ sau đăng nhập. Tổng quan đọc số liệu theo ví và chu kỳ, đặt ngân sách cùng danh sách ví ở cột phụ. Thanh điều hướng dưới hỗ trợ truy cập các màn thường dùng trên điện thoại. Luồng nhập hóa đơn dùng API xem trước và lưu lô, cho chọn danh mục và xác nhận từng tệp trùng.

Playwright chạy Chromium với Django và cơ sở dữ liệu kiểm thử riêng. Các ca OCR có cả tệp PDF mẫu qua API và phản hồi giả lập cho trạng thái đọc thiếu hoặc lỗi. Ca dịch vụ trả 503 xác nhận Lịch sử giao dịch hiển thị lỗi và tải lại được. Ca 404 kiểm tra nội dung tiếng Việt, tiếng Anh và focus vào tiêu đề.

## Kết quả backend và xây dựng

| Bộ kiểm tra | Kết quả |
|---|---|
| SQLite | 288 đạt, 13 bỏ qua theo cấu hình, tổng 301 |
| PostgreSQL 15 | 300 đạt, 1 bỏ qua theo cấu hình, tổng 301 |
| Khóa đồng thời PostgreSQL | 10/10 đạt |
| Migration | Không có thay đổi model thiếu migration |
| ESLint, TypeScript và production build | Đạt |
| Đặt lại mật khẩu trong hộp thư thử nghiệm | 4/4 đạt |
| Kiểm tra Node.js | 19/19 đạt |
| Độ tương phản | 61/61 cặp bắt buộc đạt ngưỡng, 2 cặp trạng thái vô hiệu thuộc ngoại lệ |
| Playwright | 61/61 đạt, gồm 46 ca nghiệp vụ hoặc hợp đồng, 5 ca axe-core và 10 ca chụp ảnh |
| Điều hướng bằng bàn phím | Liên kết bỏ qua chuyển focus vào nội dung chính, Escape trả focus về nút mở menu, Enter chọn được mục trên thanh dưới |
| Báo cáo đồ án | PDF 57 trang, kiểm tra trực quan hình Tổng quan và bảng kết quả trong Chương 4 |

## Chạy lại

Trong `frontend` chạy:

```bash
npm run lint
npm run typecheck:e2e
npm run build
npm run test:a11y
npm run a11y:contrast
npm run test:e2e
npm run test:password-reset
```

Cấu hình `E2E_DB_PATH` và `E2E_SCREENSHOTS_DIR` trỏ đến thư mục tạm khi cần giữ nguyên ảnh trong kho mã nguồn. Các ảnh dùng cho báo cáo nằm ở [bộ ảnh bảo vệ](graduation_defense/screenshots). Tệp `overleaf-report/DoAn.tex` biên dịch chương triển khai và năm hình minh họa trong báo cáo.

Phạm vi trên là kiểm thử cục bộ với dữ liệu minh họa, quy tắc axe tự động và các chiều rộng đã chọn. Đánh giá bằng công nghệ hỗ trợ thực tế và kiểm thử trên hạ tầng công khai cần môi trường riêng.
