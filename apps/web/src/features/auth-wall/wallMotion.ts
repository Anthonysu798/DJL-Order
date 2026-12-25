// The photo wall's timing and the small sums around it, kept apart from the drawing so they can be tested. The three
// columns, their photos, speeds, directions and starting points are the approved design's (Web-SignIn board): the wall
// opens part-way through each loop so the columns are staggered from the first frame.

export interface WallColumn {
  /** File names under /shop/wall, without "cover-" and ".jpg". The track draws them twice so the loop has no seam. */
  readonly photos: readonly string[];
  /** One full loop, in seconds. */
  readonly seconds: number;
  /** How far into the loop the column is when the page opens, in seconds. */
  readonly startAt: number;
  /** Slides down instead of up. */
  readonly down: boolean;
}

export const WALL_COLUMNS: readonly WallColumn[] = [
  { photos: ["sushi", "pizza", "boba", "tacos"], seconds: 68, startAt: 9, down: false },
  { photos: ["pho", "burger", "dumplings", "bakery"], seconds: 82, startAt: 31, down: true },
  { photos: ["salad", "curry", "ramen", "fried-chicken"], seconds: 60, startAt: 22, down: false },
];

/** Our own copy of the photo, 720 px on the long side (apps/web/public/shop/wall). */
export const wallPhotoSrc = (name: string): string => `/shop/wall/cover-${name}.jpg`;

/** Where the panel's top edge sits on the first copy of the photos when the page opens: 0 is its start, 1 its end. */
export function wallStart(column: WallColumn): number {
  const done = (column.startAt % column.seconds) / column.seconds;
  return column.down ? 1 - done : done;
}

/** The track's shift at that moment, as CSS. It is also where the track rests when motion is turned off. */
export function wallRest(column: WallColumn): string {
  return `${(-50 * wallStart(column)).toFixed(3)}%`;
}

/** Whether the photo at `index` of the doubled track is in view when the page opens, on the smallest panel (a phone
    shows two a column). Those load at once; the rest wait their turn. */
export function inFirstView(column: WallColumn, index: number): boolean {
  const first = Math.floor(wallStart(column) * column.photos.length);
  return index === first || index === first + 1;
}

/** The wall moves only while nobody paused it and the tab is in front. */
export function wallMoves(state: { readonly paused: boolean; readonly tabHidden: boolean }): boolean {
  return !state.paused && !state.tabHidden;
}

/** Every photo may load once the page itself has: by then they no longer compete with it, and a photo sliding into
    view is already there. A wall that does not move never shows the ones out of view, so they are left alone. */
export function loadsAll(state: { readonly pageLoaded: boolean; readonly still: boolean }): boolean {
  return state.pageLoaded && !state.still;
}
