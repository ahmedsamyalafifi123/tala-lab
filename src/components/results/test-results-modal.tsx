"use client";

import { useState, useEffect } from "react";
import { useLabTests } from "@/hooks/use-lab-tests";
import { useLabTestCategories } from "@/hooks/use-lab-test-categories";
import { useClientResults } from "@/hooks/use-client-results";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Drawer,
  DrawerContent,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { useMediaQuery } from "@/hooks/use-media-query";
import { Loader2, AlertCircle, Pencil, Beaker, Calendar, Clock, ArrowRight, ChevronRight, ChevronLeft } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { FLAG_ORDER, getFlagColor, getFlagIcon, getFlagLabel, groupTestsByCategory } from "@/lib/test-utils";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  asRules,
  evaluateRules,
  formatRules,
  hasNumericRule,
  isQualitative,
  parseNumeric,
  qualitativeOptions,
  validateValue,
  type PatientContext,
  type ReferenceRule,
} from "@/lib/reference-rules";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ChevronDown } from "lucide-react";
import type { TestResult, ResultFlag } from "@/types/results";
import { format } from "date-fns";
import { ar } from "date-fns/locale";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { useClinics } from "@/hooks/use-clinics";
import { PickerContainerProvider } from "@/components/ui/picker-container";
import { useLabContext } from "@/contexts/LabContext";
import { canEditLabData } from "@/types/roles";

/** Sentinel for "no manual status" — Radix Select rejects an empty value. */
const NO_FLAG = "__none__";

interface TestValueDraft {
  value: string;
  notes?: string;
  manualFlag?: ResultFlag;
}

interface TestResultsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaveSuccess?: (clientUuid: string) => void;
  onNavigatePrevious?: () => void;
  onNavigateNext?: () => void;
  hasPrevious?: boolean;
  hasNext?: boolean;
  clientPosition?: number;
  totalClients?: number;
  initialViewMode?: "auto" | "add";
  clientUuid: string;
  clientName: string;
  clientGender?: "male" | "female" | "ذكر" | "أنثى";
  clientAge?: number;
  clientDailyDate?: string | Date;
  clientClinicIds?: string[];
}

export function TestResultsModal({
  isOpen,
  onClose,
  onSaveSuccess,
  onNavigatePrevious,
  onNavigateNext,
  hasPrevious = false,
  hasNext = false,
  clientPosition,
  totalClients,
  initialViewMode = "auto",
  clientUuid,
  clientName,
  clientGender,
  clientAge,
  clientDailyDate,
  clientClinicIds,
}: TestResultsModalProps) {
  const { toast } = useToast();
  // Viewers see the results history but cannot add or edit entries.
  const readOnly = !canEditLabData(useLabContext().userRole);
  const { clinicNames } = useClinics();
  const { tests, loading: testsLoading } = useLabTests();
  const { categories: labTestCategories } = useLabTestCategories();
  const { selectedTests, results, addResultEntry, updateResultEntry, deleteResultEntry, loading: resultsLoading } = useClientResults(clientUuid);
  const [saving, setSaving] = useState(false);
  /**
   * `manualFlag` is the status the user picks when the value matches no rule
   * (free text on a numeric test, an unlisted qualitative answer). It is only
   * consulted when the rules stay silent.
   */
  const [testValues, setTestValues] = useState<Record<string, TestValueDraft>>({});
  const [overallNotes, setOverallNotes] = useState("");
  const [currentUserId, setCurrentUserId] = useState<string>("");
  const [viewMode, setViewMode] = useState<"history" | "add">("history"); // Default to showing history
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null); // Track which entry is being edited

  // Get current user
  useEffect(() => {
    const getUserId = async () => {
      const { createClient } = await import("@/lib/supabase");
      const supabase = createClient();
      const { data } = await supabase.auth.getUser();
      if (data.user) {
        setCurrentUserId(data.user.id);
      }
    };
    getUserId();
  }, []);

  const editingEntry = editingEntryId
    ? results.entries?.find((entry) => entry.entry_id === editingEntryId)
    : null;

  const editableTestCodes = editingEntry
    ? Array.from(new Set([...selectedTests, ...Object.keys(editingEntry.tests || {})]))
    : selectedTests;

  // Filter tests based on selected_tests, plus saved result codes while editing.
  const availableTests = tests.filter((test) =>
    editableTestCodes.includes(test.test_code)
  );

  const groupedTests = groupTestsByCategory(availableTests, labTestCategories);

  // Reset local editing state whenever we switch client or close the modal.
  useEffect(() => {
    if (!isOpen) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- resets editing state on client switch or close
      setTestValues({});
      setOverallNotes("");
      setViewMode("history");
      setEditingEntryId(null);
    } else {
      setTestValues({});
      setOverallNotes("");
      setEditingEntryId(null);
      setViewMode(initialViewMode === "add" && !readOnly ? "add" : "history");
    }
  }, [clientUuid, initialViewMode, isOpen, readOnly]);

  // Once results load for the current client, choose the natural view for auto mode.
  useEffect(() => {
    if (!isOpen || readOnly || initialViewMode !== "auto" || editingEntryId || resultsLoading) return;

    if (results.entries && results.entries.length > 0) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- picks the initial view once results finish loading; the user can change it afterwards
      setViewMode("history");
    } else {
      setViewMode("add");
    }
  }, [editingEntryId, initialViewMode, isOpen, readOnly, results.entries, resultsLoading]);

  const handleValueChange = (testCode: string, value: string) => {
    setTestValues((prev) => ({
      ...prev,
      [testCode]: { ...prev[testCode], value },
    }));
  };

  const handleManualFlagChange = (testCode: string, manualFlag: ResultFlag | undefined) => {
    setTestValues((prev) => ({
      ...prev,
      [testCode]: { ...prev[testCode], manualFlag },
    }));
  };

  const handleNotesChange = (testCode: string, notes: string) => {
    setTestValues((prev) => ({
      ...prev,
      [testCode]: { ...prev[testCode], notes },
    }));
  };

  const patientContext = { gender: clientGender, age: clientAge };

  const getTestRules = (testCode: string): ReferenceRule[] =>
    asRules(tests.find((t) => t.test_code === testCode)?.reference_ranges);

  /** First rule that applies to this patient and matches the value, if any. */
  const getTestMatch = (testCode: string, value: string) => {
    if (!value) return null;
    return evaluateRules(getTestRules(testCode), value, patientContext);
  };

  const normalizeFlag = (flag: ResultFlag): ResultFlag =>
    flag === "very_high" ? "high" : flag === "very_low" ? "low" : flag;

  /** A stored result back into the form; a flag no rule produced was set by hand. */
  const draftFromResult = (testCode: string, result: TestResult): TestValueDraft => {
    const value = result.value.toString();
    const match = getTestMatch(testCode, value);
    return {
      value,
      notes: result.notes,
      manualFlag: !match && result.flag ? result.flag : undefined,
    };
  };

  const handleSubmit = async () => {
    if (readOnly) return;
    // Validate at least one test has a value
    const filledTests = Object.entries(testValues).filter(([, data]) => data.value && data.value.trim());

    if (filledTests.length === 0 && editingEntryId) {
      setSaving(true);

      try {
        const result = await deleteResultEntry(editingEntryId);

        if (result.error) {
          throw new Error(result.error);
        }

        toast({
          title: "تم الحذف",
          description: "تم حذف نتائج التحاليل بنجاح",
        });

        setViewMode("history");
        setTestValues({});
        setOverallNotes("");
        setEditingEntryId(null);
      } catch (error: unknown) {
        toast({
          title: "خطأ",
          description: error instanceof Error ? error.message : "حدث خطأ أثناء الحذف",
          variant: "destructive",
        });
      } finally {
        setSaving(false);
      }

      return;
    }

    if (filledTests.length === 0) {
      toast({
        title: "خطأ",
        description: "يرجى إدخال قيمة لتحليل واحد على الأقل",
        variant: "destructive",
      });
      return;
    }

    // Validate all values
    for (const [testCode, data] of filledTests) {
      const test = tests.find((t) => t.test_code === testCode);
      if (test) {
        const validation = validateValue(data.value, asRules(test.reference_ranges), patientContext);
        if (!validation.isValid) {
          toast({
            title: "Invalid value",
            description: `${test.test_name_en || test.test_name_ar}: ${validation.error}`,
            variant: "destructive",
          });
          return;
        }
      }
    }

    setSaving(true);

    try {
      // Build test results with flags
      const testResults: Record<string, TestResult> = {};
      filledTests.forEach(([testCode, data]) => {
        const test = tests.find((t) => t.test_code === testCode);
        if (test) {
          const rules = asRules(test.reference_ranges);
          const match = evaluateRules(rules, data.value, patientContext);

          // Numeric tests store a number so charts and comparisons work.
          // Qualitative and rule-less tests store the text as entered.
          // parseNumeric, not parseFloat: "1+" and "1/160" are text, not 1.
          const numeric = hasNumericRule(rules, patientContext)
            ? parseNumeric(data.value)
            : NaN;
          const value: string | number = Number.isNaN(numeric) ? data.value.trim() : numeric;
          const flag: ResultFlag | undefined = match?.flag ?? data.manualFlag;

          testResults[testCode] = {
            value,
            unit: test.unit,
            flag,
            notes: data.notes,
          };
        }
      });

      let result;

      if (editingEntryId) {
        // Update existing entry
        result = await updateResultEntry(editingEntryId, testResults, overallNotes);
      } else {
        // Add new entry
        result = await addResultEntry(testResults, overallNotes, currentUserId);
      }

      if (result.error) {
        throw new Error(result.error);
      }

      toast({
        title: "تم الحفظ",
        description: editingEntryId ? "تم تحديث النتائج بنجاح" : "تم حفظ نتائج التحاليل بنجاح",
      });

      if (!editingEntryId) {
        onSaveSuccess?.(clientUuid);
        return;
      }

      // Switch to history view to show the saved results
      setViewMode("history");
      setTestValues({});
      setOverallNotes("");
      setEditingEntryId(null);
    } catch (error: unknown) {
      toast({
        title: "خطأ",
        description: error instanceof Error ? error.message : "حدث خطأ أثناء الحفظ",
        variant: "destructive",
      });
    } finally {
      setSaving(false);
    }
  };

  const isLoading = testsLoading || resultsLoading;
  const isDesktop = useMediaQuery("(min-width: 768px)");
  const [drawerElement, setDrawerElement] = useState<HTMLDivElement | null>(null);

  const titleText = viewMode === "history"
    ? "نتائج التحاليل"
    : editingEntryId
      ? "تعديل النتائج"
      : "إضافة نتائج التحاليل";

  const backButton = viewMode === "add" && (editingEntryId || (results.entries && results.entries.length > 0)) ? (
    <Button
      variant="ghost"
      size="sm"
      className="gap-1 opacity-70 hover:opacity-100"
      onClick={() => {
        setViewMode("history");
        setEditingEntryId(null);
        setTestValues({});
        setOverallNotes("");
      }}
    >
      <ArrowRight className="h-4 w-4" />
      رجوع للسجل
    </Button>
  ) : null;

  const footerContent = (
    <div className="flex w-full flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex w-full gap-2 sm:w-auto">
        <Button
          variant="outline"
          onClick={() => onNavigatePrevious?.()}
          disabled={saving || !hasPrevious}
          className="flex-1 sm:flex-none"
        >
          <ChevronRight className="mr-2 h-4 w-4" />
          السابق
        </Button>
        <Button
          variant="outline"
          onClick={() => onNavigateNext?.()}
          disabled={saving || !hasNext}
          className="flex-1 sm:flex-none"
        >
          التالي
          <ChevronLeft className="ml-2 h-4 w-4" />
        </Button>
      </div>
      <div className="flex w-full gap-2 sm:w-auto sm:mr-auto">
        {viewMode === "add" ? (
          <>
            <Button variant="outline" onClick={() => {
              if (editingEntryId || (results.entries && results.entries.length > 0)) {
                setViewMode("history");
                setEditingEntryId(null);
                setTestValues({});
                setOverallNotes("");
              } else {
                onClose();
              }
            }} disabled={saving}>
              إلغاء
            </Button>
            <Button onClick={handleSubmit} disabled={saving} className="min-w-[120px]">
              {saving && <Loader2 className="ml-2 h-4 w-4 animate-spin" />}
              {editingEntryId ? "تحديث النتائج" : "حفظ النتائج"}
            </Button>
          </>
        ) : (
          <Button variant="outline" onClick={onClose} className="w-full sm:w-auto">
            إغلاق
          </Button>
        )}
      </div>
    </div>
  );

  const clientClinic = clinicNames(clientClinicIds).join("، ") || undefined;

  const clientInfoCard = (
    <div className="mb-4 rounded-xl border border-border/60 bg-muted/40 px-4 py-3" dir="rtl">
      <div className="text-lg font-bold text-foreground">{clientName}</div>
      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
        {clientGender && (
          <span>{clientGender === "male" || clientGender === "ذكر" ? "ذكر" : "أنثى"}</span>
        )}
        {typeof clientAge === "number" && (
          <>
            {clientGender && <span>•</span>}
            <span>{clientAge} سنة</span>
          </>
        )}
        {clientDailyDate && (
          <>
            {(clientGender || typeof clientAge === "number") && <span>•</span>}
            <span>{new Date(clientDailyDate).toLocaleDateString("ar-EG", { year: "numeric", month: "short", day: "numeric" })}</span>
          </>
        )}
        {typeof clientPosition === "number" && typeof totalClients === "number" && totalClients > 0 && (
          <>
            <span>•</span>
            <Badge variant="outline" className="px-1.5 py-0 text-xs">
              {clientPosition} / {totalClients}
            </Badge>
          </>
        )}
      </div>
      {clientClinic && (
        <div className="mt-1 text-sm text-muted-foreground">{clientClinic}</div>
      )}
    </div>
  );

  if (isDesktop) return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-4xl max-h-[90vh] flex flex-col p-0 overflow-hidden" aria-describedby="dialog-description">
        <DialogHeader className="px-6 py-4 border-b bg-muted/20 shrink-0">
          <div className="flex items-center justify-between" dir="rtl">
            <DialogTitle className="text-xl">{titleText}</DialogTitle>
            {backButton}
          </div>
          <DialogDescription id="dialog-description" className="sr-only">
            نافذة نتائج التحاليل
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto overflow-x-hidden p-6 text-right" dir="rtl">
          {clientInfoCard}
        {isLoading ? (
          <div className="flex min-h-[280px] flex-col items-center justify-center gap-3 py-12">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
            <p className="text-sm text-muted-foreground">جاري تحميل بيانات العميل...</p>
          </div>
        ) : availableTests.length === 0 ? (
          <div className="flex min-h-[280px] flex-col items-center justify-center gap-3 py-12 text-center">
            <h3 className="text-lg font-semibold">لا توجد تحاليل</h3>
            <p className="max-w-md text-sm text-muted-foreground">
              لم يتم تحديد أي تحاليل لهذا العميل. يرجى تعديل الحالة وإضافة التحاليل المطلوبة.
            </p>
          </div>
        ) : (
          <>
        {/* History View */}
        {viewMode === "history" && results.entries && results.entries.length > 0 && (
          <div className="space-y-6 relative">
             <div className="absolute right-[19px] top-4 bottom-4 w-0.5 bg-border -z-10 hidden md:block" />
             
            {results.entries.map((entry, index) => {
               // Group tests for display
               const entryTestCodes = Array.from(new Set([
                  ...selectedTests,
                  ...Object.keys(entry.tests || {}),
               ]));
               const entryTests = entryTestCodes.map((code) => {
                  const test = tests.find(t => t.test_code === code);
                  const result = entry.tests?.[code];
                  return { code, result, test };
               });
               
               const groupedEntryTests: Record<string, typeof entryTests> = {};
               entryTests.forEach(item => {
                  const category = item.test?.category || "عام";
                  if (!groupedEntryTests[category]) groupedEntryTests[category] = [];
                  groupedEntryTests[category].push(item);
               });

               const isLatest = index === 0;

               return (
                  <div key={entry.entry_id} className="relative group">
                    <div className="flex items-start gap-4">
                       {/* Timeline dot */}
                       <div className={cn(
                          "w-10 h-10 rounded-full flex items-center justify-center shrink-0 border-4 border-background z-10 hidden md:flex",
                          isLatest ? "bg-primary text-primary-foreground shadow-lg shadow-primary/20" : "bg-muted text-muted-foreground"
                       )}>
                          <Calendar className="h-4 w-4" />
                       </div>

                       <div className={cn(
                          "flex-1 border rounded-xl overflow-hidden bg-card transition-all duration-200",
                          isLatest ? "border-primary/50 shadow-md" : "hover:border-primary/30"
                       )}>
                         <div className="bg-muted/30 border-b p-4 flex items-center justify-between">
                            <div className="flex items-center gap-3">
                               <div className="space-y-0.5">
                                  <div className="flex items-center gap-2">
                                     <h3 className="font-semibold text-base">
                                        {format(new Date(entry.recorded_at), "PPP", { locale: ar })}
                                     </h3>
                                     {isLatest && <Badge className="text-[10px] h-5 px-1.5">الأحدث</Badge>}
                                  </div>
                                  <div className="flex items-center gap-4 text-xs text-muted-foreground">
                                     <span className="flex items-center gap-1">
                                        <Clock className="h-3 w-3" />
                                        {format(new Date(entry.recorded_at), "p", { locale: ar })}
                                     </span>
                                     <span>•</span>
                                     <span>{Object.keys(entry.tests).length} تحليل</span>
                                  </div>
                               </div>
                            </div>
                            
                            {!readOnly && (

                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-8 gap-1 text-muted-foreground hover:text-primary"
                                onClick={() => {
                                   const values: Record<string, TestValueDraft> = {};
                                   Object.entries(entry.tests).forEach(([testCode, result]) => {
                                     values[testCode] = draftFromResult(testCode, result);
                                   });
                                   setTestValues(values);
                                   setOverallNotes(entry.notes || "");
                                   setEditingEntryId(entry.entry_id);
                                   setViewMode("add");
                                }}
                              >
                                <Pencil className="h-3.5 w-3.5" />
                                <span className="text-xs">تعديل</span>
                              </Button>

                            )}
                         </div>
                         
                         <div className="divide-y">
                           {Object.entries(groupedEntryTests).map(([category, items]) => (
                              <div key={category} className="p-4">
                                 <div className="flex items-center gap-2 mb-3">
                                    <div className="h-6 w-6 rounded bg-primary/10 flex items-center justify-center text-primary">
                                       <Beaker className="h-3.5 w-3.5" />
                                    </div>
                                    <h4 className="font-medium text-sm text-foreground/80">{category}</h4>
                                 </div>
                                 
                                 <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3" dir="ltr">
                                    {items.map(({ code, result, test }) => {
                                       const displayFlag = result?.flag ? normalizeFlag(result.flag) : null;
                                       const flagColor = displayFlag ? getFlagColor(displayFlag) : "";
                                       const flagIcon = displayFlag ? getFlagIcon(displayFlag) : null;
                                       
                                       return (
                                          <div key={code} className={cn(
                                             "border rounded-lg p-3 flex flex-col gap-2 relative overflow-hidden",
                                             displayFlag ? "bg-accent/20 border-accent/20" : "bg-card hover:bg-muted/20"
                                          )}>
                                             {displayFlag && (
                                                <div className={cn("absolute top-0 left-0 w-1 h-full", flagColor.replace('text-', 'bg-').replace('bg-', ''))} />
                                             )}
                                             
                                             <div className="flex justify-between items-start gap-2">
                                                <span className="text-xs font-medium text-muted-foreground line-clamp-1" title={test?.test_name_en || test?.test_name_ar}>{test?.test_name_en || test?.test_name_ar || code}</span>
                                                {flagIcon && <span className={cn("text-xs font-bold", flagColor)}>{flagIcon}</span>}
                                             </div>
                                             
                                             <div className="flex items-baseline gap-1 mt-auto">
                                                <span className="text-lg font-bold font-mono tracking-tight">{result?.value ?? ""}</span>
                                                <span className="text-xs text-muted-foreground">{result?.unit || test?.unit || "-"}</span>
                                             </div>
                                             
                                             {result?.notes && (
                                                <div className="text-[10px] text-muted-foreground bg-muted/50 p-1.5 rounded mt-1 truncate">
                                                   {result.notes}
                                                </div>
                                             )}
                                          </div>
                                       );
                                    })}
                                 </div>
                              </div>
                           ))}
                         </div>
                         
                         {entry.notes && (
                            <div className="bg-muted/30 p-3 text-sm text-muted-foreground border-t flex gap-2">
                               <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                               <p>{entry.notes}</p>
                            </div>
                         )}
                       </div>
                    </div>
                  </div>
               );
            })}
          </div>
        )}

        {viewMode === "history" && (!results.entries || results.entries.length === 0) && (
          <div className="flex min-h-[280px] flex-col items-center justify-center gap-3 py-12 text-center">
            <h3 className="text-lg font-semibold">لا توجد نتائج مسجلة</h3>
          </div>
        )}

        {/* Add New Entry View */}
        {viewMode === "add" && (
          <div className="space-y-6 max-w-3xl mx-auto">
             <div className="bg-primary/5 border border-primary/10 rounded-lg p-4 mb-6">
                <h3 className="font-semibold text-primary mb-1 flex items-center gap-2">
                   <Beaker className="h-4 w-4" />
                   إدخال نتائج التحاليل
                </h3>
                <p className="text-sm text-muted-foreground">
                   يرجى إدخال النتائج بدقة. سيتم تحديد الحالة (طبيعي/مرتفع/منخفض) تلقائياً بناءً على القيم المرجعية.
                </p>
             </div>
             
             <div className="space-y-8">
               {Object.entries(groupedTests).map(([category, categoryTests]) => (
                  <div key={category} className="space-y-4">
                     <div className="flex items-center gap-2 pb-2 border-b">
                        <div className="h-8 w-8 rounded-full bg-muted flex items-center justify-center font-bold text-muted-foreground">
                           {category.charAt(0)}
                        </div>
                        <h4 className="font-semibold text-lg">{category}</h4>
                        <Badge variant="outline" className="mr-auto">{categoryTests.length} تحليل</Badge>
                     </div>
                     
                     <div className="grid gap-6">
                         {categoryTests.map((test) => {
                            const value = testValues[test.test_code]?.value || "";
                            const rules = getTestRules(test.test_code);
                            const match = getTestMatch(test.test_code, value);
                            const manualFlag = testValues[test.test_code]?.manualFlag;
                            const needsManualFlag = Boolean(value) && !match;
                            const effectiveFlag = match?.flag ?? (needsManualFlag ? manualFlag : undefined);
                            const flag = effectiveFlag ? normalizeFlag(effectiveFlag) : null;
                            const refRange = formatRules(rules, patientContext);

                            return (
                               <div key={test.test_code} className={cn(
                                  "group p-4 rounded-xl border transition-all duration-200",
                                  value ? (flag ? "bg-accent/5 border-accent/20 shadow-sm" : "bg-card border-border shadow-sm") : "bg-muted/10 border-transparent hover:border-border"
                               )}>
                                  <div className="flex flex-col sm:flex-row gap-4 sm:items-start">
                                     <div className="flex-1 space-y-1">
                                        <div className="flex items-center justify-between">
                                           <Label htmlFor={test.test_code} className="font-semibold text-base text-left block" dir="ltr">
                                              {test.test_name_en || test.test_name_ar}
                                           </Label>
                                           {test.unit && <Badge variant="secondary" className="text-xs font-mono">{test.unit}</Badge>}
                                        </div>
                                        <div className="flex items-center gap-2 text-xs text-muted-foreground">
                                           <span>Reference:</span>
                                           <span className="font-mono bg-muted px-1.5 py-0.5 rounded">{refRange}</span>
                                        </div>
                                     </div>

                                     <div className="flex-1 sm:max-w-[200px] space-y-2">
                                        <TestValueField
                                           id={test.test_code}
                                           rules={rules}
                                           ctx={patientContext}
                                           value={value}
                                           flag={flag}
                                           onChange={(next) => handleValueChange(test.test_code, next)}
                                           className="text-lg h-10"
                                        />
                                        {needsManualFlag ? (
                                           <ManualFlagSelect
                                              value={manualFlag}
                                              flag={flag}
                                              onChange={(next) => handleManualFlagChange(test.test_code, next)}
                                           />
                                        ) : flag ? (
                                           <div className={cn("text-xs font-medium flex items-center justify-end gap-1.5", getFlagColor(flag))}>
                                              <span>{match?.label || getFlagLabel(flag)}</span>
                                           </div>
                                        ) : null}
                                     </div>
                                  </div>
                                 
                                 {/* Notes field - temporarily hidden */}
                                 <div className="mt-3 overflow-hidden transition-all hidden">
                                    <Input
                                       id={`${test.test_code}-notes`}
                                       value={testValues[test.test_code]?.notes || ""}
                                       onChange={(e) => handleNotesChange(test.test_code, e.target.value)}
                                       placeholder="ملاحظات توضيحية لهذه النتيجة (اختياري)..."
                                       className="h-8 text-sm bg-background/50 border-dashed focus:border-solid hover:bg-background"
                                    />
                                 </div>
                              </div>
                           );
                        })}
                     </div>
                  </div>
               ))}
             </div>

             <div className="space-y-3 pt-6 border-t">
               <Label htmlFor="overall-notes" className="text-base font-medium">ملاحظات عامة على التقرير (اختياري)</Label>
               <Textarea
                 id="overall-notes"
                 value={overallNotes}
                 onChange={(e) => setOverallNotes(e.target.value)}
                 placeholder="أي ملاحظات عامة تظهر في أسفل التقرير..."
                 rows={3}
                 className="resize-none"
               />
             </div>
          </div>
        )}
        </>
        )}
        </div>

        <DialogFooter className="border-t bg-muted/20 px-6 py-4 shrink-0 sm:justify-start">
          {footerContent}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );

  return (
    <Drawer open={isOpen} onOpenChange={onClose}>
      <DrawerContent ref={setDrawerElement} className="flex flex-col max-h-[92dvh] overflow-hidden">
        <PickerContainerProvider value={drawerElement}>
        <DrawerHeader className="px-4 py-3 border-b bg-muted/20 shrink-0">
          <div className="flex items-center justify-between" dir="rtl">
            <DrawerTitle className="text-lg">{titleText}</DrawerTitle>
            {backButton}
          </div>
        </DrawerHeader>

        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden p-4 text-right" dir="rtl">
          {clientInfoCard}
          {isLoading ? (
            <div className="flex min-h-[200px] flex-col items-center justify-center gap-3">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
              <p className="text-sm text-muted-foreground">جاري تحميل بيانات العميل...</p>
            </div>
          ) : availableTests.length === 0 ? (
            <div className="flex min-h-[200px] flex-col items-center justify-center gap-3 text-center">
              <h3 className="text-base font-semibold">لا توجد تحاليل</h3>
              <p className="text-sm text-muted-foreground">
                لم يتم تحديد أي تحاليل لهذا العميل. يرجى تعديل الحالة وإضافة التحاليل المطلوبة.
              </p>
            </div>
          ) : (
            <>
              {viewMode === "history" && results.entries && results.entries.length > 0 && (
                <div className="space-y-4">
                  {results.entries.map((entry) => (
                    <div key={entry.entry_id} className="border rounded-xl overflow-hidden bg-card">
                      <div className="bg-muted/30 border-b p-3 flex items-center justify-between">
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-2">
                            <h3 className="font-semibold text-sm">
                              {format(new Date(entry.recorded_at), "PPP", { locale: ar })}
                            </h3>
                          </div>
                          <div className="text-xs text-muted-foreground flex items-center gap-1">
                            <Clock className="h-3 w-3" />
                            {format(new Date(entry.recorded_at), "p", { locale: ar })}
                            <span className="mx-1">•</span>
                            {Object.keys(entry.tests).length} تحليل
                          </div>
                        </div>
                        {!readOnly && (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-8 gap-1 text-muted-foreground hover:text-primary"
                            onClick={() => {
                              const values: Record<string, TestValueDraft> = {};
                              Object.entries(entry.tests).forEach(([testCode, result]) => {
                                values[testCode] = draftFromResult(testCode, result);
                              });
                              setTestValues(values);
                              setOverallNotes(entry.notes || "");
                              setEditingEntryId(entry.entry_id);
                              setViewMode("add");
                            }}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            <span className="text-xs">تعديل</span>
                          </Button>
                        )}
                      </div>
                      <div className="p-3 grid grid-cols-2 gap-2">
                        {Object.entries(entry.tests).map(([code, result]) => {
                          const test = tests.find(t => t.test_code === code);
                          const displayFlag = result?.flag ? normalizeFlag(result.flag) : null;
                          const flagColor = displayFlag ? getFlagColor(displayFlag) : "";
                          const flagIcon = displayFlag ? getFlagIcon(displayFlag) : null;
                          return (
                            <div key={code} className={cn("border rounded-lg p-2.5 flex flex-col gap-1", displayFlag ? "bg-accent/10" : "bg-card")}>
                              <span className="text-[10px] text-muted-foreground truncate" dir="ltr">{test?.test_name_en || test?.test_name_ar || code}</span>
                              <div className="flex items-baseline gap-1" dir="ltr">
                                <span className="text-base font-bold font-mono">{result?.value ?? ""}</span>
                                <span className="text-[10px] text-muted-foreground">{result?.unit || test?.unit || ""}</span>
                                {flagIcon && <span className={cn("text-xs font-bold mr-auto", flagColor)}>{flagIcon}</span>}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                      {entry.notes && (
                        <div className="bg-muted/30 p-2.5 text-xs text-muted-foreground border-t flex gap-1.5">
                          <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                          <p>{entry.notes}</p>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
              {viewMode === "history" && (!results.entries || results.entries.length === 0) && (
                <div className="flex min-h-[200px] flex-col items-center justify-center gap-3 text-center">
                  <h3 className="text-base font-semibold">لا توجد نتائج مسجلة</h3>
                </div>
              )}
              {viewMode === "add" && (
                <div className="space-y-6 pb-2">
                  {Object.entries(groupedTests).map(([category, categoryTests]) => (
                    <div key={category} className="space-y-3">
                      <div className="flex items-center gap-2 pb-1.5 border-b">
                        <h4 className="font-semibold">{category}</h4>
                        <Badge variant="outline" className="mr-auto text-xs">{categoryTests.length} تحليل</Badge>
                      </div>
                      <div className="grid gap-4">
                        {categoryTests.map((test) => {
                          const value = testValues[test.test_code]?.value || "";
                          const rules = getTestRules(test.test_code);
                          const match = getTestMatch(test.test_code, value);
                          const manualFlag = testValues[test.test_code]?.manualFlag;
                          const needsManualFlag = Boolean(value) && !match;
                          const effectiveFlag = match?.flag ?? (needsManualFlag ? manualFlag : undefined);
                          const flag = effectiveFlag ? normalizeFlag(effectiveFlag) : null;
                          const refRange = formatRules(rules, patientContext);
                          return (
                            <div key={test.test_code} className={cn(
                              "p-3 rounded-xl border transition-all",
                              value ? "bg-card border-border shadow-sm" : "bg-muted/10 border-transparent"
                            )}>
                              <div className="mb-2 space-y-0.5">
                                <Label htmlFor={`m-${test.test_code}`} className="font-semibold text-sm block" dir="ltr">
                                  {test.test_name_en || test.test_name_ar}
                                </Label>
                                <div className="text-xs text-muted-foreground flex items-center gap-1">
                                  <span>Reference:</span>
                                  <span className="font-mono bg-muted px-1 rounded">{refRange}</span>
                                  {test.unit && <Badge variant="secondary" className="text-[10px] font-mono mr-auto">{test.unit}</Badge>}
                                </div>
                              </div>
                              <TestValueField
                                id={`m-${test.test_code}`}
                                rules={rules}
                                ctx={patientContext}
                                value={value}
                                flag={flag}
                                onChange={(next) => handleValueChange(test.test_code, next)}
                                className="h-10"
                              />
                              {needsManualFlag && (
                                <div className="mt-2">
                                  <ManualFlagSelect
                                    value={manualFlag}
                                    flag={flag}
                                    onChange={(next) => handleManualFlagChange(test.test_code, next)}
                                  />
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                  <div className="space-y-2 pt-4 border-t">
                    <Label htmlFor="m-overall-notes" className="text-sm font-medium">ملاحظات عامة (اختياري)</Label>
                    <Textarea
                      id="m-overall-notes"
                      value={overallNotes}
                      onChange={(e) => setOverallNotes(e.target.value)}
                      placeholder="أي ملاحظات عامة تظهر في أسفل التقرير..."
                      rows={3}
                      className="resize-none"
                    />
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        <DrawerFooter className="border-t bg-muted/20 px-4 py-3 shrink-0">
          {footerContent}
        </DrawerFooter>
        </PickerContainerProvider>
      </DrawerContent>
    </Drawer>
  );
}

/**
 * Status picker shown when a value matches no rule, so the user says by hand
 * whether "Hemolyzed" or an unlisted answer counts as normal, high, and so on.
 */
function ManualFlagSelect({
  value,
  flag,
  onChange,
}: {
  value: ResultFlag | undefined;
  flag: ResultFlag | null;
  onChange: (flag: ResultFlag | undefined) => void;
}) {
  return (
    <Select
      value={value ?? NO_FLAG}
      onValueChange={(next) => onChange(next === NO_FLAG ? undefined : (next as ResultFlag))}
    >
      <SelectTrigger
        className={cn("h-8 text-xs", flag && getFlagColor(flag))}
        dir="ltr"
        aria-label="Status"
      >
        <SelectValue placeholder="Status" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={NO_FLAG}>No status</SelectItem>
        {FLAG_ORDER.map((option) => (
          <SelectItem key={option} value={option}>
            {getFlagLabel(option)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/**
 * The result field for one test.
 *
 * Three shapes, decided by the test's own rules:
 *
 *   - only text rules  -> a dropdown, so the value can only be one the rules
 *                         name and cannot be mistyped
 *   - text and numeric -> a free field with those text values one click away,
 *                         because a PCR reads either "Negative" or a titre
 *   - only numeric     -> a number field
 *   - no rules at all  -> free text, the behavior these tests always had
 */
function TestValueField({
  id,
  rules,
  ctx,
  value,
  flag,
  onChange,
  className,
}: {
  id: string;
  rules: ReferenceRule[];
  ctx?: PatientContext;
  value: string;
  flag: ResultFlag | null;
  onChange: (value: string) => void;
  className?: string;
}) {
  const flagBorder = flag
    ? getFlagColor(flag).replace("text-", "border-").replace("700", "300")
    : "";
  const textOptions = qualitativeOptions(rules);
  const numeric = hasNumericRule(rules, ctx);
  const mixed = textOptions.length > 0;

  return (
    <div className="relative">
      <Input
        id={id}
        // Every field takes free text -- "Hemolyzed" on a numeric test, an
        // unlisted answer on a qualitative one -- so the type stays "text" and
        // numeric tests only hint at a numeric keypad. Named values sit one
        // click away in the dropdown.
        type="text"
        inputMode={numeric ? "decimal" : undefined}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={numeric ? "Result" : isQualitative(rules) ? "Select or type" : "e.g. positive, 1+"}
        className={cn(
          "font-mono transition-colors",
          flagBorder,
          mixed && "pl-9",
          className
        )}
        dir="ltr"
      />

      {mixed && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="absolute inset-y-0 left-0 h-full px-2 text-muted-foreground hover:text-foreground"
              title="Pick a reported value"
            >
              <ChevronDown className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            {textOptions.map((option) => (
              <DropdownMenuItem key={option} onSelect={() => onChange(option)}>
                {option}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}

      {flag && (
        <div
          className={cn(
            "absolute inset-y-0 right-3 flex items-center pointer-events-none",
            getFlagColor(flag)
          )}
        >
          {getFlagIcon(flag)}
        </div>
      )}
    </div>
  );
}
