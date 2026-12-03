/* global jest */
jest.mock("react-native-worklets", () =>
  require("react-native-worklets/lib/module/mock")
);

jest.mock("react-native-reanimated", () => {
  const React = require("react");
  const { View, Text, ScrollView, Image, FlatList } = require("react-native");

  const useSharedValue = (initialValue) => {
    const ref = React.useRef({
      value: initialValue,
      get() {
        return ref.current.value;
      },
      set(next) {
        ref.current.value =
          typeof next === "function" ? next(ref.current.value) : next;
      },
    });
    return ref.current;
  };

  const createLayoutAnimationMock = () => {
    const builder = {
      duration: () => builder,
      delay: () => builder,
      easing: () => builder,
      reduceMotion: () => builder,
      springify: () => builder,
      damping: () => builder,
    };
    return builder;
  };

  return {
    __esModule: true,
    default: {
      View,
      Text,
      ScrollView,
      Image,
      FlatList,
      createAnimatedComponent: (Component) => Component,
    },
    View,
    Text,
    ScrollView,
    Image,
    FlatList,
    FadeIn: createLayoutAnimationMock(),
    FadeOut: createLayoutAnimationMock(),
    LinearTransition: createLayoutAnimationMock(),
    useSharedValue,
    useAnimatedStyle: (updater) => updater(),
    useDerivedValue: (updater) => {
      const value = updater();
      return { value, get: () => value };
    },
    useReducedMotion: () => false,
    withTiming: (toValue) => toValue,
    withSpring: (toValue) => toValue,
    withRepeat: (animation) => animation,
    withSequence: (...animations) => animations[animations.length - 1],
    cancelAnimation: jest.fn(),
    interpolateColor: (_value, _inputRange, outputRange) => outputRange[0],
    Easing: {
      bezier: () => (t) => t,
      linear: (t) => t,
      ease: (t) => t,
    },
    ReduceMotion: {
      System: "system",
      Always: "always",
      Never: "never",
    },
  };
});
