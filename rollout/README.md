# Rollout check

A stored page now carries a format version, and a reader that is older than the record refuses it instead of
reading part of it. This folder proves that, and it lives outside the normal suite because it can only pass
against an older build: on this branch the format is current, so the assertions here would fail by design.

Run it against a ref (a tag, a branch, a commit) with:

```
npm run check:rollout -- <ref>
```

It creates a git worktree of that ref under `.rollout-worktree/`, links this checkout's `node_modules`, copies
`rollout.test.ts` into it, runs it there with vitest, and removes the worktree again. It does not touch the
working tree or the current branch.

What it asserts, for a document holding a title, a nested container with a paragraph and a bulleted list, a
table and a media block:

1. the older reader throws `UnsupportedFormatError` for the whole record (no partial read);
2. the stored bytes are unchanged afterwards, with all four shapes and the container's children intact;
3. the older app routes the error to its "could not read the saved page" screen rather than a blank page.

The fixture is `format3.fixture.json`, the document those assertions run on.

## Capturing a frame

Any frame that involves sticky chrome (the page toolbar, the view bar, a frozen table header) is a viewport
frame at a stated scroll position. Never an element screenshot and never a full-page stitch: both composite a
sticky bar at its scroll position, which paints it into the middle of the picture and reads as a stacking bug
that is not there.
