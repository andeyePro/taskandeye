// JSON keeps arbitrary persisted string IDs lossless, including escaped code units. The fragment never leaves the browser in an HTTP
// request. A module of its own, as what draws links (plain-links.ts) is loaded before nearly everything (navigation.ts).
export function taskLink(workspaceId: string, taskId: string, messageId?: string): string {
  return `#task=${encodeURIComponent(JSON.stringify(messageId===undefined ? [workspaceId,taskId] : [workspaceId,taskId,messageId]))}`;
}
