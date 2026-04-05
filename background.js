/* ============================================================
   Reels Downloader — background.js v5
   
   GIẢI PHÁP CHÍNH CHO FACEBOOK:
   Thay vì cho Chrome tự tải URL (bị Facebook chặn/trả file sai),
   extension sẽ TỰ FETCH toàn bộ video vào bộ nhớ, xác nhận nó
   là MP4 thật, rồi chuyển thành data URL để tải — ĐẢM BẢO file
   tải về chính xác là video gốc.
   ============================================================ */

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'DOWNLOAD_REEL') {
    downloadReel(request.url)
      .then(result => sendResponse({ success: true, ...result }))
      .catch(err => sendResponse({ success: false, error: err.message }));
    return true;
  }
});

// ═══════════════════════════════════════════════════════════
async function downloadReel(inputUrl) {
  let url = inputUrl.trim();
  if (!url.startsWith('http')) url = 'https://' + url;
  const isFb = /facebook\.com|fb\.watch|fb\.com/i.test(url);
  const isIg = /instagram\.com/i.test(url);
  if (!isFb && !isIg) throw new Error('Chỉ hỗ trợ link Facebook và Instagram.');
  if (isIg) return downloadInstagram(url);
  return downloadFacebook(url);
}

// ═══════════════════════════════════════════════════════════
//  INSTAGRAM (ĐÃ OK)
// ═══════════════════════════════════════════════════════════
async function downloadInstagram(url) {
  let videoUrl = await extractIgHtml(url).catch(() => null);
  if (!videoUrl) videoUrl = await igTabFallback(url);
  if (!videoUrl) throw new Error('Không tìm thấy video Instagram.');
  return directDownload(videoUrl, `Instagram_Reel_${Date.now()}.mp4`);
}

async function extractIgHtml(url) {
  const r = await fetch(url, { credentials: 'include', redirect: 'follow', headers: { Accept: 'text/html' } });
  if (!r.ok) return null;
  const html = await r.text();
  for (const re of [
    /<meta\s+property="og:video"\s+content="(.*?)"/i,
    /<meta\s+property="og:video:secure_url"\s+content="(.*?)"/i,
    /"video_url":"(.*?)"/,
    /"video_versions":\[.*?"url":"(.*?)"/,
    /"contentUrl":"(.*?)"/,
  ]) {
    const m = html.match(re);
    if (m?.[1]) { const u = unescape(m[1]); if (u.startsWith('http') && !/\.(jpe?g|png|webp|gif)/i.test(u)) return u; }
  }
  return null;
}

async function igTabFallback(url) {
  const captured = [];
  let tab = null, listener = null;
  try {
    listener = d => { if (tab && d.tabId === tab.id && isIgVideo(d.url)) captured.push(d.url); };
    chrome.webRequest.onBeforeRequest.addListener(listener, { urls: ['*://*.cdninstagram.com/*'] });
    tab = await chrome.tabs.create({ url, active: false });
    await tabReady(tab.id, 20000); await sleep(3000);
    await playVideos(tab.id); await sleep(4000);
    const dom = await domVideoSrc(tab.id);
    if (dom) return dom;
    await playVideos(tab.id); await sleep(5000);
    return captured[0] || null;
  } finally {
    if (listener) chrome.webRequest.onBeforeRequest.removeListener(listener);
    if (tab) try { await chrome.tabs.remove(tab.id); } catch (_) {}
  }
}

// ═══════════════════════════════════════════════════════════
//  FACEBOOK — FETCH + VERIFY + DATA URL DOWNLOAD
// ═══════════════════════════════════════════════════════════
async function downloadFacebook(url) {
  const fname = `Facebook_Reel_${Date.now()}.mp4`;
  const allUrls = [];
  let tabId = null;

  // ── Thu thập URL từ mọi nguồn ──
  
  // Nguồn 1: Tab ẩn + page scripts + network capture
  try {
    const r = await fbTabCollect(url);
    tabId = r.tabId;
    allUrls.push(...r.urls);
  } catch (e) { console.warn('[S1]', e.message); }

  // Nguồn 2: mbasic.facebook.com
  try { allUrls.push(...(await fbMbasic(url))); } catch (e) { console.warn('[S2]', e.message); }

  // Nguồn 3: Plugin embed
  try { allUrls.push(...(await fbPlugin(url))); } catch (e) { console.warn('[S3]', e.message); }

  // Loại trùng + loại rác
  const unique = filterUrls(allUrls);
  console.log('[FB] Candidates:', unique.length);

  // ── THỬ TỪNG URL: fetch toàn bộ → verify → data URL download ──
  for (const candidateUrl of unique) {
    try {
      console.log('[FB] Trying:', candidateUrl.substring(0, 100));
      const result = await fetchVerifyAndSave(candidateUrl, fname);
      if (result) {
        if (tabId) chrome.tabs.remove(tabId).catch(() => {});
        return result;
      }
    } catch (e) {
      console.warn('[FB] URL failed:', e.message);
    }
  }

  // ── FALLBACK: Ghi hình ──
  console.log('[FB] All URLs failed. Recording fallback...');
  if (!tabId) {
    try {
      const t = await chrome.tabs.create({ url, active: false });
      tabId = t.id;
      await tabReady(tabId, 25000); await sleep(5000);
      await playVideos(tabId); await sleep(3000);
    } catch (_) { throw new Error('Không thể mở trang Facebook.'); }
  }

  try {
    await recordFromTab(tabId, `Facebook_Reel_${Date.now()}.webm`);
    return { recording: true };
  } catch (e) {
    if (tabId) chrome.tabs.remove(tabId).catch(() => {});
    throw new Error('Không tải được video. Link có thể riêng tư hoặc bạn chưa đăng nhập Facebook.');
  }
}

// ═══════════════════════════════════════════════════════════
//  FETCH + VERIFY + SAVE (PHẦN QUAN TRỌNG NHẤT)
//  Fetch toàn bộ file trong service worker → kiểm tra byte →
//  convert sang data:video/mp4;base64 → chrome.downloads
// ═══════════════════════════════════════════════════════════
async function fetchVerifyAndSave(videoUrl, filename) {
  const resp = await fetch(videoUrl, { credentials: 'include' });
  if (!resp.ok) return null;

  const buffer = await resp.arrayBuffer();
  const bytes = new Uint8Array(buffer);

  // ─ KIỂM TRA ─
  // Quá nhỏ (< 50KB) → không phải video
  if (bytes.length < 50000) {
    console.log('[verify] Too small:', bytes.length);
    return null;
  }

  // Bắt đầu bằng '<' → HTML
  if (bytes[0] === 0x3C) {
    console.log('[verify] HTML content');
    return null;
  }

  // Kiểm tra MP4 box type ở byte 4-7
  if (bytes.length >= 8) {
    const box = String.fromCharCode(bytes[4], bytes[5], bytes[6], bytes[7]);
    // DASH fragment → bỏ
    if (['styp', 'moof', 'sidx'].includes(box)) {
      console.log('[verify] DASH fragment:', box);
      return null;
    }
    // MP4 thật (ftyp) hoặc các box hợp lệ khác
    if (!['ftyp', 'moov', 'free', 'mdat', 'wide', 'pnot', 'skip'].includes(box)) {
      // Kiểm tra content-type từ response
      const ct = (resp.headers?.get?.('content-type') || '').toLowerCase();
      if (!ct.includes('video') && !ct.includes('octet-stream')) {
        console.log('[verify] Unknown format, box:', box, 'ct:', ct);
        return null;
      }
    }
  }

  console.log('[verify] PASSED! Size:', bytes.length, 'bytes');

  // ─ CONVERT SANG DATA URL ─
  const base64 = bufferToBase64(buffer);
  const dataUrl = `data:video/mp4;base64,${base64}`;

  // ─ TẢI VỀ ─
  return new Promise((resolve, reject) => {
    chrome.downloads.download({
      url: dataUrl,
      filename: filename,
      saveAs: false
    }, (downloadId) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
      } else {
        resolve({ downloadId });
      }
    });
  });
}

// Base64 encode chunked (tránh stack overflow với file lớn)
function bufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  const CHUNK = 8192;
  let binary = '';
  for (let i = 0; i < bytes.length; i += CHUNK) {
    const slice = bytes.subarray(i, Math.min(i + CHUNK, bytes.length));
    binary += String.fromCharCode.apply(null, slice);
  }
  return btoa(binary);
}

// ═══════════════════════════════════════════════════════════
//  FACEBOOK: Thu thập URL từ tab ẩn
// ═══════════════════════════════════════════════════════════
async function fbTabCollect(url) {
  const urls = [];
  let tab = null, listener = null;

  try {
    listener = d => {
      if (tab && d.tabId === tab.id && isFbVideo(d.url)) urls.push(d.url);
    };
    chrome.webRequest.onBeforeRequest.addListener(listener, { urls: ['*://*.fbcdn.net/*', '*://*.facebook.com/*'] });

    tab = await chrome.tabs.create({ url, active: false });
    await tabReady(tab.id, 25000);
    await sleep(5000);
    await playVideos(tab.id);
    await sleep(4000);

    // Quét toàn bộ innerHTML tìm video URLs
    const pageUrls = await scrapePageUrls(tab.id);
    urls.push(...pageUrls);

    // DOM video src
    const dom = await domVideoSrc(tab.id);
    if (dom) urls.push(dom);

    // Chờ thêm network
    await playVideos(tab.id);
    await sleep(5000);

    chrome.webRequest.onBeforeRequest.removeListener(listener);
    return { tabId: tab.id, urls };
  } catch (e) {
    if (listener) chrome.webRequest.onBeforeRequest.removeListener(listener);
    throw e;
  }
}

async function scrapePageUrls(tabId) {
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId },
      func: () => {
        const found = [];
        const src = document.documentElement.innerHTML;
        const regexes = [
          /"browser_native_hd_url":"(.*?)"/g, /"browser_native_hd_url_no_ratelimit":"(.*?)"/g,
          /"playable_url_quality_hd":"(.*?)"/g, /"hd_src":"(.*?)"/g, /"hd_src_no_ratelimit":"(.*?)"/g,
          /"browser_native_sd_url":"(.*?)"/g, /"browser_native_sd_url_no_ratelimit":"(.*?)"/g,
          /"sd_src":"(.*?)"/g, /"sd_src_no_ratelimit":"(.*?)"/g,
          /"playable_url":"(.*?)"/g, /"progressive_url":"(.*?)"/g,
          /property="og:video[^"]*"\s+content="(.*?)"/g,
        ];
        for (const re of regexes) {
          for (const m of src.matchAll(re)) {
            if (m[1]) {
              let u = m[1].replace(/\\\//g, '/').replace(/\\u([\dA-Fa-f]{4})/g, (_, g) => String.fromCharCode(parseInt(g, 16))).replace(/&amp;/g, '&');
              if (u.includes('dash') || u.includes('.mpd') || u.includes('.m3u8')) continue;
              if (u.startsWith('http')) found.push(u);
            }
          }
        }
        return found;
      }
    });
    return results?.[0]?.result || [];
  } catch (_) { return []; }
}

// ═══════════════════════════════════════════════════════════
//  FACEBOOK: mbasic fallback
// ═══════════════════════════════════════════════════════════
async function fbMbasic(originalUrl) {
  const results = [];
  const vid = fbVideoId(originalUrl);
  const urls = [];
  if (vid) urls.push(`https://mbasic.facebook.com/video.php?v=${vid}`);
  try { const u = new URL(originalUrl); u.hostname = 'mbasic.facebook.com'; urls.push(u.toString()); } catch (_) {}

  for (const mUrl of urls) {
    try {
      const r = await fetch(mUrl, { credentials: 'include', redirect: 'follow', headers: { Accept: 'text/html' } });
      if (!r.ok) continue;
      const html = await r.text();
      for (const m of html.matchAll(/href="\/video_redirect\/\?src=([^"&]+)/g)) {
        if (m[1]) { const d = decodeURIComponent(m[1]); if (d.startsWith('http')) results.push(d); }
      }
      const og = html.match(/<meta[^>]+property="og:video"[^>]+content="([^"]+)"/i);
      if (og?.[1]) { const u = og[1].replace(/&amp;/g, '&'); if (u.startsWith('http')) results.push(u); }
    } catch (_) {}
  }
  return results;
}

// ═══════════════════════════════════════════════════════════
//  FACEBOOK: Plugin embed fallback
// ═══════════════════════════════════════════════════════════
async function fbPlugin(originalUrl) {
  const results = [];
  const enc = encodeURIComponent(originalUrl);
  for (const pUrl of [
    `https://www.facebook.com/plugins/video.php?href=${enc}&show_text=false&width=560`,
    `https://www.facebook.com/plugins/post.php?href=${enc}&show_text=false&width=560`
  ]) {
    try {
      const r = await fetch(pUrl, { credentials: 'include', redirect: 'follow', headers: { Accept: 'text/html' } });
      if (!r.ok) continue;
      const html = await r.text();
      for (const re of [/"browser_native_hd_url":"(.*?)"/g, /"hd_src":"(.*?)"/g, /"browser_native_sd_url":"(.*?)"/g, /"sd_src":"(.*?)"/g, /"playable_url":"(.*?)"/g]) {
        for (const m of html.matchAll(re)) {
          if (m[1]) {
            let u = m[1].replace(/\\\//g, '/').replace(/\\u([\dA-Fa-f]{4})/g, (_, g) => String.fromCharCode(parseInt(g, 16))).replace(/&amp;/g, '&');
            if (!u.includes('dash') && !u.includes('.mpd') && u.startsWith('http')) results.push(u);
          }
        }
      }
    } catch (_) {}
  }
  return results;
}

// ═══════════════════════════════════════════════════════════
//  GHI HÌNH FALLBACK (100% chắc chắn)
// ═══════════════════════════════════════════════════════════
async function recordFromTab(tabId, filename) {
  const results = await chrome.scripting.executeScript({
    target: { tabId }, world: 'MAIN',
    func: (fname) => {
      const video = document.querySelector('video');
      if (!video) throw new Error('Không tìm thấy video.');
      video.muted = false; video.loop = false; video.removeAttribute('loop');
      try { video.currentTime = 0; } catch (_) {}
      const stream = video.captureStream ? video.captureStream() : video.mozCaptureStream?.();
      if (!stream) throw new Error('captureStream không được hỗ trợ.');
      const mime = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'].find(m => MediaRecorder.isTypeSupported(m)) || '';
      const rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      const chunks = [];
      rec.ondataavailable = e => { if (e.data?.size > 0) chunks.push(e.data); };
      rec.onstop = () => {
        const blob = new Blob(chunks, { type: mime || 'video/webm' });
        const u = URL.createObjectURL(blob);
        const a = document.createElement('a'); a.href = u; a.download = fname;
        a.style.display = 'none'; document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(u), 30000);
      };
      video.play().catch(() => {});
      setTimeout(() => {
        rec.start(1000);
        const stop = () => { if (rec.state !== 'inactive') rec.stop(); };
        video.addEventListener('ended', stop, { once: true });
        video.addEventListener('pause', () => { if (video.ended) stop(); });
        setTimeout(stop, (Number.isFinite(video.duration) ? Math.ceil(video.duration * 1000) + 3000 : 120000));
      }, 500);
      return { started: true, duration: video.duration || 0 };
    },
    args: [filename]
  });
  if (!results?.[0]?.result?.started) throw new Error('Ghi hình thất bại.');
  return results[0].result;
}

// ═══════════════════════════════════════════════════════════
//  SHARED HELPERS
// ═══════════════════════════════════════════════════════════
function fbVideoId(url) {
  try {
    const u = new URL(url);
    for (const p of [/\/(?:reel|videos?)\/(\d+)/i, /\/watch\/?\?v=(\d+)/i, /story_fbid=(\d+)/i]) {
      const m = (u.pathname + u.search).match(p);
      if (m) return m[1];
    }
    return null;
  } catch (_) { return null; }
}

async function playVideos(tabId) {
  try {
    await chrome.scripting.executeScript({ target: { tabId }, func: () => {
      document.querySelectorAll('video').forEach(v => { v.muted = true; v.play().catch(() => {}); });
      document.querySelectorAll('[aria-label*="Play"],[aria-label*="play"],[data-testid*="play"]').forEach(b => { try { b.click(); } catch (_) {} });
    }});
  } catch (_) {}
}

async function domVideoSrc(tabId) {
  try {
    const r = await chrome.scripting.executeScript({ target: { tabId }, func: () => {
      for (const v of document.querySelectorAll('video')) {
        if (v.src?.startsWith('http') && !v.src.startsWith('blob:')) return v.src;
        if (v.currentSrc?.startsWith('http') && !v.currentSrc.startsWith('blob:')) return v.currentSrc;
      }
      return null;
    }});
    return r?.[0]?.result || null;
  } catch (_) { return null; }
}

function unescape(s) {
  return s.replace(/\\u([\dA-Fa-f]{4})/g, (_, g) => String.fromCharCode(parseInt(g, 16))).replace(/\\\//g, '/').replace(/&amp;/g, '&');
}

function filterUrls(urls) {
  const seen = new Set();
  return urls.filter(u => {
    if (seen.has(u)) return false; seen.add(u);
    const l = u.toLowerCase();
    if (/\.(jpe?g|png|webp|gif)(\?|$|#)/i.test(l)) return false;
    if (/\.(mpd|m3u8|m4s)(\?|$|#)/i.test(l)) return false;
    if (/mime_type=audio/i.test(l)) return false;
    return true;
  });
}

function isFbVideo(u) {
  const l = u.toLowerCase();
  if (/\.(jpe?g|png|webp|gif|mpd|m3u8)(\?|$|#)/i.test(l)) return false;
  if (/mime_type=audio/i.test(l)) return false;
  if (/video.*fbcdn\.net/i.test(u) && /\.mp4/i.test(l)) return true;
  if (/\.mp4(\?|$|#)/i.test(l) && /fbcdn/i.test(l)) return true;
  if (/mime_type=video%2Fmp4/i.test(l)) return true;
  return false;
}

function isIgVideo(u) {
  const l = u.toLowerCase();
  if (/\.(jpe?g|png|webp|gif)(\?|$|#)/i.test(l)) return false;
  if (/\.mp4(\?|$|#)/i.test(l)) return true;
  if (/cdninstagram.*\/v\//i.test(u)) return true;
  return false;
}

function directDownload(url, filename) {
  return new Promise((resolve, reject) => {
    chrome.downloads.download({ url, filename, saveAs: false }, id => {
      if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
      else resolve({ downloadId: id });
    });
  });
}

function tabReady(tabId, timeout) {
  return new Promise(resolve => {
    const t = setTimeout(() => { chrome.tabs.onUpdated.removeListener(fn); resolve(); }, timeout);
    function fn(id, info) {
      if (id === tabId && info.status === 'complete') { clearTimeout(t); chrome.tabs.onUpdated.removeListener(fn); resolve(); }
    }
    chrome.tabs.onUpdated.addListener(fn);
  });
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }
