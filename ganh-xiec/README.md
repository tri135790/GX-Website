# Gánh Xiếc — Không gian quản trị

Website quản lý lịch dạy 1–1, nhân sự, học sinh, phụ huynh và tiến trình tuần. React/TypeScript, Vite, FullCalendar và Supabase PostgreSQL/Auth.

## Chạy local

```sh
npm ci
npm run dev
```

Mở http://localhost:5173. Khi chưa cấu hình Supabase, ứng dụng hiện **bản xem thử** có nhãn rõ ràng. Dữ liệu mẫu chỉ nằm trong bộ nhớ trình duyệt, mất khi tải lại. Không nhập hồ sơ thật vào bản này. Khi có cấu hình Supabase, bản mẫu tự tắt và người dùng phải đăng nhập.

## Kết nối Supabase

Xem hướng dẫn từng bước, kiểm thử và deploy trong [docs/DEPLOY.md](docs/DEPLOY.md).

1. Database: chạy lần lượt migration `001` đến `010` trong `supabase/migrations/` cho project mới. Database hiện có chỉ chạy các migration chưa áp dụng, đúng thứ tự; không chạy lại migration cũ. Áp dụng 009 rồi `010_consultation_therapy.sql` trước khi phát hành frontend này; xem `docs/MIGRATION-010.md`.
2. Frontend: copy `.env.example` thành `.env.local`, điền `VITE_SUPABASE_URL` và `VITE_SUPABASE_PUBLISHABLE_KEY` (`sb_publishable_...`).
3. Supabase Auth: cấu hình Site URL/Redirect URLs, OAuth và SMTP.
4. Deploy Edge Function `invitations`, đặt `APP_URL` bằng URL website. Secret chỉ ở Supabase.
5. GitHub: thêm hai variables công khai như bước 2, chọn Pages → GitHub Actions, push `main`. Workflow đã có sẵn.

Xem [hướng dẫn deploy đầy đủ](docs/DEPLOY.md), gồm cả domain gốc và project path.

### Tài khoản và mật khẩu

- Email có profile không thể mời lại; admin chỉnh role/khóa trong Tài khoản.
- Email mời mở ứng dụng để xác thực. Người dùng có thể dùng “Quên mật khẩu” để đặt mật khẩu sau khi xác thực, hoặc đăng nhập Google/Facebook cùng email.
- Nếu Supabase từ chối gửi lại vì danh tính Auth đã tồn tại nhưng chưa có profile, quản trị viên cần kiểm tra danh tính đó trong Supabase Dashboard, xác minh tình trạng và gửi lại email xác thực/khôi phục. Endpoint trả lỗi rõ ràng, không báo gửi thành công giả.
- Employee/parents chỉ có màn hình chào; chỉ đọc profile của chính họ. UI và quyền truy cập hồ sơ của các role đó sẽ được làm ở giai đoạn sau.

## Chức năng

- Mở trực tiếp lịch dạy; tổng giờ theo bộ lọc, chi tiết thu gọn và danh sách việc cần xử lý.
- Lịch ngày/tuần/tháng/danh sách; lọc nhân sự, học sinh, hình thức, trạng thái. Kéo thả mở form xác nhận.
- Lặp theo các ngày trong tuần, tối đa một năm mỗi lần tạo. Thay đổi riêng một buổi hoặc các buổi chưa hoàn thành tiếp theo trong chuỗi, lưu nguyên tử.
- Giờ kế hoạch không gồm buổi hủy; giờ thực dạy chỉ gồm hoàn thành. Vắng tính 0 thực dạy. Thay đổi thời lượng cần lý do.
- Tạo/sửa/ngừng hoạt động employee/student/parent; phân công chính/phối hợp; gia đình nhiều–nhiều.
- Hồ sơ học sinh gồm Thông tin, Tiến trình, Báo cáo, Đánh giá và Phụ huynh; lưu ý tuần/báo cáo tư vấn chia sẻ ngay, ATEC/Stress lưu lịch sử bất biến. Nhật ký và Bài tập đang chờ triển khai.
- Lời mời qua server, role trong database, chống ghi đè bằng version, audit cho mọi thay đổi, bảo vệ admin cuối cùng.

## Kiểm tra

```sh
npm run test
npm run typecheck
npm run build
```

Test domain kiểm tra mốc tuần theo Việt Nam, cộng giờ và trùng lịch. Test database bổ sung trong `tests/database.mjs` chạy bằng PostgreSQL WASM (PGlite); xem hướng dẫn trong file. Kiểm thử OAuth, SMTP và restore backup phải được thực hiện trên project thật sau cấu hình.

## Vận hành

Tách project thử nghiệm và production. Chọn chính sách backup phù hợp gói Supabase, xuất backup trước migration và thử khôi phục vào project thử nghiệm trước khi nhập hồ sơ thật. Kiểm tra lỗi đăng nhập/gửi email trong Supabase Logs; audit nghiệp vụ nằm trong `audit_log`, chỉ admin được đọc. App không ghi token hoặc ghi chú học sinh vào console.

Bản đầu tải toàn bộ dữ liệu admin theo từng trang 1.000 hàng; phù hợp triển khai ban đầu. Khi dữ liệu lớn, chuyển lịch/hồ sơ sang truy vấn theo khoảng ngày và phân trang UI trước khi mở rộng sử dụng.

Trang Employee và hướng dẫn cập nhật database: [docs/EMPLOYEE.md](docs/EMPLOYEE.md).

Cập nhật hồ sơ học sinh và đánh giá: [docs/MIGRATION-011.md](docs/MIGRATION-011.md). Áp dụng migration 011 trước frontend mới.

Cập nhật quyền đọc nhân sự, hồ sơ giáo viên và lịch tuần: [migration 012](docs/MIGRATION-012.md). Áp dụng 012 sau 011 trước frontend tương ứng.
