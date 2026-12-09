import { VINYL_ALBUMS } from './music-catalog.js?v=4';

function formatTime(sec) {
  const s = Math.max(0, Math.floor(sec || 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

/**
 * Warm Storybook Vinyl Mini-Controller (Top-Left Pill) + Listening Room Modal
 * Supports BOTH real local audio files (`track.src`) AND built-in cozy Web Audio Rhodes/Music-Box synth!
 */
export function initMusicPlayer({ pillEl, modalEl, onOpenChange }) {
  const pillDiscBtn = pillEl.querySelector('#vinyl-pill-disc');
  const pillCoverImg = pillEl.querySelector('#vinyl-pill-cover');
  const pillInfoBtn = pillEl.querySelector('#vinyl-pill-info');
  const pillTitleEl = pillEl.querySelector('#vinyl-pill-title');
  const pillArtistEl = pillEl.querySelector('#vinyl-pill-artist');
  const pillPrevBtn = pillEl.querySelector('#vinyl-pill-prev');
  const pillPlayBtn = pillEl.querySelector('#vinyl-pill-play');
  const pillNextBtn = pillEl.querySelector('#vinyl-pill-next');

  const closeBtn = modalEl.querySelector('#lr-close-btn');
  const albumCountEl = modalEl.querySelector('#lr-album-count');
  const albumListEl = modalEl.querySelector('#lr-album-list');
  const albumYearEl = modalEl.querySelector('#lr-album-year');
  const albumTitleEl = modalEl.querySelector('#lr-album-title');
  const albumMetaEl = modalEl.querySelector('#lr-album-meta');
  const trackListEl = modalEl.querySelector('#lr-track-list');

  const turntableCover = modalEl.querySelector('#lr-turntable-cover');
  const vinylBtn = modalEl.querySelector('#lr-vinyl-btn');
  const statusTextEl = modalEl.querySelector('#lr-status-text');
  const rpmBadgeEl = modalEl.querySelector('#lr-rpm-badge');
  const albumNoteEl = modalEl.querySelector('#lr-album-note');
  const vizCanvas = modalEl.querySelector('#lr-viz-canvas');
  const vizCtx = vizCanvas?.getContext('2d') || null;
  let vizRaf = 0;

  const barCoverImg = modalEl.querySelector('#lr-bar-cover');
  const barTitleEl = modalEl.querySelector('#lr-bar-title');
  const barArtistEl = modalEl.querySelector('#lr-bar-artist');
  const barPrevBtn = modalEl.querySelector('#lr-bar-prev');
  const barPlayBtn = modalEl.querySelector('#lr-bar-play');
  const barNextBtn = modalEl.querySelector('#lr-bar-next');
  const curTimeEl = modalEl.querySelector('#lr-time-cur');
  const totTimeEl = modalEl.querySelector('#lr-time-tot');
  const progressInput = modalEl.querySelector('#lr-progress');
  const volumeInput = modalEl.querySelector('#lr-volume');

  let browsingAlbumIdx = 0;
  let playingAlbumIdx = 0;
  let playingTrackIdx = 0;
  let isPlaying = false;
  let volume = 0.65;

  // Real HTMLAudioElement for user-supplied .mp3/.ogg files
  const audio = new Audio();
  audio.preload = 'metadata';
  audio.volume = volume;

  // Cozy Web Audio Rhodes / Music-Box Synth fallback when track.src is null
  let synthCtx = null;
  let synthGain = null;
  let synthTimer = 0;
  let synthStep = 0;
  let synthElapsed = 0;
  let tickTimer = 0;

  function getCurrentAlbum() {
    return VINYL_ALBUMS[playingAlbumIdx] || VINYL_ALBUMS[0];
  }
  function getCurrentTrack() {
    const alb = getCurrentAlbum();
    return alb.tracks[playingTrackIdx] || alb.tracks[0];
  }

  function ensureSynth() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!synthCtx) {
      synthCtx = new AC();
      synthGain = synthCtx.createGain();
      synthGain.gain.value = volume * 0.22;
      synthGain.connect(synthCtx.destination);
    }
    if (synthCtx.state === 'suspended') synthCtx.resume();
    return synthCtx;
  }

  function stopSynth() {
    if (synthTimer) {
      clearInterval(synthTimer);
      synthTimer = 0;
    }
  }

  function playSynthNote(freq) {
    const ctx = ensureSynth();
    if (!ctx || !synthGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = 'triangle';
    osc2.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    osc2.frequency.setValueAtTime(freq * 2, now);

    env.gain.setValueAtTime(0.0001, now);
    env.gain.exponentialRampToValueAtTime(0.45, now + 0.035);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 1.35);

    const g2 = ctx.createGain();
    g2.gain.value = 0.16;
    osc.connect(env);
    osc2.connect(g2).connect(env);
    env.connect(synthGain);

    osc.start(now);
    osc2.start(now);
    osc.stop(now + 1.4);
    osc2.stop(now + 1.4);
  }

  function startSynthLoop() {
    stopSynth();
    const tr = getCurrentTrack();
    const notes = tr.notes || [261.63, 329.63, 392.0, 523.25];
    playSynthNote(notes[synthStep % notes.length]);
    synthStep++;
    synthTimer = setInterval(() => {
      if (!isPlaying) return;
      const curTr = getCurrentTrack();
      const ns = curTr.notes || [261.63, 329.63, 392.0, 523.25];
      playSynthNote(ns[synthStep % ns.length]);
      synthStep++;
    }, 680);
  }

  function startProgressTick() {
    if (tickTimer) clearInterval(tickTimer);
    tickTimer = setInterval(() => {
      if (!isPlaying) return;
      const tr = getCurrentTrack();
      if (tr.src) {
        const dur = audio.duration || tr.durationSec || 180;
        const cur = audio.currentTime || 0;
        syncProgressUI(cur, dur);
      } else {
        synthElapsed += 0.25;
        const dur = tr.durationSec || 180;
        if (synthElapsed >= dur) {
          nextTrack();
          return;
        }
        syncProgressUI(synthElapsed, dur);
      }
    }, 250);
  }

  function syncProgressUI(cur, dur) {
    const pct = dur > 0 ? Math.min(100, (cur / dur) * 100) : 0;
    curTimeEl.textContent = formatTime(cur);
    totTimeEl.textContent = formatTime(dur);
    progressInput.value = String(pct.toFixed(2));
    progressInput.style.setProperty('--val', `${pct.toFixed(2)}%`);
  }

  function syncPlayStateUI() {
    pillEl.classList.toggle('is-playing', isPlaying);
    modalEl.classList.toggle('is-playing', isPlaying);
    pillPlayBtn.setAttribute('aria-label', isPlaying ? '暂停' : '播放');
    barPlayBtn.setAttribute('aria-label', isPlaying ? '暂停' : '播放');
    if (statusTextEl) statusTextEl.textContent = isPlaying ? 'NOW SPINNING' : 'STANDBY';
    renderAlbumList();
    renderTrackList();
  }

  function syncNowPlayingInfo() {
    const alb = getCurrentAlbum();
    const tr = getCurrentTrack();
    pillCoverImg.src = alb.cover;
    pillTitleEl.textContent = tr.title;
    pillArtistEl.textContent = tr.artist;

    barCoverImg.src = alb.cover;
    barTitleEl.textContent = tr.title;
    barArtistEl.textContent = tr.artist;

    if (turntableCover) turntableCover.src = alb.cover;
    if (rpmBadgeEl) rpmBadgeEl.textContent = `${alb.rpm || '33⅓ RPM'} · HI-FI`;
    if (albumNoteEl) albumNoteEl.textContent = alb.note || '';
    modalEl.style.setProperty('--lr-ambient', alb.ambient || 'rgba(232, 184, 102, 0.22)');
    modalEl.style.setProperty('--lr-accent', alb.accent || '#de6c48');

    syncProgressUI(tr.src ? (audio.currentTime || 0) : synthElapsed, tr.durationSec || 180);
  }

  // Smooth warm analog VU waveform visualizer beneath the turntable
  function drawViz(now) {
    if (modalEl.hidden || !vizCtx || !vizCanvas) {
      vizRaf = 0;
      return;
    }
    vizRaf = requestAnimationFrame(drawViz);
    const w = vizCanvas.width;
    const h = vizCanvas.height;
    vizCtx.clearRect(0, 0, w, h);
    const bars = 28;
    const gap = 4;
    const bw = (w - gap * (bars - 1)) / bars;
    const t = now * 0.0045;
    const accent = getCurrentAlbum().accent || '#d9623e';

    for (let i = 0; i < bars; i++) {
      const centerWeight = 1 - Math.abs((i / (bars - 1)) - 0.5) * 1.15;
      const amp = isPlaying
        ? (0.24 + 0.72 * Math.abs(Math.sin(t + i * 0.45) * Math.cos(t * 0.65 - i * 0.28))) * Math.max(0.28, centerWeight)
        : 0.10;
      const bh = Math.max(4, amp * (h - 6));
      const x = i * (bw + gap);
      const y = (h - bh) * 0.5;
      vizCtx.fillStyle = i % 3 === 0 ? accent : '#c89b54';
      vizCtx.globalAlpha = isPlaying ? 0.85 : 0.32;
      vizCtx.beginPath();
      vizCtx.roundRect(x, y, bw, bh, 3);
      vizCtx.fill();
    }
    vizCtx.globalAlpha = 1;
  }

  function loadAndPlay(albumIdx, trackIdx, autoPlay = true) {
    playingAlbumIdx = ((albumIdx % VINYL_ALBUMS.length) + VINYL_ALBUMS.length) % VINYL_ALBUMS.length;
    const alb = VINYL_ALBUMS[playingAlbumIdx];
    playingTrackIdx = ((trackIdx % alb.tracks.length) + alb.tracks.length) % alb.tracks.length;
    const tr = alb.tracks[playingTrackIdx];

    stopSynth();
    audio.pause();
    synthElapsed = 0;
    synthStep = 0;

    if (tr.src) {
      audio.src = tr.src;
      audio.currentTime = 0;
    } else {
      audio.removeAttribute('src');
    }

    syncNowPlayingInfo();
    renderAlbumList();
    renderTrackList();

    if (autoPlay) {
      isPlaying = true;
      if (tr.src) audio.play().catch(() => {});
      else startSynthLoop();
      startProgressTick();
    } else {
      isPlaying = false;
    }
    syncPlayStateUI();
  }

  function togglePlay() {
    const tr = getCurrentTrack();
    if (isPlaying) {
      isPlaying = false;
      stopSynth();
      audio.pause();
    } else {
      isPlaying = true;
      if (tr.src) {
        if (!audio.src) audio.src = tr.src;
        audio.play().catch(() => {});
      } else {
        startSynthLoop();
      }
      startProgressTick();
    }
    syncPlayStateUI();
  }

  function prevTrack() {
    const alb = getCurrentAlbum();
    if (playingTrackIdx > 0) loadAndPlay(playingAlbumIdx, playingTrackIdx - 1, true);
    else {
      const prevAlbIdx = (playingAlbumIdx - 1 + VINYL_ALBUMS.length) % VINYL_ALBUMS.length;
      loadAndPlay(prevAlbIdx, VINYL_ALBUMS[prevAlbIdx].tracks.length - 1, true);
    }
  }

  function nextTrack() {
    const alb = getCurrentAlbum();
    if (playingTrackIdx + 1 < alb.tracks.length) loadAndPlay(playingAlbumIdx, playingTrackIdx + 1, true);
    else loadAndPlay((playingAlbumIdx + 1) % VINYL_ALBUMS.length, 0, true);
  }

  audio.addEventListener('ended', nextTrack);

  function renderAlbumList() {
    albumCountEl.textContent = `VINYL / ${String(VINYL_ALBUMS.length).padStart(2, '0')} ALBUMS`;
    albumListEl.innerHTML = VINYL_ALBUMS.map((alb, idx) => `
      <button class="lr-album-item ${idx === browsingAlbumIdx ? 'active' : ''} ${idx === playingAlbumIdx && isPlaying ? 'playing' : ''}" data-idx="${idx}" type="button">
        <span class="lr-sleeve-wrap">
          <span class="lr-sleeve-vinyl" aria-hidden="true"></span>
          <span class="lr-sleeve-jacket"><img src="${alb.cover}" alt="${alb.title}" /></span>
        </span>
        <span class="lr-album-info">
          <span class="lr-album-name">${alb.title}</span>
          <span class="lr-album-sub">${alb.artist} · ${alb.year}</span>
        </span>
      </button>
    `).join('');

    albumListEl.querySelectorAll('.lr-album-item').forEach(btn => {
      btn.addEventListener('click', () => {
        browsingAlbumIdx = Number(btn.dataset.idx);
        const alb = VINYL_ALBUMS[browsingAlbumIdx];
        if (!isPlaying && alb) {
          if (turntableCover) turntableCover.src = alb.cover;
          if (rpmBadgeEl) rpmBadgeEl.textContent = `${alb.rpm || '33⅓ RPM'} · HI-FI`;
          if (albumNoteEl) albumNoteEl.textContent = alb.note || '';
          modalEl.style.setProperty('--lr-ambient', alb.ambient || 'rgba(232, 184, 102, 0.22)');
          modalEl.style.setProperty('--lr-accent', alb.accent || '#de6c48');
        }
        renderAlbumList();
        renderTrackList();
      });
    });
  }

  function renderTrackList() {
    const alb = VINYL_ALBUMS[browsingAlbumIdx] || VINYL_ALBUMS[0];
    albumYearEl.textContent = `ALBUM / ${alb.year}`;
    albumTitleEl.textContent = alb.title;
    albumMetaEl.textContent = `${alb.artist}   ·   ${alb.tracks.length} TRACKS`;

    trackListEl.innerHTML = alb.tracks.map((tr, idx) => {
      const isCur = browsingAlbumIdx === playingAlbumIdx && idx === playingTrackIdx;
      return `
        <button class="lr-track-row ${isCur ? 'active' : ''} ${isCur && isPlaying ? 'playing' : ''}" data-idx="${idx}" type="button">
          <span class="lr-track-no">
            ${isCur && isPlaying ? '<i class="lr-eq"><b></b><b></b><b></b></i>' : tr.no}
          </span>
          <span class="lr-track-main">
            <span class="lr-track-title">${tr.title}</span>
            <span class="lr-track-artist">${tr.artist}</span>
          </span>
          <span class="lr-track-dur">${tr.duration}</span>
        </button>
      `;
    }).join('');

    trackListEl.querySelectorAll('.lr-track-row').forEach(row => {
      row.addEventListener('click', () => {
        const idx = Number(row.dataset.idx);
        if (browsingAlbumIdx === playingAlbumIdx && idx === playingTrackIdx) {
          togglePlay();
        } else {
          loadAndPlay(browsingAlbumIdx, idx, true);
        }
      });
    });
  }

  function open() {
    browsingAlbumIdx = playingAlbumIdx;
    renderAlbumList();
    renderTrackList();
    syncNowPlayingInfo();
    modalEl.hidden = false;
    document.body.classList.add('modal-open');
    onOpenChange?.(true);
    if (!vizRaf) vizRaf = requestAnimationFrame(drawViz);
  }

  function close() {
    if (vizRaf) {
      cancelAnimationFrame(vizRaf);
      vizRaf = 0;
    }
    modalEl.hidden = true;
    document.body.classList.remove('modal-open');
    onOpenChange?.(false);
  }

  // Bind controls
  vinylBtn?.addEventListener('click', togglePlay);
  pillDiscBtn.addEventListener('click', open);
  pillInfoBtn.addEventListener('click', open);
  pillPrevBtn.addEventListener('click', prevTrack);
  pillPlayBtn.addEventListener('click', togglePlay);
  pillNextBtn.addEventListener('click', nextTrack);

  barPrevBtn.addEventListener('click', prevTrack);
  barPlayBtn.addEventListener('click', togglePlay);
  barNextBtn.addEventListener('click', nextTrack);
  closeBtn.addEventListener('click', close);
  modalEl.addEventListener('click', e => {
    if (e.target === modalEl) close();
  });

  progressInput.addEventListener('input', () => {
    const pct = Number(progressInput.value) / 100;
    const tr = getCurrentTrack();
    const dur = (tr.src ? audio.duration : tr.durationSec) || 180;
    const targetSec = pct * dur;
    if (tr.src && Number.isFinite(audio.duration)) audio.currentTime = targetSec;
    else synthElapsed = targetSec;
    syncProgressUI(targetSec, dur);
  });

  const applyVolume = v => {
    volume = Math.max(0, Math.min(1, v));
    audio.volume = volume;
    if (synthGain) synthGain.gain.value = volume * 0.22;
    volumeInput.style.setProperty('--val', `${(volume * 100).toFixed(0)}%`);
  };
  volumeInput.value = String(Math.round(volume * 100));
  applyVolume(volume);
  volumeInput.addEventListener('input', () => applyVolume(Number(volumeInput.value) / 100));

  // Initialize display with track 1 ready
  syncNowPlayingInfo();
  renderAlbumList();
  renderTrackList();

  return {
    open,
    close,
    isOpen: () => !modalEl.hidden,
    togglePlay,
  };
}
