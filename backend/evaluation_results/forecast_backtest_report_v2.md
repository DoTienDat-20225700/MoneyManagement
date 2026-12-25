# BÁO CÁO ĐÁNH GIÁ THỰC NGHIỆM THUẬT TOÁN DỰ BÁO DÒNG TIỀN F03 (V2)

## 1. Cấu Hình Thực Nghiệm & Thiết Kế Đánh Giá

- **Số seed mô phỏng cấu hình:** 30 hạt giống độc lập; split test. Số seed thực tế theo từng kịch bản được ghi ở mục 3.
- **Độ dài chuỗi mô phỏng:** 365 ngày.
- **Cửa sổ lịch sử quan sát:** 60 ngày gần nhất.
- **Đường chân trời dự báo (Horizon):** 30 ngày.
- **Bước nhảy Rolling-Origin:** 7 ngày, 40 cửa sổ chồng lấn mỗi chuỗi mô phỏng; horizon 30 ngày. Số cửa sổ của dữ liệu thực phụ thuộc độ dài chuỗi nhập.
- **Bootstrap 95% CI:** 2.000 lần lấy mẫu, random seed = 12345; mỗi seed là một đơn vị lấy mẫu độc lập. Chỉ số được tổng hợp qua các cửa sổ trong mỗi seed trước khi lấy sai khác theo cặp; không lấy mẫu riêng từng cửa sổ hoặc từng ngày.
  Các cửa sổ chồng lấn có phụ thuộc thời gian. CI phản ánh biến thiên giữa các chuỗi seed trong thiết kế này, không coi các cửa sổ là quan sát độc lập và không đại diện trực tiếp cho quần thể người dùng thực. Với dưới 2 seed, CI suy biến không đủ để kết luận ý nghĩa thống kê.
- **Tách dữ liệu:** seed phát triển 1000–1009; seed kiểm tra 0–29 (lần chạy này: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29]). Chốt cấu hình trên development trước khi chạy test; không chọn lại cấu hình từ kết quả test. Alpha mỗi origin chỉ chọn từ lịch sử đến origin.
- **Chính sách thích nghi:** lưới ['0.02', '0.05', '0.1', '0.2', '0.3', '0.4', '0.5', '0.6'] + mean; tối thiểu 30 ngày; warm-up 21 ngày; MAE một bước trên mục tiêu thô; winsorize riêng từng fold. Warm-up được chọn bằng seed phát triển qua kiểm tra chuỗi tĩnh, không tối ưu theo seed kiểm tra. Lưới và ngưỡng tối thiểu được ấn định trước theo thiết kế.
- **Sáu nhánh thực nghiệm bóc tách (Ablation Arms):**
  - **Nhánh A (Baseline):** Ước lượng Trung bình trượt 60 ngày phẳng, không xử lý outlier (`estimator='mean', winsorize=False`).
  - **Nhánh B:** Ước lượng Trung bình trượt có xử lý Winsorization (`estimator='mean', winsorize=True`).
  - **Nhánh C:** Ước lượng EWMA không xử lý outlier (`estimator='ewma', winsorize=False, alpha=0.2`).
  - **Nhánh D (Cố định):** Ước lượng Winsorized EWMA (`estimator='ewma', winsorize=True, alpha=0.2`).
  - **Nhánh E:** Mean/EWMA thích nghi + Winsorization; giữ mặc định ứng dụng là D.
  - **Nhánh F (Baseline mùa vụ):** Trung bình riêng cho từng thứ trong tuần trên chuỗi đã winsorize; chỉ dùng để đối sánh, không có trong ứng dụng.

## 2. Định Nghĩa Các Chỉ Số Sai Số

- **Quy ước origin:** Số dư tại origin là số dư cuối ngày; chỉ áp dụng sự kiện trong (origin, origin + horizon]. Step 0 bằng số dư quan sát và không được tính vào MAE_daily/RMSE_daily.
- **MAE_daily (Mean Absolute Error theo ngày):** Trung bình sai số tuyệt đối giữa số dư dự báo và số dư thực tế trên 30 ngày tương lai (h=1..30):
  $$\text{MAE}_{\text{daily}} = \frac{1}{30} \sum_{h=1}^{30} |\hat{W}_h - W_h|$$
- **RMSE_daily (Root Mean Squared Error theo ngày):** Căn bậc hai trung bình bình phương sai số, phản ánh mức độ nhạy cảm với các sai lệch lớn:
  $$\text{RMSE}_{\text{daily}} = \sqrt{\frac{1}{30} \sum_{h=1}^{30} (\hat{W}_h - W_h)^2}$$
- **MAE_end (Sai số tuyệt đối cuối kỳ):** Sai số tuyệt đối tại ngày cuối cùng của đường chân trời (bước $h=30$):
  $$\text{MAE}_{\text{end}} = |\hat{W}_{30} - W_{30}|$$
- **Bias_end (Độ chệch cuối kỳ có dấu):** Sai số có dấu $\hat{W}_{30} - W_{30}$. Giá trị dương biểu thị dự báo lạc quan (đánh giá số dư cao hơn thực tế); giá trị âm biểu thị dự báo bi quan/thận trọng.

## 3. Kết Quả Tổng Hợp (Trung Bình ± Độ Lệch Chuẩn Qua Các Seed)

Số seed theo từng kịch bản: 1. Chi tiêu ổn định có nhiễu (Stable): 30 seed; 2. Chi tiêu có xu hướng tăng (Upward Trend): 30 seed; 3. Chi tiêu thất thường có outlier (Volatile/Outlier): 30 seed; 4. Chi nhiều cuối tuần: 30 seed; 5. Thay đổi thói quen giữa chừng: 30 seed; 6. Chi tiêu thưa: 30 seed.

| Kịch bản | Nhánh | MAE_daily (đ) | RMSE_daily (đ) | MAE_end (đ) | Bias_end (đ) |
| :--- | :--- | :---: | :---: | :---: | :---: |
| 1. Chi tiêu ổn định có nhiễu (Stable) | A: Mean (Raw) - Baseline | 83,457.07 ± 10,506.94 | 109,466.31 ± 14,440.65 | 130,745.72 ± 21,916.33 | -1,091.93 ± 23,175.43 |
| 1. Chi tiêu ổn định có nhiễu (Stable) | B: Mean (Winsorized) | 83,476.13 ± 10,504.97 | 109,487.87 ± 14,439.62 | 130,762.90 ± 21,931.27 | -836.92 ± 23,081.16 |
| 1. Chi tiêu ổn định có nhiễu (Stable) | C: EWMA (Raw) | 127,491.54 ± 14,509.01 | 175,165.75 ± 20,088.74 | 226,139.71 ± 26,989.90 | -5,007.57 ± 23,034.43 |
| 1. Chi tiêu ổn định có nhiễu (Stable) | D: EWMA (Winsorized) - Fixed | 127,485.14 ± 14,488.29 | 175,141.29 ± 20,072.86 | 226,113.27 ± 26,961.05 | -4,852.27 ± 23,051.20 |
| 1. Chi tiêu ổn định có nhiễu (Stable) | E: Adaptive Mean/EWMA (Winsorized) | 97,074.00 ± 15,750.09 | 133,485.27 ± 27,980.93 | 159,857.21 ± 30,485.65 | -1,379.12 ± 24,930.36 |
| 1. Chi tiêu ổn định có nhiễu (Stable) | F: Weekday Mean (Winsorized) - Baseline | 84,241.26 ± 10,735.91 | 110,283.05 ± 14,555.92 | 132,077.79 ± 22,150.50 | 785.65 ± 21,094.21 |
| 2. Chi tiêu có xu hướng tăng (Upward Trend) | A: Mean (Raw) - Baseline | 273,113.80 ± 8,503.20 | 334,357.48 ± 11,347.17 | 590,907.27 ± 18,540.35 | 590,907.27 ± 18,540.35 |
| 2. Chi tiêu có xu hướng tăng (Upward Trend) | B: Mean (Winsorized) | 273,220.66 ± 8,483.13 | 334,479.62 ± 11,323.32 | 591,115.91 ± 18,511.07 | 591,115.91 ± 18,511.07 |
| 2. Chi tiêu có xu hướng tăng (Upward Trend) | C: EWMA (Raw) | 132,788.45 ± 10,621.01 | 187,037.19 ± 14,763.33 | 281,460.16 ± 21,465.30 | 252,432.20 ± 18,427.54 |
| 2. Chi tiêu có xu hướng tăng (Upward Trend) | D: EWMA (Winsorized) - Fixed | 132,832.96 ± 10,623.78 | 187,177.22 ± 14,719.03 | 281,671.23 ± 21,644.01 | 253,104.36 ± 18,377.11 |
| 2. Chi tiêu có xu hướng tăng (Upward Trend) | E: Adaptive Mean/EWMA (Winsorized) | 160,469.59 ± 15,208.98 | 219,209.41 ± 18,326.42 | 347,279.54 ± 32,392.88 | 323,552.50 ± 28,403.07 |
| 2. Chi tiêu có xu hướng tăng (Upward Trend) | F: Weekday Mean (Winsorized) - Baseline | 274,360.17 ± 7,736.67 | 335,604.35 ± 10,686.63 | 592,850.13 ± 16,907.52 | 592,850.13 ± 16,907.52 |
| 3. Chi tiêu thất thường có outlier (Volatile/Outlier) | A: Mean (Raw) - Baseline | 1,797,841.40 ± 29,896.87 | 2,418,486.49 ± 39,436.04 | 3,364,993.85 ± 66,299.45 | -482,795.58 ± 32,413.46 |
| 3. Chi tiêu thất thường có outlier (Volatile/Outlier) | B: Mean (Winsorized) | 1,203,947.97 ± 29,535.23 | 2,118,427.07 ± 37,720.94 | 2,335,423.13 ± 65,698.20 | 794,568.82 ± 33,590.63 |
| 3. Chi tiêu thất thường có outlier (Volatile/Outlier) | C: EWMA (Raw) | 2,210,374.51 ± 28,267.84 | 4,995,823.35 ± 41,669.29 | 4,330,019.71 ± 59,545.18 | -904,611.13 ± 32,253.16 |
| 3. Chi tiêu thất thường có outlier (Volatile/Outlier) | D: EWMA (Winsorized) - Fixed | 1,430,016.52 ± 27,454.48 | 2,782,629.77 ± 39,912.79 | 2,818,258.71 ± 57,188.89 | 622,131.85 ± 32,531.40 |
| 3. Chi tiêu thất thường có outlier (Volatile/Outlier) | E: Adaptive Mean/EWMA (Winsorized) | 1,122,452.90 ± 74,125.47 | 2,200,109.46 ± 218,336.52 | 2,230,364.89 ± 154,855.54 | 1,166,163.69 ± 135,104.10 |
| 3. Chi tiêu thất thường có outlier (Volatile/Outlier) | F: Weekday Mean (Winsorized) - Baseline | 1,138,210.74 ± 29,798.36 | 2,106,920.11 ± 37,738.66 | 2,256,977.42 ± 66,383.07 | 891,711.99 ± 30,818.98 |
| 4. Chi nhiều cuối tuần | A: Mean (Raw) - Baseline | 156,451.09 ± 7,570.58 | 192,689.31 ± 8,626.15 | 217,158.89 ± 20,550.50 | -201,091.93 ± 23,175.43 |
| 4. Chi nhiều cuối tuần | B: Mean (Winsorized) | 156,451.09 ± 7,570.58 | 192,689.31 ± 8,626.15 | 217,158.89 ± 20,550.50 | -201,091.93 ± 23,175.43 |
| 4. Chi nhiều cuối tuần | C: EWMA (Raw) | 338,363.50 ± 11,521.59 | 406,946.06 ± 13,884.52 | 595,642.03 ± 21,490.04 | -591,565.43 ± 23,034.43 |
| 4. Chi nhiều cuối tuần | D: EWMA (Winsorized) - Fixed | 338,363.50 ± 11,521.59 | 406,946.06 ± 13,884.52 | 595,642.03 ± 21,490.04 | -591,565.43 ± 23,034.43 |
| 4. Chi nhiều cuối tuần | E: Adaptive Mean/EWMA (Winsorized) | 161,977.95 ± 13,566.31 | 212,614.59 ± 28,362.89 | 227,008.36 ± 28,384.28 | -182,287.23 ± 32,807.70 |
| 4. Chi nhiều cuối tuần | F: Weekday Mean (Winsorized) - Baseline | 84,216.21 ± 10,746.09 | 110,255.18 ± 14,566.76 | 132,031.08 ± 22,160.96 | 518.11 ± 21,157.85 |
| 5. Thay đổi thói quen giữa chừng | A: Mean (Raw) - Baseline | 615,068.45 ± 12,951.81 | 1,393,959.58 ± 21,139.81 | 1,291,325.06 ± 29,388.23 | 1,198,908.07 ± 23,175.43 |
| 5. Thay đổi thói quen giữa chừng | B: Mean (Winsorized) | 615,561.58 ± 13,004.16 | 1,395,543.72 ± 21,249.66 | 1,292,289.60 ± 29,492.81 | 1,199,983.09 ± 23,150.90 |
| 5. Thay đổi thói quen giữa chừng | C: EWMA (Raw) | 311,835.70 ± 15,507.78 | 848,004.03 ± 29,217.73 | 706,026.84 ± 28,119.14 | 510,236.34 ± 23,034.43 |
| 5. Thay đổi thói quen giữa chừng | D: EWMA (Winsorized) - Fixed | 315,813.52 ± 15,531.99 | 855,981.13 ± 29,618.51 | 713,726.31 ± 28,322.07 | 518,050.54 ± 22,615.52 |
| 5. Thay đổi thói quen giữa chừng | E: Adaptive Mean/EWMA (Winsorized) | 273,681.51 ± 17,473.93 | 815,974.37 ± 28,643.07 | 629,713.86 ± 31,818.30 | 445,924.71 ± 33,160.48 |
| 5. Thay đổi thói quen giữa chừng | F: Weekday Mean (Winsorized) - Baseline | 618,297.23 ± 13,419.11 | 1,400,305.65 ± 21,608.60 | 1,299,055.85 ± 30,802.53 | 1,207,766.62 ± 21,160.09 |
| 6. Chi tiêu thưa | A: Mean (Raw) - Baseline | 599,613.48 ± 85,114.28 | 784,694.59 ± 121,706.62 | 946,432.44 ± 188,371.69 | -214,903.09 ± 132,225.05 |
| 6. Chi tiêu thưa | B: Mean (Winsorized) | 601,308.04 ± 85,154.67 | 787,328.46 ± 122,139.71 | 950,172.50 ± 188,822.35 | -208,066.23 ± 132,092.36 |
| 6. Chi tiêu thưa | C: EWMA (Raw) | 882,922.40 ± 101,235.93 | 1,229,296.42 ± 144,844.95 | 1,582,971.36 ± 189,546.34 | -96,814.11 ± 139,542.83 |
| 6. Chi tiêu thưa | D: EWMA (Winsorized) - Fixed | 882,351.43 ± 101,019.88 | 1,228,360.61 ± 144,104.40 | 1,582,090.40 ± 188,774.47 | -90,635.48 ± 138,661.91 |
| 6. Chi tiêu thưa | E: Adaptive Mean/EWMA (Winsorized) | 977,309.95 ± 212,734.53 | 1,464,741.26 ± 323,254.38 | 1,768,289.85 ± 419,618.31 | -263,377.90 ± 301,169.47 |
| 6. Chi tiêu thưa | F: Weekday Mean (Winsorized) - Baseline | 602,937.81 ± 89,650.17 | 790,602.48 ± 128,040.15 | 957,392.53 ± 200,247.95 | -183,173.48 ± 130,941.43 |

## 4. Bảng So Sánh Theo Cặp (Paired Comparison) & Kiểm Định Bootstrap 95% CI

Hiệu số được tính bằng **Nhánh X - Nhánh Y**. Với MAE và RMSE, hiệu số âm mang ý nghĩa nhánh đề xuất có sai số nhỏ hơn (tốt hơn). Win Rate là tỷ lệ % số seed mà nhánh đề xuất đạt sai số nhỏ hơn.

| Kịch bản | Cặp so sánh | Chỉ số | Hiệu trung bình (đ) | Khoảng tin cậy 95% Bootstrap (đ) | Win Rate (%) |
| :--- | :--- | :---: | :---: | :---: | :---: |
| 1. Chi tiêu ổn định có nhiễu (Stable) | D vs A (Proposed vs Baseline) | MAE_daily | 44,028.07 | [38,614.18, 49,390.27] | 0.0% |
| 1. Chi tiêu ổn định có nhiễu (Stable) | D vs A (Proposed vs Baseline) | MAE_end | 95,367.54 | [84,068.55, 106,948.64] | 0.0% |
| 1. Chi tiêu ổn định có nhiễu (Stable) | D vs A (Proposed vs Baseline) | RMSE_daily | 65,674.97 | [57,971.01, 73,044.63] | 0.0% |
| 1. Chi tiêu ổn định có nhiễu (Stable) | D vs A (Proposed vs Baseline) | Bias_end | -3,760.33 | [-11,725.83, 3,173.85] | 43.3% |
| 1. Chi tiêu ổn định có nhiễu (Stable) | D vs B (Effect of EWMA with Winsorize) | MAE_daily | 44,009.01 | [38,602.09, 49,407.14] | 0.0% |
| 1. Chi tiêu ổn định có nhiễu (Stable) | D vs B (Effect of EWMA with Winsorize) | MAE_end | 95,350.37 | [84,007.97, 106,989.65] | 0.0% |
| 1. Chi tiêu ổn định có nhiễu (Stable) | D vs B (Effect of EWMA with Winsorize) | RMSE_daily | 65,653.42 | [57,945.61, 73,007.90] | 0.0% |
| 1. Chi tiêu ổn định có nhiễu (Stable) | D vs B (Effect of EWMA with Winsorize) | Bias_end | -4,015.35 | [-11,966.95, 2,955.66] | 43.3% |
| 1. Chi tiêu ổn định có nhiễu (Stable) | D vs C (Effect of Winsorize with EWMA) | MAE_daily | -6.41 | [-51.32, 41.73] | 23.3% |
| 1. Chi tiêu ổn định có nhiễu (Stable) | D vs C (Effect of Winsorize with EWMA) | MAE_end | -26.44 | [-120.21, 73.51] | 23.3% |
| 1. Chi tiêu ổn định có nhiễu (Stable) | D vs C (Effect of Winsorize with EWMA) | RMSE_daily | -24.46 | [-87.39, 37.36] | 23.3% |
| 1. Chi tiêu ổn định có nhiễu (Stable) | D vs C (Effect of Winsorize with EWMA) | Bias_end | 155.30 | [72.13, 255.65] | 33.3% |
| 1. Chi tiêu ổn định có nhiễu (Stable) | E vs A (Adaptive vs Mean) | MAE_daily | 13,616.93 | [9,294.35, 18,510.03] | 6.7% |
| 1. Chi tiêu ổn định có nhiễu (Stable) | E vs A (Adaptive vs Mean) | MAE_end | 29,111.48 | [19,663.83, 39,631.52] | 13.3% |
| 1. Chi tiêu ổn định có nhiễu (Stable) | E vs A (Adaptive vs Mean) | RMSE_daily | 24,018.95 | [15,830.97, 33,326.86] | 6.7% |
| 1. Chi tiêu ổn định có nhiễu (Stable) | E vs A (Adaptive vs Mean) | Bias_end | -287.19 | [-7,603.86, 6,497.93] | 33.3% |
| 1. Chi tiêu ổn định có nhiễu (Stable) | E vs D (Adaptive vs Fixed EWMA) | MAE_daily | -30,411.14 | [-35,248.43, -24,984.57] | 100.0% |
| 1. Chi tiêu ổn định có nhiễu (Stable) | E vs D (Adaptive vs Fixed EWMA) | MAE_end | -66,256.06 | [-75,356.44, -55,560.84] | 100.0% |
| 1. Chi tiêu ổn định có nhiễu (Stable) | E vs D (Adaptive vs Fixed EWMA) | RMSE_daily | -41,656.02 | [-49,476.48, -33,158.52] | 90.0% |
| 1. Chi tiêu ổn định có nhiễu (Stable) | E vs D (Adaptive vs Fixed EWMA) | Bias_end | 3,473.14 | [-3,463.07, 10,977.59] | 36.7% |
| 1. Chi tiêu ổn định có nhiễu (Stable) | F vs A (Weekday Mean vs Mean) | MAE_daily | 784.20 | [240.23, 1,268.86] | 16.7% |
| 1. Chi tiêu ổn định có nhiễu (Stable) | F vs A (Weekday Mean vs Mean) | MAE_end | 1,332.06 | [229.60, 2,334.19] | 36.7% |
| 1. Chi tiêu ổn định có nhiễu (Stable) | F vs A (Weekday Mean vs Mean) | RMSE_daily | 816.73 | [167.42, 1,410.11] | 26.7% |
| 1. Chi tiêu ổn định có nhiễu (Stable) | F vs A (Weekday Mean vs Mean) | Bias_end | 1,877.59 | [-444.35, 4,166.62] | 56.7% |
| 1. Chi tiêu ổn định có nhiễu (Stable) | D vs F (Proposed vs Weekday Mean) | MAE_daily | 43,243.88 | [37,567.18, 48,828.29] | 0.0% |
| 1. Chi tiêu ổn định có nhiễu (Stable) | D vs F (Proposed vs Weekday Mean) | MAE_end | 94,035.48 | [82,393.19, 105,506.90] | 0.0% |
| 1. Chi tiêu ổn định có nhiễu (Stable) | D vs F (Proposed vs Weekday Mean) | RMSE_daily | 64,858.24 | [56,893.82, 72,465.52] | 0.0% |
| 1. Chi tiêu ổn định có nhiễu (Stable) | D vs F (Proposed vs Weekday Mean) | Bias_end | -5,637.92 | [-14,616.22, 2,504.16] | 43.3% |
| 2. Chi tiêu có xu hướng tăng (Upward Trend) | D vs A (Proposed vs Baseline) | MAE_daily | -140,280.85 | [-143,771.81, -136,547.66] | 100.0% |
| 2. Chi tiêu có xu hướng tăng (Upward Trend) | D vs A (Proposed vs Baseline) | MAE_end | -309,236.04 | [-316,615.27, -301,761.70] | 100.0% |
| 2. Chi tiêu có xu hướng tăng (Upward Trend) | D vs A (Proposed vs Baseline) | RMSE_daily | -147,180.26 | [-151,942.64, -142,236.01] | 100.0% |
| 2. Chi tiêu có xu hướng tăng (Upward Trend) | D vs A (Proposed vs Baseline) | Bias_end | -337,802.92 | [-344,157.76, -332,232.19] | 100.0% |
| 2. Chi tiêu có xu hướng tăng (Upward Trend) | D vs B (Effect of EWMA with Winsorize) | MAE_daily | -140,387.70 | [-143,868.73, -136,685.77] | 100.0% |
| 2. Chi tiêu có xu hướng tăng (Upward Trend) | D vs B (Effect of EWMA with Winsorize) | MAE_end | -309,444.68 | [-316,850.63, -302,015.96] | 100.0% |
| 2. Chi tiêu có xu hướng tăng (Upward Trend) | D vs B (Effect of EWMA with Winsorize) | RMSE_daily | -147,302.40 | [-152,069.15, -142,335.32] | 100.0% |
| 2. Chi tiêu có xu hướng tăng (Upward Trend) | D vs B (Effect of EWMA with Winsorize) | Bias_end | -338,011.56 | [-344,341.77, -332,412.44] | 100.0% |
| 2. Chi tiêu có xu hướng tăng (Upward Trend) | D vs C (Effect of Winsorize with EWMA) | MAE_daily | 44.51 | [-72.23, 161.38] | 30.0% |
| 2. Chi tiêu có xu hướng tăng (Upward Trend) | D vs C (Effect of Winsorize with EWMA) | MAE_end | 211.08 | [-65.68, 487.08] | 26.7% |
| 2. Chi tiêu có xu hướng tăng (Upward Trend) | D vs C (Effect of Winsorize with EWMA) | RMSE_daily | 140.03 | [32.72, 260.73] | 26.7% |
| 2. Chi tiêu có xu hướng tăng (Upward Trend) | D vs C (Effect of Winsorize with EWMA) | Bias_end | 672.15 | [447.58, 921.07] | 0.0% |
| 2. Chi tiêu có xu hướng tăng (Upward Trend) | E vs A (Adaptive vs Mean) | MAE_daily | -112,644.21 | [-117,758.82, -107,453.88] | 100.0% |
| 2. Chi tiêu có xu hướng tăng (Upward Trend) | E vs A (Adaptive vs Mean) | MAE_end | -243,627.73 | [-255,079.85, -232,451.65] | 100.0% |
| 2. Chi tiêu có xu hướng tăng (Upward Trend) | E vs A (Adaptive vs Mean) | RMSE_daily | -115,148.07 | [-121,357.93, -109,021.23] | 100.0% |
| 2. Chi tiêu có xu hướng tăng (Upward Trend) | E vs A (Adaptive vs Mean) | Bias_end | -267,354.78 | [-278,110.34, -256,689.59] | 100.0% |
| 2. Chi tiêu có xu hướng tăng (Upward Trend) | E vs D (Adaptive vs Fixed EWMA) | MAE_daily | 27,636.63 | [23,702.65, 31,564.74] | 3.3% |
| 2. Chi tiêu có xu hướng tăng (Upward Trend) | E vs D (Adaptive vs Fixed EWMA) | MAE_end | 65,608.31 | [57,517.58, 73,345.42] | 0.0% |
| 2. Chi tiêu có xu hướng tăng (Upward Trend) | E vs D (Adaptive vs Fixed EWMA) | RMSE_daily | 32,032.19 | [27,457.17, 37,025.55] | 0.0% |
| 2. Chi tiêu có xu hướng tăng (Upward Trend) | E vs D (Adaptive vs Fixed EWMA) | Bias_end | 70,448.14 | [62,938.04, 78,385.48] | 0.0% |
| 2. Chi tiêu có xu hướng tăng (Upward Trend) | F vs A (Weekday Mean vs Mean) | MAE_daily | 1,246.37 | [325.25, 2,160.95] | 33.3% |
| 2. Chi tiêu có xu hướng tăng (Upward Trend) | F vs A (Weekday Mean vs Mean) | MAE_end | 1,942.85 | [112.74, 3,756.17] | 36.7% |
| 2. Chi tiêu có xu hướng tăng (Upward Trend) | F vs A (Weekday Mean vs Mean) | RMSE_daily | 1,246.87 | [399.95, 2,108.82] | 33.3% |
| 2. Chi tiêu có xu hướng tăng (Upward Trend) | F vs A (Weekday Mean vs Mean) | Bias_end | 1,942.85 | [112.74, 3,756.17] | 36.7% |
| 2. Chi tiêu có xu hướng tăng (Upward Trend) | D vs F (Proposed vs Weekday Mean) | MAE_daily | -141,527.22 | [-145,354.02, -137,424.92] | 100.0% |
| 2. Chi tiêu có xu hướng tăng (Upward Trend) | D vs F (Proposed vs Weekday Mean) | MAE_end | -311,178.90 | [-319,129.99, -303,237.20] | 100.0% |
| 2. Chi tiêu có xu hướng tăng (Upward Trend) | D vs F (Proposed vs Weekday Mean) | RMSE_daily | -148,427.13 | [-153,416.54, -143,192.38] | 100.0% |
| 2. Chi tiêu có xu hướng tăng (Upward Trend) | D vs F (Proposed vs Weekday Mean) | Bias_end | -339,745.77 | [-346,867.06, -333,245.27] | 100.0% |
| 3. Chi tiêu thất thường có outlier (Volatile/Outlier) | D vs A (Proposed vs Baseline) | MAE_daily | -367,824.88 | [-378,118.07, -357,739.70] | 100.0% |
| 3. Chi tiêu thất thường có outlier (Volatile/Outlier) | D vs A (Proposed vs Baseline) | MAE_end | -546,735.13 | [-564,870.34, -528,694.82] | 100.0% |
| 3. Chi tiêu thất thường có outlier (Volatile/Outlier) | D vs A (Proposed vs Baseline) | RMSE_daily | 364,143.28 | [349,748.70, 377,822.50] | 0.0% |
| 3. Chi tiêu thất thường có outlier (Volatile/Outlier) | D vs A (Proposed vs Baseline) | Bias_end | 1,104,927.43 | [1,094,328.82, 1,114,324.15] | 0.0% |
| 3. Chi tiêu thất thường có outlier (Volatile/Outlier) | D vs B (Effect of EWMA with Winsorize) | MAE_daily | 226,068.54 | [215,664.23, 235,993.67] | 0.0% |
| 3. Chi tiêu thất thường có outlier (Volatile/Outlier) | D vs B (Effect of EWMA with Winsorize) | MAE_end | 482,835.58 | [464,811.94, 500,702.62] | 0.0% |
| 3. Chi tiêu thất thường có outlier (Volatile/Outlier) | D vs B (Effect of EWMA with Winsorize) | RMSE_daily | 664,202.70 | [651,328.13, 676,441.23] | 0.0% |
| 3. Chi tiêu thất thường có outlier (Volatile/Outlier) | D vs B (Effect of EWMA with Winsorize) | Bias_end | -172,436.96 | [-183,335.44, -162,781.41] | 100.0% |
| 3. Chi tiêu thất thường có outlier (Volatile/Outlier) | D vs C (Effect of Winsorize with EWMA) | MAE_daily | -780,358.00 | [-781,946.13, -778,649.81] | 100.0% |
| 3. Chi tiêu thất thường có outlier (Volatile/Outlier) | D vs C (Effect of Winsorize with EWMA) | MAE_end | -1,511,761.00 | [-1,514,961.49, -1,508,440.82] | 100.0% |
| 3. Chi tiêu thất thường có outlier (Volatile/Outlier) | D vs C (Effect of Winsorize with EWMA) | RMSE_daily | -2,213,193.58 | [-2,217,757.83, -2,208,965.50] | 100.0% |
| 3. Chi tiêu thất thường có outlier (Volatile/Outlier) | D vs C (Effect of Winsorize with EWMA) | Bias_end | 1,526,742.99 | [1,525,241.10, 1,528,352.66] | 100.0% |
| 3. Chi tiêu thất thường có outlier (Volatile/Outlier) | E vs A (Adaptive vs Mean) | MAE_daily | -675,388.50 | [-695,386.78, -647,399.55] | 100.0% |
| 3. Chi tiêu thất thường có outlier (Volatile/Outlier) | E vs A (Adaptive vs Mean) | MAE_end | -1,134,628.96 | [-1,175,851.10, -1,076,637.24] | 100.0% |
| 3. Chi tiêu thất thường có outlier (Volatile/Outlier) | E vs A (Adaptive vs Mean) | RMSE_daily | -218,377.03 | [-272,240.50, -126,021.85] | 93.3% |
| 3. Chi tiêu thất thường có outlier (Volatile/Outlier) | E vs A (Adaptive vs Mean) | Bias_end | 1,648,959.28 | [1,598,809.51, 1,686,057.46] | 0.0% |
| 3. Chi tiêu thất thường có outlier (Volatile/Outlier) | E vs D (Adaptive vs Fixed EWMA) | MAE_daily | -307,563.62 | [-329,845.21, -274,867.94] | 96.7% |
| 3. Chi tiêu thất thường có outlier (Volatile/Outlier) | E vs D (Adaptive vs Fixed EWMA) | MAE_end | -587,893.83 | [-632,781.97, -523,442.14] | 96.7% |
| 3. Chi tiêu thất thường có outlier (Volatile/Outlier) | E vs D (Adaptive vs Fixed EWMA) | RMSE_daily | -582,520.31 | [-638,712.10, -486,526.48] | 96.7% |
| 3. Chi tiêu thất thường có outlier (Volatile/Outlier) | E vs D (Adaptive vs Fixed EWMA) | Bias_end | 544,031.84 | [495,511.07, 581,090.15] | 0.0% |
| 3. Chi tiêu thất thường có outlier (Volatile/Outlier) | F vs A (Weekday Mean vs Mean) | MAE_daily | -659,630.66 | [-660,986.96, -658,244.69] | 100.0% |
| 3. Chi tiêu thất thường có outlier (Volatile/Outlier) | F vs A (Weekday Mean vs Mean) | MAE_end | -1,108,016.43 | [-1,110,180.48, -1,105,935.16] | 100.0% |
| 3. Chi tiêu thất thường có outlier (Volatile/Outlier) | F vs A (Weekday Mean vs Mean) | RMSE_daily | -311,566.38 | [-314,304.67, -308,406.86] | 100.0% |
| 3. Chi tiêu thất thường có outlier (Volatile/Outlier) | F vs A (Weekday Mean vs Mean) | Bias_end | 1,374,507.57 | [1,371,007.71, 1,377,914.64] | 0.0% |
| 3. Chi tiêu thất thường có outlier (Volatile/Outlier) | D vs F (Proposed vs Weekday Mean) | MAE_daily | 291,805.78 | [281,403.79, 301,801.26] | 0.0% |
| 3. Chi tiêu thất thường có outlier (Volatile/Outlier) | D vs F (Proposed vs Weekday Mean) | MAE_end | 561,281.29 | [543,034.72, 578,607.21] | 0.0% |
| 3. Chi tiêu thất thường có outlier (Volatile/Outlier) | D vs F (Proposed vs Weekday Mean) | RMSE_daily | 675,709.66 | [662,903.02, 688,121.19] | 0.0% |
| 3. Chi tiêu thất thường có outlier (Volatile/Outlier) | D vs F (Proposed vs Weekday Mean) | Bias_end | -269,580.13 | [-281,882.89, -258,253.05] | 100.0% |
| 4. Chi nhiều cuối tuần | D vs A (Proposed vs Baseline) | MAE_daily | 181,912.40 | [177,871.49, 185,695.40] | 0.0% |
| 4. Chi nhiều cuối tuần | D vs A (Proposed vs Baseline) | MAE_end | 378,483.13 | [369,588.98, 386,848.92] | 0.0% |
| 4. Chi nhiều cuối tuần | D vs A (Proposed vs Baseline) | RMSE_daily | 214,256.75 | [209,362.85, 219,005.90] | 0.0% |
| 4. Chi nhiều cuối tuần | D vs A (Proposed vs Baseline) | Bias_end | -390,473.49 | [-398,428.62, -383,475.66] | 0.0% |
| 4. Chi nhiều cuối tuần | D vs B (Effect of EWMA with Winsorize) | MAE_daily | 181,912.40 | [177,871.49, 185,695.40] | 0.0% |
| 4. Chi nhiều cuối tuần | D vs B (Effect of EWMA with Winsorize) | MAE_end | 378,483.13 | [369,588.98, 386,848.92] | 0.0% |
| 4. Chi nhiều cuối tuần | D vs B (Effect of EWMA with Winsorize) | RMSE_daily | 214,256.75 | [209,362.85, 219,005.90] | 0.0% |
| 4. Chi nhiều cuối tuần | D vs B (Effect of EWMA with Winsorize) | Bias_end | -390,473.49 | [-398,428.62, -383,475.66] | 0.0% |
| 4. Chi nhiều cuối tuần | D vs C (Effect of Winsorize with EWMA) | MAE_daily | 0.00 | [0.00, 0.00] | 0.0% |
| 4. Chi nhiều cuối tuần | D vs C (Effect of Winsorize with EWMA) | MAE_end | 0.00 | [0.00, 0.00] | 0.0% |
| 4. Chi nhiều cuối tuần | D vs C (Effect of Winsorize with EWMA) | RMSE_daily | 0.00 | [0.00, 0.00] | 0.0% |
| 4. Chi nhiều cuối tuần | D vs C (Effect of Winsorize with EWMA) | Bias_end | 0.00 | [0.00, 0.00] | 0.0% |
| 4. Chi nhiều cuối tuần | E vs A (Adaptive vs Mean) | MAE_daily | 5,526.86 | [1,379.39, 10,189.81] | 33.3% |
| 4. Chi nhiều cuối tuần | E vs A (Adaptive vs Mean) | MAE_end | 9,849.46 | [347.74, 20,590.00] | 36.7% |
| 4. Chi nhiều cuối tuần | E vs A (Adaptive vs Mean) | RMSE_daily | 19,925.27 | [11,112.95, 29,590.37] | 26.7% |
| 4. Chi nhiều cuối tuần | E vs A (Adaptive vs Mean) | Bias_end | 18,804.70 | [10,067.28, 27,710.09] | 73.3% |
| 4. Chi nhiều cuối tuần | E vs D (Adaptive vs Fixed EWMA) | MAE_daily | -176,385.54 | [-180,540.92, -171,892.77] | 100.0% |
| 4. Chi nhiều cuối tuần | E vs D (Adaptive vs Fixed EWMA) | MAE_end | -368,633.67 | [-377,944.06, -358,781.90] | 100.0% |
| 4. Chi nhiều cuối tuần | E vs D (Adaptive vs Fixed EWMA) | RMSE_daily | -194,331.48 | [-203,356.50, -184,501.26] | 100.0% |
| 4. Chi nhiều cuối tuần | E vs D (Adaptive vs Fixed EWMA) | Bias_end | 409,278.20 | [398,586.95, 420,293.82] | 100.0% |
| 4. Chi nhiều cuối tuần | F vs A (Weekday Mean vs Mean) | MAE_daily | -72,234.88 | [-75,777.18, -68,837.40] | 100.0% |
| 4. Chi nhiều cuối tuần | F vs A (Weekday Mean vs Mean) | MAE_end | -85,127.82 | [-93,303.44, -76,293.67] | 100.0% |
| 4. Chi nhiều cuối tuần | F vs A (Weekday Mean vs Mean) | RMSE_daily | -82,434.13 | [-86,580.93, -78,307.82] | 100.0% |
| 4. Chi nhiều cuối tuần | F vs A (Weekday Mean vs Mean) | Bias_end | 201,610.04 | [199,320.83, 203,824.11] | 100.0% |
| 4. Chi nhiều cuối tuần | D vs F (Proposed vs Weekday Mean) | MAE_daily | 254,147.28 | [248,395.62, 259,628.65] | 0.0% |
| 4. Chi nhiều cuối tuần | D vs F (Proposed vs Weekday Mean) | MAE_end | 463,610.95 | [453,064.50, 474,207.50] | 0.0% |
| 4. Chi nhiều cuối tuần | D vs F (Proposed vs Weekday Mean) | RMSE_daily | 296,690.88 | [289,640.63, 303,551.60] | 0.0% |
| 4. Chi nhiều cuối tuần | D vs F (Proposed vs Weekday Mean) | Bias_end | -592,083.53 | [-601,053.03, -583,905.32] | 0.0% |
| 5. Thay đổi thói quen giữa chừng | D vs A (Proposed vs Baseline) | MAE_daily | -299,254.93 | [-305,253.59, -293,199.48] | 100.0% |
| 5. Thay đổi thói quen giữa chừng | D vs A (Proposed vs Baseline) | MAE_end | -577,598.74 | [-590,140.90, -565,595.50] | 100.0% |
| 5. Thay đổi thói quen giữa chừng | D vs A (Proposed vs Baseline) | RMSE_daily | -537,978.45 | [-545,929.84, -529,195.20] | 100.0% |
| 5. Thay đổi thói quen giữa chừng | D vs A (Proposed vs Baseline) | Bias_end | -680,857.53 | [-688,274.34, -674,349.65] | 100.0% |
| 5. Thay đổi thói quen giữa chừng | D vs B (Effect of EWMA with Winsorize) | MAE_daily | -299,748.06 | [-305,748.55, -293,716.35] | 100.0% |
| 5. Thay đổi thói quen giữa chừng | D vs B (Effect of EWMA with Winsorize) | MAE_end | -578,563.29 | [-591,100.33, -566,551.82] | 100.0% |
| 5. Thay đổi thói quen giữa chừng | D vs B (Effect of EWMA with Winsorize) | RMSE_daily | -539,562.59 | [-547,509.81, -530,855.79] | 100.0% |
| 5. Thay đổi thói quen giữa chừng | D vs B (Effect of EWMA with Winsorize) | Bias_end | -681,932.55 | [-689,430.67, -675,284.00] | 100.0% |
| 5. Thay đổi thói quen giữa chừng | D vs C (Effect of Winsorize with EWMA) | MAE_daily | 3,977.83 | [3,549.43, 4,435.20] | 0.0% |
| 5. Thay đổi thói quen giữa chừng | D vs C (Effect of Winsorize with EWMA) | MAE_end | 7,699.47 | [6,878.27, 8,579.56] | 0.0% |
| 5. Thay đổi thói quen giữa chừng | D vs C (Effect of Winsorize with EWMA) | RMSE_daily | 7,977.10 | [7,228.71, 8,749.86] | 0.0% |
| 5. Thay đổi thói quen giữa chừng | D vs C (Effect of Winsorize with EWMA) | Bias_end | 7,814.19 | [6,980.39, 8,703.66] | 0.0% |
| 5. Thay đổi thói quen giữa chừng | E vs A (Adaptive vs Mean) | MAE_daily | -341,386.94 | [-347,156.79, -334,882.82] | 100.0% |
| 5. Thay đổi thói quen giữa chừng | E vs A (Adaptive vs Mean) | MAE_end | -661,611.20 | [-672,419.73, -649,521.04] | 100.0% |
| 5. Thay đổi thói quen giữa chừng | E vs A (Adaptive vs Mean) | RMSE_daily | -577,985.21 | [-585,817.03, -569,919.30] | 100.0% |
| 5. Thay đổi thói quen giữa chừng | E vs A (Adaptive vs Mean) | Bias_end | -752,983.36 | [-764,871.66, -741,945.39] | 100.0% |
| 5. Thay đổi thói quen giữa chừng | E vs D (Adaptive vs Fixed EWMA) | MAE_daily | -42,132.01 | [-47,309.98, -36,733.95] | 100.0% |
| 5. Thay đổi thói quen giữa chừng | E vs D (Adaptive vs Fixed EWMA) | MAE_end | -84,012.45 | [-94,141.27, -73,910.83] | 100.0% |
| 5. Thay đổi thói quen giữa chừng | E vs D (Adaptive vs Fixed EWMA) | RMSE_daily | -40,006.77 | [-46,426.59, -33,679.64] | 100.0% |
| 5. Thay đổi thói quen giữa chừng | E vs D (Adaptive vs Fixed EWMA) | Bias_end | -72,125.83 | [-81,344.53, -62,405.69] | 100.0% |
| 5. Thay đổi thói quen giữa chừng | F vs A (Weekday Mean vs Mean) | MAE_daily | 3,228.78 | [2,468.66, 4,017.93] | 3.3% |
| 5. Thay đổi thói quen giữa chừng | F vs A (Weekday Mean vs Mean) | MAE_end | 7,730.79 | [6,325.66, 9,147.15] | 0.0% |
| 5. Thay đổi thói quen giữa chừng | F vs A (Weekday Mean vs Mean) | RMSE_daily | 6,346.07 | [5,202.44, 7,510.06] | 0.0% |
| 5. Thay đổi thói quen giữa chừng | F vs A (Weekday Mean vs Mean) | Bias_end | 8,858.55 | [6,512.16, 11,182.26] | 6.7% |
| 5. Thay đổi thói quen giữa chừng | D vs F (Proposed vs Weekday Mean) | MAE_daily | -302,483.71 | [-308,950.86, -296,060.95] | 100.0% |
| 5. Thay đổi thói quen giữa chừng | D vs F (Proposed vs Weekday Mean) | MAE_end | -585,329.54 | [-598,447.22, -572,664.44] | 100.0% |
| 5. Thay đổi thói quen giữa chừng | D vs F (Proposed vs Weekday Mean) | RMSE_daily | -544,324.52 | [-552,651.82, -535,317.26] | 100.0% |
| 5. Thay đổi thói quen giữa chừng | D vs F (Proposed vs Weekday Mean) | Bias_end | -689,716.08 | [-698,276.54, -681,900.68] | 100.0% |
| 6. Chi tiêu thưa | D vs A (Proposed vs Baseline) | MAE_daily | 282,737.95 | [247,671.30, 319,021.90] | 0.0% |
| 6. Chi tiêu thưa | D vs A (Proposed vs Baseline) | MAE_end | 635,657.97 | [561,034.95, 716,255.03] | 0.0% |
| 6. Chi tiêu thưa | D vs A (Proposed vs Baseline) | RMSE_daily | 443,666.01 | [399,825.73, 493,318.73] | 0.0% |
| 6. Chi tiêu thưa | D vs A (Proposed vs Baseline) | Bias_end | 124,267.61 | [74,150.68, 176,392.20] | 63.3% |
| 6. Chi tiêu thưa | D vs B (Effect of EWMA with Winsorize) | MAE_daily | 281,043.39 | [245,715.42, 317,708.11] | 0.0% |
| 6. Chi tiêu thưa | D vs B (Effect of EWMA with Winsorize) | MAE_end | 631,917.90 | [557,786.49, 713,102.39] | 0.0% |
| 6. Chi tiêu thưa | D vs B (Effect of EWMA with Winsorize) | RMSE_daily | 441,032.15 | [396,502.70, 491,016.09] | 0.0% |
| 6. Chi tiêu thưa | D vs B (Effect of EWMA with Winsorize) | Bias_end | 117,430.76 | [66,995.62, 169,202.02] | 63.3% |
| 6. Chi tiêu thưa | D vs C (Effect of Winsorize with EWMA) | MAE_daily | -570.97 | [-1,544.43, 297.95] | 40.0% |
| 6. Chi tiêu thưa | D vs C (Effect of Winsorize with EWMA) | MAE_end | -880.96 | [-3,464.06, 1,544.01] | 43.3% |
| 6. Chi tiêu thưa | D vs C (Effect of Winsorize with EWMA) | RMSE_daily | -935.82 | [-2,485.53, 453.54] | 40.0% |
| 6. Chi tiêu thưa | D vs C (Effect of Winsorize with EWMA) | Bias_end | 6,178.63 | [3,434.60, 9,365.49] | 73.3% |
| 6. Chi tiêu thưa | E vs A (Adaptive vs Mean) | MAE_daily | 377,696.47 | [309,446.86, 451,849.14] | 0.0% |
| 6. Chi tiêu thưa | E vs A (Adaptive vs Mean) | MAE_end | 821,857.42 | [682,282.74, 974,699.02] | 0.0% |
| 6. Chi tiêu thưa | E vs A (Adaptive vs Mean) | RMSE_daily | 680,046.66 | [568,043.75, 797,928.84] | 0.0% |
| 6. Chi tiêu thưa | E vs A (Adaptive vs Mean) | Bias_end | -48,474.81 | [-150,316.10, 52,115.46] | 43.3% |
| 6. Chi tiêu thưa | E vs D (Adaptive vs Fixed EWMA) | MAE_daily | 94,958.52 | [32,769.72, 164,818.05] | 36.7% |
| 6. Chi tiêu thưa | E vs D (Adaptive vs Fixed EWMA) | MAE_end | 186,199.45 | [53,131.40, 332,545.36] | 36.7% |
| 6. Chi tiêu thưa | E vs D (Adaptive vs Fixed EWMA) | RMSE_daily | 236,380.65 | [137,887.55, 337,217.61] | 13.3% |
| 6. Chi tiêu thưa | E vs D (Adaptive vs Fixed EWMA) | Bias_end | -172,742.42 | [-254,947.17, -89,874.26] | 26.7% |
| 6. Chi tiêu thưa | F vs A (Weekday Mean vs Mean) | MAE_daily | 3,324.33 | [-397.88, 7,074.38] | 40.0% |
| 6. Chi tiêu thưa | F vs A (Weekday Mean vs Mean) | MAE_end | 10,960.09 | [2,641.18, 19,802.77] | 36.7% |
| 6. Chi tiêu thưa | F vs A (Weekday Mean vs Mean) | RMSE_daily | 5,907.89 | [1,446.79, 10,542.39] | 36.7% |
| 6. Chi tiêu thưa | F vs A (Weekday Mean vs Mean) | Bias_end | 31,729.61 | [20,272.49, 42,640.28] | 83.3% |
| 6. Chi tiêu thưa | D vs F (Proposed vs Weekday Mean) | MAE_daily | 279,413.62 | [242,243.58, 317,299.64] | 3.3% |
| 6. Chi tiêu thưa | D vs F (Proposed vs Weekday Mean) | MAE_end | 624,697.87 | [547,193.66, 710,212.77] | 0.0% |
| 6. Chi tiêu thưa | D vs F (Proposed vs Weekday Mean) | RMSE_daily | 437,758.12 | [392,108.68, 488,229.91] | 0.0% |
| 6. Chi tiêu thưa | D vs F (Proposed vs Weekday Mean) | Bias_end | 92,538.01 | [37,730.46, 150,834.87] | 60.0% |

## 5. Phân Tích Độ Nhạy Tham Số Alpha (Nhánh D: EWMA + Winsorize)

| Kịch bản | Alpha ($\alpha$) | MAE_daily (đ) | MAE_end (đ) |
| :--- | :---: | :---: | :---: |
| 1. Chi tiêu ổn định có nhiễu (Stable) | 0.1 | 101,802 ± 12,378 | 170,665 ± 23,294 |
| 1. Chi tiêu ổn định có nhiễu (Stable) | 0.2 | 127,485 ± 14,488 | 226,113 ± 26,961 |
| 1. Chi tiêu ổn định có nhiễu (Stable) | 0.3 | 151,926 ± 17,305 | 277,095 ± 33,701 |
| 1. Chi tiêu ổn định có nhiễu (Stable) | 0.5 | 196,947 ± 23,715 | 367,285 ± 46,986 |
| 2. Chi tiêu có xu hướng tăng (Upward Trend) | 0.1 | 145,111 ± 7,917 | 323,783 ± 15,962 |
| 2. Chi tiêu có xu hướng tăng (Upward Trend) | 0.2 | 132,833 ± 10,624 | 281,671 ± 21,644 |
| 2. Chi tiêu có xu hướng tăng (Upward Trend) | 0.3 | 141,628 ± 12,764 | 290,556 ± 25,629 |
| 2. Chi tiêu có xu hướng tăng (Upward Trend) | 0.5 | 170,596 ± 18,934 | 340,795 ± 35,288 |
| 3. Chi tiêu thất thường có outlier (Volatile/Outlier) | 0.1 | 1,296,778 ± 26,672 | 2,567,767 ± 60,571 |
| 3. Chi tiêu thất thường có outlier (Volatile/Outlier) | 0.2 | 1,430,017 ± 27,454 | 2,818,259 ± 57,189 |
| 3. Chi tiêu thất thường có outlier (Volatile/Outlier) | 0.3 | 1,549,604 ± 28,748 | 3,043,867 ± 57,763 |
| 3. Chi tiêu thất thường có outlier (Volatile/Outlier) | 0.5 | 1,751,801 ± 33,174 | 3,423,724 ± 65,608 |
| 4. Chi nhiều cuối tuần | 0.1 | 230,083 ± 8,335 | 378,004 ± 17,452 |
| 4. Chi nhiều cuối tuần | 0.2 | 338,364 ± 11,522 | 595,642 ± 21,490 |
| 4. Chi nhiều cuối tuần | 0.3 | 415,077 ± 15,079 | 745,977 ± 27,900 |
| 4. Chi nhiều cuối tuần | 0.5 | 398,466 ± 24,223 | 710,023 ± 45,094 |
| 5. Thay đổi thói quen giữa chừng | 0.1 | 352,426 ± 13,058 | 783,021 ± 23,818 |
| 5. Thay đổi thói quen giữa chừng | 0.2 | 315,814 ± 15,532 | 713,726 ± 28,322 |
| 5. Thay đổi thói quen giữa chừng | 0.3 | 318,434 ± 17,918 | 720,187 ± 33,869 |
| 5. Thay đổi thói quen giữa chừng | 0.5 | 345,956 ± 23,620 | 772,091 ± 46,140 |
| 6. Chi tiêu thưa | 0.1 | 718,031 ± 88,188 | 1,217,285 ± 178,967 |
| 6. Chi tiêu thưa | 0.2 | 882,351 ± 101,020 | 1,582,090 ± 188,774 |
| 6. Chi tiêu thưa | 0.3 | 1,041,360 ± 117,794 | 1,921,761 ± 218,829 |
| 6. Chi tiêu thưa | 0.5 | 1,340,077 ± 178,471 | 2,541,657 ± 344,399 |

## 6. Thảo Luận Kết Quả & Giới Hạn Nghiên Cứu

### 6.1. Nhận xét khách quan:

Cải thiện = (tham chiếu - nhánh đang xét) / tham chiếu × 100; giá trị âm nghĩa là nhánh đang xét có sai số cao hơn. A là baseline; B và C là các nhánh đối chiếu ablation. Kết luận dựa trên CI của hiệu nhánh đang xét - tham chiếu, không suy ra p-value. Bias_end là sai số có dấu nên không dùng dấu CI của Bias_end để kết luận tốt/kém.

- **1. Chi tiêu ổn định có nhiễu (Stable) — D vs A, MAE_daily:** Cải thiện: -52.76%; Win Rate: 0.0% (30 seed); hiệu trung bình D - tham chiếu: 44,028.07 đ; CI 95%: [38,614.18, 49,390.27] đ. Kết luận: kém hơn.
- **1. Chi tiêu ổn định có nhiễu (Stable) — D vs A, MAE_end:** Cải thiện: -72.94%; Win Rate: 0.0% (30 seed); hiệu trung bình D - tham chiếu: 95,367.54 đ; CI 95%: [84,068.55, 106,948.64] đ. Kết luận: kém hơn.
- **1. Chi tiêu ổn định có nhiễu (Stable) — D vs A, RMSE_daily:** Cải thiện: -60.00%; Win Rate: 0.0% (30 seed); hiệu trung bình D - tham chiếu: 65,674.97 đ; CI 95%: [57,971.01, 73,044.63] đ. Kết luận: kém hơn.
- **1. Chi tiêu ổn định có nhiễu (Stable) — D vs B, MAE_daily:** Cải thiện: -52.72%; Win Rate: 0.0% (30 seed); hiệu trung bình D - tham chiếu: 44,009.01 đ; CI 95%: [38,602.09, 49,407.14] đ. Kết luận: kém hơn.
- **1. Chi tiêu ổn định có nhiễu (Stable) — D vs B, MAE_end:** Cải thiện: -72.92%; Win Rate: 0.0% (30 seed); hiệu trung bình D - tham chiếu: 95,350.37 đ; CI 95%: [84,007.97, 106,989.65] đ. Kết luận: kém hơn.
- **1. Chi tiêu ổn định có nhiễu (Stable) — D vs B, RMSE_daily:** Cải thiện: -59.96%; Win Rate: 0.0% (30 seed); hiệu trung bình D - tham chiếu: 65,653.42 đ; CI 95%: [57,945.61, 73,007.90] đ. Kết luận: kém hơn.
- **1. Chi tiêu ổn định có nhiễu (Stable) — D vs C, MAE_daily:** Cải thiện: 0.01%; Win Rate: 23.3% (30 seed); hiệu trung bình D - tham chiếu: -6.41 đ; CI 95%: [-51.32, 41.73] đ. Kết luận: chưa kết luận được.
- **1. Chi tiêu ổn định có nhiễu (Stable) — D vs C, MAE_end:** Cải thiện: 0.01%; Win Rate: 23.3% (30 seed); hiệu trung bình D - tham chiếu: -26.44 đ; CI 95%: [-120.21, 73.51] đ. Kết luận: chưa kết luận được.
- **1. Chi tiêu ổn định có nhiễu (Stable) — D vs C, RMSE_daily:** Cải thiện: 0.01%; Win Rate: 23.3% (30 seed); hiệu trung bình D - tham chiếu: -24.46 đ; CI 95%: [-87.39, 37.36] đ. Kết luận: chưa kết luận được.
- **1. Chi tiêu ổn định có nhiễu (Stable) — E vs A, MAE_daily:** Cải thiện: -16.32%; Win Rate: 6.7% (30 seed); hiệu trung bình E - tham chiếu: 13,616.93 đ; CI 95%: [9,294.35, 18,510.03] đ. Kết luận: kém hơn.
- **1. Chi tiêu ổn định có nhiễu (Stable) — E vs A, MAE_end:** Cải thiện: -22.27%; Win Rate: 13.3% (30 seed); hiệu trung bình E - tham chiếu: 29,111.48 đ; CI 95%: [19,663.83, 39,631.52] đ. Kết luận: kém hơn.
- **1. Chi tiêu ổn định có nhiễu (Stable) — E vs A, RMSE_daily:** Cải thiện: -21.94%; Win Rate: 6.7% (30 seed); hiệu trung bình E - tham chiếu: 24,018.95 đ; CI 95%: [15,830.97, 33,326.86] đ. Kết luận: kém hơn.
- **1. Chi tiêu ổn định có nhiễu (Stable) — E vs D, MAE_daily:** Cải thiện: 23.85%; Win Rate: 100.0% (30 seed); hiệu trung bình E - tham chiếu: -30,411.14 đ; CI 95%: [-35,248.43, -24,984.57] đ. Kết luận: tốt hơn có ý nghĩa.
- **1. Chi tiêu ổn định có nhiễu (Stable) — E vs D, MAE_end:** Cải thiện: 29.30%; Win Rate: 100.0% (30 seed); hiệu trung bình E - tham chiếu: -66,256.06 đ; CI 95%: [-75,356.44, -55,560.84] đ. Kết luận: tốt hơn có ý nghĩa.
- **1. Chi tiêu ổn định có nhiễu (Stable) — E vs D, RMSE_daily:** Cải thiện: 23.78%; Win Rate: 90.0% (30 seed); hiệu trung bình E - tham chiếu: -41,656.02 đ; CI 95%: [-49,476.48, -33,158.52] đ. Kết luận: tốt hơn có ý nghĩa.
- **1. Chi tiêu ổn định có nhiễu (Stable) — F vs A, MAE_daily:** Cải thiện: -0.94%; Win Rate: 16.7% (30 seed); hiệu trung bình F - tham chiếu: 784.20 đ; CI 95%: [240.23, 1,268.86] đ. Kết luận: kém hơn.
- **1. Chi tiêu ổn định có nhiễu (Stable) — F vs A, MAE_end:** Cải thiện: -1.02%; Win Rate: 36.7% (30 seed); hiệu trung bình F - tham chiếu: 1,332.06 đ; CI 95%: [229.60, 2,334.19] đ. Kết luận: kém hơn.
- **1. Chi tiêu ổn định có nhiễu (Stable) — F vs A, RMSE_daily:** Cải thiện: -0.75%; Win Rate: 26.7% (30 seed); hiệu trung bình F - tham chiếu: 816.73 đ; CI 95%: [167.42, 1,410.11] đ. Kết luận: kém hơn.
- **1. Chi tiêu ổn định có nhiễu (Stable) — D vs F, MAE_daily:** Cải thiện: -51.33%; Win Rate: 0.0% (30 seed); hiệu trung bình D - tham chiếu: 43,243.88 đ; CI 95%: [37,567.18, 48,828.29] đ. Kết luận: kém hơn.
- **1. Chi tiêu ổn định có nhiễu (Stable) — D vs F, MAE_end:** Cải thiện: -71.20%; Win Rate: 0.0% (30 seed); hiệu trung bình D - tham chiếu: 94,035.48 đ; CI 95%: [82,393.19, 105,506.90] đ. Kết luận: kém hơn.
- **1. Chi tiêu ổn định có nhiễu (Stable) — D vs F, RMSE_daily:** Cải thiện: -58.81%; Win Rate: 0.0% (30 seed); hiệu trung bình D - tham chiếu: 64,858.24 đ; CI 95%: [56,893.82, 72,465.52] đ. Kết luận: kém hơn.
- **2. Chi tiêu có xu hướng tăng (Upward Trend) — D vs A, MAE_daily:** Cải thiện: 51.36%; Win Rate: 100.0% (30 seed); hiệu trung bình D - tham chiếu: -140,280.85 đ; CI 95%: [-143,771.81, -136,547.66] đ. Kết luận: tốt hơn có ý nghĩa.
- **2. Chi tiêu có xu hướng tăng (Upward Trend) — D vs A, MAE_end:** Cải thiện: 52.33%; Win Rate: 100.0% (30 seed); hiệu trung bình D - tham chiếu: -309,236.04 đ; CI 95%: [-316,615.27, -301,761.70] đ. Kết luận: tốt hơn có ý nghĩa.
- **2. Chi tiêu có xu hướng tăng (Upward Trend) — D vs A, RMSE_daily:** Cải thiện: 44.02%; Win Rate: 100.0% (30 seed); hiệu trung bình D - tham chiếu: -147,180.26 đ; CI 95%: [-151,942.64, -142,236.01] đ. Kết luận: tốt hơn có ý nghĩa.
- **2. Chi tiêu có xu hướng tăng (Upward Trend) — D vs B, MAE_daily:** Cải thiện: 51.38%; Win Rate: 100.0% (30 seed); hiệu trung bình D - tham chiếu: -140,387.70 đ; CI 95%: [-143,868.73, -136,685.77] đ. Kết luận: tốt hơn có ý nghĩa.
- **2. Chi tiêu có xu hướng tăng (Upward Trend) — D vs B, MAE_end:** Cải thiện: 52.35%; Win Rate: 100.0% (30 seed); hiệu trung bình D - tham chiếu: -309,444.68 đ; CI 95%: [-316,850.63, -302,015.96] đ. Kết luận: tốt hơn có ý nghĩa.
- **2. Chi tiêu có xu hướng tăng (Upward Trend) — D vs B, RMSE_daily:** Cải thiện: 44.04%; Win Rate: 100.0% (30 seed); hiệu trung bình D - tham chiếu: -147,302.40 đ; CI 95%: [-152,069.15, -142,335.32] đ. Kết luận: tốt hơn có ý nghĩa.
- **2. Chi tiêu có xu hướng tăng (Upward Trend) — D vs C, MAE_daily:** Cải thiện: -0.03%; Win Rate: 30.0% (30 seed); hiệu trung bình D - tham chiếu: 44.51 đ; CI 95%: [-72.23, 161.38] đ. Kết luận: chưa kết luận được.
- **2. Chi tiêu có xu hướng tăng (Upward Trend) — D vs C, MAE_end:** Cải thiện: -0.07%; Win Rate: 26.7% (30 seed); hiệu trung bình D - tham chiếu: 211.08 đ; CI 95%: [-65.68, 487.08] đ. Kết luận: chưa kết luận được.
- **2. Chi tiêu có xu hướng tăng (Upward Trend) — D vs C, RMSE_daily:** Cải thiện: -0.07%; Win Rate: 26.7% (30 seed); hiệu trung bình D - tham chiếu: 140.03 đ; CI 95%: [32.72, 260.73] đ. Kết luận: kém hơn.
- **2. Chi tiêu có xu hướng tăng (Upward Trend) — E vs A, MAE_daily:** Cải thiện: 41.24%; Win Rate: 100.0% (30 seed); hiệu trung bình E - tham chiếu: -112,644.21 đ; CI 95%: [-117,758.82, -107,453.88] đ. Kết luận: tốt hơn có ý nghĩa.
- **2. Chi tiêu có xu hướng tăng (Upward Trend) — E vs A, MAE_end:** Cải thiện: 41.23%; Win Rate: 100.0% (30 seed); hiệu trung bình E - tham chiếu: -243,627.73 đ; CI 95%: [-255,079.85, -232,451.65] đ. Kết luận: tốt hơn có ý nghĩa.
- **2. Chi tiêu có xu hướng tăng (Upward Trend) — E vs A, RMSE_daily:** Cải thiện: 34.44%; Win Rate: 100.0% (30 seed); hiệu trung bình E - tham chiếu: -115,148.07 đ; CI 95%: [-121,357.93, -109,021.23] đ. Kết luận: tốt hơn có ý nghĩa.
- **2. Chi tiêu có xu hướng tăng (Upward Trend) — E vs D, MAE_daily:** Cải thiện: -20.81%; Win Rate: 3.3% (30 seed); hiệu trung bình E - tham chiếu: 27,636.63 đ; CI 95%: [23,702.65, 31,564.74] đ. Kết luận: kém hơn.
- **2. Chi tiêu có xu hướng tăng (Upward Trend) — E vs D, MAE_end:** Cải thiện: -23.29%; Win Rate: 0.0% (30 seed); hiệu trung bình E - tham chiếu: 65,608.31 đ; CI 95%: [57,517.58, 73,345.42] đ. Kết luận: kém hơn.
- **2. Chi tiêu có xu hướng tăng (Upward Trend) — E vs D, RMSE_daily:** Cải thiện: -17.11%; Win Rate: 0.0% (30 seed); hiệu trung bình E - tham chiếu: 32,032.19 đ; CI 95%: [27,457.17, 37,025.55] đ. Kết luận: kém hơn.
- **2. Chi tiêu có xu hướng tăng (Upward Trend) — F vs A, MAE_daily:** Cải thiện: -0.46%; Win Rate: 33.3% (30 seed); hiệu trung bình F - tham chiếu: 1,246.37 đ; CI 95%: [325.25, 2,160.95] đ. Kết luận: kém hơn.
- **2. Chi tiêu có xu hướng tăng (Upward Trend) — F vs A, MAE_end:** Cải thiện: -0.33%; Win Rate: 36.7% (30 seed); hiệu trung bình F - tham chiếu: 1,942.85 đ; CI 95%: [112.74, 3,756.17] đ. Kết luận: kém hơn.
- **2. Chi tiêu có xu hướng tăng (Upward Trend) — F vs A, RMSE_daily:** Cải thiện: -0.37%; Win Rate: 33.3% (30 seed); hiệu trung bình F - tham chiếu: 1,246.87 đ; CI 95%: [399.95, 2,108.82] đ. Kết luận: kém hơn.
- **2. Chi tiêu có xu hướng tăng (Upward Trend) — D vs F, MAE_daily:** Cải thiện: 51.58%; Win Rate: 100.0% (30 seed); hiệu trung bình D - tham chiếu: -141,527.22 đ; CI 95%: [-145,354.02, -137,424.92] đ. Kết luận: tốt hơn có ý nghĩa.
- **2. Chi tiêu có xu hướng tăng (Upward Trend) — D vs F, MAE_end:** Cải thiện: 52.49%; Win Rate: 100.0% (30 seed); hiệu trung bình D - tham chiếu: -311,178.90 đ; CI 95%: [-319,129.99, -303,237.20] đ. Kết luận: tốt hơn có ý nghĩa.
- **2. Chi tiêu có xu hướng tăng (Upward Trend) — D vs F, RMSE_daily:** Cải thiện: 44.23%; Win Rate: 100.0% (30 seed); hiệu trung bình D - tham chiếu: -148,427.13 đ; CI 95%: [-153,416.54, -143,192.38] đ. Kết luận: tốt hơn có ý nghĩa.
- **3. Chi tiêu thất thường có outlier (Volatile/Outlier) — D vs A, MAE_daily:** Cải thiện: 20.46%; Win Rate: 100.0% (30 seed); hiệu trung bình D - tham chiếu: -367,824.88 đ; CI 95%: [-378,118.07, -357,739.70] đ. Kết luận: tốt hơn có ý nghĩa.
- **3. Chi tiêu thất thường có outlier (Volatile/Outlier) — D vs A, MAE_end:** Cải thiện: 16.25%; Win Rate: 100.0% (30 seed); hiệu trung bình D - tham chiếu: -546,735.13 đ; CI 95%: [-564,870.34, -528,694.82] đ. Kết luận: tốt hơn có ý nghĩa.
- **3. Chi tiêu thất thường có outlier (Volatile/Outlier) — D vs A, RMSE_daily:** Cải thiện: -15.06%; Win Rate: 0.0% (30 seed); hiệu trung bình D - tham chiếu: 364,143.28 đ; CI 95%: [349,748.70, 377,822.50] đ. Kết luận: kém hơn.
- **3. Chi tiêu thất thường có outlier (Volatile/Outlier) — D vs B, MAE_daily:** Cải thiện: -18.78%; Win Rate: 0.0% (30 seed); hiệu trung bình D - tham chiếu: 226,068.54 đ; CI 95%: [215,664.23, 235,993.67] đ. Kết luận: kém hơn.
- **3. Chi tiêu thất thường có outlier (Volatile/Outlier) — D vs B, MAE_end:** Cải thiện: -20.67%; Win Rate: 0.0% (30 seed); hiệu trung bình D - tham chiếu: 482,835.58 đ; CI 95%: [464,811.94, 500,702.62] đ. Kết luận: kém hơn.
- **3. Chi tiêu thất thường có outlier (Volatile/Outlier) — D vs B, RMSE_daily:** Cải thiện: -31.35%; Win Rate: 0.0% (30 seed); hiệu trung bình D - tham chiếu: 664,202.70 đ; CI 95%: [651,328.13, 676,441.23] đ. Kết luận: kém hơn.
- **3. Chi tiêu thất thường có outlier (Volatile/Outlier) — D vs C, MAE_daily:** Cải thiện: 35.30%; Win Rate: 100.0% (30 seed); hiệu trung bình D - tham chiếu: -780,358.00 đ; CI 95%: [-781,946.13, -778,649.81] đ. Kết luận: tốt hơn có ý nghĩa.
- **3. Chi tiêu thất thường có outlier (Volatile/Outlier) — D vs C, MAE_end:** Cải thiện: 34.91%; Win Rate: 100.0% (30 seed); hiệu trung bình D - tham chiếu: -1,511,761.00 đ; CI 95%: [-1,514,961.49, -1,508,440.82] đ. Kết luận: tốt hơn có ý nghĩa.
- **3. Chi tiêu thất thường có outlier (Volatile/Outlier) — D vs C, RMSE_daily:** Cải thiện: 44.30%; Win Rate: 100.0% (30 seed); hiệu trung bình D - tham chiếu: -2,213,193.58 đ; CI 95%: [-2,217,757.83, -2,208,965.50] đ. Kết luận: tốt hơn có ý nghĩa.
- **3. Chi tiêu thất thường có outlier (Volatile/Outlier) — E vs A, MAE_daily:** Cải thiện: 37.57%; Win Rate: 100.0% (30 seed); hiệu trung bình E - tham chiếu: -675,388.50 đ; CI 95%: [-695,386.78, -647,399.55] đ. Kết luận: tốt hơn có ý nghĩa.
- **3. Chi tiêu thất thường có outlier (Volatile/Outlier) — E vs A, MAE_end:** Cải thiện: 33.72%; Win Rate: 100.0% (30 seed); hiệu trung bình E - tham chiếu: -1,134,628.96 đ; CI 95%: [-1,175,851.10, -1,076,637.24] đ. Kết luận: tốt hơn có ý nghĩa.
- **3. Chi tiêu thất thường có outlier (Volatile/Outlier) — E vs A, RMSE_daily:** Cải thiện: 9.03%; Win Rate: 93.3% (30 seed); hiệu trung bình E - tham chiếu: -218,377.03 đ; CI 95%: [-272,240.50, -126,021.85] đ. Kết luận: tốt hơn có ý nghĩa.
- **3. Chi tiêu thất thường có outlier (Volatile/Outlier) — E vs D, MAE_daily:** Cải thiện: 21.51%; Win Rate: 96.7% (30 seed); hiệu trung bình E - tham chiếu: -307,563.62 đ; CI 95%: [-329,845.21, -274,867.94] đ. Kết luận: tốt hơn có ý nghĩa.
- **3. Chi tiêu thất thường có outlier (Volatile/Outlier) — E vs D, MAE_end:** Cải thiện: 20.86%; Win Rate: 96.7% (30 seed); hiệu trung bình E - tham chiếu: -587,893.83 đ; CI 95%: [-632,781.97, -523,442.14] đ. Kết luận: tốt hơn có ý nghĩa.
- **3. Chi tiêu thất thường có outlier (Volatile/Outlier) — E vs D, RMSE_daily:** Cải thiện: 20.93%; Win Rate: 96.7% (30 seed); hiệu trung bình E - tham chiếu: -582,520.31 đ; CI 95%: [-638,712.10, -486,526.48] đ. Kết luận: tốt hơn có ý nghĩa.
- **3. Chi tiêu thất thường có outlier (Volatile/Outlier) — F vs A, MAE_daily:** Cải thiện: 36.69%; Win Rate: 100.0% (30 seed); hiệu trung bình F - tham chiếu: -659,630.66 đ; CI 95%: [-660,986.96, -658,244.69] đ. Kết luận: tốt hơn có ý nghĩa.
- **3. Chi tiêu thất thường có outlier (Volatile/Outlier) — F vs A, MAE_end:** Cải thiện: 32.93%; Win Rate: 100.0% (30 seed); hiệu trung bình F - tham chiếu: -1,108,016.43 đ; CI 95%: [-1,110,180.48, -1,105,935.16] đ. Kết luận: tốt hơn có ý nghĩa.
- **3. Chi tiêu thất thường có outlier (Volatile/Outlier) — F vs A, RMSE_daily:** Cải thiện: 12.88%; Win Rate: 100.0% (30 seed); hiệu trung bình F - tham chiếu: -311,566.38 đ; CI 95%: [-314,304.67, -308,406.86] đ. Kết luận: tốt hơn có ý nghĩa.
- **3. Chi tiêu thất thường có outlier (Volatile/Outlier) — D vs F, MAE_daily:** Cải thiện: -25.64%; Win Rate: 0.0% (30 seed); hiệu trung bình D - tham chiếu: 291,805.78 đ; CI 95%: [281,403.79, 301,801.26] đ. Kết luận: kém hơn.
- **3. Chi tiêu thất thường có outlier (Volatile/Outlier) — D vs F, MAE_end:** Cải thiện: -24.87%; Win Rate: 0.0% (30 seed); hiệu trung bình D - tham chiếu: 561,281.29 đ; CI 95%: [543,034.72, 578,607.21] đ. Kết luận: kém hơn.
- **3. Chi tiêu thất thường có outlier (Volatile/Outlier) — D vs F, RMSE_daily:** Cải thiện: -32.07%; Win Rate: 0.0% (30 seed); hiệu trung bình D - tham chiếu: 675,709.66 đ; CI 95%: [662,903.02, 688,121.19] đ. Kết luận: kém hơn.
- **4. Chi nhiều cuối tuần — D vs A, MAE_daily:** Cải thiện: -116.27%; Win Rate: 0.0% (30 seed); hiệu trung bình D - tham chiếu: 181,912.40 đ; CI 95%: [177,871.49, 185,695.40] đ. Kết luận: kém hơn.
- **4. Chi nhiều cuối tuần — D vs A, MAE_end:** Cải thiện: -174.29%; Win Rate: 0.0% (30 seed); hiệu trung bình D - tham chiếu: 378,483.13 đ; CI 95%: [369,588.98, 386,848.92] đ. Kết luận: kém hơn.
- **4. Chi nhiều cuối tuần — D vs A, RMSE_daily:** Cải thiện: -111.19%; Win Rate: 0.0% (30 seed); hiệu trung bình D - tham chiếu: 214,256.75 đ; CI 95%: [209,362.85, 219,005.90] đ. Kết luận: kém hơn.
- **4. Chi nhiều cuối tuần — D vs B, MAE_daily:** Cải thiện: -116.27%; Win Rate: 0.0% (30 seed); hiệu trung bình D - tham chiếu: 181,912.40 đ; CI 95%: [177,871.49, 185,695.40] đ. Kết luận: kém hơn.
- **4. Chi nhiều cuối tuần — D vs B, MAE_end:** Cải thiện: -174.29%; Win Rate: 0.0% (30 seed); hiệu trung bình D - tham chiếu: 378,483.13 đ; CI 95%: [369,588.98, 386,848.92] đ. Kết luận: kém hơn.
- **4. Chi nhiều cuối tuần — D vs B, RMSE_daily:** Cải thiện: -111.19%; Win Rate: 0.0% (30 seed); hiệu trung bình D - tham chiếu: 214,256.75 đ; CI 95%: [209,362.85, 219,005.90] đ. Kết luận: kém hơn.
- **4. Chi nhiều cuối tuần — D vs C, MAE_daily:** Cải thiện: 0.00%; Win Rate: 0.0% (30 seed); hiệu trung bình D - tham chiếu: 0.00 đ; CI 95%: [0.00, 0.00] đ. Kết luận: chưa kết luận được.
- **4. Chi nhiều cuối tuần — D vs C, MAE_end:** Cải thiện: 0.00%; Win Rate: 0.0% (30 seed); hiệu trung bình D - tham chiếu: 0.00 đ; CI 95%: [0.00, 0.00] đ. Kết luận: chưa kết luận được.
- **4. Chi nhiều cuối tuần — D vs C, RMSE_daily:** Cải thiện: 0.00%; Win Rate: 0.0% (30 seed); hiệu trung bình D - tham chiếu: 0.00 đ; CI 95%: [0.00, 0.00] đ. Kết luận: chưa kết luận được.
- **4. Chi nhiều cuối tuần — E vs A, MAE_daily:** Cải thiện: -3.53%; Win Rate: 33.3% (30 seed); hiệu trung bình E - tham chiếu: 5,526.86 đ; CI 95%: [1,379.39, 10,189.81] đ. Kết luận: kém hơn.
- **4. Chi nhiều cuối tuần — E vs A, MAE_end:** Cải thiện: -4.54%; Win Rate: 36.7% (30 seed); hiệu trung bình E - tham chiếu: 9,849.46 đ; CI 95%: [347.74, 20,590.00] đ. Kết luận: kém hơn.
- **4. Chi nhiều cuối tuần — E vs A, RMSE_daily:** Cải thiện: -10.34%; Win Rate: 26.7% (30 seed); hiệu trung bình E - tham chiếu: 19,925.27 đ; CI 95%: [11,112.95, 29,590.37] đ. Kết luận: kém hơn.
- **4. Chi nhiều cuối tuần — E vs D, MAE_daily:** Cải thiện: 52.13%; Win Rate: 100.0% (30 seed); hiệu trung bình E - tham chiếu: -176,385.54 đ; CI 95%: [-180,540.92, -171,892.77] đ. Kết luận: tốt hơn có ý nghĩa.
- **4. Chi nhiều cuối tuần — E vs D, MAE_end:** Cải thiện: 61.89%; Win Rate: 100.0% (30 seed); hiệu trung bình E - tham chiếu: -368,633.67 đ; CI 95%: [-377,944.06, -358,781.90] đ. Kết luận: tốt hơn có ý nghĩa.
- **4. Chi nhiều cuối tuần — E vs D, RMSE_daily:** Cải thiện: 47.75%; Win Rate: 100.0% (30 seed); hiệu trung bình E - tham chiếu: -194,331.48 đ; CI 95%: [-203,356.50, -184,501.26] đ. Kết luận: tốt hơn có ý nghĩa.
- **4. Chi nhiều cuối tuần — F vs A, MAE_daily:** Cải thiện: 46.17%; Win Rate: 100.0% (30 seed); hiệu trung bình F - tham chiếu: -72,234.88 đ; CI 95%: [-75,777.18, -68,837.40] đ. Kết luận: tốt hơn có ý nghĩa.
- **4. Chi nhiều cuối tuần — F vs A, MAE_end:** Cải thiện: 39.20%; Win Rate: 100.0% (30 seed); hiệu trung bình F - tham chiếu: -85,127.82 đ; CI 95%: [-93,303.44, -76,293.67] đ. Kết luận: tốt hơn có ý nghĩa.
- **4. Chi nhiều cuối tuần — F vs A, RMSE_daily:** Cải thiện: 42.78%; Win Rate: 100.0% (30 seed); hiệu trung bình F - tham chiếu: -82,434.13 đ; CI 95%: [-86,580.93, -78,307.82] đ. Kết luận: tốt hơn có ý nghĩa.
- **4. Chi nhiều cuối tuần — D vs F, MAE_daily:** Cải thiện: -301.78%; Win Rate: 0.0% (30 seed); hiệu trung bình D - tham chiếu: 254,147.28 đ; CI 95%: [248,395.62, 259,628.65] đ. Kết luận: kém hơn.
- **4. Chi nhiều cuối tuần — D vs F, MAE_end:** Cải thiện: -351.14%; Win Rate: 0.0% (30 seed); hiệu trung bình D - tham chiếu: 463,610.95 đ; CI 95%: [453,064.50, 474,207.50] đ. Kết luận: kém hơn.
- **4. Chi nhiều cuối tuần — D vs F, RMSE_daily:** Cải thiện: -269.09%; Win Rate: 0.0% (30 seed); hiệu trung bình D - tham chiếu: 296,690.88 đ; CI 95%: [289,640.63, 303,551.60] đ. Kết luận: kém hơn.
- **5. Thay đổi thói quen giữa chừng — D vs A, MAE_daily:** Cải thiện: 48.65%; Win Rate: 100.0% (30 seed); hiệu trung bình D - tham chiếu: -299,254.93 đ; CI 95%: [-305,253.59, -293,199.48] đ. Kết luận: tốt hơn có ý nghĩa.
- **5. Thay đổi thói quen giữa chừng — D vs A, MAE_end:** Cải thiện: 44.73%; Win Rate: 100.0% (30 seed); hiệu trung bình D - tham chiếu: -577,598.74 đ; CI 95%: [-590,140.90, -565,595.50] đ. Kết luận: tốt hơn có ý nghĩa.
- **5. Thay đổi thói quen giữa chừng — D vs A, RMSE_daily:** Cải thiện: 38.59%; Win Rate: 100.0% (30 seed); hiệu trung bình D - tham chiếu: -537,978.45 đ; CI 95%: [-545,929.84, -529,195.20] đ. Kết luận: tốt hơn có ý nghĩa.
- **5. Thay đổi thói quen giữa chừng — D vs B, MAE_daily:** Cải thiện: 48.70%; Win Rate: 100.0% (30 seed); hiệu trung bình D - tham chiếu: -299,748.06 đ; CI 95%: [-305,748.55, -293,716.35] đ. Kết luận: tốt hơn có ý nghĩa.
- **5. Thay đổi thói quen giữa chừng — D vs B, MAE_end:** Cải thiện: 44.77%; Win Rate: 100.0% (30 seed); hiệu trung bình D - tham chiếu: -578,563.29 đ; CI 95%: [-591,100.33, -566,551.82] đ. Kết luận: tốt hơn có ý nghĩa.
- **5. Thay đổi thói quen giữa chừng — D vs B, RMSE_daily:** Cải thiện: 38.66%; Win Rate: 100.0% (30 seed); hiệu trung bình D - tham chiếu: -539,562.59 đ; CI 95%: [-547,509.81, -530,855.79] đ. Kết luận: tốt hơn có ý nghĩa.
- **5. Thay đổi thói quen giữa chừng — D vs C, MAE_daily:** Cải thiện: -1.28%; Win Rate: 0.0% (30 seed); hiệu trung bình D - tham chiếu: 3,977.83 đ; CI 95%: [3,549.43, 4,435.20] đ. Kết luận: kém hơn.
- **5. Thay đổi thói quen giữa chừng — D vs C, MAE_end:** Cải thiện: -1.09%; Win Rate: 0.0% (30 seed); hiệu trung bình D - tham chiếu: 7,699.47 đ; CI 95%: [6,878.27, 8,579.56] đ. Kết luận: kém hơn.
- **5. Thay đổi thói quen giữa chừng — D vs C, RMSE_daily:** Cải thiện: -0.94%; Win Rate: 0.0% (30 seed); hiệu trung bình D - tham chiếu: 7,977.10 đ; CI 95%: [7,228.71, 8,749.86] đ. Kết luận: kém hơn.
- **5. Thay đổi thói quen giữa chừng — E vs A, MAE_daily:** Cải thiện: 55.50%; Win Rate: 100.0% (30 seed); hiệu trung bình E - tham chiếu: -341,386.94 đ; CI 95%: [-347,156.79, -334,882.82] đ. Kết luận: tốt hơn có ý nghĩa.
- **5. Thay đổi thói quen giữa chừng — E vs A, MAE_end:** Cải thiện: 51.24%; Win Rate: 100.0% (30 seed); hiệu trung bình E - tham chiếu: -661,611.20 đ; CI 95%: [-672,419.73, -649,521.04] đ. Kết luận: tốt hơn có ý nghĩa.
- **5. Thay đổi thói quen giữa chừng — E vs A, RMSE_daily:** Cải thiện: 41.46%; Win Rate: 100.0% (30 seed); hiệu trung bình E - tham chiếu: -577,985.21 đ; CI 95%: [-585,817.03, -569,919.30] đ. Kết luận: tốt hơn có ý nghĩa.
- **5. Thay đổi thói quen giữa chừng — E vs D, MAE_daily:** Cải thiện: 13.34%; Win Rate: 100.0% (30 seed); hiệu trung bình E - tham chiếu: -42,132.01 đ; CI 95%: [-47,309.98, -36,733.95] đ. Kết luận: tốt hơn có ý nghĩa.
- **5. Thay đổi thói quen giữa chừng — E vs D, MAE_end:** Cải thiện: 11.77%; Win Rate: 100.0% (30 seed); hiệu trung bình E - tham chiếu: -84,012.45 đ; CI 95%: [-94,141.27, -73,910.83] đ. Kết luận: tốt hơn có ý nghĩa.
- **5. Thay đổi thói quen giữa chừng — E vs D, RMSE_daily:** Cải thiện: 4.67%; Win Rate: 100.0% (30 seed); hiệu trung bình E - tham chiếu: -40,006.77 đ; CI 95%: [-46,426.59, -33,679.64] đ. Kết luận: tốt hơn có ý nghĩa.
- **5. Thay đổi thói quen giữa chừng — F vs A, MAE_daily:** Cải thiện: -0.52%; Win Rate: 3.3% (30 seed); hiệu trung bình F - tham chiếu: 3,228.78 đ; CI 95%: [2,468.66, 4,017.93] đ. Kết luận: kém hơn.
- **5. Thay đổi thói quen giữa chừng — F vs A, MAE_end:** Cải thiện: -0.60%; Win Rate: 0.0% (30 seed); hiệu trung bình F - tham chiếu: 7,730.79 đ; CI 95%: [6,325.66, 9,147.15] đ. Kết luận: kém hơn.
- **5. Thay đổi thói quen giữa chừng — F vs A, RMSE_daily:** Cải thiện: -0.46%; Win Rate: 0.0% (30 seed); hiệu trung bình F - tham chiếu: 6,346.07 đ; CI 95%: [5,202.44, 7,510.06] đ. Kết luận: kém hơn.
- **5. Thay đổi thói quen giữa chừng — D vs F, MAE_daily:** Cải thiện: 48.92%; Win Rate: 100.0% (30 seed); hiệu trung bình D - tham chiếu: -302,483.71 đ; CI 95%: [-308,950.86, -296,060.95] đ. Kết luận: tốt hơn có ý nghĩa.
- **5. Thay đổi thói quen giữa chừng — D vs F, MAE_end:** Cải thiện: 45.06%; Win Rate: 100.0% (30 seed); hiệu trung bình D - tham chiếu: -585,329.54 đ; CI 95%: [-598,447.22, -572,664.44] đ. Kết luận: tốt hơn có ý nghĩa.
- **5. Thay đổi thói quen giữa chừng — D vs F, RMSE_daily:** Cải thiện: 38.87%; Win Rate: 100.0% (30 seed); hiệu trung bình D - tham chiếu: -544,324.52 đ; CI 95%: [-552,651.82, -535,317.26] đ. Kết luận: tốt hơn có ý nghĩa.
- **6. Chi tiêu thưa — D vs A, MAE_daily:** Cải thiện: -47.15%; Win Rate: 0.0% (30 seed); hiệu trung bình D - tham chiếu: 282,737.95 đ; CI 95%: [247,671.30, 319,021.90] đ. Kết luận: kém hơn.
- **6. Chi tiêu thưa — D vs A, MAE_end:** Cải thiện: -67.16%; Win Rate: 0.0% (30 seed); hiệu trung bình D - tham chiếu: 635,657.97 đ; CI 95%: [561,034.95, 716,255.03] đ. Kết luận: kém hơn.
- **6. Chi tiêu thưa — D vs A, RMSE_daily:** Cải thiện: -56.54%; Win Rate: 0.0% (30 seed); hiệu trung bình D - tham chiếu: 443,666.01 đ; CI 95%: [399,825.73, 493,318.73] đ. Kết luận: kém hơn.
- **6. Chi tiêu thưa — D vs B, MAE_daily:** Cải thiện: -46.74%; Win Rate: 0.0% (30 seed); hiệu trung bình D - tham chiếu: 281,043.39 đ; CI 95%: [245,715.42, 317,708.11] đ. Kết luận: kém hơn.
- **6. Chi tiêu thưa — D vs B, MAE_end:** Cải thiện: -66.51%; Win Rate: 0.0% (30 seed); hiệu trung bình D - tham chiếu: 631,917.90 đ; CI 95%: [557,786.49, 713,102.39] đ. Kết luận: kém hơn.
- **6. Chi tiêu thưa — D vs B, RMSE_daily:** Cải thiện: -56.02%; Win Rate: 0.0% (30 seed); hiệu trung bình D - tham chiếu: 441,032.15 đ; CI 95%: [396,502.70, 491,016.09] đ. Kết luận: kém hơn.
- **6. Chi tiêu thưa — D vs C, MAE_daily:** Cải thiện: 0.06%; Win Rate: 40.0% (30 seed); hiệu trung bình D - tham chiếu: -570.97 đ; CI 95%: [-1,544.43, 297.95] đ. Kết luận: chưa kết luận được.
- **6. Chi tiêu thưa — D vs C, MAE_end:** Cải thiện: 0.06%; Win Rate: 43.3% (30 seed); hiệu trung bình D - tham chiếu: -880.96 đ; CI 95%: [-3,464.06, 1,544.01] đ. Kết luận: chưa kết luận được.
- **6. Chi tiêu thưa — D vs C, RMSE_daily:** Cải thiện: 0.08%; Win Rate: 40.0% (30 seed); hiệu trung bình D - tham chiếu: -935.82 đ; CI 95%: [-2,485.53, 453.54] đ. Kết luận: chưa kết luận được.
- **6. Chi tiêu thưa — E vs A, MAE_daily:** Cải thiện: -62.99%; Win Rate: 0.0% (30 seed); hiệu trung bình E - tham chiếu: 377,696.47 đ; CI 95%: [309,446.86, 451,849.14] đ. Kết luận: kém hơn.
- **6. Chi tiêu thưa — E vs A, MAE_end:** Cải thiện: -86.84%; Win Rate: 0.0% (30 seed); hiệu trung bình E - tham chiếu: 821,857.42 đ; CI 95%: [682,282.74, 974,699.02] đ. Kết luận: kém hơn.
- **6. Chi tiêu thưa — E vs A, RMSE_daily:** Cải thiện: -86.66%; Win Rate: 0.0% (30 seed); hiệu trung bình E - tham chiếu: 680,046.66 đ; CI 95%: [568,043.75, 797,928.84] đ. Kết luận: kém hơn.
- **6. Chi tiêu thưa — E vs D, MAE_daily:** Cải thiện: -10.76%; Win Rate: 36.7% (30 seed); hiệu trung bình E - tham chiếu: 94,958.52 đ; CI 95%: [32,769.72, 164,818.05] đ. Kết luận: kém hơn.
- **6. Chi tiêu thưa — E vs D, MAE_end:** Cải thiện: -11.77%; Win Rate: 36.7% (30 seed); hiệu trung bình E - tham chiếu: 186,199.45 đ; CI 95%: [53,131.40, 332,545.36] đ. Kết luận: kém hơn.
- **6. Chi tiêu thưa — E vs D, RMSE_daily:** Cải thiện: -19.24%; Win Rate: 13.3% (30 seed); hiệu trung bình E - tham chiếu: 236,380.65 đ; CI 95%: [137,887.55, 337,217.61] đ. Kết luận: kém hơn.
- **6. Chi tiêu thưa — F vs A, MAE_daily:** Cải thiện: -0.55%; Win Rate: 40.0% (30 seed); hiệu trung bình F - tham chiếu: 3,324.33 đ; CI 95%: [-397.88, 7,074.38] đ. Kết luận: chưa kết luận được.
- **6. Chi tiêu thưa — F vs A, MAE_end:** Cải thiện: -1.16%; Win Rate: 36.7% (30 seed); hiệu trung bình F - tham chiếu: 10,960.09 đ; CI 95%: [2,641.18, 19,802.77] đ. Kết luận: kém hơn.
- **6. Chi tiêu thưa — F vs A, RMSE_daily:** Cải thiện: -0.75%; Win Rate: 36.7% (30 seed); hiệu trung bình F - tham chiếu: 5,907.89 đ; CI 95%: [1,446.79, 10,542.39] đ. Kết luận: kém hơn.
- **6. Chi tiêu thưa — D vs F, MAE_daily:** Cải thiện: -46.34%; Win Rate: 3.3% (30 seed); hiệu trung bình D - tham chiếu: 279,413.62 đ; CI 95%: [242,243.58, 317,299.64] đ. Kết luận: kém hơn.
- **6. Chi tiêu thưa — D vs F, MAE_end:** Cải thiện: -65.25%; Win Rate: 0.0% (30 seed); hiệu trung bình D - tham chiếu: 624,697.87 đ; CI 95%: [547,193.66, 710,212.77] đ. Kết luận: kém hơn.
- **6. Chi tiêu thưa — D vs F, RMSE_daily:** Cải thiện: -55.37%; Win Rate: 0.0% (30 seed); hiệu trung bình D - tham chiếu: 437,758.12 đ; CI 95%: [392,108.68, 488,229.91] đ. Kết luận: kém hơn.

### 6.2. Các giới hạn còn lại (Limitations):

- Chỉ có dữ liệu mô phỏng trong lần chạy này, chưa có kiểm chứng trên dữ liệu thực.
- Có 6 kịch bản mô phỏng trong lần chạy này; kết quả chỉ phản ánh các phân phối được mô phỏng, không bảo đảm khái quát cho hành vi chi tiêu khác.
- Các kịch bản mô phỏng hiện có chưa mô hình hóa ngày lễ/Tết; chỉ kịch bản weekend_spending mô hình hóa khác biệt cuối tuần.
- Các cửa sổ chồng lấn không làm tăng số đơn vị độc lập; CI theo seed chỉ phản ánh bất định giữa các seed dưới thiết kế hiện tại.
- Phân tích độ nhạy chỉ bao gồm các alpha [0.1, 0.2, 0.3, 0.5]; đây là phân tích nhạy của D, không dùng để chọn lại cấu hình E từ tập kiểm tra.
- E vẫn có MAE ngày cao hơn A ở chuỗi ổn định. Việc chọn ứng viên trên cửa sổ 60 ngày hữu hạn có chi phí chọn tham số và phương sai ước lượng alpha; đây là giải thích khả dĩ, không phải bằng chứng nhân quả. Không điều chỉnh lại thuật toán theo kết quả test này.

## 7. Phát hiện thiếu hụt tiền

CRITICAL ở đây là có số dư âm trong step 1..30. Precision = TP/(TP+FP), Recall = TP/(TP+FN); N/A khi mẫu số bằng 0. Timing = ngày âm đầu tiên dự báo - ngày âm đầu tiên thực tế (âm: sớm, dương: muộn), chỉ tính cho TP; Lead = số ngày từ origin đến ngày âm thực tế của TP. Các thống kê theo origin là mô tả, không coi cửa sổ chồng lấn là mẫu độc lập.

Cohort risk dùng số dư gốc; cohort stress đặt số dư tại mỗi origin về 1.000.000đ và giữ nguyên gia số tiền thực tế/tương lai. Stress là tình huống giả định có kiểm soát, không phải kết quả trên số dư quan sát. Already-negative đếm origin đã âm. Không gộp hai cohort.

| Kịch bản | Nhánh | Cohort | TP | FP | FN | TN | Precision | Recall | Timing (ngày) | Lead (ngày) | Số TP | Sớm | Muộn | Already-negative |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| stable_noise | arm_A | risk | 0 | 0 | 0 | 1200 | N/A | N/A | N/A | N/A | 0 | 0 | 0 | 0 |
| stable_noise | arm_A | stress | 894 | 6 | 1 | 299 | 0.993 | 0.999 | -0.049 | 5.274 | 894 | 77 | 32 | 0 |
| stable_noise | arm_B | risk | 0 | 0 | 0 | 1200 | N/A | N/A | N/A | N/A | 0 | 0 | 0 | 0 |
| stable_noise | arm_B | stress | 894 | 6 | 1 | 299 | 0.993 | 0.999 | -0.049 | 5.274 | 894 | 77 | 32 | 0 |
| stable_noise | arm_C | risk | 0 | 0 | 0 | 1200 | N/A | N/A | N/A | N/A | 0 | 0 | 0 | 0 |
| stable_noise | arm_C | stress | 888 | 4 | 7 | 301 | 0.996 | 0.992 | 0.012 | 5.264 | 888 | 69 | 80 | 0 |
| stable_noise | arm_D | risk | 0 | 0 | 0 | 1200 | N/A | N/A | N/A | N/A | 0 | 0 | 0 | 0 |
| stable_noise | arm_D | stress | 888 | 4 | 7 | 301 | 0.996 | 0.992 | 0.012 | 5.264 | 888 | 69 | 80 | 0 |
| stable_noise | arm_E | risk | 0 | 0 | 0 | 1200 | N/A | N/A | N/A | N/A | 0 | 0 | 0 | 0 |
| stable_noise | arm_E | stress | 893 | 5 | 2 | 300 | 0.994 | 0.998 | -0.031 | 5.272 | 893 | 75 | 46 | 0 |
| stable_noise | arm_F | risk | 0 | 0 | 0 | 1200 | N/A | N/A | N/A | N/A | 0 | 0 | 0 | 0 |
| stable_noise | arm_F | stress | 894 | 6 | 1 | 299 | 0.993 | 0.999 | -0.048 | 5.274 | 894 | 77 | 33 | 0 |
| upward_trend | arm_A | risk | 0 | 0 | 0 | 1200 | N/A | N/A | N/A | N/A | 0 | 0 | 0 | 0 |
| upward_trend | arm_A | stress | 902 | 0 | 33 | 265 | 1.000 | 0.965 | 0.211 | 4.615 | 902 | 3 | 185 | 0 |
| upward_trend | arm_B | risk | 0 | 0 | 0 | 1200 | N/A | N/A | N/A | N/A | 0 | 0 | 0 | 0 |
| upward_trend | arm_B | stress | 902 | 0 | 33 | 265 | 1.000 | 0.965 | 0.211 | 4.615 | 902 | 3 | 185 | 0 |
| upward_trend | arm_C | risk | 0 | 0 | 0 | 1200 | N/A | N/A | N/A | N/A | 0 | 0 | 0 | 0 |
| upward_trend | arm_C | stress | 923 | 7 | 12 | 258 | 0.992 | 0.987 | 0.061 | 4.665 | 923 | 28 | 84 | 0 |
| upward_trend | arm_D | risk | 0 | 0 | 0 | 1200 | N/A | N/A | N/A | N/A | 0 | 0 | 0 | 0 |
| upward_trend | arm_D | stress | 923 | 7 | 12 | 258 | 0.992 | 0.987 | 0.061 | 4.665 | 923 | 28 | 84 | 0 |
| upward_trend | arm_E | risk | 0 | 0 | 0 | 1200 | N/A | N/A | N/A | N/A | 0 | 0 | 0 | 0 |
| upward_trend | arm_E | stress | 922 | 4 | 13 | 261 | 0.996 | 0.986 | 0.088 | 4.663 | 922 | 24 | 104 | 0 |
| upward_trend | arm_F | risk | 0 | 0 | 0 | 1200 | N/A | N/A | N/A | N/A | 0 | 0 | 0 | 0 |
| upward_trend | arm_F | stress | 902 | 0 | 33 | 265 | 1.000 | 0.965 | 0.213 | 4.615 | 902 | 3 | 187 | 0 |
| volatile_outliers | arm_A | risk | 0 | 0 | 0 | 1200 | N/A | N/A | N/A | N/A | 0 | 0 | 0 | 0 |
| volatile_outliers | arm_A | stress | 865 | 35 | 30 | 270 | 0.961 | 0.966 | -1.301 | 5.645 | 865 | 399 | 14 | 0 |
| volatile_outliers | arm_B | risk | 0 | 0 | 0 | 1200 | N/A | N/A | N/A | N/A | 0 | 0 | 0 | 0 |
| volatile_outliers | arm_B | stress | 865 | 35 | 30 | 270 | 0.961 | 0.966 | -0.657 | 5.645 | 865 | 341 | 17 | 0 |
| volatile_outliers | arm_C | risk | 0 | 0 | 0 | 1200 | N/A | N/A | N/A | N/A | 0 | 0 | 0 | 0 |
| volatile_outliers | arm_C | stress | 860 | 20 | 35 | 285 | 0.977 | 0.961 | -0.815 | 5.636 | 860 | 315 | 81 | 0 |
| volatile_outliers | arm_D | risk | 0 | 0 | 0 | 1200 | N/A | N/A | N/A | N/A | 0 | 0 | 0 | 0 |
| volatile_outliers | arm_D | stress | 859 | 16 | 36 | 289 | 0.982 | 0.960 | -0.428 | 5.633 | 859 | 292 | 89 | 0 |
| volatile_outliers | arm_E | risk | 0 | 0 | 0 | 1200 | N/A | N/A | N/A | N/A | 0 | 0 | 0 | 0 |
| volatile_outliers | arm_E | stress | 863 | 34 | 32 | 271 | 0.962 | 0.964 | -0.319 | 5.638 | 863 | 252 | 52 | 0 |
| volatile_outliers | arm_F | risk | 0 | 0 | 0 | 1200 | N/A | N/A | N/A | N/A | 0 | 0 | 0 | 0 |
| volatile_outliers | arm_F | stress | 865 | 35 | 30 | 270 | 0.961 | 0.966 | -0.632 | 5.645 | 865 | 332 | 18 | 0 |
| weekend_spending | arm_A | risk | 0 | 0 | 0 | 1200 | N/A | N/A | N/A | N/A | 0 | 0 | 0 | 0 |
| weekend_spending | arm_A | stress | 898 | 3 | 16 | 283 | 0.997 | 0.982 | 0.249 | 4.963 | 898 | 31 | 255 | 0 |
| weekend_spending | arm_B | risk | 0 | 0 | 0 | 1200 | N/A | N/A | N/A | N/A | 0 | 0 | 0 | 0 |
| weekend_spending | arm_B | stress | 898 | 3 | 16 | 283 | 0.997 | 0.982 | 0.249 | 4.963 | 898 | 31 | 255 | 0 |
| weekend_spending | arm_C | risk | 0 | 0 | 0 | 1200 | N/A | N/A | N/A | N/A | 0 | 0 | 0 | 0 |
| weekend_spending | arm_C | stress | 908 | 15 | 6 | 271 | 0.984 | 0.993 | -0.148 | 4.975 | 908 | 170 | 55 | 0 |
| weekend_spending | arm_D | risk | 0 | 0 | 0 | 1200 | N/A | N/A | N/A | N/A | 0 | 0 | 0 | 0 |
| weekend_spending | arm_D | stress | 908 | 15 | 6 | 271 | 0.984 | 0.993 | -0.148 | 4.975 | 908 | 170 | 55 | 0 |
| weekend_spending | arm_E | risk | 0 | 0 | 0 | 1200 | N/A | N/A | N/A | N/A | 0 | 0 | 0 | 0 |
| weekend_spending | arm_E | stress | 899 | 4 | 15 | 282 | 0.996 | 0.984 | 0.230 | 4.964 | 899 | 36 | 245 | 0 |
| weekend_spending | arm_F | risk | 0 | 0 | 0 | 1200 | N/A | N/A | N/A | N/A | 0 | 0 | 0 | 0 |
| weekend_spending | arm_F | stress | 908 | 12 | 6 | 274 | 0.987 | 0.993 | -0.013 | 4.975 | 908 | 120 | 121 | 0 |
| habit_shift | arm_A | risk | 0 | 0 | 0 | 1200 | N/A | N/A | N/A | N/A | 0 | 0 | 0 | 0 |
| habit_shift | arm_A | stress | 944 | 5 | 36 | 215 | 0.995 | 0.963 | 0.326 | 4.057 | 944 | 63 | 202 | 0 |
| habit_shift | arm_B | risk | 0 | 0 | 0 | 1200 | N/A | N/A | N/A | N/A | 0 | 0 | 0 | 0 |
| habit_shift | arm_B | stress | 944 | 5 | 36 | 215 | 0.995 | 0.963 | 0.326 | 4.057 | 944 | 63 | 202 | 0 |
| habit_shift | arm_C | risk | 0 | 0 | 0 | 1200 | N/A | N/A | N/A | N/A | 0 | 0 | 0 | 0 |
| habit_shift | arm_C | stress | 939 | 4 | 41 | 216 | 0.996 | 0.958 | 0.007 | 4.026 | 939 | 81 | 85 | 0 |
| habit_shift | arm_D | risk | 0 | 0 | 0 | 1200 | N/A | N/A | N/A | N/A | 0 | 0 | 0 | 0 |
| habit_shift | arm_D | stress | 939 | 4 | 41 | 216 | 0.996 | 0.958 | 0.007 | 4.026 | 939 | 81 | 85 | 0 |
| habit_shift | arm_E | risk | 0 | 0 | 0 | 1200 | N/A | N/A | N/A | N/A | 0 | 0 | 0 | 0 |
| habit_shift | arm_E | stress | 941 | 3 | 39 | 217 | 0.997 | 0.960 | -0.027 | 4.039 | 941 | 80 | 61 | 0 |
| habit_shift | arm_F | risk | 0 | 0 | 0 | 1200 | N/A | N/A | N/A | N/A | 0 | 0 | 0 | 0 |
| habit_shift | arm_F | stress | 943 | 6 | 37 | 214 | 0.994 | 0.962 | 0.320 | 4.051 | 943 | 63 | 197 | 0 |
| sparse_spending | arm_A | risk | 0 | 0 | 0 | 1200 | N/A | N/A | N/A | N/A | 0 | 0 | 0 | 0 |
| sparse_spending | arm_A | stress | 626 | 82 | 72 | 420 | 0.884 | 0.897 | 0.286 | 4.773 | 626 | 18 | 70 | 0 |
| sparse_spending | arm_B | risk | 0 | 0 | 0 | 1200 | N/A | N/A | N/A | N/A | 0 | 0 | 0 | 0 |
| sparse_spending | arm_B | stress | 626 | 81 | 72 | 421 | 0.885 | 0.897 | 0.288 | 4.773 | 626 | 18 | 70 | 0 |
| sparse_spending | arm_C | risk | 0 | 0 | 0 | 1200 | N/A | N/A | N/A | N/A | 0 | 0 | 0 | 0 |
| sparse_spending | arm_C | stress | 622 | 78 | 76 | 424 | 0.889 | 0.891 | -0.027 | 4.772 | 622 | 51 | 50 | 0 |
| sparse_spending | arm_D | risk | 0 | 0 | 0 | 1200 | N/A | N/A | N/A | N/A | 0 | 0 | 0 | 0 |
| sparse_spending | arm_D | stress | 621 | 78 | 77 | 424 | 0.888 | 0.890 | -0.027 | 4.765 | 621 | 50 | 50 | 0 |
| sparse_spending | arm_E | risk | 0 | 0 | 0 | 1200 | N/A | N/A | N/A | N/A | 0 | 0 | 0 | 0 |
| sparse_spending | arm_E | stress | 631 | 88 | 67 | 414 | 0.878 | 0.904 | 0.006 | 4.816 | 631 | 55 | 58 | 0 |
| sparse_spending | arm_F | risk | 0 | 0 | 0 | 1200 | N/A | N/A | N/A | N/A | 0 | 0 | 0 | 0 |
| sparse_spending | arm_F | stress | 621 | 81 | 77 | 421 | 0.885 | 0.890 | 0.253 | 4.763 | 621 | 16 | 64 | 0 |

## 8. Độ phủ của dải dự báo

Tỷ lệ số dư mô phỏng nằm trong dải 80% và 95%, lấy trung bình step 1..30 và riêng step 30. Độ rộng dải là z·√(h·s² + h²·s_w²·c), với s là độ lệch chuẩn chi ngày thô, s_w là độ lệch chuẩn sau winsorize và c là tổng bình phương trọng số của bộ ước lượng. Công thức không có hệ số hiệu chỉnh theo dữ liệu; cách chọn s thô cho phần nhiễu tương lai được chốt trên seed phát triển.

| Kịch bản | Nhánh | Số cửa sổ | Phủ 80% | Phủ 80% ngày 30 | Phủ 95% | Phủ 95% ngày 30 |
|---|---|---:|---:|---:|---:|---:|
| stable_noise | arm_A | 1200 | 80.8% | 81.3% | 95.8% | 96.8% |
| stable_noise | arm_B | 1200 | 80.8% | 81.3% | 95.8% | 96.8% |
| stable_noise | arm_C | 1200 | 79.9% | 80.8% | 95.0% | 95.4% |
| stable_noise | arm_D | 1200 | 79.9% | 80.8% | 95.0% | 95.4% |
| stable_noise | arm_E | 1200 | 79.5% | 79.8% | 94.8% | 95.2% |
| upward_trend | arm_A | 1200 | 17.1% | 0.0% | 31.6% | 0.8% |
| upward_trend | arm_B | 1200 | 17.1% | 0.0% | 31.5% | 0.8% |
| upward_trend | arm_C | 1200 | 73.6% | 59.6% | 91.3% | 83.9% |
| upward_trend | arm_D | 1200 | 73.5% | 59.6% | 91.2% | 83.7% |
| upward_trend | arm_E | 1200 | 56.7% | 37.5% | 77.0% | 58.1% |
| volatile_outliers | arm_A | 1200 | 85.7% | 77.5% | 87.6% | 77.5% |
| volatile_outliers | arm_B | 1200 | 84.8% | 77.4% | 87.6% | 77.5% |
| volatile_outliers | arm_C | 1200 | 78.8% | 70.0% | 80.8% | 70.0% |
| volatile_outliers | arm_D | 1200 | 79.2% | 69.7% | 85.2% | 72.4% |
| volatile_outliers | arm_E | 1200 | 84.7% | 76.9% | 87.4% | 77.3% |
| weekend_spending | arm_A | 1200 | 97.6% | 100.0% | 100.0% | 100.0% |
| weekend_spending | arm_B | 1200 | 97.6% | 100.0% | 100.0% | 100.0% |
| weekend_spending | arm_C | 1200 | 96.4% | 100.0% | 100.0% | 100.0% |
| weekend_spending | arm_D | 1200 | 96.4% | 100.0% | 100.0% | 100.0% |
| weekend_spending | arm_E | 1200 | 98.2% | 100.0% | 100.0% | 100.0% |
| habit_shift | arm_A | 1200 | 62.8% | 57.2% | 76.9% | 70.2% |
| habit_shift | arm_B | 1200 | 62.8% | 57.2% | 76.9% | 70.2% |
| habit_shift | arm_C | 1200 | 77.1% | 74.1% | 89.0% | 84.9% |
| habit_shift | arm_D | 1200 | 77.0% | 74.1% | 88.7% | 84.8% |
| habit_shift | arm_E | 1200 | 78.8% | 74.8% | 90.4% | 86.5% |
| sparse_spending | arm_A | 1200 | 80.1% | 77.9% | 95.0% | 94.7% |
| sparse_spending | arm_B | 1200 | 79.9% | 77.8% | 94.8% | 94.2% |
| sparse_spending | arm_C | 1200 | 79.5% | 78.4% | 94.2% | 94.0% |
| sparse_spending | arm_D | 1200 | 79.2% | 78.1% | 94.1% | 93.8% |
| sparse_spending | arm_E | 1200 | 78.6% | 77.3% | 93.5% | 92.7% |
