# Migration 023 — Tải chi tiết lịch khi mở

Áp dụng một lần sau 022 bằng toàn bộ file `supabase/migrations/023_lazy_work_details.sql`.
Không chạy lại 022. Chỉ cập nhật production sau khi có ủy quyền.

## Tải theo nhu cầu và bảo vệ form

Frontend gọi `employee_workspace(false)` để lấy lịch tóm tắt, không lấy nội dung,
ghi chú, định dạng và các bản lưu ý tuần. Lời gọi không tham số vẫn trả dữ liệu cũ.
Admin chỉ chọn các cột cần cho lịch/thống kê. `work_detail(uuid)` tải một lịch khi
mở, chỉ cho admin/nhân sự đang hoạt động như quyền workspace hiện hành; báo cáo
vẫn dùng RPC riêng sau khi mở chi tiết. Form giữ snapshot độc lập với refresh nền.
Refresh cùng lịch không xóa component báo cáo; kéo chọn chữ từ trong form ra nền
không đóng modal, Escape lúc đang dùng bộ gõ cũng không đóng modal.

Sau khi SQL thành công, kiểm tra `select public.report_schema_version();` trả về 23, rồi chạy lại workflow frontend. Preflight yêu cầu >=23. Không thay đổi nội dung báo cáo hoặc dữ liệu lịch cũ.
