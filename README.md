# node-careaxiom-bamboo

## Authentication

API routes require an `Authorization: Bearer <token>` header. Requests are rejected with `401` when the matching variable is unset.

- `API_READ_TOKEN`: `GET /birthdays/employees`, `GET /anniversaries/employees`, `GET /who-is-out/employees`
- `API_REFRESH_TOKEN`: `POST /birthdays`, `POST /anniversaries`, `POST /who-is-out`, `POST /employees`
