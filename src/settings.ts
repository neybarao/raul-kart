// Preferências guardadas no aparelho.
export interface Settings {
  music: boolean;
  sound: boolean;
  vibration: boolean;
  assist: boolean;
  reducedMotion: boolean;
  driver: string;
  track: string;
}

const KEY = 'raul-kart';

function load(): Settings {
  const base: Settings = {
    music: true, sound: true, vibration: true, assist: true,
    reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
    driver: '01',
    track: '01',
  };
  try {
    return { ...base, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
  } catch {
    return base;
  }
}

export const settings = load();

export function save(): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // navegação privada: vale só para esta sessão
  }
}
