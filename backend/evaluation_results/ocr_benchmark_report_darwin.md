# BÁO CÁO KẾT QUẢ ĐỐI CHUẨN TRÍCH XUẤT HÓA ĐƠN & BIÊN LAI (OCR BENCHMARK REPORT)

## 1. Tổng Quan Kết Quả Toàn Hệ Thống
- **Tập kiểm thử:** 24 biên lai sinh bằng mã từ các mẫu tổ chức đã biết.
- **Môi trường:** Darwin (x86_64), Python 3.12.10, Tesseract 5.5.1.
- **Chế độ:** Đọc PDF và OCR cục bộ, mẫu tổ chức được chọn từ tên tệp.
- **Độ chính xác bóc tách Số tiền (Value Accuracy):** **100.0%**
- **Độ chính xác bóc tách Ngày tháng (Date Accuracy):** **100.0%**
- **Độ chính xác trích xuất hoàn hảo (Exact Match - cả tiền & ngày):** **100.0%**
- **Độ trễ xử lý trung bình:** **465.1 ms / hóa đơn**

## 2. Bảng Phân Tích Độ Chính Xác Theo Ngân Hàng

| Ngân Hàng / Ví Điện Tử | Số Mẫu | Đúng Số Tiền (%) | Đúng Ngày (%) | Đúng Từ Khóa (%) | Khớp Tuyệt Đối (%) | Độ Trễ (ms) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **BIDV** | 4 | 100.0% | 100.0% | 100.0% | **100.0%** | 435.0 ms |
| **MB Bank** | 4 | 100.0% | 100.0% | 25.0% | **100.0%** | 449.5 ms |
| **MoMo** | 4 | 100.0% | 100.0% | 25.0% | **100.0%** | 432.1 ms |
| **Techcombank** | 4 | 100.0% | 100.0% | 100.0% | **100.0%** | 497.1 ms |
| **VietQR** | 4 | 100.0% | 100.0% | 100.0% | **100.0%** | 460.0 ms |
| **Vietcombank** | 4 | 100.0% | 100.0% | 100.0% | **100.0%** | 517.1 ms |

## 3. Bảng Phân Tích Độ Bền Theo Điều Kiện Ảnh & Tệp

| Điều Kiện Tệp Hóa Đơn | Số Mẫu | Đúng Số Tiền (%) | Đúng Ngày (%) | Khớp Hoàn Toàn (%) | Độ Trễ Trung Bình |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Ảnh mờ / Độ tương phản thấp (Low contrast)** | 6 | 100.0% | 100.0% | **100.0%** | 654.3 ms |
| **Ảnh kích thước nhỏ / Thu nhỏ (Small scale)** | 6 | 100.0% | 100.0% | **100.0%** | 545.7 ms |
| **Ảnh chụp chuẩn nét (Standard)** | 6 | 100.0% | 100.0% | **100.0%** | 655.5 ms |
| **PDF Số điện tử (Vector text)** | 6 | 100.0% | 100.0% | **100.0%** | 5.0 ms |

## 4. Phạm vi phép đo
Phép đo gọi bộ trích xuất trực tiếp. Độ trễ chỉ bao gồm xử lý tệp cục bộ.
Tập mẫu sinh chưa đủ để đánh giá độ chính xác trên biên lai thu thập độc lập.
Cần đối chứng riêng để ước lượng mức đóng góp của từng bước tiền xử lý ảnh.
