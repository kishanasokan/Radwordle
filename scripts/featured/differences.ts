import type { FullCase } from './caseDatabase';

/** Set by the upload, not written by a person. */
const IMAGE_FIELDS = new Set(['storage_token', 'preview_path', 'storage_prefix', 'slice_count', 'start_slice', 'width', 'height']);

/** Every field of a case under a name that people recognise. */
function fieldsOf(full: FullCase): Map<string, { value: string; isImage: boolean }> {
  const fields = new Map<string, { value: string; isImage: boolean }>();
  const add = (item: object, owner = '') => {
    for (const [name, value] of Object.entries(item)) {
      if (name !== 'values') fields.set(owner + name, { value: JSON.stringify(value), isImage: IMAGE_FIELDS.has(name) });
    }
  };
  add(full.case);
  for (const picture of full.series) add(picture, `picture ${picture.picture_no}, `);
  for (const hint of full.hints) add(hint, `hint option ${hint.option_no}, `);
  for (const panel of full.labs) {
    add(panel, `lab panel "${panel.name}", `);
    panel.values.forEach((value, i) => add(value, `lab panel "${panel.name}", result ${i + 1}, `));
  }
  return fields;
}

/** What saving would change, in words. `text` is what a person wrote, `images` is where the images are. */
export function findDifferences(before: FullCase, after: FullCase): { text: string[]; images: string[] } {
  const [old, now] = [fieldsOf(before), fieldsOf(after)];
  const differences = { text: [] as string[], images: [] as string[] };
  for (const name of new Set([...old.keys(), ...now.keys()])) {
    const [a, b] = [old.get(name), now.get(name)];
    if (a?.value === b?.value) continue;
    differences[(a ?? b)!.isImage ? 'images' : 'text'].push(`${name}: ${a?.value ?? '(not there)'} → ${b?.value ?? '(removed)'}`);
  }
  return differences;
}
