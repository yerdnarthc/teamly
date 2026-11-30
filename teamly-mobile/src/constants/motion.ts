import { Easing, ReduceMotion } from "react-native-reanimated";

export const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
export const EASE_IN_OUT = Easing.bezier(0.77, 0, 0.175, 1);

export const DURATION_PRESS = 120;
export const DURATION_MICRO = 180;
export const DURATION_STEP = 280;

export const TIMING_PRESS = {
  duration: DURATION_PRESS,
  easing: EASE_OUT,
  reduceMotion: ReduceMotion.System,
} as const;

export const TIMING_MICRO = {
  duration: DURATION_MICRO,
  easing: EASE_OUT,
  reduceMotion: ReduceMotion.System,
} as const;

export const TIMING_STEP = {
  duration: DURATION_STEP,
  easing: EASE_IN_OUT,
  reduceMotion: ReduceMotion.System,
} as const;

export const SPRING_ACTIVE_CELL = {
  duration: 220,
  dampingRatio: 0.9,
  reduceMotion: ReduceMotion.System,
} as const;
