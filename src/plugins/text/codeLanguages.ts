export interface CodeLanguageOption {
  readonly id: string
  readonly label: string
  readonly aliases?: readonly string[]
}

export const CODE_LANGUAGES: readonly CodeLanguageOption[] = [
  { id: 'plaintext', label: 'Plain text', aliases: ['text', 'txt', 'plain'] },
  { id: 'typescript', label: 'TypeScript', aliases: ['ts'] },
  { id: 'javascript', label: 'JavaScript', aliases: ['js'] },
  { id: 'tsx', label: 'TSX', aliases: ['typescript-jsx'] },
  { id: 'jsx', label: 'JSX', aliases: ['javascript-jsx'] },
  { id: 'python', label: 'Python', aliases: ['py'] },
  { id: 'rust', label: 'Rust', aliases: ['rs'] },
  { id: 'go', label: 'Go', aliases: ['golang'] },
  { id: 'sql', label: 'SQL' },
  { id: 'json', label: 'JSON' },
  { id: 'yaml', label: 'YAML', aliases: ['yml'] },
  { id: 'bash', label: 'Bash', aliases: ['sh', 'shell', 'zsh'] },
  { id: 'html', label: 'HTML', aliases: ['xml'] },
  { id: 'css', label: 'CSS', aliases: ['scss'] },
  { id: 'markdown', label: 'Markdown', aliases: ['md'] },
  { id: 'diff', label: 'Diff', aliases: ['patch'] },
  { id: 'graphql', label: 'GraphQL', aliases: ['gql'] },
  { id: 'docker', label: 'Dockerfile', aliases: ['dockerfile'] },
  { id: 'c', label: 'C' },
  { id: 'cpp', label: 'C++', aliases: ['c++'] },
  { id: 'java', label: 'Java' },
  { id: 'php', label: 'PHP' },
  { id: 'ruby', label: 'Ruby', aliases: ['rb'] },
  { id: 'swift', label: 'Swift' },
  { id: 'kotlin', label: 'Kotlin', aliases: ['kt'] },
]

export function findCodeLanguage(id: string | null | undefined): CodeLanguageOption {
  const normalized = (id ?? '').trim().toLowerCase()
  if (!normalized || normalized === 'plaintext') return CODE_LANGUAGES[0]
  const found = CODE_LANGUAGES.find((lang) => lang.id === normalized || lang.aliases?.includes(normalized))
  return found ?? { id: normalized, label: normalized }
}

export function filterCodeLanguages(query: string): readonly CodeLanguageOption[] {
  const q = query.trim().toLowerCase()
  if (!q) return CODE_LANGUAGES
  return CODE_LANGUAGES.filter(
    (lang) =>
      lang.id.includes(q) ||
      lang.label.toLowerCase().includes(q) ||
      Boolean(lang.aliases?.some((alias) => alias.includes(q))),
  )
}
