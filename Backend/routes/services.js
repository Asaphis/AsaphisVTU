const express = require('express');
const router = express.Router();

const vtuController = require('../controllers/vtuController');
const authMiddleware = require('../middlewares/authMiddleware');
const { validateRequest } = require('../middlewares/validateRequest');

// Public/unauthenticated routes could go here if needed

// All service purchase/data routes require auth
router.use(authMiddleware);

// ========== AIRTIME ==========
router.get('/airtime/providers', vtuController.getNetworks);
router.post('/airtime/purchase', validateRequest('purchaseAirtime'), vtuController.purchaseAirtime);
router.post('/airtime/validate', vtuController.validateAirtimeNumber || vtuController.purchaseAirtime); // fallback if no dedicated validator

// ========== DATA ==========
router.get('/data/providers', vtuController.getNetworks);
router.get('/data/plans', async (req, res, next) => {
  try {
    const { provider } = req.query;
    if (!provider) {
      return res.status(400).json({ success: false, message: 'provider query parameter is required' });
    }
    // Reuse existing getDataPlans controller via params
    req.params.network = provider;
    return vtuController.getDataPlans(req, res, next);
  } catch (err) {
    next(err);
  }
});
router.get('/data/bundles', async (req, res, next) => {
  // Alias for /data/plans for compatibility
  return router.handle({ ...req, url: '/data/plans' }, res, next);
});
router.get('/data/bundles/all', async (req, res) => {
  // Simple implementation: aggregate bundles for all known networks
  try {
    const networks = await vtuController.vtuService?.getAvailableNetworks?.() || [];
    const result = {};
    for (const net of networks) {
      const key = net.code || net.name;
      if (!key) continue;
      try {
        const plans = await vtuController.vtuService.getDataPlans(key);
        result[key] = plans;
      } catch (_) {
        // ignore per-network failures
      }
    }
    return res.json({ success: true, message: 'All data bundles loaded', data: result });
  } catch (error) {
    console.error('data/bundles/all error:', error);
    return res.status(500).json({ success: false, message: 'Failed to load data bundles' });
  }
});
router.post('/data/purchase', validateRequest('purchaseData'), vtuController.purchaseData);
router.post('/data/validate', vtuController.validateDataNumber || vtuController.purchaseData);

// ========== CABLE ==========
router.get('/cable/providers', vtuController.getCableProviders);
router.get('/cable/plans', async (req, res, next) => {
  try {
    const { provider } = req.query;
    if (!provider) {
      return res.status(400).json({ success: false, message: 'provider query parameter is required' });
    }
    req.params.provider = provider;
    return vtuController.getCablePackages(req, res, next);
  } catch (err) {
    next(err);
  }
});
router.post('/cable/validate', vtuController.validateSmartcard);
router.post('/cable/purchase', validateRequest('purchaseCable'), vtuController.purchaseCable);

// ========== ELECTRICITY ==========
router.get('/electricity/providers', vtuController.getElectricityProviders);
router.post('/electricity/validate', vtuController.validateMeter);
router.post('/electricity/purchase', validateRequest('purchaseElectricity'), vtuController.purchaseElectricity);

// Placeholder routes for exam-cards and recharge-cards until full business logic exists
router.get('/exam-cards/providers', (req, res) => {
  return res.json({ success: true, message: 'Exam card providers not yet implemented on backend', data: [] });
});
router.get('/exam-cards/cards', (req, res) => {
  return res.json({ success: true, message: 'Exam cards not yet implemented on backend', data: [] });
});
router.post('/exam-cards/purchase', (req, res) => {
  return res.status(501).json({ success: false, message: 'Exam card purchase not implemented on backend' });
});
router.post('/exam-cards/verify', (req, res) => {
  return res.status(501).json({ success: false, message: 'Exam card verification not implemented on backend' });
});

router.get('/recharge-cards/providers', (req, res) => {
  return res.json({ success: true, message: 'Recharge card providers not yet implemented on backend', data: [] });
});
router.get('/recharge-cards/denominations', (req, res) => {
  return res.json({ success: true, message: 'Recharge card denominations not yet implemented on backend', data: [] });
});
router.post('/recharge-cards/purchase', (req, res) => {
  return res.status(501).json({ success: false, message: 'Recharge card purchase not implemented on backend' });
});
router.post('/recharge-cards/verify', (req, res) => {
  return res.status(501).json({ success: false, message: 'Recharge card verification not implemented on backend' });
});

// General service menu & pricing placeholders
router.get('/menu', (req, res) => {
  return res.json({ success: true, message: 'Service menu not yet implemented on backend', data: [] });
});

router.get('/pricing', (req, res) => {
  return res.json({
    success: true,
    message: 'Service pricing not yet implemented on backend',
    data: {
      discountRates: {},
      minimumAmounts: {},
      maximumAmounts: {},
      commissionRates: {},
      features: {},
    },
  });
});

module.exports = router;