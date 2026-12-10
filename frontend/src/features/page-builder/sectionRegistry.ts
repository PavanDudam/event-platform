import type { Section, SectionType } from '@/types/api'

// Adding a section type = one entry here + one renderer in components/event-page/sections.tsx.
// Editors are generated from these field lists, so most types need no custom editor code.

export type InputKind = 'text' | 'textarea' | 'url' | 'image' | 'email' | 'tel'

export interface FieldSpec {
  name: string
  label: string
  kind: InputKind
  max?: number
  required?: boolean
  placeholder?: string
}

export interface SectionSpec {
  label: string
  /** Section-level fields (besides heading, which every section has). */
  fields: FieldSpec[]
  /** For list sections: the fields of one item. */
  item?: { noun: string; fields: FieldSpec[]; empty: () => Record<string, string | null> }
  defaults: () => Record<string, unknown>
}

export const MAX_SECTIONS = 20
export const MAX_ITEMS = 50

export const sectionRegistry: Record<SectionType, SectionSpec> = {
  about: {
    label: 'About',
    fields: [{ name: 'body', label: 'Text', kind: 'textarea', max: 5000 }],
    defaults: () => ({ heading: 'About the Event', body: '' }),
  },
  schedule: {
    label: 'Schedule',
    fields: [],
    item: {
      noun: 'session',
      fields: [
        { name: 'time', label: 'Time', kind: 'text', max: 40, placeholder: '09:00' },
        { name: 'title', label: 'Title', kind: 'text', max: 120, required: true },
        { name: 'description', label: 'Description', kind: 'textarea', max: 500 },
      ],
      empty: () => ({ time: '', title: '', description: '' }),
    },
    defaults: () => ({ heading: 'Schedule', items: [] }),
  },
  speakers: {
    label: 'Speakers',
    fields: [],
    item: {
      noun: 'speaker',
      fields: [
        { name: 'name', label: 'Name', kind: 'text', max: 120, required: true },
        { name: 'role', label: 'Role', kind: 'text', max: 120 },
        { name: 'bio', label: 'Bio', kind: 'textarea', max: 1000 },
        { name: 'image_url', label: 'Photo', kind: 'image' },
      ],
      empty: () => ({ name: '', role: '', bio: '', image_url: null }),
    },
    defaults: () => ({ heading: 'Speakers', items: [] }),
  },
  sponsors: {
    label: 'Sponsors',
    fields: [],
    item: {
      noun: 'sponsor',
      fields: [
        { name: 'name', label: 'Name', kind: 'text', max: 120, required: true },
        { name: 'logo_url', label: 'Logo', kind: 'image' },
        { name: 'link', label: 'Website', kind: 'url' },
      ],
      empty: () => ({ name: '', logo_url: null, link: null }),
    },
    defaults: () => ({ heading: 'Sponsors', items: [] }),
  },
  venue: {
    label: 'Venue',
    fields: [
      { name: 'body', label: 'Address and directions', kind: 'textarea', max: 2000 },
      { name: 'map_link', label: 'Map link', kind: 'url', placeholder: 'https://maps.google.com/…' },
    ],
    defaults: () => ({ heading: 'Venue', body: '', map_link: null }),
  },
  faq: {
    label: 'FAQ',
    fields: [],
    item: {
      noun: 'question',
      fields: [
        { name: 'q', label: 'Question', kind: 'text', max: 300, required: true },
        { name: 'a', label: 'Answer', kind: 'textarea', max: 2000, required: true },
      ],
      empty: () => ({ q: '', a: '' }),
    },
    defaults: () => ({ heading: 'FAQs', items: [] }),
  },
  contact: {
    label: 'Contact',
    fields: [
      { name: 'email', label: 'Email', kind: 'email', max: 254 },
      { name: 'phone', label: 'Phone', kind: 'tel', max: 30 },
    ],
    defaults: () => ({ heading: 'Contact', email: null, phone: null }),
  },
}

export function newSection(type: SectionType): Section {
  return { id: `s${crypto.randomUUID().slice(0, 8)}`, type, visible: true, ...sectionRegistry[type].defaults() } as Section
}
