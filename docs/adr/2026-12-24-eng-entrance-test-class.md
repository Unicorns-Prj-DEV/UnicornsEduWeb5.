# ADR: Test đầu vào ENG là một lớp thường có cờ, không phải tính năng riêng

- **Status:** Accepted
- **Date:** 2026-12-24
- **Ticket:** hotfix (sếp yêu cầu đưa đề test đầu vào lên eng.uniedu.vn)

## Context

ENG cần cho học sinh mới làm đề test đầu vào (5→6, 9→10, HSG 9) trên LMS. Đội đào tạo cần xem lượt làm và chấm tự luận. Mỗi học sinh làm đề hợp với lứa tuổi. LMS đã có đủ khung khoá → chuyên đề → tiết thực hành → lần giao → lượt làm → chấm, gắn với **lớp**. Yêu cầu gấp, nên không có thời gian dựng luồng riêng.

## Decision

1. Test đầu vào chạy trên **một khoá + một lớp thường**, do Admin tự tạo. Lớp được đánh dấu `classes.is_entrance_test = true`. Mỗi instance có tối đa một lớp như vậy (partial unique index). Cờ chỉ bật được trên hồ sơ ENG.
2. Vào/ra lớp đi theo **Giai đoạn học**:
   - Hồ sơ mới (mặc định `test`) tự vào lớp.
   - Rời `test` bằng mọi đường thì tự rời lớp (`student_classes.status = inactive`).
   - Đổi về `test` không thêm lại.
   - Chưa đánh dấu lớp nào thì bỏ qua im lặng, không chặn tạo tài khoản.
3. Lọc theo tuổi bằng **Năm sinh áp dụng** trên từng lần giao (`class_content_items.target_birth_years`):
   - Không làm lớp riêng cho từng lứa tuổi.
   - Học sinh chưa có năm sinh thấy hết đề, để không ai bị kẹt.
4. Kết quả lần giao của lớp test **giữ học sinh đã rời lớp** có lượt làm (`leftClass`):
   - Học sinh thường nạp ví ngay sau khi test, nên tự rời lớp trước khi gia sư chấm.
   - Quyền mở và chấm lượt làm vẫn là quyền lớp hiện có (gia sư / Quản lý lớp), không thêm quyền mới.
5. Tự lên **Học chính thức** khi nạp ví dương áp cho **mọi** instance:
   - Đồng thời hồ sơ mới mặc định `test` ở mọi instance.
   - Trên ENG/JP giai đoạn chỉ là phễu CSKH; trên IT nó vẫn quyết định quyền OJ (`sync_access`).
6. Báo cáo tháng và PDF thống kê học sinh bỏ qua lớp test, để học sinh chưa xếp lớp thật không bị tính là «đang học».

## Considered options

- **Mô-đun «Test đầu vào» riêng** (bảng đề, bảng lượt, màn chấm riêng):
  - Sạch về mô hình.
  - Phải làm lại toàn bộ chấm, thang điểm, Bộ câu hỏi, màn kết quả.
  - Không kịp hotfix.
- **Một lớp cho mỗi lứa tuổi:**
  - Không cần cột năm sinh.
  - Nhưng phải đoán lớp lúc tạo tài khoản. Năm sinh thường chưa có hoặc sai, nên dễ xếp nhầm.
  - Đổi đề theo tuổi phải chuyển lớp.
- **Học sinh tự chọn đề, không lọc:**
  - Đơn giản nhất.
  - Sếp muốn mỗi lứa chỉ thấy đề của mình.
- **Chỉ tự lên chính thức trên ENG:**
  - Bỏ vì quy trình CSKH (test → học thử → chính thức) giống nhau ở mọi instance.

## Consequences

- **Lớp test là lớp «giả»**, nên mọi màn đếm sĩ số, báo cáo hoặc thống kê mới phải nhớ loại `is_entrance_test`. Hiện mới loại ở Báo cáo tháng (`findClassPerStudent`) và PDF thống kê học sinh. Các màn khác (danh sách lớp, Dashboard) vẫn thấy lớp test.
- **Lớp test là lớp thường**, nên học phí, buổi học và điểm danh vẫn tồn tại về mặt kỹ thuật. Admin không tạo buổi học cho lớp này.
- **Đổi mặc định `learning_stage` sang `test`** ảnh hưởng IT: tài khoản tạo mới chưa có role OJ cho tới khi nạp ví hoặc CSKH đổi tay.
- **Bật trọng số câu cho ENG** không đổi điểm bài cũ: bài cũ đã có snapshot, và tiết cũ có trọng số null (= 1) nên vẫn chia đều như trước.
- Nếu sau này cần nhiều lớp test (vd theo cơ sở), phải bỏ partial unique index và đổi `findClassId` sang chọn lớp theo tiêu chí. Hai thay đổi này nằm trong `EntranceTestService`.
