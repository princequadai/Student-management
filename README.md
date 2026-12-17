# Student Management System API

A RESTful backend API for managing student records with JWT authentication, `bcrypt` password hashing, role-based access control (`admin` and `student`), search/filtering, sorting, and pagination.

## Tech Stack

- **Runtime**: Node.js (v22+)
- **Framework**: Express.js
- **Database**: SQLite (via Node's built-in `node:sqlite`)
- **Authentication & Security**: `bcrypt`, `jsonwebtoken`, `cors`, `dotenv`

## Project Structure

```text
├── .env.example
├── package.json
├── README.md
├── src/
│   ├── app.js
│   ├── server.js
│   ├── config/
│   │   └── db.js
│   ├── controllers/
│   │   ├── authController.js
│   │   └── studentController.js
│   ├── middleware/
│   │   ├── auth.js
│   │   └── errorHandler.js
│   └── routes/
│       ├── authRoutes.js
│       └── studentRoutes.js
└── tests/
    └── api.test.js
```

## Setup & Running

1. Install dependencies:
   ```bash
   npm install
   ```
2. Configure environment variables (a `.env` file is already included for local development, or copy `.env.example`):
   ```env
   PORT=3000
   JWT_SECRET=change-this-to-a-strong-random-secret
   JWT_EXPIRES_IN=1d
   DB_PATH=./data/student_management.db
   ```
3. Start the server:
   ```bash
   npm start
   ```
4. Run the automated test suite:
   ```bash
   npm test
   ```

## API Endpoints

### Authentication

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/auth/register` | Public | Register a new user (`name`, `email`, `password`, `role`: `admin` or `student`, defaults to `student`) |
| `POST` | `/api/auth/login` | Public | Authenticate with `email` and `password` and receive a JWT |

### Student Management

All `/api/students` endpoints require an `Authorization: Bearer <token>` header.

| Method | Endpoint | Allowed Roles | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/students` | `admin` | Add a student (`name`, `email`, `age`, `marks`, `city`, `department`) |
| `GET` | `/api/students` | `admin`, `student` | Get all students (supports filtering, sorting, and pagination) |
| `GET` | `/api/students/:id` | `admin`, `student` | Get a student by ID |
| `PUT` | `/api/students/:id` | `admin` | Update a student record |
| `DELETE` | `/api/students/:id` | `admin` | Delete a student record |

### Search, Filtering, Sorting, and Pagination (`GET /api/students`)

Query parameters can be combined freely:

- `city` — Filter by city (case-insensitive), e.g. `?city=Delhi`
- `department` — Filter by department (case-insensitive), e.g. `?department=Computer Science`
- `minMarks` (or `marks_gt`) — Retrieve students with `marks` strictly greater than the given value, e.g. `?minMarks=80`
- `minAge` & `maxAge` — Filter students within an inclusive age range, e.g. `?minAge=18&maxAge=22`
- `sortBy=marks&order=asc|desc` (or `sort=marks|-marks`) — Sort students by `marks` ascending or descending
- `page` & `limit` — Paginate results (defaults: `page=1`, `limit=10`, max `limit=100`), e.g. `?page=2&limit=5`

#### Example Request

```bash
GET /api/students?city=Delhi&minMarks=75&minAge=18&maxAge=25&sortBy=marks&order=desc&page=1&limit=5
Authorization: Bearer <your-jwt-token>
```
