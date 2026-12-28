# KỊCH BẢN BẢO VỆ ĐATN & BỘ CÂU HỎI PHẢN BIỆN HỘI ĐỒNG (DEFENSE SCRIPT & Q&A)
**Đồ án tốt nghiệp:** Hệ thống quản lý chi tiêu và tài chính cá nhân (MoneyManager)

---

## PHẦN 1: CẤU TRÚC BÀI THUYẾT TRÌNH BẢO VỆ (15 PHÚT)

| Thời Lượng | Nội Dung Trình Bày | Trọng Tâm Báo Cáo |
| :---: | :--- | :--- |
| **00:00 - 02:00** (2p) | **Đặt vấn đề & Tính cấp thiết** | Đa số ứng dụng hiện nay chỉ ghi chép thụ động (CRUD đơn thuần), thiếu khả năng dự báo dòng tiền tương lai để cảnh báo rủi ro vỡ nợ, chưa hỗ trợ bóc tách hóa đơn ngân hàng Việt Nam và chưa có cơ chế kiểm soát toàn vẹn giao dịch chuyển ví. |
| **02:00 - 05:00** (3p) | **Hàm lượng Khoa học & Mô hình Dự báo (F03 Engine)** | Trình bày bài toán chuỗi thời gian chi tiêu cá nhân: chặn ngoại lai tại trung bình cộng ba độ lệch chuẩn, ước lượng mức chi biến đổi bằng EWMA cố định với hệ số 0,2 trong API (`forecasting.py`), mô phỏng timeline và dải dự báo 80% & 95%, cùng kết quả đối sánh sáu nhánh A–F và độ phủ của dải trong `forecast_backtest_report_v2.md`. |
| **05:00 - 08:00** (3p) | **Nghiệp vụ Tài chính Core, Bảo mật & Toàn vẹn ACID** | Trình bày quản trị đa ví & chu kỳ tháng (1–28), khóa dòng hai pha (`select_for_update` + `order_by('pk')`) chống deadlock cho chuyển tiền liên ví, chu kỳ sao kê Thẻ tín dụng, xác thực HttpOnly cookie + quên mật khẩu/sao lưu JSON, và tiến trình lập lịch riêng chạy giao dịch định kỳ mỗi 12 giờ kèm `ScheduledJobLog`. |
| **08:00 - 10:30** (2.5p) | **Xử lý Ảnh & OCR (Computer Vision)** | Trình bày pipeline tiền xử lý ảnh bằng OpenCV (CLAHE, Bilateral Denoising, Gaussian Adaptive Thresholding) phục hồi hóa đơn mờ/tương phản thấp; cơ chế Human-in-the-loop (Review & Confirm) và kết quả benchmark 24 mẫu (`ocr_benchmark_report_darwin.md`, `ocr_benchmark_report_linux.md`: 24/24 mẫu sinh khớp ngày và số tiền trên cả hai môi trường). |
| **10:30 - 14:00** (3.5p) | **Demo Trực Quan Trực Tiếp (Live Demo)** | Demo 4 kịch bản chính: (1) Dự báo dòng tiền với dải dự báo 95%, (2) Chuyển tiền liên ví / thanh toán thẻ, (3) Quét hóa đơn mờ hoặc PDF mẫu và chỉnh sửa trước khi lưu, (4) Xuất Báo cáo PDF chuẩn A4 & Trình diễn Swagger UI (kèm nhắc sao lưu JSON / quên mật khẩu). |
| **14:00 - 15:00** (1p) | **Kết luận & Hướng phát triển** | Tổng kết đóng góp của đồ án, hướng tích hợp Open Banking / VietQR động và kết nối AI Agent trợ lý tài chính cá nhân. |

---

## PHẦN 2: KỊCH BẢN DEMO TRỰC TIẾP TẠI BUỔI BẢO VỆ (LIVE DEMO GUIDE)

### Bước 1: Trình diễn Dự báo Dòng tiền và dải dự báo (Cash Flow Forecast)
- **Thao tác:** Đăng nhập tài khoản demo rủi ro, mở **Báo cáo tài chính → Dự báo dòng tiền** và chọn **60d** để thấy cảnh báo cạn quỹ.
- **Lời thoại** “Hệ thống mô phỏng số dư từng ngày trong kỳ hạn 30, 60 hoặc 90 ngày. Tài khoản này đang có hơn 15 triệu nhưng sẽ âm trước kỳ lương vì tiền nhà và các khoản trả góp. Dải 95% gồm nhiễu chi tiêu hằng ngày và sai số của mức chi ước lượng. Trên chuỗi mô phỏng, dải chứa từ 85% đến 100% số dư tùy kịch bản. Độ phủ trên dữ liệu người dùng thật chưa được đo.”

### Bước 2: Chuyển khoản Liên ví & Bảo toàn Số dư ACID
- **Thao tác:** Chọn ví tiền mặt ở thanh trên rồi dùng **Chuyển tiền** tại **Tổng quan**. Chọn thẻ tín dụng làm đích và nhập 500.000đ nếu dư nợ còn đủ. Có thể xem cấu hình ví và thẻ tại **Cài đặt → Ví và thẻ**.
- **Lời thoại:** *"Giao dịch này được bảo bọc trong `transaction.atomic()` với khóa dòng `select_for_update()`. Hai ví được khóa tuần tự theo thứ tự khóa chính (`pk`) tăng dần, giúp loại bỏ điều kiện chờ vòng (deadlock) giữa các luồng chuyển tiền ngược chiều và bảo toàn tổng số dư hai ví trong giao dịch."*

### Bước 3: Quét Hóa đơn mờ với OpenCV & Phê duyệt Human-in-the-loop
- **Thao tác:** Nhấn nút "Nhập hóa đơn", tải lên file `bm_techcombank_low_contrast.png` (ảnh tương phản rất thấp).
- **Lời thoại** “Đây là ảnh sinh bằng mã trong nhóm tương phản thấp. Hệ thống chạy các biến thể tiền xử lý ảnh và trích xuất bằng Tesseract. Em đối chiếu số tiền và ngày, sửa các trường và chọn danh mục từng hóa đơn nếu cần. Em chỉ chọn nhập lại một tệp trùng khi đã đối chiếu đó là một giao dịch riêng.”

### Bước 4: Xuất Báo cáo Tài chính PDF & Swagger UI
- **Thao tác** Ở Báo cáo lịch sử, chọn **Xuất Excel** để tải bảng hoặc **In báo cáo** để lưu PDF qua hộp thoại in. Mở Swagger tại `/api/docs/` để xem điểm cuối xuất PDF của backend.
- **Lời thoại:** *"Báo cáo PDF được biên soạn tự động với đầy đủ các chỉ số KPI tài chính (Thu nhập, Chi tiêu, Dòng tiền ròng, Tỷ lệ tiết kiệm) và bảng sao kê chi tiết. Đồng thời, toàn bộ hệ sinh thái API của hệ thống đã được tài liệu hóa chuẩn OpenAPI 3.0 thông qua Swagger UI tại `/api/docs/`."*

---

## PHẦN 3: BỘ CÂU HỎI PHẢN BIỆN HỘI ĐỒNG & CÂU TRẢ LỜI MẪU XUẤT SẮC

### Câu 1: Tại sao em lựa chọn mô hình Winsorized EWMA (và nghiên cứu Adaptive E) mà không dùng các mô hình Deep Learning (LSTM, GRU, Transformer) hay ARIMA/Prophet?
**Câu trả lời gợi ý:**
> *"Thưa thầy cô, em đã thực hiện đối sánh định lượng sáu nhánh trên chuỗi mô phỏng 365 ngày (30 seed kiểm tra/kịch bản) trong `backend/evaluation_results/forecast_backtest_report_v2.md`. Hiện API mặc định chạy Winsorized EWMA kết hợp xử lý ngoại lai trong `forecasting.py`, còn nhánh Adaptive E dùng để đối sánh thực nghiệm. Em chọn họ mô hình EWMA vì 3 lý do:*
> 1. **Đặc thù dữ liệu cá nhân (Thưa & Cold Start):** Người dùng mới thường chỉ có 14–60 ngày dữ liệu và có nhiều ngày chi tiêu bằng 0. Các mô hình học sâu như LSTM/Transformer cần tập dữ liệu lớn để huấn luyện và dễ quá khớp; ARIMA thường khó ổn định khi chuỗi dữ liệu thưa và không dừng.
> 2. **Chi phí tính toán:** EWMA cập nhật tuyến tính theo số ngày quan sát. Cấu hình cố định có thể chạy trực tiếp trong dịch vụ Django.
> 3. **Kết quả đối sánh:** Khi chi tiêu tăng dần, MAE theo ngày của D là 132.833 đ, còn trung bình đơn giản A là 273.114 đ. Dải 95% của D chứa 91,2% số dư mô phỏng ở kịch bản này, của A chỉ 31,6%. Em chưa đối sánh trực tiếp với ARIMA, Prophet hoặc LSTM.

---

### Câu 1b: Trung bình đơn giản thắng D ở ba trong sáu kịch bản. Vậy tại sao vẫn dùng D?
**Câu trả lời gợi ý:**
> *"Thưa thầy cô, đúng là D không phải nhánh có sai số thấp nhất. Trung bình MAE qua sáu kịch bản của D khoảng 538 nghìn đồng, trong khi E là 465 nghìn, F là 467 nghìn và B là 489 nghìn. Em giữ D vì mục đích của tính năng là cảnh báo cạn quỹ:*
> - *Sai nguy hiểm nhất là ước lượng thấp khi người dùng đang chi nhiều dần lên. Ở kịch bản này A và F bỏ sót 33 cửa sổ thiếu hụt trong nhóm thử sức ép, D bỏ sót 12, đổi lại D báo nhầm 7.*
> - *Xét kịch bản xấu nhất của từng nhánh, dải 95% của D vẫn phủ 85,2%. Con số này của E là 77,0% và của A là 31,6%.*
> *Cái giá là D kém hơn khi chi ổn định, chi thưa hoặc chi dồn cuối tuần. Tiêu chí độ phủ được em bổ sung sau khi đã có kết quả sai số, nên cần kiểm tra lại trên dữ liệu thật."*

---

### Câu 1c: Người dùng chi nhiều vào cuối tuần thì sao? Em có thử mô hình theo ngày trong tuần không?
**Câu trả lời gợi ý:**
> *"Em có thử, đó là nhánh F, trung bình có chặn ngoại lai theo từng ngày trong tuần. Ở kịch bản cuối tuần, F đạt MAE 84.216 đ so với 338.364 đ của D. Nhưng khi chi tăng dần hoặc đổi thói quen, F sai khoảng gấp đôi D vì coi dữ liệu cũ và mới như nhau. Hướng tiếp theo là kết hợp nhịp tuần với trọng số giảm dần. Bản hiện tại chưa có phần này."*

---

### Câu 1d: Dải 95% có thật sự chứa 95% trường hợp không?
**Câu trả lời gợi ý:**
> *"Trên chuỗi mô phỏng, độ phủ trung bình 30 ngày của D là 95,0% khi chi ổn định, 94,1% khi chi thưa, 91,2% khi chi tăng, 88,7% khi đổi thói quen, 85,2% khi có ngoại lai và 100% khi chi nhiều cuối tuần. Ngày thứ 30 thấp hơn, ví dụ 72,4% khi có ngoại lai. Như vậy dải đúng mức khi thói quen ổn định và hẹp hơn mức cần thiết khi thói quen thay đổi hoặc có khoản lớn bất thường. Số liệu nằm ở mục 8 của báo cáo backtest."*

---

### Câu 2: Khi hai người dùng hoặc hai luồng đồng thời chuyển tiền qua lại giữa Ví 1 và Ví 2 (Ví 1 -> Ví 2 và Ví 2 -> Ví 1), làm sao hệ thống chống được Deadlock và Race Condition?
**Câu trả lời xuất sắc:**
> *"Thưa thầy cô, lỗi Deadlock kinh điển (AB-BA Deadlock) xảy ra khi Thread 1 giữ khóa Ví 1 và chờ khóa Ví 2, trong khi Thread 2 giữ khóa Ví 2 và chờ khóa Ví 1.*
> *Trong hàm `TransferTransaction.execute_transfer` (dòng 1817 `models.py`), em áp dụng nguyên lý **Đánh số thứ tự toàn phần (Total Resource Ordering)** với khóa dòng `select_for_update()` theo thứ tự khóa chính tăng dần:*
> ```python
> wallet_ids = sorted([from_wallet_id, to_wallet_id]) # Luôn sắp xếp ID tăng dần
> locked_wallets = Wallet.objects.select_for_update().filter(id__in=wallet_ids).order_by('id')
> ```
> *Cả hai luồng dù chuyển xuôi hay chuyển ngược đều xin khóa ví theo cùng một thứ tự cố định, nên điều kiện 'Giữ và Chờ tuần hoàn' (Circular Wait) được loại bỏ trong phạm vi thao tác ví.*
> *Em đã kiểm chứng bằng suite `test_concurrency_postgres.py` (13 kịch bản đa luồng trên PostgreSQL 15, gồm `test_b3_concurrent_inter_wallet_transfers_no_deadlock_and_balance_conserved` chạy song song hai chiều chuyển tiền và xác nhận không phát sinh deadlock hay sai lệch số dư trong kịch bản kiểm thử)."*

---

### Câu 3: Khi người dùng chụp hóa đơn biên lai ngân hàng bị lóa đèn flash, mờ hoặc độ tương phản thấp, pipeline của em xử lý như thế nào để nhận dạng đúng?
**Câu trả lời xuất sắc:**
> *"Thưa thầy cô, trong module `importer.py`, em đã xây dựng quy trình Computer Vision đa tầng với thư viện OpenCV trước khi đưa vào OCR:*
> 1. **Cân bằng tương phản thích nghi cục bộ (CLAHE):** Thay vì cân bằng toàn bộ ảnh làm cháy sáng các vùng trắng, CLAHE chia ảnh thành các ô lưới $8 \times 8$ và cân bằng lược đồ tương phản trong từng ô với giới hạn `clipLimit=3.0`, giúp làm nổi bật nét mực bị mờ mà không gây lóa.
> 2. **Lọc song phương (Bilateral Filter):** Khác với làm mờ Gaussian thông thường làm mờ cả cạnh chữ số, bộ lọc song phương khử nhiễu các hạt sạn trên giấy nhưng bảo toàn độ sắc nét của các đường biên cạnh số (edge-preserving smoothing).
> 3. **Phân ngưỡng thích nghi Gaussian (Adaptive Thresholding):** Tự động tính toán ngưỡng nhị phân đen/trắng theo từng vùng cục bộ, biến ảnh bị tối góc hoặc lóa sáng thành văn bản nhị phân rõ nét.*
> *Trên 24 biên lai sinh bằng mã, bộ xử lý khớp cả số tiền và ngày ở 24 mẫu, trên macOS (Tesseract 5.5.1) và trong container Linux (Tesseract 5.5.0). Em từng gặp lỗi đọc 850.000 thành 580.000 khi chữ quá nhỏ. Nguyên nhân là hệ thống dừng ở lần đọc đầu trên ảnh kích thước gốc, nên em chuyển bước phóng to lên trước. Lỗi được sửa trên cùng kiểu ảnh sinh, nên 24/24 là kết quả kiểm tra hồi quy, chưa phải độ chính xác trên ảnh chụp thật. Người dùng luôn soát và sửa các trường trước khi lưu. Ảnh chỉ được gửi tới Gemini khi người dùng đánh dấu vào ô đồng ý, ô này mặc định tắt."*

---

### Câu 4: Các tác vụ định kỳ như sinh giao dịch lặp lại được tự động hóa thế nào?
**Câu trả lời gợi ý:**
> *"Thưa thầy cô, Docker Compose có một container riêng tên `recurring-scheduler`. Container này gọi lệnh `process_recurring_transactions` mỗi 12 giờ, tách khỏi tiến trình web.*
> 1. **Ghi vết:** Mỗi lần chạy được lưu vào bảng `ScheduledJobLog` gồm thời gian, thời lượng, số bản ghi và lỗi nếu có. Có thể xem qua API `/api/scheduled-jobs/`.
> 2. **Khi có lỗi hoặc người dùng xóa bớt:** Mỗi lịch chạy trong một transaction riêng nên một lịch lỗi không làm dừng các lịch khác. Mỗi lịch lưu ngày đã xử lý gần nhất, nên khoản người dùng đã xóa không bị tạo lại.
> 3. **Vì sao không dùng Celery/Redis:** Với một tác vụ chạy hai lần mỗi ngày, một vòng lặp là đủ và ít thành phần phải vận hành hơn. Khi cần chạy nhiều tác vụ nền theo yêu cầu, em mới thêm hàng đợi.
> 4. **Giới hạn:** Cấu hình Render chưa khai báo lịch định kỳ, nên khi đưa lên đó cần thêm một cron job gọi cùng lệnh."*
