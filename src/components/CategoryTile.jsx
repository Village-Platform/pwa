import { useState } from "react";
import { assetUrl } from "../api/client";
import { BrandMark } from "./ui.jsx";

/** Android CategoryTile: the category image on a light green square (corner 32 %), the logo meanwhile. */
export default function CategoryTile({ url, size = 60 }) {
  const src = assetUrl(url);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <span
      className="relative grid place-items-center shrink-0 overflow-hidden bg-primary/10"
      style={{ width: size, height: size, borderRadius: size * 0.32 }}
    >
      {!loaded && <BrandMark className="w-2/3 h-2/3 object-contain" />}
      {src && !failed && (
        <img
          src={src}
          alt=""
          loading="lazy"
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
          className={`absolute inset-0 w-full h-full object-contain ${loaded ? "" : "opacity-0"}`}
          style={{ padding: size * 0.08 }}
        />
      )}
    </span>
  );
}
