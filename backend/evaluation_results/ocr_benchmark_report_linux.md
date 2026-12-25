# BÁO CÁO KẾT QUẢ ĐỐI CHUẨN TRÍCH XUẤT HÓA ĐƠN & BIÊN LAI (OCR BENCHMARK REPORT)

## 1. Tổng Quan Kết Quả Toàn Hệ Thống
- **Tập kiểm thử:** 24 biên lai sinh bằng mã từ các mẫu tổ chức đã biết.
- **Môi trường:** Linux (x86_64), Python 3.12.16, Tesseract 5.5.0.
- **Chế độ:** Đọc PDF và OCR cục bộ, mẫu tổ chức được chọn từ tên tệp.
- **Độ chính xác bóc tách Số tiền (Value Accuracy):** **100.0%**
- **Độ chính xác bóc tách Ngày tháng (Date Accuracy):** **100.0%**
- **Độ chính xác trích xuất hoàn hảo (Exact Match - cả tiền & ngày):** **100.0%**
- **Độ trễ xử lý trung bình:** **417.2 ms / hóa đơn**

## 2. Bảng Phân Tích Độ Chính Xác Theo Ngân Hàng

| Ngân Hàng / Ví Điện Tử | Số Mẫu | Đúng Số Tiền (%) | Đúng Ngày (%) | Đúng Từ Khóa (%) | Khớp Tuyệt Đối (%) | Độ Trễ (ms) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **BIDV** | 4 | 100.0% | 100.0% | 100.0% | **100.0%** | 407.0 ms |
| **MB Bank** | 4 | 100.0% | 100.0% | 25.0% | **100.0%** | 393.6 ms |
| **MoMo** | 4 | 100.0% | 100.0% | 25.0% | **100.0%** | 406.6 ms |
| **Techcombank** | 4 | 100.0% | 100.0% | 100.0% | **100.0%** | 424.2 ms |
| **VietQR** | 4 | 100.0% | 100.0% | 100.0% | **100.0%** | 439.9 ms |
| **Vietcombank** | 4 | 100.0% | 100.0% | 100.0% | **100.0%** | 432.3 ms |

## 3. Bảng Phân Tích Độ Bền Theo Điều Kiện Ảnh & Tệp

| Điều Kiện Tệp Hóa Đơn | Số Mẫu | Đúng Số Tiền (%) | Đúng Ngày (%) | Khớp Hoàn Toàn (%) | Độ Trễ Trung Bình |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Ảnh mờ / Độ tương phản thấp (Low contrast)** | 6 | 100.0% | 100.0% | **100.0%** | 598.9 ms |
| **Ảnh kích thước nhỏ / Thu nhỏ (Small scale)** | 6 | 100.0% | 100.0% | **100.0%** | 465.4 ms |
| **Ảnh chụp chuẩn nét (Standard)** | 6 | 100.0% | 100.0% | **100.0%** | 599.2 ms |
| **PDF Số điện tử (Vector text)** | 6 | 100.0% | 100.0% | **100.0%** | 5.5 ms |

## 4. Phạm vi phép đo
Phép đo gọi bộ trích xuất trực tiếp. Độ trễ chỉ bao gồm xử lý tệp cục bộ.
Tập mẫu sinh chưa đủ để đánh giá độ chính xác trên biên lai thu thập độc lập.
Cần đối chứng riêng để ước lượng mức đóng góp của từng bước tiền xử lý ảnh.
