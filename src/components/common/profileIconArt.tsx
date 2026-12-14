import React from 'react';

/**
 * Original illustrated profile icons, drawn for BaeLove (no third-party art).
 * Every icon is a 64×64 tile: a soft pastel rounded square with a flat,
 * outline-free character on it, sharing one face kit (eyes, cheeks, smile).
 * Keys match the preset ids in src/data/profileIcons.ts.
 */

const INK = '#3a2e2a';
const BLUSH = '#ff8fa3';
const WHITE = '#ffffff';

type Art = { bg: string; draw: () => React.ReactNode };

// ---------------------------------------------------------------------------
// Face kit
// ---------------------------------------------------------------------------
const Eyes = ({ y = 35, dx = 7, r = 2.4, cx = 32 }: { y?: number; dx?: number; r?: number; cx?: number }) => (
  <>
    <circle cx={cx - dx} cy={y} r={r} fill={INK} />
    <circle cx={cx + dx} cy={y} r={r} fill={INK} />
    <circle cx={cx - dx + r * 0.35} cy={y - r * 0.4} r={r * 0.36} fill={WHITE} />
    <circle cx={cx + dx + r * 0.35} cy={y - r * 0.4} r={r * 0.36} fill={WHITE} />
  </>
);

const SleepyEyes = ({ y = 35, dx = 7, cx = 32 }: { y?: number; dx?: number; cx?: number }) => (
  <path
    d={`M${cx - dx - 3} ${y} q3 2.6 6 0 M${cx + dx - 3} ${y} q3 2.6 6 0`}
    stroke={INK}
    strokeWidth={1.8}
    strokeLinecap="round"
    fill="none"
  />
);

const Cheeks = ({ y = 40, dx = 11, r = 3, cx = 32 }: { y?: number; dx?: number; r?: number; cx?: number }) => (
  <>
    <circle cx={cx - dx} cy={y} r={r} fill={BLUSH} opacity={0.55} />
    <circle cx={cx + dx} cy={y} r={r} fill={BLUSH} opacity={0.55} />
  </>
);

const Smile = ({ y = 41, w = 3, cx = 32 }: { y?: number; w?: number; cx?: number }) => (
  <path
    d={`M${cx - w} ${y} q${w} ${w * 0.9} ${w * 2} 0`}
    stroke={INK}
    strokeWidth={1.7}
    strokeLinecap="round"
    fill="none"
  />
);

/** Little "w" mouth used under a nose. */
const Mouth = ({ y = 43, cx = 32 }: { y?: number; cx?: number }) => (
  <path
    d={`M${cx - 4} ${y} q2 2.4 4 0 q2 2.4 4 0`}
    stroke={INK}
    strokeWidth={1.6}
    strokeLinecap="round"
    fill="none"
  />
);

const Sparkle = ({ x, y, s = 1, fill = WHITE }: { x: number; y: number; s?: number; fill?: string }) => (
  <path
    d={`M${x} ${y - 3 * s} Q${x + 0.6 * s} ${y - 0.6 * s} ${x + 3 * s} ${y} Q${x + 0.6 * s} ${y + 0.6 * s} ${x} ${
      y + 3 * s
    } Q${x - 0.6 * s} ${y + 0.6 * s} ${x - 3 * s} ${y} Q${x - 0.6 * s} ${y - 0.6 * s} ${x} ${y - 3 * s}Z`}
    fill={fill}
  />
);

// ---------------------------------------------------------------------------
// Chinese zodiac
// ---------------------------------------------------------------------------
const zodiac: Record<string, Art> = {
  'cn-zodiac:rat': {
    bg: '#e7e4f3',
    draw: () => (
      <>
        <circle cx={18} cy={23} r={9} fill="#a9a3bd" />
        <circle cx={46} cy={23} r={9} fill="#a9a3bd" />
        <circle cx={18} cy={23} r={5.5} fill="#f7b6c2" />
        <circle cx={46} cy={23} r={5.5} fill="#f7b6c2" />
        <ellipse cx={32} cy={37} rx={17} ry={15} fill="#bdb7cf" />
        <Eyes y={35} />
        <Cheeks y={41} dx={12} />
        <ellipse cx={32} cy={41} rx={2.6} ry={2} fill="#f48aa0" />
        <path d="M22 42 H14 M22 45 L15 47 M42 42 H50 M42 45 L49 47" stroke="#8d86a3" strokeWidth={1.2} strokeLinecap="round" />
      </>
    ),
  },
  'cn-zodiac:ox': {
    bg: '#f6e7d8',
    draw: () => (
      <>
        <path d="M17 24 C10 20 10 12 14 9 C15 15 19 18 23 19Z" fill="#f4e3b5" />
        <path d="M47 24 C54 20 54 12 50 9 C49 15 45 18 41 19Z" fill="#f4e3b5" />
        <ellipse cx={13} cy={30} rx={6} ry={3.6} fill="#8c5a3c" transform="rotate(-20 13 30)" />
        <ellipse cx={51} cy={30} rx={6} ry={3.6} fill="#8c5a3c" transform="rotate(20 51 30)" />
        <ellipse cx={32} cy={34} rx={16} ry={16} fill="#a8704a" />
        <path d="M27 19 q5 5 10 0" fill="#7a4a30" />
        <Eyes y={31} dx={7} />
        <ellipse cx={32} cy={44} rx={12} ry={7.5} fill="#f1c9a5" />
        <ellipse cx={27.5} cy={44} rx={1.6} ry={2} fill="#a8704a" />
        <ellipse cx={36.5} cy={44} rx={1.6} ry={2} fill="#a8704a" />
        <Cheeks y={37} dx={13} r={2.4} />
      </>
    ),
  },
  'cn-zodiac:tiger': {
    bg: '#fdebd3',
    draw: () => (
      <>
        <circle cx={18} cy={22} r={6.5} fill="#f59e42" />
        <circle cx={46} cy={22} r={6.5} fill="#f59e42" />
        <circle cx={18} cy={22} r={3.5} fill="#fde2c2" />
        <circle cx={46} cy={22} r={3.5} fill="#fde2c2" />
        <ellipse cx={32} cy={36} rx={18} ry={16} fill="#f59e42" />
        <path d="M28 21 l4 6 l4 -6 M32 21 v3" stroke="#5a3a24" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
        <path d="M14.5 33 h5 M14 38 h4.5 M49.5 33 h-5 M50 38 h-4.5" stroke="#5a3a24" strokeWidth={2} strokeLinecap="round" />
        <ellipse cx={32} cy={42} rx={10} ry={7} fill="#fff5ea" />
        <Eyes y={33} dx={7.5} />
        <path d="M29.5 38.5 h5 l-2.5 2.6z" fill="#e0607a" />
        <Mouth y={42} />
      </>
    ),
  },
  'cn-zodiac:rabbit': {
    bg: '#fde4ec',
    draw: () => (
      <>
        <ellipse cx={24} cy={15} rx={5.5} ry={12} fill="#f7f1ee" transform="rotate(-10 24 15)" />
        <ellipse cx={40} cy={15} rx={5.5} ry={12} fill="#f7f1ee" transform="rotate(10 40 15)" />
        <ellipse cx={24} cy={16} rx={2.6} ry={8} fill="#f7b6c2" transform="rotate(-10 24 16)" />
        <ellipse cx={40} cy={16} rx={2.6} ry={8} fill="#f7b6c2" transform="rotate(10 40 16)" />
        <ellipse cx={32} cy={39} rx={16} ry={14} fill="#f7f1ee" />
        <Eyes y={37} dx={7} />
        <Cheeks y={43} dx={11} />
        <path d="M30 41.5 h4 l-2 2z" fill="#f48aa0" />
        <Mouth y={44} />
      </>
    ),
  },
  'cn-zodiac:dragon': {
    bg: '#dff3e8',
    draw: () => (
      <>
        <path d="M22 23 C19 15 21 10 24 8 C25 13 27 17 28 21Z" fill="#f6c453" />
        <path d="M42 23 C45 15 43 10 40 8 C39 13 37 17 36 21Z" fill="#f6c453" />
        <path d="M14 36 l-6 -4 l7 -2z M50 36 l6 -4 l-7 -2z" fill="#3f9d6e" />
        <ellipse cx={32} cy={35} rx={18} ry={16} fill="#5cbf8c" />
        <path d="M26 20 l3 -4 l3 4 l3 -4 l3 4" fill="#3f9d6e" />
        <ellipse cx={32} cy={44} rx={12} ry={7.5} fill="#bdebd2" />
        <circle cx={28} cy={43} r={1.4} fill="#2f7a55" />
        <circle cx={36} cy={43} r={1.4} fill="#2f7a55" />
        <Eyes y={33} dx={8} />
        <Cheeks y={39} dx={14} r={2.4} />
      </>
    ),
  },
  'cn-zodiac:snake': {
    bg: '#e6f2d9',
    draw: () => (
      <>
        <path
          d="M14 50 C14 42 24 41 32 44 C40 47 50 46 50 38"
          stroke="#7cb85a"
          strokeWidth={9}
          strokeLinecap="round"
          fill="none"
        />
        <circle cx={22} cy={45} r={1.6} fill="#5c9a3e" />
        <circle cx={40} cy={46} r={1.6} fill="#5c9a3e" />
        <ellipse cx={34} cy={27} rx={14} ry={11.5} fill="#8fcb6b" />
        <ellipse cx={34} cy={31} rx={9} ry={5} fill="#d6efc2" />
        <Eyes y={25} dx={6} cx={34} />
        <Cheeks y={30} dx={10} r={2.3} cx={34} />
        <path d="M34 35.5 v4 l-2 2 M34 39.5 l2 2" stroke="#e0607a" strokeWidth={1.4} strokeLinecap="round" fill="none" />
      </>
    ),
  },
  'cn-zodiac:horse': {
    bg: '#f3e6dc',
    draw: () => (
      <>
        <path d="M21 20 l3 -10 l6 8z M43 20 l-3 -10 l-6 8z" fill="#b97b50" />
        <ellipse cx={32} cy={34} rx={14} ry={18} fill="#c48a5a" />
        <path d="M24 18 C26 12 32 11 34 13 C38 11 42 14 41 19 C37 17 34 20 32 23 C30 19 27 17 24 18Z" fill="#5a3a24" />
        <ellipse cx={32} cy={45} rx={11} ry={7.5} fill="#f0d2b4" />
        <ellipse cx={28} cy={45} rx={1.5} ry={2} fill="#8a5a3a" />
        <ellipse cx={36} cy={45} rx={1.5} ry={2} fill="#8a5a3a" />
        <Eyes y={32} dx={6.5} />
        <Cheeks y={38} dx={11} r={2.4} />
      </>
    ),
  },
  'cn-zodiac:goat': {
    bg: '#eef0e2',
    draw: () => (
      <>
        <path d="M24 22 C18 14 10 18 13 24 C15 27 19 26 18 23" stroke="#b9a37a" strokeWidth={4} strokeLinecap="round" fill="none" />
        <path d="M40 22 C46 14 54 18 51 24 C49 27 45 26 46 23" stroke="#b9a37a" strokeWidth={4} strokeLinecap="round" fill="none" />
        <ellipse cx={14} cy={33} rx={6} ry={3} fill="#e8dfcf" transform="rotate(20 14 33)" />
        <ellipse cx={50} cy={33} rx={6} ry={3} fill="#e8dfcf" transform="rotate(-20 50 33)" />
        <ellipse cx={32} cy={35} rx={14} ry={15} fill="#faf6ee" />
        <path d="M28 48 l4 8 l4 -8z" fill="#faf6ee" />
        <Eyes y={33} dx={6.5} />
        <Cheeks y={39} dx={10} r={2.4} />
        <path d="M30 40 h4 l-2 2z" fill="#c9a88a" />
        <Mouth y={43} />
      </>
    ),
  },
  'cn-zodiac:monkey': {
    bg: '#f6e4cf',
    draw: () => (
      <>
        <circle cx={14} cy={35} r={7} fill="#9a6440" />
        <circle cx={50} cy={35} r={7} fill="#9a6440" />
        <circle cx={14} cy={35} r={4} fill="#f3d2b3" />
        <circle cx={50} cy={35} r={4} fill="#f3d2b3" />
        <circle cx={32} cy={35} r={17} fill="#9a6440" />
        <circle cx={26.5} cy={32} r={6.5} fill="#f3d2b3" />
        <circle cx={37.5} cy={32} r={6.5} fill="#f3d2b3" />
        <ellipse cx={32} cy={42} rx={11} ry={8} fill="#f3d2b3" />
        <Eyes y={33} dx={5.5} />
        <circle cx={30.5} cy={39} r={0.9} fill={INK} />
        <circle cx={33.5} cy={39} r={0.9} fill={INK} />
        <Smile y={43} w={3.5} />
        <Cheeks y={41} dx={10} r={2.3} />
      </>
    ),
  },
  'cn-zodiac:rooster': {
    bg: '#fdeed6',
    draw: () => (
      <>
        <circle cx={26} cy={17} r={4.5} fill="#ef5a5a" />
        <circle cx={32} cy={14} r={5} fill="#ef5a5a" />
        <circle cx={38} cy={17} r={4.5} fill="#ef5a5a" />
        <ellipse cx={32} cy={36} rx={16} ry={16} fill="#fffaf2" />
        <Eyes y={33} dx={7} />
        <path d="M28 38 h8 l-4 5z" fill="#f6b23c" />
        <ellipse cx={32} cy={46} rx={2.6} ry={3.4} fill="#ef5a5a" />
        <Cheeks y={39} dx={11} r={2.6} />
      </>
    ),
  },
  'cn-zodiac:dog': {
    bg: '#f1e7da',
    draw: () => (
      <>
        <ellipse cx={32} cy={36} rx={16} ry={15} fill="#e3b583" />
        <ellipse cx={15} cy={34} rx={5.5} ry={11} fill="#8a5a3a" transform="rotate(18 15 34)" />
        <ellipse cx={49} cy={34} rx={5.5} ry={11} fill="#8a5a3a" transform="rotate(-18 49 34)" />
        <ellipse cx={38.5} cy={31} rx={5} ry={4.5} fill="#c99363" />
        <ellipse cx={32} cy={43} rx={9} ry={6.5} fill="#fbf1e4" />
        <Eyes y={32} dx={6.5} />
        <ellipse cx={32} cy={40} rx={3} ry={2.2} fill={INK} />
        <Mouth y={43} />
        <Cheeks y={40} dx={11} r={2.4} />
      </>
    ),
  },
  'cn-zodiac:pig': {
    bg: '#fde3ea',
    draw: () => (
      <>
        <path d="M17 25 l1 -12 l9 7z M47 25 l-1 -12 l-9 7z" fill="#f48aa0" />
        <ellipse cx={32} cy={36} rx={17} ry={15} fill="#f7b0c0" />
        <Eyes y={32} dx={8} />
        <ellipse cx={32} cy={41} rx={7} ry={5} fill="#f48aa0" />
        <ellipse cx={29.5} cy={41} rx={1.4} ry={2} fill="#c45a72" />
        <ellipse cx={34.5} cy={41} rx={1.4} ry={2} fill="#c45a72" />
        <Cheeks y={39} dx={13} r={2.6} />
      </>
    ),
  },
};

// ---------------------------------------------------------------------------
// Little ones (babies and children)
// ---------------------------------------------------------------------------
const SKIN = {
  default: '#f7d3b5',
  light: '#fbe3d0',
  mediumLight: '#ecc29c',
  medium: '#c98e62',
  mediumDark: '#9a643f',
  dark: '#6b4228',
};

const babyFace = (skin: string, hair: string) => () => (
  <>
    <circle cx={15} cy={36} r={4.5} fill={skin} />
    <circle cx={49} cy={36} r={4.5} fill={skin} />
    <circle cx={32} cy={35} r={18} fill={skin} />
    <path d="M30 17.5 C27 13 31 10 34 12 C32 13 31 15 33 17.5Z" fill={hair} />
    <Eyes y={35} dx={7} r={2.3} />
    <Cheeks y={41} dx={11} r={3.2} />
    <Smile y={42} w={3.2} />
  </>
);

const littleOnes: Record<string, Art> = {
  'baby:baby': { bg: '#fdeedd', draw: babyFace(SKIN.default, '#a9714a') },
  'baby:baby-light': { bg: '#fdf0e6', draw: babyFace(SKIN.light, '#d9a86a') },
  'baby:baby-medium-light': { bg: '#fbe9d6', draw: babyFace(SKIN.mediumLight, '#8a5a3a') },
  'baby:baby-medium': { bg: '#f6e3d2', draw: babyFace(SKIN.medium, '#4a3020') },
  'baby:baby-medium-dark': { bg: '#f1e0d0', draw: babyFace(SKIN.mediumDark, '#2e1f16') },
  'baby:baby-dark': { bg: '#ecdccd', draw: babyFace(SKIN.dark, '#1f1510') },
  'baby:child': {
    bg: '#e3effa',
    draw: () => (
      <>
        <circle cx={32} cy={36} r={17} fill={SKIN.default} />
        <path d="M15 34 C14 22 22 16 32 16 C42 16 50 22 49 34 C46 28 40 25 36 25 C34 28 30 28 28 25 C24 26 18 28 15 34Z" fill="#7a4a30" />
        <Eyes y={37} dx={6.5} r={2.2} />
        <Cheeks y={42} dx={10.5} />
        <Smile y={43} />
      </>
    ),
  },
  'baby:girl': {
    bg: '#fde6ef',
    draw: () => (
      <>
        <circle cx={13} cy={30} r={6} fill="#5a3424" />
        <circle cx={51} cy={30} r={6} fill="#5a3424" />
        <circle cx={17} cy={26} r={2.4} fill="#f472a0" />
        <circle cx={47} cy={26} r={2.4} fill="#f472a0" />
        <circle cx={32} cy={36} r={17} fill={SKIN.default} />
        <path d="M15 33 C15 22 22 17 32 17 C42 17 49 22 49 33 C44 28 37 25 32 24 C27 25 20 28 15 33Z" fill="#5a3424" />
        <Eyes y={37} dx={6.5} r={2.2} />
        <Cheeks y={42} dx={10.5} />
        <Smile y={43} />
      </>
    ),
  },
  'baby:boy': {
    bg: '#e0f0ec',
    draw: () => (
      <>
        <circle cx={32} cy={36} r={17} fill={SKIN.default} />
        <path d="M15.5 31 C16 21 23 17 32 17 C41 17 48 21 48.5 31 C44 27 40 26 38 26 L36 22 L33 26 L30 22 L27 26 C23 26 19 28 15.5 31Z" fill="#3e2a1e" />
        <Eyes y={37} dx={6.5} r={2.2} />
        <Cheeks y={42} dx={10.5} />
        <Smile y={43} />
      </>
    ),
  },
  'baby:angel': {
    bg: '#eef0fb',
    draw: () => (
      <>
        <path d="M14 40 C6 36 6 26 12 24 C14 30 18 33 20 34Z" fill="#ffffff" />
        <path d="M50 40 C58 36 58 26 52 24 C50 30 46 33 44 34Z" fill="#ffffff" />
        <circle cx={32} cy={38} r={15} fill={SKIN.default} />
        <ellipse cx={32} cy={17} rx={10} ry={3} fill="none" stroke="#f6c453" strokeWidth={2.6} />
        <path d="M30 23.5 C28 20 31 18 33.5 19.5 C32 20.5 31.5 22 33 23.5Z" fill="#d9a86a" />
        <SleepyEyes y={38} dx={6} />
        <Cheeks y={42} dx={9.5} r={2.8} />
        <Smile y={44} w={2.6} />
      </>
    ),
  },
  'baby:bottle': {
    bg: '#e2f1fb',
    draw: () => (
      <>
        <path d="M28 14 C28 9 36 9 36 14 L37 19 H27Z" fill="#f6b23c" />
        <rect x={24} y={18} width={16} height={5} rx={2} fill="#7cc4e8" />
        <rect x={22} y={23} width={20} height={29} rx={7} fill="#ffffff" />
        <path d="M22 36 H42 V45 a7 7 0 0 1 -7 7 H29 a7 7 0 0 1 -7 -7Z" fill="#fdf3dc" />
        <path d="M26 29 h5 M26 34 h3 M26 39 h5" stroke="#9bc9e2" strokeWidth={1.6} strokeLinecap="round" />
        <circle cx={37} cy={44} r={1.1} fill={INK} />
        <circle cx={33} cy={44} r={1.1} fill={INK} />
        <path d="M33.6 47 q1.4 1.2 2.8 0" stroke={INK} strokeWidth={1.2} strokeLinecap="round" fill="none" />
      </>
    ),
  },
  'baby:footprints': {
    bg: '#fbeee4',
    draw: () => (
      <>
        <g transform="rotate(-12 23 38)">
          <ellipse cx={23} cy={40} rx={6.5} ry={10} fill="#f2a08f" />
          <circle cx={18} cy={27} r={2.3} fill="#f2a08f" />
          <circle cx={22} cy={25.5} r={2} fill="#f2a08f" />
          <circle cx={26} cy={26} r={1.8} fill="#f2a08f" />
          <circle cx={29} cy={28} r={1.5} fill="#f2a08f" />
        </g>
        <g transform="rotate(12 41 30)">
          <ellipse cx={41} cy={32} rx={6.5} ry={10} fill="#f2a08f" opacity={0.8} />
          <circle cx={46} cy={19} r={2.3} fill="#f2a08f" opacity={0.8} />
          <circle cx={42} cy={17.5} r={2} fill="#f2a08f" opacity={0.8} />
          <circle cx={38} cy={18} r={1.8} fill="#f2a08f" opacity={0.8} />
          <circle cx={35} cy={20} r={1.5} fill="#f2a08f" opacity={0.8} />
        </g>
      </>
    ),
  },
};

// ---------------------------------------------------------------------------
// Star signs: gold glyphs on a night tile
// ---------------------------------------------------------------------------
const GLYPHS: Record<string, string> = {
  aries: 'M32 47 V31 C32 22 26 17 21 19 C16 21 16 28 21 30 M32 31 C32 22 38 17 43 19 C48 21 48 28 43 30',
  taurus: 'M18 18 C20 28 44 28 46 18 M32 28 a9 9 0 1 0 0.01 0',
  gemini: 'M20 19 C27 23 37 23 44 19 M20 45 C27 41 37 41 44 45 M27 22 V42 M37 22 V42',
  cancer:
    'M44 25 C38 19 28 18 22 23 M24 23 a4.5 4.5 0 1 0 0.01 0 M20 39 C26 45 36 46 42 41 M40 41 a4.5 4.5 0 1 0 0.01 0',
  leo: 'M24 31 a5.5 5.5 0 1 0 0.01 0 M29 35 C27 24 33 18 39 20 C46 22 44 31 40 37 C37 42 40 47 46 45',
  virgo:
    'M16 22 C19 21 20 23 20 26 V44 M20 27 C20 21 28 21 28 27 V44 M28 27 C28 21 36 21 36 27 V40 C36 46 44 47 46 41 C47 36 42 33 38 37 L34 46',
  libra: 'M16 45 H48 M16 38 H25 C22 34 22 24 32 24 C42 24 42 34 39 38 H48',
  scorpio:
    'M16 22 C19 21 20 23 20 26 V44 M20 27 C20 21 28 21 28 27 V44 M28 27 C28 21 36 21 36 27 V41 C36 45 40 46 46 43 M41 39 L46 43 L42 47',
  sagittarius: 'M18 46 L45 19 M33 19 H45 V31 M23 32 L33 42',
  capricorn:
    'M16 20 L22 42 L26 26 C28 19 35 20 34 29 C33 38 37 46 43 44 C48 42 47 35 42 35 C37 35 35 41 31 46',
  aquarius: 'M15 29 L21 23 L27 29 L33 23 L39 29 L45 23 L49 27 M15 41 L21 35 L27 41 L33 35 L39 41 L45 35 L49 39',
  pisces: 'M20 18 C29 25 29 39 20 46 M44 18 C35 25 35 39 44 46 M21 32 H43',
};

const starSign = (key: string): Art => ({
  bg: '#3f3d78',
  draw: () => (
    <>
      <circle cx={50} cy={13} r={1.2} fill="#fff6d6" opacity={0.8} />
      <circle cx={13} cy={50} r={1} fill="#fff6d6" opacity={0.6} />
      <Sparkle x={13} y={14} s={1.1} fill="#fff6d6" />
      <Sparkle x={51} y={50} s={0.9} fill="#fff6d6" />
      <path d={GLYPHS[key]} stroke="#f8d77a" strokeWidth={3.4} strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </>
  ),
});

const starSigns: Record<string, Art> = Object.fromEntries(
  Object.keys(GLYPHS).map((k) => [`west-sign:${k}`, starSign(k)]),
);

// ---------------------------------------------------------------------------
// Cuddly friends
// ---------------------------------------------------------------------------
const friends: Record<string, Art> = {
  'friends:teddy': {
    bg: '#f4e6d6',
    draw: () => (
      <>
        <circle cx={18} cy={21} r={7} fill="#b07a4f" />
        <circle cx={46} cy={21} r={7} fill="#b07a4f" />
        <circle cx={18} cy={21} r={3.6} fill="#e8c39e" />
        <circle cx={46} cy={21} r={3.6} fill="#e8c39e" />
        <circle cx={32} cy={36} r={17} fill="#b07a4f" />
        <ellipse cx={32} cy={42} rx={8.5} ry={6.5} fill="#e8c39e" />
        <Eyes y={33} dx={7} />
        <ellipse cx={32} cy={39.5} rx={2.8} ry={2} fill={INK} />
        <Mouth y={42.5} />
        <Cheeks y={39} dx={12} r={2.6} />
      </>
    ),
  },
  'friends:chick': {
    bg: '#fff3cf',
    draw: () => (
      <>
        <path d="M30 18 C28 12 32 10 33 14 C34 10 38 12 35 18Z" fill="#f6c453" />
        <circle cx={32} cy={36} r={18} fill="#ffd95a" />
        <path d="M13 40 C10 34 14 30 17 33Z M51 40 C54 34 50 30 47 33Z" fill="#f6c453" />
        <Eyes y={33} dx={7} />
        <path d="M28.5 37.5 h7 l-3.5 4z" fill="#f59e42" />
        <Cheeks y={39} dx={11} r={2.8} />
      </>
    ),
  },
  'friends:panda': {
    bg: '#e6f3e9',
    draw: () => (
      <>
        <circle cx={18} cy={21} r={6.5} fill="#2f2f36" />
        <circle cx={46} cy={21} r={6.5} fill="#2f2f36" />
        <circle cx={32} cy={36} r={17} fill="#ffffff" />
        <ellipse cx={24.5} cy={34} rx={4.6} ry={5.8} fill="#2f2f36" transform="rotate(25 24.5 34)" />
        <ellipse cx={39.5} cy={34} rx={4.6} ry={5.8} fill="#2f2f36" transform="rotate(-25 39.5 34)" />
        <circle cx={25} cy={34} r={1.8} fill={WHITE} />
        <circle cx={39} cy={34} r={1.8} fill={WHITE} />
        <ellipse cx={32} cy={40} rx={2.6} ry={1.9} fill="#2f2f36" />
        <Mouth y={42.5} />
        <Cheeks y={42} dx={12} r={2.6} />
      </>
    ),
  },
  'friends:koala': {
    bg: '#e5ecf3',
    draw: () => (
      <>
        <circle cx={15} cy={27} r={9.5} fill="#9aa5b4" />
        <circle cx={49} cy={27} r={9.5} fill="#9aa5b4" />
        <circle cx={15} cy={27} r={5.5} fill="#e4e9ef" />
        <circle cx={49} cy={27} r={5.5} fill="#e4e9ef" />
        <ellipse cx={32} cy={37} rx={16} ry={15} fill="#aab4c2" />
        <Eyes y={34} dx={7.5} />
        <ellipse cx={32} cy={40} rx={4} ry={5.5} fill="#3e3a44" />
        <Cheeks y={42} dx={11} r={2.6} />
      </>
    ),
  },
  'friends:fox': {
    bg: '#fde9d9',
    draw: () => (
      <>
        <path d="M15 30 L17 11 L29 22Z M49 30 L47 11 L35 22Z" fill="#f07a3a" />
        <path d="M18 25 L19 16 L25 22Z M46 25 L45 16 L39 22Z" fill="#3a2e2a" />
        <path d="M14 30 C14 22 22 19 32 19 C42 19 50 22 50 30 C50 40 40 50 32 52 C24 50 14 40 14 30Z" fill="#f07a3a" />
        <path d="M14 32 C20 34 28 38 32 52 C36 38 44 34 50 32 C48 42 40 50 32 52 C24 50 16 42 14 32Z" fill="#fff5ea" />
        <Eyes y={32} dx={7.5} />
        <ellipse cx={32} cy={45} rx={2.6} ry={1.9} fill={INK} />
      </>
    ),
  },
  'friends:lion': {
    bg: '#fdf0d4',
    draw: () => (
      <>
        {Array.from({ length: 12 }).map((_, i) => {
          const a = (i / 12) * Math.PI * 2;
          return <circle key={i} cx={32 + Math.cos(a) * 18} cy={35 + Math.sin(a) * 18} r={7} fill="#d9822b" />;
        })}
        <circle cx={32} cy={35} r={18} fill="#d9822b" />
        <circle cx={32} cy={36} r={13.5} fill="#f8c766" />
        <Eyes y={33} dx={5.5} r={2.2} />
        <ellipse cx={32} cy={41} rx={5.5} ry={4} fill="#fff1d0" />
        <path d="M30 38.5 h4 l-2 2z" fill="#8a4a2a" />
        <Cheeks y={39} dx={9} r={2.2} />
      </>
    ),
  },
  'friends:frog': {
    bg: '#e3f4dc',
    draw: () => (
      <>
        <circle cx={22} cy={24} r={8} fill="#6cc46a" />
        <circle cx={42} cy={24} r={8} fill="#6cc46a" />
        <ellipse cx={32} cy={39} rx={19} ry={13} fill="#6cc46a" />
        <circle cx={22} cy={24} r={4.6} fill={WHITE} />
        <circle cx={42} cy={24} r={4.6} fill={WHITE} />
        <Eyes y={24.5} dx={10} r={2.4} />
        <path d="M23 41 q9 7 18 0" stroke={INK} strokeWidth={1.8} strokeLinecap="round" fill="none" />
        <Cheeks y={39} dx={14} r={3} />
      </>
    ),
  },
  'friends:whale': {
    bg: '#dcefff',
    draw: () => (
      <>
        <path d="M32 18 C31 14 28 12 26 13 M32 18 C33 14 36 12 38 13 M32 18 V22" stroke="#7cc4e8" strokeWidth={2} strokeLinecap="round" fill="none" />
        <path d="M10 38 C10 28 20 23 32 23 C44 23 50 30 50 37 L56 31 C58 34 57 40 53 42 C50 48 42 51 32 51 C18 51 10 46 10 38Z" fill="#5b8fd9" />
        <path d="M12 41 C16 47 24 49 34 49 C42 49 47 46 50 42 C40 45 22 45 12 41Z" fill="#cfe2f7" />
        <Eyes y={34} dx={7} cx={26} r={2.2} />
        <Cheeks y={39} dx={10} r={2.6} cx={26} />
        <Smile y={39} w={2.6} cx={26} />
      </>
    ),
  },
  'friends:butterfly': {
    bg: '#f1e6fb',
    draw: () => (
      <>
        <ellipse cx={21} cy={25} rx={10} ry={9} fill="#b58be8" transform="rotate(-20 21 25)" />
        <ellipse cx={43} cy={25} rx={10} ry={9} fill="#b58be8" transform="rotate(20 43 25)" />
        <ellipse cx={23} cy={42} rx={7} ry={6.5} fill="#f59ec1" transform="rotate(20 23 42)" />
        <ellipse cx={41} cy={42} rx={7} ry={6.5} fill="#f59ec1" transform="rotate(-20 41 42)" />
        <circle cx={20} cy={25} r={3} fill="#e7d8fa" />
        <circle cx={44} cy={25} r={3} fill="#e7d8fa" />
        <rect x={29.5} y={22} width={5} height={26} rx={2.5} fill="#5a3e7a" />
        <path d="M31 22 C29 16 26 14 24 15 M33 22 C35 16 38 14 40 15" stroke="#5a3e7a" strokeWidth={1.6} strokeLinecap="round" fill="none" />
      </>
    ),
  },
  'friends:unicorn': {
    bg: '#fbe9f5',
    draw: () => (
      <>
        <path d="M29 20 L32 5 L35 20Z" fill="#f6c453" />
        <path d="M30 15 l4 -1.5 M30.6 11 l3 -1.2" stroke="#e0a520" strokeWidth={1.2} strokeLinecap="round" />
        <path d="M20 22 l2 -8 l6 6z M44 22 l-2 -8 l-6 6z" fill="#ffffff" />
        <circle cx={32} cy={36} r={16} fill="#ffffff" />
        <path d="M44 22 C52 26 52 36 48 44 C46 38 44 32 40 28Z" fill="#c8a6f2" />
        <path d="M40 21 C47 22 49 28 47 32 C44 28 40 26 36 25Z" fill="#f59ec1" />
        <path d="M36 21 C40 18 44 19 45 22 C41 22 38 23 35 25Z" fill="#8fd3f4" />
        <Eyes y={36} dx={6.5} cx={30} />
        <Cheeks y={41} dx={10} cx={30} r={2.6} />
        <Smile y={42} cx={30} />
      </>
    ),
  },
  'friends:blossom': {
    bg: '#fde6ee',
    draw: () => (
      <>
        {Array.from({ length: 5 }).map((_, i) => {
          const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
          return <circle key={i} cx={32 + Math.cos(a) * 12} cy={33 + Math.sin(a) * 12} r={9} fill="#f7a8c4" />;
        })}
        <circle cx={32} cy={33} r={9} fill="#ffe08a" />
        <Eyes y={32} dx={3.6} r={1.6} />
        <Smile y={35.5} w={2} />
      </>
    ),
  },
  'friends:star': {
    bg: '#fff4d1',
    draw: () => (
      <>
        <path
          d="M32 10 L38.5 24.5 L54 26 L42.5 36.5 L46 52 L32 44 L18 52 L21.5 36.5 L10 26 L25.5 24.5Z"
          fill="#ffcd3c"
          stroke="#ffcd3c"
          strokeWidth={4}
          strokeLinejoin="round"
        />
        <Eyes y={31} dx={5} r={2} />
        <Cheeks y={36} dx={9} r={2.4} />
        <Smile y={36} w={2.4} />
      </>
    ),
  },
};

// ---------------------------------------------------------------------------
// Sky and nature
// ---------------------------------------------------------------------------
const nature: Record<string, Art> = {
  'nature:sun': {
    bg: '#fff1cc',
    draw: () => (
      <>
        {Array.from({ length: 8 }).map((_, i) => {
          const a = (i / 8) * Math.PI * 2;
          return (
            <line
              key={i}
              x1={32 + Math.cos(a) * 18}
              y1={32 + Math.sin(a) * 18}
              x2={32 + Math.cos(a) * 24}
              y2={32 + Math.sin(a) * 24}
              stroke="#f6b23c"
              strokeWidth={3.6}
              strokeLinecap="round"
            />
          );
        })}
        <circle cx={32} cy={32} r={14} fill="#ffcd3c" />
        <Eyes y={30} dx={5} r={2} />
        <Cheeks y={35} dx={8.5} r={2.4} />
        <Smile y={35} w={2.6} />
      </>
    ),
  },
  'nature:moon': {
    bg: '#2f3566',
    draw: () => (
      <>
        <path d="M38 12 C26 12 16 21 16 33 C16 45 26 53 38 53 C44 53 48 50 50 47 C38 47 30 40 30 30 C30 22 34 16 38 12Z" fill="#fde68a" />
        <SleepyEyes y={33} dx={0} cx={23} />
        <circle cx={22} cy={39} r={2.4} fill={BLUSH} opacity={0.55} />
        <Sparkle x={46} y={20} s={1.3} fill="#fff6d6" />
        <circle cx={50} cy={33} r={1.2} fill="#fff6d6" />
      </>
    ),
  },
  'nature:rainbow': {
    bg: '#e8f4fb',
    draw: () => (
      <>
        {['#f47b7b', '#f8b04c', '#f8dc5c', '#7cc98a', '#7bb7ea'].map((c, i) => (
          <path
            key={c}
            d={`M${12 + i * 3.4} 44 a${20 - i * 3.4} ${20 - i * 3.4} 0 0 1 ${2 * (20 - i * 3.4)} 0`}
            stroke={c}
            strokeWidth={3.6}
            fill="none"
          />
        ))}
        <ellipse cx={14} cy={45} rx={7} ry={5} fill="#ffffff" />
        <ellipse cx={50} cy={45} rx={7} ry={5} fill="#ffffff" />
      </>
    ),
  },
  'nature:cloud': {
    bg: '#dcefff',
    draw: () => (
      <>
        <path d="M16 44 C10 44 9 35 15 33 C14 25 23 21 28 26 C31 18 44 18 46 28 C53 27 56 35 52 40 C51 43 49 44 47 44Z" fill="#ffffff" />
        <Eyes y={35} dx={6} r={2} />
        <Cheeks y={39} dx={10} r={2.4} />
        <Smile y={39} w={2.4} />
      </>
    ),
  },
  'nature:sparkles': {
    bg: '#efe8fb',
    draw: () => (
      <>
        <Sparkle x={28} y={34} s={5.2} fill="#b58be8" />
        <Sparkle x={45} y={19} s={2.6} fill="#f6c453" />
        <Sparkle x={46} y={45} s={2} fill="#f59ec1" />
      </>
    ),
  },
  'nature:sunflower': {
    bg: '#eef6dc',
    draw: () => (
      <>
        <path d="M32 40 V58" stroke="#5ca84a" strokeWidth={3.4} strokeLinecap="round" />
        {Array.from({ length: 12 }).map((_, i) => {
          const a = (i / 12) * Math.PI * 2;
          return (
            <ellipse
              key={i}
              cx={32 + Math.cos(a) * 13}
              cy={28 + Math.sin(a) * 13}
              rx={5.5}
              ry={3.4}
              fill="#ffcd3c"
              transform={`rotate(${(a * 180) / Math.PI} ${32 + Math.cos(a) * 13} ${28 + Math.sin(a) * 13})`}
            />
          );
        })}
        <circle cx={32} cy={28} r={9} fill="#8a5a3a" />
        <Eyes y={27} dx={3.6} r={1.6} />
        <Smile y={30.5} w={2} />
      </>
    ),
  },
  'nature:tulip': {
    bg: '#fde8ea',
    draw: () => (
      <>
        <path d="M32 36 V56" stroke="#5ca84a" strokeWidth={3.2} strokeLinecap="round" />
        <path d="M32 50 C26 50 22 46 21 41 C27 41 31 44 32 50Z" fill="#7cc46a" />
        <path d="M20 18 L26 23 L32 14 L38 23 L44 18 C46 30 42 38 32 38 C22 38 18 30 20 18Z" fill="#f2668b" />
      </>
    ),
  },
  'nature:clover': {
    bg: '#e3f4dc',
    draw: () => (
      <>
        <path d="M32 34 C34 44 38 50 44 54" stroke="#3f9d55" strokeWidth={3} strokeLinecap="round" fill="none" />
        {[0, 90, 180, 270].map((r) => (
          <g key={r} transform={`rotate(${r} 32 32)`}>
            <circle cx={27} cy={22} r={6.5} fill="#5cbf6a" />
            <circle cx={37} cy={22} r={6.5} fill="#5cbf6a" />
            <path d="M21 24 L32 33 L43 24Z" fill="#5cbf6a" />
          </g>
        ))}
        <circle cx={32} cy={32} r={2.4} fill="#3f9d55" />
      </>
    ),
  },
  'nature:seedling': {
    bg: '#f1ead9',
    draw: () => (
      <>
        <path d="M14 52 C14 46 22 44 32 44 C42 44 50 46 50 52Z" fill="#9a6a44" />
        <path d="M32 46 V30" stroke="#5ca84a" strokeWidth={3.2} strokeLinecap="round" />
        <path d="M32 32 C30 22 22 18 14 20 C15 29 23 34 32 32Z" fill="#7cc46a" />
        <path d="M32 28 C34 18 42 14 50 16 C49 25 41 30 32 28Z" fill="#5cbf6a" />
      </>
    ),
  },
  'nature:wave': {
    bg: '#dff3f6',
    draw: () => (
      <>
        <path d="M8 40 C14 26 30 18 42 24 C50 28 48 38 40 38 C36 38 34 34 38 32 C30 30 24 38 28 46 L56 46 L56 56 L8 56Z" fill="#4fb3c9" />
        <path d="M8 50 C16 46 22 54 30 50 C38 46 44 54 56 50 V56 H8Z" fill="#8fd6e3" />
        <circle cx={46} cy={16} r={2} fill="#ffffff" />
        <circle cx={52} cy={22} r={1.4} fill="#ffffff" />
      </>
    ),
  },
  'nature:snowflake': {
    bg: '#e3effa',
    draw: () => (
      <>
        {[0, 60, 120].map((r) => (
          <g key={r} transform={`rotate(${r} 32 32)`} stroke="#5b8fd9" strokeWidth={3.2} strokeLinecap="round" fill="none">
            <path d="M32 12 V52" />
            <path d="M26 16 L32 21 L38 16 M26 48 L32 43 L38 48" />
          </g>
        ))}
        <circle cx={32} cy={32} r={4} fill="#ffffff" stroke="#5b8fd9" strokeWidth={2.4} />
      </>
    ),
  },
  'nature:apple': {
    bg: '#fde6e3',
    draw: () => (
      <>
        <path d="M32 22 C32 17 34 13 37 11" stroke="#7a4a30" strokeWidth={2.6} strokeLinecap="round" fill="none" />
        <path d="M34 18 C38 12 46 12 48 15 C44 20 38 21 34 18Z" fill="#5cbf6a" />
        <path d="M32 23 C26 18 14 20 14 33 C14 45 22 53 28 53 C30 53 31 52 32 52 C33 52 34 53 36 53 C42 53 50 45 50 33 C50 20 38 18 32 23Z" fill="#f0565a" />
        <Eyes y={36} dx={6} r={2} />
        <Cheeks y={41} dx={10} r={2.4} />
        <Smile y={41} w={2.4} />
      </>
    ),
  },
};

export const PROFILE_ICON_ART: Record<string, Art> = {
  ...zodiac,
  ...littleOnes,
  ...starSigns,
  ...friends,
  ...nature,
};

/** One illustrated profile icon, scaled to fill its box (size it with w-/h- classes). */
export function ProfileIconArt({ id, className = '', title }: { id: string; className?: string; title?: string }) {
  const art = PROFILE_ICON_ART[id];
  if (!art) return null;
  return (
    <svg viewBox="0 0 64 64" className={className} role="img" aria-label={title} focusable="false">
      {title && <title>{title}</title>}
      <rect width={64} height={64} rx={18} fill={art.bg} />
      {art.draw()}
    </svg>
  );
}
