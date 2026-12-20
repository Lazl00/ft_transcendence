import type { ReactNode } from 'react';

const COLORS = {
  move: '#80E1D0',
  jump: '#FDC3E4',
  fall: '#FD6A99',
  dash: '#49C2B3',
};

function Key({
  children,
  color,
  wide = false,
}: {
  children: ReactNode;
  color: string;
  wide?: boolean;
}) {
  return (
    <kbd
      className={`flex h-12 items-center justify-center rounded-lg border-b-4 border-black/30 text-xl font-bold text-[#182033] shadow-md ${
        wide ? 'w-28' : 'w-12'
      }`}
      style={{ backgroundColor: color }}
    >
      {children}
    </kbd>
  );
}

function LegendItem({ color, children }: { color: string; children: ReactNode }) {
  return (
    <li className="flex items-center gap-3 text-sm text-white">
      <span
        className="h-3.5 w-3.5 shrink-0 rounded-full"
        style={{ backgroundColor: color }}
      />
      {children}
    </li>
  );
}

function GameRules() {
  return (
    <section
      className="w-full max-w-2xl rounded-xl bg-[#1d5f63]/75 p-6 text-white backdrop-blur-sm"
      aria-labelledby="rules-title"
    >
        <h2 id="rules-title" className="mb-1 text-center text-xl font-bold uppercase text-[#a3f7f3]">
        Reach the Ark first
        </h2>
        <p className="mb-6 text-center text-sm text-[#a3f7f3]/60">
        Save the last fishes of humanity.
        </p>
      <div className="flex flex-col items-center justify-center gap-6 sm:flex-row sm:gap-12">
        {/* Pavé de touches */}
        <div className="flex flex-col items-center gap-2">
          <div className="flex items-end gap-6">
            <div className="grid grid-cols-3 gap-1.5">
              <span />
              <Key color={COLORS.jump}>↑</Key>
              <span />
              <Key color={COLORS.move}>←</Key>
              <Key color={COLORS.fall}>↓</Key>
              <Key color={COLORS.move}>→</Key>
            </div>
            <Key color={COLORS.dash} wide>⇧ Shift</Key>
          </div>
          <p className="m-0 text-xs text-white/80">
            or ZQSD / WASD · Space to jump
          </p>
        </div>

        <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
          <LegendItem color={COLORS.move}>Move</LegendItem>
          <LegendItem color={COLORS.jump}>Jump, hold to glide</LegendItem>
          <LegendItem color={COLORS.fall}>Fast fall</LegendItem>
          <LegendItem color={COLORS.dash}>Dash, hold to run</LegendItem>
        </ul>
      </div>
    </section>
  );
}

export default GameRules;