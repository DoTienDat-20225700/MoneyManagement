# Tài liệu Thiết kế Giao diện (DESIGN.md) - MoneyManager

MoneyManager phục vụ người quản lý tài chính cá nhân tại Việt Nam trên máy tính và điện thoại. Các thao tác chính là ghi giao dịch, nhập hóa đơn, theo dõi ngân sách và dòng tiền, tích lũy theo mục tiêu và kiểm tra các khoản nợ đến hạn.

Đặt số liệu và hành động chính ở vị trí dễ thấy. Dùng ngôn ngữ rõ ràng, không phán xét thói quen chi tiêu. Mỗi cảnh báo cần có nhãn và xuất hiện ở vị trí liên quan đến số liệu đó. Với WCAG 2.2 AA, tỷ lệ tương phản tối thiểu là 4,5:1 cho chữ thông thường và 3:1 cho chữ lớn hoặc thành phần giao diện cần nhận biết. Các luồng chính hỗ trợ bàn phím, liên kết bỏ qua điều hướng và tùy chọn giảm chuyển động.

## 1. Màu sắc và tài nguyên

MoneyManager dùng giao diện sáng với nền kem, bề mặt trắng ngà và xanh rêu cho hành động chính. Logo PNG trong suốt và hai ảnh nền được dùng trực tiếp từ `frontend/public`. Sau đăng nhập, ảnh đồng tiền nằm dưới lớp nội dung, làm mờ 8 px và hiển thị ở độ đậm thấp. Ảnh đếm tiền ở màn xác thực được giảm bão hòa để chữ và logo dễ đọc.

| Thành phần | Token | Giá trị |
|---|---|---|
| Nền ứng dụng | `bgDefault` | `#f5f5ef` |
| Bề mặt thẻ và hộp thoại | `bgCard` | `#fffefa` |
| Điều hướng | `bgSidebar` | `#fdfdf8` |
| Chữ chính / phụ | `textPrimary` / `textSecondary` | `#222a25` / `#546055` |
| Nút chính | `primary` | `#255941` |
| Thu nhập / cảnh báo / lỗi | `income` / `warning` / `error` | `#216342` / `#754811` / `#a03239` |
| Viền ô nhập | `controlBorder` | `#798578` |

Các token nằm trong `frontend/src/theme.tsx`. Số tiền thu có dấu cộng, số tiền chi có dấu trừ. Thông tin cảnh báo có nhãn chữ bên cạnh màu. Biểu đồ thu chi lũy kế dùng nét liền cho thu và nét đứt cho chi, kèm bộ chọn ngày để đọc giá trị bằng bàn phím. Khoảng mặc định lấy từ chu kỳ tháng trong hồ sơ. Phân bổ chi tiêu dùng biểu đồ vòng, tổng chi nằm ở giữa, chú thích ghi số tiền và tỷ lệ từng danh mục.

Xoá một giao dịch ẩn dòng ngay và hiện nút **Hoàn tác** trong 6 giây trước khi gửi lệnh xoá. Xoá nhiều giao dịch cần xác nhận trong hộp thoại.

## 2. Bố cục Trang (Page Layout Architecture)

### 2.1. Breakpoint chuẩn
- **Màn hình lớn (`>= md`, >= 900px)**: Sidebar cố định bên trái, TopBar thu gọn nằm phía trên bên phải nội dung.
- **Màn hình di động & tablet nhỏ (`< md`, < 900px)**: Sidebar desktop ẩn; TopBar chiếm toàn chiều rộng có nút hamburger mở Drawer tạm thời (`temporary`).

### 2.2. Thanh bên và ví đang xem

Trên desktop, thanh bên rộng 212 px khi mở, nằm dưới thanh đầu trang cao 63 px. Mục đang xem có nền xanh nhạt, chữ xanh rêu và viền trái. Nút thu gọn ẩn thanh bên để mở rộng nội dung. Mỗi lần tải trang, thanh bên mở theo mặc định.

Trên desktop, bộ chọn ví nằm ở thanh đầu trang. Trên màn hẹp, bộ chọn ví nằm ở đầu vùng nội dung. Thanh dưới có Tổng quan, Giao dịch, Ngân sách, Báo cáo và Tiết kiệm. Nút menu trên thanh đầu trang mở danh sách đầy đủ, gồm Vay nợ và Cài đặt. Người dùng mở phần quản lý ví từ **Cài đặt → Ví và thẻ** hoặc từ bộ chọn ví.

### 2.3. Nút điều hướng

Nút ở góc trái thu gọn thanh bên trên desktop hoặc mở ngăn điều hướng trên mobile. Tên nút và `aria-expanded` cập nhật theo trạng thái. `aria-controls` liên kết đến `main-sidebar-nav` hoặc `mobile-nav-drawer`. Nút có viền focus khi dùng bàn phím.

### 2.4. Thu gọn thanh điều hướng trên desktop

Nút hamburger điều khiển trạng thái mở và thu gọn của sidebar. Bố cục giữ nguyên khi người dùng bấm vào nội dung chính. Chuyển động kéo dài 200 ms và được tắt khi hệ điều hành bật `prefers-reduced-motion`. Sau khi đổi chiều rộng, ứng dụng phát sự kiện resize để biểu đồ cập nhật kích thước.

### 2.5. Chế độ in ấn (`@media print`)
- Sidebar desktop, Mobile Drawer và TopBar đều tự động ẩn hoàn toàn (`display: none !important`).
- Vùng nội dung `<main>` chiếm toàn bộ chiều rộng trang in (`margin: 0 !important; padding: 0 !important; width: 100% !important; max-width: 100% !important;`).

### 2.6. Tổng quan

Trên desktop, cột chính hiển thị thu chi lũy kế và giao dịch gần đây. Cột phải dành cho ngân sách, danh sách ví và phân bổ chi tiêu. Nhóm ngân sách đưa tối đa ba danh mục có tỷ lệ sử dụng cao nhất lên đầu, hiển thị thêm khoản chi ngoài ngân sách và dẫn đến màn quản lý đầy đủ. Ở màn hẹp, các khối xếp dọc.

## 3. Mẫu Component Điều hướng (Navigation Specification)

### 3.1. Danh sách và Thứ tự các mục
Hệ thống sử dụng một nguồn dữ liệu duy nhất (`navigation.tsx`) với 7 mục:

| Thứ tự | Khóa i18n | Nhãn tiếng Việt | Nhãn tiếng Anh | Đường dẫn | Icon component |
|---|---|---|---|---|---|
| 1 | `dashboard` | Tổng quan | Dashboard | `/` | `DashboardIcon` |
| 2 | `transactions` | Lịch sử giao dịch | Transactions | `/transactions` | `ReceiptIcon` |
| 3 | `budgets` | Ngân sách | Budgets | `/budgets` | `AccountBalanceWalletIcon` |
| 4 | `reports` | Báo cáo tài chính | Reports | `/reports` | `AssessmentIcon` |
| 5 | `saving_plans` | Kế hoạch tiết kiệm | Saving Plans | `/saving-plans` | `SavingsIcon` |
| 6 | `debts` | Vay nợ & Trả góp | Debts & Installments | `/debts` | `HandshakeIcon` |
| 7 | `settings` | Cài đặt | Settings | `/settings` | `SettingsOutlinedIcon` |

### 3.2. Quy tắc Nhận diện Mục đang chọn (Active Route Matching)
- Trang chủ `/`: So khớp tuyệt đối `location.pathname === '/'`.
- Các trang khác: So khớp tiền tố `location.pathname.startsWith(item.path)` để nhận diện đúng cả các route con lồng nhau.
