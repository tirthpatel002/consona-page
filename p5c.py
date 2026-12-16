p = 'src/database/ui/database.css'
s = open(p).read()

old = """  background: var(--chip, var(--page-hover-fill));
  border-radius: 3px;
}"""
new = """  background: color-mix(in oklch, var(--chip, var(--page-hover-fill)) 78%, var(--page-fg) 22%);
  border-radius: 3px;
}"""
if old in s:
    s = s.replace(old, new, 1)

old = """  background: var(--chip, var(--page-fg));
  pointer-events: none;"""
new = """  background: color-mix(in oklch, var(--chip, var(--page-fg)) 70%, var(--page-fg) 30%);
  pointer-events: none;"""
if old in s:
    s = s.replace(old, new, 1)

old = """.page-db__tl-today-chip {
  position: absolute;
  top: 0.05rem;"""
new = """.page-db__tl-today-edge {
  position: absolute;
  top: 1.3rem;
  z-index: 2;
  padding: 0 0.25rem;
  border-radius: 3px;
  background: var(--page-fg);
  color: var(--page-bg);
  font-size: 0.6875rem;
  line-height: 1.25;
  white-space: nowrap;
  pointer-events: none;
}
.page-db__tl-today-chip {
  position: absolute;
  top: 1.3rem;"""
if old in s:
    s = s.replace(old, new, 1)
open(p, 'w').write(s)
print('css ok')
