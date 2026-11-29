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
import {
  CheckCircle2,
  ArrowRight,
  RefreshCw,
  ListChecks,
  ShieldCheck,
} from "lucide-react-native";
import { useAuthStore } from "../src/stores/authStore";
import { TeamlyLogo } from "../src/components/TeamlyLogo";

const CAPABILITIES = [
  {
    icon: RefreshCw,
    title: "Synced from Teams",
    detail: "Pulls class assignments and due dates automatically.",
  },
  {
    icon: ListChecks,
    title: "Structured into subtasks",
    detail: "Break long instructions into trackable study steps.",
  },
  {
    icon: ShieldCheck,
    title: "Your progress stays yours",
    detail: "Statuses, notes, and priorities never get overwritten.",
  },
];

export default function HomeScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { isAuthenticated, isLoading, logout } = useAuthStore();
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";

  return (
    <SafeAreaView
      edges={["top", "bottom", "left", "right"]}
      className="flex-1 bg-white dark:bg-[#090d16]"
    >
      <ScrollView
        contentContainerStyle={{
          flexGrow: 1,
          justifyContent: "space-between",
          paddingHorizontal: 24,
          paddingTop: 28,
          paddingBottom: 24,
        }}
        showsVerticalScrollIndicator={false}
      >
        {/* Top Zone: Brand Header & Tonal Capability Rows */}
        <View>
          <View className="mb-8">
            <TeamlyLogo variant="horizontal" height={38} />
          </View>

          <Text className="text-[30px] font-bold leading-[1.15] tracking-tight text-slate-900 dark:text-slate-50 mb-3">
            Stay ahead of every deadline.
          </Text>
          <Text className="text-sm leading-5 text-slate-600 dark:text-slate-400 mb-8">
            Your assignment command center for Microsoft Teams coursework and
            personal study planning.
          </Text>

          <View className="gap-2.5">
            {CAPABILITIES.map(({ icon: Icon, title, detail }) => (
              <View
                key={title}
                className="flex-row items-start bg-slate-50 dark:bg-slate-900 rounded-2xl p-4"
              >
                <View className="mr-3.5 mt-0.5">
                  <Icon size={18} color={isDark ? "#3b82f6" : "#2563eb"} />
                </View>
                <View className="flex-1">
                  <Text className="text-sm font-bold text-slate-900 dark:text-slate-50">
                    {title}
                  </Text>
                  <Text className="text-xs leading-4 text-slate-600 dark:text-slate-400 mt-0.5">
                    {detail}
                  </Text>
                </View>
              </View>
            ))}
          </View>
        </View>

        {/* Bottom Zone: Anchored Action Dock */}
        <View className="w-full pt-8">
          {isLoading ? (
            <View className="flex-row items-center justify-center min-h-[48px] bg-slate-100 dark:bg-slate-800 rounded-xl px-4 py-3.5">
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
              <View className="flex-row items-center p-3.5 bg-emerald-50 dark:bg-emerald-950/50 rounded-xl mb-3">
                <CheckCircle2 size={18} color="#16a34a" />
                <Text className="text-sm font-medium text-emerald-800 dark:text-emerald-200 ml-2.5">
                  Session active
                </Text>
              </View>

              <TouchableOpacity
                onPress={() => router.push("/(tabs)")}
                accessibilityRole="button"
                className="w-full min-h-[48px] bg-brand-600 py-4 px-6 rounded-xl items-center justify-center flex-row mb-2.5"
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
                className="w-full min-h-[48px] bg-slate-200 dark:bg-slate-800 py-3.5 px-5 rounded-xl items-center justify-center"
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
                className="w-full min-h-[48px] bg-brand-600 py-4 px-6 rounded-xl items-center justify-center flex-row mb-2.5"
              >
                <Text className="text-white font-semibold text-base mr-2">
                  Sign In
                </Text>
                <ArrowRight size={18} color="#ffffff" />
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => router.push("/register")}
                accessibilityRole="button"
                className="w-full min-h-[48px] bg-slate-200 dark:bg-slate-800 py-3.5 px-5 rounded-xl items-center justify-center"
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
