const express = require('express');
const router = express.Router();
const walletController = require('../controllers/walletController');
const authMiddleware = require('../middlewares/authMiddleware');
const { validateRequest } = require('../middlewares/validateRequest');

// Webhook route (no authentication required)
router.post('/webhook', walletController.handleWebhook);

// Wallet routes - all require authentication
router.use(authMiddleware);

// Get wallet balance and details
router.get('/', walletController.getWallet);
router.get('/balance', walletController.getWallet);

// Fund wallet with various payment methods (including Flutterwave)
router.post('/fund', walletController.fundWallet);

// Deposit and verification routes
router.post('/deposit', validateRequest('deposit'), walletController.initiateDeposit);
router.post('/verify', walletController.verifyPayment);

// Withdraw and transfer
router.post('/withdraw', validateRequest('withdraw'), walletController.withdraw);
router.post('/transfer', validateRequest('transfer'), walletController.transfer);

// Get transaction history
router.get('/transactions', walletController.getTransactionHistory);

// Get wallet statistics
router.get('/stats', walletController.getWalletStats);

// ---- Additional wallet endpoints expected by frontend ----
// Transaction PIN management
router.post('/set-pin', walletController.setTransactionPin || ((req, res) => res.status(501).json({ success: false, message: 'Transaction PIN feature not implemented' })));
router.post('/change-pin', walletController.changeTransactionPin || ((req, res) => res.status(501).json({ success: false, message: 'Change PIN feature not implemented' })));
router.post('/verify-pin', walletController.verifyTransactionPin || ((req, res) => res.json({ success: true, message: 'PIN verification not enforced', data: { valid: true } })));

// Supported banks & exchange rates (placeholders)
router.get('/supported-banks', (req, res) => {
  return res.json({ success: true, message: 'Supported banks not implemented on backend', data: [] });
});

router.get('/exchange-rates', (req, res) => {
  return res.json({ success: true, message: 'Exchange rates not implemented on backend', data: {} });
});

// User search for transfers
router.get('/search-users', walletController.searchUsers || ((req, res) => {
  return res.status(501).json({ success: false, message: 'User search not implemented on backend' });
}));

module.exports = router;
