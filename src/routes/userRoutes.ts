import { Router } from 'express';
import { profileHandler, listUsersHandler } from '../controllers/userController.js';
import { authenticateAccessToken, requireRole } from '../middleware/authMiddleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = Router();

router.get('/profile', authenticateAccessToken, asyncHandler(profileHandler));
router.get('/admin/users', authenticateAccessToken, requireRole('ADMIN'), asyncHandler(listUsersHandler));

export default router;
