/* ============================================================
   Reels Downloader — background.js (Service Worker)
   
   Chiến lược tải video:
   1. Fetch HTML trang gốc → tìm direct link trong mã nguồn
   2. Nếu không có → mở tab ẩn, chờ trang load, bắt request video qua webRequest
   3. Inject script vào tab để tìm <video> element
   
   Không dùng API bên ngoài. Tất cả chạy local bằng cookie trình duyệt của bạn.
   ============================================================ */

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'DOWNLOAD_REEL') {
    downloadReel(request.url)
      .then(() => sendResponse({ success: true }))
      .catch(err => sendResponse({ success: false, error: err.message }));
    return true;
  }
});

// ── Main entry ──────────────────────────────────────────────
async function downloadReel(inputUrl) {
  let url = inputUrl.trim();
  if (!url.startsWith('http')) url = 'https://' + url;

  const isFb = /facebook\.com|fb\.watch/i.test(url);
  const isIg = /instagram\.com/i.test(url);
  if (!isFb && !isIg) throw new Error('Chỉ hỗ trợ link Facebook và Instagram.');

  // ── Bước 1: Thử trích xuất từ HTML gốc ──
  let videoUrl = null;
  try {
    videoUrl = await extractFromHtml(url, isFb);
  } catch (e) {
    console.warn('[Step1] HTML extraction failed:', e.message);
  }

  // ── Bước 2: Mở tab ẩn + bắt network requests ──
  if (!videoUrl) {
    try {
      videoUrl = await extractViaTab(url, isFb);
    } catch (e) {
      console.warn('[Step2] Tab capture failed:', e.message);
    }
  }

  if (!videoUrl) {
    throw new Error('Không tìm thấy video. Link có thể riêng tư, hết hạn, hoặc chưa đăng nhập Facebook/Instagram trên trình duyệt.');
  }

  // ── Tải về ──
  const platform = isFb ? 'Facebook' : 'Instagram';
  const filename = `${platform}_Reel_${Date.now()}.mp4`;

  return new Promise((resolve, reject) => {
    chrome.downloads.download({ url: videoUrl, filename, saveAs: false }, id => {
      if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
      else resolve(id);
    });
  });
}

// ── Bước 1: Fetch HTML rồi regex tìm video URL ─────────────
async function extractFromHtml(url, isFb) {
  const resp = await fetch(url, {
    credentials: 'include',
    redirect: 'follow',
    headers: { 'Accept': 'text/html' }
  });
  if (!resp.ok) return null;
  const html = await resp.text();

  const patterns = isFb ? [
    /"browser_native_hd_url":"(.*?)"/,
    /"browser_native_sd_url":"(.*?)"/,
    /"playable_url_quality_hd":"(.*?)"/,
    /"playable_url":"(.*?)"/,
    /"hd_src":"(.*?)"/,
    /"sd_src":"(.*?)"/,
    /"hd_src_no_ratelimit":"(.*?)"/,
    /"sd_src_no_ratelimit":"(.*?)"/,
    /<meta\s+property="og:video"\s+content="(.*?)"/i,
    /<meta\s+property="og:video:url"\s+content="(.*?)"/i,
  ] : [
    /<meta\s+property="og:video"\s+content="(.*?)"/i,
    /<meta\s+property="og:video:secure_url"\s+content="(.*?)"/i,
    /"video_url":"(.*?)"/,
    /"video_versions":\[.*?"url":"(.*?)"/,
    /"contentUrl":"(.*?)"/,
  ];

  for (const re of patterns) {
    const m = html.match(re);
    if (m && m[1]) {
      const cleaned = unescapeUrl(m[1]);
      if (cleaned.startsWith('http') && !isImageUrl(cleaned)) return cleaned;
    }
  }
  return null;
}

// ── Bước 2: Mở tab ẩn + webRequest + DOM scrape ────────────
async function extractViaTab(url, isFb) {
  const capturedUrls = [];
  let tab = null;

  // Bắt đầu nghe trước khi mở tab
  const listener = (details) => {
    if (tab && details.tabId === tab.id && isVideoNetworkUrl(details.url)) {
      capturedUrls.push(details.url);
    }
  };

  chrome.webRequest.onBeforeRequest.addListener(listener, {
    urls: [
      '*://*.fbcdn.net/*',
      '*://*.cdninstagram.com/*',
      '*://*.facebook.com/*',
      '*://*.instagram.com/*'
    ]
  });

  try {
    tab = await chrome.tabs.create({ url, active: false });
    await waitForTab(tab.id, 20000);
    await sleep(3000);

    // Inject script: tìm <video>, bấm play nếu cần
    await injectAndPlay(tab.id);
    await sleep(4000);

    // Thử lấy từ DOM
    const domUrl = await extractVideoFromDom(tab.id);
    if (domUrl) return domUrl;

    // Thử lấy từ script tags trong page
    const scriptUrl = await extractVideoFromPageScripts(tab.id, isFb);
    if (scriptUrl) return scriptUrl;

    // Chờ thêm network requests
    if (!capturedUrls.length) {
      await injectAndPlay(tab.id);
      await sleep(5000);
    }

    // Chọn URL tốt nhất từ network
    return pickBestVideo(capturedUrls);

  } finally {
    chrome.webRequest.onBeforeRequest.removeListener(listener);
    if (tab) {
      try { await chrome.tabs.remove(tab.id); } catch (_) {}
    }
  }
}

// ── Inject script vào tab để play video ─────────────────────
async function injectAndPlay(tabId) {
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      func: () => {
        // Tìm video element và bấm play
        const vids = document.querySelectorAll('video');
        vids.forEach(v => {
          v.muted = true;
          v.play().catch(() => {});
        });
        // Thử click vào vùng video nếu chưa play
        const playBtns = document.querySelectorAll('[aria-label*="Play"], [aria-label*="play"], [data-testid*="play"]');
        playBtns.forEach(btn => btn.click());
      }
    });
  } catch (e) {
    console.warn('Inject play failed:', e.message);
  }
}

// ── Trích xuất video src từ DOM ─────────────────────────────
async function extractVideoFromDom(tabId) {
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId },
      func: () => {
        const videos = document.querySelectorAll('video');
        for (const v of videos) {
          // Ưu tiên src trực tiếp (không phải blob:)
          if (v.src && v.src.startsWith('http')) return v.src;
          if (v.currentSrc && v.currentSrc.startsWith('http')) return v.currentSrc;
          const source = v.querySelector('source');
          if (source && source.src && source.src.startsWith('http')) return source.src;
        }
        return null;
      }
    });
    return results?.[0]?.result || null;
  } catch (_) {
    return null;
  }
}

// ── Trích xuất video URL từ <script> tags trong page ────────
async function extractVideoFromPageScripts(tabId, isFb) {
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId },
      func: (isFacebook) => {
        const scripts = document.querySelectorAll('script[type="application/json"], script:not([src])');
        const patterns = isFacebook ? [
          /"browser_native_hd_url":"(.*?)"/,
          /"browser_native_sd_url":"(.*?)"/,
          /"playable_url_quality_hd":"(.*?)"/,
          /"playable_url":"(.*?)"/,
          /"hd_src":"(.*?)"/,
          /"sd_src":"(.*?)"/,
        ] : [
          /"video_url":"(.*?)"/,
          /"video_versions":\[.*?"url":"(.*?)"/,
          /"contentUrl":"(.*?)"/,
        ];

        for (const s of scripts) {
          const text = s.textContent || '';
          if (text.length < 50) continue;
          for (const pattern of patterns) {
            const match = text.match(pattern);
            if (match && match[1]) {
              let u = match[1].replace(/\\\//g, '/').replace(/\\u([\dA-Fa-f]{4})/g, (_, g) => String.fromCharCode(parseInt(g, 16)));
              if (u.startsWith('http')) return u;
            }
          }
        }
        return null;
      },
      args: [isFb]
    });
    return results?.[0]?.result || null;
  } catch (_) {
    return null;
  }
}

// ── Helpers ─────────────────────────────────────────────────
function unescapeUrl(raw) {
  return raw
    .replace(/\\u([\dA-Fa-f]{4})/g, (_, g) => String.fromCharCode(parseInt(g, 16)))
    .replace(/\\\//g, '/')
    .replace(/&amp;/g, '&');
}

function isImageUrl(url) {
  return /\.(jpe?g|png|webp|gif)(\?|$|#)/i.test(url);
}

function isVideoNetworkUrl(url) {
  const l = url.toLowerCase();
  // Loại bỏ ảnh, manifest, audio-only
  if (isImageUrl(url)) return false;
  if (/\.(mpd|m3u8|m4s)(\?|$|#)/i.test(l)) return false;
  if (/mime_type=audio/i.test(l)) return false;

  // Nhận dạng video
  if (/\.mp4(\?|$|#)/i.test(l)) return true;
  if (/mime_type=video/i.test(l)) return true;
  if (/video.*fbcdn\.net/i.test(url)) return true;
  if (/\/v\/.*cdninstagram/i.test(url)) return true;
  if (/bytestart=0/i.test(l) && /fbcdn/i.test(l)) return true;

  return false;
}

function pickBestVideo(urls) {
  if (!urls.length) return null;

  // Loại trùng
  const unique = [...new Set(urls)];

  // Ưu tiên HD
  const hd = unique.find(u => /hd|quality_hd|browser_native_hd/i.test(u));
  if (hd) return hd;

  // Ưu tiên URL dài hơn (thường = chất lượng cao hơn)
  unique.sort((a, b) => b.length - a.length);
  return unique[0];
}

function waitForTab(tabId, timeout) {
  return new Promise(resolve => {
    const timer = setTimeout(() => {
      chrome.tabs.onUpdated.removeListener(onUpdate);
      resolve();
    }, timeout);

    function onUpdate(id, info) {
      if (id === tabId && info.status === 'complete') {
        clearTimeout(timer);
        chrome.tabs.onUpdated.removeListener(onUpdate);
        resolve();
      }
    }
    chrome.tabs.onUpdated.addListener(onUpdate);
  });
}

function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}
