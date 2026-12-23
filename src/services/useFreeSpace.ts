import { Paths } from 'expo-file-system';
import { useEffect, useState } from 'react';

function read(): number | null {
  try {
    return Paths.availableDiskSpace;
  } catch {
    return null;
  }
}

/** Free bytes on the app's storage, refreshed every `intervalMs`. */
export function useFreeSpace(intervalMs = 5000): number | null {
  const [free, setFree] = useState<number | null>(read);
  useEffect(() => {
    const id = setInterval(() => setFree(read()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return free;
}
