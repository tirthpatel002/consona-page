p = 'src/database/ui/database.css'
s = open(p).read()
old = """.page-db__tl-label--out {
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  flex: none;
  padding: 0;
  max-width: 12rem;
}"""
new = """.page-db__tl-label--out {
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  flex: none;
  width: max-content;
  max-width: none;
  padding: 0;
  pointer-events: none;
}
/* A name that would run off the right of the grid sits to the left of its bar instead. */
.page-db__tl-label--out.is-left {
  text-align: right;
}"""
assert old in s
s = s.replace(old, new, 1)
open(p, 'w').write(s)
print('ok')
