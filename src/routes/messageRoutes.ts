import { Router } from 'express';
import { authenticate } from '../middleware/auth';
import { getContacts, getMessages } from '../controllers/messageController';

const router = Router();

router.get('/contacts', authenticate, getContacts);
router.get('/:otherUserId', authenticate, getMessages);

export default router;
