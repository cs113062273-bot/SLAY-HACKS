// Drawn in the plane of the manuscript. Use faceted lacquer and wood highlights on the pencil.
export function Desk() {
  return <div className="desk-tools" aria-hidden="true">
    <svg className="clip" viewBox="0 0 46 124">
      <defs>
        <linearGradient id="wire" x2="1" y2=".14">
          <stop stopColor="#6b5c4c"/><stop offset=".18" stopColor="#f4e6c8"/><stop offset=".45" stopColor="#9e8165"/>
          <stop offset=".62" stopColor="#ffeac0"/><stop offset="1" stopColor="#907257"/>
        </linearGradient>
      </defs>
      <g fill="none" strokeLinecap="round">
        <path id="loop" d="M5 26v-4c0-24 35-24 35 0v77c0 25-29 25-29 1V33c0-15 20-15 20 0v51" />
        <use href="#loop" stroke="#79624b" strokeWidth="5"/>
        <use href="#loop" stroke="url(#wire)" style={{ strokeWidth: 2.8 }} transform="translate(-.5 -.8)"/>
      </g>
    </svg>
    <svg className="pencil" viewBox="0 0 600 36" fill="none">
      <defs>
        <linearGradient id="walnut" x2="0" y2="1">
          <stop stopColor="#ae7545"/><stop offset=".15" stopColor="#e6bd8e"/><stop offset=".33" stopColor="#ffe1af"/>
          <stop offset=".57" stopColor="#e8b586"/><stop offset=".9" stopColor="#aa7244"/><stop offset="1" stopColor="#76462f"/>
        </linearGradient>
        <linearGradient id="foil" x2="0" y2="1">
          <stop stopColor="#765031"/><stop offset=".13" stopColor="#ffd990"/><stop offset=".19" stopColor="#b88b58"/>
          <stop offset=".28" stopColor="#fff1bc"/><stop offset=".48" stopColor="#daaa69"/><stop offset=".7" stopColor="#86603b"/>
          <stop offset=".86" stopColor="#c79555"/><stop offset="1" stopColor="#674225"/>
        </linearGradient>
        <linearGradient id="lacquer" x2="0" y2="1">
          <stop stopColor="#be2d1b"/><stop offset=".12" stopColor="#fd6952"/><stop offset=".24" stopColor="#ef4231"/>
          <stop offset=".27" stopColor="#ff7159"/><stop offset=".3" stopColor="#db261c"/><stop offset=".68" stopColor="#b71812"/>
          <stop offset=".71" stopColor="#94120d"/><stop offset=".94" stopColor="#730f10"/><stop offset="1" stopColor="#4a0709"/>
        </linearGradient>
      </defs>
      <path fill="url(#walnut)" d="M2 17 93 2h20v32H93L2 19Z"/>
      <path d="m24 14 64-9M31 21l68 6M58 18l31-1M68 24l30 6M53 15l36-6" stroke="#ae794c" strokeWidth=".7" opacity=".55"/>
      <path d="M1 17 28 12.7Q36 18 28 23L1 19Z" fill="url(#lacquer)"/>
      <path d="M93 2H591q7 0 7 6v20q0 6-7 6H93q-19-3-12-8-24-7 0-15-7-6 12-9Z" fill="url(#lacquer)"/>
      <path d="M88 10h490" stroke="#ffad8b" opacity=".5"/>
      <path d="M542 2h5v32h-5zM551 2h2v32h-2zM579 2h4v32h-4z" fill="url(#foil)"/>
      <text x="363" y="20.5" fontSize="10" letterSpacing="4.2" fontFamily="Georgia, serif" fontWeight="bold" fill="#ffe5aa">BIBWARDEN</text>
      <path d="M486 17h35m-193 0h20" stroke="#efbe73" />
    </svg>
  </div>;
}
