import { Router } from 'express';
import { loginHandler, logoutHandler, refreshHandler, registerHandler } from '../controllers/authController.js';
import { authRateLimiter } from '../middleware/rateLimiter.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = Router();

router.post('/register', authRateLimiter, asyncHandler(registerHandler));
router.post('/login', authRateLimiter, asyncHandler(loginHandler));
router.post('/refresh', authRateLimiter, asyncHandler(refreshHandler));
router.post('/logout', authRateLimiter, asyncHandler(logoutHandler));

export default router;
