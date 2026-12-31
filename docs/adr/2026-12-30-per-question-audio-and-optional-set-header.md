# ADR: Audio riêng từng câu trở lại; phần đầu Bộ câu hỏi để trống được

- **Status:** Accepted
- **Date:** 2026-12-30
- **Thay quyết định:** ADR `2026-10-09-question-set.md` mục 3 («Bỏ audio riêng từng câu») và vế «bắt buộc có ít nhất một» của mục 1. Các mục khác (không tái sử dụng audio, tiết lấy nguyên bộ, …) giữ nguyên.

## Context

Phản hồi UniJP: «mỗi bộ tương ứng với một bài nghe, trong một bài nghe có nhiều câu hỏi, và mỗi câu hỏi có thể đính kèm một file nghe riêng»; «bấm tạo câu hỏi lẻ + kỹ năng nghe hiểu thì không thấy chỗ up file nghe». Đề nghe JP thực tế cắt từng đoạn audio theo câu; ép một audio liền ở đầu bộ bắt người soạn ghép file, và câu nghe đứng một mình phải tạo bộ một câu.

API vẫn giữ `questions.audio_id` (câu cũ còn phát, snapshot `attempt_answers.audio_id`, giới hạn nghe theo asset) — chỉ form web đã ẩn ô audio và service bộ chặn phần đầu bộ rỗng.

## Decision

1. Form soạn câu (câu lẻ và câu trong bộ) có ô **File nghe của câu** khi hồ sơ bật `questionAudio` và câu chọn kỹ năng **Nghe hiểu** — hoặc câu đã có audio (để gỡ / thay). Khi ô bật, payload luôn gửi `audioId` (gỡ = `null`); hồ sơ không bật thì không gửi (giữ nguyên).
2. **Phần đầu bộ để trống được**: bỏ luật «cần có văn bản, ảnh hoặc audio» ở API (`SharedMaterialService`) và web. Bộ khi đó chỉ để gom câu; học sinh thấy dòng gọn «Trả lời câu x–y».
3. Câu có audio riêng **trong bộ có audio chung**: cả hai cùng phát (audio bộ dính mép trên, audio câu trong thẻ câu) — không chặn, người soạn tự quyết.
4. Luật «mỗi audio asset thuộc đúng một chỗ» giữ nguyên.

## Considered options

- **Giữ một audio ở đầu bộ, thêm mốc thời gian theo câu:** học sinh nhảy tới đoạn của câu; nhưng phải sửa trình phát + giới hạn nghe theo đoạn, người soạn vẫn cần file liền.
- **Chỉ mở audio cho câu lẻ, câu trong bộ vẫn cấm:** không đáp ứng «mỗi câu trong bài nghe có file riêng».
- **Hiện ô audio cho mọi kỹ năng:** form dài thêm cho đa số câu không cần nghe; điều kiện «Nghe hiểu hoặc đã có audio» đủ cho cả câu cũ.

## Consequences

- Một bài nghe có thể vừa có audio bộ vừa có audio từng câu → số lần nghe giới hạn tính riêng từng asset.
- Bộ rỗng phần đầu không có gì để đặt vị trí trống `[[#…]]` — tính năng đó chỉ dùng khi có đoạn văn.
- `Hướng dẫn LMS JP.md` mục 3/4 cập nhật; mục «Ghi nhận» về câu lẻ chưa gắn audio đóng lại.
