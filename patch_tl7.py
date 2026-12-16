p = 'src/database/ui/timeline.tsx'
s = open(p).read()
old = """              {narrow ? ("""
new = """              {narrow && !showNames ? ("""
assert old in s
s = s.replace(old, new, 1)
open(p, 'w').write(s)
print('patched')
