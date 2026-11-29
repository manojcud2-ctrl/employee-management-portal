const employeeStore = {
  employees: [],

  async load() {
    const result = await api.getEmployees();
    this.employees = result.data;
    return this.employees;
  },

  escape(value) {
    let text = String(value ?? "");
    if (/^[=+\-@]/.test(text)) text = `'${text}`;
    return text.replace(/[&<>"']/g, (char) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" }[char])
    );
  },

  validate(employee) {
    const errors = [];
    if (!employee.employeeId || !/^EMP\d{3,}$/i.test(employee.employeeId)) errors.push("Employee ID must use the EMP001 format");
    if (!employee.firstName) errors.push("First name is required");
    if (!employee.lastName) errors.push("Last name is required");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(employee.email)) errors.push("Enter a valid email address");
    if (!/^\d{10}$/.test(employee.phone)) errors.push("Phone must contain exactly 10 digits");
    if (!employee.department) errors.push("Department is required");
    if (!employee.designation) errors.push("Designation is required");
    if (!employee.dateOfJoining) errors.push("Date of joining is required");
    if (!["Active", "Inactive"].includes(employee.status)) errors.push("Choose a valid status");
    if (employee.email && this.employees.some((item) =>
      item.email.toLowerCase() === employee.email.toLowerCase() &&
      item.employeeId.toLowerCase() !== (employee.originalId || "").toLowerCase()
    )) errors.push("Email already exists");
    if (employee.employeeId && !employee.originalId && this.employees.some((item) =>
      item.employeeId.toLowerCase() === employee.employeeId.toLowerCase()
    )) errors.push("Employee ID already exists");
    return errors;
  },

  initials(employee) {
    return `${employee.firstName?.[0] || ""}${employee.lastName?.[0] || ""}`.toUpperCase();
  }
};
