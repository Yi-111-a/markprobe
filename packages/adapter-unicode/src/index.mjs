import { createEvidence } from '../../contracts/src/index.mjs';

const GROUPS = [
  {
    id: 'zero_width',
    label: 'Zero-width and word-joiner characters',
    test: cp => [0x180e,0x200b,0x200c,0x200d,0x2060,0xfeff].includes(cp)
  },
  {
    id: 'bidi_control',
    label: 'Bidirectional text controls',
    test: cp => (cp >= 0x202a && cp <= 0x202e) || (cp >= 0x2066 && cp <= 0x2069) || cp === 0x061c
  },
  {
    id: 'variation_selector',
    label: 'Unicode variation selectors',
    test: cp => (cp >= 0xfe00 && cp <= 0xfe0f) || (cp >= 0xe0100 && cp <= 0xe01ef)
  },
  {
    id: 'tag_character',
    label: 'Unicode tag characters',
    test: cp => cp >= 0xe0000 && cp <= 0xe007f
  },
  {
    id: 'noncharacter',
    label: 'Unicode noncharacters',
    test: cp => (cp >= 0xfdd0 && cp <= 0xfdef) || (cp & 0xffff) === 0xfffe || (cp & 0xffff) === 0xffff
  }
];

export function scanUnicode(text) {
  const findings = [];
  let offset = 0;
  for (const char of text) {
    const cp = char.codePointAt(0);
    const matches = GROUPS.filter(group => group.test(cp));
    for (const group of matches) {
      findings.push({
        group: group.id,
        label: group.label,
        codePoint: `U+${cp.toString(16).toUpperCase().padStart(cp <= 0xffff ? 4 : 6, '0')}`,
        offset,
        escaped: `\\u{${cp.toString(16).toUpperCase()}}`
      });
    }
    offset += char.length;
  }

  const counts = Object.fromEntries(GROUPS.map(group => [group.id, findings.filter(f => f.group === group.id).length]));
  const status = findings.length ? 'detected' : 'not_detected';
  return createEvidence({
    id: 'unicode.invisible-signals',
    method: 'unicode',
    evidenceClass: 'metadata',
    status,
    title: findings.length ? `${findings.length} invisible or control Unicode signal(s)` : 'No suspicious invisible Unicode signals',
    explanation: findings.length
      ? 'The text contains invisible, directional, variation, tag, or noncharacter code points. These are metadata-like signals and are not proof of an AI watermark.'
      : 'No zero-width, bidi-control, variation-selector, tag, or noncharacter signal was found.',
    limitations: [
      'Legitimate software, emoji rendering, multilingual layout, and copy-paste operations may introduce these characters.',
      'Claude text watermarks are statistical token patterns, not hidden Unicode characters.'
    ],
    raw: { counts, findings: findings.slice(0, 250), truncated: findings.length > 250 }
  });
}
