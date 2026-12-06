# Migration 015 — Báo cáo theo vai trò

Áp dụng `015_role_work_reports.sql` sau 014 và trước frontend tương ứng. Không sửa hoặc chạy lại migration cũ. Nếu database thiếu RPC tư vấn từ 014, lệnh `DROP FUNCTION IF EXISTS` vẫn cho phép 015 hoàn tất; không cần tạo lại RPC cũ. Nếu lần chạy trước thất bại và transaction đã rollback, chạy lại toàn bộ 015 đã sửa. Migration chạy trong một transaction, dùng khóa chung với các RPC ghi lịch/hồ sơ.

## Nguồn dữ liệu và quyền

- Tư vấn: một `consultation_reports` cho mỗi `lesson_id`, dùng chung giữa các tư vấn viên và các hồ sơ giáo viên liên kết. `student_id` có thể null cho tư vấn giáo viên. Bản nháp được phụ huynh có liên kết đọc ngay như trước; chỉ nộp mới bắt buộc tình hình chung.
- Trị liệu: `lesson_work_reports` unique `(lesson_id, employee_id, role)`, hiện role chỉ là `therapy`. Nhân sự sửa đúng bản ghi của mình; admin sửa mọi bản ghi hợp lệ. Buổi kết hợp kiểm tra vai trò từ lịch, bao gồm nhân sự phụ.
- Quyền đọc danh bạ của nhân sự không đồng nghĩa quyền sửa. Tư vấn đơn giữ quyền phân công học sinh/giáo viên hiện hành. Phụ huynh không được đọc RPC nội bộ, bảng trị liệu hoặc tóm tắt trị liệu trong hồ sơ.
- Báo cáo có `status`, thông tin nộp, `version`, người cập nhật và audit. Nháp được phép rỗng; nội dung từng trường tối đa 20.000 ký tự. Lịch hủy, hồ sơ ngừng hoạt động hoặc lịch chưa chọn người chính không được sửa báo cáo.
- Lịch giữ `report_summary` tối đa 240 ký tự và trạng thái tổng hợp do trigger tính; `report_content` rỗng cho ba loại công việc đã chuyển đổi. Chỉ khi mọi báo cáo cần có đã nộp thì buổi mới có trạng thái báo cáo đã nộp. Hoàn thành và tính giờ độc lập với báo cáo.

## API

- `lesson_reports(p_lesson uuid)`: nội bộ đọc báo cáo tư vấn chung, danh sách nhân sự trị liệu/báo cáo tương ứng và quyền sửa từng khối.
- `save_role_report(p_lesson uuid, p_role text, p_employee uuid, p_version integer, p_action text, p_content jsonb)`: `consultation` dùng năm trường `participants/general/theory/practice/gratitude`; `therapy` dùng `content` và ID nhân sự tham gia. `p_action` là `draft` hoặc `submit`. Bản mới dùng version 0; sai phiên bản trả `40001`. Với tư vấn, employee truyền null vì báo cáo chung cả buổi.
- `save_student_report('consultation', ...)` chuyển tiếp vào cùng logic có kiểm tra phiên bản; lưu ý tuần giữ nguyên. RPC tư vấn cũ không có phiên bản được gỡ; `update_my_work` không còn ghi nội dung báo cáo cho ba loại trên.
- `student_profile` bổ sung `work_reports` nội bộ và `employees.short_name`. Dữ liệu phụ huynh không chứa nội dung/tóm tắt trị liệu.
- `report_schema_version()` trả số 15, không chứa dữ liệu hồ sơ; dùng để kiểm tra điều kiện deploy.

## Chuyển đổi và vận hành

Mọi `report_content` cũ có nội dung được lưu nguyên văn, kèm dấu gán cho nhân sự chính, trong `legacy_support_archive` với entity `role_report_migration` (chỉ admin đọc). Báo cáo tư vấn có cấu trúc được ưu tiên giữ nguyên. Nếu chưa có, nội dung cũ chuyển vào `general`; nếu người chính có vai trò trị liệu, nội dung chuyển vào báo cáo trị liệu của họ. Không nhân bản cho nhân sự phụ. Thời gian/người nộp cũ được giữ; người cập nhật chưa xác định để null thay vì gán giả một tài khoản.

Migration kiểm tra dữ liệu lưu trữ và bản ghi đích trước khi xóa nội dung ở nguồn cũ. Nội dung khác báo cáo tư vấn chuẩn chỉ giữ trong kho lịch sử, không tự chia sẻ thêm. Sau khi có báo cáo, không đổi hồ sơ, người tham gia hoặc vai trò của buổi; tạo buổi mới nếu cần điều chỉnh quan hệ đó.

Workflow GitHub Pages kiểm tra `report_schema_version()` bằng cấu hình public trước build/deploy. Nếu database chưa có 015, workflow dừng và bản đã deploy được giữ nguyên. Áp dụng migration vào đúng project rồi chạy lại workflow. Đây không phải bước tự áp dụng migration production. Sắp xếp migration và deploy gần nhau: frontend cũ không thể tiếp tục dùng RPC ghi tư vấn đã gỡ.

Sau migration, đối chiếu số bản lưu `role_report_migration`, báo cáo tư vấn/trị liệu, trạng thái nộp, mẫu hồ sơ giáo viên và nội dung của nhân sự chính. Giữ backup database trước rollout; không rollback bằng cách chép báo cáo mới trở lại một ô chung.

## Kiểm tra

Tại thư mục `ganh-xiec`:

```sh
npm test
npm run typecheck
npm run lint
npm run build
PGLITE_ROOT=/path/to/@electric-sql/pglite node tests/role-reports-database.mjs
```

Chạy thêm mọi `tests/*database.mjs` với cùng `PGLITE_ROOT`. Script mới kiểm tra nâng cấp dữ liệu qua 014→015 và toàn bộ chuỗi migration trên database trống, phân quyền, phiên bản, quyền nhân sự phụ, tư vấn giáo viên, chuyển đổi và giới hạn dữ liệu phụ huynh. Unit test kiểm tra tuần UTC+7 qua tháng/năm, giờ mới nhất, tách nhân sự và phút trong khung giờ.
