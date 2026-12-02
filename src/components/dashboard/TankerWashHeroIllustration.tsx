import React, { useEffect, useState } from "react";

interface TankerWashHeroIllustrationProps {
  className?: string;
}

type TruckVariant = 0 | 1 | 2;

const TRUCK_NAMES = [
  "Stainless Chemical Tanker",
  "Industrial Cryo / Milk Tanker",
  "Heavy Fuel / Capsule Tanker",
];

function TruckSvg({ variant }: { variant: TruckVariant }) {
  const uid = `truck-v${variant}`;

  const palettes: Record<
    TruckVariant,
    {
      tankTop: string;
      tankMid: string;
      tankBottom: string;
      tankStroke: string;
      stripe: string;
      stripeBorder: string;
      cabTop: string;
      cabBottom: string;
      cabAccent: string;
      hubColor: string;
      glassStart: string;
      glassEnd: string;
      innerDirty: string;
    }
  > = {
    0: {
      tankTop: "#FFFFFF",
      tankMid: "#B6E8F2",
      tankBottom: "#256E87",
      tankStroke: "#144963",
      stripe: "#0F766E",
      stripeBorder: "#14B8A6",
      cabTop: "#FFFFFF",
      cabBottom: "#7EC7DC",
      cabAccent: "#0F766E",
      hubColor: "#0F766E",
      glassStart: "#0E4A60",
      glassEnd: "#1D7B99",
      innerDirty: "#7C4A21",
    },
    1: {
      tankTop: "#FFFFFF",
      tankMid: "#DBEAFE",
      tankBottom: "#1D4ED8",
      tankStroke: "#1E3A8A",
      stripe: "#1D4ED8",
      stripeBorder: "#60A5FA",
      cabTop: "#F8FAFC",
      cabBottom: "#3B82F6",
      cabAccent: "#1E40AF",
      hubColor: "#1D4ED8",
      glassStart: "#1E293B",
      glassEnd: "#2563EB",
      innerDirty: "#855E42",
    },
    2: {
      tankTop: "#FFFBEB",
      tankMid: "#FDE68A",
      tankBottom: "#B45309",
      tankStroke: "#78350F",
      stripe: "#B91C1C",
      stripeBorder: "#F59E0B",
      cabTop: "#FEF3C7",
      cabBottom: "#D97706",
      cabAccent: "#92400E",
      hubColor: "#B45309",
      glassStart: "#1C1917",
      glassEnd: "#44403C",
      innerDirty: "#451A03",
    },
  };

  const p = palettes[variant];

  const wheels =
    variant === 2
      ? [
        { cx: 52, cy: 76, r: 11 },
        { cx: 79, cy: 76, r: 11 },
        { cx: 106, cy: 76, r: 11 },
        { cx: 218, cy: 76, r: 10.5 },
      ]
      : [
        { cx: 58, cy: 76, r: 11.5 },
        { cx: 92, cy: 76, r: 11.5 },
        { cx: 214, cy: 76, r: 11 },
      ];

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 270 94"
      fill="none"
      className="tanker-truck-svg"
      aria-label={TRUCK_NAMES[variant]}
    >
      <defs>
        <linearGradient id={`${uid}-steel`} x1="0" y1="22" x2="0" y2="68" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={p.tankTop} />
          <stop offset="52%" stopColor={p.tankMid} />
          <stop offset="100%" stopColor={p.tankBottom} />
        </linearGradient>

        {/* Clean hollow stainless steel interior cavity gradient */}
        <linearGradient id={`${uid}-cavity`} x1="0" y1="27" x2="0" y2="61" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0F2C3D" />
          <stop offset="45%" stopColor="#1B5B73" />
          <stop offset="75%" stopColor="#BAE6FD" />
          <stop offset="100%" stopColor="#F0FDFA" />
        </linearGradient>

        <linearGradient id={`${uid}-cab`} x1="180" y1="30" x2="245" y2="75" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={p.cabTop} />
          <stop offset="100%" stopColor={p.cabBottom} />
        </linearGradient>

        <linearGradient id={`${uid}-glass`} x1="190" y1="36" x2="232" y2="56" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={p.glassStart} />
          <stop offset="100%" stopColor={p.glassEnd} />
        </linearGradient>

        <linearGradient id={`${uid}-sheen`} x1="0" y1="0" x2="1" y2="0.25">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0" />
          <stop offset="45%" stopColor="#FFFFFF" stopOpacity="0.78" />
          <stop offset="55%" stopColor="#FFFFFF" stopOpacity="0.78" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
        </linearGradient>

        <linearGradient id={`${uid}-beam`} x1="242" y1="64" x2="269" y2="68" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FDE047" stopOpacity="0.65" />
          <stop offset="100%" stopColor="#FDE047" stopOpacity="0" />
        </linearGradient>

        <clipPath id={`${uid}-barrel-clip`}>
          <rect
            x="24"
            y={variant === 1 ? 18 : 22}
            width="156"
            height={variant === 1 ? 48 : 44}
            rx={variant === 2 ? 22 : 18}
          />
        </clipPath>

        <clipPath id={`${uid}-cavity-clip`}>
          <rect x="40" y="27" width="124" height="33" rx="14" />
        </clipPath>
      </defs>

      {/* Soft ground shadow under truck */}
      <ellipse cx="134" cy="87" rx="112" ry="4" fill="#0B3242" fillOpacity="0.2" />

      {/* Chassis frame */}
      <rect x="24" y="65" width="214" height="8" rx="2.5" fill="#102F43" />
      <rect x="114" y="68" width="42" height="6" rx="1.5" fill="#091D2A" stroke="#64748B" strokeWidth="0.8" />
      <rect x="17" y="62" width="11" height="8" rx="2" fill="#1E293B" />
      <rect x="18" y="64" width="4" height="3.5" rx="1" fill="#F97316" />

      {/* Top Manholes / Walkway / Rear Ladder (Main Center Dome aligned at x=102!) */}
      {variant === 0 && (
        <>
          <rect x="52" y="17" width="102" height="5" rx="2" fill={p.tankStroke} />
          <rect x="62" y="14" width="14" height="5" rx="1.5" fill="#E0F7FA" stroke={p.tankStroke} strokeWidth="1.4" />
          {/* Center wash manhole neck at x=102 */}
          <rect x="95" y="14" width="14" height="7" rx="1.2" fill="#E0F7FA" stroke={p.tankStroke} strokeWidth="1.4" />
          <rect x="132" y="14" width="14" height="5" rx="1.5" fill="#E0F7FA" stroke={p.tankStroke} strokeWidth="1.4" />
          <path d="M 50 17 V 12 H 92 M 112 12 H 156 V 17" stroke={p.tankStroke} strokeWidth="1.5" strokeLinecap="round" />
        </>
      )}

      {variant === 1 && (
        <>
          <rect x="56" y="12" width="18" height="6" rx="2" fill="#EFF6FF" stroke={p.tankStroke} strokeWidth="1.4" />
          {/* Main manhole neck aligned at x=102 */}
          <rect x="94" y="12" width="16" height="6" rx="1.5" fill="#EFF6FF" stroke={p.tankStroke} strokeWidth="1.5" />
          <rect x="130" y="12" width="18" height="6" rx="2" fill="#EFF6FF" stroke={p.tankStroke} strokeWidth="1.4" />
          <path d="M 20 26 V 60 M 25 26 V 60 M 20 33 H 25 M 20 42 H 25 M 20 51 H 25" stroke={p.tankStroke} strokeWidth="1.5" />
        </>
      )}

      {variant === 2 && (
        <>
          {/* Pressurized dome aligned at x=102 */}
          <rect x="92" y="15" width="20" height="7" rx="2" fill="#FEF3C7" stroke={p.tankStroke} strokeWidth="1.6" />
          <path d="M 42 22 V 16 H 89 M 115 16 H 160 V 22" stroke="#78350F" strokeWidth="1.8" strokeLinecap="round" />
        </>
      )}

      {/* Animated Hinged Top Manhole Hatch Lid at x=102 (Flips open during 5s internal wash!) */}
      <g
        className="tanker-hatch-lid"
        style={{ transformOrigin: variant === 1 ? "94px 12px" : variant === 2 ? "92px 15px" : "95px 14px" }}
      >
        <rect
          x={variant === 1 ? 93 : variant === 2 ? 91 : 94}
          y={variant === 1 ? 10 : variant === 2 ? 13 : 12}
          width={variant === 2 ? 22 : 18}
          height="3.5"
          rx="1.5"
          fill="#0F766E"
          stroke="#FFFFFF"
          strokeWidth="0.9"
        />
      </g>

      {/* Main Tanker Barrel */}
      <rect
        x="24"
        y={variant === 1 ? 18 : 22}
        width="156"
        height={variant === 1 ? 48 : 44}
        rx={variant === 2 ? 22 : 18}
        fill={`url(#${uid}-steel)`}
        stroke={p.tankStroke}
        strokeWidth="2.4"
      />

      {/* Outer Barrel Details + Shine + Outer Soap Foam + Outer Dirt */}
      <g clipPath={`url(#${uid}-barrel-clip)`}>
        <path d="M 38 28 H 166" stroke="#FFFFFF" strokeOpacity="0.9" strokeWidth="3.5" strokeLinecap="round" />

        {variant === 0 && (
          <>
            <rect x="24" y="42" width="156" height="7" fill={p.stripe} fillOpacity="0.28" />
            <line x1="24" y1="42" x2="180" y2="42" stroke={p.stripeBorder} strokeWidth="1.2" />
            <line x1="24" y1="49" x2="180" y2="49" stroke={p.stripeBorder} strokeWidth="1.2" />
            <path d="M 56 22 C 60 36, 60 52, 56 66" stroke={p.tankStroke} strokeOpacity="0.35" strokeWidth="1.5" />
            <path d="M 102 22 C 106 36, 106 52, 102 66" stroke={p.tankStroke} strokeOpacity="0.35" strokeWidth="1.5" />
            <path d="M 148 22 C 152 36, 152 52, 148 66" stroke={p.tankStroke} strokeOpacity="0.35" strokeWidth="1.5" />
          </>
        )}

        {variant === 1 && (
          <>
            <path d="M 24 46 C 60 34, 118 56, 180 38 V 68 H 24 Z" fill={p.stripe} fillOpacity="0.24" />
            <path d="M 24 46 C 60 34, 118 56, 180 38" stroke={p.stripe} strokeWidth="2.2" fill="none" />
          </>
        )}

        {variant === 2 && (
          <>
            <rect x="24" y="40" width="156" height="8" fill={p.stripe} fillOpacity="0.72" />
            <rect x="24" y="48" width="156" height="3" fill="#FBBF24" />
            <path d="M 48 22 C 52 36, 52 52, 48 66" stroke="#78350F" strokeOpacity="0.55" strokeWidth="2.2" />
            <path d="M 154 22 C 158 36, 158 52, 154 66" stroke="#78350F" strokeOpacity="0.55" strokeWidth="2.2" />
          </>
        )}

        {/* Animated Glossy Shine Sweep */}
        <rect
          className="tanker-shine-sweep"
          x="0"
          y="12"
          width="48"
          height="64"
          fill={`url(#${uid}-sheen)`}
        />

        {/* Outer Soap Foam Bubbles */}
        <g className="tanker-foam-layer">
          <circle cx="48" cy="36" r="10" fill="#FFFFFF" fillOpacity="0.82" />
          <circle cx="66" cy="44" r="12" fill="#E0F7FA" fillOpacity="0.85" />
          <circle cx="88" cy="34" r="11" fill="#FFFFFF" fillOpacity="0.88" />
          <circle cx="110" cy="46" r="13" fill="#FFFFFF" fillOpacity="0.82" />
          <circle cx="132" cy="35" r="10" fill="#E0F7FA" fillOpacity="0.86" />
          <circle cx="154" cy="43" r="11" fill="#FFFFFF" fillOpacity="0.85" />
        </g>

        {/* Outer Dirty Mud Layer (washes off cleanly in 5s) */}
        <g className="tanker-dirt-layer">
          <rect x="20" y="16" width="164" height="54" fill="#5C442B" fillOpacity="0.32" />
          <path d="M 28 52 C 42 44, 54 58, 72 48 C 88 40, 102 56, 120 46 C 136 38, 152 54, 174 44 V 68 H 28 Z" fill="#6D4C2F" fillOpacity="0.78" />
          <ellipse cx="52" cy="38" rx="14" ry="5" fill="#785636" fillOpacity="0.65" transform="rotate(-8 52 38)" />
          <ellipse cx="105" cy="34" rx="16" ry="5.5" fill="#63452A" fillOpacity="0.68" transform="rotate(6 105 34)" />
          <ellipse cx="148" cy="40" rx="13" ry="4.5" fill="#785636" fillOpacity="0.62" transform="rotate(-10 148 40)" />
        </g>
      </g>

      {/* === INTERIOR TANK WASH CUTAWAY ("TANK ANDAR SE SAAF") ===
          Opens smoothly during the 5-second wash to show internal chemical/sludge residue
          being blasted clean by a 360-degree rotating spray nozzle inserted from the top manhole! */}
      <g className="tanker-inner-cutaway">
        <rect
          x="40"
          y="27"
          width="124"
          height="33"
          rx="14"
          fill={`url(#${uid}-cavity)`}
          stroke="#FFFFFF"
          strokeOpacity="0.9"
          strokeWidth="1.5"
        />

        <g clipPath={`url(#${uid}-cavity-clip)`}>
          {/* Inner Tank Wall Residue / Sludge (Dissolves to 0 during 5s wash!) */}
          <g className="tanker-inner-dirt">
            <rect x="40" y="27" width="124" height="33" fill={p.innerDirty} fillOpacity="0.48" />
            <path d="M 40 49 C 58 43, 74 54, 96 47 C 118 40, 138 53, 164 46 V 62 H 40 Z" fill={p.innerDirty} fillOpacity="0.86" />
            <ellipse cx="62" cy="36" rx="14" ry="4" fill={p.innerDirty} fillOpacity="0.72" />
            <ellipse cx="138" cy="37" rx="15" ry="4.5" fill={p.innerDirty} fillOpacity="0.72" />
          </g>

          {/* Lowered Internal Telescopic Pipe inside the Manhole Throat */}
          <rect x="100.5" y="18" width="3" height="24" fill="#E0F7FA" stroke="#0F766E" strokeWidth="0.7" />

          {/* 360-Degree Spinning Internal High-Pressure Spray Ball & Radial Jets */}
          <g className="tanker-inner-jets">
            <line x1="102" y1="42" x2="54" y2="33" stroke="#38BDF8" strokeWidth="1.8" strokeDasharray="3 3" strokeLinecap="round" />
            <line x1="102" y1="42" x2="52" y2="52" stroke="#E0F2FE" strokeWidth="1.8" strokeDasharray="3 3" strokeLinecap="round" />
            <line x1="102" y1="42" x2="72" y2="58" stroke="#38BDF8" strokeWidth="1.6" strokeDasharray="3 3" strokeLinecap="round" />
            <line x1="102" y1="42" x2="150" y2="33" stroke="#38BDF8" strokeWidth="1.8" strokeDasharray="3 3" strokeLinecap="round" />
            <line x1="102" y1="42" x2="152" y2="52" stroke="#E0F2FE" strokeWidth="1.8" strokeDasharray="3 3" strokeLinecap="round" />
            <line x1="102" y1="42" x2="132" y2="58" stroke="#38BDF8" strokeWidth="1.6" strokeDasharray="3 3" strokeLinecap="round" />
            <line x1="102" y1="42" x2="76" y2="29" stroke="#2DD4BF" strokeWidth="1.5" strokeDasharray="3 3" strokeLinecap="round" />
            <line x1="102" y1="42" x2="128" y2="29" stroke="#2DD4BF" strokeWidth="1.5" strokeDasharray="3 3" strokeLinecap="round" />
            {/* Swirl mist inside chamber */}
            <ellipse cx="102" cy="43" rx="46" ry="12" stroke="#38BDF8" strokeOpacity="0.45" strokeWidth="1.6" strokeDasharray="6 4" fill="none" />
          </g>

          {/* Rotating Stainless Spray Ball Head */}
          <g transform="translate(102, 42)">
            <g className="tanker-inner-spinner">
              <circle cx="0" cy="0" r="4" fill="#FFFFFF" stroke="#0F766E" strokeWidth="1.2" />
              <line x1="-5" y1="0" x2="5" y2="0" stroke="#38BDF8" strokeWidth="1.3" />
              <line x1="0" y1="-5" x2="0" y2="5" stroke="#38BDF8" strokeWidth="1.3" />
            </g>
          </g>

          {/* Clean gleaming interior sparkle right as inner wash completes */}
          <path
            className="tanker-inner-sparkle"
            d="M 70 36 L 71.5 39.5 L 75 41 L 71.5 42.5 L 70 46 L 68.5 42.5 L 65 41 L 68.5 39.5 Z"
            fill="#FFFFFF"
          />
          <path
            className="tanker-inner-sparkle"
            d="M 136 36 L 137.5 39.5 L 141 41 L 137.5 42.5 L 136 46 L 134.5 42.5 L 131 41 L 134.5 39.5 Z"
            fill="#FFFFFF"
          />
        </g>
      </g>

      {/* Distinct Tractor Cab Styles per Variant */}
      {variant === 0 && (
        <g>
          <path d="M 183 34 V 22 L 187 19" stroke={p.tankStroke} strokeWidth="2.4" strokeLinecap="round" />
          <rect x="196" y="29" width="9" height="3.5" rx="1.5" fill="#F59E0B" />
          <path
            d="M 181 33 H 210 C 216 33 221 36 225 42 L 236 56 C 239 59 241 62 241 66 V 73 H 181 V 33 Z"
            fill={`url(#${uid}-cab)`}
            stroke={p.tankStroke}
            strokeWidth="2.4"
            strokeLinejoin="round"
          />
          <path d="M 208 38 H 215 L 229 55 H 208 V 38 Z" fill={`url(#${uid}-glass)`} stroke="#E6FAFE" strokeWidth="1" />
          <rect x="186" y="38" width="17" height="17" rx="2" fill={`url(#${uid}-glass)`} stroke="#E6FAFE" strokeWidth="1" />
          <rect x="209" y="42" width="4.5" height="9" rx="1.5" fill="#0F2E3E" stroke="#BCEAF3" strokeWidth="0.8" />
          <path d="M 230 60 H 238 M 230 64 H 238" stroke={p.tankStroke} strokeWidth="1.5" strokeLinecap="round" />
          <rect x="236" y="63" width="6" height="6" rx="1.5" fill="#FBBF24" stroke={p.tankStroke} strokeWidth="1" />
          <polygon className="tanker-headlight-cone" points="242,63 269,59 269,73 242,69" fill={`url(#${uid}-beam)`} />
          <rect x="232" y="70" width="12" height="5" rx="2" fill="#D9F4F7" stroke={p.tankStroke} strokeWidth="1.4" />
        </g>
      )}

      {variant === 1 && (
        <g>
          <rect x="195" y="24" width="12" height="3.5" rx="1.5" fill="#38BDF8" />
          <path
            d="M 181 27 H 228 C 234 27 237 31 238 38 L 240 62 V 73 H 181 V 27 Z"
            fill={`url(#${uid}-cab)`}
            stroke={p.tankStroke}
            strokeWidth="2.4"
            strokeLinejoin="round"
          />
          <path d="M 212 33 H 232 L 234 50 H 212 V 33 Z" fill={`url(#${uid}-glass)`} stroke="#FFFFFF" strokeWidth="1" />
          <rect x="186" y="33" width="21" height="17" rx="2" fill={`url(#${uid}-glass)`} stroke="#FFFFFF" strokeWidth="1" />
          <rect x="181" y="54" width="59" height="6" fill={p.cabAccent} fillOpacity="0.85" />
          <path d="M 228 62 H 237 M 228 66 H 237" stroke={p.tankStroke} strokeWidth="1.5" strokeLinecap="round" />
          <rect x="235" y="64" width="6" height="5" rx="1.5" fill="#FDE047" stroke={p.tankStroke} strokeWidth="1" />
          <polygon className="tanker-headlight-cone" points="241,64 269,60 269,73 241,69" fill={`url(#${uid}-beam)`} />
          <rect x="230" y="70" width="14" height="5" rx="2" fill="#E0F2FE" stroke={p.tankStroke} strokeWidth="1.4" />
        </g>
      )}

      {variant === 2 && (
        <g>
          <path d="M 183 34 V 19 L 188 15" stroke="#451A03" strokeWidth="2.8" strokeLinecap="round" />
          <rect x="192" y="29" width="10" height="3.5" rx="1.5" fill="#EF4444" />
          <path
            d="M 181 32 H 212 V 46 L 238 50 C 242 51 244 55 244 60 V 73 H 181 V 32 Z"
            fill={`url(#${uid}-cab)`}
            stroke={p.tankStroke}
            strokeWidth="2.4"
            strokeLinejoin="round"
          />
          <rect x="186" y="37" width="21" height="13" rx="2" fill={`url(#${uid}-glass)`} stroke="#FEF3C7" strokeWidth="1" />
          <rect x="236" y="52" width="7" height="16" rx="1.5" fill="#FDE68A" stroke={p.tankStroke} strokeWidth="1.2" />
          <line x1="238" y1="55" x2="241" y2="55" stroke={p.tankStroke} strokeWidth="1" />
          <line x1="238" y1="59" x2="241" y2="59" stroke={p.tankStroke} strokeWidth="1" />
          <line x1="238" y1="63" x2="241" y2="63" stroke={p.tankStroke} strokeWidth="1" />
          <rect x="239" y="64" width="6" height="5.5" rx="1.5" fill="#FBBF24" stroke={p.tankStroke} strokeWidth="1" />
          <polygon className="tanker-headlight-cone" points="245,64 269,60 269,73 245,69" fill={`url(#${uid}-beam)`} />
          <rect x="234" y="70" width="14" height="5" rx="2" fill="#FEF3C7" stroke={p.tankStroke} strokeWidth="1.4" />
        </g>
      )}

      {/* Cab Dirt Layer */}
      <g className="tanker-dirt-layer">
        <path d="M 182 59 C 198 54, 214 64, 240 58 V 73 H 182 Z" fill="#6B4C2F" fillOpacity="0.68" />
        <circle cx="204" cy="48" r="2.2" fill="#5C4026" fillOpacity="0.7" />
        <circle cx="222" cy="52" r="2.5" fill="#4A321D" fillOpacity="0.72" />
      </g>

      {/* Wheel Fenders */}
      <path d="M 42 72 C 42 61 58 61 58 61 H 108 C 108 61 120 61 120 72" stroke={p.tankStroke} strokeWidth="2.4" fill="none" />
      <path d="M 199 73 C 199 61 232 61 232 73" stroke={p.tankStroke} strokeWidth="2.4" fill="none" />

      {/* Rotating Wheels */}
      {wheels.map((w, idx) => (
        <g key={idx} transform={`translate(${w.cx}, ${w.cy})`}>
          <circle cx="0" cy="0" r={w.r} fill="#0F2634" stroke="#081722" strokeWidth="1.5" />
          <circle cx="0" cy="0" r={w.r - 4} fill="#E2F1F8" />
          <circle className="tanker-dirt-layer" cx="0" cy="0" r={w.r - 1.5} stroke="#785636" strokeWidth="3.2" strokeDasharray="7 5" fill="none" opacity="0.85" />
          <g className="tanker-wheel-spin">
            <circle cx="0" cy="0" r="3" fill={p.hubColor} />
            <circle cx="0" cy="-4.8" r="1" fill={p.tankStroke} />
            <circle cx="4.6" cy="-1.5" r="1" fill={p.tankStroke} />
            <circle cx="2.8" cy="3.9" r="1" fill={p.tankStroke} />
            <circle cx="-2.8" cy="3.9" r="1" fill={p.tankStroke} />
            <circle cx="-4.6" cy="-1.5" r="1" fill={p.tankStroke} />
          </g>
        </g>
      ))}

      {/* Clean Outer Sparkles */}
      <g className="tanker-sparkles-layer">
        <path
          className="tanker-sparkle-star tanker-sparkle-star--1"
          d="M 70 25 L 71.8 29.2 L 76 31 L 71.8 32.8 L 70 37 L 68.2 32.8 L 64 31 L 68.2 29.2 Z"
          fill="#FFFFFF"
        />
        <path
          className="tanker-sparkle-star tanker-sparkle-star--2"
          d="M 142 27 L 143.5 30.5 L 147 32 L 143.5 33.5 L 142 37 L 140.5 33.5 L 137 32 L 140.5 30.5 Z"
          fill="#FFFFFF"
        />
        <path
          className="tanker-sparkle-star tanker-sparkle-star--3"
          d="M 218 35 L 219.3 38.2 L 222.5 39.5 L 219.3 40.8 L 218 44 L 216.7 40.8 L 213.5 39.5 L 216.7 38.2 Z"
          fill="#FFFFFF"
        />
      </g>
    </svg>
  );
}

export default function TankerWashHeroIllustration({
  className = "",
}: TankerWashHeroIllustrationProps) {
  const [cycle, setCycle] = useState(0);
  const currentTruck = (cycle % 3) as TruckVariant;

  // Safety loop timer ensures continuous 3-truck rotation even if tab throttles animationend
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setCycle((prev) => prev + 1);
    }, 9650);
    return () => window.clearTimeout(timer);
  }, [cycle]);

  return (
    <div
      className={`tanker-runway ${className}`}
      role="img"
      aria-label="Animated wash bay cleaning three different tanker trucks inside and outside in a continuous loop"
    >
      <div className="tanker-runway__road" aria-hidden="true" />

      {/* Stationary Wash Bay Gantry Arch (Exact 0..270 coordinate alignment with parked truck) */}
      <div className="tanker-bay-gantry" aria-hidden="true">
          <svg viewBox="0 0 270 104" fill="none" className="tanker-bay-gantry__svg">
            <defs>
              <linearGradient id="bay-arch-grad" x1="15" y1="8" x2="255" y2="95" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#0F766E" stopOpacity="0.45" />
                <stop offset="50%" stopColor="#14B8A6" stopOpacity="0.72" />
                <stop offset="100%" stopColor="#0F766E" stopOpacity="0.45" />
              </linearGradient>
              <linearGradient id="bay-jet-grad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.85" />
                <stop offset="55%" stopColor="#2DD4BF" stopOpacity="0.38" />
                <stop offset="100%" stopColor="#E0F2FE" stopOpacity="0" />
              </linearGradient>
              <linearGradient id="bay-under-grad" x1="0" y1="1" x2="0" y2="0">
                <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.8" />
                <stop offset="100%" stopColor="#2DD4BF" stopOpacity="0" />
              </linearGradient>
            </defs>

            {/* Gantry Arch Structure */}
            <path
              d="M 14 98 V 18 C 14 10 20 6 28 6 H 242 C 250 6 256 10 256 18 V 98"
              stroke="url(#bay-arch-grad)"
              strokeWidth="6"
              strokeLinecap="round"
            />
            <path
              d="M 20 98 V 20 C 20 14 24 11 29 11 H 241 C 246 11 250 14 250 20 V 98"
              stroke="#FFFFFF"
              strokeOpacity="0.55"
              strokeWidth="1.8"
              strokeLinecap="round"
            />

            {/* Exterior Overhead Spray Nozzle Heads + Center Internal Wash Boom (x=102) */}
            <rect x="48" y="4" width="12" height="6" rx="2" fill="#0F766E" />
            <rect x="94" y="3" width="16" height="8" rx="2" fill="#0B4440" />
            <rect x="166" y="4" width="12" height="6" rx="2" fill="#0F766E" />
            <rect x="212" y="4" width="12" height="6" rx="2" fill="#0F766E" />

                {/* Active Spray & Telescopic Internal Wash Boom (Fires during 5s wash) */}
                <g key={`spray-${cycle}`} className="tanker-bay-sprays">
                  {/* Telescopic Lance descending from Gantry (x=102) directly into Top Manhole */}
                  <g className="tanker-boom-arm">
                    <rect x="100" y="9" width="4" height="22" rx="1.5" fill="#14B8A6" stroke="#0B4440" strokeWidth="1" />
                  </g>

                  {/* Exterior Overhead Water Jets */}
                  {[54, 172, 218].map((nx, idx) => (
                    <g key={nx} className={`tanker-jet-cone tanker-jet-cone--${idx + 1}`}>
                      <polygon points={`${nx},10 ${nx - 20},68 ${nx + 20},68`} fill="url(#bay-jet-grad)" />
                      <line x1={nx} y1="12" x2={nx - 11} y2="62" stroke="#38BDF8" strokeWidth="1.5" strokeDasharray="4 4" strokeLinecap="round" />
                      <line x1={nx} y1="12" x2={nx} y2="64" stroke="#FFFFFF" strokeWidth="1.5" strokeDasharray="4 4" strokeLinecap="round" />
                      <line x1={nx} y1="12" x2={nx + 11} y2="62" stroke="#38BDF8" strokeWidth="1.5" strokeDasharray="4 4" strokeLinecap="round" />
                    </g>
                  ))}

                  {/* Undercarriage Upward Rinse Jets */}
                  {[74, 140].map((ux) => (
                    <g key={ux} className="tanker-jet-cone tanker-jet-cone--2">
                      <polygon points={`${ux},98 ${ux - 16},74 ${ux + 16},74`} fill="url(#bay-under-grad)" />
                      <line x1={ux} y1="97" x2={ux - 8} y2="75" stroke="#38BDF8" strokeWidth="1.3" strokeDasharray="3 3" />
                      <line x1={ux} y1="97" x2={ux + 8} y2="75" stroke="#38BDF8" strokeWidth="1.3" strokeDasharray="3 3" />
                    </g>
                  ))}

                  {/* Floor Water Ripples */}
                  <path
                    className="tanker-bay-ripple"
                    d="M 28 96 C 62 90, 96 99, 134 94 C 172 89, 204 99, 242 94"
                    stroke="#0EA5A4"
                    strokeOpacity="0.6"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                  />
                </g>
              </svg>
            </div>

            {/* Moving & Washing Truck Actor */}
            <div
              key={`truck-cycle-${cycle}`}
              className="tanker-actor"
              onAnimationEnd={(e) => {
                if (e.animationName === "tanker-drive-cycle") {
                  setCycle((prev) => prev + 1);
                }
              }}
            >
              <div className="tanker-actor__bob">
                <TruckSvg variant={currentTruck} />
              </div>
            </div>
          </div>
          );
}
