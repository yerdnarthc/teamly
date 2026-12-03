import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Switch,
  ActivityIndicator,
} from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  User,
  LogOut,
  Moon,
  Sun,
  Smartphone,
  Shield,
  Bell,
  GraduationCap,
  CheckCircle2,
  BookOpen,
  ChevronRight,
  FlaskConical,
  AlertCircle,
} from "lucide-react-native";
import { apiClient } from "../../src/services/apiClient";
import { MicrosoftAccountCard } from "../../src/components/MicrosoftAccountCard";
import { NotificationCaptureCard } from "@/components/NotificationCaptureCard";
import { PressableScale } from "@/components/PressableScale";
import {
  AnimatedSkeletonBlock,
  AnimatedStatusBanner,
} from "@/components/MotionPrimitives";
import { SemanticBadge } from "@/components/SemanticBadge";
import { useResolvedDark } from "@/hooks/useResolvedDark";
import { queryKeys } from "@/services/queryKeys";
import { isTeamlyDevBuild } from "@/utils/devGuard";
import { useCoalescedMutation } from "../../src/hooks/useCoalescedMutation";
import { useAuthStore } from "../../src/stores/authStore";
import { showAlertDialog } from "@/stores/dialogStore";
import { useLoadingOverlayStore } from "@/stores/loadingOverlayStore";
import { useThemeStore, ThemeMode } from "../../src/stores/themeStore";
import {
  profileFormSchema,
  type ProfileFormValues,
} from "@/schemas/profileSchema";

interface ProfileData {
  username: string;
  email: string;
  first_name: string;
  middle_name: string;
  last_name: string;
  bio: string;
  microsoft_account: {
    is_connected: boolean;
    teams_user_id: string;
    tenant_id: string;
    connected_at: string | null;
    needs_reconnect: boolean;
  };
}

interface NotificationPreferences {
  deadline_enabled: boolean;
  lead_hours: number;
  new_assignment: boolean;
}

const LEAD_HOUR_OPTIONS = [
  { hours: 2, label: "2h" },
  { hours: 12, label: "12h" },
  { hours: 24, label: "24h" },
  { hours: 48, label: "48h" },
];

export default function ProfileScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const theme = useThemeStore((s) => s.theme);
  const setTheme = useThemeStore((s) => s.setTheme);
  const isDark = useResolvedDark();

  const [profileErrorMsg, setProfileErrorMsg] = useState<string | null>(null);
  const [profileSuccessMsg, setProfileSuccessMsg] = useState<string | null>(null);
  const successTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (successTimerRef.current) {
        clearTimeout(successTimerRef.current);
      }
    };
  }, []);

  const { data: profile, isLoading: isProfileLoading } = useQuery<ProfileData>({
    queryKey: queryKeys.userProfile,
    queryFn: async () => {
      const res = await apiClient.get("/profile/");
      return res.data;
    },
  });

  const {
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<ProfileFormValues>({
    resolver: zodResolver(profileFormSchema),
    values: {
      first_name: profile?.first_name ?? "",
      last_name: profile?.last_name ?? "",
      bio: profile?.bio ?? "",
    },
  });

  const watchedFirstName = useWatch({ control, name: "first_name" });
  const watchedLastName = useWatch({ control, name: "last_name" });

  const profileMutation = useMutation({
    mutationFn: async (payload: ProfileFormValues) => {
      const res = await apiClient.patch("/profile/", payload);
      return res.data;
    },
    onSuccess: (data: ProfileData) => {
      queryClient.setQueryData(queryKeys.userProfile, data);
      setProfileErrorMsg(null);
      setProfileSuccessMsg("Academic profile saved successfully!");
      if (successTimerRef.current) {
        clearTimeout(successTimerRef.current);
      }
      successTimerRef.current = setTimeout(() => {
        setProfileSuccessMsg(null);
      }, 4000);
    },
    onError: () => {
      setProfileSuccessMsg(null);
      setProfileErrorMsg("Could not save your academic profile. Please try again.");
    },
  });

  const { data: notifPrefs } = useQuery<NotificationPreferences>({
    queryKey: queryKeys.notificationPreferences,
    queryFn: async () => {
      const res = await apiClient.get("/notifications/preferences/");
      return res.data;
    },
  });

  const notifCoalesced = useCoalescedMutation<
    NotificationPreferences,
    Partial<NotificationPreferences>
  >({
    queryKey: queryKeys.notificationPreferences,
    mutationKey: ["notification-preferences"],
    debounceMs: 350,
    mutationFn: async (updates, signal) => {
      const res = await apiClient.patch("/notifications/preferences/", updates, {
        signal,
      });
      return res.data as NotificationPreferences;
    },
    applyOptimistic: (current, updates) => ({ ...current, ...updates }),
    isNoOp: (confirmed, next) =>
      confirmed.deadline_enabled === next.deadline_enabled &&
      confirmed.lead_hours === next.lead_hours &&
      confirmed.new_assignment === next.new_assignment,
    onSettledSuccess: (data) => data,
    invalidateKeys: [queryKeys.notificationHistory],
    onError: () => {
      showAlertDialog("Preference Error", "Could not save notification setting.");
    },
  });

  const handleLogout = useCallback(() => {
    showAlertDialog(
      "Log Out",
      "Are you sure you want to log out of your student account?",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Log Out",
          style: "destructive",
          onPress: async () => {
            useLoadingOverlayStore.getState().show("sign-out");
            try {
              await logout();
            } finally {
              router.replace("/login");
            }
          },
        },
      ]
    );
  }, [logout, router]);

  const handleSelectTheme = (mode: ThemeMode) => {
    if (mode === theme) return;
    setTheme(mode);
  };

  const onSaveProfile = (values: ProfileFormValues) => {
    if (profileMutation.isPending) return;
    setProfileErrorMsg(null);
    profileMutation.mutate(values);
  };

  const displayName =
    watchedFirstName || watchedLastName
      ? `${watchedFirstName} ${watchedLastName}`.trim()
      : profile?.username || user?.username || "Student User";

  return (
    <SafeAreaView edges={["left", "right"]} className="flex-1 bg-slate-100 dark:bg-[#090d16]">
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        className="flex-1"
      >
        <ScrollView
          className="flex-1 px-4 pt-3"
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingBottom: 100 }}
        >
          {/* User Card */}
          <View className="bg-white dark:bg-slate-900 p-6 rounded-[16px] mb-4 items-center">
            <View className="w-20 h-20 bg-blue-50 dark:bg-blue-950/60 rounded-[16px] justify-center items-center mb-3">
              <User size={36} color={isDark ? "#60a5fa" : "#2563eb"} />
            </View>
            {isProfileLoading && !profile ? (
              <View className="items-center gap-2 w-full">
                <AnimatedSkeletonBlock className="h-6 w-40 rounded-[8px]" />
                <AnimatedSkeletonBlock className="h-4 w-48 rounded-[8px]" />
              </View>
            ) : (
              <>
                <Text className="text-xl font-bold text-[#090d16] dark:text-[#f8fafc]">
                  {displayName}
                </Text>
                <Text className="text-xs font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                  {profile?.email || user?.email || ""}
                </Text>
                {profile?.bio ? (
                  <Text className="text-xs text-slate-600 dark:text-slate-400 text-center mt-2 px-4 leading-4">
                    &ldquo;{profile.bio}&rdquo;
                  </Text>
                ) : null}
              </>
            )}
          </View>

          {/* 1. Academic Profile Information (Editable) */}
          <View className="bg-white dark:bg-slate-900 rounded-[16px] p-5 mb-4">
            <View className="flex-row items-center mb-1">
              <GraduationCap size={18} color={isDark ? "#60a5fa" : "#2563eb"} />
              <Text className="text-base font-bold text-[#090d16] dark:text-[#f8fafc] ml-2">
                Academic Profile
              </Text>
            </View>
            <Text className="text-xs text-slate-500 dark:text-slate-400 mb-4">
              Manage your student identification details and degree notes.
            </Text>

            {profileSuccessMsg && (
              <AnimatedStatusBanner
                testID="profile-success-banner"
                transitionKey={profileSuccessMsg}
                accessibilityRole="summary"
                className="flex-row items-center bg-emerald-50 dark:bg-emerald-950/70 p-3 rounded-[12px] mb-3"
              >
                <CheckCircle2 size={15} color="#16a34a" />
                <Text className="text-xs font-medium text-emerald-800 dark:text-emerald-200 ml-2 flex-1">
                  {profileSuccessMsg}
                </Text>
              </AnimatedStatusBanner>
            )}

            {profileErrorMsg && (
              <AnimatedStatusBanner
                testID="profile-error-banner"
                transitionKey={profileErrorMsg}
                className="flex-row items-center bg-rose-50 dark:bg-rose-950/70 p-3 rounded-[12px] mb-3"
              >
                <AlertCircle size={15} color="#e11d48" />
                <Text className="text-xs font-medium text-rose-800 dark:text-rose-200 ml-2 flex-1">
                  {profileErrorMsg}
                </Text>
              </AnimatedStatusBanner>
            )}

            <View className="flex-row gap-2.5 mb-3">
              <View className="flex-1">
                <Text className="text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  First Name
                </Text>
                <Controller
                  control={control}
                  name="first_name"
                  render={({ field: { onChange, value } }) => (
                    <TextInput
                      testID="profile-first-name-input"
                      value={value}
                      onChangeText={(val) => {
                        onChange(val);
                        setProfileErrorMsg(null);
                      }}
                      placeholder="First Name"
                      placeholderTextColor="#94a3b8"
                      className="bg-slate-100 dark:bg-slate-800 rounded-[12px] min-h-[48px] px-3.5 py-2.5 text-sm text-[#090d16] dark:text-[#f8fafc]"
                    />
                  )}
                />
                {errors.first_name?.message ? (
                  <Text
                    testID="profile-first-name-error"
                    className="text-xs font-medium text-rose-600 dark:text-rose-400 mt-1"
                  >
                    {errors.first_name.message}
                  </Text>
                ) : null}
              </View>
              <View className="flex-1">
                <Text className="text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  Last Name
                </Text>
                <Controller
                  control={control}
                  name="last_name"
                  render={({ field: { onChange, value } }) => (
                    <TextInput
                      testID="profile-last-name-input"
                      value={value}
                      onChangeText={(val) => {
                        onChange(val);
                        setProfileErrorMsg(null);
                      }}
                      placeholder="Last Name"
                      placeholderTextColor="#94a3b8"
                      className="bg-slate-100 dark:bg-slate-800 rounded-[12px] min-h-[48px] px-3.5 py-2.5 text-sm text-[#090d16] dark:text-[#f8fafc]"
                    />
                  )}
                />
                {errors.last_name?.message ? (
                  <Text
                    testID="profile-last-name-error"
                    className="text-xs font-medium text-rose-600 dark:text-rose-400 mt-1"
                  >
                    {errors.last_name.message}
                  </Text>
                ) : null}
              </View>
            </View>

            <View className="mb-4">
              <Text className="text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                Academic Bio / Major / Year
              </Text>
              <Controller
                control={control}
                name="bio"
                render={({ field: { onChange, value } }) => (
                  <TextInput
                    testID="profile-bio-input"
                    value={value}
                    onChangeText={(val) => {
                      onChange(val);
                      setProfileErrorMsg(null);
                    }}
                    placeholder="e.g. BS Computer Science, Class of 2026"
                    placeholderTextColor="#94a3b8"
                    multiline
                    numberOfLines={2}
                    className="bg-slate-100 dark:bg-slate-800 rounded-[12px] min-h-[48px] px-3.5 py-2.5 text-sm text-[#090d16] dark:text-[#f8fafc]"
                  />
                )}
              />
              {errors.bio?.message ? (
                <Text
                  testID="profile-bio-error"
                  className="text-xs font-medium text-rose-600 dark:text-rose-400 mt-1"
                >
                  {errors.bio.message}
                </Text>
              ) : null}
            </View>

            <PressableScale
              testID="profile-save-button"
              haptic="light"
              onPress={() => {
                setProfileSuccessMsg(null);
                void handleSubmit(onSaveProfile)();
              }}
              disabled={profileMutation.isPending}
              className="w-full bg-blue-600 min-h-[48px] py-3 rounded-[12px] items-center flex-row justify-center"
            >
              {profileMutation.isPending ? (
                <ActivityIndicator size="small" color="#ffffff" />
              ) : (
                <Text className="text-white font-semibold text-sm">Save Profile</Text>
              )}
            </PressableScale>
          </View>

          {/* 2. Notification & Deadline Alerts */}
          <View className="bg-white dark:bg-slate-900 rounded-[16px] p-5 mb-4">
            <View className="flex-row items-center mb-1">
              <Bell size={18} color={isDark ? "#60a5fa" : "#2563eb"} />
              <Text className="text-base font-bold text-[#090d16] dark:text-[#f8fafc] ml-2">
                Notification Preferences
              </Text>
            </View>
            <Text className="text-xs text-slate-500 dark:text-slate-400 mb-4">
              Configure how and when you receive coursework alerts.
            </Text>

            <View className="flex-row justify-between items-center py-2.5">
              <View className="flex-1 mr-3">
                <Text className="text-sm font-semibold text-[#090d16] dark:text-[#f8fafc]">
                  Deadline Reminders
                </Text>
                <Text className="text-xs text-slate-500 dark:text-slate-400">
                  Alerts before upcoming assignment submissions
                </Text>
              </View>
              <Switch
                value={notifPrefs?.deadline_enabled ?? true}
                onValueChange={(val) => notifCoalesced.trigger({ deadline_enabled: val })}
                trackColor={{ false: "#cbd5e1", true: "#2563eb" }}
                thumbColor="#ffffff"
              />
            </View>

            {(notifPrefs?.deadline_enabled ?? true) && (
              <View className="py-3">
                <Text className="text-xs font-semibold text-slate-600 dark:text-slate-400 mb-2">
                  Reminder Lead Time
                </Text>
                <View className="flex-row gap-2">
                  {LEAD_HOUR_OPTIONS.map((opt) => {
                    const isSelected = (notifPrefs?.lead_hours ?? 24) === opt.hours;
                    return (
                      <PressableScale
                        key={opt.hours}
                        haptic="selection"
                        onPress={() => notifCoalesced.trigger({ lead_hours: opt.hours })}
                        containerClassName="flex-1"
                        className={`min-h-[48px] rounded-[8px] items-center justify-center ${
                          isSelected
                            ? "bg-blue-600"
                            : "bg-slate-100 dark:bg-slate-800"
                        }`}
                      >
                        <Text
                          className={`text-xs font-mono font-semibold ${
                            isSelected ? "text-white" : "text-slate-700 dark:text-slate-300"
                          }`}
                        >
                          {opt.label}
                        </Text>
                      </PressableScale>
                    );
                  })}
                </View>
              </View>
            )}

            <View className="flex-row justify-between items-center pt-2.5 pb-3">
              <View className="flex-1 mr-3">
                <Text className="text-sm font-semibold text-[#090d16] dark:text-[#f8fafc]">
                  New Assignment Alerts
                </Text>
                <Text className="text-xs text-slate-500 dark:text-slate-400">
                  Notify when new coursework is synced from Teams
                </Text>
              </View>
              <Switch
                value={notifPrefs?.new_assignment ?? true}
                onValueChange={(val) => notifCoalesced.trigger({ new_assignment: val })}
                trackColor={{ false: "#cbd5e1", true: "#2563eb" }}
                thumbColor="#ffffff"
              />
            </View>

            <PressableScale
              haptic="selection"
              onPress={() => router.push("/notifications/history")}
              className="min-h-[48px] flex-row items-center justify-between pt-2"
            >
              <Text className="text-xs font-bold text-blue-600 dark:text-blue-400">
                View Scheduled Reminders & Delivery Log
              </Text>
              <ChevronRight size={16} color={isDark ? "#60a5fa" : "#2563eb"} />
            </PressableScale>
          </View>

          {/* 3. 3-Way Theme Selector Card */}
          <View className="bg-white dark:bg-slate-900 rounded-[16px] p-5 mb-4">
            <Text className="text-base font-bold text-[#090d16] dark:text-[#f8fafc] mb-1">
              Display Theme
            </Text>
            <Text className="text-xs text-slate-500 dark:text-slate-400 mb-4">
              Select your preferred visual appearance or match device system settings.
            </Text>

            <View className="flex-row bg-slate-100 dark:bg-slate-800 p-1 rounded-[12px] gap-1">
              <PressableScale
                testID="profile-theme-SYSTEM"
                haptic="selection"
                onPress={() => handleSelectTheme("SYSTEM")}
                containerClassName="flex-1"
                className={`min-h-[48px] rounded-[10px] flex-row items-center justify-center ${
                  theme === "SYSTEM" ? "bg-blue-600" : ""
                }`}
              >
                <Smartphone size={16} color={theme === "SYSTEM" ? "#ffffff" : "#64748b"} />
                <Text
                  className={`ml-1.5 text-xs font-semibold ${
                    theme === "SYSTEM" ? "text-white" : "text-slate-600 dark:text-slate-300"
                  }`}
                >
                  System
                </Text>
              </PressableScale>

              <PressableScale
                testID="profile-theme-LIGHT"
                haptic="selection"
                onPress={() => handleSelectTheme("LIGHT")}
                containerClassName="flex-1"
                className={`min-h-[48px] rounded-[10px] flex-row items-center justify-center ${
                  theme === "LIGHT" ? "bg-blue-600" : ""
                }`}
              >
                <Sun size={16} color={theme === "LIGHT" ? "#ffffff" : "#64748b"} />
                <Text
                  className={`ml-1.5 text-xs font-semibold ${
                    theme === "LIGHT" ? "text-white" : "text-slate-600 dark:text-slate-300"
                  }`}
                >
                  Light
                </Text>
              </PressableScale>

              <PressableScale
                testID="profile-theme-DARK"
                haptic="selection"
                onPress={() => handleSelectTheme("DARK")}
                containerClassName="flex-1"
                className={`min-h-[48px] rounded-[10px] flex-row items-center justify-center ${
                  theme === "DARK" ? "bg-blue-600" : ""
                }`}
              >
                <Moon size={16} color={theme === "DARK" ? "#ffffff" : "#64748b"} />
                <Text
                  className={`ml-1.5 text-xs font-semibold ${
                    theme === "DARK" ? "text-white" : "text-slate-600 dark:text-slate-300"
                  }`}
                >
                  Dark
                </Text>
              </PressableScale>
            </View>
          </View>

          {/* 4. Academic Subjects & Terms Card */}
          <PressableScale
            haptic="selection"
            onPress={() => router.push("/academic")}
            containerClassName="mb-4"
            className="bg-white dark:bg-slate-900 rounded-[16px] p-5 flex-row items-center justify-between min-h-[48px]"
          >
            <View className="flex-row items-center flex-1 mr-3">
              <View className="w-10 h-10 rounded-[8px] bg-blue-50 dark:bg-blue-950/60 justify-center items-center mr-3">
                <BookOpen size={18} color={isDark ? "#60a5fa" : "#2563eb"} />
              </View>
              <View className="flex-1">
                <Text className="text-base font-bold text-[#090d16] dark:text-[#f8fafc]">
                  Subjects & Academic Terms
                </Text>
                <Text className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  View enrolled courses, term dates, and coursework
                </Text>
              </View>
            </View>
            <ChevronRight size={18} color="#94a3b8" />
          </PressableScale>

          {/* 5. Microsoft Teams Education Connection Card */}
          <MicrosoftAccountCard
            account={profile?.microsoft_account}
            isDark={isDark}
            onStatusChanged={() => {
              void queryClient.invalidateQueries({ queryKey: queryKeys.userProfile });
              void queryClient.invalidateQueries({ queryKey: queryKeys.syncHistory });
            }}
            onOpenDiagnostics={() => router.push("/sync/history")}
          />

          {/* 6. Android Notification Capture Card */}
          <NotificationCaptureCard isDark={isDark} />

          {/* 6b. Teamly (Dev) Developer Tools Entry Row */}
          {isTeamlyDevBuild() ? (
            <PressableScale
              testID="profile-developer-tools-row"
              haptic="selection"
              onPress={() => router.push("/developer-tools")}
              containerClassName="mb-4"
              className="bg-white dark:bg-slate-900 rounded-[16px] p-4 flex-row items-center justify-between min-h-[48px]"
            >
              <View className="flex-row items-center flex-1 pr-2">
                <View className="w-10 h-10 rounded-[8px] bg-blue-50 dark:bg-blue-950/60 items-center justify-center">
                  <FlaskConical size={18} color={isDark ? "#60a5fa" : "#2563eb"} />
                </View>
                <View className="ml-3 flex-1">
                  <View className="flex-row items-center gap-2">
                    <Text className="text-base font-bold text-[#090d16] dark:text-[#f8fafc]">
                      Developer Tools
                    </Text>
                    <SemanticBadge label="TEAMLY (DEV)" tone="info" mono />
                  </View>
                  <Text className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Graph Education sandbox &amp; Notification simulator
                  </Text>
                </View>
              </View>
              <ChevronRight size={18} color="#94a3b8" />
            </PressableScale>
          ) : null}

          {/* 7. Security & Hardware Keystore Info */}
          <View className="bg-white dark:bg-slate-900 rounded-[16px] p-4 mb-5">
            <View className="flex-row items-center p-1">
              <Shield size={18} color={isDark ? "#60a5fa" : "#2563eb"} />
              <View className="ml-3">
                <Text className="text-xs font-semibold text-[#090d16] dark:text-[#f8fafc]">
                  JWT Hardware Keystore
                </Text>
                <Text className="text-[11px] text-slate-500 dark:text-slate-400">
                  Encrypted via Expo SecureStore with automatic token refresh
                </Text>
              </View>
            </View>
          </View>

          {/* 8. Logout Button */}
          <PressableScale
            testID="profile-logout-button"
            haptic="medium"
            onPress={handleLogout}
            containerClassName="mb-8"
            className="w-full bg-rose-50 dark:bg-rose-950/40 min-h-[48px] p-4 rounded-[12px] flex-row items-center justify-center"
          >
            <LogOut size={18} color="#e11d48" />
            <Text className="text-rose-600 dark:text-rose-400 font-semibold text-base ml-2">
              Log Out
            </Text>
          </PressableScale>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
