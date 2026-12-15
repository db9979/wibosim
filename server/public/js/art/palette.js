// Farbpaletten der Illustrationen: 48 aufeinander abgestimmte Sätze (Akzente, Landschaftsschichten, Licht, Tinte).
// Reihenfolge je Satz: a1 a2 a3 (Akzente) · far mid ground (Landschaft) · lt (Licht/Papier) · dk (Tinte).
import { hash } from './rng.js';

const RAW = [
  ['Ostsee', '#e4572e #f3a712 #2e86ab #9cc5e0 #5c8fb8 #7aa65a #fbf6e9 #1f2a44'],
  ['Heide', '#c4507a #e8a87c #6b4e9b #b8a9c9 #8a7aa8 #8f9a5b #f7efe6 #2b2238'],
  ['Sandstein', '#d1603d #f2c14e #3c6e71 #e3c9a8 #b98b6e #a3a15b #fff8ec #2d2a32'],
  ['Tannengrün', '#e07a5f #f2cc8f #3d405b #a8c3b0 #5e8c6a #4e7d4a #f4f1de #1e2a24'],
  ['Mitternacht', '#ff6b6b #ffd166 #06d6a0 #4a5a8c #2f3e6e #3a5a40 #f1faee #0f1530'],
  ['Bernstein', '#ef8354 #ffc857 #4f5d75 #c9b79c #9a8467 #7f8f4e #fffaf0 #2d3142'],
  ['Lagune', '#f25f5c #ffe066 #247ba0 #70c1b3 #3f9ea0 #8ab17d #f7fff7 #14213d'],
  ['Herbstwald', '#bc4b51 #f4a259 #5b8e7d #d6b48b #a26f4c #8c6d3f #fcf3e3 #2b1d16'],
  ['Gletscher', '#ff7f51 #ffbf69 #2ec4b6 #cbe3ef #8fb3c9 #9fbfa8 #ffffff #1b3a4b'],
  ['Weinberg', '#9e2a2b #e09f3e #335c67 #d8c3a5 #8e6c88 #7c8b4e #fff3b0 #2a1a1f'],
  ['Werkhalle', '#f77f00 #fcbf49 #003049 #a7b4c2 #6c7a89 #7d8471 #eae2b7 #1b1b1e'],
  ['Pastell', '#f28482 #f6bd60 #84a59d #cfe1e8 #a7c4bc #b5c99a #fdfcdc #3a3a4a'],
  ['Neonhafen', '#ff4d6d #ffd23f #3a86ff #6c63a8 #46407a #335c67 #fef9ef #120f2a'],
  ['Morgenrot', '#e76f51 #f4a261 #2a9d8f #e9c46a #b5838d #6d9f71 #fdf0d5 #264653'],
  ['Moor', '#b56576 #eaac8b #355070 #8ea8a0 #6d597a #56664a #f4ede4 #1f2933'],
  ['Zitrus', '#fb5607 #ffbe0b #3a86ff #a9def9 #6fb1d9 #8ac926 #fffcf2 #1d3557'],
  ['Schiefer', '#d62828 #f77f00 #457b9d #a8dadc #6c8ea4 #6b8f71 #f1faee #1d3557'],
  ['Kupfer', '#b87333 #e6b17e #4a6670 #c8b6a6 #8d7b68 #7a7a52 #f6efe7 #262626'],
  ['Fjord', '#ef476f #ffd166 #118ab2 #9ad1d4 #4f8fa3 #5f8d4e #fdfffc #073b4c'],
  ['Lavendel', '#e56b6f #eaac8b #6d597a #c9b6e4 #9d8ec4 #8fae7e #fcf7ff #2c2541'],
  ['Steppe', '#c8553d #f28f3b #588b8b #ffd5c2 #d9a382 #b39c4d #fff7ed #2f2a28'],
  ['Kobalt', '#f15bb5 #fee440 #00bbf9 #7fa7e0 #3f6fb5 #3b8a6e #f6f7ff #0b1d51'],
  ['Waldsee', '#d1495b #edae49 #00798c #a3c9a8 #4f9d8a #477a52 #f3f7f0 #12263a'],
  ['Rost', '#9c3d1a #d98a3d #3f5e5a #d7b29d #a2765b #806443 #f9efe2 #2a1e17'],
  ['Polar', '#e63946 #ffb703 #219ebc #dbe9f4 #a3bfd9 #c5d5c5 #ffffff #023047'],
  ['Altstadt', '#c1666b #d4b483 #48a9a6 #e4dfda #a89f91 #8a9a6b #fbf8f3 #33302e'],
  ['Olive', '#e85d04 #faa307 #606c38 #dda15e #bc8a5f #606c38 #fefae0 #283618'],
  ['Abendblau', '#ff8c42 #ffd166 #5a189a #7b6fb0 #4d4887 #46604c #fff4e6 #10002b'],
  ['Minze', '#ff6f59 #f9c74f #43aa8b #b7e4c7 #74c69d #52b788 #f8fff9 #1b4332'],
  ['Granit', '#c44536 #e0a458 #3d5a80 #c0c8d1 #8d99ae #7b8a6f #f0f3f5 #22223b'],
  ['Koralle', '#ff6f61 #ffb385 #2d728f #f9dbbd #d99a8b #9bb58b #fffaf5 #22333b'],
  ['Taiga', '#d8572a #f7c59f #2a6f97 #b0c4b1 #4a7c59 #3f5e3a #f1f1e6 #1a2b22'],
  ['Messing', '#c9a227 #e9d8a6 #005f73 #94d2bd #0a9396 #6a8d73 #fdfbf3 #001219'],
  ['Dämmerung', '#f7567c #fcb07e #5d576b #b8a1c1 #7f6a93 #5f7062 #fffae3 #231b2e'],
  ['Ziegel', '#b23a48 #fcb9b2 #461220 #e6c3b5 #b07b77 #8c8a5c #fff5f2 #2b0f15'],
  ['Hafenblau', '#ff7b54 #ffd56b #1f6f8b #99c1de #4d7ea8 #6b9080 #f6fbff #0d2137'],
  ['Mohnfeld', '#d7263d #f9a03f #3f88c5 #f4d7b3 #c7956d #91a85b #fffaf2 #2a1f2d'],
  ['Eisvogel', '#f06543 #e8c547 #0b8a9b #b9e3e8 #5fb3bf #7aa874 #f9fffe #0f2c33'],
  ['Brombeere', '#c05299 #f4a259 #4b3f72 #c8b8db #8d79b5 #6f8a5b #fbf6ff #1e1530'],
  ['Kreide', '#e26d5a #e8b04b #5e7c8a #e6e2d8 #b8b1a3 #9aa58a #ffffff #2c2c34'],
  ['Wattenmeer', '#e9724c #f5c26b #3c7a89 #c5d8d1 #8fb0a9 #a8b98d #fbfaf5 #1c3238'],
  ['Saphir', '#ff5e5b #ffed66 #2364aa #8fb8ed #3d6fb6 #4f8a6b #f5f9ff #0a1931'],
  ['Honig', '#e07a3f #f7c548 #6a8d92 #f1dcae #c9a66b #a0a65b #fffbf0 #33281a'],
  ['Fichte', '#d1495b #f2a541 #2f6f62 #a9c4b5 #4f7f6a #3e6b48 #f2f5ef #10231c'],
  ['Flieder', '#e76f88 #f8c08a #7d6bb0 #ddd2ee #b0a2d6 #94b48c #fdfbff #2b2440'],
  ['Basalt', '#e4572e #ffc914 #4c6085 #b4bccb #7c879c #6e7c6a #eef0f4 #161b26'],
  ['Kürbis', '#e86a1c #ffb347 #2e5e6e #f0d0a8 #c48a5c #8a8d4a #fff6ea #2a1c12'],
  ['Salbei', '#e07a5f #f2cc8f #81b29a #cfdccf #9fb8a2 #81a06a #f7f5ef #2f3e46'],
];
const KEYS = ['a1', 'a2', 'a3', 'far', 'mid', 'ground', 'lt', 'dk'];
export const PALETTES = RAW.map(([name, s], i) => {
  const c = s.split(' ');
  return Object.freeze({ i, name, ...Object.fromEntries(KEYS.map((k, j) => [k, c[j]])) });
});

/** Palette zu einem Startwert (oder Index) */
export function palette(seed) {
  if (Number.isInteger(seed)) return PALETTES[((seed % PALETTES.length) + PALETTES.length) % PALETTES.length];
  return PALETTES[hash(seed) % PALETTES.length];
}
