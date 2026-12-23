import { Directory, File, Paths } from 'expo-file-system';
import { useEffect, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';

import { formatDuration } from '@/core';
import type { Project } from '@/db/projectRow';
import { getVideoEngine } from '@/services/videoEngine';
import { colors } from '@/ui/theme';

/** Longer side of a library thumbnail, in pixels: sharp at 96 dp on dense screens. */
const THUMB_SIZE = 320;
const BOX = 96;

function thumbFile(id: string): File {
  const dir = new Directory(Paths.cache, 'thumbs');
  dir.create({ intermediates: true, idempotent: true });
  return new File(dir, `${id}.jpg`);
}

/** One extraction at a time, so opening a long library does not stall the phone. */
let queue: Promise<unknown> = Promise.resolve();
function enqueue<T>(job: () => Promise<T>): Promise<T> {
  const next = queue.then(job, job);
  queue = next.catch(() => undefined);
  return next;
}

function existing(id: string): string | null {
  try {
    const f = thumbFile(id);
    return f.exists ? f.uri : null;
  } catch {
    return null;
  }
}

/** Frame from the middle of the recording with its length on top; a plain box if none. */
export function Thumbnail({ project }: { project: Project }) {
  const [uri, setUri] = useState<string | null>(() => existing(project.id));

  useEffect(() => {
    const engine = getVideoEngine();
    if (uri || !engine) return;
    let active = true;
    enqueue(() =>
      engine.extractFrame(
        project.masterUri,
        project.durationMs / 2,
        THUMB_SIZE,
        thumbFile(project.id).uri,
      ),
    )
      .then((f) => {
        if (active) setUri(f.uri);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [project, uri]);

  return (
    <View style={styles.box} accessible={false}>
      {uri ? <Image source={{ uri }} style={styles.image} resizeMode="cover" /> : null}
      <Text style={styles.duration}>{formatDuration(project.durationMs)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    width: BOX,
    height: BOX,
    borderRadius: 8,
    overflow: 'hidden',
    backgroundColor: colors.border,
  },
  image: { width: '100%', height: '100%' },
  duration: {
    position: 'absolute',
    right: 4,
    bottom: 4,
    color: colors.text,
    fontSize: 11,
    fontWeight: '700',
    backgroundColor: 'rgba(0,0,0,0.6)',
    paddingHorizontal: 4,
    borderRadius: 4,
    overflow: 'hidden',
    fontVariant: ['tabular-nums'],
  },
});
