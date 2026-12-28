export type Emblem = 'star' | 'sun' | 'glasses' | 'flower' | 'leaf' | 'heart' | 'bolt' | 'paw';
export type Hair = 'curls' | 'buns' | 'swept' | 'bob' | 'waves' | 'braids' | 'cap' | 'dog';

/** Aparência de um piloto e do kart dele. O formato e a física são iguais para todos. */
export interface Driver {
  id: string;
  name: string;
  /** arquivos em public/pilots, gerados da folha de personagem */
  sheet?: string;
  skin: string;
  hairColor: string;
  hair: Hair;
  shirt: string;
  shorts: string;
  shoes: string;
  emblem: Emblem;
  kart: {
    main: string;
    bumper: string;
    side: string;
    stripe: string;
    seat: string;
    hood: string;
    accent: string;
  };
}

const CREAM = '#fbe9cb';

export const DRIVERS: Driver[] = [
  {
    id: '01', name: 'Raul', sheet: 'raul', skin: '#f0a56f', hairColor: '#96421a', hair: 'curls',
    shirt: '#c4202a', shorts: '#c39a63', shoes: '#cc2630', emblem: 'star',
    kart: { main: '#c91c1c', bumper: '#c91c1c', side: CREAM, stripe: '#f5a01c', seat: '#b81a1c', hood: CREAM, accent: '#f58a1f' },
  },
  {
    id: '02', name: 'Luna', sheet: 'luna', skin: '#93522c', hairColor: '#35201a', hair: 'buns',
    shirt: '#ffc21a', shorts: '#4f7196', shoes: '#ffbf14', emblem: 'sun',
    kart: { main: '#ffc414', bumper: '#1c49b8', side: CREAM, stripe: '#1c49b8', seat: '#1c49b8', hood: '#ffc414', accent: '#ffc414' },
  },
  {
    id: '03', name: 'Bento', sheet: 'bento', skin: '#f6b483', hairColor: '#dda254', hair: 'swept',
    shirt: '#12857d', shorts: '#26385f', shoes: '#148a82', emblem: 'glasses',
    kart: { main: '#17a9a4', bumper: '#17a9a4', side: CREAM, stripe: '#1d3a63', seat: '#1d3a63', hood: '#17a9a4', accent: '#f58a1f' },
  },
  {
    id: '04', name: 'Mei', sheet: 'mei', skin: '#f3ae7c', hairColor: '#231f24', hair: 'bob',
    shirt: '#a873d1', shorts: '#ecdcb9', shoes: '#8f55b8', emblem: 'flower',
    kart: { main: '#ad7bd8', bumper: '#ad7bd8', side: CREAM, stripe: '#ad7bd8', seat: '#a06bcf', hood: CREAM, accent: CREAM },
  },
  {
    id: '05', name: 'Nico', sheet: 'nico', skin: '#e0975e', hairColor: '#4b2c1c', hair: 'waves',
    shirt: '#1c7a33', shorts: '#b08a55', shoes: '#1d8237', emblem: 'leaf',
    kart: { main: '#1c7c3c', bumper: '#1c7c3c', side: CREAM, stripe: '#8cc63f', seat: '#1c7c3c', hood: CREAM, accent: '#8cc63f' },
  },
  {
    id: '06', name: 'Maya', sheet: 'maya', skin: '#bd713f', hairColor: '#3b2420', hair: 'braids',
    shirt: '#f4696a', shorts: '#6b2850', shoes: '#f4696a', emblem: 'heart',
    kart: { main: '#ee5a6a', bumper: '#7a2150', side: '#ee5a6a', stripe: '#7a2150', seat: '#ee5a6a', hood: '#ee5a6a', accent: '#f4808a' },
  },
  {
    id: '07', name: 'Tom', sheet: 'tom', skin: '#e79c64', hairColor: '#6a381f', hair: 'cap',
    shirt: '#2248c4', shorts: '#a5a5a8', shoes: '#2450cf', emblem: 'bolt',
    kart: { main: '#1f43c0', bumper: '#1f43c0', side: '#4db4f2', stripe: '#fdf3dd', seat: '#1f43c0', hood: '#4db4f2', accent: '#f58a1f' },
  },
  {
    id: '08', name: 'Nunu', sheet: 'nunu', skin: '#f6f0e6', hairColor: '#f8f3ea', hair: 'dog',
    shirt: '#f0701c', shorts: '#8a5c34', shoes: '#f0701c', emblem: 'paw',
    kart: { main: '#f47c1c', bumper: '#f47c1c', side: CREAM, stripe: '#f47c1c', seat: '#ee6f16', hood: CREAM, accent: '#f58a1f' },
  },
];
