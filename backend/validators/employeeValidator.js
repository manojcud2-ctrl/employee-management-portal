const validateEmployee = (employee, { partial = false } = {}) => {
  const errors = [];
  const required = ["firstName", "lastName", "email", "phone", "department", "designation", "dateOfJoining", "status"];
  if (!partial) required.forEach((field) => {
    if (employee[field] === undefined || String(employee[field]).trim() === "") {
      errors.push(`${field} is required`);
    }
  });

  if (!partial && (!employee.employeeId || String(employee.employeeId).trim() === "")) {
    errors.push("employeeId is required");
  }
  if (employee.employeeId !== undefined && !/^EMP\d{3,}$/i.test(String(employee.employeeId).trim())) {
    errors.push("employeeId must use the EMP001 format");
  }
  if (employee.email !== undefined) {
    const email = String(employee.email).trim();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push("email must be valid");
  }
  if (employee.phone !== undefined) {
    if (!/^\d{10}$/.test(String(employee.phone).trim())) errors.push("phone must contain exactly 10 digits");
  }
  if (employee.status !== undefined) {
    if (!["Active", "Inactive"].includes(employee.status)) errors.push("status must be Active or Inactive");
  }
  if (employee.dateOfJoining !== undefined) {
    const date = String(employee.dateOfJoining).trim();
    if (date) {
      const parsed = new Date(`${date}T00:00:00Z`);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(parsed.getTime()) ||
          parsed.toISOString().slice(0, 10) !== date) {
        errors.push("dateOfJoining must be a valid date");
      }
    }
  }
  return errors;
};

module.exports = { validateEmployee };
