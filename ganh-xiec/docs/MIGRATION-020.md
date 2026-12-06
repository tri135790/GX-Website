# Migration 020 — nhân sự chỉ tự tạo giờ Khác

Áp dụng `020_employee_other_work_only.sql` sau 019 và trước khi phát hành frontend. Migration chứa đầy đủ sửa lỗi ghi chú của 016, kể cả project đã lên schema 19 nhưng bỏ sót 016. Không cần chạy riêng 016; không chạy lại migration cũ sau 020 vì có thể khôi phục quyền tạo giờ cũ.

RPC `employee_create_work(jsonb)` chỉ nhận `work_kind=report` của chính nhân sự đang hoạt động. Ghi chú tùy chọn và lịch lặp vẫn được lưu. Giữ kiểm tra phiên bản, trạng thái ban đầu, người tham gia, trùng lịch và rollback cả nhóm khi một bản ghi sai. Quyền admin và cập nhật lịch cũ giữ nguyên.

Migration chạy trong giao dịch, không chuyển đổi lịch hoặc báo cáo hiện có. Mốc `report_schema_version()` tăng lên 20; deployment preflight chặn frontend mới khi database chưa đạt mốc này.

Kiểm tra trước triển khai: typecheck, lint, npm test, build và `PGLITE_ROOT=/path/to/@electric-sql/pglite node tests/role-reports-database.mjs`. Suite kiểm tra nâng cấp đầy đủ/thiếu 016, ghi chú/lịch lặp, sai chủ sở hữu, loại công việc bị cấm, tài khoản bị khóa, rollback nhóm và quyền tạo lịch của admin.

Sau khi được ủy quyền cập nhật production: chạy migration 020, xác nhận `select public.report_schema_version();` trả 20, rồi chạy lại workflow deploy nếu lần push trước đã bị preflight chặn. Kiểm tra bằng tài khoản nhân sự và admin; dữ liệu thử phải nằm trong giao dịch rollback hoặc môi trường thử nghiệm. Không rollback bằng cách chạy lại 016 vì sẽ mở lại quyền tạo các loại giờ khác.
