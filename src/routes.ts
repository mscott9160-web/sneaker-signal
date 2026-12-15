export const editorPath = "/editor";

export function isEditorPath(pathname: string) {
  return pathname.replace(/\/+$/, "") === editorPath;
}
