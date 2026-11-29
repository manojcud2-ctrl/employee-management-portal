const state = { editingId: null, allEmployees: [] };

const elements = {
  sidebar: document.getElementById("sidebar"),
  menuButton: document.getElementById("menuButton"),
  pageTitle: document.getElementById("pageTitle"),
  eyebrow: document.getElementById("eyebrow"),
  headerAddButton: document.getElementById("headerAddButton"),
  employeeModal: document.getElementById("employeeModal"),
  detailsModal: document.getElementById("detailsModal"),
  employeeForm: document.getElementById("employeeForm"),
  formError: document.getElementById("formError"),
  employeeModalTitle: document.getElementById("employeeModalTitle"),
  employeeModalEyebrow: document.getElementById("employeeModalEyebrow"),
  saveEmployeeButton: document.getElementById("saveEmployeeButton"),
  tableBody: document.getElementById("employeeTableBody"),
  emptyState: document.getElementById("emptyState"),
  searchInput: document.getElementById("searchInput"),
  departmentFilter: document.getElementById("departmentFilter"),
  designationFilter: document.getElementById("designationFilter"),
  statusFilter: document.getElementById("statusFilter"),
  toastContainer: document.getElementById("toastContainer")
};

function showToast(message, isError = false) {
  const toast = document.createElement("div");
  toast.className = `toast${isError ? " error" : ""}`;
  toast.textContent = message;
  elements.toastContainer.appendChild(toast);
  setTimeout(() => toast.remove(), 4000);
}

function switchView(view) {
  document.querySelectorAll(".nav-item").forEach((item) =>
    item.classList.toggle("active", item.dataset.view === view)
  );
  document.querySelectorAll(".view").forEach((section) => section.classList.remove("active"));
  document.getElementById(`${view}View`).classList.add("active");
  elements.pageTitle.textContent = view === "dashboard" ? "Dashboard" : "Employees";
  elements.eyebrow.textContent = view === "dashboard" ? "Overview" : "People directory";
  elements.sidebar.classList.remove("open");
  if (view === "dashboard") loadDashboard();
  if (view === "employees") loadEmployees();
}

async function loadDashboard() {
  const loading = document.getElementById("dashboardLoading");
  const statsGrid = document.getElementById("statsGrid");
  loading.hidden = false;
  try {
    const { data } = await api.getStats();
    loading.hidden = true;
    statsGrid.innerHTML = `
      <div class="stat-card"><div class="stat-icon">♙</div><div><div class="stat-label">Total Employees</div><div class="stat-value">${data.totalEmployees}</div></div></div>
      <div class="stat-card active-card"><div class="stat-icon">✓</div><div><div class="stat-label">Active Employees</div><div class="stat-value">${data.activeEmployees}</div></div></div>
      <div class="stat-card inactive-card"><div class="stat-icon">—</div><div><div class="stat-label">Inactive Employees</div><div class="stat-value">${data.inactiveEmployees}</div></div></div>`;
    const entries = Object.entries(data.departmentCounts).sort((a, b) => b[1] - a[1]);
    const max = Math.max(...entries.map(([, count]) => count), 1);
    document.getElementById("departmentChart").innerHTML = entries.map(([department, count]) => `
      <div class="department-item">
        <div class="department-item-header"><span>${employeeStore.escape(department)}</span><strong>${count}</strong></div>
        <div class="bar-track"><div class="bar-fill" style="width:${(count / max) * 100}%"></div></div>
      </div>`).join("");
  } catch (error) {
    loading.textContent = "Unable to load dashboard.";
    showToast(error.message, true);
  }
}

function populateFilters(employees) {
  const departments = [...new Set(employees.map((item) => item.department))].sort();
  const designations = [...new Set(employees.map((item) => item.designation))].sort();
  const departmentValue = elements.departmentFilter.value;
  const designationValue = elements.designationFilter.value;
  elements.departmentFilter.innerHTML = '<option value="">All departments</option>' +
    departments.map((value) => `<option value="${employeeStore.escape(value)}">${employeeStore.escape(value)}</option>`).join("");
  elements.designationFilter.innerHTML = '<option value="">All designations</option>' +
    designations.map((value) => `<option value="${employeeStore.escape(value)}">${employeeStore.escape(value)}</option>`).join("");
  elements.departmentFilter.value = departmentValue;
  elements.designationFilter.value = designationValue;
}

function renderEmployees(employees) {
  elements.emptyState.hidden = employees.length !== 0;
  elements.tableBody.hidden = employees.length === 0;
  elements.tableBody.innerHTML = employees.map((employee) => `
    <tr>
      <td><div class="employee-name"><div class="avatar">${employeeStore.initials(employee)}</div><div><strong>${employeeStore.escape(employee.firstName)} ${employeeStore.escape(employee.lastName)}</strong><span>${employeeStore.escape(employee.employeeId)}</span></div></div></td>
      <td><div class="contact-cell"><strong>${employeeStore.escape(employee.email)}</strong><span>${employeeStore.escape(employee.phone)}</span></div></td>
      <td>${employeeStore.escape(employee.department)}</td>
      <td>${employeeStore.escape(employee.designation)}</td>
      <td><span class="status ${employee.status.toLowerCase()}">${employeeStore.escape(employee.status)}</span></td>
      <td><div class="actions">
        <button class="action-button" title="View" data-view-id="${employeeStore.escape(employee.employeeId)}">◉</button>
        <button class="action-button" title="Edit" data-edit-id="${employeeStore.escape(employee.employeeId)}">✎</button>
        <button class="action-button delete" title="Delete" data-delete-id="${employeeStore.escape(employee.employeeId)}">⌫</button>
      </div></td>
    </tr>`).join("");
}

async function loadEmployees() {
  elements.tableBody.innerHTML = '<tr><td colspan="6" style="text-align:center;color:#667085">Loading employees…</td></tr>';
  try {
    await employeeStore.load();
    state.allEmployees = employeeStore.employees;
    populateFilters(state.allEmployees);
    applyFilters();
  } catch (error) {
    elements.tableBody.innerHTML = "";
    elements.emptyState.hidden = false;
    showToast(error.message, true);
  }
}

function applyFilters() {
  const query = elements.searchInput.value.trim().toLowerCase();
  const department = elements.departmentFilter.value;
  const designation = elements.designationFilter.value;
  const status = elements.statusFilter.value;
  const filtered = state.allEmployees.filter((employee) =>
    (!query || [employee.employeeId, employee.firstName, employee.lastName, employee.email]
      .some((value) => String(value).toLowerCase().includes(query))) &&
    (!department || employee.department === department) &&
    (!designation || employee.designation === designation) &&
    (!status || employee.status === status)
  );
  renderEmployees(filtered);
}

function openEmployeeModal(employee = null) {
  state.editingId = employee ? employee.employeeId : null;
  elements.employeeForm.reset();
  elements.formError.hidden = true;
  elements.employeeModalTitle.textContent = employee ? "Edit Employee" : "Add Employee";
  elements.employeeModalEyebrow.textContent = employee ? "Update record" : "New employee";
  elements.saveEmployeeButton.textContent = employee ? "Update Employee" : "Save Employee";
  elements.employeeForm.elements.employeeId.disabled = Boolean(employee);
  if (employee) {
    Object.entries(employee).forEach(([key, value]) => {
      if (elements.employeeForm.elements[key]) elements.employeeForm.elements[key].value = value;
    });
  }
  elements.employeeModal.hidden = false;
  elements.employeeForm.elements.employeeId.focus();
}

function closeEmployeeModal() {
  elements.employeeModal.hidden = true;
  state.editingId = null;
  elements.employeeForm.elements.employeeId.disabled = false;
}

async function showDetails(id) {
  try {
    const { data } = await api.getEmployee(id);
    document.getElementById("detailsTitle").textContent = `${data.firstName} ${data.lastName}`;
    document.getElementById("detailsContent").innerHTML = `
      <div class="details-grid">
        ${[
          ["Employee ID", data.employeeId], ["Email", data.email], ["Phone", data.phone],
          ["Department", data.department], ["Designation", data.designation],
          ["Date of Joining", data.dateOfJoining], ["Status", data.status]
        ].map(([label, value]) => `<div class="detail-item"><span>${label}</span><strong>${employeeStore.escape(value)}</strong></div>`).join("")}
      </div>`;
    elements.detailsModal.hidden = false;
  } catch (error) {
    showToast(error.message, true);
  }
}

elements.headerAddButton.addEventListener("click", () => openEmployeeModal());
elements.menuButton.addEventListener("click", () => elements.sidebar.classList.toggle("open"));
document.querySelectorAll(".nav-item").forEach((item) =>
  item.addEventListener("click", () => switchView(item.dataset.view))
);
document.querySelectorAll("[data-close-modal]").forEach((button) =>
  button.addEventListener("click", closeEmployeeModal)
);
document.querySelector("[data-close-details]").addEventListener("click", () =>
  elements.detailsModal.hidden = true
);
[elements.searchInput, elements.departmentFilter, elements.designationFilter, elements.statusFilter]
  .forEach((control) => control.addEventListener(control.tagName === "INPUT" ? "input" : "change", applyFilters));

elements.tableBody.addEventListener("click", async (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  if (button.dataset.viewId) showDetails(button.dataset.viewId);
  if (button.dataset.editId) {
    const employee = state.allEmployees.find((item) => item.employeeId === button.dataset.editId);
    openEmployeeModal(employee);
  }
  if (button.dataset.deleteId) {
    const employee = state.allEmployees.find((item) => item.employeeId === button.dataset.deleteId);
    if (window.confirm(`Delete ${employee.firstName} ${employee.lastName}?`)) {
      try {
        await api.deleteEmployee(employee.employeeId);
        showToast("Employee deleted successfully");
        await loadEmployees();
        loadDashboard();
      } catch (error) {
        showToast(error.message, true);
      }
    }
  }
});

elements.employeeForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const formData = Object.fromEntries(new FormData(elements.employeeForm));
  formData.originalId = state.editingId;
  const errors = employeeStore.validate(formData);
  if (errors.length) {
    elements.formError.textContent = errors.join(". ");
    elements.formError.hidden = false;
    return;
  }
  delete formData.originalId;
  if (state.editingId) formData.employeeId = state.editingId;
  elements.saveEmployeeButton.disabled = true;
  try {
    if (state.editingId) {
      await api.updateEmployee(state.editingId, formData);
      showToast("Employee updated successfully");
    } else {
      await api.createEmployee(formData);
      showToast("Employee created successfully");
    }
    closeEmployeeModal();
    await loadEmployees();
    loadDashboard();
  } catch (error) {
    elements.formError.textContent = error.details ? error.details.join(". ") : error.message;
    elements.formError.hidden = false;
  } finally {
    elements.saveEmployeeButton.disabled = false;
  }
});

elements.employeeModal.addEventListener("click", (event) => {
  if (event.target === elements.employeeModal) closeEmployeeModal();
});
elements.detailsModal.addEventListener("click", (event) => {
  if (event.target === elements.detailsModal) elements.detailsModal.hidden = true;
});

switchView("dashboard");
