import React from "react";

export function DhandlyLogo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5 select-none">
      <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-700 text-white font-bold text-sm tracking-tight shadow-xs">
        D
      </div>
      {!compact && (
        <div className="flex flex-col leading-none">
          <span className="text-base font-bold tracking-tight text-slate-900">DHANDLY</span>
          <span className="text-[10px] font-medium text-slate-500 tracking-wide uppercase">
            Business OS
          </span>
        </div>
      )}
    </div>
  );
}
