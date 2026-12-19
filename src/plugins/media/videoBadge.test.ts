// A video with no poster paints nothing, so the frame draws a play badge of its own. The box keeps its size
// and something is always drawn in it, the same rule the bookmark card follows with its host letter.
import { describe, expect, it } from 'vitest'
import { videoFrameSpec } from './audioPlayer'

const flatten = (spec: unknown): string => JSON.stringify(spec)

describe('a video frame', () => {
  it('draws a play badge before the video plays', () => {
    expect(flatten(videoFrameSpec({}))).toContain('page-media__video-badge')
  })

  it('keeps its box, so the badge has something to sit in', () => {
    const spec = videoFrameSpec({}) as unknown[]
    expect(spec[1]).toMatchObject({ class: 'page-media__video' })
  })
})
