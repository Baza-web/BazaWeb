// The GemLog OS logo: one of a family, each an object cut like a gem on the same two lines (chosen by
// the owner on 25 Dec 2026). The lettering is drawn, so no font has to load. Plain colours only: a
// gradient shared by name goes missing when the first copy on the page is hidden.
export function GemlogMark({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" style={{ flex: "none" }}>
      <path d="M5 15L14.5 5L16 15Z" fill="#7aa1f5" stroke="#7aa1f5" strokeWidth=".35" strokeLinejoin="round"/>
      <path d="M14.5 5L24 5L16 15Z" fill="#aac3f9" stroke="#aac3f9" strokeWidth=".35" strokeLinejoin="round"/>
      <path d="M24 5L16 15L32 15Z" fill="#d0defb" stroke="#d0defb" strokeWidth=".35" strokeLinejoin="round"/>
      <path d="M24 5L33.5 5L32 15Z" fill="#4b80f1" stroke="#4b80f1" strokeWidth=".35" strokeLinejoin="round"/>
      <path d="M33.5 5L43 15L32 15Z" fill="#274fa5" stroke="#274fa5" strokeWidth=".35" strokeLinejoin="round"/>
      <path d="M5 15L16 15L24 33Z" fill="#4b80f1" stroke="#4b80f1" strokeWidth=".35" strokeLinejoin="round"/>
      <path d="M16 15L24 15L24 33Z" fill="#aac3f9" stroke="#aac3f9" strokeWidth=".35" strokeLinejoin="round"/>
      <path d="M24 15L32 15L24 33Z" fill="#3566d0" stroke="#3566d0" strokeWidth=".35" strokeLinejoin="round"/>
      <path d="M32 15L43 15L24 33Z" fill="#1c3978" stroke="#1c3978" strokeWidth=".35" strokeLinejoin="round"/>
      <path d="M3 37.5h42" stroke="#7aa1f5" strokeWidth="3.2" strokeLinecap="round"/>
      <path d="M15 42.5h18" stroke="#274fa5" strokeWidth="2.4" strokeLinecap="round"/>
    </svg>
  );
}

/** The same sign in the one colour of the text around it, for a coloured ground where its blues would be lost. */
const FACETS: [string, number][] = [
  ["M5 15L14.5 5L16 15Z", 0.6],
  ["M14.5 5L24 5L16 15Z", 0.8],
  ["M24 5L16 15L32 15Z", 1],
  ["M24 5L33.5 5L32 15Z", 0.48],
  ["M33.5 5L43 15L32 15Z", 0.3],
  ["M5 15L16 15L24 33Z", 0.48],
  ["M16 15L24 15L24 33Z", 0.8],
  ["M24 15L32 15L24 33Z", 0.4],
  ["M32 15L43 15L24 33Z", 0.2],
];
export function GemlogMarkPlain({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" style={{ flex: "none" }} fill="currentColor" stroke="currentColor" strokeLinecap="round">
      {FACETS.map(([d, opacity]) => <path key={d} d={d} opacity={opacity} stroke="none" />)}
      <path d="M3 37.5h42" strokeWidth="3.2" />
      <path d="M15 42.5h18" strokeWidth="2.4" opacity=".6" />
    </svg>
  );
}

/** The sign with the name. The name takes the colour of the text around it; `light` is for white pages, `plain` for a coloured ground. */
export function GemlogLogo({ size = 40, light = false, plain = false, market = false }: { size?: number; light?: boolean; plain?: boolean; /** The public marketplace, not the system. */ market?: boolean }) {
  const accent = plain ? "currentColor" : light ? "#274fa5" : "#7aa1f5";
  return (
    <span role="img" aria-label={market ? "GemLog Marketplace" : "GemLog OS"} style={{ display: "inline-flex", alignItems: "center", gap: size * 0.24, maxWidth: "100%" }}>
      {plain ? <GemlogMarkPlain size={size} /> : <GemlogMark size={size} />}
      <svg viewBox={market ? "0 0 440 118" : "0 0 606 84"} height={size * (market ? 0.86 : 0.6)} aria-hidden="true" style={{ display: "block", width: "auto", maxWidth: "100%" }}>
        <path d="M42 67Q33 67 26 65Q20 62 15 58Q10 53 7 48Q5 42 5 35Q5 28 8 22Q11 16 16 12Q21 7 28 5Q36 2 44 2Q49 2 53 3Q58 4 61 5Q62 6 62 6Q63 6 63 7L64 21Q64 22 64 22Q63 22 63 21Q62 20 60 17Q59 14 56 11Q53 8 49 6Q45 4 40 4Q34 4 28 8Q23 11 20 18Q17 24 17 33Q17 40 19 46Q21 52 25 56Q29 61 34 63Q39 66 45 66Q48 66 51 65Q53 64 54 61Q55 58 55 53Q55 49 55 46Q54 44 52 43Q50 43 45 43Q44 43 44 42Q44 41 45 41Q52 42 58 42Q63 42 69 41Q70 41 70 42Q70 43 69 43Q68 43 67 43Q66 44 66 47Q66 49 66 54Q66 58 66 59Q66 61 66 62Q66 62 66 63Q66 64 66 64Q66 64 65 64Q60 66 54 66Q48 67 42 67ZM125 66H81Q81 66 81 65Q81 65 81 65Q84 65 86 64Q87 64 88 62Q88 61 88 58V12Q88 9 88 7Q87 6 86 5Q84 5 81 5Q81 5 81 4Q81 4 81 4H124Q125 4 125 4L125 18Q125 18 124 18Q124 18 124 18Q122 12 118 9Q114 6 108 6H105Q103 6 102 7Q101 8 100 9Q99 10 99 12V58Q99 59 100 61Q100 62 101 63Q102 63 104 63H107Q115 63 120 60Q125 57 127 50Q127 50 127 50Q128 50 128 50Q128 53 127 57Q127 61 127 64Q127 66 125 66ZM120 44Q120 40 117 37Q114 35 108 35H94V32H108Q114 32 117 30Q120 28 120 24Q120 24 120 24Q121 24 121 24Q121 28 121 30Q121 32 121 34Q121 36 121 38Q121 41 121 44Q121 44 120 44Q120 44 120 44ZM148 53 149 6 152 6 151 53Q151 59 153 62Q155 65 159 65Q160 65 160 65Q160 66 159 66Q157 66 155 66Q152 66 150 66Q146 66 144 66Q141 66 139 66Q139 66 139 65Q139 65 139 65Q143 65 146 62Q148 59 148 53ZM220 65Q220 65 220 65Q220 66 220 66Q217 66 214 66Q210 66 207 66Q203 66 200 66Q197 66 194 66Q194 66 194 65Q194 65 194 65Q199 65 200 64Q202 62 201 58L199 14L204 6L178 65Q178 66 178 66Q177 66 177 65L149 12Q145 5 140 5Q139 5 139 4Q139 4 140 4Q142 4 144 4Q146 4 148 4Q151 4 153 4Q154 4 156 4Q157 4 158 4Q158 6 160 9L183 51L178 60L201 6Q202 5 202 4Q203 4 204 4Q205 4 206 4Q207 4 209 4Q212 4 214 4Q216 4 219 4Q219 4 219 4Q219 5 219 5Q214 5 212 7Q210 8 210 12L212 58Q212 61 213 62Q214 64 215 64Q217 65 220 65ZM247 12V58Q247 60 248 61Q248 62 249 63Q251 63 253 63H256Q264 63 270 59Q276 55 278 48Q278 48 278 48Q279 48 279 48Q278 51 278 56Q278 61 278 64Q278 66 276 66H229Q229 66 229 65Q229 65 229 65Q232 65 234 64Q235 64 236 62Q236 61 236 58V12Q236 9 236 7Q235 6 234 5Q232 5 229 5Q229 5 229 4Q229 4 229 4Q231 4 235 4Q238 4 242 4Q246 4 249 4Q252 4 254 4Q255 4 255 4Q255 5 254 5Q251 5 250 5Q248 6 248 7Q247 9 247 12ZM321 67Q314 67 308 65Q302 62 298 58Q294 53 292 47Q289 41 289 35Q289 27 293 21Q296 14 301 10Q306 6 312 4Q318 2 325 2Q332 2 338 5Q344 8 348 12Q352 17 354 22Q356 28 356 34Q356 41 353 47Q351 53 346 58Q341 62 335 65Q328 67 321 67ZM324 65Q330 65 334 62Q339 58 341 52Q344 46 344 37Q344 28 341 21Q338 13 333 9Q328 5 321 5Q312 5 307 12Q302 19 302 31Q302 38 303 45Q305 51 308 55Q311 60 315 62Q320 65 324 65ZM407 67Q398 67 392 65Q385 62 380 58Q375 53 372 48Q370 42 370 35Q370 28 373 22Q376 16 381 12Q386 7 394 5Q401 2 409 2Q414 2 418 3Q423 4 426 5Q427 6 428 6Q428 6 428 7L429 21Q429 22 429 22Q428 22 428 21Q427 20 425 17Q424 14 421 11Q418 8 414 6Q410 4 405 4Q399 4 394 8Q388 11 385 18Q382 24 382 33Q382 40 384 46Q386 52 390 56Q394 61 399 63Q404 66 410 66Q414 66 416 65Q418 64 419 61Q420 58 420 53Q420 49 420 46Q419 44 417 43Q415 43 410 43Q410 43 410 42Q410 41 410 41Q417 42 423 42Q428 42 434 41Q435 41 435 42Q435 43 434 43Q433 43 432 43Q431 44 431 47Q431 49 431 54Q431 58 431 59Q431 61 431 62Q432 62 432 63Q432 64 431 64Q431 64 430 64Q425 66 419 66Q413 67 407 67Z" fill="currentColor"/>
        {market ? (
          <text x="7" y="112" textLength="424" fontSize="37" fontWeight="600" fill="currentColor" style={{ fontFamily: "inherit" }}>MARKETPLACE</text>
        ) : (
          <path d="M506 67Q499 67 493 65Q487 62 483 58Q479 53 477 47Q474 41 474 35Q474 27 478 21Q481 14 486 10Q491 6 497 4Q504 2 510 2Q517 2 523 5Q529 8 533 12Q537 17 539 22Q541 28 541 34Q541 41 538 47Q536 53 531 58Q526 62 520 65Q513 67 506 67ZM510 65Q515 65 520 62Q524 58 526 52Q529 46 529 37Q529 28 526 21Q523 13 518 9Q513 5 506 5Q497 5 492 12Q487 19 487 31Q487 38 488 45Q490 51 493 55Q496 60 500 62Q505 65 510 65ZM568 14Q568 17 570 20Q572 23 575 25Q578 28 581 30Q585 32 589 35Q592 38 594 41Q596 45 596 49Q596 55 594 59Q591 63 586 65Q581 67 575 67Q572 67 569 67Q565 66 563 65Q560 64 559 63Q558 63 558 63Q558 62 558 61L558 45Q558 45 558 45Q559 45 559 45Q560 48 562 52Q564 55 566 58Q568 61 571 63Q574 65 578 65Q580 65 582 64Q584 63 585 61Q587 59 587 55Q587 50 585 47Q582 44 579 41Q576 39 572 36Q569 34 566 32Q562 29 560 26Q558 23 558 18Q558 13 562 9Q565 6 570 4Q574 2 579 2Q583 2 587 3Q590 4 592 5Q593 5 594 6Q594 6 594 7V21Q594 22 593 22Q593 22 593 22Q592 20 591 18Q590 15 588 12Q586 9 584 7Q581 5 577 5Q574 5 572 6Q570 7 569 9Q568 10 568 14Z" fill={accent}/>
        )}
      </svg>
    </span>
  );
}
