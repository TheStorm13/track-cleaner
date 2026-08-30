import { open, save } from "@tauri-apps/plugin-dialog";
import { readFile, writeFile } from "@tauri-apps/plugin-fs";

export interface NativeFileAccess {
  selectGpxFiles(): Promise<readonly string[] | null>;
  readSelectedFile(path: string): Promise<Uint8Array>;
}

export interface NativeExportAccess {
  selectSavePath(suggestedName: string): Promise<string | null>;
  writeSelectedFile(path: string, bytes: Uint8Array): Promise<void>;
}

export function displayNameFromPath(path: string): string {
  return path.split(/[\\/]/).filter(Boolean).at(-1) ?? path;
}

export const nativeFileAccess: NativeFileAccess = {
  async selectGpxFiles() {
    return open({
      multiple: true,
      directory: false,
      filters: [{ name: "GPX tracks", extensions: ["gpx"] }],
      title: "Open GPX files",
    });
  },
  readSelectedFile(path) {
    return readFile(path);
  },
};

export const nativeExportAccess: NativeExportAccess = {
  selectSavePath(suggestedName) {
    return save({
      title: "Save cleaned GPX",
      defaultPath: suggestedName,
      filters: [{ name: "GPX tracks", extensions: ["gpx"] }],
      canCreateDirectories: true,
    });
  },
  writeSelectedFile(path, bytes) {
    return writeFile(path, bytes);
  },
};
