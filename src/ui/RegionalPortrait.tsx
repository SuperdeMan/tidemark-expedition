import { npcName } from '@core/displayNames';
import type { BladeMasterSeat, TownResidentDef } from '@core/index';
import { resolveBladeMasterPortraitArt, resolveResidentPortraitArt } from '@render/artRegistry';

interface PortraitProps {
  art: ReturnType<typeof resolveResidentPortraitArt>;
  name: string;
  width: number;
  height: number;
  naturalHeight: number;
}

function Portrait({ art, name, width, height, naturalHeight }: PortraitProps) {
  const fallback = (image: HTMLImageElement) => {
    // Compare raw attributes. Browser .src includes the absolute origin.
    if (image.getAttribute('src') === art.fallbackUrl) {
      image.hidden = true;
    } else {
      image.src = art.fallbackUrl;
    }
  };
  return (
    <img
      key={art.url}
      alt={name}
      src={art.url}
      width={width}
      height={height}
      draggable={false}
      onError={event => fallback(event.currentTarget)}
      onLoad={event => {
        const image = event.currentTarget;
        if (art.dedicated && image.getAttribute('src') === art.url &&
          (image.naturalWidth !== 256 || image.naturalHeight !== naturalHeight)) fallback(image);
      }}
      style={{
        objectFit: 'contain', flexShrink: 0, borderRadius: 5, verticalAlign: 'middle',
        background: 'radial-gradient(ellipse at 50% 70%, #3c3749, #131723)',
        boxShadow: '0 0 0 1px #a6895e',
      }}
    />
  );
}

export function BladeMasterPortrait({ master, size = 48 }: { master: BladeMasterSeat; size?: number }) {
  return <Portrait art={resolveBladeMasterPortraitArt(master.id)} name={npcName(master)}
    width={size} height={size} naturalHeight={256} />;
}

export function ResidentPortrait({ resident }: { resident: TownResidentDef }) {
  return <Portrait art={resolveResidentPortraitArt(resident.id)} name={npcName(resident)}
    width={96} height={120} naturalHeight={320} />;
}
