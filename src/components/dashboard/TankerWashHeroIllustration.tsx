import React from "react";

interface TankerWashHeroIllustrationProps {
  className?: string;
}

export default function TankerWashHeroIllustration({
  className = "dashboard-hero__illustration",
}: TankerWashHeroIllustrationProps) {
  return (
    <div className={`tanker-hero-stage ${className}`} role="img" aria-label="Animated tanker truck inside wash bay">
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 460 190"
        fill="none"
        className="tanker-hero-svg"
      >
        <defs>
          {/* Cylindrical Stainless Steel Barrel Gradient */}
          <linearGradient id="tanker-steel" x1="0" y1="54" x2="0" y2="128" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="18%" stopColor="#E6FAFE" />
            <stop offset="50%" stopColor="#9EDCE8" />
            <stop offset="82%" stopColor="#4CA9BF" />
            <stop offset="100%" stopColor="#1D647D" />
          </linearGradient>

          {/* Cab Body Gradient */}
          <linearGradient id="tanker-cab" x1="316" y1="74" x2="404" y2="140" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="55%" stopColor="#DDF4FA" />
            <stop offset="100%" stopColor="#77C3D8" />
          </linearGradient>

          {/* Cab Windshield Gradient */}
          <linearGradient id="tanker-glass" x1="335" y1="84" x2="390" y2="112" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#0E4A60" />
            <stop offset="100%" stopColor="#1D7B99" />
          </linearGradient>

          {/* Wash Bay Arch Gradient */}
          <linearGradient id="wash-arch" x1="115" y1="18" x2="335" y2="148" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#0F766E" stopOpacity="0.28" />
            <stop offset="50%" stopColor="#14B8A6" stopOpacity="0.48" />
            <stop offset="100%" stopColor="#0F766E" stopOpacity="0.28" />
          </linearGradient>

          {/* Overhead Water Jet Spray Gradient */}
          <linearGradient id="spray-cone" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.72" />
            <stop offset="60%" stopColor="#2DD4BF" stopOpacity="0.32" />
            <stop offset="100%" stopColor="#E0F2FE" stopOpacity="0" />
          </linearGradient>

          {/* Flowing Floor Water Wave */}
          <linearGradient id="floor-water" x1="20" y1="154" x2="440" y2="176" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.06" />
            <stop offset="30%" stopColor="#0EA5A4" stopOpacity="0.34" />
            <stop offset="70%" stopColor="#38BDF8" stopOpacity="0.34" />
            <stop offset="100%" stopColor="#0EA5A4" stopOpacity="0.06" />
          </linearGradient>

          {/* Animated Glossy Sheen Sweep across Tank */}
          <linearGradient id="tank-sheen" x1="0" y1="0" x2="1" y2="0.2">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0" />
            <stop offset="45%" stopColor="#FFFFFF" stopOpacity="0.65" />
            <stop offset="55%" stopColor="#FFFFFF" stopOpacity="0.65" />
            <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
          </linearGradient>

          {/* Headlight Beam Glow */}
          <linearGradient id="headlight-glow" x1="406" y1="126" x2="452" y2="132" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FDE047" stopOpacity="0.55" />
            <stop offset="100%" stopColor="#FDE047" stopOpacity="0" />
          </linearGradient>

          {/* Clip Path for Metallic Tank Barrel */}
          <clipPath id="tank-barrel-clip">
            <rect x="64" y="54" width="250" height="74" rx="28" />
          </clipPath>
        </defs>

        {/* === BACKGROUND: INDUSTRIAL WASH BAY GANTRY ARCH === */}
        <g className="tanker-wash-arch">
          <path
            d="M 110 156 V 34 C 110 21 121 14 134 14 H 316 C 329 14 340 21 340 34 V 156"
            stroke="url(#wash-arch)"
            strokeWidth="7"
            strokeLinecap="round"
          />
          <path
            d="M 118 156 V 37 C 118 28 125 22 134 22 H 316 C 325 22 332 28 332 37 V 156"
            stroke="#FFFFFF"
            strokeOpacity="0.55"
            strokeWidth="2"
            strokeLinecap="round"
          />
          {/* Overhead Spray Nozzle Mounts */}
          <rect x="150" y="12" width="14" height="8" rx="3" fill="#0F766E" opacity="0.65" />
          <rect x="218" y="12" width="14" height="8" rx="3" fill="#0F766E" opacity="0.65" />
          <rect x="286" y="12" width="14" height="8" rx="3" fill="#0F766E" opacity="0.65" />
        </g>

        {/* === OVERHEAD ANIMATED SPRAY JETS === */}
        <g className="tanker-spray-group">
          {/* Nozzle 1 Spray Cone */}
          <g className="tanker-spray-jet tanker-spray-jet--1">
            <polygon points="157,20 132,68 182,68" fill="url(#spray-cone)" />
            <line x1="157" y1="22" x2="143" y2="62" stroke="#38BDF8" strokeWidth="1.8" strokeDasharray="4 4" strokeLinecap="round" />
            <line x1="157" y1="22" x2="157" y2="64" stroke="#E0F2FE" strokeWidth="1.8" strokeDasharray="4 4" strokeLinecap="round" />
            <line x1="157" y1="22" x2="171" y2="62" stroke="#38BDF8" strokeWidth="1.8" strokeDasharray="4 4" strokeLinecap="round" />
          </g>

          {/* Nozzle 2 Spray Cone */}
          <g className="tanker-spray-jet tanker-spray-jet--2">
            <polygon points="225,20 198,68 252,68" fill="url(#spray-cone)" />
            <line x1="225" y1="22" x2="209" y2="62" stroke="#38BDF8" strokeWidth="1.8" strokeDasharray="4 4" strokeLinecap="round" />
            <line x1="225" y1="22" x2="225" y2="64" stroke="#E0F2FE" strokeWidth="1.8" strokeDasharray="4 4" strokeLinecap="round" />
            <line x1="225" y1="22" x2="241" y2="62" stroke="#38BDF8" strokeWidth="1.8" strokeDasharray="4 4" strokeLinecap="round" />
          </g>

          {/* Nozzle 3 Spray Cone */}
          <g className="tanker-spray-jet tanker-spray-jet--3">
            <polygon points="293,20 268,68 318,68" fill="url(#spray-cone)" />
            <line x1="293" y1="22" x2="279" y2="62" stroke="#38BDF8" strokeWidth="1.8" strokeDasharray="4 4" strokeLinecap="round" />
            <line x1="293" y1="22" x2="293" y2="64" stroke="#E0F2FE" strokeWidth="1.8" strokeDasharray="4 4" strokeLinecap="round" />
            <line x1="293" y1="22" x2="307" y2="62" stroke="#38BDF8" strokeWidth="1.8" strokeDasharray="4 4" strokeLinecap="round" />
          </g>
        </g>

        {/* === WASH BAY WATER BASE & FLOWING STREAM === */}
        <ellipse cx="235" cy="158" rx="190" ry="10" fill="#0F766E" fillOpacity="0.1" />
        <g className="tanker-water-stream">
          <path
            d="M 24 155 C 58 147, 86 160, 122 154 C 158 148, 186 161, 224 155 C 262 149, 290 161, 326 155 C 362 149, 394 160, 434 154 V 172 H 24 Z"
            fill="url(#floor-water)"
          />
          <path
            d="M 36 162 C 74 155, 102 167, 142 161 C 180 155, 212 166, 250 160 C 288 154, 320 166, 360 160 C 390 156, 412 162, 432 160"
            stroke="#14B8A6"
            strokeOpacity="0.5"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
        </g>

        {/* === ANIMATED TANKER TRUCK ASSEMBLY === */}
        <g className="tanker-truck-body">
          {/* Ground Shadow under Chassis */}
          <ellipse cx="236" cy="156" rx="164" ry="6" fill="#0B3242" fillOpacity="0.22" />

          {/* Heavy Chassis Frame */}
          <rect x="64" y="125" width="338" height="12" rx="3" fill="#10364B" />
          <rect x="198" y="129" width="70" height="10" rx="2" fill="#0B2636" stroke="#479BB1" strokeWidth="1" />
          {/* Side Equipment & Valve Controls */}
          <line x1="208" y1="134" x2="260" y2="134" stroke="#8BD5E3" strokeWidth="2" strokeDasharray="5 4" strokeLinecap="round" />
          {/* Rear Safety Bumper & Tail Light */}
          <rect x="52" y="119" width="18" height="14" rx="3" fill="#184C66" />
          <rect x="54" y="122" width="6" height="5" rx="1.5" fill="#F97316" />

          {/* Top Walkway & Manhole Domes */}
          <rect x="108" y="47" width="168" height="7" rx="3" fill="#174E68" />
          <rect x="122" y="43" width="22" height="7" rx="2" fill="#E0F7FA" stroke="#174E68" strokeWidth="2" />
          <rect x="180" y="43" width="22" height="7" rx="2" fill="#E0F7FA" stroke="#174E68" strokeWidth="2" />
          <rect x="238" y="43" width="22" height="7" rx="2" fill="#E0F7FA" stroke="#174E68" strokeWidth="2" />
          {/* Top Safety Handrail */}
          <path d="M 105 46 V 39 H 279 V 46" stroke="#174E68" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />

          {/* Cylindrical Stainless Steel Tanker Barrel */}
          <rect
            x="64"
            y="54"
            width="250"
            height="74"
            rx="28"
            fill="url(#tanker-steel)"
            stroke="#144963"
            strokeWidth="3.5"
          />

          {/* Tanker Baffle Rings & Stripes Clipped Inside Barrel */}
          <g clipPath="url(#tank-barrel-clip)">
            {/* Top Specular Gloss Reflection */}
            <path d="M 86 64 H 292" stroke="#FFFFFF" strokeOpacity="0.92" strokeWidth="5.5" strokeLinecap="round" />
            <path d="M 96 73 H 278" stroke="#FFFFFF" strokeOpacity="0.45" strokeWidth="2" strokeLinecap="round" />

            {/* Teal Brand Identity Waistband */}
            <rect x="64" y="88" width="250" height="11" fill="#0F766E" fillOpacity="0.22" />
            <line x1="64" y1="88" x2="314" y2="88" stroke="#0F766E" strokeOpacity="0.45" strokeWidth="1.5" />
            <line x1="64" y1="99" x2="314" y2="99" stroke="#14B8A6" strokeOpacity="0.6" strokeWidth="1.5" />

            {/* Vertical Structural Barrel Rings */}
            <path d="M 112 54 C 118 78, 118 104, 112 128" stroke="#368DA3" strokeWidth="2.2" strokeOpacity="0.6" />
            <path d="M 189 54 C 195 78, 195 104, 189 128" stroke="#368DA3" strokeWidth="2.2" strokeOpacity="0.6" />
            <path d="M 266 54 C 272 78, 272 104, 266 128" stroke="#368DA3" strokeWidth="2.2" strokeOpacity="0.6" />

            {/* Animated Glossy Shine Sweep */}
            <rect
              className="tanker-shine-beam"
              x="20"
              y="45"
              width="75"
              height="95"
              fill="url(#tank-sheen)"
            />
          </g>

          {/* Aerodynamic Tractor Cab */}
          <g>
            {/* Cab Roof Marker Light & Exhaust Stack */}
            <path d="M 320 75 V 58 L 325 53" stroke="#144963" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
            <rect x="342" y="69" width="14" height="5" rx="2" fill="#F59E0B" />

            {/* Main Cab Shell */}
            <path
              d="M 316 74 H 362 C 371 74 378 78 383 86 L 398 108 C 402 112 405 117 405 123 V 136 H 316 V 74 Z"
              fill="url(#tanker-cab)"
              stroke="#144963"
              strokeWidth="3.5"
              strokeLinejoin="round"
            />

            {/* Panoramic Tinted Windshield & Side Window */}
            <path
              d="M 358 82 H 368 L 389 109 H 358 V 82 Z"
              fill="url(#tanker-glass)"
              stroke="#E6FAFE"
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
            <rect
              x="324"
              y="82"
              width="27"
              height="27"
              rx="3"
              fill="url(#tanker-glass)"
              stroke="#E6FAFE"
              strokeWidth="1.5"
            />
            {/* Glass Diagonal Glint */}
            <path d="M 364 86 L 372 105" stroke="#FFFFFF" strokeOpacity="0.4" strokeWidth="2.5" strokeLinecap="round" />
            <path d="M 331 86 L 338 105" stroke="#FFFFFF" strokeOpacity="0.32" strokeWidth="2" strokeLinecap="round" />

            {/* Side Mirror */}
            <rect x="360" y="88" width="7" height="14" rx="2" fill="#0F2E3E" stroke="#BCEAF3" strokeWidth="1" />

            {/* Front Chrome Grille & Door Handle */}
            <rect x="339" y="115" width="9" height="3" rx="1.5" fill="#144963" />
            <path d="M 390 116 H 401 M 390 121 H 401 M 390 126 H 401" stroke="#144963" strokeWidth="2" strokeLinecap="round" />

            {/* Amber Headlight + Beam */}
            <rect x="398" y="122" width="8" height="9" rx="2" fill="#FBBF24" stroke="#144963" strokeWidth="1.5" />
            <polygon className="tanker-headlight-beam" points="406,122 454,116 454,137 406,131" fill="url(#headlight-glow)" />

            {/* Front Heavy Bumper */}
            <rect x="392" y="132" width="18" height="7" rx="3" fill="#D9F4F7" stroke="#144963" strokeWidth="2" />
          </g>

          {/* Heavy Tanker Wheel Fenders */}
          <path d="M 88 134 C 88 117 115 117 115 117 H 188 C 188 117 204 117 204 134" stroke="#0F766E" strokeWidth="3.5" strokeLinecap="round" fill="none" />
          <path d="M 343 136 C 343 118 393 118 393 136" stroke="#144963" strokeWidth="3.5" strokeLinecap="round" fill="none" />

          {/* === ROTATING / GLEAMING HEAVY WHEELS === */}
          {[
            { cx: 112, cy: 140, r: 17 },
            { cx: 162, cy: 140, r: 17 },
            { cx: 368, cy: 140, r: 16 },
          ].map((w, idx) => (
            <g key={idx} transform={`translate(${w.cx}, ${w.cy})`}>
              {/* Outer Tire */}
              <circle cx="0" cy="0" r={w.r} fill="#0F2B3C" stroke="#091D2A" strokeWidth="2" />
              {/* Inner Alloy Rim */}
              <circle cx="0" cy="0" r={w.r - 6} fill="#E0F7FA" />
              {/* Rotating Hub & Lug Bolts */}
              <g className="tanker-wheel-hub">
                <circle cx="0" cy="0" r="4.5" fill="#0F766E" />
                <circle cx="0" cy="-7" r="1.3" fill="#144963" />
                <circle cx="6.6" cy="-2.2" r="1.3" fill="#144963" />
                <circle cx="4.1" cy="5.7" r="1.3" fill="#144963" />
                <circle cx="-4.1" cy="5.7" r="1.3" fill="#144963" />
                <circle cx="-6.6" cy="-2.2" r="1.3" fill="#144963" />
              </g>
            </g>
          ))}
        </g>

        {/* === ANIMATED WATER SPLASHES & SOAP BUBBLES === */}
        <g className="tanker-splashes">
          {/* Rear Splash Arc */}
          <path
            className="tanker-splash-arc tanker-splash-arc--left"
            d="M 42 104 C 34 86, 40 68, 56 54 C 52 72, 54 88, 64 100 Z"
            fill="#38BDF8"
            fillOpacity="0.55"
          />
          {/* Side Mist Arc */}
          <path
            className="tanker-splash-arc tanker-splash-arc--right"
            d="M 408 106 C 418 90, 416 74, 402 60 C 406 76, 402 90, 392 100 Z"
            fill="#14B8A6"
            fillOpacity="0.48"
          />
        </g>

        {/* Rising Soap Foam Bubbles */}
        <g>
          <circle className="tanker-bubble tanker-bubble--1" cx="92" cy="70" r="5" fill="#FFFFFF" fillOpacity="0.8" stroke="#38BDF8" strokeWidth="1.5" />
          <circle className="tanker-bubble tanker-bubble--2" cx="145" cy="48" r="3.8" fill="#E0F7FA" fillOpacity="0.85" stroke="#14B8A6" strokeWidth="1.2" />
          <circle className="tanker-bubble tanker-bubble--3" cx="210" cy="52" r="5.5" fill="#FFFFFF" fillOpacity="0.8" stroke="#38BDF8" strokeWidth="1.5" />
          <circle className="tanker-bubble tanker-bubble--4" cx="272" cy="46" r="4" fill="#FFFFFF" fillOpacity="0.85" stroke="#14B8A6" strokeWidth="1.2" />
          <circle className="tanker-bubble tanker-bubble--5" cx="315" cy="74" r="4.5" fill="#E0F7FA" fillOpacity="0.8" stroke="#38BDF8" strokeWidth="1.4" />
        </g>

        {/* Crisp Cleanliness Sparkles */}
        <g>
          <path
            className="tanker-sparkle tanker-sparkle--1"
            d="M 134 62 L 136.5 68.5 L 143 71 L 136.5 73.5 L 134 80 L 131.5 73.5 L 125 71 L 131.5 68.5 Z"
            fill="#FFFFFF"
          />
          <path
            className="tanker-sparkle tanker-sparkle--2"
            d="M 248 59 L 250 64 L 255 66 L 250 68 L 248 73 L 246 68 L 241 66 L 246 64 Z"
            fill="#FFFFFF"
          />
          <path
            className="tanker-sparkle tanker-sparkle--3"
            d="M 380 86 L 381.8 90.2 L 386 92 L 381.8 93.8 L 380 98 L 378.2 93.8 L 374 92 L 378.2 90.2 Z"
            fill="#FFFFFF"
          />
        </g>
      </svg>
    </div>
  );
}
