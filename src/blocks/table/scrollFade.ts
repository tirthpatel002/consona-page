/**
 * Which edges of a sideways-scrolling table still hide table, for the block's edge fades.
 *
 * A column cut off at the block's edge reads as a broken table, not as "scroll for more", and this browser
 * paints overlay scrollbars that fade out, so a still frame showed nothing to explain the cut. The fade is
 * shown only while there is table past that edge, and a table that fits shows neither.
 */
export interface ScrollFade {
  readonly left: boolean
  readonly right: boolean
}

/** Sub-pixel slack: a fractional layout width must not read as travel. */
const EPSILON = 1

export function scrollFadeState(scrollLeft: number, scrollWidth: number, clientWidth: number): ScrollFade {
  const travel = scrollWidth - clientWidth
  if (travel <= EPSILON) return { left: false, right: false }
  return {
    left: scrollLeft > EPSILON,
    right: scrollLeft < travel - EPSILON,
  }
}
