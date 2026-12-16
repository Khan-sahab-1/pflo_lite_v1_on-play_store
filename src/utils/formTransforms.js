import { capitalizeWords } from './textFormat';
import { getEntity } from '../config/entities';

/** 'categoryId' -> 'category', 'purchaseUomId' -> 'purchaseUom' */
const singularRelatedKey = fieldName => fieldName.replace(/Id$/, '');

/** 'salesTaxIds' -> 'salesTaxes', 'purchaseTaxIds' -> 'purchaseTaxes' */
const pluralRelatedKey = fieldName => {
  const base = fieldName.replace(/Ids$/, '');
  return /[xsz]$|[sc]h$/.test(base) ? `${base}es` : `${base}s`;
};

function relatedLabel(relationKey, record) {
  if (!record) return String(record ?? '');
  const relatedEntity = getEntity(relationKey);
  const primary = relatedEntity?.primaryField ?? 'name';
  const secondary = relatedEntity?.secondaryField;
  const label =
    record.completeName || record[primary] || (secondary ? record[secondary] : null) || record.name || record.id;
  if (relatedEntity?.uppercaseLabel) return String(label).toUpperCase();
  return relatedEntity?.capitalizeLabel ? capitalizeWords(label) : label;
}

/** A field's default; `default` may be a function (e.g. todayIso) so it is evaluated per form. */
export const fieldDefault = field =>
  typeof field.default === 'function' ? field.default() : field.default;

/** Builds the initial form state (keyed by field.name) from an API record, or defaults for a new record. */
export function buildInitialValues(entity, record) {
  const values = {};
  entity.fields.forEach(field => {
    if (field.createOnly && record) {
      // e.g. password: don't prefill / don't require again on edit
      return;
    }
    if (!record) {
      values[field.name] =
        entity.defaultValues?.[field.name] ??
        fieldDefault(field) ??
        (field.type === 'boolean' ? false : field.type === 'array' ? [] : null);
      return;
    }

    if (field.type === 'relation') {
      const relatedKey = singularRelatedKey(field.name);
      const nested = record[relatedKey];
      if (nested && typeof nested === 'object') {
        values[field.name] = { id: nested.id, label: relatedLabel(field.relation, nested) };
      } else if (record[field.name]) {
        values[field.name] = { id: record[field.name], label: record[field.name] };
      } else {
        values[field.name] = null;
      }
      return;
    }

    if (field.type === 'multiselect-relation') {
      const relatedKey = pluralRelatedKey(field.name);
      const nestedArr = record[relatedKey];
      values[field.name] = Array.isArray(nestedArr)
        ? nestedArr.map(r => ({ id: r.id, label: relatedLabel(field.relation, r) }))
        : [];
      return;
    }

    if (field.type === 'array') {
      values[field.name] = Array.isArray(record[field.name])
        ? record[field.name].map(item => {
            const mapped = {};
            field.itemFields.forEach(subField => {
              const raw = item[subField.name];
              if (subField.type === 'relation' && raw) {
                const nested = item[singularRelatedKey(subField.name)];
                mapped[subField.name] =
                  nested && typeof nested === 'object'
                    ? { id: nested.id, label: relatedLabel(subField.relation, nested) }
                    : { id: raw, label: String(raw) };
              } else if (subField.type === 'multiselect-relation') {
                const nestedArr = item[pluralRelatedKey(subField.name)];
                mapped[subField.name] = Array.isArray(nestedArr)
                  ? nestedArr.map(r => ({ id: r.id, label: relatedLabel(subField.relation, r) }))
                  : [];
              } else {
                mapped[subField.name] = raw ?? fieldDefault(subField) ?? '';
              }
            });
            return mapped;
          })
        : [];
      return;
    }

    values[field.name] = record[field.name] ?? fieldDefault(field) ?? null;
  });
  return values;
}

/** True when a field is shown for the current values (see `visibleIf` in config/entities). */
export function isFieldVisible(field, values) {
  if (field.hidden) return false;
  return typeof field.visibleIf === 'function' ? !!field.visibleIf(values) : true;
}

/** Converts the form's internal state back into an API create/update payload. */
export function buildPayload(entity, values) {
  const payload = {};
  // On edit, an emptied optional field must be sent as null or the server keeps the old value.
  const sendNull = !!(entity.sendNullWhenCleared && values.__isEdit);
  entity.fields.forEach(field => {
    const value = values[field.name];

    if (field.type === 'relation') {
      if (value?.id) payload[field.name] = value.id;
      else if (sendNull && !field.required) payload[field.name] = null;
      return;
    }
    if (field.type === 'multiselect-relation') {
      payload[field.name] = (value ?? []).map(v => v.id);
      return;
    }
    if (field.type === 'array') {
      payload[field.name] = (value ?? []).map(item => {
        const mapped = {};
        field.itemFields.forEach(subField => {
          const raw = item[subField.name];
          if (subField.type === 'relation') {
            // '' = never picked (omit); null = cleared on edit (send null so the server clears it).
            mapped[subField.name] =
              raw && typeof raw === 'object' ? raw.id : raw === '' ? undefined : raw;
          } else if (subField.type === 'multiselect-relation') {
            mapped[subField.name] = (Array.isArray(raw) ? raw : []).map(v => v.id);
          } else if (subField.type === 'number') {
            mapped[subField.name] = raw === '' || raw === null ? undefined : Number(raw);
          } else {
            mapped[subField.name] = raw === '' ? undefined : raw;
          }
        });
        return mapped;
      });
      return;
    }
    if (field.type === 'password') {
      if (value) payload[field.name] = value; // omit if blank (edit mode, unchanged)
      return;
    }
    if (value === null || value === undefined || value === '') {
      if (field.type === 'number' && typeof field.default === 'number') {
        payload[field.name] = field.default; // e.g. a cleared price means 0
        return;
      }
      if (sendNull && !field.required && ['text', 'textarea', 'number', 'select'].includes(field.type)) {
        payload[field.name] = null;
      }
      // Address parts cleared because their parent changed (country → state → city)
      // must be cleared on the server too, or the old state/city would remain.
      if (field.type === 'geo' && values.__isEdit) {
        payload[field.name] = null;
      }
      return; // omit empty optional fields entirely
    }
    payload[field.name] = value;
  });
  return payload;
}

export function validateRequired(entity, values) {
  const isEmpty = (field, v) =>
    field.type === 'relation'
      ? !v?.id
      : v === null ||
        v === undefined ||
        (typeof v === 'string' ? v.trim() === '' : v === '') ||
        (Array.isArray(v) && v.length === 0);
  // Required fields inside array rows, e.g. "Tax Details 1: Tax Name".
  const rowMissing = [];
  entity.fields.forEach(field => {
    if (field.type !== 'array' || !isFieldVisible(field, values)) return;
    (values[field.name] ?? []).forEach((item, i) => {
      field.itemFields.forEach(sub => {
        if (sub.required && isEmpty(sub, item[sub.name])) {
          rowMissing.push(`${field.itemLabel ?? field.label} ${i + 1}: ${sub.label}`);
        }
      });
    });
  });
  const missing = entity.fields.filter(field => {
    if (field.createOnly && values.__isEdit) return false;
    if (!isFieldVisible(field, values)) return false;
    if (!field.required) return false;
    return isEmpty(field, values[field.name]);
  });
  return [...missing.map(f => f.label), ...rowMissing];
}
