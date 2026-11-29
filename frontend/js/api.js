const api = {
  async request(path, options = {}) {
    const response = await fetch(path, {
      ...options,
      headers: { "Content-Type": "application/json", ...(options.headers || {}) }
    });
    const body = await response.json().catch(() => ({ success: false, message: "Invalid server response" }));
    if (!response.ok) {
      const error = new Error(body.message || "Request failed");
      error.details = body.details;
      throw error;
    }
    return body;
  },
  getEmployees: () => api.request("/api/employees"),
  getEmployee: (id) => api.request(`/api/employees/${encodeURIComponent(id)}`),
  createEmployee: (employee) => api.request("/api/employees", {
    method: "POST", body: JSON.stringify(employee)
  }),
  updateEmployee: (id, employee) => api.request(`/api/employees/${encodeURIComponent(id)}`, {
    method: "PUT", body: JSON.stringify(employee)
  }),
  deleteEmployee: (id) => api.request(`/api/employees/${encodeURIComponent(id)}`, { method: "DELETE" }),
  getStats: () => api.request("/api/dashboard/stats")
};
