import { useEffect, useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Copy, Minus, Square, X } from "lucide-react";
import { BRAND_DARK } from "@/config/navigation";
import arisLogo from "@/assets/brand/image.png";

export default function CustomTitleBar() {
  const [isMaximized, setIsMaximized] = useState(true);

  useEffect(() => {
    if (!isTauri()) return;
    const win = getCurrentWindow();
    let unlisten: (() => void) | undefined;

    const syncMaximized = async () => {
      try {
        setIsMaximized(await win.isMaximized());
      } catch {
        // ignore
      }
    };

    void syncMaximized();
    void win
      .onResized(() => {
        void syncMaximized();
      })
      .then((fn) => {
        unlisten = fn;
      })
      .catch(() => {});

    return () => {
      unlisten?.();
    };
  }, []);

  if (!isTauri()) return null;

  const win = getCurrentWindow();

  return (
    <header
      data-tauri-drag-region
      className="relative z-[1200] flex h-9 shrink-0 select-none items-center justify-between border-b border-[#24392b] px-3 text-white"
      style={{ backgroundColor: BRAND_DARK }}
    >
      {/* Left: ARIS Brand */}
      <div
        data-tauri-drag-region
        className="flex min-w-0 items-center gap-2 pointer-events-none"
      >
        <img
          src={arisLogo}
          alt="ARIS"
          className="h-5 w-5 shrink-0 rounded-sm object-contain"
        />
        <span className="truncate text-[12px] font-semibold tracking-wide text-[#e5efe8]">
          ARIS Desktop
        </span>
      </div>

      {/* Right: Window Controls */}
      <div className="flex h-full items-center -mr-3">
        <button
          type="button"
          onClick={() => void win.minimize()}
          title="Minimize"
          aria-label="Minimize window"
          className="flex h-full w-11 cursor-pointer items-center justify-center text-[#b7cabd] transition-colors hover:bg-white/10 hover:text-white"
        >
          <Minus className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => void win.toggleMaximize()}
          title={isMaximized ? "Restore" : "Maximize"}
          aria-label={isMaximized ? "Restore window" : "Maximize window"}
          className="flex h-full w-11 cursor-pointer items-center justify-center text-[#b7cabd] transition-colors hover:bg-white/10 hover:text-white"
        >
          {isMaximized ? (
            <Copy className="h-3 w-3 rotate-90" />
          ) : (
            <Square className="h-3 w-3" />
          )}
        </button>
        <button
          type="button"
          onClick={() => void win.close()}
          title="Close"
          aria-label="Close window"
          className="flex h-full w-11 cursor-pointer items-center justify-center text-[#b7cabd] transition-colors hover:bg-[#c0392b] hover:text-white"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </header>
  );
}
