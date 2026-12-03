# CNXHKH — Đường đua 10 điểm (multiplayer)

Ứng dụng quiz nhiều người dùng: vào bằng biệt danh, xếp hạng dùng chung, trạng thái online realtime, điểm và tiến độ lưu trên Supabase. Giao diện deploy trên Vercel.

## Có gì trong bản này
- 1.299 câu trích từ bộ PDF `KĐA.1300 câu C1_7 CNXHKH.pdf` đã được đưa vào `src/data/questions.json`.
- Đáp án đúng được tách riêng vào bảng `question_key` và không gửi xuống trình duyệt trước khi nộp câu trả lời.
- Người chơi chỉ nhập biệt danh. Ứng dụng tự tạo phiên Supabase Anonymous Auth ở nền; không cần email/mật khẩu.
- Mỗi người chỉ được tính điểm một lần cho mỗi câu; dữ liệu chấm và cộng điểm thực hiện bằng RPC trong database.
- Bảng xếp hạng sắp theo số câu đúng, sau đó số câu đã làm. Điểm quy đổi = số câu đúng / 1.299 × 10.
- Supabase Realtime Presence hiển thị người đang mở phòng học; leaderboard tự cập nhật khi hồ sơ thay đổi.
- Lý thuyết giải thích kèm câu hỏi được giữ từ bản HTML ôn tập hiện có, kèm tên nguồn/trang khi có.

## Bước 1 — Tạo Supabase
1. Vào https://supabase.com và tạo project mới (gói Free).
2. Trong **Authentication → Providers** (hoặc Sign In / Providers), bật **Anonymous Sign-Ins**.
3. Mở **SQL Editor → New query**.
4. Chạy toàn bộ `supabase/schema.sql`.
5. Chạy toàn bộ `supabase/seed_answers.sql` (đưa đáp án của 1.299 câu vào bảng riêng).
6. Vào **Project Settings → API** (hoặc Data API), sao chép Project URL và publishable/anon key.

> Không đưa `service_role` key vào frontend/Vercel. Chỉ dùng publishable/anon key.

## Bước 2 — Chạy thử trên máy
1. Cài Node.js LTS.
2. Trong thư mục dự án, chạy `npm install`.
3. Sao chép `.env.example` thành `.env` (trong Windows có thể dùng Save As và đặt đúng tên `.env`, không thêm `.txt`).
4. Điền `VITE_SUPABASE_URL` và `VITE_SUPABASE_ANON_KEY`.
5. Chạy `npm run dev` rồi mở URL localhost được in ra.

## Bước 3 — Đưa lên Vercel
1. Đẩy toàn bộ thư mục này lên một GitHub repository.
2. Vào https://vercel.com → Add New → Project → Import repository.
3. Framework preset: **Vite**; Build command `npm run build`; Output directory `dist`.
4. Trong Environment Variables thêm:
   - `VITE_SUPABASE_URL` = Project URL
   - `VITE_SUPABASE_ANON_KEY` = publishable/anon key
5. Bấm Deploy. Vercel sẽ cấp link dạng `https://ten-du-an.vercel.app` để gửi vào nhóm Zalo.

## Ghi chú quan trọng
- Chỉ biệt danh, không email/mật khẩu. Vì không có bước xác minh danh tính, người chơi có thể đổi trình duyệt/thiết bị để tạo phiên mới; biệt danh đã dùng sẽ bị khóa duy nhất trong DB. Nếu muốn khôi phục tài khoản giữa thiết bị, cần bổ sung mã PIN hoặc đăng nhập.
- Online là trạng thái realtime khi người chơi đang mở trang và còn kết nối. Mất mạng/đóng tab có thể cần vài giây để presence biến mất.
- Chấm điểm ở database và mỗi câu chỉ cộng một lần. Tuy nhiên đây là hệ thống học nhóm, không phải nền tảng thi có chống gian lận tuyệt đối.
- Bảng xếp hạng là công khai cho người vào trang. Không nhập thông tin cá nhân nhạy cảm làm biệt danh.
- 1.299 câu parse được từ PDF; mục tiêu điểm vẫn chia theo mốc 1.299 câu như mong muốn. Câu thiếu trong file nguồn không được tự tạo thêm.
- File SQL `seed_answers.sql` chứa đáp án, chỉ chạy trong SQL Editor của Supabase. Không đưa file này vào thư mục `public` hay import vào frontend.


## Lưu ý kiểm tra bản triển khai
- `index.html` phải có phần tử `id="app"` vì ứng dụng gắn giao diện vào phần tử này.
- Không tải file `.env` lên GitHub. Chỉ nhập hai biến môi trường trong Vercel.
