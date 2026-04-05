document.addEventListener('DOMContentLoaded', () => {
  const form      = document.getElementById('download-form');
  const urlInput  = document.getElementById('url-input');
  const dlBtn     = document.getElementById('download-btn');
  const pasteBtn  = document.getElementById('paste-btn');
  const statusBox = document.getElementById('status-box');
  const statusIcon = document.getElementById('status-icon');
  const statusText = document.getElementById('status-text');

  // ── Paste button ──
  pasteBtn.addEventListener('click', async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) urlInput.value = text;
      urlInput.focus();
    } catch (_) {
      urlInput.focus();
      document.execCommand('paste');
    }
  });

  // ── Form submit ──
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    let url = urlInput.value.trim();
    if (!url) return;

    // Validate
    if (!url.startsWith('http')) url = 'https://' + url;
    if (!url.includes('facebook.com') && !url.includes('instagram.com') && !url.includes('fb.watch')) {
      showStatus('Vui lòng nhập link Facebook hoặc Instagram hợp lệ!', 'error');
      return;
    }

    // Start
    dlBtn.disabled = true;
    showStatus('Đang phân tích link và tìm video... (có thể mất 10-15 giây)', 'processing');

    chrome.runtime.sendMessage({ action: 'DOWNLOAD_REEL', url }, (response) => {
      dlBtn.disabled = false;

      if (chrome.runtime.lastError) {
        showStatus('Lỗi: ' + chrome.runtime.lastError.message, 'error');
        return;
      }

      if (response && response.success) {
        if (response.recording) {
          showStatus('Đang ghi hình video trực tiếp từ Facebook (chờ video phát xong, file sẽ tự tải về dạng .webm). Đừng đóng trình duyệt!', 'success');
        } else {
          showStatus('Tải xuống đã bắt đầu! Kiểm tra thư mục Downloads.', 'success');
        }
      } else {
        showStatus((response && response.error) || 'Không tìm thấy video.', 'error');
      }
    });
  });

  function showStatus(message, type) {
    statusBox.className = 'status-box ' + type;
    statusText.textContent = message;

    if (type === 'processing') {
      statusIcon.innerHTML = '<div class="spinner"></div>';
    } else if (type === 'success') {
      statusIcon.innerHTML = '<svg width="16" height="16" fill="none" stroke="#22c55e" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M5 13l4 4L19 7"/></svg>';
    } else {
      statusIcon.innerHTML = '<svg width="16" height="16" fill="none" stroke="#ef4444" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M12 9v2m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>';
    }
  }
});
