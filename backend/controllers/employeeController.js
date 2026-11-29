const { createEmployeeRepository } = require("../repositories/employeeRepository");
const EmployeeService = require("../services/employeeService");

const service = new EmployeeService(createEmployeeRepository());

const asyncHandler = (handler) => (req, res, next) =>
  Promise.resolve(handler(req, res, next)).catch(next);

module.exports = {
  getAll: asyncHandler(async (req, res) => {
    res.json({ success: true, data: await service.getAll() });
  }),
  getById: asyncHandler(async (req, res) => {
    const employee = await service.getById(req.params.id);
    if (!employee) return res.status(404).json({ success: false, message: "Employee not found" });
    res.json({ success: true, data: employee });
  }),
  search: asyncHandler(async (req, res) => {
    res.json({ success: true, data: await service.search(req.query.q || "") });
  }),
  create: asyncHandler(async (req, res) => {
    const employee = await service.create(req.body);
    res.status(201).json({ success: true, message: "Employee created successfully", data: employee });
  }),
  update: asyncHandler(async (req, res) => {
    const employee = await service.update(req.params.id, req.body);
    res.json({ success: true, message: "Employee updated successfully", data: employee });
  }),
  remove: asyncHandler(async (req, res) => {
    await service.delete(req.params.id);
    res.json({ success: true, message: "Employee deleted successfully" });
  })
};
