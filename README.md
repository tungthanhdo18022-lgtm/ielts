# IELTS Mock Test

Web luyện thi IELTS với màn hình giống thi thật trên máy tính: Listening, Reading và Writing. Web chạy hoàn toàn bằng GitHub Pages, không cần máy chủ.

## Bật web lần đầu

1. Vào **Settings → Pages** của repo này.
2. Ở **Source**, chọn **Deploy from a branch**. Chọn nhánh **main**, thư mục **/ (root)**, rồi bấm **Save**.
3. Chờ một hai phút. Địa chỉ web hiện ở đầu trang Pages.

Tài khoản GitHub miễn phí chỉ bật được Pages cho repo công khai (public).

## Đang có gì

- 10 đề Reading Vol 10 (400 câu). Sau khi nộp có giải thích tiếng Việt cho từng câu và nút chỉ đúng chỗ chứa đáp án trong bài.
- 48 đề Writing năm 2026. Năm đề (tháng 12 số 1–4 và tháng 11 số 1) chỉ có Task 2 vì chưa có hình của Task 1.

## Thêm đề và audio

Mở web, vào **Quản lý đề**. Ở đó bạn tạo đề, dán cả đề, tải audio Listening và hình lên, rồi bấm đăng. Để đăng thẳng từ web, bạn cần một fine-grained token của GitHub có quyền **Contents: Read and write** cho riêng repo này. Token chỉ được giữ trong trình duyệt của bạn.

## Chấm Writing (Academic)

Mở trang kết quả, dưới mỗi bài viết có ba cách:

- **Chấm bài bằng AI**: Claude chấm 2 lượt độc lập, nếu lệch thì chấm thêm lượt 3 và lấy mức giữa. Cần khóa Claude API của người dùng. Khóa chỉ nằm trong trình duyệt.
- **Chấm miễn phí qua chat**: chép yêu cầu chấm vào claude.ai rồi dán câu trả lời lại. Chỉ chấm một lượt.
- **Tự chọn band** từng tiêu chí. Giáo viên luôn sửa được điểm.

Cách chấm viết theo band descriptors công khai của IELTS (bản tháng 5/2023): 4 tiêu chí tính riêng, trọng số bằng nhau, Task 2 tính gấp đôi. Mã tự áp các mức trần, ví dụ Task 1 không có overview thì Task Achievement tối đa 5. Từ chép nguyên từ đề không được tính.

Điểm chỉ là ước tính. Khi thử mù với bài đã có điểm người chấm, mỗi bài một lượt:

| Bộ bài | Số bài | Lệch trung bình | Lệch không quá 0,5 band |
|---|---|---|---|
| Bài mẫu Academic của IELTS.org, bản chấm đầu | 15 | 0,47 | 12/15 |
| Bài Task 2 công khai, không rõ người chấm, bản chấm hiện tại | 15 | 0,60 | 12/15 |

Số bài còn ít và được thử ngoài web, nên các con số này chỉ để tham khảo.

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
