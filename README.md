# YouTube Speed Viewer

Trang static để dán URL YouTube và yêu cầu player chạy tốc độ cao như 3x hoặc 4x.

## Dùng trên iPhone

Mở trang app bằng Safari hoặc Chrome iOS. Có hai cách dùng:

- Dán link YouTube vào app rồi chọn tốc độ trong app.
- Chọn tốc độ, bấm `Copy chạy ngay`, tạo một bookmark trong Safari/Chrome, sửa URL của bookmark thành đoạn code đã copy, rồi mở bookmark đó khi đang ở trang video.

## Chạy local

Mở `index.html` trực tiếp trong trình duyệt, hoặc dùng một static server bất kỳ.

## Deploy GitHub Pages

1. Tạo repo mới trên GitHub.
2. Upload các file `index.html`, `styles.css`, `app.js`, `README.md`.
3. Vào `Settings` -> `Pages`.
4. Chọn `Deploy from a branch`, branch `main`, folder `/root`.
5. Mở URL Pages mà GitHub cấp.

## Lưu ý iOS

Trang này dùng YouTube IFrame Player API chính thức và gọi `setPlaybackRate(3)` / `setPlaybackRate(4)`. YouTube có quyền giới hạn tốc độ thực tế theo video, trình duyệt, và thiết bị. Nếu iOS chỉ cho tối đa 2x, trang sẽ hiện tốc độ thực tế mà YouTube trả về.

Web app trên iOS không thể tự tiêm JavaScript sang tab Safari/Chrome khác. Phần bookmarklet trong app chỉ giúp copy đoạn mã đúng tốc độ để bạn gắn vào bookmark.
