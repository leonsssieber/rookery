// One small stroked icon set, drawn for Rookery on a 24px grid.
const PATHS: Record<string, string> = {
  home: "M3 11 12 4l9 7M5.5 9.5V20h13V9.5M10 20v-5h4v5",
  play: "M12 3.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5ZM9.5 8.8 8 15h8l-1.5-6.2M7 15h10l1 3H6zM5 20.5h14",
  puzzle: "M4 8h4a2 2 0 1 1 4 0h4v4a2 2 0 1 1 0 4v4h-4a2 2 0 1 0-4 0H4v-4a2 2 0 1 0 0-4z",
  bot: "M12 3v3M6 7h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2ZM9 12h.01M15 12h.01M9 16h6",
  analysis: "M4 20V10M10 20V4M16 20v-7M22 20H2",
  watch: "M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12Zm10-3a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z",
  trophy: "M8 4h8v5a4 4 0 0 1-8 0zM8 6H4.5a3 3 0 0 0 3.5 4M16 6h3.5a3 3 0 0 1-3.5 4M12 13v4M8 20h8M9.5 17h5v3h-5z",
  user: "M12 4a4 4 0 1 1 0 8 4 4 0 0 1 0-8ZM4 20.5c1.5-4 4.5-6 8-6s6.5 2 8 6",
  settings: "M12 9a3 3 0 1 1 0 6 3 3 0 0 1 0-6ZM12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1",
  bolt: "M13 2 5 13.5h6L10 22l8-11.5h-6z",
  menu: "M4 7h16M4 12h16M4 17h16",
  grid: "M4 4h16v16H4zM4 10h16M4 15h16M10 4v16M15 4v16",
  trend: "M3 17l6-6 4 4 8-8M15 7h6v6",
  timer: "M12 7v5l3 2M9 2.5h6M12 4.5a8 8 0 1 1 0 16 8 8 0 0 1 0-16Z",
  flag: "M5 21V4M5 4h11l-2 4 2 4H5",
  handshake: "M2 11l4-4 4 2 3-2 4 1 5 3M6 13l3 3a1.5 1.5 0 0 0 2-2M10 15l2 2a1.5 1.5 0 0 0 2-2M13 14l1.5 1.5a1.5 1.5 0 0 0 2-2L13 10",
  flip: "M7 4v14M7 18l-3-3M7 18l3-3M17 20V6M17 6l-3 3M17 6l3 3",
  link: "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1",
  logout: "M14 4h5v16h-5M10 8l-4 4 4 4M6 12h10",
  login: "M10 4H5v16h5M14 8l4 4-4 4M18 12H8",
  import: "M12 3v12M7 10l5 5 5-5M4 15v5h16v-5",
  bulb: "M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2V16h5v-.1c0-.8.4-1.5 1-2A6 6 0 0 0 12 3Z",
  next: "M9 5l7 7-7 7",
  retry: "M4 12a8 8 0 1 0 2.4-5.7M4 4v4.5h4.5",
  chevron: "M6 9l6 6 6-6",
  bullet: "M4.5 19.5l3-3M7 17l9.5-9.5C18 6 20 4 20 4s-2 2-3.5 3.5L7 17l-3-3 9.5-9.5",
  hourglass: "M7 3h10M7 21h10M8 3c0 4.5 8 5.5 8 9s-8 4.5-8 9M16 3c0 4.5-8 5.5-8 9s8 4.5 8 9",
  check: "M5 12.5l4.5 4.5L19 7",
  cross: "M6.5 6.5l11 11M17.5 6.5l-11 11",
  friends: "M9 4.5a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7ZM2.5 20c1-3.5 3.5-5.5 6.5-5.5s5.5 2 6.5 5.5M16 5a3 3 0 0 1 0 6M18 14.5c1.8.6 3 2.4 3.5 5",
  addUser: "M10 4.5a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7ZM3.5 20c1-3.5 3.5-5.5 6.5-5.5 1.5 0 2.8.5 3.9 1.3M19 14v6M16 17h6",
  search: "M10.5 4a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13ZM15.5 15.5 20 20",
  eye: "M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12Zm10-3a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z",
};

export function Icon({ name, size = 20 }: { name: keyof typeof PATHS | string; size?: number }) {
  return (
    <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name] ?? ""} />
    </svg>
  );
}
