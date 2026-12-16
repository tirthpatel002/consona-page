p = 'src/database/ui/timelineModel.test.ts'
s = open(p).read()
s = s.replace(
    "it('offers the five zoom levels Notion does, each with a wider span than the last'",
    "it('offers five zoom levels, each with a wider span than the last'",
    1,
)
open(p, 'w').write(s)
print('fixed')
