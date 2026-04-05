Tiêu đề: Phát triển Chrome Extension tải video Reels từ Instagram và Facebook qua URL.

Nội dung Prompt:

"Tôi muốn xây dựng một Chrome Extension có chức năng tải video Reels từ Instagram và Facebook bằng cách dán đường link (URL). Hãy viết mã nguồn chi tiết cho các file sau:

manifest.json: Sử dụng Manifest V3, cấp các quyền cần thiết (storage, tabs, scripting, host permissions cho facebook.com và instagram.com).

popup.html: Giao diện người dùng gồm:

Một ô Input để dán link video.

Một nút bấm 'Download'.

Khu vực hiển thị trạng thái (đang xử lý, thành công, lỗi).

popup.js: Xử lý logic lấy URL từ input, gửi yêu cầu tải xuống.

background.js (Service Worker): Xử lý việc tải video về máy tính của người dùng.

Yêu cầu kỹ thuật:

Sử dụng JavaScript thuần (Vanilla JS) và CSS để giao diện hiện đại, dễ nhìn.

Phần xử lý tải video: Vì Instagram/Facebook có cơ chế bảo mật cao, hãy gợi ý cách lấy link video trực tiếp (direct link) hoặc sử dụng một thư viện/API bên thứ ba miễn phí để giải mã link Reels.

Đảm bảo file tải về có định dạng .mp4 và đặt tên rõ ràng.

Hãy cung cấp hướng dẫn từng bước để tôi cài đặt và chạy thử extension này trên trình duyệt Chrome."