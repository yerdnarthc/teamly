import { useColorScheme } from "nativewind";
import { useThemeStore } from "@/stores/themeStore";

export function useResolvedDark(): boolean {
  const { colorScheme } = useColorScheme();
  const theme = useThemeStore((s) => s.theme);
  if (theme === "DARK") return true;
  if (theme === "LIGHT") return false;
  return colorScheme === "dark";
}
