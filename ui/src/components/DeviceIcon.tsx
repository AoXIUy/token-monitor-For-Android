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
