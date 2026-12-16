p = 'src/database/ui/timeline.tsx'
s = open(p).read()
old = """                    {b.days * px >= 44 ? b.label : null}"""
new = """                    {b.days * px >= 96 ? b.label : b.days * px >= 40 ? b.short : null}"""
assert old in s, 'band'
s = s.replace(old, new, 1)
open(p, 'w').write(s)
print('ok')
