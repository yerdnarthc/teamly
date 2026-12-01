import React, { useMemo, useState } from "react";
import { RefreshControl, ScrollView, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";
import { useColorScheme } from "nativewind";
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  Calendar,
  ChevronRight,
  GraduationCap,
  Layers,
} from "lucide-react-native";
import {
  AnimatedContentFade,
  AnimatedSkeletonBlock,
  PressableRow,
} from "@/components/MotionPrimitives";
import { PressableScale } from "@/components/PressableScale";
import { apiClient } from "@/services/apiClient";
import { useAssignmentFilterStore } from "@/stores/assignmentFilterStore";
import { useThemeStore } from "@/stores/themeStore";

interface AcademicTermItem {
  id: number;
  name: string;
  starts_on: string;
  ends_on: string;
  is_active: boolean;
  subject_count?: number;
}

interface SubjectDetailItem {
  id: number;
  name: string;
  color: string;
  teams_group_id: string;
  term: AcademicTermItem;
  assignment_count: number;
  active_assignment_count: number;
}

function formatShortDate(isoDate: string): string {
  const parsed = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString([], {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export default function AcademicSubjectsScreen() {
  const router = useRouter();
  const { colorScheme } = useColorScheme();
  const theme = useThemeStore((state) => state.theme);
  const isDark = colorScheme === "dark" || theme === "DARK";

  const setFilters = useAssignmentFilterStore((state) => state.setFilters);
  const [selectedTermId, setSelectedTermId] = useState<number | null>(null);

  const {
    data: terms,
    isLoading: loadingTerms,
    isError: errorTerms,
    isRefetching: refetchingTerms,
    refetch: refetchTerms,
  } = useQuery<AcademicTermItem[]>({
    queryKey: ["academic-terms"],
    queryFn: async () => {
      const res = await apiClient.get("/academic/terms/");
      return res.data;
    },
  });

  const {
    data: subjects,
    isLoading: loadingSubjects,
    isError: errorSubjects,
    isRefetching: refetchingSubjects,
    refetch: refetchSubjects,
  } = useQuery<SubjectDetailItem[]>({
    queryKey: ["subjects"],
    queryFn: async () => {
      const res = await apiClient.get("/academic/subjects/");
      return res.data;
    },
  });

  const isLoading = loadingTerms || loadingSubjects;
  const isError = errorTerms || errorSubjects;
  const isRefreshing = refetchingTerms || refetchingSubjects;

  const handleRefresh = async () => {
    await Promise.all([refetchTerms(), refetchSubjects()]);
  };

  const filteredSubjects = useMemo(() => {
    if (!subjects) return [];
    if (selectedTermId === null) return subjects;
    return subjects.filter((s) => s.term?.id === selectedTermId);
  }, [subjects, selectedTermId]);

  const handleOpenCourseAssignments = (subjectId: number) => {
    setFilters({
      statusCode: null,
      priorityCode: null,
      subjectId,
    });
    router.replace("/(tabs)");
  };

  return (
    <SafeAreaView
      edges={["top", "bottom", "left", "right"]}
      className="flex-1 bg-slate-100 dark:bg-[#090d16]"
    >
      {/* Header Bar */}
      <View className="flex-row items-center justify-between px-5 pt-2 pb-3 bg-slate-100 dark:bg-[#090d16]">
        <View className="flex-row items-center">
          <PressableScale
            onPress={() => router.back()}
            accessibilityLabel="Go back"
            containerClassName="mr-3"
            className="w-12 h-12 min-h-[48px] rounded-[12px] bg-white dark:bg-slate-900 justify-center items-center"
          >
            <ArrowLeft size={18} color={isDark ? "#f8fafc" : "#0f172a"} />
          </PressableScale>
          <View>
            <Text className="text-xl font-bold text-slate-900 dark:text-white">
              Subjects & Terms
            </Text>
            <Text className="text-xs font-mono text-slate-500 dark:text-slate-400">
              {subjects?.length ?? 0} enrolled courses
            </Text>
          </View>
        </View>
      </View>

      {isLoading ? (
        <View testID="academic-loading-skeleton" className="flex-1 px-5 pt-3 gap-3">
          <View className="flex-row gap-2">
            <AnimatedSkeletonBlock className="h-12 w-24 rounded-[8px]" />
            <AnimatedSkeletonBlock className="h-12 w-28 rounded-[8px]" />
            <AnimatedSkeletonBlock className="h-12 w-24 rounded-[8px]" />
          </View>
          <AnimatedSkeletonBlock className="h-24" />
          <AnimatedSkeletonBlock className="h-24" />
          <AnimatedSkeletonBlock className="h-24" />
        </View>
      ) : isError ? (
        <View className="flex-1 px-5 pt-6">
          <View
            testID="academic-error-state"
            className="bg-white dark:bg-slate-900 rounded-[16px] p-6 items-center"
          >
            <AlertCircle size={32} color="#e11d48" />
            <Text className="text-base font-bold text-slate-900 dark:text-white mt-3 text-center">
              Could not load academic catalog
            </Text>
            <Text className="text-xs text-slate-500 dark:text-slate-400 mt-1 text-center leading-5">
              Check your connection and try loading your subjects and terms again.
            </Text>
            <PressableScale
              testID="academic-retry-button"
              onPress={() => {
                void handleRefresh();
              }}
              containerClassName="mt-4"
              className="bg-brand-600 px-5 min-h-[48px] rounded-[12px] justify-center items-center"
            >
              <Text className="text-base font-semibold text-white">
                Try Again
              </Text>
            </PressableScale>
          </View>
        </View>
      ) : (
        <ScrollView
          className="flex-1"
          contentContainerStyle={{
            paddingHorizontal: 20,
            paddingTop: 12,
            paddingBottom: 48,
          }}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={handleRefresh}
            />
          }
        >
          {/* Term Filter Chips */}
          {terms && terms.length > 0 && (
            <View className="mb-5">
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 8 }}
              >
                <PressableScale
                  testID="term-filter-all"
                  onPress={() => setSelectedTermId(null)}
                  className={`min-h-[48px] px-4 rounded-[8px] flex-row items-center justify-center ${
                    selectedTermId === null
                      ? "bg-brand-600"
                      : "bg-white dark:bg-slate-900"
                  }`}
                >
                  <Text
                    className={`text-xs font-semibold ${
                      selectedTermId === null
                        ? "text-white"
                        : "text-slate-700 dark:text-slate-300"
                    }`}
                  >
                    All Terms
                  </Text>
                  <Text
                    className={`text-[11px] font-mono font-semibold ml-2 ${
                      selectedTermId === null
                        ? "text-white/80"
                        : "text-slate-400 dark:text-slate-500"
                    }`}
                  >
                    {subjects?.length ?? 0}
                  </Text>
                </PressableScale>

                {terms.map((term) => {
                  const isSelected = selectedTermId === term.id;
                  return (
                    <PressableScale
                      key={`chip-${term.id}`}
                      testID={`term-filter-${term.id}`}
                      onPress={() =>
                        setSelectedTermId(isSelected ? null : term.id)
                      }
                      className={`min-h-[48px] px-4 rounded-[8px] flex-row items-center justify-center ${
                        isSelected
                          ? "bg-brand-600"
                          : "bg-white dark:bg-slate-900"
                      }`}
                    >
                      <Text
                        className={`text-xs font-semibold ${
                          isSelected
                            ? "text-white"
                            : "text-slate-700 dark:text-slate-300"
                        }`}
                      >
                        {term.name}
                      </Text>
                      <Text
                        className={`text-[11px] font-mono font-semibold ml-2 ${
                          isSelected
                            ? "text-white/80"
                            : "text-slate-400 dark:text-slate-500"
                        }`}
                      >
                        {term.subject_count ?? 0}
                      </Text>
                    </PressableScale>
                  );
                })}
              </ScrollView>
            </View>
          )}

          {/* Compact Horizontal Academic Terms Strip */}
          {terms && terms.length > 0 && (
            <View className="mb-6">
              <View className="flex-row items-center mb-2.5">
                <Calendar size={15} color={isDark ? "#60a5fa" : "#2563eb"} />
                <Text className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 ml-1.5">
                  Academic Terms
                </Text>
              </View>

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 10 }}
              >
                {terms.map((term) => {
                  const isSelected = selectedTermId === term.id;
                  return (
                    <PressableScale
                      key={term.id}
                      testID={`term-card-${term.id}`}
                      onPress={() =>
                        setSelectedTermId(isSelected ? null : term.id)
                      }
                      className={`p-3.5 min-h-[48px] w-[240px] rounded-[16px] ${
                        isSelected
                          ? "bg-brand-50 dark:bg-brand-950/60"
                          : "bg-white dark:bg-slate-900"
                      }`}
                    >
                      <View className="flex-row items-center justify-between mb-1.5">
                        <View className="flex-row items-center flex-1 mr-2">
                          <GraduationCap
                            size={16}
                            color={isDark ? "#60a5fa" : "#2563eb"}
                          />
                          <Text
                            className="text-sm font-bold text-slate-900 dark:text-white ml-2 flex-1"
                            numberOfLines={1}
                          >
                            {term.name}
                          </Text>
                        </View>

                        <View
                          className={`px-2 py-0.5 rounded-[8px] ${
                            term.is_active
                              ? "bg-emerald-50 dark:bg-emerald-950/70"
                              : "bg-slate-100 dark:bg-slate-800"
                          }`}
                        >
                          <Text
                            className={`text-[10px] font-bold uppercase tracking-wider ${
                              term.is_active
                                ? "text-emerald-700 dark:text-emerald-300"
                                : "text-slate-600 dark:text-slate-300"
                            }`}
                          >
                            {term.is_active ? "Active" : "Archived"}
                          </Text>
                        </View>
                      </View>

                      <Text className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                        {formatShortDate(term.starts_on)} –{" "}
                        {formatShortDate(term.ends_on)}
                      </Text>
                      <Text className="text-[11px] font-semibold font-mono text-slate-600 dark:text-slate-300 mt-1">
                        {term.subject_count ?? 0}{" "}
                        {(term.subject_count ?? 0) === 1 ? "course" : "courses"}
                      </Text>
                    </PressableScale>
                  );
                })}
              </ScrollView>
            </View>
          )}

          {/* Enrolled Subjects Section */}
          <View className="flex-row items-center justify-between mb-3">
            <View className="flex-row items-center">
              <Layers size={15} color={isDark ? "#60a5fa" : "#2563eb"} />
              <Text className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 ml-1.5">
                Enrolled Subjects ({filteredSubjects.length})
              </Text>
            </View>
            {selectedTermId !== null && (
              <PressableScale
                onPress={() => setSelectedTermId(null)}
                className="min-h-[48px] px-2 justify-center"
              >
                <Text className="text-xs font-semibold text-brand-600 dark:text-brand-400">
                  Reset
                </Text>
              </PressableScale>
            )}
          </View>

          <AnimatedContentFade transitionKey={selectedTermId ?? "all"}>
            {filteredSubjects.length > 0 ? (
              filteredSubjects.map((subject) => {
                const accentColor = subject.color || "#2563eb";
                return (
                  <PressableRow
                    key={subject.id}
                    testID={`subject-card-${subject.id}`}
                    onPress={() => handleOpenCourseAssignments(subject.id)}
                    containerClassName="mb-3"
                    className="bg-white dark:bg-slate-900 rounded-[16px] p-4 flex-row items-center min-h-[48px]"
                  >
                    {/* Leading Tinted Subject Badge */}
                    <View
                      className="w-11 h-11 rounded-[12px] items-center justify-center mr-3.5"
                      style={{ backgroundColor: `${accentColor}1A` }}
                    >
                      <BookOpen size={18} color={accentColor} />
                    </View>

                    <View className="flex-1 mr-2">
                      <Text
                        className="text-base font-bold text-slate-900 dark:text-white"
                        numberOfLines={1}
                      >
                        {subject.name}
                      </Text>

                      <Text className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 mb-2.5">
                        {subject.term?.name || "Current Term"}
                      </Text>

                      <View className="flex-row items-center gap-2">
                        <View className="bg-brand-50 dark:bg-brand-950/70 px-2.5 py-1 rounded-[8px]">
                          <Text className="text-[11px] font-semibold font-mono text-brand-700 dark:text-brand-300">
                            {subject.active_assignment_count} active
                          </Text>
                        </View>
                        <View className="bg-slate-100 dark:bg-slate-800 px-2.5 py-1 rounded-[8px]">
                          <Text className="text-[11px] font-medium font-mono text-slate-600 dark:text-slate-300">
                            {subject.assignment_count} total
                          </Text>
                        </View>
                      </View>
                    </View>

                    <ChevronRight size={18} color="#94a3b8" />
                  </PressableRow>
                );
              })
            ) : (
              <View
                testID="academic-empty-state"
                className="bg-white dark:bg-slate-900 rounded-[16px] p-8 items-center"
              >
                <BookOpen size={40} color="#94a3b8" />
                <Text className="text-base font-bold text-slate-800 dark:text-slate-200 mt-3 text-center">
                  {selectedTermId !== null
                    ? "No subjects in this term"
                    : "No enrolled subjects found"}
                </Text>
                <Text className="text-xs text-slate-500 dark:text-slate-400 text-center mt-1 leading-5">
                  {selectedTermId !== null
                    ? "Switch back to All Terms to view your other enrolled courses."
                    : "Your synced Microsoft Teams courses and academic terms will appear here."}
                </Text>
                {selectedTermId !== null && (
                  <PressableScale
                    testID="academic-reset-term-button"
                    onPress={() => setSelectedTermId(null)}
                    containerClassName="mt-4"
                    className="bg-brand-600 px-5 min-h-[48px] rounded-[12px] justify-center items-center"
                  >
                    <Text className="text-base font-semibold text-white">
                      Show All Terms
                    </Text>
                  </PressableScale>
                )}
              </View>
            )}
          </AnimatedContentFade>
        </ScrollView>
      )}
    </SafeAreaView>
  );
}
