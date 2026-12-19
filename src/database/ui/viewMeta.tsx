import {
  BarChart3,
  Calendar,
  ClipboardList,
  Columns3,
  GalleryVertical,
  GanttChart,
  LayoutGrid,
  List,
  Map as MapIcon,
  Rss,
  Table2,
} from 'lucide-react'
import type { ReactNode } from 'react'
import type { ViewLayout } from '../types'

export interface ViewMeta {
  readonly name: string
  readonly blurb: string
  readonly icon: ReactNode
}

const size = 16

/** Plain-language names and one-line explanations for every view type. */
export const VIEW_META: Readonly<Record<ViewLayout, ViewMeta>> = {
  table: { name: 'Table', blurb: 'Rows and columns, like a spreadsheet', icon: <Table2 size={size} /> },
  list: { name: 'List', blurb: 'A clean, simple list of pages', icon: <List size={size} /> },
  board: { name: 'Board', blurb: 'Cards in columns. Drag a card to move it', icon: <Columns3 size={size} /> },
  gallery: { name: 'Gallery', blurb: 'Cards with a big preview', icon: <GalleryVertical size={size} /> },
  calendar: { name: 'Calendar', blurb: 'See items on a calendar by date', icon: <Calendar size={size} /> },
  timeline: { name: 'Timeline', blurb: 'Plan work over time as bars', icon: <GanttChart size={size} /> },
  chart: { name: 'Chart', blurb: 'Bar, line or donut chart of your data', icon: <BarChart3 size={size} /> },
  map: { name: 'Map', blurb: 'Pins on a map from a place', icon: <MapIcon size={size} /> },
  form: { name: 'Form', blurb: 'Let people add rows by filling in a form', icon: <ClipboardList size={size} /> },
  dashboard: { name: 'Dashboard', blurb: 'Several views side by side', icon: <LayoutGrid size={size} /> },
  feed: { name: 'Feed', blurb: 'Chronological stream of updates and posts', icon: <Rss size={size} /> },
}
