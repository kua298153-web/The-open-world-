import { Flame, ArrowUpRight, X } from 'lucide-react';
import type { RigidBodySnapshot } from '../core/types';
import { MATERIAL_CATALOG } from '../core/units';

interface SelectedBodyInspectorProps {
  body: RigidBodySnapshot;
  onApplyImpulse: (id: string, impulse: [number, number, number]) => void;
  onHeatBody: (id: string, deltaK: number) => void;
  onClose: () => void;
}

export function SelectedBodyInspector({
  body,
  onApplyImpulse,
  onHeatBody,
  onClose,
}: SelectedBodyInspectorProps) {
  const speed = Math.hypot(
    body.linearVelocity[0],
    body.linearVelocity[1],
    body.linearVelocity[2],
  );
  const mat = MATERIAL_CATALOG[body.material];

  return (
    <div className="absolute bottom-3 left-3 z-20 w-72 bg-[#0B0E17] border border-slate-700 rounded p-3 shadow-lg">
      <div className="flex items-start justify-between gap-2 pb-2 border-b border-slate-800">
        <div className="min-w-0">
          <div className="text-xs font-semibold text-slate-100 truncate">{body.label}</div>
          <div className="text-[11px] font-mono text-slate-400">
            {mat.label} · Owner: {body.ownerEngine}
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="text-slate-400 hover:text-white p-0.5"
          aria-label="Close inspector"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 py-2 text-[11px] font-mono tabular-nums">
        <div>
          <dt className="text-slate-500">Mass</dt>
          <dd className="text-slate-200">{body.mass.toFixed(1)} kg</dd>
        </div>
        <div>
          <dt className="text-slate-500">Density</dt>
          <dd className="text-slate-200">{body.density} kg/m³</dd>
        </div>
        <div>
          <dt className="text-slate-500">Speed |v|</dt>
          <dd className="text-cyan-400">{speed.toFixed(2)} m/s</dd>
        </div>
        <div>
          <dt className="text-slate-500">Momentum |p|</dt>
          <dd className="text-slate-200">{body.momentumMag.toFixed(1)} N·s</dd>
        </div>
        <div>
          <dt className="text-slate-500">Kinetic E</dt>
          <dd className="text-cyan-400">{body.kineticEnergy.toFixed(1)} J</dd>
        </div>
        <div>
          <dt className="text-slate-500">Temp</dt>
          <dd className="text-amber-400">{body.temperatureK.toFixed(1)} K</dd>
        </div>
      </dl>

      <div className="flex items-center gap-1.5 pt-2 border-t border-slate-800">
        <button
          type="button"
          onClick={() => onApplyImpulse(body.id, [body.mass * 4.5, body.mass * 3.5, 0])}
          className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 text-[11px] font-medium bg-slate-900 border border-slate-700 text-cyan-300 rounded hover:border-cyan-500"
        >
          <ArrowUpRight className="w-3 h-3" />
          Impulse
        </button>
        <button
          type="button"
          onClick={() => onHeatBody(body.id, 60)}
          className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 text-[11px] font-medium bg-slate-900 border border-slate-700 text-amber-300 rounded hover:border-amber-500"
        >
          <Flame className="w-3 h-3" />
          Heat +60 K
        </button>
      </div>
    </div>
  );
}
