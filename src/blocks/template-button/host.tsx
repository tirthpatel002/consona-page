import { createContext, useContext, type ReactNode } from 'react'

export interface TemplateButtonPageSummary {
  readonly id: string
  readonly title: string
}

export interface TemplateButtonPageHost {
  readonly openPage: (pageId: string) => void
  readonly listPages?: () => readonly TemplateButtonPageSummary[] | Promise<readonly TemplateButtonPageSummary[]>
}

const PageHostContext = createContext<TemplateButtonPageHost | null>(null)
let defaultPageHost: TemplateButtonPageHost | null = null

export function setTemplateButtonPageHost(host: TemplateButtonPageHost | null): void {
  defaultPageHost = host
}

export function TemplateButtonPageHostProvider({
  host,
  children,
}: {
  readonly host: TemplateButtonPageHost
  readonly children: ReactNode
}) {
  return <PageHostContext.Provider value={host}>{children}</PageHostContext.Provider>
}

export function useTemplateButtonPageHost(): TemplateButtonPageHost | null {
  return useContext(PageHostContext) ?? defaultPageHost
}
