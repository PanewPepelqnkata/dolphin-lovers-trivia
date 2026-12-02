import React from 'react';
import { CHARACTERS, COSMETICS } from '@bulgarium/shared';

interface Props {
  characterId: string;
  outfitId?: string;
  alt?: string;
  className?: string;
  size?: 'hero' | 'card' | 'avatar';
  ringColor?: string;
}

export const IllustratedPortrait: React.FC<Props> = ({
  characterId,
  outfitId,
  alt,
  className = '',
  size = 'card',
  ringColor = '#cfa041',
}) => {
  const character = CHARACTERS.find((c) => c.id === characterId) ?? CHARACTERS[0];
  const outfit = COSMETICS.find((item) => item.kind === 'outfit' && item.id === outfitId);
  return (
    <div
      className={`illustrated-portrait portrait-${size} ${className}`}
      style={{ '--portrait-ring': ringColor } as React.CSSProperties}
    >
      <img
        src={`/assets/art/portraits/${character.id}${outfit ? `-${outfit.id}` : ''}.webp`}
        alt={alt ?? character.nameBg}
        draggable={false}
      />
    </div>
  );
};
