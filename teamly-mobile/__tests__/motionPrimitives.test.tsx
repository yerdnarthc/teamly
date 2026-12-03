import React from "react";
import { Text } from "react-native";
import * as Reanimated from "react-native-reanimated";
import { fireEvent, render, waitFor } from "@testing-library/react-native";
import {
  AnimatedContentFade,
  AnimatedSegmentedControl,
  AnimatedSkeletonBlock,
  AnimatedStatusBanner,
  PressableRow,
  SpinningIcon,
} from "@/components/MotionPrimitives";

describe("MotionPrimitives", () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("renders AnimatedStatusBanner, PressableRow, AnimatedSkeletonBlock, AnimatedContentFade, and SpinningIcon", async () => {
    const onRowPress = jest.fn();
    const { getByTestId, getByText } = await render(
      <>
        <AnimatedStatusBanner
          testID="test-banner"
          transitionKey="hello"
          className="bg-emerald-50"
        >
          <Text>Banner Ready</Text>
        </AnimatedStatusBanner>
        <PressableRow testID="test-row" onPress={onRowPress}>
          <Text>Row Item</Text>
        </PressableRow>
        <AnimatedSkeletonBlock className="h-10" />
        <AnimatedContentFade transitionKey="tab-1">
          <Text>Filtered Content</Text>
        </AnimatedContentFade>
        <SpinningIcon spinning={true}>
          <Text>Spinner</Text>
        </SpinningIcon>
      </>
    );

    expect(getByTestId("test-banner")).toBeTruthy();
    expect(getByText("Banner Ready")).toBeTruthy();
    expect(getByText("Filtered Content")).toBeTruthy();
    expect(getByText("Spinner")).toBeTruthy();

    fireEvent.press(getByTestId("test-row"));
    expect(onRowPress).toHaveBeenCalledTimes(1);
  });

  it("switches tabs cleanly in AnimatedSegmentedControl", async () => {
    const onChange = jest.fn();
    const { getByTestId } = await render(
      <AnimatedSegmentedControl
        options={[
          { key: "ALL", label: "All", testID: "seg-all" },
          { key: "RUNS", label: "Runs", testID: "seg-runs" },
        ]}
        value="ALL"
        onChange={onChange}
      />
    );

    fireEvent.press(getByTestId("seg-runs"));
    expect(onChange).toHaveBeenCalledWith("RUNS");
  });

  it("renders safely with useReducedMotion enabled", async () => {
    jest.spyOn(Reanimated, "useReducedMotion").mockReturnValue(true);

    const { getByText } = await render(
      <>
        <AnimatedStatusBanner transitionKey="rm">
          <Text>Reduced Banner</Text>
        </AnimatedStatusBanner>
        <AnimatedSkeletonBlock className="h-8" />
        <AnimatedContentFade transitionKey="rm-key">
          <Text>Reduced Fade</Text>
        </AnimatedContentFade>
        <SpinningIcon spinning={true}>
          <Text>Reduced Spinner</Text>
        </SpinningIcon>
      </>
    );

    await waitFor(() => {
      expect(getByText("Reduced Banner")).toBeTruthy();
      expect(getByText("Reduced Fade")).toBeTruthy();
      expect(getByText("Reduced Spinner")).toBeTruthy();
    });
  });
});
