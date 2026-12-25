# CI (GitHub Actions) — kiểm thử và phân quyền theo tổ hợp role

Một nhân sự có thể kiêm nhiều role (gia sư + CSKH + Kế toán thu…). CI kiểm **luật hợp quyền**:

> Quyền của người kiêm bộ role S = hợp quyền của từng role trong S.

Vi phạm có hai chiều:

- **MẤT:** bộ role thiếu thứ mà một role đơn trong bộ có (route, trường dữ liệu, lớp / học sinh trong phạm vi). Thường do code chọn **một** «chế độ» theo thứ tự ưu tiên thay vì gộp.
- **THỪA:** bộ role có thứ mà **không** role đơn nào có (quyền nảy sinh khi kiêm). Thường do một role mở cửa route, role kia mang góc nhìn dữ liệu rộng hơn vào.

Cờ cấp quyền (vào được, thấy trường, thấy lớp / học sinh) gộp bằng **OR**. Cờ hạn chế (`readOnly`, `locked`, `hidden`, `disabled`…) gộp bằng **AND**, và chỉ tính trên các role vào được route. Thêm một role vào bộ rỗng cũng không được làm mất quyền.

## Workflow

| Workflow | Chạy khi | Job | Ghi chú |
|----------|----------|-----|---------|
| [`ci.yml`](../../.github/workflows/ci.yml) | Mọi PR, push `dev`, chạy tay | `rbac` (gọi `rbac.yml`), `full` | `full` = `check-types` + toàn bộ test của API và Web. `check-types` tự chạy pre-script: API `db:generate`, Web `next typegen` (sinh `next-env.d.ts` bị gitignore; thiếu nó `tsc` báo không tìm thấy module `*.png`). Runner chạy giờ UTC: test có mốc ngày phải dựng theo giờ máy, không hard-code offset +7 |
| [`rbac.yml`](../../.github/workflows/rbac.yml) | Chỉ được gọi (`workflow_call`) hoặc chạy tay | `rbac-fast` | RBAC nhanh, **không cần DB**, khoảng 2–3 phút tính cả cài đặt |
| [`rbac-e2e.yml`](../../.github/workflows/rbac-e2e.yml) | PR vào `main`, nightly 02:00 giờ VN, chạy tay | `e2e` (+ `fast-random-seed` khi nightly) | Postgres `17.6-alpine` (cùng bản production) |
| [`deploy.yml`](../../.github/workflows/deploy.yml) | Push `main` | thêm job `rbac` | `deploy` cần `rbac` xanh. Job `rbac` chạy song song với build image nên deploy không chậm thêm |

| Lượt E2E | Profile LMS | Seed | Số bộ ngẫu nhiên |
|----------|-------------|------|------------------|
| PR vào `main` | `it` | cố định `20261225` | 40 |
| Nightly | `it`, `eng`, `jp` (matrix) | `github.run_id` | 120 |
| Chạy tay | `it` | input `seed`, rỗng thì dùng seed cố định | input `sample_count` |

Nightly (`schedule`) chạy trên nhánh mặc định (`main`), tức là code đang chạy production.

### Bật chặn merge (làm tay trên GitHub)

Workflow chỉ báo đỏ hoặc xanh, còn việc chặn merge phải bật trong **Settings → Rules / Branch protection** của `main` (và `dev` nếu muốn). Ở mục *Require status checks*, chọn các check: `RBAC / RBAC nhanh (guard + policy)`, `Type-check + toàn bộ test` và `RBAC E2E (it)`. Tên check của job gọi workflow con có dạng `<tên job gọi> / <tên job con>`. Check chỉ hiện trong danh sách sau khi đã chạy ít nhất một lần.

## Tầng 1 — RBAC nhanh (không DB)

```bash
pnpm --filter api test:rbac   # jest: mọi spec rbac / roles.guard / policy / access / redaction / scope
pnpm --filter web test:rbac   # vitest: rbac, access, policy, role, shell
```

| Spec | Kiểm gì |
|------|---------|
| `apps/api/src/auth/rbac-role-union.spec.ts` | `RolesGuard` thật trên **mọi route** (quét controller, hơn 500 route) × 13 role + hồ sơ học sinh. Xét mọi bộ ≤ 3 role, 150 bộ ngẫu nhiên 4–8 role và bộ đủ role. Kèm kiểm kê route, «nhân sự ngừng hoạt động = không quyền», snapshot ma trận role đơn và bài đối chứng (harness phải bắt được lỗi cài sẵn) |
| `apps/api/src/auth/rbac-policy-union.spec.ts` | Policy thuần: quyền nhân sự / lớp / tạo nhân sự, góc nhìn tài chính ở route admin của lớp |
| `apps/web/lib/rbac-role-union.test.ts` | Policy web và `staffShell` trên các trang nhân sự |
| Các spec policy / access khác | Chạy cùng nhờ pattern trong script `test:rbac` |

Harness dùng chung nằm ở `apps/api/test/rbac/union-law.ts` (API) và `apps/web/lib/rbac-union-law.testkit.ts` (Web).

**Snapshot ma trận role đơn** (`apps/api/src/auth/__snapshots__/rbac-role-union.spec.ts.snap`): thêm, bớt hay đổi role của route sẽ hiện trong diff PR. Khi cố ý đổi quyền, cập nhật snapshot trong cùng PR (`pnpm --filter api test:rbac -u`) và cập nhật docs quyền tương ứng.

## Tầng 2 — RBAC E2E (Postgres thật)

`apps/api/test/rbac/rbac.e2e-spec.ts` boot nguyên `AppModule`, seed dữ liệu, rồi gọi HTTP thật bằng cookie JWT, nên đo được cả tầng service: phạm vi (`404` / `403`), chế độ xem lớp và che trường.

- Mỗi actor (role rỗng, từng role đơn, mọi bộ 2 role, các bộ ngẫu nhiên 3–9 role, bộ đủ role, cùng Admin) có một **«thế giới» giống hệt nhau**: một lớp riêng (actor là gia sư `active` và Quản lý lớp), một học sinh riêng trong lớp (actor là CSKH), một buổi học. Hai actor chỉ khác nhau ở role, nên mọi khác biệt trong response đều do quyền. Ngoài ra còn một «thế giới lạ» của người khác để đo nhánh ngoài phạm vi.
- Đo 25 route GET: lớp và buổi học ở `/staff-ops` và `/class`, học sinh, CSKH, Quản lý lớp, Đào tạo, nhân sự, nhóm, khoá học, giáo án, thông báo, hồ sơ.
- Cờ của mỗi route: `ok:` (2xx), `has:<trường>` (có mặt, khác null), `is:<trường>` (boolean true), `mentions:` (response nhắc tới lớp / học sinh của mình).
- Bài `bảng vàng` chụp snapshot status của từng role đơn trên từng route (`apps/api/test/rbac/__snapshots__/rbac.e2e-spec.ts.snap`). Bảng giống nhau ở cả ba profile `it` / `eng` / `jp`.
- Bài `không có lỗi 5xx` và bài «không có 400» (seed hoặc query hỏng) chặn trường hợp test xanh giả.

### Chạy ở máy (Postgres dùng một lần)

> **Cảnh báo:** luôn truyền `DATABASE_URL` khi chạy Prisma CLI. `apps/api/prisma.config.ts` nạp `apps/api/.env`, mà file này có thể trỏ vào DB thật.

```bash
D=$(mktemp -d)
initdb -D "$D/data" -U postgres -A trust >/dev/null
pg_ctl -D "$D/data" -o "-p 55433 -k $D" -l "$D/log" start
createdb -h 127.0.0.1 -p 55433 -U postgres rbac_e2e
URL=postgresql://postgres@127.0.0.1:55433/rbac_e2e
# Migration dùng uuid_generate_v4() → bật extension trước.
psql "$URL" -c 'create extension if not exists "uuid-ossp";' -c 'create extension if not exists pgcrypto;'
DATABASE_URL=$URL pnpm --filter api db:deploy
RBAC_E2E_DATABASE_URL=$URL pnpm --filter api test:rbac:e2e
# Xong:
pg_ctl -D "$D/data" stop && rm -rf "$D"
```

Một DB dùng lại được cho nhiều lượt chạy: mỗi lượt seed thế giới mới với tag riêng, các lượt không đụng dữ liệu của nhau. Thời gian chạy khoảng 10 giây với 40 bộ ngẫu nhiên, khoảng 15 giây với 120 bộ.

| Biến | Mặc định | Ý nghĩa |
|------|----------|---------|
| `RBAC_E2E_DATABASE_URL` | — (bắt buộc) | DB dùng một lần |
| `RBAC_E2E_LMS_PROFILE` | `it` | `it` / `eng` / `jp` |
| `RBAC_MATRIX_SEED` | `20261225` | Seed của các bộ role ngẫu nhiên (dùng chung cho cả tầng nhanh) |
| `RBAC_E2E_SAMPLE_COUNT` | `40` | Số bộ ngẫu nhiên 3–9 role |
| `RBAC_E2E_REPORT` | — | Đường dẫn ghi report JSON (vi phạm, lỗi đã biết, status và cờ từng actor) |

Các biến này chỉ dùng cho test, không thuộc `.env` runtime. `apps/api/test/rbac/e2e-env.setup.ts` tự đặt JWT secret, URL và Google giả, tắt sync Moodle / UniOJ và nâng giới hạn throttle.

**Rào an toàn:** setup từ chối URL chứa `prod` hoặc cổng `54322` (cổng của snapshot dữ liệu thật ở máy dev). Spec còn từ chối DB có bất kỳ user nào có email không thuộc `@rbac-e2e.test`. Spec chỉ chạy qua `test/jest-rbac-e2e.json`: `test/jest-e2e.json` (lệnh `test:e2e` cũ) bỏ qua thư mục `test/rbac/`. Nếu file bị config khác nhặt, không qua setup và `DATABASE_URL` đến từ `.env`, spec tự ném lỗi trước khi seed.

## Khi CI đỏ

1. **Đọc vi phạm.** Mỗi vi phạm có dạng `key: [bộ role] = got, kỳ vọng expected (hợp|giao; role đơn = true: [...])`. Vi phạm `false, kỳ vọng true` là **MẤT**; vi phạm `true, kỳ vọng false` với danh sách role đơn rỗng là **THỪA**.
2. **Tái hiện.** Chạy lại với cùng `RBAC_MATRIX_SEED` (seed in ở tên bài test, ở đầu log bước E2E và trong diff khi đỏ). Lượt E2E đỏ có artifact `rbac-e2e-report-<profile>` (giữ 14 ngày).
3. **Quyết định.**
   - Lỗi thật thì sửa code.
   - Cố ý đổi quyền thì cập nhật snapshot (`-u`) và docs quyền trong cùng PR.
   - Lỗi thật nhưng chưa sửa ngay thì ghi vào danh sách lỗi đã biết (dưới đây).
4. **Ratchet lỗi đã biết.** Các bài `it.failing` (Jest) / `it.fails` (Vitest) xanh khi lỗi **còn**. Sửa xong lỗi thì bài đó đỏ, nhắc xoá mục khỏi danh sách. Ở E2E, `KNOWN_BUGS` khớp theo **cả key lẫn bộ role**: một lỗi khác cùng trường nhưng ở bộ role khác vẫn làm bài chính đỏ. Mọi bộ 2 role luôn được xét, nên lỗi tái hiện được bằng bộ 2 role sẽ đỏ ở mọi seed, không chập chờn.
5. **`ACCEPTED`** (chỉ có ở E2E): chỉ dùng cho vi phạm THỪA theo từng route nhưng **không lộ thêm thông tin**, tức là role mang góc nhìn dữ liệu đã thấy đúng các trường đó ở một route khác. Phải ghi rõ route nào chứng minh điều đó.

## Lỗi đã biết đang ghi (25/12/2026)

| Nơi | Lỗi |
|-----|-----|
| `rbac-policy-union.spec.ts` | Góc nhìn tài chính staff-ops: gia sư kiêm Kế toán thu bị che lương của chính mình |
| `rbac-role-union.test.ts` (web) | Chế độ trang giáo án của Ban Chuyên môn kiêm Kế toán chi |
| E2E `KNOWN_BUGS` | staff-ops: góc nhìn Kế toán thu / chi đè quyền role khác. Gia sư, CSKH, Quản lý lớp hay TB Đào tạo kiêm Kế toán bị che lương hoặc học phí mà role kia thấy (`allowancePerSessionPerStudent`, `trainingManagerRatePercent`, `teachers[].operatingDeductionRatePercent`, các trường lương của buổi; Kế toán chi che `tuitionPackageSource` của CSKH) |
| E2E `KNOWN_BUGS` | staff-ops: chế độ gia sư thắng chế độ CSKH. CSKH kiêm gia sư mất dữ liệu học sinh mình chăm sóc trong lớp mình dạy (số dư, nguồn khách, giai đoạn học, email biên nhận…) |
| E2E `KNOWN_BUGS` | staff-ops: chế độ CSKH thắng chế độ Quản lý lớp / TB Đào tạo. Người kiêm CSKH mất `% trợ cấp quản lý lớp` |
| E2E `KNOWN_BUGS` | staff-ops: Kế toán thu kiêm TP Sale & CSKH thấy lương gia sư (THỪA). `resolveAccountantFinanceView` coi TP Sale là `full` |
| E2E `ACCEPTED` | TB Đào tạo kiêm role mở được `/sessions/class` (Kế toán thu, TP Sale) thấy lương buổi học. TB Đào tạo đã thấy đúng các trường này ở `/staff-ops` |
| E2E `ACCEPTED` | Kế toán chi kiêm TP Sale & CSKH thấy học phí ở staff-ops. TP Sale đã thấy học phí ở `/class/:id` |
