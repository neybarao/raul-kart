// Números de jogabilidade. Distâncias em metros, tempos em segundos.
export const LAPS = 3;
export const KART_RADIUS = 1.15;

export const DRIVE = {
  maxSpeed: 20,
  accel: 11,
  brake: 16,
  coast: 5,
  /** giro máximo com a seta apertada, em rad/s */
  steerRate: 1.15,
  /** quão rápido o volante chega na posição pedida e volta ao centro */
  steerIn: 7,
  steerOut: 9,
  /** velocidade na grama, em relação à normal */
  grassFactor: 0.62,
  /** a partir daqui (além da zebra) o kart está na grama */
  grassLat: 6.9,
  /** centro do kart não passa daqui: é a cerca macia */
  wallLat: 9.4,
};

// Direção assistida: o kart acompanha parte da curva sozinho e se alinha à pista quando as setas são soltas.
export const ASSIST = {
  curve: 0.72,
  align: 1.9,
  /** começa a puxar de volta perto da borda */
  edgeLat: 4.4,
  edge: 0.32,
};

export const NITRO = {
  duration: 2.6,
  speed: 27.5,
  accel: 26,
  perStar: 0.12,
  /** carga por metro percorrido: uma volta rende um pouco menos de meia carga */
  perMeter: 0.0009,
};

export const PAD = { duration: 1.0, speed: 25 };
export const SPRING = { duration: 1.3, speed: 25.5, jump: 7.5 };
export const BUBBLE = { duration: 7 };
export const GRAVITY = 20;

export const STAR_RESPAWN = 9;
export const BOX_RESPAWN = 6;
export const PICKUP_RADIUS = 1.75;

// As caixas-surpresa (de onde saem mola e bolha) não estão no layout original: ficam entre os grupos de estrelas.
export const ITEM_BOXES = { fractions: [0.3, 0.62, 0.86], offsets: [-3.1, 0, 3.1] };

export const GRID = { first: 6, row: 5, lat: 2.7, playerSlot: 4 };
export const COUNTDOWN = 3.6;
