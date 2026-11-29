const { createEmployeeRepository } = require("../repositories/employeeRepository");
const EmployeeService = require("../services/employeeService");

const service = new EmployeeService(createEmployeeRepository());

const asyncHandler = (handler) => (req, res, next) =>
  Promise.resolve(handler(req, res, next)).catch(next);

module.exports = {
  getStats: asyncHandler(async (req, res) => {
    res.json({ success: true, data: await service.stats() });
  })
};
