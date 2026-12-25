// Ícones vetoriais próprios do Connect Med (SVG, traço limpo).
// Substituem todos os emojis da interface: o nome semântico vem dos dados
// (especialidades, menus, cartões) e o desenho é sempre este componente.
const PATHS: Record<string, React.ReactNode> = {
  home: <><path d="M4 11l8-7 8 7" /><path d="M6 9.5V20h12V9.5" /><path d="M10 20v-5h4v5" /></>,
  calendar: <><rect x="4" y="5" width="16" height="15" rx="2" /><path d="M4 10h16M8 3v4M16 3v4" /></>,
  pill: <><rect x="3.5" y="8.5" width="17" height="7" rx="3.5" transform="rotate(-45 12 12)" /><path d="M8.5 8.5l7 7" /></>,
  paperclip: <path d="M20 12.5l-8.2 8.2a5.5 5.5 0 0 1-7.8-7.8L12 4.9a3.7 3.7 0 0 1 5.2 5.2l-7.6 7.6a1.8 1.8 0 0 1-2.6-2.6l6.8-6.8" />,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4.5 20.5c1.4-3.4 4.2-5 7.5-5s6.1 1.6 7.5 5" /></>,
  users: <><circle cx="9" cy="8.5" r="3.5" /><path d="M3 20c1.1-3 3.3-4.5 6-4.5s4.9 1.5 6 4.5" /><path d="M15.5 5.6a3.5 3.5 0 0 1 0 5.9M17.8 15.9c1.6.7 2.7 2 3.2 4.1" /></>,
  card: <><rect x="3" y="6" width="18" height="13" rx="2.5" /><path d="M3 10.5h18M7 15.5h4" /></>,
  stethoscope: <><path d="M6 3v6a4 4 0 0 0 8 0V3" /><path d="M6 3H4.5M14 3h1.5" /><path d="M10 13v3a5 5 0 0 0 10 0v-1" /><circle cx="20" cy="12" r="2" /></>,
  child: <><circle cx="12" cy="8" r="3.5" /><path d="M5.5 20.5c1.2-3 3.6-4.5 6.5-4.5s5.3 1.5 6.5 4.5" /><path d="M12 4.5V3" /></>,
  brain: <path d="M9.5 4A3.5 3.5 0 0 0 6 7.5c-1.7.6-2.7 2-2.7 3.7 0 1.2.6 2.3 1.5 3A3.8 3.8 0 0 0 9.5 20c.9 0 1.7-.3 2.5-.8V5.2C11.2 4.4 10.4 4 9.5 4Zm5 0c.9 0 1.7.4 2.5 1.2v13c-.8.5-1.6.8-2.5.8a3.8 3.8 0 0 1-4.7-5.8c.9-.7 1.5-1.8 1.5-3 0-1.7-1-3.1-2.7-3.7A3.5 3.5 0 0 1 14.5 4Z" transform="scale(-1 1) translate(-24 0)" />,
  chat: <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H12l-4.5 4v-4H6.5A2.5 2.5 0 0 1 4 13.5v-8Z" />,
  sparkles: <><path d="M12 3l1.7 5.3L19 10l-5.3 1.7L12 17l-1.7-5.3L5 10l5.3-1.7L12 3Z" /><path d="M18.5 15.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8.8-2.2Z" /></>,
  flower: <><circle cx="12" cy="12" r="2.2" /><path d="M12 9.8c-2.2-2-2.2-5.3 0-6.8 2.2 1.5 2.2 4.8 0 6.8Zm2.2 2.2c2-2.2 5.3-2.2 6.8 0-1.5 2.2-4.8 2.2-6.8 0Zm-2.2 2.2c2.2 2 2.2 5.3 0 6.8-2.2-1.5-2.2-4.8 0-6.8Zm-2.2-2.2c-2 2.2-5.3 2.2-6.8 0 1.5-2.2 4.8-2.2 6.8 0Z" /></>,
  heart: <path d="M12 20.3S4 15.4 4 9.6A4.4 4.4 0 0 1 12 6.4a4.4 4.4 0 0 1 8 3.2c0 5.8-8 10.7-8 10.7Z" />,
  leaf: <><path d="M5 19C5 10 11 4.5 20 4c.5 9-5 15-14 15" /><path d="M5 19c2-5.5 5.5-9 10-11.5" /></>,
  bone: <path d="M7.5 10.5a2.8 2.8 0 1 1 2.8-4l3.4 3.4a2.8 2.8 0 1 1 4 2.8 2.8 2.8 0 1 1-2.8 4l-3.4-3.4a2.8 2.8 0 1 1-4-2.8Z" />,
  scale: <><path d="M12 4v13M6 20h12M12 6H5m7 0h7" /><path d="M5 6l-2.2 5a3.4 3.4 0 0 0 4.4 0L5 6Zm14 0l-2.2 5a3.4 3.4 0 0 0 4.4 0L19 6Z" /></>,
  eye: <><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" /><circle cx="12" cy="12" r="3" /></>,
  activity: <path d="M3 12h4l2.5-6 4 11 2.5-5H21" />,
  building: <><rect x="5" y="3.5" width="14" height="17" rx="1.5" /><path d="M9 7.5h2M13 7.5h2M9 11h2M13 11h2M9 14.5h2M13 14.5h2M10.5 20.5v-3h3v3" /></>,
  shield: <><path d="M12 3l7 2.5V11c0 4.8-3 8.2-7 10-4-1.8-7-5.2-7-10V5.5L12 3Z" /><path d="m9 11.5 2.2 2.2L15.5 9.5" /></>,
  handshake: <><path d="M8.5 12.5 4 8l2.5-2.5L12 9l5.5-3.5L20 8l-4.5 4.5" /><path d="m8.5 12.5 3 3a2 2 0 0 0 2.8 0l1.2-1.2" /><path d="m6 15 2.5 2.5" /></>,
  phone: <><rect x="7" y="2.5" width="10" height="19" rx="2.5" /><path d="M11 18.5h2" /></>,
  bot: <><rect x="4.5" y="8" width="15" height="11" rx="3" /><path d="M12 8V4.5M12 4.5h.01" /><circle cx="9" cy="13.5" r="1" fill="currentColor" stroke="none" /><circle cx="15" cy="13.5" r="1" fill="currentColor" stroke="none" /><path d="M9.5 16.8h5" /></>,
  microscope: <><path d="M10 3.5 13.5 7 9 11.5 5.5 8 10 3.5Z" /><path d="m8 13 4.5 4.5M5 21h14M12 17.5V21" /><path d="M14 10.5a5.5 5.5 0 0 1-4 6" /></>,
  hospital: <><rect x="4.5" y="4" width="15" height="16.5" rx="1.5" /><path d="M12 7.5v6M9 10.5h6M10 20.5v-3.5h4v3.5" /></>,
  bolt: <path d="M13 2.5 4.5 13.5H11L9.8 21.5 18.5 10H12l1-7.5Z" />,
  chart: <><path d="M4 4v16h16" /><path d="M8 16v-5M12 16V8M16 16v-8" /></>,
  lock: <><rect x="5" y="10.5" width="14" height="9.5" rx="2" /><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" /><circle cx="12" cy="15.2" r="1.4" /></>,
  check: <path d="m4.5 12.5 5 5L19.5 7" />,
  video: <><rect x="3" y="6.5" width="12.5" height="11" rx="2.5" /><path d="m15.5 10.8 5-3.3v9l-5-3.3" /></>,
  star: <path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.5 9.7l5.9-.9L12 3.5Z" />,
  news: <><path d="M5 4h12v16H6.5A1.5 1.5 0 0 1 5 18.5v-14.5Z" /><path d="M17 8h2.5v10.5A1.5 1.5 0 0 1 18 20h-1M8 8h6M8 12h6M8 16h4" /></>,
  trophy: <><path d="M7 4h10v5a5 5 0 0 1-10 0V4Z" /><path d="M7 5.5H4a3 3 0 0 0 3.2 4.5M17 5.5h3a3 3 0 0 1-3.2 4.5M12 14v3.5M8.5 20.5h7M10 17.5h4l.7 3H9.3l.7-3Z" /></>,
  inbox: <><path d="M4 13.5 6.5 4.5h11L20 13.5V19a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 19v-5.5Z" /><path d="M4 13.5h5l1.2 2h3.6l1.2-2h5" /></>,
  clock: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>,
  headset: <><path d="M4.5 14v-2a7.5 7.5 0 0 1 15 0v2" /><rect x="3.5" y="13.5" width="4" height="6" rx="1.8" /><rect x="16.5" y="13.5" width="4" height="6" rx="1.8" /><path d="M19.5 19.5c0 1.4-1.6 2-4 2" /></>,
  file: <><path d="M7 3.5h7L19 8v12.5H7v-17Z" /><path d="M14 3.5V8h5M10 13h6M10 16.5h6" /></>,
  key: <><circle cx="8" cy="15.5" r="4.5" /><path d="m11.3 12.2 8.2-8.2M16.5 7l3 3M13.8 9.7l2.2 2.2" /></>,
  settings: <><circle cx="12" cy="12" r="3.2" /><path d="M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3M5.5 5.5l2.1 2.1M16.4 16.4l2.1 2.1M18.5 5.5l-2.1 2.1M7.6 16.4l-2.1 2.1" /></>,
  alert: <><path d="M12 4 2.8 20h18.4L12 4Z" /><path d="M12 10v4.5M12 17.3h.01" /></>,
  send: <path d="M21 3 10.2 13.8M21 3l-6.8 18-3.4-7.2L3.6 10.4 21 3Z" />,
  x: <path d="m6 6 12 12M18 6 6 18" />,
  search: <><circle cx="11" cy="11" r="6.5" /><path d="m16 16 5 5" /></>,
  camera: <><rect x="3" y="7" width="18" height="13" rx="2.5" /><circle cx="12" cy="13.5" r="3.5" /><path d="M8.5 7 10 4h4l1.5 3" /></>,
  mic: <><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" /></>,
  "mic-off": <><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3M4 4l16 16" /></>,
  "phone-call": <path d="M5 4h4l1.5 4.5L8 10.5a12 12 0 0 0 5.5 5.5l2-2.5L20 15v4a2 2 0 0 1-2.2 2A16.5 16.5 0 0 1 3 6.2 2 2 0 0 1 5 4Z" />,
  refresh: <><path d="M20 12a8 8 0 1 1-2.3-5.7" /><path d="M20.5 3.5v4h-4" /></>,
  signal: <path d="M4.5 20v-3.5M9.5 20V13M14.5 20V9.5M19.5 20V5.5" />,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  plus: <path d="M12 5v14M5 12h14" />,
  pause: <path d="M9 5v14M15 5v14" />,
  hourglass: <><path d="M7 3.5h10M7 20.5h10M8 3.5c0 5 8 5 8 8.5s-8 3.5-8 8.5M16 3.5c0 5-8 5-8 8.5s8 3.5 8 8.5" /></>,
  dot: <circle cx="12" cy="12" r="5" fill="currentColor" stroke="none" />,
};

export default function Icon({ name, className = "size-5" }: { name?: string; className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round" className={`inline-block shrink-0 ${className}`}>
      {PATHS[name ?? ""] ?? PATHS.activity}
    </svg>
  );
}
