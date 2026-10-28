import type { SongDef } from '../music/types';
import type { StoreSchema } from '../store/schema';
import { persistentStore } from '../store/store';

/** Utwory dodane przez użytkownika (np. zaimportowane z plików MIDI), zapisane lokalnie. */
export interface UserSongs {
  songs: SongDef[];
}

export const userSongsSchema: StoreSchema<UserSongs> = {
  key: 'pianople.usersongs.v1',
  version: 1,
  initial: { songs: [] },
};

export const userSongsStore = persistentStore(userSongsSchema);

export function listUserSongs(): SongDef[] {
  return userSongsStore.get().songs;
}

export function getUserSongDef(id: string): SongDef | undefined {
  return userSongsStore.get().songs.find((s) => s.id === id);
}

export function saveUserSong(def: SongDef): void {
  userSongsStore.set((s) => ({ songs: [...s.songs.filter((x) => x.id !== def.id), def] }));
}

export function removeUserSong(id: string): void {
  userSongsStore.set((s) => ({ songs: s.songs.filter((x) => x.id !== id) }));
}

/** Nowy identyfikator importu; przy kolizji (np. dwa importy w tej samej milisekundzie) dodaje licznik. */
export function newUserSongId(): string {
  const base = `user-${Date.now().toString(36)}`;
  let id = base;
  let n = 1;
  while (getUserSongDef(id)) id = `${base}-${n++}`;
  return id;
}
