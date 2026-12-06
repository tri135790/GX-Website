# Migration 021 — xóa lịch tự tạo

Triển khai sau 020, trước frontend; deployment preflight yêu cầu schema 21. Chỉ áp dụng production khi được ủy quyền. Nếu workflow bị chặn vì schema cũ, chạy lại sau khi áp dụng 020 và 021.

`lessons.created_by` được trigger gán từ `auth.uid()` khi tạo lịch và không cho sửa. Lịch cũ giữ NULL; không suy đoán người tạo. Employee workspace đã trả toàn bộ bản ghi nên nhận trường này tự động.

RPC mới `employee_delete_work(p_anchor uuid, p_scope text, p_snapshot jsonb)` chỉ cho nhân sự đang hoạt động xóa lịch mình tạo, còn thuộc chính mình. Scope `one` hoặc `future` (cùng chuỗi, từ buổi đang mở trở đi). Snapshot gồm ID, version và deletable của toàn bộ phạm vi, kể cả lịch không đủ quyền. Kiểm tra lại dưới khóa giao dịch; sai snapshot thì rollback. Cho xóa mọi trạng thái, bao gồm đã hoàn thành; tổng giờ giảm tương ứng.

RPC xóa báo cáo công việc và tư vấn gắn trực tiếp với lịch, rồi xóa lịch cùng dữ liệu phụ thuộc. Nhật ký xóa được giữ; hồ sơ và lưu ý tuần không bị xóa. Quyền/RPC xóa của admin giữ nguyên. UI hiển thị số lịch, số buổi đã hoàn thành, giờ bị trừ và số lịch giữ lại trước khi yêu cầu xác nhận.

Họp được loại khỏi hàm xác định Cần xử lý dùng chung; lịch và tổng giờ Họp vẫn hiển thị như trước.

Kiểm thử: typecheck, lint, npm test, build và suite `tests/role-reports-database.mjs` với PGLITE_ROOT. Suite bao gồm nâng cấp 020/021, chống giả mạo người tạo, quyền xóa, xung đột snapshot, chuỗi có lịch người khác, báo cáo liên quan và audit. Không rollback bằng cách xóa cột người tạo; sửa tiếp bằng migration mới.
