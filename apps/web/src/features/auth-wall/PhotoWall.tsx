// The wall of food photos beside the sign-in form: three columns that slide for ever, the outer two up and the middle
// one down. The slide is a plain CSS animation on each track (styles/auth-wall.css), so drawing the form again never
// restarts it: React keeps these elements, and pausing only sets animation-play-state. The photos are decoration.
"use client";
import { Icon, PauseIcon, PlayIcon } from "@maple/ui";
import { useState, useSyncExternalStore, type CSSProperties } from "react";
import { WALL_COLUMNS, inFirstView, loadsAll, wallMoves, wallPhotoSrc, wallRest, type WallColumn } from "./wallMotion.ts";

const STILL = "(prefers-reduced-motion: reduce)";
const onTab = (cb: () => void) => {
  document.addEventListener("visibilitychange", cb);
  return () => document.removeEventListener("visibilitychange", cb);
};
const onPageLoad = (cb: () => void) => {
  window.addEventListener("load", cb);
  return () => window.removeEventListener("load", cb);
};
const onStill = (cb: () => void) => {
  const query = window.matchMedia(STILL);
  query.addEventListener("change", cb);
  return () => query.removeEventListener("change", cb);
};

function Column({ column, loadAll }: { readonly column: WallColumn; readonly loadAll: boolean }) {
  const timing = { "--wall-s": `${column.seconds}s`, "--wall-at": `${-column.startAt}s`, "--wall-rest": wallRest(column) } as CSSProperties;
  const track = ["a", "b"].flatMap((copy) => column.photos.map((name) => ({ name, key: `${name}-${copy}` })));
  return (
    <div className="wb-wc">
      <div className={column.down ? "wb-wt down" : "wb-wt"} style={timing}>
        {/* The box is 4:5 whatever the file is (the stylesheet crops it), so nothing moves when a photo arrives. */}
        {track.map((photo, index) => (
          <img key={photo.key} src={wallPhotoSrc(photo.name)} alt="" width={288} height={360} decoding="async" loading={loadAll || inFirstView(column, index) ? "eager" : "lazy"} />
        ))}
      </div>
    </div>
  );
}

export interface PhotoWallProps {
  /** The button's name while the wall moves, and while it is paused. */
  readonly pauseLabel: string;
  readonly playLabel: string;
}

export function PhotoWall({ pauseLabel, playLabel }: PhotoWallProps) {
  const [paused, setPaused] = useState(false);
  const tabHidden = useSyncExternalStore(onTab, () => document.hidden, () => false);
  const pageLoaded = useSyncExternalStore(onPageLoad, () => document.readyState === "complete", () => false);
  const still = useSyncExternalStore(onStill, () => window.matchMedia(STILL).matches, () => false);
  const loadAll = loadsAll({ pageLoaded, still });
  const label = paused ? playLabel : pauseLabel;
  return (
    <>
      <div className="wb-wall" aria-hidden="true" data-paused={wallMoves({ paused, tabHidden }) ? undefined : ""}>
        {WALL_COLUMNS.map((column) => <Column key={column.photos[0]} column={column} loadAll={loadAll} />)}
      </div>
      {/* Hidden by the stylesheet when the visitor asked for less motion: the wall stands still then. */}
      <button type="button" className="wb-wp" aria-pressed={paused} aria-label={label} title={label} onClick={() => setPaused((was) => !was)}>
        <Icon icon={paused ? PlayIcon : PauseIcon} className="i" />
      </button>
    </>
  );
}
