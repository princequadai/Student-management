const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcrypt');
const { initDb, getDb, closeDb } = require('../src/config/db');
const createApp = require('../src/app');

let server;
let baseUrl;
let adminToken;
let studentToken;
const createdStudentIds = [];

async function apiRequest(path, options = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  const body = await response.json();
  return { status: response.status, body };
}

describe('Student Management System API', () => {
  before(async () => {
    process.env.JWT_SECRET = 'test-secret-key';
    initDb(':memory:');
    const app = createApp();
    await new Promise((resolve) => {
      server = app.listen(0, () => {
        const { port } = server.address();
        baseUrl = `http://127.0.0.1:${port}`;
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
    closeDb();
  });

  describe('Authentication & Password Hashing', () => {
    it('registers an admin user and hashes password with bcrypt', async () => {
      const res = await apiRequest('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          name: 'Admin User',
          email: 'admin@example.com',
          password: 'AdminPassword123',
          role: 'admin',
        }),
      });

      assert.equal(res.status, 201);
      assert.equal(res.body.user.email, 'admin@example.com');
      assert.equal(res.body.user.role, 'admin');
      assert.equal(res.body.user.password, undefined);

      const dbRow = getDb()
        .prepare('SELECT password FROM users WHERE email = ?')
        .get('admin@example.com');
      assert.ok(dbRow.password.startsWith('$2'));
      assert.notEqual(dbRow.password, 'AdminPassword123');
      assert.equal(await bcrypt.compare('AdminPassword123', dbRow.password), true);
    });

    it('registers a student user with default role', async () => {
      const res = await apiRequest('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          name: 'Viewer Student',
          email: 'viewer@example.com',
          password: 'StudentPassword123',
        }),
      });

      assert.equal(res.status, 201);
      assert.equal(res.body.user.role, 'student');
    });

    it('rejects duplicate email registration and invalid inputs', async () => {
      const dup = await apiRequest('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          email: 'admin@example.com',
          password: 'AnotherPassword123',
        }),
      });
      assert.equal(dup.status, 409);

      const badRole = await apiRequest('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          email: 'badrole@example.com',
          password: 'Password123',
          role: 'superadmin',
        }),
      });
      assert.equal(badRole.status, 400);
    });

    it('logs in admin and student users and returns JWTs', async () => {
      const adminLogin = await apiRequest('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          email: 'admin@example.com',
          password: 'AdminPassword123',
        }),
      });
      assert.equal(adminLogin.status, 200);
      assert.ok(adminLogin.body.token);
      assert.equal(adminLogin.body.user.role, 'admin');
      adminToken = adminLogin.body.token;

      const studentLogin = await apiRequest('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          email: 'viewer@example.com',
          password: 'StudentPassword123',
        }),
      });
      assert.equal(studentLogin.status, 200);
      assert.ok(studentLogin.body.token);
      assert.equal(studentLogin.body.user.role, 'student');
      studentToken = studentLogin.body.token;
    });

    it('rejects invalid login credentials', async () => {
      const res = await apiRequest('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          email: 'admin@example.com',
          password: 'WrongPassword',
        }),
      });
      assert.equal(res.status, 401);
    });
  });

  describe('Auth Middleware & Role-Based Authorization', () => {
    it('blocks unauthenticated requests to /api/students', async () => {
      const noToken = await apiRequest('/api/students');
      assert.equal(noToken.status, 401);

      const badToken = await apiRequest('/api/students', {
        headers: { Authorization: 'Bearer invalid.jwt.token' },
      });
      assert.equal(badToken.status, 401);
    });

    it('forbids student role from creating, updating, or deleting records', async () => {
      const createRes = await apiRequest('/api/students', {
        method: 'POST',
        headers: { Authorization: `Bearer ${studentToken}` },
        body: JSON.stringify({
          name: 'Blocked Student',
          email: 'blocked@example.com',
          age: 20,
          marks: 80,
          city: 'Delhi',
          department: 'CS',
        }),
      });
      assert.equal(createRes.status, 403);

      const updateRes = await apiRequest('/api/students/1', {
        method: 'PUT',
        headers: { Authorization: `Bearer ${studentToken}` },
        body: JSON.stringify({ marks: 95 }),
      });
      assert.equal(updateRes.status, 403);

      const deleteRes = await apiRequest('/api/students/1', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${studentToken}` },
      });
      assert.equal(deleteRes.status, 403);
    });
  });

  describe('Student CRUD, Search, Filtering, Sorting, and Pagination', () => {
    const sampleStudents = [
      {
        name: 'Aarav Sharma',
        email: 'aarav@student.edu',
        age: 20,
        marks: 88,
        city: 'Delhi',
        department: 'Computer Science',
      },
      {
        name: 'Priya Verma',
        email: 'priya@student.edu',
        age: 22,
        marks: 95,
        city: 'Mumbai',
        department: 'Computer Science',
      },
      {
        name: 'Rohan Mehta',
        email: 'rohan@student.edu',
        age: 19,
        marks: 72,
        city: 'Delhi',
        department: 'Mechanical',
      },
      {
        name: 'Sneha Iyer',
        email: 'sneha@student.edu',
        age: 24,
        marks: 81,
        city: 'Bengaluru',
        department: 'Electronics',
      },
      {
        name: 'Karan Patel',
        email: 'karan@student.edu',
        age: 21,
        marks: 65,
        city: 'Mumbai',
        department: 'Mechanical',
      },
    ];

    it('allows admin to create multiple student records', async () => {
      for (const s of sampleStudents) {
        const res = await apiRequest('/api/students', {
          method: 'POST',
          headers: { Authorization: `Bearer ${adminToken}` },
          body: JSON.stringify(s),
        });
        assert.equal(res.status, 201);
        assert.equal(res.body.student.email, s.email);
        createdStudentIds.push(res.body.student.id);
      }
      assert.equal(createdStudentIds.length, 5);
    });

    it('validates required student fields and duplicate email on creation', async () => {
      const missingField = await apiRequest('/api/students', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ name: 'Incomplete' }),
      });
      assert.equal(missingField.status, 400);

      const dupStudent = await apiRequest('/api/students', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify(sampleStudents[0]),
      });
      assert.equal(dupStudent.status, 409);
    });

    it('allows student role to view all students and single student by ID', async () => {
      const listRes = await apiRequest('/api/students', {
        headers: { Authorization: `Bearer ${studentToken}` },
      });
      assert.equal(listRes.status, 200);
      assert.equal(listRes.body.students.length, 5);

      const singleRes = await apiRequest(`/api/students/${createdStudentIds[0]}`, {
        headers: { Authorization: `Bearer ${studentToken}` },
      });
      assert.equal(singleRes.status, 200);
      assert.equal(singleRes.body.student.name, 'Aarav Sharma');

      const notFound = await apiRequest('/api/students/9999', {
        headers: { Authorization: `Bearer ${studentToken}` },
      });
      assert.equal(notFound.status, 404);
    });

    it('filters students by city and department', async () => {
      const byCity = await apiRequest('/api/students?city=delhi', {
        headers: { Authorization: `Bearer ${studentToken}` },
      });
      assert.equal(byCity.status, 200);
      assert.equal(byCity.body.students.length, 2);

      const byDept = await apiRequest('/api/students?department=Computer%20Science', {
        headers: { Authorization: `Bearer ${studentToken}` },
      });
      assert.equal(byDept.status, 200);
      assert.equal(byDept.body.students.length, 2);
    });

    it('filters students with marks greater than a specified value', async () => {
      const res = await apiRequest('/api/students?minMarks=81', {
        headers: { Authorization: `Bearer ${studentToken}` },
      });
      assert.equal(res.status, 200);
      const names = res.body.students.map((s) => s.name);
      assert.deepEqual(names, ['Aarav Sharma', 'Priya Verma']);
    });

    it('filters students within a given age range', async () => {
      const res = await apiRequest('/api/students?minAge=20&maxAge=22', {
        headers: { Authorization: `Bearer ${studentToken}` },
      });
      assert.equal(res.status, 200);
      assert.equal(res.body.students.length, 3);

      const badRange = await apiRequest('/api/students?minAge=25&maxAge=18', {
        headers: { Authorization: `Bearer ${studentToken}` },
      });
      assert.equal(badRange.status, 400);
    });

    it('sorts students by marks ascending and descending', async () => {
      const asc = await apiRequest('/api/students?sortBy=marks&order=asc', {
        headers: { Authorization: `Bearer ${studentToken}` },
      });
      assert.equal(asc.status, 200);
      assert.deepEqual(
        asc.body.students.map((s) => s.marks),
        [65, 72, 81, 88, 95]
      );

      const desc = await apiRequest('/api/students?sortBy=marks&order=desc', {
        headers: { Authorization: `Bearer ${studentToken}` },
      });
      assert.equal(desc.status, 200);
      assert.deepEqual(
        desc.body.students.map((s) => s.marks),
        [95, 88, 81, 72, 65]
      );
    });

    it('supports pagination using page and limit query parameters', async () => {
      const page1 = await apiRequest('/api/students?sortBy=marks&order=desc&page=1&limit=2', {
        headers: { Authorization: `Bearer ${studentToken}` },
      });
      assert.equal(page1.status, 200);
      assert.deepEqual(page1.body.pagination, {
        total: 5,
        page: 1,
        limit: 2,
        totalPages: 3,
      });
      assert.deepEqual(
        page1.body.students.map((s) => s.marks),
        [95, 88]
      );

      const page2 = await apiRequest('/api/students?sortBy=marks&order=desc&page=2&limit=2', {
        headers: { Authorization: `Bearer ${studentToken}` },
      });
      assert.equal(page2.status, 200);
      assert.deepEqual(
        page2.body.students.map((s) => s.marks),
        [81, 72]
      );

      const page3 = await apiRequest('/api/students?sortBy=marks&order=desc&page=3&limit=2', {
        headers: { Authorization: `Bearer ${studentToken}` },
      });
      assert.equal(page3.status, 200);
      assert.deepEqual(
        page3.body.students.map((s) => s.marks),
        [65]
      );
    });

    it('allows admin to update and delete a student record', async () => {
      const targetId = createdStudentIds[4];
      const updateRes = await apiRequest(`/api/students/${targetId}`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ marks: 99, city: 'Pune' }),
      });
      assert.equal(updateRes.status, 200);
      assert.equal(updateRes.body.student.marks, 99);
      assert.equal(updateRes.body.student.city, 'Pune');

      const deleteRes = await apiRequest(`/api/students/${targetId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.equal(deleteRes.status, 200);

      const afterDelete = await apiRequest(`/api/students/${targetId}`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.equal(afterDelete.status, 404);
    });
  });
});
