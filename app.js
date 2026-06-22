const YOUTUBE_ID_RE = /^[a-zA-Z0-9_-]{11}$/;
const SPEEDS = [1, 1.5, 2, 3, 4];

const form = document.querySelector("#video-form");
const urlInput = document.querySelector("#video-url");
const playerFrame = document.querySelector("#player-frame");
const speedRow = document.querySelector("#speed-row");
const rateForm = document.querySelector("#rate-form");
const customRateInput = document.querySelector("#custom-rate");
const actualRate = document.querySelector("#actual-rate");
const statusLine = document.querySelector("#status");
const bookmarkletCode = document.querySelector("#bookmarklet-code");
const bookmarkletActions = document.querySelector(".bookmarklet-actions");

let player = null;
let apiReadyPromise = null;
let preferredRate = readInitialRate();
let lastVideo = null;
let playerReady = false;
let rateTimers = [];
let activeBookmarkletKind = "sticky";

setRequestedRate(preferredRate, false);
renderBookmarkletCode();
hydrateFromQuery();

form.addEventListener("submit", (event) => {
  event.preventDefault();

  const parsed = parseYouTubeInput(urlInput.value);
  if (!parsed) {
    setStatus("Link YouTube không hợp lệ.", true);
    return;
  }

  loadVideo(parsed.videoId, parsed.startSeconds);
});

speedRow.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-rate]");
  if (!button) return;

  setRequestedRate(Number(button.dataset.rate), true);
});

rateForm.addEventListener("submit", (event) => {
  event.preventDefault();
  setRequestedRate(Number(customRateInput.value), true);
});

bookmarkletActions.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-bookmarklet]");
  if (!button) return;

  copyBookmarklet(button.dataset.bookmarklet);
});

function hydrateFromQuery() {
  const params = new URLSearchParams(window.location.search);
  const queryUrl = params.get("url");
  const queryVideo = params.get("v");
  const queryRate = Number(params.get("r"));
  const queryStart = parseTimestamp(params.get("t") || params.get("start"));

  if (Number.isFinite(queryRate) && queryRate > 0) {
    setRequestedRate(queryRate, false);
  }

  const parsed = queryUrl ? parseYouTubeInput(queryUrl) : null;
  if (parsed) {
    urlInput.value = queryUrl;
    loadVideo(parsed.videoId, parsed.startSeconds);
    return;
  }

  if (queryVideo && YOUTUBE_ID_RE.test(queryVideo)) {
    urlInput.value = `https://www.youtube.com/watch?v=${queryVideo}`;
    loadVideo(queryVideo, queryStart || 0);
  }
}

function readInitialRate() {
  const saved = Number(localStorage.getItem("yt-speed-viewer-rate"));
  return Number.isFinite(saved) && saved > 0 ? clampRate(saved) : 3;
}

function loadYouTubeApi() {
  if (window.YT && window.YT.Player) {
    return Promise.resolve(window.YT);
  }

  if (apiReadyPromise) {
    return apiReadyPromise;
  }

  apiReadyPromise = new Promise((resolve) => {
    window.onYouTubeIframeAPIReady = () => resolve(window.YT);

    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    script.async = true;
    document.head.appendChild(script);
  });

  return apiReadyPromise;
}

async function loadVideo(videoId, startSeconds = 0) {
  lastVideo = { videoId, startSeconds };
  setStatus("Đang tải player...");

  try {
    await loadYouTubeApi();
  } catch (error) {
    setStatus("Không tải được YouTube IFrame API.", true);
    return;
  }

  syncUrl(videoId, startSeconds);

  if (player && playerReady) {
    player.loadVideoById({ videoId, startSeconds });
    scheduleRateApply();
    return;
  }

  if (player && typeof player.destroy === "function") {
    player.destroy();
  }

  playerReady = false;
  playerFrame.innerHTML = '<div id="yt-player"></div>';

  const playerVars = {
    playsinline: 1,
    rel: 0,
    iv_load_policy: 3
  };

  if (window.location.protocol === "http:" || window.location.protocol === "https:") {
    playerVars.origin = window.location.origin;
  }

  player = new window.YT.Player("yt-player", {
    width: "100%",
    height: "100%",
    videoId,
    playerVars,
    events: {
      onReady: handlePlayerReady,
      onStateChange: handlePlayerStateChange,
      onPlaybackRateChange: handlePlaybackRateChange,
      onError: handlePlayerError
    }
  });
}

function handlePlayerReady() {
  playerReady = true;
  setStatus("Player đã sẵn sàng.");
  scheduleRateApply();
}

function handlePlayerStateChange(event) {
  if (!window.YT) return;

  if (
    event.data === window.YT.PlayerState.PLAYING ||
    event.data === window.YT.PlayerState.BUFFERING ||
    event.data === window.YT.PlayerState.CUED
  ) {
    scheduleRateApply();
  }

  verifyRate();
}

function handlePlaybackRateChange(event) {
  updateActualRate(Number(event.data));
  markActiveRate(Number(event.data));
  verifyRate();
}

function handlePlayerError(event) {
  const messages = {
    2: "Video ID không hợp lệ.",
    5: "Video này không phát được trong HTML5 player.",
    100: "Video không tồn tại hoặc đang private.",
    101: "Chủ video không cho nhúng vào website.",
    150: "Chủ video không cho nhúng vào website.",
    153: "YouTube cần thông tin referrer để phát video."
  };

  setStatus(messages[event.data] || "YouTube báo lỗi khi phát video.", true);
}

function setRequestedRate(rate, applyNow) {
  const nextRate = clampRate(rate);
  preferredRate = nextRate;
  customRateInput.value = stripTrailingZeroes(nextRate);
  localStorage.setItem("yt-speed-viewer-rate", String(nextRate));
  markRequestedRate(nextRate);
  renderBookmarkletCode();

  if (applyNow) {
    scheduleRateApply();
    syncUrl();
  }
}

async function copyBookmarklet(kind) {
  activeBookmarkletKind = kind === "single" ? "single" : "sticky";
  const code = renderBookmarkletCode();

  bookmarkletCode.focus();
  bookmarkletCode.select();
  bookmarkletCode.setSelectionRange(0, code.length);

  let copied = false;
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(code);
      copied = true;
    } catch (error) {
      copied = false;
    }
  }

  if (!copied) {
    try {
      copied = document.execCommand("copy");
    } catch (error) {
      copied = false;
    }
  }

  const label = activeBookmarkletKind === "single" ? "bản 1 lần" : "bản chạy ngay";
  setStatus(
    copied
      ? `Đã copy ${label} ${stripTrailingZeroes(preferredRate)}x.`
      : "Không copy tự động được; hãy chọn và copy ô code bên dưới.",
    !copied
  );
}

function renderBookmarkletCode() {
  const code = buildBookmarklet(activeBookmarkletKind);
  bookmarkletCode.value = code;

  bookmarkletActions.querySelectorAll("button[data-bookmarklet]").forEach((button) => {
    button.classList.toggle("is-selected", button.dataset.bookmarklet === activeBookmarkletKind);
  });

  return code;
}

function buildBookmarklet(kind) {
  const rate = stripTrailingZeroes(preferredRate);

  if (kind === "single") {
    return `javascript:(()=>{const r=${rate};document.querySelectorAll('video,audio').forEach(v=>{v.playbackRate=r;v.defaultPlaybackRate=r;});})()`;
  }

  return `javascript:(()=>{const r=${rate};clearInterval(window.__speedHack);window.__speedHack=setInterval(()=>document.querySelectorAll('video,audio').forEach(v=>{v.playbackRate=r;v.defaultPlaybackRate=r;}),500);})()`;
}

function scheduleRateApply() {
  clearRateTimers();

  if (!player || !playerReady || !Number.isFinite(preferredRate)) {
    return;
  }

  [0, 250, 900, 1800].forEach((delay) => {
    rateTimers.push(window.setTimeout(() => {
      try {
        player.setPlaybackRate(preferredRate);
      } catch (error) {
        setStatus("Chưa đặt được tốc độ cho player.", true);
        return;
      }

      verifyRate();
    }, delay));
  });
}

function clearRateTimers() {
  rateTimers.forEach((timer) => window.clearTimeout(timer));
  rateTimers = [];
}

function verifyRate() {
  if (!player || !playerReady) return;

  let actual = 1;
  let available = [1];

  try {
    actual = Number(player.getPlaybackRate()) || 1;
  } catch (error) {
    return;
  }

  try {
    const rates = player.getAvailablePlaybackRates();
    if (Array.isArray(rates) && rates.length) {
      available = rates.map(Number).filter(Number.isFinite);
    }
  } catch (error) {
    available = [actual];
  }

  updateActualRate(actual);
  markActiveRate(actual);

  if (Math.abs(actual - preferredRate) < 0.01) {
    setStatus(`Đang yêu cầu và nhận ${stripTrailingZeroes(actual)}x.`);
    return;
  }

  const maxAvailable = Math.max(...available);
  if (maxAvailable < preferredRate && maxAvailable > 1) {
    setStatus(`YouTube hiện chỉ trả về tối đa ${stripTrailingZeroes(maxAvailable)}x trên thiết bị này.`);
    return;
  }

  setStatus(`Đã yêu cầu ${stripTrailingZeroes(preferredRate)}x, tốc độ thực tế là ${stripTrailingZeroes(actual)}x.`);
}

function updateActualRate(rate) {
  actualRate.textContent = `${stripTrailingZeroes(rate)}x`;
}

function markRequestedRate(rate) {
  speedRow.querySelectorAll("button[data-rate]").forEach((button) => {
    const buttonRate = Number(button.dataset.rate);
    button.classList.toggle("was-requested", Math.abs(buttonRate - rate) < 0.01);
  });
}

function markActiveRate(rate) {
  speedRow.querySelectorAll("button[data-rate]").forEach((button) => {
    const buttonRate = Number(button.dataset.rate);
    button.classList.toggle("is-active", Math.abs(buttonRate - rate) < 0.01);
  });
}

function parseYouTubeInput(rawValue) {
  const raw = rawValue.trim();
  if (YOUTUBE_ID_RE.test(raw)) {
    return { videoId: raw, startSeconds: 0 };
  }

  const normalized = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`;
  let url;
  try {
    url = new URL(normalized);
  } catch (error) {
    return null;
  }

  const host = url.hostname.replace(/^www\./, "").replace(/^m\./, "");
  const pathParts = url.pathname.split("/").filter(Boolean);
  let videoId = null;

  if (host === "youtu.be") {
    videoId = pathParts[0];
  } else if (host === "youtube.com" || host === "music.youtube.com" || host === "youtube-nocookie.com") {
    if (url.pathname === "/watch") {
      videoId = url.searchParams.get("v");
    } else if (["embed", "shorts", "live", "v"].includes(pathParts[0])) {
      videoId = pathParts[1];
    }
  }

  if (!videoId || !YOUTUBE_ID_RE.test(videoId)) {
    return null;
  }

  return {
    videoId,
    startSeconds: parseTimestamp(url.searchParams.get("t") || url.searchParams.get("start")) || 0
  };
}

function parseTimestamp(value) {
  if (!value) return 0;
  const trimmed = String(value).trim().toLowerCase();

  if (/^\d+$/.test(trimmed)) {
    return Number(trimmed);
  }

  let total = 0;
  const hour = trimmed.match(/(\d+)h/);
  const minute = trimmed.match(/(\d+)m/);
  const second = trimmed.match(/(\d+)s/);

  if (hour) total += Number(hour[1]) * 3600;
  if (minute) total += Number(minute[1]) * 60;
  if (second) total += Number(second[1]);

  return total;
}

function syncUrl(videoId = lastVideo?.videoId, startSeconds = lastVideo?.startSeconds || 0) {
  if (!videoId || window.location.protocol === "file:") {
    return;
  }

  const params = new URLSearchParams();
  params.set("v", videoId);
  params.set("r", stripTrailingZeroes(preferredRate));
  if (startSeconds) params.set("t", String(startSeconds));

  const nextUrl = `${window.location.pathname}?${params.toString()}`;
  window.history.replaceState(null, "", nextUrl);
}

function clampRate(rate) {
  if (!Number.isFinite(rate)) {
    return 3;
  }

  return Math.min(8, Math.max(0.25, rate));
}

function stripTrailingZeroes(value) {
  return Number(value).toFixed(2).replace(/\.?0+$/, "");
}

function setStatus(message, isError = false) {
  statusLine.textContent = message;
  statusLine.classList.toggle("is-error", isError);
}
