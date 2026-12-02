import React from "react";
import { Text, View } from "react-native";

export type SemanticTone = "neutral" | "info" | "success" | "warning" | "danger";
export type SemanticBadgeVariant = "surface" | "inline";

export interface SemanticBadgeProps {
  label: string;
  tone?: SemanticTone;
  variant?: SemanticBadgeVariant;
  dotColor?: string;
  showDot?: boolean;
  icon?: React.ReactNode;
  mono?: boolean;
  truncate?: boolean;
  testID?: string;
  className?: string;
}

const DOT_CLASSES: Record<SemanticTone, string> = {
  neutral: "bg-slate-400 dark:bg-slate-500",
  info: "bg-blue-500 dark:bg-blue-400",
  success: "bg-emerald-500 dark:bg-emerald-400",
  warning: "bg-amber-500 dark:bg-amber-400",
  danger: "bg-rose-500 dark:bg-rose-400",
};

const TEXT_CLASSES: Record<SemanticTone, string> = {
  neutral: "text-slate-600 dark:text-slate-300",
  info: "text-slate-700 dark:text-slate-200",
  success: "text-slate-700 dark:text-slate-200",
  warning: "text-slate-700 dark:text-slate-200",
  danger: "text-rose-600 dark:text-rose-400",
};

const CONTAINER_CLASSES: Record<SemanticBadgeVariant, string> = {
  surface:
    "bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-[6px] flex-row items-center self-start",
  inline: "flex-row items-center self-start",
};

/**
 * Calm, borderless semantic indicator using a neutral tonal surface or inline
 * layout with a subtle colored dot or leading icon.
 */
export function SemanticBadge({
  label,
  tone = "neutral",
  variant = "surface",
  dotColor,
  showDot,
  icon,
  mono = false,
  truncate = false,
  testID,
  className,
}: SemanticBadgeProps) {
  const shouldShowDot = showDot ?? (Boolean(dotColor) || (tone !== "neutral" && !icon));

  const containerClasses = [
    CONTAINER_CLASSES[variant],
    truncate ? "max-w-full" : "",
    className ?? "",
  ]
    .filter(Boolean)
    .join(" ");

  const textClasses = [
    "text-[11px] font-medium",
    TEXT_CLASSES[tone],
    mono ? "font-mono" : "",
    truncate ? "flex-shrink" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <View testID={testID} className={containerClasses}>
      {icon ? <View className="mr-1">{icon}</View> : null}
      {!icon && shouldShowDot ? (
        dotColor ? (
          <View
            testID={testID ? `${testID}-dot` : "semantic-badge-dot"}
            className="w-1.5 h-1.5 rounded-full mr-1.5 flex-shrink-0"
            style={{ backgroundColor: dotColor }}
          />
        ) : (
          <View
            testID={testID ? `${testID}-dot` : "semantic-badge-dot"}
            className={`w-1.5 h-1.5 rounded-full mr-1.5 flex-shrink-0 ${DOT_CLASSES[tone]}`}
          />
        )
      ) : null}
      <Text
        className={textClasses}
        numberOfLines={truncate ? 1 : undefined}
        ellipsizeMode={truncate ? "tail" : undefined}
      >
        {label}
      </Text>
    </View>
  );
}
