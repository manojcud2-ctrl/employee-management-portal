# Business Rules

- Employee IDs must follow `EMP` followed by at least three digits.
- Employee IDs and email addresses must be unique.
- First name, last name, email, phone, department, designation, date of joining, and status are required.
- Email must have a valid email address format.
- Phone numbers must contain exactly 10 digits.
- Date of joining must be a valid `YYYY-MM-DD` date.
- Status must be either `Active` or `Inactive`.
- Employee IDs cannot be changed during an update.
- Updating or deleting an unknown employee returns HTTP 404.
- Duplicate employee creation returns HTTP 400.
- CSV text beginning with `=`, `+`, `-`, or `@` is neutralized to reduce spreadsheet formula-injection risk.
