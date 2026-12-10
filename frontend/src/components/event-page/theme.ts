import type { CSSProperties } from 'react'

import type { PageConfig } from '@/types/api'

export const FONTS = ['Inter', 'Poppins', 'Roboto', 'Lora', 'Merriweather'] as const

/** Black or white, whichever reads better on `hex` (WCAG relative luminance). */
export function readableOn(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? '#0a0a0a' : '#ffffff'
}

/** Load the page font once. shortcut: Google Fonts CDN; self-host with @fontsource if third-party requests matter. */
export function loadFont(font: string) {
  const id = `event-font-${font}`
  if (!FONTS.includes(font as (typeof FONTS)[number]) || document.getElementById(id)) return
  const link = document.createElement('link')
  link.id = id
  link.rel = 'stylesheet'
  link.href = `https://fonts.googleapis.com/css2?family=${font.replace(' ', '+')}:wght@400;500;600;700&display=swap`
  document.head.appendChild(link)
}

/** Just the colour variables (for pieces shown outside the full page, like the form builder preview). */
export function themeVars(theme: PageConfig['theme']): CSSProperties {
  return {
    '--event-primary': theme.primary_color,
    '--event-on-primary': readableOn(theme.primary_color),
  } as CSSProperties
}

/** CSS variables + page colours and font, so a theme change is one style object. */
export function themeStyle(theme: PageConfig['theme']): CSSProperties {
  return {
    ...themeVars(theme),
    fontFamily: `'${theme.font}', ui-sans-serif, system-ui, sans-serif`,
    background: theme.background,
    color: readableOn(theme.background),
  } as CSSProperties
}
