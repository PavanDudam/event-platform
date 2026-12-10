import type { Section } from '@/types/api'

/** Hidden sections and sections with nothing to show render nothing. */
export function hasContent(section: Section): boolean {
  switch (section.type) {
    case 'about':
      return !!section.body
    case 'venue':
      return !!(section.body || section.map_link)
    case 'contact':
      return !!(section.email || section.phone)
    default:
      return section.items.length > 0
  }
}
