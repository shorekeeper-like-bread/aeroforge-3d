import { useEffect, useState } from 'react';
import type { ComponentSpec } from '../engine/catalog/types.ts';
import { getHost, hostProblem } from '../engine/renderer/host.ts';
import { cachedThumbnail, requestThumbnail } from '../engine/renderer/thumbnails.ts';

/** Picture of a component, taken from its real 3D model. */
export const Thumb = ({ spec, className }: { spec: ComponentSpec; className?: string }) => {
  const [url, setUrl] = useState(() => cachedThumbnail(spec.id));
  useEffect(() => (hostProblem() === null ? requestThumbnail(getHost(), spec, setUrl) : undefined), [spec]);
  return (
    <span className={`block shrink-0 overflow-hidden rounded-md bg-ink-800 ${className ?? ''}`}>
      {url && <img src={url} alt="" draggable={false} className="size-full object-contain" />}
    </span>
  );
};
