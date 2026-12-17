const { getDb } = require('../config/db');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Parse and validate a positive integer ID route parameter.
 * @param {string} rawId
 * @returns {number|null}
 */
function parsePositiveInt(rawId) {
  const num = Number(rawId);
  if (!Number.isInteger(num) || num <= 0) {
    return null;
  }
  return num;
}

/**
 * Validate student payload fields for creation (requireAll=true) or partial update (requireAll=false).
 * @param {object} body
 * @param {boolean} requireAll
 * @returns {{ errors: string[], data: object }}
 */
function validateStudentPayload(body, requireAll) {
  const errors = [];
  const data = {};

  if (!body || typeof body !== 'object') {
    return { errors: ['Request body must be a JSON object.'], data };
  }

  const stringFields = ['name', 'city', 'department'];
  for (const field of stringFields) {
    if (body[field] !== undefined) {
      if (typeof body[field] !== 'string' || body[field].trim().length === 0) {
        errors.push(`Field '${field}' must be a non-empty string.`);
      } else {
        data[field] = body[field].trim();
      }
    } else if (requireAll) {
      errors.push(`Field '${field}' is required.`);
    }
  }

  if (body.email !== undefined) {
    if (typeof body.email !== 'string' || !EMAIL_REGEX.test(body.email.trim())) {
      errors.push("Field 'email' must be a valid email address.");
    } else {
      data.email = body.email.trim().toLowerCase();
    }
  } else if (requireAll) {
    errors.push("Field 'email' is required.");
  }

  if (body.age !== undefined) {
    const age = Number(body.age);
    if (!Number.isInteger(age) || age <= 0 || age > 150) {
      errors.push("Field 'age' must be a positive integer between 1 and 150.");
    } else {
      data.age = age;
    }
  } else if (requireAll) {
    errors.push("Field 'age' is required.");
  }

  if (body.marks !== undefined) {
    const marks = Number(body.marks);
    if (
      body.marks === '' ||
      body.marks === null ||
      !Number.isFinite(marks) ||
      marks < 0
    ) {
      errors.push("Field 'marks' must be a non-negative number.");
    } else {
      data.marks = marks;
    }
  } else if (requireAll) {
    errors.push("Field 'marks' is required.");
  }

  return { errors, data };
}

/**
 * Parse and validate search, filter, sort, and pagination query parameters.
 * @param {object} query
 */
function parseStudentQuery(query) {
  const conditions = [];
  const params = [];

  if (query.city !== undefined && String(query.city).trim() !== '') {
    conditions.push('LOWER(city) = LOWER(?)');
    params.push(String(query.city).trim());
  }

  if (query.department !== undefined && String(query.department).trim() !== '') {
    conditions.push('LOWER(department) = LOWER(?)');
    params.push(String(query.department).trim());
  }

  const rawMinMarks = query.minMarks ?? query.marks_gt ?? query.marksGt;
  if (rawMinMarks !== undefined && String(rawMinMarks).trim() !== '') {
    const minMarks = Number(rawMinMarks);
    if (!Number.isFinite(minMarks)) {
      return { error: "Query parameter 'minMarks' (or 'marks_gt') must be a valid number." };
    }
    conditions.push('marks > ?');
    params.push(minMarks);
  }

  let minAge;
  if (query.minAge !== undefined && String(query.minAge).trim() !== '') {
    minAge = Number(query.minAge);
    if (!Number.isInteger(minAge) || minAge < 0) {
      return { error: "Query parameter 'minAge' must be a non-negative integer." };
    }
    conditions.push('age >= ?');
    params.push(minAge);
  }

  let maxAge;
  if (query.maxAge !== undefined && String(query.maxAge).trim() !== '') {
    maxAge = Number(query.maxAge);
    if (!Number.isInteger(maxAge) || maxAge < 0) {
      return { error: "Query parameter 'maxAge' must be a non-negative integer." };
    }
    conditions.push('age <= ?');
    params.push(maxAge);
  }

  if (minAge !== undefined && maxAge !== undefined && minAge > maxAge) {
    return { error: "'minAge' cannot be greater than 'maxAge'." };
  }

  // Sorting by marks (supports sortBy=marks&order=asc|desc or sort=marks|-marks|asc|desc)
  let orderByClause = 'ORDER BY id ASC';
  const { sortBy, order, sort } = query;

  if (sort !== undefined && String(sort).trim() !== '') {
    const s = String(sort).trim().toLowerCase();
    if (s === 'marks' || s === 'asc') {
      orderByClause = 'ORDER BY marks ASC, id ASC';
    } else if (s === '-marks' || s === 'desc') {
      orderByClause = 'ORDER BY marks DESC, id ASC';
    } else {
      return { error: "Query parameter 'sort' must be 'marks', '-marks', 'asc', or 'desc'." };
    }
  } else if (sortBy !== undefined || order !== undefined) {
    if (sortBy !== undefined && String(sortBy).trim().toLowerCase() !== 'marks') {
      return { error: "Only sorting by 'marks' is supported for 'sortBy'." };
    }
    const dir = order !== undefined ? String(order).trim().toLowerCase() : 'asc';
    if (dir !== 'asc' && dir !== 'desc') {
      return { error: "Query parameter 'order' must be 'asc' or 'desc'." };
    }
    orderByClause = dir === 'desc' ? 'ORDER BY marks DESC, id ASC' : 'ORDER BY marks ASC, id ASC';
  }

  // Pagination
  let page = 1;
  if (query.page !== undefined && String(query.page).trim() !== '') {
    page = Number(query.page);
    if (!Number.isInteger(page) || page < 1) {
      return { error: "Query parameter 'page' must be a positive integer." };
    }
  }

  let limit = 10;
  if (query.limit !== undefined && String(query.limit).trim() !== '') {
    limit = Number(query.limit);
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
      return { error: "Query parameter 'limit' must be an integer between 1 and 100." };
    }
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  return {
    whereClause,
    params,
    orderByClause,
    page,
    limit,
    offset: (page - 1) * limit,
  };
}

/**
 * Create a new student record (Admin only).
 * POST /api/students
 */
function createStudent(req, res, next) {
  try {
    const { errors, data } = validateStudentPayload(req.body, true);
    if (errors.length > 0) {
      return res.status(400).json({ error: errors.join(' ') });
    }

    const db = getDb();
    const existing = db
      .prepare('SELECT id FROM students WHERE email = ?')
      .get(data.email);

    if (existing) {
      return res.status(409).json({
        error: 'A student with this email already exists.',
      });
    }

    const result = db
      .prepare(
        `INSERT INTO students (name, email, age, marks, city, department, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        data.name,
        data.email,
        data.age,
        data.marks,
        data.city,
        data.department,
        req.user.id
      );

    const student = db
      .prepare('SELECT * FROM students WHERE id = ?')
      .get(result.lastInsertRowid);

    return res.status(201).json({
      message: 'Student created successfully.',
      student,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * Retrieve students with optional filtering, sorting by marks, and pagination.
 * GET /api/students
 */
function getStudents(req, res, next) {
  try {
    const parsed = parseStudentQuery(req.query);
    if (parsed.error) {
      return res.status(400).json({ error: parsed.error });
    }

    const db = getDb();
    const countRow = db
      .prepare(`SELECT COUNT(*) AS total FROM students ${parsed.whereClause}`)
      .get(...parsed.params);

    const total = countRow ? countRow.total : 0;
    const totalPages = total === 0 ? 0 : Math.ceil(total / parsed.limit);

    const students = db
      .prepare(
        `SELECT * FROM students ${parsed.whereClause} ${parsed.orderByClause} LIMIT ? OFFSET ?`
      )
      .all(...parsed.params, parsed.limit, parsed.offset);

    return res.status(200).json({
      students,
      pagination: {
        total,
        page: parsed.page,
        limit: parsed.limit,
        totalPages,
      },
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * Retrieve a single student record by ID.
 * GET /api/students/:id
 */
function getStudentById(req, res, next) {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'Invalid student ID.' });
    }

    const db = getDb();
    const student = db.prepare('SELECT * FROM students WHERE id = ?').get(id);
    if (!student) {
      return res.status(404).json({ error: 'Student not found.' });
    }

    return res.status(200).json({ student });
  } catch (err) {
    return next(err);
  }
}

/**
 * Update a student record by ID (Admin only).
 * PUT /api/students/:id
 */
function updateStudent(req, res, next) {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'Invalid student ID.' });
    }

    const db = getDb();
    const existing = db.prepare('SELECT * FROM students WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ error: 'Student not found.' });
    }

    const { errors, data } = validateStudentPayload(req.body, false);
    if (errors.length > 0) {
      return res.status(400).json({ error: errors.join(' ') });
    }

    const updatedFields = Object.keys(data);
    if (updatedFields.length === 0) {
      return res.status(400).json({
        error: 'Provide at least one field to update (name, email, age, marks, city, department).',
      });
    }

    if (data.email && data.email !== existing.email) {
      const emailOwner = db
        .prepare('SELECT id FROM students WHERE email = ? AND id != ?')
        .get(data.email, id);
      if (emailOwner) {
        return res.status(409).json({
          error: 'Another student with this email already exists.',
        });
      }
    }

    const setClauses = updatedFields.map((field) => `${field} = ?`);
    setClauses.push("updated_at = datetime('now')");
    const values = updatedFields.map((field) => data[field]);

    db.prepare(`UPDATE students SET ${setClauses.join(', ')} WHERE id = ?`).run(
      ...values,
      id
    );

    const updatedStudent = db
      .prepare('SELECT * FROM students WHERE id = ?')
      .get(id);

    return res.status(200).json({
      message: 'Student updated successfully.',
      student: updatedStudent,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * Delete a student record by ID (Admin only).
 * DELETE /api/students/:id
 */
function deleteStudent(req, res, next) {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'Invalid student ID.' });
    }

    const db = getDb();
    const existing = db.prepare('SELECT * FROM students WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ error: 'Student not found.' });
    }

    db.prepare('DELETE FROM students WHERE id = ?').run(id);

    return res.status(200).json({
      message: 'Student deleted successfully.',
      student: existing,
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  createStudent,
  getStudents,
  getStudentById,
  updateStudent,
  deleteStudent,
};
