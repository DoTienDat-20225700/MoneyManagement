# BÁO CÁO TIẾN ĐỘ & KẾT QUẢ ĐỒ ÁN TỐT NGHIỆP

## Hệ thống quản lý chi tiêu và tài chính cá nhân (MoneyManager)

> **Kính gửi** TS. Bùi Quốc Trung
>
> **Sinh viên thực hiện:** Đỗ Tiến Đạt — **MSSV:** `20225700` — **Email:** `dat.dt225700@sis.hust.edu.vn`
>
> **Đơn vị:** Đại học Bách Khoa Hà Nội (HUST)
>
> **Ngày cập nhật** 29/12/2026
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
| Cần tổng hợp quá khứ và ước lượng tương lai | Báo cáo thu chi, xuất Excel/PDF và dự báo dòng tiền 30/60/90 ngày với dải dự báo 80% và 95%. |
| Quản lý tài khoản và dữ liệu cá nhân | Quên/đặt lại mật khẩu, cấu hình chu kỳ tháng bắt đầu từ ngày 1–28, sao lưu/khôi phục JSON và xóa tài khoản. |

## 2. Kiến trúc và bảo vệ dữ liệu

```mermaid
flowchart TD
    UI["React 18 + TypeScript + Vite<br/>MUI + ApexCharts"] --> API["Django 5.2 + Django REST Framework<br/>JWT + OpenAPI"]
    API --> DB[("PostgreSQL / SQLite cho kiểm thử local")]
    API --> OCR["PDF text / OpenCV + Tesseract<br/>Gemini khi người dùng đồng ý"]
    Worker["Container recurring-scheduler<br/>chạy giao dịch định kỳ mỗi 12 giờ"] --> DB
```

- Access token được giữ trong bộ nhớ trình duyệt; refresh token nằm trong cookie HttpOnly. Có rotation, blacklist và kiểm thử thu hồi phiên khi đặt lại mật khẩu. Đây không phải cam kết loại bỏ mọi rủi ro XSS/CSRF.
- Mật khẩu cần 8–128 ký tự, đồng thời có chữ hoa, chữ thường và chữ số `0–9`; không bắt buộc ký tự đặc biệt. Backend còn kiểm tra mật khẩu phổ biến.
- Chuyển tiền sử dụng transaction và khóa dòng theo thứ tự khóa chính để giảm nguy cơ deadlock. Kết quả kiểm thử đồng thời được nêu ở mục 5, không suy rộng thành bảo đảm tuyệt đối cho mọi tải vận hành.
- Đăng nhập sai quá 10 lần trong 15 phút với cùng email và địa chỉ IP bị tạm chặn; đăng nhập đúng xóa bộ đếm.
- OCR đám mây chỉ được dùng sau khi người dùng đánh dấu ô đồng ý trong form nhập hóa đơn, ô này mặc định tắt. Ảnh minh họa OCR bên dưới dùng PDF mẫu và pipeline local, không cần gửi sang Gemini.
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

Báo cáo lịch sử hỗ trợ thống kê, Excel và PDF. Tab dự báo hiển thị đường số dư dự kiến, số dư thấp nhất, cảnh báo thanh khoản và dải dự báo; có thể chọn 30/60/90 ngày.

API dùng EWMA cố định với hệ số 0,2 và chặn ngoại lai ở ngưỡng trung bình cộng ba độ lệch chuẩn. Đây là nhánh D trong backtest. Adaptive Mean/EWMA là nhánh đối sánh E. Dải 95% gồm nhiễu chi tiêu hằng ngày và sai số của mức chi ước lượng. Độ phủ trên chuỗi mô phỏng được nêu ở mục 4.1. Độ phủ trên số dư của người dùng thực chưa được đo.

![Dự báo dòng tiền](screenshots/05_reports_and_forecast.png)
*Hình 9. Dự báo 60 ngày của tài khoản demo rủi ro. Số dư hiện tại hơn 14,8 triệu đồng nhưng dự kiến âm từ ngày 21/01/2027, thiếu nhiều nhất 1.500.000 đồng.*

### 3.5. Cài đặt và dữ liệu tài khoản

Trang Cài đặt hỗ trợ thông tin cá nhân, ngôn ngữ, danh mục và ngày bắt đầu kỳ tháng. Người dùng có thể tải bản sao JSON, xác nhận mật khẩu để khôi phục hoặc xóa tài khoản.

![Cài đặt](screenshots/09_settings.png)
*Hình 10. Trang Cài đặt được mở qua menu tài khoản sau đăng nhập.*

## 4. Kết quả nghiên cứu và giới hạn

Bộ đánh giá dự báo được chạy ngày 26/12/2026 trên dữ liệu mô phỏng. Bộ đánh giá biên lai sinh bằng mã được chạy lại ngày 29/12/2026.

### 4.1. Dự báo dòng tiền

Nguồn: [báo cáo backtest V2](../../backend/evaluation_results/forecast_backtest_report_v2.md), [CSV tổng hợp](../../backend/evaluation_results/forecast_backtest_summary_v2.csv), [CSV độ phủ](../../backend/evaluation_results/forecast_backtest_coverage_v2.csv).

Thiết kế dùng chuỗi mô phỏng 365 ngày, lịch sử 60 ngày, horizon 30 ngày, rolling origin cách nhau 7 ngày; 30 seed kiểm tra trên mỗi kịch bản. Seed phát triển và kiểm tra được tách riêng. Bootstrap 95% CI lấy seed làm đơn vị lấy mẫu, không xem các cửa sổ chồng lấn là quan sát độc lập.

| Kịch bản | MAE số dư theo ngày — Mean A (đ) | EWMA cố định D (đ) | Adaptive E (đ) | Theo ngày trong tuần F (đ) | Độ phủ dải 95% của D |
|---|---:|---:|---:|---:|---:|
| Ổn định có nhiễu | 83.457,07 | 127.485,14 | 97.074,00 | 84.241,26 | 95,0% |
| Xu hướng chi tăng | 273.113,80 | 132.832,96 | 160.469,59 | 274.360,17 | 91,2% |
| Thất thường, có ngoại lai | 1.797.841,40 | 1.430.016,52 | 1.122.452,90 | 1.138.210,74 | 85,2% |
| Chi nhiều cuối tuần | 156.451,09 | 338.363,50 | 161.977,95 | 84.216,21 | 100,0% |
| Thay đổi thói quen | 615.068,45 | 315.813,52 | 273.681,51 | 618.297,23 | 88,7% |
| Chi tiêu thưa | 599.613,48 | 882.351,43 | 977.309,95 | 602.937,81 | 94,1% |

Sai số nhỏ hơn là tốt hơn. Không có mô hình tốt nhất trong mọi kịch bản: E tốt hơn D trên các kịch bản ổn định, ngoại lai, cuối tuần và đổi thói quen, nhưng kém A trong kịch bản chi tiêu thưa. F là mốc đối chiếu mới, tốt nhất khi có nhịp cuối tuần và kém D khi chi tăng hoặc đổi thói quen. Ứng dụng giữ D vì sai số khi chi tăng thấp nhất trong các nhánh A, B, D, E, F và độ phủ dải 95% ở kịch bản xấu nhất (85,2%) cao hơn E (77,0%) và A (31,6%). Tiêu chí độ phủ được bổ sung sau khi đã có kết quả sai số. Chưa có đánh giá mới trên dữ liệu người dùng thực, nên không suy rộng kết quả mô phỏng thành độ chính xác sản phẩm.

### 4.2. Trích xuất biên lai

Nguồn: [báo cáo OCR trên macOS](../../backend/evaluation_results/ocr_benchmark_report_darwin.md), [trên Linux](../../backend/evaluation_results/ocr_benchmark_report_linux.md), [script tạo mẫu](../../backend/create_sample_invoices.py), [ground truth](../../sample_invoices/benchmark/ground_truth.json).

Bộ 24 mẫu được sinh bằng mã, mô phỏng sáu ngân hàng/ví với bốn dạng PDF, ảnh chuẩn, ảnh thu nhỏ và ảnh tương phản thấp; chưa phải tập biên lai thu thập độc lập từ người dùng thực.

| Chỉ số lưu trong báo cáo benchmark | macOS | Container Linux |
|---|---:|---:|
| Đúng số tiền | 24/24 | 24/24 |
| Đúng ngày | 24/24 | 24/24 |
| Khớp cả số tiền và ngày | 24/24 | 24/24 |
| Độ trễ trung bình | 530,4 ms/mẫu | 479,9 ms/mẫu |
| Đúng ngày trên ảnh thu nhỏ | 6/6 | 6/6 |

Phép đo dùng Python 3.12, với Tesseract 5.5.1 trên macOS và 5.5.0 trong container dựng từ Dockerfile của backend. Độ trễ đo trên máy cá nhân đang chạy ứng dụng khác nên dao động giữa các lần đo. Mỗi yêu cầu nhận tối đa 5 tệp và có 45 giây xử lý; máy chủ đọc từng ảnh một để giới hạn bộ nhớ. Bước phóng to ảnh nhỏ được đưa lên trước sau khi phát hiện lỗi đọc 850.000 thành 580.000, nên kết quả này là kiểm tra hồi quy trên cùng kiểu ảnh sinh. Cần thêm ảnh chụp độc lập để đo độ chính xác ngoài bộ mẫu sinh. Giao diện cho phép sửa tiêu đề, số tiền, ngày và xác nhận trước khi lưu cả lô.

## 5. Kiểm chứng cục bộ ngày 29/12/2026

| Kiểm tra | Kết quả |
|---|---|
| Migration check | Không có thay đổi model thiếu migration |
| Backend SQLite | 368 ca được thu thập, 352 đạt và 16 bỏ qua |
| Backend PostgreSQL 15 | 368 ca được thu thập, 367 đạt và 1 bỏ qua |
| TypeScript E2E, ESLint và production build | Đạt |
| Kiểm tra khả năng truy cập tự động | 19/19 ca Node.js, 61/61 cặp màu bắt buộc và 5/5 ca axe-core |
| Playwright toàn bộ | 62/62 đạt, gồm 47 ca chức năng hoặc hợp đồng, 5 ca axe-core và 10 ca chụp ảnh. Một ca dự báo lỗi ở lượt đầu do thời điểm vẽ lại biểu đồ; nhóm này đạt khi chạy lại sau khi sửa ca kiểm thử |
| Playwright khôi phục mật khẩu | 4/4 đạt với hộp thư tệp tạm |
| Tổng duyệt Docker Compose ngày 15/12/2026 | Database PostgreSQL mới, tạo được dữ liệu demo. Đăng nhập, ghi giao dịch, lưu biên lai đã sửa, xem dự báo 30 ngày và xuất Excel/PDF thành công. |

Ngày 23/11/2026, bản sao lưu từ lệnh `backup_database` đã được phục hồi vào một database PostgreSQL 15 mới. Số bản ghi của cả 25 bảng khớp nguồn; toàn bộ hàng của bảng ví, giao dịch, thanh toán công nợ và đóng góp tiết kiệm khớp chính xác.

Các ca kiểm tra khóa dòng chạy trên PostgreSQL. Bộ ảnh cục bộ dùng SQLite và dữ liệu thử. Hộp thư phục hồi mật khẩu lưu ra tệp tạm.

## 6. Kế hoạch demo và phần còn lại

Kịch bản demo khoảng ba phút:

1. Đăng nhập, chọn ví, ghi một khoản chi và chuyển tiền; đối chiếu số dư.
2. Nhập PDF mẫu, kiểm tra số tiền/ngày/nội dung rồi xác nhận; nếu trình diễn OCR ảnh, dùng thêm mẫu ảnh và nói rõ giới hạn.
3. Xem ngân sách, mở dự báo và giải thích ý nghĩa dải dự báo.
4. Xem kế hoạch tiết kiệm/công nợ, xuất báo cáo PDF và mở Swagger UI.

Các việc cần kiểm tra khi đưa lên môi trường công khai gồm SMTP thật, lịch sao lưu và phục hồi dữ liệu. Đợt dùng thử độc lập vẫn cần thực hiện theo các tiêu chí trong [product-readiness.md](../product-readiness.md).
