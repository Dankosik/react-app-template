import type { Print } from './collection';

const cream = '#fff2d6';
const ink = '#202226';

const compositions = {
  solar: (
    <>
      <rect width="400" height="300" fill="#efe2c6" />
      <circle cx="200" cy="147" r="118" fill="#fd4c24" />
      {Array.from({ length: 19 }, (_, i) => (
        <path
          key={String(i * 9)}
          transform={`translate(0 ${i * 9})`}
          d="M-25 151C75 125 142 246 245 207S358 115 436 149"
          fill="none"
          stroke={ink}
          strokeWidth="5.6"
        />
      ))}
    </>
  ),
  flow: (
    <>
      <rect width="400" height="300" fill="#244cd5" />
      {Array.from({ length: 12 }, (_, i) => (
        <g key={String(16 * i)} fill="none" stroke={cream} strokeWidth="8">
          <path d={`M${8 + i * 16} 305V145a${192 - i * 16} ${192 - i * 16} 0 0 1 ${384 - i * 32} 0`} />
          <path d={`M${392 - i * 16} 143v24a${16 + i * 16} ${16 + i * 16} 0 0 0 ${32 + i * 32} 0`} />
        </g>
      ))}
    </>
  ),
  fold: (
    <>
      <rect width="400" height="300" fill="#d2bce9" />
      {Array.from({ length: 16 }, (_, i) => (
        <path
          key={String(22.5 * i)}
          transform={`rotate(${i * 22.5} 200 150)`}
          fill="#2c1f35"
          d="M200 150 280 42Q295 54 304 66Z"
        />
      ))}
      <circle cx="200" cy="150" r="34" fill="#fc6036" />
    </>
  ),
  leaf: (
    <>
      <rect width="400" height="300" fill="#244735" />
      <path
        d="M202 320Q210 211 155 102M196 247Q218 156 288 74M183 206Q134 158 85 146"
        stroke="#d8e986"
        strokeWidth="4"
        fill="none"
      />
      <path
        fill="#d8e986"
        d="M164 131Q52 123 61 -28Q184 -11 164 131M204 224Q174 84 342 37Q373 160 204 224M165 220Q35 289 -18 109Q91 98 165 220M226 301Q266 184 417 183Q405 332 226 301"
      />
      <path
        fill="#a8bf52"
        d="M164 131 61 -28Q184 -11 164 131M204 224 342 37Q373 160 204 224M165 220 -18 109Q91 98 165 220M226 301 417 183Q405 332 226 301"
      />
      <circle cx="227" cy="44" r="31" fill="#ff8758" />
    </>
  ),
  offset: (
    <>
      <rect width="400" height="300" fill="#f3b4af" />
      <g transform="rotate(-27 200 150)">
        <rect x="87" y="-120" width="112" height="348" rx="56" fill="#bf3024" />
        <rect x="201" y="72" width="112" height="348" rx="56" fill="#bf3024" />
        <circle cx="143" cy="293" r="55" fill={cream} />
        <circle cx="257" cy="7" r="55" fill={cream} />
        <circle cx="143" cy="172" r="28" fill="#453342" />
        <circle cx="257" cy="128" r="28" fill="#453342" />
      </g>
    </>
  ),
  hills: (
    <>
      <rect width="400" height="300" fill="#bdcede" />
      <circle cx="275" cy="84" r="49" fill="#fff5ce" />
      <path fill="#708eae" d="M0 204 86 137 124 142 192 75 225 124 268 146 352 115 400 151V300H0Z" />
      <path fill="#355979" d="M0 160 91 185 144 158 186 172 214 176 284 140 400 102V300H0Z" />
      <path fill="#172f47" d="M0 112 78 151 202 201 275 208 400 242V300H0Z" />
      <path fill="#ed9767" d="M0 289 96 266 226 247 277 219 400 195V300H0Z" />
    </>
  ),
  tile: (
    <>
      <rect width="400" height="300" fill="#ece3c8" />
      {Array.from({ length: 12 }, (_, i) => (
        <g key={String(i * 100)} transform={`translate(${(i % 4) * 100} ${Math.floor(i / 4) * 100})`}>
          <path
            fill={i % 3 === 0 ? '#006661' : '#232725'}
            transform={`rotate(${[0, 90, 270, 180, 270, 0, 180, 90, 90, 180, 0, 270][i]} 50 50)`}
            d="M0 0A100 100 0 0 1 100 100H0Z"
          />
          <circle cx="50" cy="50" r="18" fill={i === 5 ? '#ff602b' : '#ece3c8'} />
        </g>
      ))}
    </>
  ),
  beam: (
    <>
      <rect width="400" height="300" fill="#f1ad32" />
      {Array.from({ length: 36 }, (_, i) => (
        <path
          key={String(i * 10)}
          fill="#fff0bd"
          transform={`rotate(${i * 10} 200 210)`}
          d="M200 210 182 -142H220Z"
        />
      ))}
      <circle cx="200" cy="210" r="114" fill="#d4451d" />
      <path fill="#572e26" d="M0 232Q112 212 198 254Q300 190 400 203V300H0Z" />
    </>
  ),
};

export function Artwork({ art }: { art: Print['art'] }) {
  return (
    <span className="artwork" aria-hidden="true">
      <svg viewBox="0 0 400 300" focusable="false" aria-hidden="true">
        {compositions[art]}
      </svg>
    </span>
  );
}
