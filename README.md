# IELTS Mock Test

Web luyện thi IELTS với màn hình giống thi thật trên máy tính, gồm Listening và Reading. Web chạy hoàn toàn bằng GitHub Pages, không cần máy chủ.

## Bật web lần đầu

1. Vào **Settings → Pages** của repo này.
2. Ở **Source**, chọn **Deploy from a branch**. Chọn nhánh **main**, thư mục **/ (root)**, rồi bấm **Save**.
3. Chờ một hai phút. Địa chỉ web hiện ở đầu trang Pages.

Tài khoản GitHub miễn phí chỉ bật được Pages cho repo công khai (public).

## Đang có gì

- Mục **Practice**: các bài Reading lẻ, mỗi bài 20 phút, tìm theo tên, dạng câu hỏi và tiến độ (177 bài).
- Reading Vol 10 (10 đề), Vol 9 (12 đề), Vol 8 (12 đề), Vol 7 (16 đề), Vol 6 (10 đề), Vol 5 (10 đề), Vol 4 (10 đề), Vol 3 (10 đề), Vol 2 (10 đề), Vol 1 (9 đề), Listening Vol 10 (10 đề, có audio), Vol 9 (9 đề, có audio), Vol 8 (8 đề, có audio), Vol 7 (11 đề, có audio), Vol 6 (9 đề, có audio), Vol 5 (10 đề, có audio), Vol 4 (10 đề, có audio), Vol 3 (10 đề, có audio), Vol 2 (9 đề, có audio) và Vol 1 (10 đề, có audio). Sau khi nộp có giải thích tiếng Việt cho từng câu và nút chỉ đúng chỗ chứa đáp án trong bài đọc hoặc lời thoại.

## Thêm đề và audio

Mở web, vào **Quản lý đề**. Ở đó bạn tạo đề, dán cả đề, tải audio Listening và hình lên, rồi bấm đăng. Các đề có cùng phần đầu tên, ví dụ `Listening Vol 1 - Test 1` và `Listening Vol 1 - Test 2`, tự gom thành một bộ có bìa ở trang chủ. Để đăng thẳng từ web, bạn cần một fine-grained token của GitHub có quyền **Contents: Read and write** cho riêng repo này. Token chỉ được giữ trong trình duyệt của bạn.

## Kết quả làm bài

Kết quả nằm trong trình duyệt của người làm. Đổi máy hoặc xóa dữ liệu trình duyệt thì sẽ không còn.

## Kiểm tra (dành cho người sửa mã)

```bash
node --test test/unit.mjs
```

```bash
node test/e2e.js
```

```bash
node test/published.js
```

Hai lệnh sau cần Playwright và Chromium.

---

Đây là web luyện tập độc lập. IELTS là nhãn hiệu của chủ sở hữu, không liên quan đến web này.
