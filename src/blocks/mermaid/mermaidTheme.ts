import mermaid from 'mermaid'

let colorProbe: HTMLDivElement | null = null

function ensureColorProbe(): HTMLDivElement {
  if (!colorProbe) {
    colorProbe = document.createElement('div')
    colorProbe.style.display = 'none'
    document.documentElement.appendChild(colorProbe)
  }
  return colorProbe
}

let colorCanvas: HTMLCanvasElement | null = null

function cssColorToHex(raw: string): string | null {
  if (!raw) return null
  if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(raw)) return raw
  try {
    if (!colorCanvas) {
      colorCanvas = document.createElement('canvas')
      colorCanvas.width = 1
      colorCanvas.height = 1
    }
    const ctx = colorCanvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) return null
    ctx.clearRect(0, 0, 1, 1)
    ctx.fillStyle = raw
    ctx.fillRect(0, 0, 1, 1)
    const [r = 0, g = 0, b = 0, a = 0] = ctx.getImageData(0, 0, 1, 1).data
    if (a === 0) return null
    return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`
  } catch {
    return null
  }
}

/** Mermaid only accepts rgb/hex — resolve oklch / color-mix via probe + 1x1 canvas pixel read. */
function pageColor(name: string, fallback: string): string {
  const probe = ensureColorProbe()
  const raw = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  const candidate = raw || fallback
  const viaCanvas = cssColorToHex(candidate)
  if (viaCanvas) return viaCanvas
  probe.style.color = candidate
  const resolved = getComputedStyle(probe).color
  probe.style.color = ''
  if (!resolved || resolved === 'rgba(0, 0, 0, 0)') return fallback
  if (/oklch|color\(|var\(/i.test(resolved)) return cssColorToHex(resolved) ?? fallback
  return resolved
}

/** Sync Mermaid render theme with --page-* tokens on :root. */
export function applyMermaidPageTheme(): void {
  const isDark = typeof document !== 'undefined' && document.documentElement.getAttribute('data-theme') === 'dark'
  const bg = pageColor('--page-bg', isDark ? '#1c1d21' : '#ffffff')
  const fg = pageColor('--page-fg', isDark ? '#ededf0' : '#1a1a1a')
  const muted = pageColor('--page-muted', isDark ? '#2c2e33' : '#eeeeee')
  const border = pageColor('--page-border', isDark ? '#43454d' : '#dddddd')
  const mutedFg = pageColor('--page-muted-fg', isDark ? '#a8abb6' : '#666666')
  const secondary = pageColor('--page-secondary', isDark ? '#2a2c35' : '#f0f0f0')
  const selection = pageColor('--page-selection', isDark ? '#8ba2f8' : '#6366f1')

  mermaid.initialize({
    startOnLoad: false,
    securityLevel: 'strict',
    theme: 'base',
    themeVariables: {
      darkMode: isDark,
      background: muted,
      mainBkg: bg,
      secondBkg: secondary,
      tertiaryBkg: muted,
      primaryColor: secondary,
      primaryTextColor: fg,
      primaryBorderColor: border,
      secondaryColor: muted,
      secondaryTextColor: fg,
      secondaryBorderColor: border,
      tertiaryColor: bg,
      tertiaryTextColor: fg,
      tertiaryBorderColor: border,
      lineColor: mutedFg,
      textColor: fg,
      border1: border,
      border2: border,
      nodeBkg: bg,
      nodeBorder: border,
      clusterBkg: muted,
      clusterBorder: border,
      defaultLinkColor: mutedFg,
      titleColor: fg,
      edgeLabelBackground: bg,
      actorBkg: bg,
      actorBorder: border,
      actorTextColor: fg,
      signalColor: mutedFg,
      signalTextColor: fg,
      labelBoxBkgColor: bg,
      labelBoxBorderColor: border,
      labelTextColor: fg,
      loopTextColor: fg,
      noteBkgColor: secondary,
      noteBorderColor: border,
      noteTextColor: fg,
      activationBkgColor: muted,
      activationBorderColor: border,
      sequenceNumberColor: fg,
      sectionBkgColor: muted,
      altSectionBkgColor: secondary,
      sectionBkgColor2: secondary,
      cScale0: selection,
      cScale1: secondary,
      cScale2: muted,
      fontFamily:
        getComputedStyle(document.documentElement).getPropertyValue('--page-font-sans').trim() ||
        'system-ui, sans-serif',
    },
  })
}
