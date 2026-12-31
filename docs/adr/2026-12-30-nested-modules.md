# ADR: Chuyên đề lồng 2 tầng (Chuyên đề → Chuyên đề con → Tiết)

- **Status:** Accepted
- **Date:** 2026-12-30
- **Bổ sung:** ADR `2026-09-15-three-level-content-model.md` (Khoá → Chuyên đề → Tiết), `2026-10-05-class-module-order-and-removal.md` (thứ tự nhóm + gỡ chuyên đề khỏi lớp), `2026-10-18-class-content-as-lesson-set.md` (nội dung lớp là tập tiết).

## Context

Phản hồi UniJP: một chuyên đề lớn (vd «CHUYÊN ĐỀ SỞ HN») cần chia thành vài chuyên đề nhỏ (Tổng ôn ngữ pháp / Từ vựng / Đề tổng hợp) trước khi tới tiết học — «folder mẹ con». Mô hình cũ chỉ có một tầng chuyên đề; người soạn phải đặt tên tiết kiểu «Ngữ pháp — Bài 1» hoặc tách thành nhiều chuyên đề ngang hàng, mất quan hệ cha-con trên lớp.

## Decision

1. **Tự tham chiếu `modules.parent_id`**, tối đa **2 tầng**. Chuyên đề gốc (`parent_id` null) chứa được **cả** tiết riêng lẫn chuyên đề con («trộn»); chuyên đề con chỉ chứa tiết. Câu hỏi, Bộ câu hỏi, tiết gắn được vào chuyên đề ở tầng nào cũng được.
2. **Luật cây ở tầng ứng dụng** (`assertValidModuleParent`, 400): cha cùng khoá, khác chính nó, cha phải là gốc, chuyên đề đang có con không chuyển vào chuyên đề khác. DB có FK `RESTRICT` (xoá cha còn con bị chặn) + CHECK `parent_id <> id` làm lưới an toàn. Xoá chuyên đề còn con → 400, người dùng xoá / chuyển con trước — không xoá dây chuyền.
3. **`sort_order` là thứ tự giữa anh em cùng cha.** Reorder chỉ nhận danh sách cùng `parentId`. Tạo / chuyển cha → cuối anh em mới.
4. **Lớp vẫn nhóm theo chuyên đề gốc.** `class_modules` chỉ có hàng cho gốc; nhóm nội dung lớp = gốc, gồm tiết của cả cây, item mang thêm `parentModuleId/Title`. Web tách mục con (`splitGroupBySubmodule`) — không thêm cấp nhóm thứ hai ở API, không thêm thứ tự con riêng của lớp (dùng `modules.sort_order` của con).
5. **Thêm / gỡ / khôi phục / impact** của chuyên đề X áp cho `lessons` có `module_id = X` **hoặc** module có `parent_id = X` (`moduleTreeLessonWhere`). Gốc → cả cây; con → chỉ tiết của con (ở con chỉ có chính nó). Gỡ con không xoá hàng gốc trừ khi cây không còn tiết trong lớp.
6. **Chuyển cha cập nhật các lớp ngay** (`reconcileClassModuleRowsAfterMove`, cùng transaction): gốc thành con → hàng của nó chuyển cho cha mới (hoặc bỏ nếu lớp đã có hàng của cha mới); con rời cha cũ → lớp có tiết của nó nhận hàng cho gốc mới, hàng cha cũ bị xoá nếu cây cũ hết tiết.
7. **Lọc theo chuyên đề giữ khớp đúng** (ngân hàng câu, Thư viện đề): lọc gốc không gồm câu của con. Dropdown chọn chuyên đề hiện theo cây, nhãn «Cha › Con».
8. **Chỉ hồ sơ JP** (`LmsProfileConfig.nestedModules`, `GET /public/app-config`). Hồ sơ khác: API từ chối `parentId` khác null khi tạo / chuyển (`400` *«Hồ sơ môn của hệ thống không dùng chuyên đề con.»*), vẫn cho chuyển về gốc (`parentId: null`); web ẩn mục Chuyên đề con và thao tác Chuyển vào chuyên đề khác. Đường đọc (nhóm lớp, thẻ học sinh, dropdown «Cha › Con») không gate — không có dữ liệu con thì tự như cũ. Chặn ở cả API vì IT / ENG / Physics chưa ai yêu cầu và giao diện thẻ lớp của các hồ sơ đó chưa được kiểm với dữ liệu con.
9. **Màn tiết của chuyên đề gốc**: mục Chuyên đề con đứng **trên** danh sách tiết riêng (người dùng JP mở chuyên đề gốc chủ yếu để đi vào con); chưa có con thì thu thành nút «+ Chuyên đề con».

## Considered options

- **Không giới hạn tầng (cây tuỳ ý / closure table):** linh hoạt nhưng mọi truy vấn cây phải đệ quy, UI drill-down + breadcrumb + dialog lớp phức tạp hơn nhiều; UniJP chỉ cần 2 tầng.
- **Tách bảng `module_groups` riêng cho tầng trên:** cấm trộn tiết ở tầng trên (UniJP muốn trộn) và phải nhân đôi mọi luồng gắn câu / tiết / lớp.
- **Nhãn / tag nhóm trên chuyên đề:** rẻ nhưng không có thứ tự, không thêm / gỡ cả nhóm vào lớp được.
- **Hàng `class_modules` cho cả chuyên đề con:** cho lớp sắp riêng thứ tự con, nhưng thêm một trục thứ tự phải đồng bộ khi chuyển cha; chưa ai yêu cầu.
- **Lọc chuyên đề gốc gồm cả câu của con:** tiện khi soạn đề tổng, nhưng đổi ngữ nghĩa lọc đang dùng ở Thư viện đề / AI import; để sau nếu có yêu cầu.

## Consequences

- Dữ liệu cũ không đổi: mọi chuyên đề là gốc. Migration `20261230100000_nested_modules` chỉ thêm cột + ràng buộc.
- Chuyển chuyên đề giữa các cha đụng nhiều lớp trong một transaction (timeout 30s) — chấp nhận vì thao tác hiếm.
- Thứ tự chuyên đề con trên lớp luôn theo thứ tự khoá; muốn lớp sắp con khác thì phải mở rộng `class_modules`.
- Mục lục tab Chuyên đề của học sinh vẫn phẳng theo nhóm gốc (thứ tự tiết đã theo mục con); thẻ chia mục có tiêu đề chuyên đề con.
