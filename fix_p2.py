p = 'p2_view.py'
s = open(p).read()
old = '''old_narrow = """            const barWidth = (live.end - live.start + 1) * px
            // A bar too narrow to hold its name shows the name beside it, where it stays readable.
            const narrow = barWidth < 72"""'''
new = '''old_narrow = """              const barWidth = (live.end - live.start + 1) * px
              // A bar too narrow to hold its name shows the name beside it, where it stays readable.
              const narrow = barWidth < 72"""'''
assert old in s
s = s.replace(old, new, 1)
old2 = '''new_narrow = """            const single = live.start === live.end
            const barWidth = single ? Math.max(px, 14) : (live.end - live.start + 1) * px
            // A bar too narrow to hold its name shows the name beside it, where it stays readable.
            const narrow = barWidth < 72"""'''
new2 = '''new_narrow = """              const single = live.start === live.end
              const barWidth = single ? Math.max(px, 14) : (live.end - live.start + 1) * px
              // A bar too narrow to hold its name shows the name beside it, where it stays readable.
              const narrow = barWidth < 72"""'''
assert old2 in s
s = s.replace(old2, new2, 1)
open(p, 'w').write(s)
print('ok')
