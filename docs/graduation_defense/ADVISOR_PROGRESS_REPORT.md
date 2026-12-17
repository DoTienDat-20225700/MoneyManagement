# BÁO CÁO TIẾN ĐỘ & KẾT QUẢ ĐỒ ÁN TỐT NGHIỆP

## Hệ thống quản lý chi tiêu và tài chính cá nhân (MoneyManager)

> **Kính gửi** TS. Bùi Quốc Trung
>
> **Sinh viên thực hiện:** Đỗ Tiến Đạt — **MSSV:** `20225700` — **Email:** `dat.dt225700@sis.hust.edu.vn`
>
> **Đơn vị:** Đại học Bách Khoa Hà Nội (HUST)
>
> **Ngày cập nhật** 17/12/2026
>
> **Phạm vi** Giao diện nền sáng của MoneyManager, kiểm thử cục bộ và ảnh minh họa từ dữ liệu kiểm thử.
>
> **Thời gian đọc ước tính:** 5–7 phút.

Các luồng nghiệp vụ chính đã được xây dựng và có kiểm thử tự động. Bộ ảnh bên dưới được tạo bằng Playwright với API local và dữ liệu demo trong database kiểm thử riêng. Kết quả này chưa xác nhận khả năng vận hành production hoặc mức độ đáp ứng nhu cầu người dùng thực; không quy đổi thành tỷ lệ “hoàn thành 100%”.

## 1. Bài toán và chức năng đã thực hiện

| Bài toán | Chức năng trong hệ thống |
|---|---|
| Nguồn tiền phân tán, khó theo dõi số dư | Chọn ví đang xem, tạo ví thường/ví tiết kiệm/thẻ tín dụng, chuyển tiền liên ví và thanh toán thẻ. |
| Tốn thời gian ghi chép giao dịch | Thêm, sửa, xóa giao dịch và lọc theo loại, danh mục, ngày. Có giao dịch định kỳ và nhập ảnh hoặc PDF biên lai với bước xem trước và chọn danh mục cho từng tệp. |
| Khó kiểm soát hạn mức và mục tiêu tài chính | Ngân sách theo danh mục, cảnh báo và gợi ý tái cân bằng; kế hoạch tiết kiệm, đóng góp; công nợ và thanh toán từng phần. |
| Cần tổng hợp quá khứ và ước lượng tương lai | Báo cáo thu chi, xuất Excel/PDF và dự báo dòng tiền 30/60/90 ngày với dải bất định ước lượng. |
| Quản lý tài khoản và dữ liệu cá nhân | Quên/đặt lại mật khẩu, cấu hình chu kỳ tháng bắt đầu từ ngày 1–28, sao lưu/khôi phục JSON và xóa tài khoản. |

## 2. Kiến trúc và bảo vệ dữ liệu

```mermaid
flowchart TD
    UI["React 18 + TypeScript + Vite<br/>MUI + ApexCharts"] --> API["Django 4.1 + Django REST Framework<br/>JWT + OpenAPI"]
    API --> DB[("PostgreSQL / SQLite cho kiểm thử local")]
    API --> OCR["PDF text / OpenCV + Tesseract<br/>Gemini khi người dùng đồng ý"]
    Redis["Redis"] --> Worker["Celery worker / scheduler"]
    Worker --> DB
```

- Access token được giữ trong bộ nhớ trình duyệt; refresh token nằm trong cookie HttpOnly. Có rotation, blacklist và kiểm thử thu hồi phiên khi đặt lại mật khẩu. Đây không phải cam kết loại bỏ mọi rủi ro XSS/CSRF.
- Mật khẩu cần 8–128 ký tự, đồng thời có chữ hoa, chữ thường và chữ số `0–9`; không bắt buộc ký tự đặc biệt. Backend còn kiểm tra mật khẩu phổ biến.
- Chuyển tiền sử dụng transaction và khóa dòng theo thứ tự khóa chính để giảm nguy cơ deadlock. Kết quả kiểm thử đồng thời được nêu ở mục 5, không suy rộng thành bảo đảm tuyệt đối cho mọi tải vận hành.
- OCR đám mây chỉ được dùng sau khi người dùng đồng ý. Ảnh minh họa OCR bên dưới dùng PDF mẫu và pipeline local, không cần gửi sang Gemini.
- Khôi phục JSON tạo một nhóm ví mới. Sao lưu JSON tài khoản khác với sao lưu toàn bộ database và diễn tập phục hồi hạ tầng.

## 3. Minh chứng giao diện và luồng nghiệp vụ

### 3.1. Đăng nhập và tài liệu API

![Màn hình đăng nhập](screenshots/01_login.png)
*Hình 1. Đăng nhập; hệ thống có giao diện quên và đặt lại mật khẩu.*

![Tài liệu API Swagger](screenshots/10_swagger_api.png)
*Hình 2. Swagger UI tại `/api/docs/`, chụp sau khi schema và danh sách endpoint tải xong.*

### 3.2. Tổng quan và giao dịch

Dashboard hiển thị số dư ví đang chọn, thu chi trong kỳ, ngân sách và biểu đồ. Người dùng chọn ví ở thanh phía trên; thêm ví và chuyển tiền nằm trong luồng quản lý ví.

![Dashboard tổng quan](screenshots/02_dashboard.png)
*Hình 3. Tổng quan tài chính của tài khoản demo.*

![Lịch sử giao dịch](screenshots/03_transactions.png)
*Hình 4. Lịch sử giao dịch, tìm kiếm và các thao tác quản lý.*

![Xem trước biên lai](screenshots/08_invoices_ocr.png)
*Hình 5. Kết quả đọc PDF Vietcombank mẫu: 500.000 đồng, ngày 11/10/2026. Playwright xác nhận nội dung, số tiền và ngày trước khi chụp. Đây là minh họa trích xuất văn bản PDF, không chứng minh riêng hiệu quả xử lý ảnh mờ.*

### 3.3. Ngân sách, tiết kiệm và công nợ

Ngân sách được tổng hợp theo kỳ của tài khoản. Người dùng có thể kiểm tra tác động chi tiêu và nhận gợi ý tái cân bằng khi có danh mục vượt hạn mức.

![Quản lý ngân sách](screenshots/04_budgets.png)
*Hình 6. Hạn mức và tiến độ các danh mục của tài khoản demo an toàn.*

![Kế hoạch tiết kiệm](screenshots/06_saving_plans.png)
*Hình 7. Kế hoạch minh họa có mục tiêu 10 triệu đồng và khoản đóng góp 2,5 triệu đồng (25%). Script tạo bằng giao diện thật và dọn dữ liệu này sau khi chụp.*

![Quản lý công nợ](screenshots/07_debts.png)
*Hình 8. Theo dõi khoản cho vay và tình trạng thanh toán của dữ liệu demo.*

### 3.4. Báo cáo và dự báo dòng tiền

Báo cáo lịch sử hỗ trợ thống kê, Excel và PDF. Tab dự báo hiển thị đường số dư dự kiến, số dư thấp nhất, cảnh báo thanh khoản và dải bất định; có thể chọn 30/60/90 ngày.

API dùng EWMA cố định với hệ số 0,2 và chặn ngoại lai ở ngưỡng trung bình cộng ba độ lệch chuẩn. Đây là nhánh D trong backtest. Adaptive Mean/EWMA là nhánh đối sánh E. Dải 95% là ước lượng theo giả định của mô hình. Độ phủ trên số dư của người dùng thực còn cần được đo.

![Dự báo dòng tiền](screenshots/05_reports_and_forecast.png)
*Hình 9. Tab dự báo được mở thực tế; ảnh chụp toàn trang để bao gồm biểu đồ và dải bất định.*

### 3.5. Cài đặt và dữ liệu tài khoản

Trang Cài đặt hỗ trợ thông tin cá nhân, ngôn ngữ, danh mục và ngày bắt đầu kỳ tháng. Người dùng có thể tải bản sao JSON, xác nhận mật khẩu để khôi phục hoặc xóa tài khoản.

![Cài đặt](screenshots/09_settings.png)
*Hình 10. Trang Cài đặt được mở qua menu tài khoản sau đăng nhập.*

## 4. Kết quả nghiên cứu và giới hạn

Hai bộ đánh giá được chạy lại ngày 15/12/2026 trên dữ liệu mô phỏng và biên lai sinh bằng mã.

### 4.1. Dự báo dòng tiền

Nguồn: [báo cáo backtest V2](../../backend/evaluation_results/forecast_backtest_report_v2.md), [CSV tổng hợp](../../backend/evaluation_results/forecast_backtest_summary_v2.csv).

Thiết kế dùng chuỗi mô phỏng 365 ngày, lịch sử 60 ngày, horizon 30 ngày, rolling origin cách nhau 7 ngày; 30 seed kiểm tra trên mỗi kịch bản. Seed phát triển và kiểm tra được tách riêng. Bootstrap 95% CI lấy seed làm đơn vị lấy mẫu, không xem các cửa sổ chồng lấn là quan sát độc lập.

| Kịch bản | MAE số dư theo ngày — Mean A (đ) | EWMA cố định D (đ) | Adaptive E (đ) |
|---|---:|---:|---:|
| Ổn định có nhiễu | 83.457,07 | 127.485,14 | 97.074,00 |
| Xu hướng chi tăng | 273.113,80 | 132.832,96 | 160.469,59 |
| Thất thường, có ngoại lai | 1.797.841,40 | 1.430.016,52 | 1.122.452,90 |
| Chi nhiều cuối tuần | 156.451,09 | 338.363,50 | 161.977,95 |
| Thay đổi thói quen | 615.068,45 | 315.813,52 | 273.681,51 |
| Chi tiêu thưa | 599.613,48 | 882.351,43 | 977.309,95 |

Sai số nhỏ hơn là tốt hơn. Không có mô hình tốt nhất trong mọi kịch bản: E tốt hơn D trên các kịch bản ổn định, ngoại lai, cuối tuần và đổi thói quen, nhưng kém A trong kịch bản chi tiêu thưa. Chưa có đánh giá mới trên dữ liệu người dùng thực, nên không suy rộng kết quả mô phỏng thành độ chính xác sản phẩm.

### 4.2. Trích xuất biên lai

Nguồn: [báo cáo OCR](../../backend/evaluation_results/ocr_benchmark_report.md), [script tạo mẫu](../../backend/create_sample_invoices.py), [ground truth](../../sample_invoices/benchmark/ground_truth.json).

Bộ 24 mẫu được sinh bằng mã, mô phỏng sáu ngân hàng/ví với bốn dạng PDF, ảnh chuẩn, ảnh thu nhỏ và ảnh tương phản thấp; chưa phải tập biên lai thu thập độc lập từ người dùng thực.

| Chỉ số lưu trong báo cáo benchmark | Kết quả |
|---|---:|
| Đúng số tiền | 100,0% (24/24) |
| Đúng ngày | 100,0% (24/24) |
| Khớp cả số tiền và ngày | 100,0% (24/24) |
| Độ trễ trung bình | 1.231,7 ms/mẫu |
| Đúng ngày trên ảnh thu nhỏ | 100,0% (6/6) |

Phép đo chạy cục bộ trên macOS x86_64 với Python 3.10.7 và Tesseract 5.5.1. Cần thêm ảnh chụp độc lập để đo độ chính xác ngoài bộ mẫu sinh. Giao diện cho phép sửa tiêu đề, số tiền, ngày và xác nhận trước khi lưu cả lô.

## 5. Kiểm chứng cục bộ ngày 17/12/2026

| Kiểm tra | Kết quả |
|---|---|
| Migration check | Không có thay đổi model thiếu migration |
| Backend SQLite | 301 ca được thu thập, 288 đạt và 13 bỏ qua |
| Backend PostgreSQL 15 | 301 ca được thu thập, 300 đạt và 1 bỏ qua |
| TypeScript E2E, ESLint và production build | Đạt |
| Kiểm tra khả năng truy cập tự động | 19/19 ca Node.js, 61/61 cặp màu bắt buộc và 5/5 ca axe-core |
| Playwright toàn bộ | 61/61 đạt, gồm 46 ca chức năng hoặc hợp đồng, 5 ca axe-core và 10 ca chụp ảnh |
| Playwright khôi phục mật khẩu | 4/4 đạt với hộp thư tệp tạm |
| Tổng duyệt Docker Compose ngày 15/12/2026 | Database PostgreSQL mới, tạo được dữ liệu demo. Đăng nhập, ghi giao dịch, lưu biên lai đã sửa, xem dự báo 30 ngày và xuất Excel/PDF thành công. |

Các ca kiểm tra khóa dòng chạy trên PostgreSQL. Bộ ảnh cục bộ dùng SQLite và dữ liệu thử. Hộp thư phục hồi mật khẩu lưu ra tệp tạm.

## 6. Kế hoạch demo và phần còn lại

Kịch bản demo khoảng ba phút:

1. Đăng nhập, chọn ví, ghi một khoản chi và chuyển tiền; đối chiếu số dư.
2. Nhập PDF mẫu, kiểm tra số tiền/ngày/nội dung rồi xác nhận; nếu trình diễn OCR ảnh, dùng thêm mẫu ảnh và nói rõ giới hạn.
3. Xem ngân sách, mở dự báo và giải thích ý nghĩa dải bất định.
4. Xem kế hoạch tiết kiệm/công nợ, xuất báo cáo PDF và mở Swagger UI.

Các việc cần kiểm tra khi đưa lên môi trường công khai gồm SMTP thật, lịch sao lưu và phục hồi dữ liệu. Đợt dùng thử độc lập vẫn cần thực hiện theo các tiêu chí trong [product-readiness.md](../product-readiness.md).
