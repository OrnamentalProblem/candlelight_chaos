import React from 'react';
import { CharacterId } from '../types';

interface CharacterAvatarProps {
  id: CharacterId;
  size?: number;
}

export const CharacterAvatar: React.FC<CharacterAvatarProps> = ({ id, size = 64 }) => {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 80 80"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="shrink-0 drop-shadow-md"
    >
      {/* MOM: Slightly rounder figure, medium-length dark blonde hair, Christmas sweater */}
      {id === 'angelic' && (
        <>
          <circle cx="40" cy="40" r="36" fill="#3a2818" stroke="#facc15" strokeWidth="2.5" />
          {/* Golden Halo */}
          <ellipse cx="40" cy="14" rx="12" ry="3.5" stroke="#fde047" strokeWidth="2.6" />
          {/* Medium-length dark blonde hair (back layer falling to shoulders) */}
          <path
            d="M23 32 C20 44, 21 54, 28 57 L52 57 C59 54, 60 44, 57 32 C55 20, 25 20, 23 32 Z"
            fill="#9b7b3e"
          />
          {/* Slightly rounder cozy Christmas sweater body */}
          <ellipse cx="40" cy="64" rx="22" ry="15" fill="#b91c1c" />
          {/* Festive evergreen & gold Nordic knit sweater stripe */}
          <path d="M20 60 Q40 65 60 60 L59 66 Q40 71 21 66 Z" fill="#15803d" />
          <circle cx="31" cy="64" r="1.8" fill="#fef08a" />
          <circle cx="40" cy="65.5" r="2.2" fill="#fef08a" />
          <circle cx="49" cy="64" r="1.8" fill="#fef08a" />
          {/* Ribbed sweater collar */}
          <ellipse cx="40" cy="51" rx="9" ry="3.5" fill="#f8fafc" />
          {/* Head */}
          <circle cx="40" cy="36" r="13.5" fill="#fde2c8" />
          {/* Medium-length dark blonde hair front framing waves */}
          <path
            d="M26 35 C27 23, 53 23, 54 35 C50 28, 38 26, 26 35 Z"
            fill="#a68443"
          />
          <path
            d="M26 34 C24 42, 24 49, 28 53 C30 47, 29 41, 29 35 Z"
            fill="#8d6e35"
          />
          <path
            d="M54 34 C56 42, 56 49, 52 53 C50 47, 51 41, 51 35 Z"
            fill="#8d6e35"
          />
          {/* Warm smiling face */}
          <circle cx="32.5" cy="39" r="2.5" fill="#fb7185" fillOpacity="0.38" />
          <circle cx="47.5" cy="39" r="2.5" fill="#fb7185" fillOpacity="0.38" />
          <circle cx="35.5" cy="35" r="2" fill="#1e293b" />
          <circle cx="44.5" cy="35" r="2" fill="#1e293b" />
          <path d="M36 41 Q40 44.5 44 41" stroke="#7c2d12" strokeWidth="1.8" strokeLinecap="round" />
        </>
      )}

      {/* TEEN: Slim light blonde female figure in hoodie & baggy pants */}
      {id === 'laser' && (
        <>
          <circle cx="40" cy="40" r="36" fill="#1b1529" stroke="#f43f5e" strokeWidth="2.5" />
          {/* Twin glowing laser preview beams */}
          <line x1="44" y1="33" x2="73" y2="25" stroke="#f43f5e" strokeWidth="3.5" strokeLinecap="round" opacity="0.8" />
          <line x1="44" y1="33" x2="73" y2="25" stroke="#fff1f2" strokeWidth="1.3" strokeLinecap="round" />
          {/* Baggy wide-leg pants peeking at bottom */}
          <path d="M29 63 L25 75 L38 75 L40 66 L42 75 L55 75 L51 63 Z" fill="#475569" />
          <line x1="32" y1="65" x2="30" y2="74" stroke="#334155" strokeWidth="1.4" />
          <line x1="48" y1="65" x2="50" y2="74" stroke="#334155" strokeWidth="1.4" />
          {/* Long light blonde hair back layer */}
          <path
            d="M27 29 C24 41, 25 53, 29 57 L51 57 C55 53, 56 41, 53 29 C51 18, 29 18, 27 29 Z"
            fill="#f7e396"
          />
          {/* Slim casual hoodie torso */}
          <path d="M29 48 C29 45, 51 45, 51 48 L53 64 L27 64 Z" fill="#27273f" />
          {/* Hoodie hood & front kangaroo pocket */}
          <path d="M31 46 Q40 52 49 46" stroke="#3f3f60" strokeWidth="3.5" strokeLinecap="round" />
          <rect x="33" y="55" width="14" height="6" rx="2.5" fill="#1e1e32" />
          <line x1="36.5" y1="48" x2="36.5" y2="55" stroke="#e2e8f0" strokeWidth="1.6" strokeLinecap="round" />
          <line x1="43.5" y1="48" x2="43.5" y2="55" stroke="#e2e8f0" strokeWidth="1.6" strokeLinecap="round" />
          {/* Slim oval face */}
          <ellipse cx="40" cy="34" rx="11.5" ry="12.5" fill="#fde5d0" />
          {/* Light blonde parted hair & strands */}
          <path
            d="M28 33 C29 21, 51 21, 52 33 C47 26, 42 25, 40 27 C38 25, 33 26, 28 33 Z"
            fill="#fae9a8"
          />
          <path d="M29 31 C27 40, 27 48, 30 53" stroke="#f3d87a" strokeWidth="3.2" strokeLinecap="round" />
          <path d="M51 31 C53 40, 53 48, 50 53" stroke="#f3d87a" strokeWidth="3.2" strokeLinecap="round" />
          {/* Glowing crimson Laser Eyes! */}
          <circle cx="35.5" cy="33.5" r="2.4" fill="#f43f5e" />
          <circle cx="35.5" cy="33.5" r="1.1" fill="#fff1f2" />
          <circle cx="44.5" cy="33.5" r="2.4" fill="#f43f5e" />
          <circle cx="44.5" cy="33.5" r="1.1" fill="#fff1f2" />
          {/* Confident smirk */}
          <path d="M37 40 Q40 41.5 43.5 39.5" stroke="#7c2d12" strokeWidth="1.6" strokeLinecap="round" />
        </>
      )}

      {/* DAD: Bald with thick beard, black T-shirt & cargo pants */}
      {id === 'frenzy' && (
        <>
          <circle cx="40" cy="40" r="36" fill="#2c1412" stroke="#fb923c" strokeWidth="2.5" />
          {/* Cargo pants peeking below T-shirt */}
          <path d="M27 65 L26 75 L39 75 L40 68 L41 75 L54 75 L53 65 Z" fill="#6b7048" />
          {/* Cargo pocket outlines */}
          <rect x="27.5" y="68" width="5" height="4.5" rx="1" fill="#555a38" />
          <rect x="47.5" y="68" width="5" height="4.5" rx="1" fill="#555a38" />
          {/* Bare muscular arms from short-sleeve black T-shirt */}
          <rect x="19" y="51" width="8" height="14" rx="4" fill="#f4cfa8" />
          <rect x="53" y="51" width="8" height="14" rx="4" fill="#f4cfa8" />
          {/* Black T-shirt torso & short sleeves */}
          <path d="M22 48 L58 48 L60 56 L54 56 L53 67 L27 67 L26 56 L20 56 Z" fill="#111318" />
          <path d="M34 48 Q40 53 46 48" stroke="#27272a" strokeWidth="2" />
          {/* Smooth bald head! */}
          <ellipse cx="40" cy="33" rx="13.5" ry="14.5" fill="#f7d7b8" />
          {/* Shiny bald dome highlight */}
          <ellipse cx="35" cy="23.5" rx="4.5" ry="2" transform="rotate(-18 35 23.5)" fill="#ffffff" fillOpacity="0.65" />
          {/* Ears */}
          <circle cx="26.5" cy="34" r="2.8" fill="#f2cca8" />
          <circle cx="53.5" cy="34" r="2.8" fill="#f2cca8" />
          {/* Thick full rugged beard! */}
          <path
            d="M26.5 34 C26 47, 31 53.5, 40 54.5 C49 53.5, 54 47, 53.5 34 C50 38, 46 39, 40 39 C34 39, 30 38, 26.5 34 Z"
            fill="#4a2b17"
          />
          {/* Mustache & fierce grin */}
          <path d="M33 41 Q40 38 47 41" stroke="#361e0f" strokeWidth="3.2" strokeLinecap="round" />
          <path d="M36 44 Q40 46 44 44" stroke="#f8fafc" strokeWidth="1.6" strokeLinecap="round" />
          {/* Fierce brows & glowing orange berserker eyes */}
          <line x1="31" y1="30" x2="38" y2="32" stroke="#3b2110" strokeWidth="2.3" strokeLinecap="round" />
          <line x1="49" y1="30" x2="42" y2="32" stroke="#3b2110" strokeWidth="2.3" strokeLinecap="round" />
          <circle cx="35" cy="33.5" r="2.1" fill="#fb923c" />
          <circle cx="45" cy="33.5" r="2.1" fill="#fb923c" />
        </>
      )}
    </svg>
  );
};
