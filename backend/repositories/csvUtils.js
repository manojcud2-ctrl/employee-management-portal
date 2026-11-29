const HEADERS = [
  "employeeId",
  "firstName",
  "lastName",
  "email",
  "phone",
  "department",
  "designation",
  "dateOfJoining",
  "status"
];

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '"') {
      if (quoted && text[i + 1] === '"') {
        field += '"';
        i++;
      } else {
        quoted = !quoted;
      }
    } else if (char === "," && !quoted) {
      row.push(field);
      field = "";
    } else if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      if (row.some((value) => value !== "")) rows.push(row);
      row = [];
      field = "";
    } else {
      field += char;
    }
  }
  row.push(field);
  if (row.some((value) => value !== "")) rows.push(row);
  if (rows.length === 0) return [];

  return rows.slice(1).map((values) =>
    Object.fromEntries(HEADERS.map((header, index) => [header, values[index] ?? ""]))
  );
}

function serializeCsv(employees) {
  const escape = (value) => {
    const text = String(value ?? "");
    if (/[",\r\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
    return text;
  };
  const lines = [HEADERS.join(","), ...employees.map((employee) =>
    HEADERS.map((header) => escape(employee[header])).join(",")
  )];
  return `${lines.join("\n")}\n`;
}

module.exports = { HEADERS, parseCsv, serializeCsv };
