const formatTime = (seconds: number) => {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00'
  const m = Math.floor(seconds / 60)
  const s = Math.floor(seconds % 60)
  return `${String(m)}:${String(s).padStart(2, '0')}`
}

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2] as const

const skipButton = (delta: -10 | 10) => [
  'button',
  {
    type: 'button',
    class: 'page-media__skip',
    'data-skip': String(delta),
    'aria-label': delta < 0 ? 'Rewind 10 seconds' : 'Forward 10 seconds',
    title: delta < 0 ? 'Rewind 10 seconds' : 'Forward 10 seconds',
  },
  delta < 0 ? '−10s' : '+10s',
]

const seekControl = () => [
  'div',
  { class: 'page-media__seek-wrap' },
  ['span', { class: 'page-media__buffered', 'aria-hidden': 'true' }],
  [
    'input',
    {
      type: 'range',
      class: 'page-media__seek',
      min: '0',
      max: '0',
      value: '0',
      step: '0.1',
      'aria-label': 'Seek',
    },
  ],
]

const volumeControls = () => [
  'div',
  { class: 'page-media__volume-wrap' },
  ['button', { type: 'button', class: 'page-media__mute', 'aria-label': 'Mute', title: 'Mute' }],
  [
    'input',
    {
      type: 'range',
      class: 'page-media__volume',
      min: '0',
      max: '1',
      step: '0.05',
      value: '1',
      'aria-label': 'Volume',
    },
  ],
]

const speedMenu = (moreClass: string, panelClass: string) => [
  'div',
  { class: 'page-media__player-menu' },
  [
    'button',
    {
      type: 'button',
      class: moreClass,
      'aria-label': 'Playback options',
      'aria-haspopup': 'menu',
      'aria-expanded': 'false',
    },
  ],
  [
    'div',
    { class: panelClass, role: 'menu', hidden: 'true' },
    ['button', { type: 'button', role: 'menuitem', 'data-action': 'download' }, 'Download'],
    ...SPEEDS.map((rate) => [
      'button',
      { type: 'button', role: 'menuitem', 'data-action': 'speed', 'data-rate': String(rate) },
      `${String(rate)}×`,
    ]),
  ],
]

function togglePlay(media: HTMLMediaElement): void {
  if (media.paused) void media.play().catch(() => undefined)
  else media.pause()
}

function seekBy(media: HTMLMediaElement, seconds: number): void {
  const duration = Number.isFinite(media.duration) && media.duration > 0 ? media.duration : Infinity
  const next = Math.max(0, Math.min(duration, (media.currentTime || 0) + seconds))
  if (Number.isFinite(next)) media.currentTime = next
}

function wireShell(
  shell: HTMLElement,
  media: HTMLMediaElement,
  play: HTMLButtonElement,
  time: HTMLElement,
  seek: HTMLInputElement,
  more: HTMLButtonElement,
  panel: HTMLElement,
): void {
  if (shell.dataset.wired === '1') return
  shell.dataset.wired = '1'

  const isVideo = media instanceof HTMLVideoElement
  const seekWrap = shell.querySelector<HTMLElement>('.page-media__seek-wrap')
  const mute = shell.querySelector<HTMLButtonElement>('.page-media__mute')
  const volume = shell.querySelector<HTMLInputElement>('.page-media__volume')
  const pip = shell.querySelector<HTMLButtonElement>('.page-media__pip')
  const fullscreen = shell.querySelector<HTMLButtonElement>('.page-media__fullscreen')
  let rememberedVolume = media.volume > 0 ? media.volume : 1

  const syncBuffered = () => {
    if (!seekWrap) return
    const duration = Number.isFinite(media.duration) && media.duration > 0 ? media.duration : 0
    if (duration <= 0 || !media.buffered || media.buffered.length === 0) {
      seekWrap.style.setProperty('--media-buffered', '0%')
      return
    }
    let bufferedEnd = 0
    for (let i = 0; i < media.buffered.length; i++) {
      const end = media.buffered.end(i)
      if (end > bufferedEnd) bufferedEnd = end
    }
    const pct = Math.max(0, Math.min(100, (bufferedEnd / duration) * 100))
    seekWrap.style.setProperty('--media-buffered', `${pct.toFixed(2)}%`)
  }

  const syncTime = () => {
    const duration = Number.isFinite(media.duration) ? media.duration : 0
    const current = Number.isFinite(media.currentTime) ? media.currentTime : 0
    time.textContent = `${formatTime(current)} / ${formatTime(duration)}`
    if (!seek.matches(':active')) {
      seek.max = String(duration || 0)
      seek.value = String(current || 0)
    }
    if (seekWrap) {
      const playedPct = duration > 0 ? Math.max(0, Math.min(100, (current / duration) * 100)) : 0
      seekWrap.style.setProperty('--media-played', `${playedPct.toFixed(2)}%`)
    }
    syncBuffered()
    const shellVideo = shell.closest('.page-media__video')
    if (shellVideo instanceof HTMLElement) {
      if (media.paused) shellVideo.removeAttribute('data-playing')
      else shellVideo.setAttribute('data-playing', '')
    }
    play.setAttribute('aria-label', media.paused ? 'Play' : 'Pause')
    if (media.paused) delete play.dataset.playing
    else play.dataset.playing = ''
  }

  const syncVolume = () => {
    const effectivelyMuted = media.muted || media.volume === 0
    if (mute) {
      mute.setAttribute('aria-label', effectivelyMuted ? 'Unmute' : 'Mute')
      mute.title = effectivelyMuted ? 'Unmute' : 'Mute'
      if (effectivelyMuted) mute.dataset.muted = ''
      else delete mute.dataset.muted
    }
    if (volume && !volume.matches(':active')) {
      volume.value = effectivelyMuted ? '0' : String(media.volume)
    }
  }

  const toggleMute = () => {
    if (media.muted || media.volume === 0) {
      media.muted = false
      media.volume = rememberedVolume > 0 ? rememberedVolume : 1
    } else {
      rememberedVolume = media.volume > 0 ? media.volume : 1
      media.muted = true
    }
    syncVolume()
  }

  const toggleFullscreen = () => {
    if (!isVideo) return
    const active = document.fullscreenElement === shell || document.fullscreenElement === media
    if (active) {
      void document.exitFullscreen?.().catch(() => undefined)
      return
    }
    if (typeof shell.requestFullscreen === 'function') {
      void shell.requestFullscreen().catch(() => undefined)
    } else if (typeof media.requestFullscreen === 'function') {
      void media.requestFullscreen().catch(() => undefined)
    }
  }

  const syncFullscreen = () => {
    if (!fullscreen) return
    const active = document.fullscreenElement === shell || document.fullscreenElement === media
    fullscreen.setAttribute('aria-label', active ? 'Exit fullscreen' : 'Enter fullscreen')
    fullscreen.title = active ? 'Exit fullscreen' : 'Fullscreen'
    if (active) fullscreen.dataset.fullscreen = ''
    else delete fullscreen.dataset.fullscreen
  }

  play.addEventListener('click', () => {
    togglePlay(media)
  })

  if (isVideo) {
    media.addEventListener('click', () => {
      togglePlay(media)
    })
  }

  for (const btn of shell.querySelectorAll<HTMLButtonElement>('.page-media__skip')) {
    btn.addEventListener('click', () => {
      const delta = Number(btn.dataset.skip)
      if (Number.isFinite(delta)) {
        seekBy(media, delta)
        syncTime()
      }
    })
  }

  seek.addEventListener('input', () => {
    media.currentTime = Number(seek.value)
    syncTime()
  })

  if (mute) {
    mute.addEventListener('click', toggleMute)
  }

  if (volume) {
    volume.addEventListener('input', () => {
      const next = Math.max(0, Math.min(1, Number(volume.value)))
      if (!Number.isFinite(next)) return
      media.volume = next
      if (next > 0) {
        rememberedVolume = next
        media.muted = false
      } else {
        media.muted = true
      }
      syncVolume()
    })
  }

  if (pip) {
    const pipSupported =
      isVideo &&
      typeof document !== 'undefined' &&
      'pictureInPictureEnabled' in document &&
      Boolean(document.pictureInPictureEnabled)
    if (!pipSupported) {
      pip.hidden = true
    } else {
      pip.addEventListener('click', () => {
        if (document.pictureInPictureElement === media) {
          void document.exitPictureInPicture?.().catch(() => undefined)
        } else {
          void (media as HTMLVideoElement).requestPictureInPicture?.().catch(() => undefined)
        }
      })
    }
  }

  if (fullscreen && isVideo) {
    fullscreen.addEventListener('click', toggleFullscreen)
    document.addEventListener('fullscreenchange', syncFullscreen)
    syncFullscreen()
  }

  shell.addEventListener('keydown', (event) => {
    const target = event.target
    if (
      target instanceof HTMLElement &&
      (target.isContentEditable ||
        target.tagName === 'TEXTAREA' ||
        (target instanceof HTMLInputElement && target.type !== 'range'))
    ) {
      return
    }
    const key = event.key
    if (key === 'k' || key === 'K') {
      event.preventDefault()
      togglePlay(media)
      return
    }
    if (key === ' ') {
      if (target instanceof HTMLButtonElement) return
      event.preventDefault()
      togglePlay(media)
      return
    }
    if (key === 'ArrowLeft' || key === 'ArrowRight') {
      if (target instanceof HTMLInputElement && target.type === 'range') return
      event.preventDefault()
      seekBy(media, key === 'ArrowLeft' ? -5 : 5)
      syncTime()
      return
    }
    if (key === 'm' || key === 'M') {
      event.preventDefault()
      toggleMute()
      return
    }
    if ((key === 'f' || key === 'F') && isVideo) {
      event.preventDefault()
      toggleFullscreen()
    }
  })

  media.addEventListener('timeupdate', syncTime)
  media.addEventListener('progress', syncBuffered)
  media.addEventListener('loadedmetadata', syncTime)
  media.addEventListener('canplay', syncBuffered)
  media.addEventListener('volumechange', syncVolume)
  media.addEventListener('play', syncTime)
  media.addEventListener('pause', syncTime)
  media.addEventListener('ended', syncTime)

  const closeMenu = () => {
    panel.hidden = true
    more.setAttribute('aria-expanded', 'false')
  }
  let onOutside: ((event: PointerEvent) => void) | null = null
  more.addEventListener('click', () => {
    const open = panel.hidden
    panel.hidden = !open
    more.setAttribute('aria-expanded', open ? 'true' : 'false')
    if (onOutside) {
      document.removeEventListener('pointerdown', onOutside, true)
      onOutside = null
    }
    if (open) {
      onOutside = (event) => {
        if (event.target instanceof Node && !shell.contains(event.target)) {
          closeMenu()
          if (onOutside) document.removeEventListener('pointerdown', onOutside, true)
          onOutside = null
        }
      }
      document.addEventListener('pointerdown', onOutside, true)
    }
  })
  panel.addEventListener('click', (event) => {
    const target = event.target
    if (!(target instanceof HTMLElement)) return
    const action = target.closest<HTMLElement>('[data-action]')?.dataset.action
    if (action === 'download') {
      const href = media.currentSrc || media.getAttribute('src') || ''
      if (!href) return
      const link = document.createElement('a')
      link.href = href
      link.download = ''
      link.rel = 'noopener'
      link.click()
      closeMenu()
    }
    if (action === 'speed') {
      const rate = Number(target.closest<HTMLElement>('[data-rate]')?.dataset.rate)
      if (Number.isFinite(rate)) media.playbackRate = rate
      for (const item of panel.querySelectorAll<HTMLElement>('[data-action="speed"]')) {
        if (Number(item.dataset.rate) === media.playbackRate) item.dataset.active = ''
        else delete item.dataset.active
      }
      closeMenu()
    }
  })

  for (const rate of SPEEDS) {
    const item = panel.querySelector<HTMLElement>(`[data-action="speed"][data-rate="${String(rate)}"]`)
    if (!item) continue
    if (rate === 1) item.dataset.active = ''
    else delete item.dataset.active
  }
  syncVolume()
  syncTime()
}

/**
 * Wires custom audio/video chrome once per shell. Safe after a frame rebuild;
 * skips wired shells so playback is not interrupted.
 */
export function wireMediaPlayers(root: ParentNode): void {
  for (const shell of root.querySelectorAll<HTMLElement>('.page-media__audio, .page-media__video')) {
    const media = shell.querySelector('audio, video')
    const play = shell.querySelector<HTMLButtonElement>('.page-media__audio-play, .page-media__video-play')
    const time = shell.querySelector<HTMLElement>('.page-media__audio-time, .page-media__video-time')
    const seek = shell.querySelector<HTMLInputElement>('.page-media__seek')
    const more = shell.querySelector<HTMLButtonElement>('.page-media__audio-more, .page-media__video-more')
    const panel = shell.querySelector<HTMLElement>('.page-media__audio-menu-panel, .page-media__video-menu-panel')
    if (!(media instanceof HTMLMediaElement) || !play || !time || !seek || !more || !panel) continue
    wireShell(shell, media, play, time, seek, more, panel)
  }
}

/** @deprecated use wireMediaPlayers */
export const wireAudioPlayer = wireMediaPlayers

/** Custom audio shell: hidden native element + page-styled controls. */
export const audioFrameSpec = (srcAttrs: Record<string, string>): unknown[] => [
  'div',
  { class: 'page-media__audio', contenteditable: 'false', tabindex: '0' },
  ['audio', { preload: 'metadata', ...srcAttrs }],
  [
    'div',
    { class: 'page-media__audio-ui' },
    ['button', { type: 'button', class: 'page-media__audio-play', 'aria-label': 'Play' }],
    skipButton(-10),
    skipButton(10),
    ['span', { class: 'page-media__audio-time' }, '0:00 / 0:00'],
    seekControl(),
    volumeControls(),
    speedMenu('page-media__audio-more', 'page-media__audio-menu-panel'),
  ],
]

/** Custom video shell: no native controls; overlay bar with skip, buffered seek, volume, PiP, and fullscreen. */
export const videoFrameSpec = (srcAttrs: Record<string, string>): unknown[] => [
  'div',
  { class: 'page-media__video', contenteditable: 'false', tabindex: '0' },
  ['video', { preload: 'metadata', playsinline: '', ...srcAttrs }],
  // A video with no poster paints nothing. The badge keeps the box readable as a video before it plays.
  ['span', { class: 'page-media__video-badge', 'aria-hidden': 'true' }],
  [
    'div',
    { class: 'page-media__video-ui' },
    ['button', { type: 'button', class: 'page-media__video-play', 'aria-label': 'Play' }],
    skipButton(-10),
    skipButton(10),
    ['span', { class: 'page-media__video-time' }, '0:00 / 0:00'],
    seekControl(),
    volumeControls(),
    [
      'button',
      {
        type: 'button',
        class: 'page-media__pip',
        'aria-label': 'Picture in Picture',
        title: 'Picture in Picture',
      },
      'PiP',
    ],
    [
      'button',
      {
        type: 'button',
        class: 'page-media__fullscreen',
        'aria-label': 'Enter fullscreen',
        title: 'Fullscreen',
      },
    ],
    speedMenu('page-media__video-more', 'page-media__video-menu-panel'),
  ],
]
