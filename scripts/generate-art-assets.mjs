import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { paintAtlasRelief } from './paint-atlas-relief.mjs';

const ROOT = path.resolve('apps/client/public/assets/art');

// Deterministic PRNG for painterly stippling, stonework, stars, pine ridges, and foliage.
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const f = (n) => Number(n.toFixed(1));

const xml = (w, h, body, defs = '') => `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
<defs>
<filter id="grain" x="0%" y="0%" width="100%" height="100%">
  <feTurbulence type="fractalNoise" baseFrequency="0.68" numOctaves="4" seed="17" result="n"/>
  <feColorMatrix in="n" type="matrix" values="0.33 0.33 0.33 0 0  0.33 0.33 0.33 0 0  0.33 0.33 0.33 0 0  0 0 0 0.14 0"/>
</filter>
<filter id="soft" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="12"/></filter>
<filter id="mist" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="24"/></filter>
<filter id="glow" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="5" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
<filter id="shadow" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="8" stdDeviation="7" flood-color="#090604" flood-opacity="0.62"/></filter>
<filter id="deepShadow" x="-25%" y="-25%" width="150%" height="160%"><feDropShadow dx="0" dy="14" stdDeviation="12" flood-color="#060403" flood-opacity="0.72"/></filter>
<linearGradient id="gold" x1="0" y1="0" x2="1" y2="1">
  <stop offset="0%" stop-color="#fff3bd"/>
  <stop offset="26%" stop-color="#ddb050"/>
  <stop offset="56%" stop-color="#9e6d24"/>
  <stop offset="82%" stop-color="#d7a84a"/>
  <stop offset="100%" stop-color="#6b4616"/>
</linearGradient>
<linearGradient id="goldV" x1="0" y1="0" x2="0" y2="1">
  <stop offset="0%" stop-color="#f8e196"/>
  <stop offset="45%" stop-color="#c99638"/>
  <stop offset="100%" stop-color="#6c4715"/>
</linearGradient>
<linearGradient id="goldWarm" x1="0" y1="0" x2="1" y2="0">
  <stop offset="0%" stop-color="#6a4515"/>
  <stop offset="22%" stop-color="#cfa044"/>
  <stop offset="50%" stop-color="#fae49d"/>
  <stop offset="78%" stop-color="#b9862c"/>
  <stop offset="100%" stop-color="#5a3811"/>
</linearGradient>
<linearGradient id="steel" x1="0" y1="0" x2="1" y2="1">
  <stop offset="0%" stop-color="#dde4ea"/>
  <stop offset="32%" stop-color="#98a5b0"/>
  <stop offset="68%" stop-color="#515c67"/>
  <stop offset="100%" stop-color="#283038"/>
</linearGradient>
<linearGradient id="steelDark" x1="0" y1="0" x2="0" y2="1">
  <stop offset="0%" stop-color="#8b97a2"/>
  <stop offset="55%" stop-color="#47525c"/>
  <stop offset="100%" stop-color="#1e252c"/>
</linearGradient>
<linearGradient id="stone" x1="0" y1="0" x2="1" y2="1">
  <stop offset="0%" stop-color="#e5d3b1"/>
  <stop offset="48%" stop-color="#b09671"/>
  <stop offset="100%" stop-color="#5d4a36"/>
</linearGradient>
<linearGradient id="stoneShadow" x1="0" y1="0" x2="0" y2="1">
  <stop offset="0%" stop-color="#9b8364"/>
  <stop offset="100%" stop-color="#45372a"/>
</linearGradient>
<linearGradient id="parchGrad" x1="0" y1="0" x2="1" y2="1">
  <stop offset="0%" stop-color="#efe0be"/>
  <stop offset="55%" stop-color="#d8c092"/>
  <stop offset="100%" stop-color="#b59667"/>
</linearGradient>
${defs}
</defs>${body}</svg>`;

async function render(rel, width, height, body, options = {}) {
  const target = path.join(ROOT, rel);
  await fs.mkdir(path.dirname(target), { recursive: true });
  const svg = xml(width, height, body, options.defs ?? '');
  let image = sharp(Buffer.from(svg), { density: options.density ?? 72 }).resize(width, height, { fit: 'fill' });
  if (options.flatten) image = image.flatten({ background: options.flatten });
  await image.webp({ quality: options.quality ?? 90, alphaQuality: 96, effort: 6 }).toFile(target);
  const stat = await fs.stat(target);
  return { rel, width, height, bytes: stat.size };
}

// ---------- Helper builders ----------

function stoneCourses(x, y, w, h, rows, cols, seed, stroke = '#2c2017', opacity = 0.28) {
  const rng = mulberry32(seed);
  const out = [];
  const rh = h / rows;
  const cw = w / cols;
  for (let r = 0; r < rows; r++) {
    const ry = y + r * rh;
    if (r > 0) {
      out.push(`<line x1="${f(x)}" y1="${f(ry)}" x2="${f(x + w)}" y2="${f(ry)}" stroke="${stroke}" stroke-width="1.2" opacity="${opacity}"/>`);
    }
    const offset = (r % 2) * (cw * 0.5);
    for (let c = 0; c <= cols; c++) {
      const vx = x + c * cw - offset;
      if (vx > x + 2 && vx < x + w - 2) {
        out.push(`<line x1="${f(vx)}" y1="${f(ry)}" x2="${f(vx)}" y2="${f(ry + rh)}" stroke="${stroke}" stroke-width="1" opacity="${f(opacity * 0.85)}"/>`);
      }
      if (rng() > 0.62 && vx >= x && vx + cw <= x + w) {
        const shade = rng() > 0.5 ? '#f5e7c8' : '#261b12';
        out.push(`<rect x="${f(vx + 1)}" y="${f(ry + 1)}" width="${f(cw - 2)}" height="${f(rh - 2)}" fill="${shade}" opacity="${f(0.05 + rng() * 0.08)}"/>`);
      }
    }
  }
  return out.join('');
}

function battlements(x, y, width, count, height = 10, fill = 'url(#stone)', stroke = '#2b1e14') {
  const step = width / count;
  const merlonW = step * 0.56;
  const out = [];
  for (let i = 0; i < count; i++) {
    const mx = x + i * step + (step - merlonW) * 0.5;
    out.push(`<rect x="${f(mx)}" y="${f(y - height)}" width="${f(merlonW)}" height="${f(height + 2)}" fill="${fill}" stroke="${stroke}" stroke-width="1.6"/>`);
  }
  return out.join('');
}

function pineTree(x, y, h, w, dark = '#1b2c25', mid = '#2c4435', light = '#4c6744', trunk = '#3a2618') {
  return `<g transform="translate(${f(x)} ${f(y)})">
    <rect x="${f(-w * 0.08)}" y="${f(-h * 0.22)}" width="${f(w * 0.16)}" height="${f(h * 0.24)}" fill="${trunk}"/>
    <path d="M0 ${f(-h)} L${f(-w * 0.34)} ${f(-h * 0.58)} L${f(-w * 0.16)} ${f(-h * 0.61)} L${f(-w * 0.45)} ${f(-h * 0.33)} L${f(-w * 0.22)} ${f(-h * 0.36)} L${f(-w * 0.54)} ${f(-h * 0.12)} L${f(w * 0.54)} ${f(-h * 0.12)} L${f(w * 0.22)} ${f(-h * 0.36)} L${f(w * 0.45)} ${f(-h * 0.33)} L${f(w * 0.16)} ${f(-h * 0.61)} L${f(w * 0.34)} ${f(-h * 0.58)} Z" fill="${mid}" stroke="#121c18" stroke-width="1.4" stroke-linejoin="round"/>
    <path d="M0 ${f(-h)} L${f(-w * 0.34)} ${f(-h * 0.58)} L${f(-w * 0.16)} ${f(-h * 0.61)} L${f(-w * 0.45)} ${f(-h * 0.33)} L${f(-w * 0.22)} ${f(-h * 0.36)} L${f(-w * 0.54)} ${f(-h * 0.12)} L0 ${f(-h * 0.12)} Z" fill="${dark}" opacity="0.58"/>
    <path d="M0 ${f(-h)} L${f(w * 0.28)} ${f(-h * 0.6)} L${f(w * 0.08)} ${f(-h * 0.63)} L${f(w * 0.36)} ${f(-h * 0.36)} L${f(w * 0.08)} ${f(-h * 0.39)} L${f(w * 0.32)} ${f(-h * 0.18)} L${f(w * 0.04)} ${f(-h * 0.18)} Z" fill="${light}" opacity="0.55"/>
  </g>`;
}

// ---------- 1. ROYAL COURT BACKGROUND (1920x1080) ----------

function buildRoyalCourt() {
  const rng = mulberry32(4109);

  // Subtle stars in cool upper dusk zenith
  const stars = Array.from({ length: 46 }, () => {
    const sx = rng() * 1920;
    const sy = 14 + rng() * 250;
    const r = 0.7 + rng() * 1.6;
    const op = 0.18 + rng() * 0.48;
    return `<circle cx="${f(sx)}" cy="${f(sy)}" r="${f(r)}" fill="#f6e7c4" opacity="${f(op)}"/>`;
  }).join('');

  // Layered cloud ribbons catching dusk amber from upper-right
  const clouds = `
    <g opacity="0.52" filter="url(#mist)">
      <ellipse cx="420" cy="215" rx="340" ry="38" fill="#52495e"/>
      <ellipse cx="960" cy="265" rx="440" ry="44" fill="#826365"/>
      <ellipse cx="1460" cy="240" rx="390" ry="52" fill="#d9a166"/>
      <ellipse cx="1220" cy="340" rx="490" ry="36" fill="#c98d59"/>
    </g>
    <g opacity="0.42">
      <path d="M180 232 Q360 202 560 226 Q690 242 820 228 Q640 264 430 258 Q280 255 180 232Z" fill="#6f5a67"/>
      <path d="M900 282 Q1150 240 1440 268 Q1650 288 1820 264 Q1630 315 1350 308 Q1090 304 900 282Z" fill="#e6b072"/>
      <path d="M1040 268 Q1260 246 1510 262 Q1370 282 1190 278 Z" fill="#f9d89c" opacity="0.65"/>
    </g>`;

  // Far Balkan range (Stara Planina) with lit eastern ridges & cool dusk shadow faces
  const farPeaks = `
    <path d="M0 545 L95 470 L185 496 L295 390 L388 446 L488 352 L575 415 L690 318 L792 396 L910 342 L1018 424 L1132 356 L1248 430 L1378 332 L1495 398 L1612 315 L1738 394 L1846 346 L1920 388 V660 H0 Z" fill="url(#farMtn)"/>
    <!-- lit right-facing mountain planes -->
    <g fill="#a6897c" opacity="0.34">
      <path d="M295 390 L388 446 L345 480 L282 438 Z"/>
      <path d="M488 352 L575 415 L528 456 L474 405 Z"/>
      <path d="M690 318 L792 396 L732 454 L676 385 Z"/>
      <path d="M910 342 L1018 424 L956 462 L900 398 Z"/>
      <path d="M1132 356 L1248 430 L1182 465 L1120 408 Z"/>
      <path d="M1378 332 L1495 398 L1432 450 L1366 385 Z"/>
      <path d="M1612 315 L1738 394 L1672 448 L1598 378 Z"/>
    </g>
    <!-- snow & sun-kissed ridges -->
    <g fill="#f0d9b4" opacity="0.45">
      <path d="M690 318 L730 356 L706 352 L690 370 L674 352 Z"/>
      <path d="M1378 332 L1418 364 L1392 362 L1378 378 L1360 364 Z"/>
      <path d="M1612 315 L1658 352 L1632 350 L1612 368 L1592 348 Z"/>
    </g>`;

  // Mid mountain range & terraced foothills
  const midRange = `
    <path d="M0 618 Q190 505 395 568 Q585 488 790 558 Q1010 475 1235 548 Q1455 470 1690 532 Q1810 510 1920 546 V780 H0 Z" fill="url(#midMtn)"/>
    <path d="M0 658 Q260 595 520 648 Q770 592 1040 650 Q1350 582 1670 644 Q1815 626 1920 652 V920 H0 Z" fill="url(#valleyFar)"/>
    <!-- valley mist band -->
    <rect x="0" y="575" width="1920" height="120" fill="url(#valleyMist)" opacity="0.62"/>`;

  // Distant pine silhouettes along mid-ridge
  const ridgePines = Array.from({ length: 42 }, (_, i) => {
    const px = 175 + i * 38 + (rng() - 0.5) * 18;
    if (px > 1130 && px < 1670) return ''; // leave hill clear for Tsarevets fortress
    const py = 665 + Math.sin(px * 0.0055) * 28 + rng() * 24;
    const h = 24 + rng() * 28;
    return pineTree(px, py, h, h * 0.55, '#192622', '#26392f', '#42593e', '#2a1d14');
  }).join('');

  // Winding Yantra-inspired river with golden dusk reflection
  const river = `
    <path d="M1920 714 C1660 726 1510 778 1280 784 C1050 790 950 722 760 762 C570 802 455 886 140 874 L0 868" fill="none" stroke="#22363f" stroke-width="72" opacity="0.88"/>
    <path d="M1920 714 C1660 726 1510 778 1280 784 C1050 790 950 722 760 762 C570 802 455 886 140 874 L0 868" fill="none" stroke="url(#riverGrad)" stroke-width="58" opacity="0.92"/>
    <path d="M1920 710 C1660 722 1510 774 1280 780 C1050 786 950 718 760 758 C570 798 455 882 140 870" fill="none" stroke="#f2cf8c" stroke-width="5" opacity="0.46"/>
    <path d="M1480 756 Q1350 782 1210 782 M945 748 Q845 745 765 762 M615 802 Q515 844 410 862" fill="none" stroke="#ffe5a9" stroke-width="3" stroke-linecap="round" opacity="0.58"/>
    <!-- arched stone bridge over river -->
    <g transform="translate(882 722)" opacity="0.9">
      <path d="M0 32 Q24 8 52 32 Q80 8 106 32 L114 32 V16 Q56 2 0 16 Z" fill="#8f785c" stroke="#2f2218" stroke-width="2.5"/>
      <line x1="0" y1="15" x2="114" y2="15" stroke="#d8be92" stroke-width="2.2"/>
    </g>`;

  // Tsarevets-inspired fortified medieval hillside city on the right plateau
  const citadel = `
    <g transform="translate(1155 462)" filter="url(#shadow)">
      <!-- rocky crag foundation -->
      <path d="M-25 220 L18 158 L95 142 L210 128 L340 132 L455 148 L545 178 L580 232 Z" fill="url(#cragGrad)" stroke="#241a13" stroke-width="3"/>
      <path d="M18 158 L82 195 L145 155 L220 202 L310 154 L410 200 L495 168" fill="none" stroke="#3c2f23" stroke-width="2.5" opacity="0.65"/>

      <!-- lower curtain wall + buttresses -->
      <path d="M14 166 V108 L92 92 L188 96 L282 78 L392 92 L494 114 V178 Z" fill="url(#stone)" stroke="#291d14" stroke-width="3.2"/>
      ${stoneCourses(20, 108, 466, 60, 5, 16, 811, '#2a1d14', 0.25)}
      ${battlements(22, 106, 70, 5, 8)}
      ${battlements(112, 95, 76, 6, 8)}
      ${battlements(296, 84, 92, 7, 8)}
      ${battlements(406, 102, 82, 6, 8)}

      <!-- outer watchtower left -->
      <rect x="38" y="42" width="54" height="118" fill="url(#stone)" stroke="#291d14" stroke-width="3"/>
      <rect x="38" y="42" width="22" height="118" fill="#1e150f" opacity="0.28"/>
      <path d="M30 44 L65 4 L100 44 Z" fill="url(#roofRed)" stroke="#2a1412" stroke-width="3"/>
      <rect x="59" y="64" width="12" height="24" rx="5" fill="#f7cf74"/>

      <!-- central Patriarchal church & keep (Baldwin / Patriarchate silhouette) -->
      <rect x="194" y="18" width="98" height="142" fill="url(#stone)" stroke="#291d14" stroke-width="3.2"/>
      <rect x="194" y="18" width="38" height="142" fill="#1e150f" opacity="0.28"/>
      ${stoneCourses(196, 22, 94, 128, 7, 5, 812, '#2a1d14', 0.22)}
      <!-- Byzantine drum & dome -->
      <rect x="220" y="-22" width="46" height="42" fill="url(#stone)" stroke="#291d14" stroke-width="2.8"/>
      <path d="M214 -20 Q243 -58 272 -20 Z" fill="url(#roofRed)" stroke="#2a1412" stroke-width="2.8"/>
      <path d="M243 -56 V-74 M236 -66 H250" stroke="#f0ca72" stroke-width="2.8" stroke-linecap="round"/>
      <!-- arched golden-lit windows -->
      <g fill="#f9d884" stroke="#2c1d13" stroke-width="2">
        <path d="M218 76 V54 Q226 44 234 54 V76 Z"/>
        <path d="M252 76 V54 Q260 44 268 54 V76 Z"/>
        <path d="M235 124 V98 Q243 88 251 98 V124 Z"/>
      </g>

      <!-- bell tower & right keep -->
      <rect x="316" y="4" width="46" height="144" fill="url(#stone)" stroke="#291d14" stroke-width="3"/>
      <path d="M310 6 L339 -34 L368 6 Z" fill="url(#roofRed)" stroke="#2a1412" stroke-width="3"/>
      <rect x="333" y="28" width="12" height="26" rx="5" fill="#f7cf74"/>

      <rect x="412" y="54" width="56" height="114" fill="url(#stone)" stroke="#291d14" stroke-width="3"/>
      <rect x="412" y="54" width="22" height="114" fill="#1e150f" opacity="0.28"/>
      <path d="M404 56 L440 16 L476 56 Z" fill="url(#roofRed)" stroke="#2a1412" stroke-width="3"/>
      <rect x="434" y="76" width="12" height="22" rx="5" fill="#f7cf74"/>

      <!-- clustered medieval town roofs along slope -->
      <g stroke="#291b13" stroke-width="2">
        <rect x="112" y="128" width="38" height="32" fill="#cdb48d"/>
        <path d="M107 129 L131 110 L155 129 Z" fill="#7c3329"/>
        <rect x="152" y="136" width="34" height="28" fill="#bfa37b"/>
        <path d="M148 137 L169 120 L190 137 Z" fill="#8e3c2e"/>
        <rect x="358" y="126" width="42" height="34" fill="#cbb28c"/>
        <path d="M353 127 L379 107 L405 127 Z" fill="#7b3228"/>
        <rect x="125" y="138" width="8" height="11" fill="#f6d27a"/>
        <rect x="373" y="138" width="9" height="11" fill="#f6d27a"/>
      </g>
    </g>`;

  // Foreground wooded slopes framing the terrace
  const foregroundValley = `
    <path d="M0 778 Q310 688 620 774 Q940 858 1320 792 Q1650 734 1920 788 V1080 H0 Z" fill="url(#nearHills)"/>
    <!-- terraced stone balustrade & courtyard parapet -->
    <g filter="url(#deepShadow)">
      <path d="M0 894 Q960 856 1920 894 V1080 H0 Z" fill="url(#balconyFloor)"/>
      <!-- top stone coping rail -->
      <path d="M0 886 Q960 848 1920 886 L1920 912 Q960 874 0 912 Z" fill="url(#parapetStone)" stroke="#1b120c" stroke-width="3"/>
      <path d="M0 888 Q960 850 1920 888" fill="none" stroke="url(#goldWarm)" stroke-width="4" opacity="0.82"/>
      <!-- carved balusters -->
      ${Array.from({ length: 24 }, (_, i) => {
        const bx = 235 + i * 62;
        const archY = 892 - Math.sin(((bx - 160) / 1600) * Math.PI) * 28;
        return `<g opacity="0.88">
          <rect x="${f(bx)}" y="${f(archY)}" width="22" height="74" rx="4" fill="url(#baluster)" stroke="#140d09" stroke-width="2"/>
          <rect x="${f(bx + 3)}" y="${f(archY + 8)}" width="5" height="58" fill="#d9b77a" opacity="0.18"/>
        </g>`;
      }).join('')}
      <!-- lower stone plinth -->
      <path d="M0 976 Q960 946 1920 976 V1080 H0 Z" fill="#17100b" stroke="#6d5127" stroke-width="2.5"/>
    </g>`;

  // Grand carved architectural loggia columns + pointed royal arch framing the top and edges
  const loggiaFrame = `
    <g filter="url(#deepShadow)">
      <!-- upper vaulted soffit arch -->
      <path d="M0 0 H1920 V118 Q1740 52 1520 42 Q960 12 400 42 Q180 52 0 118 Z" fill="url(#columnStone)" stroke="#160f0b" stroke-width="3"/>
      <path d="M168 92 Q960 22 1752 92" fill="none" stroke="url(#goldWarm)" stroke-width="4.5" opacity="0.72"/>
      <path d="M168 104 Q960 34 1752 104" fill="none" stroke="#18100a" stroke-width="3"/>

      <!-- Left & right fluted stone columns -->
      <g>
        <!-- left column shaft -->
        <rect x="0" y="0" width="182" height="1080" fill="url(#columnStone)"/>
        <rect x="148" y="0" width="34" height="1080" fill="#0d0806" opacity="0.45"/>
        <rect x="16" y="0" width="26" height="1080" fill="#c7a26d" opacity="0.1"/>
        ${stoneCourses(0, 120, 178, 860, 14, 3, 901, '#120b07', 0.34)}
        <!-- left gold inlay moldings -->
        <line x1="176" y1="0" x2="176" y2="1080" stroke="url(#goldV)" stroke-width="4"/>
        <line x1="164" y1="0" x2="164" y2="1080" stroke="#7d5a24" stroke-width="1.5" opacity="0.7"/>
        <!-- left carved capital -->
        <path d="M0 98 H194 L182 142 H0 Z" fill="url(#parapetStone)" stroke="#1a110b" stroke-width="3"/>
        <path d="M0 142 H182" stroke="url(#goldWarm)" stroke-width="3.5"/>

        <!-- right column shaft -->
        <rect x="1738" y="0" width="182" height="1080" fill="url(#columnStoneR)"/>
        <rect x="1738" y="0" width="34" height="1080" fill="#0d0806" opacity="0.45"/>
        <rect x="1878" y="0" width="26" height="1080" fill="#c7a26d" opacity="0.1"/>
        ${stoneCourses(1742, 120, 178, 860, 14, 3, 902, '#120b07', 0.34)}
        <!-- right gold inlay moldings -->
        <line x1="1744" y1="0" x2="1744" y2="1080" stroke="url(#goldV)" stroke-width="4"/>
        <line x1="1756" y1="0" x2="1756" y2="1080" stroke="#7d5a24" stroke-width="1.5" opacity="0.7"/>
        <!-- right carved capital -->
        <path d="M1726 98 H1920 V142 H1738 Z" fill="url(#parapetStone)" stroke="#1a110b" stroke-width="3"/>
        <path d="M1738 142 H1920" stroke="url(#goldWarm)" stroke-width="3.5"/>
      </g>

      <!-- Hanging heraldic silk tapestries with folds & gold lion/star embroidery -->
      <!-- Left crimson royal tapestry -->
      <g transform="translate(26 154)" filter="url(#shadow)">
        <rect x="-8" y="-12" width="136" height="14" rx="5" fill="url(#goldWarm)" stroke="#291a0a" stroke-width="2"/>
        <path d="M0 0 H120 V356 L60 306 L0 356 Z" fill="url(#bannerRed)" stroke="#c79538" stroke-width="4.5"/>
        <path d="M12 12 H108 V332 L60 290 L12 332 Z" fill="none" stroke="#e4bc67" stroke-width="1.8" opacity="0.78"/>
        <!-- fabric folds -->
        <path d="M28 0 V328 M60 0 V306 M92 0 V328" stroke="#2d0a0c" stroke-width="6" opacity="0.22"/>
        <path d="M36 0 V324 M84 0 V324" stroke="#f7cf86" stroke-width="2.5" opacity="0.12"/>
        <!-- embroidered royal crown + sun medallion -->
        <circle cx="60" cy="148" r="34" fill="#59151a" stroke="#e2b95f" stroke-width="3"/>
        <path d="M38 158 L44 128 L54 144 L60 122 L66 144 L76 128 L82 158 Z" fill="url(#gold)"/>
        <path d="M40 165 H80" stroke="#f5d98c" stroke-width="3.5" stroke-linecap="round"/>
      </g>

      <!-- Right royal sapphire tapestry -->
      <g transform="translate(1774 154)" filter="url(#shadow)">
        <rect x="-8" y="-12" width="136" height="14" rx="5" fill="url(#goldWarm)" stroke="#291a0a" stroke-width="2"/>
        <path d="M0 0 H120 V356 L60 306 L0 356 Z" fill="url(#bannerBlue)" stroke="#c79538" stroke-width="4.5"/>
        <path d="M12 12 H108 V332 L60 290 L12 332 Z" fill="none" stroke="#e4bc67" stroke-width="1.8" opacity="0.78"/>
        <path d="M28 0 V328 M60 0 V306 M92 0 V328" stroke="#0b172c" stroke-width="6" opacity="0.26"/>
        <path d="M36 0 V324 M84 0 V324" stroke="#b9d6f8" stroke-width="2.5" opacity="0.12"/>
        <!-- embroidered Preslav eight-point star -->
        <circle cx="60" cy="148" r="34" fill="#13294b" stroke="#e2b95f" stroke-width="3"/>
        <path d="M60 118 L66 140 L88 148 L66 156 L60 178 L54 156 L32 148 L54 140 Z" fill="url(#gold)"/>
        <circle cx="60" cy="148" r="7" fill="#13294b" stroke="#f5d98c" stroke-width="2"/>
      </g>

      <!-- Warm wrought-iron wall sconces glowing on columns -->
      <g transform="translate(182 548)">
        <path d="M0 0 H28 L22 36 H6 Z" fill="#231914" stroke="#876332" stroke-width="2"/>
        <ellipse cx="14" cy="-6" rx="12" ry="18" fill="#ffdf8a" filter="url(#glow)" opacity="0.92"/>
        <ellipse cx="14" cy="-2" rx="6" ry="10" fill="#fff7d4"/>
        <circle cx="14" cy="-4" r="78" fill="url(#torchGlow)" opacity="0.52"/>
      </g>
      <g transform="translate(1710 548)">
        <path d="M0 0 H28 L22 36 H6 Z" fill="#231914" stroke="#876332" stroke-width="2"/>
        <ellipse cx="14" cy="-6" rx="12" ry="18" fill="#ffdf8a" filter="url(#glow)" opacity="0.92"/>
        <ellipse cx="14" cy="-2" rx="6" ry="10" fill="#fff7d4"/>
        <circle cx="14" cy="-4" r="78" fill="url(#torchGlow)" opacity="0.52"/>
      </g>
    </g>`;

  // Subtle floating dust motes catching dusk rays
  const motes = Array.from({ length: 28 }, () => {
    const mx = 220 + rng() * 1480;
    const my = 140 + rng() * 680;
    const r = 1.2 + rng() * 2.4;
    return `<circle cx="${f(mx)}" cy="${f(my)}" r="${f(r)}" fill="#fce4a6" opacity="${f(0.2 + rng() * 0.45)}"/>`;
  }).join('');

  return {
    defs: `
      <linearGradient id="sky" x1="0" y1="0" x2="0.15" y2="1">
        <stop offset="0%" stop-color="#111b2f"/>
        <stop offset="32%" stop-color="#282f46"/>
        <stop offset="56%" stop-color="#694d52"/>
        <stop offset="78%" stop-color="#bf8252"/>
        <stop offset="100%" stop-color="#e8be7d"/>
      </linearGradient>
      <radialGradient id="sun" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="#fff8d6" stop-opacity="0.95"/>
        <stop offset="28%" stop-color="#f5c97a" stop-opacity="0.65"/>
        <stop offset="68%" stop-color="#d88f4c" stop-opacity="0.18"/>
        <stop offset="100%" stop-color="#c47b42" stop-opacity="0"/>
      </radialGradient>
      <radialGradient id="torchGlow" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="#ffcf6b" stop-opacity="0.8"/>
        <stop offset="100%" stop-color="#ff9933" stop-opacity="0"/>
      </radialGradient>
      <linearGradient id="farMtn" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#4e596a"/>
        <stop offset="58%" stop-color="#333c4b"/>
        <stop offset="100%" stop-color="#222a36"/>
      </linearGradient>
      <linearGradient id="midMtn" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#3c4b44"/>
        <stop offset="100%" stop-color="#1d2825"/>
      </linearGradient>
      <linearGradient id="valleyFar" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#475c3e"/>
        <stop offset="55%" stop-color="#2a3c2c"/>
        <stop offset="100%" stop-color="#16231c"/>
      </linearGradient>
      <linearGradient id="nearHills" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#2f432c"/>
        <stop offset="100%" stop-color="#131e17"/>
      </linearGradient>
      <linearGradient id="valleyMist" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#e8c38d" stop-opacity="0"/>
        <stop offset="52%" stop-color="#e8c38d" stop-opacity="0.34"/>
        <stop offset="100%" stop-color="#e8c38d" stop-opacity="0"/>
      </linearGradient>
      <linearGradient id="riverGrad" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stop-color="#315261"/>
        <stop offset="48%" stop-color="#5a858d"/>
        <stop offset="80%" stop-color="#b49d74"/>
        <stop offset="100%" stop-color="#d8b67b"/>
      </linearGradient>
      <linearGradient id="cragGrad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#7c6852"/>
        <stop offset="50%" stop-color="#4e4033"/>
        <stop offset="100%" stop-color="#29221b"/>
      </linearGradient>
      <linearGradient id="roofRed" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#a24334"/>
        <stop offset="55%" stop-color="#772923"/>
        <stop offset="100%" stop-color="#441614"/>
      </linearGradient>
      <linearGradient id="columnStone" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stop-color="#2c2017"/>
        <stop offset="45%" stop-color="#423022"/>
        <stop offset="82%" stop-color="#281c14"/>
        <stop offset="100%" stop-color="#140d09"/>
      </linearGradient>
      <linearGradient id="columnStoneR" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stop-color="#140d09"/>
        <stop offset="18%" stop-color="#281c14"/>
        <stop offset="55%" stop-color="#423022"/>
        <stop offset="100%" stop-color="#2c2017"/>
      </linearGradient>
      <linearGradient id="parapetStone" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#5d4632"/>
        <stop offset="45%" stop-color="#3d2c1e"/>
        <stop offset="100%" stop-color="#1e140d"/>
      </linearGradient>
      <linearGradient id="balconyFloor" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#2c1f15"/>
        <stop offset="100%" stop-color="#0e0906"/>
      </linearGradient>
      <linearGradient id="baluster" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stop-color="#1e150f"/>
        <stop offset="38%" stop-color="#4b3726"/>
        <stop offset="100%" stop-color="#170f0a"/>
      </linearGradient>
      <linearGradient id="bannerRed" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stop-color="#5c171d"/>
        <stop offset="45%" stop-color="#8b282e"/>
        <stop offset="100%" stop-color="#4e1318"/>
      </linearGradient>
      <linearGradient id="bannerBlue" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stop-color="#163259"/>
        <stop offset="45%" stop-color="#27538c"/>
        <stop offset="100%" stop-color="#122747"/>
      </linearGradient>
    `,
    body: `
      <rect width="1920" height="1080" fill="url(#sky)"/>
      ${stars}
      <circle cx="1475" cy="245" r="390" fill="url(#sun)"/>
      <circle cx="1475" cy="245" r="54" fill="#fff6d1" opacity="0.92"/>
      ${clouds}
      ${farPeaks}
      ${midRange}
      ${ridgePines}
      ${river}
      ${citadel}
      ${foregroundValley}
      ${loggiaFrame}
      ${motes}
      <!-- atmospheric golden-dusk vignette -->
      <rect width="1920" height="1080" fill="none" stroke="#080504" stroke-width="90" opacity="0.34"/>
      <rect width="1920" height="1080" filter="url(#grain)" opacity="0.24"/>
    `,
  };
}

// ---------- 2. AUTH CASTLE NIGHT SCENE (1600x1000) ----------

function buildAuthCastle() {
  const rng = mulberry32(2029);
  const stars = Array.from({ length: 72 }, () => {
    const x = rng() * 1600;
    const y = 14 + rng() * 440;
    const r = 0.7 + rng() * 1.7;
    return `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="#f6ebc9" opacity="${f(0.2 + rng() * 0.6)}"/>`;
  }).join('');

  const trees = Array.from({ length: 24 }, (_, i) => {
    const x = 18 + i * 68 + (rng() - 0.5) * 28;
    const y = 845 + Math.sin(x * 0.004) * 38 + rng() * 24;
    const h = 72 + rng() * 54;
    return pineTree(x, y, h, h * 0.52, '#0c1518', '#142224', '#233634', '#160f0c');
  }).join('');

  return {
    defs: `
      <linearGradient id="nightSky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#0b1322"/>
        <stop offset="46%" stop-color="#1d273c"/>
        <stop offset="76%" stop-color="#4e3d48"/>
        <stop offset="100%" stop-color="#8b6248"/>
      </linearGradient>
      <radialGradient id="moonHalo" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="#faecc4" stop-opacity="0.72"/>
        <stop offset="38%" stop-color="#d7b377" stop-opacity="0.22"/>
        <stop offset="100%" stop-color="#d7b377" stop-opacity="0"/>
      </radialGradient>
      <linearGradient id="nightStone" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#9e9283"/>
        <stop offset="45%" stop-color="#60564d"/>
        <stop offset="100%" stop-color="#2c2623"/>
      </linearGradient>
      <linearGradient id="nightRoof" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#7c3230"/>
        <stop offset="100%" stop-color="#351417"/>
      </linearGradient>
    `,
    body: `
      <rect width="1600" height="1000" fill="url(#nightSky)"/>
      ${stars}
      <circle cx="1220" cy="200" r="290" fill="url(#moonHalo)"/>
      <circle cx="1220" cy="200" r="76" fill="#f7e7ba"/>
      <circle cx="1196" cy="184" r="14" fill="#d9c392" opacity="0.45"/>
      <circle cx="1244" cy="220" r="22" fill="#d9c392" opacity="0.34"/>
      <!-- mountain backdrop -->
      <path d="M0 640 L185 455 L340 572 L530 398 L720 548 L920 412 L1145 556 L1360 438 L1600 578 V1000 H0 Z" fill="#17222d"/>
      <path d="M530 398 L615 478 L565 510 L515 446 Z M920 412 L1018 494 L968 518 L904 456 Z M1360 438 L1452 512 L1404 532 L1346 476 Z" fill="#6d6f7a" opacity="0.22"/>
      <!-- rocky outcrop -->
      <path d="M120 820 L250 670 L450 632 L760 620 L1020 658 L1185 815 Z" fill="#231f1e"/>
      <!-- Citadel fortress -->
      <g transform="translate(240 278)" filter="url(#deepShadow)">
        <!-- curtain walls -->
        <rect x="40" y="218" width="760" height="250" fill="url(#nightStone)" stroke="#181311" stroke-width="5"/>
        ${stoneCourses(44, 224, 752, 238, 10, 18, 211, '#140f0c', 0.34)}
        ${battlements(44, 218, 752, 18, 16, 'url(#nightStone)', '#181311')}

        <!-- Left round tower -->
        <rect x="82" y="102" width="124" height="366" fill="url(#nightStone)" stroke="#181311" stroke-width="5"/>
        <rect x="82" y="102" width="46" height="366" fill="#0d0b0e" opacity="0.34"/>
        <path d="M68 106 L144 12 L220 106 Z" fill="url(#nightRoof)" stroke="#1b0e0f" stroke-width="5"/>
        <path d="M144 12 L220 106 L176 106 Z" fill="#d9a87a" opacity="0.16"/>

        <!-- Central keep + belfry -->
        <rect x="336" y="34" width="176" height="434" fill="url(#nightStone)" stroke="#181311" stroke-width="5"/>
        <rect x="336" y="34" width="64" height="434" fill="#0d0b0e" opacity="0.32"/>
        ${stoneCourses(340, 42, 168, 418, 14, 6, 212, '#140f0c', 0.28)}
        <path d="M316 38 L424 -76 L532 38 Z" fill="url(#nightRoof)" stroke="#1b0e0f" stroke-width="5"/>
        <path d="M424 -76 L532 38 L472 38 Z" fill="#e6be8a" opacity="0.18"/>
        <line x1="424" y1="-76" x2="424" y2="-112" stroke="#d5a64e" stroke-width="4"/>
        <path d="M424 -108 Q458 -100 478 -112 V-84 Q454 -76 424 -86 Z" fill="#8f2428" stroke="#d5a64e" stroke-width="2"/>

        <!-- Right tower -->
        <rect x="642" y="114" width="124" height="354" fill="url(#nightStone)" stroke="#181311" stroke-width="5"/>
        <rect x="642" y="114" width="46" height="354" fill="#0d0b0e" opacity="0.34"/>
        <path d="M628 118 L704 28 L780 118 Z" fill="url(#nightRoof)" stroke="#1b0e0f" stroke-width="5"/>

        <!-- Arched portcullis gatehouse -->
        <path d="M368 468 V344 Q424 276 480 344 V468 Z" fill="#17100c" stroke="#2d2219" stroke-width="6"/>
        <path d="M382 468 V352 Q424 300 466 352 V468" fill="none" stroke="#453629" stroke-width="3"/>
        <g stroke="#291f18" stroke-width="3">
          <line x1="398" y1="330" x2="398" y2="468"/><line x1="424" y1="316" x2="424" y2="468"/><line x1="450" y1="330" x2="450" y2="468"/>
          <line x1="378" y1="372" x2="470" y2="372"/><line x1="374" y1="416" x2="474" y2="416"/>
        </g>

        <!-- Glowing warm arched windows -->
        <g fill="#f9d273" filter="url(#glow)">
          <path d="M132 198 V164 Q144 148 156 164 V198 Z"/>
          <path d="M386 154 V116 Q400 98 414 116 V154 Z"/>
          <path d="M436 154 V116 Q450 98 464 116 V154 Z"/>
          <path d="M410 248 V208 Q424 190 438 208 V248 Z"/>
          <path d="M692 204 V170 Q704 154 716 170 V204 Z"/>
        </g>
      </g>
      <!-- Foreground hill & dark pines -->
      <path d="M0 785 Q420 688 840 792 T1600 742 V1000 H0 Z" fill="#121d1c"/>
      ${trees}
      <rect width="1600" height="1000" filter="url(#grain)" opacity="0.22"/>
    `,
  };
}

// ---------- 3. HERO PORTRAITS (512x640, 6 characters + optional outfit variants) ----------

const CHARACTER_CONFIGS = [
  {
    id: 'tsar_kaloyan',
    archetype: 'king',
    bgTop: '#4e2724',
    bgBot: '#160d0c',
    cloak: '#7b2026',
    cloakDark: '#471015',
    cloakLight: '#a6383b',
    trim: '#d9ac4d',
    skinHi: '#f0c8a0',
    skinMid: '#c8926a',
    skinLo: '#7e4f38',
    hair: '#322017',
    hairHi: '#5a3b29',
    eye: '#3b2416',
    beard: 'full',
    headwear: 'crown',
    motif: 'sun',
  },
  {
    id: 'tsaritsa_teodora',
    archetype: 'queen',
    bgTop: '#3d254a',
    bgBot: '#140c19',
    cloak: '#572866',
    cloakDark: '#2f133b',
    cloakLight: '#7b418c',
    trim: '#e4be68',
    skinHi: '#f5d4b4',
    skinMid: '#d5a380',
    skinLo: '#8e5d48',
    hair: '#2b1b15',
    hairHi: '#533528',
    eye: '#2f2018',
    beard: 'none',
    headwear: 'diadem',
    motif: 'arch',
  },
  {
    id: 'voevoda_momchil',
    archetype: 'commander',
    bgTop: '#243c32',
    bgBot: '#0f1814',
    cloak: '#27533b',
    cloakDark: '#153021',
    cloakLight: '#3f7657',
    trim: '#d19e43',
    skinHi: '#e7bc92',
    skinMid: '#bc855d',
    skinLo: '#734832',
    hair: '#2b1d14',
    hairHi: '#4e3524',
    eye: '#2a2219',
    beard: 'mustache',
    headwear: 'helm',
    motif: 'peaks',
  },
  {
    id: 'ritsar_boril',
    archetype: 'knight',
    bgTop: '#1e334d',
    bgBot: '#0d1521',
    cloak: '#23456e',
    cloakDark: '#132742',
    cloakLight: '#396599',
    trim: '#d5dce4',
    skinHi: '#e8c19b',
    skinMid: '#be8a64',
    skinLo: '#764c37',
    hair: '#2a201a',
    hairHi: '#49382d',
    eye: '#26323d',
    beard: 'none',
    headwear: 'visor',
    motif: 'cross',
  },
  {
    id: 'knyaginya_desislava',
    archetype: 'noblewoman',
    bgTop: '#1f4448',
    bgBot: '#0e1d20',
    cloak: '#1f5e63',
    cloakDark: '#11363a',
    cloakLight: '#338187',
    trim: '#e4bd67',
    skinHi: '#f4d3b3',
    skinMid: '#d29f7c',
    skinLo: '#8a5b46',
    hair: '#3b2418',
    hairHi: '#6b442d',
    eye: '#2d3b38',
    beard: 'none',
    headwear: 'veil',
    motif: 'floral',
  },
  {
    id: 'bolyarin_dobrotitsa',
    archetype: 'boyar',
    bgTop: '#4c321d',
    bgBot: '#18100a',
    cloak: '#76441a',
    cloakDark: '#44240d',
    cloakLight: '#9e622d',
    trim: '#e3b963',
    skinHi: '#ecc299',
    skinMid: '#c28c63',
    skinLo: '#7b4d35',
    hair: '#463830',
    hairHi: '#7b6a5f',
    eye: '#2e2219',
    beard: 'boyar',
    headwear: 'cap',
    motif: 'waves',
  },
];

const OUTFIT_OVERRIDES = [
  { id: 'royal_crimson', cloak: '#7f2125', cloakDark: '#491014', cloakLight: '#a9393c', trim: '#ddb152' },
  { id: 'midnight_velvet', cloak: '#1c2d45', cloakDark: '#0f1929', cloakLight: '#314b70', trim: '#e0c078' },
  { id: 'emerald_brocade', cloak: '#1e5b3a', cloakDark: '#103521', cloakLight: '#327f54', trim: '#e6c873' },
];

function buildPortrait(cfg, outfitOverride = null) {
  const cloak = outfitOverride?.cloak ?? cfg.cloak;
  const cloakDark = outfitOverride?.cloakDark ?? cfg.cloakDark;
  const cloakLight = outfitOverride?.cloakLight ?? cfg.cloakLight;
  const trim = outfitOverride?.trim ?? cfg.trim;
  const isFemale = cfg.archetype === 'queen' || cfg.archetype === 'noblewoman';
  const isVisor = cfg.headwear === 'visor';

  // Background illuminated-manuscript arch halo & subtle heraldic motif
  const haloMotif = cfg.motif === 'sun'
    ? Array.from({ length: 16 }, (_, i) => {
        const a = (i * Math.PI) / 8;
        return `<line x1="${f(256 + Math.cos(a) * 98)}" y1="${f(248 + Math.sin(a) * 98)}" x2="${f(256 + Math.cos(a) * 165)}" y2="${f(248 + Math.sin(a) * 165)}" stroke="#e4bc66" stroke-width="2" opacity="0.22"/>`;
      }).join('')
    : cfg.motif === 'arch'
      ? `<circle cx="256" cy="248" r="144" fill="none" stroke="#e4bc66" stroke-width="2.2" stroke-dasharray="6 7" opacity="0.26"/><circle cx="256" cy="248" r="126" fill="none" stroke="#e4bc66" stroke-width="1.4" opacity="0.2"/>`
      : cfg.motif === 'peaks'
        ? `<path d="M58 395 L138 295 L202 356 L262 276 L332 350 L398 298 L454 395" fill="none" stroke="#d5ab5a" stroke-width="2.2" opacity="0.2"/>`
        : cfg.motif === 'cross'
          ? `<path d="M256 105 V390 M115 248 H397" stroke="#c8d4e0" stroke-width="2.4" opacity="0.16"/><circle cx="256" cy="248" r="134" fill="none" stroke="#c8d4e0" stroke-width="2" opacity="0.2"/>`
          : cfg.motif === 'floral'
            ? `<circle cx="256" cy="248" r="138" fill="none" stroke="#e4bd67" stroke-width="2" opacity="0.25"/><path d="M150 248 Q256 142 362 248 Q256 354 150 248 Z" fill="none" stroke="#e4bd67" stroke-width="1.6" opacity="0.2"/>`
            : `<path d="M60 330 Q120 306 180 330 T300 330 T452 330 M60 364 Q120 340 180 364 T300 364 T452 364" fill="none" stroke="#e3b963" stroke-width="2.2" opacity="0.2"/>`;

  // Hair behind neck/shoulders
  const backHair = isFemale
    ? `<path d="M160 220 Q146 312 164 416 Q210 434 256 434 Q302 434 348 416 Q366 312 352 220 Q332 142 256 140 Q180 142 160 220 Z" fill="url(#pHair)" stroke="#1b110c" stroke-width="4"/>
       <path d="M174 236 Q168 318 184 396 M338 236 Q344 318 328 396" fill="none" stroke="${cfg.hairHi}" stroke-width="5" opacity="0.4"/>`
    : !isVisor
      ? `<path d="M168 234 Q162 298 182 346 H330 Q350 298 344 234 Q332 146 256 144 Q180 146 168 234 Z" fill="url(#pHair)" stroke="#1a110c" stroke-width="4"/>`
      : '';

  // Torso, mantle, surcoat, embroidery, armor pauldrons
  const shoulders = isFemale
    ? `
      <!-- Royal brocade gown & mantle -->
      <path d="M56 618 C64 474 114 404 198 386 L256 404 L314 386 C398 404 448 474 456 618 Z" fill="url(#pCloak)" stroke="#1d120c" stroke-width="6"/>
      <!-- Brocade folds -->
      <path d="M118 424 Q138 518 124 618 M394 424 Q374 518 388 618 M188 410 Q206 514 196 618 M324 410 Q306 514 316 618" stroke="${cloakDark}" stroke-width="9" opacity="0.46" fill="none"/>
      <!-- Gold-embroidered loros / stole -->
      <path d="M196 388 L226 618 H286 L316 388 Q256 426 196 388 Z" fill="#231614" stroke="${trim}" stroke-width="4.5"/>
      <path d="M226 422 L256 446 L286 422 L276 618 H236 Z" fill="url(#pCloakLight)" opacity="0.58"/>
      <!-- Embroidered collar & pearl/gold necklace -->
      <path d="M174 398 Q256 456 338 398 L322 444 Q256 492 190 444 Z" fill="url(#gold)" stroke="#3e280d" stroke-width="3.5"/>
      <path d="M196 416 Q256 462 316 416" fill="none" stroke="#fff3c6" stroke-width="3" stroke-dasharray="5 9" stroke-linecap="round"/>
      <!-- Brooch -->
      <ellipse cx="256" cy="458" rx="18" ry="22" fill="#8b2026" stroke="url(#gold)" stroke-width="5"/>
      <ellipse cx="252" cy="452" rx="5" ry="7" fill="#f8a7a7" opacity="0.6"/>`
    : `
      <!-- Broad shoulders, royal cloak & tunic -->
      <path d="M48 618 C54 468 106 398 192 382 L256 402 L320 382 C406 398 458 468 464 618 Z" fill="url(#pCloak)" stroke="#1b110b" stroke-width="6"/>
      <!-- Cloak drape shadows -->
      <path d="M108 422 Q132 518 118 618 M404 422 Q380 518 394 618" stroke="${cloakDark}" stroke-width="11" opacity="0.5" fill="none"/>
      <!-- Inner embroidered kaftan / gambeson -->
      <path d="M168 392 L256 496 L344 392 L370 618 H142 Z" fill="${cloakDark}" opacity="0.72"/>
      <path d="M256 496 V618" stroke="${trim}" stroke-width="6" opacity="0.88"/>
      <path d="M180 390 L256 488 L332 390" fill="none" stroke="url(#gold)" stroke-width="14" stroke-linejoin="round"/>
      <path d="M180 390 L256 488 L332 390" fill="none" stroke="#4a3011" stroke-width="2.5" stroke-linejoin="round"/>
      <!-- Fur or steel pauldrons by archetype -->
      ${cfg.archetype === 'boyar' || cfg.archetype === 'king' ? `
        <path d="M138 394 Q176 376 206 410 Q186 446 146 442 Q122 426 138 394 Z" fill="#4f3522" stroke="#24160d" stroke-width="3.5"/>
        <path d="M374 394 Q336 376 306 410 Q326 446 366 442 Q390 426 374 394 Z" fill="#4f3522" stroke="#24160d" stroke-width="3.5"/>
      ` : `
        <path d="M62 522 Q86 420 174 402 L192 456 Q136 484 114 576 L62 552 Z" fill="url(#steel)" stroke="#1b2127" stroke-width="4.5"/>
        <path d="M450 522 Q426 420 338 402 L320 456 Q376 484 398 576 L450 552 Z" fill="url(#steel)" stroke="#1b2127" stroke-width="4.5"/>
        <path d="M84 484 Q122 440 174 426 M428 484 Q390 440 338 426" fill="none" stroke="#e4ecf2" stroke-width="3" opacity="0.55"/>
        <path d="M72 528 Q112 484 164 468 M440 528 Q400 484 348 468" fill="none" stroke="#1b2127" stroke-width="3"/>
      `}
      <!-- Heraldic chest clasp / medallion -->
      <circle cx="256" cy="488" r="26" fill="url(#gold)" stroke="#3e270d" stroke-width="4.5"/>
      <circle cx="256" cy="488" r="15" fill="${cloak}" stroke="#f6dc90" stroke-width="2"/>
      <circle cx="256" cy="488" r="5" fill="#fff2be"/>`;

  // Sculpted face & neck (skip facial features for closed-visor knight, render sculpted steel helm instead)
  const faceSection = isVisor
    ? `
      <!-- Mail aventail & gorget -->
      <path d="M174 358 Q256 412 338 358 L352 426 Q256 468 160 426 Z" fill="url(#steelDark)" stroke="#171d23" stroke-width="4.5"/>
      <path d="M180 388 Q256 428 332 388 M172 412 Q256 452 340 412" fill="none" stroke="#9aa7b3" stroke-width="2" stroke-dasharray="6 5" opacity="0.6"/>
      <!-- Sculpted fluted sallet/great-helm with brass trim -->
      <path d="M156 238 C156 124 198 78 256 76 C314 78 356 124 356 238 L340 318 L256 368 L172 318 Z" fill="url(#steel)" stroke="#182028" stroke-width="6"/>
      <!-- Helm shading & ridge -->
      <path d="M156 238 C156 124 198 78 256 76 V368 L172 318 Z" fill="#172028" opacity="0.28"/>
      <path d="M256 78 V364" stroke="#e9f1f7" stroke-width="5" opacity="0.72"/>
      <path d="M256 78 V364" stroke="#222a33" stroke-width="2"/>
      <!-- Brass brow crown band -->
      <path d="M164 172 Q256 150 348 172 L344 192 Q256 170 168 192 Z" fill="url(#goldWarm)" stroke="#38250e" stroke-width="3"/>
      <!-- Vision slit -->
      <path d="M176 226 Q256 212 336 226 L328 248 Q256 238 184 248 Z" fill="#0d0b0a" stroke="#d9e3ec" stroke-width="2.5"/>
      <!-- Subtle eyes glint inside visor -->
      <ellipse cx="222" cy="233" rx="8" ry="3.5" fill="#d9c6a3" opacity="0.55"/>
      <ellipse cx="290" cy="233" rx="8" ry="3.5" fill="#d9c6a3" opacity="0.55"/>
      <!-- Breath holes -->
      <g fill="#161b20">
        <circle cx="212" cy="276" r="4.2"/><circle cx="226" cy="284" r="4.2"/><circle cx="214" cy="296" r="4.2"/><circle cx="228" cy="304" r="4.2"/>
        <circle cx="300" cy="276" r="4.2"/><circle cx="286" cy="284" r="4.2"/><circle cx="298" cy="296" r="4.2"/><circle cx="284" cy="304" r="4.2"/>
      </g>
      <!-- Plume crest -->
      <path d="M256 78 Q284 22 336 40 Q302 62 326 98 Q288 86 256 78 Z" fill="${cloak}" stroke="#231214" stroke-width="3.5"/>
      <path d="M262 72 Q292 38 324 48" fill="none" stroke="${trim}" stroke-width="3" opacity="0.7"/>`
    : `
      <!-- Neck with shadow under jaw -->
      <path d="M218 334 H294 V408 Q256 426 218 408 Z" fill="url(#pSkin)" stroke="#2c1b13" stroke-width="3.5"/>
      <path d="M218 338 Q256 376 294 338 V364 Q256 392 218 364 Z" fill="#4f2d1f" opacity="0.52"/>
      <!-- Ears -->
      <ellipse cx="${isFemale ? 178 : 172}" cy="264" rx="12" ry="22" fill="${cfg.skinMid}" stroke="#352017" stroke-width="3"/>
      <ellipse cx="${isFemale ? 334 : 340}" cy="264" rx="12" ry="22" fill="${cfg.skinMid}" stroke="#352017" stroke-width="3"/>
      ${isFemale ? `<circle cx="177" cy="288" r="6" fill="url(#gold)" stroke="#3e270d" stroke-width="1.5"/><circle cx="335" cy="288" r="6" fill="url(#gold)" stroke="#3e270d" stroke-width="1.5"/>` : ''}
      <!-- Sculpted jaw & cheekbones -->
      <path d="${isFemale
        ? 'M180 232 C178 164 212 138 256 138 C300 138 334 164 332 232 C330 286 306 332 276 350 C264 358 248 358 236 350 C206 332 182 286 180 232 Z'
        : 'M172 228 C170 160 208 134 256 134 C304 134 342 160 340 228 C338 286 318 332 284 354 C268 364 244 364 228 354 C194 332 174 286 172 228 Z'
      }" fill="url(#pSkin)" stroke="#2e1b13" stroke-width="4.5"/>
      <!-- Left-side cool dusk shadow plane on face -->
      <path d="${isFemale
        ? 'M180 232 C178 164 212 138 256 138 C236 164 224 212 224 264 C224 308 236 340 256 356 C244 357 236 352 236 350 C206 332 182 286 180 232 Z'
        : 'M172 228 C170 160 208 134 256 134 C232 162 220 210 220 264 C220 308 234 342 256 360 C242 361 228 354 228 354 C194 332 174 286 172 228 Z'
      }" fill="#523026" opacity="0.28"/>
      <!-- Warm cheek / forehead rim light from upper right -->
      <ellipse cx="294" cy="276" rx="22" ry="13" fill="#e69a7c" opacity="0.22"/>
      <ellipse cx="220" cy="276" rx="20" ry="12" fill="#d4846b" opacity="0.16"/>
      <path d="M266 154 Q306 164 320 204" fill="none" stroke="#fde4c4" stroke-width="5" stroke-linecap="round" opacity="0.34"/>

      <!-- Brow ridge shadows -->
      <path d="M196 226 Q220 218 242 228 M270 228 Q292 218 316 226" fill="none" stroke="#6c4230" stroke-width="7" opacity="0.32" stroke-linecap="round"/>
      <!-- Eyebrows -->
      <path d="${isFemale
        ? 'M196 224 Q220 213 243 224 M269 224 Q292 213 316 224'
        : 'M192 224 Q218 212 246 224 M266 224 Q294 212 320 224'
      }" fill="none" stroke="${cfg.hair}" stroke-width="${isFemale ? 5.5 : 8.5}" stroke-linecap="round"/>

      <!-- Detailed almond eyes with sclera, iris, pupil, eyelid crease & catchlight -->
      <g>
        <!-- Left eye -->
        <path d="M200 248 Q221 236 242 248 Q221 258 200 248 Z" fill="#efe6da" stroke="#2a1a12" stroke-width="2.4"/>
        <circle cx="221" cy="248" r="8.2" fill="${cfg.eye}"/>
        <circle cx="221" cy="248" r="4.2" fill="#120c08"/>
        <circle cx="224" cy="245" r="2.2" fill="#fff7e2"/>
        <path d="M197 246 Q221 232 244 247" fill="none" stroke="#1e120c" stroke-width="3.4" stroke-linecap="round"/>
        <path d="M203 238 Q221 230 239 238" fill="none" stroke="#6d4332" stroke-width="1.8" opacity="0.65"/>

        <!-- Right eye -->
        <path d="M270 248 Q291 236 312 248 Q291 258 270 248 Z" fill="#efe6da" stroke="#2a1a12" stroke-width="2.4"/>
        <circle cx="291" cy="248" r="8.2" fill="${cfg.eye}"/>
        <circle cx="291" cy="248" r="4.2" fill="#120c08"/>
        <circle cx="294" cy="245" r="2.2" fill="#fff7e2"/>
        <path d="M268 247 Q291 232 315 246" fill="none" stroke="#1e120c" stroke-width="3.4" stroke-linecap="round"/>
        <path d="M273 238 Q291 230 309 238" fill="none" stroke="#6d4332" stroke-width="1.8" opacity="0.65"/>
      </g>

      <!-- Sculpted nose bridge, shadow & nostrils -->
      <path d="M254 240 L246 284 Q256 294 268 286 L262 240" fill="#a87053" opacity="0.34"/>
      <path d="M258 242 L262 282" stroke="#fbe0be" stroke-width="3" stroke-linecap="round" opacity="0.45"/>
      <path d="M244 287 Q256 296 268 287" fill="none" stroke="#5b3526" stroke-width="3" stroke-linecap="round"/>
      <circle cx="248" cy="288" r="2.6" fill="#4f2c1f" opacity="0.72"/>
      <circle cx="264" cy="288" r="2.6" fill="#4f2c1f" opacity="0.72"/>

      <!-- Dignified regal mouth (composed, not cartoonish smile) -->
      <path d="M234 316 Q246 310 256 314 Q266 310 278 316 Q256 322 234 316 Z" fill="${isFemale ? '#a14c46' : '#8b4d40'}"/>
      <path d="M236 317 Q256 328 276 317 Q256 322 236 317 Z" fill="${isFemale ? '#bd685f' : '#a36555'}"/>
      <path d="M233 316 Q256 320 279 316" fill="none" stroke="#3c1f18" stroke-width="2.4" stroke-linecap="round"/>
      <path d="M244 333 Q256 338 268 333" fill="none" stroke="#6b3f2d" stroke-width="2" opacity="0.48"/>

      <!-- Facial hair for male rulers -->
      ${cfg.beard === 'full' ? `
        <path d="M182 282 C184 342 214 388 256 394 C298 388 328 342 330 282 C318 312 300 332 282 336 C270 318 242 318 230 336 C212 332 194 312 182 282 Z" fill="url(#pHair)" stroke="#1b110c" stroke-width="3.5"/>
        <path d="M214 314 Q236 298 256 308 Q276 298 298 314 Q278 324 256 318 Q234 324 214 314 Z" fill="url(#pHair)" stroke="#1b110c" stroke-width="2.5"/>
        <path d="M226 350 Q256 368 286 350 M240 368 Q256 382 272 368" fill="none" stroke="${cfg.hairHi}" stroke-width="3" opacity="0.45"/>
      ` : cfg.beard === 'mustache' ? `
        <path d="M206 316 Q234 296 256 308 Q278 296 306 316 Q284 328 256 318 Q228 328 206 316 Z" fill="url(#pHair)" stroke="#1b110c" stroke-width="2.5"/>
        <path d="M236 346 Q256 368 276 346 Q266 376 256 378 Q246 376 236 346 Z" fill="url(#pHair)"/>
      ` : cfg.beard === 'boyar' ? `
        <path d="M178 284 C178 352 210 412 256 420 C302 412 334 352 334 284 C320 314 302 336 284 338 C272 316 240 316 228 338 C210 336 192 314 178 284 Z" fill="url(#pHair)" stroke="#1c1410" stroke-width="3.5"/>
        <path d="M210 314 Q236 296 256 308 Q276 296 302 314 Q278 326 256 318 Q234 326 210 314 Z" fill="url(#pHair)" stroke="#1c1410" stroke-width="2.5"/>
        <path d="M220 356 Q256 384 292 356 M236 382 Q256 402 276 382" fill="none" stroke="${cfg.hairHi}" stroke-width="3.5" opacity="0.6"/>
      ` : ''}

      <!-- Front hair framing forehead -->
      <path d="${isFemale
        ? 'M176 224 Q182 152 256 142 Q330 152 336 224 Q314 182 256 174 Q198 182 176 224 Z'
        : 'M170 218 Q174 142 256 134 Q338 142 342 218 Q314 176 256 174 Q198 176 170 218 Z'
      }" fill="url(#pHair)" stroke="#1a100b" stroke-width="3"/>`;

  // Distinct medieval Bulgarian headwear per character
  const headwear = cfg.headwear === 'crown'
    ? `<!-- Second Bulgarian Empire stemma crown with pendilia -->
       <g filter="url(#shadow)">
         <path d="M168 158 Q256 106 344 158 L334 102 Q256 64 178 102 Z" fill="${cloak}" stroke="#3e270d" stroke-width="3.5"/>
         <path d="M166 168 L174 102 L212 128 L256 76 L300 128 L338 102 L346 168 Q256 148 166 168 Z" fill="url(#gold)" stroke="#3e270d" stroke-width="4.5" stroke-linejoin="round"/>
         <path d="M168 164 Q256 146 344 164" fill="none" stroke="#fff2be" stroke-width="3.5"/>
         <!-- Cross atop crown -->
         <path d="M256 48 V78 M245 60 H267" stroke="url(#gold)" stroke-width="6" stroke-linecap="round"/>
         <!-- Jewels -->
         <circle cx="256" cy="128" r="10" fill="#9c1f28" stroke="#fff1ba" stroke-width="2.5"/>
         <circle cx="212" cy="144" r="7" fill="#1e567a" stroke="#f5d98c" stroke-width="2"/>
         <circle cx="300" cy="144" r="7" fill="#1e567a" stroke="#f5d98c" stroke-width="2"/>
         <!-- Byzantine pearl pendilia hanging beside temples -->
         <path d="M174 168 V244 M338 168 V244" stroke="#f5dfa2" stroke-width="3.5" stroke-dasharray="1 10" stroke-linecap="round"/>
         <circle cx="174" cy="252" r="5" fill="url(#gold)"/><circle cx="338" cy="252" r="5" fill="url(#gold)"/>
       </g>`
    : cfg.headwear === 'diadem'
      ? `<!-- Royal Byzantine diadem + translucent silk veil -->
         <path d="M150 220 Q138 104 256 96 Q374 104 362 220 L382 396 L338 380 Q344 250 330 180 Q256 146 182 180 Q168 250 174 380 L130 396 Z" fill="${cloak}" opacity="0.58" stroke="#e4be68" stroke-width="2.5"/>
         <g filter="url(#shadow)">
           <path d="M172 162 Q256 92 340 162 L328 184 Q256 138 184 184 Z" fill="url(#gold)" stroke="#442b0f" stroke-width="4"/>
           <path d="M196 154 L224 114 L256 140 L288 114 L316 154" fill="none" stroke="#fff3c4" stroke-width="3"/>
           <ellipse cx="256" cy="134" rx="11" ry="14" fill="#982032" stroke="#fff1ba" stroke-width="2.5"/>
           <circle cx="214" cy="150" r="6" fill="#2a5c8a" stroke="#f4d88c" stroke-width="1.8"/>
           <circle cx="298" cy="150" r="6" fill="#2a5c8a" stroke="#f4d88c" stroke-width="1.8"/>
           <path d="M180 176 V236 M332 176 V236" stroke="#fae7b4" stroke-width="3" stroke-dasharray="1 9" stroke-linecap="round"/>
         </g>`
      : cfg.headwear === 'helm'
        ? `<!-- Balkan spangenhelm with nasal guard & crimson horsehair plume -->
           <g filter="url(#shadow)">
             <path d="M256 80 Q314 14 358 88 Q322 92 332 134 Q292 108 256 86 Z" fill="#8f2127" stroke="#2d0c0e" stroke-width="3.5"/>
             <path d="M162 192 C164 102 204 72 256 70 C308 72 348 102 350 192 Q256 172 162 192 Z" fill="url(#steel)" stroke="#1b2228" stroke-width="5"/>
             <path d="M162 192 C164 102 204 72 256 70 V178 Q208 180 162 192 Z" fill="#182027" opacity="0.28"/>
             <!-- Brass reinforcing bands -->
             <path d="M256 70 V222" stroke="url(#gold)" stroke-width="11" stroke-linecap="round"/>
             <path d="M256 70 V222" stroke="#3c260d" stroke-width="2"/>
             <path d="M162 184 Q256 164 350 184 L348 198 Q256 178 164 198 Z" fill="url(#goldWarm)" stroke="#3c260d" stroke-width="2.5"/>
             <!-- Cheek guards -->
             <path d="M166 196 L160 278 L184 294 L190 202 Z" fill="url(#steelDark)" stroke="#1b2228" stroke-width="3.5"/>
             <path d="M346 196 L352 278 L328 294 L322 202 Z" fill="url(#steelDark)" stroke="#1b2228" stroke-width="3.5"/>
           </g>`
        : cfg.headwear === 'veil'
          ? `<!-- Boyana-fresco inspired noble headdress (prochelnyk + embroidered linen veil) -->
             <path d="M144 216 Q134 108 256 102 Q378 108 368 216 L388 416 L342 400 Q346 250 330 176 Q256 146 182 176 Q166 250 170 400 L124 416 Z" fill="#efe4ce" opacity="0.88" stroke="#8f6c35" stroke-width="3"/>
             <path d="M142 384 L172 372 M370 384 L340 372" stroke="${cloak}" stroke-width="8"/>
             <path d="M174 166 Q256 116 338 166 L332 184 Q256 142 180 184 Z" fill="url(#goldWarm)" stroke="#442b0f" stroke-width="3.5"/>
             <circle cx="256" cy="144" r="9" fill="#1f5e63" stroke="#fff0b8" stroke-width="2.5"/>
             <circle cx="216" cy="154" r="5" fill="#9c2228" stroke="#f5d98c" stroke-width="1.5"/>
             <circle cx="296" cy="154" r="5" fill="#9c2228" stroke="#f5d98c" stroke-width="1.5"/>`
          : cfg.headwear === 'cap'
            ? `<!-- Boyar sable-fur kalpak with jeweled gold aigrette -->
               <g filter="url(#shadow)">
                 <path d="M154 176 C148 112 192 78 256 76 C320 78 364 112 358 176 Q256 154 154 176 Z" fill="#4f321e" stroke="#22140b" stroke-width="4.5"/>
                 <path d="M168 134 Q256 96 344 134" fill="none" stroke="${cloak}" stroke-width="16"/>
                 <path d="M154 176 Q256 154 358 176 Q366 138 346 124 Q256 106 166 124 Q146 138 154 176 Z" fill="url(#furGrad)" stroke="#23140b" stroke-width="4"/>
                 <!-- Jeweled brooch & feather -->
                 <path d="M256 122 Q284 62 322 72 Q294 94 268 126 Z" fill="#efe2c4" stroke="#6c5234" stroke-width="2"/>
                 <circle cx="256" cy="134" r="14" fill="url(#gold)" stroke="#3e260c" stroke-width="3"/>
                 <circle cx="256" cy="134" r="6" fill="#9c2026"/>
               </g>`
            : '';

  return {
    defs: `
      <radialGradient id="pBg" cx="50%" cy="34%" r="68%">
        <stop offset="0%" stop-color="${cfg.bgTop}"/>
        <stop offset="68%" stop-color="${cfg.bgBot}"/>
        <stop offset="100%" stop-color="#0b0706"/>
      </radialGradient>
      <radialGradient id="pHalo" cx="50%" cy="38%" r="44%">
        <stop offset="0%" stop-color="#f5d58b" stop-opacity="0.34"/>
        <stop offset="60%" stop-color="#c9933c" stop-opacity="0.1"/>
        <stop offset="100%" stop-color="#c9933c" stop-opacity="0"/>
      </radialGradient>
      <linearGradient id="pSkin" x1="0.85" y1="0.1" x2="0.1" y2="0.95">
        <stop offset="0%" stop-color="${cfg.skinHi}"/>
        <stop offset="52%" stop-color="${cfg.skinMid}"/>
        <stop offset="100%" stop-color="${cfg.skinLo}"/>
      </linearGradient>
      <linearGradient id="pHair" x1="0.8" y1="0" x2="0.2" y2="1">
        <stop offset="0%" stop-color="${cfg.hairHi}"/>
        <stop offset="50%" stop-color="${cfg.hair}"/>
        <stop offset="100%" stop-color="#140c08"/>
      </linearGradient>
      <linearGradient id="pCloak" x1="0.85" y1="0.1" x2="0.15" y2="0.95">
        <stop offset="0%" stop-color="${cloakLight}"/>
        <stop offset="48%" stop-color="${cloak}"/>
        <stop offset="100%" stop-color="${cloakDark}"/>
      </linearGradient>
      <linearGradient id="pCloakLight" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${trim}"/>
        <stop offset="100%" stop-color="${cloak}"/>
      </linearGradient>
      <linearGradient id="furGrad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#6b462b"/>
        <stop offset="50%" stop-color="#472c1a"/>
        <stop offset="100%" stop-color="#29180e"/>
      </linearGradient>
      <clipPath id="portraitArch">
        <path d="M26 614 V134 Q26 42 134 26 Q256 12 378 26 Q486 42 486 134 V614 Z"/>
      </clipPath>
    `,
    figure: `${backHair}${shoulders}${faceSection}${headwear}`,
    body: `
      <!-- Outer arch shadow -->
      <path d="M26 614 V134 Q26 42 134 26 Q256 12 378 26 Q486 42 486 134 V614 Z" fill="#120b08" filter="url(#shadow)"/>
      <!-- Clipped portrait interior -->
      <g clip-path="url(#portraitArch)">
        <rect x="20" y="10" width="472" height="612" fill="url(#pBg)"/>
        <circle cx="256" cy="248" r="220" fill="url(#pHalo)"/>
        ${haloMotif}
        ${backHair}${shoulders}${faceSection}${headwear}
        <!-- Inner vignette for depth -->
        <rect x="20" y="10" width="472" height="612" fill="none" stroke="#080504" stroke-width="34" opacity="0.46"/>
        <rect x="20" y="10" width="472" height="612" filter="url(#grain)" opacity="0.2"/>
      </g>
      <!-- Ornate illuminated-atlas gilded arch frame -->
      <path d="M26 614 V134 Q26 42 134 26 Q256 12 378 26 Q486 42 486 134 V614 Z" fill="none" stroke="url(#gold)" stroke-width="14"/>
      <path d="M36 604 V138 Q36 54 138 38 Q256 24 374 38 Q476 54 476 138 V604 Z" fill="none" stroke="#3c260d" stroke-width="3"/>
      <path d="M40 600 V140 Q40 58 140 42 Q256 28 372 42 Q472 58 472 140 V600 Z" fill="none" stroke="#f5d98a" stroke-width="1.6" opacity="0.6"/>
      <!-- Corner rosettes -->
      <circle cx="48" cy="592" r="7" fill="url(#gold)" stroke="#3e260c" stroke-width="2"/>
      <circle cx="464" cy="592" r="7" fill="url(#gold)" stroke="#3e260c" stroke-width="2"/>
      <circle cx="256" cy="22" r="9" fill="url(#gold)" stroke="#3e260c" stroke-width="2.5"/>
    `,
  };
}

// ---------- 4. CASTLES (420x360) ----------

const CASTLE_PALETTE = [
  ['royal-blue', '#214d94', '#132d59', '#7db2f2'],
  ['forest-green', '#24663c', '#133b22', '#7fd49a'],
  ['garnet-red', '#94222a', '#571117', '#ef9393'],
  ['antique-gold', '#b27f1c', '#69470b', '#f8dc84'],
];

function buildCastle(name, color, dark, highlight) {
  return {
    defs: `
      <linearGradient id="cRoof_${name}" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${highlight}"/>
        <stop offset="32%" stop-color="${color}"/>
        <stop offset="100%" stop-color="${dark}"/>
      </linearGradient>
    `,
    body: `
      <!-- Ground cast shadow & grassy berm -->
      <ellipse cx="210" cy="322" rx="186" ry="26" fill="#120c08" opacity="0.52"/>
      <path d="M36 318 Q210 296 384 318 Q320 334 210 334 Q100 334 36 318 Z" fill="#3a4c32" stroke="#1e291b" stroke-width="2.5"/>

      <g filter="url(#shadow)">
        <!-- Back curtain wall -->
        <rect x="64" y="164" width="292" height="148" fill="url(#stone)" stroke="#2b1e15" stroke-width="5"/>
        ${stoneCourses(68, 170, 284, 138, 8, 10, 501, '#2a1d14', 0.28)}
        ${battlements(126, 164, 114, 5, 13)}

        <!-- Left bastion tower -->
        <rect x="48" y="138" width="84" height="174" fill="url(#stone)" stroke="#2b1e15" stroke-width="5"/>
        <rect x="48" y="138" width="28" height="174" fill="#1c130d" opacity="0.28"/>
        ${stoneCourses(52, 144, 76, 164, 8, 4, 502, '#2a1d14', 0.25)}
        <!-- Left spire roof -->
        <path d="M36 140 L90 82 L144 140 Z" fill="url(#cRoof_${name})" stroke="#241610" stroke-width="4.5" stroke-linejoin="round"/>
        <path d="M38 140 H142" stroke="${highlight}" stroke-width="4"/>
        <!-- Arrow slit -->
        <path d="M84 186 V222 M76 202 H92" stroke="#241710" stroke-width="5" stroke-linecap="round"/>

        <!-- Central tall keep (donjon) -->
        <rect x="224" y="88" width="96" height="224" fill="url(#stone)" stroke="#2b1e15" stroke-width="5"/>
        <rect x="224" y="88" width="32" height="224" fill="#1c130d" opacity="0.28"/>
        ${stoneCourses(228, 94, 88, 212, 10, 4, 503, '#2a1d14', 0.24)}
        <!-- Machicolation corbels -->
        <rect x="218" y="84" width="108" height="14" fill="url(#stoneShadow)" stroke="#2b1e15" stroke-width="3.5"/>
        <!-- Keep conical roof -->
        <path d="M210 86 L272 24 L334 86 Z" fill="url(#cRoof_${name})" stroke="#241610" stroke-width="4.5" stroke-linejoin="round"/>
        <path d="M212 86 H332" stroke="${highlight}" stroke-width="4.5"/>
        <!-- Twin keep arched windows -->
        <path d="M248 156 V126 Q256 116 264 126 V156 Z M280 156 V126 Q288 116 296 126 V156 Z" fill="#f7d885" stroke="#2b1e15" stroke-width="3"/>

        <!-- Right turret -->
        <rect x="308" y="146" width="70" height="166" fill="url(#stone)" stroke="#2b1e15" stroke-width="5"/>
        <rect x="308" y="146" width="24" height="166" fill="#1c130d" opacity="0.28"/>
        <path d="M298 148 L343 96 L388 148 Z" fill="url(#cRoof_${name})" stroke="#241610" stroke-width="4.5" stroke-linejoin="round"/>
        <path d="M300 148 H386" stroke="${highlight}" stroke-width="3.5"/>
        <path d="M337 190 V222" stroke="#241710" stroke-width="5" stroke-linecap="round"/>

        <!-- Gatehouse arch + iron portcullis -->
        <path d="M144 312 V226 Q184 176 224 226 V312 Z" fill="#1d120c" stroke="#2b1e15" stroke-width="5"/>
        <path d="M152 312 V232 Q184 190 216 232 V312" fill="none" stroke="#856b4d" stroke-width="4"/>
        <g stroke="#3d2d22" stroke-width="3">
          <line x1="166" y1="218" x2="166" y2="312"/><line x1="184" y1="208" x2="184" y2="312"/><line x1="202" y1="218" x2="202" y2="312"/>
          <line x1="152" y1="252" x2="216" y2="252"/><line x1="152" y1="282" x2="216" y2="282"/>
        </g>

      </g>
    `,
  };
}

// ---------- 5. COUNTRYSIDE AGRICULTURE SPRITES (192x108) ----------

function wheatStalkCluster(cx, cy, count, seed, spreadX = 14, spreadY = 5, scale = 1) {
  const rng = mulberry32(seed);
  const out = [];
  for (let i = 0; i < count; i++) {
    const x = cx + (rng() - 0.5) * spreadX * 2;
    const y = cy + (rng() - 0.5) * spreadY * 2;
    const h = (11 + rng() * 7) * scale;
    const lean = (1.8 + rng() * 3.2) * scale;
    const tipX = x + lean;
    const tipY = y - h;
    const midX = x + lean * 0.42;
    const midY = y - h * 0.55;
    const col = rng() > 0.42 ? '#ecc66b' : '#d29e3b';
    const headCol = rng() > 0.35 ? '#f9e39d' : '#e0b14d';
    out.push(`<path d="M${f(x)} ${f(y)} Q${f(midX)} ${f(midY)} ${f(tipX)} ${f(tipY)}" fill="none" stroke="${col}" stroke-width="${f(1.35 * scale)}" stroke-linecap="round"/>`);
    out.push(`<ellipse cx="${f(tipX + 0.6 * scale)}" cy="${f(tipY + 0.5 * scale)}" rx="${f(1.5 * scale)}" ry="${f(3.0 * scale)}" transform="rotate(${f(14 + rng() * 14)} ${f(tipX)} ${f(tipY)})" fill="${headCol}" stroke="#6c491b" stroke-width="${f(0.55 * scale)}"/>`);
  }
  return out.join('');
}

function buildWheatTerraces() {
  const rng = mulberry32(8101);
  const hatches = [];
  // Curved harvest furrows across 3 stepped terraces
  const bands = [
    { y: 31, x0: 26, x1: 158, bend: -9, rows: 3, stroke: '#9f6e24' },
    { y: 54, x0: 18, x1: 170, bend: -10, rows: 4, stroke: '#8f601d' },
    { y: 78, x0: 22, x1: 174, bend: -8, rows: 3, stroke: '#7b5017' },
  ];
  for (const b of bands) {
    for (let r = 0; r < b.rows; r++) {
      const dy = r * 4.8;
      const x0 = b.x0 + r * 3;
      const x1 = b.x1 - r * 2;
      const mx = (x0 + x1) * 0.5 + (rng() - 0.5) * 6;
      const my = b.y + dy + b.bend;
      hatches.push(`<path d="M${f(x0)} ${f(b.y + dy)} Q${f(mx)} ${f(my)} ${f(x1)} ${f(b.y + dy + 2.2)}" fill="none" stroke="${b.stroke}" stroke-width="1.3" stroke-linecap="round" opacity="0.58"/>`);
      hatches.push(`<path d="M${f(x0 + 5)} ${f(b.y + dy - 1.3)} Q${f(mx + 2)} ${f(my - 1.4)} ${f(x1 - 4)} ${f(b.y + dy + 0.8)}" fill="none" stroke="#fae59f" stroke-width="0.95" stroke-linecap="round" opacity="0.52"/>`);
    }
  }
  const stalks = [
    wheatStalkCluster(62, 34, 6, 8111, 20, 3, 0.82),
    wheatStalkCluster(118, 32, 7, 8112, 22, 3, 0.85),
    wheatStalkCluster(52, 58, 8, 8113, 22, 4, 0.92),
    wheatStalkCluster(114, 54, 9, 8114, 28, 4, 0.95),
    wheatStalkCluster(152, 60, 6, 8115, 14, 3, 0.9),
    wheatStalkCluster(76, 82, 9, 8116, 26, 4, 1.0),
    wheatStalkCluster(134, 81, 8, 8117, 22, 4, 0.98),
  ].join('');
  return {
    defs: `
      <linearGradient id="agWheatTop" x1="1" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#f6df8f"/>
        <stop offset="48%" stop-color="#d8a848"/>
        <stop offset="100%" stop-color="#9e6d24"/>
      </linearGradient>
      <linearGradient id="agWheatMid" x1="1" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#efd27b"/>
        <stop offset="52%" stop-color="#cc9839"/>
        <stop offset="100%" stop-color="#8b5d1d"/>
      </linearGradient>
      <linearGradient id="agWheatLow" x1="1" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#e5c267"/>
        <stop offset="58%" stop-color="#bd882e"/>
        <stop offset="100%" stop-color="#7c5018"/>
      </linearGradient>
      <linearGradient id="agEarthRim" x1="1" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#8a6840"/>
        <stop offset="100%" stop-color="#4e3721"/>
      </linearGradient>
    `,
    body: `
      <!-- Soft ground wash -->
      <ellipse cx="96" cy="90" rx="80" ry="12" fill="#3a2a19" opacity="0.22"/>
      <!-- Upper terrace -->
      <path d="M24 38 Q92 12 164 34 Q168 44 156 49 Q92 31 22 50 Q16 44 24 38 Z" fill="url(#agWheatTop)" stroke="#5b3e1d" stroke-width="1.6" stroke-linejoin="round"/>
      <path d="M22 49 Q92 31 157 48 L155 53 Q92 37 24 54 Z" fill="url(#agEarthRim)" opacity="0.88"/>
      <!-- Middle terrace -->
      <path d="M16 58 Q96 34 176 56 Q180 68 168 74 Q94 55 18 74 Q10 66 16 58 Z" fill="url(#agWheatMid)" stroke="#53381a" stroke-width="1.7" stroke-linejoin="round"/>
      <path d="M17 72 Q94 55 168 72 L166 78 Q94 61 20 78 Z" fill="url(#agEarthRim)" opacity="0.9"/>
      <!-- Lower terrace -->
      <path d="M20 80 Q98 60 176 80 Q176 92 156 96 Q94 102 34 94 Q16 90 20 80 Z" fill="url(#agWheatLow)" stroke="#4c3318" stroke-width="1.7" stroke-linejoin="round"/>
      ${hatches.join('')}
      ${stalks}
      <!-- Small stone retaining accents & meadow verge -->
      <path d="M30 52 Q52 46 74 47 M104 44 Q130 43 152 48 M26 75 Q58 68 90 67 M114 68 Q142 69 164 74" fill="none" stroke="#c8b087" stroke-width="1.1" stroke-linecap="round" opacity="0.6"/>
      <ellipse cx="32" cy="91" rx="11" ry="4" fill="#637943" opacity="0.65"/>
      <ellipse cx="160" cy="90" rx="10" ry="3.6" fill="#5b703d" opacity="0.62"/>
    `,
  };
}

function buildWheatPatch() {
  const rng = mulberry32(8201);
  const rows = [];
  for (let i = 0; i < 8; i++) {
    const y = 30 + i * 7.4;
    const inset = Math.abs(i - 3.5) * 6.5;
    const x0 = 22 + inset;
    const x1 = 170 - inset * 0.8;
    const bend = -7 + (rng() - 0.5) * 3;
    rows.push(`<path d="M${f(x0)} ${f(y)} Q${f((x0 + x1) * 0.5)} ${f(y + bend)} ${f(x1)} ${f(y + 1.5)}" fill="none" stroke="#8f5f1e" stroke-width="1.35" stroke-linecap="round" opacity="0.52"/>`);
    rows.push(`<path d="M${f(x0 + 4)} ${f(y - 1.4)} Q${f((x0 + x1) * 0.5 + 3)} ${f(y + bend - 1.3)} ${f(x1 - 4)} ${f(y + 0.1)}" fill="none" stroke="#fbe6a4" stroke-width="1" stroke-linecap="round" opacity="0.54"/>`);
  }
  // Two tied harvest sheaves on the warm right-hand side
  const sheaf = (cx, cy, s = 1) => `
    <g transform="translate(${f(cx)} ${f(cy)}) scale(${f(s)})">
      <ellipse cx="0" cy="6" rx="9" ry="3.2" fill="#412b15" opacity="0.34"/>
      <path d="M-7 6 Q-4 -2 -8 -11 L8 -11 Q4 -2 7 6 Z" fill="#dfb04b" stroke="#5a3b18" stroke-width="1.4" stroke-linejoin="round"/>
      <path d="M-7 6 Q-4 -2 -8 -11 L0 -11 Q-1 -2 0 6 Z" fill="#a87624" opacity="0.45"/>
      <path d="M-5 -2 Q0 0 5 -2" fill="none" stroke="#6f4318" stroke-width="2" stroke-linecap="round"/>
      <path d="M-6 -11 Q0 -15 6 -11" fill="none" stroke="#f9e49e" stroke-width="1.4" stroke-linecap="round"/>
    </g>`;
  const stalks = [
    wheatStalkCluster(58, 42, 10, 8211, 24, 6, 0.92),
    wheatStalkCluster(112, 40, 10, 8212, 26, 6, 0.94),
    wheatStalkCluster(50, 66, 10, 8213, 24, 6, 1.0),
    wheatStalkCluster(98, 68, 12, 8214, 28, 7, 1.02),
    wheatStalkCluster(142, 62, 8, 8215, 18, 5, 0.95),
    wheatStalkCluster(86, 84, 9, 8216, 26, 4, 1.0),
  ].join('');
  return {
    defs: `
      <linearGradient id="agPatchGold" x1="1" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#f7e296"/>
        <stop offset="46%" stop-color="#d6a342"/>
        <stop offset="100%" stop-color="#92621f"/>
      </linearGradient>
    `,
    body: `
      <ellipse cx="96" cy="86" rx="76" ry="14" fill="#3a2a19" opacity="0.2"/>
      <!-- Organic meadow verge -->
      <path d="M18 64 Q36 26 98 22 Q160 22 176 58 Q174 88 124 94 Q54 98 20 80 Z" fill="#6f8048" opacity="0.52"/>
      <!-- Main golden wheat plot -->
      <path d="M24 62 Q40 28 100 24 Q156 26 170 58 Q166 84 120 89 Q58 93 26 76 Z" fill="url(#agPatchGold)" stroke="#5b3d1c" stroke-width="1.8" stroke-linejoin="round"/>
      <!-- Warm sunlit highlight crescent (top-right light) -->
      <path d="M98 27 Q148 30 165 56 Q142 42 100 38 Z" fill="#fdf0ba" opacity="0.38"/>
      ${rows.join('')}
      ${stalks}
      ${sheaf(142, 74, 0.95)}
      ${sheaf(156, 78, 0.85)}
    `,
  };
}

function buildVineyard() {
  const rng = mulberry32(8301);
  const trellises = [];
  // 5 arched vineyard rows receding up a warm sunlit hillside
  for (let r = 0; r < 5; r++) {
    const y = 30 + r * 14.5;
    const x0 = 26 - r * 2.2;
    const x1 = 166 + r * 1.4;
    const arch = -10 + r * 0.7;
    const mx = (x0 + x1) * 0.5;
    // Earth shadow beneath vine row
    trellises.push(`<path d="M${f(x0)} ${f(y + 3)} Q${f(mx)} ${f(y + arch + 3)} ${f(x1)} ${f(y + 4)}" fill="none" stroke="#47311d" stroke-width="3.2" stroke-linecap="round" opacity="0.36"/>`);
    // Wooden stakes along row
    const posts = 6;
    for (let p = 0; p < posts; p++) {
      const t = (p + 0.5) / posts;
      const px = x0 + (x1 - x0) * t;
      const py = y + 4 * t * (1 - t) * arch + t * 1;
      trellises.push(`<line x1="${f(px)}" y1="${f(py + 3)}" x2="${f(px)}" y2="${f(py - 5.5)}" stroke="#4e341e" stroke-width="1.5" stroke-linecap="round"/>`);
    }
    // Vine canopy (shaded lower, sunlit upper-right leaves)
    trellises.push(`<path d="M${f(x0)} ${f(y)} Q${f(mx)} ${f(y + arch)} ${f(x1)} ${f(y + 1)}" fill="none" stroke="#2d4c2c" stroke-width="6.4" stroke-linecap="round"/>`);
    trellises.push(`<path d="M${f(x0 + 2)} ${f(y - 1.2)} Q${f(mx + 2)} ${f(y + arch - 1.4)} ${f(x1 - 1)} ${f(y - 0.2)}" fill="none" stroke="#4e743c" stroke-width="4.2" stroke-linecap="round"/>`);
    trellises.push(`<path d="M${f(x0 + 8)} ${f(y - 2.2)} Q${f(mx + 6)} ${f(y + arch - 2.3)} ${f(x1 - 3)} ${f(y - 1.2)}" fill="none" stroke="#85a256" stroke-width="1.9" stroke-linecap="round" opacity="0.8"/>`);
    // Dark purple grape clusters hanging along sunlit canopy
    for (let g = 0; g < 5; g++) {
      const t = 0.14 + g * 0.18 + (rng() - 0.5) * 0.04;
      const gx = x0 + (x1 - x0) * t;
      const gy = y + 4 * t * (1 - t) * arch + 1.8;
      trellises.push(`<circle cx="${f(gx)}" cy="${f(gy)}" r="1.9" fill="#5a2748" stroke="#2d1324" stroke-width="0.6"/>`);
      trellises.push(`<circle cx="${f(gx + 1.2)}" cy="${f(gy + 1.2)}" r="1.4" fill="#77365e"/>`);
    }
  }
  return {
    defs: `
      <linearGradient id="agVineSoil" x1="1" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#c9ab78"/>
        <stop offset="55%" stop-color="#9b7b4e"/>
        <stop offset="100%" stop-color="#695033"/>
      </linearGradient>
    `,
    body: `
      <ellipse cx="96" cy="91" rx="79" ry="12" fill="#322316" opacity="0.22"/>
      <!-- Organic hillside vineyard plot -->
      <path d="M18 76 Q26 28 96 20 Q164 22 175 68 Q174 92 122 96 Q50 98 18 82 Z" fill="url(#agVineSoil)" stroke="#523920" stroke-width="1.7" stroke-linejoin="round"/>
      <!-- Subtle tilled soil hatching between rows -->
      <path d="M30 40 Q96 28 164 39 M24 55 Q96 44 168 55 M22 70 Q96 60 170 71 M26 84 Q96 76 164 85" fill="none" stroke="#6c5132" stroke-width="1.1" opacity="0.45"/>
      ${trellises.join('')}
    `,
  };
}

const AGRICULTURE_SPRITES = [
  ['wheat-terraces', buildWheatTerraces],
  ['wheat-patch', buildWheatPatch],
  ['vineyard', buildVineyard],
];

// ---------- 6. ROYAL CREST & ACHIEVEMENTS ----------

function buildRoyalCrest() {
  return {
    body: `
      <g filter="url(#deepShadow)">
        <!-- Outer gilded heater shield -->
        <path d="M160 24 L274 62 V168 C274 252 224 306 160 340 C96 306 46 252 46 168 V62 Z" fill="#6f1d23" stroke="url(#gold)" stroke-width="14" stroke-linejoin="round"/>
        <path d="M160 38 L260 72 V166 C260 240 216 290 160 322 C104 290 60 240 60 166 V72 Z" fill="none" stroke="#f5d98c" stroke-width="2.5" opacity="0.72"/>
        <!-- Heraldic quartering sheen -->
        <path d="M160 38 L260 72 V166 C260 240 216 290 160 322 Z" fill="#000" opacity="0.18"/>
        <!-- Stylized Bulgarian heraldic lion rampant & crown -->
        <path d="M114 96 L124 54 L148 78 L160 44 L172 78 L196 54 L206 96 Z" fill="url(#gold)" stroke="#3e260c" stroke-width="3.5" stroke-linejoin="round"/>
        <path d="M126 106 H194" stroke="#fff0b6" stroke-width="4" stroke-linecap="round"/>
        <path d="M158 118 C184 118 206 138 204 166 C202 184 190 198 198 220 C206 244 192 276 160 292 C128 276 114 244 122 220 C130 198 118 184 116 166 C114 138 136 118 158 118 Z" fill="url(#gold)" stroke="#3e260c" stroke-width="4"/>
        <!-- Inner crest accents -->
        <path d="M138 164 Q160 144 182 164 M134 202 Q160 222 186 202 M160 144 V264" fill="none" stroke="#6f1d23" stroke-width="8" stroke-linecap="round"/>
        <circle cx="160" cy="182" r="12" fill="#6f1d23" stroke="#fff0b6" stroke-width="3"/>
      </g>
    `,
  };
}

function buildAchievement(symbol) {
  const shape = symbol === 'crown'
    ? `<path d="M74 196 L90 96 L134 142 L160 74 L186 142 L230 96 L246 196 Z" fill="url(#gold)" stroke="#3c250d" stroke-width="5" stroke-linejoin="round"/><rect x="78" y="196" width="164" height="22" rx="6" fill="url(#goldWarm)" stroke="#3c250d" stroke-width="4"/><circle cx="160" cy="156" r="11" fill="#94222a" stroke="#fff0b6" stroke-width="2.5"/>`
    : symbol === 'scroll'
      ? `<path d="M88 68 H242 V232 Q220 264 192 234 H88 Z" fill="url(#parchGrad)" stroke="#5b3d22" stroke-width="7" stroke-linejoin="round"/><path d="M114 110 H212 M114 146 H212 M114 182 H184" stroke="#76532e" stroke-width="8" stroke-linecap="round"/><circle cx="206" cy="212" r="18" fill="#8f2428" stroke="#e4bc62" stroke-width="4"/>`
      : symbol === 'book'
        ? `<path d="M58 84 Q112 62 160 98 V246 Q112 214 58 232 Z M160 98 Q208 62 262 84 V232 Q208 214 160 246 Z" fill="url(#parchGrad)" stroke="#5b3d22" stroke-width="7" stroke-linejoin="round"/><path d="M82 126 H136 M82 156 H136 M184 126 H238 M184 156 H238" stroke="#7a5631" stroke-width="6" stroke-linecap="round"/>`
        : symbol === 'sword'
          ? `<path d="M84 242 L212 114 L232 134 L104 262 Z" fill="url(#steel)" stroke="#232b32" stroke-width="6"/><path d="M188 94 L238 144 L262 108 L224 70 Z" fill="url(#gold)" stroke="#3e260c" stroke-width="4"/><path d="M72 228 L122 278" stroke="#8f2428" stroke-width="14" stroke-linecap="round"/>`
          : symbol === 'castle'
            ? `<path d="M62 246 V112 H108 V74 H146 V120 H184 V64 H228 V116 H264 V246 Z" fill="url(#stone)" stroke="#3b281a" stroke-width="7" stroke-linejoin="round"/><path d="M140 246 V190 Q164 162 188 190 V246 Z" fill="#23160e"/>`
            : `<path d="M160 46 L252 80 V164 C252 232 210 274 160 294 C110 274 68 232 68 164 V80 Z" fill="#214d94" stroke="url(#gold)" stroke-width="11" stroke-linejoin="round"/><path d="M110 170 L146 208 L216 118" fill="none" stroke="#f7e5b0" stroke-width="16" stroke-linecap="round" stroke-linejoin="round"/>`;

  return {
    body: `
      <circle cx="160" cy="160" r="144" fill="#20150e" stroke="url(#gold)" stroke-width="12" filter="url(#shadow)"/>
      <circle cx="160" cy="160" r="128" fill="none" stroke="#c89a40" stroke-width="2" stroke-dasharray="4 6" opacity="0.55"/>
      ${shape}
    `,
  };
}

// ---------- 8. TEXTURE SWATCHES (512x512) ----------

function buildParchment() {
  const rng = mulberry32(7001);
  const fibers = Array.from({ length: 34 }, () => {
    const x = rng() * 512;
    const y = rng() * 512;
    const dx = 40 + rng() * 140;
    const dy = (rng() - 0.5) * 28;
    return `<path d="M${f(x)} ${f(y)} Q${f(x + dx * 0.5)} ${f(y + dy)} ${f(x + dx)} ${f(y)}" fill="none" stroke="#a68452" stroke-width="${f(0.8 + rng() * 1.6)}" opacity="${f(0.08 + rng() * 0.14)}"/>`;
  }).join('');
  return {
    body: `
      <rect width="512" height="512" fill="#e8d6ad"/>
      <radialGradient id="pVign" cx="50%" cy="50%" r="68%"><stop offset="55%" stop-color="#e8d6ad" stop-opacity="0"/><stop offset="100%" stop-color="#9b7949" stop-opacity="0.28"/></radialGradient>
      ${fibers}
      <rect width="512" height="512" fill="url(#pVign)"/>
      <rect width="512" height="512" filter="url(#grain)" opacity="0.28"/>
    `,
  };
}

function buildDarkWood() {
  const rng = mulberry32(7002);
  const planks = [0, 128, 256, 384].map((y) => `<line x1="0" y1="${y}" x2="512" y2="${y}" stroke="#120b07" stroke-width="3" opacity="0.72"/>`).join('');
  const grain = Array.from({ length: 28 }, (_, i) => {
    const y = i * 18 + rng() * 8;
    const wave = (rng() - 0.5) * 22;
    return `<path d="M0 ${f(y)} Q170 ${f(y + wave)} 340 ${f(y - wave * 0.5)} T512 ${f(y)}" fill="none" stroke="${i % 2 ? '#4f321e' : '#1b110b'}" stroke-width="${f(1.5 + rng() * 2.5)}" opacity="${f(0.18 + rng() * 0.2)}"/>`;
  }).join('');
  return {
    body: `
      <rect width="512" height="512" fill="#271911"/>
      ${grain}
      ${planks}
      <rect width="512" height="512" filter="url(#grain)" opacity="0.22"/>
    `,
  };
}

// ---------- RUN GENERATION ----------

// `--atlas` regenerates the painted relief, fields and castle artwork only.
const ATLAS_ONLY = process.argv.includes('--atlas');
const COURT_ONLY = process.argv.includes('--court');
const manifestPath = path.join(ROOT, 'manifest.json');
const assets = [];

if (!ATLAS_ONLY) {
  for (const cfg of CHARACTER_CONFIGS) {
    for (const outfit of [null, ...OUTFIT_OVERRIDES]) {
      const { defs, figure } = buildPortrait(cfg, outfit);
      const name = `${cfg.id}${outfit ? `-${outfit.id}` : ''}`;
      assets.push(await render(`court-rulers/${name}.webp`, 512, 640, figure, { defs, quality: 58 }));
    }
  }
}

if (!COURT_ONLY) {
if (!ATLAS_ONLY) {
  const royalCourt = buildRoyalCourt();
  assets.push(await render('backgrounds/royal-court.webp', 1920, 1080, royalCourt.body, { defs: royalCourt.defs, flatten: '#110b08', quality: 90 }));

  const authCastle = buildAuthCastle();
  assets.push(await render('backgrounds/auth-castle.webp', 1600, 1000, authCastle.body, { defs: authCastle.defs, flatten: '#0c1320', quality: 89 }));
}

const reliefPath = 'environment/terrain-relief.webp';
const { width, height, size: bytes } = await paintAtlasRelief(path.join(ROOT, reliefPath));
assets.push({ rel: reliefPath, width, height, bytes,
  attribution: 'Terrain Tiles (Mapzen/Tilezen). Produced using Copernicus data and information funded by the European Union – EU-DEM layers. SRTM and GMTED2010 data courtesy of the U.S. Geological Survey.',
  source: 'https://registry.opendata.aws/terrain-tiles/' });

for (const [name, build] of AGRICULTURE_SPRITES) {
  const sprite = build();
  assets.push(await render(`environment/agriculture/${name}.webp`, 192, 108, sprite.body, { defs: sprite.defs ?? '' }));
}

for (const [name, color, dark, highlight] of CASTLE_PALETTE) {
  const castle = buildCastle(name, color, dark, highlight);
  assets.push(await render(`buildings/castle-${name}.webp`, 420, 360, castle.body, { defs: castle.defs }));
}

if (!ATLAS_ONLY) {
  // The Cole paintings are public-domain source material kept outside the shipped asset directory.
  // Crop first, then grade the palette to the game's dusk lighting and export WebP.
  for (const [source, rel, width, height, night] of [
    ['cole-the-past.jpg', 'backgrounds/painted-court.webp', 1920, 1080, false],
    ['cole-the-present.jpg', 'backgrounds/painted-gates.webp', 1600, 1000, true],
  ]) {
    const target = path.join(ROOT, rel);
    await sharp(path.resolve('data/art', source))
      .resize(width, height, { fit: 'cover', position: 'centre' })
      .modulate({ saturation: night ? .74 : .95, brightness: night ? .72 : .94 })
      .webp({ quality: 88, effort: 6 }).toFile(target);
    assets.push({ rel, width, height, bytes: (await fs.stat(target)).size });
  }

  // Base hero portraits (6) + alternate outfit variants (6 × 3 = 18) named portraits/<characterId>-<outfitId>.webp
  for (const cfg of CHARACTER_CONFIGS) {
    const base = buildPortrait(cfg, null);
    assets.push(await render(`portraits/${cfg.id}.webp`, 512, 640, base.body, { defs: base.defs, quality: 91 }));
    for (const outfit of OUTFIT_OVERRIDES) {
      const variant = buildPortrait(cfg, outfit);
      assets.push(await render(`portraits/${cfg.id}-${outfit.id}.webp`, 512, 640, variant.body, { defs: variant.defs, quality: 90 }));
    }
  }

  const crest = buildRoyalCrest();
  assets.push(await render('ui/royal-crest.webp', 320, 360, crest.body));

  for (const symbol of ['crown', 'scroll', 'book', 'sword', 'castle', 'shield']) {
    const ach = buildAchievement(symbol);
    assets.push(await render(`achievements/${symbol}.webp`, 320, 320, ach.body));
  }

  const parch = buildParchment();
  assets.push(await render('textures/parchment.webp', 512, 512, parch.body, { flatten: '#e8d6ad', quality: 84 }));

  const wood = buildDarkWood();
  assets.push(await render('textures/dark-wood.webp', 512, 512, wood.body, { flatten: '#271911', quality: 84 }));
}
}

let manifest = assets;
if (ATLAS_ONLY) {
  const previous = JSON.parse(await fs.readFile(manifestPath, 'utf8'));
  const isAtlas = ({ rel }) => rel.startsWith('environment/') || rel.startsWith('buildings/') || rel.startsWith('landmarks/');
  const index = previous.findIndex(isAtlas);
  manifest = previous.filter((entry) => !isAtlas(entry));
  manifest.splice(index < 0 ? manifest.length : index, 0, ...assets);
}
if (COURT_ONLY) {
  const previous = JSON.parse(await fs.readFile(manifestPath, 'utf8'));
  manifest = [...assets, ...previous.filter(({ rel }) => !rel.startsWith('court-rulers/'))];
}

const totalBytes = manifest.reduce((sum, a) => sum + a.bytes, 0);
await fs.writeFile(manifestPath, JSON.stringify(manifest, null, 2));
console.log(`Generated ${assets.length} original BULGARIUM art assets (${(totalBytes / 1024).toFixed(1)} KiB catalog) in ${ROOT}`);
