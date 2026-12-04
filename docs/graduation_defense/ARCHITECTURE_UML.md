# HỆ THỐNG BIỂU ĐỒ KIẾN TRÚC UML & THIẾT KẾ DỮ LIỆU ĐATN
**Đồ án tốt nghiệp:** Hệ thống Quản lý Tài chính Cá nhân, Dự báo Dòng tiền & Bóc tách Biên lai Ngân hàng (`MoneyManagement`)

---

## 1. Sơ đồ Use Case Tổng Thể (System Use Case Diagram)

```mermaid
flowchart TD
    User(["Người dùng cá nhân (HubUser)"])
    Cron(["Tác vụ định kỳ (Celery / Cron Worker)"])

    subgraph MM["Hệ Thống MoneyManagement"]
        UC1(["Quản lý Ví đa nguồn<br/>(Tiền mặt, Tiết kiệm, Thẻ tín dụng)"])
        UC2(["Chuyển tiền liên ví ACID<br/>(Inter-wallet Transfer)"])
        UC3(["Quản lý Chu kỳ & Dư nợ Thẻ tín dụng<br/>(Statement Billing Cycle)"])
        UC4(["Bóc tách Hóa đơn / Biên lai OCR<br/>(OpenCV + Multi-pass Tesseract / Gemini)"])
        UC5(["Phê duyệt Hóa đơn<br/>(Human-in-the-loop Review & Confirm)"])
        UC6(["Dự báo Dòng tiền & Cảnh báo Vỡ nợ<br/>(Winsorized EWMA + lọc ngoại lai & dải 95% CI)"])
        UC7(["Kế hoạch Tiết kiệm & Tái cân bằng Ngân sách<br/>(Saving Plans & Budget Rebalance)"])
        UC8(["Xuất Báo cáo Tài chính Đa định dạng<br/>(PDF chuẩn A4, Excel, CSV)"])
        UC9(["Sinh giao dịch định kỳ & Lưu nhật ký<br/>(process_recurring + ScheduledJobLog)"])
        UC10(["Xác thực, Quên mật khẩu, Chu kỳ tháng<br/>& Sao lưu / Khôi phục JSON cá nhân"])
    end

    User --> UC1
    User --> UC2
    User --> UC3
    User --> UC4
    User --> UC5
    User --> UC6
    User --> UC7
    User --> UC8
    User --> UC10

    Cron --> UC9
    UC9 -.->|Tác động số dư| UC1
    UC3 -.->|Đưa nợ đến hạn vào| UC6
```

---

## 2. Sơ đồ Tuần Tự: Giao Dịch Chuyển Tiền Liên Ví Đảm Bảo ACID (Sequence Diagram)

Biểu đồ mô tả cơ chế khóa dòng 2 pha (2-Phase Locking) với `order_by('pk')` để triệt tiêu hoàn toàn nguy cơ **Race Condition** và **Deadlock** khi nhiều luồng thực hiện chuyển tiền đối ứng đồng thời giữa Ví A và Ví B.

```mermaid
sequenceDiagram
    autonumber
    actor Client as Trình duyệt / Client
    participant View as TransferAPIView
    participant Model as TransferTransaction
    participant DB as PostgreSQL Database
    participant Lock as Row Lock Manager (select_for_update)

    Client->>View: POST /api/transfers/<br/>{from_wallet_id: 1, to_wallet_id: 2, amount: 2000000, fee: 10000}
    View->>Model: execute_transfer(user, from=1, to=2, amt=2000000, fee=10000)
    
    rect rgb(20, 30, 45)
        Note over Model,DB: db_transaction.atomic() - Khởi đầu Transaction
        Model->>Model: Sắp xếp ID tăng dần: [1, 2]
        Model->>DB: SELECT * FROM Wallet WHERE id IN (1, 2) ORDER BY id FOR UPDATE
        DB->>Lock: Khóa độc quyền dòng Ví 1, sau đó dòng Ví 2
        Note over Lock: Không bao giờ bị Deadlock nhờ thứ tự khóa cố định (Total Ordering)
        
        Model->>Model: Kiểm tra: from_wallet.current_amount >= 2.010.000đ?
        alt Số dư không đủ (Insufficient Balance)
            Model-->>View: Raise ValidationError("Số dư không đủ")
            View-->>Client: 400 Bad Request
            Note over DB: ROLLBACK toàn bộ
        else Số dư hợp lệ
            Model->>DB: UPDATE Wallet SET current_amount = current_amount - 2010000 WHERE id = 1
            Model->>DB: UPDATE Wallet SET current_amount = current_amount + 2000000 WHERE id = 2
            Model->>DB: INSERT INTO Transaction (Ví 1, EXPENSE, 'Chuyển tiền đến Ví 2', 2010000)
            Model->>DB: INSERT INTO Transaction (Ví 2, EARNING, 'Nhận tiền từ Ví 1', 2000000)
            Model->>DB: INSERT INTO TransferTransaction (user, from=1, to=2, 2000000, fee=10000)
            Note over DB: COMMIT thành công - Bảo toàn tuyệt đối tổng số dư A + B
            Model-->>View: Trả về đối tượng TransferTransaction
            View-->>Client: 201 Created (Chuyển khoản thành công)
        end
    end
```

---

## 3. Sơ đồ Hoạt Động: Pipeline Bóc Tách Biên Lai Hóa Đơn (Activity Diagram)

Mô tả sự kết hợp giữa **Computer Vision (OpenCV tiền xử lý ảnh)**, **OCR Đa tầng (Tesseract / Gemini Vision)** và **Quy trình Phê duyệt Người dùng (Human-in-the-loop)**.

```mermaid
flowchart TD
    Start([Người dùng tải ảnh/PDF biên lai]) --> CheckType{Định dạng tệp?}
    
    CheckType -->|PDF Digital| ExtractPDF[PyPDF: Trích xuất trực tiếp Text Stream]
    CheckType -->|Ảnh chụp / Scan| CV_Preprocess[Khởi chạy Pipeline OpenCV]
    
    subgraph OpenCV_Pipeline ["Pipeline Tiền Xử Lý Ảnh OpenCV (cv2)"]
        CV_Preprocess --> ToGray[Chuyển Grayscale]
        ToGray --> CLAHE[CLAHE: Cân bằng Histogram thích nghi cục bộ]
        CLAHE --> Bilateral[Bilateral Filter: Khử nhiễu nhưng giữ sắc nét cạnh số]
        Bilateral --> AdaptThresh[Adaptive Gaussian Thresholding: Nhị phân hóa ảnh]
    end
    
    AdaptThresh --> MultiPass[Tesseract Multi-pass OCR<br/>- Pass 1: RGB gốc<br/>- Pass 2: Upscale Lanczos<br/>- Pass 3: Denoised<br/>- Pass 4: Adaptive Binarized]
    MultiPass --> RegexEngine
    ExtractPDF --> RegexEngine
    
    subgraph Extraction ["Bộ Quy Tắc Nhận Diện Ngân Hàng (Regex & Parser)"]
        RegexEngine[Phân tích cú pháp theo Ngân hàng<br/>VCB, TCB, MB, MoMo, VietQR, BIDV]
        RegexEngine --> ParseFields[Trích xuất: Số tiền, Ngày tháng, Người nhận/Nội dung]
    end
    
    ParseFields --> PreviewState[Trạng thái: PENDING_REVIEW<br/>Hiển thị Dialog Xem trước cho người dùng]
    
    PreviewState --> UserReview{Người dùng kiểm tra}
    UserReview -->|Sửa số tiền / ngày / danh mục| UpdateDraft[Cập nhật trường dữ liệu trên UI]
    UpdateDraft --> ConfirmSave[Nhấn nút 'Xác nhận Lưu']
    UserReview -->|Xác nhận thông tin đúng| ConfirmSave
    
    ConfirmSave --> SaveDB[(Lưu chính thức vào Transaction & Cập nhật số dư Ví)]
    SaveDB --> End([Hoàn tất bóc tách hóa đơn])
```

---

## 4. Sơ đồ Hoạt Động: Vòng Đời Thẻ Tín Dụng & Cảnh Báo Vỡ Nợ (Activity Diagram)

```mermaid
flowchart TD
    Start([Giao dịch chi tiêu thẻ tín dụng]) --> UseCard[Chi tiêu từ Ví Thẻ tín dụng]
    UseCard --> SubCredit[Hạn mức khả dụng giảm: Available = Credit_Limit - Total_Debt]
    
    CheckDate{Ngày hiện tại vs Ngày chốt sao kê?}
    CheckDate -->|Đến Ngày Chốt Sao Kê| CloseStatement[Chốt dư nợ sao kê kỳ: Billed Statement Balance]
    CheckDate -->|Trong kỳ chi tiêu| UnbilledDebt[Ghi nhận vào Dư nợ chưa lên sao kê: Unbilled Balance]
    
    CloseStatement --> ScheduleDue[Tạo sự kiện thanh toán cố định vào Ngày Hạn Thanh Toán]
    ScheduleDue --> ForecastEngine[Đưa vào Công cụ Dự báo Dòng tiền F03]
    
    ForecastEngine --> SimBalance[Mô phỏng số dư 30/60/90 ngày tới]
    SimBalance --> CheckShortfall{Số dư tại ngày đến hạn < 0?}
    
    CheckShortfall -->|Có nguy cơ âm tiền| AlertInsolvency[Cảnh báo CRITICAL: Nguy cơ thiếu hụt dòng tiền trả nợ thẻ]
    AlertInsolvency --> EmitRec[Khuyến nghị: Cắt giảm chi tiêu hàng ngày hoặc giãn nợ]
    CheckShortfall -->|Đủ thanh khoản| AlertSafe[Trạng thái SAFE: Thanh khoản an toàn]
    
    EmitRec --> End([Hiển thị bảng khuyến nghị tài chính])
    AlertSafe --> End
```

---

## 5. Sơ đồ Thực Thể Liên Kết Hoàn Chỉnh (Entity-Relationship Diagram - ERD)

```mermaid
erDiagram
    HubUser ||--o{ Wallet : "owns"
    HubUser ||--o{ TransferTransaction : "performs"
    HubUser ||--o{ ScheduledJobLog : "audits"
    
    Wallet ||--o| CreditCardDetails : "configures"
    Wallet ||--o{ Transaction : "contains"
    Wallet ||--o{ CustomLabel : "categorizes"
    Wallet ||--o{ CategoryBudget : "limits"
    Wallet ||--o{ SavingPlan : "allocates"
    Wallet ||--o{ DebtLoan : "tracks"
    
    TransferTransaction }o--|| Wallet : "from_wallet"
    TransferTransaction }o--|| Wallet : "to_wallet"
    
    Transaction }o--o| CustomLabel : "tagged_with"
    Transaction }o--o| Transaction : "base_transaction (recurring)"
    
    DebtLoan ||--o{ DebtPayment : "receives"
    SavingPlan ||--o{ SavingPlanContribution : "receives"

    HubUser {
        int id PK
        string email UK
        string first_name
        string last_name
        datetime date_joined
        boolean is_active
        int password_version "Thu hồi refresh JWT khi đổi/reset"
        int monthly_cycle_start_day "Ngày đầu chu kỳ tháng (1-28)"
    }

    PasswordResetRateLimit {
        string key PK "HMAC theo IP hoặc email"
        int count
        datetime window_start
    }

    Wallet {
        int id PK
        int user_id FK
        string name "Tên ví"
        string wallet_type "REGULAR | SAVINGS | CREDIT"
        decimal current_amount "Số dư / Hạn mức khả dụng"
    }

    CreditCardDetails {
        int id PK
        int wallet_id FK "1-to-1"
        decimal credit_limit "Hạn mức thẻ"
        int statement_day "Ngày chốt sao kê (1-31)"
        int payment_due_day "Hạn thanh toán (1-31)"
        decimal interest_rate "Lãi suất quá hạn %/năm"
    }

    TransferTransaction {
        int id PK
        int user_id FK
        int from_wallet_id FK
        int to_wallet_id FK
        decimal amount "Số tiền chuyển"
        decimal fee "Phí chuyển khoản"
        date date "Ngày chuyển"
        string description
        datetime created_at
    }

    Transaction {
        int id PK
        int wallet_id FK
        int label_id FK
        string title
        decimal value "Số tiền"
        date date
        string type "EXPENSE | EARNING"
        boolean is_transfer "Đánh dấu bút toán chuyển tiền nội bộ"
        boolean is_transfer_fee "Đánh dấu phí chuyển tiền"
        boolean update_wallet
        boolean recurrent
        int base_transaction_id FK
    }

    ScheduledJobLog {
        int id PK
        string job_name
        string status "SUCCESS | FAILED | RUNNING"
        datetime started_at
        datetime finished_at
        decimal duration_seconds
        int items_processed
        json details
        text error_message
    }
```
