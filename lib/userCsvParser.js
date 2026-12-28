const normalizeHeader = (header) => header.trim().replace(/^\uFEFF/, '').toLowerCase();

function parseCsvRecords(text) {
  const records = [];
  let record = [];
  let value = '';
  let inQuotes = false;
  const input = text.replace(/^\uFEFF/, '');

  for (let index = 0; index < input.length; index += 1) {
    const character = input[index];
    if (character === '"') {
      if (inQuotes && input[index + 1] === '"') {
        value += '"';
        index += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (character === ',' && !inQuotes) {
      record.push(value.trim());
      value = '';
    } else if ((character === '\n' || character === '\r') && !inQuotes) {
      if (character === '\r' && input[index + 1] === '\n') index += 1;
      record.push(value.trim());
      if (record.some((cell) => cell !== '')) records.push(record);
      record = [];
      value = '';
    } else {
      value += character;
    }
  }

  if (inQuotes) throw new Error('The CSV contains an unfinished quoted value. Check the file and try again.');
  record.push(value.trim());
  if (record.some((cell) => cell !== '')) records.push(record);
  return records;
}

export function parseUserImportCsv(text) {
  const records = parseCsvRecords(text);
  if (records.length < 2) throw new Error('CSV file must contain a header row and at least one user row.');

  const headers = records[0].map(normalizeHeader);
  const aliases = {
    name: ['name', 'full name'],
    email: ['email', 'work email'],
    department: ['department'],
    role: ['role'],
    status: ['status'],
  };
  const columns = Object.fromEntries(Object.entries(aliases).map(([field, names]) => [
    field,
    headers.findIndex((header) => names.includes(header)),
  ]));

  const missingColumns = Object.entries(columns)
    .filter(([, index]) => index < 0)
    .map(([field]) => field.charAt(0).toUpperCase() + field.slice(1));
  if (missingColumns.length) {
    throw new Error(`CSV is missing required column(s): ${missingColumns.join(', ')}. Download the template and check the header row.`);
  }

  return records.slice(1).map((row) => {
    const read = (field) => columns[field] < 0 ? '' : (row[columns[field]] || '').trim();
    const normalizedRole = read('role').toLowerCase();
    return {
      name: read('name') || 'New User',
      email: read('email'),
      department: read('department') || 'General',
      role: ['admin', 'manager', 'user'].includes(normalizedRole) ? normalizedRole : 'user',
      status: read('status').toLowerCase() || 'active',
    };
  });
}
