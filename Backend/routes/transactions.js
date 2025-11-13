const express = require('express');
const router = express.Router();
const transactionController = require('../controllers/transactionController');
const authMiddleware = require('../middlewares/authMiddleware');

// Transaction routes - all require authentication
router.use(authMiddleware);

router.get('/', transactionController.getTransactions);
router.get('/stats', transactionController.getTransactionStats);
router.get('/recent', transactionController.getRecentTransactions);

// Service-specific transaction lookup by reference
router.get('/airtime/:reference', (req, res, next) => {
    req.params.id = req.params.reference;
    return transactionController.getTransaction(req, res, next);
});

router.get('/data/:reference', (req, res, next) => {
    req.params.id = req.params.reference;
    return transactionController.getTransaction(req, res, next);
});

router.get('/cable/:reference', (req, res, next) => {
    req.params.id = req.params.reference;
    return transactionController.getTransaction(req, res, next);
});

router.get('/electricity/:reference', (req, res, next) => {
    req.params.id = req.params.reference;
    return transactionController.getTransaction(req, res, next);
});

router.get('/exam-cards/:reference', (req, res, next) => {
    req.params.id = req.params.reference;
    return transactionController.getTransaction(req, res, next);
});

router.get('/recharge-cards/:reference', (req, res, next) => {
    req.params.id = req.params.reference;
    return transactionController.getTransaction(req, res, next);
});

// Get transaction by ID (numeric) or reference (string)
router.get('/:id', transactionController.getTransaction);

router.get('/:id/receipt', transactionController.downloadReceipt);
router.post('/:id/retry', transactionController.retryTransaction);

module.exports = router;
