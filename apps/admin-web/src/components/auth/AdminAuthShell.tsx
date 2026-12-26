import React from 'react';
import { Settings, ShieldCheck, TrendingUp } from 'lucide-react';
import { VYONEX_BRAND } from '@vyonex/design-tokens';

export const VyonexVLogoMark: React.FC<{ className?: string }> = ({ className = 'h-10 w-10' }) => (
  <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
    <defs>
      <linearGradient id="vyLogoBlue" x1="8" y1="8" x2="34" y2="56" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#3B8BFF" />
        <stop offset="100%" stopColor="#1250D2" />
      </linearGradient>
      <linearGradient id="vyLogoGold" x1="56" y1="10" x2="28" y2="56" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#FCE085" />
        <stop offset="55%" stopColor="#F2BC46" />
        <stop offset="100%" stopColor="#DA9324" />
      </linearGradient>
    </defs>
    {/* Left Royal Blue Wing */}
    <path
      d="M11 13.5C10 11 11.8 8.5 14.5 8.5H23.2C25 8.5 26.6 9.6 27.3 11.3L36.2 35.5L31.4 49.5C30.4 52.4 26.3 52.4 25.1 49.6L11 13.5Z"
      fill="url(#vyLogoBlue)"
    />
    {/* Right Warm Gold Wing */}
    <path
      d="M40.4 11.3C41.1 9.6 42.7 8.5 44.5 8.5H52.5C55.2 8.5 57 11.2 55.9 13.7L36.8 52.2C35.4 55 31.3 55 29.9 52.2L27.5 47.4L40.4 11.3Z"
      fill="url(#vyLogoGold)"
    />
  </svg>
);

const AdminHeroIllustration: React.FC = () => (
  <div
    className="pointer-events-none relative mx-auto w-[340px] select-none sm:w-[390px]"
    aria-hidden="true"
  >
    <svg viewBox="0 0 460 360" fill="none" className="h-auto w-full drop-shadow-[0_24px_45px_rgba(6,19,56,0.34)]">
      <defs>
        <linearGradient id="plinthTop" x1="120" y1="220" x2="360" y2="320" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#6EA1FF" />
          <stop offset="55%" stopColor="#3B72F2" />
          <stop offset="100%" stopColor="#1D47BA" />
        </linearGradient>
        <linearGradient id="plinthSideL" x1="120" y1="270" x2="260" y2="345" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#264FC4" />
          <stop offset="100%" stopColor="#132F86" />
        </linearGradient>
        <linearGradient id="plinthSideR" x1="255" y1="340" x2="410" y2="275" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#183A9D" />
          <stop offset="100%" stopColor="#0E266D" />
        </linearGradient>
        <linearGradient id="laptopScreenBg" x1="185" y1="100" x2="355" y2="225" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="100%" stopColor="#EBF2FF" />
        </linearGradient>
        <linearGradient id="chartWave" x1="215" y1="155" x2="305" y2="205" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#6DA3FF" />
          <stop offset="100%" stopColor="#225BE4" />
        </linearGradient>
        <linearGradient id="shieldBody" x1="265" y1="28" x2="325" y2="112" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#67A7FF" />
          <stop offset="55%" stopColor="#2D6AF0" />
          <stop offset="100%" stopColor="#143BA8" />
        </linearGradient>
        <linearGradient id="crownGold" x1="278" y1="54" x2="312" y2="82" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFE594" />
          <stop offset="55%" stopColor="#F5BD43" />
          <stop offset="100%" stopColor="#C98718" />
        </linearGradient>
        <linearGradient id="glassCard" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#77A4FF" stopOpacity="0.14" />
        </linearGradient>
      </defs>

      {/* Soft Ambient Base Shadow */}
      <ellipse cx="265" cy="316" rx="145" ry="28" fill="#0B1E54" fillOpacity="0.34" />

      {/* 3D Isometric Glowing Blue Plinth */}
      <path d="M114 256 L248 192 L404 252 L268 322 Z" fill="url(#plinthTop)" />
      <path d="M114 256 L268 322 L268 338 L114 270 Z" fill="url(#plinthSideL)" />
      <path d="M268 322 L404 252 L404 268 L268 338 Z" fill="url(#plinthSideR)" />
      <path d="M116 256 L248 193 L402 252 L268 321 Z" stroke="#A7C8FF" strokeOpacity="0.65" strokeWidth="1.5" />

      {/* Laptop Base Deck (Isometric Slanted Aluminium) */}
      <path d="M138 242 L222 198 L338 242 L254 290 Z" fill="#DFE9FC" stroke="#B6CAEF" strokeWidth="1.2" />
      <path d="M138 242 L254 290 L254 296 L138 247 Z" fill="#9BB2E0" />
      <path d="M254 290 L338 242 L338 248 L254 296 Z" fill="#7D96CB" />

      {/* Recessed Keyboard Pad */}
      <path d="M168 238 L223 209 L302 239 L247 269 Z" fill="#3B5387" fillOpacity="0.88" />
      {/* Subtle Keyboard Grid Lines */}
      <path d="M180 233 L258 263 M192 227 L270 257 M204 221 L282 251 M215 215 L293 245" stroke="#85A1D6" strokeOpacity="0.4" strokeWidth="1" />
      <path d="M185 244 L238 216 M205 252 L258 224 M225 260 L278 232" stroke="#85A1D6" strokeOpacity="0.35" strokeWidth="1" />
      {/* Trackpad */}
      <path d="M196 261 L218 250 L242 260 L220 272 Z" fill="#C4D4F5" stroke="#99B0DF" strokeWidth="0.9" />

      {/* Laptop Lid / Frame */}
      <path d="M220 198 L220 96 C220 91 224 88 229 90 L368 136 C373 138 376 142 376 147 L350 245 L220 198 Z" fill="#16295A" stroke="#6E94DF" strokeWidth="1.5" />
      {/* Inner Dashboard Screen */}
      <path d="M227 101 L366 146 L344 235 L227 192 Z" fill="url(#laptopScreenBg)" />
      {/* Top Browser/Dashboard Bar on Screen */}
      <path d="M227 101 L366 146 L363 158 L227 113 Z" fill="#20459C" />
      <circle cx="235" cy="109" r="2.2" fill="#F4C552" />
      <circle cx="242" cy="111.5" r="2.2" fill="#68A3FF" />
      <circle cx="249" cy="114" r="2.2" fill="#9BBDFB" />

      {/* Screen Left Analytics Panel */}
      <path d="M233 122 L308 147 L295 209 L233 186 Z" fill="#F6F9FF" stroke="#D5E2FA" strokeWidth="1" />
      {/* Area Wave Chart inside Screen */}
      <path
        d="M236 178 L238 159 L252 162 L266 149 L279 156 L296 148 L293 200 L236 178 Z"
        fill="url(#chartWave)"
        fillOpacity="0.88"
      />
      <path d="M238 159 L252 162 L266 149 L279 156 L296 148" stroke="#1E4AC2" strokeWidth="1.8" fill="none" />

      {/* Screen Right Activity Cards */}
      <path d="M314 149 L357 163 L351 186 L310 172 Z" fill="#FFFFFF" stroke="#D5E2FA" strokeWidth="1" />
      <circle cx="320" cy="160" r="4.5" fill="#356DF3" />
      <path d="M328 159 L350 166" stroke="#9BB4E3" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M328 165 L344 170" stroke="#CBD9F4" strokeWidth="2" strokeLinecap="round" />

      <path d="M308 179 L349 193 L343 216 L303 202 Z" fill="#FFFFFF" stroke="#D5E2FA" strokeWidth="1" />
      <circle cx="314" cy="190" r="4.5" fill="#F2BC46" />
      <path d="M322 189 L342 196" stroke="#9BB4E3" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M322 195 L336 200" stroke="#CBD9F4" strokeWidth="2" strokeLinecap="round" />

      {/* Floating Glass Card #1 (Top Left - User Management) */}
      <g transform="translate(106, 128) skewY(-11)">
        <rect x="0" y="0" width="92" height="58" rx="10" fill="url(#glassCard)" stroke="#B7D2FF" strokeOpacity="0.65" strokeWidth="1.4" />
        <rect x="10" y="11" width="28" height="28" rx="7" fill="#2A63EA" fillOpacity="0.9" />
        <circle cx="21" cy="21" r="4" fill="#FFFFFF" />
        <path d="M15 32 C15 28 27 28 27 32" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" />
        <circle cx="29" cy="23" r="3" fill="#DDE9FF" />
        <rect x="45" y="14" width="36" height="5" rx="2.5" fill="#FFFFFF" fillOpacity="0.85" />
        <rect x="45" y="24" width="26" height="4" rx="2" fill="#D5E4FF" fillOpacity="0.7" />
        <rect x="10" y="45" width="70" height="4" rx="2" fill="#D5E4FF" fillOpacity="0.55" />
      </g>

      {/* Floating Glass Card #2 (Lower Left - Live Status) */}
      <g transform="translate(76, 192) skewY(-11)">
        <rect x="0" y="0" width="84" height="44" rx="9" fill="url(#glassCard)" stroke="#A7C6FF" strokeOpacity="0.55" strokeWidth="1.2" />
        <circle cx="15" cy="17" r="6" fill="#F4C552" />
        <rect x="27" y="13" width="46" height="4.5" rx="2.2" fill="#FFFFFF" fillOpacity="0.85" />
        <rect x="27" y="22" width="32" height="4" rx="2" fill="#D5E4FF" fillOpacity="0.65" />
        <rect x="10" y="32" width="62" height="4" rx="2" fill="#5D92FF" fillOpacity="0.55" />
      </g>

      {/* Orbital Glowing Halos around Shield */}
      <ellipse
        cx="296"
        cy="74"
        rx="60"
        ry="18"
        transform="rotate(-14 296 74)"
        stroke="#7EC0FF"
        strokeOpacity="0.65"
        strokeWidth="1.6"
      />
      <ellipse
        cx="296"
        cy="74"
        rx="44"
        ry="12"
        transform="rotate(-14 296 74)"
        stroke="#FFFFFF"
        strokeOpacity="0.75"
        strokeWidth="1.2"
      />
      <circle cx="242" cy="87" r="3" fill="#9BD0FF" />
      <circle cx="350" cy="59" r="2.5" fill="#FFE28A" />

      {/* Glowing Royal Blue Shield + Gold Crown */}
      <path
        d="M296 24 L334 39 V69 C334 94 316 112 296 121 C276 112 258 94 258 69 V39 L296 24 Z"
        fill="#3E7EFF"
        fillOpacity="0.28"
      />
      <path
        d="M296 30 L328 43 V69 C328 90 313 105 296 113 C279 105 264 90 264 69 V43 L296 30 Z"
        fill="url(#shieldBody)"
        stroke="#B9D7FF"
        strokeWidth="2"
      />
      {/* Gold Crown inside Shield */}
      <path
        d="M279 81 L276 62 L287 70 L296 56 L305 70 L316 62 L313 81 Z"
        fill="url(#crownGold)"
        stroke="#FFF4CC"
        strokeWidth="1"
        strokeLinejoin="round"
      />
      <rect x="279" y="83" width="34" height="4.5" rx="2" fill="#FFE38E" />
    </svg>
  </div>
);

interface AdminAuthShellProps {
  children: React.ReactNode;
}

export const AdminAuthShell: React.FC<AdminAuthShellProps> = ({ children }) => {
  return (
    <div className="relative min-h-screen overflow-hidden bg-[#EEF3FC]">
      {/* Sweeping Navy + Gold Vector Curved Backdrop */}
      <svg
        viewBox="0 0 1440 860"
        preserveAspectRatio="none"
        className="pointer-events-none fixed inset-0 h-full w-full"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="bgSky" x1="0" y1="0" x2="1440" y2="860" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#F5F8FE" />
            <stop offset="55%" stopColor="#E9EFFB" />
            <stop offset="100%" stopColor="#F7FAFF" />
          </linearGradient>
          <linearGradient id="navySweep" x1="0" y1="0" x2="760" y2="860" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#041032" />
            <stop offset="50%" stopColor="#081C52" />
            <stop offset="100%" stopColor="#0D2970" />
          </linearGradient>
          <linearGradient id="goldRibbonOuter" x1="580" y1="0" x2="800" y2="860" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#D69E34" />
            <stop offset="48%" stopColor="#F4CB6A" />
            <stop offset="100%" stopColor="#FBF0D2" />
          </linearGradient>
          <linearGradient id="goldRibbonInner" x1="540" y1="0" x2="720" y2="860" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#C88D27" />
            <stop offset="50%" stopColor="#F2C457" />
            <stop offset="100%" stopColor="#E2A93B" />
          </linearGradient>
          <linearGradient id="cornerGold" x1="1140" y1="860" x2="1440" y2="620" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#F7D57E" />
            <stop offset="65%" stopColor="#D69A32" />
            <stop offset="100%" stopColor="#9A6714" />
          </linearGradient>
          <pattern id="dotsDark" x="0" y="0" width="22" height="22" patternUnits="userSpaceOnUse">
            <circle cx="4" cy="4" r="2.1" fill="#2A4D9B" fillOpacity="0.28" />
          </pattern>
          <pattern id="dotsLight" x="0" y="0" width="22" height="22" patternUnits="userSpaceOnUse">
            <circle cx="4" cy="4" r="2.3" fill="#B6C8EB" fillOpacity="0.45" />
          </pattern>
        </defs>

        <rect width="1440" height="860" fill="url(#bgSky)" />

        {/* Subtle Halftone Dots Top-Right */}
        <path d="M1190 0 H1440 V260 C1340 220 1240 130 1190 0 Z" fill="url(#dotsLight)" />

        {/* Outer Soft Gold Wave Ribbon */}
        <path
          d="M0 0 H745 C865 200 740 480 615 860 H0 V0 Z"
          fill="url(#goldRibbonOuter)"
          fillOpacity="0.55"
        />
        {/* Inner Rich Metallic Gold Curve */}
        <path
          d="M0 0 H680 C815 215 685 480 560 860 H0 V0 Z"
          fill="url(#goldRibbonInner)"
        />
        {/* Primary Deep Navy Curved Panel */}
        <path
          d="M0 0 H625 C770 220 635 485 505 860 H0 V0 Z"
          fill="url(#navySweep)"
        />

        {/* Subtle Halftone Dots Top-Left */}
        <rect x="16" y="12" width="250" height="170" fill="url(#dotsDark)" opacity="0.65" />

        {/* Bottom-Right Sweeping Gold + Navy Accent */}
        <path
          d="M1120 860 C1235 815 1350 745 1440 620 V860 H1120 Z"
          fill="url(#cornerGold)"
        />
        <path
          d="M1230 860 C1325 818 1395 758 1440 685 V860 H1230 Z"
          fill="#091D52"
        />
      </svg>

      {/* Main Split Showcase Layout */}
      <div className="relative z-10 mx-auto flex min-h-screen max-w-[1380px] flex-col justify-between gap-8 px-6 py-8 sm:px-10 lg:flex-row lg:items-center lg:gap-10 lg:px-14">
        {/* Left Hero Column */}
        <div className="relative flex flex-1 flex-col justify-between text-white lg:min-h-[680px] lg:py-4">
          <div className="space-y-6">
            {/* Brand Header Lockup */}
            <div className="flex items-center gap-3.5">
              <VyonexVLogoMark className="h-11 w-11 shrink-0 drop-shadow-md" />
              <div>
                <div className="font-heading text-[28px] font-extrabold leading-none tracking-[0.06em] text-white">
                  {VYONEX_BRAND.name}
                </div>
                <p className="mt-1 text-xs font-medium tracking-wide text-slate-200/90">
                  {VYONEX_BRAND.tagline}.
                </p>
              </div>
            </div>

            {/* Hero Title */}
            <div className="max-w-lg space-y-3 pt-2">
              <h1 className="font-heading text-4xl font-extrabold leading-[1.08] tracking-tight text-white sm:text-[46px]">
                Super Admin
                <span className="block bg-gradient-to-r from-[#F9D677] via-[#F2BC46] to-[#E6A030] bg-clip-text text-transparent">
                  Control Centre
                </span>
              </h1>
              <p className="max-w-sm text-[15px] leading-relaxed text-slate-200/90">
                Manage users, monitor activity, and unlock new opportunities.
              </p>
            </div>

            {/* 3 Highlighted Feature Rows */}
            <div className="space-y-4 pt-1">
              <div className="flex items-center gap-3.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#F2BC46]/65 bg-[#0E2868]/85 text-[#F6CC65] shadow-inner">
                  <ShieldCheck className="h-4.5 w-4.5" />
                </div>
                <div>
                  <p className="text-[14px] font-bold text-white">Secure Access</p>
                  <p className="text-xs text-slate-300/90">Advanced security &amp; control</p>
                </div>
              </div>

              <div className="flex items-center gap-3.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#F2BC46]/65 bg-[#0E2868]/85 text-[#F6CC65] shadow-inner">
                  <TrendingUp className="h-4.5 w-4.5" />
                </div>
                <div>
                  <p className="text-[14px] font-bold text-white">Powerful Analytics</p>
                  <p className="text-xs text-slate-300/90">Real-time insights</p>
                </div>
              </div>

              <div className="flex items-center gap-3.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#F2BC46]/65 bg-[#0E2868]/85 text-[#F6CC65] shadow-inner">
                  <Settings className="h-4.5 w-4.5" />
                </div>
                <div>
                  <p className="text-[14px] font-bold text-white">Complete Management</p>
                  <p className="text-xs text-slate-300/90">Handle everything effortlessly</p>
                </div>
              </div>
            </div>
          </div>

          {/* 3D Isometric Laptop + Crown Shield Straddling Curve */}
          <div className="mt-6 flex flex-col gap-3 lg:mt-0 lg:flex-row lg:items-end lg:justify-between">
            {/* Bottom-Left Cursive Signature */}
            <div className="pb-2">
              <p
                style={{ fontFamily: "'Caveat', 'Brush Script MT', cursive" }}
                className="text-[28px] font-semibold tracking-wide text-white drop-shadow-sm"
              >
                Grow. Manage. Innovate.
              </p>
              <svg viewBox="0 0 210 14" fill="none" className="mt-0.5 h-3 w-48" aria-hidden="true">
                <path
                  d="M4 10 C62 3, 142 2, 204 7"
                  stroke="#F2BC46"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                />
              </svg>
            </div>

            <div className="lg:-mr-10 lg:-mb-4 xl:-mr-6">
              <AdminHeroIllustration />
            </div>
          </div>
        </div>

        {/* Right Elevated Portal Card */}
        <div className="relative z-20 flex w-full shrink-0 justify-center lg:w-[465px]">
          <div className="w-full rounded-[28px] border border-[#E3EAF6] bg-white px-6 py-7 shadow-[0_24px_64px_rgba(8,24,71,0.14)] sm:px-8 sm:py-8">
            {/* Top Centered Navy Emblem with Hairline Flanks */}
            <div className="mb-5 flex items-center gap-3">
              <div className="h-px flex-1 bg-gradient-to-r from-transparent via-[#DCE4F2] to-[#DCE4F2]" />
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[#081A4B] shadow-[0_10px_24px_rgba(8,26,75,0.28)]">
                <VyonexVLogoMark className="h-8 w-8" />
              </div>
              <div className="h-px flex-1 bg-gradient-to-l from-transparent via-[#DCE4F2] to-[#DCE4F2]" />
            </div>

            {children}

            <p className="mt-6 text-center text-[11px] font-semibold tracking-wide text-[#64748B]">
              VYONEX Admin Portal
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
