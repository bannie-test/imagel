// Spinning top, drawn as line art. The bands slide sideways to read as spin.
export const topSVG = (cls = '') => `
<svg class="top ${cls}" viewBox="0 0 64 64" aria-hidden="true">
  <defs><clipPath id="tb"><path d="M10 27 Q32 15 54 27 Q51 41 32 58 Q13 41 10 27Z"/></clipPath></defs>
  <g class="top-body">
    <line x1="32" y1="3" x2="32" y2="20" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>
    <path d="M10 27 Q32 15 54 27 Q51 41 32 58 Q13 41 10 27Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>
    <g clip-path="url(#tb)" class="top-bands" stroke="currentColor" stroke-width="1" opacity=".55">
      <path d="M2 30 Q4 44 6 58 M14 30 Q16 44 18 58 M26 30 Q28 44 30 58 M38 30 Q40 44 42 58 M50 30 Q52 44 54 58 M62 30 Q64 44 66 58 M74 30 Q76 44 78 58" fill="none"/>
    </g>
    <path d="M10 27 Q32 35 54 27" fill="none" stroke="currentColor" stroke-width="1.2" opacity=".7"/>
  </g>
  <ellipse cx="32" cy="61" rx="9" ry="1.4" fill="currentColor" opacity=".25"/>
</svg>`;
