# Migration 019 — lịch nhân sự và lưu ý tuần

Áp dụng `019_weekly_notes_and_leave_conflicts.sql` sau 018, trước khi phát hành frontend tương ứng. Deployment preflight yêu cầu schema 19. Không sửa các migration cũ; không cần chuyển đổi hay ghi đè nội dung hiện có.

- Giữ `student_weekly_notes`; thêm `teacher_weekly.content` (mặc định rỗng), giữ các trường tiến trình cũ.
- `lesson_reports` bổ sung `lesson_version` và `weekly_notes` theo hồ sơ/tuần, kèm quyền cập nhật từng mục. Tuần dựa trên thời gian bắt đầu buổi theo Việt Nam.
- `save_consultation_bundle` lưu báo cáo và các lưu ý đã sửa trong một giao dịch. Kiểm tra phiên bản lịch/báo cáo/lưu ý và quyền riêng của từng hồ sơ; bất kỳ lỗi nào cũng rollback toàn bộ. Không đổi trạng thái hoàn thành.
- `teacher_weekly_note` / `save_teacher_weekly_note` phục vụ mục Tiến trình giáo viên, dùng cùng bản ghi với pop-up.
- Cho phép công việc online hoặc họp trùng vắng cả ngày; tiếp tục chặn công việc thực tế, vắng theo giờ, học sinh, giáo viên và nhân sự phụ. Ràng buộc GiST giữ bảo vệ công việc thực tế; trigger kiểm tra các cặp có vắng dưới khóa giao dịch chung với RPC ghi.

Kiểm tra cục bộ: `npm test`, `npm run typecheck`, `npm run lint`, `npm run build`; chạy `PGLITE_ROOT=/path/to/@electric-sql/pglite node tests/role-reports-database.mjs` và các suite database hiện có. Suite báo cáo kiểm tra nâng cấp 018 có dữ liệu và chuỗi migration trên database trống.

Sau khi database được cập nhật, kiểm tra quyền nhân sự/quản lý, lưu gói nhiều giáo viên, xung đột phiên bản, lịch vắng và cập nhật nền trong lúc nhập. Không rollback bằng cách xóa cột chứa dữ liệu; nếu cần sửa, thêm migration tiếp theo.
