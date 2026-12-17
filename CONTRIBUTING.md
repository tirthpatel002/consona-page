# Contributing

## Interactive elements

Every control on the page has to be usable without a mouse, at every width.

- **Reveal rules.** A control may be hidden behind its parent's `:hover`, but only if something else in that
  parent can hold focus and reveal it. `opacity: 0` is safe to hide a control behind: the control stays in the
  tab order, so focusing it can reveal it. `display: none` and `visibility: hidden` are not, unless another
  element inside the same parent can take focus, because the hidden control cannot receive focus to reveal
  itself. A hidden control that is the only focusable thing in its parent is a dead end.
- **Revealed thing.** The rule above presumes the revealed element is a real control. A `div` or `span` with an
  `onClick` or `onPointerDown` and no `tabindex`, `role` or `href` is unreachable by keyboard however it is
  styled. Use `button`, `a`, `input` or `select`, or give the element `tabindex="0"`, a `role`, and keyboard
  handling for Enter and Space.
- **Focus rings.** Anything made focusable needs a designed `:focus-visible` style; the UA's default black
  outline is never acceptable. Two real cases: the block gutter's grip at phone width (07:53) drew a black box on
  the paragraph it sat on, and the page banner, made focusable so its cover could be moved with the arrow keys,
  drew a 2px black border down both edges and along the bottom of the cover (10:58). Check the ring in a frame
  before calling the work done.
- **Target size.** A tap target is at least 1.5rem in both directions. Shrinking a control to a dot or an icon
  without keeping a hit area around it makes it unusable on a phone.
