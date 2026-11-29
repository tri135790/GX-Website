# Hồ sơ giáo viên, quyền đọc nhân sự và lịch tuần

Áp dụng `supabase/migrations/012_staff_directory_calendar.sql` sau 011, trước frontend tương ứng. Migration thêm `employees.short_name` mặc định rỗng và chỉ mở quyền SELECT; không sửa migration cũ hoặc dữ liệu mục tiêu/tiến trình giáo viên.

## Quyền truy cập

Nhân sự đang hoạt động đọc toàn bộ lịch, hồ sơ nhân sự, học sinh, giáo viên khách hàng, báo cáo/đánh giá và liên kết/thông tin phụ huynh qua SELECT RLS, `employee_workspace`, `student_profile` và `family_weekly`. Báo cáo công việc nháp được trả cho nhân sự; phép chiếu phụ huynh giữ nguyên.

`employee_assigned` và `can_access_teacher` giữ nguyên ý nghĩa phân công. `student_profile.can_edit` vẫn dựa trên quyền ghi cũ và trạng thái học sinh. Các RPC ghi không thay đổi; form chỉ dùng hồ sơ có quyền tạo giờ. Không mở đọc tài khoản, lời mời, audit hoặc chức năng quản trị. Workspace chỉ trả ID/tên tác giả cần để hiển thị.

## Hiển thị và giờ

- Giáo viên dùng danh sách chung, chỉ có Thông tin/Tiến trình. Tiến trình hiển thị giờ tư vấn, buổi và `report_content` theo tuần. Dữ liệu mục tiêu/tiến trình cũ còn trong database nhưng ẩn khỏi UI.
- Nhân sự có viết tắt trên lịch, dự phòng tên đầy đủ. Trường `notes` giữ dữ liệu, đổi nhãn thành Kinh nghiệm làm việc.
- Ngoại lệ khớp chính xác tên `HD`, `Lê Thị Phương Hoa`: bỏ khỏi danh sách giờ/công suất; tổng thời lượng chỉ loại buổi không còn người tham gia khác. Tổng Tư vấn/Trị liệu và mục Khác vẫn tính theo loại việc; vì vậy không cộng các tổng loại việc để suy ra Tổng giờ làm. Thống kê hồ sơ cá nhân giữ quy tắc cũ.
- Lịch tuần 44px/giờ, chọn theo bước 30 phút; mặc định từ 08:00 và cuộn đủ 24 giờ. Thẻ chọn thử của FullCalendar không có dữ liệu buổi; dùng renderer mặc định để tránh lỗi khi kéo chọn.

## Kiểm thử

```sh
npm test
npm run typecheck
npm run lint
npm run build
PGLITE_ROOT=/path/to/@electric-sql/pglite node tests/staff-directory-database.mjs
```

Bộ database 012 nâng cấp từ dữ liệu cũ và kiểm tra viết tắt, quyền đọc ngoài phân công, ghi bị từ chối, ghi hợp lệ, tài khoản bị khóa, phụ huynh và anonymous. Các bộ database phiên bản trước vẫn kiểm tra migration lịch sử của chúng.

Kiểm tra trình duyệt: kéo chuột/touch 09:00–10:30, đóng form, nút tạo, lịch chỉ đọc, cuộn tới 00:00/23:00, thẻ 30 phút, họp nhóm, ngày/tháng/danh sách và mobile. Smoke test tài khoản thật sau khi áp dụng SQL trên môi trường đích. Commit/push không tự áp dụng migration Supabase.
