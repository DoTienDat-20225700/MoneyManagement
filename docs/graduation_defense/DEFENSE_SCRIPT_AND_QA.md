# KỊCH BẢN BẢO VỆ ĐATN & BỘ CÂU HỎI PHẢN BIỆN HỘI ĐỒNG (DEFENSE SCRIPT & Q&A)
**Đồ án tốt nghiệp:** Hệ thống Quản lý Tài chính Cá nhân, Dự báo Dòng tiền & Bóc tách Biên lai Ngân hàng (`MoneyManagement`)

---

## PHẦN 1: CẤU TRÚC BÀI THUYẾT TRÌNH BẢO VỆ (15 PHÚT)

| Thời Lượng | Nội Dung Trình Bày | Trọng Tâm Báo Cáo |
| :---: | :--- | :--- |
| **00:00 - 02:00** (2p) | **Đặt vấn đề & Tính cấp thiết** | Đa số ứng dụng hiện nay chỉ ghi chép thụ động (CRUD đơn thuần), thiếu khả năng dự báo dòng tiền tương lai để cảnh báo rủi ro vỡ nợ, chưa hỗ trợ bóc tách hóa đơn ngân hàng Việt Nam và chưa có cơ chế kiểm soát toàn vẹn giao dịch chuyển ví. |
| **02:00 - 05:00** (3p) | **Hàm lượng Khoa học & Thuật toán Dự báo (F03 Engine)** | Trình bày bài toán chuỗi thời gian chi tiêu cá nhân: Lọc nhiễu đột biến (IQR), ước lượng burn-rate bằng Winsorized Adaptive EWMA, mô phỏng timeline và tính toán khoảng tin cậy động (Fan Chart 80% & 95% Confidence Intervals). Trưng dẫn bảng so sánh MAE/RMSE/MAPE và độ trễ suy luận. |
| **05:00 - 08:00** (3p) | **Nghiệp vụ Tài chính Core & Toàn vẹn ACID** | Trình bày giải pháp khóa dòng hai pha (`select_for_update` kết hợp sắp xếp ID tăng dần) cho giao dịch chuyển khoản liên ví, triệt tiêu Deadlock; quản lý chu kỳ sao kê Thẻ tín dụng; tự động hóa Worker nền với Celery/Redis kèm bảng kiểm toán `ScheduledJobLog`. |
| **08:00 - 10:30** (2.5p) | **Xử lý Ảnh & OCR (Computer Vision)** | Trình bày pipeline tiền xử lý ảnh bằng OpenCV (CLAHE, Bilateral Denoising, Gaussian Adaptive Thresholding) phục hồi hóa đơn mờ/tương phản thấp; cơ chế Human-in-the-loop (Review & Confirm) và kết quả benchmark 24 mẫu ngân hàng thực tế. |
| **10:30 - 14:00** (3.5p) | **Demo Trực Quan Trực Tiếp (Live Demo)** | Demo 4 kịch bản "ăn điểm": (1) Dự báo dòng tiền với Dải tin cậy 95%, (2) Chuyển tiền liên ví tức thì, (3) Quét hóa đơn mờ và chỉnh sửa trước khi lưu, (4) Xuất Báo cáo PDF chuyên nghiệp & Trình diễn Swagger UI. |
| **14:00 - 15:00** (1p) | **Kết luận & Hướng phát triển** | Tổng kết đóng góp của đồ án, hướng tích hợp Open Banking / VietQR động và kết nối AI Agent trợ lý tài chính cá nhân. |

---

## PHẦN 2: KỊCH BẢN DEMO TRỰC TIẾP TẠI BUỔI BẢO VỆ (LIVE DEMO GUIDE)

### Bước 1: Trình diễn Dự báo Dòng tiền & Vùng tin cậy động (Cash Flow Forecast)
- **Thao tác:** Mở trang **Dự báo dòng tiền (Reports -> Cash Flow Forecast)**.
- **Lời thoại:** *"Thưa thầy cô, thay vì chỉ hiển thị một con số số dư duy nhất, hệ thống mô phỏng toàn bộ quỹ đạo tài chính trong 30/60/90 ngày tới. Khi bật công tắc 'Dải tin cậy 95%', hệ thống hiển thị biểu đồ hình quạt (Fan Chart). Do độ bất định tích lũy theo căn bậc hai của thời gian $\sigma_t = \sigma \sqrt{t}$, dải dự báo mở rộng dần về cuối kỳ, giúp người dùng lường trước kịch bản xấu nhất (Worst-case) và kịch bản tốt nhất (Best-case)."*

### Bước 2: Chuyển khoản Liên ví & Bảo toàn Số dư ACID
- **Thao tác:** Vào mục Quản lý Ví, thực hiện chuyển 500.000đ từ "Ví Tiền mặt" sang "Thẻ Tín dụng Techcombank".
- **Lời thoại:** *"Giao dịch này được bảo bọc trong `transaction.atomic()` với khóa dòng `select_for_update()`. Hai ví được khóa tuần tự theo thứ tự ID tăng dần, đảm bảo ngay cả khi có hàng chục yêu cầu chuyển khoản ngược chiều xảy ra cùng một phần nghìn giây, hệ thống không bao giờ bị Deadlock và tổng số dư hai ví luôn bảo toàn tuyệt đối 100%."*

### Bước 3: Quét Hóa đơn mờ với OpenCV & Phê duyệt Human-in-the-loop
- **Thao tác:** Nhấn nút "Nhập hóa đơn", tải lên file `bm_techcombank_low_contrast.png` (ảnh tương phản rất thấp).
- **Lời thoại:** *"Ảnh này chụp trong điều kiện thiếu sáng, chữ xám trên nền xám. Pipeline tiền xử lý OpenCV áp dụng cân bằng lược đồ tương phản thích nghi cục bộ (CLAHE) và lọc khử nhiễu Bilateral, giúp Tesseract đọc chính xác 1.250.000đ và ngày 14/10/2026. Đặc biệt, hệ thống đưa vào trạng thái Xem trước (Preview) để người dùng kiểm tra và điều chỉnh danh mục trước khi chính thức ghi nhận vào sổ cái."*

### Bước 4: Xuất Báo cáo Tài chính PDF & Swagger UI
- **Thao tác:** Vào mục Báo cáo, nhấn nút **"Xuất PDF"**. Mở file PDF khổ A4 vừa tải về. Sau đó mở tab `/api/docs/`.
- **Lời thoại:** *"Báo cáo PDF được biên soạn tự động với đầy đủ các chỉ số KPI tài chính (Thu nhập, Chi tiêu, Dòng tiền ròng, Tỷ lệ tiết kiệm) và bảng sao kê chi tiết. Đồng thời, toàn bộ hệ sinh thái API của hệ thống đã được tài liệu hóa chuẩn OpenAPI 3.0 thông qua Swagger UI tại `/api/docs/`."*

---

## PHẦN 3: BỘ CÂU HỎI PHẢN BIỆN HỘI ĐỒNG & CÂU TRẢ LỜI MẪU XUẤT SẮC

### Câu 1: Tại sao em lựa chọn mô hình Winsorized EWMA mà không dùng các mô hình Deep Learning (LSTM, GRU, Transformer) hay ARIMA/Prophet?
**Câu trả lời xuất sắc:**
> *"Thưa thầy cô, em đã thực hiện nghiên cứu so sánh đối chuẩn (benchmark) độc lập giữa các mô hình trong tệp `backend/evaluation_results/forecast_model_comparison_benchmark.md`. Em lựa chọn Winsorized EWMA vì 3 lý do khoa học và kỹ thuật cốt lõi:*
> 1. **Đặc thù dữ liệu cá nhân (Sparse & Cold Start):** Người dùng ứng dụng chi tiêu cá nhân thường chỉ có từ 14 đến 60 ngày dữ liệu, trong đó có nhiều ngày chi tiêu bằng 0. Các mô hình học sâu như LSTM/Transformer đòi hỏi hàng nghìn mẫu liên tục để huấn luyện và rất dễ bị quá khớp (overfitting). Trong khi đó, ARIMA thường xuyên bị lỗi khi chuỗi dữ liệu thưa và không thỏa mãn tính dừng (non-stationary).
> 2. **Độ trễ và Chi phí hạ tầng (Ultra-low Latency):** Winsorized EWMA có độ phức tạp thời gian $O(N)$, độ trễ suy luận chỉ **0.13 ms** (nhanh gấp hàng nghìn lần so với Prophet hay PyTorch ~500ms - 2000ms), không cần máy chủ GPU đắt tiền và có thể tính toán real-time ngay trên thiết bị.
> 3. **Khả năng giải thích tài chính (Explainability / XAI):** Khác với hộp đen (black-box) của Deep Learning, Winsorized EWMA cho phép giải trình toán học tường minh từng tham số ($D_{variable}$, $\alpha$, ngưỡng IQR) để đưa ra khuyến nghị tài chính hành động được (ví dụ: *'Cần cắt giảm 25.000đ/ngày để tránh thâm hụt'*)."*

---

### Câu 2: Khi hai người dùng hoặc hai luồng đồng thời chuyển tiền qua lại giữa Ví 1 và Ví 2 (Ví 1 -> Ví 2 và Ví 2 -> Ví 1), làm sao hệ thống chống được Deadlock và Race Condition?
**Câu trả lời xuất sắc:**
> *"Thưa thầy cô, lỗi Deadlock kinh điển (AB-BA Deadlock) xảy ra khi Thread 1 giữ khóa Ví 1 và chờ khóa Ví 2, trong khi Thread 2 giữ khóa Ví 2 và chờ khóa Ví 1.*
> *Trong hàm `TransferTransaction.execute_transfer` (dòng 1716 `models.py`), em đã áp dụng nguyên lý **Đánh số thứ tự toàn phần (Total Resource Ordering)**:*
> ```python
> wallet_ids = sorted([from_wallet_id, to_wallet_id]) # Luôn sắp xếp ID tăng dần
> locked_wallets = Wallet.objects.select_for_update().filter(id__in=wallet_ids).order_by('id')
> ```
> *Cả hai luồng dù chuyển xuôi hay chuyển ngược đều bắt buộc phải xin khóa ví có ID nhỏ hơn trước, rồi mới được xin khóa ví có ID lớn hơn. Nhờ đó, điều kiện 'Giữ và Chờ tuần hoàn' (Circular Wait) bị triệt tiêu 100%.*
> *Em đã viết bài kiểm thử đồng thời đa luồng trong `test_concurrency_postgres.py` (`test_b3_concurrent_inter_wallet_transfers_no_deadlock_and_balance_conserved`), chạy 20 vòng lặp với 8 worker thread đối ứng và khẳng định không xảy ra bất kỳ lỗi Deadlock hay sai lệch số dư nào."*

---

### Câu 3: Khi người dùng chụp hóa đơn biên lai ngân hàng bị lóa đèn flash, mờ hoặc độ tương phản thấp, pipeline của em xử lý như thế nào để nhận dạng đúng?
**Câu trả lời xuất sắc:**
> *"Thưa thầy cô, trong module `importer.py`, em đã xây dựng quy trình Computer Vision đa tầng với thư viện OpenCV trước khi đưa vào OCR:*
> 1. **Cân bằng tương phản thích nghi cục bộ (CLAHE):** Thay vì cân bằng toàn bộ ảnh làm cháy sáng các vùng trắng, CLAHE chia ảnh thành các ô lưới $8 \times 8$ và cân bằng lược đồ tương phản trong từng ô với giới hạn `clipLimit=3.0`, giúp làm nổi bật nét mực bị mờ mà không gây lóa.
> 2. **Lọc song phương (Bilateral Filter):** Khác với làm mờ Gaussian thông thường làm mờ cả cạnh chữ số, bộ lọc song phương khử nhiễu các hạt sạn trên giấy nhưng bảo toàn độ sắc nét của các đường biên cạnh số (edge-preserving smoothing).
> 3. **Phân ngưỡng thích nghi Gaussian (Adaptive Thresholding):** Tự động tính toán ngưỡng nhị phân đen/trắng theo từng vùng cục bộ, biến ảnh bị tối góc hoặc lóa sáng thành văn bản nhị phân rõ nét.*
> *Kết quả benchmark thực nghiệm trên tập `sample_invoices/benchmark/` ghi nhận tỷ lệ bóc tách số tiền đạt **100.0%** trên cả nhóm ảnh tương phản thấp (`bm_*_low_contrast.png`). Đồng thời, hệ thống có bước **Human-in-the-loop** hiển thị màn hình Review để người dùng xác nhận lại trước khi lưu."*

---

### Câu 4: Làm thế nào để tự động hóa các tác vụ tính toán định kỳ (như chốt sao kê thẻ tín dụng hay sinh giao dịch lặp lại) trong môi trường phân tán?
**Câu trả lời xuất sắc:**
> *"Thưa thầy cô, hệ thống hỗ trợ kiến trúc phân tán chuẩn Enterprise:*
> 1. **Celery Worker & Redis Broker:** Hệ thống đã được cấu hình trong `hubSettings/celery.py` và `hubModels/tasks.py`. Các tác vụ nặng như `process_recurring_transactions_task` được đưa vào hàng đợi Redis để các worker xử lý bất đồng bộ, không làm nghẽn tiến trình web chính.
> 2. **Kiểm toán & Giám sát vận hành (Audit Trail):** Mọi lần thực thi đều được ghi vết tự động vào bảng cơ sở dữ liệu `ScheduledJobLog` lưu trữ: Thời gian bắt đầu, thời gian kết thúc, thời lượng tính bằng mili-giây, số lượng bản ghi đã xử lý và chi tiết lỗi (nếu có). Người quản trị có thể theo dõi qua API `/api/scheduled-jobs/`."*
