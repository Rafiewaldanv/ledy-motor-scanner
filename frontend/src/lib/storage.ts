// Migrasi kunci localStorage lama (lady-*) ke kunci baru (ledy-*).
// Kunci lama dibaca sekali, dipindah ke kunci baru, lalu dihapus supaya
// pengaturan mekanik yang sudah tersimpan tidak hilang saat ganti nama.

export function resolveMigratedValue(newValue: string | null, oldValue: string | null): string | null {
  return newValue ?? oldValue;
}

export function readMigratedKey(newKey: string, oldKey: string): string | null {
  try {
    const value = resolveMigratedValue(localStorage.getItem(newKey), localStorage.getItem(oldKey));
    if (value !== null) {
      localStorage.setItem(newKey, value);
      localStorage.removeItem(oldKey);
    }
    return value;
  } catch {
    return null;
  }
}

export function writeKey(newKey: string, oldKey: string, value: string): void {
  try {
    localStorage.setItem(newKey, value);
    localStorage.removeItem(oldKey);
  } catch { /* penyimpanan tidak tersedia, abaikan */ }
}
