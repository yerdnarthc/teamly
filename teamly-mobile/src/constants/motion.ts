import { Easing, ReduceMotion } from "react-native-reanimated";

export const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
export const EASE_IN_OUT = Easing.bezier(0.77, 0, 0.175, 1);

export const DURATION_PRESS = 120;
export const DURATION_MICRO = 180;
export const DURATION_PROGRESS = 260;
export const DURATION_STEP = 280;
export const DURATION_SPLASH_BACKDROP_IN = 120;
export const DURATION_SPLASH_ENTER = 180;
export const DURATION_SPLASH_EXIT = 160;
export const DURATION_SPLASH_PULSE = 420;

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

export const TIMING_SPLASH_BACKDROP_IN = {
  duration: DURATION_SPLASH_BACKDROP_IN,
  easing: EASE_OUT,
  reduceMotion: ReduceMotion.System,
} as const;

export const TIMING_SPLASH_ENTER = {
  duration: DURATION_SPLASH_ENTER,
  easing: EASE_OUT,
  reduceMotion: ReduceMotion.System,
} as const;

export const SPRING_SPLASH_ENTER = {
  duration: 420,
  dampingRatio: 0.68,
  reduceMotion: ReduceMotion.System,
} as const;

export const TIMING_SPLASH_EXIT = {
  duration: DURATION_SPLASH_EXIT,
  easing: EASE_OUT,
  reduceMotion: ReduceMotion.System,
} as const;

export const TIMING_SPLASH_PULSE = {
  duration: DURATION_SPLASH_PULSE,
  easing: EASE_IN_OUT,
  reduceMotion: ReduceMotion.System,
} as const;

export const SPRING_ACTIVE_CELL = {
  duration: 220,
  dampingRatio: 0.9,
  reduceMotion: ReduceMotion.System,
} as const;

export const TIMING_PROGRESS = {
  duration: DURATION_PROGRESS,
  easing: EASE_OUT,
  reduceMotion: ReduceMotion.System,
} as const;

export const SPRING_CHECK = {
  duration: 240,
  dampingRatio: 0.62,
  reduceMotion: ReduceMotion.System,
} as const;
