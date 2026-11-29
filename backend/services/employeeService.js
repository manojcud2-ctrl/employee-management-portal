const { validateEmployee } = require("../validators/employeeValidator");

class EmployeeService {
  constructor(repository) {
    this.repository = repository;
  }

  normalize(employee) {
    const output = {};
    ["employeeId", "firstName", "lastName", "email", "phone", "department", "designation", "dateOfJoining", "status"]
      .forEach((field) => {
        if (employee[field] !== undefined) {
          let value = String(employee[field]).trim();
          if (/^[=+\-@]/.test(value)) value = `'${value}`;
          output[field] = value;
        }
      });
    return output;
  }

  async getAll() {
    return this.repository.findAll();
  }

  async getById(id) {
    const employees = await this.repository.findAll();
    return employees.find((employee) => employee.employeeId.toLowerCase() === id.toLowerCase()) || null;
  }

  async search(query) {
    const employees = await this.repository.findAll();
    if (!query) return employees;
    const needle = query.toLowerCase();
    return employees.filter((employee) =>
      [employee.employeeId, employee.firstName, employee.lastName, employee.email]
        .some((value) => String(value).toLowerCase().includes(needle))
    );
  }

  async create(input) {
    const employee = this.normalize(input);
    const errors = validateEmployee(employee);
    if (errors.length) throw this.validationError(errors);

    const employees = await this.repository.findAll();
    if (employees.some((item) => item.employeeId.toLowerCase() === employee.employeeId.toLowerCase())) {
      throw this.validationError(["Employee ID already exists"]);
    }
    if (employees.some((item) => item.email.toLowerCase() === employee.email.toLowerCase())) {
      throw this.validationError(["Email already exists"]);
    }
    await this.repository.writeAll([...employees, employee]);
    return employee;
  }

  async update(id, input) {
    const employee = this.normalize(input);
    const errors = validateEmployee(employee);
    if (errors.length) throw this.validationError(errors);
    if (employee.employeeId.toLowerCase() !== id.toLowerCase()) {
      throw this.validationError(["employeeId cannot be changed"]);
    }

    const employees = await this.repository.findAll();
    const index = employees.findIndex((item) => item.employeeId.toLowerCase() === id.toLowerCase());
    if (index === -1) {
      const error = new Error("Employee not found");
      error.status = 404;
      throw error;
    }
    if (employees.some((item, itemIndex) =>
      itemIndex !== index && item.email.toLowerCase() === employee.email.toLowerCase()
    )) throw this.validationError(["Email already exists"]);
    employees[index] = employee;
    await this.repository.writeAll(employees);
    return employee;
  }

  async delete(id) {
    const employees = await this.repository.findAll();
    const index = employees.findIndex((employee) => employee.employeeId.toLowerCase() === id.toLowerCase());
    if (index === -1) {
      const error = new Error("Employee not found");
      error.status = 404;
      throw error;
    }
    employees.splice(index, 1);
    await this.repository.writeAll(employees);
  }

  async stats() {
    const employees = await this.repository.findAll();
    const departments = {};
    employees.forEach((employee) => {
      departments[employee.department] = (departments[employee.department] || 0) + 1;
    });
    return {
      totalEmployees: employees.length,
      activeEmployees: employees.filter((employee) => employee.status === "Active").length,
      inactiveEmployees: employees.filter((employee) => employee.status === "Inactive").length,
      departmentCounts: departments
    };
  }

  validationError(errors) {
    const error = new Error(errors.join("; "));
    error.status = 400;
    error.details = errors;
    return error;
  }
}

module.exports = EmployeeService;
