import * as SecureStore from "expo-secure-store";
import { colorScheme } from "nativewind";
import { apiClient } from "../../services/apiClient";
import { useThemeStore } from "../themeStore";

jest.mock("nativewind", () => ({
  colorScheme: {
    set: jest.fn(),
  },
}));

jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
}));

jest.mock("../../services/apiClient", () => ({
  apiClient: {
    get: jest.fn(),
    patch: jest.fn(),
  },
}));

const mockedGet = apiClient.get as jest.Mock;
const mockedPatch = apiClient.patch as jest.Mock;
const mockedColorSchemeSet = colorScheme.set as jest.Mock;

describe("useThemeStore", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    useThemeStore.setState({ theme: "SYSTEM", isLoading: true });
  });

  afterEach(() => {
    jest.runOnlyPendingTimers();
    jest.useRealTimers();
  });

  it("loads confirmed server theme and clears isLoading", async () => {
    mockedGet.mockResolvedValueOnce({ data: { theme: "DARK" } });

    await useThemeStore.getState().loadTheme();

    expect(useThemeStore.getState()).toMatchObject({
      theme: "DARK",
      isLoading: false,
    });
  });

  it("falls back to SYSTEM when loadTheme fails", async () => {
    mockedGet.mockRejectedValueOnce(new Error("Network error"));

    await useThemeStore.getState().loadTheme();

    expect(useThemeStore.getState()).toMatchObject({
      theme: "SYSTEM",
      isLoading: false,
    });
  });

  it("rolls back optimistic theme on non-abort API errors", async () => {
    mockedGet.mockResolvedValueOnce({ data: { theme: "LIGHT" } });
    await useThemeStore.getState().loadTheme();

    mockedPatch.mockRejectedValueOnce(new Error("Server 500"));

    useThemeStore.getState().setTheme("DARK");
    expect(useThemeStore.getState().theme).toBe("DARK");
    expect(mockedColorSchemeSet).toHaveBeenCalledWith("dark");

    await jest.advanceTimersByTimeAsync(300);

    expect(mockedPatch).toHaveBeenCalledWith(
      "/auth/preferences/",
      { theme: "DARK" },
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    );
    expect(useThemeStore.getState().theme).toBe("LIGHT");
    expect(mockedColorSchemeSet).toHaveBeenLastCalledWith("light");
  });

  it("does not roll back theme on abort errors", async () => {
    mockedGet.mockResolvedValueOnce({ data: { theme: "LIGHT" } });
    await useThemeStore.getState().loadTheme();

    mockedPatch.mockRejectedValueOnce({
      name: "CanceledError",
      code: "ERR_CANCELED",
    });

    useThemeStore.getState().setTheme("DARK");
    await jest.advanceTimersByTimeAsync(300);

    expect(useThemeStore.getState().theme).toBe("DARK");
  });

  it("hydrates locally persisted theme and resets cleanly on logout", async () => {
    (SecureStore.getItemAsync as jest.Mock).mockResolvedValueOnce("DARK");
    await useThemeStore.getState().hydrateLocalTheme();
    expect(useThemeStore.getState()).toMatchObject({ theme: "DARK", isLoading: false });
    expect(mockedColorSchemeSet).toHaveBeenCalledWith("dark");

    useThemeStore.getState().reset();
    expect(useThemeStore.getState()).toMatchObject({ theme: "SYSTEM", isLoading: false });
    expect(mockedColorSchemeSet).toHaveBeenLastCalledWith("system");
  });
});
