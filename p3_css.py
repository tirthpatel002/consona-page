p = 'src/database/ui/database.css'
s = open(p).read()

old = """.page-db__tl-axis {
  position: relative;
  height: 1.5rem;
  border-bottom: var(--page-border-width) solid var(--page-border);
}"""
new = """.page-db__tl-axis {
  position: relative;
  height: 2.5rem;
  border-bottom: var(--page-border-width) solid var(--page-border);
}
/* Month band over numbered ticks: the scale reads as months and as days at the same time. */
.page-db__tl-bands {
  position: relative;
  height: 1.25rem;
}
.page-db__tl-band {
  position: absolute;
  top: 0;
  height: 1.25rem;
  padding-left: 0.375rem;
  border-left: var(--page-border-width) solid var(--page-border);
  font-size: 0.75rem;
  color: var(--page-fg);
  white-space: nowrap;
  overflow: hidden;
}
.page-db__tl-ticks {
  position: relative;
  height: 1.25rem;
}
.page-db__tl-tick {
  position: absolute;
  top: 0;
  padding-left: 0.25rem;
  font-size: 0.6875rem;
  font-variant-numeric: tabular-nums;
  color: var(--page-muted-fg);
  white-space: nowrap;
}
.page-db__tl-tick.is-major {
  color: var(--page-fg);
  font-weight: 600;
}
.page-db__tl-gridline {
  position: absolute;
  top: 2.5rem;
  bottom: 0;
  width: 1px;
  background: var(--page-border);
  pointer-events: none;
}
.page-db__tl-gridline.is-major {
  background: color-mix(in oklch, var(--page-border) 45%, var(--page-fg));
}
.page-db__tl-today-chip {
  position: absolute;
  top: 0.05rem;
  left: 2px;
  padding: 0 0.25rem;
  border-radius: 3px;
  background: var(--page-fg);
  color: var(--page-bg);
  font-size: 0.6875rem;
  line-height: 1.25;
  white-space: nowrap;
  pointer-events: none;
}"""
assert old in s, 'axis css'
s = s.replace(old, new, 1)

old = """.page-db__tl-today {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 1px;
  background: var(--page-fg);
  opacity: 0.4;"""
new = """.page-db__tl-today {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 1px;
  background: var(--page-fg);
  opacity: 0.55;
  z-index: 1;"""
assert old in s, 'today css'
s = s.replace(old, new, 1)

# Bars take a colour from the colour-by property; a single date is a diamond, not a sliver.
old = """.page-db__tl-bar {
  position: absolute;
  top: 0;
  height: 1.5rem;
  display: flex;
  align-items: center;
  background: var(--page-hover-fill);"""
new = """.page-db__tl-bar {
  position: absolute;
  top: 0;
  height: 1.5rem;
  display: flex;
  align-items: center;
  background: var(--chip, var(--page-hover-fill));
  border-radius: 3px;
}
.page-db__tl-bar.is-point {
  background: none;
}
.page-db__tl-dot {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 0.625rem;
  height: 0.625rem;
  transform: translate(-50%, -50%) rotate(45deg);
  border-radius: 2px;
  background: var(--chip, var(--page-fg));
  pointer-events: none;"""
assert old in s, 'bar css'
s = s.replace(old, new, 1)

# The row-name column sizes to its content instead of cutting names at fourteen characters.
old = """.page-db__tl-names {
  flex: 0 0 auto;
  width: 9.5rem;
  max-width: 34vw;"""
new = """.page-db__tl-names {
  flex: 0 0 auto;
  width: max-content;
  min-width: 8rem;
  max-width: 22rem;"""
assert old in s, 'names css'
s = s.replace(old, new, 1)

old = """.page-db__tl-names-head {
  height: 1.5rem;"""
new = """.page-db__tl-names-head {
  height: 2.5rem;"""
assert old in s, 'names head css'
s = s.replace(old, new, 1)

old = """@media (max-width: 480px) {
  .page-db__tl-names {
    width: 6.5rem;
  }
}"""
new = """@media (max-width: 480px) {
  .page-db__tl-names {
    min-width: 6rem;
    max-width: 45vw;
  }
}"""
assert old in s, 'media css'
s = s.replace(old, new, 1)
open(p, 'w').write(s)
print('css patched')
