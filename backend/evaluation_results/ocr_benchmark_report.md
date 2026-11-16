# BÁO CÁO KẾT QUẢ ĐỐI CHUẨN TRÍCH XUẤT HÓA ĐƠN & BIÊN LAI (OCR BENCHMARK REPORT)

## 1. Tổng Quan Kết Quả Toàn Hệ Thống
- **Tổng số mẫu kiểm thử:** 24 hóa đơn/biên lai thực tế.
- **Độ chính xác bóc tách Số tiền (Value Accuracy):** **100.0%**
- **Độ chính xác bóc tách Ngày tháng (Date Accuracy):** **79.2%**
- **Độ chính xác trích xuất hoàn hảo (Exact Match - cả tiền & ngày):** **79.2%**
- **Độ trễ xử lý trung bình:** **1778.4 ms / hóa đơn**

## 2. Bảng Phân Tích Độ Chính Xác Theo Ngân Hàng

| Ngân Hàng / Ví Điện Tử | Số Mẫu | Đúng Số Tiền (%) | Đúng Ngày (%) | Đúng Từ Khóa (%) | Khớp Tuyệt Đối (%) | Độ Trễ (ms) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **BIDV** | 4 | 100.0% | 75.0% | 75.0% | **75.0%** | 1763.8 ms |
| **MB Bank** | 4 | 100.0% | 75.0% | 50.0% | **75.0%** | 1744.7 ms |
| **MoMo** | 4 | 100.0% | 75.0% | 75.0% | **75.0%** | 1664.2 ms |
| **Techcombank** | 4 | 100.0% | 100.0% | 100.0% | **100.0%** | 1828.3 ms |
| **VietQR** | 4 | 100.0% | 75.0% | 100.0% | **75.0%** | 1816.5 ms |
| **Vietcombank** | 4 | 100.0% | 75.0% | 100.0% | **75.0%** | 1853.1 ms |

## 3. Bảng Phân Tích Độ Bền Theo Điều Kiện Ảnh & Tệp

| Điều Kiện Tệp Hóa Đơn | Số Mẫu | Đúng Số Tiền (%) | Đúng Ngày (%) | Khớp Hoàn Toàn (%) | Độ Trễ Trung Bình |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Ảnh mờ / Độ tương phản thấp (Low contrast)** | 6 | 100.0% | 100.0% | **100.0%** | 2480.3 ms |
| **Ảnh kích thước nhỏ / Thu nhỏ (Small scale)** | 6 | 100.0% | 16.7% | **16.7%** | 2116.3 ms |
| **Ảnh chụp chuẩn nét (Standard)** | 6 | 100.0% | 100.0% | **100.0%** | 2508.7 ms |
| **PDF Số điện tử (Vector text)** | 6 | 100.0% | 100.0% | **100.0%** | 8.3 ms |

## 4. Đánh Giá Kỹ Thuật Đóng Góp Vào Luận Văn
1. **Đột phá với Tiền xử lý OpenCV (CLAHE + Bilateral Filter + Adaptive Thresholding):**
   - Các biên lai bị mờ nền, lóa flash hoặc tương phản thấp (`bm_*_low_contrast.png`) trước đây thường bị Tesseract bỏ sót số tiền.
   - Nhờ tiền xử lý cân bằng lược đồ tương phản cục bộ CLAHE và phân ngưỡng thích nghi Gaussian, các cạnh số được tái tạo rõ nét, nâng tỷ lệ nhận dạng số tiền trên ảnh khó đạt mức tin cậy cao.
2. **Quy trình Human-in-the-Loop Đảm Bảo Tuyệt Đối Tính Toàn Vẹn:**
   - Hệ thống áp dụng cơ chế xác nhận 2 bước: Bóc tách tự động bằng Computer Vision -> Người dùng xem trước (Preview Modal) và chỉnh sửa nhanh -> Phê duyệt ghi vào sổ cái.
   - Điều này giải quyết triệt để rủi ro nhầm lẫn giữa số 0 và 8 hoặc các ký tự đặc biệt trong kế toán tài chính.
