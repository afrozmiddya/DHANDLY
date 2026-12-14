import React from "react";

export function DhandlyLogo({
  compact = false,
  variant = "light",
}: {
  compact?: boolean;
  variant?: "light" | "dark";
}) {
  if (compact) {
    return (
      /* eslint-disable-next-line @next/next/no-img-element */
      <img
        src="/brand/icon-mark.svg"
        alt="DHANDLY"
        width={32}
        height={32}
        className="h-8 w-8 select-none"
      />
    );
  }

  if (variant === "dark") {
    return (
      <div className="flex items-center gap-2.5 select-none">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/brand/icon-mark.svg"
          alt="DHANDLY"
          width={30}
          height={30}
          className="h-7 w-7 shrink-0"
        />
        <div className="flex flex-col leading-none">
          <span className="text-sm font-bold tracking-wider text-white">DHANDLY</span>
          <span className="text-[10px] font-medium text-teal-400 uppercase tracking-wider">
            Platform Admin
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-center select-none">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/brand/logo-horizontal.svg"
        alt="DHANDLY — Business OS"
        width={145}
        height={32}
        className="h-8 w-auto"
      />
    </div>
  );
}
