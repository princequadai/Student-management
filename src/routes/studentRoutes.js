const express = require('express');
const { authenticate, authorizeRoles } = require('../middleware/auth');
const {
  createStudent,
  getStudents,
  getStudentById,
  updateStudent,
  deleteStudent,
} = require('../controllers/studentController');

const router = express.Router();

// All student routes require authentication
router.use(authenticate);

// Both admin and student can view records
router.get('/', authorizeRoles('admin', 'student'), getStudents);
router.get('/:id', authorizeRoles('admin', 'student'), getStudentById);

// Only admin can create, update, or delete student records
router.post('/', authorizeRoles('admin'), createStudent);
router.put('/:id', authorizeRoles('admin'), updateStudent);
router.delete('/:id', authorizeRoles('admin'), deleteStudent);

module.exports = router;
