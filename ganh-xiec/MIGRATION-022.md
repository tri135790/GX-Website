# Migration 022 — Giờ Khác và định dạng báo cáo

Áp dụng **một lần**, sau migration 021, bằng toàn bộ file
`supabase/migrations/022_other_hours_and_rich_reports.sql`.
Không chạy lại các migration 016–021 và không chỉ đổi số schema.

## Thay đổi

- Giờ Khác đang lên lịch tự tính khi kết thúc, kể cả lịch cũ. Lịch hủy hoặc
  thiếu nhân sự chính không được tính. Lịch đã hoàn thành giữ phút đã ghi nhận.
  Các hàm đọc suy ra giờ/trạng thái; không cập nhật hàng loạt trạng thái,
  version, tác giả hay thời điểm nộp. Tổng giờ kỳ trước có thể tăng.
- `formats` JSONB được bổ sung cho lessons, consultation_reports,
  lesson_work_reports, student_weekly_notes, teacher_weekly. Văn bản thuần và
  năm trường tư vấn vẫn giữ nguyên. Mỗi trường định dạng chứa
  `{version:1, paragraphs:[[{text, bold?, italic?, underline?, href?}]]}`.
  Nội dung ghép các đoạn bằng xuống dòng phải trùng văn bản thuần.
- save_role_report, save_student_report, save_consultation_bundle và
  employee_create_work nhận thêm `formats` trong JSON hiện có.
  save_teacher_weekly_note và update_my_work nhận `p_formats` tùy chọn ở cuối;
  lời gọi cũ vẫn hợp lệ. employee_save chỉ được gửi định dạng cho note.
- Nội dung sửa bằng client cũ tự bỏ định dạng không còn khớp ở trường đã sửa.
  Phụ huynh không nhận định dạng báo cáo nội bộ của lessons.
- Báo cáo tư vấn chỉ chuyển sang bài đọc trong mục Báo cáo của hồ sơ;
  nhập/sửa vẫn là năm trường, không gộp dữ liệu trong database.

## Phát hành

1. Chỉ áp dụng SQL lên production sau khi có ủy quyền cập nhật database thật.
2. Nếu schema hiện tại là 21, chạy toàn bộ migration 022 trong SQL Editor.
   File có transaction; lỗi bất kỳ phải xử lý nguyên nhân, không bỏ qua câu lệnh.
3. Xác minh bằng câu lệnh chỉ đọc:

```sql
select public.report_schema_version(); -- 22
select to_regprocedure('public.save_teacher_weekly_note(uuid,date,integer,text,jsonb)'),
       to_regprocedure('public.update_my_work(uuid,integer,text,text,jsonb)');
select table_name, column_name from information_schema.columns
where table_schema='public' and column_name='formats'
order by table_name; -- 5 bảng
```

4. Chạy lại workflow GitHub Pages trên commit mới. Preflight yêu cầu schema >=22;
   khi database vẫn ở 21, workflow sẽ chặn phát hành, website cũ vẫn hoạt động.
5. Xác nhận Khác đã hết giờ có giờ thực tế, không vào Cần xử lý; Ghi chú nằm cuối
   pop-up; năm trường tư vấn lưu được định dạng và mục Báo cáo đọc đầy đủ.

Không hạ schema hoặc xóa cột để khắc phục lỗi chạy lại migration. Frontend cũ
có thể đọc văn bản thuần; không rollback dữ liệu chỉ vì cần rollback frontend.

## Kiểm tra cục bộ

`npm run typecheck`, `npm run lint`, `npm test`, `npm run build`.
Database: `PGLITE_ROOT=/path/to/@electric-sql/pglite node tests/role-reports-database.mjs`.
Suite giữ kiểm thử 015–021 theo phiên bản lịch sử, sau đó kiểm tra nâng cấp 022
bằng `tests/rich-reports-database.mjs`, và kiểm tra toàn bộ chuỗi trên database trống.
