const svg = (path: string, size = 16, width = 2) => () => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={path} />
  </svg>
);

export const Plus = svg("M12 5v14M5 12h14");
export const ArrowUp = svg("M6 14l6-6 6 6");
export const ArrowDown = svg("M6 10l6 6 6-6");
export const Back = svg("M15 6l-6 6 6 6");
export const Check = svg("M5 12.5l4.5 4.5L19 7.5");
export const Send = svg("M4 12l16-8-6 16-2.5-6.5z", 15);
export const Close = svg("M6 6l12 12M18 6L6 18", 18);
export const Folder = svg("M3 6h6l2 2h10v11H3z", 18);
export const Trash = svg("M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3", 18);
export const Home = svg("M4 11l8-6.5 8 6.5M6 9.5V19h12V9.5", 14);
export const Archive = svg("M3 5h18v4H3zM5 9v10h14V9M10 13h4", 18);
export const Pencil = svg("M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4", 14);
export const Eye = svg("M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z", 14);
export const Copy = svg("M9 9h11v11H9zM5 15H4V4h11v1", 14);
export const Sync = svg("M20 11a8 8 0 0 0-14.5-4.5L4 8M4 4v4h4M4 13a8 8 0 0 0 14.5 4.5L20 16M20 20v-4h-4", 16);
export const Link = svg("M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1", 16);
export const Mic = svg("M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3");
