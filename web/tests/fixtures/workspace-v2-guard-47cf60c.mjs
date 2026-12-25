// Frozen actual schema2 compatibility guard from commit47cf60c; original model.ts SHA256 9766bb2db139c7de1d6b1338e3bd511cac39329a55fe19c0f8e9ef1c9088c778.
// Test-only export appended in isolated copy; guard body and dependencies unchanged. No full old-validator claim.

// .vibe/web-schema2-guard-47cf60c/web/src/model.ts
var WORKSPACE_FEATURES = ["native-continuity-v1", "native-dependencies-v1", "native-historical-time-v1", "native-links-v1", "native-priority-v1", "node-capabilities-v1", "personal-routing-v1", "timer-ownership-v1", "typed-link-edits-v1"];
function workspaceFeatures(w) {
  const required = [];
  if (w.nativeImport !== void 0) required.push("native-continuity-v1");
  if (w.dependencyPolicy !== void 0 || w.tasks.some((t) => t?.completedAt !== void 0)) required.push("native-dependencies-v1");
  if (w.nativeHistoricalTime?.length) required.push("native-historical-time-v1");
  if (w.nativeLinks !== void 0) required.push("native-links-v1");
  if (w.priorityPolicy !== void 0) required.push("native-priority-v1");
  if (w.tasks.some((t) => t?.completable !== void 0 || t?.countsInRollups !== void 0)) required.push("node-capabilities-v1");
  if (w.personal !== void 0) required.push("personal-routing-v1");
  if (w.timer?.run !== void 0 || w.entries.some((e) => e?.timerRun !== void 0) || w.timerTerminals?.length || w.timerHandoffs?.length || w.timerCorrections?.length) required.push("timer-ownership-v1");
  if (w.linkEdits !== void 0) required.push("typed-link-edits-v1");
  return required;
}
function validateWorkspaceFeatures(w) {
  const requirements = w.requiredFeatures;
  if (w.version === 1) {
    if (w.linkEdits !== void 0) throw new Error("Link edits require workspace schema version 2.");
    if (w.dependencyPolicy !== void 0 || w.tasks.some((t) => t.completedAt !== void 0)) throw new Error("Typed dependency state requires workspace schema version 2.");
    if (w.nativeLinks !== void 0) throw new Error("Native links require workspace schema version 2. Existing data is unchanged.");
    if (requirements !== void 0) throw new Error("Workspace feature declarations require schema version 2. Existing data is unchanged.");
    return;
  }
  if (!Array.isArray(requirements) || !requirements.length || requirements.some((f, i) => !WORKSPACE_FEATURES.includes(f) || i > 0 && requirements[i - 1] >= f)) throw new Error("Unsupported workspace requirements. Open this copy in a compatible newer build; existing data is unchanged.");
  if (workspaceFeatures(w).some((f) => !requirements.includes(f))) throw new Error("Workspace feature declaration is missing. Existing data is unchanged.");
}
export {
  validateWorkspaceFeatures
};
