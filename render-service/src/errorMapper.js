'use strict';

/**
 * Infers the wizard step number (1..8) from a dot/bracket field path.
 *
 * @param {string} fieldPath
 * @returns {number}
 */
function inferStepFromField(fieldPath) {
  const f = String(fieldPath || '');
  if (f === 'meta.logos' || f.startsWith('meta.logos')) return 3;
  if (f === 'meta' || f.startsWith('meta.')) return 1;
  if (f.startsWith('team') || f.startsWith('guide') || f.startsWith('hod') || f.startsWith('principal')) {
    return 2;
  }
  if (f.startsWith('acknowledgement') || f.startsWith('declaration')) return 4;
  if (f.startsWith('abstract')) return 5;
  if (f.startsWith('chapters')) return 6;
  if (f.startsWith('references')) return 7;
  return 8;
}

/**
 * Converts a JSON-pointer validation message returned by engine/validate.js
 * into a UI-friendly mapped detail `{ field, step, reason }`.
 *
 * @param {string} msg
 * @returns {{ field: string, step: number, reason: string }}
 */
function mapValidationMessage(msg) {
  const raw = String(msg || 'Invalid report field');
  const match = raw.match(/^([^:]+):\s*(.+)$/);
  if (!match) {
    return { field: 'meta.title', step: 1, reason: raw };
  }

  let pointer = match[1].trim();
  const reason = match[2].trim();

  if (pointer === '(root)') {
    const reqMatch = reason.match(/missing required property '([^']+)'/);
    const rootField = reqMatch ? reqMatch[1] : 'meta.title';
    return { field: rootField, step: inferStepFromField(rootField), reason };
  }

  // Convert `/chapters/0/blocks/1/path` -> `chapters[0].blocks[1].path`
  const parts = pointer.replace(/^\//, '').split('/');
  let field = parts
    .map((part, idx) => {
      if (/^\d+$/.test(part)) {
        return `[${part}]`;
      }
      return idx === 0 ? part : `.${part}`;
    })
    .join('');

  const missingMatch = reason.match(/missing required property '([^']+)'/);
  if (missingMatch) {
    field = field ? `${field}.${missingMatch[1]}` : missingMatch[1];
  }

  return {
    field,
    step: inferStepFromField(field),
    reason,
  };
}

module.exports = {
  inferStepFromField,
  mapValidationMessage,
};
