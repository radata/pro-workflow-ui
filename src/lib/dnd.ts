/** What is being dragged right now. dataTransfer can't be read during dragover, so we mirror it here. */
export type DragItem = { type: "task" | "wiki" | "rule" | "command" | "project" | "category"; id: string };
export const dnd: { current: DragItem | null } = { current: null };
export const startDrag = (e: React.DragEvent, item: DragItem) => {
  dnd.current = item;
  e.dataTransfer.effectAllowed = "move";
  e.dataTransfer.setData("application/x-pwui", JSON.stringify(item));
  e.dataTransfer.setData("text/plain", item.id);
};
export const endDrag = () => {
  dnd.current = null;
};
