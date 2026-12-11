import {
  Bot,
  Cpu,
  FolderCode,
  Sparkles,
  Terminal,
  Zap,
} from 'lucide-react';

export function ServiceIcon({
  ikon,
  farge,
  size = 16,
}: {
  ikon: string;
  farge?: string;
  size?: number;
}) {
  const style = farge ? { color: farge } : undefined;
  switch (ikon) {
    case 'sparkles':
      return <Sparkles size={size} style={style} />;
    case 'zap':
      return <Zap size={size} style={style} />;
    case 'terminal':
      return <Terminal size={size} style={style} />;
    case 'folder':
      return <FolderCode size={size} style={style} />;
    case 'cpu':
      return <Cpu size={size} style={style} />;
    default:
      return <Bot size={size} style={style} />;
  }
}
