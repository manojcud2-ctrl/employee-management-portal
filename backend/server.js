const path = require("path");
const express = require("express");
const employeeRoutes = require("./routes/employeeRoutes");
const dashboardRoutes = require("./routes/dashboardRoutes");
const errorHandler = require("./middleware/errorHandler");

const app = express();
const port = process.env.PORT || 3000;

app.use(express.json({ limit: "1mb" }));
app.use(express.static(path.join(__dirname, "..", "frontend")));

app.get("/api/health", (req, res) => {
  res.json({
    status: "ok",
    storage: process.env.STORAGE_TYPE || "local",
    timestamp: new Date().toISOString()
  });
});

app.use("/api/employees", employeeRoutes);
app.use("/api/dashboard", dashboardRoutes);

app.use((req, res) => {
  res.status(404).json({ success: false, message: "Route not found" });
});

app.use(errorHandler);

if (require.main === module) {
  app.listen(port, () => {
    console.log(`Employee Management Portal listening on port ${port}`);
  });
}

module.exports = app;
