/** G-1..3 are shared. Only the Voyage engineer may deploy the heavy G-4. */
export const DRONE_FORMS = {
  1:{name:'浮游炮台',period:24,reach:460,power:1},
  2:{name:'环雷炮台',period:30,reach:185,power:1.15},
  3:{name:'猎击炮台',period:12,reach:540,power:.72},
  4:{name:'G-4 破潮者',period:42,reach:560,power:2.1},
} as const;
export type DroneForm = keyof typeof DRONE_FORMS;
