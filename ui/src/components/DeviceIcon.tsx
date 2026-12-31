import { Cloud, Computer, Laptop, Monitor, PcCase, Server, Terminal } from 'lucide-react';
import { MonitorModel } from '../model/monitorModel';

const icons = {
  computer: Monitor,
  desktop: Monitor,
  laptop: Laptop,
  mini: PcCase,
  workstation: Computer,
  server: Server,
  cloud: Cloud,
  linux: Terminal,
};

/** Unified multi-device fleet icon aligned with upstream v0.117.0 (#2438, #bfd3bc57). */
const FLEET_ICON_PATH =
  'M224 72h-12v-8a28 28 0 0 0-28-28H40a28 28 0 0 0-28 28v88a28 28 0 0 0 28 28h96v12a28 28 0 0 0 28 28h60a28 28 0 0 0 28-28v-92a28 28 0 0 0-28-28M40 156a4 4 0 0 1-4-4V64a4 4 0 0 1 4-4h144a4 4 0 0 1 4 4v8h-24a28 28 0 0 0-28 28v56Zm188 36a4 4 0 0 1-4 4h-60a4 4 0 0 1-4-4v-92a4 4 0 0 1 4-4h60a4 4 0 0 1 4 4Zm-104 16a12 12 0 0 1-12 12H88a12 12 0 0 1 0-24h24a12 12 0 0 1 12 12m88-84a12 12 0 0 1-12 12h-12a12 12 0 0 1 0-24h12a12 12 0 0 1 12 12';

export function FleetIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 256 256"
      fill="currentColor"
      className={className}
      aria-hidden="true"
      data-fleet-icon="true"
    >
      <path d={FLEET_ICON_PATH} />
    </svg>
  );
}

export function DeviceIcon({
  kind,
  className = 'w-4 h-4',
  strokeWidth = 1.9,
}: {
  kind?: string;
  className?: string;
  strokeWidth?: number;
}) {
  const normalized = MonitorModel.deviceKind(kind);
  const Icon = icons[normalized as keyof typeof icons] || Monitor;
  return (
    <Icon
      className={className}
      strokeWidth={strokeWidth}
      aria-hidden="true"
      data-device-kind={normalized}
    />
  );
}
