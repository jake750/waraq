// Screen widths the layout changes at, kept in step with the CSS media queries.

/** Below this the app uses its phone layout (`@media (max-width: 719px)`). */
export const PHONE_MAX = 719;
/** Up to this a non-phone screen is a narrow tablet, e.g. a tablet held upright. */
export const NARROW_TABLET_MAX = 1023;

/**
 * How a screen `width` CSS px wide starts, before the user chooses otherwise: narrow tablets fold
 * the sidebar to a rail and keep the reader's side panel closed, so the page gets the room.
 */
export function startLayout(width: number): { sidebarFolded: boolean; readerPanel: boolean } {
  const narrow = width > PHONE_MAX && width <= NARROW_TABLET_MAX;
  return { sidebarFolded: narrow, readerPanel: width > NARROW_TABLET_MAX };
}
