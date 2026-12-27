import { useSyncExternalStore } from 'react';
import { hasEdge, type Picture } from '@/lib/anatomy/pictures';

/** What a game asks. With a large structure it says that all of it is meant. */
export default function Question({ picture }: { picture: Picture }) {
  const isWhole = useSyncExternalStore(picture.subscribe, () => hasEdge(picture), () => false);
  return isWhole ? 'What’s all of this?' : 'What’s this?';
}
