# API Documentation

All successful responses include `success: true`. Errors include `success: false` and a meaningful message.

| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/employees` | List employees |
| GET | `/api/employees/:id` | Get one employee |
| POST | `/api/employees` | Create an employee |
| PUT | `/api/employees/:id` | Update an employee |
| DELETE | `/api/employees/:id` | Delete an employee |
| GET | `/api/employees/search?q=john` | Search ID, name, or email |
| GET | `/api/dashboard/stats` | Get dashboard statistics |
| GET | `/api/health` | Get application health |

## Create or update body

```json
{
  "employeeId": "EMP019",
  "firstName": "Morgan",
  "lastName": "Taylor",
  "email": "morgan.taylor@example.com",
  "phone": "9876543228",
  "department": "Engineering",
  "designation": "Platform Engineer",
  "dateOfJoining": "2026-02-10",
  "status": "Active"
}
```

Validation errors return HTTP 400. Missing records return HTTP 404.
