# Application Overview

The Employee Management Portal is a server-rendered static frontend backed by Express REST APIs. Employee data is stored as CSV and accessed through a repository interface.

## Architecture

```
Frontend -> Express routes -> Controllers -> Services -> Repository -> CSV storage
```

- **Frontend:** HTML, CSS, and vanilla JavaScript
- **Backend:** Node.js and Express
- **Persistence:** local CSV file or GitHub Contents API
- **Routing:** single-page navigation for dashboard and employee directory

The local repository reads and atomically replaces `data/employees.csv`. The GitHub repository reads the configured CSV through the GitHub API and writes updates using the current file SHA.
