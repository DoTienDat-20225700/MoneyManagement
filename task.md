# Project Task & Design Guidelines

## Design Context

### Users
- **Đối tượng người dùng**: Người quản lý tài chính cá nhân tại Việt Nam (sinh viên, người đi làm, chuyên viên trẻ) mong muốn kiểm soát chặt chẽ ngân sách, quản lý dòng tiền thu - chi hàng ngày, giám sát nghĩa vụ nợ và thiết lập các kế hoạch tích lũy dài hạn.
- **Ngữ cảnh sử dụng**: Thao tác linh hoạt trên cả máy tính (desktop) và thiết bị di động (mobile) vào cuối ngày hoặc ngay tại thời điểm phát sinh giao dịch. Người dùng cần ghi chép giao dịch siêu tốc và nắm bắt bức tranh tài chính tổng thể mà không bị quá tải bởi số liệu rối rắm.
- **Nhiệm vụ trọng tâm (Jobs to be done)**:
  - Nắm bắt tức thì dòng tiền ròng (Net cash flow), tỷ lệ tiết kiệm và sức khỏe tài chính.
  - Thêm, sửa, gắn nhãn phân loại giao dịch thu - chi với độ trễ tối thiểu (hỗ trợ nhập hóa đơn).
  - Giám sát hạn mức ngân sách từng danh mục, nhận cảnh báo chuẩn xác trước khi bội chi.
  - Khởi tạo và theo sát tiến độ hoàn thành các mục tiêu tiết kiệm (Saving Goals).
  - Quản lý sổ nợ minh bạch, không để sót kỳ hạn thanh toán.

### Brand Personality
- **3 từ định vị tính cách (3-Word Personality)**: **Hiện đại, Thân thiện, Khích lệ** (*Modern, Approachable, Empowering*).
- **Giọng điệu & Ngôn ngữ (Voice & Tone)**: Chân thành, thấu cảm, rõ ràng và giàu tính khích lệ. Ứng dụng không phán xét hành vi tiêu dùng mà đóng vai trò như một người đồng hành tin cậy, tôn vinh từng cột mốc tiết kiệm nhỏ nhất và đưa ra gợi ý giải pháp khi ngân sách gặp rủi ro.
- **Mục tiêu cảm xúc (Emotional Goals)**: **Motivating & Goal-Driven** — Biến việc quản trị tài chính từ áp lực kỷ luật khô khan thành niềm vui chinh phục mục tiêu; mang lại cảm giác an tâm, làm chủ dòng tiền và tràn đầy năng lượng tích cực cho tương lai.

### Aesthetic Direction
- **Phong cách thị giác & Tham chiếu (Visual Tone & References)**:
  - Lấy cảm hứng từ ngôn ngữ thiết kế của **Linear / Vercel**: Bề mặt phẳng tối giản, đường viền tinh tế (`1px solid`, độ tương phản cao), phân chia khối dạng lưới (grid) mạch lạc, mật độ thông tin cân bằng, chú trọng độ nhạy tương tác và khả năng thao tác bàn phím tốc độ cao.
  - Thẻ thông tin (cards) gọn gàng, typography phân cấp rõ ràng (sử dụng font Inter), biểu đồ thanh thoát dịu mắt.
- **Những điều tuyệt đối tránh (Anti-references)**:
  - Tránh hiệu ứng "AI slop", màu gradient rực rỡ, hiệu ứng bóng mờ (heavy drop shadows), ánh sáng neon hoặc bokeh gây phân tâm.
  - Tránh giao diện ngân hàng truyền thống thô cứng, bảng số liệu dày đặc không khoảng thở.
  - Tránh đồ họa hoạt hình/gamification trẻ con làm giảm tính trang trọng và độ tin cậy của ứng dụng tài chính.
- **Kiến trúc Chế độ hiển thị (Theme Architecture)**:
  - Mặc định nền tảng là giao diện Dark Mode phẳng, sâu (`#080808`, `#121212`, `#1E1E1E`) theo tỷ lệ phối màu chuẩn hóa **90/8/2**.
  - **Sẵn sàng cho Đa Theme (Dual-Theme Ready)**: Cấu trúc token màu sắc (`theme.tsx`) được trừu tượng hóa theo ngữ nghĩa (`paletteTokens`), sẵn sàng mở rộng sang Light Mode đồng bộ mà không phá vỡ tính nhất quán của hệ thống.

### Design Principles (Nguyên tắc Thiết kế Cốt lõi)

1. **Chuẩn xác & Tốc độ chuẩn Linear (Linear-grade Precision & Performance)**
   - Mọi khung nhìn đều ưu tiên luồng thao tác thông suốt: hiển thị dữ liệu quan trọng ngay màn hình đầu tiên, phản hồi tức thì, hỗ trợ điều hướng bàn phím đầy đủ và chuyển động mượt mà (dưới 200ms).

2. **Khích lệ Hướng Mục tiêu (Goal-Driven Empowerment)**
   - Đặt tiến độ tiết kiệm và thành tựu tài chính vào trung tâm trực quan. Thiết kế thanh tiến độ, chỉ số hoàn thành mục tiêu và thông điệp phản hồi để người dùng luôn cảm nhận được sự tiến bộ trong hành trình tài chính.

3. **Một màu - Một nghĩa (Strict Semantic Color Coding & WCAG 1.4.1)**
   - **Xanh lá (`#48cc90` / `#00863A`)**: Đại diện duy nhất cho dòng tiền dương (+), thu nhập tăng trưởng và nút hành động chính (Primary CTA).
   - **Đỏ (`#ff8285`)**: Chỉ xuất hiện khi có vấn đề nguy cấp thực sự (vượt hạn mức ngân sách, nợ quá hạn, lỗi hệ thống). Số tiền chi tiêu thông thường mang màu chữ trung tính `#ffffff` kèm tiền tố `-`.
   - **Biểu đồ phân bổ cơ cấu**: Sử dụng bộ màu dịu mắt riêng biệt (`#60A5FA`, `#A78BFA`, `#22D3EE`, `#F472B6`, `#94A3B8`, `#6B7280`), tuyệt đối không dùng xanh/đỏ/vàng để không gây hiểu nhầm với trạng thái cảnh báo.

4. **Tín hiệu Đơn điểm & Giảm nhiễu thị giác (Single-source Status & Noise Reduction)**
   - Một trạng thái vi phạm chỉ biểu thị tại MỘT vị trí trọng tâm (ví dụ: thanh tiến độ chuyển màu + thông số chênh lệch); không bọc đa lớp viền đỏ, nền đỏ, banner đỏ cùng lúc.
   - Loại bỏ hoàn toàn các huy hiệu "Bình thường / An toàn": Trạng thái an toàn là mặc định hiển nhiên, không cần thêm nhãn gây phân tán chú ý.

5. **Tiếp cận Toàn diện theo Chuẩn WCAG 2.2 AA (Universal Accessibility)**
   - Tỷ lệ tương phản tối thiểu đạt 4.5:1 cho văn bản và 3.0:1 cho thành phần đồ họa/viền controls.
   - Trang bị Skip Link chuyển nhanh vào nội dung chính, thẻ ngữ nghĩa HTML5 (`<nav>`, `<main>`), hỗ trợ đầy đủ thiết bị đọc màn hình (ARIA), tự động thích ứng với `prefers-reduced-motion` và tối ưu hiển thị in ấn (`@media print`).
