// Ícones próprios em SVG, no traço arredondado das telas de referência.
const svg = (body: string, box = '0 0 48 48') => `<svg viewBox="${box}" aria-hidden="true">${body}</svg>`;
const line = (d: string, w = 7) => svg(`<path d="${d}" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`);

export const icons = {
  back: line('M40 24H10M22 11 9 24l13 13'),
  next: line('M8 24h30M26 11l13 13-13 13'),
  left: line('M30 9 15 24l15 15', 10),
  right: line('M18 9l15 15-15 15', 10),
  check: line('M10 25l9 9 19-20', 7),
  pause: svg('<rect x="11" y="9" width="9" height="30" rx="4" fill="currentColor"/><rect x="28" y="9" width="9" height="30" rx="4" fill="currentColor"/>'),
  gear: svg('<path fill="currentColor" fill-rule="evenodd" d="M20 4h8l1.4 5.6 3.4 1.4 5-3 5.6 5.7-3 5 1.4 3.3L47 24v0l-5.200 1.900-1.400 3.400 3 5-5.600 5.700-5-3-3.400 1.400L28 44h-8l-1.400-5.600-3.400-1.400-5 3-5.600-5.700 3-5-1.400-3.400L1 24l5.200-2 1.400-3.300-3-5L10.200 8l5 3 3.400-1.400zM24 17a7 7 0 1 0 0 14 7 7 0 0 0 0-14z"/>'),
  star: svg('<path d="M24 4.500c1.300 0 2.400.8 3 2l4.300 9.200 10 1.300c2.700.4 3.800 3.600 1.900 5.500l-7.300 7 1.900 9.900c.5 2.700-2.300 4.800-4.700 3.500L24 38l-9.100 4.900c-2.400 1.300-5.200-.8-4.700-3.500l1.900-9.900-7.300-7c-1.900-1.900-.8-5.100 1.900-5.500l10-1.300L21 6.500c.6-1.200 1.700-2 3-2z" fill="#ffc61a" stroke="#f09a00" stroke-width="2.500"/><path d="M17 20l5-9" stroke="#fff3b8" stroke-width="3" stroke-linecap="round"/>'),
  rocket: svg('<path d="M15 33c-5 1-8 6-9 10 5 0 10-3 11-7z" fill="#ffc928"/><path d="M13 22 6 28l7 2zM26 35l-6 7-2-7z" fill="#ef363b" stroke="#152b57" stroke-width="1.500"/><path d="M42 5c-12 0-22 8-28 22l8 8C36 29 43 18 42 5z" fill="#fff8ea" stroke="#152b57" stroke-width="2"/><path d="M42 5c-5 0-9 1.200-13 3.500L39 18c2.200-4 3.200-8 3-13z" fill="#ef363b"/><circle cx="28" cy="20" r="4.500" fill="#59c8f5" stroke="#152b57" stroke-width="2"/>'),
  mola: svg('<rect x="9" y="38" width="30" height="7" rx="3.500" fill="#ffc928" stroke="#152b57" stroke-width="2"/><path d="M15 36l18-4-18-4 18-4-18-4 18-3" fill="none" stroke="#7d93b8" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><path d="M8 13c0-5 7-9 16-9s16 4 16 9c0 3-7 4-16 4S8 16 8 13z" fill="#ef363b" stroke="#152b57" stroke-width="2"/>'),
  bolha: svg('<circle cx="24" cy="24" r="19" fill="#aee9ff" fill-opacity=".75" stroke="#2fa8e8" stroke-width="3"/><path d="M12 22c1-6 5-9 10-10" stroke="#fff" stroke-width="4" stroke-linecap="round" fill="none"/><path d="M35 29c-1.500 4-5 6.500-9 7" stroke="#d58cf0" stroke-width="4" stroke-linecap="round" fill="none"/>'),
  gift: svg('<rect x="8" y="20" width="32" height="23" rx="5" fill="currentColor" opacity=".35"/><rect x="5" y="13" width="38" height="10" rx="4" fill="currentColor" opacity=".55"/><path d="M24 13v30" stroke="currentColor" stroke-width="5" opacity=".6"/>'),
  flag: svg('<path d="M9 5v39" stroke="#ffc928" stroke-width="5" stroke-linecap="round"/><path d="M12 7h30v22H12z" fill="#fff"/><path d="M12 7h7.500v7.300H12zM27 7h7.500v7.300H27zM19.500 14.300H27v7.300h-7.500zM34.500 14.300H42v7.300h-7.500zM12 21.600h7.500V29H12zM27 21.600h7.500V29H27z" fill="#152b57"/>'),
};
