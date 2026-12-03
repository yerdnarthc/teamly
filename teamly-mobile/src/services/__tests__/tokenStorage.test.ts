import * as SecureStore from "expo-secure-store";
import { _resetMemoryCacheForTests, tokenStorage } from "../tokenStorage";

jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
}));

describe("tokenStorage", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    _resetMemoryCacheForTests();
  });

  it("caches access token in memory after first SecureStore read", async () => {
    (SecureStore.getItemAsync as jest.Mock).mockResolvedValueOnce("jwt-123");

    for (let i = 0; i < 10; i++) {
      await expect(tokenStorage.getAccessToken()).resolves.toBe("jwt-123");
    }
    expect(SecureStore.getItemAsync).toHaveBeenCalledTimes(1);
  });

  it("updates memory cache on saveTokens and clears on clearTokens", async () => {
    await tokenStorage.saveTokens("acc-1", "ref-1");
    expect(await tokenStorage.getAccessToken()).toBe("acc-1");
    expect(await tokenStorage.getRefreshToken()).toBe("ref-1");
    expect(SecureStore.getItemAsync).not.toHaveBeenCalled();

    await tokenStorage.clearTokens();
    expect(await tokenStorage.getAccessToken()).toBeNull();
    expect(await tokenStorage.getRefreshToken()).toBeNull();
    expect(SecureStore.getItemAsync).not.toHaveBeenCalled();
  });
});
