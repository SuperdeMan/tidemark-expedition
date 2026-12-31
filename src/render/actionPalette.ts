import type { ArtJob } from './worldLooks';
import { hasCostumeRamp, matchCostume } from './costumeMatch';

// Used by the offline costume compiler. Runtime clients load the finished frames.
// Back of the silver hair in each 192x136 pose. The face, arms, weapon sockets,
// planted boots and waistband remain fixed. Preserve individual wind-swept tips.
const hair: readonly (readonly number[])[] = [
  [59, 29, 77, 11], [75, 33, 64, 4], [73, 35, 66, 1], [82, 29, 54, 0],
  [83, 14, 57, 2], [73, 36, 69, 3], [77, 37, 65, 0], [80, 38, 67, 0],
  [75, 36, 57, 0], [70, 22, 66, 7], [73, 17, 61, 7], [56, 15, 57, 8],
  [67, 17, 65, 8], [64, 17, 62, 6], [65, 18, 55, 4], [59, 79, 121, 10],
];

function sweptHair(d: Uint8ClampedArray, stride: number) {
  const src = new Uint32Array(d.buffer, d.byteOffset, d.length / 4);
  for (const [frame, [root, top, end, lift]] of hair.entries()) {
    const start = Math.floor(frame / 4) * 136 * stride + (frame % 4) * 192;
    for (let y = top; y < end; ++y) {
      const row = start + y * stride;
      // Each destination reads from below or further left. Copy right to left.
      for (let x = root - 1; x >= 0; --x) {
        const py = y + Math.round(lift * Math.min(1, (root - x) / 10) * (y - top) / (end - top - lift));
        const px = root - Math.round((root - x) * 1.82);
        src[row + x] = px < 0 || py >= end ? 0 : src[start + py * stride + px];
      }
    }
  }
}

/** Per-material ramps. Preserve the original pixel shading and leave outline ink alone. */
export function matchActionPalette(job: ArtJob, d: Uint8ClampedArray, stride: number): void {
  if (hasCostumeRamp(job)) return matchCostume(job,d,stride);
  if (job === 'weapon_master') sweptHair(d, stride);
  for (let i = 0; i < d.length; i += 4) {
    if (!d[i + 3]) continue;
    const r = d[i], g = d[i + 1], b = d[i + 2];
    if (r + g + b < 73) continue;
    const l = r * .28 + g * .51 + b * .21;
    const y = Math.floor(i / 4 / stride) % 136;
    const x = i / 4 % 192;
    const prone = i / 4 >= stride * 408 && i / 4 % stride >= 576;
    let red = r, green = g, blue = b;
    switch (job) {
      case 'weapon_master':
        if (b > r * 1.24 && b > g * 1.43 && b < 169) {
          red = .95 * l; green = .7 * l; blue = 1.38 * l + 3;
        } else if (b > g && r > g * .8 && r < b * 1.1 && l > 64) {
          const frame = (i / 4 % stride / 192 | 0) + Math.floor(i / 4 / stride / 136) * 4;
          const thrust = (frame === 3 && x > 121) || (frame === 5 && x > 110 && x < 126) || (frame === 8 && x > 94 && x < 143);
          const boot = prone ? x > 114 : !thrust && y > 88;
          if (boot) {
            red = l * .55; green = l * .45; blue = l * .44;
          } else {
            red = l * 1.03; green = l * .97; blue = l * 1.06 + 4;
          }
        }
        break;
      case 'berserker':
        if ((prone ? x>83 : y>61) && r>g*1.45 && r>b*1.2 && g<98 && r<181 && b>g*.53) {
          // The trousers are wine red, distinct from the burning gauntlets.
          red=r*1.16; green=g*.96+r*.13; blue=b*.91+r*.07;
        } else if (r > 1.8 * g && r > 1.48 * b) {
          red = r * 1.02; green = g * .93 + r * .13; blue = b * .73 + r * .034;
        } else if (r > g * 1.13 && g >= b) {
          green = g * 1.035; blue = b * .84;
        } else if (l > 68 && b >= g) {
          red = l * .97; green = l * .87; blue = l * .87;
        }
        break;
      case 'asura':
        if (r > g && g > b * 1.73 && r > 120) {
          red = r * .96; green = .87 * g + 15; blue = .43 * b + g * .56;
        } else if (l > 131 && b >= g) {
          red = r * 1.05; green = g * 1.03; blue = b * .97;
        }
        break;
      case 'ranger':
        if (b > r * 1.16 && b > g * 1.12) {
          red = r * 1.56; green = g * 1.59; blue = b * 1.38;
        } else if (l > 92 && b > g) {
          red = l * 1.07; green = l * 1.02; blue = l * .98;
        } else if (r >= g && g > b) {
          green = g * 1.14; blue = b * 1.12;
        }
        break;
      case 'striker':
        if (g>r*1.35 && b>r*1.2 && g>46) {
          red=g*1.23;green=g*.9;blue=g*.39;
        } else if (r > g * 1.55 && r > b * 1.68) {
          red = r * 1.09; green = g + r * .055; blue = b * .91;
        } else if (l > 88 && b > g && r > g * .91) {
          red = r * 1.03; green = g * 1.01; blue = b * .93;
        }
        break;
      case 'soul_bender':
        if (g > r * 1.2 && b < g * 1.1) {
          red = g * .64; green = g * .89; blue = g * .87;
        } else if (b > g * 1.13 && r > g) {
          const violet = l > 85 ? .87 : .78;
          red = r * .98; green = g * 1.03; blue = b * violet;
        }
        break;
      case 'grappler':
        if (r > g * 1.43 && r > b * 1.64) {
          green = g + r * .109; blue = b * .73;
        } else if (b >= r && g >= r && l > 65) {
          red = r * 1.05; green = g * .96; blue = b * .92;
        }
        break;
      case 'launcher':
        if (r > g && g > b * 1.64 && r > 145) {
          green = r > g * 1.4 ? g * 1.18 : g * .88; blue = b + g * .1;
        } else if (r > 39 && g > b * 1.27 && g > r * .8) {
          red = l * 1.11; green = l * 1.022; blue = l * .69;
        } else if (l > 68 && b >= g) {
          red = r * 1.09; green = g * 1.1; blue = b * 1.02;
        }
        if(l>43 && l<180){red*=1.11;green*=1.1;blue*=1.06}
        break;
      case 'elementalist':
        if (b > g * 1.18 && b > r) {
          const silver = g > 116 || (l > 74 && r > b * .82);
          red = silver ? l * 1.12 : r * .84;
          green = silver ? l * .99 : g * .81;
          blue = silver ? l * 1.16 : b * .695;
        } else if (r > g && g > b * 1.23) {
          red = r * 1.1; green = g * 1.15;
        }
        break;
      case 'monk':
        if (b > r * 1.5 && b > g * 1.14) {
          red = r * .97; green = g * .8; blue = b * .87;
        } else if (r > g * 1.09 && g > b) {
          red = r * .95; green = g * .85; blue = b * .79;
        } else if (l < 107 && r >= g * .92) {
          red = l * .92; green = l * .79; blue = l * 1.1;
        }
        break;
      case 'brawler':
        if (g > b * 1.55 && g > r && r > 50) {
          red = r * .73; green = g * .64; blue = b * .86;
        } else if (g > r * 1.26 && b > r * 1.26) {
          red = l * .52; green = l * .85; blue = l * 1.24;
        } else if (r > g * 1.42 && b > g * 1.27) {
          red = r * .86; green = g * .88; blue = b * .83;
        } else if(y>67 && b>=g && r>=g*.8 && l>23) {
          red=l*1.15+5;green=l*.91;blue=l*1.01+4;
        }
        break;
    }
    d[i] = red; d[i + 1] = green; d[i + 2] = blue;
  }
}
