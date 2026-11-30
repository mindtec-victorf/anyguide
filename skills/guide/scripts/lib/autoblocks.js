'use strict';

const INPUT_ROLES = ['textbox', 'combobox', 'listbox', 'checkbox', 'radio', 'switch', 'file'];
const FORMATS = ['email', 'tel', 'number', 'date', 'datetime-local', 'time', 'url', 'password', 'month'];

/** Builds the fields table of a screen from its map: every visible input with required flag, format and options. */
function fieldsFromMap(map) {
  return map.elements.filter((e) => e.visible && !e.ignored && e.name && INPUT_ROLES.includes(e.role)).map((e) => {
    const row = { field: e.name, required: !!e.required };
    const format = e.mask || (FORMATS.includes(e.type) ? e.type : null);
    if (format) row.format = format;
    if (e.options) row.options = e.options;
    return row;
  });
}

module.exports = { fieldsFromMap };
