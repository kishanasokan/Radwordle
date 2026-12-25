import { ExternalLink } from 'lucide-react';
import type { AnatomyStructure } from '@/types/anatomy';
import styles from './anatomy.module.css';

/** After a miss: opens the structure's page on Radiopaedia in a new tab. Nothing without a page. */
export default function LearnMore({ structure: { name, learnMore, learnMoreIsWider }, className = '' }: { structure: AnatomyStructure; className?: string }) {
  if (!learnMore) return null;
  return (
    <a href={learnMore} target="_blank" rel="noopener noreferrer" className={`${styles.learnMore} ${className}`}>
      {learnMoreIsWider ? 'Read about this area' : 'Learn more'}
      <span className="sr-only">{learnMoreIsWider ? `, for ${name},` : ` about ${name}`} on Radiopaedia</span>
      <ExternalLink size={16} aria-hidden="true" />
    </a>
  );
}
