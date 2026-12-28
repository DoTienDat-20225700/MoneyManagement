# Hoàn thiện các luồng sử dụng thực tế

## Cập nhật ứng dụng

Chạy migration trước khi khởi động phiên bản code mới:

```bash
cd backend
python3 manage.py migrate
```

Migration 0021 thêm ngày bắt đầu chu kỳ cho tài khoản, mặc định ngày 1. Migration
0022 thêm cờ nhận diện bút toán chuyển tiền và phí chuyển. Hai migration chỉ thêm
trường, không xóa dữ liệu hoặc tự điều chỉnh số dư đang có. Migration 0024 thêm mốc
`generated_until` cho lịch định kỳ, để khoản phát sinh đã bị xóa không được tạo lại.

## Hành vi và hợp đồng API

- Đăng ký áp dụng bộ kiểm tra mật khẩu Django, tối thiểu 8 và tối đa 128 ký tự.
  Đăng ký và đặt lại mật khẩu yêu cầu có đủ chữ hoa, chữ thường và số (0–9),
  không dùng mật khẩu phổ biến. Không kiểm tra độ giống với tên hoặc email;
  ký tự đặc biệt không bắt buộc. Chữ hoa/chữ thường có hỗ trợ tiếng Việt.
- Thêm giao dịch mặc định cập nhật số dư. Có thể tắt khi nhập lịch sử đã được tính
  vào số dư ban đầu. Giao dịch cũ giữ nguyên cờ cập nhật ví. Ngày giao dịch được
  gửi theo ngày lịch người dùng chọn, không chuyển qua UTC.
- `GET /api/transactions/` kết hợp tìm kiếm với `type`, `label_id` và cặp ngày `start_date`/`end_date` trong phạm vi ví đang xem. Form báo riêng khoảng ngày thiếu hoặc đảo thứ tự.
- Khi gửi `reviewed_invoices`, từng hóa đơn có thể gửi `label_id` và `allow_duplicate`. Máy chủ xác thực danh mục thuộc ví hiện tại, kiểm tra toàn bộ lô rồi ghi trong một giao dịch cơ sở dữ liệu. Nếu có tệp trùng, API trả 409 kèm vị trí tệp. Giao diện cho bỏ qua hoặc xác nhận từng tệp và dùng khóa yêu cầu để chống lưu lặp khi thử lại.
- Cài đặt ngày đầu tháng lưu trên tài khoản, từ 1 đến 28. Chu kỳ mang tên tháng
  bắt đầu: tháng 11, ngày bắt đầu 25 tương ứng 25/11–24/12. Trước ngày 25/11,
  chu kỳ hiện tại vẫn là tháng 10. Thay đổi áp dụng cho mọi ví và tính lại ngân sách
  lịch sử theo khoảng ngày mới; không sửa các giao dịch hoặc hạn mức đã lưu.
- Thu/chi tháng trên tổng quan, ngân sách, kiểm tra tác động, gợi ý tái cân bằng,
  báo cáo tháng và mặc định xuất báo cáo dùng cùng quy ước chu kỳ. Khoảng ngày
  tùy chọn, quý và năm vẫn theo lựa chọn của người dùng.
- `GET/POST /api/wallets/`: danh sách/tạo ví tiền mặt, ngân hàng hoặc tiết kiệm.
  `PATCH /api/wallets/{id}/`: đổi tên. `DELETE`: chỉ ví trống, số dư 0, chưa có
  quan hệ dữ liệu; luôn giữ lại ít nhất một ví.
- Chọn ví qua header `X-Wallet-Id`. Không truyền header thì dùng ví đầu tiên để
  tương thích client cũ. Header được kiểm tra quyền sở hữu; ID không hợp lệ hoặc
  thuộc người khác trả 404. Các màn hình nghiệp vụ hiển thị theo ví đang chọn;
  danh sách ví, thẻ và lịch sử chuyển tiền hiển thị trên toàn tài khoản.
- Khi đổi ví, frontend hủy các truy vấn đang chạy, bỏ cache nghiệp vụ và đặt lại
  biểu mẫu. Lựa chọn lưu riêng trên từng trình duyệt và được kiểm tra lại với API.
- Chuyển tiền cập nhật hai ví trong một transaction. Các bút toán nội bộ mới
  không tính thành thu nhập/chi tiêu hoặc lịch sử chi tiêu biến đổi của dự báo.
  Phí chuyển được tính là chi tiêu thật. Các bút toán và phí sinh từ chuyển tiền
  không được sửa/xóa riêng. Thẻ không được vượt hạn mức hoặc thanh toán vượt dư nợ.
- Dữ liệu chuyển tiền trước migration 0022 không có liên kết chắc chắn với các
  bút toán cũ. Không suy đoán từ tiêu đề để tự gắn cờ hoặc sửa số liệu lịch sử;
  cần đối chiếu bản sao lưu và lịch sử chuyển trước khi hiệu chỉnh dữ liệu cũ.

## Sao lưu và khôi phục cá nhân

Trong **Cài đặt → Dữ liệu và quyền riêng tư**:

1. Tải JSON của tất cả ví: số dư, danh mục, giao dịch, lịch định kỳ, ngân sách,
   kế hoạch/đóng góp tiết kiệm, công nợ/thanh toán, thẻ và chuyển tiền. Mật khẩu,
   token và khóa API không được xuất. Ngày bắt đầu chu kỳ được ghi trong metadata.
2. Khôi phục yêu cầu mật khẩu hiện tại. Hệ thống tạo các ví mới có hậu tố thời
   điểm khôi phục; giữ nguyên các ví hiện có và cài đặt chu kỳ hiện tại. Nếu chu kỳ
   trong tệp khác cài đặt hiện tại, giao diện thông báo để người dùng quyết định.
3. Khôi phục số dư/timestamp trực tiếp, không chạy lại hiệu ứng thu/chi. ID và
   quan hệ được ánh xạ sang các bản ghi mới; khóa chống trùng đóng góp được tạo lại.
   Lịch định kỳ và các lần đã phát sinh được khôi phục cùng nhau.
4. Mọi tham chiếu phải nằm trong bản sao lưu, thuộc mô hình được cho phép. Lỗi
   xác thực hoặc quan hệ làm rollback toàn bộ lần khôi phục. Giới hạn 10 MB,
   50.000 bản ghi. JSON từ các phiên bản schema khác có thể bị từ chối; giữ bản
   ứng dụng tương ứng khi lưu trữ lâu dài.
5. Khôi phục nhiều lần tạo nhiều nhóm ví. Đây là thao tác sao chép an toàn, không
   thay thế dữ liệu hiện có. Tệp có dữ liệu tài chính nhạy cảm, cần lưu riêng tư.

Xóa tài khoản yêu cầu đúng mật khẩu và email xác nhận. Hệ thống xóa tài khoản,
dữ liệu tài chính trực tiếp và thu hồi refresh token. Tệp người dùng đã tải về,
dữ liệu đã gửi đến bên xử lý OCR và bản sao lưu vận hành có chính sách lưu giữ
riêng; việc xóa DB trực tiếp không thể tự thu hồi các bản sao này.

## Sao lưu database cho vận hành

JSON cá nhân không thay thế bản sao lưu database của quản trị viên.

```bash
cd backend
python3 manage.py backup_database --output /duong-dan-rieng/mm-20261123.dump
```

Lệnh dùng cấu hình kết nối hiện hành: SQLite sử dụng online backup API;
PostgreSQL dùng `pg_dump --format=custom --no-owner --no-acl`. Mật khẩu truyền
qua môi trường tiến trình con, không xuất ra dòng lệnh. Tệp có quyền 0600 và
không ghi đè tệp có sẵn. Với PostgreSQL, cần pg_dump tương thích phiên bản server;
Dockerfile đã cài PostgreSQL client. Lệnh kiểm tra client/server cùng major trước
khi dump; có thể chọn binary qua `PG_DUMP_BIN`. Khi chạy lệnh từ host để sao lưu
database trong Docker, dùng `--postgres-container ten_container_postgres` để gọi
pg_dump ngay trong container PostgreSQL, tránh lệch phiên bản client.
Dùng thư mục bền vững ngoài container.

Trước khi triển khai, quản trị viên cần đặt lịch sao lưu hàng ngày, mã hóa nơi
lưu, giới hạn quyền truy cập, xác định thời hạn giữ bản sao và kiểm tra phục hồi
định kỳ. Repo không tự tạo lịch sao lưu trên production.

Thử phục hồi PostgreSQL vào **database mới, tách biệt**; đặt biến PGHOST, PGPORT,
PGUSER và PGPASSWORD bằng công cụ quản lý thông tin xác thực của môi trường:

```bash
createdb mm_restore_check
pg_restore --no-owner --no-acl --exit-on-error --dbname=mm_restore_check /duong-dan-rieng/mm-20261123.dump
```

Đối chiếu số bản ghi từng bảng, tổng số dư từng ví và lịch sử thanh toán; chạy
ứng dụng trỏ vào database phục hồi và kiểm tra đăng nhập, báo cáo, các quan hệ
định kỳ. Chỉ quyết định thay thế database vận hành sau khi hoàn tất đối chiếu và
có cửa sổ bảo trì; các lệnh trên không ghi đè database đang dùng.

## OCR và dự báo

- Mỗi lần nhập tối đa 5 tệp, mỗi tệp tối đa 10 MB, dùng chung 45 giây xử lý. Tệp chưa kịp
  đọc trả về trường trống để người dùng tự điền. Máy chủ đọc từng ảnh một, nên Gunicorn
  chỉ chạy một worker; tăng số worker sẽ tăng bộ nhớ cần dùng.
- Form nhập hoá đơn có ô đồng ý gửi ảnh tới Google Gemini, mặc định tắt. Ảnh chỉ
  được gửi khi người dùng đánh dấu ô này và máy chủ đã cấu hình dịch vụ, với OCR
  nội bộ làm phương án dự phòng. Nếu không đánh dấu, ảnh chỉ được đọc bằng OCR nội bộ. Tệp PDF được
  đọc trên máy chủ ứng dụng. Khi OCR thiếu ngày, người dùng phải điền ngày trước
  khi lưu. Gửi lại cùng yêu cầu trả về kết quả lần lưu trước. Khi chọn lại tệp có
  cùng nội dung trong một ví, ứng dụng yêu cầu xác nhận trước khi nhập tiếp.
- Mỗi thẻ có thể chọn **Ví thanh toán sao kê** trong Quản lý ví. Khoản sao kê chỉ
  xuất hiện trong dự báo của ví đã chọn. Thẻ hiện có chưa phân bổ sau cập nhật
  sẽ xuất hiện trong cảnh báo dự báo nếu còn dư nợ. Sao kê quá hạn còn dư nợ
  được tính vào ngày bắt đầu dự báo.
- Giao diện dự báo nêu rõ kết quả chưa được kiểm chứng trên dữ liệu người dùng
  thực. Trên chuỗi mô phỏng, dải 95% phủ trung bình từ 85,2% đến 100% số dư tùy kịch
  bản; đây không phải bảo đảm cho dữ liệu thật. Không đổi thuật toán chỉ
  để đạt kết quả đẹp hơn trên các kịch bản kiểm thử hiện có.
- Nút tải lịch sử dự báo xuất ngày và tổng chi tiêu biến đổi, không xuất tên,
  nội dung giao dịch hoặc email. Endpoint `/api/forecast/history.csv` theo ví đang
  chọn, tối đa 1.095 ngày. Bản tải từ giao diện có tiêu đề cột theo ngôn ngữ
  đang chọn và khoảng ngày trong tên tệp. Các ngày không có giao dịch được ghi 0; cần phân biệt
  người dùng không chi với người dùng quên ghi chép khi phân tích.
- Có thể đánh giá CSV bằng lệnh đã có, cần ít nhất 90 ngày lịch:

```bash
cd backend
python3 manage.py forecast_backtest --real-csv /duong-dan-rieng/moneymanager-chi-tieu-bien-doi_2026-01-01_2026-12-17.csv --output-dir /duong-dan-rieng/evaluation
```

Số dư đầu kỳ của nhánh CSV là giả định theo `--initial-balance`; số liệu chi tiêu
thực không biến backtest này thành bằng chứng dự báo đầy đủ số dư thực. Không
đưa CSV hoặc kết quả có dữ liệu cá nhân lên Git. Kiểm thử tự động không thay thế
việc đánh giá trên dữ liệu thực hoặc thử nghiệm người dùng.

## Đợt dùng thử cần thực hiện

Tuyển 5–10 người thuộc nhóm sinh viên/người đi làm; dùng dữ liệu tự nguyện và
tài khoản riêng. Đây là kế hoạch kiểm chứng, chưa phải kết quả nghiên cứu.

| Tác vụ | Tiêu chí chấp nhận đề xuất |
|---|---|
| Đăng ký và khôi phục mật khẩu | Hoàn thành được; email thực đến đúng hộp thư trên môi trường triển khai |
| Tạo hai ví và ghi một khoản chi | Tự hoàn thành, chọn đúng ví, giải thích đúng tác động lên số dư |
| Nhập giao dịch lịch sử | Biết khi nào tắt cập nhật số dư; không tính số tiền hai lần |
| Đặt chu kỳ ngày 25 và ngân sách | Giải thích đúng khoảng 25 tháng này–24 tháng sau |
| Chuyển tiền/thanh toán thẻ | Số dư hai bên đúng; thu chi không bị tăng giả do chuyển nội bộ |
| Sao lưu và khôi phục | Nhận biết nhóm ví phục hồi; số dư, thanh toán và quan hệ khớp bản gốc |
| Xem dự báo | Hiểu đây là ước tính, biết dữ liệu thiếu có thể ảnh hưởng kết quả |

Ghi thời gian, tỷ lệ hoàn thành không cần hỗ trợ, lỗi thao tác và nhận xét cho
từng tác vụ. Mục tiêu ban đầu: ít nhất 80% tự hoàn thành tác vụ chính và không
có sai lệch số dư hoặc lộ dữ liệu giữa tài khoản. Chốt kết quả sau khi quan sát,
không suy ra mức độ đáp ứng nhu cầu chỉ từ số lượng tính năng.
