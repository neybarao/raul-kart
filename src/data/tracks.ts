import type { TrackData } from '../game/track';
import vila from './tracks/01-vila-dos-brinquedos.json';
import praia from './tracks/02-praia-dos-coqueiros.json';
import bosque from './tracks/03-bosque-encantado.json';
import reino from './tracks/05-reino-das-bolinhas.json';

/** `data` só existe nas pistas que já têm cenário 3D. As outras aparecem no menu como "Em breve". */
export interface TrackEntry {
  id: string;
  name: string;
  data?: TrackData;
}

export const TRACKS: TrackEntry[] = [
  { id: '01', name: 'Vila dos Brinquedos', data: vila },
  { id: '02', name: 'Praia dos Coqueiros', data: praia },
  { id: '03', name: 'Bosque Encantado', data: bosque },
  { id: '04', name: 'Parque das Cachoeiras' },
  { id: '05', name: 'Reino das Bolinhas', data: reino },
  { id: '06', name: 'Aquário Azul' },
  { id: '07', name: 'Neve no Chile', data: neve },
  { id: '08', name: 'Colinas da Toscana' },
];
