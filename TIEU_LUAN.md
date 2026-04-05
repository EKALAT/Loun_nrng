# TIỂU LUẬN

## ĐỀ TÀI:
### **"Nghiên cứu và xây dựng tiện ích mở rộng trình duyệt hỗ trợ tải video Reels từ Facebook và Instagram"**

> **Tên tiếng Anh:** *Research and Development of a Browser Extension for Downloading Reels Videos from Facebook and Instagram*

---

## 1. GIỚI THIỆU ĐỀ TÀI

### 1.1 Lý do chọn đề tài
Trong bối cảnh nội dung video ngắn (Short-form Video) đang trở thành xu hướng chủ đạo trên các nền tảng mạng xã hội như Facebook Reels và Instagram Reels, nhu cầu lưu trữ và tải video về thiết bị cá nhân ngày càng tăng cao. Tuy nhiên, các nền tảng này không cung cấp chức năng tải video trực tiếp, và việc sử dụng các trang web bên thứ ba tiềm ẩn nhiều rủi ro về bảo mật và quyền riêng tư.

Tiểu luận này nghiên cứu và xây dựng một **tiện ích mở rộng trình duyệt (Browser Extension)** cho Google Chrome, cho phép người dùng tải video Reels một cách nhanh chóng, an toàn và không phụ thuộc vào dịch vụ bên ngoài.

### 1.2 Mục tiêu nghiên cứu
- Tìm hiểu kiến trúc và cơ chế hoạt động của Chrome Extension theo chuẩn Manifest V3.
- Phân tích cấu trúc trang web và cách các nền tảng mạng xã hội phân phối nội dung video.
- Xây dựng tiện ích hoàn chỉnh có khả năng trích xuất và tải video Reels từ Facebook và Instagram.
- Đánh giá hiệu quả và hạn chế của giải pháp đề xuất.

### 1.3 Phạm vi nghiên cứu
- Trình duyệt: Google Chrome (phiên bản 109 trở lên)
- Nền tảng hỗ trợ: Facebook Reels, Instagram Reels
- Định dạng video đầu ra: MP4, WebM

---

## 2. CÁC CÔNG NGHỆ SỬ DỤNG

### 2.1 Ngôn ngữ lập trình

| Ngôn ngữ | Vai trò | Phiên bản |
|-----------|---------|-----------|
| **HTML5** | Xây dựng giao diện người dùng (Popup UI) | HTML5 |
| **CSS3** | Thiết kế giao diện, hiệu ứng, responsive | CSS3 |
| **JavaScript (ES2022+)** | Logic xử lý chính, tương tác API trình duyệt | ECMAScript 2022 |

### 2.2 Nền tảng và Framework

| Công nghệ | Mô tả |
|------------|-------|
| **Google Chrome Extension Platform** | Nền tảng phát triển tiện ích mở rộng cho trình duyệt Chrome |
| **Manifest V3** | Phiên bản mới nhất của kiến trúc Chrome Extension (thay thế Manifest V2), tối ưu về bảo mật và hiệu suất |
| **Service Worker** | Thay thế Background Pages trong MV3, xử lý logic nền không cần DOM |

### 2.3 Chrome Extension APIs

| API | Chức năng trong dự án |
|-----|----------------------|
| **chrome.runtime** | Giao tiếp giữa Popup và Service Worker thông qua hệ thống message passing |
| **chrome.tabs** | Tạo, quản lý và theo dõi trạng thái các tab trình duyệt |
| **chrome.scripting** | Inject và thực thi JavaScript trong ngữ cảnh trang web (Content Script Injection) |
| **chrome.downloads** | Điều khiển trính quản lý tải xuống của Chrome, lưu file về máy |
| **chrome.webRequest** | Theo dõi và phân tích các yêu cầu mạng (Network Requests) từ các tab |

### 2.4 Web APIs

| API | Vai trò |
|-----|---------|
| **Fetch API** | Gửi HTTP requests để tải nội dung trang web và dữ liệu video |
| **DOM API** | Truy vấn và thao tác các phần tử HTML trong trang web |
| **Blob API** | Xử lý dữ liệu nhị phân (binary data) của file video |
| **MediaRecorder API** | Ghi hình video đang phát trên trang web (phương án dự phòng) |
| **HTMLMediaElement.captureStream()** | Bắt luồng media từ thẻ `<video>` để ghi hình |
| **URL.createObjectURL()** | Tạo URL tạm thời từ Blob để tải file |
| **ArrayBuffer / Uint8Array** | Xử lý và kiểm tra dữ liệu nhị phân ở mức byte (magic bytes verification) |
| **Base64 Encoding (btoa)** | Mã hóa dữ liệu nhị phân thành chuỗi ký tự để tạo Data URL |

### 2.5 Kỹ thuật trích xuất video

| Kỹ thuật | Mô tả |
|----------|-------|
| **HTML Parsing (RegEx)** | Phân tích mã nguồn HTML để tìm URL video trong thẻ `<meta>` và dữ liệu JSON nhúng |
| **Network Request Interception** | Giám sát các request mạng từ tab để bắt URL video khi trang phát video |
| **DOM Scraping** | Inject script vào trang để quét thẻ `<video>`, `<script>` tìm direct link |
| **Content Script Injection** | Chèn mã JavaScript vào trang Facebook/Instagram để truy cập dữ liệu nội bộ |
| **MP4 Magic Bytes Verification** | Kiểm tra 8 bytes đầu tiên của file để xác nhận định dạng MP4 thật (ftyp box) |
| **Data URL Download** | Chuyển đổi video thành `data:video/mp4;base64,...` để đảm bảo tải đúng nội dung |

### 2.6 Công cụ phát triển

| Công cụ | Chức năng |
|---------|-----------|
| **Visual Studio Code** | Trình soạn thảo mã nguồn chính |
| **Google Chrome DevTools** | Debug, kiểm tra network, console log |
| **Chrome Extension Developer Mode** | Cài đặt và thử nghiệm extension cục bộ |
| **Git & GitHub** | Quản lý phiên bản mã nguồn |

---

## 3. KIẾN TRÚC HỆ THỐNG

### 3.1 Sơ đồ kiến trúc tổng quan

```
┌─────────────────────────────────────────────────────┐
│                  CHROME BROWSER                      │
│                                                      │
│  ┌──────────┐    Message     ┌───────────────────┐  │
│  │ Popup UI │ ◄────────────► │  Service Worker   │  │
│  │ (HTML/   │   Passing      │  (background.js)  │  │
│  │  CSS/JS) │                │                   │  │
│  └──────────┘                │  ┌─────────────┐  │  │
│                              │  │ Fetch API   │  │  │
│  ┌──────────────────────┐    │  │ (HTML Parse)│  │  │
│  │   Facebook/Instagram │◄───│  ├─────────────┤  │  │
│  │   Web Pages          │    │  │ webRequest  │  │  │
│  │                      │    │  │ (Network    │  │  │
│  │  ┌────────────────┐  │    │  │  Capture)   │  │  │
│  │  │ Injected Script│◄─┼────│  ├─────────────┤  │  │
│  │  │ (DOM Scraping) │  │    │  │ scripting   │  │  │
│  │  └────────────────┘  │    │  │ (Inject)    │  │  │
│  └──────────────────────┘    │  ├─────────────┤  │  │
│                              │  │ downloads   │  │  │
│  ┌──────────────────────┐    │  │ (Save File) │  │  │
│  │   Downloads Folder   │◄───│  └─────────────┘  │  │
│  │   (Video.mp4)        │    └───────────────────┘  │
│  └──────────────────────┘                            │
└─────────────────────────────────────────────────────┘
```

### 3.2 Cấu trúc thư mục dự án

```
Extension/
├── manifest.json          # Cấu hình Extension (Manifest V3)
├── background.js          # Service Worker — logic xử lý chính
├── popup.html             # Giao diện người dùng
├── popup.js               # Logic giao diện Popup
├── style.css              # Stylesheet giao diện
└── images/
    ├── icon16.png         # Icon 16x16px
    ├── icon48.png         # Icon 48x48px
    └── icon128.png        # Icon 128x128px
```

### 3.3 Luồng xử lý chính (Workflow)

```
Người dùng dán link
        │
        ▼
   Popup.js gửi URL đến Service Worker
        │
        ▼
   Nhận dạng nền tảng (Facebook / Instagram)
        │
        ├──► Instagram ──► Fetch HTML ──► Tìm og:video ──► Tải xuống
        │
        └──► Facebook ──► Chiến lược nhiều tầng:
                │
                ├── Tầng 1: Mở tab ẩn + Quét page scripts
                ├── Tầng 2: mbasic.facebook.com
                ├── Tầng 3: Facebook plugin embed
                ├── Tầng 4: Network request capture
                │
                ▼
           Fetch toàn bộ video vào bộ nhớ
                │
                ▼
           Kiểm tra magic bytes (ftyp = MP4 hợp lệ?)
                │
                ├── ✅ Hợp lệ ──► Convert Base64 ──► Data URL ──► Tải xuống
                │
                └── ❌ Không hợp lệ ──► MediaRecorder ghi hình ──► Tải .webm
```

---

## 4. CÁC TÍNH NĂNG CHÍNH

| # | Tính năng | Mô tả |
|---|-----------|-------|
| 1 | Tải Reels từ Facebook | Hỗ trợ link dạng `/reel/`, `/share/r/`, `/watch/`, `fb.watch` |
| 2 | Tải Reels từ Instagram | Hỗ trợ link dạng `/reel/`, `/p/` |
| 3 | Xác minh nội dung file | Kiểm tra MP4 magic bytes trước khi lưu, tránh file corrupt |
| 4 | Phương án dự phòng | MediaRecorder tự động kích hoạt khi không tìm được direct link |
| 5 | Giao diện hiện đại | Dark theme, hiệu ứng mượt, nút Paste nhanh |
| 6 | Không phụ thuộc API ngoài | Tất cả xử lý local, không gửi dữ liệu đến server bên thứ ba |
| 7 | Đặt tên file tự động | Tự động đặt tên theo nền tảng + timestamp |

---

## 5. PHÂN TÍCH KỸ THUẬT CHUYÊN SÂU

### 5.1 Manifest V3 vs Manifest V2

| Tiêu chí | Manifest V2 (cũ) | Manifest V3 (sử dụng) |
|-----------|-------------------|------------------------|
| Background | Persistent Background Pages | Event-driven Service Workers |
| Bảo mật | Cho phép `eval()`, `innerHTML` | Chặn mã động, CSP nghiêm ngặt |
| Network | `webRequestBlocking` | `declarativeNetRequest` |
| Hiệu suất | Tốn bộ nhớ liên tục | Chỉ chạy khi cần |

### 5.2 Giải pháp vượt qua cơ chế bảo mật của Facebook

Facebook sử dụng nhiều lớp bảo vệ nội dung video:
- **DASH Streaming (Dynamic Adaptive Streaming over HTTP):** Video được chia thành các phân đoạn nhỏ (fragments).
- **Blob URL:** Video được phát qua `blob:` URL, không thể tải trực tiếp.
- **Cookie-based Authentication:** CDN yêu cầu cookie phiên đăng nhập hợp lệ.
- **CORS Restrictions:** Hạn chế truy cập cross-origin đến tài nguyên video.

**Giải pháp của dự án:**
1. **Host Permissions:** Khai báo quyền truy cập `*://*.fbcdn.net/*` để bypass CORS từ Service Worker.
2. **Credentials Include:** Gửi kèm cookie khi fetch để đảm bảo CDN phản hồi video thật.
3. **Binary Verification:** Kiểm tra `ftyp` box (ISO Base Media File Format) để phân biệt MP4 hoàn chỉnh với DASH fragment (`styp`/`moof`).
4. **Data URL Approach:** Fetch → Base64 encode → Download qua data URL để tránh Chrome tự fetch lại URL (có thể bị chặn).

### 5.3 Cấu trúc file MP4 (ISO BMFF)

```
┌──────────────────────────────┐
│  Box Size (4 bytes)          │
│  Box Type "ftyp" (4 bytes)   │  ◄── Magic bytes kiểm tra
│  Major Brand                 │
│  Minor Version               │
│  Compatible Brands           │
├──────────────────────────────┤
│  moov box (metadata)         │
├──────────────────────────────┤
│  mdat box (actual video data)│
└──────────────────────────────┘
```

---

## 6. KẾT QUẢ ĐẠT ĐƯỢC

| Tiêu chí | Kết quả |
|-----------|---------|
| Tải Reels Instagram | ✅ Hoạt động ổn định |
| Tải Reels Facebook | ✅ Hoạt động với nhiều tầng fallback |
| Chất lượng video | HD/SD tùy thuộc vào nguồn |
| Thời gian xử lý | 10-40 giây tùy kích thước video |
| Tương thích | Chrome 109+ (Manifest V3) |
| Bảo mật dữ liệu | Không gửi dữ liệu ra bên ngoài |

---

## 7. HẠN CHẾ VÀ HƯỚNG PHÁT TRIỂN

### 7.1 Hạn chế
- Yêu cầu người dùng phải đăng nhập Facebook/Instagram trên trình duyệt.
- Video riêng tư (private) không thể tải được.
- Facebook thường xuyên thay đổi cấu trúc HTML, có thể cần cập nhật regex.
- Phương án ghi hình (MediaRecorder) cho chất lượng thấp hơn direct download.

### 7.2 Hướng phát triển
- Hỗ trợ thêm TikTok, YouTube Shorts.
- Xây dựng phiên bản cho Firefox (WebExtensions API).
- Thêm tùy chọn chất lượng video (HD/SD).
- Tích hợp tải hàng loạt (batch download).
- Phát triển giao diện quản lý lịch sử tải xuống.

---

## 8. TÀI LIỆU THAM KHẢO

1. Google Chrome Developers. (2024). *Chrome Extensions - Manifest V3*. https://developer.chrome.com/docs/extensions/mv3/
2. Google Chrome Developers. (2024). *Chrome Extension APIs Reference*. https://developer.chrome.com/docs/extensions/reference/
3. MDN Web Docs. (2024). *Fetch API*. https://developer.mozilla.org/en-US/docs/Web/API/Fetch_API
4. MDN Web Docs. (2024). *MediaRecorder API*. https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder
5. ISO/IEC 14496-12:2022. *ISO Base Media File Format (ISOBMFF)*. International Organization for Standardization.
6. W3C. (2024). *Media Source Extensions (MSE)*. https://www.w3.org/TR/media-source/
7. IETF RFC 8216. (2017). *HTTP Live Streaming*. https://tools.ietf.org/html/rfc8216
8. MPEG-DASH. (2024). *Dynamic Adaptive Streaming over HTTP*. ISO/IEC 23009-1.

---

> **Sinh viên thực hiện:** PHOMMASENG EKALAT  
> **Công cụ phát triển:** Visual Studio Code, Google Chrome, Git  
> **Repository:** https://github.com/EKALAT/Loun_nrng
