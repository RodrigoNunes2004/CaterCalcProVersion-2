import React, { useId } from "react";

interface CaterCalcLogoProps {
  className?: string;
  variant?: "full" | "compact" | "icon";
  size?: "sm" | "md" | "lg" | "xl";
  lightMode?: boolean;
}

export default function CaterCalcLogo({
  className = "",
  variant = "full",
  size = "md",
  lightMode,
}: CaterCalcLogoProps) {
  const gradientId = `caterOrangeGrad-${useId().replace(/:/g, "")}`;

  // Proportional icon dimensions that optically pair with each typography tier
  const iconSizes = {
    sm: "h-6 w-6 sm:h-7 sm:w-7",
    md: "h-8 w-8 sm:h-9 sm:w-9 md:h-9 md:w-9",
    lg: "h-9 w-9 sm:h-11 sm:w-11 md:h-12 md:w-12",
    xl: "h-12 w-12 sm:h-14 sm:w-14 md:h-16 md:w-16",
  };

  const textSizes = {
    sm: {
      title: "text-base sm:text-lg",
      sub: "text-[7.5px] sm:text-[8px] tracking-[0.16em]",
      subIndent: "pl-[32px] sm:pl-[38px]",
    },
    md: {
      title: "text-lg sm:text-xl md:text-2xl",
      sub: "text-[8px] sm:text-[8.5px] md:text-[9.5px] tracking-[0.18em]",
      subIndent: "pl-[40px] sm:pl-[46px] md:pl-[48px]",
    },
    lg: {
      title: "text-xl sm:text-2xl md:text-3xl",
      sub: "text-[9.5px] sm:text-[10px] md:text-xs tracking-[0.20em]",
      subIndent: "pl-[48px] sm:pl-[56px] md:pl-[60px]",
    },
    xl: {
      title: "text-2xl sm:text-3xl md:text-4xl",
      sub: "text-xs sm:text-sm md:text-base tracking-[0.22em]",
      subIndent: "pl-[60px] sm:pl-[70px] md:pl-[80px]",
    },
  };

  const currentText = textSizes[size];

  const isLightExplicit = lightMode === true;
  const isDarkExplicit = lightMode === false;

  // Primary heading text color:
  // - In explicit light mode: stone-900 (slate/charcoal) for "Cater" and "Pro", #F56A16 for "Calc"
  // - In explicit dark mode: white for "Cater" and "Pro", #F56A16 for "Calc"
  // - In auto/inherited mode: stone-900 in light theme, white in dark theme
  const titleColorClass = isLightExplicit
    ? "text-stone-900"
    : isDarkExplicit
    ? "text-white"
    : "text-stone-900 dark:text-white";

  const subtitleColorClass = isLightExplicit
    ? "text-stone-500"
    : isDarkExplicit
    ? "text-stone-400"
    : "text-stone-500 dark:text-stone-400";

  // Grid cell fill color inside the logo mark
  const cellColor = isLightExplicit
    ? "#1E2028"
    : isDarkExplicit
    ? "#FFFFFF"
    : "currentColor";

  // Exact vector mark:
  // - Circular orange "C" arc stroke with rounded ends
  // - 4 interior grid cells: 3 rounded squares (top-left, top-right, bottom-left) + 1 bottom-right vertical bar
  // - Orange rounded pill dash horizontally centered in the opening of the "C"
  const MarkSvg = (
    <svg
      viewBox="0 0 100 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="w-full h-full select-none text-stone-900 dark:text-white"
    >
      <defs>
        <linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FF7A1A" />
          <stop offset="60%" stopColor="#F56A16" />
          <stop offset="100%" stopColor="#E25405" />
        </linearGradient>
      </defs>

      {/* Outer circular 'C' arc stroke in Ember Orange */}
      <path
        d="M 81 30 A 36 36 0 1 0 81 70"
        stroke={`url(#${gradientId})`}
        strokeWidth="9.5"
        strokeLinecap="round"
      />

      {/* Top-Left Square */}
      <rect x="23" y="29" width="12" height="12" rx="3.5" fill={cellColor} />

      {/* Top-Right Square */}
      <rect x="39" y="29" width="12" height="12" rx="3.5" fill={cellColor} />

      {/* Bottom-Left Square */}
      <rect x="23" y="45" width="12" height="12" rx="3.5" fill={cellColor} />

      {/* Bottom-Right Cell (extends downwards as vertical bar) */}
      <rect x="39" y="45" width="12" height="24" rx="4.5" fill={cellColor} />

      {/* Orange pill dash extending into the 'C' opening */}
      <rect
        x="56"
        y="45"
        width="26"
        height="9.5"
        rx="4.75"
        fill={`url(#${gradientId})`}
      />
    </svg>
  );

  const LogoIcon = (
    <div
      className={`relative ${iconSizes[size]} shrink-0 flex items-center justify-center transition-transform duration-300 group-hover:scale-105`}
    >
      {MarkSvg}
    </div>
  );

  if (variant === "icon") {
    return <div className={`inline-flex items-center ${className}`}>{LogoIcon}</div>;
  }

  return (
    <div className={`inline-flex flex-col justify-center group select-none min-w-0 ${className}`}>
      {/* Primary Row: Logo Icon locked and vertically center-aligned with the CaterCalcPro heading text across desktop, tablet, and mobile */}
      <div className="flex items-center gap-2 sm:gap-2.5 md:gap-3 min-w-0">
        {LogoIcon}

        <div
          className={`flex items-center ${currentText.title} font-bold tracking-tight leading-none whitespace-nowrap ${titleColorClass}`}
          style={{ fontFamily: "'Nunito', system-ui, -apple-system, sans-serif" }}
        >
          <span>Cater</span>
          <span className="text-[#F56A16]">Calc</span>
          <span>Pro</span>
        </div>
      </div>

      {/* Subtitle Row: Aligned directly under the heading text on tablet and desktop screens */}
      {variant === "full" && (
        <div className={`hidden sm:block ${currentText.subIndent}`}>
          <span
            className={`block ${currentText.sub} font-bold uppercase whitespace-nowrap mt-1 ${subtitleColorClass}`}
            style={{ fontFamily: "'Nunito', system-ui, -apple-system, sans-serif" }}
          >
            CULINARY OPERATIONS, MEASURED
          </span>
        </div>
      )}
    </div>
  );
}
