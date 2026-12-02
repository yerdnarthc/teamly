import React from "react";
import { Text } from "react-native";
import { render } from "@testing-library/react-native";
import { SemanticBadge } from "@/components/SemanticBadge";

describe("SemanticBadge", () => {
  it("renders label and testID", async () => {
    const { getByTestId, getByText } = await render(
      <SemanticBadge testID="badge-test" label="In Progress" tone="info" />
    );

    expect(getByTestId("badge-test")).toBeTruthy();
    expect(getByText("In Progress")).toBeTruthy();
  });

  it("renders custom dotColor dot when passed", async () => {
    const { getByTestId } = await render(
      <SemanticBadge
        testID="subject-badge"
        label="CS 101"
        dotColor="#2563eb"
        variant="inline"
      />
    );

    const dot = getByTestId("subject-badge-dot");
    expect(dot).toBeTruthy();
    expect(dot.props.style).toEqual({ backgroundColor: "#2563eb" });
  });

  it("defaults showDot off for neutral without dotColor, on for semantic tones, and off when icon is provided", async () => {
    const neutral = await render(
      <SemanticBadge testID="neutral-badge" label="General" />
    );
    expect(neutral.queryByTestId("neutral-badge-dot")).toBeNull();

    const success = await render(
      <SemanticBadge testID="success-badge" label="Completed" tone="success" />
    );
    expect(success.getByTestId("success-badge-dot")).toBeTruthy();

    const danger = await render(
      <SemanticBadge testID="danger-badge" label="Overdue" tone="danger" />
    );
    expect(danger.getByTestId("danger-badge-dot")).toBeTruthy();

    const withIcon = await render(
      <SemanticBadge
        testID="icon-badge"
        label="Due Today"
        tone="warning"
        icon={<Text>!</Text>}
      />
    );
    expect(withIcon.queryByTestId("icon-badge-dot")).toBeNull();
  });
});
