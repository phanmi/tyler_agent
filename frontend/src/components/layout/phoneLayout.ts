// The page width at and below which the screens take their phone layout: one column, with the
// navigation below the screen. The style sheets write the same query in their media rules
// (see tokens.css), because CSS cannot share it with this file.
export const PHONE_LAYOUT_QUERY = '(max-width: 700px)'

// Whether the page has the phone layout now. For a choice that is made once, such as what a
// screen opens with: a phone is used upright only, so its page does not change layout later.
export function isPhoneLayout(): boolean {
  return window.matchMedia(PHONE_LAYOUT_QUERY).matches
}
