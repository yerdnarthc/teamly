import React from "react";
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
} from "react-native";
import { useRouter } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { SafeAreaView } from "react-native-safe-area-context";
import { useColorScheme } from "nativewind";
import { BookOpen, CheckCircle2, ArrowRight } from "lucide-react-native";
import { useAuthStore } from "../src/stores/authStore";

export default function HomeScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { isAuthenticated, isLoading, logout } = useAuthStore();
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";

  return (
    <SafeAreaView
      edges={["top", "bottom", "left", "right"]}
      className="flex-1 bg-slate-100 dark:bg-[#090d16]"
    >
      <ScrollView
        contentContainerStyle={{
          flexGrow: 1,
          justifyContent: "space-between",
          paddingHorizontal: 24,
          paddingVertical: 32,
        }}
        showsVerticalScrollIndicator={false}
      >
        {/* Top Zone: Brand Header & Framing */}
        <View className="pt-8">
          <View className="w-12 h-12 bg-brand-50 dark:bg-slate-900 border border-brand-200 dark:border-slate-700 rounded-none justify-center items-center mb-6">
            <BookOpen size={22} color={isDark ? "#3b82f6" : "#2563eb"} />
          </View>

          <Text className="text-[30px] font-bold leading-[1.15] tracking-tight text-slate-900 dark:text-slate-50 mb-3">
            Teamly
          </Text>
          <Text className="text-sm leading-5 text-slate-600 dark:text-slate-400 max-w-sm">
            Your academic assignment command center. Keep Microsoft Teams
            coursework and your study progress organized in one place.
          </Text>

          <View className="mt-8 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-none p-4">
            <Text className="text-[11px] font-bold uppercase tracking-[0.08em] text-slate-500 dark:text-slate-400 mb-2">
              Built for focus between classes
            </Text>
            <Text className="text-sm leading-5 text-slate-700 dark:text-slate-300">
              Review synced deadlines, break down instructions into subtasks, and
              track your own status without overwriting Teams data.
            </Text>
          </View>
        </View>

        {/* Bottom Zone: Anchored Action Dock */}
        <View className="w-full pt-8">
          {isLoading ? (
            <View className="flex-row items-center justify-center min-h-[48px] bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-none px-4 py-3.5">
              <ActivityIndicator
                size="small"
                color={isDark ? "#3b82f6" : "#2563eb"}
              />
              <Text className="text-sm text-slate-600 dark:text-slate-400 ml-2.5">
                Checking session...
              </Text>
            </View>
          ) : isAuthenticated ? (
            <View>
              <View className="flex-row items-center p-3.5 bg-emerald-50 dark:bg-emerald-950/50 rounded-none mb-3 border border-emerald-300 dark:border-emerald-800">
                <CheckCircle2 size={18} color="#16a34a" />
                <Text className="text-sm font-medium text-emerald-800 dark:text-emerald-200 ml-2.5">
                  Session active
                </Text>
              </View>

              <TouchableOpacity
                onPress={() => router.push("/(tabs)")}
                accessibilityRole="button"
                className="w-full min-h-[48px] bg-brand-600 py-4 px-6 rounded-none items-center justify-center flex-row mb-2.5"
              >
                <Text className="text-white font-semibold text-base mr-2">
                  Open Dashboard
                </Text>
                <ArrowRight size={18} color="#ffffff" />
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => {
                  logout();
                  queryClient.clear();
                }}
                accessibilityRole="button"
                className="w-full min-h-[48px] bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 py-3.5 px-5 rounded-none items-center justify-center"
              >
                <Text className="text-slate-900 dark:text-slate-100 font-semibold text-base">
                  Sign Out
                </Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View>
              <TouchableOpacity
                onPress={() => router.push("/login")}
                accessibilityRole="button"
                className="w-full min-h-[48px] bg-brand-600 py-4 px-6 rounded-none items-center justify-center flex-row mb-2.5"
              >
                <Text className="text-white font-semibold text-base mr-2">
                  Sign In
                </Text>
                <ArrowRight size={18} color="#ffffff" />
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => router.push("/register")}
                accessibilityRole="button"
                className="w-full min-h-[48px] bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 py-3.5 px-5 rounded-none items-center justify-center"
              >
                <Text className="text-slate-900 dark:text-slate-100 font-semibold text-base">
                  Create Student Account
                </Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
